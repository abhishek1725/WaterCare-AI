"""Before-and-After Water Treatment Comparison & Combined Analysis Service.

Reuses the existing BIS IS 10500:2012 rule engine, ML adapter outputs, and
recommendation engine without duplicating assessment logic.
"""

from __future__ import annotations

import secrets
from datetime import datetime, timezone
from typing import Any, Optional

from fastapi import HTTPException, status
from fastapi.encoders import jsonable_encoder
from sqlalchemy.orm import Session, joinedload

from app.models.entities import (
    House,
    TreatmentComparison,
    TreatmentRecord,
    WaterQualityReport,
    WaterTest,
)
from app.services.audit_service import record_audit_log
from app.services.notification_service import create_notification
from app.services.rule_engine import MANDATORY_LIMITATION_TEXT, SEVERITY_RANK
from app.services.water_test_service import serialize_water_test


def _generate_comparison_code() -> str:
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d")
    return f"WCCMP-{stamp}-{secrets.token_hex(3).upper()}"


def _pct_change(before: float, after: float) -> Optional[float]:
    if before == 0:
        return None
    return round(((after - before) / before) * 100.0, 2)


def _evaluate_ph_change(before: float, after: float) -> tuple[str, str]:
    """Evaluate pH against BIS IS 10500:2012 acceptable range 6.5-8.5 (no relaxation)."""

    def _dist(val: float) -> float:
        if 6.5 <= val <= 8.5:
            return 0.0
        return (6.5 - val) if val < 6.5 else (val - 8.5)

    d_before = _dist(before)
    d_after = _dist(after)

    if d_before > 0 and d_after == 0:
        return "Improved", (
            f"pH moved from {before:.2f} (outside BIS 6.5–8.5) into the acceptable range ({after:.2f})."
        )
    if d_before == 0 and d_after > 0:
        return "Deteriorated", (
            f"pH shifted from acceptable ({before:.2f}) to outside BIS 6.5–8.5 ({after:.2f})."
        )
    if d_after < d_before - 0.05:
        return "Improved", (
            f"pH moved closer to the BIS 6.5–8.5 acceptable range ({before:.2f} → {after:.2f}), "
            "though it remains outside the acceptable range."
        )
    if d_after > d_before + 0.05:
        return "Deteriorated", (
            f"pH moved further away from the BIS 6.5–8.5 acceptable range ({before:.2f} → {after:.2f})."
        )
    if d_before == 0 and d_after == 0:
        return "No significant change", (
            f"Both pre- and post-treatment pH values ({before:.2f} → {after:.2f}) remain within the BIS acceptable range (6.5–8.5)."
        )
    return "No significant change", (
        f"pH changed minimally ({before:.2f} → {after:.2f}) and remains outside BIS 6.5–8.5."
    )


def _evaluate_turbidity_change(before: float, after: float) -> tuple[str, str]:
    """Evaluate Turbidity against BIS 1 NTU acceptable and 5 NTU permissible limits."""
    tier_before = 0 if before <= 1.0 else (1 if before <= 5.0 else 2)
    tier_after = 0 if after <= 1.0 else (1 if after <= 5.0 else 2)
    tol = max(0.15, 0.05 * before)

    if tier_after < tier_before:
        target_desc = "acceptable limit (≤ 1 NTU)" if tier_after == 0 else "permissible limit (≤ 5 NTU)"
        return "Improved", f"Turbidity improved from {before:.2f} NTU to {after:.2f} NTU, now meeting the BIS {target_desc}."
    if tier_after > tier_before:
        return "Deteriorated", f"Turbidity worsened from {before:.2f} NTU to {after:.2f} NTU, crossing into a poorer BIS tier."
    if before > 1.0 and after < before - tol:
        return "Improved", f"Turbidity decreased from {before:.2f} NTU to {after:.2f} NTU toward the 1 NTU acceptable limit."
    if after > before + tol and after > 1.0:
        return "Deteriorated", f"Turbidity increased from {before:.2f} NTU to {after:.2f} NTU."
    return "No significant change", f"Turbidity showed no significant change relative to BIS limits ({before:.2f} → {after:.2f} NTU)."


def _evaluate_tds_change(before: float, after: float) -> tuple[str, str]:
    """Evaluate TDS against BIS 500 mg/L acceptable and 2,000 mg/L permissible limits."""
    tier_before = 0 if before <= 500.0 else (1 if before <= 2000.0 else 2)
    tier_after = 0 if after <= 500.0 else (1 if after <= 2000.0 else 2)
    tol = max(25.0, 0.05 * before)

    if tier_after < tier_before:
        target_desc = "acceptable limit (≤ 500 mg/L)" if tier_after == 0 else "permissible limit (≤ 2,000 mg/L)"
        return "Improved", f"TDS improved from {before:.1f} ppm to {after:.1f} ppm, now within the BIS {target_desc}."
    if tier_after > tier_before:
        return "Deteriorated", f"TDS worsened from {before:.1f} ppm to {after:.1f} ppm, crossing a BIS reference limit."
    if tier_before == 0 and tier_after == 0:
        return "No significant change", (
            f"Both TDS readings ({before:.1f} → {after:.1f} ppm) are within the BIS acceptable limit (≤ 500 mg/L); "
            "lower values within the acceptable range do not automatically imply greater safety."
        )
    if before > 500.0 and after < before - tol:
        return "Improved", f"Elevated TDS decreased from {before:.1f} ppm to {after:.1f} ppm toward the 500 mg/L acceptable limit."
    if after > before + tol:
        return "Deteriorated", f"Elevated TDS increased from {before:.1f} ppm to {after:.1f} ppm."
    return "No significant change", f"TDS showed no significant change relative to BIS limits ({before:.1f} → {after:.1f} ppm)."


def compute_before_after_comparison(
    original_test: WaterTest,
    treatment: TreatmentRecord,
    post_test: WaterTest,
) -> dict[str, Any]:
    """Build complete 5-section combined Before-and-After analysis dictionary."""
    orig_ser = serialize_water_test(original_test)
    post_ser = serialize_water_test(post_test)

    orig_params = {p["parameter"]: p for p in orig_ser["rule_assessment_summary"]["parameters"]}
    post_params = {p["parameter"]: p for p in post_ser["rule_assessment_summary"]["parameters"]}

    ph_change, ph_exp = _evaluate_ph_change(orig_ser["ph"], post_ser["ph"])
    turb_change, turb_exp = _evaluate_turbidity_change(orig_ser["turbidity_ntu"], post_ser["turbidity_ntu"])
    tds_change, tds_exp = _evaluate_tds_change(orig_ser["tds_ppm"], post_ser["tds_ppm"])

    parameter_comparisons = [
        {
            "parameter": "pH",
            "unit": "pH units",
            "acceptable_limit": "6.5 – 8.5",
            "permissible_limit": "No relaxation",
            "original_value": orig_ser["ph"],
            "post_treatment_value": post_ser["ph"],
            "absolute_difference": round(post_ser["ph"] - orig_ser["ph"], 2),
            "percentage_change": _pct_change(orig_ser["ph"], post_ser["ph"]),
            "original_status": orig_params["pH"]["status"],
            "post_treatment_status": post_params["pH"]["status"],
            "change_direction": ph_change,
            "explanation": ph_exp,
        },
        {
            "parameter": "Turbidity",
            "unit": "NTU",
            "acceptable_limit": "1 NTU",
            "permissible_limit": "5 NTU",
            "original_value": orig_ser["turbidity_ntu"],
            "post_treatment_value": post_ser["turbidity_ntu"],
            "absolute_difference": round(post_ser["turbidity_ntu"] - orig_ser["turbidity_ntu"], 2),
            "percentage_change": _pct_change(orig_ser["turbidity_ntu"], post_ser["turbidity_ntu"]),
            "original_status": orig_params["Turbidity"]["status"],
            "post_treatment_status": post_params["Turbidity"]["status"],
            "change_direction": turb_change,
            "explanation": turb_exp,
        },
        {
            "parameter": "TDS",
            "unit": "ppm (mg/L)",
            "acceptable_limit": "500 mg/L",
            "permissible_limit": "2,000 mg/L",
            "original_value": orig_ser["tds_ppm"],
            "post_treatment_value": post_ser["tds_ppm"],
            "absolute_difference": round(post_ser["tds_ppm"] - orig_ser["tds_ppm"], 1),
            "percentage_change": _pct_change(orig_ser["tds_ppm"], post_ser["tds_ppm"]),
            "original_status": orig_params["TDS"]["status"],
            "post_treatment_status": post_params["TDS"]["status"],
            "change_direction": tds_change,
            "explanation": tds_exp,
        },
    ]

    directions = [p["change_direction"] for p in parameter_comparisons]
    improved_cnt = directions.count("Improved")
    deteriorated_cnt = directions.count("Deteriorated")

    if improved_cnt > 0 and deteriorated_cnt == 0:
        overall_outcome = "Improved"
    elif improved_cnt > 0 and deteriorated_cnt > 0:
        overall_outcome = "Partially Improved"
    elif deteriorated_cnt > 0:
        overall_outcome = "Deteriorated"
    else:
        overall_outcome = "No Significant Change"

    post_overall = post_ser["overall_screening_result"]
    orig_overall = orig_ser["overall_screening_result"]
    orig_rank = SEVERITY_RANK[orig_overall]
    post_rank = SEVERITY_RANK[post_overall]

    if post_overall == "Within acceptable limits":
        bis_compliance_note = (
            "Post-treatment pH, turbidity, and TDS meet BIS IS 10500:2012 acceptable limits."
        )
    elif post_overall == "Requires attention":
        bis_compliance_note = (
            "Post-treatment readings fall within BIS IS 10500:2012 permissible relaxation limits "
            "for at least one parameter, rather than all acceptable limits."
        )
    else:
        bis_compliance_note = (
            "One or more post-treatment parameters remain outside BIS IS 10500:2012 reference limits "
            "and require further corrective treatment or accredited laboratory assessment."
        )

    final_conclusion = (
        f"Overall Comparison Outcome: {overall_outcome}. "
        f"Pre-treatment screening was '{orig_overall}' and post-treatment screening is '{post_overall}'"
        f"{' (tier improved)' if post_rank < orig_rank else (' (tier worsened)' if post_rank > orig_rank else '')}. "
        f"{bis_compliance_note} {MANDATORY_LIMITATION_TEXT}"
    )

    additional_recommendations = post_ser.get("recommendation") or {}

    return {
        "original_test": orig_ser,
        "treatment_details": {
            "id": str(treatment.id),
            "treatment_code": treatment.treatment_code,
            "treatment_method": treatment.treatment_method,
            "target_parameter": treatment.target_parameter,
            "treatment_description": treatment.treatment_description,
            "treatment_quantity_liters": treatment.treatment_quantity_liters,
            "treatment_date": treatment.treatment_date.isoformat(),
            "status": treatment.status,
            "performed_by": treatment.performed_by,
            "materials_used": treatment.materials_used,
            "notes": treatment.notes,
        },
        "post_treatment_test": post_ser,
        "comparative_assessment": {
            "overall_outcome": overall_outcome,
            "parameter_comparisons": parameter_comparisons,
            "final_post_treatment_status": post_overall,
            "additional_recommendations": additional_recommendations,
        },
        "final_conclusion": final_conclusion,
        "limitation_notice": MANDATORY_LIMITATION_TEXT,
    }


def create_treatment_comparison(
    db: Session,
    *,
    house: House,
    original_test: WaterTest,
    treatment: TreatmentRecord,
    post_test: WaterTest,
    actor_user_id,
    actor_role: str,
) -> TreatmentComparison:
    """Validate linkage and persist an immutable Before-and-After comparison record."""
    if original_test.id == post_test.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Post-treatment test cannot be identical to the original test.",
        )
    if (
        original_test.house_id != house.id
        or treatment.house_id != house.id
        or post_test.house_id != house.id
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Original test, treatment record, and post-treatment test must belong to the same property.",
        )
    if treatment.original_test_id != original_test.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Treatment record does not correspond to the specified original test.",
        )
    existing = (
        db.query(TreatmentComparison)
        .filter(TreatmentComparison.post_treatment_test_id == post_test.id)
        .first()
    )
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This post-treatment test is already linked to a comparison record.",
        )

    # Ensure relationships are loaded on both WaterTest objects
    orig_loaded = (
        db.query(WaterTest)
        .options(
            joinedload(WaterTest.house),
            joinedload(WaterTest.reading),
            joinedload(WaterTest.ml_prediction),
            joinedload(WaterTest.recommendation),
        )
        .filter(WaterTest.id == original_test.id)
        .first()
    )
    post_loaded = (
        db.query(WaterTest)
        .options(
            joinedload(WaterTest.house),
            joinedload(WaterTest.reading),
            joinedload(WaterTest.ml_prediction),
            joinedload(WaterTest.recommendation),
        )
        .filter(WaterTest.id == post_test.id)
        .first()
    )

    summary_json = jsonable_encoder(
        compute_before_after_comparison(orig_loaded, treatment, post_loaded)
    )
    overall_outcome = summary_json["comparative_assessment"]["overall_outcome"]
    final_conclusion = summary_json["final_conclusion"]

    comparison = TreatmentComparison(
        comparison_code=_generate_comparison_code(),
        house_id=house.id,
        organization_id=house.organization_id,
        original_test_id=orig_loaded.id,
        treatment_record_id=treatment.id,
        post_treatment_test_id=post_loaded.id,
        created_by=actor_user_id,
        overall_outcome=overall_outcome,
        post_treatment_screening_result=post_loaded.overall_screening_result,
        comparison_summary_json=summary_json,
        final_conclusion=final_conclusion,
    )
    db.add(comparison)
    treatment.post_treatment_test_id = post_loaded.id

    # Update treatment verification evidence with measured post-treatment findings
    post_overall = post_loaded.overall_screening_result
    another_review_required = (
        overall_outcome in ("Deteriorated", "No Significant Change")
        or post_overall != "Within acceptable limits"
    )
    findings = dict(treatment.verification_findings_json or {})
    findings["post_treatment_evidence"] = {
        "comparison_id": str(comparison.id),
        "comparison_code": comparison.comparison_code,
        "post_treatment_test_id": str(post_loaded.id),
        "post_treatment_test_code": post_loaded.test_code,
        "overall_outcome": overall_outcome,
        "post_treatment_screening_result": post_overall,
        "another_treatment_review_required": another_review_required,
        "evaluated_at": datetime.now(timezone.utc).isoformat(),
    }
    treatment.verification_findings_json = findings
    if another_review_required and treatment.verification_status == "VERIFIED_MATCH":
        treatment.verification_status = "REQUIRES_REVIEW"
    elif (
        not another_review_required
        and treatment.verification_status in ("UNVERIFIED", "MATCH_WITH_WARNINGS")
    ):
        treatment.verification_summary = (
            (treatment.verification_summary + " ").strip()
            + f"Post-treatment test {post_loaded.test_code} confirmed '{post_overall}'."
        )

    db.flush()

    severity = (
        "success"
        if overall_outcome == "Improved"
        else ("critical" if overall_outcome == "Deteriorated" else "info")
    )
    create_notification(
        db,
        user_id=house.owner_id,
        house_id=house.id,
        test_id=post_loaded.id,
        notification_type="COMPARISON_READY",
        severity=severity,
        title=f"Before-and-After comparison ready ({house.house_name}): {overall_outcome}",
        message=(
            f"Comparison {comparison.comparison_code} for treatment {treatment.treatment_code} "
            f"completed. Post-treatment status: {post_loaded.overall_screening_result}."
        ),
    )
    record_audit_log(
        db,
        actor_user_id=actor_user_id,
        actor_role=actor_role,
        action="COMPARISON_GENERATED",
        entity_type="treatment_comparison",
        entity_id=str(comparison.id),
        details={
            "comparison_code": comparison.comparison_code,
            "original_test_id": str(orig_loaded.id),
            "treatment_record_id": str(treatment.id),
            "post_treatment_test_id": str(post_loaded.id),
            "overall_outcome": overall_outcome,
        },
    )
    db.commit()
    db.refresh(comparison)
    return comparison


def serialize_comparison(comp: TreatmentComparison, db: Optional[Session] = None) -> dict[str, Any]:
    combined_report_id: Optional[str] = None
    if db is not None:
        rep = (
            db.query(WaterQualityReport.id)
            .filter(
                WaterQualityReport.comparison_id == comp.id,
                WaterQualityReport.report_type == "COMBINED_COMPARISON",
            )
            .order_by(WaterQualityReport.generated_at.desc())
            .first()
        )
        if rep:
            combined_report_id = str(rep[0])

    return {
        "id": comp.id,
        "comparison_code": comp.comparison_code,
        "house_id": comp.house_id,
        "house_name": comp.house.house_name if comp.house else None,
        "property_id": comp.house.property_id if comp.house else None,
        "original_test_id": comp.original_test_id,
        "treatment_record_id": comp.treatment_record_id,
        "post_treatment_test_id": comp.post_treatment_test_id,
        "overall_outcome": comp.overall_outcome,
        "post_treatment_screening_result": comp.post_treatment_screening_result,
        "final_conclusion": comp.final_conclusion,
        "comparison_summary_json": comp.comparison_summary_json,
        "combined_report_id": combined_report_id,
        "created_at": comp.created_at,
    }

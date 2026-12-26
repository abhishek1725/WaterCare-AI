"""PDF report generation, protected downloads, and public QR verification endpoints."""

import secrets
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from fastapi.responses import FileResponse
from sqlalchemy import or_
from sqlalchemy.orm import Session, joinedload

from app.core.config import get_settings
from app.core.deps import (
    get_accessible_house_ids,
    get_authorized_house,
    get_current_user,
    get_optional_org_id_header,
)
from app.core.security import hash_ip, rate_limiter
from app.database.session import get_db
from fastapi.encoders import jsonable_encoder
from app.models.entities import (
    House,
    HouseMember,
    Profile,
    ReportVerification,
    TreatmentComparison,
    TreatmentRecord,
    WaterQualityReport,
    WaterTest,
)
from app.models.org_entities import Organization, OrganizationSite
from app.reports.pdf_generator import (
    build_qr_png_bytes,
    generate_combined_comparison_pdf,
    generate_malayalam_pdf,
    generate_screening_pdf,
)
from app.schemas.schemas import PublicVerificationOut, ReportGenerateRequest, ReportOut
from app.services.audit_service import record_audit_log
from app.services.notification_service import create_notification
from app.services.rule_engine import MANDATORY_LIMITATION_TEXT

router = APIRouter(tags=["Reports & QR Verification"])


def _serialize_report(report: WaterQualityReport) -> ReportOut:
    return ReportOut(
        id=report.id,
        report_number=report.report_number,
        verification_token=report.verification_token,
        report_type=report.report_type,
        test_id=report.test_id,
        comparison_id=report.comparison_id,
        house_id=report.house_id,
        house_name=report.house.house_name if report.house else None,
        property_id=report.house.property_id if report.house else None,
        generated_by=report.generated_by,
        title=report.title,
        overall_screening_result=report.overall_screening_result,
        ml_status=report.ml_status,
        pdf_filename=report.pdf_filename,
        qr_payload_url=report.qr_payload_url,
        snapshot_json=report.snapshot_json,
        is_revoked=report.is_revoked,
        generated_at=report.generated_at,
    )


@router.post("/api/reports/generate", response_model=ReportOut, status_code=status.HTTP_201_CREATED)
def generate_report(
    payload: ReportGenerateRequest,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    settings = get_settings()
    if not payload.test_id and not payload.comparison_id:
        raise HTTPException(status_code=422, detail="Either test_id or comparison_id is required.")

    now = datetime.now(timezone.utc)
    report_number = f"WCR-{now.strftime('%Y%m%d')}-{secrets.token_hex(3).upper()}"
    verification_token = f"wcv_{secrets.token_urlsafe(18)}"
    qr_payload_url = f"{settings.public_app_url.rstrip('/')}/verify/{verification_token}"

    if payload.comparison_id:
        comp = (
            db.query(TreatmentComparison)
            .options(joinedload(TreatmentComparison.house), joinedload(TreatmentComparison.post_treatment_test))
            .filter(TreatmentComparison.id == payload.comparison_id)
            .first()
        )
        if not comp:
            raise HTTPException(status_code=404, detail="Treatment comparison not found.")
        house = get_authorized_house(comp.house_id, current_user, db, require_owner_or_admin=True)
        org_obj = db.query(Organization).filter(Organization.id == house.organization_id).first() if house.organization_id else None
        site_obj = db.query(OrganizationSite).filter(OrganizationSite.id == house.site_id).first() if house.site_id else None
        post_test = comp.post_treatment_test
        comp_summary = comp.comparison_summary_json or {}
        post_snap = comp_summary.get("post_treatment_test") or {}

        snapshot = {
            "report_number": report_number,
            "verification_token": verification_token,
            "report_type": "COMBINED_COMPARISON",
            "comparison_code": comp.comparison_code,
            "organization_name": org_obj.name if org_obj else "Household / Standalone",
            "location_name": site_obj.name if site_obj else house.house_name,
            "property_id": house.property_id,
            "house_name": house.house_name,
            "owner_name": house.owner_name,
            "address": f"{house.address}, {house.district}, {house.state} - {house.postal_code}",
            "water_source": post_snap.get("water_source_label", house.water_source),
            "sample_quantity_liters": post_snap.get("sample_quantity_liters"),
            "treatment_quantity_liters": post_snap.get("treatment_quantity_liters"),
            "tested_at_display": post_test.tested_at.strftime("%Y-%m-%d %H:%M UTC") if post_test else "",
            "generated_at_display": now.strftime("%Y-%m-%d %H:%M UTC"),
            "parameters": (post_snap.get("rule_assessment_summary") or {}).get("parameters", []),
            "overall_screening_result": comp.post_treatment_screening_result,
            "overall_outcome": comp.overall_outcome,
            "ml_status": post_test.ml_status if post_test else "NOT_AVAILABLE",
            "comparison": comp_summary,
            "limitation_notice": MANDATORY_LIMITATION_TEXT,
        }
        pdf_filename = f"{report_number}-comparison.pdf"
        pdf_path = settings.resolved_reports_dir / pdf_filename
        generate_combined_comparison_pdf(
            pdf_path,
            report_number=report_number,
            qr_payload_url=qr_payload_url,
            snapshot=snapshot,
        )
        report = WaterQualityReport(
            report_number=report_number,
            verification_token=verification_token,
            report_type="COMBINED_COMPARISON",
            test_id=comp.post_treatment_test_id,
            comparison_id=comp.id,
            house_id=house.id,
            organization_id=house.organization_id,
            generated_by=current_user.id,
            title="BEFORE-AND-AFTER WATER TREATMENT COMPARISON REPORT",
            overall_screening_result=comp.post_treatment_screening_result,
            ml_status=post_test.ml_status if post_test else "NOT_AVAILABLE",
            pdf_filename=pdf_filename,
            pdf_storage_path=str(pdf_path),
            qr_payload_url=qr_payload_url,
            snapshot_json=snapshot,
            generated_at=now,
        )
        db.add(report)
        db.flush()
        create_notification(
            db,
            user_id=house.owner_id,
            house_id=house.id,
            test_id=comp.post_treatment_test_id,
            report_id=report.id,
            notification_type="NEW_REPORT",
            severity="success",
            title=f"Combined comparison report ready: {report_number}",
            message=f"Before-and-After comparison PDF {report_number} for {house.house_name} is ready.",
        )
        record_audit_log(
            db,
            actor_user_id=current_user.id,
            actor_role=current_user.role,
            action="COMBINED_REPORT_GENERATED",
            entity_type="report",
            entity_id=str(report.id),
            details={"report_number": report_number, "comparison_id": str(comp.id)},
        )
        db.commit()
        db.refresh(report)
        return _serialize_report(report)

    test = (
        db.query(WaterTest)
        .options(
            joinedload(WaterTest.house),
            joinedload(WaterTest.reading),
            joinedload(WaterTest.ml_prediction),
            joinedload(WaterTest.recommendation),
        )
        .filter(WaterTest.id == payload.test_id)
        .first()
    )
    if not test:
        raise HTTPException(status_code=404, detail="Water test not found.")

    house = get_authorized_house(test.house_id, current_user, db, require_owner_or_admin=True)
    org_obj = db.query(Organization).filter(Organization.id == house.organization_id).first() if house.organization_id else None
    site_obj = db.query(OrganizationSite).filter(OrganizationSite.id == house.site_id).first() if house.site_id else None
    reading = test.reading
    ml = test.ml_prediction
    rec = test.recommendation

    # Collect linked TreatmentRecord(s) and Comparison (whether test is INITIAL or POST_TREATMENT)
    linked_treatments = (
        db.query(TreatmentRecord)
        .filter(
            (TreatmentRecord.original_test_id == test.id)
            | (TreatmentRecord.post_treatment_test_id == test.id)
        )
        .order_by(TreatmentRecord.treatment_date.desc())
        .all()
    )
    linked_comp = (
        db.query(TreatmentComparison)
        .filter(
            (TreatmentComparison.original_test_id == test.id)
            | (TreatmentComparison.post_treatment_test_id == test.id)
        )
        .order_by(TreatmentComparison.created_at.desc())
        .first()
    )

    actual_treatments_snap = [
        {
            "treatment_code": tr.treatment_code,
            "treatment_method": tr.treatment_method,
            "target_parameter": tr.target_parameter,
            "treatment_description": tr.treatment_description,
            "treatment_quantity_liters": tr.treatment_quantity_liters,
            "treatment_date": tr.treatment_date.isoformat(),
            "treatment_date_display": tr.treatment_date.strftime("%Y-%m-%d %H:%M UTC"),
            "status": tr.status,
            "performed_by": tr.performed_by,
            "materials_used": tr.materials_used,
            "notes": tr.notes,
        }
        for tr in linked_treatments
    ]

    snapshot = jsonable_encoder({
        "report_number": report_number,
        "verification_token": verification_token,
        "report_type": "SINGLE_TEST",
        "organization_name": org_obj.name if org_obj else "Household / Standalone",
        "location_name": site_obj.name if site_obj else house.house_name,
        "property_id": house.property_id,
        "house_name": house.house_name,
        "owner_name": house.owner_name,
        "address": f"{house.address}, {house.district}, {house.state} - {house.postal_code}",
        "water_source": test.water_source_label,
        "sample_quantity_liters": test.sample_quantity_liters,
        "treatment_quantity_liters": test.treatment_quantity_liters,
        "test_code": test.test_code,
        "testing_method": test.testing_method,
        "data_source_type": test.data_source_type,
        "tested_at": test.tested_at.isoformat(),
        "tested_at_display": test.tested_at.strftime("%Y-%m-%d %H:%M UTC"),
        "generated_at_display": now.strftime("%Y-%m-%d %H:%M UTC"),
        "ph": reading.ph if reading else None,
        "turbidity_ntu": reading.turbidity_ntu if reading else None,
        "tds_ppm": reading.tds_ppm if reading else None,
        "parameters": test.rule_assessment_summary.get("parameters", []),
        "overall_screening_result": test.overall_screening_result,
        "ml_status": test.ml_status,
        "ml_validation_status": (
            (ml.raw_output or {}).get("validation_status", "DEVELOPMENT_UNVALIDATED")
            if ml and test.ml_status == "AVAILABLE"
            else "PENDING_ARTIFACT"
        ),
        "ml_predicted_label": ml.predicted_label if ml else None,
        "ml_probability_score": ml.probability_score if ml else None,
        "recommendation_summary": rec.summary if rec else "",
        "recommendation_items": rec.items if rec else [],
        "actual_treatments": actual_treatments_snap,
        "post_treatment_assessment": linked_comp.comparison_summary_json if linked_comp else None,
        "limitation_notice": MANDATORY_LIMITATION_TEXT,
    })

    pdf_filename = f"{report_number}.pdf"
    pdf_path = settings.resolved_reports_dir / pdf_filename
    generate_screening_pdf(
        pdf_path,
        report_number=report_number,
        qr_payload_url=qr_payload_url,
        snapshot=snapshot,
    )

    report = WaterQualityReport(
        report_number=report_number,
        verification_token=verification_token,
        test_id=test.id,
        house_id=house.id,
        organization_id=house.organization_id,
        generated_by=current_user.id,
        title="AI-ASSISTED WATER QUALITY SCREENING REPORT",
        overall_screening_result=test.overall_screening_result,
        ml_status=test.ml_status,
        pdf_filename=pdf_filename,
        pdf_storage_path=str(pdf_path),
        qr_payload_url=qr_payload_url,
        snapshot_json=snapshot,
        generated_at=now,
    )
    db.add(report)
    db.flush()

    create_notification(
        db,
        user_id=house.owner_id,
        house_id=house.id,
        test_id=test.id,
        report_id=report.id,
        notification_type="NEW_REPORT",
        severity="success",
        title=f"Screening report generated: {report_number}",
        message=f"PDF screening report {report_number} for {house.house_name} is ready for download.",
    )
    record_audit_log(
        db,
        actor_user_id=current_user.id,
        actor_role=current_user.role,
        action="REPORT_GENERATED",
        entity_type="report",
        entity_id=str(report.id),
        details={"report_number": report_number, "test_id": str(test.id)},
    )
    db.commit()
    db.refresh(report)
    return _serialize_report(report)


@router.get("/api/reports", response_model=list[ReportOut])
def list_reports(
    house_id: Optional[uuid.UUID] = Query(default=None),
    organization_id: Optional[uuid.UUID] = Query(default=None),
    header_org_id: Optional[uuid.UUID] = Depends(get_optional_org_id_header),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    allowed_ids = get_accessible_house_ids(
        db,
        current_user,
        organization_id=organization_id or header_org_id,
        require_report_permission=True,
    )
    query = (
        db.query(WaterQualityReport)
        .options(joinedload(WaterQualityReport.house))
        .filter(WaterQualityReport.house_id.in_(allowed_ids or [uuid.UUID(int=0)]))
    )

    if house_id:
        get_authorized_house(house_id, current_user, db, require_report_permission=True)
        query = query.filter(WaterQualityReport.house_id == house_id)

    reports = query.order_by(WaterQualityReport.generated_at.desc()).all()
    return [_serialize_report(r) for r in reports]


@router.get("/api/reports/{report_id}", response_model=ReportOut)
def get_report(
    report_id: uuid.UUID,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    report = (
        db.query(WaterQualityReport)
        .options(joinedload(WaterQualityReport.house))
        .filter(WaterQualityReport.id == report_id)
        .first()
    )
    if not report:
        raise HTTPException(status_code=404, detail="Report not found.")
    get_authorized_house(report.house_id, current_user, db, require_report_permission=True)
    return _serialize_report(report)


@router.get("/api/reports/{report_id}/download")
def download_report_pdf(
    report_id: uuid.UUID,
    lang: str = Query(default="en", pattern="^(en|ml)$"),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    report = (
        db.query(WaterQualityReport)
        .options(joinedload(WaterQualityReport.house))
        .filter(WaterQualityReport.id == report_id)
        .first()
    )
    if not report:
        raise HTTPException(status_code=404, detail="Report not found.")
    get_authorized_house(report.house_id, current_user, db, require_report_permission=True)

    settings = get_settings()
    if lang == "ml":
        ml_filename = report.pdf_filename.replace(".pdf", "-ml.pdf")
        pdf_path = settings.resolved_reports_dir / ml_filename
        if not pdf_path.exists():
            generate_malayalam_pdf(
                pdf_path,
                report_number=report.report_number,
                qr_payload_url=report.qr_payload_url,
                snapshot=report.snapshot_json,
                report_type=report.report_type,
            )
        download_filename = ml_filename
    else:
        pdf_path = Path(report.pdf_storage_path)
        if not pdf_path.exists():
            # Regenerate seamlessly from immutable snapshot if disk cache was cleaned
            if report.report_type == "COMBINED_COMPARISON":
                generate_combined_comparison_pdf(
                    pdf_path,
                    report_number=report.report_number,
                    qr_payload_url=report.qr_payload_url,
                    snapshot=report.snapshot_json,
                )
            else:
                generate_screening_pdf(
                    pdf_path,
                    report_number=report.report_number,
                    qr_payload_url=report.qr_payload_url,
                    snapshot=report.snapshot_json,
                )
        download_filename = report.pdf_filename

    record_audit_log(
        db,
        actor_user_id=current_user.id,
        actor_role=current_user.role,
        action="REPORT_DOWNLOADED",
        entity_type="report",
        entity_id=str(report.id),
        details={"lang": lang},
    )
    db.commit()

    return FileResponse(
        path=str(pdf_path),
        media_type="application/pdf",
        filename=download_filename,
    )


@router.get("/api/reports/{report_id}/qr")
def get_report_qr_image(
    report_id: uuid.UUID,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    report = db.query(WaterQualityReport).filter(WaterQualityReport.id == report_id).first()
    if not report:
        raise HTTPException(status_code=404, detail="Report not found.")
    get_authorized_house(report.house_id, current_user, db, require_report_permission=True)
    png_bytes = build_qr_png_bytes(report.qr_payload_url)
    return Response(content=png_bytes, media_type="image/png")


@router.get("/api/verify/{report_identifier}", response_model=PublicVerificationOut)
def public_verify_report(
    report_identifier: str,
    request: Request,
    db: Session = Depends(get_db),
):
    """Public rate-limited QR verification endpoint exposing non-PII screening summary only."""
    settings = get_settings()
    client_ip = request.client.host if request.client else "unknown"
    if not rate_limiter.allow(
        f"verify:{client_ip}",
        limit=settings.verify_rate_limit_per_minute,
        window_seconds=60,
    ):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Verification rate limit exceeded. Please retry after a minute.",
        )

    filters = [
        WaterQualityReport.verification_token == report_identifier,
        WaterQualityReport.report_number == report_identifier,
    ]
    try:
        parsed_uuid = uuid.UUID(report_identifier)
        filters.append(WaterQualityReport.id == parsed_uuid)
    except ValueError:
        pass

    report = (
        db.query(WaterQualityReport)
        .options(joinedload(WaterQualityReport.house), joinedload(WaterQualityReport.test))
        .filter(or_(*filters))
        .first()
    )
    if not report:
        raise HTTPException(status_code=404, detail="Report verification record not found.")

    verification_status = "REVOKED" if report.is_revoked else "VERIFIED"
    db.add(
        ReportVerification(
            report_id=report.id,
            verification_token=report.verification_token,
            verification_status=verification_status,
            requester_ip_hash=hash_ip(client_ip),
            user_agent=(request.headers.get("user-agent") or "")[:300],
        )
    )
    db.commit()

    snap = report.snapshot_json or {}
    ml_display = (
        "ML model integration pending"
        if report.ml_status == "NOT_AVAILABLE"
        else "Random Forest development model active (not independently validated)"
    )

    # Privacy-preserving treatment verification summary (NO owner/performer names, emails, or addresses)
    treatment_summary: dict = {
        "has_treatment_record": False,
        "treatment_status": "No treatment record available.",
        "treatment_method": None,
        "target_parameter": None,
        "treatment_quantity_liters": None,
        "treatment_date": None,
        "post_treatment_status_message": "Post-treatment water-quality verification is pending.",
        "before_after_parameters": [],
    }
    if report.report_type == "COMBINED_COMPARISON" and snap.get("comparison"):
        comp_block = snap["comparison"]
        trt_d = comp_block.get("treatment_details") or {}
        assess_d = comp_block.get("comparative_assessment") or {}
        treatment_summary = {
            "has_treatment_record": True,
            "treatment_status": trt_d.get("status", "COMPLETED"),
            "treatment_method": trt_d.get("treatment_method"),
            "target_parameter": trt_d.get("target_parameter", "General"),
            "treatment_quantity_liters": trt_d.get("treatment_quantity_liters"),
            "treatment_date": trt_d.get("treatment_date"),
            "post_treatment_status_message": (
                f"Post-treatment assessment completed ({assess_d.get('overall_outcome', '-')}) — "
                f"Updated BIS status: {assess_d.get('final_post_treatment_status', '-')}"
            ),
            "before_after_parameters": [
                {
                    "parameter": p.get("parameter"),
                    "original_value": p.get("original_value"),
                    "post_treatment_value": p.get("post_treatment_value"),
                    "change_direction": p.get("change_direction"),
                    "post_treatment_status": p.get("post_treatment_status"),
                }
                for p in assess_d.get("parameter_comparisons", [])
            ],
        }
    else:
        trts = snap.get("actual_treatments") or []
        if trts:
            latest_trt = trts[0]
            treatment_summary["has_treatment_record"] = True
            treatment_summary["treatment_status"] = latest_trt.get("status")
            treatment_summary["treatment_method"] = latest_trt.get("treatment_method")
            treatment_summary["target_parameter"] = latest_trt.get("target_parameter", "General")
            treatment_summary["treatment_quantity_liters"] = latest_trt.get("treatment_quantity_liters")
            treatment_summary["treatment_date"] = latest_trt.get("treatment_date")
        post_a = snap.get("post_treatment_assessment")
        if post_a and post_a.get("comparative_assessment"):
            assess_d = post_a["comparative_assessment"]
            treatment_summary["post_treatment_status_message"] = (
                f"Post-treatment assessment completed ({assess_d.get('overall_outcome', '-')}) — "
                f"Updated BIS status: {assess_d.get('final_post_treatment_status', '-')}"
            )
            treatment_summary["before_after_parameters"] = [
                {
                    "parameter": p.get("parameter"),
                    "original_value": p.get("original_value"),
                    "post_treatment_value": p.get("post_treatment_value"),
                    "change_direction": p.get("change_direction"),
                    "post_treatment_status": p.get("post_treatment_status"),
                }
                for p in assess_d.get("parameter_comparisons", [])
            ]

    return PublicVerificationOut(
        verified=not report.is_revoked,
        verification_status=verification_status,
        report_number=report.report_number,
        report_type=report.report_type,
        property_id=report.house.property_id if report.house else snap.get("property_id", "-"),
        water_source=snap.get("water_source", "-"),
        tested_at=report.test.tested_at if report.test else report.generated_at,
        generated_at=report.generated_at,
        parameters=snap.get("parameters", []),
        overall_screening_result=report.overall_screening_result,
        ml_status=report.ml_status,
        ml_display_message=ml_display,
        treatment_summary=treatment_summary,
        limitation_notice=snap.get("limitation_notice", MANDATORY_LIMITATION_TEXT),
    )

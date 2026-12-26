"""Historical water-quality change detection & data-quality anomaly analysis.

Complements (never replaces) the independent BIS IS 10500:2012 rule engine and the
unvalidated Random Forest development model by analyzing same-property, same-source
historical sequences using explainable statistical rules.
"""

from __future__ import annotations

import math
from datetime import datetime, timezone
from typing import Any, Optional

from sqlalchemy.orm import Session, joinedload

from app.models.entities import House, WaterQualityAnomaly, WaterTest
from app.services.notification_service import create_notification


def _as_utc(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def _pct_change(prev: float, curr: float) -> Optional[float]:
    if prev == 0:
        return None
    return round(((curr - prev) / prev) * 100.0, 2)


def _same_source_prior_tests(
    db: Session,
    *,
    current_test: WaterTest,
    limit: int = 10,
) -> list[WaterTest]:
    """Fetch chronological prior tests strictly for the same property and water source."""
    q = (
        db.query(WaterTest)
        .options(joinedload(WaterTest.reading))
        .filter(
            WaterTest.house_id == current_test.house_id,
            WaterTest.id != current_test.id,
        )
    )
    if current_test.water_source_id:
        q = q.filter(WaterTest.water_source_id == current_test.water_source_id)
    else:
        q = q.filter(WaterTest.water_source_label == current_test.water_source_label)

    # Order by tested_at DESC to take recent readings before or up to current test
    rows = q.order_by(WaterTest.tested_at.desc(), WaterTest.created_at.desc()).limit(limit).all()
    curr_dt = _as_utc(current_test.tested_at)
    # Only treat tests chronologically earlier than (or equal with earlier created_at) as history
    prior = [
        r
        for r in rows
        if r.reading is not None
        and r.reading.is_valid
        and (
            _as_utc(r.tested_at) < curr_dt
            or (_as_utc(r.tested_at) == curr_dt and _as_utc(r.created_at) < _as_utc(current_test.created_at))
        )
    ]
    return prior


def run_change_detection_for_test(
    db: Session,
    *,
    house: House,
    current_test: WaterTest,
    ph: float,
    turbidity_ntu: float,
    tds_ppm: float,
) -> list[WaterQualityAnomaly]:
    """Evaluate data quality and historical changes against prior same-source tests."""
    # Data-quality sanity check before historical comparison
    if any(not math.isfinite(v) for v in (ph, turbidity_ntu, tds_ppm)):
        return []

    prior_tests = _same_source_prior_tests(db, current_test=current_test, limit=10)
    if not prior_tests:
        return []

    prev = prior_tests[0]
    prev_r = prev.reading
    if not prev_r:
        return []

    curr_dt = _as_utc(current_test.tested_at)
    prev_dt = _as_utc(prev.tested_at)
    hours_between = max(0.01, (curr_dt - prev_dt).total_seconds() / 3600.0)
    source_switched = current_test.testing_method != prev.testing_method
    context_note = (
        f" Note: reading method changed ({prev.testing_method} → {current_test.testing_method}), "
        "so probe calibration differences should be checked."
        if source_switched
        else ""
    )

    findings: list[dict[str, Any]] = []

    # 1. pH sudden shift / impossible jump check
    delta_ph = round(ph - prev_r.ph, 2)
    abs_ph = abs(delta_ph)
    if abs_ph >= 3.0 and hours_between <= 24.0:
        findings.append(
            {
                "parameter": "pH",
                "anomaly_type": "IMPOSSIBLE_JUMP",
                "classification_kind": "SENSOR_DATA_QUALITY",
                "severity": "warning",
                "previous_value": prev_r.ph,
                "current_value": round(ph, 2),
                "absolute_difference": delta_ph,
                "percentage_change": _pct_change(prev_r.ph, ph),
                "detection_reason": (
                    f"pH shifted abruptly by {delta_ph:+.2f} units ({prev_r.ph:.2f} → {ph:.2f}) within "
                    f"{hours_between:.1f} hours, which suggests a possible probe calibration or sensor drift issue."
                    + context_note
                ),
                "suggested_next_step": (
                    "Inspect/recalibrate the pH electrode or verify with a manual buffer test before acting on treatment."
                ),
            }
        )
    elif abs_ph >= 1.0:
        findings.append(
            {
                "parameter": "pH",
                "anomaly_type": "SUDDEN_SHIFT",
                "classification_kind": "STATISTICAL_ANOMALY" if source_switched else "WATER_QUALITY_DETERIORATION",
                "severity": "warning" if 6.5 <= ph <= 8.5 else "critical",
                "previous_value": prev_r.ph,
                "current_value": round(ph, 2),
                "absolute_difference": delta_ph,
                "percentage_change": _pct_change(prev_r.ph, ph),
                "detection_reason": (
                    f"Sudden pH change detected ({prev_r.ph:.2f} → {ph:.2f}, change {delta_ph:+.2f}) for "
                    f"{current_test.water_source_label}.{context_note}"
                ),
                "suggested_next_step": (
                    "Re-sample to confirm pH shift and inspect storage tank or groundwater conditions."
                ),
            }
        )

    # 2. Turbidity spike / sensor fouling check
    delta_turb = round(turbidity_ntu - prev_r.turbidity_ntu, 2)
    if turbidity_ntu > 100.0 and prev_r.turbidity_ntu <= 2.0 and current_test.testing_method == "IOT":
        findings.append(
            {
                "parameter": "Turbidity",
                "anomaly_type": "POTENTIAL_SENSOR_FAULT",
                "classification_kind": "SENSOR_DATA_QUALITY",
                "severity": "warning",
                "previous_value": prev_r.turbidity_ntu,
                "current_value": round(turbidity_ntu, 2),
                "absolute_difference": delta_turb,
                "percentage_change": _pct_change(prev_r.turbidity_ntu, turbidity_ntu),
                "detection_reason": (
                    f"Turbidity jumped from {prev_r.turbidity_ntu:.2f} NTU to {turbidity_ntu:.2f} NTU; "
                    "an extreme single-step jump in IoT telemetry may indicate sensor lens fouling, air bubbles, or wiring noise."
                ),
                "suggested_next_step": (
                    "Clean the optical turbidity probe window and confirm with a manual water test."
                ),
            }
        )
    elif delta_turb >= 1.5 and (turbidity_ntu >= max(1.5, prev_r.turbidity_ntu * 2.0) or delta_turb >= 3.0):
        findings.append(
            {
                "parameter": "Turbidity",
                "anomaly_type": "SUDDEN_SPIKE",
                "classification_kind": "WATER_QUALITY_DETERIORATION" if turbidity_ntu > 1.0 else "STATISTICAL_ANOMALY",
                "severity": "critical" if turbidity_ntu > 5.0 else "warning",
                "previous_value": prev_r.turbidity_ntu,
                "current_value": round(turbidity_ntu, 2),
                "absolute_difference": delta_turb,
                "percentage_change": _pct_change(prev_r.turbidity_ntu, turbidity_ntu),
                "detection_reason": (
                    f"Your latest turbidity reading ({turbidity_ntu:.2f} NTU) is significantly higher than "
                    f"the previous reading ({prev_r.turbidity_ntu:.2f} NTU) for {current_test.water_source_label}."
                    + context_note
                ),
                "suggested_next_step": (
                    "Inspect water source and storage tank for sediment ingress or filter breakthrough, and repeat screening."
                ),
            }
        )

    # 3. TDS sudden increase / conductivity sensor check
    delta_tds = round(tds_ppm - prev_r.tds_ppm, 1)
    if delta_tds >= 2000.0 and hours_between <= 6.0 and current_test.testing_method == "IOT":
        findings.append(
            {
                "parameter": "TDS",
                "anomaly_type": "IMPOSSIBLE_JUMP",
                "classification_kind": "SENSOR_DATA_QUALITY",
                "severity": "warning",
                "previous_value": prev_r.tds_ppm,
                "current_value": round(tds_ppm, 1),
                "absolute_difference": delta_tds,
                "percentage_change": _pct_change(prev_r.tds_ppm, tds_ppm),
                "detection_reason": (
                    f"TDS jumped by {delta_tds:+.1f} ppm within {hours_between:.1f} hours ({prev_r.tds_ppm:.1f} → {tds_ppm:.1f} ppm); "
                    "check TDS probe connection or temperature compensation."
                ),
                "suggested_next_step": (
                    "Rinse the TDS conductivity probe and verify with a handheld TDS meter."
                ),
            }
        )
    elif delta_tds >= max(200.0, 0.35 * max(1.0, prev_r.tds_ppm)):
        findings.append(
            {
                "parameter": "TDS",
                "anomaly_type": "SUDDEN_SPIKE",
                "classification_kind": "WATER_QUALITY_DETERIORATION" if tds_ppm > 500.0 else "STATISTICAL_ANOMALY",
                "severity": "critical" if tds_ppm > 2000.0 else "warning",
                "previous_value": prev_r.tds_ppm,
                "current_value": round(tds_ppm, 1),
                "absolute_difference": delta_tds,
                "percentage_change": _pct_change(prev_r.tds_ppm, tds_ppm),
                "detection_reason": (
                    f"TDS rose sharply from {prev_r.tds_ppm:.1f} ppm to {tds_ppm:.1f} ppm ({delta_tds:+.1f} ppm) "
                    f"for {current_test.water_source_label}.{context_note}"
                ),
                "suggested_next_step": (
                    "Check RO membrane/pre-treatment performance or seasonal groundwater salinity changes."
                ),
            }
        )

    # 4. Repeated deterioration over 3+ readings on same source
    if len(prior_tests) >= 2:
        p1, p2 = prior_tests[0], prior_tests[1]
        if p1.reading and p2.reading:
            if turbidity_ntu > p1.reading.turbidity_ntu > p2.reading.turbidity_ntu and turbidity_ntu > 1.0:
                findings.append(
                    {
                        "parameter": "Turbidity",
                        "anomaly_type": "REPEATED_DETERIORATION",
                        "classification_kind": "WATER_QUALITY_DETERIORATION",
                        "severity": "warning",
                        "previous_value": p2.reading.turbidity_ntu,
                        "current_value": round(turbidity_ntu, 2),
                        "absolute_difference": round(turbidity_ntu - p2.reading.turbidity_ntu, 2),
                        "percentage_change": _pct_change(p2.reading.turbidity_ntu, turbidity_ntu),
                        "detection_reason": (
                            f"Turbidity worsened across 3 consecutive readings on {current_test.water_source_label} "
                            f"({p2.reading.turbidity_ntu:.2f} → {p1.reading.turbidity_ntu:.2f} → {turbidity_ntu:.2f} NTU)."
                        ),
                        "suggested_next_step": "Service sediment filter media or clean the storage tank.",
                    }
                )
            if tds_ppm > p1.reading.tds_ppm > p2.reading.tds_ppm and tds_ppm > 500.0:
                findings.append(
                    {
                        "parameter": "TDS",
                        "anomaly_type": "REPEATED_DETERIORATION",
                        "classification_kind": "WATER_QUALITY_DETERIORATION",
                        "severity": "warning",
                        "previous_value": p2.reading.tds_ppm,
                        "current_value": round(tds_ppm, 1),
                        "absolute_difference": round(tds_ppm - p2.reading.tds_ppm, 1),
                        "percentage_change": _pct_change(p2.reading.tds_ppm, tds_ppm),
                        "detection_reason": (
                            f"TDS increased across 3 consecutive readings on {current_test.water_source_label} "
                            f"({p2.reading.tds_ppm:.1f} → {p1.reading.tds_ppm:.1f} → {tds_ppm:.1f} ppm)."
                        ),
                        "suggested_next_step": "Inspect RO membrane condition or evaluate alternative source water.",
                    }
                )

    persisted: list[WaterQualityAnomaly] = []
    for f in findings:
        row = WaterQualityAnomaly(
            test_id=current_test.id,
            previous_test_id=prev.id,
            house_id=house.id,
            water_source_id=current_test.water_source_id,
            water_source_label=current_test.water_source_label,
            parameter=f["parameter"],
            anomaly_type=f["anomaly_type"],
            classification_kind=f["classification_kind"],
            severity=f["severity"],
            previous_value=f["previous_value"],
            current_value=f["current_value"],
            absolute_difference=f["absolute_difference"],
            percentage_change=f["percentage_change"],
            previous_tested_at=prev_dt,
            current_tested_at=curr_dt,
            detection_reason=f["detection_reason"],
            suggested_next_step=f["suggested_next_step"],
        )
        db.add(row)
        persisted.append(row)

        notif_cat = "IOT_DEVICE" if f["classification_kind"] == "SENSOR_DATA_QUALITY" else "ANOMALY"
        create_notification(
            db,
            user_id=house.owner_id,
            house_id=house.id,
            test_id=current_test.id,
            iot_device_id=current_test.iot_device_id,
            category=notif_cat,
            notification_type=f["anomaly_type"],
            severity=f["severity"],
            dedup_key=f"anomaly:{house.id}:{current_test.water_source_label}:{f['parameter']}:{f['anomaly_type']}",
            dedup_cooldown_hours=6,
            link_path=f"/tests/{current_test.id}",
            title=f"Change detected ({f['parameter']}): {house.house_name}",
            message=f["detection_reason"],
        )

    # 5. Repeated abnormal BIS screening alert (>= 3 consecutive abnormal tests on this source)
    if current_test.overall_screening_result != "Within acceptable limits" and len(prior_tests) >= 2:
        if (
            prior_tests[0].overall_screening_result != "Within acceptable limits"
            and prior_tests[1].overall_screening_result != "Within acceptable limits"
        ):
            create_notification(
                db,
                user_id=house.owner_id,
                house_id=house.id,
                test_id=current_test.id,
                category="WATER_QUALITY",
                notification_type="REPEATED_ABNORMAL_READINGS",
                severity="critical",
                dedup_key=f"repeat-abnormal:{house.id}:{current_test.water_source_label}",
                dedup_cooldown_hours=12,
                link_path=f"/analytics?houseId={house.id}",
                title=f"Repeated abnormal water tests: {house.house_name}",
                message=(
                    f"Three consecutive tests on {current_test.water_source_label} were flagged outside BIS "
                    "acceptable limits. Review trend analytics and verify treatment effectiveness."
                ),
            )

    return persisted


def serialize_anomaly(row: WaterQualityAnomaly) -> dict[str, Any]:
    return {
        "id": row.id,
        "test_id": row.test_id,
        "previous_test_id": row.previous_test_id,
        "house_id": row.house_id,
        "water_source_id": row.water_source_id,
        "water_source_label": row.water_source_label,
        "parameter": row.parameter,
        "anomaly_type": row.anomaly_type,
        "classification_kind": row.classification_kind,
        "severity": row.severity,
        "previous_value": row.previous_value,
        "current_value": row.current_value,
        "absolute_difference": row.absolute_difference,
        "percentage_change": row.percentage_change,
        "previous_tested_at": row.previous_tested_at,
        "current_tested_at": row.current_tested_at,
        "detection_reason": row.detection_reason,
        "suggested_next_step": row.suggested_next_step,
        "created_at": row.created_at,
    }

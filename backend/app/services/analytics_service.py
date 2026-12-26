"""Water Quality Trend Analytics and Treatment Effectiveness Aggregation Service.

Strictly uses real stored WaterTest, WaterReading, TreatmentComparison, and Notification records.
Never fabricates readings or converts missing measurements into zeroes.
"""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

from sqlalchemy.orm import Session, joinedload

from app.models.entities import (
    Notification,
    TreatmentComparison,
    WaterQualityAnomaly,
    WaterSource,
    WaterTest,
)
from app.services.anomaly_service import serialize_anomaly
from app.services.rule_engine import MANDATORY_LIMITATION_TEXT, evaluate_ph, evaluate_tds, evaluate_turbidity


def _as_utc(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def resolve_preset_range(
    preset: Optional[str],
    date_from: Optional[datetime],
    date_to: Optional[datetime],
) -> tuple[Optional[datetime], Optional[datetime]]:
    now = datetime.now(timezone.utc)
    if preset == "7d":
        return now - timedelta(days=7), date_to or now
    if preset == "30d":
        return now - timedelta(days=30), date_to or now
    if preset == "3m":
        return now - timedelta(days=90), date_to or now
    if preset == "6m":
        return now - timedelta(days=180), date_to or now
    return date_from, date_to


def _compute_param_analytics(
    *,
    parameter: str,
    unit: str,
    values: list[float],
    acceptable_limit: str,
    permissible_limit: str,
    latest_status: Optional[str],
    direction_hint: str,
) -> dict[str, Any]:
    if not values:
        return {
            "parameter": parameter,
            "unit": unit,
            "count": 0,
            "latest": None,
            "previous": None,
            "difference": None,
            "min": None,
            "max": None,
            "avg": None,
            "trend_indicator": "No data",
            "acceptable_limit": acceptable_limit,
            "permissible_limit": permissible_limit,
            "latest_status": None,
        }

    latest = values[-1]
    previous = values[-2] if len(values) >= 2 else None
    diff = round(latest - previous, 2) if previous is not None else None

    if previous is None:
        trend = "Single reading"
    elif parameter == "pH":
        dist_curr = 0.0 if 6.5 <= latest <= 8.5 else (6.5 - latest if latest < 6.5 else latest - 8.5)
        dist_prev = 0.0 if 6.5 <= previous <= 8.5 else (6.5 - previous if previous < 6.5 else previous - 8.5)
        if dist_curr < dist_prev - 0.05:
            trend = "Improving"
        elif dist_curr > dist_prev + 0.05:
            trend = "Deteriorating"
        else:
            trend = "Stable"
    else:
        tol = max(0.15 if parameter == "Turbidity" else 15.0, 0.05 * previous)
        if latest < previous - tol:
            trend = "Improving"
        elif latest > previous + tol:
            trend = "Deteriorating"
        else:
            trend = "Stable"

    return {
        "parameter": parameter,
        "unit": unit,
        "count": len(values),
        "latest": round(latest, 2),
        "previous": round(previous, 2) if previous is not None else None,
        "difference": diff,
        "min": round(min(values), 2),
        "max": round(max(values), 2),
        "avg": round(sum(values) / len(values), 2),
        "trend_indicator": trend,
        "acceptable_limit": acceptable_limit,
        "permissible_limit": permissible_limit,
        "latest_status": latest_status,
        "reference_note": direction_hint,
    }


def build_water_quality_analytics(
    db: Session,
    *,
    user_id: uuid.UUID,
    scoped_house_ids: Optional[list[uuid.UUID]],
    house_id: Optional[uuid.UUID] = None,
    water_source_id: Optional[uuid.UUID] = None,
    testing_method: Optional[str] = None,
    preset: Optional[str] = None,
    date_from: Optional[datetime] = None,
    date_to: Optional[datetime] = None,
) -> dict[str, Any]:
    resolved_from, resolved_to = resolve_preset_range(preset, date_from, date_to)

    if house_id:
        effective_ids = [house_id]
    else:
        effective_ids = scoped_house_ids

    test_q = db.query(WaterTest).options(
        joinedload(WaterTest.reading),
        joinedload(WaterTest.house),
    )
    if effective_ids is not None:
        test_q = test_q.filter(WaterTest.house_id.in_(effective_ids or [uuid.UUID(int=0)]))
    if water_source_id:
        test_q = test_q.filter(WaterTest.water_source_id == water_source_id)
    if testing_method:
        test_q = test_q.filter(WaterTest.testing_method == testing_method)
    if resolved_from:
        from_utc = _as_utc(resolved_from)
        test_q = test_q.filter(WaterTest.tested_at >= from_utc)
    if resolved_to:
        to_utc = _as_utc(resolved_to)
        test_q = test_q.filter(WaterTest.tested_at <= to_utc)

    tests = test_q.order_by(WaterTest.tested_at.asc(), WaterTest.created_at.asc()).all()

    # Keep only valid reading values; preserve missing readings as None instead of 0
    series_points: list[dict[str, Any]] = []
    ph_vals: list[float] = []
    turb_vals: list[float] = []
    tds_vals: list[float] = []

    for t in tests:
        r = t.reading
        valid = bool(r and r.is_valid)
        ph_v = round(r.ph, 2) if valid and r else None
        turb_v = round(r.turbidity_ntu, 2) if valid and r else None
        tds_v = round(r.tds_ppm, 1) if valid and r else None

        if ph_v is not None:
            ph_vals.append(ph_v)
        if turb_v is not None:
            turb_vals.append(turb_v)
        if tds_v is not None:
            tds_vals.append(tds_v)

        series_points.append(
            {
                "test_id": str(t.id),
                "test_code": t.test_code,
                "tested_at": _as_utc(t.tested_at).isoformat(),
                "date_label": _as_utc(t.tested_at).strftime("%Y-%m-%d %H:%M"),
                "house_id": str(t.house_id),
                "house_name": t.house.house_name if t.house else None,
                "water_source_id": str(t.water_source_id) if t.water_source_id else None,
                "water_source_label": t.water_source_label,
                "testing_method": t.testing_method,
                "data_source_type": t.data_source_type,
                "test_stage": t.test_stage,
                "overall_screening_result": t.overall_screening_result,
                "ph": ph_v,
                "turbidity_ntu": turb_v,
                "tds_ppm": tds_v,
            }
        )

    latest_test = tests[-1] if tests else None
    previous_test = tests[-2] if len(tests) >= 2 else None
    abnormal_count = sum(
        1 for t in tests if t.overall_screening_result != "Within acceptable limits"
    )

    unresolved_q = db.query(Notification).filter(
        Notification.user_id == user_id,
        Notification.is_read.is_(False),
    )
    if house_id:
        unresolved_q = unresolved_q.filter(Notification.house_id == house_id)
    unresolved_warnings = unresolved_q.count()

    latest_ph_eval = evaluate_ph(ph_vals[-1]) if ph_vals else None
    latest_turb_eval = evaluate_turbidity(turb_vals[-1]) if turb_vals else None
    latest_tds_eval = evaluate_tds(tds_vals[-1]) if tds_vals else None

    param_analysis = [
        _compute_param_analytics(
            parameter="pH",
            unit="pH units",
            values=ph_vals,
            acceptable_limit="6.5 – 8.5",
            permissible_limit="No relaxation",
            latest_status=latest_ph_eval.status if latest_ph_eval else None,
            direction_hint="Target: within 6.5–8.5",
        ),
        _compute_param_analytics(
            parameter="Turbidity",
            unit="NTU",
            values=turb_vals,
            acceptable_limit="1 NTU",
            permissible_limit="5 NTU",
            latest_status=latest_turb_eval.status if latest_turb_eval else None,
            direction_hint="Acceptable <= 1 NTU; permissible <= 5 NTU",
        ),
        _compute_param_analytics(
            parameter="TDS",
            unit="mg/L (ppm)",
            values=tds_vals,
            acceptable_limit="500 mg/L",
            permissible_limit="2,000 mg/L",
            latest_status=latest_tds_eval.status if latest_tds_eval else None,
            direction_hint="Acceptable <= 500 ppm; permissible <= 2,000 ppm",
        ),
    ]

    # Treatment Effectiveness Analytics from real TreatmentComparisons
    cmp_q = db.query(TreatmentComparison).options(
        joinedload(TreatmentComparison.house),
        joinedload(TreatmentComparison.treatment_record),
    )
    if effective_ids is not None:
        cmp_q = cmp_q.filter(TreatmentComparison.house_id.in_(effective_ids or [uuid.UUID(int=0)]))
    comparisons = cmp_q.order_by(TreatmentComparison.created_at.desc()).limit(20).all()

    treatment_effectiveness: list[dict[str, Any]] = []
    for cmp in comparisons:
        s = cmp.comparison_summary_json or {}
        assess = s.get("comparative_assessment", {})
        param_rows = assess.get("parameter_comparisons", [])
        retest_recommended = (
            cmp.post_treatment_screening_result != "Within acceptable limits"
            or cmp.overall_outcome in ("Partially Improved", "No Significant Change", "Deteriorated")
        )
        treatment_effectiveness.append(
            {
                "comparison_id": str(cmp.id),
                "comparison_code": cmp.comparison_code,
                "house_id": str(cmp.house_id),
                "house_name": cmp.house.house_name if cmp.house else None,
                "treatment_method": cmp.treatment_record.treatment_method if cmp.treatment_record else "Treatment",
                "treatment_status": cmp.treatment_record.status if cmp.treatment_record else "COMPLETED",
                "overall_outcome": cmp.overall_outcome,
                "post_treatment_screening_result": cmp.post_treatment_screening_result,
                "retest_recommended": retest_recommended,
                "created_at": cmp.created_at,
                "parameters": [
                    {
                        "parameter": pc.get("parameter"),
                        "unit": pc.get("unit"),
                        "initial_value": pc.get("original_value"),
                        "post_treatment_value": pc.get("post_treatment_value"),
                        "difference": pc.get("absolute_difference"),
                        "percentage_change": pc.get("percentage_change"),
                        "moved_closer_to_acceptable": pc.get("change_direction") == "Improved",
                        "change_direction": pc.get("change_direction"),
                    }
                    for pc in param_rows
                ],
            }
        )

    # Historical anomalies detected in scope
    anom_q = db.query(WaterQualityAnomaly)
    if effective_ids is not None:
        anom_q = anom_q.filter(WaterQualityAnomaly.house_id.in_(effective_ids or [uuid.UUID(int=0)]))
    if water_source_id:
        anom_q = anom_q.filter(WaterQualityAnomaly.water_source_id == water_source_id)
    anomalies = anom_q.order_by(WaterQualityAnomaly.current_tested_at.desc()).limit(25).all()

    # Available water sources in scope for dropdown filter
    src_q = db.query(WaterSource)
    if effective_ids is not None:
        src_q = src_q.filter(WaterSource.house_id.in_(effective_ids or [uuid.UUID(int=0)]))
    sources = src_q.order_by(WaterSource.source_name.asc()).all()

    return {
        "filters": {
            "house_id": str(house_id) if house_id else None,
            "water_source_id": str(water_source_id) if water_source_id else None,
            "testing_method": testing_method,
            "preset": preset,
            "date_from": resolved_from.isoformat() if resolved_from else None,
            "date_to": resolved_to.isoformat() if resolved_to else None,
        },
        "available_sources": [
            {
                "id": str(s.id),
                "house_id": str(s.house_id),
                "source_name": s.source_name,
                "source_type": s.source_type,
            }
            for s in sources
        ],
        "summary_cards": {
            "total_tests": len(tests),
            "latest_ph": ph_vals[-1] if ph_vals else None,
            "latest_turbidity_ntu": turb_vals[-1] if turb_vals else None,
            "latest_tds_ppm": tds_vals[-1] if tds_vals else None,
            "latest_tested_at": _as_utc(latest_test.tested_at).isoformat() if latest_test else None,
            "previous_tested_at": _as_utc(previous_test.tested_at).isoformat() if previous_test else None,
            "latest_screening_result": latest_test.overall_screening_result if latest_test else None,
            "abnormal_readings_count": abnormal_count,
            "unresolved_warnings_count": unresolved_warnings,
            "overall_trend_indicators": {
                pa["parameter"]: pa["trend_indicator"] for pa in param_analysis
            },
        },
        "reference_limits": {
            "ph": {"acceptable_min": 6.5, "acceptable_max": 8.5, "permissible": "No relaxation"},
            "turbidity": {"acceptable_max": 1.0, "permissible_max": 5.0, "unit": "NTU"},
            "tds": {"acceptable_max": 500.0, "permissible_max": 2000.0, "unit": "mg/L"},
        },
        "series": series_points,
        "parameter_analysis": param_analysis,
        "treatment_effectiveness": treatment_effectiveness,
        "anomalies": [serialize_anomaly(a) for a in anomalies],
        "limitation_notice": MANDATORY_LIMITATION_TEXT,
    }

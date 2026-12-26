"""Role-aware dashboard summaries and daily/weekly/monthly historical trends."""

import uuid
from collections import defaultdict
from datetime import datetime
from typing import Literal, Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session, joinedload

from app.core.deps import (
    get_accessible_house_ids,
    get_authorized_house,
    get_current_user,
    get_optional_org_id_header,
)
from app.database.session import get_db
from app.ml.model_adapter import model_adapter
from app.models.entities import (
    AuditLog,
    House,
    HouseMember,
    IoTDevice,
    Notification,
    Profile,
    TreatmentComparison,
    TreatmentRecord,
    WaterQualityAnomaly,
    WaterQualityReport,
    WaterSource,
    WaterTest,
)
from app.services.analytics_service import build_water_quality_analytics
from app.services.anomaly_service import serialize_anomaly
from app.services.water_test_service import serialize_water_test

router = APIRouter(tags=["Dashboard & Analytics"])


def _scoped_house_ids(
    db: Session,
    current_user: Profile,
    organization_id: Optional[uuid.UUID] = None,
) -> list[uuid.UUID]:
    return get_accessible_house_ids(db, current_user, organization_id=organization_id)


@router.get("/api/dashboard/summary")
def get_dashboard_summary(
    house_id: Optional[uuid.UUID] = Query(default=None),
    organization_id: Optional[uuid.UUID] = Query(default=None),
    header_org_id: Optional[uuid.UUID] = Depends(get_optional_org_id_header),
    date_from: Optional[datetime] = Query(default=None),
    date_to: Optional[datetime] = Query(default=None),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    scoped_ids = _scoped_house_ids(db, current_user, organization_id or header_org_id)
    if house_id:
        get_authorized_house(house_id, current_user, db)
        scoped_ids = [house_id]

    house_q = db.query(House)
    test_q = db.query(WaterTest).options(
        joinedload(WaterTest.house),
        joinedload(WaterTest.reading),
        joinedload(WaterTest.ml_prediction),
        joinedload(WaterTest.recommendation),
    )
    report_q = db.query(WaterQualityReport).options(joinedload(WaterQualityReport.house))
    device_q = db.query(IoTDevice)
    source_q = db.query(WaterSource)

    if scoped_ids is not None:
        if not scoped_ids:
            scoped_filter_ids = [uuid.UUID(int=0)]
        else:
            scoped_filter_ids = scoped_ids
        house_q = house_q.filter(House.id.in_(scoped_filter_ids))
        test_q = test_q.filter(WaterTest.house_id.in_(scoped_filter_ids))
        report_q = report_q.filter(WaterQualityReport.house_id.in_(scoped_filter_ids))
        device_q = device_q.filter(IoTDevice.house_id.in_(scoped_filter_ids))
        source_q = source_q.filter(WaterSource.house_id.in_(scoped_filter_ids))

    if date_from:
        test_q = test_q.filter(WaterTest.tested_at >= date_from)
        report_q = report_q.filter(WaterQualityReport.generated_at >= date_from)
    if date_to:
        test_q = test_q.filter(WaterTest.tested_at <= date_to)
        report_q = report_q.filter(WaterQualityReport.generated_at <= date_to)

    tests = test_q.order_by(WaterTest.tested_at.desc()).all()
    acceptable_count = sum(1 for t in tests if t.overall_screening_result == "Within acceptable limits")
    attention_count = sum(1 for t in tests if t.overall_screening_result == "Requires attention")
    outside_count = sum(1 for t in tests if t.overall_screening_result == "Outside reference limits")

    recent_reports = report_q.order_by(WaterQualityReport.generated_at.desc()).limit(5).all()
    unread_notifications = (
        db.query(Notification)
        .filter(Notification.user_id == current_user.id, Notification.is_read.is_(False))
        .count()
    )
    recent_notifications = (
        db.query(Notification)
        .filter(Notification.user_id == current_user.id)
        .order_by(Notification.created_at.desc())
        .limit(5)
        .all()
    )

    ml_status = model_adapter.get_status()

    # Treatment & Before-and-After comparison metrics
    trt_q = db.query(TreatmentRecord).options(joinedload(TreatmentRecord.house))
    cmp_q = db.query(TreatmentComparison).options(joinedload(TreatmentComparison.house))
    if scoped_ids is not None:
        trt_q = trt_q.filter(TreatmentRecord.house_id.in_(scoped_filter_ids))
        cmp_q = cmp_q.filter(TreatmentComparison.house_id.in_(scoped_filter_ids))

    treatments = trt_q.order_by(TreatmentRecord.treatment_date.desc()).all()
    comparisons = cmp_q.order_by(TreatmentComparison.created_at.desc()).all()
    compared_treatment_ids = {c.treatment_record_id for c in comparisons}
    pending_retests = [
        {
            "treatment_id": str(tr.id),
            "treatment_code": tr.treatment_code,
            "house_id": str(tr.house_id),
            "house_name": tr.house.house_name if tr.house else None,
            "treatment_method": tr.treatment_method,
            "treatment_date": tr.treatment_date,
        }
        for tr in treatments
        if tr.status in ("COMPLETED", "COMPLETED_VERIFIED", "COMPLETED_WARNING") and tr.id not in compared_treatment_ids
    ]

    summary: dict = {
        "role": current_user.role,
        "total_houses": house_q.count(),
        "total_water_sources": source_q.count(),
        "total_tests": len(tests),
        "total_reports": report_q.count(),
        "total_iot_devices": device_q.count(),
        "connected_iot_devices": device_q.filter(IoTDevice.status == "ONLINE").count(),
        "assessment_counts": {
            "acceptable": acceptable_count,
            "requires_attention": attention_count,
            "outside_limits": outside_count,
        },
        "latest_reading": serialize_water_test(tests[0]) if tests else None,
        "recent_tests": [serialize_water_test(t) for t in tests[:6]],
        "recent_reports": [
            {
                "id": str(r.id),
                "report_number": r.report_number,
                "house_name": r.house.house_name if r.house else None,
                "property_id": r.house.property_id if r.house else None,
                "overall_screening_result": r.overall_screening_result,
                "generated_at": r.generated_at,
            }
            for r in recent_reports
        ],
        "unread_notifications": unread_notifications,
        "recent_notifications": [
            {
                "id": str(n.id),
                "title": n.title,
                "message": n.message,
                "severity": n.severity,
                "is_read": n.is_read,
                "created_at": n.created_at,
            }
            for n in recent_notifications
        ],
        "ml_status": {
            "available": ml_status.available,
            "ml_status": ml_status.ml_status,
            "display_message": ml_status.display_message,
        },
        "has_sample_data": any(t.is_sample_data for t in tests),
        "treatment_summary": {
            "total_treatments": len(treatments),
            "recommendations_pending": sum(
                1
                for t in tests
                if t.overall_screening_result != "Within acceptable limits"
                and t.recommendation is not None
                and (getattr(t.recommendation, "decision_status", "PENDING") or "PENDING") == "PENDING"
            ),
            "in_progress_treatments": sum(
                1 for tr in treatments if tr.status in ("PLANNED", "IN_PROGRESS", "PENDING")
            ),
            "completed_treatments": sum(
                1 for tr in treatments if tr.status in ("COMPLETED", "COMPLETED_VERIFIED", "COMPLETED_WARNING")
            ),
            "pending_treatment_verifications": sum(
                1
                for tr in treatments
                if tr.verification_status
                in ("MATCH_WITH_WARNINGS", "TREATMENT_MISMATCH", "DOSAGE_NOT_VALIDATED", "INCOMPLETE_RECORD", "REQUIRES_REVIEW")
                or (
                    tr.status in ("COMPLETED", "COMPLETED_VERIFIED", "COMPLETED_WARNING")
                    and tr.id not in compared_treatment_ids
                )
            ),
            "pending_retests_count": len(pending_retests),
            "pending_retests": pending_retests[:5],
            "total_comparisons": len(comparisons),
            "improvement_counts": {
                "improved": sum(1 for c in comparisons if c.overall_outcome == "Improved"),
                "partially_improved": sum(1 for c in comparisons if c.overall_outcome == "Partially Improved"),
                "no_change": sum(1 for c in comparisons if c.overall_outcome == "No Significant Change"),
                "deteriorated": sum(1 for c in comparisons if c.overall_outcome == "Deteriorated"),
            },
            "recent_comparisons": [
                {
                    "id": str(c.id),
                    "comparison_code": c.comparison_code,
                    "house_name": c.house.house_name if c.house else None,
                    "overall_outcome": c.overall_outcome,
                    "post_treatment_screening_result": c.post_treatment_screening_result,
                    "created_at": c.created_at,
                }
                for c in comparisons[:5]
            ],
        },
    }

    if current_user.is_platform_super_admin:
        all_users = db.query(Profile).all()
        role_counts = {
            "admin": sum(1 for u in all_users if u.role == "admin"),
            "owner": sum(1 for u in all_users if u.role == "owner"),
            "tenant": sum(1 for u in all_users if u.role == "tenant"),
        }
        recent_audit = (
            db.query(AuditLog).order_by(AuditLog.created_at.desc()).limit(10).all()
        )
        summary["admin_stats"] = {
            "total_users": len(all_users),
            "active_users": sum(1 for u in all_users if u.is_active),
            "user_distribution": [
                {"role": "Admin", "count": role_counts["admin"]},
                {"role": "Owner", "count": role_counts["owner"]},
                {"role": "Tenant", "count": role_counts["tenant"]},
            ],
            "assessment_distribution": [
                {"category": "Within acceptable limits", "count": acceptable_count},
                {"category": "Requires attention", "count": attention_count},
                {"category": "Outside reference limits", "count": outside_count},
            ],
            "recent_activity": [
                {
                    "id": str(a.id),
                    "action": a.action,
                    "entity_type": a.entity_type,
                    "actor_role": a.actor_role,
                    "details": a.details,
                    "created_at": a.created_at,
                }
                for a in recent_audit
            ],
        }

    return summary


@router.get("/api/dashboard/trends")
def get_dashboard_trends(
    granularity: Literal["daily", "weekly", "monthly"] = Query(default="daily"),
    house_id: Optional[uuid.UUID] = Query(default=None),
    organization_id: Optional[uuid.UUID] = Query(default=None),
    header_org_id: Optional[uuid.UUID] = Depends(get_optional_org_id_header),
    date_from: Optional[datetime] = Query(default=None),
    date_to: Optional[datetime] = Query(default=None),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    scoped_ids = _scoped_house_ids(db, current_user, organization_id or header_org_id)
    if house_id:
        get_authorized_house(house_id, current_user, db, require_history_permission=True)
        scoped_ids = [house_id]

    query = db.query(WaterTest).options(joinedload(WaterTest.reading))
    if scoped_ids is not None:
        query = query.filter(WaterTest.house_id.in_(scoped_ids or [uuid.UUID(int=0)]))
    if date_from:
        query = query.filter(WaterTest.tested_at >= date_from)
    if date_to:
        query = query.filter(WaterTest.tested_at <= date_to)

    tests = query.order_by(WaterTest.tested_at.asc()).all()

    buckets: dict[str, dict] = defaultdict(
        lambda: {"ph": [], "turbidity": [], "tds": [], "count": 0, "simulated_count": 0}
    )

    for test in tests:
        if not test.reading:
            continue
        dt = test.tested_at
        if granularity == "daily":
            key = dt.strftime("%Y-%m-%d")
        elif granularity == "weekly":
            iso = dt.isocalendar()
            key = f"{iso.year}-W{iso.week:02d}"
        else:
            key = dt.strftime("%Y-%m")

        b = buckets[key]
        b["ph"].append(test.reading.ph)
        b["turbidity"].append(test.reading.turbidity_ntu)
        b["tds"].append(test.reading.tds_ppm)
        b["count"] += 1
        if test.data_source_type == "SIMULATED":
            b["simulated_count"] += 1

    series = []
    for period in sorted(buckets.keys()):
        b = buckets[period]
        series.append(
            {
                "period": period,
                "avg_ph": round(sum(b["ph"]) / len(b["ph"]), 2),
                "avg_turbidity_ntu": round(sum(b["turbidity"]) / len(b["turbidity"]), 2),
                "avg_tds_ppm": round(sum(b["tds"]) / len(b["tds"]), 1),
                "test_count": b["count"],
                "simulated_count": b["simulated_count"],
            }
        )

    return {
        "granularity": granularity,
        "points": series,
    }


@router.get("/api/analytics/trends")
def get_water_quality_analytics(
    house_id: Optional[uuid.UUID] = Query(default=None),
    organization_id: Optional[uuid.UUID] = Query(default=None),
    header_org_id: Optional[uuid.UUID] = Depends(get_optional_org_id_header),
    water_source_id: Optional[uuid.UUID] = Query(default=None),
    testing_method: Optional[Literal["MANUAL", "IOT"]] = Query(default=None),
    preset: Optional[Literal["7d", "30d", "3m", "6m", "custom", "all"]] = Query(default=None),
    date_from: Optional[datetime] = Query(default=None),
    date_to: Optional[datetime] = Query(default=None),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    scoped_ids = _scoped_house_ids(db, current_user, organization_id or header_org_id)
    if house_id:
        get_authorized_house(house_id, current_user, db, require_history_permission=True)
        scoped_ids = [house_id]

    return build_water_quality_analytics(
        db,
        user_id=current_user.id,
        scoped_house_ids=scoped_ids,
        house_id=house_id,
        water_source_id=water_source_id,
        testing_method=testing_method,
        preset=preset,
        date_from=date_from,
        date_to=date_to,
    )


@router.get("/api/analytics/anomalies")
def get_water_quality_anomalies(
    house_id: Optional[uuid.UUID] = Query(default=None),
    organization_id: Optional[uuid.UUID] = Query(default=None),
    header_org_id: Optional[uuid.UUID] = Depends(get_optional_org_id_header),
    water_source_id: Optional[uuid.UUID] = Query(default=None),
    parameter: Optional[str] = Query(default=None),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    scoped_ids = _scoped_house_ids(db, current_user, organization_id or header_org_id)
    if house_id:
        get_authorized_house(house_id, current_user, db, require_history_permission=True)
        scoped_ids = [house_id]

    q = db.query(WaterQualityAnomaly)
    if scoped_ids is not None:
        q = q.filter(WaterQualityAnomaly.house_id.in_(scoped_ids or [uuid.UUID(int=0)]))
    if water_source_id:
        q = q.filter(WaterQualityAnomaly.water_source_id == water_source_id)
    if parameter:
        q = q.filter(WaterQualityAnomaly.parameter == parameter)

    rows = q.order_by(WaterQualityAnomaly.current_tested_at.desc()).limit(100).all()
    return [serialize_anomaly(r) for r in rows]

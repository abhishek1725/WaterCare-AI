"""In-app smart notification service with deduplication, cooldowns, and email adapter stub."""

from __future__ import annotations

import logging
import uuid
from datetime import datetime, timedelta, timezone
from typing import Optional

from sqlalchemy.orm import Session, joinedload

from app.models.entities import (
    House,
    IoTDevice,
    Notification,
    TreatmentComparison,
    TreatmentRecord,
    WaterTest,
)

logger = logging.getLogger("watercare.notifications")


class EmailNotificationAdapter:
    """Placeholder interface for future SMTP / Resend email alerts."""

    def send_email(self, recipient_email: str, subject: str, body: str) -> str:
        logger.debug("Email adapter stub invoked for %s (%s)", recipient_email, subject)
        return "NOT_CONFIGURED"


email_adapter = EmailNotificationAdapter()


def _as_utc(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def create_notification(
    db: Session,
    *,
    user_id: uuid.UUID,
    notification_type: str,
    title: str,
    message: str,
    severity: str = "info",
    category: str = "WATER_QUALITY",
    dedup_key: Optional[str] = None,
    dedup_cooldown_hours: Optional[int] = None,
    link_path: Optional[str] = None,
    house_id: Optional[uuid.UUID] = None,
    test_id: Optional[uuid.UUID] = None,
    report_id: Optional[uuid.UUID] = None,
    iot_device_id: Optional[uuid.UUID] = None,
    treatment_id: Optional[uuid.UUID] = None,
    organization_id: Optional[uuid.UUID] = None,
    scope: str = "USER",
) -> Notification:
    """Create an in-app notification, skipping duplicates within the active/cooldown window."""
    if dedup_key:
        existing_q = db.query(Notification).filter(
            Notification.user_id == user_id,
            Notification.dedup_key == dedup_key,
        )
        unread_match = existing_q.filter(Notification.is_read.is_(False)).first()
        if unread_match:
            return unread_match

        if dedup_cooldown_hours and dedup_cooldown_hours > 0:
            cutoff = datetime.now(timezone.utc) - timedelta(hours=dedup_cooldown_hours)
            recent_match = (
                existing_q.filter(Notification.created_at >= cutoff)
                .order_by(Notification.created_at.desc())
                .first()
            )
            if recent_match:
                return recent_match

    resolved_link = link_path
    if not resolved_link:
        if test_id:
            resolved_link = f"/tests/{test_id}"
        elif report_id:
            resolved_link = f"/reports/{report_id}/preview"
        elif iot_device_id:
            resolved_link = "/iot/monitoring"
        elif treatment_id:
            resolved_link = "/treatments"
        elif house_id:
            resolved_link = f"/houses/{house_id}"

    notification = Notification(
        user_id=user_id,
        house_id=house_id,
        test_id=test_id,
        report_id=report_id,
        iot_device_id=iot_device_id,
        treatment_id=treatment_id,
        organization_id=organization_id,
        scope=scope,
        category=category,
        dedup_key=dedup_key,
        link_path=resolved_link,
        notification_type=notification_type,
        severity=severity,
        title=title,
        message=message,
        email_status="NOT_CONFIGURED",
    )
    db.add(notification)
    return notification


def evaluate_smart_alerts(
    db: Session,
    *,
    house_ids: Optional[list[uuid.UUID]] = None,
    now_override: Optional[datetime] = None,
) -> list[Notification]:
    """Proactively inspect tests, treatments, and IoT devices to raise deduplicated smart alerts.

    Distinguishes water-quality warnings, treatment follow-ups, and IoT device connectivity/
    calibration notices without flooding users with identical repeated alerts.
    """
    now = now_override or datetime.now(timezone.utc)
    if now.tzinfo is None:
        now = now.replace(tzinfo=timezone.utc)

    created_or_found: list[Notification] = []

    house_q = db.query(House)
    if house_ids is not None:
        if not house_ids:
            return []
        house_q = house_q.filter(House.id.in_(house_ids))
    houses = house_q.all()
    if not houses:
        return []

    scoped_ids = [h.id for h in houses]
    house_map = {h.id: h for h in houses}

    # 1. Abnormal tests missing any treatment record
    recent_abnormal_tests = (
        db.query(WaterTest)
        .filter(
            WaterTest.house_id.in_(scoped_ids),
            WaterTest.overall_screening_result != "Within acceptable limits",
            WaterTest.test_stage == "INITIAL",
        )
        .order_by(WaterTest.tested_at.desc())
        .limit(25)
        .all()
    )
    treated_test_ids = {
        row[0]
        for row in db.query(TreatmentRecord.original_test_id)
        .filter(TreatmentRecord.house_id.in_(scoped_ids))
        .all()
    }
    for t in recent_abnormal_tests:
        if t.id not in treated_test_ids:
            house = house_map.get(t.house_id)
            if not house:
                continue
            notif = create_notification(
                db,
                user_id=house.owner_id,
                house_id=house.id,
                test_id=t.id,
                category="TREATMENT",
                notification_type="TREATMENT_NOT_RECORDED",
                severity="warning" if t.overall_screening_result == "Requires attention" else "critical",
                dedup_key=f"trt-missing:{t.id}",
                dedup_cooldown_hours=24,
                link_path=f"/treatments?houseId={house.id}&testId={t.id}",
                title=f"Treatment not yet recorded: {house.house_name}",
                message=(
                    f"Test {t.test_code} was flagged '{t.overall_screening_result}', "
                    "and no treatment action has been logged yet."
                ),
            )
            created_or_found.append(notif)

    # 2. Pending / unverified / overdue post-treatment verifications
    treatments = (
        db.query(TreatmentRecord)
        .options(joinedload(TreatmentRecord.original_test))
        .filter(TreatmentRecord.house_id.in_(scoped_ids))
        .order_by(TreatmentRecord.treatment_date.desc())
        .limit(50)
        .all()
    )
    compared_trt_ids = {
        row[0]
        for row in db.query(TreatmentComparison.treatment_record_id)
        .filter(TreatmentComparison.house_id.in_(scoped_ids))
        .all()
    }

    for tr in treatments:
        house = house_map.get(tr.house_id)
        if not house:
            continue

        if tr.status in ("PLANNED", "PENDING", "IN_PROGRESS", "REQUIRES_REVIEW"):
            notif = create_notification(
                db,
                user_id=house.owner_id,
                house_id=house.id,
                test_id=tr.original_test_id,
                treatment_id=tr.id,
                category="TREATMENT",
                notification_type="TREATMENT_PENDING",
                severity="warning" if tr.status == "REQUIRES_REVIEW" else "info",
                dedup_key=f"trt-pending:{tr.id}:{tr.status}",
                dedup_cooldown_hours=24,
                link_path="/treatments",
                title=f"Treatment requires follow-up ({tr.status}): {house.house_name}",
                message=(
                    f"Treatment {tr.treatment_code} ({tr.treatment_method}) currently has status '{tr.status}'."
                ),
            )
            created_or_found.append(notif)

        if tr.verification_status in ("TREATMENT_MISMATCH", "DOSAGE_NOT_VALIDATED", "INCOMPLETE_RECORD"):
            notif = create_notification(
                db,
                user_id=house.owner_id,
                house_id=house.id,
                test_id=tr.original_test_id,
                treatment_id=tr.id,
                category="TREATMENT",
                notification_type="TREATMENT_VALIDATION_WARNING",
                severity="warning",
                dedup_key=f"trt-verify-warn:{tr.id}:{tr.verification_status}",
                dedup_cooldown_hours=24,
                link_path="/treatments",
                title=f"Treatment verification warning: {tr.treatment_code}",
                message=tr.verification_summary or f"Verification flagged '{tr.verification_status}'.",
            )
            created_or_found.append(notif)

        is_completed = tr.status in ("COMPLETED", "COMPLETED_VERIFIED", "COMPLETED_WARNING")
        if is_completed and tr.id not in compared_trt_ids and tr.post_treatment_test_id is None:
            trt_dt = _as_utc(tr.treatment_date)
            age_hours = (now - trt_dt).total_seconds() / 3600.0
            if age_hours >= 48.0:
                notif = create_notification(
                    db,
                    user_id=house.owner_id,
                    house_id=house.id,
                    test_id=tr.original_test_id,
                    treatment_id=tr.id,
                    category="TREATMENT",
                    notification_type="OVERDUE_POST_TREATMENT_TEST",
                    severity="warning",
                    dedup_key=f"trt-overdue-retest:{tr.id}",
                    dedup_cooldown_hours=24,
                    link_path=f"/treatments/{tr.id}/post-test",
                    title=f"Post-treatment verification overdue: {house.house_name}",
                    message=(
                        f"Completed treatment {tr.treatment_code} ({tr.treatment_method}) has had no "
                        f"post-treatment retest for {int(age_hours)} hours."
                    ),
                )
                created_or_found.append(notif)

    # 3. IoT device connectivity, no recent readings, and calibration overdue alerts
    devices = db.query(IoTDevice).filter(IoTDevice.house_id.in_(scoped_ids)).all()
    for dev in devices:
        house = house_map.get(dev.house_id)
        if not house:
            continue
        threshold_mins = max(
            1,
            getattr(dev, "disconnect_threshold_minutes", 15) or 15,
            (getattr(dev, "expected_interval_minutes", 15) or 15) * 2,
        )
        if dev.last_seen_at:
            last_seen = _as_utc(dev.last_seen_at)
            if (now - last_seen) > timedelta(minutes=threshold_mins):
                if dev.status == "ONLINE":
                    dev.status = "DISCONNECTED"
                notif = create_notification(
                    db,
                    user_id=house.owner_id,
                    house_id=house.id,
                    iot_device_id=dev.id,
                    category="IOT_DEVICE",
                    notification_type="NO_RECENT_READINGS",
                    severity="warning",
                    dedup_key=f"iot-stale:{dev.id}:{last_seen.strftime('%Y%m%d%H')}",
                    dedup_cooldown_hours=6,
                    link_path="/iot/monitoring",
                    title=f"IoT connectivity notice: {dev.device_name} (No recent readings)",
                    message=(
                        f"Device {dev.device_uid} has not reported telemetry within its {threshold_mins}-minute "
                        f"threshold (last seen {last_seen.strftime('%Y-%m-%d %H:%M UTC')}). "
                        "This is a device connectivity issue, not a confirmed water-quality alert."
                    ),
                )
                created_or_found.append(notif)

        if dev.last_calibrated_at:
            cal_dt = _as_utc(dev.last_calibrated_at)
            cal_days = getattr(dev, "calibration_interval_days", 30) or 30
            if (now - cal_dt) > timedelta(days=cal_days):
                notif = create_notification(
                    db,
                    user_id=house.owner_id,
                    house_id=house.id,
                    iot_device_id=dev.id,
                    category="IOT_DEVICE",
                    notification_type="CALIBRATION_OVERDUE",
                    severity="warning",
                    dedup_key=f"iot-cal:{dev.id}:{cal_dt.strftime('%Y%m%d')}",
                    dedup_cooldown_hours=48,
                    link_path="/iot/devices",
                    title=f"Sensor calibration overdue: {dev.device_name}",
                    message=(
                        f"Device {dev.device_uid} exceeded its {cal_days}-day calibration schedule "
                        f"(last calibrated {cal_dt.strftime('%Y-%m-%d')}). Recalibrate pH/turbidity/TDS probes."
                    ),
                )
                created_or_found.append(notif)

    db.flush()
    return created_or_found

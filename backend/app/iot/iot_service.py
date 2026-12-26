"""IoT ingestion, device authentication, validation, deduplication, and simulation."""

from __future__ import annotations

import math
import random
from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.core.security import hash_api_key
from app.models.entities import House, IoTDevice, WaterReading, WaterSource, WaterTest
from app.services.audit_service import record_audit_log
from app.services.notification_service import create_notification
from app.services.water_test_service import execute_and_persist_water_test

DISCONNECT_THRESHOLD_MINUTES = 15


def validate_iot_reading_bounds(ph: float, turbidity_ntu: float, tds_ppm: float) -> tuple[bool, str]:
    """Check physical sensor plausibility and reject corrupted/out-of-range frames."""
    vals = (ph, turbidity_ntu, tds_ppm)
    if any(not isinstance(v, (int, float)) or isinstance(v, bool) or not math.isfinite(v) for v in vals):
        return False, "Non-finite sensor reading rejected."
    if ph < 0.0 or ph > 14.0:
        return False, f"Invalid pH reading ({ph}); must be between 0.0 and 14.0."
    if turbidity_ntu < 0.0 or turbidity_ntu > 4000.0:
        return False, f"Invalid turbidity reading ({turbidity_ntu} NTU); must be 0 to 4000 NTU."
    if tds_ppm < 0.0 or tds_ppm > 10000.0:
        return False, f"Invalid TDS reading ({tds_ppm} ppm); must be 0 to 10000 ppm."
    return True, "Valid sensor reading."


def validate_device_timestamp(recorded_at: Optional[datetime]) -> datetime:
    """Validate IoT reading timestamp (reject extreme future skew or stale timestamps)."""
    now = datetime.now(timezone.utc)
    if recorded_at is None:
        return now
    ts = recorded_at if recorded_at.tzinfo else recorded_at.replace(tzinfo=timezone.utc)
    if ts > now + timedelta(minutes=5):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Sensor timestamp cannot be more than 5 minutes in the future.",
        )
    if ts < now - timedelta(days=30):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Sensor timestamp is older than 30 days and cannot be ingested as live telemetry.",
        )
    return ts


def authenticate_iot_device(db: Session, device_uid: str, raw_api_key: Optional[str]) -> IoTDevice:
    if not raw_api_key:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing X-Device-API-Key header.",
        )
    device = db.query(IoTDevice).filter(IoTDevice.device_uid == device_uid).first()
    if not device or device.api_key_hash != hash_api_key(raw_api_key):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid IoT device credentials.",
        )
    return device


def ingest_iot_payload(
    db: Session,
    *,
    device: IoTDevice,
    ph: float,
    turbidity_ntu: float,
    tds_ppm: float,
    sample_quantity_liters: float,
    treatment_quantity_liters: float,
    recorded_at: Optional[datetime],
    is_simulated: bool,
    reading_sequence: Optional[str],
    test_stage: str = "INITIAL",
    original_test_id=None,
) -> tuple[Optional[WaterTest], bool, str]:
    """Process an incoming IoT telemetry packet with dedup and invalid-reading protection."""
    if not getattr(device, "is_active", True) or device.status == "INACTIVE":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This IoT device is currently deactivated and cannot ingest readings.",
        )
    ts = validate_device_timestamp(recorded_at)
    house = db.query(House).filter(House.id == device.house_id).first()
    if not house:
        raise HTTPException(status_code=404, detail="Associated house not found.")

    water_source = (
        db.query(WaterSource).filter(WaterSource.id == device.water_source_id).first()
        if device.water_source_id
        else None
    )

    dedup_key = (
        f"{device.device_uid}:{reading_sequence}"
        if reading_sequence
        else f"{device.device_uid}:{ts.isoformat()}:{ph:.3f}:{turbidity_ntu:.3f}:{tds_ppm:.2f}"
    )

    import hashlib

    dedup_hash = hashlib.sha256(dedup_key.encode("utf-8")).hexdigest()
    existing = db.query(WaterTest).filter(WaterTest.dedup_hash == dedup_hash).first()
    if existing:
        return existing, True, "Duplicate sensor reading ignored (idempotent)."

    device.last_seen_at = datetime.now(timezone.utc)
    device.status = "ONLINE"
    effective_simulated = bool(is_simulated or device.is_simulated)
    data_source_type = "SIMULATED" if effective_simulated else "REAL_IOT"

    is_valid, reason = validate_iot_reading_bounds(ph, turbidity_ntu, tds_ppm)
    if not is_valid:
        device.consecutive_error_count = (getattr(device, "consecutive_error_count", 0) or 0) + 1
        device.status = "ERROR"
        create_notification(
            db,
            user_id=house.owner_id,
            house_id=house.id,
            iot_device_id=device.id,
            category="IOT_DEVICE",
            dedup_key=f"iot-invalid:{device.id}:{datetime.now(timezone.utc).strftime('%Y%m%d%H')}",
            dedup_cooldown_hours=1,
            notification_type="INVALID_SENSOR_READING",
            severity="warning",
            title=f"Invalid sensor reading rejected ({device.device_name})",
            message=f"{reason} Source: {data_source_type}. (Device error, not water-quality deterioration.)",
        )
        if device.consecutive_error_count >= 3:
            create_notification(
                db,
                user_id=house.owner_id,
                house_id=house.id,
                iot_device_id=device.id,
                category="IOT_DEVICE",
                dedup_key=f"iot-repeat-err:{device.id}",
                dedup_cooldown_hours=6,
                notification_type="REPEATED_SENSOR_ERRORS",
                severity="critical",
                title=f"Repeated sensor errors: {device.device_name}",
                message=(
                    f"Device {device.device_uid} produced {device.consecutive_error_count} consecutive invalid "
                    "sensor packets. Inspect wiring and probe calibration."
                ),
            )
        record_audit_log(
            db,
            actor_user_id=device.owner_id,
            actor_role="iot_device",
            action="IOT_INVALID_READING_REJECTED",
            entity_type="iot_device",
            entity_id=str(device.id),
            details={"reason": reason, "device_uid": device.device_uid, "data_source_type": data_source_type},
        )
        db.commit()
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=reason)

    device.consecutive_error_count = 0

    test_record = execute_and_persist_water_test(
        db,
        house=house,
        actor_user_id=device.owner_id,
        actor_role="owner",
        ph=ph,
        turbidity_ntu=turbidity_ntu,
        tds_ppm=tds_ppm,
        sample_quantity_liters=sample_quantity_liters,
        treatment_quantity_liters=treatment_quantity_liters,
        testing_method="IOT",
        data_source_type=data_source_type,
        tested_at=ts,
        water_source=water_source,
        iot_device_id=device.id,
        notes=f"Ingested from IoT device {device.device_uid} ({data_source_type}).",
        dedup_key=dedup_key,
        is_sample_data=effective_simulated,
        test_stage=test_stage,
        original_test_id=original_test_id,
    )
    return test_record, False, "IoT reading ingested and assessed."


def refresh_disconnected_devices(db: Session) -> list[IoTDevice]:
    """Mark stale ONLINE devices as DISCONNECTED using configurable thresholds and raise notifications."""
    now = datetime.now(timezone.utc)
    stale = (
        db.query(IoTDevice)
        .filter(IoTDevice.status == "ONLINE", IoTDevice.last_seen_at.isnot(None))
        .all()
    )
    flagged: list[IoTDevice] = []
    for dev in stale:
        last_seen = dev.last_seen_at
        if last_seen and last_seen.tzinfo is None:
            last_seen = last_seen.replace(tzinfo=timezone.utc)
        threshold_mins = max(
            1,
            getattr(dev, "disconnect_threshold_minutes", DISCONNECT_THRESHOLD_MINUTES) or DISCONNECT_THRESHOLD_MINUTES,
            (getattr(dev, "expected_interval_minutes", DISCONNECT_THRESHOLD_MINUTES) or DISCONNECT_THRESHOLD_MINUTES) * 2,
        )
        cutoff = now - timedelta(minutes=threshold_mins)
        if last_seen and last_seen < cutoff:
            dev.status = "DISCONNECTED"
            create_notification(
                db,
                user_id=dev.owner_id,
                house_id=dev.house_id,
                iot_device_id=dev.id,
                category="IOT_DEVICE",
                dedup_key=f"iot-disconnect:{dev.id}:{last_seen.strftime('%Y%m%d%H')}",
                dedup_cooldown_hours=6,
                notification_type="SENSOR_DISCONNECTED",
                severity="warning",
                title=f"IoT sensor disconnected: {dev.device_name}",
                message=(
                    f"Device {dev.device_uid} has not reported telemetry within its {threshold_mins}-minute "
                    f"window (last seen {last_seen.strftime('%Y-%m-%d %H:%M UTC')}). "
                    "This is a connectivity notice, not a water-quality warning."
                ),
            )
            flagged.append(dev)
    if flagged:
        db.commit()
    return flagged


def generate_simulated_values(scenario: str) -> tuple[float, float, float]:
    """Produce clearly marked simulated telemetry values for pre-hardware testing."""
    chosen = scenario
    if chosen == "random":
        chosen = random.choices(["normal", "attention", "outside"], weights=[0.55, 0.3, 0.15], k=1)[0]

    if chosen == "normal":
        return (
            round(random.uniform(6.8, 7.8), 2),
            round(random.uniform(0.2, 0.9), 2),
            round(random.uniform(180.0, 440.0), 1),
        )
    if chosen == "attention":
        return (
            round(random.uniform(6.7, 8.2), 2),
            round(random.uniform(1.4, 4.4), 2),
            round(random.uniform(560.0, 1450.0), 1),
        )
    if chosen == "outside":
        return (
            round(random.choice([random.uniform(5.2, 6.2), random.uniform(8.8, 9.5)]), 2),
            round(random.uniform(5.5, 14.0), 2),
            round(random.uniform(2100.0, 2900.0), 1),
        )
    # invalid
    return (16.2, -2.5, -100.0)

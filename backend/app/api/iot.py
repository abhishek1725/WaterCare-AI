"""IoT device registration, ESP32 ingestion, status monitoring, and simulation endpoints."""

import secrets
import uuid
from typing import Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Query, status
from sqlalchemy.orm import Session, joinedload

from app.core.deps import get_authorized_house, get_current_user
from app.core.security import generate_device_api_key
from app.database.session import get_db
from app.iot.iot_service import (
    authenticate_iot_device,
    generate_simulated_values,
    ingest_iot_payload,
    refresh_disconnected_devices,
)
from app.models.entities import House, HouseMember, IoTDevice, Profile, TreatmentRecord
from app.services.comparison_service import create_treatment_comparison
from app.schemas.schemas import (
    IoTDeviceOut,
    IoTDeviceRegisterRequest,
    IoTDeviceRegisterResponse,
    IoTReadingIngestRequest,
    IoTSimulateRequest,
    WaterTestOut,
)
from app.services.audit_service import record_audit_log
from app.services.water_test_service import serialize_water_test

router = APIRouter(prefix="/api/iot", tags=["IoT & Sensor Simulation"])


def _serialize_device(dev: IoTDevice) -> IoTDeviceOut:
    return IoTDeviceOut(
        id=dev.id,
        house_id=dev.house_id,
        house_name=dev.house.house_name if dev.house else None,
        property_id=dev.house.property_id if dev.house else None,
        water_source_id=dev.water_source_id,
        owner_id=dev.owner_id,
        device_uid=dev.device_uid,
        device_name=dev.device_name,
        hardware_type=dev.hardware_type,
        firmware_version=dev.firmware_version,
        api_key_prefix=dev.api_key_prefix,
        status=dev.status,
        is_simulated=dev.is_simulated,
        last_seen_at=dev.last_seen_at,
        created_at=dev.created_at,
    )


@router.post("/devices/register", response_model=IoTDeviceRegisterResponse, status_code=status.HTTP_201_CREATED)
def register_iot_device(
    payload: IoTDeviceRegisterRequest,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    house = get_authorized_house(payload.house_id, current_user, db, require_owner_or_admin=True)
    device_uid = (
        payload.device_uid.strip()
        if payload.device_uid
        else f"ESP32-{secrets.token_hex(3).upper()}"
    )
    if db.query(IoTDevice).filter(IoTDevice.device_uid == device_uid).first():
        raise HTTPException(status_code=409, detail="Device UID already registered.")

    raw_key, prefix, key_hash = generate_device_api_key()
    device = IoTDevice(
        house_id=house.id,
        water_source_id=payload.water_source_id,
        owner_id=house.owner_id,
        device_uid=device_uid,
        device_name=payload.device_name.strip(),
        hardware_type=payload.hardware_type.strip(),
        api_key_hash=key_hash,
        api_key_prefix=prefix,
        status="PROVISIONED",
        is_simulated=payload.is_simulated,
    )
    db.add(device)
    db.flush()

    record_audit_log(
        db,
        actor_user_id=current_user.id,
        actor_role=current_user.role,
        action="IOT_DEVICE_REGISTERED",
        entity_type="iot_device",
        entity_id=str(device.id),
        details={"device_uid": device.device_uid, "is_simulated": device.is_simulated},
    )
    db.commit()
    loaded = (
        db.query(IoTDevice)
        .options(joinedload(IoTDevice.house))
        .filter(IoTDevice.id == device.id)
        .first()
    )
    return IoTDeviceRegisterResponse(device=_serialize_device(loaded), api_key=raw_key)


@router.get("/devices", response_model=list[IoTDeviceOut])
def list_iot_devices(
    house_id: Optional[uuid.UUID] = Query(default=None),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    refresh_disconnected_devices(db)
    query = db.query(IoTDevice).options(joinedload(IoTDevice.house))
    if current_user.role == "owner":
        query = query.filter(IoTDevice.owner_id == current_user.id)
    elif current_user.role == "tenant":
        member_house_ids = (
            db.query(HouseMember.house_id)
            .filter(HouseMember.user_id == current_user.id)
            .subquery()
        )
        query = query.filter(IoTDevice.house_id.in_(member_house_ids))

    if house_id:
        get_authorized_house(house_id, current_user, db)
        query = query.filter(IoTDevice.house_id == house_id)

    devices = query.order_by(IoTDevice.created_at.desc()).all()
    return [_serialize_device(d) for d in devices]


@router.post("/readings")
def ingest_iot_reading(
    payload: IoTReadingIngestRequest,
    x_device_api_key: Optional[str] = Header(default=None, alias="X-Device-API-Key"),
    db: Session = Depends(get_db),
):
    """Hardware-ready HTTP REST ingestion endpoint for ESP32 / IoT sensor nodes."""
    device = authenticate_iot_device(db, payload.device_uid.strip(), x_device_api_key)

    treatment = None
    if payload.treatment_record_id:
        treatment = (
            db.query(TreatmentRecord)
            .options(joinedload(TreatmentRecord.house), joinedload(TreatmentRecord.original_test))
            .filter(TreatmentRecord.id == payload.treatment_record_id)
            .first()
        )
        if not treatment or treatment.house_id != device.house_id:
            raise HTTPException(
                status_code=400,
                detail="Treatment record does not belong to this IoT device's property.",
            )
        if treatment.status != "COMPLETED":
            raise HTTPException(
                status_code=400,
                detail="Treatment record must be COMPLETED before ingesting a post-treatment reading.",
            )

    test_record, was_duplicate, msg = ingest_iot_payload(
        db,
        device=device,
        ph=payload.ph,
        turbidity_ntu=payload.turbidity_ntu,
        tds_ppm=payload.tds_ppm,
        sample_quantity_liters=payload.sample_quantity_liters,
        treatment_quantity_liters=payload.treatment_quantity_liters,
        recorded_at=payload.recorded_at,
        is_simulated=payload.is_simulated,
        reading_sequence=payload.reading_sequence,
        test_stage="POST_TREATMENT" if treatment else "INITIAL",
        original_test_id=treatment.original_test_id if treatment else None,
    )

    comparison_id = None
    if treatment and test_record and not was_duplicate:
        comp = create_treatment_comparison(
            db,
            house=treatment.house,
            original_test=treatment.original_test,
            treatment=treatment,
            post_test=test_record,
            actor_user_id=device.owner_id,
            actor_role="owner",
        )
        comparison_id = str(comp.id)

    return {
        "status": "duplicate_ignored" if was_duplicate else "ingested",
        "message": msg,
        "test_id": str(test_record.id) if test_record else None,
        "test_code": test_record.test_code if test_record else None,
        "data_source_type": test_record.data_source_type if test_record else None,
        "overall_screening_result": test_record.overall_screening_result if test_record else None,
        "comparison_id": comparison_id,
    }


@router.post("/simulate", response_model=WaterTestOut)
def trigger_simulated_reading(
    payload: IoTSimulateRequest,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Trigger a clearly labelled SIMULATED sensor reading from the dashboard."""
    device = db.query(IoTDevice).filter(IoTDevice.id == payload.device_id).first()
    if not device:
        raise HTTPException(status_code=404, detail="IoT device not found.")
    house = get_authorized_house(device.house_id, current_user, db, require_owner_or_admin=True)

    treatment = None
    if payload.treatment_record_id:
        treatment = (
            db.query(TreatmentRecord)
            .options(joinedload(TreatmentRecord.original_test))
            .filter(TreatmentRecord.id == payload.treatment_record_id)
            .first()
        )
        if not treatment or treatment.house_id != house.id:
            raise HTTPException(
                status_code=400,
                detail="Treatment record does not belong to this property.",
            )
        if treatment.status != "COMPLETED":
            raise HTTPException(
                status_code=400,
                detail="Treatment record must be COMPLETED before running a post-treatment test.",
            )

    ph, turb, tds = generate_simulated_values(payload.scenario)
    test_record, _, _ = ingest_iot_payload(
        db,
        device=device,
        ph=ph,
        turbidity_ntu=turb,
        tds_ppm=tds,
        sample_quantity_liters=1.0,
        treatment_quantity_liters=payload.treatment_quantity_liters,
        recorded_at=None,
        is_simulated=True,
        reading_sequence=secrets.token_hex(8),
        test_stage="POST_TREATMENT" if treatment else "INITIAL",
        original_test_id=treatment.original_test_id if treatment else None,
    )
    if treatment and test_record:
        create_treatment_comparison(
            db,
            house=house,
            original_test=treatment.original_test,
            treatment=treatment,
            post_test=test_record,
            actor_user_id=current_user.id,
            actor_role=current_user.role,
        )
    from sqlalchemy.orm import joinedload as jl
    from app.models.entities import WaterTest

    full_test = (
        db.query(WaterTest)
        .options(
            jl(WaterTest.house),
            jl(WaterTest.reading),
            jl(WaterTest.ml_prediction),
            jl(WaterTest.recommendation),
        )
        .filter(WaterTest.id == test_record.id)
        .first()
    )
    return serialize_water_test(full_test)


@router.post("/devices/check-status")
def check_disconnected_devices(
    current_user: Profile = Depends(get_current_user),  # noqa: ARG001
    db: Session = Depends(get_db),
):
    flagged = refresh_disconnected_devices(db)
    return {
        "checked": True,
        "newly_disconnected_count": len(flagged),
        "device_uids": [d.device_uid for d in flagged],
    }

"""Treatment records, post-treatment retesting, and Before-and-After comparison endpoints."""

import secrets
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session, joinedload

from app.core.config import get_settings
from app.core.deps import get_authorized_house, get_current_user
from app.database.session import get_db
from app.iot.iot_service import generate_simulated_values, ingest_iot_payload
from app.models.entities import (
    House,
    HouseMember,
    IoTDevice,
    Profile,
    TreatmentComparison,
    TreatmentRecord,
    WaterSource,
    WaterTest,
)
from app.schemas.schemas import (
    PostTreatmentTestRequest,
    TreatmentComparisonOut,
    TreatmentRecordCreateRequest,
    TreatmentRecordOut,
    TreatmentRecordUpdateRequest,
)
from app.services.audit_service import record_audit_log
from app.services.comparison_service import create_treatment_comparison, serialize_comparison
from app.services.notification_service import create_notification
from app.services.water_test_service import execute_and_persist_water_test

router = APIRouter(tags=["Treatments & Comparisons"])


def _generate_treatment_code() -> str:
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d")
    return f"WCTRT-{stamp}-{secrets.token_hex(3).upper()}"


def _serialize_treatment(tr: TreatmentRecord, db: Session) -> TreatmentRecordOut:
    comps = (
        db.query(TreatmentComparison.id)
        .filter(TreatmentComparison.treatment_record_id == tr.id)
        .order_by(TreatmentComparison.created_at.desc())
        .all()
    )
    return TreatmentRecordOut(
        id=tr.id,
        treatment_code=tr.treatment_code,
        house_id=tr.house_id,
        house_name=tr.house.house_name if tr.house else None,
        property_id=tr.house.property_id if tr.house else None,
        original_test_id=tr.original_test_id,
        original_test_code=tr.original_test.test_code if tr.original_test else None,
        post_treatment_test_id=tr.post_treatment_test_id,
        recorded_by=tr.recorded_by,
        treatment_method=tr.treatment_method,
        target_parameter=tr.target_parameter,
        treatment_description=tr.treatment_description,
        treatment_quantity_liters=tr.treatment_quantity_liters,
        treatment_date=tr.treatment_date,
        status=tr.status,
        performed_by=tr.performed_by,
        materials_used=tr.materials_used,
        notes=tr.notes,
        supporting_document_filename=tr.supporting_document_filename,
        comparison_count=len(comps),
        latest_comparison_id=comps[0][0] if comps else None,
        created_at=tr.created_at,
    )


@router.post("/api/treatments", response_model=TreatmentRecordOut, status_code=status.HTTP_201_CREATED)
def create_treatment_record(
    payload: TreatmentRecordCreateRequest,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    house = get_authorized_house(payload.house_id, current_user, db, require_owner_or_admin=True)
    orig_test = db.query(WaterTest).filter(WaterTest.id == payload.original_test_id).first()
    if not orig_test:
        raise HTTPException(status_code=404, detail="Original water test not found.")
    if orig_test.house_id != house.id:
        raise HTTPException(
            status_code=400,
            detail="Original water test does not belong to the selected property.",
        )

    treatment_dt = payload.treatment_date or datetime.now(timezone.utc)
    if treatment_dt.tzinfo is None:
        treatment_dt = treatment_dt.replace(tzinfo=timezone.utc)

    record = TreatmentRecord(
        treatment_code=_generate_treatment_code(),
        house_id=house.id,
        original_test_id=orig_test.id,
        recorded_by=current_user.id,
        treatment_method=payload.treatment_method.strip(),
        target_parameter=payload.target_parameter.strip(),
        treatment_description=payload.treatment_description.strip(),
        treatment_quantity_liters=payload.treatment_quantity_liters,
        treatment_date=treatment_dt,
        status=payload.status,
        performed_by=payload.performed_by.strip(),
        materials_used=payload.materials_used.strip(),
        notes=payload.notes.strip(),
    )
    db.add(record)
    db.flush()

    if payload.status == "COMPLETED":
        create_notification(
            db,
            user_id=house.owner_id,
            house_id=house.id,
            test_id=orig_test.id,
            notification_type="PENDING_RETEST",
            severity="info",
            title=f"Post-treatment retest pending: {house.house_name}",
            message=(
                f"Treatment {record.treatment_code} ({record.treatment_method}) recorded as COMPLETED "
                f"for test {orig_test.test_code}. Perform a post-treatment water test to verify results."
            ),
        )

    record_audit_log(
        db,
        actor_user_id=current_user.id,
        actor_role=current_user.role,
        action="TREATMENT_RECORD_CREATED",
        entity_type="treatment_record",
        entity_id=str(record.id),
        details={
            "treatment_code": record.treatment_code,
            "house_id": str(house.id),
            "original_test_id": str(orig_test.id),
            "status": record.status,
        },
    )
    db.commit()
    loaded = (
        db.query(TreatmentRecord)
        .options(joinedload(TreatmentRecord.house), joinedload(TreatmentRecord.original_test))
        .filter(TreatmentRecord.id == record.id)
        .first()
    )
    return _serialize_treatment(loaded, db)


@router.get("/api/treatments", response_model=list[TreatmentRecordOut])
def list_treatments(
    house_id: Optional[uuid.UUID] = Query(default=None),
    original_test_id: Optional[uuid.UUID] = Query(default=None),
    status_filter: Optional[str] = Query(default=None, alias="status"),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(TreatmentRecord).options(
        joinedload(TreatmentRecord.house), joinedload(TreatmentRecord.original_test)
    )
    if current_user.role == "owner":
        owned_ids = db.query(House.id).filter(House.owner_id == current_user.id).subquery()
        query = query.filter(TreatmentRecord.house_id.in_(owned_ids))
    elif current_user.role == "tenant":
        member_ids = (
            db.query(HouseMember.house_id)
            .filter(HouseMember.user_id == current_user.id, HouseMember.can_view_history.is_(True))
            .subquery()
        )
        query = query.filter(TreatmentRecord.house_id.in_(member_ids))

    if house_id:
        get_authorized_house(house_id, current_user, db, require_history_permission=True)
        query = query.filter(TreatmentRecord.house_id == house_id)
    if original_test_id:
        query = query.filter(TreatmentRecord.original_test_id == original_test_id)
    if status_filter:
        query = query.filter(TreatmentRecord.status == status_filter)

    rows = query.order_by(TreatmentRecord.treatment_date.desc()).all()
    return [_serialize_treatment(r, db) for r in rows]


@router.get("/api/treatments/{treatment_id}", response_model=TreatmentRecordOut)
def get_treatment(
    treatment_id: uuid.UUID,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    tr = (
        db.query(TreatmentRecord)
        .options(joinedload(TreatmentRecord.house), joinedload(TreatmentRecord.original_test))
        .filter(TreatmentRecord.id == treatment_id)
        .first()
    )
    if not tr:
        raise HTTPException(status_code=404, detail="Treatment record not found.")
    get_authorized_house(tr.house_id, current_user, db, require_history_permission=True)
    return _serialize_treatment(tr, db)


@router.patch("/api/treatments/{treatment_id}", response_model=TreatmentRecordOut)
def update_treatment(
    treatment_id: uuid.UUID,
    payload: TreatmentRecordUpdateRequest,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    tr = (
        db.query(TreatmentRecord)
        .options(joinedload(TreatmentRecord.house), joinedload(TreatmentRecord.original_test))
        .filter(TreatmentRecord.id == treatment_id)
        .first()
    )
    if not tr:
        raise HTTPException(status_code=404, detail="Treatment record not found.")
    house = get_authorized_house(tr.house_id, current_user, db, require_owner_or_admin=True)

    prev_status = tr.status
    changes: dict[str, dict] = {}
    for field in (
        "treatment_method",
        "target_parameter",
        "treatment_description",
        "treatment_quantity_liters",
        "treatment_date",
        "status",
        "performed_by",
        "materials_used",
        "notes",
    ):
        val = getattr(payload, field)
        if val is not None:
            cleaned = val.strip() if isinstance(val, str) else val
            old_val = getattr(tr, field)
            if old_val != cleaned:
                changes[field] = {"from": str(old_val), "to": str(cleaned)}
            setattr(tr, field, cleaned)

    if prev_status != "COMPLETED" and tr.status == "COMPLETED":
        create_notification(
            db,
            user_id=house.owner_id,
            house_id=house.id,
            test_id=tr.original_test_id,
            notification_type="PENDING_RETEST",
            severity="info",
            title=f"Post-treatment retest pending: {house.house_name}",
            message=f"Treatment {tr.treatment_code} marked COMPLETED. Perform a post-treatment test.",
        )

    record_audit_log(
        db,
        actor_user_id=current_user.id,
        actor_role=current_user.role,
        action="TREATMENT_RECORD_UPDATED",
        entity_type="treatment_record",
        entity_id=str(tr.id),
        details={"status": tr.status, "changes": changes},
    )
    db.commit()
    db.refresh(tr)
    return _serialize_treatment(tr, db)


ALLOWED_DOC_EXTS = {".pdf", ".png", ".jpg", ".jpeg", ".webp"}


@router.post("/api/treatments/{treatment_id}/document", response_model=TreatmentRecordOut)
async def upload_treatment_document(
    treatment_id: uuid.UUID,
    file: UploadFile = File(...),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Attach an optional supporting document or image to a treatment record."""
    tr = (
        db.query(TreatmentRecord)
        .options(joinedload(TreatmentRecord.house), joinedload(TreatmentRecord.original_test))
        .filter(TreatmentRecord.id == treatment_id)
        .first()
    )
    if not tr:
        raise HTTPException(status_code=404, detail="Treatment record not found.")
    get_authorized_house(tr.house_id, current_user, db, require_owner_or_admin=True)

    orig_name = Path(file.filename or "document").name
    ext = Path(orig_name).suffix.lower()
    if ext not in ALLOWED_DOC_EXTS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file type '{ext}'. Allowed: {', '.join(sorted(ALLOWED_DOC_EXTS))}",
        )

    content = await file.read()
    if len(content) > 5 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Supporting document must be 5 MB or smaller.")

    settings = get_settings()
    stored_name = f"{tr.id}_{secrets.token_hex(4)}{ext}"
    dest = settings.resolved_treatment_docs_dir / stored_name
    dest.write_bytes(content)

    tr.supporting_document_filename = orig_name
    tr.supporting_document_path = str(dest)
    record_audit_log(
        db,
        actor_user_id=current_user.id,
        actor_role=current_user.role,
        action="TREATMENT_DOCUMENT_UPLOADED",
        entity_type="treatment_record",
        entity_id=str(tr.id),
        details={"filename": orig_name},
    )
    db.commit()
    db.refresh(tr)
    return _serialize_treatment(tr, db)


@router.get("/api/treatments/{treatment_id}/document")
def download_treatment_document(
    treatment_id: uuid.UUID,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    tr = db.query(TreatmentRecord).filter(TreatmentRecord.id == treatment_id).first()
    if not tr or not tr.supporting_document_path:
        raise HTTPException(status_code=404, detail="No supporting document found for this treatment.")
    get_authorized_house(tr.house_id, current_user, db, require_history_permission=True)
    path = Path(tr.supporting_document_path)
    if not path.exists():
        raise HTTPException(status_code=404, detail="Document file is missing from storage.")
    return FileResponse(path=str(path), filename=tr.supporting_document_filename or path.name)


@router.post(
    "/api/treatments/{treatment_id}/post-test",
    response_model=TreatmentComparisonOut,
    status_code=status.HTTP_201_CREATED,
)
def perform_post_treatment_test(
    treatment_id: uuid.UUID,
    payload: PostTreatmentTestRequest,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Record a post-treatment test (MANUAL or IOT) and compute Before-and-After Comparison."""
    tr = (
        db.query(TreatmentRecord)
        .options(joinedload(TreatmentRecord.house), joinedload(TreatmentRecord.original_test))
        .filter(TreatmentRecord.id == treatment_id)
        .first()
    )
    if not tr:
        raise HTTPException(status_code=404, detail="Treatment record not found.")

    house = get_authorized_house(tr.house_id, current_user, db, require_owner_or_admin=True)
    orig_test = tr.original_test
    if not orig_test or orig_test.house_id != house.id:
        raise HTTPException(status_code=400, detail="Linked original test is invalid for this house.")

    if tr.status != "COMPLETED":
        raise HTTPException(
            status_code=400,
            detail="Treatment record must be marked COMPLETED before running a post-treatment test.",
        )

    treatment_qty = payload.treatment_quantity_liters or tr.treatment_quantity_liters
    water_source = (
        db.query(WaterSource).filter(WaterSource.id == orig_test.water_source_id).first()
        if orig_test.water_source_id
        else None
    )

    if payload.reading_mode == "IOT":
        if not payload.iot_device_id:
            raise HTTPException(
                status_code=422,
                detail="Please select an IoT device for IoT post-treatment reading collection.",
            )
        device = db.query(IoTDevice).filter(IoTDevice.id == payload.iot_device_id).first()
        if not device or device.house_id != house.id:
            raise HTTPException(
                status_code=400,
                detail="Selected IoT device does not belong to this property.",
            )
        if payload.simulate_iot or (
            payload.ph is None and payload.turbidity_ntu is None and payload.tds_ppm is None
        ):
            ph_val, turb_val, tds_val = generate_simulated_values(payload.iot_scenario)
            post_test, _, _ = ingest_iot_payload(
                db,
                device=device,
                ph=ph_val,
                turbidity_ntu=turb_val,
                tds_ppm=tds_val,
                sample_quantity_liters=payload.sample_quantity_liters,
                treatment_quantity_liters=treatment_qty,
                recorded_at=payload.tested_at,
                is_simulated=True,
                reading_sequence=secrets.token_hex(8),
                test_stage="POST_TREATMENT",
                original_test_id=orig_test.id,
            )
        else:
            if payload.ph is None or payload.turbidity_ntu is None or payload.tds_ppm is None:
                raise HTTPException(
                    status_code=422,
                    detail="All three parameters (pH, turbidity_ntu, tds_ppm) are required.",
                )
            post_test, _, _ = ingest_iot_payload(
                db,
                device=device,
                ph=payload.ph,
                turbidity_ntu=payload.turbidity_ntu,
                tds_ppm=payload.tds_ppm,
                sample_quantity_liters=payload.sample_quantity_liters,
                treatment_quantity_liters=treatment_qty,
                recorded_at=payload.tested_at,
                is_simulated=device.is_simulated,
                reading_sequence=secrets.token_hex(8),
                test_stage="POST_TREATMENT",
                original_test_id=orig_test.id,
            )
    else:
        if payload.ph is None or payload.turbidity_ntu is None or payload.tds_ppm is None:
            raise HTTPException(
                status_code=422,
                detail="pH, turbidity_ntu, and tds_ppm are required for manual post-treatment testing.",
            )
        post_test = execute_and_persist_water_test(
            db,
            house=house,
            actor_user_id=current_user.id,
            actor_role=current_user.role,
            ph=payload.ph,
            turbidity_ntu=payload.turbidity_ntu,
            tds_ppm=payload.tds_ppm,
            sample_quantity_liters=payload.sample_quantity_liters,
            treatment_quantity_liters=treatment_qty,
            testing_method="MANUAL",
            data_source_type="MANUAL",
            tested_at=payload.tested_at,
            water_source=water_source,
            water_source_label=orig_test.water_source_label,
            notes=payload.notes.strip() or f"Post-treatment retest for {tr.treatment_code}",
            test_stage="POST_TREATMENT",
            original_test_id=orig_test.id,
        )

    comparison = create_treatment_comparison(
        db,
        house=house,
        original_test=orig_test,
        treatment=tr,
        post_test=post_test,
        actor_user_id=current_user.id,
        actor_role=current_user.role,
    )
    loaded = (
        db.query(TreatmentComparison)
        .options(joinedload(TreatmentComparison.house))
        .filter(TreatmentComparison.id == comparison.id)
        .first()
    )
    return serialize_comparison(loaded, db)


@router.get("/api/comparisons", response_model=list[TreatmentComparisonOut])
def list_comparisons(
    house_id: Optional[uuid.UUID] = Query(default=None),
    original_test_id: Optional[uuid.UUID] = Query(default=None),
    treatment_record_id: Optional[uuid.UUID] = Query(default=None),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(TreatmentComparison).options(joinedload(TreatmentComparison.house))
    if current_user.role == "owner":
        owned_ids = db.query(House.id).filter(House.owner_id == current_user.id).subquery()
        query = query.filter(TreatmentComparison.house_id.in_(owned_ids))
    elif current_user.role == "tenant":
        member_ids = (
            db.query(HouseMember.house_id)
            .filter(
                HouseMember.user_id == current_user.id,
                (HouseMember.can_view_history.is_(True)) | (HouseMember.can_download_reports.is_(True)),
            )
            .subquery()
        )
        query = query.filter(TreatmentComparison.house_id.in_(member_ids))

    if house_id:
        get_authorized_house(house_id, current_user, db)
        query = query.filter(TreatmentComparison.house_id == house_id)
    if original_test_id:
        query = query.filter(TreatmentComparison.original_test_id == original_test_id)
    if treatment_record_id:
        query = query.filter(TreatmentComparison.treatment_record_id == treatment_record_id)

    comps = query.order_by(TreatmentComparison.created_at.desc()).all()
    return [serialize_comparison(c, db) for c in comps]


@router.get("/api/comparisons/{comparison_id}", response_model=TreatmentComparisonOut)
def get_comparison(
    comparison_id: uuid.UUID,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    comp = (
        db.query(TreatmentComparison)
        .options(joinedload(TreatmentComparison.house))
        .filter(TreatmentComparison.id == comparison_id)
        .first()
    )
    if not comp:
        raise HTTPException(status_code=404, detail="Treatment comparison not found.")
    get_authorized_house(comp.house_id, current_user, db)
    return serialize_comparison(comp, db)

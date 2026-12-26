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
from app.core.deps import (
    get_accessible_house_ids,
    get_authorized_house,
    get_current_user,
    get_optional_org_id_header,
)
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
    TreatmentVerificationPreviewRequest,
)
from app.services.audit_service import record_audit_log
from app.services.comparison_service import create_treatment_comparison, serialize_comparison
from app.services.notification_service import create_notification
from app.services.treatment_verification_service import (
    get_material_catalog_for_client,
    get_recommendation_context_for_test,
    verify_treatment_against_recommendation,
)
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
        water_volume_liters=getattr(tr, "water_volume_liters", None) or tr.treatment_quantity_liters,
        treatment_date=tr.treatment_date,
        status=tr.status,
        performed_by=tr.performed_by,
        materials_used=tr.materials_used,
        material_name=getattr(tr, "material_name", "") or "",
        material_quantity=getattr(tr, "material_quantity", None),
        material_unit=getattr(tr, "material_unit", "") or "",
        dosage_reference=getattr(tr, "dosage_reference", "") or "",
        notes=tr.notes,
        supporting_document_filename=tr.supporting_document_filename,
        verification_status=getattr(tr, "verification_status", "UNVERIFIED") or "UNVERIFIED",
        verification_score=getattr(tr, "verification_score", None),
        verification_summary=getattr(tr, "verification_summary", "") or "",
        recommendation_snapshot_json=getattr(tr, "recommendation_snapshot_json", None) or {},
        verification_findings_json=getattr(tr, "verification_findings_json", None) or {},
        alternative_explanation=getattr(tr, "alternative_explanation", "") or "",
        warning_acknowledged=bool(getattr(tr, "warning_acknowledged", False)),
        acknowledged_by=getattr(tr, "acknowledged_by", None),
        acknowledged_at=getattr(tr, "acknowledged_at", None),
        comparison_count=len(comps),
        latest_comparison_id=comps[0][0] if comps else None,
        created_at=tr.created_at,
    )


@router.get("/api/treatments/catalog")
def get_treatment_catalog(current_user: Profile = Depends(get_current_user)):  # noqa: ARG001
    """Return controlled treatment methods, allowed units, and recognized materials."""
    return get_material_catalog_for_client()


@router.get("/api/treatments/recommendation-context/{test_id}")
def get_treatment_recommendation_context(
    test_id: uuid.UUID,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Retrieve original water test, BIS screening, and recommendation snapshot for the treatment form."""
    test = (
        db.query(WaterTest)
        .options(
            joinedload(WaterTest.reading),
            joinedload(WaterTest.recommendation),
            joinedload(WaterTest.house),
        )
        .filter(WaterTest.id == test_id)
        .first()
    )
    if not test:
        raise HTTPException(status_code=404, detail="Water test not found.")
    get_authorized_house(test.house_id, current_user, db, require_history_permission=True)
    return get_recommendation_context_for_test(test)


@router.post("/api/treatments/verify-preview")
def preview_treatment_verification(
    payload: TreatmentVerificationPreviewRequest,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Run live rule-based treatment verification without creating a database record."""
    house = get_authorized_house(payload.house_id, current_user, db, require_history_permission=True)
    orig_test = (
        db.query(WaterTest)
        .options(joinedload(WaterTest.reading), joinedload(WaterTest.recommendation))
        .filter(WaterTest.id == payload.original_test_id)
        .first()
    )
    if not orig_test:
        raise HTTPException(status_code=404, detail="Original water test not found.")
    if orig_test.house_id != house.id:
        raise HTTPException(
            status_code=400,
            detail="Original water test does not belong to the selected property.",
        )

    water_vol = payload.water_volume_liters or payload.treatment_quantity_liters
    res = verify_treatment_against_recommendation(
        test=orig_test,
        treatment_method=payload.treatment_method,
        target_parameter=payload.target_parameter,
        water_volume_liters=water_vol,
        treatment_date=payload.treatment_date,
        status=payload.status,
        material_name=payload.material_name,
        materials_used=payload.materials_used,
        material_quantity=payload.material_quantity,
        material_unit=payload.material_unit,
        performed_by=payload.performed_by,
        treatment_description=payload.treatment_description,
    )
    return {
        "recommendation": get_recommendation_context_for_test(orig_test),
        "verification": res.to_dict(),
    }


@router.post("/api/treatments", response_model=TreatmentRecordOut, status_code=status.HTTP_201_CREATED)
def create_treatment_record(
    payload: TreatmentRecordCreateRequest,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    house = get_authorized_house(payload.house_id, current_user, db, require_owner_or_admin=True)
    orig_test = (
        db.query(WaterTest)
        .options(joinedload(WaterTest.reading), joinedload(WaterTest.recommendation))
        .filter(WaterTest.id == payload.original_test_id)
        .first()
    )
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

    water_vol = payload.water_volume_liters or payload.treatment_quantity_liters
    effective_material = (payload.material_name or payload.materials_used or "").strip()
    effective_materials_used = (payload.materials_used or payload.material_name or "").strip()

    rec_snapshot = get_recommendation_context_for_test(orig_test)
    verification = verify_treatment_against_recommendation(
        test=orig_test,
        treatment_method=payload.treatment_method,
        target_parameter=payload.target_parameter,
        water_volume_liters=water_vol,
        treatment_date=treatment_dt,
        status=payload.status,
        material_name=payload.material_name,
        materials_used=effective_materials_used,
        material_quantity=payload.material_quantity,
        material_unit=payload.material_unit,
        performed_by=payload.performed_by,
        treatment_description=payload.treatment_description,
    )

    if verification.blocking_errors:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="; ".join(verification.blocking_errors),
        )

    if payload.enforce_verification and verification.requires_acknowledgement:
        if not payload.warning_acknowledged:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=(
                    f"{verification.mismatch_banner or verification.summary} "
                    "Acknowledge the validation warnings and provide an explanation before saving."
                ),
            )
        if verification.verification_status == "TREATMENT_MISMATCH" and not payload.alternative_explanation.strip():
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=(
                    "Alternative treatment explanation is required when saving a treatment that "
                    "mismatches the system recommendation."
                ),
            )

    final_status = payload.status
    if final_status == "COMPLETED" and verification.verification_status in (
        "TREATMENT_MISMATCH",
        "REQUIRES_REVIEW",
        "DOSAGE_NOT_VALIDATED",
    ) and payload.warning_acknowledged:
        final_status = "COMPLETED_WARNING"

    ack_at = datetime.now(timezone.utc) if payload.warning_acknowledged else None
    ack_by = current_user.id if payload.warning_acknowledged else None

    findings_payload = verification.to_dict()
    findings_payload["audit_history"] = [
        {
            "event": "CREATED",
            "actor_user_id": str(current_user.id),
            "actor_role": current_user.role,
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "verification_status": verification.verification_status,
            "status": final_status,
            "warning_acknowledged": payload.warning_acknowledged,
            "alternative_explanation": payload.alternative_explanation.strip(),
        }
    ]

    record = TreatmentRecord(
        treatment_code=_generate_treatment_code(),
        house_id=house.id,
        organization_id=house.organization_id,
        original_test_id=orig_test.id,
        recorded_by=current_user.id,
        treatment_method=payload.treatment_method.strip(),
        target_parameter=payload.target_parameter.strip(),
        treatment_description=payload.treatment_description.strip(),
        treatment_quantity_liters=water_vol,
        water_volume_liters=water_vol,
        treatment_date=treatment_dt,
        status=final_status,
        performed_by=payload.performed_by.strip(),
        materials_used=effective_materials_used,
        material_name=effective_material,
        material_quantity=payload.material_quantity,
        material_unit=payload.material_unit.strip(),
        dosage_reference=payload.dosage_reference.strip(),
        notes=payload.notes.strip(),
        verification_status=verification.verification_status,
        verification_score=verification.verification_score,
        verification_summary=verification.summary,
        recommendation_snapshot_json=rec_snapshot,
        verification_findings_json=findings_payload,
        alternative_explanation=payload.alternative_explanation.strip(),
        warning_acknowledged=payload.warning_acknowledged,
        acknowledged_by=ack_by,
        acknowledged_at=ack_at,
    )
    db.add(record)
    db.flush()

    if verification.verification_status in ("TREATMENT_MISMATCH", "DOSAGE_NOT_VALIDATED", "INCOMPLETE_RECORD"):
        create_notification(
            db,
            user_id=house.owner_id,
            house_id=house.id,
            test_id=orig_test.id,
            treatment_id=record.id,
            category="TREATMENT",
            dedup_key=f"trt-warn:{record.id}",
            notification_type="TREATMENT_VALIDATION_WARNING",
            severity="warning",
            link_path="/treatments",
            title=f"Treatment verification warning ({record.treatment_code})",
            message=verification.mismatch_banner or verification.summary,
        )

    if final_status in ("COMPLETED", "COMPLETED_VERIFIED", "COMPLETED_WARNING"):
        create_notification(
            db,
            user_id=house.owner_id,
            house_id=house.id,
            test_id=orig_test.id,
            treatment_id=record.id,
            category="TREATMENT",
            dedup_key=f"pending-retest:{record.id}",
            notification_type="PENDING_RETEST",
            severity="info",
            link_path=f"/treatments/{record.id}/post-test",
            title=f"Post-treatment retest pending: {house.house_name}",
            message=(
                f"Treatment {record.treatment_code} ({record.treatment_method}) recorded as {final_status} "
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
            "verification_status": record.verification_status,
            "warning_acknowledged": record.warning_acknowledged,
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
    organization_id: Optional[uuid.UUID] = Query(default=None),
    header_org_id: Optional[uuid.UUID] = Depends(get_optional_org_id_header),
    original_test_id: Optional[uuid.UUID] = Query(default=None),
    status_filter: Optional[str] = Query(default=None, alias="status"),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    allowed_ids = get_accessible_house_ids(
        db,
        current_user,
        organization_id=organization_id or header_org_id,
        require_history_permission=True,
    )
    query = (
        db.query(TreatmentRecord)
        .options(joinedload(TreatmentRecord.house), joinedload(TreatmentRecord.original_test))
        .filter(TreatmentRecord.house_id.in_(allowed_ids or [uuid.UUID(int=0)]))
    )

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
        "water_volume_liters",
        "treatment_date",
        "status",
        "performed_by",
        "materials_used",
        "material_name",
        "material_quantity",
        "material_unit",
        "dosage_reference",
        "notes",
        "alternative_explanation",
        "warning_acknowledged",
    ):
        val = getattr(payload, field)
        if val is not None:
            cleaned = val.strip() if isinstance(val, str) else val
            old_val = getattr(tr, field)
            if old_val != cleaned:
                changes[field] = {"from": str(old_val), "to": str(cleaned)}
            setattr(tr, field, cleaned)

    if payload.water_volume_liters is not None:
        tr.treatment_quantity_liters = payload.water_volume_liters
    elif payload.treatment_quantity_liters is not None:
        tr.water_volume_liters = payload.treatment_quantity_liters

    if payload.warning_acknowledged and not tr.acknowledged_at:
        tr.acknowledged_by = current_user.id
        tr.acknowledged_at = datetime.now(timezone.utc)

    # Re-evaluate verification against preserved original recommendation snapshot without overwriting it
    orig_test = (
        db.query(WaterTest)
        .options(joinedload(WaterTest.reading), joinedload(WaterTest.recommendation))
        .filter(WaterTest.id == tr.original_test_id)
        .first()
    )
    if orig_test:
        verification = verify_treatment_against_recommendation(
            test=orig_test,
            treatment_method=tr.treatment_method,
            target_parameter=tr.target_parameter,
            water_volume_liters=tr.water_volume_liters or tr.treatment_quantity_liters,
            treatment_date=tr.treatment_date,
            status=tr.status,
            material_name=tr.material_name,
            materials_used=tr.materials_used,
            material_quantity=tr.material_quantity,
            material_unit=tr.material_unit,
            performed_by=tr.performed_by,
            treatment_description=tr.treatment_description,
            has_supporting_document=bool(tr.supporting_document_filename),
        )
        if verification.blocking_errors:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="; ".join(verification.blocking_errors),
            )
        prev_findings = dict(tr.verification_findings_json or {})
        history = list(prev_findings.get("audit_history", []))
        history.append(
            {
                "event": "UPDATED",
                "actor_user_id": str(current_user.id),
                "actor_role": current_user.role,
                "timestamp": datetime.now(timezone.utc).isoformat(),
                "changes": changes,
                "verification_status": verification.verification_status,
                "status": tr.status,
            }
        )
        new_findings = verification.to_dict()
        new_findings["audit_history"] = history
        if "post_treatment_evidence" in prev_findings:
            new_findings["post_treatment_evidence"] = prev_findings["post_treatment_evidence"]
        tr.verification_status = verification.verification_status
        tr.verification_score = verification.verification_score
        tr.verification_summary = verification.summary
        tr.verification_findings_json = new_findings

    completed_statuses = ("COMPLETED", "COMPLETED_VERIFIED", "COMPLETED_WARNING")
    if prev_status not in completed_statuses and tr.status in completed_statuses:
        create_notification(
            db,
            user_id=house.owner_id,
            house_id=house.id,
            test_id=tr.original_test_id,
            treatment_id=tr.id,
            category="TREATMENT",
            dedup_key=f"pending-retest:{tr.id}",
            notification_type="PENDING_RETEST",
            severity="info",
            link_path=f"/treatments/{tr.id}/post-test",
            title=f"Post-treatment retest pending: {house.house_name}",
            message=f"Treatment {tr.treatment_code} marked {tr.status}. Perform a post-treatment test.",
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

    if tr.status not in ("COMPLETED", "COMPLETED_VERIFIED", "COMPLETED_WARNING"):
        raise HTTPException(
            status_code=400,
            detail="Treatment record must be marked completed before running a post-treatment test.",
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
    organization_id: Optional[uuid.UUID] = Query(default=None),
    header_org_id: Optional[uuid.UUID] = Depends(get_optional_org_id_header),
    original_test_id: Optional[uuid.UUID] = Query(default=None),
    treatment_record_id: Optional[uuid.UUID] = Query(default=None),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    allowed_ids = get_accessible_house_ids(
        db,
        current_user,
        organization_id=organization_id or header_org_id,
        require_history_permission=True,
    )
    query = (
        db.query(TreatmentComparison)
        .options(joinedload(TreatmentComparison.house))
        .filter(TreatmentComparison.house_id.in_(allowed_ids or [uuid.UUID(int=0)]))
    )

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

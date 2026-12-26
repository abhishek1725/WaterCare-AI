"""Water-quality testing, analysis preview, and ML status endpoints."""

import uuid
from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session, joinedload

from app.core.deps import (
    get_accessible_house_ids,
    get_authorized_house,
    get_current_user,
    get_optional_org_id_header,
)
from app.database.session import get_db
from app.ml.model_adapter import model_adapter
from app.models.entities import House, HouseMember, Profile, TreatmentRecord, WaterSource, WaterTest
from app.services.comparison_service import create_treatment_comparison
from app.schemas.schemas import (
    AnalysisPreviewOut,
    AnalysisPreviewRequest,
    MLPredictionOut,
    ModelStatusOut,
    RecommendationDecisionRequest,
    RecommendationOut,
    WaterTestCreateRequest,
    WaterTestOut,
)
from app.services.recommendation_service import generate_recommendations
from app.services.rule_engine import assess_water_quality
from app.services.water_test_service import execute_and_persist_water_test, serialize_water_test

router = APIRouter(tags=["Water Testing & Analysis"])


@router.post("/api/analysis", response_model=AnalysisPreviewOut)
def preview_analysis(
    payload: AnalysisPreviewRequest,
    current_user: Profile = Depends(get_current_user),  # noqa: ARG001
):
    """Run rule-based screening + ML placeholder check without persisting a record."""
    rule_result = assess_water_quality(
        ph=payload.ph,
        turbidity_ntu=payload.turbidity_ntu,
        tds_ppm=payload.tds_ppm,
    )
    ml_output = model_adapter.predict(
        ph=payload.ph,
        turbidity_ntu=payload.turbidity_ntu,
        tds_ppm=payload.tds_ppm,
    )
    rec_output = generate_recommendations(
        rule_result,
        ph=payload.ph,
        turbidity_ntu=payload.turbidity_ntu,
        tds_ppm=payload.tds_ppm,
        treatment_quantity_liters=payload.treatment_quantity_liters,
    )
    return AnalysisPreviewOut(
        rule_assessment=rule_result.to_dict(),
        ml_prediction=MLPredictionOut(
            ml_status=ml_output.ml_status,
            display_message=ml_output.display_message,
            validation_status=ml_output.validation_status,
            model_name=ml_output.model_name,
            model_version=ml_output.model_version,
            feature_order=ml_output.feature_order,
            predicted_label=ml_output.predicted_label,
            probability_score=ml_output.probability_score,
        ),
        recommendations=RecommendationOut(
            overall_category=rec_output.overall_category,
            treatment_quantity_liters=rec_output.treatment_quantity_liters,
            requires_lab_testing=rec_output.requires_lab_testing,
            summary=rec_output.summary,
            items=rec_output.items,
        ),
    )


@router.get("/api/model/status", response_model=ModelStatusOut)
def get_ml_model_status():
    """Return current ML integration status and expected feature contract."""
    status_info = model_adapter.get_status()
    return ModelStatusOut(**status_info.__dict__)


@router.post("/api/water-tests", response_model=WaterTestOut, status_code=status.HTTP_201_CREATED)
def create_water_test(
    payload: WaterTestCreateRequest,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    house = get_authorized_house(
        payload.house_id, current_user, db, require_owner_or_admin=True
    )

    water_source = None
    if payload.water_source_id:
        water_source = (
            db.query(WaterSource)
            .filter(WaterSource.id == payload.water_source_id, WaterSource.house_id == house.id)
            .first()
        )
        if not water_source:
            raise HTTPException(status_code=404, detail="Selected water source does not belong to this house.")

    if payload.test_stage == "POST_TREATMENT":
        if not payload.original_test_id or not payload.treatment_record_id:
            raise HTTPException(
                status_code=422,
                detail="original_test_id and treatment_record_id are required for POST_TREATMENT tests.",
            )
        orig_test = db.query(WaterTest).filter(WaterTest.id == payload.original_test_id).first()
        tr = db.query(TreatmentRecord).filter(TreatmentRecord.id == payload.treatment_record_id).first()
        if not orig_test or not tr:
            raise HTTPException(status_code=404, detail="Linked original test or treatment record not found.")
        if orig_test.house_id != house.id or tr.house_id != house.id:
            raise HTTPException(
                status_code=400,
                detail="Original test, treatment record, and post-treatment test must belong to the same property.",
            )
        if tr.original_test_id != orig_test.id:
            raise HTTPException(
                status_code=400,
                detail="Treatment record does not correspond to the selected original test.",
            )
    else:
        orig_test = None
        tr = None

    test_record = execute_and_persist_water_test(
        db,
        house=house,
        actor_user_id=current_user.id,
        actor_role=current_user.role,
        ph=payload.ph,
        turbidity_ntu=payload.turbidity_ntu,
        tds_ppm=payload.tds_ppm,
        sample_quantity_liters=payload.sample_quantity_liters,
        treatment_quantity_liters=payload.treatment_quantity_liters,
        testing_method=payload.testing_method,
        data_source_type="MANUAL" if payload.testing_method == "MANUAL" else "REAL_IOT",
        tested_at=payload.tested_at,
        water_source=water_source,
        water_source_label=payload.water_source_label,
        notes=payload.notes.strip(),
        test_stage=payload.test_stage,
        original_test_id=orig_test.id if orig_test else None,
        storage_facility_id=payload.storage_facility_id,
        sampling_point_id=payload.sampling_point_id,
    )
    if tr and orig_test:
        create_treatment_comparison(
            db,
            house=house,
            original_test=orig_test,
            treatment=tr,
            post_test=test_record,
            actor_user_id=current_user.id,
            actor_role=current_user.role,
        )
    loaded = (
        db.query(WaterTest)
        .options(
            joinedload(WaterTest.house),
            joinedload(WaterTest.reading),
            joinedload(WaterTest.ml_prediction),
            joinedload(WaterTest.recommendation),
        )
        .filter(WaterTest.id == test_record.id)
        .first()
    )
    return serialize_water_test(loaded)


def _authorized_tests_query(db: Session, current_user: Profile, organization_id: Optional[uuid.UUID] = None):
    query = db.query(WaterTest).options(
        joinedload(WaterTest.house),
        joinedload(WaterTest.reading),
        joinedload(WaterTest.ml_prediction),
        joinedload(WaterTest.recommendation),
    )
    allowed_ids = get_accessible_house_ids(
        db,
        current_user,
        organization_id=organization_id,
        require_history_permission=True,
    )
    return query.filter(WaterTest.house_id.in_(allowed_ids or [uuid.UUID(int=0)]))


@router.get("/api/water-tests", response_model=list[WaterTestOut])
def list_water_tests(
    house_id: Optional[uuid.UUID] = Query(default=None),
    organization_id: Optional[uuid.UUID] = Query(default=None),
    header_org_id: Optional[uuid.UUID] = Depends(get_optional_org_id_header),
    testing_method: Optional[str] = Query(default=None),
    data_source_type: Optional[str] = Query(default=None),
    screening_result: Optional[str] = Query(default=None),
    date_from: Optional[datetime] = Query(default=None),
    date_to: Optional[datetime] = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = _authorized_tests_query(db, current_user, organization_id or header_org_id)
    if house_id:
        get_authorized_house(house_id, current_user, db, require_history_permission=True)
        query = query.filter(WaterTest.house_id == house_id)
    if testing_method:
        query = query.filter(WaterTest.testing_method == testing_method)
    if data_source_type:
        query = query.filter(WaterTest.data_source_type == data_source_type)
    if screening_result:
        query = query.filter(WaterTest.overall_screening_result == screening_result)
    if date_from:
        query = query.filter(WaterTest.tested_at >= date_from)
    if date_to:
        query = query.filter(WaterTest.tested_at <= date_to)

    tests = query.order_by(WaterTest.tested_at.desc()).limit(limit).all()
    return [serialize_water_test(t) for t in tests]


@router.get("/api/water-tests/{test_id}", response_model=WaterTestOut)
def get_water_test(
    test_id: uuid.UUID,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    test = (
        db.query(WaterTest)
        .options(
            joinedload(WaterTest.house),
            joinedload(WaterTest.reading),
            joinedload(WaterTest.ml_prediction),
            joinedload(WaterTest.recommendation),
        )
        .filter(WaterTest.id == test_id)
        .first()
    )
    if not test:
        raise HTTPException(status_code=404, detail="Water test not found.")
    get_authorized_house(test.house_id, current_user, db, require_history_permission=True)
    return serialize_water_test(test)


@router.get("/api/houses/{house_id}/water-tests", response_model=list[WaterTestOut])
def list_house_water_tests(
    house_id: uuid.UUID,
    limit: int = Query(default=100, ge=1, le=500),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    get_authorized_house(house_id, current_user, db, require_history_permission=True)
    tests = (
        db.query(WaterTest)
        .options(
            joinedload(WaterTest.house),
            joinedload(WaterTest.reading),
            joinedload(WaterTest.ml_prediction),
            joinedload(WaterTest.recommendation),
        )
        .filter(WaterTest.house_id == house_id)
        .order_by(WaterTest.tested_at.desc())
        .limit(limit)
        .all()
    )
    return [serialize_water_test(t) for t in tests]


@router.post("/api/water-tests/{test_id}/recommendation/decision", response_model=RecommendationOut)
def record_recommendation_decision(
    test_id: uuid.UUID,
    payload: RecommendationDecisionRequest,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    from datetime import timezone
    from app.models.entities import Recommendation
    from app.services.audit_service import record_audit_log

    test = (
        db.query(WaterTest)
        .options(joinedload(WaterTest.recommendation))
        .filter(WaterTest.id == test_id)
        .first()
    )
    if not test:
        raise HTTPException(status_code=404, detail="Water test not found.")
    house = get_authorized_house(test.house_id, current_user, db, require_owner_or_admin=True)
    rec: Optional[Recommendation] = test.recommendation
    if not rec:
        raise HTTPException(status_code=404, detail="No recommendation record found for this test.")

    rec.decision_status = payload.decision_status
    rec.decision_notes = payload.decision_notes.strip()
    rec.decided_by = current_user.id
    rec.decided_at = datetime.now(timezone.utc)

    record_audit_log(
        db,
        actor_user_id=current_user.id,
        actor_role=current_user.role,
        action="RECOMMENDATION_DECISION_RECORDED",
        entity_type="recommendation",
        entity_id=str(rec.id),
        organization_id=house.organization_id,
        details={"test_id": str(test.id), "decision_status": rec.decision_status},
    )
    db.commit()
    db.refresh(rec)
    return RecommendationOut(
        overall_category=rec.overall_category,
        treatment_quantity_liters=rec.treatment_quantity_liters,
        requires_lab_testing=rec.requires_lab_testing,
        summary=rec.summary,
        items=rec.items,
        decision_status=rec.decision_status,
        decision_notes=rec.decision_notes,
        decided_at=rec.decided_at,
    )

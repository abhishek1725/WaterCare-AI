"""Core water-quality test creation and evaluation pipeline."""

import hashlib
import secrets
import uuid
from datetime import datetime, timezone
from typing import Optional

from sqlalchemy.orm import Session

from app.ml.model_adapter import model_adapter
from app.models.entities import (
    House,
    MLPrediction,
    Recommendation,
    WaterQualityAnomaly,
    WaterReading,
    WaterSource,
    WaterTest,
)
from app.services.anomaly_service import run_change_detection_for_test, serialize_anomaly
from app.services.audit_service import record_audit_log
from app.services.notification_service import create_notification
from app.services.recommendation_service import generate_recommendations
from app.services.rule_engine import assess_water_quality


def _generate_test_code() -> str:
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d")
    suffix = secrets.token_hex(3).upper()
    return f"WCT-{stamp}-{suffix}"


def execute_and_persist_water_test(
    db: Session,
    *,
    house: House,
    actor_user_id: uuid.UUID,
    actor_role: str,
    ph: float,
    turbidity_ntu: float,
    tds_ppm: float,
    sample_quantity_liters: float,
    treatment_quantity_liters: float,
    testing_method: str,
    data_source_type: str,
    tested_at: Optional[datetime] = None,
    water_source: Optional[WaterSource] = None,
    water_source_label: Optional[str] = None,
    iot_device_id: Optional[uuid.UUID] = None,
    notes: str = "",
    dedup_key: Optional[str] = None,
    is_sample_data: bool = False,
    test_stage: str = "INITIAL",
    original_test_id: Optional[uuid.UUID] = None,
    storage_facility_id: Optional[uuid.UUID] = None,
    sampling_point_id: Optional[uuid.UUID] = None,
) -> WaterTest:
    """Validate, assess via BIS rule engine + ML adapter, generate recommendations, and persist immutably."""
    resolved_tested_at = tested_at or datetime.now(timezone.utc)
    if resolved_tested_at.tzinfo is None:
        resolved_tested_at = resolved_tested_at.replace(tzinfo=timezone.utc)

    source_label = water_source_label or (water_source.source_type if water_source else house.water_source)

    # 1. Independent BIS IS 10500:2012 Rule-Based Assessment
    rule_result = assess_water_quality(ph=ph, turbidity_ntu=turbidity_ntu, tds_ppm=tds_ppm)
    rule_dict = rule_result.to_dict()

    # 2. Modular ML Adapter (Strictly 3 features; quantities are NEVER passed)
    ml_output = model_adapter.predict(ph=ph, turbidity_ntu=turbidity_ntu, tds_ppm=tds_ppm)

    # 3. Quantity-aware Recommendation Engine (non-arbitrary guidance)
    rec_output = generate_recommendations(
        rule_result,
        ph=ph,
        turbidity_ntu=turbidity_ntu,
        tds_ppm=tds_ppm,
        treatment_quantity_liters=treatment_quantity_liters,
        water_source=source_label,
    )

    dedup_hash = (
        hashlib.sha256(dedup_key.encode("utf-8")).hexdigest() if dedup_key else None
    )

    test_record = WaterTest(
        test_code=_generate_test_code(),
        house_id=house.id,
        organization_id=house.organization_id,
        site_id=house.site_id,
        storage_facility_id=storage_facility_id,
        sampling_point_id=sampling_point_id,
        water_source_id=water_source.id if water_source else None,
        user_id=actor_user_id,
        iot_device_id=iot_device_id,
        water_source_label=source_label,
        sample_quantity_liters=sample_quantity_liters,
        treatment_quantity_liters=treatment_quantity_liters,
        testing_method=testing_method,
        data_source_type=data_source_type,
        is_sample_data=is_sample_data,
        tested_at=resolved_tested_at,
        ml_status=ml_output.ml_status,
        overall_screening_result=rule_result.overall_screening_result,
        rule_assessment_summary=rule_dict,
        notes=notes,
        dedup_hash=dedup_hash,
        test_stage=test_stage,
        original_test_id=original_test_id,
    )
    db.add(test_record)
    db.flush()

    reading = WaterReading(
        test_id=test_record.id,
        house_id=house.id,
        iot_device_id=iot_device_id,
        ph=round(ph, 2),
        turbidity_ntu=round(turbidity_ntu, 2),
        tds_ppm=round(tds_ppm, 1),
        is_valid=True,
        validation_notes="Validated within instrument bounds.",
        data_source_type=data_source_type,
        recorded_at=resolved_tested_at,
    )
    db.add(reading)

    ml_row = MLPrediction(
        test_id=test_record.id,
        model_name=ml_output.model_name,
        model_version=ml_output.model_version,
        feature_order=ml_output.feature_order,
        ml_status=ml_output.ml_status,
        predicted_label=ml_output.predicted_label,
        probability_score=ml_output.probability_score,
        raw_output=ml_output.raw_output,
    )
    db.add(ml_row)

    rec_row = Recommendation(
        test_id=test_record.id,
        house_id=house.id,
        treatment_quantity_liters=rec_output.treatment_quantity_liters,
        overall_category=rec_output.overall_category,
        requires_lab_testing=rec_output.requires_lab_testing,
        summary=rec_output.summary,
        items=rec_output.items,
    )
    db.add(rec_row)

    # Notifications for owner
    source_tag = " [SIMULATED]" if data_source_type == "SIMULATED" else ""
    create_notification(
        db,
        user_id=house.owner_id,
        house_id=house.id,
        test_id=test_record.id,
        category="WATER_QUALITY",
        dedup_key=f"new-test:{test_record.id}",
        notification_type="NEW_WATER_TEST",
        severity="info",
        title=f"New water test recorded{source_tag}: {house.house_name}",
        message=(
            f"Test {test_record.test_code} ({testing_method}) completed for {house.property_id}. "
            f"Result: {rule_result.overall_screening_result}."
        ),
    )

    if rule_result.overall_screening_result == "Requires attention":
        create_notification(
            db,
            user_id=house.owner_id,
            house_id=house.id,
            test_id=test_record.id,
            category="WATER_QUALITY",
            dedup_key=f"attn:{test_record.id}",
            notification_type="ASSESSMENT_ATTENTION",
            severity="warning",
            title=f"Water screening requires attention: {house.house_name}",
            message=(
                f"Test {test_record.test_code} flagged parameter(s) in the BIS permissible "
                f"relaxation range (pH {ph:.2f}, Turbidity {turbidity_ntu:.2f} NTU, TDS {tds_ppm:.0f} ppm)."
            ),
        )
    elif rule_result.overall_screening_result == "Outside reference limits":
        create_notification(
            db,
            user_id=house.owner_id,
            house_id=house.id,
            test_id=test_record.id,
            category="WATER_QUALITY",
            dedup_key=f"outside:{test_record.id}",
            notification_type="OUTSIDE_LIMITS",
            severity="critical",
            title=f"Alert: Reading outside BIS limits ({house.house_name})",
            message=(
                f"Test {test_record.test_code} detected parameter(s) outside BIS reference limits "
                f"(pH {ph:.2f}, Turbidity {turbidity_ntu:.2f} NTU, TDS {tds_ppm:.0f} ppm). "
                "Accredited laboratory verification is advised."
            ),
        )

    # Run historical change detection against same-property, same-source prior readings
    run_change_detection_for_test(
        db,
        house=house,
        current_test=test_record,
        ph=ph,
        turbidity_ntu=turbidity_ntu,
        tds_ppm=tds_ppm,
    )

    record_audit_log(
        db,
        actor_user_id=actor_user_id,
        actor_role=actor_role,
        action="WATER_TEST_CREATED",
        entity_type="water_test",
        entity_id=str(test_record.id),
        details={
            "test_code": test_record.test_code,
            "house_id": str(house.id),
            "method": testing_method,
            "data_source_type": data_source_type,
            "overall_screening_result": rule_result.overall_screening_result,
            "ml_status": ml_output.ml_status,
        },
    )

    db.commit()
    db.refresh(test_record)
    return test_record


def serialize_water_test(test: WaterTest) -> dict:
    """Serialize WaterTest with related reading, ML prediction, and recommendation."""
    reading = test.reading
    ml = test.ml_prediction
    rec = test.recommendation
    house = test.house

    ml_display = (
        "ML model integration pending"
        if test.ml_status == "NOT_AVAILABLE"
        else (
            "Random Forest development model active (not independently validated)"
            if test.ml_status == "AVAILABLE"
            else "ML model error"
        )
    )
    ml_validation_status = (
        (ml.raw_output or {}).get("validation_status")
        if ml and ml.raw_output
        else ("DEVELOPMENT_UNVALIDATED" if test.ml_status == "AVAILABLE" else "PENDING_ARTIFACT")
    )

    from sqlalchemy.orm import object_session

    sess = object_session(test)
    anomaly_rows = (
        sess.query(WaterQualityAnomaly)
        .filter(WaterQualityAnomaly.test_id == test.id)
        .order_by(WaterQualityAnomaly.created_at.desc())
        .all()
        if sess is not None
        else []
    )

    return {
        "id": test.id,
        "test_code": test.test_code,
        "house_id": test.house_id,
        "house_name": house.house_name if house else None,
        "property_id": house.property_id if house else None,
        "water_source_id": test.water_source_id,
        "user_id": test.user_id,
        "iot_device_id": test.iot_device_id,
        "water_source_label": test.water_source_label,
        "sample_quantity_liters": test.sample_quantity_liters,
        "treatment_quantity_liters": test.treatment_quantity_liters,
        "testing_method": test.testing_method,
        "data_source_type": test.data_source_type,
        "is_sample_data": test.is_sample_data,
        "tested_at": test.tested_at,
        "ml_status": test.ml_status,
        "overall_screening_result": test.overall_screening_result,
        "ph": reading.ph if reading else 0.0,
        "turbidity_ntu": reading.turbidity_ntu if reading else 0.0,
        "tds_ppm": reading.tds_ppm if reading else 0.0,
        "rule_assessment_summary": test.rule_assessment_summary,
        "ml_prediction": (
            {
                "ml_status": ml.ml_status,
                "display_message": ml_display,
                "validation_status": ml_validation_status,
                "model_name": ml.model_name,
                "model_version": ml.model_version,
                "feature_order": ml.feature_order,
                "predicted_label": ml.predicted_label,
                "probability_score": ml.probability_score,
            }
            if ml
            else {
                "ml_status": test.ml_status,
                "display_message": ml_display,
                "validation_status": ml_validation_status,
                "model_name": None,
                "model_version": None,
                "feature_order": ["pH", "Turbidity_NTU", "TDS_ppm"],
                "predicted_label": None,
                "probability_score": None,
            }
        ),
        "recommendation": (
            {
                "overall_category": rec.overall_category,
                "treatment_quantity_liters": rec.treatment_quantity_liters,
                "requires_lab_testing": rec.requires_lab_testing,
                "summary": rec.summary,
                "items": rec.items,
                "decision_status": getattr(rec, "decision_status", "PENDING") or "PENDING",
                "decision_notes": getattr(rec, "decision_notes", "") or "",
                "decided_at": getattr(rec, "decided_at", None),
            }
            if rec
            else None
        ),
        "notes": test.notes,
        "test_stage": test.test_stage,
        "original_test_id": test.original_test_id,
        "anomalies": [serialize_anomaly(a) for a in anomaly_rows],
        "created_at": test.created_at,
    }

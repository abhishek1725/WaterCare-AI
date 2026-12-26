"""Comprehensive tests for Intelligent Treatment Verification, Analytics, Smart Alerts, and Change Detection."""

from datetime import datetime, timedelta, timezone
import uuid

from app.database.session import SessionLocal
from app.models.entities import IoTDevice, TreatmentRecord, WaterReading


def _register_and_auth(client, email: str, full_name: str, role: str = "owner") -> dict[str, str]:
    res = client.post(
        "/api/auth/register",
        json={
            "email": email,
            "password": "StrongPassword123!",
            "full_name": full_name,
            "role": role,
        },
    )
    assert res.status_code == 201, res.text
    token = res.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def _create_house_and_test(client, headers, *, ph=7.2, turbidity=3.2, tds=350.0, volume=20.0, tested_at=None):
    house_res = client.post(
        "/api/houses",
        headers=headers,
        json={
            "house_name": "Aqua Intelligence House",
            "owner_name": "Tester",
            "address": "42 Canal Street",
            "district": "Ernakulam",
            "state": "Kerala",
            "postal_code": "682001",
            "water_source": "Well",
            "description": "Primary domestic well",
        },
    )
    assert house_res.status_code == 201, house_res.text
    house = house_res.json()

    payload = {
        "house_id": house["id"],
        "sample_quantity_liters": 1.0,
        "treatment_quantity_liters": volume,
        "ph": ph,
        "turbidity_ntu": turbidity,
        "tds_ppm": tds,
        "testing_method": "MANUAL",
    }
    if tested_at:
        payload["tested_at"] = tested_at
    test_res = client.post("/api/water-tests", headers=headers, json=payload)
    assert test_res.status_code == 201, test_res.text
    return house, test_res.json()


def test_treatment_verification_scenarios_and_safety_rules(client):
    owner_h = _register_and_auth(client, "owner_trt@example.com", "Owner Trt", "owner")
    other_h = _register_and_auth(client, "other_owner@example.com", "Other Owner", "owner")
    tenant_h = _register_and_auth(client, "tenant_trt@example.com", "Tenant Trt", "tenant")

    house, test = _create_house_and_test(client, owner_h, ph=7.2, turbidity=3.5, tds=320.0, volume=20.0)

    # Assign tenant read-only
    assign = client.post(
        f"/api/houses/{house['id']}/members",
        headers=owner_h,
        json={"user_email": "tenant_trt@example.com", "can_view_history": True, "can_download_reports": True},
    )
    assert assign.status_code == 201

    # Recommendation context retrieval
    ctx = client.get(f"/api/treatments/recommendation-context/{test['id']}", headers=owner_h)
    assert ctx.status_code == 200, ctx.text
    ctx_data = ctx.json()
    assert ctx_data["target_parameter"] == "Turbidity"
    assert ctx_data["recommended_method"] == "Sediment Filtration"

    # 1. Correct method & material -> VERIFIED_MATCH
    ok_preview = client.post(
        "/api/treatments/verify-preview",
        headers=owner_h,
        json={
            "house_id": house["id"],
            "original_test_id": test["id"],
            "treatment_method": "Sediment Filtration",
            "target_parameter": "Turbidity",
            "treatment_quantity_liters": 20.0,
            "water_volume_liters": 20.0,
            "status": "COMPLETED",
            "performed_by": "Owner Trt",
            "material_name": "5-micron sediment cartridge",
            "material_quantity": 1,
            "material_unit": "cartridges",
        },
    )
    assert ok_preview.status_code == 200
    assert ok_preview.json()["verification"]["verification_status"] == "VERIFIED_MATCH"

    # 2 & 3 & 4. Incorrect method + incorrect material + wrong target parameter -> TREATMENT_MISMATCH
    mismatch_preview = client.post(
        "/api/treatments/verify-preview",
        headers=owner_h,
        json={
            "house_id": house["id"],
            "original_test_id": test["id"],
            "treatment_method": "Chlorination",
            "target_parameter": "TDS",
            "treatment_quantity_liters": 50.0,  # 5. Water volume mismatch vs 20 L
            "water_volume_liters": 50.0,
            "status": "COMPLETED",
            "performed_by": "Owner Trt",
            "material_name": "Sodium hypochlorite solution",
            "material_quantity": 10.0,
            "material_unit": "mL",
        },
    )
    assert mismatch_preview.status_code == 200
    mv = mismatch_preview.json()["verification"]
    assert mv["verification_status"] == "TREATMENT_MISMATCH"
    assert "WARNING – TREATMENT MISMATCH" in mv["mismatch_banner"]
    assert any(c["check"] == "Water volume" and c["result"] == "Discrepancy Warning" for c in mv["checks"])
    assert any(c["check"] == "Dosage" and c["result"] == "Not validated" for c in mv["checks"])

    # 6 & 7. Missing material and missing dosage
    incomplete = client.post(
        "/api/treatments/verify-preview",
        headers=owner_h,
        json={
            "house_id": house["id"],
            "original_test_id": test["id"],
            "treatment_method": "Sediment Filtration",
            "target_parameter": "Turbidity",
            "treatment_quantity_liters": 20.0,
            "status": "COMPLETED",
        },
    )
    assert incomplete.json()["verification"]["verification_status"] == "INCOMPLETE_RECORD"

    # 8. Invalid unit -> blocked 422 on save
    bad_unit = client.post(
        "/api/treatments",
        headers=owner_h,
        json={
            "house_id": house["id"],
            "original_test_id": test["id"],
            "treatment_method": "Sediment Filtration",
            "target_parameter": "Turbidity",
            "treatment_quantity_liters": 20.0,
            "material_name": "5-micron sediment cartridge",
            "material_quantity": 1,
            "material_unit": "buckets",
            "enforce_verification": True,
        },
    )
    assert bad_unit.status_code == 422

    # 9. Negative material quantity -> blocked 422
    neg_qty = client.post(
        "/api/treatments",
        headers=owner_h,
        json={
            "house_id": house["id"],
            "original_test_id": test["id"],
            "treatment_method": "Sediment Filtration",
            "target_parameter": "Turbidity",
            "treatment_quantity_liters": 20.0,
            "material_name": "5-micron sediment cartridge",
            "material_quantity": -2,
            "material_unit": "cartridges",
            "enforce_verification": True,
        },
    )
    assert neg_qty.status_code == 422

    # 10. Implausible quantity + typo detection without silently rewriting
    typo_and_scale = client.post(
        "/api/treatments/verify-preview",
        headers=owner_h,
        json={
            "house_id": house["id"],
            "original_test_id": test["id"],
            "treatment_method": "Sediment Filtration",
            "target_parameter": "Turbidity",
            "treatment_quantity_liters": 20.0,
            "status": "COMPLETED",
            "performed_by": "Tech",
            "material_name": "5-mcron sedimnt cartrige",
            "material_quantity": 1,
            "material_unit": "cartridges",
        },
    )
    tv = typo_and_scale.json()["verification"]
    assert any("Did you mean '5-micron sediment cartridge'" in w for w in tv["warnings"])

    implausible = client.post(
        "/api/treatments/verify-preview",
        headers=owner_h,
        json={
            "house_id": house["id"],
            "original_test_id": test["id"],
            "treatment_method": "Sediment Filtration",
            "target_parameter": "Turbidity",
            "treatment_quantity_liters": 20.0,
            "status": "COMPLETED",
            "performed_by": "Tech",
            "material_name": "5-micron sediment cartridge",
            "material_quantity": 5000,
            "material_unit": "cartridges",
        },
    )
    assert any(c["check"] == "Dosage" and c["result"] == "Implausible quantity" for c in implausible.json()["verification"]["checks"])

    # Safety check: chemical mixing must be blocked
    mix_res = client.post(
        "/api/treatments",
        headers=owner_h,
        json={
            "house_id": house["id"],
            "original_test_id": test["id"],
            "treatment_method": "Chlorination",
            "target_parameter": "General",
            "treatment_quantity_liters": 20.0,
            "material_name": "Mixing bleach and hydrochloric acid",
            "warning_acknowledged": True,
            "alternative_explanation": "test",
            "enforce_verification": True,
        },
    )
    assert mix_res.status_code == 422

    # 11 & 13. Enforced mismatch requires warning_acknowledged + alternative_explanation
    unack = client.post(
        "/api/treatments",
        headers=owner_h,
        json={
            "house_id": house["id"],
            "original_test_id": test["id"],
            "treatment_method": "Boiling",
            "target_parameter": "Turbidity",
            "treatment_quantity_liters": 20.0,
            "performed_by": "Owner Trt",
            "material_name": "Clean boiling vessel / rolling boil",
            "material_quantity": 1,
            "material_unit": "cycles",
            "enforce_verification": True,
        },
    )
    assert unack.status_code == 422

    ack_save = client.post(
        "/api/treatments",
        headers=owner_h,
        json={
            "house_id": house["id"],
            "original_test_id": test["id"],
            "treatment_method": "Boiling",
            "target_parameter": "Turbidity",
            "treatment_quantity_liters": 20.0,
            "performed_by": "Owner Trt",
            "material_name": "Clean boiling vessel / rolling boil",
            "material_quantity": 1,
            "material_unit": "cycles",
            "warning_acknowledged": True,
            "alternative_explanation": "Sediment cartridge temporarily unavailable; boiled after cloth straining.",
            "enforce_verification": True,
        },
    )
    assert ack_save.status_code == 201, ack_save.text
    saved = ack_save.json()
    assert saved["status"] == "COMPLETED_WARNING"
    assert saved["verification_status"] == "TREATMENT_MISMATCH"
    assert saved["recommendation_snapshot_json"]["recommended_method"] == "Sediment Filtration"
    assert saved["warning_acknowledged"] is True

    # 12. Completed treatment > 48h without post-treatment test raises overdue alert
    db = SessionLocal()
    try:
        tr_row = db.query(TreatmentRecord).filter(TreatmentRecord.id == uuid.UUID(saved["id"])).first()
        tr_row.treatment_date = datetime.now(timezone.utc) - timedelta(hours=72)
        db.commit()
    finally:
        db.close()

    eval_res = client.post("/api/notifications/evaluate", headers=owner_h)
    assert eval_res.status_code == 200
    notifs = client.get("/api/notifications", headers=owner_h).json()
    assert any(n["notification_type"] == "OVERDUE_POST_TREATMENT_TEST" for n in notifs)

    # 14. Unauthorized owner or tenant cannot create/update treatment
    for bad_headers in (other_h, tenant_h):
        unauth = client.post(
            "/api/treatments",
            headers=bad_headers,
            json={
                "house_id": house["id"],
                "original_test_id": test["id"],
                "treatment_method": "Sediment Filtration",
                "treatment_quantity_liters": 20.0,
            },
        )
        assert unauth.status_code == 403


def test_analytics_filtering_missing_values_and_treatment_effectiveness(client):
    owner_h = _register_and_auth(client, "analytics_owner@example.com", "Analytics Owner", "owner")
    house, initial_test = _create_house_and_test(
        client,
        owner_h,
        ph=7.1,
        turbidity=4.2,
        tds=400.0,
        tested_at=(datetime.now(timezone.utc) - timedelta(days=15)).isoformat(),
    )

    # Add second water source (Borewell)
    src_res = client.post(
        f"/api/houses/{house['id']}/sources",
        headers=owner_h,
        json={"source_name": "Rear Borewell", "source_type": "Borewell", "is_primary": False},
    )
    assert src_res.status_code == 201
    borewell_id = src_res.json()["id"]

    # Record recent test on Borewell
    bw_res = client.post(
        "/api/water-tests",
        headers=owner_h,
        json={
            "house_id": house["id"],
            "water_source_id": borewell_id,
            "sample_quantity_liters": 1.0,
            "treatment_quantity_liters": 20.0,
            "ph": 7.5,
            "turbidity_ntu": 0.6,
            "tds_ppm": 950.0,
            "testing_method": "MANUAL",
            "tested_at": (datetime.now(timezone.utc) - timedelta(days=2)).isoformat(),
        },
    )
    assert bw_res.status_code == 201

    # Register IoT device and run simulated IoT reading
    dev_res = client.post(
        "/api/iot/devices/register",
        headers=owner_h,
        json={"house_id": house["id"], "device_name": "Analytics Node", "is_simulated": True},
    )
    assert dev_res.status_code == 201
    sim_res = client.post(
        "/api/iot/simulate",
        headers=owner_h,
        json={"device_id": dev_res.json()["device"]["id"], "scenario": "normal"},
    )
    assert sim_res.status_code == 200

    # Complete verified treatment and post-treatment test for initial_test
    trt_res = client.post(
        "/api/treatments",
        headers=owner_h,
        json={
            "house_id": house["id"],
            "original_test_id": initial_test["id"],
            "treatment_method": "Sediment Filtration",
            "target_parameter": "Turbidity",
            "treatment_quantity_liters": 20.0,
            "performed_by": "Analytics Owner",
            "material_name": "5-micron sediment cartridge",
            "material_quantity": 1,
            "material_unit": "cartridges",
            "status": "COMPLETED",
            "enforce_verification": True,
        },
    )
    assert trt_res.status_code == 201
    post_res = client.post(
        f"/api/treatments/{trt_res.json()['id']}/post-test",
        headers=owner_h,
        json={"reading_mode": "MANUAL", "ph": 7.2, "turbidity_ntu": 0.7, "tds_ppm": 380.0},
    )
    assert post_res.status_code == 201

    # Filter 7d excludes the 15-day-old test
    res_7d = client.get(f"/api/analytics/trends?house_id={house['id']}&preset=7d", headers=owner_h).json()
    assert res_7d["summary_cards"]["total_tests"] == 3  # Borewell + IoT + post-test

    # Filter by testing_method=IOT returns only IoT tests
    res_iot = client.get(
        f"/api/analytics/trends?house_id={house['id']}&testing_method=IOT", headers=owner_h
    ).json()
    assert res_iot["summary_cards"]["total_tests"] == 1
    assert res_iot["series"][0]["testing_method"] == "IOT"

    # Filter by water_source_id=borewell returns only Borewell test
    res_bw = client.get(
        f"/api/analytics/trends?house_id={house['id']}&water_source_id={borewell_id}",
        headers=owner_h,
    ).json()
    assert res_bw["summary_cards"]["total_tests"] == 1
    assert res_bw["summary_cards"]["latest_tds_ppm"] == 950.0

    # Invalid reading marked is_valid=False is returned as None rather than 0
    db = SessionLocal()
    try:
        r_row = db.query(WaterReading).filter(WaterReading.test_id == uuid.UUID(bw_res.json()["id"])).first()
        r_row.is_valid = False
        db.commit()
    finally:
        db.close()

    res_bw_invalid = client.get(
        f"/api/analytics/trends?house_id={house['id']}&water_source_id={borewell_id}",
        headers=owner_h,
    ).json()
    assert res_bw_invalid["series"][0]["ph"] is None
    assert res_bw_invalid["parameter_analysis"][0]["min"] is None

    # Treatment effectiveness section populated cleanly
    full_res = client.get(f"/api/analytics/trends?house_id={house['id']}", headers=owner_h).json()
    assert len(full_res["treatment_effectiveness"]) == 1
    assert full_res["treatment_effectiveness"][0]["overall_outcome"] == "Improved"


def test_smart_alerts_dedup_iot_thresholds_and_anomaly_detection(client):
    owner_h = _register_and_auth(client, "alert_owner@example.com", "Alert Owner", "owner")

    # 1. First reading -> no historical anomaly
    house, first_t = _create_house_and_test(
        client,
        owner_h,
        ph=7.2,
        turbidity=0.7,
        tds=260.0,
        tested_at=(datetime.now(timezone.utc) - timedelta(hours=10)).isoformat(),
    )
    assert first_t["anomalies"] == []

    # 2. Sudden turbidity spike & TDS rise -> anomaly + attention/outside alerts
    spike_res = client.post(
        "/api/water-tests",
        headers=owner_h,
        json={
            "house_id": house["id"],
            "sample_quantity_liters": 1.0,
            "treatment_quantity_liters": 20.0,
            "ph": 7.3,
            "turbidity_ntu": 8.5,  # >5 NTU & big spike
            "tds_ppm": 900.0,  # sharp increase > 200 ppm
            "testing_method": "MANUAL",
            "tested_at": (datetime.now(timezone.utc) - timedelta(hours=4)).isoformat(),
        },
    )
    assert spike_res.status_code == 201
    spike_t = spike_res.json()
    assert len(spike_t["anomalies"]) >= 2
    assert any(a["parameter"] == "Turbidity" and a["anomaly_type"] == "SUDDEN_SPIKE" for a in spike_t["anomalies"])

    # 3. Third consecutive worsening test -> REPEATED_ABNORMAL_READINGS + REPEATED_DETERIORATION
    third_res = client.post(
        "/api/water-tests",
        headers=owner_h,
        json={
            "house_id": house["id"],
            "sample_quantity_liters": 1.0,
            "treatment_quantity_liters": 20.0,
            "ph": 7.3,
            "turbidity_ntu": 12.0,
            "tds_ppm": 1200.0,
            "testing_method": "MANUAL",
            "tested_at": (datetime.now(timezone.utc) - timedelta(hours=1)).isoformat(),
        },
    )
    assert third_res.status_code == 201
    assert any(a["anomaly_type"] == "REPEATED_DETERIORATION" for a in third_res.json()["anomalies"])

    # 4. Evaluate smart alerts multiple times -> deduplication prevents duplicate unread alerts
    client.post("/api/notifications/evaluate", headers=owner_h)
    count_after_first = len(client.get("/api/notifications?refresh_alerts=false", headers=owner_h).json())
    client.post("/api/notifications/evaluate", headers=owner_h)
    count_after_second = len(client.get("/api/notifications?refresh_alerts=false", headers=owner_h).json())
    assert count_after_first == count_after_second

    # 5. IoT configurable disconnect threshold, calibration overdue, and repeated sensor errors
    dev_res = client.post(
        "/api/iot/devices/register",
        headers=owner_h,
        json={
            "house_id": house["id"],
            "device_name": "Custom Threshold Node",
            "is_simulated": False,
            "expected_interval_minutes": 5,
            "disconnect_threshold_minutes": 10,
            "calibration_interval_days": 15,
        },
    )
    assert dev_res.status_code == 201
    dev = dev_res.json()["device"]
    api_key = dev_res.json()["api_key"]

    # Send 3 invalid packets -> triggers REPEATED_SENSOR_ERRORS
    for idx in range(3):
        bad_pkt = client.post(
            "/api/iot/readings",
            headers={"X-Device-API-Key": api_key},
            json={
                "device_uid": dev["device_uid"],
                "ph": 19.0,  # impossible pH
                "turbidity_ntu": 2.0,
                "tds_ppm": 300.0,
                "reading_sequence": f"err-{idx}",
            },
        )
        assert bad_pkt.status_code == 422

    # Force last_seen_at & last_calibrated_at overdue in DB and check alerts
    db = SessionLocal()
    try:
        dev_row = db.query(IoTDevice).filter(IoTDevice.id == uuid.UUID(dev["id"])).first()
        dev_row.status = "ONLINE"
        dev_row.last_seen_at = datetime.now(timezone.utc) - timedelta(minutes=25)
        dev_row.last_calibrated_at = datetime.now(timezone.utc) - timedelta(days=20)
        db.commit()
    finally:
        db.close()

    client.post("/api/iot/devices/check-status", headers=owner_h)
    client.post("/api/notifications/evaluate", headers=owner_h)
    iot_notifs = client.get("/api/notifications?category=IOT_DEVICE&refresh_alerts=false", headers=owner_h).json()
    types = {n["notification_type"] for n in iot_notifs}
    assert "REPEATED_SENSOR_ERRORS" in types
    assert "SENSOR_DISCONNECTED" in types
    assert "CALIBRATION_OVERDUE" in types


def test_malayalam_pdf_report_download(client):
    owner_h = _register_and_auth(client, "mlpdf_owner@watercare.org", "Malayalam PDF Owner", role="owner")
    _, test_data = _create_house_and_test(client, owner_h, ph=7.1, turbidity=2.4, tds=410.0, volume=25.0)
    test_id = test_data["id"]

    rep_res = client.post("/api/reports/generate", headers=owner_h, json={"test_id": test_id})
    assert rep_res.status_code == 201
    report_id = rep_res.json()["id"]

    en_pdf = client.get(f"/api/reports/{report_id}/download?lang=en", headers=owner_h)
    assert en_pdf.status_code == 200
    assert en_pdf.headers["content-type"].startswith("application/pdf")
    assert en_pdf.content.startswith(b"%PDF-")

    ml_pdf = client.get(f"/api/reports/{report_id}/download?lang=ml", headers=owner_h)
    assert ml_pdf.status_code == 200
    assert ml_pdf.headers["content-type"].startswith("application/pdf")
    assert ml_pdf.content.startswith(b"%PDF-")
    assert len(ml_pdf.content) > 1000


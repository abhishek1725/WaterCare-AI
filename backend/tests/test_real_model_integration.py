"""Integration tests against the ACTUAL trained model in model/water_quality_model.pkl."""

from app.ml.model_adapter import model_adapter


def _setup_owner_and_house(client):
    reg = client.post(
        "/api/auth/register",
        json={
            "email": "realmodel_owner@example.com",
            "password": "StrongPassword!123",
            "full_name": "Real Model Tester",
            "role": "owner",
        },
    )
    assert reg.status_code == 201, reg.text
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    house = client.post(
        "/api/houses",
        headers=headers,
        json={
            "house_name": "Real Model Test Home",
            "owner_name": "Real Model Tester",
            "address": "100 Sensor Lane",
            "district": "Ernakulam",
            "state": "Kerala",
            "postal_code": "682001",
            "water_source": "Well",
        },
    ).json()
    return headers, house


def test_real_model_status_and_contract(client):
    res = client.get("/api/model/status")
    assert res.status_code == 200
    body = res.json()
    assert body["available"] is True
    assert body["ml_status"] == "AVAILABLE"
    assert body["validation_status"] == "DEVELOPMENT_UNVALIDATED"
    assert body["expected_features"] == ["pH", "Turbidity_NTU", "TDS_ppm"]
    assert body["model_path"].endswith("water_quality_model.pkl")
    assert body["metadata_path"].endswith("water_quality_model_metadata.json")
    assert list(model_adapter._model.classes_) == [0, 1]


def test_real_model_six_scenarios_and_pdf_report(client):
    headers, house = _setup_owner_and_house(client)

    # 1a. Normal-range input within synthetic Safe regime (pH=7.2, Turb=0.5, TDS=150)
    res_norm_low = client.post(
        "/api/water-tests",
        headers=headers,
        json={
            "house_id": house["id"],
            "sample_quantity_liters": 1.0,
            "treatment_quantity_liters": 20.0,
            "ph": 7.2,
            "turbidity_ntu": 0.5,
            "tds_ppm": 150.0,
            "testing_method": "MANUAL",
        },
    )
    assert res_norm_low.status_code == 201
    d1 = res_norm_low.json()
    assert d1["overall_screening_result"] == "Within acceptable limits"
    assert d1["ml_prediction"]["predicted_label"] == "Safe"
    assert d1["ml_prediction"]["probability_score"] is not None
    assert d1["ml_prediction"]["validation_status"] == "DEVELOPMENT_UNVALIDATED"
    assert d1["testing_method"] == "MANUAL"
    assert d1["data_source_type"] == "MANUAL"

    # 1b. Normal BIS input above synthetic TDS=211 cap (pH=7.2, Turb=0.8, TDS=350)
    # Demonstrates BIS independence: BIS is Within acceptable limits even if synthetic RF says Unsafe
    res_norm_350 = client.post(
        "/api/analysis",
        headers=headers,
        json={"ph": 7.2, "turbidity_ntu": 0.8, "tds_ppm": 350.0, "treatment_quantity_liters": 20.0},
    )
    assert res_norm_350.status_code == 200
    d1b = res_norm_350.json()
    assert d1b["rule_assessment"]["overall_screening_result"] == "Within acceptable limits"
    assert d1b["ml_prediction"]["predicted_label"] == "Unsafe"

    # 2a. High turbidity with low TDS (pH=7.2, Turb=8.5, TDS=150):
    # Real synthetic RF predicts Safe (0.58) due to low TDS, but BIS MUST keep Outside reference limits!
    res_turb = client.post(
        "/api/water-tests",
        headers=headers,
        json={
            "house_id": house["id"],
            "sample_quantity_liters": 1.0,
            "treatment_quantity_liters": 50.0,
            "ph": 7.2,
            "turbidity_ntu": 8.5,
            "tds_ppm": 150.0,
            "testing_method": "MANUAL",
        },
    )
    assert res_turb.status_code == 201
    d2 = res_turb.json()
    assert d2["overall_screening_result"] == "Outside reference limits"
    assert d2["ml_prediction"]["predicted_label"] == "Safe"
    assert d2["recommendation"]["requires_lab_testing"] is True

    # 2b. High turbidity with moderate TDS (pH=7.2, Turb=8.5, TDS=350) -> ML Unsafe & BIS Outside
    res_turb2 = client.post(
        "/api/analysis",
        headers=headers,
        json={"ph": 7.2, "turbidity_ntu": 8.5, "tds_ppm": 350.0, "treatment_quantity_liters": 20.0},
    )
    assert res_turb2.status_code == 200
    assert res_turb2.json()["rule_assessment"]["overall_screening_result"] == "Outside reference limits"
    assert res_turb2.json()["ml_prediction"]["predicted_label"] == "Unsafe"

    # 3. High TDS (pH=7.2, Turb=0.5, TDS=2200)
    res_tds = client.post(
        "/api/analysis",
        headers=headers,
        json={"ph": 7.2, "turbidity_ntu": 0.5, "tds_ppm": 2200.0, "treatment_quantity_liters": 20.0},
    )
    assert res_tds.status_code == 200
    d3 = res_tds.json()
    assert d3["rule_assessment"]["overall_screening_result"] == "Outside reference limits"
    assert d3["ml_prediction"]["predicted_label"] == "Unsafe"

    # 4a. Abnormal pH with low TDS (pH=5.8, Turb=0.5, TDS=150):
    # Real synthetic RF predicts Safe (0.86), but BIS MUST keep Outside reference limits!
    res_ph = client.post(
        "/api/analysis",
        headers=headers,
        json={"ph": 5.8, "turbidity_ntu": 0.5, "tds_ppm": 150.0, "treatment_quantity_liters": 20.0},
    )
    assert res_ph.status_code == 200
    d4 = res_ph.json()
    assert d4["rule_assessment"]["overall_screening_result"] == "Outside reference limits"
    assert d4["ml_prediction"]["predicted_label"] == "Safe"

    # 4b. Abnormal pH with moderate TDS (pH=5.8, Turb=0.5, TDS=350) -> ML Unsafe & BIS Outside
    res_ph2 = client.post(
        "/api/analysis",
        headers=headers,
        json={"ph": 5.8, "turbidity_ntu": 0.5, "tds_ppm": 350.0, "treatment_quantity_liters": 20.0},
    )
    assert res_ph2.status_code == 200
    assert res_ph2.json()["rule_assessment"]["overall_screening_result"] == "Outside reference limits"
    assert res_ph2.json()["ml_prediction"]["predicted_label"] == "Unsafe"

    # 5. Invalid input (out-of-range pH and negative turbidity) -> 422
    res_invalid = client.post(
        "/api/analysis",
        headers=headers,
        json={"ph": 16.5, "turbidity_ntu": -1.0, "tds_ppm": 300.0},
    )
    assert res_invalid.status_code == 422

    # 6. Missing input (missing TDS_ppm / tds_ppm) -> 422
    res_missing = client.post(
        "/api/analysis",
        headers=headers,
        json={"ph": 7.2, "turbidity_ntu": 1.0},
    )
    assert res_missing.status_code == 422

    # Generate PDF report for real-model test and verify snapshot contains DEVELOPMENT_UNVALIDATED
    rep = client.post(
        "/api/reports/generate",
        headers=headers,
        json={"test_id": d1["id"]},
    )
    assert rep.status_code == 201, rep.text
    rep_json = rep.json()
    assert rep_json["ml_status"] == "AVAILABLE"
    assert rep_json["snapshot_json"]["ml_validation_status"] == "DEVELOPMENT_UNVALIDATED"
    assert rep_json["snapshot_json"]["ml_predicted_label"] == "Safe"

    pdf = client.get(f"/api/reports/{rep_json['id']}/download", headers=headers)
    assert pdf.status_code == 200
    assert pdf.content[:4] == b"%PDF"

"""Unit and integration tests for BIS IS 10500:2012 rule engine, ML adapter, and independence."""

import json
import pickle

import joblib
import pytest

from app.ml.model_adapter import EXPECTED_FEATURE_ORDER, WaterQualityModelAdapter
from app.services.recommendation_service import generate_recommendations
from app.services.rule_engine import MANDATORY_LIMITATION_TEXT, assess_water_quality


class _StubSafeUnsafeClassifier:
    """Picklable classifier stub returning Safe/Unsafe with predict_proba."""

    classes_ = ["Safe", "Unsafe"]
    n_features_in_ = 3
    feature_names_in_ = ["pH", "Turbidity_NTU", "TDS_ppm"]

    def predict(self, rows):
        iterable = rows.to_dict("records") if hasattr(rows, "to_dict") else rows
        out = []
        for row in iterable:
            if isinstance(row, dict):
                val_ph = float(row["pH"])
                val_turb = float(row["Turbidity_NTU"])
                val_tds = float(row["TDS_ppm"])
            else:
                val_ph, val_turb, val_tds = float(row[0]), float(row[1]), float(row[2])
            if 6.5 <= val_ph <= 8.5 and val_turb <= 4.5 and val_tds <= 211.0:
                out.append("Safe")
            else:
                out.append("Unsafe")
        return out

    def predict_proba(self, rows):
        preds = self.predict(rows)
        return [[0.96, 0.04] if p == "Safe" else [0.03, 0.97] for p in preds]


class _AlwaysSafeStubClassifier:
    """Stub classifier that always outputs Safe to verify BIS warnings cannot be overridden."""

    classes_ = ["Safe", "Unsafe"]
    n_features_in_ = 3

    def predict(self, rows):
        return ["Safe" for _ in rows]

    def predict_proba(self, rows):
        return [[0.99, 0.01] for _ in rows]


def test_backend_root_model_adapter_reexport():
    import model_adapter as root_adapter

    assert root_adapter.EXPECTED_FEATURE_ORDER == EXPECTED_FEATURE_ORDER
    assert hasattr(root_adapter, "model_adapter")


def test_rule_engine_within_acceptable_limits():
    res = assess_water_quality(ph=7.2, turbidity_ntu=0.8, tds_ppm=350.0)
    assert res.overall_screening_result == "Within acceptable limits"
    assert all(p.status == "Within acceptable limits" for p in res.parameters)
    assert res.limitation_notice == MANDATORY_LIMITATION_TEXT


def test_rule_engine_requires_attention_turbidity_and_tds():
    res = assess_water_quality(ph=7.1, turbidity_ntu=2.0, tds_ppm=650.0)
    assert res.overall_screening_result == "Requires attention"
    by_name = {p.parameter: p for p in res.parameters}
    assert by_name["pH"].status == "Within acceptable limits"
    assert by_name["Turbidity"].status == "Requires attention"
    assert by_name["TDS"].status == "Requires attention"
    assert "does not automatically prove a direct health hazard" in by_name["TDS"].explanation


def test_rule_engine_outside_reference_limits_for_ph():
    res = assess_water_quality(ph=5.9, turbidity_ntu=0.5, tds_ppm=200.0)
    assert res.overall_screening_result == "Outside reference limits"
    by_name = {p.parameter: p for p in res.parameters}
    assert by_name["pH"].permissible_limit == "No relaxation"
    assert by_name["pH"].status == "Outside reference limits"


def test_ml_adapter_missing_model_returns_not_available(tmp_path, monkeypatch):
    monkeypatch.setenv("ML_MODEL_PATH", str(tmp_path / "missing_model.pkl"))
    from app.core.config import get_settings

    get_settings.cache_clear()
    adapter = WaterQualityModelAdapter()
    try:
        status = adapter.get_status()
        assert status.available is False
        assert status.ml_status == "NOT_AVAILABLE"
        assert status.validation_status == "PENDING_ARTIFACT"
        assert status.display_message == "ML model integration pending"
        assert status.expected_features == ["pH", "Turbidity_NTU", "TDS_ppm"]

        pred = adapter.predict(ph=7.2, turbidity_ntu=2.0, tds_ppm=350.0)
        assert pred.ml_status == "NOT_AVAILABLE"
        assert pred.predicted_label is None
        assert pred.probability_score is None
    finally:
        monkeypatch.delenv("ML_MODEL_PATH", raising=False)
        get_settings.cache_clear()


def test_ml_adapter_rejects_quantities_and_invalid_inputs():
    adapter = WaterQualityModelAdapter()
    with pytest.raises(TypeError):
        adapter.predict(ph=7.2, turbidity_ntu=2.0, tds_ppm=350.0, sample_quantity_liters=1.0)  # type: ignore[call-arg]
    with pytest.raises(TypeError):
        adapter.predict(ph=7.2, turbidity_ntu=2.0, tds_ppm=350.0, treatment_quantity_liters=20.0)  # type: ignore[call-arg]
    with pytest.raises(ValueError):
        adapter.validate_features(ph=15.0, turbidity_ntu=1.0, tds_ppm=300.0)
    with pytest.raises(ValueError):
        adapter.validate_features(ph=7.0, turbidity_ntu=-0.5, tds_ppm=300.0)
    with pytest.raises(ValueError):
        adapter.validate_features(ph=7.0, turbidity_ntu=1.0, tds_ppm=-10.0)
    with pytest.raises(ValueError):
        adapter.validate_features(ph=float("nan"), turbidity_ntu=1.0, tds_ppm=100.0)


def test_ml_adapter_loads_pkl_and_metadata_safe_and_unsafe(tmp_path, monkeypatch):
    model_file = tmp_path / "water_quality_model.pkl"
    with model_file.open("wb") as f:
        pickle.dump(_StubSafeUnsafeClassifier(), f)

    meta_file = tmp_path / "water_quality_model_metadata.json"
    meta_file.write_text(
        json.dumps(
            {
                "model_name": "WaterCare Random Forest",
                "model_version": "audit-test-v1",
                "features": ["pH", "Turbidity_NTU", "TDS_ppm"],
            }
        ),
        encoding="utf-8",
    )

    monkeypatch.setenv("ML_MODEL_PATH", str(model_file))
    from app.core.config import get_settings

    get_settings.cache_clear()
    adapter = WaterQualityModelAdapter()
    try:
        status = adapter.get_status()
        assert status.available is True
        assert status.ml_status == "AVAILABLE"
        assert status.validation_status == "DEVELOPMENT_UNVALIDATED"
        assert status.model_version == "audit-test-v1"

        safe_out = adapter.predict(ph=7.2, turbidity_ntu=0.5, tds_ppm=150.0)
        assert safe_out.ml_status == "AVAILABLE"
        assert safe_out.feature_order == ["pH", "Turbidity_NTU", "TDS_ppm"]
        assert safe_out.predicted_label == "Safe"
        assert safe_out.probability_score == 0.96
        assert safe_out.raw_output["class_probabilities"] == {"Safe": 0.96, "Unsafe": 0.04}

        unsafe_out = adapter.predict(ph=5.8, turbidity_ntu=12.0, tds_ppm=1400.0)
        assert unsafe_out.predicted_label == "Unsafe"
        assert unsafe_out.probability_score == 0.97
    finally:
        monkeypatch.delenv("ML_MODEL_PATH", raising=False)
        get_settings.cache_clear()


def test_ml_adapter_rejects_wrong_feature_order_in_metadata(tmp_path, monkeypatch):
    model_file = tmp_path / "bad_order.joblib"
    joblib.dump(_AlwaysSafeStubClassifier(), model_file)

    meta_file = tmp_path / "bad_order_metadata.json"
    meta_file.write_text(
        json.dumps({"features": ["TDS_ppm", "pH", "Turbidity_NTU"]}),
        encoding="utf-8",
    )

    monkeypatch.setenv("ML_MODEL_PATH", str(model_file))
    from app.core.config import get_settings

    get_settings.cache_clear()
    adapter = WaterQualityModelAdapter()
    try:
        status = adapter.get_status()
        assert status.available is False
        assert status.ml_status == "ERROR"
        assert "do not match required order" in (status.error_detail or "")
    finally:
        monkeypatch.delenv("ML_MODEL_PATH", raising=False)
        get_settings.cache_clear()


def test_bis_warning_never_overridden_by_ml_safe_prediction(client, tmp_path, monkeypatch):
    # Register owner & house
    reg = client.post(
        "/api/auth/register",
        json={
            "email": "indep_owner@example.com",
            "password": "StrongPassword!123",
            "full_name": "Independence Tester",
            "role": "owner",
        },
    )
    assert reg.status_code == 201
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    house = client.post(
        "/api/houses",
        headers=headers,
        json={
            "house_name": "Audit Residence",
            "owner_name": "Independence Tester",
            "address": "10 Audit Way",
            "district": "Ernakulam",
            "state": "Kerala",
            "postal_code": "682001",
            "water_source": "Borewell",
        },
    ).json()

    # Load stub that always predicts Safe
    model_file = tmp_path / "always_safe.joblib"
    joblib.dump(_AlwaysSafeStubClassifier(), model_file)
    monkeypatch.setenv("ML_MODEL_PATH", str(model_file))
    from app.core.config import get_settings
    from app.ml.model_adapter import model_adapter

    get_settings.cache_clear()
    model_adapter.reset_cache()
    try:
        # High turbidity (8.5 NTU) & high TDS (2200 ppm) -> BIS MUST remain Outside reference limits
        res = client.post(
            "/api/water-tests",
            headers=headers,
            json={
                "house_id": house["id"],
                "sample_quantity_liters": 1.0,
                "treatment_quantity_liters": 25.0,
                "ph": 7.2,
                "turbidity_ntu": 8.5,
                "tds_ppm": 2200.0,
                "testing_method": "MANUAL",
            },
        )
        assert res.status_code == 201, res.text
        data = res.json()
        assert data["ml_status"] == "AVAILABLE"
        assert data["ml_prediction"]["predicted_label"] == "Safe"
        assert data["ml_prediction"]["validation_status"] == "DEVELOPMENT_UNVALIDATED"
        # BIS rule engine warning is NOT overridden by ML Safe
        assert data["overall_screening_result"] == "Outside reference limits"
        assert data["recommendation"]["requires_lab_testing"] is True
    finally:
        monkeypatch.delenv("ML_MODEL_PATH", raising=False)
        get_settings.cache_clear()
        model_adapter.reset_cache()


def test_recommendations_include_treatment_quantity_without_arbitrary_chemical_dosage():
    assessment = assess_water_quality(ph=7.2, turbidity_ntu=2.0, tds_ppm=350.0)
    rec = generate_recommendations(
        assessment,
        ph=7.2,
        turbidity_ntu=2.0,
        tds_ppm=350.0,
        treatment_quantity_liters=20.0,
    )
    assert rec.treatment_quantity_liters == 20.0
    assert "20 L" in rec.summary
    assert len(rec.items) >= 1

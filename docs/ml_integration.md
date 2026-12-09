# Machine Learning Integration Guide

## Current Integration & Verification Status
- **Status**: `AVAILABLE` — `model/water_quality_model.pkl` and `model/water_quality_model_metadata.json` are loaded and active via `WaterQualityModelAdapter`.
- **Validation Classification**: **`DEVELOPMENT_UNVALIDATED`** — Trained on synthetic threshold-labeled data (`water_quality_dataset_cleaned.csv`, `100,800` total rows) and **not validated for real-world drinking-water safety**.
- **Runtime Compatibility**: Verified with Python `3.13.7` and `scikit-learn==1.6.1` (zero load warnings).

## Feature Contract & Class Mapping
Both `backend/app/ml/model_adapter.py` and `backend/model_adapter.py` enforce:
1. `pH` (float, `[0.0, 14.0]`)
2. `Turbidity_NTU` (float, `>= 0.0`)
3. `TDS_ppm` (float, `>= 0.0`)

Class mapping verified against `water_quality_dataset1.csv` (`100,799 / 100,800` match):
- `0` → `"Unsafe"`
- `1` → `"Safe"`

Excluded inputs (never passed to the ML model):
- `sample_quantity_liters`
- `treatment_quantity_liters`
- `property_id` / `house_id`
- `user_id` / owner metadata

## BIS Rule Engine Independence
- `backend/app/services/rule_engine.py` (BIS IS 10500:2012) runs independently of `WaterQualityModelAdapter`.
- `overall_screening_result` and `recommendations` are determined by the BIS rule engine; an ML `"Safe"` prediction can **never** override a BIS `"Requires attention"` or `"Outside reference limits"` warning.
- `predict_proba()` outputs are treated strictly as **classifier class scores**, never as drinking-water safety probabilities.

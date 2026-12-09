# WaterCare AI — Model Audit & Evaluation Report

## 1. Audit Scope & Verified Model Artifacts
The retrained Random Forest artifacts have been placed in `e:\WaterCare_AI\model\` and verified directly:
- `model/water_quality_model.pkl` (`388,633` bytes) — `sklearn.ensemble._forest.RandomForestClassifier` (`n_estimators=50`, `class_weight="balanced"`, `random_state=43`, `n_features_in_=3`, `feature_names_in_=["pH", "Turbidity_NTU", "TDS_ppm"]`, `classes_=[0, 1]`).
- `model/water_quality_model_metadata.json` (`1,431` bytes) — reports `training_dataset="water_quality_dataset_cleaned.csv"`, `training_samples_count=80,640`, `testing_samples_count=20,160`, `accuracy=0.9999503968253968`, `precision_safe=1.0`, `recall_safe=0.999834656084656`, `f1_safe=0.9999173212071104`, `roc_auc=0.9999999882834527`, `cross_validation.mean_f1=0.999876003164542`.
- **Environment Compatibility**: Pickled under `scikit-learn==1.6.1`; `backend/.venv` is pinned to `scikit-learn==1.6.1` (`0` unpickle warnings).
- **Verified Class Mapping**: Cross-tabulation of `water_quality_model.pkl` predictions against all `100,800` rows of `dataset/water_quality_dataset1.csv` yields `Unsafe -> 0 (70,560/70,560)` and `Safe -> 1 (30,239/30,240)`, confirming `0 = Unsafe` and `1 = Safe`.
- **Remaining Unverified Item**: The Colab training `.ipynb` notebook and `water_quality_dataset_cleaned.csv` were not placed in the repository.

---

## 2. Investigation of Unusually High Reported Metrics (100% Accuracy / 1.0000 ROC-AUC)
Direct forensic inspection of `dataset/water_quality_dataset1.csv` strongly explains the reported numbers:

1. **Exact Sample Count Match**:
   - `water_quality_dataset1.csv` contains **100,800 records**: `70,560` `Unsafe` (70.00%) and `30,240` `Safe` (30.00%).
   - A standard 80/20 stratified split produces **20,160 test samples**: **14,112 Unsafe** and **6,048 Safe**—matching the reported test counts to the exact integer.

2. **Synthetic / Threshold-Separated Class Regimes (Primary Cause of ~100% Accuracy)**:
   - Inspection of `water_quality_dataset1.csv` shows the dataset is stored in **two completely separated contiguous blocks** (`0..30,239` = `Safe`, `30,240..100,799` = `Unsafe`) with zero missing values.
   - Summary ranges observed directly in `water_quality_dataset1.csv`:
     - **`Safe` (30,240 rows)**: `pH` in `[6.59, 7.77]`, `TDS_ppm` in `[28.6, 211.0]`, `Turbidity_NTU` in `[0.0, 4.45]`, `Temperature_C` in `[16.56, 27.45]`.
     - **`Unsafe` (70,560 rows)**: `pH` in `[6.09, 9.96]`, `TDS_ppm` in `[190.6, 2806.1]`, `Turbidity_NTU` in `[0.0, 72.75]`, `Temperature_C` in `[20.27, 31.51]`.
   - Even in the narrow `TDS_ppm` overlap `[190.0, 212.0]` (910 `Safe`, 403 `Unsafe`), `Turbidity_NTU` and `pH` remain strongly separated (`Safe` turbidity max `4.10 NTU`; `Unsafe` turbidity `[3.31, 18.51] NTU`).
   - A simple static threshold rule (`6.5 <= pH <= 8.5` AND `TDS_ppm <= 300` AND `Turbidity_NTU <= 5`) already matches **99.76%** of `water_quality_dataset1.csv` without any machine learning.

3. **Duplicate & Near-Duplicate Risk Across Random Stratified Splits**:
   - In `water_quality_dataset1.csv`, when dropping `Temperature_C` (leaving only the 3 model features `pH`, `TDS_ppm`, `Turbidity_NTU`), there are **47 exact duplicate feature tuples**.
   - Rounded to realistic sensor resolution (`0.1` pH, `1` ppm TDS, `0.1` NTU), there are **10,570 near-duplicate records**.
   - Random stratified train/test splitting and random stratified 5-fold cross-validation distribute near-identical synthetic samples from the same generating distribution into both train and test folds, inflating CV F1 (`0.9999`) and holdout accuracy (`100%`).

4. **Conclusion — Rule Reproduction vs. Genuine Generalization**:
   - The ~100% / 0.9999 F1 performance reflects **reproduction of the dataset's underlying threshold/synthetic labeling boundaries** rather than genuine predictive power over real-world microbiological or chemical water safety.
   - Real-world water potability depends on pathogens (*E. coli*, coliforms), heavy metals (arsenic, lead, fluoride, nitrate), and disinfection byproducts—none of which are captured in `[pH, Turbidity_NTU, TDS_ppm]`.

---

## 3. Validation Status & Operational Safeguards
- **Classification**: **`DEVELOPMENT_UNVALIDATED`** (Development Model — not independently validated).
- **Not Validated For**: Production clinical, public-health, or regulatory drinking-water certification.
- **Architectural Safeguards Implemented**:
  - `backend/app/ml/model_adapter.py` enforces strict 3-feature order `["pH", "Turbidity_NTU", "TDS_ppm"]` and rejects models with mismatched metadata or feature counts.
  - BIS IS 10500:2012 rule screening remains independent; ML `"Safe"` outputs **never** override BIS `"Requires attention"` or `"Outside reference limits"` warnings.
  - Classifier scores (`predict_proba`) are labeled as model class scores, not drinking-water safety probabilities.

## 4. Recommendations for Future Validation
1. Retain the Colab `.ipynb` notebook and `water_quality_dataset_cleaned.csv` in version control alongside `model/` for complete reproducibility.
2. Perform external out-of-distribution testing on independent field/laboratory water samples (e.g., real household well/borewell readings) before promoting beyond `DEVELOPMENT_UNVALIDATED`.

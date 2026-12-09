# WaterCare AI — Dataset & Cleaning Report

## 1. Datasets Present in `e:\WaterCare_AI\dataset\`

### A. `water_quality_dataset1.csv`
- **Shape**: `100,800` rows × `5` columns (`pH`, `TDS_ppm`, `Turbidity_NTU`, `Temperature_C`, `Label`)
- **Missing Values**: `0` nulls across all columns.
- **Class Balance**:
  - `Unsafe`: `70,560` (`70.00%`)
  - `Safe`: `30,240` (`30.00%`)
- **Row Ordering**: Strictly ordered in 2 contiguous blocks (`Safe` first, `Unsafe` second).
- **Duplicate Analysis**:
  - Full 5-column exact duplicates: `0`
  - Exact duplicates on the 3 ML features (`pH`, `TDS_ppm`, `Turbidity_NTU`): `47`
  - Near-duplicates when rounded to `(0.1 pH, 1 ppm TDS, 0.1 NTU)`: `10,570`
- **Observed Feature Bounds**:
  - `Safe`: `pH` `6.59–7.77`, `TDS_ppm` `28.6–211.0`, `Turbidity_NTU` `0.00–4.45`, `Temperature_C` `16.56–27.45`
  - `Unsafe`: `pH` `6.09–9.96`, `TDS_ppm` `190.6–2806.1`, `Turbidity_NTU` `0.00–72.75`, `Temperature_C` `20.27–31.51`

### B. `water_potability.csv`
- **Shape**: `3,276` rows × `10` columns (`ph`, `Hardness`, `Solids`, `Chloramines`, `Sulfate`, `Conductivity`, `Organic_carbon`, `Trihalomethanes`, `Turbidity`, `Potability`)
- **Class Balance**: `0`: `1,998`, `1`: `1,278` (contains missing values in `ph`, `Sulfate`, `Trihalomethanes`).
- Not aligned directly with the 3-sensor ESP32 / manual screening schema without missing-feature assumptions.

---

## 2. Colab Cleaned Dataset & Notebook Status
- The Colab training notebook and exported cleaned dataset were **not present** in `e:\WaterCare_AI\` during this audit.
- Therefore, exact notebook cleaning steps (e.g., whether `Temperature_C` was dropped before or after deduplication, outlier removal rules, and `random_state` split configuration) remain **unverified** until the notebook is placed in the repository.

---

## 3. Limitations & Recommendations for Future Data Collection
1. `water_quality_dataset1.csv` exhibits sharp synthetic regime separation (`Safe` TDS capped at `211.0 ppm`, `Unsafe` TDS starting at `190.6 ppm`), which does not reflect real-world residential water where TDS between `211` and `500 ppm` is normally acceptable under BIS IS 10500:2012.
2. Collect real local household samples paired with accredited microbiological/chemical lab outcomes and use **group-aware splitting** (`GroupKFold` / `StratifiedGroupKFold` by house or water source) so readings from the same source do not leak across train and test sets.

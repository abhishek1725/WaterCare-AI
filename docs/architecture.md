# WaterCare AI — System Architecture & Implementation Plan

## 1. Workspace Inspection Summary
- Existing preserved directories:
  - `dataset/water_potability.csv` & `dataset/water_quality_dataset1.csv` (preserved untouched for future Google Colab Random Forest model training; **not** used to train any model inside this application).
  - `model/` (preserved as the designated directory for the future trained `.joblib` Random Forest artifact).
- Target modular layout:
  - `frontend/` — React 19 + Vite + TypeScript + Tailwind CSS + Recharts + TanStack Query + React Router.
  - `backend/` — FastAPI + SQLAlchemy 2.x + Alembic + Pydantic v2 + ReportLab + `qrcode`.
  - `database/` — Normalized Supabase PostgreSQL DDL (`schema.sql`), Row Level Security (`policies.sql`), and setup instructions.
  - `iot/` — Future ESP32 Arduino sketch (`iot/esp32/`) and Python IoT sensor simulator (`iot/simulator/`).
  - `docs/` — Architecture, API documentation, ML integration guide, IoT integration guide.

---

## 2. High-Level Architecture

```
+-------------------------------------------------------------------+
|                   React + Vite + TypeScript SPA                   |
|  Landing | Auth | Role Dashboards | Houses | Testing | Reports    |
|  IoT Monitor | Public QR Verification (/verify/:reportId)         |
+----------------------------------+--------------------------------+
                                   | HTTPS / REST JSON (Bearer JWT)
                                   v
+-------------------------------------------------------------------+
|                        FastAPI Backend                            |
|  - Auth & RBAC (Supabase JWT verification + Local Dev Auth mode)  |
|  - House & Tenant Assignment Module                               |
|  - Water Testing Orchestrator (Manual & IoT)                      |
|  - BIS IS 10500:2012 Rule-Based Assessment Engine                 |
|  - Modular ML Adapter (backend/app/ml/model_adapter.py)           |
|  - Quantity-Aware Recommendation Engine                           |
|  - Treatment Verification Engine (Rule-Based Material & Method)   |
|  - Water Quality Trend Analytics & Change/Anomaly Detector        |
|  - Smart Alert Evaluator (Deduplication & Cooldowns)              |
|  - ReportLab PDF Generator + QR Verification (Rate-Limited)       |
|  - IoT Ingestion Service (Device Auth, Dedup, Validation)         |
|  - Notifications & Audit Logging                                  |
+-------------------+-----------------------------------+-----------+
                    |                                   |
                    v                                   v
+---------------------------------------+   +-----------------------+
|  Supabase PostgreSQL + RLS + Storage  |   |  Future ML Artifact   |
|  (Local SQLite fallback when unset)   |   |  model/*.joblib       |
+---------------------------------------+   +-----------------------+
                    ^
                    | Wi-Fi HTTP REST (X-Device-API-Key)
+-------------------+-------------------+
|  ESP32 + pH / Turbidity / TDS Sensors |
|  (Simulator available for pre-HW dev) |
+---------------------------------------+
```

---

## 3. Dual-Mode Database & Authentication Strategy
To keep the system immediately runnable on Windows without cloud credentials while remaining 100% compatible with Supabase production:
1. **Database (`DATABASE_URL`)**:
   - Production: `postgresql+psycopg://...` pointing to Supabase PostgreSQL with `database/schema.sql` and `database/policies.sql`.
   - Local development: Defaults to `sqlite:///./watercare_local.db` using portable SQLAlchemy types (`Uuid`, `JSON`, timezone-aware `DateTime`) and Alembic migrations.
2. **Authentication (`AUTH_PROVIDER`)**:
   - `supabase`: Validates Supabase Auth JWTs (JWKS / HS256 secret) and maps `auth.users.id` to `profiles`. Frontend uses `@supabase/supabase-js` for login, signup, logout, and password recovery.
   - `local` (default when Supabase env vars are omitted): Uses PBKDF2-SHA256 password hashing (never plain-text) and signed HS256 JWTs issued by FastAPI `/api/auth/*`, supporting registration, login, logout, and password reset tokens locally.

---

## 4. Scientific & Safety Guardrails
1. **ML Placeholder Strictness**:
   - No fake Random Forest model, no training on `dataset/`, no fabricated ML predictions.
   - `model_adapter.py` accepts strictly 3 features in fixed order: `["pH", "Turbidity_NTU", "TDS_ppm"]`.
   - `sample_quantity_liters` and `treatment_quantity_liters` are **never** passed to the ML model.
   - When no `.joblib` artifact is present, `ml_status` returns `NOT_AVAILABLE` and UI renders `"ML model integration pending"`.
2. **BIS IS 10500:2012 Rule-Based Screening**:
   - pH: Acceptable `6.5 - 8.5`, Permissible `No relaxation`.
   - Turbidity: Acceptable `1 NTU`, Permissible `5 NTU`.
   - TDS: Acceptable `500 mg/L`, Permissible `2,000 mg/L`.
   - Categories: `Within acceptable limits`, `Requires attention`, `Outside reference limits`.
   - TDS > 500 ppm is not framed as an automatic direct health hazard.
   - Mandatory screening disclaimer included on every analysis, PDF, and public verification view.

---

## 5. Phased Execution Plan
1. **Phase 1**: Workspace inspection, architecture design, repo scaffolding.
2. **Phase 2**: PostgreSQL schema (`schema.sql`), RLS (`policies.sql`), SQLAlchemy models & Alembic setup.
3. **Phase 3**: FastAPI core, config, auth/RBAC, notifications, audit logs.
4. **Phase 4**: BIS IS 10500:2012 rule engine, ML adapter placeholder, recommendation engine.
5. **Phase 5**: House & water-source management + tenant assignment.
6. **Phase 6**: Manual water-quality testing, validation, immutable test & reading storage.
7. **Phase 7**: Role-based dashboard summary & historical trend analytics.
8. **Phase 8**: ReportLab PDF generation, QR code generation, rate-limited public verification.
9. **Phase 9**: IoT ingestion API, device registration/auth, simulator, ESP32 placeholder firmware.
10. **Phase 10**: Complete React + TypeScript + Tailwind + Recharts frontend (all 21 pages) & end-to-end tests.
11. **Phase 11**: Documentation (`README.md`, API, ML, IoT guides) and full verification run.
12. **Phase 12**: Two-level Platform Super Admin & Organization Admin architecture (`OrganizationType`, `Organization`, `OrganizationMember`, `OrganizationJoinRequest`, `OrganizationLocationAssignment`, `OrganizationSite`, `StorageFacility`, `WaterDistributionConnection`, `SamplingPoint`, `OrganizationEnrollment`, `SupportAccessGrant`), English/Malayalam bilingual UI (`i18next`), Light/Dark theme system, and operator recommendation decisions.

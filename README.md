# WaterCare AI — Smart Water Quality Monitoring, Analysis & House Reporting System

WaterCare AI is a modular full-stack web application designed for residential water-quality screening, property management, historical tracking, PDF screening reports, public QR verification, and future ESP32 IoT & Random Forest machine learning integration.

> **Important Project Status**
> - The Random Forest ML model is currently under development in Google Colab and is **not** bundled or faked.
> - Until the trained artifact is provided, the system operates transparently using an independent **BIS IS 10500:2012 rule-based screening engine** and displays `ML model integration pending`.
> - Physical IoT sensors are optional; a pre-hardware simulator (`SIMULATED`) and ESP32 firmware placeholder are included.

---

## Folder Structure

```text
WaterCare_AI/
├── backend/                 # FastAPI + SQLAlchemy + Alembic + ReportLab + QR
│   ├── app/
│   │   ├── api/             # REST routers (auth, houses, water_tests, reports, dashboard, iot, notifications, admin)
│   │   ├── core/            # Config, security, JWT verification, RBAC dependencies
│   │   ├── database/        # SQLAlchemy engine, session, portable base
│   │   ├── iot/             # IoT ingestion, validation, deduplication, simulator
│   │   ├── ml/              # Modular ML placeholder adapter (model_adapter.py)
│   │   ├── models/          # 13 ORM entities
│   │   ├── reports/         # ReportLab PDF + qrcode generator
│   │   ├── schemas/         # Pydantic v2 validation schemas
│   │   └── services/        # BIS rule engine, recommendations, notifications, audit logs
│   ├── tests/               # Pytest unit & end-to-end integration tests
│   └── requirements.txt
├── frontend/                # React + Vite + TypeScript + Tailwind + Recharts + TanStack Query
├── database/                # Supabase PostgreSQL schema.sql, policies.sql, SETUP.md
├── iot/
│   ├── esp32/               # Future Arduino IDE firmware placeholder
│   └── simulator/           # Python CLI sensor simulator
├── docs/                    # Architecture, API, ML integration, IoT integration docs
├── dataset/                 # Preserved research datasets (not used for in-app training)
└── model/                   # Target folder for future trained .joblib Random Forest artifact
```

---

## Quick Start on Windows (PowerShell)

The project runs **immediately out of the box** on Windows using local SQLite + built-in JWT authentication, and switches seamlessly to Supabase PostgreSQL + Supabase Auth when `.env` credentials are configured.

### 1. Backend Setup
```powershell
cd e:\WaterCare_AI\backend
python -m venv .venv
.\.venv\Scripts\pip.exe install -r requirements.txt
Copy-Item .env.example .env
```

Optional: create a secure initial Admin account (prompts interactively for password without storing credentials in files):
```powershell
.\.venv\Scripts\python.exe create_admin.py --email admin@watercare.org
```

Optional: seed clearly labelled demonstration property data (set `$env:WATERCARE_DEMO_PASSWORD` first if you wish to sign in to demo accounts):
```powershell
.\.venv\Scripts\python.exe seed_demo.py
```

Start the FastAPI backend:
```powershell
.\.venv\Scripts\uvicorn.exe app.main:app --reload --port 8000
```
- Swagger UI: `http://127.0.0.1:8000/docs`
- Health check: `http://127.0.0.1:8000/health`

### 2. Frontend Setup (New PowerShell Window)
```powershell
cd e:\WaterCare_AI\frontend
npm install
Copy-Item .env.example .env
npm run dev
```
Open `http://localhost:5173` in your browser.

---

## Sample Manual Testing Workflow
1. Register a House Owner account on `/register` (or log in as `owner@watercare.demo` if seeded).
2. Navigate to **Register House** (`/houses/new`) and create a property (auto-generates a unique `WC-PROP-YYYY-XXXX` ID).
3. Go to **Water Quality Testing** (`/testing`), select the house and water source, enter:
   - Sample quantity: `1` litre
   - Treatment quantity: `20` litres
   - pH: `7.2`, Turbidity: `2` NTU, TDS: `350` ppm
4. Submit to inspect the **BIS IS 10500:2012** breakdown (`Requires attention` due to Turbidity > 1 NTU), quantity-aware recommendations, and `ML model integration pending`.
5. Click **Generate PDF Screening Report**, preview the document, download the PDF, and open the **Public QR Verification** URL (`/verify/{token}`).

---

## Running Automated Tests
```powershell
cd e:\WaterCare_AI\backend
.\.venv\Scripts\python.exe -m pytest -v
```

```powershell
cd e:\WaterCare_AI\frontend
npm run build
```

---

## Supabase Production Configuration
See [database/SETUP.md](database/SETUP.md) for applying `database/schema.sql` and `database/policies.sql` in Supabase and configuring `AUTH_PROVIDER=supabase` and `DATABASE_URL`.

---

## Multi-Organization Governance & Extended Capabilities
- **Two-Level Administration**: Platform Super Admin (`/super-admin`) manages dynamic `OrganizationType` definitions (including `is_public` and `allow_self_join`), organization approvals, platform users, and audited support grants; Organization Admin (`/org`) manages sites/wards, buildings/facilities, sources, storage tanks, sampling points, members, invitations, self-join requests, and location-scoped member assignments (`location_manager`, `operator`, `monitoring_staff`, `inspector`, `viewer`).
- **Dynamic Organization Onboarding**: The split-screen landing page dynamically loads active public types via `GET /api/organization-types` and routes through `/register?orgType=<code>` and `/onboarding` (Create New Organization or Search & Request Join Existing Organization).
- **Treatment Verification & Operator Decisions**: Supports `ACCEPTED` / `REJECTED` operator decisions on recommendations (`POST /api/water-tests/{test_id}/recommendation/decision`), rule-based treatment record verification, linked post-treatment retesting, and before-and-after PDF reports with organization/location metadata and privacy-preserving QR verification.

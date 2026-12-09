# WaterCare AI — REST API Documentation

Interactive Swagger UI is served automatically at `/docs` (and ReDoc at `/redoc`) when FastAPI runs.

## Authentication (`/api/auth`)
- `GET /api/auth/config` — Public auth provider configuration (`local` or `supabase`).
- `POST /api/auth/register` — Register `owner` or `tenant` account (local dev mode).
- `POST /api/auth/login` — Authenticate and receive Bearer JWT (local dev mode).
- `POST /api/auth/logout` — Record logout audit event.
- `POST /api/auth/forgot-password` & `POST /api/auth/reset-password` — Password recovery flow.
- `GET /api/auth/me` & `PUT /api/auth/me` — Read/update current user profile and preferences.

## Houses & Members (`/api/houses`)
- `POST /api/houses` — Register property with auto-generated `property_id` (`owner`, `admin`).
- `GET /api/houses` — List authorized houses with `search`, `water_source`, and `district` filters.
- `GET /api/houses/{house_id}` — Detailed house view including water sources, assigned members, and counts.
- `PUT /api/houses/{house_id}` — Update property details (`owner`, `admin`).
- `DELETE /api/houses/{house_id}` — Delete property (`owner`, `admin`).
- `POST /api/houses/{house_id}/sources` & `DELETE /api/houses/{house_id}/sources/{source_id}` — Manage water sources.
- `POST /api/houses/{house_id}/members` & `DELETE /api/houses/{house_id}/members/{member_id}` — Assign/revoke tenant access.

## Water Testing & Analysis (`/api/water-tests`, `/api/analysis`, `/api/model/status`)
- `POST /api/water-tests` — Validate inputs, execute BIS IS 10500:2012 rule engine, run ML adapter (`pH`, `Turbidity_NTU`, `TDS_ppm` only), generate recommendations, store immutable test + reading, and trigger notifications.
- `GET /api/water-tests` — Filterable historical test list (`house_id`, `testing_method`, `data_source_type`, `screening_result`, `date_from`, `date_to`).
- `GET /api/water-tests/{test_id}` — Detailed screening result for one test.
- `GET /api/houses/{house_id}/water-tests` — House-specific history.
- `POST /api/analysis` — Non-persistent screening preview.
- `GET /api/model/status` — Live ML artifact availability and expected feature contract.

## Reports & QR Verification (`/api/reports`, `/api/verify`)
- `POST /api/reports/generate` — Generate `AI-ASSISTED WATER QUALITY SCREENING REPORT` PDF and verification token.
- `GET /api/reports` & `GET /api/reports/{report_id}` — List and inspect authorized reports.
- `GET /api/reports/{report_id}/download` — Protected PDF download.
- `GET /api/reports/{report_id}/qr` — QR code PNG image.
- `GET /api/verify/{report_id}` — Public rate-limited verification endpoint (returns non-PII screening summary and logs verification audit).

## Dashboard & Analytics (`/api/dashboard`)
- `GET /api/dashboard/summary` — Role-scoped KPIs, latest reading, recent reports, notifications, and admin system stats.
- `GET /api/dashboard/trends?granularity=daily|weekly|monthly` — Aggregated parameter trend series.

## IoT & Simulation (`/api/iot`)
- `POST /api/iot/devices/register` — Provision device and return one-time `X-Device-API-Key`.
- `GET /api/iot/devices` — List devices and refresh disconnected statuses.
- `POST /api/iot/readings` — Device-authenticated telemetry ingestion (`X-Device-API-Key`).
- `POST /api/iot/simulate` — Trigger clearly labelled `SIMULATED` reading.
- `POST /api/iot/devices/check-status` — Detect stale devices (> 15 min) and notify owners.

## Notifications & Admin (`/api/notifications`, `/api/admin`)
- `GET /api/notifications`, `POST /api/notifications/{id}/read`, `POST /api/notifications/read-all`
- `GET /api/admin/users`, `PATCH /api/admin/users/{user_id}`, `GET /api/admin/audit-logs`, `POST /api/admin/seed-demo`

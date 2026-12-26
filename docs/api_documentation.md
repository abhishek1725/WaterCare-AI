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

## Dashboard & Analytics (`/api/dashboard`, `/api/analytics`)
- `GET /api/dashboard/summary` — Role-scoped KPIs, latest reading, recent reports, notifications, and admin system stats.
- `GET /api/dashboard/trends?granularity=daily|weekly|monthly` — Aggregated parameter trend series.
- `GET /api/analytics/trends` — Dedicated water quality trend analytics with date presets (`7d`, `30d`, `3m`, `6m`, custom `date_from`/`date_to`), property/water_source/testing_method filters, 8 KPI cards, non-interpolated per-parameter time series, min/max/avg/latest/prev statistics with BIS reference limits, treatment effectiveness comparisons, and historical anomalies.
- `GET /api/analytics/anomalies` — List detected historical anomalies, statistical shifts, and IoT sensor-fault diagnostics per house/parameter.

## Treatments, Verification & Comparisons (`/api/treatments`)
- `GET /api/treatments/catalog` — Controlled catalog of treatment methods, materials, and allowed units.
- `GET /api/treatments/recommendation-context/{test_id}` — Original water-test readings, BIS screening, and recommendation snapshot linked to the test.
- `POST /api/treatments/verify-preview` — Non-persistent rule-based preview validating treatment method, target parameter, material (with fuzzy typo suggestions), water volume, units, dosage safety (never calculating chlorination dosage from pH/turbidity/TDS alone), and chemical-mixing guards.
- `POST /api/treatments` & `PATCH /api/treatments/{treatment_id}` — Persist or update treatment record with full server-side verification findings, warning acknowledgement, alternative treatment explanation, and immutable audit history.
- `GET /api/treatments` & `GET /api/treatments/{treatment_id}` — List and inspect authorized treatment records.
- `POST /api/treatments/comparisons` & `GET /api/treatments/comparisons` — Link post-treatment test to initial test & treatment record, evaluate parameter changes vs BIS limits, and update post-treatment verification evidence.

## IoT & Simulation (`/api/iot`)
- `POST /api/iot/devices/register` — Provision device with configurable `expected_interval_minutes`, `disconnect_threshold_minutes`, `calibration_interval_days` and return one-time `X-Device-API-Key`.
- `GET /api/iot/devices` — List devices and refresh disconnected statuses against each device's configured threshold.
- `PATCH /api/iot/devices/{device_id}` — Update device intervals/thresholds or mark sensor calibration timestamp.
- `POST /api/iot/readings` — Device-authenticated telemetry ingestion (`X-Device-API-Key`), consecutive error tracking, and invalid-packet alerting.
- `POST /api/iot/simulate` — Trigger clearly labelled `SIMULATED` reading.
- `POST /api/iot/devices/check-status` — Detect stale devices per configurable threshold and calibration due alerts.

## Notifications & Admin (`/api/notifications`, `/api/admin`)
- `GET /api/notifications` (supports `category`, `severity`, `unread_only` filters), `POST /api/notifications/evaluate` (runs deduplicated smart water-quality, treatment, and IoT checks), `POST /api/notifications/{id}/read`, `POST /api/notifications/read-all`
- `GET /api/admin/users`, `PATCH /api/admin/users/{user_id}`, `GET /api/admin/audit-logs`, `POST /api/admin/seed-demo`

## Multi-Organization, Self-Join, Location Scoping & Verification Endpoints
- **Public & Onboarding Catalog**: `GET /api/organization-types`, `GET /api/orgs/registration-types`, `GET /api/orgs/search`, `POST /api/orgs/register`, `GET /api/orgs/mine`
- **Invitations & Self-Join Requests**: `POST /api/orgs/{org_id}/join-requests`, `GET /api/orgs/join-requests/mine`, `POST /api/orgs/join-requests/{req_id}/cancel`, `GET /api/orgs/{org_id}/join-requests`, `POST /api/orgs/{org_id}/join-requests/{req_id}/respond`
- **Location-Scoped Member Assignments**: `GET /api/orgs/{org_id}/location-assignments`, `POST /api/orgs/{org_id}/location-assignments`, `DELETE /api/orgs/{org_id}/location-assignments/{assignment_id}`
- **Recommendation Operator Decision**: `POST /api/water-tests/{test_id}/recommendation/decision`
- **Platform Super Admin**: `GET/POST/PUT /api/super-admin/organization-types`, `GET /api/super-admin/organizations`, `POST /api/super-admin/organizations/{org_id}/approve|reject|suspend|reactivate`, `GET /api/super-admin/users`, `GET /api/super-admin/health`, `GET /api/super-admin/audit-logs`

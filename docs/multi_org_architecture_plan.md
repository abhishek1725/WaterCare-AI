# WaterCare AI – Two-Level Multi-Organization Architecture & Migration Plan

## 1. Current Architecture Analysis

### Existing Model & Role Coupling
- **Authentication & Identity (`profiles` + `app/core/deps.py`)**: Uses a single flat `role` string (`"admin" | "owner" | "tenant"`) backed by either local PBKDF2+JWT or Supabase Auth JWT verification.
- **Authorization (`get_authorized_house`, `_scoped_house_ids`, `_authorized_tests_query`)**:
  - `"admin"` previously bypassed house ownership checks across `/api/houses`, `/api/water-tests`, `/api/dashboard`, `/api/treatments`, `/api/reports`, `/api/iot`, and `/api/admin/*`.
  - `"owner"` was directly tied to `House.owner_id`.
  - `"tenant"` was tied to `HouseMember(house_id, user_id)` with `can_view_history` and `can_download_reports`.
- **Resource Model**: Flat `House -> WaterSource / IoTDevice -> WaterTest -> WaterReading / MLPrediction / Recommendation -> TreatmentRecord -> TreatmentComparison -> WaterQualityReport -> ReportVerification`.
- **Frontend (`App.tsx`, `DashboardLayout.tsx`, `AuthContext.tsx`)**: Single-level sidebar and three role dashboards (`/admin`, `/dashboard`, `/tenant`) with no multi-tenancy, no organization switcher, no dynamic organization types, and no site/storage/distribution/sampling hierarchy.

### Key Dependencies Identified
1. All existing `water_tests`, `water_readings`, `treatment_records`, `treatment_comparisons`, `water_quality_reports`, `iot_devices`, `water_quality_anomalies`, and `notifications` link via `house_id` (`houses.id`). Preserving `houses` as the Building/House/Facility unit preserves 100% of existing UUIDs, history, QR tokens, and ML/BIS workflows.
2. Existing tests (`test_api_end_to_end.py`) create `Profile(role="admin")` and call `/api/admin/users` and `/api/admin/audit-logs`. Maintaining Platform Super Admin access for `platform_role == "super_admin"` (and legacy `role == "admin"`) preserves backward compatibility while strictly blocking Organization Admins from platform endpoints.

---

## 2. Proposed Two-Level Administration Architecture

```
WATERCARE AI PLATFORM
├── LEVEL 1: PLATFORM SUPER ADMIN (/super-admin/*, /api/super-admin/*, /api/admin/*)
│   ├── System Overview & Aggregate KPIs
│   ├── Dynamic Organization Type Management (Fields, Modules, Location Hierarchy, Default Roles)
│   ├── Organization Directory & Approval Workflow (Pending, Active, Rejected, Suspended, Inactive)
│   ├── Platform User Management & Session Revocation (No silent reading access; password/hash hidden)
│   ├── System Configuration (Modules, Language/Theme Defaults, Registration Rules, Feature Flags)
│   ├── System Health & Monitoring (DB, Alembic, ML Model, IoT, PDF, Notifications)
│   ├── Platform Aggregate Analytics
│   ├── Platform Audit Logs (Immutable)
│   └── Exceptional Audited Time-Limited Support Access Grants
│
└── LEVEL 2: REGISTERED ORGANIZATIONS (/org/*, /api/orgs/*)
    ├── ORGANIZATION ADMIN & ROLE-BASED MEMBERS
    │   ├── Organization Overview (Scoped strictly to active organization)
    │   ├── Organization Profile & Sensitive Identity Approval Requests
    │   ├── Member Management, Email Invitations & Role/Permission Assignment
    │   ├── Multi-Site / Campus / Ward Management
    │   ├── Building / House / Facility Management
    │   ├── Water Source Management (13+ source types + custom)
    │   ├── Storage Facility & Multi-Source/Tank Distribution Connections
    │   ├── Sampling Point Management
    │   ├── Panchayat / Government Enrollment & Explicit Consent Data Sharing
    │   ├── IoT Device Management, Water Testing (Manual & IoT), Treatment Verification
    │   ├── Trend Analytics, Change Detection, Alerts, Bilingual PDF Reports & QR Verification
    │   └── Support Access Grant Authorization
    └── Default Roles: org_admin, water_quality_manager, operator, inspector, viewer (+ custom roles)
```

---

## 3. Entity Relationship Diagram

```mermaid
erDiagram
    PROFILES ||--o{ ORGANIZATION_MEMBERS : joins
    PROFILES ||--o{ SUPPORT_ACCESS_GRANTS : receives_or_grants
    ORGANIZATION_TYPES ||--o{ ORGANIZATION_TYPE_FIELDS : defines
    ORGANIZATION_TYPES ||--o{ ORGANIZATION_TYPE_MODULES : enables
    ORGANIZATION_TYPES ||--o{ ORGANIZATIONS : classifies
    ORGANIZATIONS ||--o{ ORGANIZATION_MEMBERS : has
    ORGANIZATIONS ||--o{ ORGANIZATION_ROLES : configures
    ORGANIZATIONS ||--o{ ORGANIZATION_INVITATIONS : sends
    ORGANIZATIONS ||--o{ ORGANIZATION_SITES : contains
    ORGANIZATIONS ||--o{ HOUSES : owns_facilities
    ORGANIZATIONS ||--o{ WATER_SOURCES : manages
    ORGANIZATIONS ||--o{ STORAGE_FACILITIES : manages
    ORGANIZATIONS ||--o{ WATER_DISTRIBUTION_CONNECTIONS : connects
    ORGANIZATIONS ||--o{ SAMPLING_POINTS : monitors
    ORGANIZATIONS ||--o{ ORGANIZATION_ENROLLMENTS : parent_or_child
    ORGANIZATION_SITES ||--o{ HOUSES : groups
    ORGANIZATION_SITES ||--o{ STORAGE_FACILITIES : hosts
    HOUSES ||--o{ WATER_SOURCES : has
    HOUSES ||--o{ STORAGE_FACILITIES : has
    HOUSES ||--o{ SAMPLING_POINTS : has
    HOUSES ||--o{ IOT_DEVICES : installs
    HOUSES ||--o{ WATER_TESTS : records
    WATER_SOURCES ||--o{ WATER_DISTRIBUTION_CONNECTIONS : feeds
    STORAGE_FACILITIES ||--o{ WATER_DISTRIBUTION_CONNECTIONS : distributes
    SAMPLING_POINTS ||--o{ WATER_TESTS : sampled_at
    WATER_TESTS ||--|| WATER_READINGS : stores
    WATER_TESTS ||--o| ML_PREDICTIONS : evaluates
    WATER_TESTS ||--o| RECOMMENDATIONS : advises
    WATER_TESTS ||--o{ TREATMENT_RECORDS : triggers
    TREATMENT_RECORDS ||--o{ TREATMENT_COMPARISONS : compares
    WATER_TESTS ||--o{ WATER_QUALITY_REPORTS : generates
    WATER_QUALITY_REPORTS ||--o{ REPORT_VERIFICATIONS : audits
```

---

## 4. Platform and Organization Permission Matrix

| Capability | Platform Super Admin | Org Admin | Water Quality Manager | Operator | Inspector | Viewer |
|---|---|---|---|---|---|---|
| Manage Organization Types & Global Config | Yes | No (403) | No | No | No | No |
| Approve / Suspend / Reactivate Orgs | Yes | No (403) | No | No | No | No |
| Platform Users & Session Revocation | Yes | No (403) | No | No | No | No |
| Private Org Water Readings (Default) | No (unless active Support Grant) | Own Org | Own Org | Own Org | Own Org | Own Org (if permitted) |
| Manage Org Profile & Members & Roles | Via Support Grant only | Own Org | No | No | No | No |
| Manage Sites / Facilities / Sources / Tanks / Points | No | Own Org | Yes | No | Limited | No |
| Register & Configure IoT Devices | No | Own Org | Yes | Yes | No | No |
| Conduct Manual Water Tests | No | Own Org | Yes | Yes | Yes | No |
| Record & Update Treatments | No | Own Org | Yes | Yes | No | No |
| Verify Treatment Entries / Review Warnings | No | Own Org | Yes | No | Yes | No |
| Generate PDF Screening Reports | No | Own Org | Yes | Yes | Yes | No |
| View Analytics & History & Audit History | Aggregate platform analytics only | Own Org | Yes | Partial | Yes | View History/Reports |
| Approve Panchayat Data Sharing | No | Participating Org Admin | No | No | No | No |

---

## 5. API Endpoint Changes
- **Existing Endpoints Preserved**: `/api/auth/*`, `/api/houses/*`, `/api/water-tests/*`, `/api/analysis`, `/api/model/status`, `/api/reports/*`, `/api/verify/{token}`, `/api/dashboard/*`, `/api/iot/*`, `/api/notifications/*`, `/api/treatments/*`, `/api/admin/*` (strictly locked to Platform Super Admin).
- **Auth Context Extensions (`/api/auth/me`, `/api/auth/login`, `/api/auth/register`)**:
  - Returns `is_super_admin`, `platform_role`, `token_version`, and `memberships` (list of organizations, status, role_code, effective permissions, organization_type metadata, enabled modules).
  - Supports `X-Organization-Id` header or `?organization_id=` scope validation against the caller's active membership.
- **Public Organization Catalog**: `GET /api/organization-types` (returns active dynamic org types with custom fields, default modules, and hierarchy labels).
- **Onboarding & Invitations (`/api/orgs/*`, `/api/invitations/*`)**:
  - `POST /api/orgs/register` (create pending or active org depending on type `requires_approval`), `GET /api/orgs/mine`
  - `GET /api/invitations/pending` (for signed-in user email), `POST /api/invitations/accept`
- **Level 1 Platform Super Admin (`/api/super-admin/*`)**:
  - `/overview`, `/organization-types` (CRUD + fields + modules), `/organizations` (list, detail summary, approve, reject, suspend, reactivate, approve identity changes), `/users` (list, filter, disable/reactivate, revoke sessions, activity), `/config`, `/system-health`, `/analytics`, `/audit-logs`, `/support-grants`
- **Level 2 Organization Admin & Resources (`/api/orgs/{org_id}/*`)**:
  - `/overview`, `/profile` (PUT, sensitive changes queued for Super Admin approval), `/audit-logs`, `/support-grants` (create/revoke support grant)
  - `/members` (list, update role/permissions/status, remove), `/invitations` (create, list, resend, cancel), `/roles` (list, create/update custom role permissions bounded by platform rules)
  - `/sites` (CRUD), `/facilities` (CRUD houses/buildings/labs/hostels), `/water-sources` (CRUD expanded types), `/storage-facilities` (CRUD), `/connections` (CRUD source-tank-building distribution links), `/sampling-points` (CRUD)
  - `/enrollments` (Panchayat enrollment invitations, consent approval/revocation, consented ward summaries & shared tests)

---

## 6. Database Migration Plan
- **Additive Alembic Migration (`4d8a1c3e5f7b_multi_org_two_level_admin.py`)**:
  1. Extend `profiles` (`platform_role`, `token_version`, `last_login_at`, `failed_login_attempts`, `last_failed_login_at`).
  2. Create `platform_roles`, `platform_permissions`, `platform_configs`, `organization_types`, `organization_type_fields`, `organization_type_modules`, `organizations`, `organization_roles`, `organization_permissions`, `organization_members`, `organization_invitations`, `administrative_areas`, `organization_sites`, `storage_facilities`, `water_distribution_connections`, `sampling_points`, `organization_enrollments`, `support_access_grants`.
  3. Add nullable `organization_id`, `site_id`, `facility_type`, `custom_fields_json` on `houses`; `organization_id`, `site_id`, `custom_source_type` on `water_sources`; `organization_id`, `site_id`, `storage_facility_id`, `sampling_point_id` on `iot_devices` and `water_tests`; `organization_id` on `treatment_records`, `treatment_comparisons`, `water_quality_reports`, `notifications`, `audit_logs`.
  4. **Safe Non-Destructive Backfill**:
     - Seed default `organization_types` (`household`, `school`, `college`, `panchayat`, `municipality`, `corporation`, `hospital`, `office`, `industry`, `apartment_association`, `government_department`, `ngo`, `water_treatment_facility`, `public_water_organization`, `other`).
     - Seed `platform_roles`, `organization_permissions`, and default `platform_configs`.
     - Map existing `profiles` with `role='admin'` -> `platform_role='super_admin'`.
     - For existing `houses` grouped by `owner_id`: create a `Household` `Organization`, add owner as `org_admin` in `organization_members`, attach `house.organization_id`, and map existing `house_members` to `viewer` `organization_members` preserving `can_view_history` / `can_download_reports`.
     - Propagate `organization_id` onto linked `water_sources`, `iot_devices`, `water_tests`, `treatment_records`, `treatment_comparisons`, `water_quality_reports`.
- **Supabase SQL & RLS**: Update `database/schema.sql` and `database/policies.sql` with `is_super_admin()`, `is_org_member()`, `is_org_admin()`, `has_active_support_grant()`, and strict org-scoped policies.

---

## 7. Frontend Routing Plan
- **Public & Onboarding**: `/`, `/login`, `/register`, `/forgot-password`, `/verify/:reportId`, `/onboarding` (accept invitations / register organization), `/invite/accept`
- **Level 1 Super Admin Layout & Routes (`SuperAdminLayout`, strictly guarded by `requireSuperAdmin`)**:
  - `/super-admin` (Platform Overview)
  - `/super-admin/organization-types` (Dynamic Org Types, Fields & Modules)
  - `/super-admin/organizations` (Directory, Approvals, Suspensions, Resource Summaries)
  - `/super-admin/users` (Platform Users, Session Revocation, Activity)
  - `/super-admin/analytics` (Platform Aggregate Analytics)
  - `/super-admin/system-health` (Service & DB & ML Health)
  - `/super-admin/config` (Global Platform Configuration)
  - `/super-admin/audit-logs` (Immutable Platform Audit Logs & Support Grants)
  - `/admin` -> redirects to `/super-admin` for Super Admins (and blocks Organization Admins!)
- **Level 2 Organization Workspace (`DashboardLayout` with Active Org Header + Org Switcher)**:
  - `/org` / `/dashboard` (Adaptive Organization Dashboard adapted to Organization Type & Role)
  - `/org/profile` (Organization Profile & Support Access Grants)
  - `/org/members` (Members, Invitations, Roles & Permissions)
  - `/org/resources` (Sites / Wards, Facilities, Water Sources, Storage, Distribution, Sampling Points)
  - `/org/enrollments` (Panchayat / Institutional Enrollment & Data Sharing Consent)
  - `/org/audit-logs` (Organization Audit History)
  - Existing preserved operational routes (`/houses`, `/houses/new`, `/houses/:houseId`, `/testing`, `/tests/:testId`, `/treatments`, `/treatments/:treatmentId/post-test`, `/comparisons/:comparisonId`, `/history`, `/analytics`, `/iot/monitoring`, `/iot/devices`, `/reports`, `/reports/:reportId/preview`, `/notifications`, `/profile`, `/settings`) scoped cleanly to active organization!

---

## 8. Security Implementation Plan
1. **Privilege Separation**: `platform_role == "super_admin"` cannot be set via registration, org endpoints, or profile updates. `require_super_admin` guards all `/api/super-admin/*` and `/api/admin/*`. Org Admins receive HTTP `403 Forbidden` on platform endpoints.
2. **Backend Org Enforcement**: Every organization-scoped endpoint validates active `OrganizationMember` membership (`status == "ACTIVE"`) and target organization `status == "ACTIVE"` (suspended organizations block operational writes/access while preserving historical data for audit/support grant).
3. **Cross-Org URL Manipulation Defense**: Never trust frontend org IDs without verifying membership (`OrganizationMember`) or an explicit approved `OrganizationEnrollment` with appropriate `consent_scope`, or an explicit unexpired, unrevoked `SupportAccessGrant`.
4. **Privilege Escalation Prevention**: Org Admins can only grant permissions inside the platform-permitted ceiling (`organization_permissions`) and can never create `super_admin` or modify `platform_role`.
5. **Session Revocation**: JWT includes `tv` (`token_version`); `get_current_user` validates `payload["tv"] == profile.token_version` (when `tv` is present or required after revocation).
6. **Invitation Security**: Cryptographically random URL-safe tokens stored only as SHA-256 hashes with expiry enforcement and email match verification.

---

## 9. Testing Plan
- **Backend Automated Pytest Suite**:
  - Keep all 20 existing tests passing (E2E, ML model integration, rule engine, treatment comparison, verification, analytics, alerts, anomaly detection, Malayalam PDF).
  - Add comprehensive multi-org tests verifying all 24 acceptance criteria (Super Admin login, Org Admin 403 on Super Admin routes, dynamic Org Type CRUD, Org approval/suspend/reactivate lifecycle blocking access while preserving data, Platform user disable & session revocation, Org member invitations + multi-org memberships with distinct roles, cross-org URL ID tampering 403, privilege escalation protection, Panchayat enrollment & consent isolation, multi-site/storage/distribution/sampling point testing, Support Access Grant time-limited & audited workflow, Alembic upgrade/downgrade verification).
- **Frontend Verification**:
  - EN/ML i18n key parity check across all namespaces (zero missing keys).
  - `npm run build` (`tsc -b && vite build`) with zero TypeScript or bundler errors.

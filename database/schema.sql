-- ============================================================================
-- WaterCare AI - Supabase PostgreSQL Database Schema
-- Compatible with PostgreSQL 15+ / Supabase
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Helper trigger function for automatic updated_at maintenance
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 1. PROFILES -----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    supabase_user_id UUID UNIQUE,
    email TEXT NOT NULL UNIQUE,
    full_name TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('admin', 'owner', 'tenant', 'user', 'member')),
    phone TEXT,
    organization TEXT,
    district TEXT,
    state TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    email_notifications_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    preferred_unit_system TEXT NOT NULL DEFAULT 'metric',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles(role);
CREATE INDEX IF NOT EXISTS idx_profiles_email ON public.profiles(email);
CREATE INDEX IF NOT EXISTS idx_profiles_supabase_user_id ON public.profiles(supabase_user_id);

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
    BEFORE UPDATE ON public.profiles
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 2. HOUSES -------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.houses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    property_id TEXT NOT NULL UNIQUE,
    owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    house_name TEXT NOT NULL,
    owner_name TEXT NOT NULL,
    address TEXT NOT NULL,
    district TEXT NOT NULL,
    state TEXT NOT NULL,
    postal_code TEXT NOT NULL,
    water_source TEXT NOT NULL CHECK (water_source IN ('Well', 'Borewell', 'Municipal supply', 'Water tank', 'Other')),
    description TEXT DEFAULT '',
    registration_date DATE NOT NULL DEFAULT CURRENT_DATE,
    is_sample_data BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_houses_owner_id ON public.houses(owner_id);
CREATE INDEX IF NOT EXISTS idx_houses_property_id ON public.houses(property_id);
CREATE INDEX IF NOT EXISTS idx_houses_district_state ON public.houses(district, state);

DROP TRIGGER IF EXISTS trg_houses_updated_at ON public.houses;
CREATE TRIGGER trg_houses_updated_at
    BEFORE UPDATE ON public.houses
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 3. HOUSE MEMBERS (Tenant Assignments) ---------------------------------------
CREATE TABLE IF NOT EXISTS public.house_members (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    house_id UUID NOT NULL REFERENCES public.houses(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    member_role TEXT NOT NULL DEFAULT 'tenant' CHECK (member_role IN ('tenant', 'co_owner')),
    can_view_history BOOLEAN NOT NULL DEFAULT TRUE,
    can_download_reports BOOLEAN NOT NULL DEFAULT TRUE,
    assigned_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_house_member UNIQUE (house_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_house_members_user_id ON public.house_members(user_id);
CREATE INDEX IF NOT EXISTS idx_house_members_house_id ON public.house_members(house_id);

DROP TRIGGER IF EXISTS trg_house_members_updated_at ON public.house_members;
CREATE TRIGGER trg_house_members_updated_at
    BEFORE UPDATE ON public.house_members
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 4. WATER SOURCES ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.water_sources (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    house_id UUID NOT NULL REFERENCES public.houses(id) ON DELETE CASCADE,
    source_name TEXT NOT NULL,
    source_type TEXT NOT NULL CHECK (source_type IN ('Well', 'Borewell', 'Municipal supply', 'Water tank', 'Other')),
    description TEXT DEFAULT '',
    is_primary BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_water_sources_house_id ON public.water_sources(house_id);

DROP TRIGGER IF EXISTS trg_water_sources_updated_at ON public.water_sources;
CREATE TRIGGER trg_water_sources_updated_at
    BEFORE UPDATE ON public.water_sources
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 5. IOT DEVICES --------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.iot_devices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    house_id UUID NOT NULL REFERENCES public.houses(id) ON DELETE CASCADE,
    water_source_id UUID REFERENCES public.water_sources(id) ON DELETE SET NULL,
    owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    device_uid TEXT NOT NULL UNIQUE,
    device_name TEXT NOT NULL,
    hardware_type TEXT NOT NULL DEFAULT 'ESP32',
    firmware_version TEXT DEFAULT 'placeholder-1.0.0',
    api_key_hash TEXT NOT NULL,
    api_key_prefix TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'PROVISIONED' CHECK (status IN ('PROVISIONED', 'ONLINE', 'OFFLINE', 'DISCONNECTED')),
    is_simulated BOOLEAN NOT NULL DEFAULT TRUE,
    last_seen_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_iot_devices_house_id ON public.iot_devices(house_id);
CREATE INDEX IF NOT EXISTS idx_iot_devices_device_uid ON public.iot_devices(device_uid);

DROP TRIGGER IF EXISTS trg_iot_devices_updated_at ON public.iot_devices;
CREATE TRIGGER trg_iot_devices_updated_at
    BEFORE UPDATE ON public.iot_devices
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 6. WATER TESTS (Immutable Test Header) --------------------------------------
CREATE TABLE IF NOT EXISTS public.water_tests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    test_code TEXT NOT NULL UNIQUE,
    house_id UUID NOT NULL REFERENCES public.houses(id) ON DELETE CASCADE,
    water_source_id UUID REFERENCES public.water_sources(id) ON DELETE SET NULL,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    iot_device_id UUID REFERENCES public.iot_devices(id) ON DELETE SET NULL,
    water_source_label TEXT NOT NULL,
    sample_quantity_liters DOUBLE PRECISION NOT NULL CHECK (sample_quantity_liters > 0),
    treatment_quantity_liters DOUBLE PRECISION NOT NULL CHECK (treatment_quantity_liters > 0),
    testing_method TEXT NOT NULL CHECK (testing_method IN ('MANUAL', 'IOT')),
    data_source_type TEXT NOT NULL DEFAULT 'MANUAL' CHECK (data_source_type IN ('MANUAL', 'REAL_IOT', 'SIMULATED')),
    is_sample_data BOOLEAN NOT NULL DEFAULT FALSE,
    tested_at TIMESTAMPTZ NOT NULL,
    ml_status TEXT NOT NULL DEFAULT 'NOT_AVAILABLE',
    overall_screening_result TEXT NOT NULL CHECK (
        overall_screening_result IN (
            'Within acceptable limits',
            'Requires attention',
            'Outside reference limits'
        )
    ),
    rule_assessment_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
    notes TEXT DEFAULT '',
    dedup_hash TEXT UNIQUE,
    test_stage TEXT NOT NULL DEFAULT 'INITIAL' CHECK (test_stage IN ('INITIAL', 'POST_TREATMENT')),
    original_test_id UUID REFERENCES public.water_tests(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_water_tests_house_tested_at ON public.water_tests(house_id, tested_at DESC);
CREATE INDEX IF NOT EXISTS idx_water_tests_user_id ON public.water_tests(user_id);
CREATE INDEX IF NOT EXISTS idx_water_tests_result ON public.water_tests(overall_screening_result);
CREATE INDEX IF NOT EXISTS idx_water_tests_original_test_id ON public.water_tests(original_test_id);

DROP TRIGGER IF EXISTS trg_water_tests_updated_at ON public.water_tests;
CREATE TRIGGER trg_water_tests_updated_at
    BEFORE UPDATE ON public.water_tests
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 7. WATER READINGS -----------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.water_readings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    test_id UUID NOT NULL REFERENCES public.water_tests(id) ON DELETE CASCADE,
    house_id UUID NOT NULL REFERENCES public.houses(id) ON DELETE CASCADE,
    iot_device_id UUID REFERENCES public.iot_devices(id) ON DELETE SET NULL,
    ph DOUBLE PRECISION NOT NULL CHECK (ph >= 0 AND ph <= 14),
    turbidity_ntu DOUBLE PRECISION NOT NULL CHECK (turbidity_ntu >= 0),
    tds_ppm DOUBLE PRECISION NOT NULL CHECK (tds_ppm >= 0),
    is_valid BOOLEAN NOT NULL DEFAULT TRUE,
    validation_notes TEXT DEFAULT '',
    data_source_type TEXT NOT NULL DEFAULT 'MANUAL' CHECK (data_source_type IN ('MANUAL', 'REAL_IOT', 'SIMULATED')),
    recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_water_readings_test_id ON public.water_readings(test_id);
CREATE INDEX IF NOT EXISTS idx_water_readings_house_recorded ON public.water_readings(house_id, recorded_at DESC);

DROP TRIGGER IF EXISTS trg_water_readings_updated_at ON public.water_readings;
CREATE TRIGGER trg_water_readings_updated_at
    BEFORE UPDATE ON public.water_readings
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 8. ML PREDICTIONS -----------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ml_predictions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    test_id UUID NOT NULL UNIQUE REFERENCES public.water_tests(id) ON DELETE CASCADE,
    model_name TEXT,
    model_version TEXT,
    feature_order JSONB NOT NULL DEFAULT '["pH", "Turbidity_NTU", "TDS_ppm"]'::jsonb,
    ml_status TEXT NOT NULL DEFAULT 'NOT_AVAILABLE' CHECK (ml_status IN ('NOT_AVAILABLE', 'AVAILABLE', 'ERROR')),
    predicted_label TEXT,
    probability_score DOUBLE PRECISION,
    raw_output JSONB,
    evaluated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_ml_predictions_updated_at ON public.ml_predictions;
CREATE TRIGGER trg_ml_predictions_updated_at
    BEFORE UPDATE ON public.ml_predictions
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 9. RECOMMENDATIONS ----------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.recommendations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    test_id UUID NOT NULL UNIQUE REFERENCES public.water_tests(id) ON DELETE CASCADE,
    house_id UUID NOT NULL REFERENCES public.houses(id) ON DELETE CASCADE,
    treatment_quantity_liters DOUBLE PRECISION NOT NULL CHECK (treatment_quantity_liters > 0),
    overall_category TEXT NOT NULL,
    requires_lab_testing BOOLEAN NOT NULL DEFAULT FALSE,
    summary TEXT NOT NULL,
    items JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_recommendations_house_id ON public.recommendations(house_id);

DROP TRIGGER IF EXISTS trg_recommendations_updated_at ON public.recommendations;
CREATE TRIGGER trg_recommendations_updated_at
    BEFORE UPDATE ON public.recommendations
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 10. TREATMENT RECORDS & BEFORE-AND-AFTER COMPARISONS ------------------------
CREATE TABLE IF NOT EXISTS public.treatment_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    treatment_code TEXT NOT NULL UNIQUE,
    house_id UUID NOT NULL REFERENCES public.houses(id) ON DELETE CASCADE,
    original_test_id UUID NOT NULL REFERENCES public.water_tests(id) ON DELETE CASCADE,
    recorded_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    treatment_method TEXT NOT NULL,
    target_parameter TEXT NOT NULL DEFAULT 'General',
    treatment_description TEXT DEFAULT '',
    treatment_quantity_liters DOUBLE PRECISION NOT NULL CHECK (treatment_quantity_liters > 0),
    treatment_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    status TEXT NOT NULL DEFAULT 'COMPLETED' CHECK (status IN ('PLANNED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED')),
    performed_by TEXT DEFAULT '',
    materials_used TEXT DEFAULT '',
    notes TEXT DEFAULT '',
    supporting_document_filename TEXT,
    supporting_document_path TEXT,
    post_treatment_test_id UUID REFERENCES public.water_tests(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_treatment_records_house_id ON public.treatment_records(house_id);
CREATE INDEX IF NOT EXISTS idx_treatment_records_original_test_id ON public.treatment_records(original_test_id);

DROP TRIGGER IF EXISTS trg_treatment_records_updated_at ON public.treatment_records;
CREATE TRIGGER trg_treatment_records_updated_at
    BEFORE UPDATE ON public.treatment_records
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE IF NOT EXISTS public.treatment_comparisons (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    comparison_code TEXT NOT NULL UNIQUE,
    house_id UUID NOT NULL REFERENCES public.houses(id) ON DELETE CASCADE,
    original_test_id UUID NOT NULL REFERENCES public.water_tests(id) ON DELETE CASCADE,
    treatment_record_id UUID NOT NULL REFERENCES public.treatment_records(id) ON DELETE CASCADE,
    post_treatment_test_id UUID NOT NULL UNIQUE REFERENCES public.water_tests(id) ON DELETE CASCADE,
    created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    overall_outcome TEXT NOT NULL CHECK (
        overall_outcome IN ('Improved', 'Partially Improved', 'No Significant Change', 'Deteriorated')
    ),
    post_treatment_screening_result TEXT NOT NULL,
    comparison_summary_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    final_conclusion TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_treatment_comparisons_house_id ON public.treatment_comparisons(house_id);
CREATE INDEX IF NOT EXISTS idx_treatment_comparisons_original_test_id ON public.treatment_comparisons(original_test_id);
CREATE INDEX IF NOT EXISTS idx_treatment_comparisons_treatment_id ON public.treatment_comparisons(treatment_record_id);

DROP TRIGGER IF EXISTS trg_treatment_comparisons_updated_at ON public.treatment_comparisons;
CREATE TRIGGER trg_treatment_comparisons_updated_at
    BEFORE UPDATE ON public.treatment_comparisons
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 11. WATER QUALITY REPORTS ---------------------------------------------------
CREATE TABLE IF NOT EXISTS public.water_quality_reports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    report_number TEXT NOT NULL UNIQUE,
    verification_token TEXT NOT NULL UNIQUE,
    report_type TEXT NOT NULL DEFAULT 'SINGLE_TEST' CHECK (report_type IN ('SINGLE_TEST', 'COMBINED_COMPARISON')),
    test_id UUID NOT NULL REFERENCES public.water_tests(id) ON DELETE CASCADE,
    comparison_id UUID REFERENCES public.treatment_comparisons(id) ON DELETE CASCADE,
    house_id UUID NOT NULL REFERENCES public.houses(id) ON DELETE CASCADE,
    generated_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    title TEXT NOT NULL DEFAULT 'AI-ASSISTED WATER QUALITY SCREENING REPORT',
    overall_screening_result TEXT NOT NULL,
    ml_status TEXT NOT NULL DEFAULT 'NOT_AVAILABLE',
    pdf_filename TEXT NOT NULL,
    pdf_storage_path TEXT NOT NULL,
    qr_payload_url TEXT NOT NULL,
    snapshot_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    is_revoked BOOLEAN NOT NULL DEFAULT FALSE,
    generated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reports_house_id ON public.water_quality_reports(house_id);
CREATE INDEX IF NOT EXISTS idx_reports_test_id ON public.water_quality_reports(test_id);
CREATE INDEX IF NOT EXISTS idx_reports_verification_token ON public.water_quality_reports(verification_token);

DROP TRIGGER IF EXISTS trg_reports_updated_at ON public.water_quality_reports;
CREATE TRIGGER trg_reports_updated_at
    BEFORE UPDATE ON public.water_quality_reports
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 11. REPORT VERIFICATIONS ----------------------------------------------------
CREATE TABLE IF NOT EXISTS public.report_verifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    report_id UUID NOT NULL REFERENCES public.water_quality_reports(id) ON DELETE CASCADE,
    verification_token TEXT NOT NULL,
    verification_status TEXT NOT NULL CHECK (verification_status IN ('VERIFIED', 'REVOKED', 'NOT_FOUND')),
    requester_ip_hash TEXT,
    user_agent TEXT,
    verified_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_report_verifications_report_id ON public.report_verifications(report_id, verified_at DESC);

-- 12. NOTIFICATIONS -----------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    house_id UUID REFERENCES public.houses(id) ON DELETE CASCADE,
    test_id UUID REFERENCES public.water_tests(id) ON DELETE CASCADE,
    report_id UUID REFERENCES public.water_quality_reports(id) ON DELETE CASCADE,
    iot_device_id UUID REFERENCES public.iot_devices(id) ON DELETE CASCADE,
    notification_type TEXT NOT NULL,
    severity TEXT NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'warning', 'critical', 'success')),
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    email_status TEXT NOT NULL DEFAULT 'NOT_CONFIGURED',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON public.notifications(user_id, is_read, created_at DESC);

DROP TRIGGER IF EXISTS trg_notifications_updated_at ON public.notifications;
CREATE TRIGGER trg_notifications_updated_at
    BEFORE UPDATE ON public.notifications
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 13. AUDIT LOGS --------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    actor_role TEXT,
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT,
    details JSONB NOT NULL DEFAULT '{}'::jsonb,
    ip_address TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON public.audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor ON public.audit_logs(actor_user_id);

-- Automatic profile provisioning trigger on Supabase auth.users signup
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER AS $$
BEGIN
    INSERT INTO public.profiles (id, supabase_user_id, email, full_name, role)
    VALUES (
        NEW.id,
        NEW.id,
        LOWER(COALESCE(NEW.email, '')),
        COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name', split_part(COALESCE(NEW.email, 'user'), '@', 1)),
        CASE
            WHEN NEW.raw_user_meta_data->>'role' IN ('owner', 'tenant', 'user', 'member') THEN NEW.raw_user_meta_data->>'role'
            ELSE 'user'
        END
    )
    ON CONFLICT DO NOTHING;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- 14. INTELLIGENCE, VERIFICATION & SMART ALERTS ADDITIONS (2026) --------------
ALTER TABLE public.iot_devices
    ADD COLUMN IF NOT EXISTS expected_interval_minutes INTEGER NOT NULL DEFAULT 15,
    ADD COLUMN IF NOT EXISTS disconnect_threshold_minutes INTEGER NOT NULL DEFAULT 30,
    ADD COLUMN IF NOT EXISTS last_calibrated_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS calibration_interval_days INTEGER NOT NULL DEFAULT 30,
    ADD COLUMN IF NOT EXISTS consecutive_error_count INTEGER NOT NULL DEFAULT 0;

ALTER TABLE public.treatment_records
    ADD COLUMN IF NOT EXISTS water_volume_liters DOUBLE PRECISION,
    ADD COLUMN IF NOT EXISTS material_name TEXT DEFAULT '',
    ADD COLUMN IF NOT EXISTS material_quantity DOUBLE PRECISION,
    ADD COLUMN IF NOT EXISTS material_unit TEXT DEFAULT '',
    ADD COLUMN IF NOT EXISTS dosage_reference TEXT DEFAULT '',
    ADD COLUMN IF NOT EXISTS verification_status TEXT NOT NULL DEFAULT 'PENDING',
    ADD COLUMN IF NOT EXISTS verification_score DOUBLE PRECISION,
    ADD COLUMN IF NOT EXISTS verification_summary TEXT DEFAULT '',
    ADD COLUMN IF NOT EXISTS recommendation_snapshot_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS verification_findings_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS alternative_explanation TEXT DEFAULT '',
    ADD COLUMN IF NOT EXISTS warning_acknowledged BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS acknowledged_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS acknowledged_at TIMESTAMPTZ;

ALTER TABLE public.treatment_records
    DROP CONSTRAINT IF EXISTS treatment_records_status_check;
ALTER TABLE public.treatment_records
    ADD CONSTRAINT treatment_records_status_check CHECK (
        status IN (
            'PLANNED',
            'IN_PROGRESS',
            'COMPLETED',
            'CANCELLED',
            'PENDING',
            'COMPLETED_VERIFIED',
            'COMPLETED_WARNING',
            'REQUIRES_REVIEW',
            'REJECTED'
        )
    );

ALTER TABLE public.notifications
    ADD COLUMN IF NOT EXISTS treatment_id UUID REFERENCES public.treatment_records(id) ON DELETE CASCADE,
    ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT 'SYSTEM',
    ADD COLUMN IF NOT EXISTS dedup_key TEXT,
    ADD COLUMN IF NOT EXISTS link_path TEXT;

CREATE INDEX IF NOT EXISTS idx_notifications_dedup_key ON public.notifications(user_id, dedup_key, created_at DESC);

CREATE TABLE IF NOT EXISTS public.water_quality_anomalies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    house_id UUID NOT NULL REFERENCES public.houses(id) ON DELETE CASCADE,
    test_id UUID NOT NULL REFERENCES public.water_tests(id) ON DELETE CASCADE,
    water_source TEXT NOT NULL,
    parameter TEXT NOT NULL,
    anomaly_type TEXT NOT NULL,
    classification TEXT NOT NULL,
    severity TEXT NOT NULL DEFAULT 'warning' CHECK (severity IN ('info', 'warning', 'critical', 'success')),
    previous_test_id UUID REFERENCES public.water_tests(id) ON DELETE SET NULL,
    previous_value DOUBLE PRECISION,
    current_value DOUBLE PRECISION NOT NULL,
    absolute_difference DOUBLE PRECISION,
    percent_change DOUBLE PRECISION,
    previous_tested_at TIMESTAMPTZ,
    current_tested_at TIMESTAMPTZ NOT NULL,
    explanation TEXT NOT NULL,
    suggested_next_step TEXT NOT NULL DEFAULT '',
    is_resolved BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_anomalies_house_created ON public.water_quality_anomalies(house_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_anomalies_test_id ON public.water_quality_anomalies(test_id);

DROP TRIGGER IF EXISTS trg_water_quality_anomalies_updated_at ON public.water_quality_anomalies;
CREATE TRIGGER trg_water_quality_anomalies_updated_at
    BEFORE UPDATE ON public.water_quality_anomalies
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 15. TWO-LEVEL ADMINISTRATION & MULTI-ORGANIZATION ARCHITECTURE -------------
ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS platform_role TEXT NOT NULL DEFAULT 'user',
    ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 1,
    ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS failed_login_attempts INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS last_failed_login_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_profiles_platform_role ON public.profiles(platform_role);

CREATE TABLE IF NOT EXISTS public.platform_roles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    role_code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    is_system BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.platform_permissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    role_code TEXT NOT NULL REFERENCES public.platform_roles(role_code) ON DELETE CASCADE,
    permission_key TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (role_code, permission_key)
);

CREATE TABLE IF NOT EXISTS public.platform_configs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    config_key TEXT NOT NULL UNIQUE,
    config_value_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    description TEXT NOT NULL DEFAULT '',
    updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.organization_types (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    icon_name TEXT NOT NULL DEFAULT 'Building2',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    is_public BOOLEAN NOT NULL DEFAULT TRUE,
    requires_approval BOOLEAN NOT NULL DEFAULT TRUE,
    allows_sub_organizations BOOLEAN NOT NULL DEFAULT FALSE,
    location_hierarchy_json JSONB NOT NULL DEFAULT '["Site", "Facility"]'::jsonb,
    default_modules_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    default_roles_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    is_system BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.organization_type_fields (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_type_id UUID NOT NULL REFERENCES public.organization_types(id) ON DELETE CASCADE,
    field_key TEXT NOT NULL,
    label TEXT NOT NULL,
    field_type TEXT NOT NULL DEFAULT 'text',
    is_required BOOLEAN NOT NULL DEFAULT FALSE,
    options_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    placeholder TEXT NOT NULL DEFAULT '',
    display_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (organization_type_id, field_key)
);

CREATE TABLE IF NOT EXISTS public.organization_type_modules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_type_id UUID NOT NULL REFERENCES public.organization_types(id) ON DELETE CASCADE,
    module_key TEXT NOT NULL,
    is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    config_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (organization_type_id, module_key)
);

CREATE TABLE IF NOT EXISTS public.organizations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    organization_type_id UUID NOT NULL REFERENCES public.organization_types(id) ON DELETE RESTRICT,
    status TEXT NOT NULL DEFAULT 'PENDING_APPROVAL' CHECK (status IN ('PENDING_APPROVAL', 'ACTIVE', 'REJECTED', 'SUSPENDED', 'INACTIVE')),
    email TEXT,
    phone TEXT,
    address TEXT NOT NULL DEFAULT '',
    district TEXT NOT NULL DEFAULT '',
    state TEXT NOT NULL DEFAULT '',
    postal_code TEXT NOT NULL DEFAULT '',
    registration_number TEXT,
    description TEXT NOT NULL DEFAULT '',
    logo_url TEXT,
    custom_fields_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    enabled_modules_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    location_hierarchy_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    pending_identity_update_json JSONB,
    rejection_reason TEXT,
    suspension_reason TEXT,
    approved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    approved_at TIMESTAMPTZ,
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    is_sample_data BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.organization_permissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    permission_key TEXT NOT NULL UNIQUE,
    category TEXT NOT NULL DEFAULT 'general',
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    is_assignable_by_org_admin BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS public.organization_roles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
    role_code TEXT NOT NULL,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    permissions_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    is_system BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (organization_id, role_code)
);

CREATE TABLE IF NOT EXISTS public.organization_members (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    role_code TEXT NOT NULL DEFAULT 'viewer',
    role_id UUID REFERENCES public.organization_roles(id) ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SUSPENDED', 'REMOVED')),
    permissions_override_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    invited_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (organization_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.organization_invitations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    invited_email TEXT NOT NULL,
    role_code TEXT NOT NULL DEFAULT 'viewer',
    token_hash TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'ACCEPTED', 'EXPIRED', 'CANCELLED')),
    invited_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    expires_at TIMESTAMPTZ NOT NULL,
    accepted_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    accepted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.administrative_areas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    area_type TEXT NOT NULL,
    code TEXT,
    parent_id UUID REFERENCES public.administrative_areas(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.organization_sites (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    site_code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    site_type TEXT NOT NULL DEFAULT 'Site',
    administrative_area_id UUID REFERENCES public.administrative_areas(id) ON DELETE SET NULL,
    address TEXT NOT NULL DEFAULT '',
    district TEXT NOT NULL DEFAULT '',
    state TEXT NOT NULL DEFAULT '',
    postal_code TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.storage_facilities (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    site_id UUID REFERENCES public.organization_sites(id) ON DELETE SET NULL,
    house_id UUID REFERENCES public.houses(id) ON DELETE SET NULL,
    facility_code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    facility_type TEXT NOT NULL DEFAULT 'Overhead Tank',
    capacity_liters DOUBLE PRECISION,
    material TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.water_distribution_connections (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    site_id UUID REFERENCES public.organization_sites(id) ON DELETE SET NULL,
    connection_code TEXT NOT NULL UNIQUE,
    connection_name TEXT NOT NULL,
    connection_type TEXT NOT NULL DEFAULT 'SOURCE_TO_STORAGE',
    source_id UUID REFERENCES public.water_sources(id) ON DELETE SET NULL,
    storage_facility_id UUID REFERENCES public.storage_facilities(id) ON DELETE SET NULL,
    target_house_id UUID REFERENCES public.houses(id) ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'ACTIVE',
    notes TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.sampling_points (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    site_id UUID REFERENCES public.organization_sites(id) ON DELETE SET NULL,
    house_id UUID REFERENCES public.houses(id) ON DELETE SET NULL,
    water_source_id UUID REFERENCES public.water_sources(id) ON DELETE SET NULL,
    storage_facility_id UUID REFERENCES public.storage_facilities(id) ON DELETE SET NULL,
    point_code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    point_type TEXT NOT NULL DEFAULT 'Tap',
    location_notes TEXT NOT NULL DEFAULT '',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.organization_enrollments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    parent_organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    child_organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    ward_site_id UUID REFERENCES public.organization_sites(id) ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'REVOKED')),
    consent_scope TEXT NOT NULL DEFAULT 'AGGREGATE_ONLY' CHECK (consent_scope IN ('AGGREGATE_ONLY', 'SUMMARY_AND_ALERTS', 'FULL_SHARED_TESTS')),
    share_water_tests BOOLEAN NOT NULL DEFAULT FALSE,
    share_reports BOOLEAN NOT NULL DEFAULT FALSE,
    requested_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    approved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    approved_at TIMESTAMPTZ,
    notes TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (parent_organization_id, child_organization_id)
);

CREATE TABLE IF NOT EXISTS public.support_access_grants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    granted_to_user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
    granted_by_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    reason TEXT NOT NULL,
    scope TEXT NOT NULL DEFAULT 'READ_ONLY_SUPPORT',
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    revoked_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.houses
    ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS site_id UUID REFERENCES public.organization_sites(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS facility_type TEXT NOT NULL DEFAULT 'House',
    ADD COLUMN IF NOT EXISTS administrative_area_id UUID REFERENCES public.administrative_areas(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS custom_fields_json JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.water_sources
    ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS site_id UUID REFERENCES public.organization_sites(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS custom_source_type TEXT;

ALTER TABLE public.iot_devices
    ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS site_id UUID REFERENCES public.organization_sites(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS storage_facility_id UUID REFERENCES public.storage_facilities(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS sampling_point_id UUID REFERENCES public.sampling_points(id) ON DELETE SET NULL;

ALTER TABLE public.water_tests
    ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS site_id UUID REFERENCES public.organization_sites(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS storage_facility_id UUID REFERENCES public.storage_facilities(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS sampling_point_id UUID REFERENCES public.sampling_points(id) ON DELETE SET NULL;

ALTER TABLE public.treatment_records ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL;
ALTER TABLE public.treatment_comparisons ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL;
ALTER TABLE public.water_quality_reports ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL;
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL, ADD COLUMN IF NOT EXISTS scope TEXT NOT NULL DEFAULT 'USER';
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL;

-- 16. SELF-JOIN REQUESTS, LOCATION SCOPING, IOT ACTIVE TOGGLE & RECOMMENDATION DECISIONS
ALTER TABLE public.organization_types ADD COLUMN IF NOT EXISTS allow_self_join BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE public.organizations ADD COLUMN IF NOT EXISTS authorized_representative TEXT;
ALTER TABLE public.iot_devices ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE public.recommendations
    ADD COLUMN IF NOT EXISTS decision_status TEXT NOT NULL DEFAULT 'PENDING',
    ADD COLUMN IF NOT EXISTS decision_notes TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS decided_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS decided_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS public.organization_join_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    requested_role_code TEXT NOT NULL DEFAULT 'viewer',
    assigned_role_code TEXT,
    message TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED')),
    reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    reviewed_at TIMESTAMPTZ,
    rejection_reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.organization_location_assignments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    site_id UUID REFERENCES public.organization_sites(id) ON DELETE CASCADE,
    house_id UUID REFERENCES public.houses(id) ON DELETE CASCADE,
    role_scope TEXT NOT NULL DEFAULT 'location_manager',
    assigned_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


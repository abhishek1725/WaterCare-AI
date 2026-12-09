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
    email TEXT NOT NULL UNIQUE,
    full_name TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'owner' CHECK (role IN ('admin', 'owner', 'tenant')),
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
    INSERT INTO public.profiles (id, email, full_name, role)
    VALUES (
        NEW.id,
        COALESCE(NEW.email, ''),
        COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(COALESCE(NEW.email, 'user'), '@', 1)),
        CASE
            WHEN NEW.raw_user_meta_data->>'role' IN ('owner', 'tenant') THEN NEW.raw_user_meta_data->>'role'
            ELSE 'owner'
        END
    )
    ON CONFLICT (id) DO NOTHING;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- ============================================================================
-- WaterCare AI - Supabase Row Level Security (RLS) Policies
-- Apply AFTER database/schema.sql
-- ============================================================================

-- Helper functions -----------------------------------------------------------
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS TEXT AS $$
    SELECT role FROM public.profiles WHERE id = auth.uid();
$$ LANGUAGE sql STABLE SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id = auth.uid() AND role = 'admin' AND is_active = TRUE
    );
$$ LANGUAGE sql STABLE SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.owns_house(target_house_id UUID)
RETURNS BOOLEAN AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.houses
        WHERE id = target_house_id AND owner_id = auth.uid()
    );
$$ LANGUAGE sql STABLE SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.is_house_member(target_house_id UUID)
RETURNS BOOLEAN AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.house_members
        WHERE house_id = target_house_id AND user_id = auth.uid()
    );
$$ LANGUAGE sql STABLE SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.can_access_house(target_house_id UUID)
RETURNS BOOLEAN AS $$
    SELECT public.is_admin() OR public.owns_house(target_house_id) OR public.is_house_member(target_house_id);
$$ LANGUAGE sql STABLE SECURITY DEFINER;

-- Enable RLS on all tables ---------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.houses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.house_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.water_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.iot_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.water_tests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.water_readings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ml_predictions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recommendations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.water_quality_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.treatment_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.treatment_comparisons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.report_verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- 1. PROFILES ----------------------------------------------------------------
DROP POLICY IF EXISTS profiles_select_own_or_admin ON public.profiles;
CREATE POLICY profiles_select_own_or_admin ON public.profiles
    FOR SELECT USING (id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS profiles_update_own_or_admin ON public.profiles;
CREATE POLICY profiles_update_own_or_admin ON public.profiles
    FOR UPDATE USING (id = auth.uid() OR public.is_admin())
    WITH CHECK (id = auth.uid() OR public.is_admin());

-- 2. HOUSES ------------------------------------------------------------------
DROP POLICY IF EXISTS houses_select_authorized ON public.houses;
CREATE POLICY houses_select_authorized ON public.houses
    FOR SELECT USING (public.can_access_house(id));

DROP POLICY IF EXISTS houses_insert_owner_or_admin ON public.houses;
CREATE POLICY houses_insert_owner_or_admin ON public.houses
    FOR INSERT WITH CHECK (
        public.is_admin()
        OR (owner_id = auth.uid() AND public.current_user_role() IN ('owner', 'admin'))
    );

DROP POLICY IF EXISTS houses_update_owner_or_admin ON public.houses;
CREATE POLICY houses_update_owner_or_admin ON public.houses
    FOR UPDATE USING (public.owns_house(id) OR public.is_admin())
    WITH CHECK (public.owns_house(id) OR public.is_admin());

DROP POLICY IF EXISTS houses_delete_owner_or_admin ON public.houses;
CREATE POLICY houses_delete_owner_or_admin ON public.houses
    FOR DELETE USING (public.owns_house(id) OR public.is_admin());

-- 3. HOUSE MEMBERS -----------------------------------------------------------
DROP POLICY IF EXISTS house_members_select_authorized ON public.house_members;
CREATE POLICY house_members_select_authorized ON public.house_members
    FOR SELECT USING (
        user_id = auth.uid()
        OR public.owns_house(house_id)
        OR public.is_admin()
    );

DROP POLICY IF EXISTS house_members_manage_owner_or_admin ON public.house_members;
CREATE POLICY house_members_manage_owner_or_admin ON public.house_members
    FOR ALL USING (public.owns_house(house_id) OR public.is_admin())
    WITH CHECK (public.owns_house(house_id) OR public.is_admin());

-- 4. WATER SOURCES -----------------------------------------------------------
DROP POLICY IF EXISTS water_sources_select_authorized ON public.water_sources;
CREATE POLICY water_sources_select_authorized ON public.water_sources
    FOR SELECT USING (public.can_access_house(house_id));

DROP POLICY IF EXISTS water_sources_manage_owner_or_admin ON public.water_sources;
CREATE POLICY water_sources_manage_owner_or_admin ON public.water_sources
    FOR ALL USING (public.owns_house(house_id) OR public.is_admin())
    WITH CHECK (public.owns_house(house_id) OR public.is_admin());

-- 5. IOT DEVICES -------------------------------------------------------------
DROP POLICY IF EXISTS iot_devices_select_authorized ON public.iot_devices;
CREATE POLICY iot_devices_select_authorized ON public.iot_devices
    FOR SELECT USING (public.can_access_house(house_id));

DROP POLICY IF EXISTS iot_devices_manage_owner_or_admin ON public.iot_devices;
CREATE POLICY iot_devices_manage_owner_or_admin ON public.iot_devices
    FOR ALL USING (public.owns_house(house_id) OR public.is_admin())
    WITH CHECK (public.owns_house(house_id) OR public.is_admin());

-- 6. WATER TESTS -------------------------------------------------------------
DROP POLICY IF EXISTS water_tests_select_authorized ON public.water_tests;
CREATE POLICY water_tests_select_authorized ON public.water_tests
    FOR SELECT USING (
        public.is_admin()
        OR public.owns_house(house_id)
        OR EXISTS (
            SELECT 1 FROM public.house_members hm
            WHERE hm.house_id = water_tests.house_id
              AND hm.user_id = auth.uid()
              AND hm.can_view_history = TRUE
        )
    );

DROP POLICY IF EXISTS water_tests_insert_owner_or_admin ON public.water_tests;
CREATE POLICY water_tests_insert_owner_or_admin ON public.water_tests
    FOR INSERT WITH CHECK (public.owns_house(house_id) OR public.is_admin());

-- 7. WATER READINGS ----------------------------------------------------------
DROP POLICY IF EXISTS water_readings_select_authorized ON public.water_readings;
CREATE POLICY water_readings_select_authorized ON public.water_readings
    FOR SELECT USING (
        public.is_admin()
        OR public.owns_house(house_id)
        OR EXISTS (
            SELECT 1 FROM public.house_members hm
            WHERE hm.house_id = water_readings.house_id
              AND hm.user_id = auth.uid()
              AND hm.can_view_history = TRUE
        )
    );

DROP POLICY IF EXISTS water_readings_insert_owner_or_admin ON public.water_readings;
CREATE POLICY water_readings_insert_owner_or_admin ON public.water_readings
    FOR INSERT WITH CHECK (public.owns_house(house_id) OR public.is_admin());

-- 8. ML PREDICTIONS ----------------------------------------------------------
DROP POLICY IF EXISTS ml_predictions_select_authorized ON public.ml_predictions;
CREATE POLICY ml_predictions_select_authorized ON public.ml_predictions
    FOR SELECT USING (
        EXISTS (
            SELECT 1 FROM public.water_tests wt
            WHERE wt.id = ml_predictions.test_id
              AND public.can_access_house(wt.house_id)
        )
    );

-- 9. RECOMMENDATIONS ---------------------------------------------------------
DROP POLICY IF EXISTS recommendations_select_authorized ON public.recommendations;
CREATE POLICY recommendations_select_authorized ON public.recommendations
    FOR SELECT USING (public.can_access_house(house_id));

-- 10. WATER QUALITY REPORTS --------------------------------------------------
DROP POLICY IF EXISTS reports_select_authorized ON public.water_quality_reports;
CREATE POLICY reports_select_authorized ON public.water_quality_reports
    FOR SELECT USING (
        public.is_admin()
        OR public.owns_house(house_id)
        OR EXISTS (
            SELECT 1 FROM public.house_members hm
            WHERE hm.house_id = water_quality_reports.house_id
              AND hm.user_id = auth.uid()
              AND hm.can_download_reports = TRUE
        )
    );

DROP POLICY IF EXISTS reports_insert_owner_or_admin ON public.water_quality_reports;
CREATE POLICY reports_insert_owner_or_admin ON public.water_quality_reports
    FOR INSERT WITH CHECK (public.owns_house(house_id) OR public.is_admin());

-- 10b. TREATMENT RECORDS & COMPARISONS ---------------------------------------
DROP POLICY IF EXISTS treatment_records_select_authorized ON public.treatment_records;
CREATE POLICY treatment_records_select_authorized ON public.treatment_records
    FOR SELECT USING (
        public.is_admin()
        OR public.owns_house(house_id)
        OR EXISTS (
            SELECT 1 FROM public.house_members hm
            WHERE hm.house_id = treatment_records.house_id
              AND hm.user_id = auth.uid()
              AND hm.can_view_history = TRUE
        )
    );

DROP POLICY IF EXISTS treatment_records_manage_owner_or_admin ON public.treatment_records;
CREATE POLICY treatment_records_manage_owner_or_admin ON public.treatment_records
    FOR ALL USING (public.owns_house(house_id) OR public.is_admin())
    WITH CHECK (public.owns_house(house_id) OR public.is_admin());

DROP POLICY IF EXISTS treatment_comparisons_select_authorized ON public.treatment_comparisons;
CREATE POLICY treatment_comparisons_select_authorized ON public.treatment_comparisons
    FOR SELECT USING (
        public.is_admin()
        OR public.owns_house(house_id)
        OR EXISTS (
            SELECT 1 FROM public.house_members hm
            WHERE hm.house_id = treatment_comparisons.house_id
              AND hm.user_id = auth.uid()
              AND (hm.can_view_history = TRUE OR hm.can_download_reports = TRUE)
        )
    );

DROP POLICY IF EXISTS treatment_comparisons_manage_owner_or_admin ON public.treatment_comparisons;
CREATE POLICY treatment_comparisons_manage_owner_or_admin ON public.treatment_comparisons
    FOR ALL USING (public.owns_house(house_id) OR public.is_admin())
    WITH CHECK (public.owns_house(house_id) OR public.is_admin());

-- 11. REPORT VERIFICATIONS ---------------------------------------------------
DROP POLICY IF EXISTS report_verifications_select_authorized ON public.report_verifications;
CREATE POLICY report_verifications_select_authorized ON public.report_verifications
    FOR SELECT USING (
        public.is_admin()
        OR EXISTS (
            SELECT 1 FROM public.water_quality_reports r
            WHERE r.id = report_verifications.report_id
              AND public.owns_house(r.house_id)
        )
    );

-- 12. NOTIFICATIONS ----------------------------------------------------------
DROP POLICY IF EXISTS notifications_select_own_or_admin ON public.notifications;
CREATE POLICY notifications_select_own_or_admin ON public.notifications
    FOR SELECT USING (user_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS notifications_update_own ON public.notifications;
CREATE POLICY notifications_update_own ON public.notifications
    FOR UPDATE USING (user_id = auth.uid())
    WITH CHECK (user_id = auth.uid());

-- 13. AUDIT LOGS -------------------------------------------------------------
DROP POLICY IF EXISTS audit_logs_select_admin_only ON public.audit_logs;
CREATE POLICY audit_logs_select_admin_only ON public.audit_logs
    FOR SELECT USING (public.is_admin());

-- 13b. WATER QUALITY ANOMALIES -----------------------------------------------
ALTER TABLE public.water_quality_anomalies ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS anomalies_select_authorized ON public.water_quality_anomalies;
CREATE POLICY anomalies_select_authorized ON public.water_quality_anomalies
    FOR SELECT USING (
        public.is_admin()
        OR public.owns_house(house_id)
        OR EXISTS (
            SELECT 1 FROM public.house_members hm
            WHERE hm.house_id = water_quality_anomalies.house_id
              AND hm.user_id = auth.uid()
              AND hm.can_view_history = TRUE
        )
    );

DROP POLICY IF EXISTS anomalies_manage_owner_or_admin ON public.water_quality_anomalies;
CREATE POLICY anomalies_manage_owner_or_admin ON public.water_quality_anomalies
    FOR ALL USING (public.owns_house(house_id) OR public.is_admin())
    WITH CHECK (public.owns_house(house_id) OR public.is_admin());

-- Safe Public Verification RPC (exposes zero personal contact details) ------
CREATE OR REPLACE FUNCTION public.verify_report_public(lookup_identifier TEXT)
RETURNS TABLE (
    report_number TEXT,
    property_id TEXT,
    tested_at TIMESTAMPTZ,
    overall_screening_result TEXT,
    ml_status TEXT,
    is_revoked BOOLEAN,
    generated_at TIMESTAMPTZ
) AS $$
BEGIN
    RETURN QUERY
    SELECT
        r.report_number,
        h.property_id,
        wt.tested_at,
        r.overall_screening_result,
        r.ml_status,
        r.is_revoked,
        r.generated_at
    FROM public.water_quality_reports r
    JOIN public.houses h ON h.id = r.house_id
    JOIN public.water_tests wt ON wt.id = r.test_id
    WHERE r.verification_token = lookup_identifier
       OR r.report_number = lookup_identifier
       OR r.id::TEXT = lookup_identifier
    LIMIT 1;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ============================================================================
-- Two-Level Administration & Multi-Organization RLS Helper Functions & Policies
-- ============================================================================

CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS BOOLEAN AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id = auth.uid()
          AND (platform_role = 'super_admin' OR role = 'admin')
          AND is_active = TRUE
    );
$$ LANGUAGE sql STABLE SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.is_org_member(target_org_id UUID)
RETURNS BOOLEAN AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.organization_members m
        JOIN public.organizations o ON o.id = m.organization_id
        WHERE m.organization_id = target_org_id
          AND m.user_id = auth.uid()
          AND m.status = 'ACTIVE'
          AND o.status = 'ACTIVE'
    );
$$ LANGUAGE sql STABLE SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.is_org_admin(target_org_id UUID)
RETURNS BOOLEAN AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.organization_members m
        JOIN public.organizations o ON o.id = m.organization_id
        WHERE m.organization_id = target_org_id
          AND m.user_id = auth.uid()
          AND m.role_code = 'org_admin'
          AND m.status = 'ACTIVE'
          AND o.status = 'ACTIVE'
    );
$$ LANGUAGE sql STABLE SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.has_active_support_grant(target_org_id UUID)
RETURNS BOOLEAN AS $$
    SELECT public.is_super_admin() AND EXISTS (
        SELECT 1 FROM public.support_access_grants g
        WHERE g.organization_id = target_org_id
          AND g.is_active = TRUE
          AND g.revoked_at IS NULL
          AND g.expires_at > NOW()
          AND (g.granted_to_user_id IS NULL OR g.granted_to_user_id = auth.uid())
    );
$$ LANGUAGE sql STABLE SECURITY DEFINER;

ALTER TABLE public.organization_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_sites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.storage_facilities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.water_distribution_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sampling_points ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_access_grants ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS org_types_read_all ON public.organization_types;
CREATE POLICY org_types_read_all ON public.organization_types
    FOR SELECT USING (is_active = TRUE OR public.is_super_admin());

DROP POLICY IF EXISTS org_types_manage_super_admin ON public.organization_types;
CREATE POLICY org_types_manage_super_admin ON public.organization_types
    FOR ALL USING (public.is_super_admin())
    WITH CHECK (public.is_super_admin());

DROP POLICY IF EXISTS orgs_select_authorized ON public.organizations;
CREATE POLICY orgs_select_authorized ON public.organizations
    FOR SELECT USING (
        public.is_super_admin()
        OR created_by = auth.uid()
        OR EXISTS (
            SELECT 1 FROM public.organization_members m
            WHERE m.organization_id = organizations.id
              AND m.user_id = auth.uid()
              AND m.status = 'ACTIVE'
        )
    );

DROP POLICY IF EXISTS org_members_select_authorized ON public.organization_members;
CREATE POLICY org_members_select_authorized ON public.organization_members
    FOR SELECT USING (
        user_id = auth.uid()
        OR public.is_org_member(organization_id)
        OR public.has_active_support_grant(organization_id)
    );

DROP POLICY IF EXISTS org_members_manage_org_admin ON public.organization_members;
CREATE POLICY org_members_manage_org_admin ON public.organization_members
    FOR ALL USING (public.is_org_admin(organization_id))
    WITH CHECK (public.is_org_admin(organization_id));

DROP POLICY IF EXISTS org_sites_select_authorized ON public.organization_sites;
CREATE POLICY org_sites_select_authorized ON public.organization_sites
    FOR SELECT USING (
        public.is_org_member(organization_id)
        OR public.has_active_support_grant(organization_id)
    );

DROP POLICY IF EXISTS storage_select_authorized ON public.storage_facilities;
CREATE POLICY storage_select_authorized ON public.storage_facilities
    FOR SELECT USING (
        public.is_org_member(organization_id)
        OR public.has_active_support_grant(organization_id)
    );

DROP POLICY IF EXISTS sampling_points_select_authorized ON public.sampling_points;
CREATE POLICY sampling_points_select_authorized ON public.sampling_points
    FOR SELECT USING (
        public.is_org_member(organization_id)
        OR public.has_active_support_grant(organization_id)
    );

DROP POLICY IF EXISTS support_grants_authorized ON public.support_access_grants;
CREATE POLICY support_grants_authorized ON public.support_access_grants
    FOR ALL USING (public.is_org_admin(organization_id) OR public.is_super_admin())
    WITH CHECK (public.is_org_admin(organization_id));

ALTER TABLE public.organization_join_requests ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS org_join_requests_authorized ON public.organization_join_requests;
CREATE POLICY org_join_requests_authorized ON public.organization_join_requests
    FOR ALL USING (
        user_id = auth.uid()
        OR public.is_org_admin(organization_id)
    )
    WITH CHECK (
        user_id = auth.uid()
        OR public.is_org_admin(organization_id)
    );

ALTER TABLE public.organization_location_assignments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS org_location_assignments_select ON public.organization_location_assignments;
CREATE POLICY org_location_assignments_select ON public.organization_location_assignments
    FOR SELECT USING (
        user_id = auth.uid()
        OR public.is_org_member(organization_id)
        OR public.has_active_support_grant(organization_id)
    );
DROP POLICY IF EXISTS org_location_assignments_manage ON public.organization_location_assignments;
CREATE POLICY org_location_assignments_manage ON public.organization_location_assignments
    FOR ALL USING (public.is_org_admin(organization_id))
    WITH CHECK (public.is_org_admin(organization_id));


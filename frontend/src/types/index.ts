export type UserRole = "admin" | "owner" | "tenant" | "user" | "member";

export interface UserOrgMembershipSummary {
  organization_id: string;
  org_code: string;
  organization_name: string;
  organization_type_code: string;
  organization_type_name: string;
  organization_status: string;
  allows_sub_organizations: boolean;
  location_hierarchy: string[];
  enabled_modules: string[];
  role_code: string;
  membership_status: string;
  effective_permissions: string[];
}

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  platform_role?: string;
  is_super_admin?: boolean;
  phone?: string | null;
  organization?: string | null;
  district?: string | null;
  state?: string | null;
  is_active: boolean;
  email_notifications_enabled: boolean;
  preferred_unit_system: string;
  last_login_at?: string | null;
  memberships?: UserOrgMembershipSummary[];
  created_at: string;
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
  auth_provider: string;
  user: UserProfile;
  authorized_organization_id?: string | null;
  authorized_org_type_code?: string | null;
  requires_onboarding?: boolean;
}

export interface House {
  id: string;
  property_id: string;
  owner_id: string;
  organization_id?: string | null;
  site_id?: string | null;
  facility_type?: string;
  house_name: string;
  owner_name: string;
  address: string;
  district: string;
  state: string;
  postal_code: string;
  water_source: string;
  description: string;
  registration_date: string;
  is_sample_data: boolean;
  created_at: string;
  updated_at: string;
}

export interface WaterSource {
  id: string;
  house_id: string;
  organization_id?: string | null;
  site_id?: string | null;
  source_name: string;
  source_type: string;
  custom_source_type?: string | null;
  description: string;
  is_primary: boolean;
  created_at: string;
}

export interface HouseMember {
  id: string;
  house_id: string;
  user_id: string;
  user_email: string;
  user_name: string;
  member_role: string;
  can_view_history: boolean;
  can_download_reports: boolean;
  created_at: string;
}

export interface HouseDetail extends House {
  water_sources: WaterSource[];
  members: HouseMember[];
  total_tests: number;
  total_reports: number;
  latest_screening_result?: string | null;
}

export interface ParameterAssessment {
  parameter: string;
  unit: string;
  measured_value: number;
  acceptable_limit: string;
  permissible_limit: string;
  status: "Within acceptable limits" | "Requires attention" | "Outside reference limits";
  explanation: string;
}

export interface MLPredictionInfo {
  ml_status: string;
  display_message: string;
  validation_status?: string;
  model_name?: string | null;
  model_version?: string | null;
  feature_order: string[];
  predicted_label?: string | null;
  probability_score?: number | null;
}

export interface RecommendationItem {
  category: string;
  severity: string;
  parameter?: string;
  measured_value?: string;
  reference_limits?: string;
  title: string;
  recommended_approach?: string;
  treatment_objective?: string;
  guidance: string;
  precautions?: string;
  treatment_context: string;
}

export interface RecommendationInfo {
  overall_category: string;
  treatment_quantity_liters: number;
  requires_lab_testing: boolean;
  summary: string;
  items: RecommendationItem[];
  decision_status?: "PENDING" | "ACCEPTED" | "REJECTED";
  decision_notes?: string;
  decided_at?: string | null;
}

export interface WaterTest {
  id: string;
  test_code: string;
  house_id: string;
  house_name?: string | null;
  property_id?: string | null;
  water_source_id?: string | null;
  user_id: string;
  iot_device_id?: string | null;
  water_source_label: string;
  sample_quantity_liters: number;
  treatment_quantity_liters: number;
  testing_method: "MANUAL" | "IOT";
  data_source_type: "MANUAL" | "REAL_IOT" | "SIMULATED";
  is_sample_data: boolean;
  tested_at: string;
  ml_status: string;
  overall_screening_result:
    | "Within acceptable limits"
    | "Requires attention"
    | "Outside reference limits";
  ph: number;
  turbidity_ntu: number;
  tds_ppm: number;
  rule_assessment_summary: {
    overall_screening_result: string;
    parameters: ParameterAssessment[];
    limitation_notice: string;
    standard_reference: string;
  };
  ml_prediction?: MLPredictionInfo | null;
  recommendation?: RecommendationInfo | null;
  notes: string;
  test_stage?: "INITIAL" | "POST_TREATMENT";
  original_test_id?: string | null;
  anomalies?: WaterQualityAnomaly[];
  created_at: string;
}

export interface WaterQualityAnomaly {
  id: string;
  test_id: string;
  previous_test_id?: string | null;
  house_id: string;
  water_source_id?: string | null;
  water_source_label: string;
  parameter: string;
  anomaly_type: string;
  classification_kind: string;
  severity: string;
  previous_value: number;
  current_value: number;
  absolute_difference: number;
  percentage_change?: number | null;
  previous_tested_at: string;
  current_tested_at: string;
  detection_reason: string;
  suggested_next_step: string;
  created_at: string;
}

export interface TreatmentVerificationCheck {
  check: string;
  result: string;
  severity: "ok" | "info" | "warning" | "error";
  detail: string;
}

export interface TreatmentVerificationResult {
  verification_status:
    | "VERIFIED_MATCH"
    | "MATCH_WITH_WARNINGS"
    | "TREATMENT_MISMATCH"
    | "DOSAGE_NOT_VALIDATED"
    | "INCOMPLETE_RECORD"
    | "REQUIRES_REVIEW"
    | "UNVERIFIED";
  verification_score: number;
  summary: string;
  mismatch_banner?: string | null;
  checks: TreatmentVerificationCheck[];
  warnings: string[];
  blocking_errors: string[];
  suggestions: string[];
  requires_acknowledgement: boolean;
  normalized_material_name: string;
  dosage_validated: boolean;
  audit_history?: Array<Record<string, any>>;
  post_treatment_evidence?: {
    comparison_id: string;
    comparison_code: string;
    post_treatment_test_id: string;
    post_treatment_test_code: string;
    overall_outcome: string;
    post_treatment_screening_result: string;
    another_treatment_review_required: boolean;
    evaluated_at: string;
  };
}

export interface RecommendationContext {
  recommendation_id?: string | null;
  recommendation_date: string;
  test_id: string;
  test_code: string;
  overall_screening_result: string;
  no_treatment_required: boolean;
  flagged_parameters: string[];
  target_parameter: string;
  recommended_method: string;
  recommended_methods: string[];
  recommended_materials: string[];
  recommended_materials_display: string;
  recommended_quantity_or_dosage: string;
  applicable_water_volume_liters: number;
  instructions: string;
  conditions: string[];
  items: RecommendationItem[];
}

export interface TreatmentCatalog {
  methods: string[];
  units: string[];
  materials: Array<{
    id: string;
    name: string;
    compatible_methods: string[];
    compatible_parameters: string[];
    allowed_units: string[];
    dosage_validated: boolean;
    dosage_note: string;
  }>;
}

export interface AnalyticsTrendsResponse {
  filters: Record<string, string | null>;
  available_sources: Array<{
    id: string;
    house_id: string;
    source_name: string;
    source_type: string;
  }>;
  summary_cards: {
    total_tests: number;
    latest_ph?: number | null;
    latest_turbidity_ntu?: number | null;
    latest_tds_ppm?: number | null;
    latest_tested_at?: string | null;
    previous_tested_at?: string | null;
    latest_screening_result?: string | null;
    abnormal_readings_count: number;
    unresolved_warnings_count: number;
    overall_trend_indicators: Record<string, string>;
  };
  reference_limits: {
    ph: { acceptable_min: number; acceptable_max: number; permissible: string };
    turbidity: { acceptable_max: number; permissible_max: number; unit: string };
    tds: { acceptable_max: number; permissible_max: number; unit: string };
  };
  series: Array<{
    test_id: string;
    test_code: string;
    tested_at: string;
    date_label: string;
    house_id: string;
    house_name?: string | null;
    water_source_id?: string | null;
    water_source_label: string;
    testing_method: "MANUAL" | "IOT";
    data_source_type: string;
    test_stage: string;
    overall_screening_result: string;
    ph?: number | null;
    turbidity_ntu?: number | null;
    tds_ppm?: number | null;
  }>;
  parameter_analysis: Array<{
    parameter: string;
    unit: string;
    count: number;
    latest?: number | null;
    previous?: number | null;
    difference?: number | null;
    min?: number | null;
    max?: number | null;
    avg?: number | null;
    trend_indicator: string;
    acceptable_limit: string;
    permissible_limit: string;
    latest_status?: string | null;
    reference_note?: string;
  }>;
  treatment_effectiveness: Array<{
    comparison_id: string;
    comparison_code: string;
    house_id: string;
    house_name?: string | null;
    treatment_method: string;
    treatment_status: string;
    overall_outcome: string;
    post_treatment_screening_result: string;
    retest_recommended: boolean;
    created_at: string;
    parameters: Array<{
      parameter: string;
      unit: string;
      initial_value: number;
      post_treatment_value: number;
      difference: number;
      percentage_change?: number | null;
      moved_closer_to_acceptable: boolean;
      change_direction: string;
    }>;
  }>;
  anomalies: WaterQualityAnomaly[];
  limitation_notice: string;
}

export interface TreatmentRecord {
  id: string;
  treatment_code: string;
  house_id: string;
  house_name?: string | null;
  property_id?: string | null;
  original_test_id: string;
  original_test_code?: string | null;
  post_treatment_test_id?: string | null;
  recorded_by: string;
  treatment_method: string;
  target_parameter: string;
  treatment_description: string;
  treatment_quantity_liters: number;
  water_volume_liters?: number | null;
  treatment_date: string;
  status:
    | "PLANNED"
    | "IN_PROGRESS"
    | "COMPLETED"
    | "CANCELLED"
    | "PENDING"
    | "COMPLETED_VERIFIED"
    | "COMPLETED_WARNING"
    | "REQUIRES_REVIEW"
    | "REJECTED";
  performed_by: string;
  materials_used: string;
  material_name?: string;
  material_quantity?: number | null;
  material_unit?: string;
  dosage_reference?: string;
  notes: string;
  supporting_document_filename?: string | null;
  verification_status?: string;
  verification_score?: number | null;
  verification_summary?: string;
  recommendation_snapshot_json?: Record<string, any>;
  verification_findings_json?: Partial<TreatmentVerificationResult> & Record<string, any>;
  alternative_explanation?: string;
  warning_acknowledged?: boolean;
  acknowledged_by?: string | null;
  acknowledged_at?: string | null;
  comparison_count: number;
  latest_comparison_id?: string | null;
  created_at: string;
}

export interface ParameterComparison {
  parameter: string;
  unit: string;
  acceptable_limit: string;
  permissible_limit: string;
  original_value: number;
  post_treatment_value: number;
  absolute_difference: number;
  percentage_change?: number | null;
  original_status: string;
  post_treatment_status: string;
  change_direction: "Improved" | "Deteriorated" | "No significant change";
  explanation: string;
}

export interface TreatmentComparison {
  id: string;
  comparison_code: string;
  house_id: string;
  house_name?: string | null;
  property_id?: string | null;
  original_test_id: string;
  treatment_record_id: string;
  post_treatment_test_id: string;
  overall_outcome: "Improved" | "Partially Improved" | "No Significant Change" | "Deteriorated";
  post_treatment_screening_result: string;
  final_conclusion: string;
  comparison_summary_json: {
    original_test: WaterTest;
    treatment_details: {
      id: string;
      treatment_code: string;
      treatment_method: string;
      treatment_quantity_liters: number;
      treatment_date: string;
      status: string;
      notes: string;
    };
    post_treatment_test: WaterTest;
    comparative_assessment: {
      overall_outcome: string;
      parameter_comparisons: ParameterComparison[];
      final_post_treatment_status: string;
      additional_recommendations?: RecommendationInfo;
    };
    final_conclusion: string;
    limitation_notice: string;
  };
  combined_report_id?: string | null;
  created_at: string;
}

export interface ReportRecord {
  id: string;
  report_number: string;
  verification_token: string;
  report_type?: "SINGLE_TEST" | "COMBINED_COMPARISON";
  test_id: string;
  comparison_id?: string | null;
  house_id: string;
  house_name?: string | null;
  property_id?: string | null;
  generated_by: string;
  title: string;
  overall_screening_result: string;
  ml_status: string;
  pdf_filename: string;
  qr_payload_url: string;
  snapshot_json: Record<string, any>;
  is_revoked: boolean;
  generated_at: string;
}

export interface PublicVerificationResult {
  verified: boolean;
  verification_status: string;
  report_number: string;
  report_type?: string;
  property_id: string;
  water_source: string;
  tested_at: string;
  generated_at: string;
  parameters: ParameterAssessment[];
  overall_screening_result: string;
  ml_status: string;
  ml_display_message: string;
  treatment_summary?: {
    has_treatment_record: boolean;
    treatment_status: string;
    treatment_method?: string | null;
    target_parameter?: string | null;
    treatment_quantity_liters?: number | null;
    treatment_date?: string | null;
    post_treatment_status_message: string;
    before_after_parameters: Array<{
      parameter: string;
      original_value: number;
      post_treatment_value: number;
      change_direction: string;
      post_treatment_status: string;
    }>;
  } | null;
  limitation_notice: string;
}

export interface IoTDevice {
  id: string;
  house_id: string;
  house_name?: string | null;
  property_id?: string | null;
  water_source_id?: string | null;
  owner_id: string;
  device_uid: string;
  device_name: string;
  hardware_type: string;
  firmware_version?: string | null;
  api_key_prefix: string;
  status: string;
  is_active?: boolean;
  is_simulated: boolean;
  last_seen_at?: string | null;
  expected_interval_minutes?: number;
  disconnect_threshold_minutes?: number;
  last_calibrated_at?: string | null;
  calibration_interval_days?: number;
  consecutive_error_count?: number;
  created_at: string;
}

export interface NotificationItem {
  id: string;
  user_id: string;
  house_id?: string | null;
  test_id?: string | null;
  report_id?: string | null;
  iot_device_id?: string | null;
  treatment_id?: string | null;
  category: string;
  link_path?: string | null;
  notification_type: string;
  severity: "info" | "warning" | "critical" | "success";
  title: string;
  message: string;
  is_read: boolean;
  email_status: string;
  created_at: string;
}

export interface DashboardSummary {
  role: UserRole;
  total_houses: number;
  total_water_sources?: number;
  total_tests: number;
  total_reports: number;
  total_iot_devices: number;
  connected_iot_devices?: number;
  assessment_counts: {
    acceptable: number;
    requires_attention: number;
    outside_limits: number;
  };
  latest_reading: WaterTest | null;
  recent_tests: WaterTest[];
  recent_reports: Array<{
    id: string;
    report_number: string;
    house_name?: string | null;
    property_id?: string | null;
    overall_screening_result: string;
    generated_at: string;
  }>;
  unread_notifications: number;
  recent_notifications: Array<{
    id: string;
    title: string;
    message: string;
    severity: string;
    is_read: boolean;
    created_at: string;
  }>;
  ml_status: {
    available: boolean;
    ml_status: string;
    display_message: string;
  };
  has_sample_data: boolean;
  treatment_summary?: {
    total_treatments: number;
    recommendations_pending?: number;
    in_progress_treatments?: number;
    completed_treatments: number;
    pending_treatment_verifications?: number;
    pending_retests_count: number;
    pending_retests: Array<{
      treatment_id: string;
      treatment_code: string;
      house_id: string;
      house_name?: string | null;
      treatment_method: string;
      treatment_date: string;
    }>;
    total_comparisons: number;
    improvement_counts: {
      improved: number;
      partially_improved: number;
      no_change: number;
      deteriorated: number;
    };
    recent_comparisons: Array<{
      id: string;
      comparison_code: string;
      house_name?: string | null;
      overall_outcome: string;
      post_treatment_screening_result: string;
      created_at: string;
    }>;
  };
  admin_stats?: {
    total_users: number;
    active_users: number;
    user_distribution: Array<{ role: string; count: number }>;
    assessment_distribution: Array<{ category: string; count: number }>;
    recent_activity: Array<{
      id: string;
      action: string;
      entity_type: string;
      actor_role?: string | null;
      details: Record<string, any>;
      created_at: string;
    }>;
  };
}

export interface TrendPoint {
  period: string;
  avg_ph: number;
  avg_turbidity_ntu: number;
  avg_tds_ppm: number;
  test_count: number;
  simulated_count: number;
}

// --- Platform Super Admin & Multi-Organization Types --------------------------

export interface OrganizationTypeField {
  id?: string;
  field_key: string;
  label: string;
  field_type: "text" | "number" | "select" | "boolean" | "textarea";
  is_required: boolean;
  options_json: string[];
  placeholder: string;
  display_order: number;
}

export interface PublicOrganizationTypeItem {
  id: string;
  code: string;
  name: string;
  icon_name: string;
  is_active: boolean;
  is_public: boolean;
  allow_self_join?: boolean;
}

export interface OrganizationTypeItem {
  id: string;
  code: string;
  name: string;
  description: string;
  icon_name: string;
  is_active: boolean;
  is_public: boolean;
  allow_self_join?: boolean;
  requires_approval: boolean;
  allows_sub_organizations: boolean;
  location_hierarchy_json: string[];
  default_modules_json: string[];
  default_roles_json: string[];
  is_system: boolean;
  fields: OrganizationTypeField[];
  organization_count: number;
  created_at: string;
}

export interface OrganizationItem {
  id: string;
  org_code: string;
  name: string;
  organization_type_id: string;
  organization_type_code: string;
  organization_type_name: string;
  allows_sub_organizations: boolean;
  status: "PENDING_APPROVAL" | "ACTIVE" | "REJECTED" | "SUSPENDED" | "INACTIVE";
  email?: string | null;
  phone?: string | null;
  address: string;
  district: string;
  state: string;
  postal_code: string;
  registration_number?: string | null;
  authorized_representative?: string | null;
  description: string;
  logo_url?: string | null;
  custom_fields_json: Record<string, any>;
  enabled_modules_json: string[];
  location_hierarchy_json: string[];
  pending_identity_update_json?: Record<string, any> | null;
  rejection_reason?: string | null;
  suspension_reason?: string | null;
  member_count: number;
  site_count: number;
  facility_count: number;
  water_source_count: number;
  water_test_count: number;
  iot_device_count: number;
  created_at: string;
  approved_at?: string | null;
}

export interface OrganizationPermissionItem {
  permission_key: string;
  category: string;
  name: string;
  description: string;
  is_assignable_by_org_admin: boolean;
}

export interface OrganizationRoleItem {
  id: string;
  organization_id?: string | null;
  role_code: string;
  name: string;
  description: string;
  permissions_json: string[];
  is_system: boolean;
}

export interface OrganizationMemberItem {
  id: string;
  organization_id: string;
  user_id: string;
  user_email: string;
  user_name: string;
  role_code: string;
  status: "ACTIVE" | "SUSPENDED" | "REMOVED";
  effective_permissions: string[];
  permissions_override_json: Record<string, any>;
  joined_at: string;
}

export interface OrganizationInvitationItem {
  id: string;
  organization_id: string;
  organization_name?: string | null;
  organization_type_name?: string | null;
  invited_email: string;
  role_code: string;
  status: "PENDING" | "ACCEPTED" | "EXPIRED" | "CANCELLED";
  expires_at: string;
  created_at: string;
  dev_invitation_token?: string | null;
}

export interface OrganizationSiteItem {
  id: string;
  organization_id: string;
  site_code: string;
  name: string;
  site_type: string;
  address: string;
  district: string;
  state: string;
  postal_code: string;
  description: string;
  is_active: boolean;
  created_at: string;
}

export interface StorageFacilityItem {
  id: string;
  organization_id: string;
  site_id?: string | null;
  house_id?: string | null;
  facility_code: string;
  name: string;
  facility_type: string;
  capacity_liters?: number | null;
  material: string;
  description: string;
  is_active: boolean;
  created_at: string;
}

export interface WaterDistributionConnectionItem {
  id: string;
  organization_id: string;
  site_id?: string | null;
  connection_code: string;
  connection_name: string;
  connection_type: string;
  source_id?: string | null;
  storage_facility_id?: string | null;
  target_house_id?: string | null;
  status: string;
  notes: string;
  created_at: string;
}

export interface SamplingPointItem {
  id: string;
  organization_id: string;
  site_id?: string | null;
  house_id?: string | null;
  water_source_id?: string | null;
  storage_facility_id?: string | null;
  point_code: string;
  name: string;
  point_type: string;
  location_notes: string;
  is_active: boolean;
  created_at: string;
}

export interface OrganizationEnrollmentItem {
  id: string;
  parent_organization_id: string;
  parent_org_name?: string | null;
  child_organization_id: string;
  child_org_name?: string | null;
  child_org_code?: string | null;
  child_org_type_name?: string | null;
  ward_site_id?: string | null;
  ward_name?: string | null;
  status: "PENDING" | "APPROVED" | "REJECTED" | "REVOKED";
  consent_scope: "AGGREGATE_ONLY" | "SUMMARY_AND_ALERTS" | "FULL_SHARED_TESTS";
  share_water_tests: boolean;
  share_reports: boolean;
  notes: string;
  created_at: string;
  approved_at?: string | null;
}

export interface SupportAccessGrantItem {
  id: string;
  organization_id: string;
  organization_name?: string | null;
  granted_to_user_id?: string | null;
  granted_by_user_id: string;
  reason: string;
  scope: string;
  expires_at: string;
  revoked_at?: string | null;
  is_active: boolean;
  created_at: string;
}

export interface PlatformOverviewResponse {
  total_organizations: number;
  active_organizations: number;
  pending_approvals: number;
  suspended_organizations: number;
  total_users: number;
  active_users: number;
  pending_invitations: number;
  total_sites: number;
  total_facilities: number;
  total_water_sources: number;
  total_storage_facilities: number;
  total_sampling_points: number;
  total_water_tests: number;
  total_iot_devices: number;
  active_iot_devices: number;
  total_reports: number;
  system_notifications: Array<{
    id: string;
    title: string;
    message: string;
    severity: string;
    category: string;
    created_at: string;
  }>;
  recent_activities: Array<{
    id: string;
    actor_role?: string | null;
    action: string;
    entity_type: string;
    entity_id?: string | null;
    organization_id?: string | null;
    details: Record<string, any>;
    created_at: string;
  }>;
}

export interface PlatformUserItem {
  id: string;
  email: string;
  full_name: string;
  role: string;
  platform_role: string;
  is_super_admin: boolean;
  district?: string | null;
  state?: string | null;
  is_active: boolean;
  token_version: number;
  last_login_at?: string | null;
  failed_login_attempts: number;
  last_failed_login_at?: string | null;
  created_at: string;
  memberships: UserOrgMembershipSummary[];
}

export interface OrganizationOverviewResponse {
  organization: OrganizationItem;
  my_role_code: string;
  my_permissions: string[];
  is_support_access: boolean;
  kpis: {
    total_members: number;
    active_members: number;
    sites: number;
    facilities: number;
    water_sources: number;
    storage_facilities: number;
    distribution_connections: number;
    sampling_points: number;
    water_tests: number;
    sources_requiring_attention: number;
    pending_treatment_verifications: number;
    iot_devices_total: number;
    iot_devices_online: number;
  };
  recent_activities: Array<{
    id: string;
    action: string;
    entity_type: string;
    actor_role?: string | null;
    details: Record<string, any>;
    created_at: string;
  }>;
}

export interface OrganizationPublicSearchItem {
  id: string;
  org_code: string;
  name: string;
  organization_type_id: string;
  organization_type_code: string;
  organization_type_name: string;
  district: string;
  state: string;
  allow_self_join: boolean;
}

export interface OrganizationJoinRequestItem {
  id: string;
  organization_id: string;
  org_code?: string | null;
  organization_name?: string | null;
  organization_type_name?: string | null;
  user_id: string;
  user_email?: string | null;
  user_name?: string | null;
  requested_role_code: string;
  assigned_role_code?: string | null;
  message: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
  rejection_reason?: string | null;
  reviewed_at?: string | null;
  created_at: string;
}

export interface OrganizationLocationAssignmentItem {
  id: string;
  organization_id: string;
  user_id: string;
  user_name?: string | null;
  user_email?: string | null;
  site_id?: string | null;
  site_name?: string | null;
  house_id?: string | null;
  house_name?: string | null;
  role_scope: string;
  is_active: boolean;
  created_at: string;
}


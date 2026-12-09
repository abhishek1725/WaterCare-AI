export type UserRole = "admin" | "owner" | "tenant";

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  phone?: string | null;
  organization?: string | null;
  district?: string | null;
  state?: string | null;
  is_active: boolean;
  email_notifications_enabled: boolean;
  preferred_unit_system: string;
  created_at: string;
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
  auth_provider: string;
  user: UserProfile;
}

export interface House {
  id: string;
  property_id: string;
  owner_id: string;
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
  source_name: string;
  source_type: string;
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
  created_at: string;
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
  treatment_date: string;
  status: "PLANNED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
  performed_by: string;
  materials_used: string;
  notes: string;
  supporting_document_filename?: string | null;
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
  is_simulated: boolean;
  last_seen_at?: string | null;
  created_at: string;
}

export interface NotificationItem {
  id: string;
  user_id: string;
  house_id?: string | null;
  test_id?: string | null;
  report_id?: string | null;
  iot_device_id?: string | null;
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
  total_tests: number;
  total_reports: number;
  total_iot_devices: number;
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
    completed_treatments: number;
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

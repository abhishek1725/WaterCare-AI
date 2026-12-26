"""Pydantic v2 request and response schemas for WaterCare AI."""

import uuid
from datetime import date, datetime
from typing import Any, Literal, Optional

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from app.schemas.org_schemas import UserOrgMembershipSummary


# --- Auth & Profile Schemas ---------------------------------------------------

class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=8, max_length=128)
    full_name: str = Field(..., min_length=2, max_length=150)
    role: Literal["owner", "tenant", "user", "member"] = "owner"
    phone: Optional[str] = Field(default=None, max_length=40)
    district: Optional[str] = Field(default=None, max_length=120)
    state: Optional[str] = Field(default=None, max_length=120)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=1, max_length=128)
    org_type_code: Optional[str] = Field(default=None, max_length=64)
    organization_id: Optional[uuid.UUID] = None


class OrganizationContextSelectRequest(BaseModel):
    org_type_code: Optional[str] = Field(default=None, max_length=64)
    organization_id: Optional[uuid.UUID] = None


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: str = Field(..., min_length=12)
    new_password: str = Field(..., min_length=8, max_length=128)


class ProfileOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    supabase_user_id: Optional[uuid.UUID] = None
    email: str
    full_name: str
    role: Literal["admin", "owner", "tenant", "user", "member"]
    platform_role: str = "user"
    is_super_admin: bool = False
    phone: Optional[str] = None
    organization: Optional[str] = None
    district: Optional[str] = None
    state: Optional[str] = None
    is_active: bool
    email_notifications_enabled: bool
    preferred_unit_system: str
    last_login_at: Optional[datetime] = None
    memberships: list[UserOrgMembershipSummary] = []
    created_at: datetime


class ProfileUpdateRequest(BaseModel):
    full_name: Optional[str] = Field(default=None, min_length=2, max_length=150)
    phone: Optional[str] = Field(default=None, max_length=40)
    organization: Optional[str] = Field(default=None, max_length=200)
    district: Optional[str] = Field(default=None, max_length=120)
    state: Optional[str] = Field(default=None, max_length=120)
    email_notifications_enabled: Optional[bool] = None
    preferred_unit_system: Optional[Literal["metric", "imperial"]] = None


class AdminUserUpdateRequest(BaseModel):
    role: Optional[Literal["admin", "owner", "tenant"]] = None
    is_active: Optional[bool] = None


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    auth_provider: str
    user: ProfileOut
    authorized_organization_id: Optional[uuid.UUID] = None
    authorized_org_type_code: Optional[str] = None
    requires_onboarding: bool = False


# --- House, Water Source & Member Schemas -------------------------------------

WaterSourceType = Literal[
    "Well",
    "Open well",
    "Borewell",
    "Municipal supply",
    "Water tank",
    "River",
    "Pond",
    "Spring",
    "Rainwater harvesting",
    "Tanker",
    "Public water supply",
    "RO-treated water",
    "Packaged water",
    "Other",
    "Custom",
]


class HouseCreateRequest(BaseModel):
    house_name: str = Field(..., min_length=2, max_length=200)
    owner_name: str = Field(..., min_length=2, max_length=200)
    address: str = Field(..., min_length=4, max_length=500)
    district: str = Field(..., min_length=2, max_length=120)
    state: str = Field(..., min_length=2, max_length=120)
    postal_code: str = Field(..., min_length=3, max_length=20)
    water_source: WaterSourceType
    description: str = Field(default="", max_length=2000)
    registration_date: Optional[date] = None
    organization_id: Optional[uuid.UUID] = None
    site_id: Optional[uuid.UUID] = None
    facility_type: str = Field(default="House", max_length=60)
    custom_fields_json: dict[str, Any] = {}


class HouseUpdateRequest(BaseModel):
    house_name: Optional[str] = Field(default=None, min_length=2, max_length=200)
    owner_name: Optional[str] = Field(default=None, min_length=2, max_length=200)
    address: Optional[str] = Field(default=None, min_length=4, max_length=500)
    district: Optional[str] = Field(default=None, min_length=2, max_length=120)
    state: Optional[str] = Field(default=None, min_length=2, max_length=120)
    postal_code: Optional[str] = Field(default=None, min_length=3, max_length=20)
    water_source: Optional[WaterSourceType] = None
    description: Optional[str] = Field(default=None, max_length=2000)
    site_id: Optional[uuid.UUID] = None
    facility_type: Optional[str] = Field(default=None, max_length=60)


class WaterSourceCreateRequest(BaseModel):
    source_name: str = Field(..., min_length=2, max_length=120)
    source_type: WaterSourceType
    custom_source_type: Optional[str] = Field(default=None, max_length=80)
    description: str = Field(default="", max_length=1000)
    is_primary: bool = False
    site_id: Optional[uuid.UUID] = None


class WaterSourceOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    house_id: uuid.UUID
    organization_id: Optional[uuid.UUID] = None
    site_id: Optional[uuid.UUID] = None
    source_name: str
    source_type: str
    custom_source_type: Optional[str] = None
    description: str
    is_primary: bool
    created_at: datetime


class HouseMemberAssignRequest(BaseModel):
    user_email: EmailStr
    can_view_history: bool = True
    can_download_reports: bool = True


class HouseMemberOut(BaseModel):
    id: uuid.UUID
    house_id: uuid.UUID
    user_id: uuid.UUID
    user_email: str
    user_name: str
    member_role: str
    can_view_history: bool
    can_download_reports: bool
    created_at: datetime


class HouseOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    property_id: str
    owner_id: uuid.UUID
    house_name: str
    owner_name: str
    address: str
    district: str
    state: str
    postal_code: str
    water_source: str
    description: str
    registration_date: date
    is_sample_data: bool
    organization_id: Optional[uuid.UUID] = None
    site_id: Optional[uuid.UUID] = None
    facility_type: str = "House"
    created_at: datetime
    updated_at: datetime


class HouseDetailOut(HouseOut):
    water_sources: list[WaterSourceOut] = []
    members: list[HouseMemberOut] = []
    total_tests: int = 0
    total_reports: int = 0
    latest_screening_result: Optional[str] = None


# --- Water Quality Testing & Analysis Schemas ---------------------------------

class AnalysisPreviewRequest(BaseModel):
    ph: float = Field(..., ge=0.0, le=14.0, description="Instrument pH range 0.0 to 14.0")
    turbidity_ntu: float = Field(..., ge=0.0, le=5000.0, description="Turbidity in NTU (>= 0)")
    tds_ppm: float = Field(..., ge=0.0, le=20000.0, description="TDS in ppm / mg/L (>= 0)")
    treatment_quantity_liters: float = Field(default=20.0, gt=0.0, le=1_000_000.0)

    @field_validator("ph", "turbidity_ntu", "tds_ppm", "treatment_quantity_liters")
    @classmethod
    def check_finite(cls, v: float) -> float:
        if v != v or v in (float("inf"), float("-inf")):
            raise ValueError("Value must be a finite number.")
        return v


class WaterTestCreateRequest(BaseModel):
    house_id: uuid.UUID
    water_source_id: Optional[uuid.UUID] = None
    storage_facility_id: Optional[uuid.UUID] = None
    sampling_point_id: Optional[uuid.UUID] = None
    water_source_label: Optional[str] = Field(default=None, max_length=80)
    sample_quantity_liters: float = Field(..., gt=0.0, le=100_000.0)
    treatment_quantity_liters: float = Field(..., gt=0.0, le=1_000_000.0)
    ph: float = Field(..., ge=0.0, le=14.0)
    turbidity_ntu: float = Field(..., ge=0.0, le=5000.0)
    tds_ppm: float = Field(..., ge=0.0, le=20000.0)
    testing_method: Literal["MANUAL", "IOT"] = "MANUAL"
    tested_at: Optional[datetime] = None
    notes: str = Field(default="", max_length=2000)
    test_stage: Literal["INITIAL", "POST_TREATMENT"] = "INITIAL"
    original_test_id: Optional[uuid.UUID] = None
    treatment_record_id: Optional[uuid.UUID] = None

    @field_validator("ph", "turbidity_ntu", "tds_ppm", "sample_quantity_liters", "treatment_quantity_liters")
    @classmethod
    def check_finite(cls, v: float) -> float:
        if v != v or v in (float("inf"), float("-inf")):
            raise ValueError("Numeric values must be finite.")
        return v


class ParameterAssessmentOut(BaseModel):
    parameter: str
    unit: str
    measured_value: float
    acceptable_limit: str
    permissible_limit: str
    status: str
    explanation: str


class MLPredictionOut(BaseModel):
    ml_status: str
    display_message: str
    validation_status: str = "PENDING_ARTIFACT"
    model_name: Optional[str] = None
    model_version: Optional[str] = None
    feature_order: list[str]
    predicted_label: Optional[str] = None
    probability_score: Optional[float] = None


class RecommendationDecisionRequest(BaseModel):
    decision_status: Literal["ACCEPTED", "REJECTED", "PENDING"]
    decision_notes: str = Field(default="", max_length=1000)


class RecommendationOut(BaseModel):
    overall_category: str
    treatment_quantity_liters: float
    requires_lab_testing: bool
    summary: str
    items: list[dict[str, Any]]
    decision_status: str = "PENDING"
    decision_notes: str = ""
    decided_at: Optional[datetime] = None


class WaterTestOut(BaseModel):
    id: uuid.UUID
    test_code: str
    house_id: uuid.UUID
    house_name: Optional[str] = None
    property_id: Optional[str] = None
    water_source_id: Optional[uuid.UUID] = None
    user_id: uuid.UUID
    iot_device_id: Optional[uuid.UUID] = None
    water_source_label: str
    sample_quantity_liters: float
    treatment_quantity_liters: float
    testing_method: str
    data_source_type: str
    is_sample_data: bool
    tested_at: datetime
    ml_status: str
    overall_screening_result: str
    ph: float
    turbidity_ntu: float
    tds_ppm: float
    rule_assessment_summary: dict[str, Any]
    ml_prediction: Optional[MLPredictionOut] = None
    recommendation: Optional[RecommendationOut] = None
    notes: str
    test_stage: str = "INITIAL"
    original_test_id: Optional[uuid.UUID] = None
    anomalies: list[dict[str, Any]] = Field(default_factory=list)
    created_at: datetime


class AnalysisPreviewOut(BaseModel):
    rule_assessment: dict[str, Any]
    ml_prediction: MLPredictionOut
    recommendations: RecommendationOut


class ModelStatusOut(BaseModel):
    available: bool
    ml_status: str
    display_message: str
    model_name: str
    model_version: str
    validation_status: str = "PENDING_ARTIFACT"
    expected_features: list[str]
    model_path: Optional[str] = None
    metadata_path: Optional[str] = None
    error_detail: Optional[str] = None


# --- Reports & QR Verification Schemas ----------------------------------------

class ReportGenerateRequest(BaseModel):
    test_id: Optional[uuid.UUID] = None
    comparison_id: Optional[uuid.UUID] = None


class ReportOut(BaseModel):
    id: uuid.UUID
    report_number: str
    verification_token: str
    report_type: str = "SINGLE_TEST"
    test_id: uuid.UUID
    comparison_id: Optional[uuid.UUID] = None
    house_id: uuid.UUID
    house_name: Optional[str] = None
    property_id: Optional[str] = None
    generated_by: uuid.UUID
    title: str
    overall_screening_result: str
    ml_status: str
    pdf_filename: str
    qr_payload_url: str
    snapshot_json: dict[str, Any]
    is_revoked: bool
    generated_at: datetime


class PublicVerificationOut(BaseModel):
    verified: bool
    verification_status: str
    report_number: str
    report_type: str = "SINGLE_TEST"
    property_id: str
    water_source: str
    tested_at: datetime
    generated_at: datetime
    parameters: list[dict[str, Any]]
    overall_screening_result: str
    ml_status: str
    ml_display_message: str
    treatment_summary: Optional[dict[str, Any]] = None
    limitation_notice: str


# --- IoT Schemas --------------------------------------------------------------

class IoTDeviceRegisterRequest(BaseModel):
    house_id: uuid.UUID
    water_source_id: Optional[uuid.UUID] = None
    storage_facility_id: Optional[uuid.UUID] = None
    sampling_point_id: Optional[uuid.UUID] = None
    device_name: str = Field(..., min_length=2, max_length=120)
    device_uid: Optional[str] = Field(default=None, min_length=3, max_length=80)
    hardware_type: str = Field(default="ESP32", max_length=60)
    is_simulated: bool = True
    expected_interval_minutes: int = Field(default=15, ge=1, le=10080)
    disconnect_threshold_minutes: int = Field(default=15, ge=1, le=10080)
    calibration_interval_days: int = Field(default=30, ge=1, le=365)


class IoTDeviceUpdateRequest(BaseModel):
    expected_interval_minutes: Optional[int] = Field(default=None, ge=1, le=10080)
    disconnect_threshold_minutes: Optional[int] = Field(default=None, ge=1, le=10080)
    calibration_interval_days: Optional[int] = Field(default=None, ge=1, le=365)
    is_active: Optional[bool] = None
    mark_calibrated_now: bool = False


class IoTDeviceOut(BaseModel):
    id: uuid.UUID
    house_id: uuid.UUID
    house_name: Optional[str] = None
    property_id: Optional[str] = None
    water_source_id: Optional[uuid.UUID] = None
    owner_id: uuid.UUID
    device_uid: str
    device_name: str
    hardware_type: str
    firmware_version: Optional[str] = None
    api_key_prefix: str
    status: str
    is_active: bool = True
    is_simulated: bool
    last_seen_at: Optional[datetime] = None
    expected_interval_minutes: int = 15
    disconnect_threshold_minutes: int = 15
    last_calibrated_at: Optional[datetime] = None
    calibration_interval_days: int = 30
    consecutive_error_count: int = 0
    created_at: datetime


class IoTDeviceRegisterResponse(BaseModel):
    device: IoTDeviceOut
    api_key: str  # Shown once upon provisioning


class IoTReadingIngestRequest(BaseModel):
    device_uid: str = Field(..., min_length=3, max_length=80)
    ph: float
    turbidity_ntu: float
    tds_ppm: float
    sample_quantity_liters: float = Field(default=1.0, gt=0.0)
    treatment_quantity_liters: float = Field(default=20.0, gt=0.0)
    recorded_at: Optional[datetime] = None
    is_simulated: bool = False
    reading_sequence: Optional[str] = Field(default=None, max_length=64)
    treatment_record_id: Optional[uuid.UUID] = None


class IoTSimulateRequest(BaseModel):
    device_id: uuid.UUID
    scenario: Literal["normal", "attention", "outside", "invalid", "random"] = "random"
    treatment_quantity_liters: float = Field(default=20.0, gt=0.0)
    treatment_record_id: Optional[uuid.UUID] = None


# --- Treatment & Before-and-After Comparison Schemas --------------------------

TreatmentStatusType = Literal[
    "PLANNED",
    "IN_PROGRESS",
    "COMPLETED",
    "CANCELLED",
    "PENDING",
    "COMPLETED_VERIFIED",
    "COMPLETED_WARNING",
    "REQUIRES_REVIEW",
    "REJECTED",
]


class TreatmentVerificationPreviewRequest(BaseModel):
    house_id: uuid.UUID
    original_test_id: uuid.UUID
    treatment_method: str = ""
    target_parameter: str = "General"
    treatment_quantity_liters: float = 20.0
    water_volume_liters: Optional[float] = None
    treatment_date: Optional[datetime] = None
    status: TreatmentStatusType = "COMPLETED"
    performed_by: str = ""
    materials_used: str = ""
    material_name: str = ""
    material_quantity: Optional[float] = None
    material_unit: str = ""
    dosage_reference: str = ""
    treatment_description: str = ""


class TreatmentRecordCreateRequest(BaseModel):
    house_id: uuid.UUID
    original_test_id: uuid.UUID
    treatment_method: str = Field(..., min_length=2, max_length=120)
    target_parameter: str = Field(default="General", min_length=2, max_length=80)
    treatment_description: str = Field(default="", max_length=2000)
    treatment_quantity_liters: float = Field(..., gt=0.0, le=1_000_000.0)
    water_volume_liters: Optional[float] = Field(default=None, gt=0.0, le=1_000_000.0)
    treatment_date: Optional[datetime] = None
    status: TreatmentStatusType = "COMPLETED"
    performed_by: str = Field(default="", max_length=160)
    materials_used: str = Field(default="", max_length=1000)
    material_name: str = Field(default="", max_length=200)
    material_quantity: Optional[float] = None
    material_unit: str = Field(default="", max_length=40)
    dosage_reference: str = Field(default="", max_length=1000)
    notes: str = Field(default="", max_length=2000)
    alternative_explanation: str = Field(default="", max_length=2000)
    warning_acknowledged: bool = False
    enforce_verification: bool = False


class TreatmentRecordUpdateRequest(BaseModel):
    treatment_method: Optional[str] = Field(default=None, min_length=2, max_length=120)
    target_parameter: Optional[str] = Field(default=None, min_length=2, max_length=80)
    treatment_description: Optional[str] = Field(default=None, max_length=2000)
    treatment_quantity_liters: Optional[float] = Field(default=None, gt=0.0, le=1_000_000.0)
    water_volume_liters: Optional[float] = Field(default=None, gt=0.0, le=1_000_000.0)
    treatment_date: Optional[datetime] = None
    status: Optional[TreatmentStatusType] = None
    performed_by: Optional[str] = Field(default=None, max_length=160)
    materials_used: Optional[str] = Field(default=None, max_length=1000)
    material_name: Optional[str] = Field(default=None, max_length=200)
    material_quantity: Optional[float] = None
    material_unit: Optional[str] = Field(default=None, max_length=40)
    dosage_reference: Optional[str] = Field(default=None, max_length=1000)
    notes: Optional[str] = Field(default=None, max_length=2000)
    alternative_explanation: Optional[str] = Field(default=None, max_length=2000)
    warning_acknowledged: Optional[bool] = None


class TreatmentRecordOut(BaseModel):
    id: uuid.UUID
    treatment_code: str
    house_id: uuid.UUID
    house_name: Optional[str] = None
    property_id: Optional[str] = None
    original_test_id: uuid.UUID
    original_test_code: Optional[str] = None
    post_treatment_test_id: Optional[uuid.UUID] = None
    recorded_by: uuid.UUID
    treatment_method: str
    target_parameter: str
    treatment_description: str
    treatment_quantity_liters: float
    water_volume_liters: Optional[float] = None
    treatment_date: datetime
    status: str
    performed_by: str
    materials_used: str
    material_name: str = ""
    material_quantity: Optional[float] = None
    material_unit: str = ""
    dosage_reference: str = ""
    notes: str
    supporting_document_filename: Optional[str] = None
    verification_status: str = "UNVERIFIED"
    verification_score: Optional[int] = None
    verification_summary: str = ""
    recommendation_snapshot_json: dict[str, Any] = Field(default_factory=dict)
    verification_findings_json: dict[str, Any] = Field(default_factory=dict)
    alternative_explanation: str = ""
    warning_acknowledged: bool = False
    acknowledged_by: Optional[uuid.UUID] = None
    acknowledged_at: Optional[datetime] = None
    comparison_count: int = 0
    latest_comparison_id: Optional[uuid.UUID] = None
    created_at: datetime


class PostTreatmentTestRequest(BaseModel):
    reading_mode: Literal["MANUAL", "IOT"] = "MANUAL"
    ph: Optional[float] = Field(default=None, ge=0.0, le=14.0)
    turbidity_ntu: Optional[float] = Field(default=None, ge=0.0, le=5000.0)
    tds_ppm: Optional[float] = Field(default=None, ge=0.0, le=20000.0)
    sample_quantity_liters: float = Field(default=1.0, gt=0.0, le=100_000.0)
    treatment_quantity_liters: Optional[float] = Field(default=None, gt=0.0, le=1_000_000.0)
    tested_at: Optional[datetime] = None
    iot_device_id: Optional[uuid.UUID] = None
    simulate_iot: bool = False
    iot_scenario: Literal["normal", "attention", "outside", "random"] = "normal"
    notes: str = Field(default="", max_length=2000)


class TreatmentComparisonOut(BaseModel):
    id: uuid.UUID
    comparison_code: str
    house_id: uuid.UUID
    house_name: Optional[str] = None
    property_id: Optional[str] = None
    original_test_id: uuid.UUID
    treatment_record_id: uuid.UUID
    post_treatment_test_id: uuid.UUID
    overall_outcome: str
    post_treatment_screening_result: str
    final_conclusion: str
    comparison_summary_json: dict[str, Any]
    combined_report_id: Optional[str] = None
    created_at: datetime


# --- Notifications, Audit & Dashboard Schemas ---------------------------------

class NotificationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    user_id: uuid.UUID
    house_id: Optional[uuid.UUID] = None
    test_id: Optional[uuid.UUID] = None
    report_id: Optional[uuid.UUID] = None
    iot_device_id: Optional[uuid.UUID] = None
    treatment_id: Optional[uuid.UUID] = None
    category: str = "WATER_QUALITY"
    link_path: Optional[str] = None
    notification_type: str
    severity: str
    title: str
    message: str
    is_read: bool
    email_status: str
    created_at: datetime


class AuditLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    actor_user_id: Optional[uuid.UUID] = None
    actor_role: Optional[str] = None
    action: str
    entity_type: str
    entity_id: Optional[str] = None
    details: dict[str, Any]
    ip_address: Optional[str] = None
    created_at: datetime

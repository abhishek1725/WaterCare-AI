"""Pydantic v2 schemas for Platform Super Admin, Multi-Organization Governance, and Resource Hierarchy."""

import uuid
from datetime import datetime
from typing import Any, Literal, Optional

from pydantic import BaseModel, ConfigDict, EmailStr, Field


# --- Auth Membership Summary --------------------------------------------------

class UserOrgMembershipSummary(BaseModel):
    organization_id: uuid.UUID
    org_code: str
    organization_name: str
    organization_type_code: str
    organization_type_name: str
    organization_status: str
    allows_sub_organizations: bool = False
    location_hierarchy: list[str] = []
    enabled_modules: list[str] = []
    role_code: str
    membership_status: str
    effective_permissions: list[str] = []


# --- Dynamic Organization Types -----------------------------------------------

class OrganizationTypeFieldInput(BaseModel):
    field_key: str = Field(..., min_length=2, max_length=80)
    label: str = Field(..., min_length=2, max_length=120)
    field_type: Literal["text", "number", "select", "boolean", "textarea"] = "text"
    is_required: bool = False
    options_json: list[str] = []
    placeholder: str = Field(default="", max_length=160)
    display_order: int = 0


class OrganizationTypeFieldOut(OrganizationTypeFieldInput):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID


class PublicOrganizationTypeOut(BaseModel):
    """Minimal safe public catalog item for Landing Page & Login organization selection."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    code: str
    name: str
    icon_name: str
    is_active: bool
    is_public: bool
    allow_self_join: bool = True


class OrganizationTypeOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    code: str
    name: str
    description: str
    icon_name: str
    is_active: bool
    is_public: bool = True
    allow_self_join: bool = True
    requires_approval: bool
    allows_sub_organizations: bool
    location_hierarchy_json: list[str]
    default_modules_json: list[str]
    default_roles_json: list[str]
    is_system: bool
    fields: list[OrganizationTypeFieldOut] = []
    organization_count: int = 0
    created_at: datetime


class OrganizationTypeCreateRequest(BaseModel):
    code: str = Field(..., min_length=2, max_length=60, pattern=r"^[a-z0-9_]+$")
    name: str = Field(..., min_length=2, max_length=120)
    description: str = Field(default="", max_length=1000)
    icon_name: str = Field(default="Building2", max_length=60)
    is_active: bool = True
    is_public: bool = True
    allow_self_join: bool = True
    requires_approval: bool = True
    allows_sub_organizations: bool = False
    location_hierarchy_json: list[str] = ["Site", "Facility"]
    default_modules_json: list[str] = [
        "water_testing",
        "treatment_management",
        "analytics",
        "iot_monitoring",
        "reports",
    ]
    default_roles_json: list[str] = [
        "org_admin",
        "water_quality_manager",
        "operator",
        "inspector",
        "viewer",
    ]
    fields: list[OrganizationTypeFieldInput] = []


class OrganizationTypeUpdateRequest(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    description: Optional[str] = Field(default=None, max_length=1000)
    icon_name: Optional[str] = Field(default=None, max_length=60)
    is_active: Optional[bool] = None
    is_public: Optional[bool] = None
    allow_self_join: Optional[bool] = None
    requires_approval: Optional[bool] = None
    allows_sub_organizations: Optional[bool] = None
    location_hierarchy_json: Optional[list[str]] = None
    default_modules_json: Optional[list[str]] = None
    default_roles_json: Optional[list[str]] = None
    fields: Optional[list[OrganizationTypeFieldInput]] = None


# --- Organizations ------------------------------------------------------------

class OrganizationCreateRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=200)
    organization_type_id: uuid.UUID
    email: Optional[EmailStr] = None
    phone: Optional[str] = Field(default=None, max_length=40)
    address: str = Field(default="", max_length=500)
    district: str = Field(default="", max_length=120)
    state: str = Field(default="", max_length=120)
    postal_code: str = Field(default="", max_length=20)
    registration_number: Optional[str] = Field(default=None, max_length=120)
    authorized_representative: Optional[str] = Field(default=None, max_length=160)
    description: str = Field(default="", max_length=2000)
    custom_fields_json: dict[str, Any] = {}


class OrganizationUpdateProfileRequest(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=200)
    email: Optional[EmailStr] = None
    phone: Optional[str] = Field(default=None, max_length=40)
    address: Optional[str] = Field(default=None, max_length=500)
    district: Optional[str] = Field(default=None, max_length=120)
    state: Optional[str] = Field(default=None, max_length=120)
    postal_code: Optional[str] = Field(default=None, max_length=20)
    registration_number: Optional[str] = Field(default=None, max_length=120)
    authorized_representative: Optional[str] = Field(default=None, max_length=160)
    description: Optional[str] = Field(default=None, max_length=2000)
    logo_url: Optional[str] = Field(default=None, max_length=500)
    custom_fields_json: Optional[dict[str, Any]] = None


class OrganizationOut(BaseModel):
    id: uuid.UUID
    org_code: str
    name: str
    organization_type_id: uuid.UUID
    organization_type_code: str
    organization_type_name: str
    allows_sub_organizations: bool = False
    status: str
    email: Optional[str] = None
    phone: Optional[str] = None
    address: str
    district: str
    state: str
    postal_code: str
    registration_number: Optional[str] = None
    authorized_representative: Optional[str] = None
    description: str
    logo_url: Optional[str] = None
    custom_fields_json: dict[str, Any] = {}
    enabled_modules_json: list[str] = []
    location_hierarchy_json: list[str] = []
    pending_identity_update_json: Optional[dict[str, Any]] = None
    rejection_reason: Optional[str] = None
    suspension_reason: Optional[str] = None
    member_count: int = 0
    site_count: int = 0
    facility_count: int = 0
    water_source_count: int = 0
    water_test_count: int = 0
    iot_device_count: int = 0
    created_at: datetime
    approved_at: Optional[datetime] = None


class OrganizationDecisionRequest(BaseModel):
    reason: str = Field(default="", max_length=500)


# --- Members, Roles & Invitations ---------------------------------------------

class OrganizationPermissionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    permission_key: str
    category: str
    name: str
    description: str
    is_assignable_by_org_admin: bool


class OrganizationRoleOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    organization_id: Optional[uuid.UUID] = None
    role_code: str
    name: str
    description: str
    permissions_json: list[str]
    is_system: bool


class OrganizationRoleUpsertRequest(BaseModel):
    role_code: str = Field(..., min_length=2, max_length=60, pattern=r"^[a-z0-9_]+$")
    name: str = Field(..., min_length=2, max_length=120)
    description: str = Field(default="", max_length=500)
    permissions_json: list[str] = Field(default_factory=list)


class OrganizationMemberOut(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    user_id: uuid.UUID
    user_email: str
    user_name: str
    role_code: str
    status: str
    effective_permissions: list[str]
    permissions_override_json: dict[str, Any]
    joined_at: datetime


class OrganizationMemberUpdateRequest(BaseModel):
    role_code: Optional[str] = Field(default=None, min_length=2, max_length=60)
    status: Optional[Literal["ACTIVE", "SUSPENDED", "REMOVED"]] = None
    permissions_override_json: Optional[dict[str, Any]] = None


class OrganizationInvitationCreateRequest(BaseModel):
    invited_email: EmailStr
    role_code: str = Field(default="viewer", min_length=2, max_length=60)
    expires_in_days: int = Field(default=7, ge=1, le=30)


class OrganizationInvitationOut(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    organization_name: Optional[str] = None
    organization_type_name: Optional[str] = None
    invited_email: str
    role_code: str
    status: str
    expires_at: datetime
    created_at: datetime
    dev_invitation_token: Optional[str] = None


class OrganizationInvitationAcceptRequest(BaseModel):
    invitation_id: Optional[uuid.UUID] = None
    token: Optional[str] = None


# --- Sites, Storage, Distribution, Sampling Points ----------------------------

class OrganizationSiteCreateRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=180)
    site_type: str = Field(default="Site", min_length=2, max_length=60)
    address: str = Field(default="", max_length=500)
    district: str = Field(default="", max_length=120)
    state: str = Field(default="", max_length=120)
    postal_code: str = Field(default="", max_length=20)
    description: str = Field(default="", max_length=1000)


class OrganizationSiteOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    organization_id: uuid.UUID
    site_code: str
    name: str
    site_type: str
    address: str
    district: str
    state: str
    postal_code: str
    description: str
    is_active: bool
    created_at: datetime


class StorageFacilityCreateRequest(BaseModel):
    site_id: Optional[uuid.UUID] = None
    house_id: Optional[uuid.UUID] = None
    name: str = Field(..., min_length=2, max_length=180)
    facility_type: str = Field(default="Overhead Tank", min_length=2, max_length=60)
    capacity_liters: Optional[float] = Field(default=None, gt=0)
    material: str = Field(default="", max_length=80)
    description: str = Field(default="", max_length=1000)


class StorageFacilityOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    organization_id: uuid.UUID
    site_id: Optional[uuid.UUID] = None
    house_id: Optional[uuid.UUID] = None
    facility_code: str
    name: str
    facility_type: str
    capacity_liters: Optional[float] = None
    material: str
    description: str
    is_active: bool
    created_at: datetime


class WaterDistributionConnectionCreateRequest(BaseModel):
    site_id: Optional[uuid.UUID] = None
    connection_name: str = Field(..., min_length=2, max_length=180)
    connection_type: Literal[
        "SOURCE_TO_STORAGE", "STORAGE_TO_FACILITY", "SOURCE_TO_FACILITY", "DISTRIBUTION_LINE"
    ] = "SOURCE_TO_STORAGE"
    source_id: Optional[uuid.UUID] = None
    storage_facility_id: Optional[uuid.UUID] = None
    target_house_id: Optional[uuid.UUID] = None
    status: Literal["ACTIVE", "MAINTENANCE", "INACTIVE"] = "ACTIVE"
    notes: str = Field(default="", max_length=1000)


class WaterDistributionConnectionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    organization_id: uuid.UUID
    site_id: Optional[uuid.UUID] = None
    connection_code: str
    connection_name: str
    connection_type: str
    source_id: Optional[uuid.UUID] = None
    storage_facility_id: Optional[uuid.UUID] = None
    target_house_id: Optional[uuid.UUID] = None
    status: str
    notes: str
    created_at: datetime


class SamplingPointCreateRequest(BaseModel):
    site_id: Optional[uuid.UUID] = None
    house_id: Optional[uuid.UUID] = None
    water_source_id: Optional[uuid.UUID] = None
    storage_facility_id: Optional[uuid.UUID] = None
    name: str = Field(..., min_length=2, max_length=180)
    point_type: str = Field(default="Tap", min_length=2, max_length=60)
    location_notes: str = Field(default="", max_length=1000)


class SamplingPointOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    organization_id: uuid.UUID
    site_id: Optional[uuid.UUID] = None
    house_id: Optional[uuid.UUID] = None
    water_source_id: Optional[uuid.UUID] = None
    storage_facility_id: Optional[uuid.UUID] = None
    point_code: str
    name: str
    point_type: str
    location_notes: str
    is_active: bool
    created_at: datetime


# --- Panchayat / Government Organization Enrollments & Support Grants -----------

class OrganizationEnrollmentCreateRequest(BaseModel):
    child_organization_id: Optional[uuid.UUID] = None
    child_org_code: Optional[str] = None
    ward_site_id: Optional[uuid.UUID] = None
    consent_scope: Literal["AGGREGATE_ONLY", "SUMMARY_AND_ALERTS", "FULL_SHARED_TESTS"] = "AGGREGATE_ONLY"
    notes: str = Field(default="", max_length=1000)


class OrganizationEnrollmentRespondRequest(BaseModel):
    status: Literal["APPROVED", "REJECTED", "REVOKED"]
    consent_scope: Optional[Literal["AGGREGATE_ONLY", "SUMMARY_AND_ALERTS", "FULL_SHARED_TESTS"]] = None
    share_water_tests: Optional[bool] = None
    share_reports: Optional[bool] = None
    notes: Optional[str] = Field(default=None, max_length=1000)


class OrganizationEnrollmentOut(BaseModel):
    id: uuid.UUID
    parent_organization_id: uuid.UUID
    parent_org_name: Optional[str] = None
    child_organization_id: uuid.UUID
    child_org_name: Optional[str] = None
    child_org_code: Optional[str] = None
    child_org_type_name: Optional[str] = None
    ward_site_id: Optional[uuid.UUID] = None
    ward_name: Optional[str] = None
    status: str
    consent_scope: str
    share_water_tests: bool
    share_reports: bool
    notes: str
    created_at: datetime
    approved_at: Optional[datetime] = None


class SupportAccessGrantCreateRequest(BaseModel):
    reason: str = Field(..., min_length=5, max_length=1000)
    scope: Literal["READ_ONLY_SUPPORT", "ADMIN_TROUBLESHOOTING"] = "READ_ONLY_SUPPORT"
    duration_hours: int = Field(default=24, ge=1, le=168)
    granted_to_email: Optional[EmailStr] = None


class SupportAccessGrantOut(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    organization_name: Optional[str] = None
    granted_to_user_id: Optional[uuid.UUID] = None
    granted_by_user_id: uuid.UUID
    reason: str
    scope: str
    expires_at: datetime
    revoked_at: Optional[datetime] = None
    is_active: bool
    created_at: datetime


# --- Platform Super Admin User & Config Schemas -------------------------------

class PlatformUserUpdateRequest(BaseModel):
    is_active: Optional[bool] = None
    revoke_sessions: bool = False
    platform_role: Optional[Literal["user", "super_admin"]] = None


class PlatformConfigUpdateRequest(BaseModel):
    config_value_json: dict[str, Any]
    description: Optional[str] = None


# --- Join Existing Organization & Location Assignments ------------------------

class OrganizationPublicSearchOut(BaseModel):
    id: uuid.UUID
    org_code: str
    name: str
    organization_type_id: uuid.UUID
    organization_type_code: str
    organization_type_name: str
    district: str = ""
    state: str = ""
    allow_self_join: bool = True


class OrganizationJoinRequestCreate(BaseModel):
    requested_role_code: str = Field(default="viewer", min_length=2, max_length=60)
    message: str = Field(default="", max_length=1000)


class OrganizationJoinRequestRespond(BaseModel):
    status: Literal["APPROVED", "REJECTED"]
    assigned_role_code: Optional[str] = Field(default=None, min_length=2, max_length=60)
    rejection_reason: Optional[str] = Field(default=None, max_length=500)


class OrganizationJoinRequestOut(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    org_code: Optional[str] = None
    organization_name: Optional[str] = None
    organization_type_name: Optional[str] = None
    user_id: uuid.UUID
    user_email: Optional[str] = None
    user_name: Optional[str] = None
    requested_role_code: str
    assigned_role_code: Optional[str] = None
    message: str
    status: str
    rejection_reason: Optional[str] = None
    reviewed_at: Optional[datetime] = None
    created_at: datetime


class OrganizationLocationAssignmentCreateRequest(BaseModel):
    user_id: uuid.UUID
    site_id: Optional[uuid.UUID] = None
    house_id: Optional[uuid.UUID] = None
    role_scope: str = Field(default="location_manager", min_length=2, max_length=60)


class OrganizationLocationAssignmentOut(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    user_id: uuid.UUID
    user_name: Optional[str] = None
    user_email: Optional[str] = None
    site_id: Optional[uuid.UUID] = None
    site_name: Optional[str] = None
    house_id: Optional[uuid.UUID] = None
    house_name: Optional[str] = None
    role_scope: str
    is_active: bool
    created_at: datetime

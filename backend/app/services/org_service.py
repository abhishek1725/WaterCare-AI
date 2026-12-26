"""Service helpers for multi-organization serialization, memberships, and resource codes."""

from __future__ import annotations

import secrets
import uuid
from datetime import datetime, timezone
from typing import Any

from sqlalchemy.orm import Session, joinedload

from app.core.deps import compute_effective_permissions
from app.models.entities import House, IoTDevice, Profile, WaterSource, WaterTest
from app.models.org_entities import (
    Organization,
    OrganizationMember,
    OrganizationSite,
    OrganizationType,
    OrganizationTypeField,
)
from app.schemas.org_schemas import (
    OrganizationOut,
    OrganizationTypeFieldOut,
    OrganizationTypeOut,
    UserOrgMembershipSummary,
)
from app.schemas.schemas import ProfileOut


def generate_code(prefix: str) -> str:
    year = datetime.now(timezone.utc).year
    return f"{prefix}-{year}-{secrets.token_hex(3).upper()}"


def build_user_memberships(db: Session, user_id: uuid.UUID) -> list[UserOrgMembershipSummary]:
    """Load all non-removed organization memberships and effective permissions for a user."""
    rows = (
        db.query(OrganizationMember, Organization)
        .join(Organization, Organization.id == OrganizationMember.organization_id)
        .options(joinedload(Organization.organization_type))
        .filter(
            OrganizationMember.user_id == user_id,
            OrganizationMember.status != "REMOVED",
        )
        .order_by(OrganizationMember.joined_at.asc())
        .all()
    )
    summaries: list[UserOrgMembershipSummary] = []
    for mem, org in rows:
        otype = org.organization_type
        perms = compute_effective_permissions(db, org.id, mem) if mem.status == "ACTIVE" else []
        summaries.append(
            UserOrgMembershipSummary(
                organization_id=org.id,
                org_code=org.org_code,
                organization_name=org.name,
                organization_type_code=otype.code if otype else "other",
                organization_type_name=otype.name if otype else "Organization",
                organization_status=org.status,
                allows_sub_organizations=bool(otype.allows_sub_organizations) if otype else False,
                location_hierarchy=list(
                    org.location_hierarchy_json or (otype.location_hierarchy_json if otype else ["Site", "Facility"])
                ),
                enabled_modules=list(
                    org.enabled_modules_json or (otype.default_modules_json if otype else [])
                ),
                role_code=mem.role_code,
                membership_status=mem.status,
                effective_permissions=perms,
            )
        )
    return summaries


def serialize_profile_with_memberships(db: Session, user: Profile) -> ProfileOut:
    memberships = build_user_memberships(db, user.id)
    return ProfileOut(
        id=user.id,
        supabase_user_id=user.supabase_user_id,
        email=user.email,
        full_name=user.full_name,
        role=user.role,
        platform_role=user.platform_role or ("super_admin" if user.role == "admin" else "user"),
        is_super_admin=user.is_platform_super_admin,
        phone=user.phone,
        organization=user.organization,
        district=user.district,
        state=user.state,
        is_active=user.is_active,
        email_notifications_enabled=user.email_notifications_enabled,
        preferred_unit_system=user.preferred_unit_system,
        last_login_at=user.last_login_at,
        memberships=memberships,
        created_at=user.created_at,
    )


def serialize_organization(db: Session, org: Organization) -> OrganizationOut:
    otype = org.organization_type or db.query(OrganizationType).filter(OrganizationType.id == org.organization_type_id).first()
    return OrganizationOut(
        id=org.id,
        org_code=org.org_code,
        name=org.name,
        organization_type_id=org.organization_type_id,
        organization_type_code=otype.code if otype else "other",
        organization_type_name=otype.name if otype else "Organization",
        allows_sub_organizations=bool(otype.allows_sub_organizations) if otype else False,
        status=org.status,
        email=org.email,
        phone=org.phone,
        address=org.address,
        district=org.district,
        state=org.state,
        postal_code=org.postal_code,
        registration_number=org.registration_number,
        authorized_representative=getattr(org, "authorized_representative", None),
        description=org.description,
        logo_url=org.logo_url,
        custom_fields_json=org.custom_fields_json or {},
        enabled_modules_json=list(org.enabled_modules_json or (otype.default_modules_json if otype else [])),
        location_hierarchy_json=list(org.location_hierarchy_json or (otype.location_hierarchy_json if otype else [])),
        pending_identity_update_json=org.pending_identity_update_json,
        rejection_reason=org.rejection_reason,
        suspension_reason=org.suspension_reason,
        member_count=db.query(OrganizationMember)
        .filter(OrganizationMember.organization_id == org.id, OrganizationMember.status != "REMOVED")
        .count(),
        site_count=db.query(OrganizationSite).filter(OrganizationSite.organization_id == org.id).count(),
        facility_count=db.query(House).filter(House.organization_id == org.id).count(),
        water_source_count=db.query(WaterSource).filter(WaterSource.organization_id == org.id).count(),
        water_test_count=db.query(WaterTest).filter(WaterTest.organization_id == org.id).count(),
        iot_device_count=db.query(IoTDevice).filter(IoTDevice.organization_id == org.id).count(),
        created_at=org.created_at,
        approved_at=org.approved_at,
    )


def serialize_org_type(db: Session, org_type: OrganizationType) -> OrganizationTypeOut:
    fields = (
        db.query(OrganizationTypeField)
        .filter(OrganizationTypeField.organization_type_id == org_type.id)
        .order_by(OrganizationTypeField.display_order.asc())
        .all()
    )
    count = db.query(Organization).filter(Organization.organization_type_id == org_type.id).count()
    return OrganizationTypeOut(
        id=org_type.id,
        code=org_type.code,
        name=org_type.name,
        description=org_type.description,
        icon_name=org_type.icon_name,
        is_active=org_type.is_active,
        is_public=bool(getattr(org_type, "is_public", True)),
        allow_self_join=bool(getattr(org_type, "allow_self_join", True)),
        requires_approval=org_type.requires_approval,
        allows_sub_organizations=org_type.allows_sub_organizations,
        location_hierarchy_json=list(org_type.location_hierarchy_json or []),
        default_modules_json=list(org_type.default_modules_json or []),
        default_roles_json=list(org_type.default_roles_json or []),
        is_system=org_type.is_system,
        fields=[OrganizationTypeFieldOut.model_validate(f) for f in fields],
        organization_count=count,
        created_at=org_type.created_at,
    )

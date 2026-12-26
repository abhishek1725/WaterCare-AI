"""Level 2 Organization Governance APIs: Onboarding, Profile, Members, Roles, Invitations, Enrollments, Support Grants."""

from __future__ import annotations

import hashlib
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import or_
from sqlalchemy.orm import Session, joinedload

from app.core.deps import (
    compute_effective_permissions,
    get_current_user,
    resolve_org_membership,
)
from app.database.session import get_db
from app.models.entities import AuditLog, House, IoTDevice, Profile, WaterTest
from app.models.org_entities import (
    Organization,
    OrganizationEnrollment,
    OrganizationInvitation,
    OrganizationJoinRequest,
    OrganizationLocationAssignment,
    OrganizationMember,
    OrganizationPermission,
    OrganizationRole,
    OrganizationSite,
    OrganizationType,
    SupportAccessGrant,
)
from app.schemas.org_schemas import (
    OrganizationCreateRequest,
    OrganizationEnrollmentCreateRequest,
    OrganizationEnrollmentOut,
    OrganizationEnrollmentRespondRequest,
    OrganizationInvitationAcceptRequest,
    OrganizationInvitationCreateRequest,
    OrganizationInvitationOut,
    OrganizationJoinRequestCreate,
    OrganizationJoinRequestOut,
    OrganizationJoinRequestRespond,
    OrganizationLocationAssignmentCreateRequest,
    OrganizationLocationAssignmentOut,
    OrganizationMemberOut,
    OrganizationMemberUpdateRequest,
    OrganizationOut,
    OrganizationPermissionOut,
    OrganizationPublicSearchOut,
    OrganizationRoleOut,
    OrganizationRoleUpsertRequest,
    OrganizationTypeOut,
    OrganizationUpdateProfileRequest,
    PublicOrganizationTypeOut,
    SupportAccessGrantCreateRequest,
    SupportAccessGrantOut,
)
from app.services.audit_service import record_audit_log
from app.services.notification_service import create_notification
from app.services.org_service import generate_code, serialize_org_type, serialize_organization

router = APIRouter(tags=["Organizations & Governance"])


def _as_utc(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def _hash_token(raw: str) -> str:
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


# --- Public / Authenticated Catalog & Onboarding ------------------------------

@router.get("/api/organization-types", response_model=list[PublicOrganizationTypeOut])
def list_active_organization_types(db: Session = Depends(get_db)):
    """Safe minimal public catalog returning ONLY active and publicly selectable organization types."""
    rows = (
        db.query(OrganizationType)
        .filter(OrganizationType.is_active.is_(True), OrganizationType.is_public.is_(True))
        .order_by(OrganizationType.name.asc())
        .all()
    )
    return [PublicOrganizationTypeOut.model_validate(r) for r in rows]


@router.get("/api/orgs/registration-types", response_model=list[OrganizationTypeOut])
def list_registration_organization_types(
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Authenticated onboarding catalog with dynamic registration fields and hierarchy labels."""
    q = db.query(OrganizationType).filter(OrganizationType.is_active.is_(True))
    if not current_user.is_platform_super_admin:
        q = q.filter(OrganizationType.is_public.is_(True))
    rows = q.order_by(OrganizationType.name.asc()).all()
    return [serialize_org_type(db, r) for r in rows]


@router.get("/api/orgs/mine", response_model=list[OrganizationOut])
def list_my_organizations(
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    member_org_ids = {
        row[0]
        for row in db.query(OrganizationMember.organization_id)
        .filter(OrganizationMember.user_id == current_user.id, OrganizationMember.status != "REMOVED")
        .all()
    }
    created_org_ids = {
        row[0]
        for row in db.query(Organization.id)
        .filter(Organization.created_by == current_user.id)
        .all()
    }
    all_ids = list(member_org_ids | created_org_ids)
    if not all_ids:
        return []
    orgs = (
        db.query(Organization)
        .options(joinedload(Organization.organization_type))
        .filter(Organization.id.in_(all_ids))
        .order_by(Organization.created_at.desc())
        .all()
    )
    return [serialize_organization(db, o) for o in orgs]


@router.post("/api/orgs/register", response_model=OrganizationOut, status_code=status.HTTP_201_CREATED)
def register_organization(
    payload: OrganizationCreateRequest,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    org_type_q = db.query(OrganizationType).filter(
        OrganizationType.id == payload.organization_type_id,
        OrganizationType.is_active.is_(True),
    )
    if not current_user.is_platform_super_admin:
        org_type_q = org_type_q.filter(OrganizationType.is_public.is_(True))
    org_type = org_type_q.first()
    if not org_type:
        raise HTTPException(
            status_code=404,
            detail="Selected organization type is inactive, private, or unavailable for public registration.",
        )

    # Validate required dynamic fields configured by Super Admin
    custom_values = dict(payload.custom_fields_json or {})
    for fld in org_type.fields:
        val = custom_values.get(fld.field_key)
        if fld.is_required and (val is None or str(val).strip() == ""):
            raise HTTPException(status_code=422, detail=f"Required organization field missing: {fld.label}.")

    initial_status = "PENDING_APPROVAL" if org_type.requires_approval else "ACTIVE"
    now = datetime.now(timezone.utc)
    org = Organization(
        org_code=generate_code("WC-ORG"),
        name=payload.name.strip(),
        organization_type_id=org_type.id,
        status=initial_status,
        email=str(payload.email or current_user.email).lower(),
        phone=payload.phone,
        address=payload.address.strip(),
        district=payload.district.strip(),
        state=payload.state.strip(),
        postal_code=payload.postal_code.strip(),
        registration_number=payload.registration_number.strip() if payload.registration_number else None,
        authorized_representative=payload.authorized_representative.strip() if payload.authorized_representative else None,
        description=payload.description.strip(),
        custom_fields_json=custom_values,
        enabled_modules_json=list(org_type.default_modules_json or []),
        location_hierarchy_json=list(org_type.location_hierarchy_json or ["Site", "Facility"]),
        approved_at=now if initial_status == "ACTIVE" else None,
        created_by=current_user.id,
    )
    db.add(org)
    db.flush()

    default_site_label = (org.location_hierarchy_json[0] if org.location_hierarchy_json else "Site")
    db.add(
        OrganizationSite(
            organization_id=org.id,
            site_code=generate_code("WC-SITE"),
            name="Main Campus / Primary Site" if org_type.code != "household" else "Primary Property",
            site_type=default_site_label,
            address=org.address,
            district=org.district,
            state=org.state,
            postal_code=org.postal_code,
            description=f"Initial {default_site_label.lower()} created on registration",
        )
    )

    db.add(
        OrganizationMember(
            organization_id=org.id,
            user_id=current_user.id,
            role_code="org_admin",
            status="ACTIVE",
            invited_by=current_user.id,
            joined_at=now,
        )
    )

    record_audit_log(
        db,
        actor_user_id=current_user.id,
        actor_role="org_admin",
        action="ORGANIZATION_REGISTERED",
        entity_type="organization",
        entity_id=str(org.id),
        organization_id=org.id,
        details={"org_code": org.org_code, "type_code": org_type.code, "status": initial_status},
    )

    # Notify platform super admins when approval is required
    if initial_status == "PENDING_APPROVAL":
        super_admins = (
            db.query(Profile)
            .filter(or_(Profile.platform_role == "super_admin", Profile.role == "admin"))
            .all()
        )
        for sa in super_admins:
            create_notification(
                db,
                user_id=sa.id,
                organization_id=org.id,
                notification_type="ORG_APPROVAL_REQUIRED",
                severity="info",
                category="PLATFORM",
                link_path="/super-admin/organizations",
                title=f"Approval needed: {org.name}",
                message=f"New {org_type.name} ({org.org_code}) submitted for Super Admin review.",
            )

    db.commit()
    db.refresh(org)
    return serialize_organization(db, org)


# --- Invitations Acceptance (for Invited User) --------------------------------

@router.get("/api/invitations/pending", response_model=list[OrganizationInvitationOut])
def list_my_pending_invitations(
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    now = datetime.now(timezone.utc)
    invs = (
        db.query(OrganizationInvitation)
        .filter(
            OrganizationInvitation.invited_email == current_user.email.lower(),
            OrganizationInvitation.status == "PENDING",
        )
        .order_by(OrganizationInvitation.created_at.desc())
        .all()
    )
    out: list[OrganizationInvitationOut] = []
    for inv in invs:
        if _as_utc(inv.expires_at) <= now:
            inv.status = "EXPIRED"
            continue
        org = (
            db.query(Organization)
            .options(joinedload(Organization.organization_type))
            .filter(Organization.id == inv.organization_id)
            .first()
        )
        out.append(
            OrganizationInvitationOut(
                id=inv.id,
                organization_id=inv.organization_id,
                organization_name=org.name if org else None,
                organization_type_name=org.organization_type.name if org and org.organization_type else None,
                invited_email=inv.invited_email,
                role_code=inv.role_code,
                status=inv.status,
                expires_at=inv.expires_at,
                created_at=inv.created_at,
            )
        )
    db.commit()
    return out


@router.post("/api/invitations/accept")
def accept_organization_invitation(
    payload: OrganizationInvitationAcceptRequest,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not payload.invitation_id and not payload.token:
        raise HTTPException(status_code=422, detail="Either invitation_id or token is required.")

    inv = None
    if payload.token:
        inv = (
            db.query(OrganizationInvitation)
            .filter(OrganizationInvitation.token_hash == _hash_token(payload.token.strip()))
            .first()
        )
    elif payload.invitation_id:
        inv = (
            db.query(OrganizationInvitation)
            .filter(OrganizationInvitation.id == payload.invitation_id)
            .first()
        )

    if not inv:
        raise HTTPException(status_code=404, detail="Invitation not found.")
    if inv.status != "PENDING":
        raise HTTPException(status_code=400, detail=f"Invitation is {inv.status.lower()}.")
    if _as_utc(inv.expires_at) <= datetime.now(timezone.utc):
        inv.status = "EXPIRED"
        db.commit()
        raise HTTPException(status_code=400, detail="Invitation has expired.")
    if inv.invited_email.lower() != current_user.email.lower():
        raise HTTPException(
            status_code=403,
            detail="This invitation was issued for a different email address.",
        )

    org = db.query(Organization).filter(Organization.id == inv.organization_id).first()
    if not org or org.status != "ACTIVE":
        raise HTTPException(status_code=400, detail="Target organization is not currently active.")

    now = datetime.now(timezone.utc)
    existing = (
        db.query(OrganizationMember)
        .filter(
            OrganizationMember.organization_id == org.id,
            OrganizationMember.user_id == current_user.id,
        )
        .first()
    )
    if existing:
        existing.role_code = inv.role_code
        existing.status = "ACTIVE"
        existing.joined_at = now
    else:
        db.add(
            OrganizationMember(
                organization_id=org.id,
                user_id=current_user.id,
                role_code=inv.role_code,
                status="ACTIVE",
                invited_by=inv.invited_by,
                joined_at=now,
            )
        )

    inv.status = "ACCEPTED"
    inv.accepted_by = current_user.id
    inv.accepted_at = now

    record_audit_log(
        db,
        actor_user_id=current_user.id,
        actor_role=inv.role_code,
        action="INVITATION_ACCEPTED",
        entity_type="organization_member",
        entity_id=str(org.id),
        organization_id=org.id,
        details={"role_code": inv.role_code, "invitation_id": str(inv.id)},
    )
    db.commit()
    return {"message": f"Joined {org.name} as {inv.role_code}.", "organization_id": str(org.id)}


# --- Organization Profile Management ------------------------------------------

@router.get("/api/orgs/{org_id}/profile", response_model=OrganizationOut)
def get_organization_profile(
    org_id: uuid.UUID,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    org, _, _, _ = resolve_org_membership(org_id, current_user, db, allow_pending_read=True, allow_support_grant=True)
    return serialize_organization(db, org)


@router.put("/api/orgs/{org_id}/profile", response_model=OrganizationOut)
def update_organization_profile(
    org_id: uuid.UUID,
    payload: OrganizationUpdateProfileRequest,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    org, _, _, grant = resolve_org_membership(
        org_id,
        current_user,
        db,
        require_permission="manage_org_profile",
        allow_support_grant=True,
        require_write_grant=True,
    )

    pending_identity: dict[str, str] = dict(org.pending_identity_update_json or {})
    if payload.name is not None and payload.name.strip() != org.name:
        if org.organization_type and org.organization_type.requires_approval:
            pending_identity["name"] = payload.name.strip()
        else:
            org.name = payload.name.strip()
    if payload.registration_number is not None and payload.registration_number.strip() != (org.registration_number or ""):
        if org.organization_type and org.organization_type.requires_approval:
            pending_identity["registration_number"] = payload.registration_number.strip()
        else:
            org.registration_number = payload.registration_number.strip()

    if pending_identity:
        org.pending_identity_update_json = pending_identity

    for field in ("email", "phone", "address", "district", "state", "postal_code", "authorized_representative", "description", "logo_url"):
        val = getattr(payload, field)
        if val is not None:
            setattr(org, field, val.strip() if isinstance(val, str) else val)

    if payload.custom_fields_json is not None:
        org.custom_fields_json = payload.custom_fields_json

    record_audit_log(
        db,
        actor_user_id=current_user.id,
        actor_role="support_grant" if grant else "org_admin",
        action="ORG_PROFILE_UPDATED",
        entity_type="organization",
        entity_id=str(org.id),
        organization_id=org.id,
        details={"queued_identity_approval": bool(pending_identity)},
    )
    db.commit()
    db.refresh(org)
    return serialize_organization(db, org)


# --- Members, Invitations, Roles & Permissions --------------------------------

@router.get("/api/orgs/{org_id}/permissions", response_model=list[OrganizationPermissionOut])
def list_assignable_permissions(
    org_id: uuid.UUID,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    resolve_org_membership(org_id, current_user, db, allow_support_grant=True)
    return (
        db.query(OrganizationPermission)
        .filter(OrganizationPermission.is_assignable_by_org_admin.is_(True))
        .order_by(OrganizationPermission.category.asc(), OrganizationPermission.name.asc())
        .all()
    )


@router.get("/api/orgs/{org_id}/roles", response_model=list[OrganizationRoleOut])
def list_organization_roles(
    org_id: uuid.UUID,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    resolve_org_membership(org_id, current_user, db, allow_support_grant=True)
    org_roles = (
        db.query(OrganizationRole)
        .filter(or_(OrganizationRole.organization_id == org_id, OrganizationRole.organization_id.is_(None)))
        .order_by(OrganizationRole.is_system.desc(), OrganizationRole.role_code.asc())
        .all()
    )
    # Override global templates with org-specific roles if matching role_code exists
    by_code: dict[str, OrganizationRole] = {}
    for r in org_roles:
        if r.role_code not in by_code or r.organization_id == org_id:
            by_code[r.role_code] = r
    return list(by_code.values())


@router.post("/api/orgs/{org_id}/roles", response_model=OrganizationRoleOut, status_code=status.HTTP_201_CREATED)
def upsert_organization_role(
    org_id: uuid.UUID,
    payload: OrganizationRoleUpsertRequest,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    org, _, _, _ = resolve_org_membership(org_id, current_user, db, require_permission="manage_roles")
    code = payload.role_code.strip().lower()
    if code in ("super_admin", "platform_super_admin", "admin"):
        raise HTTPException(status_code=403, detail="Platform administrative roles cannot be created inside an organization.")

    assignable = {
        r[0]
        for r in db.query(OrganizationPermission.permission_key)
        .filter(OrganizationPermission.is_assignable_by_org_admin.is_(True))
        .all()
    }
    disallowed = [p for p in payload.permissions_json if p not in assignable]
    if disallowed:
        raise HTTPException(
            status_code=403,
            detail=f"Permissions outside organization admin bounds cannot be granted: {', '.join(disallowed)}.",
        )

    role_obj = (
        db.query(OrganizationRole)
        .filter(OrganizationRole.organization_id == org.id, OrganizationRole.role_code == code)
        .first()
    )
    if role_obj:
        role_obj.name = payload.name.strip()
        role_obj.description = payload.description.strip()
        role_obj.permissions_json = list(dict.fromkeys(payload.permissions_json))
    else:
        role_obj = OrganizationRole(
            organization_id=org.id,
            role_code=code,
            name=payload.name.strip(),
            description=payload.description.strip(),
            permissions_json=list(dict.fromkeys(payload.permissions_json)),
            is_system=False,
        )
        db.add(role_obj)

    record_audit_log(
        db,
        actor_user_id=current_user.id,
        actor_role="org_admin",
        action="ORG_ROLE_CONFIGURED",
        entity_type="organization_role",
        entity_id=code,
        organization_id=org.id,
        details={"permissions": payload.permissions_json},
    )
    db.commit()
    db.refresh(role_obj)
    return role_obj


@router.get("/api/orgs/{org_id}/members", response_model=list[OrganizationMemberOut])
def list_organization_members(
    org_id: uuid.UUID,
    search: Optional[str] = Query(default=None),
    role_code: Optional[str] = Query(default=None),
    member_status: Optional[str] = Query(default=None, alias="status"),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    resolve_org_membership(org_id, current_user, db, allow_support_grant=True)
    q = (
        db.query(OrganizationMember, Profile)
        .join(Profile, Profile.id == OrganizationMember.user_id)
        .filter(OrganizationMember.organization_id == org_id, OrganizationMember.status != "REMOVED")
    )
    if role_code:
        q = q.filter(OrganizationMember.role_code == role_code)
    if member_status:
        q = q.filter(OrganizationMember.status == member_status)
    if search:
        term = f"%{search.strip()}%"
        q = q.filter(or_(Profile.full_name.ilike(term), Profile.email.ilike(term)))

    rows = q.order_by(OrganizationMember.joined_at.asc()).all()
    return [
        OrganizationMemberOut(
            id=mem.id,
            organization_id=mem.organization_id,
            user_id=mem.user_id,
            user_email=prof.email,
            user_name=prof.full_name,
            role_code=mem.role_code,
            status=mem.status,
            effective_permissions=compute_effective_permissions(db, org_id, mem),
            permissions_override_json=mem.permissions_override_json or {},
            joined_at=mem.joined_at,
        )
        for mem, prof in rows
    ]


@router.patch("/api/orgs/{org_id}/members/{member_id}", response_model=OrganizationMemberOut)
def update_organization_member(
    org_id: uuid.UUID,
    member_id: uuid.UUID,
    payload: OrganizationMemberUpdateRequest,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    org, _, _, _ = resolve_org_membership(org_id, current_user, db, require_permission="manage_members")
    mem = (
        db.query(OrganizationMember)
        .filter(OrganizationMember.id == member_id, OrganizationMember.organization_id == org.id)
        .first()
    )
    if not mem:
        raise HTTPException(status_code=404, detail="Organization member not found.")

    if payload.role_code:
        code = payload.role_code.strip().lower()
        if code in ("super_admin", "platform_super_admin", "admin"):
            raise HTTPException(status_code=403, detail="Cannot assign platform super admin role inside an organization.")
        valid_role = (
            db.query(OrganizationRole)
            .filter(
                OrganizationRole.role_code == code,
                or_(OrganizationRole.organization_id == org.id, OrganizationRole.organization_id.is_(None)),
            )
            .first()
        )
        if not valid_role:
            raise HTTPException(status_code=404, detail="Target organization role not found.")
        mem.role_code = code

    if payload.status is not None:
        if mem.user_id == current_user.id and payload.status in ("SUSPENDED", "REMOVED"):
            raise HTTPException(status_code=400, detail="You cannot suspend or remove your own organization admin membership.")
        mem.status = payload.status

    if payload.permissions_override_json is not None:
        assignable = {
            r[0]
            for r in db.query(OrganizationPermission.permission_key)
            .filter(OrganizationPermission.is_assignable_by_org_admin.is_(True))
            .all()
        }
        grants = payload.permissions_override_json.get("grant", [])
        if any(g not in assignable for g in grants):
            raise HTTPException(status_code=403, detail="Override includes non-assignable platform permissions.")
        mem.permissions_override_json = payload.permissions_override_json

    prof = db.query(Profile).filter(Profile.id == mem.user_id).first()
    record_audit_log(
        db,
        actor_user_id=current_user.id,
        actor_role="org_admin",
        action="ORG_MEMBER_UPDATED",
        entity_type="organization_member",
        entity_id=str(mem.id),
        organization_id=org.id,
        details={"role_code": mem.role_code, "status": mem.status},
    )
    db.commit()
    db.refresh(mem)
    return OrganizationMemberOut(
        id=mem.id,
        organization_id=mem.organization_id,
        user_id=mem.user_id,
        user_email=prof.email if prof else "",
        user_name=prof.full_name if prof else "",
        role_code=mem.role_code,
        status=mem.status,
        effective_permissions=compute_effective_permissions(db, org.id, mem),
        permissions_override_json=mem.permissions_override_json or {},
        joined_at=mem.joined_at,
    )


@router.delete("/api/orgs/{org_id}/members/{member_id}")
def remove_organization_member(
    org_id: uuid.UUID,
    member_id: uuid.UUID,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    org, _, _, _ = resolve_org_membership(org_id, current_user, db, require_permission="manage_members")
    mem = (
        db.query(OrganizationMember)
        .filter(OrganizationMember.id == member_id, OrganizationMember.organization_id == org.id)
        .first()
    )
    if not mem:
        raise HTTPException(status_code=404, detail="Organization member not found.")
    if mem.user_id == current_user.id:
        raise HTTPException(status_code=400, detail="Cannot remove your own active admin membership.")

    # Mark REMOVED rather than deleting global user profile or other org memberships
    mem.status = "REMOVED"
    record_audit_log(
        db,
        actor_user_id=current_user.id,
        actor_role="org_admin",
        action="ORG_MEMBER_REMOVED",
        entity_type="organization_member",
        entity_id=str(mem.id),
        organization_id=org.id,
        details={"removed_user_id": str(mem.user_id)},
    )
    db.commit()
    return {"message": "Member removed from organization without affecting their global account."}


@router.get("/api/orgs/{org_id}/invitations", response_model=list[OrganizationInvitationOut])
def list_organization_invitations(
    org_id: uuid.UUID,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    org, _, _, _ = resolve_org_membership(org_id, current_user, db, require_permission="manage_members")
    rows = (
        db.query(OrganizationInvitation)
        .filter(OrganizationInvitation.organization_id == org.id)
        .order_by(OrganizationInvitation.created_at.desc())
        .all()
    )
    return [
        OrganizationInvitationOut(
            id=inv.id,
            organization_id=inv.organization_id,
            organization_name=org.name,
            invited_email=inv.invited_email,
            role_code=inv.role_code,
            status=inv.status,
            expires_at=inv.expires_at,
            created_at=inv.created_at,
        )
        for inv in rows
    ]


@router.post("/api/orgs/{org_id}/invitations", response_model=OrganizationInvitationOut, status_code=status.HTTP_201_CREATED)
def create_organization_invitation(
    org_id: uuid.UUID,
    payload: OrganizationInvitationCreateRequest,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    org, _, _, _ = resolve_org_membership(org_id, current_user, db, require_permission="manage_members")
    role_code = payload.role_code.strip().lower()
    if role_code in ("super_admin", "platform_super_admin", "admin"):
        raise HTTPException(status_code=403, detail="Cannot invite users with platform super admin privileges.")

    valid_role = (
        db.query(OrganizationRole)
        .filter(
            OrganizationRole.role_code == role_code,
            or_(OrganizationRole.organization_id == org.id, OrganizationRole.organization_id.is_(None)),
        )
        .first()
    )
    if not valid_role:
        raise HTTPException(status_code=404, detail="Role code not found for this organization.")

    email_norm = payload.invited_email.strip().lower()
    raw_token = f"wcinv_{secrets.token_urlsafe(24)}"
    inv = OrganizationInvitation(
        organization_id=org.id,
        invited_email=email_norm,
        role_code=role_code,
        token_hash=_hash_token(raw_token),
        status="PENDING",
        invited_by=current_user.id,
        expires_at=datetime.now(timezone.utc) + timedelta(days=payload.expires_in_days),
    )
    db.add(inv)
    db.flush()

    existing_user = db.query(Profile).filter(Profile.email == email_norm).first()
    if existing_user:
        create_notification(
            db,
            user_id=existing_user.id,
            organization_id=org.id,
            notification_type="ORG_INVITATION_RECEIVED",
            severity="info",
            category="ORGANIZATION",
            link_path="/onboarding",
            title=f"Invitation to join {org.name}",
            message=f"You have been invited as {role_code}. Open Onboarding to accept.",
        )

    record_audit_log(
        db,
        actor_user_id=current_user.id,
        actor_role="org_admin",
        action="ORG_INVITATION_CREATED",
        entity_type="organization_invitation",
        entity_id=str(inv.id),
        organization_id=org.id,
        details={"invited_email": email_norm, "role_code": role_code},
    )
    db.commit()
    db.refresh(inv)
    return OrganizationInvitationOut(
        id=inv.id,
        organization_id=inv.organization_id,
        organization_name=org.name,
        invited_email=inv.invited_email,
        role_code=inv.role_code,
        status=inv.status,
        expires_at=inv.expires_at,
        created_at=inv.created_at,
        dev_invitation_token=raw_token,
    )


@router.post("/api/orgs/{org_id}/invitations/{inv_id}/cancel")
def cancel_organization_invitation(
    org_id: uuid.UUID,
    inv_id: uuid.UUID,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    org, _, _, _ = resolve_org_membership(org_id, current_user, db, require_permission="manage_members")
    inv = (
        db.query(OrganizationInvitation)
        .filter(OrganizationInvitation.id == inv_id, OrganizationInvitation.organization_id == org.id)
        .first()
    )
    if not inv:
        raise HTTPException(status_code=404, detail="Invitation not found.")
    inv.status = "CANCELLED"
    db.commit()
    return {"message": "Invitation cancelled."}


@router.post("/api/orgs/{org_id}/invitations/{inv_id}/resend", response_model=OrganizationInvitationOut)
def resend_organization_invitation(
    org_id: uuid.UUID,
    inv_id: uuid.UUID,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    org, _, _, _ = resolve_org_membership(org_id, current_user, db, require_permission="manage_members")
    inv = (
        db.query(OrganizationInvitation)
        .filter(OrganizationInvitation.id == inv_id, OrganizationInvitation.organization_id == org.id)
        .first()
    )
    if not inv:
        raise HTTPException(status_code=404, detail="Invitation not found.")
    raw_token = f"wcinv_{secrets.token_urlsafe(24)}"
    inv.token_hash = _hash_token(raw_token)
    inv.status = "PENDING"
    inv.expires_at = datetime.now(timezone.utc) + timedelta(days=7)
    db.commit()
    db.refresh(inv)
    return OrganizationInvitationOut(
        id=inv.id,
        organization_id=inv.organization_id,
        organization_name=org.name,
        invited_email=inv.invited_email,
        role_code=inv.role_code,
        status=inv.status,
        expires_at=inv.expires_at,
        created_at=inv.created_at,
        dev_invitation_token=raw_token,
    )


# --- Panchayat / Parent Organization Enrollment & Data Sharing Consent --------

@router.get("/api/orgs/{org_id}/enrollments", response_model=list[OrganizationEnrollmentOut])
def list_organization_enrollments(
    org_id: uuid.UUID,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    resolve_org_membership(org_id, current_user, db, allow_support_grant=True)
    rows = (
        db.query(OrganizationEnrollment)
        .filter(
            or_(
                OrganizationEnrollment.parent_organization_id == org_id,
                OrganizationEnrollment.child_organization_id == org_id,
            )
        )
        .order_by(OrganizationEnrollment.created_at.desc())
        .all()
    )
    orgs_by_id = {
        o.id: o
        for o in db.query(Organization).options(joinedload(Organization.organization_type)).all()
    }
    sites_by_id = {s.id: s for s in db.query(OrganizationSite).all()}
    out: list[OrganizationEnrollmentOut] = []
    for e in rows:
        parent = orgs_by_id.get(e.parent_organization_id)
        child = orgs_by_id.get(e.child_organization_id)
        ward = sites_by_id.get(e.ward_site_id) if e.ward_site_id else None
        out.append(
            OrganizationEnrollmentOut(
                id=e.id,
                parent_organization_id=e.parent_organization_id,
                parent_org_name=parent.name if parent else None,
                child_organization_id=e.child_organization_id,
                child_org_name=child.name if child else None,
                child_org_code=child.org_code if child else None,
                child_org_type_name=child.organization_type.name if child and child.organization_type else None,
                ward_site_id=e.ward_site_id,
                ward_name=ward.name if ward else None,
                status=e.status,
                consent_scope=e.consent_scope,
                share_water_tests=e.share_water_tests,
                share_reports=e.share_reports,
                notes=e.notes,
                created_at=e.created_at,
                approved_at=e.approved_at,
            )
        )
    return out


@router.post("/api/orgs/{org_id}/enrollments", response_model=OrganizationEnrollmentOut, status_code=status.HTTP_201_CREATED)
def create_organization_enrollment(
    org_id: uuid.UUID,
    payload: OrganizationEnrollmentCreateRequest,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Invite/enroll a participating organization into a Panchayat/Municipal parent org (starts PENDING)."""
    parent_org, _, _, _ = resolve_org_membership(org_id, current_user, db, require_permission="manage_enrollments")
    if not parent_org.organization_type or not parent_org.organization_type.allows_sub_organizations:
        raise HTTPException(
            status_code=403,
            detail="Only Panchayat, Municipality, Corporation, or multi-org bodies can enroll participating organizations.",
        )

    child = None
    if payload.child_organization_id:
        child = db.query(Organization).options(joinedload(Organization.organization_type)).filter(Organization.id == payload.child_organization_id).first()
    elif payload.child_org_code:
        child = db.query(Organization).options(joinedload(Organization.organization_type)).filter(Organization.org_code == payload.child_org_code.strip().upper()).first()
    if not child:
        raise HTTPException(status_code=404, detail="Target participating organization not found.")
    if child.id == parent_org.id:
        raise HTTPException(status_code=400, detail="An organization cannot enroll itself.")

    existing = (
        db.query(OrganizationEnrollment)
        .filter(
            OrganizationEnrollment.parent_organization_id == parent_org.id,
            OrganizationEnrollment.child_organization_id == child.id,
        )
        .first()
    )
    if existing and existing.status in ("PENDING", "APPROVED"):
        raise HTTPException(status_code=409, detail="Enrollment already exists for this organization pair.")

    enr = existing or OrganizationEnrollment(
        parent_organization_id=parent_org.id,
        child_organization_id=child.id,
    )
    enr.ward_site_id = payload.ward_site_id
    enr.status = "PENDING"
    enr.consent_scope = payload.consent_scope
    enr.share_water_tests = payload.consent_scope == "FULL_SHARED_TESTS"
    enr.share_reports = payload.consent_scope == "FULL_SHARED_TESTS"
    enr.requested_by = current_user.id
    enr.notes = payload.notes.strip()
    if not existing:
        db.add(enr)
    db.flush()

    child_admins = (
        db.query(OrganizationMember)
        .filter(OrganizationMember.organization_id == child.id, OrganizationMember.role_code == "org_admin", OrganizationMember.status == "ACTIVE")
        .all()
    )
    for ca in child_admins:
        create_notification(
            db,
            user_id=ca.user_id,
            organization_id=child.id,
            notification_type="ORG_ENROLLMENT_REQUEST",
            severity="info",
            category="ORGANIZATION",
            link_path="/org/enrollments",
            title=f"Enrollment request from {parent_org.name}",
            message=f"{parent_org.name} requested enrollment ({enr.consent_scope}). Review and approve data sharing consent.",
        )

    record_audit_log(
        db,
        actor_user_id=current_user.id,
        actor_role="org_admin",
        action="ORG_ENROLLMENT_REQUESTED",
        entity_type="organization_enrollment",
        entity_id=str(enr.id),
        organization_id=parent_org.id,
        details={"child_org_id": str(child.id), "consent_scope": enr.consent_scope},
    )
    db.commit()
    db.refresh(enr)
    return OrganizationEnrollmentOut(
        id=enr.id,
        parent_organization_id=enr.parent_organization_id,
        parent_org_name=parent_org.name,
        child_organization_id=enr.child_organization_id,
        child_org_name=child.name,
        child_org_code=child.org_code,
        child_org_type_name=child.organization_type.name if child.organization_type else None,
        ward_site_id=enr.ward_site_id,
        status=enr.status,
        consent_scope=enr.consent_scope,
        share_water_tests=enr.share_water_tests,
        share_reports=enr.share_reports,
        notes=enr.notes,
        created_at=enr.created_at,
        approved_at=enr.approved_at,
    )


@router.post("/api/orgs/{org_id}/enrollments/{enrollment_id}/respond", response_model=OrganizationEnrollmentOut)
def respond_organization_enrollment(
    org_id: uuid.UUID,
    enrollment_id: uuid.UUID,
    payload: OrganizationEnrollmentRespondRequest,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Child organization admin approves/rejects/revokes data sharing consent (or parent revokes)."""
    resolve_org_membership(org_id, current_user, db, require_permission="manage_enrollments")
    enr = db.query(OrganizationEnrollment).filter(OrganizationEnrollment.id == enrollment_id).first()
    if not enr or org_id not in (enr.parent_organization_id, enr.child_organization_id):
        raise HTTPException(status_code=404, detail="Enrollment record not found for this organization.")

    # Only the participating child organization can approve or grant sharing consent!
    if payload.status == "APPROVED" and org_id != enr.child_organization_id:
        raise HTTPException(
            status_code=403,
            detail="Only the participating household or institution may approve enrollment and consent scope.",
        )

    enr.status = payload.status
    if payload.consent_scope is not None:
        enr.consent_scope = payload.consent_scope
    if payload.share_water_tests is not None:
        enr.share_water_tests = payload.share_water_tests
    elif enr.consent_scope != "FULL_SHARED_TESTS":
        enr.share_water_tests = False
    if payload.share_reports is not None:
        enr.share_reports = payload.share_reports
    elif enr.consent_scope != "FULL_SHARED_TESTS":
        enr.share_reports = False
    if payload.notes is not None:
        enr.notes = payload.notes.strip()
    if payload.status == "APPROVED":
        enr.approved_by = current_user.id
        enr.approved_at = datetime.now(timezone.utc)

    record_audit_log(
        db,
        actor_user_id=current_user.id,
        actor_role="org_admin",
        action=f"ORG_ENROLLMENT_{payload.status}",
        entity_type="organization_enrollment",
        entity_id=str(enr.id),
        organization_id=org_id,
        details={"consent_scope": enr.consent_scope, "share_water_tests": enr.share_water_tests},
    )
    db.commit()
    db.refresh(enr)
    parent = db.query(Organization).filter(Organization.id == enr.parent_organization_id).first()
    child = db.query(Organization).options(joinedload(Organization.organization_type)).filter(Organization.id == enr.child_organization_id).first()
    return OrganizationEnrollmentOut(
        id=enr.id,
        parent_organization_id=enr.parent_organization_id,
        parent_org_name=parent.name if parent else None,
        child_organization_id=enr.child_organization_id,
        child_org_name=child.name if child else None,
        child_org_code=child.org_code if child else None,
        child_org_type_name=child.organization_type.name if child and child.organization_type else None,
        ward_site_id=enr.ward_site_id,
        status=enr.status,
        consent_scope=enr.consent_scope,
        share_water_tests=enr.share_water_tests,
        share_reports=enr.share_reports,
        notes=enr.notes,
        created_at=enr.created_at,
        approved_at=enr.approved_at,
    )


@router.get("/api/orgs/{org_id}/enrolled-overview")
def get_panchayat_enrolled_overview(
    org_id: uuid.UUID,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Return ward-level participating organizations honoring strict consent scope rules."""
    resolve_org_membership(org_id, current_user, db, require_permission="view_org_dashboard", allow_support_grant=True)
    approved = (
        db.query(OrganizationEnrollment)
        .filter(
            OrganizationEnrollment.parent_organization_id == org_id,
            OrganizationEnrollment.status == "APPROVED",
        )
        .all()
    )
    items = []
    for enr in approved:
        child = (
            db.query(Organization)
            .options(joinedload(Organization.organization_type))
            .filter(Organization.id == enr.child_organization_id)
            .first()
        )
        if not child:
            continue
        test_q = db.query(WaterTest).filter(WaterTest.organization_id == child.id)
        total_tests = test_q.count()
        outside_tests = test_q.filter(WaterTest.overall_screening_result == "Outside reference limits").count()
        attention_tests = test_q.filter(WaterTest.overall_screening_result == "Requires attention").count()

        entry = {
            "enrollment_id": str(enr.id),
            "child_organization_id": str(child.id),
            "child_org_code": child.org_code,
            "child_org_name": child.name,
            "organization_type": child.organization_type.name if child.organization_type else "Organization",
            "ward_site_id": str(enr.ward_site_id) if enr.ward_site_id else None,
            "consent_scope": enr.consent_scope,
            "total_tests": total_tests,
            "attention_count": attention_tests,
            "outside_limits_count": outside_tests,
            "latest_screening_result": None,
        }
        if enr.consent_scope in ("SUMMARY_AND_ALERTS", "FULL_SHARED_TESTS"):
            latest = test_q.order_by(WaterTest.tested_at.desc()).first()
            entry["latest_screening_result"] = latest.overall_screening_result if latest else None
        items.append(entry)

    return {"parent_organization_id": str(org_id), "enrolled_organizations": items}


# --- Join Existing Organization & Location Assignments ------------------------

@router.get("/api/orgs/search", response_model=list[OrganizationPublicSearchOut])
def search_joinable_organizations(
    q: str = Query(default="", max_length=120),
    org_type_code: Optional[str] = Query(default=None, max_length=60),
    current_user: Profile = Depends(get_current_user),  # noqa: ARG001
    db: Session = Depends(get_db),
):
    """Search active organizations whose organization type allows user self-join requests."""
    query = (
        db.query(Organization)
        .join(OrganizationType, OrganizationType.id == Organization.organization_type_id)
        .options(joinedload(Organization.organization_type))
        .filter(
            Organization.status == "ACTIVE",
            OrganizationType.is_active.is_(True),
            OrganizationType.allow_self_join.is_(True),
        )
    )
    if org_type_code and org_type_code.strip():
        query = query.filter(OrganizationType.code == org_type_code.strip().lower())
    term = q.strip()
    if term:
        like_term = f"%{term}%"
        query = query.filter(
            or_(
                Organization.name.ilike(like_term),
                Organization.org_code.ilike(like_term),
                Organization.district.ilike(like_term),
            )
        )
    rows = query.order_by(Organization.name.asc()).limit(30).all()
    return [
        OrganizationPublicSearchOut(
            id=o.id,
            org_code=o.org_code,
            name=o.name,
            organization_type_id=o.organization_type_id,
            organization_type_code=o.organization_type.code if o.organization_type else "other",
            organization_type_name=o.organization_type.name if o.organization_type else "Organization",
            district=o.district,
            state=o.state,
            allow_self_join=bool(getattr(o.organization_type, "allow_self_join", True))
            if o.organization_type
            else True,
        )
        for o in rows
    ]


def _serialize_join_request(db: Session, req: OrganizationJoinRequest) -> OrganizationJoinRequestOut:
    org = (
        db.query(Organization)
        .options(joinedload(Organization.organization_type))
        .filter(Organization.id == req.organization_id)
        .first()
    )
    usr = db.query(Profile).filter(Profile.id == req.user_id).first()
    return OrganizationJoinRequestOut(
        id=req.id,
        organization_id=req.organization_id,
        org_code=org.org_code if org else None,
        organization_name=org.name if org else None,
        organization_type_name=org.organization_type.name if org and org.organization_type else None,
        user_id=req.user_id,
        user_email=usr.email if usr else None,
        user_name=usr.full_name if usr else None,
        requested_role_code=req.requested_role_code,
        assigned_role_code=req.assigned_role_code,
        message=req.message,
        status=req.status,
        rejection_reason=req.rejection_reason,
        reviewed_at=req.reviewed_at,
        created_at=req.created_at,
    )


@router.get("/api/orgs/join-requests/mine", response_model=list[OrganizationJoinRequestOut])
def list_my_join_requests(
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(OrganizationJoinRequest)
        .filter(OrganizationJoinRequest.user_id == current_user.id)
        .order_by(OrganizationJoinRequest.created_at.desc())
        .all()
    )
    return [_serialize_join_request(db, r) for r in rows]


@router.post("/api/orgs/{org_id}/join-requests", response_model=OrganizationJoinRequestOut, status_code=status.HTTP_201_CREATED)
def submit_join_request(
    org_id: uuid.UUID,
    payload: OrganizationJoinRequestCreate,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    org = (
        db.query(Organization)
        .options(joinedload(Organization.organization_type))
        .filter(Organization.id == org_id)
        .first()
    )
    if not org or org.status != "ACTIVE":
        raise HTTPException(status_code=404, detail="Target active organization not found.")
    if org.organization_type and not getattr(org.organization_type, "allow_self_join", True):
        raise HTTPException(
            status_code=403,
            detail="Self-service join requests are disabled for this organization type. Request an invitation from an administrator.",
        )

    existing_member = (
        db.query(OrganizationMember)
        .filter(
            OrganizationMember.organization_id == org.id,
            OrganizationMember.user_id == current_user.id,
            OrganizationMember.status == "ACTIVE",
        )
        .first()
    )
    if existing_member:
        raise HTTPException(status_code=409, detail="You are already an active member of this organization.")

    existing_pending = (
        db.query(OrganizationJoinRequest)
        .filter(
            OrganizationJoinRequest.organization_id == org.id,
            OrganizationJoinRequest.user_id == current_user.id,
            OrganizationJoinRequest.status == "PENDING",
        )
        .first()
    )
    if existing_pending:
        raise HTTPException(status_code=409, detail="You already have a pending join request for this organization.")

    role_code = payload.requested_role_code.strip().lower()
    if role_code in ("super_admin", "platform_super_admin", "admin", "org_admin"):
        role_code = "viewer"

    req = OrganizationJoinRequest(
        organization_id=org.id,
        user_id=current_user.id,
        requested_role_code=role_code,
        message=payload.message.strip(),
        status="PENDING",
    )
    db.add(req)
    db.flush()

    admins = (
        db.query(OrganizationMember)
        .filter(
            OrganizationMember.organization_id == org.id,
            OrganizationMember.role_code == "org_admin",
            OrganizationMember.status == "ACTIVE",
        )
        .all()
    )
    for adm in admins:
        create_notification(
            db,
            user_id=adm.user_id,
            organization_id=org.id,
            notification_type="ORG_JOIN_REQUEST_RECEIVED",
            severity="info",
            category="ORGANIZATION",
            link_path="/org/members",
            title=f"Membership request: {current_user.full_name}",
            message=f"{current_user.full_name} ({current_user.email}) requested to join {org.name} as {role_code}.",
        )

    record_audit_log(
        db,
        actor_user_id=current_user.id,
        actor_role="user",
        action="ORG_JOIN_REQUEST_SUBMITTED",
        entity_type="organization_join_request",
        entity_id=str(req.id),
        organization_id=org.id,
        details={"requested_role_code": role_code},
    )
    db.commit()
    db.refresh(req)
    return _serialize_join_request(db, req)


@router.post("/api/orgs/join-requests/{req_id}/cancel", response_model=OrganizationJoinRequestOut)
def cancel_my_join_request(
    req_id: uuid.UUID,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    req = (
        db.query(OrganizationJoinRequest)
        .filter(OrganizationJoinRequest.id == req_id, OrganizationJoinRequest.user_id == current_user.id)
        .first()
    )
    if not req:
        raise HTTPException(status_code=404, detail="Join request not found.")
    if req.status != "PENDING":
        raise HTTPException(status_code=400, detail=f"Cannot cancel a request that is {req.status.lower()}.")
    req.status = "CANCELLED"
    record_audit_log(
        db,
        actor_user_id=current_user.id,
        actor_role="user",
        action="ORG_JOIN_REQUEST_CANCELLED",
        entity_type="organization_join_request",
        entity_id=str(req.id),
        organization_id=req.organization_id,
    )
    db.commit()
    db.refresh(req)
    return _serialize_join_request(db, req)


@router.get("/api/orgs/{org_id}/join-requests", response_model=list[OrganizationJoinRequestOut])
def list_org_join_requests(
    org_id: uuid.UUID,
    status_filter: Optional[str] = Query(default=None),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    org, _, _, _ = resolve_org_membership(org_id, current_user, db, require_permission="manage_members")
    q = db.query(OrganizationJoinRequest).filter(OrganizationJoinRequest.organization_id == org.id)
    if status_filter:
        q = q.filter(OrganizationJoinRequest.status == status_filter.upper())
    rows = q.order_by(OrganizationJoinRequest.created_at.desc()).all()
    return [_serialize_join_request(db, r) for r in rows]


@router.post("/api/orgs/{org_id}/join-requests/{req_id}/respond", response_model=OrganizationJoinRequestOut)
def respond_to_join_request(
    org_id: uuid.UUID,
    req_id: uuid.UUID,
    payload: OrganizationJoinRequestRespond,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    org, _, _, _ = resolve_org_membership(org_id, current_user, db, require_permission="manage_members")
    req = (
        db.query(OrganizationJoinRequest)
        .filter(OrganizationJoinRequest.id == req_id, OrganizationJoinRequest.organization_id == org.id)
        .first()
    )
    if not req:
        raise HTTPException(status_code=404, detail="Join request not found.")
    if req.status != "PENDING":
        raise HTTPException(status_code=400, detail=f"Join request is already {req.status.lower()}.")

    now = datetime.now(timezone.utc)
    req.reviewed_by = current_user.id
    req.reviewed_at = now

    if payload.status == "APPROVED":
        assigned_role = (payload.assigned_role_code or req.requested_role_code or "viewer").strip().lower()
        if assigned_role in ("super_admin", "platform_super_admin", "admin"):
            raise HTTPException(status_code=403, detail="Cannot assign platform super admin role inside an organization.")
        valid_role = (
            db.query(OrganizationRole)
            .filter(
                OrganizationRole.role_code == assigned_role,
                or_(OrganizationRole.organization_id == org.id, OrganizationRole.organization_id.is_(None)),
            )
            .first()
        )
        if not valid_role:
            raise HTTPException(status_code=404, detail=f"Organization role '{assigned_role}' not found.")

        existing_mem = (
            db.query(OrganizationMember)
            .filter(
                OrganizationMember.organization_id == org.id,
                OrganizationMember.user_id == req.user_id,
            )
            .first()
        )
        if existing_mem:
            existing_mem.role_code = assigned_role
            existing_mem.role_id = valid_role.id
            existing_mem.status = "ACTIVE"
            existing_mem.joined_at = now
        else:
            db.add(
                OrganizationMember(
                    organization_id=org.id,
                    user_id=req.user_id,
                    role_code=assigned_role,
                    role_id=valid_role.id,
                    status="ACTIVE",
                    invited_by=current_user.id,
                    joined_at=now,
                )
            )
        req.status = "APPROVED"
        req.assigned_role_code = assigned_role
        create_notification(
            db,
            user_id=req.user_id,
            organization_id=org.id,
            notification_type="ORG_JOIN_REQUEST_APPROVED",
            severity="success",
            category="ORGANIZATION",
            link_path="/org",
            title=f"Membership approved: {org.name}",
            message=f"Your request to join {org.name} was approved with role '{assigned_role}'.",
        )
    else:
        req.status = "REJECTED"
        req.rejection_reason = (payload.rejection_reason or "").strip() or None
        create_notification(
            db,
            user_id=req.user_id,
            organization_id=org.id,
            notification_type="ORG_JOIN_REQUEST_REJECTED",
            severity="warning",
            category="ORGANIZATION",
            link_path="/onboarding",
            title=f"Membership request declined: {org.name}",
            message=f"Your request to join {org.name} was declined. {req.rejection_reason or ''}".strip(),
        )

    record_audit_log(
        db,
        actor_user_id=current_user.id,
        actor_role="org_admin",
        action=f"ORG_JOIN_REQUEST_{req.status}",
        entity_type="organization_join_request",
        entity_id=str(req.id),
        organization_id=org.id,
        details={"target_user_id": str(req.user_id), "assigned_role": req.assigned_role_code},
    )
    db.commit()
    db.refresh(req)
    return _serialize_join_request(db, req)


def _serialize_location_assignment(db: Session, row: OrganizationLocationAssignment) -> OrganizationLocationAssignmentOut:
    usr = db.query(Profile).filter(Profile.id == row.user_id).first()
    site = db.query(OrganizationSite).filter(OrganizationSite.id == row.site_id).first() if row.site_id else None
    house = db.query(House).filter(House.id == row.house_id).first() if row.house_id else None
    return OrganizationLocationAssignmentOut(
        id=row.id,
        organization_id=row.organization_id,
        user_id=row.user_id,
        user_name=usr.full_name if usr else None,
        user_email=usr.email if usr else None,
        site_id=row.site_id,
        site_name=site.name if site else None,
        house_id=row.house_id,
        house_name=house.house_name if house else None,
        role_scope=row.role_scope,
        is_active=row.is_active,
        created_at=row.created_at,
    )


@router.get("/api/orgs/{org_id}/location-assignments", response_model=list[OrganizationLocationAssignmentOut])
def list_location_assignments(
    org_id: uuid.UUID,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    org, _, _, _ = resolve_org_membership(org_id, current_user, db, require_permission="view_org_dashboard", allow_support_grant=True)
    rows = (
        db.query(OrganizationLocationAssignment)
        .filter(OrganizationLocationAssignment.organization_id == org.id, OrganizationLocationAssignment.is_active.is_(True))
        .order_by(OrganizationLocationAssignment.created_at.desc())
        .all()
    )
    return [_serialize_location_assignment(db, r) for r in rows]


@router.post("/api/orgs/{org_id}/location-assignments", response_model=OrganizationLocationAssignmentOut, status_code=status.HTTP_201_CREATED)
def create_location_assignment(
    org_id: uuid.UUID,
    payload: OrganizationLocationAssignmentCreateRequest,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    org, _, _, _ = resolve_org_membership(org_id, current_user, db, require_permission="manage_members")
    if not payload.site_id and not payload.house_id:
        raise HTTPException(status_code=422, detail="Provide at least a site_id or house_id for location assignment.")

    member = (
        db.query(OrganizationMember)
        .filter(
            OrganizationMember.organization_id == org.id,
            OrganizationMember.user_id == payload.user_id,
            OrganizationMember.status == "ACTIVE",
        )
        .first()
    )
    if not member:
        raise HTTPException(status_code=404, detail="Target user is not an active member of this organization.")

    if payload.site_id:
        site = db.query(OrganizationSite).filter(OrganizationSite.id == payload.site_id, OrganizationSite.organization_id == org.id).first()
        if not site:
            raise HTTPException(status_code=404, detail="Site does not belong to this organization.")
    if payload.house_id:
        house = db.query(House).filter(House.id == payload.house_id, House.organization_id == org.id).first()
        if not house:
            raise HTTPException(status_code=404, detail="Facility does not belong to this organization.")

    existing = (
        db.query(OrganizationLocationAssignment)
        .filter(
            OrganizationLocationAssignment.organization_id == org.id,
            OrganizationLocationAssignment.user_id == payload.user_id,
            OrganizationLocationAssignment.site_id == payload.site_id,
            OrganizationLocationAssignment.house_id == payload.house_id,
            OrganizationLocationAssignment.is_active.is_(True),
        )
        .first()
    )
    if existing:
        existing.role_scope = payload.role_scope.strip().lower()
        db.commit()
        db.refresh(existing)
        return _serialize_location_assignment(db, existing)

    row = OrganizationLocationAssignment(
        organization_id=org.id,
        user_id=payload.user_id,
        site_id=payload.site_id,
        house_id=payload.house_id,
        role_scope=payload.role_scope.strip().lower(),
        assigned_by=current_user.id,
        is_active=True,
    )
    db.add(row)
    record_audit_log(
        db,
        actor_user_id=current_user.id,
        actor_role="org_admin",
        action="LOCATION_ASSIGNMENT_CREATED",
        entity_type="organization_location_assignment",
        entity_id=str(row.id),
        organization_id=org.id,
        details={"user_id": str(payload.user_id), "site_id": str(payload.site_id) if payload.site_id else None, "house_id": str(payload.house_id) if payload.house_id else None},
    )
    db.commit()
    db.refresh(row)
    return _serialize_location_assignment(db, row)


@router.delete("/api/orgs/{org_id}/location-assignments/{assignment_id}")
def remove_location_assignment(
    org_id: uuid.UUID,
    assignment_id: uuid.UUID,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    org, _, _, _ = resolve_org_membership(org_id, current_user, db, require_permission="manage_members")
    row = (
        db.query(OrganizationLocationAssignment)
        .filter(OrganizationLocationAssignment.id == assignment_id, OrganizationLocationAssignment.organization_id == org.id)
        .first()
    )
    if not row:
        raise HTTPException(status_code=404, detail="Location assignment not found.")
    row.is_active = False
    record_audit_log(
        db,
        actor_user_id=current_user.id,
        actor_role="org_admin",
        action="LOCATION_ASSIGNMENT_REMOVED",
        entity_type="organization_location_assignment",
        entity_id=str(row.id),
        organization_id=org.id,
    )
    db.commit()
    return {"message": "Location assignment removed."}


# --- Organization Audit Logs & Technical Support Access Grants ----------------

@router.get("/api/orgs/{org_id}/audit-logs")
def list_org_audit_logs(
    org_id: uuid.UUID,
    limit: int = Query(default=100, ge=1, le=500),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    resolve_org_membership(org_id, current_user, db, require_permission="view_audit_history", allow_support_grant=True)
    return (
        db.query(AuditLog)
        .filter(AuditLog.organization_id == org_id)
        .order_by(AuditLog.created_at.desc())
        .limit(limit)
        .all()
    )


@router.get("/api/orgs/{org_id}/support-grants", response_model=list[SupportAccessGrantOut])
def list_org_support_grants(
    org_id: uuid.UUID,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    org, _, _, _ = resolve_org_membership(org_id, current_user, db, require_permission="manage_org_profile")
    rows = (
        db.query(SupportAccessGrant)
        .filter(SupportAccessGrant.organization_id == org.id)
        .order_by(SupportAccessGrant.created_at.desc())
        .all()
    )
    return [
        SupportAccessGrantOut(
            id=g.id,
            organization_id=g.organization_id,
            organization_name=org.name,
            granted_to_user_id=g.granted_to_user_id,
            granted_by_user_id=g.granted_by_user_id,
            reason=g.reason,
            scope=g.scope,
            expires_at=g.expires_at,
            revoked_at=g.revoked_at,
            is_active=g.is_active,
            created_at=g.created_at,
        )
        for g in rows
    ]


@router.post("/api/orgs/{org_id}/support-grants", response_model=SupportAccessGrantOut, status_code=status.HTTP_201_CREATED)
def grant_support_access(
    org_id: uuid.UUID,
    payload: SupportAccessGrantCreateRequest,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Organization Admin grants explicit, time-limited, audited support access to WaterCare technical team."""
    org, _, _, _ = resolve_org_membership(org_id, current_user, db, require_permission="manage_org_profile")
    target_uid = None
    if payload.granted_to_email:
        sa = db.query(Profile).filter(Profile.email == payload.granted_to_email.strip().lower()).first()
        if not sa or not sa.is_platform_super_admin:
            raise HTTPException(status_code=404, detail="Target platform super admin account not found.")
        target_uid = sa.id

    grant = SupportAccessGrant(
        organization_id=org.id,
        granted_to_user_id=target_uid,
        granted_by_user_id=current_user.id,
        reason=payload.reason.strip(),
        scope=payload.scope,
        expires_at=datetime.now(timezone.utc) + timedelta(hours=payload.duration_hours),
        is_active=True,
    )
    db.add(grant)
    db.flush()

    record_audit_log(
        db,
        actor_user_id=current_user.id,
        actor_role="org_admin",
        action="SUPPORT_GRANT_ISSUED",
        entity_type="support_access_grant",
        entity_id=str(grant.id),
        organization_id=org.id,
        details={"scope": grant.scope, "duration_hours": payload.duration_hours, "reason": grant.reason},
    )
    db.commit()
    db.refresh(grant)
    return SupportAccessGrantOut(
        id=grant.id,
        organization_id=grant.organization_id,
        organization_name=org.name,
        granted_to_user_id=grant.granted_to_user_id,
        granted_by_user_id=grant.granted_by_user_id,
        reason=grant.reason,
        scope=grant.scope,
        expires_at=grant.expires_at,
        revoked_at=grant.revoked_at,
        is_active=grant.is_active,
        created_at=grant.created_at,
    )


@router.post("/api/orgs/{org_id}/support-grants/{grant_id}/revoke")
def revoke_org_support_grant(
    org_id: uuid.UUID,
    grant_id: uuid.UUID,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    org, _, _, _ = resolve_org_membership(org_id, current_user, db, require_permission="manage_org_profile")
    grant = (
        db.query(SupportAccessGrant)
        .filter(SupportAccessGrant.id == grant_id, SupportAccessGrant.organization_id == org.id)
        .first()
    )
    if not grant:
        raise HTTPException(status_code=404, detail="Support access grant not found.")
    grant.is_active = False
    grant.revoked_at = datetime.now(timezone.utc)
    grant.revoked_by = current_user.id
    record_audit_log(
        db,
        actor_user_id=current_user.id,
        actor_role="org_admin",
        action="SUPPORT_GRANT_REVOKED",
        entity_type="support_access_grant",
        entity_id=str(grant.id),
        organization_id=org.id,
    )
    db.commit()
    return {"message": "Support access grant revoked."}

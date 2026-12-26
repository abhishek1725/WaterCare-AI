"""FastAPI dependencies for two-level authentication, organization RBAC, and resource isolation."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Optional

import jwt
from fastapi import Depends, Header, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from app.core.security import decode_any_token
from app.database.session import get_db
from app.models.entities import House, HouseMember, Profile
from app.models.org_entities import (
    Organization,
    OrganizationEnrollment,
    OrganizationLocationAssignment,
    OrganizationMember,
    OrganizationPermission,
    OrganizationRole,
    SupportAccessGrant,
)
from app.services.platform_seed_service import DEFAULT_ROLE_TEMPLATES

bearer_scheme = HTTPBearer(auto_error=False)


def _as_utc(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def _is_oauth_payload(payload: dict) -> bool:
    """Return True when the verified JWT originated from an OAuth provider (e.g., Google)."""
    app_meta = payload.get("app_metadata") or {}
    provider = str(app_meta.get("provider") or "").lower()
    if provider and provider != "email":
        return True
    amr = payload.get("amr") or []
    for entry in amr:
        if isinstance(entry, dict) and str(entry.get("method") or "").lower() == "oauth":
            return True
    return False


def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> Profile:
    """Resolve and validate the authenticated user profile from a Bearer JWT."""
    if not credentials or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication credentials were not provided.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    token = credentials.credentials
    try:
        payload = decode_any_token(token)
    except jwt.ExpiredSignatureError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired. Please sign in again.",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc
    except jwt.PyJWTError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token.",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc

    sub = payload.get("sub")
    if not sub:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token missing subject identifier.",
        )

    try:
        user_uuid = uuid.UUID(str(sub))
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid user identifier in token.",
        ) from exc

    is_oauth = _is_oauth_payload(payload)
    aud = payload.get("aud")
    is_supabase_token = (
        str(payload.get("iss") or "").endswith("/auth/v1")
        or aud == "authenticated"
        or (isinstance(aud, list) and "authenticated" in aud)
    )

    profile = None
    if is_supabase_token:
        profile = db.query(Profile).filter(Profile.supabase_user_id == user_uuid).first()
    if profile is None:
        profile = db.query(Profile).filter(Profile.id == user_uuid).first()
        if profile is not None and is_supabase_token and profile.supabase_user_id is None:
            profile.supabase_user_id = user_uuid
            db.commit()
            db.refresh(profile)

    # Auto-provision or securely link existing email profile on Supabase login
    if profile is None and payload.get("email"):
        normalized_email = str(payload["email"]).strip().lower()
        meta = payload.get("user_metadata") or {}
        existing_by_email = (
            db.query(Profile).filter(func.lower(Profile.email) == normalized_email).first()
        )
        if existing_by_email is not None:
            email_verified = (
                payload.get("email_verified")
                if "email_verified" in payload
                else meta.get("email_verified")
            )
            if email_verified is not True:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Verified email confirmation is required before linking an existing account.",
                )
            if existing_by_email.is_platform_super_admin and is_oauth:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Platform Super Administrator accounts must sign in using platform credentials.",
                )
            if is_supabase_token:
                if (
                    existing_by_email.supabase_user_id is not None
                    and existing_by_email.supabase_user_id != user_uuid
                ):
                    raise HTTPException(
                        status_code=status.HTTP_403_FORBIDDEN,
                        detail="This email is already linked to a different authentication identity.",
                    )
                if existing_by_email.supabase_user_id is None:
                    existing_by_email.supabase_user_id = user_uuid
                    db.commit()
                    db.refresh(existing_by_email)
            # Reuse the existing profile without creating duplicates or overwriting roles/memberships
            profile = existing_by_email
        else:
            if is_oauth:
                assigned_role = "user"
            else:
                assigned_role = meta.get("role", "user")
                if assigned_role not in ("owner", "tenant", "user", "member"):
                    assigned_role = "user"
            display_name = (
                meta.get("full_name") or meta.get("name") or normalized_email.split("@")[0]
            ).strip()[:200]
            profile = Profile(
                id=user_uuid,
                supabase_user_id=user_uuid if is_supabase_token else None,
                email=normalized_email,
                full_name=display_name,
                role=assigned_role,
                platform_role="user",
                is_active=True,
            )
            db.add(profile)
            db.commit()
            db.refresh(profile)

    if profile is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User profile not found.",
        )
    if profile.is_platform_super_admin and is_oauth:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Platform Super Administrator accounts must sign in using platform credentials.",
        )
    if not profile.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This user account is deactivated. Contact an administrator.",
        )
    # Enforce session revocation via token_version
    if "tv" in payload:
        try:
            if int(payload["tv"]) != int(profile.token_version or 1):
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Session has been revoked. Please sign in again.",
                    headers={"WWW-Authenticate": "Bearer"},
                )
        except (TypeError, ValueError) as exc:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid session token version.",
            ) from exc

    token_org_id: Optional[uuid.UUID] = None
    raw_org_id = payload.get("org_id")
    if raw_org_id:
        try:
            token_org_id = uuid.UUID(str(raw_org_id))
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid organization context in session token.",
                headers={"WWW-Authenticate": "Bearer"},
            ) from exc
    profile._token_org_id = token_org_id
    profile._auth_method = "oauth" if is_oauth else "credentials"
    return profile


def require_super_admin(current_user: Profile = Depends(get_current_user)) -> Profile:
    """Strictly restrict access to Platform Super Administrators only (never Org Admins)."""
    if not current_user.is_platform_super_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Platform Super Administrator privileges are required for this endpoint.",
        )
    return current_user


def require_roles(*allowed_roles: str):
    """Dependency factory enforcing legacy/platform role compatibility safely."""

    def _checker(current_user: Profile = Depends(get_current_user)) -> Profile:
        if current_user.is_platform_super_admin and "admin" in allowed_roles:
            return current_user
        if current_user.role in allowed_roles and current_user.role != "admin":
            return current_user
        if current_user.is_platform_super_admin and "super_admin" in allowed_roles:
            return current_user
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Access restricted to roles: {', '.join(allowed_roles)}.",
        )

    return _checker


def get_optional_org_id_header(
    x_organization_id: Optional[str] = Header(default=None, alias="X-Organization-Id"),
) -> Optional[uuid.UUID]:
    if not x_organization_id or not x_organization_id.strip():
        return None
    try:
        return uuid.UUID(x_organization_id.strip())
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="Invalid X-Organization-Id header.") from exc


def compute_effective_permissions(
    db: Session,
    organization_id: uuid.UUID,
    member: OrganizationMember,
) -> list[str]:
    """Resolve effective permissions for an organization member bounded by assignable catalog."""
    assignable = {
        row[0]
        for row in db.query(OrganizationPermission.permission_key)
        .filter(OrganizationPermission.is_assignable_by_org_admin.is_(True))
        .all()
    }
    base_perms: set[str] = set()
    org_role = None
    if member.role_id:
        org_role = db.query(OrganizationRole).filter(OrganizationRole.id == member.role_id).first()
    if org_role is None:
        org_role = (
            db.query(OrganizationRole)
            .filter(
                OrganizationRole.organization_id == organization_id,
                OrganizationRole.role_code == member.role_code,
            )
            .first()
        )
    if org_role is None:
        org_role = (
            db.query(OrganizationRole)
            .filter(
                OrganizationRole.organization_id.is_(None),
                OrganizationRole.role_code == member.role_code,
            )
            .first()
        )

    if org_role and org_role.permissions_json:
        base_perms.update(str(p) for p in org_role.permissions_json)
    elif member.role_code in DEFAULT_ROLE_TEMPLATES:
        base_perms.update(DEFAULT_ROLE_TEMPLATES[member.role_code]["permissions"])

    overrides = member.permissions_override_json or {}
    for p in overrides.get("grant", []):
        base_perms.add(str(p))
    for p in overrides.get("revoke", []):
        base_perms.discard(str(p))

    # Backward-compatible legacy flag support on migrated viewer accounts
    if overrides.get("can_view_history") is False:
        base_perms.discard("view_water_tests")
        base_perms.discard("view_analytics")
    if overrides.get("can_download_reports") is False:
        base_perms.discard("download_reports")
        base_perms.discard("generate_reports")

    if assignable:
        base_perms = base_perms.intersection(assignable)
    return sorted(base_perms)


def get_active_support_grant(
    db: Session,
    organization_id: uuid.UUID,
    user_id: uuid.UUID,
) -> Optional[SupportAccessGrant]:
    """Return an active, unexpired, unrevoked technical support grant for Super Admin."""
    now = datetime.now(timezone.utc)
    grants = (
        db.query(SupportAccessGrant)
        .filter(
            SupportAccessGrant.organization_id == organization_id,
            SupportAccessGrant.is_active.is_(True),
            SupportAccessGrant.revoked_at.is_(None),
        )
        .order_by(SupportAccessGrant.created_at.desc())
        .all()
    )
    for grant in grants:
        if grant.granted_to_user_id and grant.granted_to_user_id != user_id:
            continue
        if _as_utc(grant.expires_at) > now:
            return grant
    return None


def resolve_org_membership(
    organization_id: uuid.UUID,
    current_user: Profile,
    db: Session,
    *,
    allow_pending_read: bool = False,
    require_permission: Optional[str] = None,
    allow_support_grant: bool = False,
    require_write_grant: bool = False,
) -> tuple[Organization, Optional[OrganizationMember], list[str], Optional[SupportAccessGrant]]:
    """Validate active membership (or explicit support grant) and permission within an organization."""
    token_org_id: Optional[uuid.UUID] = getattr(current_user, "_token_org_id", None)
    if token_org_id is not None and organization_id != token_org_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Active session is not authorized for this organization context. Switch organizations to proceed.",
        )

    org = (
        db.query(Organization)
        .options(joinedload(Organization.organization_type))
        .filter(Organization.id == organization_id)
        .first()
    )
    if not org:
        raise HTTPException(status_code=404, detail="Organization not found.")

    member = (
        db.query(OrganizationMember)
        .filter(
            OrganizationMember.organization_id == org.id,
            OrganizationMember.user_id == current_user.id,
        )
        .first()
    )

    if member and member.status == "ACTIVE":
        if org.status == "SUSPENDED":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="This organization is currently suspended. Historical data is preserved but operational access is blocked.",
            )
        if org.status in ("REJECTED", "INACTIVE"):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Organization status is {org.status}. Access is disabled.",
            )
        if org.status == "PENDING_APPROVAL" and not allow_pending_read:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Organization is awaiting Platform Super Admin approval before operational use.",
            )

        perms = compute_effective_permissions(db, org.id, member)
        if require_permission and require_permission not in perms:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Missing required organization permission: {require_permission}.",
            )
        return org, member, perms, None

    if member and member.status != "ACTIVE":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Your membership in this organization is {member.status.lower()}.",
        )

    # Creator viewing their own pending organization onboarding state
    if allow_pending_read and org.created_by == current_user.id:
        return org, None, [], None

    # Explicit, audited, time-limited support grant check for Super Admin
    if allow_support_grant and current_user.is_platform_super_admin:
        grant = get_active_support_grant(db, org.id, current_user.id)
        if grant:
            if require_write_grant and grant.scope != "ADMIN_TROUBLESHOOTING":
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Active support grant is read-only and does not permit write operations.",
                )
            grant_perms = (
                DEFAULT_ROLE_TEMPLATES["org_admin"]["permissions"]
                if grant.scope == "ADMIN_TROUBLESHOOTING"
                else ["view_org_dashboard", "view_water_tests", "view_analytics", "view_audit_history"]
            )
            return org, None, grant_perms, grant

    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="You do not have authorized access to this organization.",
    )


def _location_scoped_house_filter(
    db: Session,
    organization_id: uuid.UUID,
    user_id: uuid.UUID,
    role_code: str,
) -> Optional[tuple[set[uuid.UUID], set[uuid.UUID]]]:
    """Return (allowed_site_ids, allowed_house_ids) if user has explicit location assignments, else None."""
    if role_code == "org_admin":
        return None
    assignments = (
        db.query(OrganizationLocationAssignment)
        .filter(
            OrganizationLocationAssignment.organization_id == organization_id,
            OrganizationLocationAssignment.user_id == user_id,
            OrganizationLocationAssignment.is_active.is_(True),
        )
        .all()
    )
    if not assignments:
        return None
    site_ids = {a.site_id for a in assignments if a.site_id is not None}
    house_ids = {a.house_id for a in assignments if a.house_id is not None}
    return site_ids, house_ids


def get_accessible_house_ids(
    db: Session,
    current_user: Profile,
    *,
    organization_id: Optional[uuid.UUID] = None,
    require_history_permission: bool = False,
    require_report_permission: bool = False,
) -> list[uuid.UUID]:
    """Return strict list of house/facility IDs authorized for current_user across orgs, enrollments, and houses."""
    token_org_id: Optional[uuid.UUID] = getattr(current_user, "_token_org_id", None)
    if token_org_id is not None:
        if organization_id is not None and organization_id != token_org_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Active session is scoped to a different organization. Switch organizations to access this resource.",
            )
        organization_id = token_org_id

    if organization_id is not None:
        org, member, perms, _ = resolve_org_membership(
            organization_id,
            current_user,
            db,
            allow_support_grant=True,
        )
        if require_history_permission and "view_water_tests" not in perms and "view_org_dashboard" not in perms:
            return []
        if require_report_permission and not ("download_reports" in perms or "generate_reports" in perms):
            return []
        org_house_rows = db.query(House.id, House.site_id, House.owner_id).filter(House.organization_id == org.id).all()
        loc_scope = (
            _location_scoped_house_filter(db, org.id, current_user.id, member.role_code)
            if member
            else None
        )
        if loc_scope is not None:
            allowed_sites, allowed_houses = loc_scope
            ids = [
                h_id
                for h_id, s_id, owner_id in org_house_rows
                if owner_id == current_user.id or h_id in allowed_houses or (s_id is not None and s_id in allowed_sites)
            ]
        else:
            ids = [r[0] for r in org_house_rows]
        # If organization is a Panchayat/parent with APPROVED enrollments sharing data, include shared child houses cleanly
        if member and not require_history_permission and not require_report_permission:
            return ids
        enrollments = (
            db.query(OrganizationEnrollment)
            .filter(
                OrganizationEnrollment.parent_organization_id == org.id,
                OrganizationEnrollment.status == "APPROVED",
            )
            .all()
        )
        for enr in enrollments:
            if enr.consent_scope == "FULL_SHARED_TESTS" and (
                (not require_history_permission or enr.share_water_tests)
                and (not require_report_permission or enr.share_reports)
            ):
                child_ids = [r[0] for r in db.query(House.id).filter(House.organization_id == enr.child_organization_id).all()]
                ids.extend(child_ids)
        return list(dict.fromkeys(ids))

    # No explicit org filter: gather across ACTIVE memberships in ACTIVE orgs
    active_memberships = (
        db.query(OrganizationMember, Organization)
        .join(Organization, Organization.id == OrganizationMember.organization_id)
        .filter(
            OrganizationMember.user_id == current_user.id,
            OrganizationMember.status == "ACTIVE",
            Organization.status == "ACTIVE",
        )
        .all()
    )
    allowed_house_ids: list[uuid.UUID] = []
    for mem, org in active_memberships:
        perms = compute_effective_permissions(db, org.id, mem)
        if require_history_permission and "view_water_tests" not in perms:
            continue
        if require_report_permission and not ("download_reports" in perms or "generate_reports" in perms):
            continue
        org_house_rows = db.query(House.id, House.site_id, House.owner_id).filter(House.organization_id == org.id).all()
        loc_scope = _location_scoped_house_filter(db, org.id, current_user.id, mem.role_code)
        if loc_scope is not None:
            allowed_sites, allowed_houses = loc_scope
            org_houses = [
                h_id
                for h_id, s_id, owner_id in org_house_rows
                if owner_id == current_user.id or h_id in allowed_houses or (s_id is not None and s_id in allowed_sites)
            ]
        else:
            org_houses = [r[0] for r in org_house_rows]
        # Respect per-house legacy HouseMember granularity if user isn't owner/org_admin
        if mem.role_code == "viewer":
            for h_id in org_houses:
                hm = (
                    db.query(HouseMember)
                    .filter(HouseMember.house_id == h_id, HouseMember.user_id == current_user.id)
                    .first()
                )
                if hm:
                    if require_history_permission and not hm.can_view_history:
                        continue
                    if require_report_permission and not hm.can_download_reports:
                        continue
                allowed_house_ids.append(h_id)
        else:
            allowed_house_ids.extend(org_houses)

    # Also support directly owned or HouseMember legacy rows if unlinked to an org (or pending sync)
    owned_unlinked = [
        r[0]
        for r in db.query(House.id)
        .filter(House.owner_id == current_user.id, House.organization_id.is_(None))
        .all()
    ]
    allowed_house_ids.extend(owned_unlinked)

    hm_q = db.query(HouseMember).join(House, House.id == HouseMember.house_id).filter(
        HouseMember.user_id == current_user.id,
        House.organization_id.is_(None),
    )
    if require_history_permission:
        hm_q = hm_q.filter(HouseMember.can_view_history.is_(True))
    if require_report_permission:
        hm_q = hm_q.filter(HouseMember.can_download_reports.is_(True))
    allowed_house_ids.extend(hm.house_id for hm in hm_q.all())

    return list(dict.fromkeys(allowed_house_ids))


def get_authorized_house(
    house_id: uuid.UUID,
    current_user: Profile,
    db: Session,
    *,
    require_owner_or_admin: bool = False,
    require_history_permission: bool = False,
    require_report_permission: bool = False,
) -> House:
    """Fetch a house/facility and enforce strict organization, enrollment, and role isolation."""
    house = db.query(House).filter(House.id == house_id).first()
    if house is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="House not found.")

    token_org_id: Optional[uuid.UUID] = getattr(current_user, "_token_org_id", None)
    if token_org_id is not None and house.organization_id != token_org_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This facility belongs to a different organization than your active session.",
        )

    # Multi-organization access path
    if house.organization_id is not None:
        org = db.query(Organization).filter(Organization.id == house.organization_id).first()
        if org and org.status == "SUSPENDED":
            # Check explicit active support grant before blocking
            grant = (
                get_active_support_grant(db, org.id, current_user.id)
                if current_user.is_platform_super_admin
                else None
            )
            if not grant:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="This organization is suspended. Access to its facilities is blocked.",
                )

        membership = (
            db.query(OrganizationMember)
            .filter(
                OrganizationMember.organization_id == house.organization_id,
                OrganizationMember.user_id == current_user.id,
                OrganizationMember.status == "ACTIVE",
            )
            .first()
        )
        if membership:
            if org and org.status != "ACTIVE":
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail=f"Organization status is {org.status}. Operational access is unavailable.",
                )
            perms = compute_effective_permissions(db, house.organization_id, membership)
            loc_scope = _location_scoped_house_filter(db, house.organization_id, current_user.id, membership.role_code)
            if loc_scope is not None:
                allowed_sites, allowed_houses = loc_scope
                in_scope = (
                    house.owner_id == current_user.id
                    or house.id in allowed_houses
                    or (house.site_id is not None and house.site_id in allowed_sites)
                )
                if not in_scope:
                    raise HTTPException(
                        status_code=status.HTTP_403_FORBIDDEN,
                        detail="Access to this facility is restricted to your assigned site or location.",
                    )
            if require_owner_or_admin:
                write_perms = {
                    "manage_locations",
                    "add_manual_readings",
                    "manage_treatment_records",
                    "manage_iot_devices",
                    "manage_water_sources",
                    "generate_reports",
                    "verify_treatment_entries",
                }
                if house.owner_id != current_user.id and not write_perms.intersection(perms):
                    raise HTTPException(
                        status_code=status.HTTP_403_FORBIDDEN,
                        detail="Your organization role does not permit modifying or creating operational records.",
                    )
                if membership.role_code == "viewer":
                    raise HTTPException(
                        status_code=status.HTTP_403_FORBIDDEN,
                        detail="Viewers cannot perform write operations.",
                    )
            if require_history_permission:
                if "view_water_tests" not in perms:
                    raise HTTPException(
                        status_code=status.HTTP_403_FORBIDDEN,
                        detail="History viewing is not enabled for your role.",
                    )
                hm = (
                    db.query(HouseMember)
                    .filter(HouseMember.house_id == house.id, HouseMember.user_id == current_user.id)
                    .first()
                )
                if hm and not hm.can_view_history and house.owner_id != current_user.id:
                    raise HTTPException(
                        status_code=status.HTTP_403_FORBIDDEN,
                        detail="History viewing is not enabled for your assignment on this house.",
                    )
            if require_report_permission:
                if not ("download_reports" in perms or "generate_reports" in perms):
                    raise HTTPException(
                        status_code=status.HTTP_403_FORBIDDEN,
                        detail="Report access is not enabled for your role.",
                    )
                hm = (
                    db.query(HouseMember)
                    .filter(HouseMember.house_id == house.id, HouseMember.user_id == current_user.id)
                    .first()
                )
                if hm and not hm.can_download_reports and house.owner_id != current_user.id:
                    raise HTTPException(
                        status_code=status.HTTP_403_FORBIDDEN,
                        detail="Report access is not enabled for your assignment on this house.",
                    )
            return house

        # Check approved Panchayat/parent organization enrollment consent (STRICTLY READ-ONLY)
        if not require_owner_or_admin:
            caller_org_ids = [
                row[0]
                for row in db.query(OrganizationMember.organization_id)
                .join(Organization, Organization.id == OrganizationMember.organization_id)
                .filter(
                    OrganizationMember.user_id == current_user.id,
                    OrganizationMember.status == "ACTIVE",
                    Organization.status == "ACTIVE",
                )
                .all()
            ]
            if caller_org_ids:
                enrollment = (
                    db.query(OrganizationEnrollment)
                    .filter(
                        OrganizationEnrollment.parent_organization_id.in_(caller_org_ids),
                        OrganizationEnrollment.child_organization_id == house.organization_id,
                        OrganizationEnrollment.status == "APPROVED",
                    )
                    .first()
                )
                if enrollment and enrollment.consent_scope == "FULL_SHARED_TESTS":
                    if (not require_history_permission or enrollment.share_water_tests) and (
                        not require_report_permission or enrollment.share_reports
                    ):
                        return house

        # Check explicit time-limited audited Support Access Grant for Super Admin
        if current_user.is_platform_super_admin:
            grant = get_active_support_grant(db, house.organization_id, current_user.id)
            if grant:
                if require_owner_or_admin and grant.scope != "ADMIN_TROUBLESHOOTING":
                    raise HTTPException(
                        status_code=status.HTTP_403_FORBIDDEN,
                        detail="Active support grant is read-only.",
                    )
                return house

        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have access to this organization's facility.",
        )

    # Legacy unlinked house fallback
    if house.owner_id == current_user.id:
        return house

    if require_owner_or_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the property owner or an authorized administrator can perform this action.",
        )

    membership_hm = (
        db.query(HouseMember)
        .filter(HouseMember.house_id == house_id, HouseMember.user_id == current_user.id)
        .first()
    )
    if membership_hm is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have access to this house.",
        )
    if require_history_permission and not membership_hm.can_view_history:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="History viewing is not enabled for your assignment on this house.",
        )
    if require_report_permission and not membership_hm.can_download_reports:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Report access is not enabled for your assignment on this house.",
        )
    return house

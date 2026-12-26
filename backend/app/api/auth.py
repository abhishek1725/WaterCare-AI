"""Authentication and profile endpoints (Local dev mode + Supabase Auth integration)."""

import hashlib
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.deps import get_current_user
from app.core.security import (
    create_access_token,
    hash_password,
    rate_limiter,
    verify_password,
)
from app.database.session import get_db
from app.models.entities import Organization, OrganizationMember, OrganizationType, Profile
from app.schemas.schemas import (
    AuthResponse,
    ForgotPasswordRequest,
    LoginRequest,
    OrganizationContextSelectRequest,
    ProfileOut,
    ProfileUpdateRequest,
    RegisterRequest,
    ResetPasswordRequest,
)
from app.services.audit_service import record_audit_log
from app.services.org_service import serialize_profile_with_memberships

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


@router.get("/config")
def get_auth_config():
    """Public auth configuration for the frontend (never exposes service-role secrets)."""
    settings = get_settings()
    return {
        "auth_provider": "supabase" if settings.is_supabase_auth else "local",
        "supabase_url": settings.supabase_url if settings.is_supabase_auth else None,
        "supabase_anon_key": settings.supabase_anon_key if settings.is_supabase_auth else None,
        "google_oauth_enabled": settings.is_supabase_auth,
    }


@router.post("/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
def register_user(payload: RegisterRequest, request: Request, db: Session = Depends(get_db)):
    settings = get_settings()
    if settings.is_supabase_auth:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Supabase Auth is enabled; register via the Supabase client SDK.",
        )

    client_ip = request.client.host if request.client else "unknown"
    if not rate_limiter.allow(f"register:{client_ip}", limit=15, window_seconds=60):
        raise HTTPException(status_code=429, detail="Too many registration attempts. Try again shortly.")

    normalized_email = payload.email.strip().lower()
    existing = db.query(Profile).filter(Profile.email == normalized_email).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    user = Profile(
        email=normalized_email,
        full_name=payload.full_name.strip(),
        role=payload.role,
        platform_role="user",
        phone=payload.phone,
        district=payload.district,
        state=payload.state,
        password_hash=hash_password(payload.password),
        is_active=True,
    )
    db.add(user)
    db.flush()

    record_audit_log(
        db,
        actor_user_id=user.id,
        actor_role=user.role,
        action="USER_REGISTERED",
        entity_type="profile",
        entity_id=str(user.id),
        details={"email": user.email, "role": user.role},
        ip_address=client_ip,
    )
    db.commit()
    db.refresh(user)

    token = create_access_token(
        str(user.id),
        user.email,
        user.role,
        token_version=user.token_version or 1,
        platform_role=user.platform_role or "user",
    )
    return AuthResponse(
        access_token=token,
        auth_provider="local",
        user=serialize_profile_with_memberships(db, user),
    )


def _deny_org_context(
    db: Session,
    user: Profile,
    *,
    client_ip: str,
    reason: str,
    org_type_code: Optional[str] = None,
    organization_id: Optional[uuid.UUID] = None,
) -> None:
    """Persist a security audit entry for a denied organization login/switch without locking the global account."""
    record_audit_log(
        db,
        actor_user_id=user.id,
        actor_role="super_admin" if user.is_platform_super_admin else user.role,
        organization_id=organization_id,
        action="ORG_LOGIN_DENIED",
        entity_type="profile",
        entity_id=str(user.id),
        details={
            "org_type_code": org_type_code,
            "organization_id": str(organization_id) if organization_id else None,
            "reason": reason,
        },
        ip_address=client_ip,
    )
    db.commit()
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail=reason,
    )


def _validate_and_resolve_org_context(
    db: Session,
    user: Profile,
    org_type_code: Optional[str],
    organization_id: Optional[uuid.UUID],
    *,
    client_ip: str = "unknown",
    require_active_org_for_switch: bool = False,
) -> tuple[Optional[uuid.UUID], Optional[str], bool]:
    """Validate selected organization context against verified DB memberships and org statuses."""
    normalized_type = org_type_code.strip().lower() if org_type_code and org_type_code.strip() else None

    # Keep Platform Super Admin authentication separate from organization membership login checks
    if user.is_platform_super_admin and organization_id is None:
        return None, None, False

    if not normalized_type and organization_id is None:
        return None, None, False

    if organization_id is not None:
        row = (
            db.query(Organization, OrganizationType)
            .join(OrganizationType, OrganizationType.id == Organization.organization_type_id)
            .filter(Organization.id == organization_id)
            .first()
        )
        if not row:
            _deny_org_context(
                db,
                user,
                client_ip=client_ip,
                reason="Your account is not associated with this organization. Please select the correct organization or request access.",
                org_type_code=normalized_type,
                organization_id=organization_id,
            )
        org, org_type = row
        if normalized_type and org_type.code.lower() != normalized_type:
            _deny_org_context(
                db,
                user,
                client_ip=client_ip,
                reason="Your account is not associated with this organization. Please select the correct organization or request access.",
                org_type_code=normalized_type,
                organization_id=org.id,
            )
        member = (
            db.query(OrganizationMember)
            .filter(
                OrganizationMember.organization_id == org.id,
                OrganizationMember.user_id == user.id,
            )
            .first()
        )
        if not member:
            _deny_org_context(
                db,
                user,
                client_ip=client_ip,
                reason="Your account is not associated with this organization. Please select the correct organization or request access.",
                org_type_code=normalized_type,
                organization_id=org.id,
            )
        if member.status != "ACTIVE":
            _deny_org_context(
                db,
                user,
                client_ip=client_ip,
                reason="Your membership for this organization is inactive or has been revoked. Please contact your organization administrator.",
                org_type_code=org_type.code,
                organization_id=org.id,
            )
        if org.status == "SUSPENDED":
            _deny_org_context(
                db,
                user,
                client_ip=client_ip,
                reason="This organization is currently suspended. Operational access is blocked while historical data is preserved.",
                org_type_code=org_type.code,
                organization_id=org.id,
            )
        if org.status in ("REJECTED", "INACTIVE"):
            _deny_org_context(
                db,
                user,
                client_ip=client_ip,
                reason="This organization is inactive or its registration was not approved.",
                org_type_code=org_type.code,
                organization_id=org.id,
            )
        if org.status == "PENDING_APPROVAL" and (require_active_org_for_switch or member.role_code != "org_admin"):
            _deny_org_context(
                db,
                user,
                client_ip=client_ip,
                reason="This organization is awaiting Platform Super Admin approval before operational use.",
                org_type_code=org_type.code,
                organization_id=org.id,
            )
        return org.id, org_type.code, False

    # Validate selected organization type code against DB catalog and user memberships
    org_type = (
        db.query(OrganizationType)
        .filter(
            func.lower(OrganizationType.code) == normalized_type,
            OrganizationType.is_active.is_(True),
        )
        .first()
    )
    if not org_type:
        _deny_org_context(
            db,
            user,
            client_ip=client_ip,
            reason="The selected organization type is invalid or inactive. Please choose a valid organization.",
            org_type_code=normalized_type,
        )

    all_memberships = (
        db.query(OrganizationMember, Organization)
        .join(Organization, Organization.id == OrganizationMember.organization_id)
        .filter(OrganizationMember.user_id == user.id)
        .order_by(OrganizationMember.joined_at.asc())
        .all()
    )

    # Scenario D: authenticated user has zero organization memberships -> allow onboarding only, no org access
    if len(all_memberships) == 0:
        return None, None, True

    matching = [(m, o) for m, o in all_memberships if o.organization_type_id == org_type.id]
    if not matching:
        _deny_org_context(
            db,
            user,
            client_ip=client_ip,
            reason="Your account is not associated with this organization. Please select the correct organization or request access.",
            org_type_code=org_type.code,
        )

    active_valid = [(m, o) for m, o in matching if m.status == "ACTIVE" and o.status == "ACTIVE"]
    if active_valid:
        return active_valid[0][1].id, org_type.code, False

    pending_creator = [
        (m, o)
        for m, o in matching
        if m.status == "ACTIVE" and o.status == "PENDING_APPROVAL" and m.role_code == "org_admin"
    ]
    if pending_creator:
        return pending_creator[0][1].id, org_type.code, False

    for m, o in matching:
        if m.status == "ACTIVE" and o.status == "SUSPENDED":
            _deny_org_context(
                db,
                user,
                client_ip=client_ip,
                reason="This organization is currently suspended. Operational access is blocked while historical data is preserved.",
                org_type_code=org_type.code,
                organization_id=o.id,
            )
    for m, o in matching:
        if m.status == "ACTIVE" and o.status in ("REJECTED", "INACTIVE"):
            _deny_org_context(
                db,
                user,
                client_ip=client_ip,
                reason="This organization is inactive or its registration was not approved.",
                org_type_code=org_type.code,
                organization_id=o.id,
            )
    for m, o in matching:
        if m.status == "ACTIVE" and o.status == "PENDING_APPROVAL":
            _deny_org_context(
                db,
                user,
                client_ip=client_ip,
                reason="This organization is awaiting Platform Super Admin approval before operational use.",
                org_type_code=org_type.code,
                organization_id=o.id,
            )

    _deny_org_context(
        db,
        user,
        client_ip=client_ip,
        reason="Your membership for this organization is inactive or has been revoked. Please contact your organization administrator.",
        org_type_code=org_type.code,
        organization_id=matching[0][1].id,
    )
    return None, None, False


@router.post("/login", response_model=AuthResponse)
def login_user(payload: LoginRequest, request: Request, db: Session = Depends(get_db)):
    settings = get_settings()
    if settings.is_supabase_auth:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Supabase Auth is enabled; sign in via Supabase client SDK.",
        )

    client_ip = request.client.host if request.client else "unknown"
    if not rate_limiter.allow(f"login:{client_ip}", limit=25, window_seconds=60):
        raise HTTPException(status_code=429, detail="Too many login attempts. Please wait a minute.")

    normalized_email = payload.email.strip().lower()
    user = db.query(Profile).filter(Profile.email == normalized_email).first()
    if not user or not verify_password(payload.password, user.password_hash):
        if user:
            user.failed_login_attempts = int(user.failed_login_attempts or 0) + 1
            user.last_failed_login_at = datetime.now(timezone.utc)
            db.commit()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your account is deactivated. Contact an administrator.",
        )

    auth_org_id, auth_org_type_code, requires_onboarding = _validate_and_resolve_org_context(
        db,
        user,
        payload.org_type_code,
        payload.organization_id,
        client_ip=client_ip,
    )

    user.last_login_at = datetime.now(timezone.utc)
    user.failed_login_attempts = 0
    resolved_platform_role = user.platform_role or ("super_admin" if user.role == "admin" else "user")

    record_audit_log(
        db,
        actor_user_id=user.id,
        actor_role="super_admin" if user.is_platform_super_admin else user.role,
        organization_id=auth_org_id,
        action="USER_LOGIN",
        entity_type="profile",
        entity_id=str(user.id),
        details={
            "org_type_code": auth_org_type_code,
            "requires_onboarding": requires_onboarding,
        },
        ip_address=client_ip,
    )
    db.commit()
    db.refresh(user)

    token = create_access_token(
        str(user.id),
        user.email,
        user.role,
        token_version=user.token_version or 1,
        platform_role=resolved_platform_role,
        org_id=str(auth_org_id) if auth_org_id else None,
    )
    return AuthResponse(
        access_token=token,
        auth_provider="local",
        user=serialize_profile_with_memberships(db, user),
        authorized_organization_id=auth_org_id,
        authorized_org_type_code=auth_org_type_code,
        requires_onboarding=requires_onboarding,
    )


@router.post("/validate-organization", response_model=AuthResponse)
def validate_organization_context(
    payload: OrganizationContextSelectRequest,
    request: Request,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Validate selected organization context for an authenticated Supabase/OAuth session and issue an org-scoped token."""
    client_ip = request.client.host if request.client else "unknown"
    auth_org_id, auth_org_type_code, requires_onboarding = _validate_and_resolve_org_context(
        db,
        current_user,
        payload.org_type_code,
        payload.organization_id,
        client_ip=client_ip,
    )

    if not payload.org_type_code and payload.organization_id is None and not current_user.is_platform_super_admin:
        all_memberships = (
            db.query(OrganizationMember, Organization)
            .join(Organization, Organization.id == OrganizationMember.organization_id)
            .filter(OrganizationMember.user_id == current_user.id)
            .order_by(OrganizationMember.joined_at.asc())
            .all()
        )
        if not all_memberships:
            requires_onboarding = True
        else:
            active_mems = [
                (m, o)
                for m, o in all_memberships
                if m.status == "ACTIVE"
                and (o.status == "ACTIVE" or (o.status == "PENDING_APPROVAL" and m.role_code == "org_admin"))
            ]
            if active_mems:
                auth_org_id = active_mems[0][1].id
            else:
                _deny_org_context(
                    db,
                    current_user,
                    client_ip=client_ip,
                    reason="No active organization membership was found for your account.",
                )

    current_user.last_login_at = datetime.now(timezone.utc)
    current_user.failed_login_attempts = 0
    resolved_platform_role = (
        current_user.platform_role or ("super_admin" if current_user.role == "admin" else "user")
    )
    auth_method = getattr(current_user, "_auth_method", "credentials")
    record_audit_log(
        db,
        actor_user_id=current_user.id,
        actor_role="super_admin" if current_user.is_platform_super_admin else current_user.role,
        organization_id=auth_org_id,
        action="USER_OAUTH_LOGIN" if auth_method == "oauth" else "USER_LOGIN",
        entity_type="profile",
        entity_id=str(current_user.id),
        details={
            "auth_method": auth_method,
            "org_type_code": auth_org_type_code,
            "requires_onboarding": requires_onboarding,
        },
        ip_address=client_ip,
    )
    db.commit()
    db.refresh(current_user)

    settings = get_settings()
    token = create_access_token(
        str(current_user.id),
        current_user.email,
        current_user.role,
        token_version=current_user.token_version or 1,
        platform_role=resolved_platform_role,
        org_id=str(auth_org_id) if auth_org_id else None,
    )
    return AuthResponse(
        access_token=token,
        auth_provider="supabase" if settings.is_supabase_auth else "local",
        user=serialize_profile_with_memberships(db, current_user),
        authorized_organization_id=auth_org_id,
        authorized_org_type_code=auth_org_type_code,
        requires_onboarding=requires_onboarding,
    )


@router.post("/switch-organization", response_model=AuthResponse)
def switch_organization_context(
    payload: OrganizationContextSelectRequest,
    request: Request,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Re-validate organization membership and issue a freshly scoped session token for the target organization."""
    if payload.organization_id is None:
        raise HTTPException(status_code=400, detail="Target organization_id is required.")

    client_ip = request.client.host if request.client else "unknown"
    auth_org_id, auth_org_type_code, requires_onboarding = _validate_and_resolve_org_context(
        db,
        current_user,
        payload.org_type_code,
        payload.organization_id,
        client_ip=client_ip,
        require_active_org_for_switch=True,
    )

    resolved_platform_role = (
        current_user.platform_role or ("super_admin" if current_user.role == "admin" else "user")
    )
    record_audit_log(
        db,
        actor_user_id=current_user.id,
        actor_role="super_admin" if current_user.is_platform_super_admin else current_user.role,
        organization_id=auth_org_id,
        action="ORG_CONTEXT_SWITCHED",
        entity_type="organization",
        entity_id=str(auth_org_id),
        details={"org_type_code": auth_org_type_code},
        ip_address=client_ip,
    )
    db.commit()

    settings = get_settings()
    token = create_access_token(
        str(current_user.id),
        current_user.email,
        current_user.role,
        token_version=current_user.token_version or 1,
        platform_role=resolved_platform_role,
        org_id=str(auth_org_id) if auth_org_id else None,
    )
    return AuthResponse(
        access_token=token,
        auth_provider="supabase" if settings.is_supabase_auth else "local",
        user=serialize_profile_with_memberships(db, current_user),
        authorized_organization_id=auth_org_id,
        authorized_org_type_code=auth_org_type_code,
        requires_onboarding=requires_onboarding,
    )


@router.post("/logout")
def logout_user(current_user: Profile = Depends(get_current_user), db: Session = Depends(get_db)):
    record_audit_log(
        db,
        actor_user_id=current_user.id,
        actor_role=current_user.role,
        action="USER_LOGOUT",
        entity_type="profile",
        entity_id=str(current_user.id),
    )
    db.commit()
    return {"message": "Logged out successfully."}


@router.post("/forgot-password")
def forgot_password(payload: ForgotPasswordRequest, db: Session = Depends(get_db)):
    """Generate a time-limited reset token in local mode (Supabase handles email recovery directly)."""
    settings = get_settings()
    normalized_email = payload.email.strip().lower()
    user = db.query(Profile).filter(Profile.email == normalized_email).first()

    # Never reveal whether an email exists in production-style message
    response = {
        "message": (
            "If an account exists for that email, password recovery instructions have been prepared."
        )
    }

    if user and not settings.is_supabase_auth:
        raw_token = secrets.token_urlsafe(24)
        user.reset_token_hash = hashlib.sha256(raw_token.encode("utf-8")).hexdigest()
        user.reset_token_expires_at = datetime.now(timezone.utc) + timedelta(minutes=30)
        record_audit_log(
            db,
            actor_user_id=user.id,
            actor_role=user.role,
            action="PASSWORD_RESET_REQUESTED",
            entity_type="profile",
            entity_id=str(user.id),
        )
        db.commit()
        if settings.environment == "development":
            response["dev_reset_token"] = raw_token

    return response


@router.post("/reset-password")
def reset_password(payload: ResetPasswordRequest, db: Session = Depends(get_db)):
    token_hash = hashlib.sha256(payload.token.encode("utf-8")).hexdigest()
    user = db.query(Profile).filter(Profile.reset_token_hash == token_hash).first()
    now = datetime.now(timezone.utc)
    if not user or not user.reset_token_expires_at:
        raise HTTPException(status_code=400, detail="Invalid or expired password reset token.")

    exp = (
        user.reset_token_expires_at
        if user.reset_token_expires_at.tzinfo
        else user.reset_token_expires_at.replace(tzinfo=timezone.utc)
    )
    if exp < now:
        raise HTTPException(status_code=400, detail="Password reset token has expired.")

    user.password_hash = hash_password(payload.new_password)
    user.reset_token_hash = None
    user.reset_token_expires_at = None
    record_audit_log(
        db,
        actor_user_id=user.id,
        actor_role=user.role,
        action="PASSWORD_RESET_COMPLETED",
        entity_type="profile",
        entity_id=str(user.id),
    )
    db.commit()
    return {"message": "Password has been reset successfully. You may now sign in."}


@router.get("/me", response_model=ProfileOut)
def get_my_profile(current_user: Profile = Depends(get_current_user), db: Session = Depends(get_db)):
    return serialize_profile_with_memberships(db, current_user)


@router.put("/me", response_model=ProfileOut)
def update_my_profile(
    payload: ProfileUpdateRequest,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    for field in (
        "full_name",
        "phone",
        "organization",
        "district",
        "state",
        "email_notifications_enabled",
        "preferred_unit_system",
    ):
        val = getattr(payload, field)
        if val is not None:
            setattr(current_user, field, val)

    record_audit_log(
        db,
        actor_user_id=current_user.id,
        actor_role=current_user.role,
        action="PROFILE_UPDATED",
        entity_type="profile",
        entity_id=str(current_user.id),
    )
    db.commit()
    db.refresh(current_user)
    return serialize_profile_with_memberships(db, current_user)

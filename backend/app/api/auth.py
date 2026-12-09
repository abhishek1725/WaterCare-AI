"""Authentication and profile endpoints (Local dev mode + Supabase Auth integration)."""

import hashlib
import secrets
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, status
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
from app.models.entities import Profile
from app.schemas.schemas import (
    AuthResponse,
    ForgotPasswordRequest,
    LoginRequest,
    ProfileOut,
    ProfileUpdateRequest,
    RegisterRequest,
    ResetPasswordRequest,
)
from app.services.audit_service import record_audit_log

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


@router.get("/config")
def get_auth_config():
    """Public auth configuration for the frontend (never exposes service-role secrets)."""
    settings = get_settings()
    return {
        "auth_provider": "supabase" if settings.is_supabase_auth else "local",
        "supabase_url": settings.supabase_url if settings.is_supabase_auth else None,
        "supabase_anon_key": settings.supabase_anon_key if settings.is_supabase_auth else None,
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

    token = create_access_token(str(user.id), user.email, user.role)
    return AuthResponse(
        access_token=token,
        auth_provider="local",
        user=ProfileOut.model_validate(user),
    )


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
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your account is deactivated. Contact an administrator.",
        )

    record_audit_log(
        db,
        actor_user_id=user.id,
        actor_role=user.role,
        action="USER_LOGIN",
        entity_type="profile",
        entity_id=str(user.id),
        ip_address=client_ip,
    )
    db.commit()

    token = create_access_token(str(user.id), user.email, user.role)
    return AuthResponse(
        access_token=token,
        auth_provider="local",
        user=ProfileOut.model_validate(user),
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
def get_my_profile(current_user: Profile = Depends(get_current_user)):
    return current_user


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
    return current_user

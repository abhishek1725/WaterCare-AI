"""FastAPI dependencies for authentication, role checks, and property authorization."""

import uuid
from typing import Optional

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.security import decode_any_token
from app.database.session import get_db
from app.models.entities import House, HouseMember, Profile

bearer_scheme = HTTPBearer(auto_error=False)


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

    profile = db.query(Profile).filter(Profile.id == user_uuid).first()

    # Auto-provision profile on first Supabase login if database trigger was skipped
    if profile is None and payload.get("email"):
        meta = payload.get("user_metadata") or {}
        role = meta.get("role", "owner")
        if role not in ("owner", "tenant"):
            role = "owner"
        profile = Profile(
            id=user_uuid,
            email=payload["email"],
            full_name=meta.get("full_name") or payload["email"].split("@")[0],
            role=role,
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
    if not profile.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This user account is deactivated. Contact an administrator.",
        )
    return profile


def require_roles(*allowed_roles: str):
    """Dependency factory enforcing one of the allowed user roles."""

    def _checker(current_user: Profile = Depends(get_current_user)) -> Profile:
        if current_user.role not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Access restricted to roles: {', '.join(allowed_roles)}.",
            )
        return current_user

    return _checker


def get_authorized_house(
    house_id: uuid.UUID,
    current_user: Profile,
    db: Session,
    *,
    require_owner_or_admin: bool = False,
    require_history_permission: bool = False,
    require_report_permission: bool = False,
) -> House:
    """Fetch a house and verify the current user's access level."""
    house = db.query(House).filter(House.id == house_id).first()
    if house is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="House not found.")

    if current_user.role == "admin":
        return house

    if house.owner_id == current_user.id:
        return house

    if require_owner_or_admin:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the property owner or an administrator can perform this action.",
        )

    membership = (
        db.query(HouseMember)
        .filter(HouseMember.house_id == house_id, HouseMember.user_id == current_user.id)
        .first()
    )
    if membership is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have access to this house.",
        )
    if require_history_permission and not membership.can_view_history:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="History viewing is not enabled for your assignment on this house.",
        )
    if require_report_permission and not membership.can_download_reports:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Report access is not enabled for your assignment on this house.",
        )
    return house

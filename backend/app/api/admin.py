"""Administrator endpoints: user management, access control, audit logs, and demo seeding."""

import uuid

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.core.deps import require_roles
from app.database.session import get_db
from app.models.entities import AuditLog, Profile
from app.schemas.schemas import AdminUserUpdateRequest, AuditLogOut, ProfileOut
from app.services.audit_service import record_audit_log
from app.services.demo_seeder import seed_demo_workspace

router = APIRouter(prefix="/api/admin", tags=["Admin"])


@router.get("/users", response_model=list[ProfileOut])
def list_all_users(
    current_user: Profile = Depends(require_roles("admin")),  # noqa: ARG001
    db: Session = Depends(get_db),
):
    return db.query(Profile).order_by(Profile.created_at.desc()).all()


@router.patch("/users/{user_id}", response_model=ProfileOut)
def update_user_access(
    user_id: uuid.UUID,
    payload: AdminUserUpdateRequest,
    current_user: Profile = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    user = db.query(Profile).filter(Profile.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found.")
    if user.id == current_user.id and payload.is_active is False:
        raise HTTPException(status_code=400, detail="Administrators cannot deactivate themselves.")

    if payload.role is not None:
        user.role = payload.role
    if payload.is_active is not None:
        user.is_active = payload.is_active

    record_audit_log(
        db,
        actor_user_id=current_user.id,
        actor_role=current_user.role,
        action="ADMIN_USER_UPDATED",
        entity_type="profile",
        entity_id=str(user.id),
        details={"role": user.role, "is_active": user.is_active},
    )
    db.commit()
    db.refresh(user)
    return user


@router.get("/audit-logs", response_model=list[AuditLogOut])
def list_audit_logs(
    limit: int = Query(default=100, ge=1, le=500),
    current_user: Profile = Depends(require_roles("admin")),  # noqa: ARG001
    db: Session = Depends(get_db),
):
    return db.query(AuditLog).order_by(AuditLog.created_at.desc()).limit(limit).all()


@router.post("/seed-demo")
def trigger_demo_seed(
    current_user: Profile = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
):
    result = seed_demo_workspace(db)
    record_audit_log(
        db,
        actor_user_id=current_user.id,
        actor_role=current_user.role,
        action="DEMO_DATA_SEEDED",
        entity_type="system",
        details=result,
    )
    db.commit()
    return {"message": "Clearly labelled demonstration records prepared.", "created": result}

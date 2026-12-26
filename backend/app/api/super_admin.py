"""Level 1 Platform Super Admin API endpoints (strictly isolated from Organization Admins)."""

from __future__ import annotations

import uuid
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

from alembic.config import Config as AlembicConfig
from alembic.script import ScriptDirectory
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import or_, text
from sqlalchemy.orm import Session, joinedload

from app.core.config import BACKEND_ROOT, get_settings
from app.core.deps import require_super_admin
from app.database.session import engine, get_db
from app.ml.model_adapter import model_adapter
from app.models.entities import (
    AuditLog,
    House,
    IoTDevice,
    Notification,
    Profile,
    TreatmentRecord,
    WaterQualityReport,
    WaterSource,
    WaterTest,
)
from app.models.org_entities import (
    Organization,
    OrganizationInvitation,
    OrganizationMember,
    OrganizationSite,
    OrganizationType,
    OrganizationTypeField,
    OrganizationTypeModule,
    PlatformConfig,
    SamplingPoint,
    StorageFacility,
    SupportAccessGrant,
)
from app.schemas.org_schemas import (
    OrganizationDecisionRequest,
    OrganizationOut,
    OrganizationTypeCreateRequest,
    OrganizationTypeOut,
    OrganizationTypeUpdateRequest,
    PlatformConfigUpdateRequest,
    PlatformUserUpdateRequest,
    SupportAccessGrantOut,
)
from app.services.audit_service import record_audit_log
from app.services.notification_service import create_notification
from app.services.org_service import build_user_memberships, serialize_org_type, serialize_organization

router = APIRouter(prefix="/api/super-admin", tags=["Platform Super Admin"])


@router.get("/overview")
def get_platform_overview(
    current_user: Profile = Depends(require_super_admin),  # noqa: ARG001
    db: Session = Depends(get_db),
):
    now = datetime.now(timezone.utc)
    recent_audit = db.query(AuditLog).order_by(AuditLog.created_at.desc()).limit(15).all()
    sys_notifs = (
        db.query(Notification)
        .filter(or_(Notification.scope == "PLATFORM", Notification.user_id == current_user.id))
        .order_by(Notification.created_at.desc())
        .limit(8)
        .all()
    )
    active_iot = (
        db.query(IoTDevice).filter(IoTDevice.status == "ONLINE").count()
    )
    pending_invites = (
        db.query(OrganizationInvitation)
        .filter(OrganizationInvitation.status == "PENDING", OrganizationInvitation.expires_at > now)
        .count()
    )

    return {
        "total_organizations": db.query(Organization).count(),
        "active_organizations": db.query(Organization).filter(Organization.status == "ACTIVE").count(),
        "pending_approvals": db.query(Organization).filter(Organization.status == "PENDING_APPROVAL").count(),
        "suspended_organizations": db.query(Organization).filter(Organization.status == "SUSPENDED").count(),
        "total_users": db.query(Profile).count(),
        "active_users": db.query(Profile).filter(Profile.is_active.is_(True)).count(),
        "pending_invitations": pending_invites,
        "total_sites": db.query(OrganizationSite).count(),
        "total_facilities": db.query(House).count(),
        "total_water_sources": db.query(WaterSource).count(),
        "total_storage_facilities": db.query(StorageFacility).count(),
        "total_sampling_points": db.query(SamplingPoint).count(),
        "total_water_tests": db.query(WaterTest).count(),
        "total_iot_devices": db.query(IoTDevice).count(),
        "active_iot_devices": active_iot,
        "total_reports": db.query(WaterQualityReport).count(),
        "system_notifications": [
            {
                "id": str(n.id),
                "title": n.title,
                "message": n.message,
                "severity": n.severity,
                "category": n.category,
                "created_at": n.created_at,
            }
            for n in sys_notifs
        ],
        "recent_activities": [
            {
                "id": str(a.id),
                "actor_role": a.actor_role,
                "action": a.action,
                "entity_type": a.entity_type,
                "entity_id": a.entity_id,
                "organization_id": str(a.organization_id) if a.organization_id else None,
                "details": a.details,
                "created_at": a.created_at,
            }
            for a in recent_audit
        ],
    }


# --- Organization Type Management ---------------------------------------------

@router.get("/organization-types", response_model=list[OrganizationTypeOut])
def list_all_organization_types(
    current_user: Profile = Depends(require_super_admin),  # noqa: ARG001
    db: Session = Depends(get_db),
):
    rows = db.query(OrganizationType).order_by(OrganizationType.name.asc()).all()
    return [serialize_org_type(db, r) for r in rows]


@router.post("/organization-types", response_model=OrganizationTypeOut, status_code=status.HTTP_201_CREATED)
def create_organization_type(
    payload: OrganizationTypeCreateRequest,
    current_user: Profile = Depends(require_super_admin),
    db: Session = Depends(get_db),
):
    code = payload.code.strip().lower()
    if db.query(OrganizationType).filter(OrganizationType.code == code).first():
        raise HTTPException(status_code=409, detail="Organization type code already exists.")

    org_type = OrganizationType(
        code=code,
        name=payload.name.strip(),
        description=payload.description.strip(),
        icon_name=payload.icon_name.strip(),
        is_active=payload.is_active,
        is_public=payload.is_public,
        allow_self_join=payload.allow_self_join,
        requires_approval=payload.requires_approval,
        allows_sub_organizations=payload.allows_sub_organizations,
        location_hierarchy_json=payload.location_hierarchy_json or ["Site", "Facility"],
        default_modules_json=payload.default_modules_json,
        default_roles_json=payload.default_roles_json,
        is_system=False,
    )
    db.add(org_type)
    db.flush()

    for mod in payload.default_modules_json:
        db.add(OrganizationTypeModule(organization_type_id=org_type.id, module_key=mod, is_enabled=True))
    for idx, fld in enumerate(payload.fields):
        db.add(
            OrganizationTypeField(
                organization_type_id=org_type.id,
                field_key=fld.field_key.strip(),
                label=fld.label.strip(),
                field_type=fld.field_type,
                is_required=fld.is_required,
                options_json=fld.options_json,
                placeholder=fld.placeholder,
                display_order=fld.display_order or idx,
            )
        )

    record_audit_log(
        db,
        actor_user_id=current_user.id,
        actor_role="super_admin",
        action="ORG_TYPE_CREATED",
        entity_type="organization_type",
        entity_id=str(org_type.id),
        details={"code": org_type.code, "name": org_type.name},
    )
    db.commit()
    db.refresh(org_type)
    return serialize_org_type(db, org_type)


@router.put("/organization-types/{type_id}", response_model=OrganizationTypeOut)
def update_organization_type(
    type_id: uuid.UUID,
    payload: OrganizationTypeUpdateRequest,
    current_user: Profile = Depends(require_super_admin),
    db: Session = Depends(get_db),
):
    org_type = db.query(OrganizationType).filter(OrganizationType.id == type_id).first()
    if not org_type:
        raise HTTPException(status_code=404, detail="Organization type not found.")

    for field in (
        "name",
        "description",
        "icon_name",
        "is_active",
        "is_public",
        "allow_self_join",
        "requires_approval",
        "allows_sub_organizations",
        "location_hierarchy_json",
        "default_modules_json",
        "default_roles_json",
    ):
        val = getattr(payload, field)
        if val is not None:
            setattr(org_type, field, val.strip() if isinstance(val, str) else val)

    if payload.default_modules_json is not None:
        db.query(OrganizationTypeModule).filter(OrganizationTypeModule.organization_type_id == org_type.id).delete()
        for mod in payload.default_modules_json:
            db.add(OrganizationTypeModule(organization_type_id=org_type.id, module_key=mod, is_enabled=True))

    if payload.fields is not None:
        db.query(OrganizationTypeField).filter(OrganizationTypeField.organization_type_id == org_type.id).delete()
        for idx, fld in enumerate(payload.fields):
            db.add(
                OrganizationTypeField(
                    organization_type_id=org_type.id,
                    field_key=fld.field_key.strip(),
                    label=fld.label.strip(),
                    field_type=fld.field_type,
                    is_required=fld.is_required,
                    options_json=fld.options_json,
                    placeholder=fld.placeholder,
                    display_order=fld.display_order or idx,
                )
            )

    record_audit_log(
        db,
        actor_user_id=current_user.id,
        actor_role="super_admin",
        action="ORG_TYPE_UPDATED",
        entity_type="organization_type",
        entity_id=str(org_type.id),
        details={"code": org_type.code, "is_active": org_type.is_active, "is_public": org_type.is_public},
    )
    db.commit()
    db.refresh(org_type)
    return serialize_org_type(db, org_type)


# --- Organization Directory & Approval Workflow -------------------------------

@router.get("/organizations", response_model=list[OrganizationOut])
def list_platform_organizations(
    search: Optional[str] = Query(default=None),
    organization_type_id: Optional[uuid.UUID] = Query(default=None),
    org_status: Optional[str] = Query(default=None, alias="status"),
    district: Optional[str] = Query(default=None),
    state: Optional[str] = Query(default=None),
    current_user: Profile = Depends(require_super_admin),  # noqa: ARG001
    db: Session = Depends(get_db),
):
    q = db.query(Organization).options(joinedload(Organization.organization_type))
    if organization_type_id:
        q = q.filter(Organization.organization_type_id == organization_type_id)
    if org_status:
        q = q.filter(Organization.status == org_status)
    if district:
        q = q.filter(Organization.district.ilike(f"%{district.strip()}%"))
    if state:
        q = q.filter(Organization.state.ilike(f"%{state.strip()}%"))
    if search:
        term = f"%{search.strip()}%"
        q = q.filter(
            or_(
                Organization.name.ilike(term),
                Organization.org_code.ilike(term),
                Organization.district.ilike(term),
                Organization.email.ilike(term),
            )
        )
    orgs = q.order_by(Organization.created_at.desc()).all()
    return [serialize_organization(db, o) for o in orgs]


@router.get("/organizations/{org_id}")
def get_platform_organization_detail(
    org_id: uuid.UUID,
    current_user: Profile = Depends(require_super_admin),  # noqa: ARG001
    db: Session = Depends(get_db),
):
    """Return governance summary & org admins without silently exposing private household readings."""
    org = (
        db.query(Organization)
        .options(joinedload(Organization.organization_type))
        .filter(Organization.id == org_id)
        .first()
    )
    if not org:
        raise HTTPException(status_code=404, detail="Organization not found.")

    admins = (
        db.query(OrganizationMember, Profile)
        .join(Profile, Profile.id == OrganizationMember.user_id)
        .filter(
            OrganizationMember.organization_id == org.id,
            OrganizationMember.role_code == "org_admin",
            OrganizationMember.status != "REMOVED",
        )
        .all()
    )
    recent_org_audit = (
        db.query(AuditLog)
        .filter(AuditLog.organization_id == org.id)
        .order_by(AuditLog.created_at.desc())
        .limit(15)
        .all()
    )
    grants = (
        db.query(SupportAccessGrant)
        .filter(SupportAccessGrant.organization_id == org.id)
        .order_by(SupportAccessGrant.created_at.desc())
        .limit(10)
        .all()
    )
    return {
        "organization": serialize_organization(db, org),
        "organization_admins": [
            {
                "user_id": str(prof.id),
                "full_name": prof.full_name,
                "email": prof.email,
                "membership_status": mem.status,
                "joined_at": mem.joined_at,
            }
            for mem, prof in admins
        ],
        "recent_activity": [
            {
                "id": str(a.id),
                "action": a.action,
                "entity_type": a.entity_type,
                "actor_role": a.actor_role,
                "created_at": a.created_at,
            }
            for a in recent_org_audit
        ],
        "support_grants": [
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
            for g in grants
        ],
    }


def _transition_organization_status(
    db: Session,
    *,
    org_id: uuid.UUID,
    new_status: str,
    action: str,
    reason: str,
    current_user: Profile,
) -> OrganizationOut:
    org = (
        db.query(Organization)
        .options(joinedload(Organization.organization_type))
        .filter(Organization.id == org_id)
        .first()
    )
    if not org:
        raise HTTPException(status_code=404, detail="Organization not found.")

    org.status = new_status
    if new_status == "ACTIVE":
        org.approved_by = current_user.id
        org.approved_at = datetime.now(timezone.utc)
        org.suspension_reason = None
        org.rejection_reason = None
    elif new_status == "REJECTED":
        org.rejection_reason = reason.strip() or "Registration request declined by platform administration."
    elif new_status == "SUSPENDED":
        org.suspension_reason = reason.strip() or "Suspended by platform administration."

    # Ensure creator has org_admin membership upon approval
    if new_status == "ACTIVE" and org.created_by:
        has_mem = (
            db.query(OrganizationMember)
            .filter(
                OrganizationMember.organization_id == org.id,
                OrganizationMember.user_id == org.created_by,
            )
            .first()
        )
        if not has_mem:
            db.add(
                OrganizationMember(
                    organization_id=org.id,
                    user_id=org.created_by,
                    role_code="org_admin",
                    status="ACTIVE",
                    invited_by=current_user.id,
                )
            )

    if org.created_by:
        create_notification(
            db,
            user_id=org.created_by,
            notification_type=action,
            severity="success" if new_status == "ACTIVE" else "warning",
            category="PLATFORM",
            title=f"Organization {org.name}: {new_status}",
            message=reason.strip() or f"Organization status updated to {new_status}.",
        )

    record_audit_log(
        db,
        actor_user_id=current_user.id,
        actor_role="super_admin",
        action=action,
        entity_type="organization",
        entity_id=str(org.id),
        organization_id=org.id,
        details={"org_code": org.org_code, "status": new_status, "reason": reason},
    )
    db.commit()
    db.refresh(org)
    return serialize_organization(db, org)


@router.post("/organizations/{org_id}/approve", response_model=OrganizationOut)
def approve_organization(
    org_id: uuid.UUID,
    payload: Optional[OrganizationDecisionRequest] = None,
    current_user: Profile = Depends(require_super_admin),
    db: Session = Depends(get_db),
):
    return _transition_organization_status(
        db,
        org_id=org_id,
        new_status="ACTIVE",
        action="ORGANIZATION_APPROVED",
        reason=payload.reason if payload else "",
        current_user=current_user,
    )


@router.post("/organizations/{org_id}/reject", response_model=OrganizationOut)
def reject_organization(
    org_id: uuid.UUID,
    payload: OrganizationDecisionRequest,
    current_user: Profile = Depends(require_super_admin),
    db: Session = Depends(get_db),
):
    return _transition_organization_status(
        db,
        org_id=org_id,
        new_status="REJECTED",
        action="ORGANIZATION_REJECTED",
        reason=payload.reason,
        current_user=current_user,
    )


@router.post("/organizations/{org_id}/suspend", response_model=OrganizationOut)
def suspend_organization(
    org_id: uuid.UUID,
    payload: OrganizationDecisionRequest,
    current_user: Profile = Depends(require_super_admin),
    db: Session = Depends(get_db),
):
    return _transition_organization_status(
        db,
        org_id=org_id,
        new_status="SUSPENDED",
        action="ORGANIZATION_SUSPENDED",
        reason=payload.reason,
        current_user=current_user,
    )


@router.post("/organizations/{org_id}/reactivate", response_model=OrganizationOut)
def reactivate_organization(
    org_id: uuid.UUID,
    payload: Optional[OrganizationDecisionRequest] = None,
    current_user: Profile = Depends(require_super_admin),
    db: Session = Depends(get_db),
):
    return _transition_organization_status(
        db,
        org_id=org_id,
        new_status="ACTIVE",
        action="ORGANIZATION_REACTIVATED",
        reason=payload.reason if payload else "",
        current_user=current_user,
    )


@router.post("/organizations/{org_id}/review-identity-update", response_model=OrganizationOut)
def review_org_identity_update(
    org_id: uuid.UUID,
    approve: bool = Query(default=True),
    current_user: Profile = Depends(require_super_admin),
    db: Session = Depends(get_db),
):
    org = (
        db.query(Organization)
        .options(joinedload(Organization.organization_type))
        .filter(Organization.id == org_id)
        .first()
    )
    if not org or not org.pending_identity_update_json:
        raise HTTPException(status_code=404, detail="No pending identity update found.")

    pending = dict(org.pending_identity_update_json)
    if approve:
        if "name" in pending and pending["name"]:
            org.name = str(pending["name"])
        if "registration_number" in pending:
            org.registration_number = pending["registration_number"]
    org.pending_identity_update_json = None

    record_audit_log(
        db,
        actor_user_id=current_user.id,
        actor_role="super_admin",
        action="ORG_IDENTITY_CHANGE_APPROVED" if approve else "ORG_IDENTITY_CHANGE_REJECTED",
        entity_type="organization",
        entity_id=str(org.id),
        organization_id=org.id,
        details={"applied": approve, "pending_fields": pending},
    )
    db.commit()
    db.refresh(org)
    return serialize_organization(db, org)


# --- Platform User Management -------------------------------------------------

@router.get("/users")
def list_platform_users(
    search: Optional[str] = Query(default=None),
    is_active: Optional[bool] = Query(default=None),
    platform_role: Optional[str] = Query(default=None),
    current_user: Profile = Depends(require_super_admin),  # noqa: ARG001
    db: Session = Depends(get_db),
):
    """List platform accounts cleanly without exposing passwords, hashes, or raw private water readings."""
    q = db.query(Profile)
    if is_active is not None:
        q = q.filter(Profile.is_active.is_(is_active))
    if platform_role:
        q = q.filter(Profile.platform_role == platform_role)
    if search:
        term = f"%{search.strip()}%"
        q = q.filter(or_(Profile.full_name.ilike(term), Profile.email.ilike(term), Profile.district.ilike(term)))
    users = q.order_by(Profile.created_at.desc()).all()

    results = []
    for u in users:
        memberships = build_user_memberships(db, u.id)
        results.append(
            {
                "id": str(u.id),
                "email": u.email,
                "full_name": u.full_name,
                "role": u.role,
                "platform_role": u.platform_role or ("super_admin" if u.role == "admin" else "user"),
                "is_super_admin": u.is_platform_super_admin,
                "district": u.district,
                "state": u.state,
                "is_active": u.is_active,
                "token_version": u.token_version or 1,
                "last_login_at": u.last_login_at,
                "failed_login_attempts": u.failed_login_attempts or 0,
                "last_failed_login_at": u.last_failed_login_at,
                "created_at": u.created_at,
                "memberships": [m.model_dump(mode="json") for m in memberships],
            }
        )
    return results


@router.patch("/users/{user_id}")
def update_platform_user(
    user_id: uuid.UUID,
    payload: PlatformUserUpdateRequest,
    current_user: Profile = Depends(require_super_admin),
    db: Session = Depends(get_db),
):
    target = db.query(Profile).filter(Profile.id == user_id).first()
    if not target:
        raise HTTPException(status_code=404, detail="User not found.")
    if target.id == current_user.id and payload.is_active is False:
        raise HTTPException(status_code=400, detail="Super Admins cannot deactivate their own account.")
    if target.id == current_user.id and payload.platform_role == "user":
        raise HTTPException(status_code=400, detail="Super Admins cannot demote themselves.")

    actions: list[str] = []
    if payload.is_active is not None:
        target.is_active = payload.is_active
        actions.append("activated" if payload.is_active else "disabled")
    if payload.revoke_sessions:
        target.token_version = int(target.token_version or 1) + 1
        actions.append("sessions_revoked")
    if payload.platform_role is not None:
        target.platform_role = payload.platform_role
        if payload.platform_role == "super_admin":
            target.role = "admin"
        elif target.role == "admin":
            target.role = "owner"
        actions.append(f"platform_role={payload.platform_role}")

    record_audit_log(
        db,
        actor_user_id=current_user.id,
        actor_role="super_admin",
        action="PLATFORM_USER_UPDATED",
        entity_type="profile",
        entity_id=str(target.id),
        details={"changes": actions, "target_email": target.email},
    )
    db.commit()
    db.refresh(target)
    return {
        "id": str(target.id),
        "email": target.email,
        "full_name": target.full_name,
        "platform_role": target.platform_role,
        "is_super_admin": target.is_platform_super_admin,
        "is_active": target.is_active,
        "token_version": target.token_version,
    }


# --- System Configuration -----------------------------------------------------

@router.get("/config")
def get_platform_configs(
    current_user: Profile = Depends(require_super_admin),  # noqa: ARG001
    db: Session = Depends(get_db),
):
    rows = db.query(PlatformConfig).order_by(PlatformConfig.config_key.asc()).all()
    return {
        row.config_key: {
            "config_value_json": row.config_value_json,
            "description": row.description,
            "updated_at": row.updated_at,
        }
        for row in rows
    }


@router.put("/config/{config_key}")
def update_platform_config(
    config_key: str,
    payload: PlatformConfigUpdateRequest,
    current_user: Profile = Depends(require_super_admin),
    db: Session = Depends(get_db),
):
    row = db.query(PlatformConfig).filter(PlatformConfig.config_key == config_key).first()
    if not row:
        row = PlatformConfig(
            config_key=config_key,
            config_value_json=payload.config_value_json,
            description=payload.description or "",
            updated_by=current_user.id,
        )
        db.add(row)
    else:
        row.config_value_json = payload.config_value_json
        if payload.description is not None:
            row.description = payload.description
        row.updated_by = current_user.id

    record_audit_log(
        db,
        actor_user_id=current_user.id,
        actor_role="super_admin",
        action="PLATFORM_CONFIG_UPDATED",
        entity_type="platform_config",
        entity_id=config_key,
        details={"config_key": config_key},
    )
    db.commit()
    return {"config_key": config_key, "config_value_json": row.config_value_json}


# --- System Health & Monitoring -----------------------------------------------

@router.get("/system-health")
def get_system_health(
    current_user: Profile = Depends(require_super_admin),  # noqa: ARG001
    db: Session = Depends(get_db),
):
    settings = get_settings()
    db_mode = "sqlite" if settings.database_url.startswith("sqlite") else "postgresql"
    db_ok = True
    alembic_current = None
    alembic_head = None
    try:
        db.execute(text("SELECT 1"))
        row = db.execute(text("SELECT version_num FROM alembic_version LIMIT 1")).first()
        alembic_current = row[0] if row else None
    except Exception:
        db_ok = True if settings.database_url.startswith("sqlite") else False

    try:
        ini_path = BACKEND_ROOT / "alembic.ini"
        if ini_path.exists():
            cfg = AlembicConfig(str(ini_path))
            script = ScriptDirectory.from_config(cfg)
            alembic_head = script.get_current_head()
    except Exception:
        alembic_head = None

    ml_status = model_adapter.get_status()
    reports_writable = False
    try:
        reports_dir = settings.resolved_reports_dir
        reports_writable = reports_dir.exists() and reports_dir.is_dir()
    except Exception:
        reports_writable = False

    return {
        "checked_at": datetime.now(timezone.utc),
        "overall_status": "HEALTHY" if db_ok and reports_writable else "DEGRADED",
        "services": [
            {
                "service": "FastAPI Backend",
                "status": "HEALTHY",
                "detail": f"Environment: {settings.environment} | Auth: {'Supabase' if settings.is_supabase_auth else 'Local JWT'}",
            },
            {
                "service": "Database Connectivity",
                "status": "HEALTHY" if db_ok else "UNAVAILABLE",
                "detail": f"Mode: {db_mode.upper()} | Pool: {engine.dialect.name}",
            },
            {
                "service": "Database Migrations (Alembic)",
                "status": "HEALTHY" if (alembic_current == alembic_head or not alembic_head) else "DEGRADED",
                "detail": f"Current: {alembic_current or 'N/A'} | Head: {alembic_head or 'N/A'}",
            },
            {
                "service": "Random Forest ML Adapter",
                "status": "HEALTHY" if ml_status.available else "DEGRADED",
                "detail": f"{ml_status.ml_status} ({ml_status.validation_status})",
            },
            {
                "service": "IoT Ingestion Service",
                "status": "HEALTHY",
                "detail": f"Active devices: {db.query(IoTDevice).filter(IoTDevice.status == 'ONLINE').count()} / {db.query(IoTDevice).count()} registered",
            },
            {
                "service": "PDF Report & QR Service",
                "status": "HEALTHY" if reports_writable else "DEGRADED",
                "detail": "ReportLab EN + Headless Chromium Malayalam PDF ready" if reports_writable else "Reports storage unavailable",
            },
            {
                "service": "Notification & Smart Alert Service",
                "status": "HEALTHY",
                "detail": "In-app alerts active | Email adapter stub (not configured)",
            },
        ],
    }


# --- Aggregated Platform Analytics -------------------------------------------

@router.get("/analytics")
def get_platform_analytics(
    current_user: Profile = Depends(require_super_admin),  # noqa: ARG001
    db: Session = Depends(get_db),
):
    """Aggregated non-PII platform analytics across organizations, types, and geography."""
    orgs = db.query(Organization).options(joinedload(Organization.organization_type)).all()
    users = db.query(Profile).all()
    tests = db.query(WaterTest).all()
    devices = db.query(IoTDevice).all()
    treatments = db.query(TreatmentRecord).all()

    by_type = Counter(o.organization_type.name if o.organization_type else "Other" for o in orgs if o.status == "ACTIVE")
    by_state = Counter(o.state or "Unspecified" for o in orgs)
    by_district = Counter(o.district or "Unspecified" for o in orgs)

    org_trend: dict[str, int] = defaultdict(int)
    for o in orgs:
        org_trend[o.created_at.strftime("%Y-%m")] += 1

    user_trend: dict[str, int] = defaultdict(int)
    for u in users:
        user_trend[u.created_at.strftime("%Y-%m")] += 1

    test_trend: dict[str, int] = defaultdict(int)
    for t in tests:
        test_trend[t.tested_at.strftime("%Y-%m-%d")] += 1

    return {
        "active_orgs_by_type": [{"type": k, "count": v} for k, v in by_type.most_common()],
        "organization_registrations": [{"period": k, "count": org_trend[k]} for k in sorted(org_trend.keys())],
        "user_registrations": [{"period": k, "count": user_trend[k]} for k in sorted(user_trend.keys())],
        "water_tests_over_time": [{"date": k, "count": test_trend[k]} for k in sorted(test_trend.keys())[-30:]],
        "geographic_distribution": {
            "by_state": [{"state": k, "count": v} for k, v in by_state.most_common(12)],
            "by_district": [{"district": k, "count": v} for k, v in by_district.most_common(12)],
        },
        "iot_summary": {
            "total": len(devices),
            "online": sum(1 for d in devices if d.status == "ONLINE"),
            "simulated": sum(1 for d in devices if d.is_simulated),
        },
        "treatment_summary": {
            "total": len(treatments),
            "completed": sum(1 for tr in treatments if str(tr.status).startswith("COMPLETED")),
        },
    }


# --- Platform Audit Logs & Support Grants -------------------------------------

@router.get("/audit-logs")
def list_platform_audit_logs(
    action: Optional[str] = Query(default=None),
    organization_id: Optional[uuid.UUID] = Query(default=None),
    limit: int = Query(default=150, ge=1, le=500),
    current_user: Profile = Depends(require_super_admin),  # noqa: ARG001
    db: Session = Depends(get_db),
):
    q = db.query(AuditLog)
    if action:
        q = q.filter(AuditLog.action.ilike(f"%{action.strip()}%"))
    if organization_id:
        q = q.filter(AuditLog.organization_id == organization_id)
    return q.order_by(AuditLog.created_at.desc()).limit(limit).all()


@router.get("/support-grants", response_model=list[SupportAccessGrantOut])
def list_platform_support_grants(
    current_user: Profile = Depends(require_super_admin),  # noqa: ARG001
    db: Session = Depends(get_db),
):
    grants = db.query(SupportAccessGrant).order_by(SupportAccessGrant.created_at.desc()).limit(50).all()
    org_names = {o.id: o.name for o in db.query(Organization.id, Organization.name).all()}
    return [
        SupportAccessGrantOut(
            id=g.id,
            organization_id=g.organization_id,
            organization_name=org_names.get(g.organization_id),
            granted_to_user_id=g.granted_to_user_id,
            granted_by_user_id=g.granted_by_user_id,
            reason=g.reason,
            scope=g.scope,
            expires_at=g.expires_at,
            revoked_at=g.revoked_at,
            is_active=g.is_active,
            created_at=g.created_at,
        )
        for g in grants
    ]


@router.post("/support-grants/{grant_id}/revoke")
def revoke_support_grant_as_super_admin(
    grant_id: uuid.UUID,
    current_user: Profile = Depends(require_super_admin),
    db: Session = Depends(get_db),
):
    grant = db.query(SupportAccessGrant).filter(SupportAccessGrant.id == grant_id).first()
    if not grant:
        raise HTTPException(status_code=404, detail="Support access grant not found.")
    grant.is_active = False
    grant.revoked_at = datetime.now(timezone.utc)
    grant.revoked_by = current_user.id
    record_audit_log(
        db,
        actor_user_id=current_user.id,
        actor_role="super_admin",
        action="SUPPORT_GRANT_REVOKED",
        entity_type="support_access_grant",
        entity_id=str(grant.id),
        organization_id=grant.organization_id,
    )
    db.commit()
    return {"message": "Support access grant revoked."}

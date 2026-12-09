"""House, water source, and tenant membership management endpoints."""

import secrets
import uuid
from datetime import date, datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.core.deps import get_authorized_house, get_current_user, require_roles
from app.database.session import get_db
from app.models.entities import (
    House,
    HouseMember,
    Profile,
    WaterQualityReport,
    WaterSource,
    WaterTest,
)
from app.schemas.schemas import (
    HouseCreateRequest,
    HouseDetailOut,
    HouseMemberAssignRequest,
    HouseMemberOut,
    HouseOut,
    HouseUpdateRequest,
    WaterSourceCreateRequest,
    WaterSourceOut,
)
from app.services.audit_service import record_audit_log
from app.services.notification_service import create_notification

router = APIRouter(prefix="/api/houses", tags=["Houses"])


def _generate_property_id(db: Session) -> str:
    year = datetime.now(timezone.utc).year
    for _ in range(10):
        candidate = f"WC-PROP-{year}-{secrets.token_hex(2).upper()}"
        exists = db.query(House.id).filter(House.property_id == candidate).first()
        if not exists:
            return candidate
    return f"WC-PROP-{year}-{secrets.token_hex(4).upper()}"


@router.post("", response_model=HouseOut, status_code=status.HTTP_201_CREATED)
def create_house(
    payload: HouseCreateRequest,
    current_user: Profile = Depends(require_roles("owner", "admin")),
    db: Session = Depends(get_db),
):
    house = House(
        property_id=_generate_property_id(db),
        owner_id=current_user.id,
        house_name=payload.house_name.strip(),
        owner_name=payload.owner_name.strip(),
        address=payload.address.strip(),
        district=payload.district.strip(),
        state=payload.state.strip(),
        postal_code=payload.postal_code.strip(),
        water_source=payload.water_source,
        description=payload.description.strip(),
        registration_date=payload.registration_date or date.today(),
    )
    db.add(house)
    db.flush()

    default_source = WaterSource(
        house_id=house.id,
        source_name=f"Primary {payload.water_source}",
        source_type=payload.water_source,
        description="Registered primary water source",
        is_primary=True,
    )
    db.add(default_source)

    record_audit_log(
        db,
        actor_user_id=current_user.id,
        actor_role=current_user.role,
        action="HOUSE_CREATED",
        entity_type="house",
        entity_id=str(house.id),
        details={"property_id": house.property_id, "house_name": house.house_name},
    )
    db.commit()
    db.refresh(house)
    return house


@router.get("", response_model=list[HouseOut])
def list_houses(
    search: Optional[str] = Query(default=None),
    water_source: Optional[str] = Query(default=None),
    district: Optional[str] = Query(default=None),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(House)
    if current_user.role == "owner":
        query = query.filter(House.owner_id == current_user.id)
    elif current_user.role == "tenant":
        assigned_ids = (
            db.query(HouseMember.house_id)
            .filter(HouseMember.user_id == current_user.id)
            .subquery()
        )
        query = query.filter(House.id.in_(assigned_ids))

    if search:
        term = f"%{search.strip()}%"
        query = query.filter(
            or_(
                House.house_name.ilike(term),
                House.property_id.ilike(term),
                House.owner_name.ilike(term),
                House.address.ilike(term),
                House.district.ilike(term),
            )
        )
    if water_source:
        query = query.filter(House.water_source == water_source)
    if district:
        query = query.filter(House.district.ilike(f"%{district.strip()}%"))

    return query.order_by(House.created_at.desc()).all()


@router.get("/{house_id}", response_model=HouseDetailOut)
def get_house_detail(
    house_id: uuid.UUID,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    house = get_authorized_house(house_id, current_user, db)
    sources = (
        db.query(WaterSource)
        .filter(WaterSource.house_id == house.id)
        .order_by(WaterSource.is_primary.desc(), WaterSource.created_at.asc())
        .all()
    )
    members_rows = (
        db.query(HouseMember, Profile)
        .join(Profile, Profile.id == HouseMember.user_id)
        .filter(HouseMember.house_id == house.id)
        .all()
    )
    members = [
        HouseMemberOut(
            id=hm.id,
            house_id=hm.house_id,
            user_id=hm.user_id,
            user_email=prof.email,
            user_name=prof.full_name,
            member_role=hm.member_role,
            can_view_history=hm.can_view_history,
            can_download_reports=hm.can_download_reports,
            created_at=hm.created_at,
        )
        for hm, prof in members_rows
    ]

    total_tests = db.query(WaterTest).filter(WaterTest.house_id == house.id).count()
    total_reports = db.query(WaterQualityReport).filter(WaterQualityReport.house_id == house.id).count()
    latest_test = (
        db.query(WaterTest)
        .filter(WaterTest.house_id == house.id)
        .order_by(WaterTest.tested_at.desc())
        .first()
    )

    base = HouseOut.model_validate(house).model_dump()
    base["water_sources"] = [WaterSourceOut.model_validate(s) for s in sources]
    base["members"] = members
    base["total_tests"] = total_tests
    base["total_reports"] = total_reports
    base["latest_screening_result"] = latest_test.overall_screening_result if latest_test else None
    return HouseDetailOut(**base)


@router.put("/{house_id}", response_model=HouseOut)
def update_house(
    house_id: uuid.UUID,
    payload: HouseUpdateRequest,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    house = get_authorized_house(house_id, current_user, db, require_owner_or_admin=True)
    for field in (
        "house_name",
        "owner_name",
        "address",
        "district",
        "state",
        "postal_code",
        "water_source",
        "description",
    ):
        val = getattr(payload, field)
        if val is not None:
            setattr(house, field, val.strip() if isinstance(val, str) else val)

    record_audit_log(
        db,
        actor_user_id=current_user.id,
        actor_role=current_user.role,
        action="HOUSE_UPDATED",
        entity_type="house",
        entity_id=str(house.id),
    )
    db.commit()
    db.refresh(house)
    return house


@router.delete("/{house_id}")
def delete_house(
    house_id: uuid.UUID,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    house = get_authorized_house(house_id, current_user, db, require_owner_or_admin=True)
    prop_id = house.property_id
    db.delete(house)
    record_audit_log(
        db,
        actor_user_id=current_user.id,
        actor_role=current_user.role,
        action="HOUSE_DELETED",
        entity_type="house",
        entity_id=str(house_id),
        details={"property_id": prop_id},
    )
    db.commit()
    return {"message": f"House {prop_id} deleted."}


@router.post("/{house_id}/sources", response_model=WaterSourceOut, status_code=status.HTTP_201_CREATED)
def add_water_source(
    house_id: uuid.UUID,
    payload: WaterSourceCreateRequest,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    house = get_authorized_house(house_id, current_user, db, require_owner_or_admin=True)
    if payload.is_primary:
        db.query(WaterSource).filter(WaterSource.house_id == house.id).update({"is_primary": False})
    source = WaterSource(
        house_id=house.id,
        source_name=payload.source_name.strip(),
        source_type=payload.source_type,
        description=payload.description.strip(),
        is_primary=payload.is_primary,
    )
    db.add(source)
    db.commit()
    db.refresh(source)
    return source


@router.delete("/{house_id}/sources/{source_id}")
def delete_water_source(
    house_id: uuid.UUID,
    source_id: uuid.UUID,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    get_authorized_house(house_id, current_user, db, require_owner_or_admin=True)
    src = (
        db.query(WaterSource)
        .filter(WaterSource.id == source_id, WaterSource.house_id == house_id)
        .first()
    )
    if not src:
        raise HTTPException(status_code=404, detail="Water source not found.")
    db.delete(src)
    db.commit()
    return {"message": "Water source removed."}


@router.post("/{house_id}/members", response_model=HouseMemberOut, status_code=status.HTTP_201_CREATED)
def assign_tenant_to_house(
    house_id: uuid.UUID,
    payload: HouseMemberAssignRequest,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    house = get_authorized_house(house_id, current_user, db, require_owner_or_admin=True)
    target_user = db.query(Profile).filter(Profile.email == payload.user_email.strip().lower()).first()
    if not target_user:
        raise HTTPException(
            status_code=404,
            detail="No registered user found with that email address. Ask the tenant to register first.",
        )
    if target_user.id == house.owner_id:
        raise HTTPException(status_code=400, detail="Property owner already has full access.")

    existing = (
        db.query(HouseMember)
        .filter(HouseMember.house_id == house.id, HouseMember.user_id == target_user.id)
        .first()
    )
    if existing:
        existing.can_view_history = payload.can_view_history
        existing.can_download_reports = payload.can_download_reports
        member = existing
    else:
        member = HouseMember(
            house_id=house.id,
            user_id=target_user.id,
            member_role="tenant",
            can_view_history=payload.can_view_history,
            can_download_reports=payload.can_download_reports,
            assigned_by=current_user.id,
        )
        db.add(member)

    create_notification(
        db,
        user_id=target_user.id,
        house_id=house.id,
        notification_type="HOUSE_ACCESS_GRANTED",
        severity="info",
        title=f"Access granted to {house.house_name}",
        message=f"You have been assigned access to property {house.property_id}.",
    )
    record_audit_log(
        db,
        actor_user_id=current_user.id,
        actor_role=current_user.role,
        action="TENANT_ASSIGNED",
        entity_type="house_member",
        entity_id=str(house.id),
        details={"tenant_email": target_user.email},
    )
    db.commit()
    db.refresh(member)

    return HouseMemberOut(
        id=member.id,
        house_id=member.house_id,
        user_id=member.user_id,
        user_email=target_user.email,
        user_name=target_user.full_name,
        member_role=member.member_role,
        can_view_history=member.can_view_history,
        can_download_reports=member.can_download_reports,
        created_at=member.created_at,
    )


@router.delete("/{house_id}/members/{member_id}")
def remove_house_member(
    house_id: uuid.UUID,
    member_id: uuid.UUID,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    get_authorized_house(house_id, current_user, db, require_owner_or_admin=True)
    member = (
        db.query(HouseMember)
        .filter(HouseMember.id == member_id, HouseMember.house_id == house_id)
        .first()
    )
    if not member:
        raise HTTPException(status_code=404, detail="House member assignment not found.")
    db.delete(member)
    db.commit()
    return {"message": "Member access revoked."}

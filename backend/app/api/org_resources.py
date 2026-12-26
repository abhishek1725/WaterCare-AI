"""Level 2 Organization Resource Hierarchy APIs: Overview, Sites, Facilities, Sources, Storage, Distribution & Sampling Points."""

from __future__ import annotations

import uuid
from datetime import date, datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.core.deps import get_current_user, resolve_org_membership
from app.database.session import get_db
from app.models.entities import (
    AuditLog,
    House,
    IoTDevice,
    Profile,
    TreatmentComparison,
    TreatmentRecord,
    WaterSource,
    WaterTest,
)
from app.models.org_entities import (
    OrganizationMember,
    OrganizationSite,
    SamplingPoint,
    StorageFacility,
    WaterDistributionConnection,
)
from app.schemas.org_schemas import (
    OrganizationSiteCreateRequest,
    OrganizationSiteOut,
    SamplingPointCreateRequest,
    SamplingPointOut,
    StorageFacilityCreateRequest,
    StorageFacilityOut,
    WaterDistributionConnectionCreateRequest,
    WaterDistributionConnectionOut,
)
from app.schemas.schemas import HouseCreateRequest, HouseOut, WaterSourceOut
from app.services.audit_service import record_audit_log
from app.services.org_service import generate_code, serialize_organization

router = APIRouter(prefix="/api/orgs/{org_id}", tags=["Organization Resources"])


@router.get("/overview")
def get_organization_overview(
    org_id: uuid.UUID,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    org, member, perms, grant = resolve_org_membership(
        org_id,
        current_user,
        db,
        require_permission="view_org_dashboard",
        allow_support_grant=True,
    )
    if grant:
        record_audit_log(
            db,
            actor_user_id=current_user.id,
            actor_role="support_grant",
            action="SUPPORT_GRANT_USED",
            entity_type="organization",
            entity_id=str(org.id),
            organization_id=org.id,
            details={"grant_id": str(grant.id), "endpoint": "overview"},
        )
        db.commit()

    members = (
        db.query(OrganizationMember)
        .filter(OrganizationMember.organization_id == org.id, OrganizationMember.status != "REMOVED")
        .all()
    )
    tests = (
        db.query(WaterTest)
        .filter(WaterTest.organization_id == org.id)
        .order_by(WaterTest.tested_at.desc())
        .all()
    )
    treatments = db.query(TreatmentRecord).filter(TreatmentRecord.organization_id == org.id).all()
    compared_ids = {
        r[0]
        for r in db.query(TreatmentComparison.treatment_record_id)
        .filter(TreatmentComparison.organization_id == org.id)
        .all()
    }
    pending_verifications = sum(
        1
        for tr in treatments
        if tr.status in ("COMPLETED", "COMPLETED_VERIFIED", "COMPLETED_WARNING", "REQUIRES_REVIEW")
        and tr.id not in compared_ids
    )
    devices = db.query(IoTDevice).filter(IoTDevice.organization_id == org.id).all()
    recent_audit = (
        db.query(AuditLog)
        .filter(AuditLog.organization_id == org.id)
        .order_by(AuditLog.created_at.desc())
        .limit(10)
        .all()
    )

    return {
        "organization": serialize_organization(db, org),
        "my_role_code": member.role_code if member else "support_grant",
        "my_permissions": perms,
        "is_support_access": bool(grant),
        "kpis": {
            "total_members": len(members),
            "active_members": sum(1 for m in members if m.status == "ACTIVE"),
            "sites": db.query(OrganizationSite).filter(OrganizationSite.organization_id == org.id).count(),
            "facilities": db.query(House).filter(House.organization_id == org.id).count(),
            "water_sources": db.query(WaterSource).filter(WaterSource.organization_id == org.id).count(),
            "storage_facilities": db.query(StorageFacility).filter(StorageFacility.organization_id == org.id).count(),
            "distribution_connections": db.query(WaterDistributionConnection)
            .filter(WaterDistributionConnection.organization_id == org.id)
            .count(),
            "sampling_points": db.query(SamplingPoint).filter(SamplingPoint.organization_id == org.id).count(),
            "water_tests": len(tests),
            "sources_requiring_attention": sum(
                1 for t in tests if t.overall_screening_result in ("Requires attention", "Outside reference limits")
            ),
            "pending_treatment_verifications": pending_verifications,
            "iot_devices_total": len(devices),
            "iot_devices_online": sum(1 for d in devices if d.status == "ONLINE"),
        },
        "recent_activities": [
            {
                "id": str(a.id),
                "action": a.action,
                "entity_type": a.entity_type,
                "actor_role": a.actor_role,
                "details": a.details,
                "created_at": a.created_at,
            }
            for a in recent_audit
        ],
    }


# --- Sites / Campuses / Wards -------------------------------------------------

@router.get("/sites", response_model=list[OrganizationSiteOut])
def list_org_sites(
    org_id: uuid.UUID,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    resolve_org_membership(org_id, current_user, db, allow_support_grant=True)
    return (
        db.query(OrganizationSite)
        .filter(OrganizationSite.organization_id == org_id)
        .order_by(OrganizationSite.created_at.asc())
        .all()
    )


@router.post("/sites", response_model=OrganizationSiteOut, status_code=status.HTTP_201_CREATED)
def create_org_site(
    org_id: uuid.UUID,
    payload: OrganizationSiteCreateRequest,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    org, _, _, _ = resolve_org_membership(org_id, current_user, db, require_permission="manage_locations")
    site = OrganizationSite(
        organization_id=org.id,
        site_code=generate_code("WC-SITE"),
        name=payload.name.strip(),
        site_type=payload.site_type.strip(),
        address=payload.address.strip() or org.address,
        district=payload.district.strip() or org.district,
        state=payload.state.strip() or org.state,
        postal_code=payload.postal_code.strip() or org.postal_code,
        description=payload.description.strip(),
    )
    db.add(site)
    db.flush()
    record_audit_log(
        db,
        actor_user_id=current_user.id,
        actor_role="org_member",
        action="ORG_SITE_CREATED",
        entity_type="organization_site",
        entity_id=str(site.id),
        organization_id=org.id,
        details={"site_code": site.site_code, "name": site.name},
    )
    db.commit()
    db.refresh(site)
    return site


@router.delete("/sites/{site_id}")
def delete_org_site(
    org_id: uuid.UUID,
    site_id: uuid.UUID,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    resolve_org_membership(org_id, current_user, db, require_permission="manage_locations")
    site = (
        db.query(OrganizationSite)
        .filter(OrganizationSite.id == site_id, OrganizationSite.organization_id == org_id)
        .first()
    )
    if not site:
        raise HTTPException(status_code=404, detail="Site not found.")
    db.delete(site)
    db.commit()
    return {"message": "Site removed."}


# --- Facilities / Houses / Buildings / Hostels --------------------------------

@router.get("/facilities", response_model=list[HouseOut])
def list_org_facilities(
    org_id: uuid.UUID,
    site_id: Optional[uuid.UUID] = Query(default=None),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    resolve_org_membership(org_id, current_user, db, allow_support_grant=True)
    q = db.query(House).filter(House.organization_id == org_id)
    if site_id:
        q = q.filter(House.site_id == site_id)
    return q.order_by(House.created_at.desc()).all()


@router.post("/facilities", response_model=HouseOut, status_code=status.HTTP_201_CREATED)
def create_org_facility(
    org_id: uuid.UUID,
    payload: HouseCreateRequest,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    org, _, _, _ = resolve_org_membership(org_id, current_user, db, require_permission="manage_locations")
    if payload.site_id:
        site_ok = (
            db.query(OrganizationSite.id)
            .filter(OrganizationSite.id == payload.site_id, OrganizationSite.organization_id == org.id)
            .first()
        )
        if not site_ok:
            raise HTTPException(status_code=404, detail="Selected site does not belong to this organization.")

    house = House(
        property_id=generate_code("WC-PROP"),
        owner_id=current_user.id,
        organization_id=org.id,
        site_id=payload.site_id,
        facility_type=payload.facility_type.strip() or "Facility",
        house_name=payload.house_name.strip(),
        owner_name=payload.owner_name.strip(),
        address=payload.address.strip(),
        district=payload.district.strip(),
        state=payload.state.strip(),
        postal_code=payload.postal_code.strip(),
        water_source=payload.water_source,
        description=payload.description.strip(),
        registration_date=payload.registration_date or date.today(),
        custom_fields_json=payload.custom_fields_json or {},
    )
    db.add(house)
    db.flush()

    db.add(
        WaterSource(
            house_id=house.id,
            organization_id=org.id,
            site_id=payload.site_id,
            source_name=f"Primary {payload.water_source}",
            source_type=payload.water_source,
            description="Initial registered water source",
            is_primary=True,
        )
    )
    record_audit_log(
        db,
        actor_user_id=current_user.id,
        actor_role="org_member",
        action="FACILITY_CREATED",
        entity_type="house",
        entity_id=str(house.id),
        organization_id=org.id,
        details={"property_id": house.property_id, "facility_type": house.facility_type},
    )
    db.commit()
    db.refresh(house)
    return house


# --- Water Sources ------------------------------------------------------------

@router.get("/water-sources", response_model=list[WaterSourceOut])
def list_org_water_sources(
    org_id: uuid.UUID,
    site_id: Optional[uuid.UUID] = Query(default=None),
    house_id: Optional[uuid.UUID] = Query(default=None),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    resolve_org_membership(org_id, current_user, db, allow_support_grant=True)
    q = db.query(WaterSource).filter(WaterSource.organization_id == org_id)
    if site_id:
        q = q.filter(WaterSource.site_id == site_id)
    if house_id:
        q = q.filter(WaterSource.house_id == house_id)
    return q.order_by(WaterSource.is_primary.desc(), WaterSource.created_at.desc()).all()


# --- Storage Facilities -------------------------------------------------------

@router.get("/storage-facilities", response_model=list[StorageFacilityOut])
def list_storage_facilities(
    org_id: uuid.UUID,
    site_id: Optional[uuid.UUID] = Query(default=None),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    resolve_org_membership(org_id, current_user, db, allow_support_grant=True)
    q = db.query(StorageFacility).filter(StorageFacility.organization_id == org_id)
    if site_id:
        q = q.filter(StorageFacility.site_id == site_id)
    return q.order_by(StorageFacility.created_at.desc()).all()


@router.post("/storage-facilities", response_model=StorageFacilityOut, status_code=status.HTTP_201_CREATED)
def create_storage_facility(
    org_id: uuid.UUID,
    payload: StorageFacilityCreateRequest,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    org, _, _, _ = resolve_org_membership(org_id, current_user, db, require_permission="manage_water_sources")
    if payload.house_id:
        h = db.query(House).filter(House.id == payload.house_id, House.organization_id == org.id).first()
        if not h:
            raise HTTPException(status_code=404, detail="Selected facility does not belong to this organization.")
    storage = StorageFacility(
        organization_id=org.id,
        site_id=payload.site_id,
        house_id=payload.house_id,
        facility_code=generate_code("WC-TANK"),
        name=payload.name.strip(),
        facility_type=payload.facility_type.strip(),
        capacity_liters=payload.capacity_liters,
        material=payload.material.strip(),
        description=payload.description.strip(),
    )
    db.add(storage)
    db.flush()
    record_audit_log(
        db,
        actor_user_id=current_user.id,
        actor_role="org_member",
        action="STORAGE_FACILITY_CREATED",
        entity_type="storage_facility",
        entity_id=str(storage.id),
        organization_id=org.id,
        details={"facility_code": storage.facility_code, "name": storage.name},
    )
    db.commit()
    db.refresh(storage)
    return storage


@router.delete("/storage-facilities/{storage_id}")
def delete_storage_facility(
    org_id: uuid.UUID,
    storage_id: uuid.UUID,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    resolve_org_membership(org_id, current_user, db, require_permission="manage_water_sources")
    item = (
        db.query(StorageFacility)
        .filter(StorageFacility.id == storage_id, StorageFacility.organization_id == org_id)
        .first()
    )
    if not item:
        raise HTTPException(status_code=404, detail="Storage facility not found.")
    db.delete(item)
    db.commit()
    return {"message": "Storage facility removed."}


# --- Distribution Connections -------------------------------------------------

@router.get("/connections", response_model=list[WaterDistributionConnectionOut])
def list_distribution_connections(
    org_id: uuid.UUID,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    resolve_org_membership(org_id, current_user, db, allow_support_grant=True)
    return (
        db.query(WaterDistributionConnection)
        .filter(WaterDistributionConnection.organization_id == org_id)
        .order_by(WaterDistributionConnection.created_at.desc())
        .all()
    )


@router.post("/connections", response_model=WaterDistributionConnectionOut, status_code=status.HTTP_201_CREATED)
def create_distribution_connection(
    org_id: uuid.UUID,
    payload: WaterDistributionConnectionCreateRequest,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    org, _, _, _ = resolve_org_membership(org_id, current_user, db, require_permission="manage_water_sources")
    conn = WaterDistributionConnection(
        organization_id=org.id,
        site_id=payload.site_id,
        connection_code=generate_code("WC-CONN"),
        connection_name=payload.connection_name.strip(),
        connection_type=payload.connection_type,
        source_id=payload.source_id,
        storage_facility_id=payload.storage_facility_id,
        target_house_id=payload.target_house_id,
        status=payload.status,
        notes=payload.notes.strip(),
    )
    db.add(conn)
    db.commit()
    db.refresh(conn)
    return conn


@router.delete("/connections/{conn_id}")
def delete_distribution_connection(
    org_id: uuid.UUID,
    conn_id: uuid.UUID,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    resolve_org_membership(org_id, current_user, db, require_permission="manage_water_sources")
    conn = (
        db.query(WaterDistributionConnection)
        .filter(WaterDistributionConnection.id == conn_id, WaterDistributionConnection.organization_id == org_id)
        .first()
    )
    if not conn:
        raise HTTPException(status_code=404, detail="Distribution connection not found.")
    db.delete(conn)
    db.commit()
    return {"message": "Distribution connection removed."}


# --- Sampling Points ----------------------------------------------------------

@router.get("/sampling-points", response_model=list[SamplingPointOut])
def list_sampling_points(
    org_id: uuid.UUID,
    site_id: Optional[uuid.UUID] = Query(default=None),
    house_id: Optional[uuid.UUID] = Query(default=None),
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    resolve_org_membership(org_id, current_user, db, allow_support_grant=True)
    q = db.query(SamplingPoint).filter(SamplingPoint.organization_id == org_id)
    if site_id:
        q = q.filter(SamplingPoint.site_id == site_id)
    if house_id:
        q = q.filter(SamplingPoint.house_id == house_id)
    return q.order_by(SamplingPoint.created_at.desc()).all()


@router.post("/sampling-points", response_model=SamplingPointOut, status_code=status.HTTP_201_CREATED)
def create_sampling_point(
    org_id: uuid.UUID,
    payload: SamplingPointCreateRequest,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    org, _, _, _ = resolve_org_membership(org_id, current_user, db, require_permission="manage_water_sources")
    sp = SamplingPoint(
        organization_id=org.id,
        site_id=payload.site_id,
        house_id=payload.house_id,
        water_source_id=payload.water_source_id,
        storage_facility_id=payload.storage_facility_id,
        point_code=generate_code("WC-SMP"),
        name=payload.name.strip(),
        point_type=payload.point_type.strip(),
        location_notes=payload.location_notes.strip(),
    )
    db.add(sp)
    db.commit()
    db.refresh(sp)
    return sp


@router.delete("/sampling-points/{point_id}")
def delete_sampling_point(
    org_id: uuid.UUID,
    point_id: uuid.UUID,
    current_user: Profile = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    resolve_org_membership(org_id, current_user, db, require_permission="manage_water_sources")
    sp = (
        db.query(SamplingPoint)
        .filter(SamplingPoint.id == point_id, SamplingPoint.organization_id == org_id)
        .first()
    )
    if not sp:
        raise HTTPException(status_code=404, detail="Sampling point not found.")
    db.delete(sp)
    db.commit()
    return {"message": "Sampling point removed."}

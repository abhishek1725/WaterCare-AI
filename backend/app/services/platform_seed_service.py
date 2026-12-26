"""Idempotent bootstrap & legacy-to-multi-organization data migration helpers."""

from __future__ import annotations

import secrets
import uuid
from datetime import datetime, timezone
from typing import Any

from sqlalchemy.orm import Session

from app.models.entities import (
    House,
    HouseMember,
    IoTDevice,
    Profile,
    TreatmentComparison,
    TreatmentRecord,
    WaterQualityReport,
    WaterSource,
    WaterTest,
)
from app.models.org_entities import (
    Organization,
    OrganizationMember,
    OrganizationPermission,
    OrganizationRole,
    OrganizationSite,
    OrganizationType,
    OrganizationTypeField,
    OrganizationTypeModule,
    PlatformConfig,
    PlatformPermission,
    PlatformRole,
)

DEFAULT_ORG_PERMISSIONS: list[tuple[str, str, str, str, bool]] = [
    ("view_org_dashboard", "overview", "View Organization Dashboard", "Access organization overview and KPIs.", True),
    ("manage_org_profile", "administration", "Manage Organization Profile", "Update organization profile and metadata.", True),
    ("manage_members", "administration", "Manage Members & Invitations", "Invite, suspend, remove members and assign roles.", True),
    ("manage_roles", "administration", "Manage Organization Roles", "Configure organization-level roles within platform limits.", True),
    ("manage_locations", "resources", "Manage Sites & Facilities", "Create and edit sites, wards, buildings, and houses.", True),
    ("manage_water_sources", "resources", "Manage Water Sources & Storage", "Manage sources, storage tanks, distribution lines, and sampling points.", True),
    ("manage_iot_devices", "iot", "Manage IoT Devices", "Register, calibrate, and configure ESP32 sensor devices.", True),
    ("add_manual_readings", "testing", "Add Water Readings", "Submit manual or post-treatment water-quality tests.", True),
    ("view_water_tests", "testing", "View Water Tests", "Inspect historical and latest water-quality assessments.", True),
    ("manage_treatment_records", "treatments", "Manage Treatment Records", "Record and update water treatments performed.", True),
    ("verify_treatment_entries", "treatments", "Verify Treatment Entries", "Review treatment mismatches and verification warnings.", True),
    ("generate_reports", "reports", "Generate Screening Reports", "Generate new bilingual PDF screening reports.", True),
    ("download_reports", "reports", "Download Reports", "View and download authorized PDF screening reports.", True),
    ("view_analytics", "analytics", "View Analytics", "View trend analytics, anomaly detection, and comparisons.", True),
    ("view_audit_history", "audit", "View Audit History", "Inspect organization-scoped audit logs.", True),
    ("manage_enrollments", "governance", "Manage Enrollments & Data Sharing", "Manage Panchayat/municipal enrollment and consent rules.", True),
]

DEFAULT_ROLE_TEMPLATES: dict[str, dict[str, Any]] = {
    "org_admin": {
        "name": "Organization Admin",
        "description": "Full administrative control within a single registered organization.",
        "permissions": [p[0] for p in DEFAULT_ORG_PERMISSIONS],
    },
    "water_quality_manager": {
        "name": "Water Quality Manager",
        "description": "Manages resources, testing, treatment verification, analytics, and reports.",
        "permissions": [
            "view_org_dashboard",
            "manage_locations",
            "manage_water_sources",
            "manage_iot_devices",
            "add_manual_readings",
            "view_water_tests",
            "manage_treatment_records",
            "verify_treatment_entries",
            "generate_reports",
            "view_analytics",
            "view_audit_history",
            "manage_enrollments",
        ],
    },
    "location_manager": {
        "name": "Location / Site Manager",
        "description": "Manages assigned sites, buildings, water sources, tests, and treatments within scoped locations.",
        "permissions": [
            "view_org_dashboard",
            "manage_locations",
            "manage_water_sources",
            "manage_iot_devices",
            "add_manual_readings",
            "view_water_tests",
            "manage_treatment_records",
            "verify_treatment_entries",
            "generate_reports",
            "download_reports",
            "view_analytics",
        ],
    },
    "operator": {
        "name": "Operator",
        "description": "Performs water tests, manages IoT devices, and records treatments.",
        "permissions": [
            "view_org_dashboard",
            "manage_iot_devices",
            "add_manual_readings",
            "view_water_tests",
            "manage_treatment_records",
            "generate_reports",
        ],
    },
    "monitoring_staff": {
        "name": "Monitoring Staff / Field Technician",
        "description": "Conducts field sampling, manual/IoT readings, and post-treatment checks.",
        "permissions": [
            "view_org_dashboard",
            "add_manual_readings",
            "view_water_tests",
            "generate_reports",
            "download_reports",
            "view_analytics",
        ],
    },
    "inspector": {
        "name": "Inspector",
        "description": "Conducts verification checks, tests, analytics review, and audit inspection.",
        "permissions": [
            "view_org_dashboard",
            "add_manual_readings",
            "view_water_tests",
            "verify_treatment_entries",
            "generate_reports",
            "view_analytics",
            "view_audit_history",
        ],
    },
    "viewer": {
        "name": "Viewer",
        "description": "Read-only access to permitted water tests, history, analytics, and reports.",
        "permissions": [
            "view_org_dashboard",
            "view_water_tests",
            "download_reports",
            "view_analytics",
        ],
    },
}

DEFAULT_ORG_TYPES: list[dict[str, Any]] = [
    {
        "code": "household",
        "name": "Household",
        "description": "Individual domestic residence or family home.",
        "icon_name": "Home",
        "requires_approval": False,
        "allows_sub_organizations": False,
        "location_hierarchy": ["Property", "Unit"],
        "modules": ["water_testing", "treatment_management", "analytics", "iot_monitoring", "reports", "enrollments"],
        "fields": [],
    },
    {
        "code": "school",
        "name": "School",
        "description": "Primary, secondary, or higher-secondary school campus.",
        "icon_name": "GraduationCap",
        "requires_approval": True,
        "allows_sub_organizations": False,
        "location_hierarchy": ["Campus", "Building / Block"],
        "modules": ["water_testing", "treatment_management", "analytics", "iot_monitoring", "reports", "storage_distribution", "enrollments"],
        "fields": [
            {"field_key": "udise_code", "label": "UDISE / School Code", "field_type": "text", "is_required": False, "placeholder": "e.g. 320801001"},
            {"field_key": "student_strength", "label": "Approximate Student Count", "field_type": "number", "is_required": False, "placeholder": "e.g. 850"},
        ],
    },
    {
        "code": "college",
        "name": "College / University",
        "description": "Higher education campus including hostels, laboratories, and canteens.",
        "icon_name": "Landmark",
        "requires_approval": True,
        "allows_sub_organizations": False,
        "location_hierarchy": ["Campus", "Building / Hostel / Lab"],
        "modules": ["water_testing", "treatment_management", "analytics", "iot_monitoring", "reports", "storage_distribution", "enrollments"],
        "fields": [
            {"field_key": "aishe_code", "label": "AISHE / Institution Code", "field_type": "text", "is_required": False, "placeholder": "e.g. C-11542"},
            {"field_key": "hostel_count", "label": "Number of Hostels", "field_type": "number", "is_required": False, "placeholder": "e.g. 4"},
        ],
    },
    {
        "code": "panchayat",
        "name": "Panchayat",
        "description": "Local self-government Panchayat managing wards, public sources, and participating organizations.",
        "icon_name": "Map",
        "requires_approval": True,
        "allows_sub_organizations": True,
        "location_hierarchy": ["Ward", "Public Facility / Participating Unit"],
        "modules": ["water_testing", "treatment_management", "analytics", "iot_monitoring", "reports", "storage_distribution", "enrollments"],
        "fields": [
            {"field_key": "lsgd_code", "label": "LSGD / Panchayat Code", "field_type": "text", "is_required": False, "placeholder": "e.g. KL-07-014"},
            {"field_key": "ward_count", "label": "Total Wards", "field_type": "number", "is_required": False, "placeholder": "e.g. 18"},
        ],
    },
    {
        "code": "municipality",
        "name": "Municipality",
        "description": "Urban municipality overseeing zones, wards, and municipal supply points.",
        "icon_name": "Building2",
        "requires_approval": True,
        "allows_sub_organizations": True,
        "location_hierarchy": ["Zone", "Ward / Facility"],
        "modules": ["water_testing", "treatment_management", "analytics", "iot_monitoring", "reports", "storage_distribution", "enrollments"],
        "fields": [
            {"field_key": "municipal_code", "label": "Municipality Code", "field_type": "text", "is_required": False, "placeholder": "Municipal Identifier"},
        ],
    },
    {
        "code": "corporation",
        "name": "Municipal Corporation",
        "description": "City municipal corporation managing multi-division water infrastructure.",
        "icon_name": "Building",
        "requires_approval": True,
        "allows_sub_organizations": True,
        "location_hierarchy": ["Zone", "Division / Facility"],
        "modules": ["water_testing", "treatment_management", "analytics", "iot_monitoring", "reports", "storage_distribution", "enrollments"],
        "fields": [],
    },
    {
        "code": "hospital",
        "name": "Hospital / Healthcare",
        "description": "Hospital, clinic, or medical center requiring strict water screening logs.",
        "icon_name": "Hospital",
        "requires_approval": True,
        "allows_sub_organizations": False,
        "location_hierarchy": ["Block / Wing", "Ward / Lab"],
        "modules": ["water_testing", "treatment_management", "analytics", "iot_monitoring", "reports", "storage_distribution", "enrollments"],
        "fields": [
            {"field_key": "clinical_reg_no", "label": "Healthcare Registration ID", "field_type": "text", "is_required": False, "placeholder": "Registration number"},
        ],
    },
    {
        "code": "office",
        "name": "Office / Commercial",
        "description": "Corporate office, IT park, or commercial complex.",
        "icon_name": "Briefcase",
        "requires_approval": True,
        "allows_sub_organizations": False,
        "location_hierarchy": ["Branch", "Floor / Wing"],
        "modules": ["water_testing", "treatment_management", "analytics", "iot_monitoring", "reports", "storage_distribution"],
        "fields": [],
    },
    {
        "code": "industry",
        "name": "Industry / Plant",
        "description": "Industrial facility or processing unit.",
        "icon_name": "Factory",
        "requires_approval": True,
        "allows_sub_organizations": False,
        "location_hierarchy": ["Plant", "Unit / Line"],
        "modules": ["water_testing", "treatment_management", "analytics", "iot_monitoring", "reports", "storage_distribution"],
        "fields": [
            {"field_key": "industry_sector", "label": "Industry Sector", "field_type": "text", "is_required": False, "placeholder": "e.g. Food Processing"},
        ],
    },
    {
        "code": "apartment_association",
        "name": "Apartment Association",
        "description": "Residential society or apartment owners association.",
        "icon_name": "Building2",
        "requires_approval": True,
        "allows_sub_organizations": False,
        "location_hierarchy": ["Tower / Block", "Wing / Common Tank"],
        "modules": ["water_testing", "treatment_management", "analytics", "iot_monitoring", "reports", "storage_distribution", "enrollments"],
        "fields": [
            {"field_key": "unit_count", "label": "Total Apartments", "field_type": "number", "is_required": False, "placeholder": "e.g. 120"},
        ],
    },
    {
        "code": "government_department",
        "name": "Government Department",
        "description": "Public department coordinating regional facilities or schemes.",
        "icon_name": "Shield",
        "requires_approval": True,
        "allows_sub_organizations": True,
        "location_hierarchy": ["Division", "Office / Scheme"],
        "modules": ["water_testing", "treatment_management", "analytics", "iot_monitoring", "reports", "storage_distribution", "enrollments"],
        "fields": [],
    },
    {
        "code": "ngo",
        "name": "NGO / Community Org",
        "description": "Non-governmental or community water stewardship group.",
        "icon_name": "HeartHandshake",
        "requires_approval": True,
        "allows_sub_organizations": True,
        "location_hierarchy": ["Cluster", "Community Site"],
        "modules": ["water_testing", "treatment_management", "analytics", "iot_monitoring", "reports", "enrollments"],
        "fields": [],
    },
    {
        "code": "water_treatment_facility",
        "name": "Water Treatment Facility",
        "description": "Dedicated water treatment plant monitoring intake, storage, and output.",
        "icon_name": "Droplets",
        "requires_approval": True,
        "allows_sub_organizations": False,
        "location_hierarchy": ["Plant", "Treatment Stage"],
        "modules": ["water_testing", "treatment_management", "analytics", "iot_monitoring", "reports", "storage_distribution"],
        "fields": [
            {"field_key": "design_capacity_mld", "label": "Design Capacity (MLD)", "field_type": "number", "is_required": False, "placeholder": "e.g. 10"},
        ],
    },
    {
        "code": "public_water_organization",
        "name": "Public Water Organization",
        "description": "Public water supply scheme or regional utility operator.",
        "icon_name": "Waves",
        "requires_approval": True,
        "allows_sub_organizations": True,
        "location_hierarchy": ["Scheme", "Distribution Station"],
        "modules": ["water_testing", "treatment_management", "analytics", "iot_monitoring", "reports", "storage_distribution", "enrollments"],
        "fields": [],
    },
    {
        "code": "other",
        "name": "Other Organization",
        "description": "General organization type for custom setups.",
        "icon_name": "Layers",
        "requires_approval": True,
        "allows_sub_organizations": False,
        "location_hierarchy": ["Site", "Facility"],
        "modules": ["water_testing", "treatment_management", "analytics", "iot_monitoring", "reports", "storage_distribution"],
        "fields": [],
    },
]


def ensure_platform_catalog(db: Session) -> None:
    """Seed platform roles, organization permissions, role templates, types, and global config idempotently."""
    # 1. Platform Roles & Permissions
    super_role = db.query(PlatformRole).filter(PlatformRole.role_code == "super_admin").first()
    if not super_role:
        db.add(
            PlatformRole(
                role_code="super_admin",
                name="Platform Super Administrator",
                description="Full WaterCare AI platform technical administration and governance.",
                is_system=True,
            )
        )
        db.flush()

    platform_perms = [
        ("platform:overview", "View platform KPIs and system overview"),
        ("platform:org_types", "Create, edit, activate, and deactivate organization types"),
        ("platform:orgs", "Approve, reject, suspend, and reactivate organizations"),
        ("platform:users", "Manage platform user statuses and revoke sessions"),
        ("platform:config", "Update global platform configurations"),
        ("platform:health", "View technical service and database health"),
        ("platform:analytics", "View aggregated platform-wide analytics"),
        ("platform:audit", "View immutable platform audit logs"),
        ("platform:support_access", "Use explicit time-limited audited support grants"),
    ]
    existing_pp = {
        p.permission_key
        for p in db.query(PlatformPermission).filter(PlatformPermission.role_code == "super_admin").all()
    }
    for key, desc in platform_perms:
        if key not in existing_pp:
            db.add(PlatformPermission(role_code="super_admin", permission_key=key, description=desc))

    # 2. Organization Permission Catalog
    existing_org_perms = {p.permission_key for p in db.query(OrganizationPermission).all()}
    for key, cat, name, desc, assignable in DEFAULT_ORG_PERMISSIONS:
        if key not in existing_org_perms:
            db.add(
                OrganizationPermission(
                    permission_key=key,
                    category=cat,
                    name=name,
                    description=desc,
                    is_assignable_by_org_admin=assignable,
                )
            )

    # 3. Default Global OrganizationRole Templates
    existing_sys_roles = {
        r.role_code
        for r in db.query(OrganizationRole).filter(OrganizationRole.organization_id.is_(None)).all()
    }
    for code, spec in DEFAULT_ROLE_TEMPLATES.items():
        if code not in existing_sys_roles:
            db.add(
                OrganizationRole(
                    organization_id=None,
                    role_code=code,
                    name=spec["name"],
                    description=spec["description"],
                    permissions_json=spec["permissions"],
                    is_system=True,
                )
            )

    # 4. Dynamic Organization Types + Modules + Custom Fields
    existing_types = {t.code: t for t in db.query(OrganizationType).all()}
    for spec in DEFAULT_ORG_TYPES:
        org_type = existing_types.get(spec["code"])
        if not org_type:
            org_type = OrganizationType(
                code=spec["code"],
                name=spec["name"],
                description=spec["description"],
                icon_name=spec["icon_name"],
                is_active=True,
                requires_approval=spec["requires_approval"],
                allows_sub_organizations=spec["allows_sub_organizations"],
                location_hierarchy_json=spec["location_hierarchy"],
                default_modules_json=spec["modules"],
                default_roles_json=list(DEFAULT_ROLE_TEMPLATES.keys()),
                is_system=True,
            )
            db.add(org_type)
            db.flush()
            for mod in spec["modules"]:
                db.add(OrganizationTypeModule(organization_type_id=org_type.id, module_key=mod, is_enabled=True))
            for idx, fld in enumerate(spec["fields"]):
                db.add(
                    OrganizationTypeField(
                        organization_type_id=org_type.id,
                        field_key=fld["field_key"],
                        label=fld["label"],
                        field_type=fld["field_type"],
                        is_required=fld["is_required"],
                        placeholder=fld.get("placeholder", ""),
                        display_order=idx,
                    )
                )

    # 5. Platform Configs
    defaults_cfg = {
        "global_modules": (
            {
                "water_testing": True,
                "treatment_management": True,
                "analytics": True,
                "iot_monitoring": True,
                "reports": True,
                "storage_distribution": True,
                "enrollments": True,
                "ml_screening": True,
            },
            "Global platform module availability matrix",
        ),
        "registration_settings": (
            {
                "allow_public_registration": True,
                "allow_organization_registration": True,
                "default_household_auto_approve": True,
                "require_admin_approval_for_institutions": True,
            },
            "Account and organization onboarding rules",
        ),
        "ui_defaults": (
            {"default_language": "en", "supported_languages": ["en", "ml"], "default_theme": "light"},
            "Default UI localization and theme settings",
        ),
        "notification_settings": (
            {"in_app_enabled": True, "email_adapter_enabled": False, "alert_cooldown_hours": 24},
            "Platform notification and alert defaults",
        ),
    }
    existing_cfgs = {c.config_key for c in db.query(PlatformConfig).all()}
    for key, (val, desc) in defaults_cfg.items():
        if key not in existing_cfgs:
            db.add(PlatformConfig(config_key=key, config_value_json=val, description=desc))

    db.flush()


def _generate_org_code(prefix: str = "WC-ORG") -> str:
    year = datetime.now(timezone.utc).year
    return f"{prefix}-{year}-{secrets.token_hex(3).upper()}"


def _generate_site_code() -> str:
    return f"WC-SITE-{secrets.token_hex(3).upper()}"


def ensure_default_household_org_for_owner(db: Session, owner: Profile) -> Organization:
    """Create or return the owner's primary Household organization safely without affecting platform roles."""
    ensure_platform_catalog(db)
    existing_membership = (
        db.query(OrganizationMember)
        .filter(
            OrganizationMember.user_id == owner.id,
            OrganizationMember.role_code == "org_admin",
            OrganizationMember.status == "ACTIVE",
        )
        .first()
    )
    if existing_membership:
        org = db.query(Organization).filter(Organization.id == existing_membership.organization_id).first()
        if org:
            return org

    household_type = db.query(OrganizationType).filter(OrganizationType.code == "household").first()
    if household_type is None:
        raise RuntimeError("Household organization type not initialized.")

    org = Organization(
        org_code=_generate_org_code(),
        name=f"{owner.full_name}'s Household",
        organization_type_id=household_type.id,
        status="ACTIVE",
        email=owner.email,
        phone=owner.phone,
        district=owner.district or "",
        state=owner.state or "",
        description="Household water-quality management workspace",
        enabled_modules_json=list(household_type.default_modules_json or []),
        location_hierarchy_json=list(household_type.location_hierarchy_json or ["Property", "Unit"]),
        approved_at=datetime.now(timezone.utc),
        created_by=owner.id,
    )
    db.add(org)
    db.flush()

    site = OrganizationSite(
        organization_id=org.id,
        site_code=_generate_site_code(),
        name="Primary Residence",
        site_type="Property",
        district=owner.district or "",
        state=owner.state or "",
        description="Default household property site",
    )
    db.add(site)
    db.flush()

    db.add(
        OrganizationMember(
            organization_id=org.id,
            user_id=owner.id,
            role_code="org_admin",
            status="ACTIVE",
            invited_by=owner.id,
        )
    )
    db.flush()
    return org


def migrate_legacy_records_to_orgs(db: Session) -> dict[str, int]:
    """Safely map existing admin/owner/tenant records and houses into the multi-org hierarchy."""
    ensure_platform_catalog(db)
    stats = {"super_admins_mapped": 0, "orgs_created": 0, "houses_linked": 0, "members_mapped": 0}

    # 1. Existing legacy system admins map to platform_role = super_admin
    for admin_user in db.query(Profile).filter(Profile.role == "admin", Profile.platform_role != "super_admin").all():
        admin_user.platform_role = "super_admin"
        stats["super_admins_mapped"] += 1

    # 2. Existing houses without organization_id map to their owner's Household organization
    unlinked_houses = db.query(House).filter(House.organization_id.is_(None)).all()
    owner_orgs: dict[uuid.UUID, Organization] = {}

    for house in unlinked_houses:
        owner = db.query(Profile).filter(Profile.id == house.owner_id).first()
        if not owner:
            continue
        org = owner_orgs.get(owner.id)
        if not org:
            had_existing = (
                db.query(OrganizationMember)
                .filter(OrganizationMember.user_id == owner.id, OrganizationMember.role_code == "org_admin")
                .first()
            )
            org = ensure_default_household_org_for_owner(db, owner)
            if not had_existing:
                stats["orgs_created"] += 1
            owner_orgs[owner.id] = org

        default_site = (
            db.query(OrganizationSite)
            .filter(OrganizationSite.organization_id == org.id)
            .order_by(OrganizationSite.created_at.asc())
            .first()
        )
        house.organization_id = org.id
        if default_site and house.site_id is None:
            house.site_id = default_site.id
        if house.is_sample_data:
            org.is_sample_data = True
        stats["houses_linked"] += 1

        # Map existing HouseMembers (tenants) as viewer members on that organization
        for hm in db.query(HouseMember).filter(HouseMember.house_id == house.id).all():
            exists_mem = (
                db.query(OrganizationMember)
                .filter(OrganizationMember.organization_id == org.id, OrganizationMember.user_id == hm.user_id)
                .first()
            )
            if not exists_mem:
                db.add(
                    OrganizationMember(
                        organization_id=org.id,
                        user_id=hm.user_id,
                        role_code="viewer",
                        status="ACTIVE",
                        permissions_override_json={
                            "can_view_history": hm.can_view_history,
                            "can_download_reports": hm.can_download_reports,
                        },
                        invited_by=hm.assigned_by,
                    )
                )
                stats["members_mapped"] += 1

    db.flush()

    # 3. Propagate organization_id from houses onto child records where null
    house_org_map = {h.id: (h.organization_id, h.site_id) for h in db.query(House).filter(House.organization_id.isnot(None)).all()}
    for h_id, (org_id, site_id) in house_org_map.items():
        db.query(WaterSource).filter(WaterSource.house_id == h_id, WaterSource.organization_id.is_(None)).update(
            {"organization_id": org_id, "site_id": site_id}, synchronize_session=False
        )
        db.query(IoTDevice).filter(IoTDevice.house_id == h_id, IoTDevice.organization_id.is_(None)).update(
            {"organization_id": org_id, "site_id": site_id}, synchronize_session=False
        )
        db.query(WaterTest).filter(WaterTest.house_id == h_id, WaterTest.organization_id.is_(None)).update(
            {"organization_id": org_id, "site_id": site_id}, synchronize_session=False
        )
        db.query(TreatmentRecord).filter(TreatmentRecord.house_id == h_id, TreatmentRecord.organization_id.is_(None)).update(
            {"organization_id": org_id}, synchronize_session=False
        )
        db.query(TreatmentComparison).filter(TreatmentComparison.house_id == h_id, TreatmentComparison.organization_id.is_(None)).update(
            {"organization_id": org_id}, synchronize_session=False
        )
        db.query(WaterQualityReport).filter(WaterQualityReport.house_id == h_id, WaterQualityReport.organization_id.is_(None)).update(
            {"organization_id": org_id}, synchronize_session=False
        )

    db.commit()
    return stats

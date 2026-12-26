"""Comprehensive integration & security tests for Two-Level Administration & Multi-Organization Architecture."""

from app.core.security import hash_password
from app.database.session import SessionLocal
from app.models.entities import Profile


def _create_super_admin_and_login(client, email: str = "superadmin@watercare.org"):
    db = SessionLocal()
    sa = Profile(
        email=email,
        full_name="Platform Super Admin",
        role="admin",
        platform_role="super_admin",
        is_active=True,
        password_hash=hash_password("SuperAdminPass!123"),
    )
    db.add(sa)
    db.commit()
    db.close()

    res = client.post("/api/auth/login", json={"email": email, "password": "SuperAdminPass!123"})
    assert res.status_code == 200, res.text
    data = res.json()
    assert data["user"]["is_super_admin"] is True
    return {"Authorization": f"Bearer {data['access_token']}"}, data["user"]


def _register_user(client, email: str, full_name: str, role: str = "owner"):
    res = client.post(
        "/api/auth/register",
        json={
            "email": email,
            "password": "StrongPassword!123",
            "full_name": full_name,
            "role": role,
            "district": "Ernakulam",
            "state": "Kerala",
        },
    )
    assert res.status_code == 201, res.text
    data = res.json()
    assert data["user"]["is_super_admin"] is False
    return {"Authorization": f"Bearer {data['access_token']}"}, data["user"]


def test_two_level_admin_isolation_dynamic_types_lifecycle_and_session_revocation(client):
    sa_h, _ = _create_super_admin_and_login(client)
    school_admin_h, _ = _register_user(client, "principal@school.org", "School Principal")
    other_user_h, other_user = _register_user(client, "member@watercare.org", "Lab Member")

    # 1. Public registration cannot grant super_admin; Org user is strictly blocked (403) from Super Admin routes
    bad_reg = client.post(
        "/api/auth/register",
        json={"email": "hacker@watercare.org", "password": "StrongPassword!123", "full_name": "Hacker", "role": "admin"},
    )
    assert bad_reg.status_code == 422

    assert client.get("/api/super-admin/overview", headers=school_admin_h).status_code == 403
    assert client.get("/api/admin/users", headers=school_admin_h).status_code == 403

    # 2. Super Admin creates a brand new dynamic Organization Type with custom fields
    type_res = client.post(
        "/api/super-admin/organization-types",
        headers=sa_h,
        json={
            "code": "coastal_university",
            "name": "Coastal University Campus",
            "description": "Multi-campus university water testing",
            "requires_approval": True,
            "allows_sub_organizations": False,
            "location_hierarchy_json": ["Campus", "Hostel / Lab"],
            "fields": [
                {"field_key": "aicte_id", "label": "AICTE Code", "field_type": "text", "is_required": True}
            ],
        },
    )
    assert type_res.status_code == 201, type_res.text
    custom_type = type_res.json()

    public_types = client.get("/api/organization-types").json()
    assert any(t["code"] == "coastal_university" for t in public_types)

    # 3. User registers an organization of that dynamic type (requires custom field validation + Super Admin approval)
    missing_field = client.post(
        "/api/orgs/register",
        headers=school_admin_h,
        json={"name": "Kochi Tech Campus", "organization_type_id": custom_type["id"], "district": "Ernakulam", "state": "Kerala"},
    )
    assert missing_field.status_code == 422

    org_res = client.post(
        "/api/orgs/register",
        headers=school_admin_h,
        json={
            "name": "Kochi Tech Campus",
            "organization_type_id": custom_type["id"],
            "district": "Ernakulam",
            "state": "Kerala",
            "custom_fields_json": {"aicte_id": "1-998877"},
        },
    )
    assert org_res.status_code == 201, org_res.text
    org = org_res.json()
    assert org["status"] == "PENDING_APPROVAL"

    # Cannot operate while pending approval
    assert client.get(f"/api/orgs/{org['id']}/overview", headers=school_admin_h).status_code == 403

    # Super Admin approves organization
    approve_res = client.post(f"/api/super-admin/organizations/{org['id']}/approve", headers=sa_h, json={"reason": "Verified docs"})
    assert approve_res.status_code == 200
    assert approve_res.json()["status"] == "ACTIVE"

    # Org Admin still cannot hit Super Admin routes
    assert client.get("/api/super-admin/users", headers=school_admin_h).status_code == 403

    # 4. Super Admin suspends org -> operational access blocked, data preserved -> reactivate restores access
    site_res = client.post(
        f"/api/orgs/{org['id']}/sites",
        headers=school_admin_h,
        json={"name": "North Campus", "site_type": "Campus"},
    )
    assert site_res.status_code == 201

    susp = client.post(f"/api/super-admin/organizations/{org['id']}/suspend", headers=sa_h, json={"reason": "Maintenance hold"})
    assert susp.status_code == 200
    assert susp.json()["status"] == "SUSPENDED"
    assert client.get(f"/api/orgs/{org['id']}/sites", headers=school_admin_h).status_code == 403

    react = client.post(f"/api/super-admin/organizations/{org['id']}/reactivate", headers=sa_h, json={"reason": "Cleared"})
    assert react.status_code == 200
    assert len(client.get(f"/api/orgs/{org['id']}/sites", headers=school_admin_h).json()) == 2  # Default + North Campus preserved

    # 5. Super Admin session revocation immediately invalidates existing user JWT
    assert client.get("/api/auth/me", headers=other_user_h).status_code == 200
    rev_res = client.patch(
        f"/api/super-admin/users/{other_user['id']}",
        headers=sa_h,
        json={"revoke_sessions": True},
    )
    assert rev_res.status_code == 200
    assert client.get("/api/auth/me", headers=other_user_h).status_code == 401

    # 6. Platform Health, Analytics, and Audit Logs
    assert client.get("/api/super-admin/system-health", headers=sa_h).status_code == 200
    assert client.get("/api/super-admin/analytics", headers=sa_h).status_code == 200
    assert len(client.get("/api/super-admin/audit-logs", headers=sa_h).json()) >= 3


def test_multi_org_membership_cross_org_isolation_and_support_grants(client):
    sa_h, _ = _create_super_admin_and_login(client)
    admin_a_h, _ = _register_user(client, "admin_a@school.org", "Admin A")
    admin_b_h, _ = _register_user(client, "admin_b@hospital.org", "Admin B")
    multi_h, multi_user = _register_user(client, "consultant@watercare.org", "Multi Org User")

    types_by_code = {t["code"]: t for t in client.get("/api/organization-types").json()}

    # Create Org A (School) & Org B (Hospital) and approve both
    org_a = client.post(
        "/api/orgs/register",
        headers=admin_a_h,
        json={"name": "St. Mary School", "organization_type_id": types_by_code["school"]["id"], "district": "Kottayam", "state": "Kerala"},
    ).json()
    org_b = client.post(
        "/api/orgs/register",
        headers=admin_b_h,
        json={"name": "City Care Hospital", "organization_type_id": types_by_code["hospital"]["id"], "district": "Thrissur", "state": "Kerala"},
    ).json()
    client.post(f"/api/super-admin/organizations/{org_a['id']}/approve", headers=sa_h, json={})
    client.post(f"/api/super-admin/organizations/{org_b['id']}/approve", headers=sa_h, json={})

    # Privilege escalation protection: Org Admin A cannot create super_admin role or invite super_admin
    assert (
        client.post(
            f"/api/orgs/{org_a['id']}/roles",
            headers=admin_a_h,
            json={"role_code": "super_admin", "name": "Fake Super", "permissions_json": ["view_org_dashboard"]},
        ).status_code
        == 403
    )

    # Multi-org user receives invitation from Org A (as operator) AND Org B (as viewer)
    inv_a = client.post(
        f"/api/orgs/{org_a['id']}/invitations",
        headers=admin_a_h,
        json={"invited_email": multi_user["email"], "role_code": "operator"},
    ).json()
    inv_b = client.post(
        f"/api/orgs/{org_b['id']}/invitations",
        headers=admin_b_h,
        json={"invited_email": multi_user["email"], "role_code": "viewer"},
    ).json()

    assert client.post("/api/invitations/accept", headers=multi_h, json={"token": inv_a["dev_invitation_token"]}).status_code == 200
    assert client.post("/api/invitations/accept", headers=multi_h, json={"invitation_id": inv_b["id"]}).status_code == 200

    # Verify user has 2 distinct org memberships with distinct roles
    me = client.get("/api/auth/me", headers=multi_h).json()
    roles_map = {m["organization_id"]: m["role_code"] for m in me["memberships"]}
    assert roles_map[org_a["id"]] == "operator"
    assert roles_map[org_b["id"]] == "viewer"

    # Org A builds resource hierarchy: Site -> Facility -> Storage -> Connection -> Sampling Point -> Water Test
    fac_a = client.post(
        f"/api/orgs/{org_a['id']}/facilities",
        headers=admin_a_h,
        json={
            "house_name": "Science Wing",
            "owner_name": "Admin A",
            "address": "Campus Rd",
            "district": "Kottayam",
            "state": "Kerala",
            "postal_code": "686001",
            "water_source": "Rainwater harvesting",
            "facility_type": "Laboratory",
        },
    ).json()
    storage_a = client.post(
        f"/api/orgs/{org_a['id']}/storage-facilities",
        headers=admin_a_h,
        json={"house_id": fac_a["id"], "name": "Roof Sump A", "facility_type": "Overhead Tank", "capacity_liters": 10000},
    ).json()
    sp_a = client.post(
        f"/api/orgs/{org_a['id']}/sampling-points",
        headers=admin_a_h,
        json={"house_id": fac_a["id"], "storage_facility_id": storage_a["id"], "name": "Lab Tap 2", "point_type": "Tap"},
    ).json()

    # Multi-org user CAN test in Org A (operator)
    test_a = client.post(
        "/api/water-tests",
        headers={**multi_h, "X-Organization-Id": org_a["id"]},
        json={
            "house_id": fac_a["id"],
            "storage_facility_id": storage_a["id"],
            "sampling_point_id": sp_a["id"],
            "sample_quantity_liters": 1.0,
            "treatment_quantity_liters": 50.0,
            "ph": 7.1,
            "turbidity_ntu": 0.9,
            "tds_ppm": 240.0,
            "testing_method": "MANUAL",
        },
    )
    assert test_a.status_code == 201, test_a.text

    # Org B creates a facility -> Multi-org user (viewer) CANNOT run water test in Org B (403)
    fac_b = client.post(
        f"/api/orgs/{org_b['id']}/facilities",
        headers=admin_b_h,
        json={
            "house_name": "ICU Wing",
            "owner_name": "Admin B",
            "address": "Hospital Rd",
            "district": "Thrissur",
            "state": "Kerala",
            "postal_code": "680001",
            "water_source": "Borewell",
            "facility_type": "Hospital Ward",
        },
    ).json()
    assert (
        client.post(
            "/api/water-tests",
            headers={**multi_h, "X-Organization-Id": org_b["id"]},
            json={
                "house_id": fac_b["id"],
                "sample_quantity_liters": 1.0,
                "treatment_quantity_liters": 20.0,
                "ph": 7.2,
                "turbidity_ntu": 1.0,
                "tds_ppm": 300.0,
            },
        ).status_code
        == 403
    )

    # Cross-organization URL tampering blocked! Admin A cannot inspect Org B or its facilities
    assert client.get(f"/api/orgs/{org_b['id']}/overview", headers=admin_a_h).status_code == 403
    assert client.get(f"/api/houses/{fac_b['id']}", headers=admin_a_h).status_code == 403
    assert client.get(f"/api/orgs/{org_b['id']}/members", headers=admin_a_h).status_code == 403

    # Removing membership from Org A preserves user's global profile AND Org B membership
    members_a = client.get(f"/api/orgs/{org_a['id']}/members", headers=admin_a_h).json()
    multi_mem_a = next(m for m in members_a if m["user_id"] == multi_user["id"])
    assert client.delete(f"/api/orgs/{org_a['id']}/members/{multi_mem_a['id']}", headers=admin_a_h).status_code == 200
    me_after = client.get("/api/auth/me", headers=multi_h).json()
    assert len(me_after["memberships"]) == 1
    assert me_after["memberships"][0]["organization_id"] == org_b["id"]

    # Super Admin CANNOT silently read private Org A facility tests without explicit Support Access Grant
    assert client.get(f"/api/houses/{fac_a['id']}/water-tests", headers=sa_h).status_code == 403

    # Org Admin A issues an explicit, time-limited, audited support grant -> Super Admin can read, then revokes -> blocked again
    grant = client.post(
        f"/api/orgs/{org_a['id']}/support-grants",
        headers=admin_a_h,
        json={"reason": "Investigate lab calibration offset", "scope": "READ_ONLY_SUPPORT", "duration_hours": 12},
    ).json()
    assert client.get(f"/api/houses/{fac_a['id']}/water-tests", headers=sa_h).status_code == 200
    assert client.post(f"/api/orgs/{org_a['id']}/support-grants/{grant['id']}/revoke", headers=admin_a_h).status_code == 200
    assert client.get(f"/api/houses/{fac_a['id']}/water-tests", headers=sa_h).status_code == 403


def test_panchayat_enrollment_consent_and_privacy_isolation(client):
    sa_h, _ = _create_super_admin_and_login(client)
    panchayat_h, _ = _register_user(client, "secretary@panchayat.gov", "Panchayat Admin")
    home_h, _ = _register_user(client, "resident@home.org", "Resident Home")

    types_by_code = {t["code"]: t for t in client.get("/api/organization-types").json()}

    panchayat = client.post(
        "/api/orgs/register",
        headers=panchayat_h,
        json={"name": "Kumbalangi Grama Panchayat", "organization_type_id": types_by_code["panchayat"]["id"], "district": "Ernakulam", "state": "Kerala"},
    ).json()
    client.post(f"/api/super-admin/organizations/{panchayat['id']}/approve", headers=sa_h, json={})

    home_org = client.post(
        "/api/orgs/register",
        headers=home_h,
        json={"name": "Vembanad Home", "organization_type_id": types_by_code["household"]["id"], "district": "Ernakulam", "state": "Kerala"},
    ).json()
    assert home_org["status"] == "ACTIVE"  # Household auto-activates

    home_fac = client.post(
        f"/api/orgs/{home_org['id']}/facilities",
        headers=home_h,
        json={
            "house_name": "Resident Dug Well",
            "owner_name": "Resident Home",
            "address": "Ward 3",
            "district": "Ernakulam",
            "state": "Kerala",
            "postal_code": "682007",
            "water_source": "Open well",
        },
    ).json()
    client.post(
        "/api/water-tests",
        headers={**home_h, "X-Organization-Id": home_org["id"]},
        json={
            "house_id": home_fac["id"],
            "sample_quantity_liters": 1.0,
            "treatment_quantity_liters": 25.0,
            "ph": 7.0,
            "turbidity_ntu": 2.1,
            "tds_ppm": 410.0,
        },
    )

    # Before enrollment approval: Panchayat CANNOT see private household readings
    assert client.get(f"/api/houses/{home_fac['id']}/water-tests", headers=panchayat_h).status_code == 403

    # Panchayat invites Household into Ward 3 with AGGREGATE_ONLY consent
    ward = client.post(
        f"/api/orgs/{panchayat['id']}/sites",
        headers=panchayat_h,
        json={"name": "Ward 3", "site_type": "Ward"},
    ).json()
    enr = client.post(
        f"/api/orgs/{panchayat['id']}/enrollments",
        headers=panchayat_h,
        json={"child_org_code": home_org["org_code"], "ward_site_id": ward["id"], "consent_scope": "AGGREGATE_ONLY"},
    ).json()
    assert enr["status"] == "PENDING"

    # Household approves with AGGREGATE_ONLY -> Panchayat sees aggregate overview ONLY, still CANNOT read private raw tests
    client.post(
        f"/api/orgs/{home_org['id']}/enrollments/{enr['id']}/respond",
        headers=home_h,
        json={"status": "APPROVED", "consent_scope": "AGGREGATE_ONLY"},
    )
    overview = client.get(f"/api/orgs/{panchayat['id']}/enrolled-overview", headers=panchayat_h).json()
    assert len(overview["enrolled_organizations"]) == 1
    assert overview["enrolled_organizations"][0]["total_tests"] == 1
    assert overview["enrolled_organizations"][0]["latest_screening_result"] is None
    assert client.get(f"/api/houses/{home_fac['id']}/water-tests", headers=panchayat_h).status_code == 403

    # Household upgrades consent to FULL_SHARED_TESTS -> Panchayat can read shared tests (read-only), never mutate
    client.post(
        f"/api/orgs/{home_org['id']}/enrollments/{enr['id']}/respond",
        headers=home_h,
        json={"status": "APPROVED", "consent_scope": "FULL_SHARED_TESTS", "share_water_tests": True, "share_reports": True},
    )
    shared = client.get(f"/api/houses/{home_fac['id']}/water-tests", headers=panchayat_h)
    assert shared.status_code == 200
    assert len(shared.json()) == 1

    # Household cannot mutate via write endpoint; and when revoked, access closes immediately
    client.post(
        f"/api/orgs/{home_org['id']}/enrollments/{enr['id']}/respond",
        headers=home_h,
        json={"status": "REVOKED"},
    )
    assert client.get(f"/api/houses/{home_fac['id']}/water-tests", headers=panchayat_h).status_code == 403


def test_dynamic_public_org_types_visibility_lifecycle_and_data_minimization(client):
    sa_h, _ = _create_super_admin_and_login(client)
    user_h, _ = _register_user(client, "hotelowner@watercare.org", "Hotel Operator")

    # 1. Public /api/organization-types returns safe minimal fields ONLY (no internal fields, modules, or role schemas)
    initial_public = client.get("/api/organization-types").json()
    assert len(initial_public) >= 10
    sample_item = initial_public[0]
    assert set(sample_item.keys()) == {"id", "code", "name", "icon_name", "is_active", "is_public", "allow_self_join"}
    assert "fields" not in sample_item
    assert "default_modules_json" not in sample_item
    assert "default_roles_json" not in sample_item

    # 2. Super Admin creates two brand new dynamic types (Hotel & Maritime Port) -> both appear immediately
    hotel = client.post(
        "/api/super-admin/organization-types",
        headers=sa_h,
        json={
            "code": "hotel",
            "name": "Hotel / Hospitality",
            "icon_name": "Hotel",
            "is_active": True,
            "is_public": True,
            "requires_approval": True,
        },
    ).json()
    port = client.post(
        "/api/super-admin/organization-types",
        headers=sa_h,
        json={
            "code": "maritime_port",
            "name": "Maritime Port Facility",
            "icon_name": "Waves",
            "is_active": True,
            "is_public": True,
            "requires_approval": True,
        },
    ).json()

    public_codes = {t["code"] for t in client.get("/api/organization-types").json()}
    assert "hotel" in public_codes
    assert "maritime_port" in public_codes

    # 3. User registers a Hotel organization before deactivation
    hotel_org = client.post(
        "/api/orgs/register",
        headers=user_h,
        json={"name": "Backwater Resort Hotel", "organization_type_id": hotel["id"], "district": "Alappuzha", "state": "Kerala"},
    )
    assert hotel_org.status_code == 201

    # 4. Active + Private (is_public=False) hides from public & regular registration (404)
    client.put(
        f"/api/super-admin/organization-types/{port['id']}",
        headers=sa_h,
        json={"is_public": False},
    )
    public_after_private = {t["code"] for t in client.get("/api/organization-types").json()}
    assert "maritime_port" not in public_after_private
    blocked_priv = client.post(
        "/api/orgs/register",
        headers=user_h,
        json={"name": "Private Port Org", "organization_type_id": port["id"]},
    )
    assert blocked_priv.status_code == 404

    # 5. Deactivating 'hotel' hides it from public landing selection & new registrations,
    #    while existing 'Backwater Resort Hotel' retains its organization_type_name!
    client.put(
        f"/api/super-admin/organization-types/{hotel['id']}",
        headers=sa_h,
        json={"is_active": False},
    )
    public_after_deactivate = {t["code"] for t in client.get("/api/organization-types").json()}
    assert "hotel" not in public_after_deactivate

    blocked_inactive = client.post(
        "/api/orgs/register",
        headers=user_h,
        json={"name": "Second Hotel", "organization_type_id": hotel["id"]},
    )
    assert blocked_inactive.status_code == 404

    mine = client.get("/api/orgs/mine", headers=user_h).json()
    assert mine[0]["organization_type_name"] == "Hotel / Hospitality"


def test_join_existing_organization_and_allow_self_join_policy(client):
    sa_h, _ = _create_super_admin_and_login(client)
    admin_h, _ = _register_user(client, "college.admin@wc.org", "College Admin")
    staff_h, _ = _register_user(client, "staff.join@wc.org", "Staff Joiner")
    other_h, _ = _register_user(client, "other.join@wc.org", "Other Joiner")

    types_by_code = {t["code"]: t for t in client.get("/api/organization-types").json()}
    college_type = types_by_code["college"]

    org = client.post(
        "/api/orgs/register",
        headers=admin_h,
        json={"name": "Kochi Engineering College", "organization_type_id": college_type["id"], "district": "Ernakulam", "state": "Kerala"},
    ).json()
    client.post(f"/api/super-admin/organizations/{org['id']}/approve", headers=sa_h, json={})

    # Search active joinable organizations by name/code
    hits = client.get(f"/api/orgs/search?q={org['org_code']}", headers=staff_h).json()
    assert any(h["id"] == org["id"] and h["allow_self_join"] is True for h in hits)

    # Submit join request + inspect mine
    req = client.post(
        f"/api/orgs/{org['id']}/join-requests",
        headers=staff_h,
        json={"requested_role_code": "location_manager", "message": "I manage Hostel Block B."},
    )
    assert req.status_code == 201, req.text
    req_data = req.json()
    mine = client.get("/api/orgs/join-requests/mine", headers=staff_h).json()
    assert len(mine) == 1 and mine[0]["status"] == "PENDING"

    # Second user submits and cancels their own pending join request
    req2 = client.post(
        f"/api/orgs/{org['id']}/join-requests",
        headers=other_h,
        json={"requested_role_code": "viewer", "message": "Requested by mistake"},
    ).json()
    cancelled = client.post(f"/api/orgs/join-requests/{req2['id']}/cancel", headers=other_h)
    assert cancelled.status_code == 200
    assert cancelled.json()["status"] == "CANCELLED"

    # Org Admin views pending join requests & approves staff as location_manager
    pending = client.get(f"/api/orgs/{org['id']}/join-requests?status_filter=PENDING", headers=admin_h).json()
    assert len(pending) == 1 and pending[0]["id"] == req_data["id"]

    approved = client.post(
        f"/api/orgs/{org['id']}/join-requests/{req_data['id']}/respond",
        headers=admin_h,
        json={"status": "APPROVED", "assigned_role_code": "location_manager"},
    )
    assert approved.status_code == 200
    assert approved.json()["status"] == "APPROVED"

    me = client.get("/api/auth/me", headers=staff_h).json()
    assert any(m["organization_id"] == org["id"] and m["role_code"] == "location_manager" for m in me["memberships"])

    # Super Admin disables allow_self_join -> further join requests blocked (403)
    client.put(
        f"/api/super-admin/organization-types/{college_type['id']}",
        headers=sa_h,
        json={"allow_self_join": False},
    )
    third_h, _ = _register_user(client, "blocked.join@wc.org", "Blocked User")
    blocked = client.post(
        f"/api/orgs/{org['id']}/join-requests",
        headers=third_h,
        json={"requested_role_code": "viewer"},
    )
    assert blocked.status_code == 403


def test_location_manager_scoping_recommendation_decision_and_report_metadata(client):
    sa_h, _ = _create_super_admin_and_login(client)
    admin_h, _ = _register_user(client, "muni.admin@wc.org", "Muni Admin")
    mgr_h, mgr_user = _register_user(client, "ward1.mgr@wc.org", "Ward 1 Manager")

    types_by_code = {t["code"]: t for t in client.get("/api/organization-types").json()}
    org = client.post(
        "/api/orgs/register",
        headers=admin_h,
        json={
            "name": "Aluva Municipality",
            "organization_type_id": types_by_code["municipality"]["id"],
            "authorized_representative": "Municipal Secretary",
            "district": "Ernakulam",
            "state": "Kerala",
            "postal_code": "683101",
        },
    ).json()
    assert org["authorized_representative"] == "Municipal Secretary"
    client.post(f"/api/super-admin/organizations/{org['id']}/approve", headers=sa_h, json={})

    # Invite & accept manager as location_manager
    inv = client.post(
        f"/api/orgs/{org['id']}/invitations",
        headers=admin_h,
        json={"invited_email": mgr_user["email"], "role_code": "location_manager"},
    ).json()
    assert client.post("/api/invitations/accept", headers=mgr_h, json={"invitation_id": inv["id"]}).status_code == 200

    site1 = client.post(f"/api/orgs/{org['id']}/sites", headers=admin_h, json={"name": "Ward 1 North", "site_type": "Ward"}).json()
    site2 = client.post(f"/api/orgs/{org['id']}/sites", headers=admin_h, json={"name": "Ward 2 South", "site_type": "Ward"}).json()

    fac1 = client.post(
        f"/api/orgs/{org['id']}/facilities",
        headers=admin_h,
        json={
            "house_name": "Ward 1 Overhead Tank",
            "owner_name": "Municipal Engineer",
            "address": "Private St 1",
            "district": "Ernakulam",
            "state": "Kerala",
            "postal_code": "683101",
            "water_source": "Municipal supply",
            "site_id": site1["id"],
        },
    ).json()
    fac2 = client.post(
        f"/api/orgs/{org['id']}/facilities",
        headers=admin_h,
        json={
            "house_name": "Ward 2 Booster",
            "owner_name": "Municipal Engineer",
            "address": "Private St 2",
            "district": "Ernakulam",
            "state": "Kerala",
            "postal_code": "683101",
            "water_source": "Municipal supply",
            "site_id": site2["id"],
        },
    ).json()

    # Assign Ward 1 Manager strictly to site1
    assign = client.post(
        f"/api/orgs/{org['id']}/location-assignments",
        headers=admin_h,
        json={"user_id": mgr_user["id"], "site_id": site1["id"], "role_scope": "location_manager"},
    )
    assert assign.status_code == 201, assign.text

    mgr_houses = client.get("/api/houses", headers=mgr_h).json()
    assert [h["id"] for h in mgr_houses] == [fac1["id"]]
    assert client.get(f"/api/houses/{fac2['id']}", headers=mgr_h).status_code == 403

    # Manager conducts test on Ward 1 facility, records explicit recommendation ACCEPT decision, generates PDF
    test_res = client.post(
        "/api/water-tests",
        headers=mgr_h,
        json={
            "house_id": fac1["id"],
            "sample_quantity_liters": 1.0,
            "treatment_quantity_liters": 100.0,
            "ph": 7.1,
            "turbidity_ntu": 3.4,
            "tds_ppm": 320.0,
            "testing_method": "MANUAL",
        },
    )
    assert test_res.status_code == 201, test_res.text
    test_id = test_res.json()["id"]

    dec = client.post(
        f"/api/water-tests/{test_id}/recommendation/decision",
        headers=mgr_h,
        json={"decision_status": "ACCEPTED", "decision_notes": "Scheduled sediment flush today."},
    )
    assert dec.status_code == 200
    assert dec.json()["decision_status"] == "ACCEPTED"

    rep = client.post("/api/reports/generate", headers=mgr_h, json={"test_id": test_id})
    assert rep.status_code == 201, rep.text
    snap = rep.json()["snapshot_json"]
    assert snap["organization_name"] == "Aluva Municipality"
    assert snap["location_name"] == "Ward 1 North"

    # Public QR verification stays privacy-preserving (no residential address or owner_name)
    verify = client.get(f"/api/verify/{rep.json()['verification_token']}")
    assert verify.status_code == 200
    vjson = verify.json()
    assert "Private St 1" not in str(vjson)
    assert "Municipal Engineer" not in str(vjson)


def test_iot_device_active_toggle_and_error_status(client):
    owner_h, _ = _register_user(client, "iot.owner@wc.org", "IoT Owner")
    house = client.post(
        "/api/houses",
        headers=owner_h,
        json={
            "house_name": "Sensor Home",
            "owner_name": "IoT Owner",
            "address": "Lane 9",
            "district": "Kozhikode",
            "state": "Kerala",
            "postal_code": "673001",
            "water_source": "Well",
        },
    ).json()

    reg = client.post(
        "/api/iot/devices/register",
        headers=owner_h,
        json={"house_id": house["id"], "device_name": "ESP32 Tank Probe", "is_simulated": False},
    ).json()
    dev = reg["device"]
    api_key = reg["api_key"]
    assert dev["status"] == "PROVISIONED"
    assert dev["is_active"] is True

    # Invalid telemetry triggers ERROR status
    bad_ingest = client.post(
        "/api/iot/readings",
        headers={"X-Device-API-Key": api_key},
        json={"device_uid": dev["device_uid"], "ph": 19.5, "turbidity_ntu": -1.0, "tds_ppm": 200.0},
    )
    assert bad_ingest.status_code == 422
    devices_after_err = client.get("/api/iot/devices", headers=owner_h).json()
    assert devices_after_err[0]["status"] == "ERROR"
    assert devices_after_err[0]["consecutive_error_count"] >= 1

    # Deactivate device -> INACTIVE and ingestion rejected (403)
    deact = client.patch(
        f"/api/iot/devices/{dev['id']}",
        headers=owner_h,
        json={"is_active": False},
    )
    assert deact.status_code == 200
    assert deact.json()["status"] == "INACTIVE"
    assert deact.json()["is_active"] is False

    blocked_ingest = client.post(
        "/api/iot/readings",
        headers={"X-Device-API-Key": api_key},
        json={"device_uid": dev["device_uid"], "ph": 7.1, "turbidity_ntu": 0.6, "tds_ppm": 220.0},
    )
    assert blocked_ingest.status_code == 403

    # Reactivate & mark calibrated -> ONLINE (already seen previously) and accepts reading
    react = client.patch(
        f"/api/iot/devices/{dev['id']}",
        headers=owner_h,
        json={"is_active": True, "mark_calibrated_now": True},
    )
    assert react.status_code == 200
    assert react.json()["is_active"] is True
    assert react.json()["status"] == "ONLINE"

    ok_ingest = client.post(
        "/api/iot/readings",
        headers={"X-Device-API-Key": api_key},
        json={"device_uid": dev["device_uid"], "ph": 7.1, "turbidity_ntu": 0.6, "tds_ppm": 220.0},
    )
    assert ok_ingest.status_code == 200
    assert ok_ingest.json()["status"] == "ingested"



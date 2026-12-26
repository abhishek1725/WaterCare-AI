"""Comprehensive tests for organization-aware login, membership isolation, and context switching."""

import uuid

from app.core.security import decode_local_token, hash_password
from app.database.session import SessionLocal
from app.models.entities import AuditLog, OrganizationMember, OrganizationType, Profile


def _create_super_admin_and_login(client, email: str = "sa-auth@watercare.org"):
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
    return {"Authorization": f"Bearer {data['access_token']}"}, data["user"]


def _create_approved_org(client, sa_headers, creator_headers, type_code: str, name: str):
    db = SessionLocal()
    org_type = db.query(OrganizationType).filter(OrganizationType.code == type_code).first()
    assert org_type is not None, f"Missing org type {type_code}"
    org_type_id = str(org_type.id)
    custom_fields = {}
    for field in org_type.fields or []:
        if field.is_required:
            if field.field_type == "select" and field.options_json:
                custom_fields[field.field_key] = field.options_json[0]
            else:
                custom_fields[field.field_key] = f"REG-{type_code.upper()}-001"
    db.close()

    res = client.post(
        "/api/orgs/register",
        headers=creator_headers,
        json={
            "name": name,
            "organization_type_id": org_type_id,
            "district": "Ernakulam",
            "state": "Kerala",
            "custom_fields_json": custom_fields,
        },
    )
    assert res.status_code == 201, res.text
    org = res.json()
    if org["status"] != "ACTIVE":
        app_res = client.post(
            f"/api/super-admin/organizations/{org['id']}/approve",
            headers=sa_headers,
            json={"reason": "Approved for integration test"},
        )
        assert app_res.status_code == 200, app_res.text
        org = app_res.json()
    return org


def _create_facility(client, headers, org_id: str, name: str):
    res = client.post(
        "/api/houses",
        headers={**headers, "X-Organization-Id": org_id},
        json={
            "organization_id": org_id,
            "house_name": name,
            "owner_name": "Facility Coordinator",
            "address": "101 Water Ave",
            "district": "Ernakulam",
            "state": "Kerala",
            "postal_code": "682001",
            "water_source": "Borewell",
            "description": "Test facility",
        },
    )
    assert res.status_code == 201, res.text
    return res.json()


def test_org_login_scenarios_a_b_d_and_no_account_lockout(client):
    """Covers Cases 1, 2, 3, 4, 8: correct org, wrong org without account disable/leak, and zero-membership onboarding."""
    sa_h, _ = _create_super_admin_and_login(client)
    hh_h, _ = _register_user(client, "homeowner@watercare.org", "Home Owner")
    school_h, school_user = _register_user(client, "principal@school.org", "School Principal")
    hosp_h, _ = _register_user(client, "director@hospital.org", "Hospital Director")
    _register_user(client, "fresh@watercare.org", "Fresh Unassigned User")

    hh_org = _create_approved_org(client, sa_h, hh_h, "household", "Menon Residence")
    school_org = _create_approved_org(client, sa_h, school_h, "school", "St Marys Public School")
    _create_approved_org(client, sa_h, hosp_h, "hospital", "City General Hospital")

    # Case 1: Household credentials + Household selection -> allowed and scoped
    hh_login = client.post(
        "/api/auth/login",
        json={"email": "homeowner@watercare.org", "password": "StrongPassword!123", "org_type_code": "household"},
    )
    assert hh_login.status_code == 200, hh_login.text
    hh_data = hh_login.json()
    assert hh_data["authorized_organization_id"] == hh_org["id"]
    assert hh_data["requires_onboarding"] is False
    assert decode_local_token(hh_data["access_token"]).get("org_id") == hh_org["id"]

    # Case 2: School credentials + School selection -> allowed and scoped
    school_login = client.post(
        "/api/auth/login",
        json={"email": "principal@school.org", "password": "StrongPassword!123", "org_type_code": "school"},
    )
    assert school_login.status_code == 200, school_login.text
    assert school_login.json()["authorized_organization_id"] == school_org["id"]

    # Case 3: School credentials + Household selection -> 403, no private org leak, account remains active
    wrong_hh = client.post(
        "/api/auth/login",
        json={"email": "principal@school.org", "password": "StrongPassword!123", "org_type_code": "household"},
    )
    assert wrong_hh.status_code == 403
    detail = wrong_hh.json()["detail"]
    assert detail == "Your account is not associated with this organization. Please select the correct organization or request access."
    assert "St Marys Public School" not in detail
    assert school_org["id"] not in detail

    # Account must NOT be locked or disabled by wrong org selection -> immediate School login still succeeds
    db = SessionLocal()
    refreshed_school_user = db.query(Profile).filter(Profile.id == uuid.UUID(school_user["id"])).first()
    assert refreshed_school_user.is_active is True
    assert int(refreshed_school_user.failed_login_attempts or 0) == 0
    denied_audit = (
        db.query(AuditLog)
        .filter(AuditLog.actor_user_id == refreshed_school_user.id, AuditLog.action == "ORG_LOGIN_DENIED")
        .first()
    )
    assert denied_audit is not None
    db.close()

    retry_school = client.post(
        "/api/auth/login",
        json={"email": "principal@school.org", "password": "StrongPassword!123", "org_type_code": "school"},
    )
    assert retry_school.status_code == 200

    # Case 4: Hospital credentials + College selection -> 403
    wrong_college = client.post(
        "/api/auth/login",
        json={"email": "director@hospital.org", "password": "StrongPassword!123", "org_type_code": "college"},
    )
    assert wrong_college.status_code == 403

    # Case 8: User without any organization membership -> credentials valid, onboarding required, zero org dashboard access
    no_org_login = client.post(
        "/api/auth/login",
        json={"email": "fresh@watercare.org", "password": "StrongPassword!123", "org_type_code": "household"},
    )
    assert no_org_login.status_code == 200, no_org_login.text
    no_org_data = no_org_login.json()
    assert no_org_data["authorized_organization_id"] is None
    assert no_org_data["requires_onboarding"] is True
    assert decode_local_token(no_org_data["access_token"]).get("org_id") is None
    # Cannot access another org's dashboard or houses
    assert client.get(f"/api/orgs/{hh_org['id']}/overview", headers={"Authorization": f"Bearer {no_org_data['access_token']}"}).status_code == 403
    assert client.get("/api/houses", headers={"Authorization": f"Bearer {no_org_data['access_token']}"}).json() == []


def test_multi_org_isolation_cross_org_api_tampering_and_switching(client):
    """Covers Cases 5, 10, 11, 12: multi-org membership isolation, header/ID tampering rejection, and switching."""
    sa_h, _ = _create_super_admin_and_login(client, "sa-multi@watercare.org")
    multi_h, multi_user = _register_user(client, "multi@watercare.org", "Multi Org Operator")
    other_h, _ = _register_user(client, "otherorg@watercare.org", "External Household")

    college_org = _create_approved_org(client, sa_h, multi_h, "college", "Cochin Science College")
    hospital_org = _create_approved_org(client, sa_h, multi_h, "hospital", "Metro Care Hospital")
    external_org = _create_approved_org(client, sa_h, other_h, "household", "Private Villa")

    college_fac = _create_facility(client, multi_h, college_org["id"], "College Chemistry Block")
    hospital_fac = _create_facility(client, multi_h, hospital_org["id"], "Hospital ICU Wing")
    external_fac = _create_facility(client, other_h, external_org["id"], "Private Villa Sump")

    # Case 5: User belongs to College and Hospital, logs in with College selected -> College ONLY
    college_login = client.post(
        "/api/auth/login",
        json={"email": "multi@watercare.org", "password": "StrongPassword!123", "org_type_code": "college"},
    )
    assert college_login.status_code == 200, college_login.text
    college_data = college_login.json()
    assert college_data["authorized_organization_id"] == college_org["id"]
    c_headers = {"Authorization": f"Bearer {college_data['access_token']}"}

    # Unscoped list returns ONLY College facility, NOT Hospital facility
    houses = client.get("/api/houses", headers=c_headers).json()
    assert [h["id"] for h in houses] == [college_fac["id"]]

    # Direct access to College facility works; direct access to Hospital or External facility -> 403
    assert client.get(f"/api/houses/{college_fac['id']}", headers=c_headers).status_code == 200
    assert client.get(f"/api/houses/{hospital_fac['id']}", headers=c_headers).status_code == 403
    assert client.get(f"/api/houses/{external_fac['id']}", headers=c_headers).status_code == 403

    # Case 10 & 11: Tampering X-Organization-Id header or organization_id in body while scoped to College -> 403
    tampered_header = client.get(
        "/api/houses",
        headers={**c_headers, "X-Organization-Id": hospital_org["id"]},
    )
    assert tampered_header.status_code == 403

    tampered_org_overview = client.get(
        f"/api/orgs/{hospital_org['id']}/overview",
        headers=c_headers,
    )
    assert tampered_org_overview.status_code == 403

    tampered_create = client.post(
        "/api/houses",
        headers={**c_headers, "X-Organization-Id": hospital_org["id"]},
        json={
            "organization_id": hospital_org["id"],
            "house_name": "Unauthorized Cross-Org Tank",
            "owner_name": "Multi Org Operator",
            "address": "101 Water Ave",
            "district": "Ernakulam",
            "state": "Kerala",
            "postal_code": "682001",
            "water_source": "Borewell",
        },
    )
    assert tampered_create.status_code == 403

    # Cannot forge access to unrelated org either
    assert client.post(
        "/api/auth/switch-organization",
        headers=c_headers,
        json={"organization_id": external_org["id"]},
    ).status_code == 403

    # Case 12: Authorized switch to Hospital refreshes scoped token -> Hospital allowed, College now blocked
    switch_res = client.post(
        "/api/auth/switch-organization",
        headers=c_headers,
        json={"organization_id": hospital_org["id"]},
    )
    assert switch_res.status_code == 200, switch_res.text
    switch_data = switch_res.json()
    assert switch_data["authorized_organization_id"] == hospital_org["id"]
    h_headers = {"Authorization": f"Bearer {switch_data['access_token']}"}
    assert decode_local_token(switch_data["access_token"]).get("org_id") == hospital_org["id"]

    switched_houses = client.get("/api/houses", headers=h_headers).json()
    assert [h["id"] for h in switched_houses] == [hospital_fac["id"]]
    assert client.get(f"/api/houses/{hospital_fac['id']}", headers=h_headers).status_code == 200
    assert client.get(f"/api/houses/{college_fac['id']}", headers=h_headers).status_code == 403


def test_revoked_membership_suspended_org_and_super_admin_separation(client):
    """Covers Cases 6, 7, 9: revoked membership, suspended organization, and Super Admin separation."""
    sa_h, _ = _create_super_admin_and_login(client, "sa-status@watercare.org")
    school_h, school_user = _register_user(client, "staff@school.org", "School Admin")
    hosp_h, _ = _register_user(client, "hospadmin@watercare.org", "Hospital Admin")

    school_org = _create_approved_org(client, sa_h, school_h, "school", "Greenfield School")
    hosp_org = _create_approved_org(client, sa_h, hosp_h, "hospital", "Sunrise Hospital")

    # Case 6: Revoke membership -> login with school selection returns 403
    db = SessionLocal()
    mem = (
        db.query(OrganizationMember)
        .filter(
            OrganizationMember.organization_id == uuid.UUID(school_org["id"]),
            OrganizationMember.user_id == uuid.UUID(school_user["id"]),
        )
        .first()
    )
    assert mem is not None
    mem.status = "REMOVED"
    db.commit()
    db.close()

    revoked_login = client.post(
        "/api/auth/login",
        json={"email": "staff@school.org", "password": "StrongPassword!123", "org_type_code": "school"},
    )
    assert revoked_login.status_code == 403
    assert "revoked" in revoked_login.json()["detail"].lower()

    # Case 7: Suspend organization -> active member login with hospital selection returns 403
    susp_res = client.post(
        f"/api/super-admin/organizations/{hosp_org['id']}/suspend",
        headers=sa_h,
        json={"reason": "Compliance review"},
    )
    assert susp_res.status_code == 200
    assert susp_res.json()["status"] == "SUSPENDED"

    susp_login = client.post(
        "/api/auth/login",
        json={"email": "hospadmin@watercare.org", "password": "StrongPassword!123", "org_type_code": "hospital"},
    )
    assert susp_login.status_code == 403
    assert "suspended" in susp_login.json()["detail"].lower()

    # Case 9: Super Admin login stays independent of org_type_code; normal users cannot escalate via org_type_code
    sa_login = client.post(
        "/api/auth/login",
        json={"email": "sa-status@watercare.org", "password": "SuperAdminPass!123", "org_type_code": "household"},
    )
    assert sa_login.status_code == 200, sa_login.text
    assert sa_login.json()["user"]["is_super_admin"] is True
    assert decode_local_token(sa_login.json()["access_token"]).get("org_id") is None
    assert client.get("/api/super-admin/overview", headers={"Authorization": f"Bearer {sa_login.json()['access_token']}"}).status_code == 200

    # Tampered/non-existent org_type_code like super_admin cannot escalate a normal user
    fake_type_login = client.post(
        "/api/auth/login",
        json={"email": "hospadmin@watercare.org", "password": "StrongPassword!123", "org_type_code": "super_admin"},
    )
    assert fake_type_login.status_code == 403

"""Integration & security tests for Supabase Google OAuth authentication, account linking, and org scoping."""

from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
import uuid

from cryptography.hazmat.primitives.asymmetric import rsa
import jwt

from app.core import security
from app.core.config import get_settings
from app.core.security import decode_local_token, hash_password
from app.database.session import SessionLocal
from app.models.entities import AuditLog, Profile
from app.models.org_entities import OrganizationMember, OrganizationType


def _mint_supabase_google_jwt(
    *,
    secret: str,
    sub: uuid.UUID,
    email: str,
    full_name: str = "Google User",
    email_verified: bool = True,
    provider: str = "google",
    injected_role: str | None = None,
    issuer: str = "https://example-project.supabase.co/auth/v1",
    audience: str = "authenticated",
    exp_delta_minutes: int = 30,
) -> str:
    now = datetime.now(timezone.utc)
    user_meta: dict = {
        "full_name": full_name,
        "email_verified": email_verified,
    }
    if injected_role:
        user_meta["role"] = injected_role
    payload = {
        "sub": str(sub),
        "email": email,
        "email_verified": email_verified,
        "iss": issuer,
        "aud": audience,
        "role": "authenticated",
        "app_metadata": {"provider": provider, "providers": [provider]},
        "user_metadata": user_meta,
        "amr": [{"method": "oauth", "provider": provider}],
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(minutes=exp_delta_minutes)).timestamp()),
    }
    return jwt.encode(payload, secret, algorithm="HS256")


def _create_super_admin_and_login(client, email: str = "sa-oauth@watercare.org"):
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
    db.refresh(sa)
    sa_id = sa.id
    db.close()

    res = client.post("/api/auth/login", json={"email": email, "password": "SuperAdminPass!123"})
    assert res.status_code == 200, res.text
    return {"Authorization": f"Bearer {res.json()['access_token']}"}, sa_id


def _register_local_user(client, email: str, full_name: str, role: str = "owner"):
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
    assert org_type is not None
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
            json={"reason": "Approved for OAuth test"},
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
            "description": "OAuth test facility",
        },
    )
    assert res.status_code == 201, res.text
    return res.json()


def test_google_oauth_org_validation_linking_and_security(client, monkeypatch):
    """Test Google OAuth authorized orgs, wrong org rejection, multi-org isolation, new-user onboarding, linking, and Super Admin isolation."""
    sa_h, sa_id = _create_super_admin_and_login(client)
    hh_h, hh_user = _register_local_user(client, "hh.google@gmail.com", "Household Google User")
    school_h, school_user = _register_local_user(client, "school.google@gmail.com", "School Google User")
    multi_h, multi_user = _register_local_user(client, "multi.google@gmail.com", "Multi Org Google User")

    hh_org = _create_approved_org(client, sa_h, hh_h, "household", "Google Household")
    school_org = _create_approved_org(client, sa_h, school_h, "school", "Google Public School")
    college_org = _create_approved_org(client, sa_h, multi_h, "college", "Google Science College")
    hosp_org = _create_approved_org(client, sa_h, multi_h, "hospital", "Google City Hospital")

    _create_facility(client, hh_h, hh_org["id"], "Home Sump")
    school_fac = _create_facility(client, school_h, school_org["id"], "School Science Lab")
    college_fac = _create_facility(client, multi_h, college_org["id"], "College Chemistry Block")
    hosp_fac = _create_facility(client, multi_h, hosp_org["id"], "Hospital ICU Wing")

    # Enable Supabase Auth mode with a test HS256 JWT secret
    settings = get_settings()
    supabase_secret = "test-supabase-jwt-secret-with-enough-length-32bytes"
    monkeypatch.setattr(settings, "auth_provider", "supabase")
    monkeypatch.setattr(settings, "supabase_url", "https://example-project.supabase.co")
    monkeypatch.setattr(settings, "supabase_anon_key", "public-anon-key")
    monkeypatch.setattr(settings, "supabase_jwt_secret", supabase_secret)
    monkeypatch.setattr(settings, "supabase_service_role_key", "do-not-expose-service-key")

    # Verify /api/auth/config exposes google_oauth_enabled without leaking server secrets
    cfg = client.get("/api/auth/config").json()
    assert cfg["auth_provider"] == "supabase"
    assert cfg["google_oauth_enabled"] is True
    assert "supabase_jwt_secret" not in cfg
    assert "supabase_service_role_key" not in cfg

    # 1. Google login with authorized Household account
    hh_supa_token = _mint_supabase_google_jwt(
        secret=supabase_secret,
        sub=uuid.UUID(hh_user["id"]),
        email="hh.google@gmail.com",
        full_name="Household Google User",
    )
    hh_val = client.post(
        "/api/auth/validate-organization",
        headers={"Authorization": f"Bearer {hh_supa_token}"},
        json={"org_type_code": "household"},
    )
    assert hh_val.status_code == 200, hh_val.text
    hh_auth = hh_val.json()
    assert hh_auth["authorized_organization_id"] == hh_org["id"]
    assert hh_auth["requires_onboarding"] is False
    assert decode_local_token(hh_auth["access_token"]).get("org_id") == hh_org["id"]

    # 2. Google login with authorized School account AND existing-account email linking (different UUID)
    school_supa_id = uuid.uuid4()
    school_linked_token = _mint_supabase_google_jwt(
        secret=supabase_secret,
        sub=school_supa_id,  # New Supabase UUID linking to existing email/password profile
        email="school.google@gmail.com",
        full_name="Overwritten Attempt Name",
    )
    school_val = client.post(
        "/api/auth/validate-organization",
        headers={"Authorization": f"Bearer {school_linked_token}"},
        json={"org_type_code": "school"},
    )
    assert school_val.status_code == 200, school_val.text
    school_auth = school_val.json()
    assert school_auth["authorized_organization_id"] == school_org["id"]
    assert school_auth["user"]["id"] == school_user["id"]
    assert school_auth["user"]["supabase_user_id"] == str(school_supa_id)
    assert school_auth["user"]["role"] == "owner"  # Existing role preserved
    assert school_auth["user"]["full_name"] == "School Google User"  # Existing profile preserved
    assert any(m["organization_id"] == school_org["id"] and m["role_code"] == "org_admin" for m in school_auth["user"]["memberships"])

    # Repeated Google sign-in succeeds cleanly without creating duplicate profiles
    repeat_val = client.post(
        "/api/auth/validate-organization",
        headers={"Authorization": f"Bearer {school_linked_token}"},
        json={"org_type_code": "school"},
    )
    assert repeat_val.status_code == 200

    # A different Supabase UUID cannot hijack an email already linked to school_supa_id
    other_sub_token = _mint_supabase_google_jwt(
        secret=supabase_secret,
        sub=uuid.uuid4(),
        email="school.google@gmail.com",
    )
    assert (
        client.post(
            "/api/auth/validate-organization",
            headers={"Authorization": f"Bearer {other_sub_token}"},
            json={"org_type_code": "school"},
        ).status_code
        == 403
    )

    # Confirm no duplicate Profile row was created for school.google@gmail.com and supabase_user_id is saved
    db = SessionLocal()
    assert db.query(Profile).filter(Profile.email == "school.google@gmail.com").count() == 1
    saved_school = db.query(Profile).filter(Profile.id == uuid.UUID(school_user["id"])).first()
    assert saved_school.supabase_user_id == school_supa_id
    assert (
        db.query(AuditLog)
        .filter(AuditLog.actor_user_id == uuid.UUID(school_user["id"]), AuditLog.action == "USER_OAUTH_LOGIN")
        .first()
        is not None
    )
    db.close()

    # 3. Unverified email cannot link to existing account
    unverified_token = _mint_supabase_google_jwt(
        secret=supabase_secret,
        sub=uuid.uuid4(),
        email="school.google@gmail.com",
        email_verified=False,
    )
    assert (
        client.post(
            "/api/auth/validate-organization",
            headers={"Authorization": f"Bearer {unverified_token}"},
            json={"org_type_code": "school"},
        ).status_code
        == 403
    )

    # 4. College/Multi-org Google user selecting Household -> 403 denied without disabling account
    multi_supa_token = _mint_supabase_google_jwt(
        secret=supabase_secret,
        sub=uuid.UUID(multi_user["id"]),
        email="multi.google@gmail.com",
    )
    wrong_org = client.post(
        "/api/auth/validate-organization",
        headers={"Authorization": f"Bearer {multi_supa_token}"},
        json={"org_type_code": "household"},
    )
    assert wrong_org.status_code == 403
    assert "not associated with this organization" in wrong_org.json()["detail"].lower()

    # 5. Same multi-org Google user selecting College -> scoped ONLY to College; cross-org access to Hospital or School blocked
    college_val = client.post(
        "/api/auth/validate-organization",
        headers={"Authorization": f"Bearer {multi_supa_token}"},
        json={"org_type_code": "college"},
    )
    assert college_val.status_code == 200, college_val.text
    c_scoped_headers = {"Authorization": f"Bearer {college_val.json()['access_token']}"}
    houses = client.get("/api/houses", headers=c_scoped_headers).json()
    assert [h["id"] for h in houses] == [college_fac["id"]]
    assert client.get(f"/api/houses/{hosp_fac['id']}", headers=c_scoped_headers).status_code == 403
    assert client.get(f"/api/houses/{school_fac['id']}", headers=c_scoped_headers).status_code == 403
    assert client.get("/api/houses", headers={**c_scoped_headers, "X-Organization-Id": hosp_org["id"]}).status_code == 403

    # Switching from College -> Hospital refreshes scoped token in Supabase mode too
    switch_res = client.post(
        "/api/auth/switch-organization",
        headers=c_scoped_headers,
        json={"organization_id": hosp_org["id"]},
    )
    assert switch_res.status_code == 200, switch_res.text
    h_scoped_headers = {"Authorization": f"Bearer {switch_res.json()['access_token']}"}
    assert [h["id"] for h in client.get("/api/houses", headers=h_scoped_headers).json()] == [hosp_fac["id"]]

    # 6. Brand-new Google account -> auto-provisioned with non-privileged 'user' role (ignores injected 'admin'/'owner') & routes to onboarding
    new_google_id = uuid.uuid4()
    new_google_token = _mint_supabase_google_jwt(
        secret=supabase_secret,
        sub=new_google_id,
        email="brandnew.google@gmail.com",
        full_name="New Google User",
        injected_role="admin",
    )
    new_val = client.post(
        "/api/auth/validate-organization",
        headers={"Authorization": f"Bearer {new_google_token}"},
        json={"org_type_code": "household"},
    )
    assert new_val.status_code == 200, new_val.text
    new_data = new_val.json()
    assert new_data["requires_onboarding"] is True
    assert new_data["authorized_organization_id"] is None
    assert new_data["user"]["role"] == "user"
    assert new_data["user"]["platform_role"] == "user"
    assert new_data["user"]["is_super_admin"] is False
    assert new_data["user"]["memberships"] == []
    assert client.get("/api/super-admin/overview", headers={"Authorization": f"Bearer {new_data['access_token']}"}).status_code == 403

    # 7. Super Admin cannot authenticate via Google OAuth (kept separate from platform credentials)
    sa_oauth_token = _mint_supabase_google_jwt(
        secret=supabase_secret,
        sub=sa_id,
        email="sa-oauth@watercare.org",
    )
    sa_oauth_res = client.post(
        "/api/auth/validate-organization",
        headers={"Authorization": f"Bearer {sa_oauth_token}"},
        json={"org_type_code": "household"},
    )
    assert sa_oauth_res.status_code == 403
    assert "platform credentials" in sa_oauth_res.json()["detail"].lower()

    # 8. Strict Supabase JWT verification: reject expired tokens, wrong issuer, wrong audience, invalid signature
    expired_token = _mint_supabase_google_jwt(
        secret=supabase_secret,
        sub=uuid.UUID(hh_user["id"]),
        email="hh.google@gmail.com",
        exp_delta_minutes=-10,
    )
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {expired_token}"}).status_code == 401

    wrong_iss_token = _mint_supabase_google_jwt(
        secret=supabase_secret,
        sub=uuid.UUID(hh_user["id"]),
        email="hh.google@gmail.com",
        issuer="https://malicious-project.supabase.co/auth/v1",
    )
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {wrong_iss_token}"}).status_code == 401

    wrong_aud_token = _mint_supabase_google_jwt(
        secret=supabase_secret,
        sub=uuid.UUID(hh_user["id"]),
        email="hh.google@gmail.com",
        audience="wrong-audience",
    )
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {wrong_aud_token}"}).status_code == 401

    bad_sig_token = _mint_supabase_google_jwt(
        secret="wrong-secret-key-that-must-fail-verification",
        sub=uuid.UUID(hh_user["id"]),
        email="hh.google@gmail.com",
    )
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {bad_sig_token}"}).status_code == 401

    # 9. Asymmetric RS256 JWKS verification path (without requiring SUPABASE_JWT_SECRET)
    private_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    public_key = private_key.public_key()
    monkeypatch.setattr(settings, "supabase_jwt_secret", "")
    monkeypatch.setattr(
        security,
        "_get_jwks_client",
        lambda _url: SimpleNamespace(get_signing_key_from_jwt=lambda _tok: SimpleNamespace(key=public_key)),
    )
    now = datetime.now(timezone.utc)
    rs_payload = {
        "sub": str(hh_user["id"]),
        "email": "hh.google@gmail.com",
        "email_verified": True,
        "iss": "https://example-project.supabase.co/auth/v1",
        "aud": "authenticated",
        "app_metadata": {"provider": "google", "providers": ["google"]},
        "user_metadata": {"full_name": "Household Google User", "email_verified": True},
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(minutes=20)).timestamp()),
    }
    rs_token = jwt.encode(rs_payload, private_key, algorithm="RS256", headers={"kid": "test-rsa-key-1"})
    jwks_me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {rs_token}"})
    assert jwks_me.status_code == 200, jwks_me.text
    assert jwks_me.json()["email"] == "hh.google@gmail.com"

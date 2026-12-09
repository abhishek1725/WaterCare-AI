"""End-to-end integration tests across auth, houses, testing, reports, QR, and IoT."""

from app.core.security import hash_password
from app.database.session import SessionLocal
from app.models.entities import Profile


def _register_and_login(client, email: str, role: str = "owner", full_name: str = "Test User"):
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
    return data["access_token"], data["user"]


def test_full_owner_tenant_admin_and_qr_workflow(client):
    # 1. Owner registers and creates a house
    owner_token, owner_user = _register_and_login(client, "owner1@example.com", "owner", "Aarav Patel")
    owner_headers = {"Authorization": f"Bearer {owner_token}"}

    house_res = client.post(
        "/api/houses",
        headers=owner_headers,
        json={
            "house_name": "Green Valley Villa",
            "owner_name": "Aarav Patel",
            "address": "42 Lotus Road",
            "district": "Ernakulam",
            "state": "Kerala",
            "postal_code": "682001",
            "water_source": "Well",
            "description": "Primary family house",
        },
    )
    assert house_res.status_code == 201, house_res.text
    house = house_res.json()
    assert house["property_id"].startswith("WC-PROP-")

    # 2. Tenant registers and cannot see house before assignment
    tenant_token, _ = _register_and_login(client, "tenant1@example.com", "tenant", "Neha Sharma")
    tenant_headers = {"Authorization": f"Bearer {tenant_token}"}
    assert client.get("/api/houses", headers=tenant_headers).json() == []

    # Owner assigns tenant
    assign_res = client.post(
        f"/api/houses/{house['id']}/members",
        headers=owner_headers,
        json={"user_email": "tenant1@example.com", "can_view_history": True, "can_download_reports": True},
    )
    assert assign_res.status_code == 201, assign_res.text
    assert len(client.get("/api/houses", headers=tenant_headers).json()) == 1

    # 3. Tenant cannot conduct manual tests (forbidden)
    forbidden_test = client.post(
        "/api/water-tests",
        headers=tenant_headers,
        json={
            "house_id": house["id"],
            "sample_quantity_liters": 1.0,
            "treatment_quantity_liters": 20.0,
            "ph": 7.2,
            "turbidity_ntu": 2.0,
            "tds_ppm": 350.0,
            "testing_method": "MANUAL",
        },
    )
    assert forbidden_test.status_code == 403

    # 4. Owner conducts manual test (exact example from spec)
    test_res = client.post(
        "/api/water-tests",
        headers=owner_headers,
        json={
            "house_id": house["id"],
            "sample_quantity_liters": 1.0,
            "treatment_quantity_liters": 20.0,
            "ph": 7.2,
            "turbidity_ntu": 2.0,
            "tds_ppm": 350.0,
            "testing_method": "MANUAL",
        },
    )
    assert test_res.status_code == 201, test_res.text
    test_data = test_res.json()
    assert test_data["ml_status"] == "AVAILABLE"
    assert test_data["overall_screening_result"] == "Requires attention"
    assert test_data["ml_prediction"]["validation_status"] == "DEVELOPMENT_UNVALIDATED"
    assert test_data["ml_prediction"]["predicted_label"] in {"Safe", "Unsafe"}

    # 5. Generate PDF Report and verify QR endpoint
    rep_res = client.post(
        "/api/reports/generate",
        headers=owner_headers,
        json={"test_id": test_data["id"]},
    )
    assert rep_res.status_code == 201, rep_res.text
    report = rep_res.json()

    pdf_res = client.get(f"/api/reports/{report['id']}/download", headers=tenant_headers)
    assert pdf_res.status_code == 200
    assert pdf_res.headers["content-type"] == "application/pdf"
    assert pdf_res.content[:4] == b"%PDF"

    # Public QR verification works without auth & avoids personal owner contact leakage
    verify_res = client.get(f"/api/verify/{report['verification_token']}")
    assert verify_res.status_code == 200, verify_res.text
    verify_data = verify_res.json()
    assert verify_data["verified"] is True
    assert verify_data["property_id"] == house["property_id"]
    assert "email" not in verify_data
    assert "address" not in verify_data

    # 6. IoT Device Registration, Ingestion, Duplicate Prevention, and Invalid Reading Rejection
    dev_res = client.post(
        "/api/iot/devices/register",
        headers=owner_headers,
        json={
            "house_id": house["id"],
            "device_name": "Well Node 1",
            "device_uid": "ESP32-TEST-99",
            "is_simulated": False,
        },
    )
    assert dev_res.status_code == 201, dev_res.text
    dev_payload = dev_res.json()
    api_key = dev_payload["api_key"]

    iot_ingest = client.post(
        "/api/iot/readings",
        headers={"X-Device-API-Key": api_key},
        json={
            "device_uid": "ESP32-TEST-99",
            "ph": 7.4,
            "turbidity_ntu": 0.7,
            "tds_ppm": 290.0,
            "reading_sequence": "seq-001",
            "is_simulated": False,
        },
    )
    assert iot_ingest.status_code == 200
    assert iot_ingest.json()["status"] == "ingested"
    assert iot_ingest.json()["data_source_type"] == "REAL_IOT"

    # Duplicate sequence idempotency
    iot_dup = client.post(
        "/api/iot/readings",
        headers={"X-Device-API-Key": api_key},
        json={
            "device_uid": "ESP32-TEST-99",
            "ph": 7.4,
            "turbidity_ntu": 0.7,
            "tds_ppm": 290.0,
            "reading_sequence": "seq-001",
            "is_simulated": False,
        },
    )
    assert iot_dup.status_code == 200
    assert iot_dup.json()["status"] == "duplicate_ignored"

    # Invalid reading rejected
    iot_bad = client.post(
        "/api/iot/readings",
        headers={"X-Device-API-Key": api_key},
        json={
            "device_uid": "ESP32-TEST-99",
            "ph": 19.5,
            "turbidity_ntu": -1.0,
            "tds_ppm": 290.0,
            "reading_sequence": "seq-002",
        },
    )
    assert iot_bad.status_code == 422

    # 7. Dashboard summary & trends
    summary_res = client.get("/api/dashboard/summary", headers=owner_headers)
    assert summary_res.status_code == 200
    assert summary_res.json()["total_tests"] == 2

    trends_res = client.get("/api/dashboard/trends?granularity=daily", headers=owner_headers)
    assert trends_res.status_code == 200
    assert len(trends_res.json()["points"]) >= 1

    # 8. Admin check (create admin profile directly in DB and sign in)
    db = SessionLocal()
    db.add(
        Profile(
            email="sysadmin@example.com",
            full_name="System Admin",
            role="admin",
            password_hash=hash_password("AdminPass!123"),
            is_active=True,
        )
    )
    db.commit()
    db.close()

    admin_login = client.post(
        "/api/auth/login",
        json={"email": "sysadmin@example.com", "password": "AdminPass!123"},
    )
    assert admin_login.status_code == 200
    admin_headers = {"Authorization": f"Bearer {admin_login.json()['access_token']}"}
    assert len(client.get("/api/admin/users", headers=admin_headers).json()) == 3
    assert len(client.get("/api/admin/audit-logs", headers=admin_headers).json()) >= 1

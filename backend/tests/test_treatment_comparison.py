"""Comprehensive tests for Before-and-After Water Treatment Analysis (all 13 scenarios)."""


def _register_user(client, email: str, role: str, full_name: str):
    res = client.post(
        "/api/auth/register",
        json={
            "email": email,
            "password": "StrongPassword!123",
            "full_name": full_name,
            "role": role,
        },
    )
    assert res.status_code == 201, res.text
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def _create_house(client, headers, name: str):
    res = client.post(
        "/api/houses",
        headers=headers,
        json={
            "house_name": name,
            "owner_name": "Test Owner",
            "address": "12 Lake View",
            "district": "Ernakulam",
            "state": "Kerala",
            "postal_code": "682001",
            "water_source": "Well",
        },
    )
    assert res.status_code == 201, res.text
    return res.json()


def test_before_and_after_treatment_lifecycle_manual_iot_cycles_and_permissions(client):
    owner_hdr = _register_user(client, "trt_owner@example.com", "owner", "Owner One")
    tenant_hdr = _register_user(client, "trt_tenant@example.com", "tenant", "Tenant One")
    other_owner_hdr = _register_user(client, "other_owner@example.com", "owner", "Other Owner")

    house1 = _create_house(client, owner_hdr, "Villa Alpha")
    house2 = _create_house(client, other_owner_hdr, "Villa Beta")

    # Assign tenant to house1
    assign = client.post(
        f"/api/houses/{house1['id']}/members",
        headers=owner_hdr,
        json={"user_email": "trt_tenant@example.com", "can_view_history": True, "can_download_reports": True},
    )
    assert assign.status_code == 201

    # 1. Initial test without treatment
    init_clean = client.post(
        "/api/water-tests",
        headers=owner_hdr,
        json={
            "house_id": house1["id"],
            "sample_quantity_liters": 1.0,
            "treatment_quantity_liters": 20.0,
            "ph": 7.2,
            "turbidity_ntu": 0.5,
            "tds_ppm": 150.0,
            "testing_method": "MANUAL",
        },
    )
    assert init_clean.status_code == 201
    assert init_clean.json()["test_stage"] == "INITIAL"
    assert client.get(f"/api/treatments?house_id={house1['id']}", headers=owner_hdr).json() == []

    # 2. Initial test with abnormal readings & treatment recommendation
    init_bad = client.post(
        "/api/water-tests",
        headers=owner_hdr,
        json={
            "house_id": house1["id"],
            "sample_quantity_liters": 1.0,
            "treatment_quantity_liters": 50.0,
            "ph": 5.8,
            "turbidity_ntu": 8.0,
            "tds_ppm": 950.0,
            "testing_method": "MANUAL",
        },
    )
    assert init_bad.status_code == 201
    orig_data = init_bad.json()
    assert orig_data["overall_screening_result"] == "Outside reference limits"
    assert orig_data["recommendation"]["requires_lab_testing"] is True

    # 13a. Tenant cannot record treatment (403)
    tenant_trt_attempt = client.post(
        "/api/treatments",
        headers=tenant_hdr,
        json={
            "house_id": house1["id"],
            "original_test_id": orig_data["id"],
            "treatment_method": "Multi-Stage Filtration",
            "treatment_quantity_liters": 50.0,
            "status": "COMPLETED",
        },
    )
    assert tenant_trt_attempt.status_code == 403

    # 12a. Incorrect cross-property relationship rejected (house2 vs house1 original test)
    cross_house = client.post(
        "/api/treatments",
        headers=other_owner_hdr,
        json={
            "house_id": house2["id"],
            "original_test_id": orig_data["id"],
            "treatment_method": "Boiling",
            "treatment_quantity_liters": 10.0,
            "status": "COMPLETED",
        },
    )
    assert cross_house.status_code == 400

    # 3. Record actual treatment as COMPLETED -> triggers PENDING_RETEST notification
    trt_res = client.post(
        "/api/treatments",
        headers=owner_hdr,
        json={
            "house_id": house1["id"],
            "original_test_id": orig_data["id"],
            "treatment_method": "Calcite Neutralization + Sediment + RO",
            "treatment_quantity_liters": 50.0,
            "status": "COMPLETED",
            "notes": "Treated 50L storage batch.",
        },
    )
    assert trt_res.status_code == 201, trt_res.text
    trt1 = trt_res.json()
    assert trt1["status"] == "COMPLETED"

    notifs = client.get("/api/notifications", headers=owner_hdr).json()
    assert any(n["notification_type"] == "PENDING_RETEST" for n in notifs)

    # 13b. Tenant cannot run post-treatment test (403)
    tenant_post_attempt = client.post(
        f"/api/treatments/{trt1['id']}/post-test",
        headers=tenant_hdr,
        json={"reading_mode": "MANUAL", "ph": 7.1, "turbidity_ntu": 0.6, "tds_ppm": 250.0},
    )
    assert tenant_post_attempt.status_code == 403

    # 4 & 6 & 7. Manual post-treatment test with IMPROVED readings
    cmp1_res = client.post(
        f"/api/treatments/{trt1['id']}/post-test",
        headers=owner_hdr,
        json={
            "reading_mode": "MANUAL",
            "ph": 7.1,
            "turbidity_ntu": 0.6,
            "tds_ppm": 250.0,
            "sample_quantity_liters": 1.0,
            "treatment_quantity_liters": 50.0,
        },
    )
    assert cmp1_res.status_code == 201, cmp1_res.text
    cmp1 = cmp1_res.json()
    assert cmp1["overall_outcome"] == "Improved"
    assert cmp1["post_treatment_screening_result"] == "Within acceptable limits"

    params1 = {p["parameter"]: p for p in cmp1["comparison_summary_json"]["comparative_assessment"]["parameter_comparisons"]}
    assert params1["pH"]["change_direction"] == "Improved"
    assert params1["Turbidity"]["change_direction"] == "Improved"
    assert params1["TDS"]["change_direction"] == "Improved"
    assert params1["Turbidity"]["absolute_difference"] == -7.4
    assert params1["Turbidity"]["percentage_change"] == -92.5

    # Original test remains intact & immutable
    orig_recheck = client.get(f"/api/water-tests/{orig_data['id']}", headers=owner_hdr).json()
    assert orig_recheck["ph"] == 5.8
    assert orig_recheck["turbidity_ntu"] == 8.0
    assert orig_recheck["test_stage"] == "INITIAL"

    # 11. Generate Combined Comparison PDF Report & verify tenant download + QR verification
    pdf_gen = client.post(
        "/api/reports/generate",
        headers=owner_hdr,
        json={"comparison_id": cmp1["id"]},
    )
    assert pdf_gen.status_code == 201, pdf_gen.text
    rep = pdf_gen.json()
    assert rep["report_type"] == "COMBINED_COMPARISON"
    assert rep["comparison_id"] == cmp1["id"]

    # Tenant can view comparison & download combined PDF
    assert client.get(f"/api/comparisons/{cmp1['id']}", headers=tenant_hdr).status_code == 200
    pdf_dl = client.get(f"/api/reports/{rep['id']}/download", headers=tenant_hdr)
    assert pdf_dl.status_code == 200
    assert pdf_dl.content[:4] == b"%PDF"

    verify = client.get(f"/api/verify/{rep['verification_token']}")
    assert verify.status_code == 200
    assert verify.json()["verified"] is True

    # 5 & 10. Second treatment cycle using IoT device ingestion (POST /api/iot/readings)
    dev_reg = client.post(
        "/api/iot/devices/register",
        headers=owner_hdr,
        json={"house_id": house1["id"], "device_name": "Post-Filter ESP32", "is_simulated": False},
    ).json()
    trt2 = client.post(
        "/api/treatments",
        headers=owner_hdr,
        json={
            "house_id": house1["id"],
            "original_test_id": orig_data["id"],
            "treatment_method": "Second Cycle UV + RO",
            "treatment_quantity_liters": 30.0,
            "status": "COMPLETED",
        },
    ).json()

    # Cross-property IoT rejection check
    dev_house2 = client.post(
        "/api/iot/devices/register",
        headers=other_owner_hdr,
        json={"house_id": house2["id"], "device_name": "Other House Node", "is_simulated": False},
    ).json()
    bad_iot_link = client.post(
        "/api/iot/readings",
        headers={"X-Device-API-Key": dev_house2["api_key"]},
        json={
            "device_uid": dev_house2["device"]["device_uid"],
            "ph": 7.2,
            "turbidity_ntu": 0.5,
            "tds_ppm": 200.0,
            "treatment_record_id": trt2["id"],
            "reading_sequence": "cross-prop-1",
        },
    )
    assert bad_iot_link.status_code == 400

    # Valid IoT post-treatment reading
    iot_post = client.post(
        "/api/iot/readings",
        headers={"X-Device-API-Key": dev_reg["api_key"]},
        json={
            "device_uid": dev_reg["device"]["device_uid"],
            "ph": 7.3,
            "turbidity_ntu": 0.5,
            "tds_ppm": 180.0,
            "treatment_record_id": trt2["id"],
            "reading_sequence": "post-iot-1",
            "is_simulated": False,
        },
    )
    assert iot_post.status_code == 200, iot_post.text
    assert iot_post.json()["comparison_id"] is not None

    # Verify multiple cycles stored cleanly
    all_comps = client.get(f"/api/comparisons?house_id={house1['id']}", headers=owner_hdr).json()
    assert len(all_comps) == 2

    # 12b. Duplicate post-treatment link rejected (cannot reuse post_test_id)
    dup_link = client.post(
        "/api/water-tests",
        headers=owner_hdr,
        json={
            "house_id": house1["id"],
            "sample_quantity_liters": 1.0,
            "treatment_quantity_liters": 20.0,
            "ph": 7.1,
            "turbidity_ntu": 0.6,
            "tds_ppm": 200.0,
            "test_stage": "POST_TREATMENT",
            "original_test_id": init_clean.json()["id"],
            "treatment_record_id": trt2["id"],  # trt2 belongs to orig_data, NOT init_clean!
        },
    )
    assert dup_link.status_code == 400


def test_comparison_deteriorated_and_no_meaningful_change(client):
    owner_hdr = _register_user(client, "det_owner@example.com", "owner", "Det Tester")
    house = _create_house(client, owner_hdr, "Delta House")

    # Baseline within acceptable limits
    orig = client.post(
        "/api/water-tests",
        headers=owner_hdr,
        json={
            "house_id": house["id"],
            "sample_quantity_liters": 1.0,
            "treatment_quantity_liters": 20.0,
            "ph": 7.2,
            "turbidity_ntu": 0.6,
            "tds_ppm": 280.0,
            "testing_method": "MANUAL",
        },
    ).json()

    # 8. Deteriorated readings
    trt_det = client.post(
        "/api/treatments",
        headers=owner_hdr,
        json={
            "house_id": house["id"],
            "original_test_id": orig["id"],
            "treatment_method": "Tank Cleaning",
            "treatment_quantity_liters": 20.0,
            "status": "COMPLETED",
        },
    ).json()
    cmp_det = client.post(
        f"/api/treatments/{trt_det['id']}/post-test",
        headers=owner_hdr,
        json={"reading_mode": "MANUAL", "ph": 5.7, "turbidity_ntu": 6.5, "tds_ppm": 2150.0},
    ).json()
    assert cmp_det["overall_outcome"] == "Deteriorated"
    assert cmp_det["post_treatment_screening_result"] == "Outside reference limits"
    det_params = {
        p["parameter"]: p
        for p in cmp_det["comparison_summary_json"]["comparative_assessment"]["parameter_comparisons"]
    }
    assert det_params["pH"]["change_direction"] == "Deteriorated"
    assert det_params["Turbidity"]["change_direction"] == "Deteriorated"
    assert det_params["TDS"]["change_direction"] == "Deteriorated"

    # 9. No meaningful change (all remain within BIS acceptable limits; lower TDS within acceptable is NOT blindly "Improved")
    trt_nc = client.post(
        "/api/treatments",
        headers=owner_hdr,
        json={
            "house_id": house["id"],
            "original_test_id": orig["id"],
            "treatment_method": "Resting / Settling",
            "treatment_quantity_liters": 20.0,
            "status": "COMPLETED",
        },
    ).json()
    cmp_nc = client.post(
        f"/api/treatments/{trt_nc['id']}/post-test",
        headers=owner_hdr,
        json={"reading_mode": "MANUAL", "ph": 7.3, "turbidity_ntu": 0.65, "tds_ppm": 220.0},
    ).json()
    assert cmp_nc["overall_outcome"] == "No Significant Change"
    nc_params = {
        p["parameter"]: p
        for p in cmp_nc["comparison_summary_json"]["comparative_assessment"]["parameter_comparisons"]
    }
    assert nc_params["pH"]["change_direction"] == "No significant change"
    assert nc_params["Turbidity"]["change_direction"] == "No significant change"
    assert nc_params["TDS"]["change_direction"] == "No significant change"


def test_treatment_recommendations_reports_qr_privacy_and_documents(client):
    owner_hdr = _register_user(client, "rep_owner@example.com", "owner", "Report Owner")
    tenant_hdr = _register_user(client, "rep_tenant@example.com", "tenant", "Report Tenant")
    house = _create_house(client, owner_hdr, "Screening Privacy House")

    client.post(
        f"/api/houses/{house['id']}/members",
        headers=owner_hdr,
        json={"user_email": "rep_tenant@example.com", "can_view_history": True, "can_download_reports": True},
    )

    # 1. Water test with NO treatment required
    clean_test = client.post(
        "/api/water-tests",
        headers=owner_hdr,
        json={
            "house_id": house["id"],
            "sample_quantity_liters": 1.0,
            "treatment_quantity_liters": 20.0,
            "ph": 7.2,
            "turbidity_ntu": 0.4,
            "tds_ppm": 180.0,
            "testing_method": "MANUAL",
        },
    ).json()
    assert clean_test["recommendation"]["items"][0]["category"] == "No Treatment Required"
    assert "does NOT establish complete drinking-water safety" in clean_test["recommendation"]["items"][0]["precautions"]

    # 5. Report WITHOUT treatment records + QR verification check
    rep_no_trt = client.post(
        "/api/reports/generate",
        headers=owner_hdr,
        json={"test_id": clean_test["id"]},
    ).json()
    assert rep_no_trt["snapshot_json"]["actual_treatments"] == []
    assert rep_no_trt["snapshot_json"]["post_treatment_assessment"] is None

    qr_no_trt = client.get(f"/api/verify/{rep_no_trt['verification_token']}").json()
    assert qr_no_trt["treatment_summary"]["has_treatment_record"] is False
    assert qr_no_trt["treatment_summary"]["treatment_status"] == "No treatment record available."
    assert (
        qr_no_trt["treatment_summary"]["post_treatment_status_message"]
        == "Post-treatment water-quality verification is pending."
    )

    # 2. Water test REQUIRING treatment recommendations (TDS 850 + Turbidity 4.2)
    attn_test = client.post(
        "/api/water-tests",
        headers=owner_hdr,
        json={
            "house_id": house["id"],
            "sample_quantity_liters": 1.0,
            "treatment_quantity_liters": 40.0,
            "ph": 7.3,
            "turbidity_ntu": 4.2,
            "tds_ppm": 850.0,
            "testing_method": "MANUAL",
        },
    ).json()
    rec_items = attn_test["recommendation"]["items"]
    assert any(i["parameter"] == "Turbidity" for i in rec_items)
    assert any("does NOT remove dissolved" in i["precautions"] for i in rec_items)

    # 3. Add PLANNED treatment record with full fields + supporting document upload
    trt = client.post(
        "/api/treatments",
        headers=owner_hdr,
        json={
            "house_id": house["id"],
            "original_test_id": attn_test["id"],
            "treatment_method": "Sediment Pre-Filtration + RO",
            "target_parameter": "Turbidity & TDS",
            "treatment_description": "Planned cartridge swap and RO flush",
            "treatment_quantity_liters": 40.0,
            "status": "PLANNED",
            "performed_by": "Technician Ravi Kumar",
            "materials_used": "5-micron sediment filter",
            "notes": "Scheduled for afternoon",
        },
    ).json()
    assert trt["status"] == "PLANNED"
    assert trt["performed_by"] == "Technician Ravi Kumar"

    # Upload supporting document
    upload_res = client.post(
        f"/api/treatments/{trt['id']}/document",
        headers=owner_hdr,
        files={"file": ("filter_invoice.pdf", b"%PDF-1.4 sample receipt", "application/pdf")},
    )
    assert upload_res.status_code == 200
    assert upload_res.json()["supporting_document_filename"] == "filter_invoice.pdf"
    assert client.get(f"/api/treatments/{trt['id']}/document", headers=tenant_hdr).status_code == 200

    # 7. Report with PENDING (PLANNED) treatment
    rep_planned = client.post(
        "/api/reports/generate",
        headers=owner_hdr,
        json={"test_id": attn_test["id"]},
    ).json()
    assert rep_planned["snapshot_json"]["actual_treatments"][0]["status"] == "PLANNED"
    assert rep_planned["snapshot_json"]["post_treatment_assessment"] is None

    # 4. Update treatment status PLANNED -> IN_PROGRESS -> COMPLETED
    upd1 = client.patch(
        f"/api/treatments/{trt['id']}",
        headers=owner_hdr,
        json={"status": "IN_PROGRESS"},
    )
    assert upd1.status_code == 200 and upd1.json()["status"] == "IN_PROGRESS"

    upd2 = client.patch(
        f"/api/treatments/{trt['id']}",
        headers=owner_hdr,
        json={"status": "COMPLETED", "notes": "Completed cartridge change and RO run"},
    )
    assert upd2.status_code == 200 and upd2.json()["status"] == "COMPLETED"

    # Tenant cannot update treatment status
    assert (
        client.patch(
            f"/api/treatments/{trt['id']}",
            headers=tenant_hdr,
            json={"status": "CANCELLED"},
        ).status_code
        == 403
    )

    # 8. Post-treatment test & comparison -> updates treatment.post_treatment_test_id
    comp = client.post(
        f"/api/treatments/{trt['id']}/post-test",
        headers=owner_hdr,
        json={"reading_mode": "MANUAL", "ph": 7.2, "turbidity_ntu": 0.6, "tds_ppm": 240.0},
    ).json()
    assert comp["overall_outcome"] == "Improved"

    trt_after = client.get(f"/api/treatments/{trt['id']}", headers=owner_hdr).json()
    assert trt_after["post_treatment_test_id"] == comp["post_treatment_test_id"]

    # 6 & 9. Report with COMPLETED treatment & post-treatment comparison + Public QR privacy check
    rep_done = client.post(
        "/api/reports/generate",
        headers=owner_hdr,
        json={"test_id": attn_test["id"]},
    ).json()
    assert rep_done["snapshot_json"]["actual_treatments"][0]["status"] == "COMPLETED"
    assert rep_done["snapshot_json"]["post_treatment_assessment"] is not None
    pdf_bytes = client.get(f"/api/reports/{rep_done['id']}/download", headers=owner_hdr).content
    assert pdf_bytes[:4] == b"%PDF"

    qr_done = client.get(f"/api/verify/{rep_done['verification_token']}").json()
    assert qr_done["verified"] is True
    assert qr_done["treatment_summary"]["has_treatment_record"] is True
    assert qr_done["treatment_summary"]["treatment_status"] == "COMPLETED"
    assert "Improved" in qr_done["treatment_summary"]["post_treatment_status_message"]
    # Privacy check: never expose performer name, owner name, email, or street address
    raw_qr_text = str(qr_done)
    assert "Technician Ravi Kumar" not in raw_qr_text
    assert "Report Owner" not in raw_qr_text
    assert "rep_owner@example.com" not in raw_qr_text
    assert "12 Lake View" not in raw_qr_text


"""Optional clearly-marked demonstration data seeder (only used if explicitly invoked)."""

from __future__ import annotations

import os
import secrets
from datetime import date, datetime, timedelta, timezone

from sqlalchemy.orm import Session

from app.core.security import hash_api_key, hash_password
from app.models.entities import House, HouseMember, IoTDevice, Profile, WaterSource
from app.services.water_test_service import execute_and_persist_water_test


def seed_demo_workspace(db: Session) -> dict:
    """Create clearly labelled demonstration accounts, sample houses, and sample tests if absent."""
    created = {"users": 0, "houses": 0, "tests": 0}
    demo_pwd = os.environ.get("WATERCARE_DEMO_PASSWORD") or secrets.token_urlsafe(24)

    demo_specs = [
        ("admin@watercare.demo", demo_pwd, "Dr. Ananya Rao (Admin)", "admin"),
        ("owner@watercare.demo", demo_pwd, "Karthik Menon (Owner)", "owner"),
        ("tenant@watercare.demo", demo_pwd, "Meera Nair (Tenant)", "tenant"),
    ]

    users_by_email: dict[str, Profile] = {}
    for email, pwd, full_name, role in demo_specs:
        user = db.query(Profile).filter(Profile.email == email).first()
        if not user:
            user = Profile(
                email=email,
                full_name=full_name,
                role=role,
                district="Ernakulam",
                state="Kerala",
                password_hash=hash_password(pwd),
                is_active=True,
            )
            db.add(user)
            db.flush()
            created["users"] += 1
        users_by_email[email] = user

    owner = users_by_email["owner@watercare.demo"]
    tenant = users_by_email["tenant@watercare.demo"]

    existing_house = db.query(House).filter(House.property_id == "WC-DEMO-2026-0001").first()
    if not existing_house:
        house1 = House(
            property_id="WC-DEMO-2026-0001",
            owner_id=owner.id,
            house_name="[SAMPLE] Riverview Residence",
            owner_name=owner.full_name,
            address="14 Backwater Lane, Edappally",
            district="Ernakulam",
            state="Kerala",
            postal_code="682024",
            water_source="Well",
            description="Sample demonstration property with dug well and overhead tank.",
            registration_date=date.today() - timedelta(days=30),
            is_sample_data=True,
        )
        db.add(house1)
        db.flush()
        created["houses"] += 1

        src1 = WaterSource(
            house_id=house1.id,
            source_name="Primary Dug Well",
            source_type="Well",
            description="Covered residential open well",
            is_primary=True,
        )
        db.add(src1)
        db.flush()

        db.add(
            HouseMember(
                house_id=house1.id,
                user_id=tenant.id,
                member_role="tenant",
                can_view_history=True,
                can_download_reports=True,
                assigned_by=owner.id,
            )
        )

        # Sample IoT simulator device
        raw_key = f"wc_dev_{secrets.token_urlsafe(12)}"
        db.add(
            IoTDevice(
                house_id=house1.id,
                water_source_id=src1.id,
                owner_id=owner.id,
                device_uid="ESP32-DEMO-001",
                device_name="[SAMPLE] Well Tank Sensor Node",
                hardware_type="ESP32",
                api_key_hash=hash_api_key(raw_key),
                api_key_prefix=raw_key[:14],
                status="ONLINE",
                is_simulated=True,
                last_seen_at=datetime.now(timezone.utc),
            )
        )
        db.commit()

        sample_readings = [
            (7.2, 0.8, 320.0, 12, "MANUAL", "MANUAL"),
            (7.1, 2.3, 640.0, 6, "MANUAL", "MANUAL"),
            (7.4, 0.9, 355.0, 2, "IOT", "SIMULATED"),
        ]
        for ph, turb, tds, days_ago, method, source_type in sample_readings:
            execute_and_persist_water_test(
                db,
                house=house1,
                actor_user_id=owner.id,
                actor_role="owner",
                ph=ph,
                turbidity_ntu=turb,
                tds_ppm=tds,
                sample_quantity_liters=1.0,
                treatment_quantity_liters=20.0,
                testing_method=method,
                data_source_type=source_type,
                tested_at=datetime.now(timezone.utc) - timedelta(days=days_ago),
                water_source=src1,
                notes="[SAMPLE DATA] Demonstration reading for analytics preview.",
                is_sample_data=True,
            )
            created["tests"] += 1
    else:
        db.commit()

    return created

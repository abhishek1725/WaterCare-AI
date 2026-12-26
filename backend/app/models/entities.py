"""SQLAlchemy ORM models mapping all 13 WaterCare AI database tables."""

import uuid
from datetime import date, datetime
from typing import Any, Optional

from sqlalchemy import (
    JSON,
    Boolean,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    Uuid,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base, TimestampMixin, new_uuid, utc_now


class Profile(Base, TimestampMixin):
    __tablename__ = "profiles"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=new_uuid)
    supabase_user_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True), unique=True, nullable=True, index=True
    )
    email: Mapped[str] = mapped_column(String(255), unique=True, nullable=False, index=True)
    full_name: Mapped[str] = mapped_column(String(200), nullable=False)
    role: Mapped[str] = mapped_column(String(20), nullable=False, default="owner", index=True)
    phone: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    organization: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    district: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    state: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    email_notifications_enabled: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    preferred_unit_system: Mapped[str] = mapped_column(String(20), default="metric", nullable=False)
    platform_role: Mapped[str] = mapped_column(String(40), default="user", nullable=False, index=True)
    token_version: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    last_login_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    failed_login_attempts: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    last_failed_login_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    # Local auth fields (unused when Supabase Auth handles credentials)
    password_hash: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    reset_token_hash: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    reset_token_expires_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)

    @property
    def is_platform_super_admin(self) -> bool:
        return self.platform_role == "super_admin" or self.role == "admin"

    houses: Mapped[list["House"]] = relationship(
        back_populates="owner", cascade="all, delete-orphan", foreign_keys="House.owner_id"
    )
    house_memberships: Mapped[list["HouseMember"]] = relationship(
        back_populates="user", cascade="all, delete-orphan", foreign_keys="HouseMember.user_id"
    )
    notifications: Mapped[list["Notification"]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )


class House(Base, TimestampMixin):
    __tablename__ = "houses"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=new_uuid)
    property_id: Mapped[str] = mapped_column(String(40), unique=True, nullable=False, index=True)
    owner_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("profiles.id", ondelete="CASCADE"), nullable=False, index=True
    )
    house_name: Mapped[str] = mapped_column(String(200), nullable=False)
    owner_name: Mapped[str] = mapped_column(String(200), nullable=False)
    address: Mapped[str] = mapped_column(Text, nullable=False)
    district: Mapped[str] = mapped_column(String(120), nullable=False, index=True)
    state: Mapped[str] = mapped_column(String(120), nullable=False, index=True)
    postal_code: Mapped[str] = mapped_column(String(20), nullable=False)
    water_source: Mapped[str] = mapped_column(String(60), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)
    registration_date: Mapped[date] = mapped_column(Date, default=date.today, nullable=False)
    is_sample_data: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    organization_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("organizations.id", ondelete="SET NULL"), nullable=True, index=True
    )
    site_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("organization_sites.id", ondelete="SET NULL"), nullable=True, index=True
    )
    facility_type: Mapped[str] = mapped_column(String(60), default="House", nullable=False)
    administrative_area_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("administrative_areas.id", ondelete="SET NULL"), nullable=True
    )
    custom_fields_json: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)

    owner: Mapped["Profile"] = relationship(back_populates="houses", foreign_keys=[owner_id])
    members: Mapped[list["HouseMember"]] = relationship(
        back_populates="house", cascade="all, delete-orphan"
    )
    water_sources: Mapped[list["WaterSource"]] = relationship(
        back_populates="house", cascade="all, delete-orphan"
    )
    iot_devices: Mapped[list["IoTDevice"]] = relationship(
        back_populates="house", cascade="all, delete-orphan"
    )
    water_tests: Mapped[list["WaterTest"]] = relationship(
        back_populates="house", cascade="all, delete-orphan"
    )
    reports: Mapped[list["WaterQualityReport"]] = relationship(
        back_populates="house", cascade="all, delete-orphan"
    )


class HouseMember(Base, TimestampMixin):
    __tablename__ = "house_members"
    __table_args__ = (UniqueConstraint("house_id", "user_id", name="uq_house_member"),)

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=new_uuid)
    house_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("houses.id", ondelete="CASCADE"), nullable=False, index=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("profiles.id", ondelete="CASCADE"), nullable=False, index=True
    )
    member_role: Mapped[str] = mapped_column(String(20), default="tenant", nullable=False)
    can_view_history: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    can_download_reports: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    assigned_by: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("profiles.id", ondelete="SET NULL"), nullable=True
    )

    house: Mapped["House"] = relationship(back_populates="members")
    user: Mapped["Profile"] = relationship(back_populates="house_memberships", foreign_keys=[user_id])


class WaterSource(Base, TimestampMixin):
    __tablename__ = "water_sources"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=new_uuid)
    house_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("houses.id", ondelete="CASCADE"), nullable=False, index=True
    )
    source_name: Mapped[str] = mapped_column(String(120), nullable=False)
    source_type: Mapped[str] = mapped_column(String(60), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)
    is_primary: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    organization_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("organizations.id", ondelete="SET NULL"), nullable=True, index=True
    )
    site_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("organization_sites.id", ondelete="SET NULL"), nullable=True, index=True
    )
    custom_source_type: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)

    house: Mapped["House"] = relationship(back_populates="water_sources")


class IoTDevice(Base, TimestampMixin):
    __tablename__ = "iot_devices"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=new_uuid)
    house_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("houses.id", ondelete="CASCADE"), nullable=False, index=True
    )
    water_source_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("water_sources.id", ondelete="SET NULL"), nullable=True
    )
    owner_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("profiles.id", ondelete="CASCADE"), nullable=False
    )
    device_uid: Mapped[str] = mapped_column(String(80), unique=True, nullable=False, index=True)
    device_name: Mapped[str] = mapped_column(String(120), nullable=False)
    hardware_type: Mapped[str] = mapped_column(String(60), default="ESP32", nullable=False)
    firmware_version: Mapped[Optional[str]] = mapped_column(String(60), default="placeholder-1.0.0")
    api_key_hash: Mapped[str] = mapped_column(String(128), nullable=False)
    api_key_prefix: Mapped[str] = mapped_column(String(24), nullable=False)
    status: Mapped[str] = mapped_column(String(20), default="PROVISIONED", nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    is_simulated: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    last_seen_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    expected_interval_minutes: Mapped[int] = mapped_column(Integer, default=15, nullable=False)
    disconnect_threshold_minutes: Mapped[int] = mapped_column(Integer, default=15, nullable=False)
    last_calibrated_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    calibration_interval_days: Mapped[int] = mapped_column(Integer, default=30, nullable=False)
    consecutive_error_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    organization_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("organizations.id", ondelete="SET NULL"), nullable=True, index=True
    )
    site_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("organization_sites.id", ondelete="SET NULL"), nullable=True
    )
    storage_facility_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("storage_facilities.id", ondelete="SET NULL"), nullable=True
    )
    sampling_point_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("sampling_points.id", ondelete="SET NULL"), nullable=True
    )

    house: Mapped["House"] = relationship(back_populates="iot_devices")


class WaterTest(Base, TimestampMixin):
    __tablename__ = "water_tests"
    __table_args__ = (
        Index("idx_water_tests_house_tested_at", "house_id", "tested_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=new_uuid)
    test_code: Mapped[str] = mapped_column(String(40), unique=True, nullable=False, index=True)
    house_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("houses.id", ondelete="CASCADE"), nullable=False, index=True
    )
    water_source_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("water_sources.id", ondelete="SET NULL"), nullable=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("profiles.id", ondelete="CASCADE"), nullable=False, index=True
    )
    iot_device_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("iot_devices.id", ondelete="SET NULL"), nullable=True
    )
    water_source_label: Mapped[str] = mapped_column(String(80), nullable=False)
    sample_quantity_liters: Mapped[float] = mapped_column(Float, nullable=False)
    treatment_quantity_liters: Mapped[float] = mapped_column(Float, nullable=False)
    testing_method: Mapped[str] = mapped_column(String(20), nullable=False)  # MANUAL | IOT
    data_source_type: Mapped[str] = mapped_column(String(20), default="MANUAL", nullable=False)  # MANUAL | REAL_IOT | SIMULATED
    is_sample_data: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    tested_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    ml_status: Mapped[str] = mapped_column(String(30), default="NOT_AVAILABLE", nullable=False)
    overall_screening_result: Mapped[str] = mapped_column(String(40), nullable=False, index=True)
    rule_assessment_summary: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    notes: Mapped[str] = mapped_column(Text, default="", nullable=False)
    dedup_hash: Mapped[Optional[str]] = mapped_column(String(128), unique=True, nullable=True)
    test_stage: Mapped[str] = mapped_column(String(30), default="INITIAL", nullable=False)
    original_test_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("water_tests.id", ondelete="SET NULL"), nullable=True, index=True
    )
    organization_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("organizations.id", ondelete="SET NULL"), nullable=True, index=True
    )
    site_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("organization_sites.id", ondelete="SET NULL"), nullable=True, index=True
    )
    storage_facility_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("storage_facilities.id", ondelete="SET NULL"), nullable=True
    )
    sampling_point_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("sampling_points.id", ondelete="SET NULL"), nullable=True
    )

    house: Mapped["House"] = relationship(back_populates="water_tests")
    reading: Mapped[Optional["WaterReading"]] = relationship(
        back_populates="test", uselist=False, cascade="all, delete-orphan"
    )
    ml_prediction: Mapped[Optional["MLPrediction"]] = relationship(
        back_populates="test", uselist=False, cascade="all, delete-orphan"
    )
    recommendation: Mapped[Optional["Recommendation"]] = relationship(
        back_populates="test", uselist=False, cascade="all, delete-orphan"
    )
    reports: Mapped[list["WaterQualityReport"]] = relationship(
        back_populates="test", cascade="all, delete-orphan"
    )


class WaterReading(Base, TimestampMixin):
    __tablename__ = "water_readings"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=new_uuid)
    test_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("water_tests.id", ondelete="CASCADE"), nullable=False, index=True
    )
    house_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("houses.id", ondelete="CASCADE"), nullable=False, index=True
    )
    iot_device_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("iot_devices.id", ondelete="SET NULL"), nullable=True
    )
    ph: Mapped[float] = mapped_column(Float, nullable=False)
    turbidity_ntu: Mapped[float] = mapped_column(Float, nullable=False)
    tds_ppm: Mapped[float] = mapped_column(Float, nullable=False)
    is_valid: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    validation_notes: Mapped[str] = mapped_column(Text, default="", nullable=False)
    data_source_type: Mapped[str] = mapped_column(String(20), default="MANUAL", nullable=False)
    recorded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)

    test: Mapped["WaterTest"] = relationship(back_populates="reading")


class MLPrediction(Base, TimestampMixin):
    __tablename__ = "ml_predictions"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=new_uuid)
    test_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("water_tests.id", ondelete="CASCADE"), unique=True, nullable=False
    )
    model_name: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    model_version: Mapped[Optional[str]] = mapped_column(String(60), nullable=True)
    feature_order: Mapped[list[str]] = mapped_column(
        JSON, default=lambda: ["pH", "Turbidity_NTU", "TDS_ppm"], nullable=False
    )
    ml_status: Mapped[str] = mapped_column(String(30), default="NOT_AVAILABLE", nullable=False)
    predicted_label: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)
    probability_score: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    raw_output: Mapped[Optional[dict[str, Any]]] = mapped_column(JSON, nullable=True)
    evaluated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)

    test: Mapped["WaterTest"] = relationship(back_populates="ml_prediction")


class Recommendation(Base, TimestampMixin):
    __tablename__ = "recommendations"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=new_uuid)
    test_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("water_tests.id", ondelete="CASCADE"), unique=True, nullable=False
    )
    house_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("houses.id", ondelete="CASCADE"), nullable=False, index=True
    )
    treatment_quantity_liters: Mapped[float] = mapped_column(Float, nullable=False)
    overall_category: Mapped[str] = mapped_column(String(60), nullable=False)
    requires_lab_testing: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    summary: Mapped[str] = mapped_column(Text, nullable=False)
    items: Mapped[list[dict[str, Any]]] = mapped_column(JSON, default=list, nullable=False)
    decision_status: Mapped[str] = mapped_column(String(30), default="PENDING", nullable=False)
    decision_notes: Mapped[str] = mapped_column(Text, default="", nullable=False)
    decided_by: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("profiles.id", ondelete="SET NULL"), nullable=True
    )
    decided_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)

    test: Mapped["WaterTest"] = relationship(back_populates="recommendation")


class TreatmentRecord(Base, TimestampMixin):
    __tablename__ = "treatment_records"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=new_uuid)
    treatment_code: Mapped[str] = mapped_column(String(40), unique=True, nullable=False, index=True)
    house_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("houses.id", ondelete="CASCADE"), nullable=False, index=True
    )
    original_test_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("water_tests.id", ondelete="CASCADE"), nullable=False, index=True
    )
    recorded_by: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("profiles.id", ondelete="CASCADE"), nullable=False
    )
    treatment_method: Mapped[str] = mapped_column(String(120), nullable=False)
    target_parameter: Mapped[str] = mapped_column(String(80), default="General", nullable=False)
    treatment_description: Mapped[str] = mapped_column(Text, default="", nullable=False)
    treatment_quantity_liters: Mapped[float] = mapped_column(Float, nullable=False)
    treatment_date: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)
    status: Mapped[str] = mapped_column(String(30), default="COMPLETED", nullable=False)
    performed_by: Mapped[str] = mapped_column(String(160), default="", nullable=False)
    materials_used: Mapped[str] = mapped_column(Text, default="", nullable=False)
    notes: Mapped[str] = mapped_column(Text, default="", nullable=False)
    supporting_document_filename: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    supporting_document_path: Mapped[Optional[str]] = mapped_column(String(500), nullable=True)
    post_treatment_test_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("water_tests.id", ondelete="SET NULL"), nullable=True
    )
    # Intelligent Treatment Tracking & Verification fields
    water_volume_liters: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    material_name: Mapped[str] = mapped_column(String(200), default="", nullable=False)
    material_quantity: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    material_unit: Mapped[str] = mapped_column(String(40), default="", nullable=False)
    dosage_reference: Mapped[str] = mapped_column(Text, default="", nullable=False)
    verification_status: Mapped[str] = mapped_column(String(40), default="UNVERIFIED", nullable=False)
    verification_score: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    verification_summary: Mapped[str] = mapped_column(Text, default="", nullable=False)
    recommendation_snapshot_json: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    verification_findings_json: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    alternative_explanation: Mapped[str] = mapped_column(Text, default="", nullable=False)
    warning_acknowledged: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    acknowledged_by: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("profiles.id", ondelete="SET NULL"), nullable=True
    )
    acknowledged_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    organization_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("organizations.id", ondelete="SET NULL"), nullable=True, index=True
    )

    house: Mapped["House"] = relationship(foreign_keys=[house_id])
    original_test: Mapped["WaterTest"] = relationship(foreign_keys=[original_test_id])
    post_treatment_test: Mapped[Optional["WaterTest"]] = relationship(foreign_keys=[post_treatment_test_id])
    comparisons: Mapped[list["TreatmentComparison"]] = relationship(
        back_populates="treatment_record", cascade="all, delete-orphan"
    )


class TreatmentComparison(Base, TimestampMixin):
    __tablename__ = "treatment_comparisons"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=new_uuid)
    comparison_code: Mapped[str] = mapped_column(String(40), unique=True, nullable=False, index=True)
    house_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("houses.id", ondelete="CASCADE"), nullable=False, index=True
    )
    original_test_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("water_tests.id", ondelete="CASCADE"), nullable=False, index=True
    )
    treatment_record_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("treatment_records.id", ondelete="CASCADE"), nullable=False, index=True
    )
    post_treatment_test_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("water_tests.id", ondelete="CASCADE"), unique=True, nullable=False, index=True
    )
    created_by: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("profiles.id", ondelete="CASCADE"), nullable=False
    )
    overall_outcome: Mapped[str] = mapped_column(String(40), nullable=False)
    post_treatment_screening_result: Mapped[str] = mapped_column(String(40), nullable=False)
    comparison_summary_json: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    final_conclusion: Mapped[str] = mapped_column(Text, nullable=False)
    organization_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("organizations.id", ondelete="SET NULL"), nullable=True, index=True
    )

    house: Mapped["House"] = relationship(foreign_keys=[house_id])
    original_test: Mapped["WaterTest"] = relationship(foreign_keys=[original_test_id])
    treatment_record: Mapped["TreatmentRecord"] = relationship(back_populates="comparisons")
    post_treatment_test: Mapped["WaterTest"] = relationship(foreign_keys=[post_treatment_test_id])


class WaterQualityReport(Base, TimestampMixin):
    __tablename__ = "water_quality_reports"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=new_uuid)
    report_number: Mapped[str] = mapped_column(String(50), unique=True, nullable=False, index=True)
    verification_token: Mapped[str] = mapped_column(String(80), unique=True, nullable=False, index=True)
    report_type: Mapped[str] = mapped_column(String(30), default="SINGLE_TEST", nullable=False)
    test_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("water_tests.id", ondelete="CASCADE"), nullable=False, index=True
    )
    comparison_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("treatment_comparisons.id", ondelete="CASCADE"), nullable=True, index=True
    )
    house_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("houses.id", ondelete="CASCADE"), nullable=False, index=True
    )
    generated_by: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("profiles.id", ondelete="CASCADE"), nullable=False
    )
    title: Mapped[str] = mapped_column(
        String(160), default="AI-ASSISTED WATER QUALITY SCREENING REPORT", nullable=False
    )
    overall_screening_result: Mapped[str] = mapped_column(String(40), nullable=False)
    ml_status: Mapped[str] = mapped_column(String(30), default="NOT_AVAILABLE", nullable=False)
    pdf_filename: Mapped[str] = mapped_column(String(255), nullable=False)
    pdf_storage_path: Mapped[str] = mapped_column(String(500), nullable=False)
    qr_payload_url: Mapped[str] = mapped_column(String(500), nullable=False)
    snapshot_json: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    is_revoked: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    generated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)
    organization_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("organizations.id", ondelete="SET NULL"), nullable=True, index=True
    )

    test: Mapped["WaterTest"] = relationship(back_populates="reports")
    house: Mapped["House"] = relationship(back_populates="reports")
    verifications: Mapped[list["ReportVerification"]] = relationship(
        back_populates="report", cascade="all, delete-orphan"
    )


class ReportVerification(Base):
    __tablename__ = "report_verifications"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=new_uuid)
    report_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("water_quality_reports.id", ondelete="CASCADE"), nullable=False, index=True
    )
    verification_token: Mapped[str] = mapped_column(String(80), nullable=False)
    verification_status: Mapped[str] = mapped_column(String(30), nullable=False)
    requester_ip_hash: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    user_agent: Mapped[Optional[str]] = mapped_column(String(300), nullable=True)
    verified_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)

    report: Mapped["WaterQualityReport"] = relationship(back_populates="verifications")


class Notification(Base, TimestampMixin):
    __tablename__ = "notifications"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=new_uuid)
    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("profiles.id", ondelete="CASCADE"), nullable=False, index=True
    )
    house_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("houses.id", ondelete="CASCADE"), nullable=True
    )
    test_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("water_tests.id", ondelete="CASCADE"), nullable=True
    )
    report_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("water_quality_reports.id", ondelete="CASCADE"), nullable=True
    )
    iot_device_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("iot_devices.id", ondelete="CASCADE"), nullable=True
    )
    treatment_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("treatment_records.id", ondelete="CASCADE"), nullable=True
    )
    category: Mapped[str] = mapped_column(String(40), default="WATER_QUALITY", nullable=False)
    dedup_key: Mapped[Optional[str]] = mapped_column(String(180), nullable=True, index=True)
    link_path: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    notification_type: Mapped[str] = mapped_column(String(60), nullable=False)
    severity: Mapped[str] = mapped_column(String(20), default="info", nullable=False)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    is_read: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    email_status: Mapped[str] = mapped_column(String(30), default="NOT_CONFIGURED", nullable=False)
    organization_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("organizations.id", ondelete="SET NULL"), nullable=True, index=True
    )
    scope: Mapped[str] = mapped_column(String(20), default="USER", nullable=False)

    user: Mapped["Profile"] = relationship(back_populates="notifications")


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=new_uuid)
    actor_user_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("profiles.id", ondelete="SET NULL"), nullable=True, index=True
    )
    actor_role: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)
    action: Mapped[str] = mapped_column(String(80), nullable=False)
    entity_type: Mapped[str] = mapped_column(String(60), nullable=False)
    entity_id: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)
    details: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    ip_address: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    organization_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("organizations.id", ondelete="SET NULL"), nullable=True, index=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False, index=True)


class WaterQualityAnomaly(Base):
    __tablename__ = "water_quality_anomalies"

    id: Mapped[uuid.UUID] = mapped_column(Uuid(as_uuid=True), primary_key=True, default=new_uuid)
    test_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("water_tests.id", ondelete="CASCADE"), nullable=False, index=True
    )
    previous_test_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("water_tests.id", ondelete="SET NULL"), nullable=True
    )
    house_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("houses.id", ondelete="CASCADE"), nullable=False, index=True
    )
    water_source_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("water_sources.id", ondelete="SET NULL"), nullable=True, index=True
    )
    water_source_label: Mapped[str] = mapped_column(String(80), default="", nullable=False)
    parameter: Mapped[str] = mapped_column(String(40), nullable=False)
    anomaly_type: Mapped[str] = mapped_column(String(60), nullable=False)
    classification_kind: Mapped[str] = mapped_column(
        String(40), default="STATISTICAL_ANOMALY", nullable=False
    )
    severity: Mapped[str] = mapped_column(String(20), default="warning", nullable=False)
    previous_value: Mapped[float] = mapped_column(Float, nullable=False)
    current_value: Mapped[float] = mapped_column(Float, nullable=False)
    absolute_difference: Mapped[float] = mapped_column(Float, nullable=False)
    percentage_change: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    previous_tested_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    current_tested_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    detection_reason: Mapped[str] = mapped_column(Text, nullable=False)
    suggested_next_step: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False, index=True)

    test: Mapped["WaterTest"] = relationship(foreign_keys=[test_id])
    previous_test: Mapped[Optional["WaterTest"]] = relationship(foreign_keys=[previous_test_id])
    house: Mapped["House"] = relationship(foreign_keys=[house_id])


from app.models.org_entities import (  # noqa: E402, F401
    AdministrativeArea,
    Organization,
    OrganizationEnrollment,
    OrganizationInvitation,
    OrganizationJoinRequest,
    OrganizationLocationAssignment,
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
    SamplingPoint,
    StorageFacility,
    SupportAccessGrant,
    WaterDistributionConnection,
)

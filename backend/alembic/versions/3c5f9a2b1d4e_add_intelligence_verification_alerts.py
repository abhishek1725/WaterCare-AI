"""add_intelligence_verification_alerts"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "3c5f9a2b1d4e"
down_revision: Union[str, Sequence[str], None] = "2b4c8e1d9a0f"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = set(inspector.get_table_names())

    # 1. Extend iot_devices with configurable thresholds & calibration tracking
    iot_cols = {c["name"] for c in inspector.get_columns("iot_devices")}
    with op.batch_alter_table("iot_devices", schema=None) as batch_op:
        if "expected_interval_minutes" not in iot_cols:
            batch_op.add_column(
                sa.Column("expected_interval_minutes", sa.Integer(), server_default="15", nullable=False)
            )
        if "disconnect_threshold_minutes" not in iot_cols:
            batch_op.add_column(
                sa.Column("disconnect_threshold_minutes", sa.Integer(), server_default="15", nullable=False)
            )
        if "last_calibrated_at" not in iot_cols:
            batch_op.add_column(sa.Column("last_calibrated_at", sa.DateTime(timezone=True), nullable=True))
        if "calibration_interval_days" not in iot_cols:
            batch_op.add_column(
                sa.Column("calibration_interval_days", sa.Integer(), server_default="30", nullable=False)
            )
        if "consecutive_error_count" not in iot_cols:
            batch_op.add_column(
                sa.Column("consecutive_error_count", sa.Integer(), server_default="0", nullable=False)
            )

    # 2. Extend treatment_records with verification, material/dosage, snapshot & audit fields
    trt_cols = {c["name"] for c in inspector.get_columns("treatment_records")}
    with op.batch_alter_table("treatment_records", schema=None) as batch_op:
        if "water_volume_liters" not in trt_cols:
            batch_op.add_column(sa.Column("water_volume_liters", sa.Float(), nullable=True))
        if "material_name" not in trt_cols:
            batch_op.add_column(
                sa.Column("material_name", sa.String(length=200), server_default="", nullable=False)
            )
        if "material_quantity" not in trt_cols:
            batch_op.add_column(sa.Column("material_quantity", sa.Float(), nullable=True))
        if "material_unit" not in trt_cols:
            batch_op.add_column(
                sa.Column("material_unit", sa.String(length=40), server_default="", nullable=False)
            )
        if "dosage_reference" not in trt_cols:
            batch_op.add_column(
                sa.Column("dosage_reference", sa.Text(), server_default="", nullable=False)
            )
        if "verification_status" not in trt_cols:
            batch_op.add_column(
                sa.Column("verification_status", sa.String(length=40), server_default="UNVERIFIED", nullable=False)
            )
        if "verification_score" not in trt_cols:
            batch_op.add_column(sa.Column("verification_score", sa.Integer(), nullable=True))
        if "verification_summary" not in trt_cols:
            batch_op.add_column(
                sa.Column("verification_summary", sa.Text(), server_default="", nullable=False)
            )
        if "recommendation_snapshot_json" not in trt_cols:
            batch_op.add_column(
                sa.Column("recommendation_snapshot_json", sa.JSON(), server_default="{}", nullable=False)
            )
        if "verification_findings_json" not in trt_cols:
            batch_op.add_column(
                sa.Column("verification_findings_json", sa.JSON(), server_default="{}", nullable=False)
            )
        if "alternative_explanation" not in trt_cols:
            batch_op.add_column(
                sa.Column("alternative_explanation", sa.Text(), server_default="", nullable=False)
            )
        if "warning_acknowledged" not in trt_cols:
            batch_op.add_column(
                sa.Column("warning_acknowledged", sa.Boolean(), server_default=sa.false(), nullable=False)
            )
        if "acknowledged_by" not in trt_cols:
            batch_op.add_column(sa.Column("acknowledged_by", sa.Uuid(), nullable=True))
            batch_op.create_foreign_key(
                "fk_treatment_records_acknowledged_by",
                "profiles",
                ["acknowledged_by"],
                ["id"],
                ondelete="SET NULL",
            )
        if "acknowledged_at" not in trt_cols:
            batch_op.add_column(sa.Column("acknowledged_at", sa.DateTime(timezone=True), nullable=True))

    # 3. Extend notifications with category, dedup_key, link_path, treatment_id
    notif_cols = {c["name"] for c in inspector.get_columns("notifications")}
    with op.batch_alter_table("notifications", schema=None) as batch_op:
        if "treatment_id" not in notif_cols:
            batch_op.add_column(sa.Column("treatment_id", sa.Uuid(), nullable=True))
            batch_op.create_foreign_key(
                "fk_notifications_treatment",
                "treatment_records",
                ["treatment_id"],
                ["id"],
                ondelete="CASCADE",
            )
        if "category" not in notif_cols:
            batch_op.add_column(
                sa.Column("category", sa.String(length=40), server_default="WATER_QUALITY", nullable=False)
            )
        if "dedup_key" not in notif_cols:
            batch_op.add_column(sa.Column("dedup_key", sa.String(length=180), nullable=True))
            batch_op.create_index("ix_notifications_dedup_key", ["dedup_key"], unique=False)
        if "link_path" not in notif_cols:
            batch_op.add_column(sa.Column("link_path", sa.String(length=255), nullable=True))

    # 4. Create water_quality_anomalies table
    if "water_quality_anomalies" not in existing_tables:
        op.create_table(
            "water_quality_anomalies",
            sa.Column("id", sa.Uuid(), nullable=False),
            sa.Column("test_id", sa.Uuid(), nullable=False),
            sa.Column("previous_test_id", sa.Uuid(), nullable=True),
            sa.Column("house_id", sa.Uuid(), nullable=False),
            sa.Column("water_source_id", sa.Uuid(), nullable=True),
            sa.Column("water_source_label", sa.String(length=80), server_default="", nullable=False),
            sa.Column("parameter", sa.String(length=40), nullable=False),
            sa.Column("anomaly_type", sa.String(length=60), nullable=False),
            sa.Column("classification_kind", sa.String(length=40), server_default="STATISTICAL_ANOMALY", nullable=False),
            sa.Column("severity", sa.String(length=20), server_default="warning", nullable=False),
            sa.Column("previous_value", sa.Float(), nullable=False),
            sa.Column("current_value", sa.Float(), nullable=False),
            sa.Column("absolute_difference", sa.Float(), nullable=False),
            sa.Column("percentage_change", sa.Float(), nullable=True),
            sa.Column("previous_tested_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("current_tested_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("detection_reason", sa.Text(), nullable=False),
            sa.Column("suggested_next_step", sa.Text(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(["test_id"], ["water_tests.id"], name="fk_wq_anomalies_test", ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["previous_test_id"], ["water_tests.id"], name="fk_wq_anomalies_prev_test", ondelete="SET NULL"),
            sa.ForeignKeyConstraint(["house_id"], ["houses.id"], name="fk_wq_anomalies_house", ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["water_source_id"], ["water_sources.id"], name="fk_wq_anomalies_source", ondelete="SET NULL"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_water_quality_anomalies_test_id", "water_quality_anomalies", ["test_id"], unique=False)
        op.create_index("ix_water_quality_anomalies_house_id", "water_quality_anomalies", ["house_id"], unique=False)
        op.create_index("ix_water_quality_anomalies_water_source_id", "water_quality_anomalies", ["water_source_id"], unique=False)
        op.create_index("ix_water_quality_anomalies_created_at", "water_quality_anomalies", ["created_at"], unique=False)


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = set(inspector.get_table_names())

    if "water_quality_anomalies" in existing_tables:
        op.drop_table("water_quality_anomalies")

    with op.batch_alter_table("notifications", schema=None) as batch_op:
        batch_op.drop_index("ix_notifications_dedup_key")
        batch_op.drop_constraint("fk_notifications_treatment", type_="foreignkey")
        batch_op.drop_column("link_path")
        batch_op.drop_column("dedup_key")
        batch_op.drop_column("category")
        batch_op.drop_column("treatment_id")

    with op.batch_alter_table("treatment_records", schema=None) as batch_op:
        batch_op.drop_constraint("fk_treatment_records_acknowledged_by", type_="foreignkey")
        batch_op.drop_column("acknowledged_at")
        batch_op.drop_column("acknowledged_by")
        batch_op.drop_column("warning_acknowledged")
        batch_op.drop_column("alternative_explanation")
        batch_op.drop_column("verification_findings_json")
        batch_op.drop_column("recommendation_snapshot_json")
        batch_op.drop_column("verification_summary")
        batch_op.drop_column("verification_score")
        batch_op.drop_column("verification_status")
        batch_op.drop_column("dosage_reference")
        batch_op.drop_column("material_unit")
        batch_op.drop_column("material_quantity")
        batch_op.drop_column("material_name")
        batch_op.drop_column("water_volume_liters")

    with op.batch_alter_table("iot_devices", schema=None) as batch_op:
        batch_op.drop_column("consecutive_error_count")
        batch_op.drop_column("calibration_interval_days")
        batch_op.drop_column("last_calibrated_at")
        batch_op.drop_column("disconnect_threshold_minutes")
        batch_op.drop_column("expected_interval_minutes")

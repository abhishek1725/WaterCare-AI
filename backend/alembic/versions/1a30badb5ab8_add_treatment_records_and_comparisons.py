"""add_treatment_records_and_comparisons"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "1a30badb5ab8"
down_revision: Union[str, Sequence[str], None] = "477d7a43b97f"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = set(inspector.get_table_names())

    if "treatment_records" not in existing_tables:
        op.create_table(
            "treatment_records",
            sa.Column("id", sa.Uuid(), nullable=False),
            sa.Column("treatment_code", sa.String(length=40), nullable=False),
            sa.Column("house_id", sa.Uuid(), nullable=False),
            sa.Column("original_test_id", sa.Uuid(), nullable=False),
            sa.Column("recorded_by", sa.Uuid(), nullable=False),
            sa.Column("treatment_method", sa.String(length=120), nullable=False),
            sa.Column("treatment_quantity_liters", sa.Float(), nullable=False),
            sa.Column("treatment_date", sa.DateTime(timezone=True), nullable=False),
            sa.Column("status", sa.String(length=20), nullable=False),
            sa.Column("notes", sa.Text(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(["house_id"], ["houses.id"], name="fk_treatment_records_house", ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["original_test_id"], ["water_tests.id"], name="fk_treatment_records_orig_test", ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["recorded_by"], ["profiles.id"], name="fk_treatment_records_user", ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_treatment_records_house_id", "treatment_records", ["house_id"], unique=False)
        op.create_index("ix_treatment_records_original_test_id", "treatment_records", ["original_test_id"], unique=False)
        op.create_index("ix_treatment_records_treatment_code", "treatment_records", ["treatment_code"], unique=True)

    if "treatment_comparisons" not in existing_tables:
        op.create_table(
            "treatment_comparisons",
            sa.Column("id", sa.Uuid(), nullable=False),
            sa.Column("comparison_code", sa.String(length=40), nullable=False),
            sa.Column("house_id", sa.Uuid(), nullable=False),
            sa.Column("original_test_id", sa.Uuid(), nullable=False),
            sa.Column("treatment_record_id", sa.Uuid(), nullable=False),
            sa.Column("post_treatment_test_id", sa.Uuid(), nullable=False),
            sa.Column("created_by", sa.Uuid(), nullable=False),
            sa.Column("overall_outcome", sa.String(length=40), nullable=False),
            sa.Column("post_treatment_screening_result", sa.String(length=40), nullable=False),
            sa.Column("comparison_summary_json", sa.JSON(), nullable=False),
            sa.Column("final_conclusion", sa.Text(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(["house_id"], ["houses.id"], name="fk_comparisons_house", ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["original_test_id"], ["water_tests.id"], name="fk_comparisons_orig_test", ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["treatment_record_id"], ["treatment_records.id"], name="fk_comparisons_treatment", ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["post_treatment_test_id"], ["water_tests.id"], name="fk_comparisons_post_test", ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["created_by"], ["profiles.id"], name="fk_comparisons_user", ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_treatment_comparisons_comparison_code", "treatment_comparisons", ["comparison_code"], unique=True)
        op.create_index("ix_treatment_comparisons_house_id", "treatment_comparisons", ["house_id"], unique=False)
        op.create_index("ix_treatment_comparisons_original_test_id", "treatment_comparisons", ["original_test_id"], unique=False)
        op.create_index("ix_treatment_comparisons_post_treatment_test_id", "treatment_comparisons", ["post_treatment_test_id"], unique=True)
        op.create_index("ix_treatment_comparisons_treatment_record_id", "treatment_comparisons", ["treatment_record_id"], unique=False)

    report_cols = {c["name"] for c in inspector.get_columns("water_quality_reports")}
    if "report_type" not in report_cols or "comparison_id" not in report_cols:
        with op.batch_alter_table("water_quality_reports", schema=None) as batch_op:
            if "report_type" not in report_cols:
                batch_op.add_column(
                    sa.Column("report_type", sa.String(length=30), server_default="SINGLE_TEST", nullable=False)
                )
            if "comparison_id" not in report_cols:
                batch_op.add_column(sa.Column("comparison_id", sa.Uuid(), nullable=True))
                batch_op.create_index("ix_water_quality_reports_comparison_id", ["comparison_id"], unique=False)
                batch_op.create_foreign_key(
                    "fk_reports_comparison_id",
                    "treatment_comparisons",
                    ["comparison_id"],
                    ["id"],
                    ondelete="CASCADE",
                )

    test_cols = {c["name"] for c in inspector.get_columns("water_tests")}
    if "test_stage" not in test_cols or "original_test_id" not in test_cols:
        with op.batch_alter_table("water_tests", schema=None) as batch_op:
            if "test_stage" not in test_cols:
                batch_op.add_column(
                    sa.Column("test_stage", sa.String(length=30), server_default="INITIAL", nullable=False)
                )
            if "original_test_id" not in test_cols:
                batch_op.add_column(sa.Column("original_test_id", sa.Uuid(), nullable=True))
                batch_op.create_index("ix_water_tests_original_test_id", ["original_test_id"], unique=False)
                batch_op.create_foreign_key(
                    "fk_water_tests_original_test_id",
                    "water_tests",
                    ["original_test_id"],
                    ["id"],
                    ondelete="SET NULL",
                )


def downgrade() -> None:
    with op.batch_alter_table("water_tests", schema=None) as batch_op:
        batch_op.drop_constraint("fk_water_tests_original_test_id", type_="foreignkey")
        batch_op.drop_index("ix_water_tests_original_test_id")
        batch_op.drop_column("original_test_id")
        batch_op.drop_column("test_stage")

    with op.batch_alter_table("water_quality_reports", schema=None) as batch_op:
        batch_op.drop_constraint("fk_reports_comparison_id", type_="foreignkey")
        batch_op.drop_index("ix_water_quality_reports_comparison_id")
        batch_op.drop_column("comparison_id")
        batch_op.drop_column("report_type")

    op.drop_table("treatment_comparisons")
    op.drop_table("treatment_records")

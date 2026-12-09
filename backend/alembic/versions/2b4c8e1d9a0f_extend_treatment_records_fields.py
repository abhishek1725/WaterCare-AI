"""extend_treatment_records_fields"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "2b4c8e1d9a0f"
down_revision: Union[str, Sequence[str], None] = "1a30badb5ab8"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    cols = {c["name"] for c in inspector.get_columns("treatment_records")}

    with op.batch_alter_table("treatment_records", schema=None) as batch_op:
        if "target_parameter" not in cols:
            batch_op.add_column(
                sa.Column("target_parameter", sa.String(length=80), server_default="General", nullable=False)
            )
        if "treatment_description" not in cols:
            batch_op.add_column(
                sa.Column("treatment_description", sa.Text(), server_default="", nullable=False)
            )
        if "performed_by" not in cols:
            batch_op.add_column(
                sa.Column("performed_by", sa.String(length=160), server_default="", nullable=False)
            )
        if "materials_used" not in cols:
            batch_op.add_column(
                sa.Column("materials_used", sa.Text(), server_default="", nullable=False)
            )
        if "supporting_document_filename" not in cols:
            batch_op.add_column(
                sa.Column("supporting_document_filename", sa.String(length=255), nullable=True)
            )
        if "supporting_document_path" not in cols:
            batch_op.add_column(
                sa.Column("supporting_document_path", sa.String(length=500), nullable=True)
            )
        if "post_treatment_test_id" not in cols:
            batch_op.add_column(sa.Column("post_treatment_test_id", sa.Uuid(), nullable=True))
            batch_op.create_foreign_key(
                "fk_treatment_records_post_test",
                "water_tests",
                ["post_treatment_test_id"],
                ["id"],
                ondelete="SET NULL",
            )


def downgrade() -> None:
    with op.batch_alter_table("treatment_records", schema=None) as batch_op:
        batch_op.drop_constraint("fk_treatment_records_post_test", type_="foreignkey")
        batch_op.drop_column("post_treatment_test_id")
        batch_op.drop_column("supporting_document_path")
        batch_op.drop_column("supporting_document_filename")
        batch_op.drop_column("materials_used")
        batch_op.drop_column("performed_by")
        batch_op.drop_column("treatment_description")
        batch_op.drop_column("target_parameter")

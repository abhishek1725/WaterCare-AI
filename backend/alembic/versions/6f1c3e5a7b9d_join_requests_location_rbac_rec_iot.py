"""join_requests_location_rbac_rec_iot"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "6f1c3e5a7b9d"
down_revision: Union[str, Sequence[str], None] = "5e9b2d4f6a8c"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())

    ot_cols = {c["name"] for c in inspector.get_columns("organization_types")}
    with op.batch_alter_table("organization_types", schema=None) as batch_op:
        if "allow_self_join" not in ot_cols:
            batch_op.add_column(
                sa.Column("allow_self_join", sa.Boolean(), server_default=sa.true(), nullable=False)
            )

    org_cols = {c["name"] for c in inspector.get_columns("organizations")}
    with op.batch_alter_table("organizations", schema=None) as batch_op:
        if "authorized_representative" not in org_cols:
            batch_op.add_column(
                sa.Column("authorized_representative", sa.String(length=160), nullable=True)
            )

    iot_cols = {c["name"] for c in inspector.get_columns("iot_devices")}
    with op.batch_alter_table("iot_devices", schema=None) as batch_op:
        if "is_active" not in iot_cols:
            batch_op.add_column(
                sa.Column("is_active", sa.Boolean(), server_default=sa.true(), nullable=False)
            )

    rec_cols = {c["name"] for c in inspector.get_columns("recommendations")}
    with op.batch_alter_table("recommendations", schema=None) as batch_op:
        if "decision_status" not in rec_cols:
            batch_op.add_column(
                sa.Column("decision_status", sa.String(length=30), server_default="PENDING", nullable=False)
            )
        if "decision_notes" not in rec_cols:
            batch_op.add_column(
                sa.Column("decision_notes", sa.Text(), server_default="", nullable=False)
            )
        if "decided_by" not in rec_cols:
            batch_op.add_column(sa.Column("decided_by", sa.Uuid(), nullable=True))
            batch_op.create_foreign_key(
                "fk_recommendations_decided_by_profiles",
                "profiles",
                ["decided_by"],
                ["id"],
                ondelete="SET NULL",
            )
        if "decided_at" not in rec_cols:
            batch_op.add_column(sa.Column("decided_at", sa.DateTime(timezone=True), nullable=True))

    if "organization_join_requests" not in tables:
        op.create_table(
            "organization_join_requests",
            sa.Column("id", sa.Uuid(), nullable=False),
            sa.Column("organization_id", sa.Uuid(), nullable=False),
            sa.Column("user_id", sa.Uuid(), nullable=False),
            sa.Column("requested_role_code", sa.String(length=60), server_default="viewer", nullable=False),
            sa.Column("assigned_role_code", sa.String(length=60), nullable=True),
            sa.Column("message", sa.Text(), server_default="", nullable=False),
            sa.Column("status", sa.String(length=20), server_default="PENDING", nullable=False),
            sa.Column("reviewed_by", sa.Uuid(), nullable=True),
            sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("rejection_reason", sa.Text(), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
            sa.ForeignKeyConstraint(["organization_id"], ["organizations.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["user_id"], ["profiles.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["reviewed_by"], ["profiles.id"], ondelete="SET NULL"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_org_join_requests_org", "organization_join_requests", ["organization_id"])
        op.create_index("ix_org_join_requests_user", "organization_join_requests", ["user_id"])
        op.create_index("ix_org_join_requests_status", "organization_join_requests", ["status"])

    if "organization_location_assignments" not in tables:
        op.create_table(
            "organization_location_assignments",
            sa.Column("id", sa.Uuid(), nullable=False),
            sa.Column("organization_id", sa.Uuid(), nullable=False),
            sa.Column("user_id", sa.Uuid(), nullable=False),
            sa.Column("site_id", sa.Uuid(), nullable=True),
            sa.Column("house_id", sa.Uuid(), nullable=True),
            sa.Column("role_scope", sa.String(length=60), server_default="location_manager", nullable=False),
            sa.Column("assigned_by", sa.Uuid(), nullable=True),
            sa.Column("is_active", sa.Boolean(), server_default=sa.true(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
            sa.ForeignKeyConstraint(["organization_id"], ["organizations.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["user_id"], ["profiles.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["site_id"], ["organization_sites.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["house_id"], ["houses.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["assigned_by"], ["profiles.id"], ondelete="SET NULL"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_org_loc_assign_org", "organization_location_assignments", ["organization_id"])
        op.create_index("ix_org_loc_assign_user", "organization_location_assignments", ["user_id"])
        op.create_index("ix_org_loc_assign_site", "organization_location_assignments", ["site_id"])
        op.create_index("ix_org_loc_assign_house", "organization_location_assignments", ["house_id"])


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    tables = set(inspector.get_table_names())

    if "organization_location_assignments" in tables:
        op.drop_table("organization_location_assignments")

    if "organization_join_requests" in tables:
        op.drop_table("organization_join_requests")

    rec_cols = {c["name"] for c in inspector.get_columns("recommendations")}
    with op.batch_alter_table("recommendations", schema=None) as batch_op:
        if "decided_at" in rec_cols:
            batch_op.drop_column("decided_at")
        if "decided_by" in rec_cols:
            batch_op.drop_column("decided_by")
        if "decision_notes" in rec_cols:
            batch_op.drop_column("decision_notes")
        if "decision_status" in rec_cols:
            batch_op.drop_column("decision_status")

    iot_cols = {c["name"] for c in inspector.get_columns("iot_devices")}
    with op.batch_alter_table("iot_devices", schema=None) as batch_op:
        if "is_active" in iot_cols:
            batch_op.drop_column("is_active")

    org_cols = {c["name"] for c in inspector.get_columns("organizations")}
    with op.batch_alter_table("organizations", schema=None) as batch_op:
        if "authorized_representative" in org_cols:
            batch_op.drop_column("authorized_representative")

    ot_cols = {c["name"] for c in inspector.get_columns("organization_types")}
    with op.batch_alter_table("organization_types", schema=None) as batch_op:
        if "allow_self_join" in ot_cols:
            batch_op.drop_column("allow_self_join")

"""Add supabase_user_id column to profiles for safe Supabase identity linking.

Revision ID: 7a2b4d6e8f0a
Revises: 6f1c3e5a7b9d
Create Date: 2026-12-26 12:00:00.000000
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "7a2b4d6e8f0a"
down_revision: Union[str, None] = "6f1c3e5a7b9d"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    cols = {c["name"] for c in inspector.get_columns("profiles")}
    if "supabase_user_id" not in cols:
        with op.batch_alter_table("profiles", schema=None) as batch_op:
            batch_op.add_column(sa.Column("supabase_user_id", sa.Uuid(), nullable=True))
            batch_op.create_index("ix_profiles_supabase_user_id", ["supabase_user_id"], unique=True)


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    cols = {c["name"] for c in inspector.get_columns("profiles")}
    if "supabase_user_id" in cols:
        with op.batch_alter_table("profiles", schema=None) as batch_op:
            batch_op.drop_index("ix_profiles_supabase_user_id")
            batch_op.drop_column("supabase_user_id")

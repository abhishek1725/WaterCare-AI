"""add_org_type_is_public"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "5e9b2d4f6a8c"
down_revision: Union[str, Sequence[str], None] = "4d8a1c3e5f7b"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    cols = {c["name"] for c in inspector.get_columns("organization_types")}
    with op.batch_alter_table("organization_types", schema=None) as batch_op:
        if "is_public" not in cols:
            batch_op.add_column(
                sa.Column("is_public", sa.Boolean(), server_default=sa.true(), nullable=False)
            )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    cols = {c["name"] for c in inspector.get_columns("organization_types")}
    with op.batch_alter_table("organization_types", schema=None) as batch_op:
        if "is_public" in cols:
            batch_op.drop_column("is_public")

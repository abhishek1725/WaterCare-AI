"""multi_org_two_level_admin"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.orm import Session


revision: str = "4d8a1c3e5f7b"
down_revision: Union[str, Sequence[str], None] = "3c5f9a2b1d4e"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _add_org_fk_cols(
    inspector: sa.Inspector,
    table_name: str,
    *,
    add_site: bool = False,
    add_storage_and_sampling: bool = False,
    extra_cols: list[tuple[str, sa.Column]] | None = None,
) -> None:
    cols = {c["name"] for c in inspector.get_columns(table_name)}
    with op.batch_alter_table(table_name, schema=None) as batch_op:
        if "organization_id" not in cols:
            batch_op.add_column(sa.Column("organization_id", sa.Uuid(), nullable=True))
            batch_op.create_index(f"ix_{table_name}_organization_id", ["organization_id"], unique=False)
            batch_op.create_foreign_key(
                f"fk_{table_name}_organization_id",
                "organizations",
                ["organization_id"],
                ["id"],
                ondelete="SET NULL",
            )
        if add_site and "site_id" not in cols:
            batch_op.add_column(sa.Column("site_id", sa.Uuid(), nullable=True))
            batch_op.create_index(f"ix_{table_name}_site_id", ["site_id"], unique=False)
            batch_op.create_foreign_key(
                f"fk_{table_name}_site_id",
                "organization_sites",
                ["site_id"],
                ["id"],
                ondelete="SET NULL",
            )
        if add_storage_and_sampling:
            if "storage_facility_id" not in cols:
                batch_op.add_column(sa.Column("storage_facility_id", sa.Uuid(), nullable=True))
                batch_op.create_foreign_key(
                    f"fk_{table_name}_storage_facility_id",
                    "storage_facilities",
                    ["storage_facility_id"],
                    ["id"],
                    ondelete="SET NULL",
                )
            if "sampling_point_id" not in cols:
                batch_op.add_column(sa.Column("sampling_point_id", sa.Uuid(), nullable=True))
                batch_op.create_foreign_key(
                    f"fk_{table_name}_sampling_point_id",
                    "sampling_points",
                    ["sampling_point_id"],
                    ["id"],
                    ondelete="SET NULL",
                )
        if extra_cols:
            for col_name, col_def in extra_cols:
                if col_name not in cols:
                    batch_op.add_column(col_def)


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = set(inspector.get_table_names())

    # 1. Extend profiles
    prof_cols = {c["name"] for c in inspector.get_columns("profiles")}
    with op.batch_alter_table("profiles", schema=None) as batch_op:
        if "platform_role" not in prof_cols:
            batch_op.add_column(
                sa.Column("platform_role", sa.String(length=40), server_default="user", nullable=False)
            )
            batch_op.create_index("ix_profiles_platform_role", ["platform_role"], unique=False)
        if "token_version" not in prof_cols:
            batch_op.add_column(sa.Column("token_version", sa.Integer(), server_default="1", nullable=False))
        if "last_login_at" not in prof_cols:
            batch_op.add_column(sa.Column("last_login_at", sa.DateTime(timezone=True), nullable=True))
        if "failed_login_attempts" not in prof_cols:
            batch_op.add_column(
                sa.Column("failed_login_attempts", sa.Integer(), server_default="0", nullable=False)
            )
        if "last_failed_login_at" not in prof_cols:
            batch_op.add_column(sa.Column("last_failed_login_at", sa.DateTime(timezone=True), nullable=True))

    # 2. Platform tables
    if "platform_roles" not in existing_tables:
        op.create_table(
            "platform_roles",
            sa.Column("id", sa.Uuid(), nullable=False),
            sa.Column("role_code", sa.String(length=40), nullable=False),
            sa.Column("name", sa.String(length=100), nullable=False),
            sa.Column("description", sa.Text(), server_default="", nullable=False),
            sa.Column("is_system", sa.Boolean(), server_default=sa.true(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("role_code"),
        )
        op.create_index("ix_platform_roles_role_code", "platform_roles", ["role_code"], unique=True)

    if "platform_permissions" not in existing_tables:
        op.create_table(
            "platform_permissions",
            sa.Column("id", sa.Uuid(), nullable=False),
            sa.Column("role_code", sa.String(length=40), nullable=False),
            sa.Column("permission_key", sa.String(length=80), nullable=False),
            sa.Column("description", sa.Text(), server_default="", nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(["role_code"], ["platform_roles.role_code"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("role_code", "permission_key", name="uq_platform_role_perm"),
        )
        op.create_index("ix_platform_permissions_role_code", "platform_permissions", ["role_code"], unique=False)

    if "platform_configs" not in existing_tables:
        op.create_table(
            "platform_configs",
            sa.Column("id", sa.Uuid(), nullable=False),
            sa.Column("config_key", sa.String(length=80), nullable=False),
            sa.Column("config_value_json", sa.JSON(), server_default="{}", nullable=False),
            sa.Column("description", sa.Text(), server_default="", nullable=False),
            sa.Column("updated_by", sa.Uuid(), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(["updated_by"], ["profiles.id"], ondelete="SET NULL"),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("config_key"),
        )
        op.create_index("ix_platform_configs_config_key", "platform_configs", ["config_key"], unique=True)

    # 3. Organization types & dynamic definitions
    if "organization_types" not in existing_tables:
        op.create_table(
            "organization_types",
            sa.Column("id", sa.Uuid(), nullable=False),
            sa.Column("code", sa.String(length=60), nullable=False),
            sa.Column("name", sa.String(length=120), nullable=False),
            sa.Column("description", sa.Text(), server_default="", nullable=False),
            sa.Column("icon_name", sa.String(length=60), server_default="Building2", nullable=False),
            sa.Column("is_active", sa.Boolean(), server_default=sa.true(), nullable=False),
            sa.Column("requires_approval", sa.Boolean(), server_default=sa.true(), nullable=False),
            sa.Column("allows_sub_organizations", sa.Boolean(), server_default=sa.false(), nullable=False),
            sa.Column("location_hierarchy_json", sa.JSON(), server_default='["Site", "Facility"]', nullable=False),
            sa.Column("default_modules_json", sa.JSON(), server_default="[]", nullable=False),
            sa.Column("default_roles_json", sa.JSON(), server_default="[]", nullable=False),
            sa.Column("is_system", sa.Boolean(), server_default=sa.false(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("code"),
        )
        op.create_index("ix_organization_types_code", "organization_types", ["code"], unique=True)

    if "organization_type_fields" not in existing_tables:
        op.create_table(
            "organization_type_fields",
            sa.Column("id", sa.Uuid(), nullable=False),
            sa.Column("organization_type_id", sa.Uuid(), nullable=False),
            sa.Column("field_key", sa.String(length=80), nullable=False),
            sa.Column("label", sa.String(length=120), nullable=False),
            sa.Column("field_type", sa.String(length=30), server_default="text", nullable=False),
            sa.Column("is_required", sa.Boolean(), server_default=sa.false(), nullable=False),
            sa.Column("options_json", sa.JSON(), server_default="[]", nullable=False),
            sa.Column("placeholder", sa.String(length=160), server_default="", nullable=False),
            sa.Column("display_order", sa.Integer(), server_default="0", nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(["organization_type_id"], ["organization_types.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("organization_type_id", "field_key", name="uq_org_type_field_key"),
        )
        op.create_index("ix_organization_type_fields_organization_type_id", "organization_type_fields", ["organization_type_id"], unique=False)

    if "organization_type_modules" not in existing_tables:
        op.create_table(
            "organization_type_modules",
            sa.Column("id", sa.Uuid(), nullable=False),
            sa.Column("organization_type_id", sa.Uuid(), nullable=False),
            sa.Column("module_key", sa.String(length=60), nullable=False),
            sa.Column("is_enabled", sa.Boolean(), server_default=sa.true(), nullable=False),
            sa.Column("config_json", sa.JSON(), server_default="{}", nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(["organization_type_id"], ["organization_types.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("organization_type_id", "module_key", name="uq_org_type_module"),
        )
        op.create_index("ix_organization_type_modules_organization_type_id", "organization_type_modules", ["organization_type_id"], unique=False)

    # 4. Organizations, roles, permissions, members, invitations
    if "organizations" not in existing_tables:
        op.create_table(
            "organizations",
            sa.Column("id", sa.Uuid(), nullable=False),
            sa.Column("org_code", sa.String(length=40), nullable=False),
            sa.Column("name", sa.String(length=200), nullable=False),
            sa.Column("organization_type_id", sa.Uuid(), nullable=False),
            sa.Column("status", sa.String(length=30), server_default="PENDING_APPROVAL", nullable=False),
            sa.Column("email", sa.String(length=255), nullable=True),
            sa.Column("phone", sa.String(length=40), nullable=True),
            sa.Column("address", sa.Text(), server_default="", nullable=False),
            sa.Column("district", sa.String(length=120), server_default="", nullable=False),
            sa.Column("state", sa.String(length=120), server_default="", nullable=False),
            sa.Column("postal_code", sa.String(length=20), server_default="", nullable=False),
            sa.Column("registration_number", sa.String(length=120), nullable=True),
            sa.Column("description", sa.Text(), server_default="", nullable=False),
            sa.Column("logo_url", sa.String(length=500), nullable=True),
            sa.Column("custom_fields_json", sa.JSON(), server_default="{}", nullable=False),
            sa.Column("enabled_modules_json", sa.JSON(), server_default="[]", nullable=False),
            sa.Column("location_hierarchy_json", sa.JSON(), server_default="[]", nullable=False),
            sa.Column("pending_identity_update_json", sa.JSON(), nullable=True),
            sa.Column("rejection_reason", sa.Text(), nullable=True),
            sa.Column("suspension_reason", sa.Text(), nullable=True),
            sa.Column("approved_by", sa.Uuid(), nullable=True),
            sa.Column("approved_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_by", sa.Uuid(), nullable=True),
            sa.Column("is_sample_data", sa.Boolean(), server_default=sa.false(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(["organization_type_id"], ["organization_types.id"], ondelete="RESTRICT"),
            sa.ForeignKeyConstraint(["approved_by"], ["profiles.id"], ondelete="SET NULL"),
            sa.ForeignKeyConstraint(["created_by"], ["profiles.id"], ondelete="SET NULL"),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("org_code"),
        )
        op.create_index("ix_organizations_org_code", "organizations", ["org_code"], unique=True)
        op.create_index("ix_organizations_name", "organizations", ["name"], unique=False)
        op.create_index("ix_organizations_status", "organizations", ["status"], unique=False)
        op.create_index("ix_organizations_organization_type_id", "organizations", ["organization_type_id"], unique=False)
        op.create_index("ix_organizations_district", "organizations", ["district"], unique=False)
        op.create_index("ix_organizations_state", "organizations", ["state"], unique=False)

    if "organization_permissions" not in existing_tables:
        op.create_table(
            "organization_permissions",
            sa.Column("id", sa.Uuid(), nullable=False),
            sa.Column("permission_key", sa.String(length=80), nullable=False),
            sa.Column("category", sa.String(length=60), server_default="general", nullable=False),
            sa.Column("name", sa.String(length=120), nullable=False),
            sa.Column("description", sa.Text(), server_default="", nullable=False),
            sa.Column("is_assignable_by_org_admin", sa.Boolean(), server_default=sa.true(), nullable=False),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("permission_key"),
        )
        op.create_index("ix_organization_permissions_permission_key", "organization_permissions", ["permission_key"], unique=True)

    if "organization_roles" not in existing_tables:
        op.create_table(
            "organization_roles",
            sa.Column("id", sa.Uuid(), nullable=False),
            sa.Column("organization_id", sa.Uuid(), nullable=True),
            sa.Column("role_code", sa.String(length=60), nullable=False),
            sa.Column("name", sa.String(length=120), nullable=False),
            sa.Column("description", sa.Text(), server_default="", nullable=False),
            sa.Column("permissions_json", sa.JSON(), server_default="[]", nullable=False),
            sa.Column("is_system", sa.Boolean(), server_default=sa.false(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(["organization_id"], ["organizations.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("organization_id", "role_code", name="uq_org_role_code"),
        )
        op.create_index("ix_organization_roles_organization_id", "organization_roles", ["organization_id"], unique=False)
        op.create_index("ix_organization_roles_role_code", "organization_roles", ["role_code"], unique=False)

    if "organization_members" not in existing_tables:
        op.create_table(
            "organization_members",
            sa.Column("id", sa.Uuid(), nullable=False),
            sa.Column("organization_id", sa.Uuid(), nullable=False),
            sa.Column("user_id", sa.Uuid(), nullable=False),
            sa.Column("role_code", sa.String(length=60), server_default="viewer", nullable=False),
            sa.Column("role_id", sa.Uuid(), nullable=True),
            sa.Column("status", sa.String(length=20), server_default="ACTIVE", nullable=False),
            sa.Column("permissions_override_json", sa.JSON(), server_default="{}", nullable=False),
            sa.Column("invited_by", sa.Uuid(), nullable=True),
            sa.Column("joined_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(["organization_id"], ["organizations.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["user_id"], ["profiles.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["role_id"], ["organization_roles.id"], ondelete="SET NULL"),
            sa.ForeignKeyConstraint(["invited_by"], ["profiles.id"], ondelete="SET NULL"),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("organization_id", "user_id", name="uq_org_member_user"),
        )
        op.create_index("ix_organization_members_organization_id", "organization_members", ["organization_id"], unique=False)
        op.create_index("ix_organization_members_user_id", "organization_members", ["user_id"], unique=False)
        op.create_index("ix_organization_members_role_code", "organization_members", ["role_code"], unique=False)
        op.create_index("ix_organization_members_status", "organization_members", ["status"], unique=False)

    if "organization_invitations" not in existing_tables:
        op.create_table(
            "organization_invitations",
            sa.Column("id", sa.Uuid(), nullable=False),
            sa.Column("organization_id", sa.Uuid(), nullable=False),
            sa.Column("invited_email", sa.String(length=255), nullable=False),
            sa.Column("role_code", sa.String(length=60), server_default="viewer", nullable=False),
            sa.Column("token_hash", sa.String(length=128), nullable=False),
            sa.Column("status", sa.String(length=20), server_default="PENDING", nullable=False),
            sa.Column("invited_by", sa.Uuid(), nullable=False),
            sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("accepted_by", sa.Uuid(), nullable=True),
            sa.Column("accepted_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(["organization_id"], ["organizations.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["invited_by"], ["profiles.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["accepted_by"], ["profiles.id"], ondelete="SET NULL"),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("token_hash"),
        )
        op.create_index("ix_organization_invitations_organization_id", "organization_invitations", ["organization_id"], unique=False)
        op.create_index("ix_organization_invitations_invited_email", "organization_invitations", ["invited_email"], unique=False)
        op.create_index("ix_organization_invitations_token_hash", "organization_invitations", ["token_hash"], unique=True)
        op.create_index("ix_organization_invitations_status", "organization_invitations", ["status"], unique=False)

    # 5. Hierarchy & Resources
    if "administrative_areas" not in existing_tables:
        op.create_table(
            "administrative_areas",
            sa.Column("id", sa.Uuid(), nullable=False),
            sa.Column("name", sa.String(length=160), nullable=False),
            sa.Column("area_type", sa.String(length=40), nullable=False),
            sa.Column("code", sa.String(length=40), nullable=True),
            sa.Column("parent_id", sa.Uuid(), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(["parent_id"], ["administrative_areas.id"], ondelete="SET NULL"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_administrative_areas_code", "administrative_areas", ["code"], unique=False)

    if "organization_sites" not in existing_tables:
        op.create_table(
            "organization_sites",
            sa.Column("id", sa.Uuid(), nullable=False),
            sa.Column("organization_id", sa.Uuid(), nullable=False),
            sa.Column("site_code", sa.String(length=40), nullable=False),
            sa.Column("name", sa.String(length=180), nullable=False),
            sa.Column("site_type", sa.String(length=60), server_default="Site", nullable=False),
            sa.Column("administrative_area_id", sa.Uuid(), nullable=True),
            sa.Column("address", sa.Text(), server_default="", nullable=False),
            sa.Column("district", sa.String(length=120), server_default="", nullable=False),
            sa.Column("state", sa.String(length=120), server_default="", nullable=False),
            sa.Column("postal_code", sa.String(length=20), server_default="", nullable=False),
            sa.Column("description", sa.Text(), server_default="", nullable=False),
            sa.Column("is_active", sa.Boolean(), server_default=sa.true(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(["organization_id"], ["organizations.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["administrative_area_id"], ["administrative_areas.id"], ondelete="SET NULL"),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("site_code"),
        )
        op.create_index("ix_organization_sites_organization_id", "organization_sites", ["organization_id"], unique=False)
        op.create_index("ix_organization_sites_site_code", "organization_sites", ["site_code"], unique=True)

    if "storage_facilities" not in existing_tables:
        op.create_table(
            "storage_facilities",
            sa.Column("id", sa.Uuid(), nullable=False),
            sa.Column("organization_id", sa.Uuid(), nullable=False),
            sa.Column("site_id", sa.Uuid(), nullable=True),
            sa.Column("house_id", sa.Uuid(), nullable=True),
            sa.Column("facility_code", sa.String(length=40), nullable=False),
            sa.Column("name", sa.String(length=180), nullable=False),
            sa.Column("facility_type", sa.String(length=60), server_default="Overhead Tank", nullable=False),
            sa.Column("capacity_liters", sa.Float(), nullable=True),
            sa.Column("material", sa.String(length=80), server_default="", nullable=False),
            sa.Column("description", sa.Text(), server_default="", nullable=False),
            sa.Column("is_active", sa.Boolean(), server_default=sa.true(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(["organization_id"], ["organizations.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["site_id"], ["organization_sites.id"], ondelete="SET NULL"),
            sa.ForeignKeyConstraint(["house_id"], ["houses.id"], ondelete="SET NULL"),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("facility_code"),
        )
        op.create_index("ix_storage_facilities_organization_id", "storage_facilities", ["organization_id"], unique=False)
        op.create_index("ix_storage_facilities_site_id", "storage_facilities", ["site_id"], unique=False)
        op.create_index("ix_storage_facilities_house_id", "storage_facilities", ["house_id"], unique=False)
        op.create_index("ix_storage_facilities_facility_code", "storage_facilities", ["facility_code"], unique=True)

    if "water_distribution_connections" not in existing_tables:
        op.create_table(
            "water_distribution_connections",
            sa.Column("id", sa.Uuid(), nullable=False),
            sa.Column("organization_id", sa.Uuid(), nullable=False),
            sa.Column("site_id", sa.Uuid(), nullable=True),
            sa.Column("connection_code", sa.String(length=40), nullable=False),
            sa.Column("connection_name", sa.String(length=180), nullable=False),
            sa.Column("connection_type", sa.String(length=40), server_default="SOURCE_TO_STORAGE", nullable=False),
            sa.Column("source_id", sa.Uuid(), nullable=True),
            sa.Column("storage_facility_id", sa.Uuid(), nullable=True),
            sa.Column("target_house_id", sa.Uuid(), nullable=True),
            sa.Column("status", sa.String(length=30), server_default="ACTIVE", nullable=False),
            sa.Column("notes", sa.Text(), server_default="", nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(["organization_id"], ["organizations.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["site_id"], ["organization_sites.id"], ondelete="SET NULL"),
            sa.ForeignKeyConstraint(["source_id"], ["water_sources.id"], ondelete="SET NULL"),
            sa.ForeignKeyConstraint(["storage_facility_id"], ["storage_facilities.id"], ondelete="SET NULL"),
            sa.ForeignKeyConstraint(["target_house_id"], ["houses.id"], ondelete="SET NULL"),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("connection_code"),
        )
        op.create_index("ix_water_distribution_connections_organization_id", "water_distribution_connections", ["organization_id"], unique=False)
        op.create_index("ix_water_distribution_connections_connection_code", "water_distribution_connections", ["connection_code"], unique=True)

    if "sampling_points" not in existing_tables:
        op.create_table(
            "sampling_points",
            sa.Column("id", sa.Uuid(), nullable=False),
            sa.Column("organization_id", sa.Uuid(), nullable=False),
            sa.Column("site_id", sa.Uuid(), nullable=True),
            sa.Column("house_id", sa.Uuid(), nullable=True),
            sa.Column("water_source_id", sa.Uuid(), nullable=True),
            sa.Column("storage_facility_id", sa.Uuid(), nullable=True),
            sa.Column("point_code", sa.String(length=40), nullable=False),
            sa.Column("name", sa.String(length=180), nullable=False),
            sa.Column("point_type", sa.String(length=60), server_default="Tap", nullable=False),
            sa.Column("location_notes", sa.Text(), server_default="", nullable=False),
            sa.Column("is_active", sa.Boolean(), server_default=sa.true(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(["organization_id"], ["organizations.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["site_id"], ["organization_sites.id"], ondelete="SET NULL"),
            sa.ForeignKeyConstraint(["house_id"], ["houses.id"], ondelete="SET NULL"),
            sa.ForeignKeyConstraint(["water_source_id"], ["water_sources.id"], ondelete="SET NULL"),
            sa.ForeignKeyConstraint(["storage_facility_id"], ["storage_facilities.id"], ondelete="SET NULL"),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("point_code"),
        )
        op.create_index("ix_sampling_points_organization_id", "sampling_points", ["organization_id"], unique=False)
        op.create_index("ix_sampling_points_site_id", "sampling_points", ["site_id"], unique=False)
        op.create_index("ix_sampling_points_house_id", "sampling_points", ["house_id"], unique=False)
        op.create_index("ix_sampling_points_point_code", "sampling_points", ["point_code"], unique=True)

    if "organization_enrollments" not in existing_tables:
        op.create_table(
            "organization_enrollments",
            sa.Column("id", sa.Uuid(), nullable=False),
            sa.Column("parent_organization_id", sa.Uuid(), nullable=False),
            sa.Column("child_organization_id", sa.Uuid(), nullable=False),
            sa.Column("ward_site_id", sa.Uuid(), nullable=True),
            sa.Column("status", sa.String(length=20), server_default="PENDING", nullable=False),
            sa.Column("consent_scope", sa.String(length=40), server_default="AGGREGATE_ONLY", nullable=False),
            sa.Column("share_water_tests", sa.Boolean(), server_default=sa.false(), nullable=False),
            sa.Column("share_reports", sa.Boolean(), server_default=sa.false(), nullable=False),
            sa.Column("requested_by", sa.Uuid(), nullable=True),
            sa.Column("approved_by", sa.Uuid(), nullable=True),
            sa.Column("approved_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("notes", sa.Text(), server_default="", nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(["parent_organization_id"], ["organizations.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["child_organization_id"], ["organizations.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["ward_site_id"], ["organization_sites.id"], ondelete="SET NULL"),
            sa.ForeignKeyConstraint(["requested_by"], ["profiles.id"], ondelete="SET NULL"),
            sa.ForeignKeyConstraint(["approved_by"], ["profiles.id"], ondelete="SET NULL"),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("parent_organization_id", "child_organization_id", name="uq_org_enrollment_pair"),
        )
        op.create_index("ix_organization_enrollments_parent_organization_id", "organization_enrollments", ["parent_organization_id"], unique=False)
        op.create_index("ix_organization_enrollments_child_organization_id", "organization_enrollments", ["child_organization_id"], unique=False)
        op.create_index("ix_organization_enrollments_status", "organization_enrollments", ["status"], unique=False)

    if "support_access_grants" not in existing_tables:
        op.create_table(
            "support_access_grants",
            sa.Column("id", sa.Uuid(), nullable=False),
            sa.Column("organization_id", sa.Uuid(), nullable=False),
            sa.Column("granted_to_user_id", sa.Uuid(), nullable=True),
            sa.Column("granted_by_user_id", sa.Uuid(), nullable=False),
            sa.Column("reason", sa.Text(), nullable=False),
            sa.Column("scope", sa.String(length=40), server_default="READ_ONLY_SUPPORT", nullable=False),
            sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("revoked_by", sa.Uuid(), nullable=True),
            sa.Column("is_active", sa.Boolean(), server_default=sa.true(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(["organization_id"], ["organizations.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["granted_to_user_id"], ["profiles.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["granted_by_user_id"], ["profiles.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["revoked_by"], ["profiles.id"], ondelete="SET NULL"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_support_access_grants_organization_id", "support_access_grants", ["organization_id"], unique=False)
        op.create_index("ix_support_access_grants_granted_to_user_id", "support_access_grants", ["granted_to_user_id"], unique=False)

    # 6. Extend existing domain tables additively
    house_cols = {c["name"] for c in inspector.get_columns("houses")}
    _add_org_fk_cols(
        inspector,
        "houses",
        add_site=True,
        extra_cols=[
            ("facility_type", sa.Column("facility_type", sa.String(length=60), server_default="House", nullable=False)),
            ("administrative_area_id", sa.Column("administrative_area_id", sa.Uuid(), nullable=True)),
            ("custom_fields_json", sa.Column("custom_fields_json", sa.JSON(), server_default="{}", nullable=False)),
        ],
    )
    if "administrative_area_id" not in house_cols:
        with op.batch_alter_table("houses", schema=None) as batch_op:
            batch_op.create_foreign_key(
                "fk_houses_administrative_area_id",
                "administrative_areas",
                ["administrative_area_id"],
                ["id"],
                ondelete="SET NULL",
            )

    _add_org_fk_cols(
        inspector,
        "water_sources",
        add_site=True,
        extra_cols=[("custom_source_type", sa.Column("custom_source_type", sa.String(length=80), nullable=True))],
    )
    _add_org_fk_cols(inspector, "iot_devices", add_site=True, add_storage_and_sampling=True)
    _add_org_fk_cols(inspector, "water_tests", add_site=True, add_storage_and_sampling=True)
    _add_org_fk_cols(inspector, "treatment_records")
    _add_org_fk_cols(inspector, "treatment_comparisons")
    _add_org_fk_cols(inspector, "water_quality_reports")
    _add_org_fk_cols(
        inspector,
        "notifications",
        extra_cols=[("scope", sa.Column("scope", sa.String(length=20), server_default="USER", nullable=False))],
    )
    _add_org_fk_cols(inspector, "audit_logs")

    # 7. Safe data backfill via ORM helper
    from app.services.platform_seed_service import migrate_legacy_records_to_orgs

    session = Session(bind=bind)
    try:
        migrate_legacy_records_to_orgs(session)
    finally:
        session.close()


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = set(inspector.get_table_names())

    for tbl in ("audit_logs", "notifications", "water_quality_reports", "treatment_comparisons", "treatment_records"):
        cols = {c["name"] for c in inspector.get_columns(tbl)}
        with op.batch_alter_table(tbl, schema=None) as batch_op:
            if tbl == "notifications" and "scope" in cols:
                batch_op.drop_column("scope")
            if "organization_id" in cols:
                batch_op.drop_constraint(f"fk_{tbl}_organization_id", type_="foreignkey")
                batch_op.drop_index(f"ix_{tbl}_organization_id")
                batch_op.drop_column("organization_id")

    for tbl in ("water_tests", "iot_devices"):
        cols = {c["name"] for c in inspector.get_columns(tbl)}
        with op.batch_alter_table(tbl, schema=None) as batch_op:
            for col in ("sampling_point_id", "storage_facility_id", "site_id", "organization_id"):
                if col in cols:
                    batch_op.drop_constraint(f"fk_{tbl}_{col}", type_="foreignkey")
                    if col in ("site_id", "organization_id"):
                        batch_op.drop_index(f"ix_{tbl}_{col}")
                    batch_op.drop_column(col)

    ws_cols = {c["name"] for c in inspector.get_columns("water_sources")}
    with op.batch_alter_table("water_sources", schema=None) as batch_op:
        if "custom_source_type" in ws_cols:
            batch_op.drop_column("custom_source_type")
        for col in ("site_id", "organization_id"):
            if col in ws_cols:
                batch_op.drop_constraint(f"fk_water_sources_{col}", type_="foreignkey")
                batch_op.drop_index(f"ix_water_sources_{col}")
                batch_op.drop_column(col)

    h_cols = {c["name"] for c in inspector.get_columns("houses")}
    with op.batch_alter_table("houses", schema=None) as batch_op:
        for col in ("custom_fields_json", "facility_type"):
            if col in h_cols:
                batch_op.drop_column(col)
        if "administrative_area_id" in h_cols:
            batch_op.drop_constraint("fk_houses_administrative_area_id", type_="foreignkey")
            batch_op.drop_column("administrative_area_id")
        for col in ("site_id", "organization_id"):
            if col in h_cols:
                batch_op.drop_constraint(f"fk_houses_{col}", type_="foreignkey")
                batch_op.drop_index(f"ix_houses_{col}")
                batch_op.drop_column(col)

    for drop_tbl in (
        "support_access_grants",
        "organization_enrollments",
        "sampling_points",
        "water_distribution_connections",
        "storage_facilities",
        "organization_sites",
        "administrative_areas",
        "organization_invitations",
        "organization_members",
        "organization_roles",
        "organization_permissions",
        "organizations",
        "organization_type_modules",
        "organization_type_fields",
        "organization_types",
        "platform_configs",
        "platform_permissions",
        "platform_roles",
    ):
        if drop_tbl in existing_tables:
            op.drop_table(drop_tbl)

    prof_cols = {c["name"] for c in inspector.get_columns("profiles")}
    with op.batch_alter_table("profiles", schema=None) as batch_op:
        for col in ("last_failed_login_at", "failed_login_attempts", "last_login_at", "token_version", "platform_role"):
            if col in prof_cols:
                if col == "platform_role":
                    batch_op.drop_index("ix_profiles_platform_role")
                batch_op.drop_column(col)

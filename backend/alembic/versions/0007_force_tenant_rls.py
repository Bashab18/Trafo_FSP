"""Apply tenant row policies to the table owner as well."""

from alembic import op
import sqlalchemy as sa


revision = "0007_force_tenant_rls"
down_revision = "0006_validation_state"
branch_labels = None
depends_on = None


TENANT_TABLES = (
    "projects",
    "transformers",
    "commissioning_records",
    "sync_operations",
    "change_log",
    "audit_events",
    "attachments",
)


def upgrade():
    if op.get_bind().dialect.name == "postgresql":
        for table in TENANT_TABLES:
            op.execute(sa.text(f"ALTER TABLE {table} FORCE ROW LEVEL SECURITY"))


def downgrade():
    if op.get_bind().dialect.name == "postgresql":
        for table in TENANT_TABLES:
            op.execute(sa.text(f"ALTER TABLE {table} NO FORCE ROW LEVEL SECURITY"))

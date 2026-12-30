"""Add revocable supplementary organization roles."""
from alembic import op
import sqlalchemy as sa

revision = "0008_extra_roles"
down_revision = "0007_force_tenant_rls"
branch_labels = None
depends_on = None

def upgrade():
    columns = {column["name"] for column in sa.inspect(op.get_bind()).get_columns("tenant_memberships")}
    if "extra_roles" not in columns:
        op.add_column("tenant_memberships", sa.Column("extra_roles", sa.JSON(), nullable=False, server_default=sa.text("'[]'")))

def downgrade():
    # The initial migration creates the current model schema, including this column.
    # Removing it here would damage databases where 0008 did not create it.
    pass

"""Add revocable supplementary organization roles."""
from alembic import op
import sqlalchemy as sa

revision = "0008_extra_roles"
down_revision = "0007_force_tenant_rls"
branch_labels = None
depends_on = None

def upgrade():
    op.add_column("tenant_memberships", sa.Column("extra_roles", sa.JSON(), nullable=False, server_default=sa.text("'[]'")))

def downgrade():
    op.drop_column("tenant_memberships", "extra_roles")

"""Keep a new MFA secret pending until verified, and remember the last used code."""
from alembic import op
import sqlalchemy as sa

revision = "0009_mfa_reauth"
down_revision = "0008_extra_roles"
branch_labels = None
depends_on = None

def upgrade():
    columns = {column["name"] for column in sa.inspect(op.get_bind()).get_columns("users")}
    if "mfa_pending_secret" not in columns:
        op.add_column("users", sa.Column("mfa_pending_secret", sa.String(length=64), nullable=True))
    if "mfa_last_counter" not in columns:
        op.add_column("users", sa.Column("mfa_last_counter", sa.Integer(), nullable=True))

def downgrade():
    # The initial migration creates the current model schema, including these columns.
    # Removing them here would damage databases where 0009 did not create them.
    pass

"""add TOTP multi-factor authentication fields"""
from alembic import op
from sqlalchemy import Boolean, Column, String, inspect

revision = "0004_mfa"
down_revision = "0003_auth_tokens"
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    columns = {column["name"] for column in inspect(bind).get_columns("users")}
    if "mfa_secret" not in columns:
        op.add_column("users", Column("mfa_secret", String(64), nullable=True))
    if "mfa_enabled" not in columns:
        op.add_column("users", Column("mfa_enabled", Boolean(), nullable=False, server_default="false"))


def downgrade():
    op.drop_column("users", "mfa_enabled")
    op.drop_column("users", "mfa_secret")

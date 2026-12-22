"""add password reset and email verification tokens"""
from alembic import op
from sqlalchemy import Column, DateTime, ForeignKey, String, inspect

revision = "0003_auth_tokens"
down_revision = "0002_expand_entity_ids"
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = inspect(bind)
    if "email_verified_at" not in {column["name"] for column in inspector.get_columns("users")}:
        op.add_column("users", Column("email_verified_at", DateTime(timezone=True), nullable=True))
    if "auth_tokens" not in inspector.get_table_names():
        op.create_table(
            "auth_tokens",
            Column("id", String(36), primary_key=True),
            Column("user_id", String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            Column("purpose", String(40), nullable=False),
            Column("token_hash", String(64), nullable=False, unique=True),
            Column("expires_at", DateTime(timezone=True), nullable=False),
            Column("used_at", DateTime(timezone=True), nullable=True),
            Column("created_at", DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_auth_tokens_user_id", "auth_tokens", ["user_id"])
        op.create_index("ix_auth_tokens_purpose", "auth_tokens", ["purpose"])
        op.create_index("ix_auth_tokens_token_hash", "auth_tokens", ["token_hash"])
        op.create_index("ix_auth_tokens_expires_at", "auth_tokens", ["expires_at"])


def downgrade():
    op.drop_index("ix_auth_tokens_expires_at", table_name="auth_tokens")
    op.drop_index("ix_auth_tokens_token_hash", table_name="auth_tokens")
    op.drop_index("ix_auth_tokens_purpose", table_name="auth_tokens")
    op.drop_index("ix_auth_tokens_user_id", table_name="auth_tokens")
    op.drop_table("auth_tokens")
    op.drop_column("users", "email_verified_at")

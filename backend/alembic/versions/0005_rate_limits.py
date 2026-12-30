"""add persistent authentication rate limits"""
from alembic import op
import sqlalchemy as sa

revision = "0005_rate_limits"
down_revision = "0004_mfa"
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    if not sa.inspect(bind).has_table("rate_limits"):
        op.create_table(
            "rate_limits",
            sa.Column("key", sa.String(length=400), primary_key=True),
            sa.Column("attempts", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("blocked_until", sa.DateTime(timezone=True), nullable=True),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        )
    if bind.dialect.name == "postgresql":
        for table in ("projects", "transformers", "commissioning_records", "sync_operations", "change_log", "audit_events", "attachments"):
            op.execute(sa.text(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY"))
            op.execute(sa.text(f"DROP POLICY IF EXISTS {table}_tenant_isolation ON {table}"))
            op.execute(sa.text(
                f"CREATE POLICY {table}_tenant_isolation ON {table} "
                "USING (tenant_id = current_setting('app.tenant_id', true)) "
                "WITH CHECK (tenant_id = current_setting('app.tenant_id', true))"
            ))


def downgrade():
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        for table in ("projects", "transformers", "commissioning_records", "sync_operations", "change_log", "audit_events", "attachments"):
            op.execute(sa.text(f"DROP POLICY IF EXISTS {table}_tenant_isolation ON {table}"))
    op.drop_table("rate_limits")

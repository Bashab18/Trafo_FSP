"""persist rule-set version and validation state on projects and transformers"""
from alembic import op
import sqlalchemy as sa

revision = "0006_validation_state"
down_revision = "0005_rate_limits"
branch_labels = None
depends_on = None

def upgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    for table in ("projects", "transformers"):
        existing = {c["name"] for c in inspector.get_columns(table)}
        if "validation_status" not in existing:
            op.add_column(table, sa.Column("validation_status", sa.String(length=30), nullable=False, server_default="ACCEPTED"))
        if "validation_state" not in existing:
            op.add_column(table, sa.Column("validation_state", sa.JSON(), nullable=False, server_default=sa.text("'{}'")))
        if "validation_rule_set" not in existing:
            op.add_column(table, sa.Column("validation_rule_set", sa.String(length=80), nullable=False, server_default="2026.12.23-provisional-1"))

def downgrade():
    for table in ("projects", "transformers"):
        op.drop_column(table, "validation_rule_set")
        op.drop_column(table, "validation_state")
        op.drop_column(table, "validation_status")

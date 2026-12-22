"""allow non-UUID entity identifiers used by sessions and offline sync"""
from alembic import op
from sqlalchemy import String

revision = "0002_expand_entity_ids"
down_revision = "0001_initial"
branch_labels = None
depends_on = None


def upgrade():
    op.alter_column("change_log", "entity_id", type_=String(128))
    op.alter_column("audit_events", "entity_id", type_=String(128))


def downgrade():
    op.alter_column("change_log", "entity_id", type_=String(36))
    op.alter_column("audit_events", "entity_id", type_=String(36))

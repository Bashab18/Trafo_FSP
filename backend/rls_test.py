"""Verify tenant row policies with a database role that cannot bypass RLS."""

from uuid import uuid4

from sqlalchemy import text

from app.db import engine


if engine.dialect.name != "postgresql":
    raise SystemExit("RLS test requires PostgreSQL")

with engine.connect() as conn:
    try:
        tenant_id = None
        for candidate in conn.scalars(text("SELECT id FROM tenants")).all():
            conn.execute(text("SELECT set_config('app.tenant_id', :tenant_id, true)"), {"tenant_id": candidate})
            if conn.scalar(text("SELECT count(*) FROM projects WHERE tenant_id = :tenant_id"), {"tenant_id": candidate}):
                tenant_id = candidate
                break
        if not tenant_id:
            raise AssertionError("RLS test needs a project fixture")
        conn.execute(text("SELECT set_config('app.tenant_id', '', true)"))
        for table in ("projects", "transformers", "commissioning_records", "sync_operations", "change_log", "audit_events", "attachments"):
            forced = conn.scalar(text("SELECT relforcerowsecurity FROM pg_class WHERE relname = :table"), {"table": table})
            assert forced, f"{table} must force RLS for the table owner"
        is_superuser = conn.scalar(text("SELECT rolsuper FROM pg_roles WHERE rolname = current_user"))
        if is_superuser:
            role_name = f"tfsp_rls_probe_{uuid4().hex[:10]}"
            conn.execute(text(f"CREATE ROLE {role_name} NOLOGIN"))
            conn.execute(text(f"GRANT USAGE ON SCHEMA public TO {role_name}"))
            conn.execute(text(f"GRANT SELECT ON projects TO {role_name}"))
            conn.execute(text(f"SET LOCAL ROLE {role_name}"))
        assert conn.scalar(text("SELECT count(*) FROM projects")) == 0, "rows visible without tenant context"
        conn.execute(text("SELECT set_config('app.tenant_id', :tenant_id, true)"), {"tenant_id": tenant_id})
        assert conn.scalar(text("SELECT count(*) FROM projects WHERE tenant_id = :tenant_id"), {"tenant_id": tenant_id}) >= 1
        assert conn.scalar(text("SELECT count(*) FROM projects WHERE tenant_id != :tenant_id"), {"tenant_id": tenant_id}) == 0
    finally:
        conn.rollback()  # Also removes the temporary role, grants, and session setting.

print("PostgreSQL tenant RLS: PASS")

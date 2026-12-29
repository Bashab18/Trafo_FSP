"""Shared set-up for API tests that run on a throwaway SQLite database."""

import atexit
import os
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from uuid import uuid4

if "app.db" not in sys.modules:  # Another test module may already have chosen a database.
    _tmp = TemporaryDirectory(ignore_cleanup_errors=True)
    os.environ["DATABASE_URL"] = f"sqlite:///{(Path(_tmp.name) / 'api_test.sqlite').as_posix()}"
    os.environ["APP_ENV"] = "development"

from argon2 import PasswordHasher  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import event  # noqa: E402

from app.db import Base, SessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.models import Tenant, TenantMembership, User  # noqa: E402

assert engine.dialect.name == "sqlite", "These tests write fixtures directly and need SQLite"
Base.metadata.create_all(engine)
atexit.register(engine.dispose)

PASSWORD = "TestPassword-123!"
PASSWORD_HASH = PasswordHasher().hash(PASSWORD)
TENANT_TABLES = ("projects", "transformers", "commissioning_records", "sync_operations",
                 "change_log", "audit_events", "attachments")


def make_tenant() -> str:
    with SessionLocal() as db:
        tenant = Tenant(name=f"Tenant {uuid4().hex[:8]}")
        db.add(tenant)
        db.commit()
        return tenant.id


class Member:
    """A signed-in member; call the API through it with the CSRF header set."""

    def __init__(self, tenant_id: str, role: str, extra_roles=(), assigned=None):
        self.email = f"{role.lower()}-{uuid4().hex[:10]}@example.com"
        with SessionLocal() as db:
            user = User(email=self.email, display_name=role, password_hash=PASSWORD_HASH)
            db.add(user)
            db.flush()
            db.add(TenantMembership(tenant_id=tenant_id, user_id=user.id, role=role,
                                    extra_roles=list(extra_roles), assigned_transformer_id=assigned))
            db.commit()
            self.id = user.id
        self.client = TestClient(app)
        self.headers = {}
        assert self.login().status_code == 200

    def login(self, otp=None, password=PASSWORD):
        response = self.client.post("/api/v1/auth/login", json={"email": self.email, "password": password, "otp": otp})
        if response.status_code == 200:
            self.headers = {"X-CSRF-Token": response.json()["csrf_token"]}
        return response

    def call(self, method, path, body=None):
        return self.client.request(method, f"/api/v1/{path}", json=body, headers=self.headers)

    def ok(self, method, path, body=None):
        response = self.call(method, path, body)
        assert response.status_code < 300, (method, path, response.status_code, response.text)
        return response.json()

    def push(self, entity_type, entity_id, kind, data=None, version=None, operation_id=None):
        return self.ok("POST", "sync/push", {"operations": [{
            "operation_id": operation_id or uuid4().hex, "device_id": "test", "entity_type": entity_type,
            "entity_id": entity_id, "kind": kind, "base_version": version, "data": data or {}}]})["results"][0]

    def pull(self, limit=100, cursor=0):
        items, pages = [], 0
        while True:
            page = self.ok("GET", f"sync/pull?cursor={cursor}&limit={limit}")
            assert page["next_cursor"] >= cursor
            items += page["items"]
            pages += 1
            if not page["has_more"]:
                return items, pages
            assert page["next_cursor"] > cursor
            cursor = page["next_cursor"]


class TenantSettingGuard:
    """Catch statements that PostgreSQL row security would refuse.

    ``auth()`` sets the tenant for the current transaction only. SQLite has no row
    security, so this records tenant-table statements issued after a commit in the
    same request, when that setting is gone.
    """

    def __enter__(self):
        self.committed, self.late = False, []
        event.listen(engine, "commit", self._commit)
        event.listen(engine, "before_cursor_execute", self._statement)
        return self

    def __exit__(self, *_):
        event.remove(engine, "commit", self._commit)
        event.remove(engine, "before_cursor_execute", self._statement)

    def _commit(self, _connection):
        self.committed = True

    def _statement(self, _connection, _cursor, statement, *_):
        if self.committed and any(table in statement for table in TENANT_TABLES):
            self.late.append(statement)

    def request(self, member, method, path, body=None):
        self.committed = False
        response = member.call(method, path, body)
        assert not self.late, self.late
        return response

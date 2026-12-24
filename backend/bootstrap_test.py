"""Smoke checks for one-time production administrator creation."""
import os
from pathlib import Path
from tempfile import TemporaryDirectory

from sqlalchemy import select

with TemporaryDirectory() as temp:
    os.environ["DATABASE_URL"] = f"sqlite:///{(Path(temp) / 'bootstrap.sqlite').as_posix()}"
    from app.db import Base, SessionLocal, engine
    from app.models import TenantMembership, User
    from app.seed import bootstrap_admin

    Base.metadata.create_all(engine)
    assert bootstrap_admin() is False
    os.environ["ADMIN_EMAIL"] = "owner@example.com"
    try:
        bootstrap_admin()
        raise AssertionError("Missing password was accepted")
    except RuntimeError:
        pass
    os.environ["ADMIN_PASSWORD"] = "A-long-unique-test-password-123!"
    assert bootstrap_admin() is True
    assert bootstrap_admin() is False
    with SessionLocal() as db:
        users = db.scalars(select(User)).all()
        assert len(users) == 1 and users[0].email == "owner@example.com"
        assert db.scalar(select(TenantMembership)).role == "ADMIN"
    os.environ["ADMIN_EMAIL"] = "another@example.com"
    try:
        bootstrap_admin()
        raise AssertionError("Second administrator bootstrap was accepted")
    except RuntimeError:
        pass
    engine.dispose()

print("Administrator bootstrap: PASS")

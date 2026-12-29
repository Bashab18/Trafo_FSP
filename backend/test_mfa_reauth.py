"""Two-step login can only be changed with the password and the current code."""

import importlib.util
import time
from pathlib import Path

import pytest
import sqlalchemy as sa
from alembic.migration import MigrationContext
from alembic.operations import Operations

from api_test_support import PASSWORD, Member, TenantSettingGuard, make_tenant
from app import mfa
from app.db import SessionLocal
from app.models import RateLimit, User


@pytest.fixture
def clock(monkeypatch):
    """Move the code generator's clock without waiting for real 30-second steps."""
    class Clock:
        now = float(int(time.time()) // 30 * 30)
        def tick(self): self.now += 30
    clock = Clock()
    monkeypatch.setattr(mfa.time, "time", lambda: clock.now)
    return clock


@pytest.fixture
def member():
    return Member(make_tenant(), "ADMIN")


def code(response):
    return response.status_code, response.json()["detail"]["code"]


def enable(member, clock):
    secret = member.ok("POST", "auth/mfa/enroll", {"current_password": PASSWORD})["secret"]
    member.ok("POST", "auth/mfa/verify", {"otp": mfa.totp_code(secret)})
    clock.tick()
    return secret


def unblock(member):
    with SessionLocal() as db:
        db.delete(db.get(RateLimit, f"reauth:{member.id}"))
        db.commit()


def test_enrolment_needs_the_password(member, clock):
    assert member.call("POST", "auth/mfa/enroll").status_code == 422
    assert code(member.call("POST", "auth/mfa/enroll", {"current_password": "wrong"})) == (401, "INVALID_PASSWORD")
    body = member.ok("POST", "auth/mfa/enroll", {"current_password": PASSWORD})
    assert body["enabled"] is False and body["pending"] is True
    assert member.login().status_code == 200, "an unverified secret must not lock the account"


def test_session_alone_cannot_replace_or_disable(member, clock):
    secret = enable(member, clock)
    enroll = lambda **body: code(member.call("POST", "auth/mfa/enroll", body))  # noqa: E731
    assert enroll(current_password=PASSWORD) == (422, "INVALID_MFA_CODE")
    assert enroll(current_password=PASSWORD, otp="000000") == (422, "INVALID_MFA_CODE")
    assert enroll(current_password="wrong", otp=mfa.totp_code(secret)) == (401, "INVALID_PASSWORD")
    assert member.call("POST", "auth/mfa/disable", {"otp": mfa.totp_code(secret)}).status_code == 422
    assert member.call("POST", "auth/mfa/disable", {"current_password": PASSWORD}).status_code == 422
    assert code(member.call("POST", "auth/mfa/disable", {"current_password": "wrong", "otp": mfa.totp_code(secret)})) == (401, "INVALID_PASSWORD")
    assert code(member.login()) == (401, "MFA_REQUIRED")
    assert member.login(mfa.totp_code(secret)).status_code == 200


def test_old_secret_protects_until_the_new_one_is_verified(member, clock):
    old = enable(member, clock)
    body = member.ok("POST", "auth/mfa/enroll", {"current_password": PASSWORD, "otp": mfa.totp_code(old)})
    new = body["secret"]
    assert body["enabled"] is True and new != old
    clock.tick()
    assert code(member.login()) == (401, "MFA_REQUIRED")
    assert code(member.login(mfa.totp_code(new))) == (401, "MFA_REQUIRED")
    assert member.login(mfa.totp_code(old)).status_code == 200
    assert code(member.call("POST", "auth/mfa/verify", {"otp": "abc"})) == (422, "INVALID_MFA_CODE")
    member.ok("POST", "auth/mfa/verify", {"otp": mfa.totp_code(new)})
    clock.tick()
    assert code(member.login(mfa.totp_code(old))) == (401, "MFA_REQUIRED")
    assert member.login(mfa.totp_code(new)).status_code == 200


def test_disable_with_password_and_code_is_audited(member, clock):
    secret = enable(member, clock)
    assert member.ok("POST", "auth/mfa/disable", {"current_password": PASSWORD, "otp": mfa.totp_code(secret)})["enabled"] is False
    assert member.login().status_code == 200
    assert code(member.call("POST", "auth/mfa/disable", {"current_password": PASSWORD, "otp": "123456"})) == (409, "MFA_NOT_ENABLED")
    events = member.ok("GET", "audit")["items"]
    assert {"auth.mfa_enroll", "auth.mfa_enable", "auth.mfa_disable"} <= {event["action"] for event in events}
    assert secret not in str(events)


def test_a_code_works_once(member, clock):
    secret = enable(member, clock)
    used = mfa.totp_code(secret)
    assert member.login(used).status_code == 200
    assert code(member.login(used)) == (401, "MFA_REQUIRED")
    assert code(member.call("POST", "auth/mfa/disable", {"current_password": PASSWORD, "otp": used})) == (422, "INVALID_MFA_CODE")
    clock.tick()
    assert member.login(mfa.totp_code(secret)).status_code == 200


@pytest.mark.parametrize("path", ["auth/mfa/enroll", "auth/mfa/disable", "auth/mfa/verify", "auth/password", "auth/deactivate"])
def test_attempts_are_limited_and_shared(member, clock, path):
    secret = enable(member, clock)
    wrong = {"auth/mfa/verify": {"otp": "000000"}, "auth/password": {"current_password": "wrong", "new_password": "Another-Password-1"}}
    for _ in range(5):
        assert member.call("POST", path, wrong.get(path, {"current_password": "wrong", "otp": "000000"})).status_code in (401, 422)
    right = {"current_password": PASSWORD, "otp": mfa.totp_code(secret)}
    for target, body in [("auth/mfa/enroll", right), ("auth/mfa/disable", right), ("auth/mfa/verify", {"otp": "000000"}),
                         ("auth/deactivate", right), ("auth/password", {"current_password": PASSWORD, "new_password": "Another-Password-1"})]:
        assert code(member.call("POST", target, body)) == (429, "RATE_LIMITED")
    unblock(member)
    member.ok("POST", "auth/mfa/disable", right)
    with SessionLocal() as db:
        assert db.get(RateLimit, f"reauth:{member.id}") is None, "success clears the counter"


def test_no_tenant_table_is_touched_after_a_commit(member, clock):
    """Simulates the PostgreSQL rule; real row security is not available locally."""
    with TenantSettingGuard() as guard:
        post = lambda path, **body: guard.request(member, "POST", path, body)  # noqa: E731
        assert post("auth/mfa/enroll", current_password="wrong").status_code == 401
        secret = post("auth/mfa/enroll", current_password=PASSWORD).json()["secret"]
        assert post("auth/mfa/verify", otp="000000").status_code == 422
        assert post("auth/mfa/verify", otp=mfa.totp_code(secret)).status_code == 200
        clock.tick()
        assert post("auth/mfa/disable", current_password=PASSWORD, otp="000000").status_code == 422
        assert post("auth/mfa/disable", current_password=PASSWORD, otp=mfa.totp_code(secret)).status_code == 200
        assert post("auth/password", current_password="wrong", new_password="Another-Password-1").status_code == 401
        assert post("auth/password", current_password=PASSWORD, new_password="Another-Password-1").status_code == 200
        assert post("auth/deactivate", current_password="Another-Password-1").status_code == 200


def test_migration_adds_the_columns_once():
    path = Path(__file__).parent / "alembic" / "versions" / "0009_mfa_reauth.py"
    spec = importlib.util.spec_from_file_location("migration_0009", path)
    migration = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(migration)
    engine = sa.create_engine("sqlite://")
    with engine.begin() as connection:
        connection.execute(sa.text("CREATE TABLE users (id VARCHAR(36) PRIMARY KEY, mfa_secret VARCHAR(64))"))
        connection.execute(sa.text("INSERT INTO users VALUES ('u1', 'KEEP')"))
        with Operations.context(MigrationContext.configure(connection)):
            migration.upgrade()
            migration.upgrade()
        assert connection.execute(sa.text("SELECT mfa_secret, mfa_pending_secret, mfa_last_counter FROM users")).one() == ("KEEP", None, None)
    assert {"mfa_pending_secret", "mfa_last_counter"} <= set(User.__table__.columns.keys())

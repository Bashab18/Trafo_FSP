"""Run with python vacuum_override_test.py against an isolated temporary SQLite DB."""
import os
from pathlib import Path
from tempfile import TemporaryDirectory


def run():
    with TemporaryDirectory() as tmp:
        os.environ["DATABASE_URL"] = f"sqlite:///{(Path(tmp) / 'test.sqlite').as_posix()}"
        os.environ["APP_ENV"] = "development"
        from argon2 import PasswordHasher
        from fastapi.testclient import TestClient
        from sqlalchemy import select
        from app.main import app
        from app.db import SessionLocal, engine
        from app.models import AuditEvent, Record, Tenant, TenantMembership, User

        with TestClient(app) as creator, TestClient(app) as reviewer:
            with SessionLocal() as db:
                tenant = Tenant(name="Override test")
                db.add(tenant)
                db.flush()
                for email, role in [("creator@example.com", "FIELD_ENGINEER"),
                                    ("reviewer@example.com", "QA_INSPECTOR")]:
                    user = User(email=email, display_name=role, password_hash=PasswordHasher().hash("TestPassword-123!"))
                    db.add(user)
                    db.flush()
                    db.add(TenantMembership(tenant_id=tenant.id, user_id=user.id, role=role))
                db.commit()

            def login(client, email):
                response = client.post("/api/v1/auth/login", json={"email": email, "password": "TestPassword-123!"})
                assert response.status_code == 200, response.text
                return {"X-CSRF-Token": response.json()["csrf_token"]}

            ch = login(creator, "creator@example.com")
            rh = login(reviewer, "reviewer@example.com")
            created = creator.post("/api/v1/records/vacuumLogs", headers=ch,
                                   json={"record_type": "vacuumLogs", "payload": {"vacuumLeakRate": 160}})
            assert created.status_code == 200, created.text
            record = created.json()
            path = f"/api/v1/records/vacuumLogs/{record['id']}/result-override"
            body = {"result": True, "reason": "Independent calibrated retest verified", "version": 1}
            assert creator.post(path, headers=ch, json=body).status_code == 422
            assert reviewer.post(path, json=body).status_code == 403
            assert reviewer.post(path, headers=rh, json={**body, "reason": "short"}).status_code == 422
            response = reviewer.post(path, headers=rh, json=body)
            assert response.status_code == 200, response.text
            assert response.json()["payload"]["leakRatePass"] is False
            assert reviewer.post(path, headers=rh, json=body).status_code == 409

            operation = {"operation_id": "override-1", "device_id": "test-device",
                         "entity_type": "vacuumLogs", "entity_id": record["id"],
                         "kind": "update", "base_version": 2,
                         "data": {"payload": {"resultOverride": {"result": False, "reason": "Reviewed original failed measurement"}}}}
            def push(client, headers, op):
                response = client.post("/api/v1/sync/push", headers=headers, json={"operations": [op]})
                assert response.status_code == 200, response.text
                return response.json()["results"][0]

            denied = push(creator, ch, {**operation, "operation_id": "denied"})
            assert denied["status"] == "rejected"
            accepted = push(reviewer, rh, operation)
            assert accepted["status"] == "accepted", accepted
            assert push(reviewer, rh, operation) == accepted
            release = push(reviewer, rh, {**operation, "operation_id": "release", "base_version": 3,
                                         "data": {"status": "APPROVED"}})
            assert release["status"] == "rejected"
            with SessionLocal() as db:
                saved = db.get(Record, record["id"])
                assert saved.version == 3 and saved.payload["leakRatePass"] is False
                events = db.scalars(select(AuditEvent).where(AuditEvent.entity_id == record["id"],
                                                            AuditEvent.action == "vacuum.result_override")).all()
                assert len(events) == 2
                assert all(e.details["override"]["actorId"] == e.actor_id for e in events)
                assert all(e.details["derived_result"] is False for e in events)
            pulled = reviewer.get("/api/v1/sync/pull").json()["items"]
            assert any(item["entity_id"] == record["id"] and item["version"] == 3 for item in pulled)
        engine.dispose()
    print("Vacuum override integration: PASS")


if __name__ == "__main__":
    run()

from pathlib import Path
import os

smoke_db = Path(os.environ.get("SMOKE_DB_PATH", Path.cwd() / "tmp" / "backend_smoke.sqlite"))
smoke_db.parent.mkdir(parents=True, exist_ok=True)
os.environ["DATABASE_URL"] = f"sqlite:///{smoke_db.as_posix()}"

from fastapi.testclient import TestClient
from argon2 import PasswordHasher
from app.main import app
from app.db import SessionLocal, engine
from app.models import Tenant, User, TenantMembership

if smoke_db.exists(): smoke_db.unlink()
with TestClient(app) as client:
    db = SessionLocal()
    tenant = Tenant(name="Smoke tenant")
    user = User(email="smoke@example.com", password_hash=PasswordHasher().hash("SmokePass-123!"), display_name="Smoke")
    db.add_all([tenant, user]); db.flush(); db.add(TenantMembership(tenant_id=tenant.id, user_id=user.id, role="ADMIN")); db.commit(); db.close()
    assert client.get("/health/live").status_code == 200
    assert client.get("/health/ready").status_code == 200
    login = client.post("/api/v1/auth/login", json={"email":"smoke@example.com", "password":"SmokePass-123!"})
    assert login.status_code == 200, login.text
    csrf = login.json()["csrf_token"]
    project = client.post("/api/v1/projects", json={"name":"Smoke project"}, headers={"X-CSRF-Token":csrf})
    assert project.status_code == 200, project.text
    assert len(client.get("/api/v1/projects").json()["items"]) == 1
    transformer = client.post(
        "/api/v1/transformers",
        json={"tag":"SMOKE-TRF-001", "project_id":project.json()["id"], "status":"IN_TRANSIT", "payload":{"mvaRating":50}},
        headers={"X-CSRF-Token":csrf},
    )
    assert transformer.status_code == 200, transformer.text
    assert transformer.json()["tag"] == "SMOKE-TRF-001"
    sync_transformer = {"operation_id":"op-transformer-1", "device_id":"device-1", "entity_type":"transformer", "entity_id":"offline-transformer-1", "kind":"create", "data":{"tag":"OFFLINE-TRF-001", "project_id":project.json()["id"], "status":"RECEIVED", "payload":{"kvPrimary":132}}}
    pushed_transformer = client.post("/api/v1/sync/push", json={"operations":[sync_transformer]}, headers={"X-CSRF-Token":csrf})
    assert pushed_transformer.status_code == 200 and pushed_transformer.json()["results"][0]["status"] == "accepted", pushed_transformer.text
    op = {"operation_id":"op-1", "device_id":"device-1", "entity_type":"commissioning", "entity_id":"record-1", "kind":"create", "data":{"status":"DRAFT", "payload":{"ok":True}}}
    pushed = client.post("/api/v1/sync/push", json={"operations":[op]}, headers={"X-CSRF-Token":csrf})
    assert pushed.status_code == 200 and pushed.json()["results"][0]["status"] == "accepted", pushed.text
    replay = client.post("/api/v1/sync/push", json={"operations":[op]}, headers={"X-CSRF-Token":csrf})
    assert replay.json() == pushed.json()
    assert len(client.get("/api/v1/sync/pull").json()["items"]) >= 1
print("API smoke: PASS")
engine.dispose()
smoke_db.unlink(missing_ok=True)

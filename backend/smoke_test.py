import os
os.environ["DATABASE_URL"] = "sqlite:///D:/Trafo_FSP/tmp/backend_smoke.sqlite"
from pathlib import Path
import os
from fastapi.testclient import TestClient
from argon2 import PasswordHasher
from app.main import app
from app.db import SessionLocal, engine
from app.models import Tenant, User, TenantMembership

Path("tmp").mkdir(exist_ok=True)
if Path("tmp/backend_smoke.sqlite").exists(): os.remove("tmp/backend_smoke.sqlite")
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
    op = {"operation_id":"op-1", "device_id":"device-1", "entity_type":"commissioning", "entity_id":"record-1", "kind":"create", "data":{"status":"DRAFT", "payload":{"ok":True}}}
    pushed = client.post("/api/v1/sync/push", json={"operations":[op]}, headers={"X-CSRF-Token":csrf})
    assert pushed.status_code == 200 and pushed.json()["results"][0]["status"] == "accepted", pushed.text
    replay = client.post("/api/v1/sync/push", json={"operations":[op]}, headers={"X-CSRF-Token":csrf})
    assert replay.json() == pushed.json()
    assert len(client.get("/api/v1/sync/pull").json()["items"]) >= 1
print("API smoke: PASS")
engine.dispose()
Path("tmp/backend_smoke.sqlite").unlink(missing_ok=True)

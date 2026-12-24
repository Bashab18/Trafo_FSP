from pathlib import Path
import os
from hashlib import sha256
from uuid import uuid4

smoke_database_url = os.environ.get("SMOKE_DATABASE_URL")
smoke_db = Path(os.environ.get("SMOKE_DB_PATH", Path.cwd() / "tmp" / "backend_smoke.sqlite"))
if smoke_database_url:
    os.environ["DATABASE_URL"] = smoke_database_url
else:
    smoke_db.parent.mkdir(parents=True, exist_ok=True)
    os.environ["DATABASE_URL"] = f"sqlite:///{smoke_db.as_posix()}"

from fastapi.testclient import TestClient
from argon2 import PasswordHasher
from app.main import app, _dev_mailbox, totp_code
from app.db import SessionLocal, engine
from app.models import Project, Tenant, TenantMembership, Transformer, User

run_id = uuid4().hex[:10]
if not smoke_database_url and smoke_db.exists(): smoke_db.unlink()
with TestClient(app) as client:
    db = SessionLocal()
    tenant = Tenant(name="Smoke tenant")
    user = User(email=f"smoke-{run_id}@example.com", password_hash=PasswordHasher().hash("SmokePass-123!"), display_name="Smoke")
    db.add_all([tenant, user]); db.flush(); db.add(TenantMembership(tenant_id=tenant.id, user_id=user.id, role="ADMIN")); db.commit(); db.close()
    assert client.get("/health/live").status_code == 200
    assert client.get("/health/ready").status_code == 200
    live_headers = client.get("/health/live").headers
    assert live_headers["x-content-type-options"] == "nosniff"
    assert live_headers["referrer-policy"] == "no-referrer"
    assert live_headers["content-security-policy"] == "default-src 'none'; frame-ancestors 'none'"
    assert live_headers["permissions-policy"] == "camera=(), microphone=(), geolocation=()"
    assert live_headers["x-request-id"]
    assert client.get("/api/v1/projects").status_code == 401
    login = client.post("/api/v1/auth/login", json={"email":user.email, "password":"SmokePass-123!"})
    assert login.status_code == 200, login.text
    csrf = login.json()["csrf_token"]
    oversized = client.get("/health/live", headers={"content-length":str(11 * 1024 * 1024)})
    assert oversized.status_code == 413 and oversized.headers["x-request-id"]
    malformed = client.post("/api/v1/projects", data="{", headers={"Content-Type":"application/json", "X-CSRF-Token":csrf})
    assert malformed.status_code == 422 and "Traceback" not in malformed.text and malformed.headers["x-request-id"]
    enroll = client.post("/api/v1/auth/mfa/enroll", headers={"X-CSRF-Token":csrf})
    assert enroll.status_code == 200, enroll.text
    mfa_secret = enroll.json()["secret"]
    verify_mfa = client.post("/api/v1/auth/mfa/verify", json={"otp":totp_code(mfa_secret)}, headers={"X-CSRF-Token":csrf})
    assert verify_mfa.status_code == 200, verify_mfa.text
    assert client.post("/api/v1/auth/logout", headers={"X-CSRF-Token":csrf}).status_code == 200
    blocked_mfa_login = client.post("/api/v1/auth/login", json={"email":user.email, "password":"SmokePass-123!"})
    assert blocked_mfa_login.status_code == 401 and blocked_mfa_login.json()["detail"]["code"] == "MFA_REQUIRED"
    mfa_login = client.post("/api/v1/auth/login", json={"email":user.email, "password":"SmokePass-123!", "otp":totp_code(mfa_secret)})
    assert mfa_login.status_code == 200
    csrf = mfa_login.json()["csrf_token"]
    disabled_mfa = client.post("/api/v1/auth/mfa/disable", json={"otp":totp_code(mfa_secret)}, headers={"X-CSRF-Token":csrf})
    assert disabled_mfa.status_code == 200, disabled_mfa.text
    second = TestClient(app)
    second_login = second.post("/api/v1/auth/login", json={"email":user.email, "password":"SmokePass-123!"})
    assert second_login.status_code == 200, second_login.text
    second_sessions = second.get("/api/v1/auth/sessions")
    assert second_sessions.status_code == 200
    second_session_id = next(item["id"] for item in second_sessions.json()["items"] if item["current"] is True)
    sessions = client.get("/api/v1/auth/sessions")
    assert sessions.status_code == 200
    assert any(item["id"] == second_session_id and item["current"] is False for item in sessions.json()["items"])
    revoked = client.post(f"/api/v1/auth/sessions/{second_session_id}/revoke", headers={"X-CSRF-Token":csrf})
    assert revoked.status_code == 200, revoked.text
    assert second.get("/api/v1/auth/me").status_code == 401
    second.close()
    project = client.post("/api/v1/projects", json={"name":f"Smoke project {run_id}"}, headers={"X-CSRF-Token":csrf})
    assert project.status_code == 200, project.text
    assert len(client.get("/api/v1/projects?limit=1").json()["items"]) == 1
    foreign_db = SessionLocal()
    foreign_tenant = Tenant(name=f"Foreign tenant {run_id}")
    foreign_user = User(email=f"foreign-{run_id}@example.com", password_hash=PasswordHasher().hash("ForeignPass-123!"), display_name="Foreign")
    foreign_db.add_all([foreign_tenant, foreign_user]); foreign_db.flush()
    foreign_db.add(TenantMembership(tenant_id=foreign_tenant.id, user_id=foreign_user.id, role="ADMIN"))
    foreign_project = Project(tenant_id=foreign_tenant.id, name=f"Foreign project {run_id}", created_by=foreign_user.id)
    foreign_db.add(foreign_project); foreign_db.flush()
    foreign_transformer = Transformer(tenant_id=foreign_tenant.id, project_id=foreign_project.id, tag=f"FOREIGN-{run_id}", created_by=foreign_user.id)
    foreign_db.add(foreign_transformer); foreign_db.commit(); foreign_project_id = foreign_project.id; foreign_transformer_id = foreign_transformer.id; foreign_db.close()
    assert all(item["id"] != foreign_project_id for item in client.get("/api/v1/projects").json()["items"])
    assert client.patch(f"/api/v1/projects/{foreign_project_id}", json={"name":"IDOR attempt"}, headers={"X-CSRF-Token":csrf}).status_code == 404
    assert all(item["id"] != foreign_transformer_id for item in client.get("/api/v1/transformers").json()["items"])
    assert client.patch(f"/api/v1/transformers/{foreign_transformer_id}", json={"status":"COMPLETE"}, headers={"X-CSRF-Token":csrf}).status_code == 404
    assert client.post("/api/v1/projects", json={"name":""}, headers={"X-CSRF-Token":csrf}).status_code == 422
    assert client.post("/api/v1/auth/password", json={"current_password":"wrong-password", "new_password":"NewSmokePass-123!"}, headers={"X-CSRF-Token":csrf}).status_code == 401
    assert client.post("/api/v1/auth/password", json={"current_password":"SmokePass-123!", "new_password":"SmokePass-123!"}, headers={"X-CSRF-Token":csrf}).status_code == 422
    _dev_mailbox.clear()
    verification_request = client.post("/api/v1/auth/email/verification/request", headers={"X-CSRF-Token":csrf})
    assert verification_request.status_code == 200 and _dev_mailbox
    assert client.post("/api/v1/auth/email/verification/request").status_code == 403
    verification_token = _dev_mailbox[-1]["body"].split(": ", 1)[1]
    verified = client.post("/api/v1/auth/email/verify", json={"token":verification_token})
    assert verified.status_code == 200
    transformer = client.post(
        "/api/v1/transformers",
        json={"tag":f"SMOKE-TRF-{run_id}", "project_id":project.json()["id"], "status":"IN_TRANSIT", "payload":{"mvaRating":50}},
        headers={"X-CSRF-Token":csrf},
    )
    assert transformer.status_code == 200, transformer.text
    assert transformer.json()["tag"] == f"SMOKE-TRF-{run_id}"
    india_bad = {"tag": f"INDIA-BAD-{run_id}", "payload": {"countryOfOrigin": "India", "frequencyHz": 60, "mvaRating": 50, "kvPrimary": 220, "kvSecondary": 33}}
    checked = client.post("/api/v1/intelligence/validate/transformer", json=india_bad)
    assert checked.status_code == 200 and not checked.json()["allowed"] and any(f["code"] == "COUNTRY_FREQUENCY_MISMATCH" for f in checked.json()["findings"])
    rejected = client.post("/api/v1/transformers", json=india_bad, headers={"X-CSRF-Token":csrf})
    assert rejected.status_code == 422 and rejected.json()["detail"]["code"] == "ENGINEERING_DATA_REJECTED"
    different_grids = client.post("/api/v1/intelligence/validate/transformer", json={"tag":"GRID-DIFFERENCE", "payload":{"countryOfOrigin":"United States", "operatingCountry":"India", "frequencyHz":60}})
    assert different_grids.status_code == 200 and any(f["code"] == "COUNTRY_FREQUENCY_MISMATCH" for f in different_grids.json()["findings"])
    origin_only = client.post("/api/v1/intelligence/validate/transformer", json={"tag":"ORIGIN-ONLY", "payload":{"countryOfOrigin":"United States", "operatingCountry":"", "frequencyHz":50}})
    assert origin_only.status_code == 200 and not any(f["code"] == "COUNTRY_FREQUENCY_MISMATCH" for f in origin_only.json()["findings"])
    japan_west = client.post("/api/v1/intelligence/validate/transformer", json={"tag":"JAPAN-WEST", "payload":{"operatingCountry":"Japan", "japanGridRegion":"west", "frequencyHz":60}})
    assert japan_west.status_code == 200 and not any(f["code"] == "COUNTRY_FREQUENCY_MISMATCH" for f in japan_west.json()["findings"])
    japan_east_bad = client.post("/api/v1/intelligence/validate/transformer", json={"tag":"JAPAN-EAST-BAD", "payload":{"operatingCountry":"Japan", "japanGridRegion":"east", "frequencyHz":60}})
    assert japan_east_bad.status_code == 200 and any(f["code"] == "COUNTRY_FREQUENCY_MISMATCH" for f in japan_east_bad.json()["findings"])
    tokyo_bad = client.post("/api/v1/intelligence/validate/transformer", json={"tag":"TOKYO-BAD", "payload":{"operatingCountry":"Japan", "japanGridRegion":"tokyo", "frequencyHz":60}})
    assert tokyo_bad.status_code == 200 and any(f["code"] == "COUNTRY_FREQUENCY_MISMATCH" for f in tokyo_bad.json()["findings"])
    osaka_good = client.post("/api/v1/intelligence/validate/transformer", json={"tag":"OSAKA-GOOD", "payload":{"operatingCountry":"Japan", "japanGridRegion":"osaka", "frequencyHz":60}})
    assert osaka_good.status_code == 200 and not any(f["code"] == "COUNTRY_FREQUENCY_MISMATCH" for f in osaka_good.json()["findings"])
    korea_bad = client.post("/api/v1/intelligence/validate/transformer", json={"tag":"KOREA-BAD", "payload":{"operatingCountry":"South Korea", "frequencyHz":50}})
    assert korea_bad.status_code == 200 and any(f["code"] == "COUNTRY_FREQUENCY_MISMATCH" for f in korea_bad.json()["findings"])
    non_numeric = client.post("/api/v1/intelligence/validate/transformer", json={"tag":"BAD-TYPE", "payload":{"frequencyHz":"AB"}})
    assert non_numeric.status_code == 200 and any(f["code"] == "INVALID_NUMERIC" for f in non_numeric.json()["findings"])
    warning = {"tag": f"BUSHING-REVIEW-{run_id}", "payload": {"countryOfOrigin": "India", "frequencyHz": 50, "mvaRating": 50, "kvPrimary": 220, "kvSecondary": 33, "newBushing": True, "tanDeltaPct": 0.66}}
    warning_check = client.post("/api/v1/intelligence/validate/transformer", json=warning)
    assert warning_check.status_code == 200 and warning_check.json()["warnings"] >= 1 and not warning_check.json()["allowed"]
    warning_rejected = client.post("/api/v1/transformers", json=warning, headers={"X-CSRF-Token":csrf})
    assert warning_rejected.status_code == 422 and warning_rejected.json()["detail"]["code"] == "ENGINEERING_REVIEW_REQUIRED"
    warning["override_confirmations"], warning["override_reason"] = 2, "QA reviewed the exceptional factory result"
    warning_allowed = client.post("/api/v1/transformers", json=warning, headers={"X-CSRF-Token":csrf})
    assert warning_allowed.status_code == 200, warning_allowed.text
    validation_db = SessionLocal()
    persisted = validation_db.get(Transformer, warning_allowed.json()["id"])
    assert persisted.validation_rule_set and persisted.validation_status == "ACCEPTED"
    persisted.validation_status, persisted.validation_state = "REVIEW_REQUIRED", {"outcome":"REVIEW_REQUIRED", "findings":[{"code":"test"}]}
    validation_db.commit(); validation_db.close()
    release_blocked = client.post("/api/v1/records/test", json={"record_type":"test", "transformer_id":warning_allowed.json()["id"], "status":"RELEASED", "payload":{}}, headers={"X-CSRF-Token":csrf})
    assert release_blocked.status_code == 423 and release_blocked.json()["detail"]["code"] == "RELEASE_GATE_BLOCKED"
    duplicate = client.post("/api/v1/transformers", json={"tag":f"SMOKE-TRF-{run_id}"}, headers={"X-CSRF-Token":csrf})
    assert duplicate.status_code == 409, duplicate.text
    rejected_upload = client.post("/api/v1/attachments/init", params={"owner_type":"project", "owner_id":project.json()["id"], "filename":"x.exe", "mime_type":"application/x-msdownload", "bytes":1, "sha256_hex":"0" * 64}, headers={"X-CSRF-Token":csrf})
    assert rejected_upload.status_code == 422, rejected_upload.text
    valid_attachment = client.post("/api/v1/attachments/init", params={"owner_type":"project", "owner_id":project.json()["id"], "filename":"readme.txt", "mime_type":"text/plain", "bytes":3, "sha256_hex":sha256(b"abc").hexdigest()}, headers={"X-CSRF-Token":csrf})
    assert valid_attachment.status_code == 200, valid_attachment.text
    bad_signature = client.post(f"/api/v1/attachments/{valid_attachment.json()['id']}/upload", files={"file":("readme.txt", b"a\x00c", "text/plain")}, headers={"X-CSRF-Token":csrf})
    assert bad_signature.status_code == 422 and bad_signature.json()["detail"]["code"] == "FILE_SIGNATURE_MISMATCH"
    good_upload = client.post(f"/api/v1/attachments/{valid_attachment.json()['id']}/upload", files={"file":("readme.txt", b"abc", "text/plain")}, headers={"X-CSRF-Token":csrf})
    assert good_upload.status_code == 200 and good_upload.json()["state"] == "COMPLETE"
    foreign_attachment = client.post("/api/v1/attachments/init", params={"owner_type":"project", "owner_id":foreign_project_id, "filename":"readme.txt", "mime_type":"text/plain", "bytes":3, "sha256_hex":sha256(b"abc").hexdigest()}, headers={"X-CSRF-Token":csrf})
    assert foreign_attachment.status_code == 404, foreign_attachment.text
    foreign_record = client.post("/api/v1/records/commissioning", json={"record_type":"commissioning", "project_id":foreign_project_id, "status":"DRAFT", "payload":{}}, headers={"X-CSRF-Token":csrf})
    assert foreign_record.status_code == 404, foreign_record.text
    unknown_attachment = client.post("/api/v1/attachments/init", params={"owner_type":"unknown", "owner_id":project.json()["id"], "filename":"readme.txt", "mime_type":"text/plain", "bytes":3, "sha256_hex":sha256(b"abc").hexdigest()}, headers={"X-CSRF-Token":csrf})
    assert unknown_attachment.status_code == 422, unknown_attachment.text
    sync_transformer = {"operation_id":f"op-transformer-{run_id}", "device_id":f"device-{run_id}", "entity_type":"transformer", "entity_id":f"offline-transformer-{run_id}", "kind":"create", "data":{"tag":f"OFFLINE-TRF-{run_id}", "project_id":project.json()["id"], "status":"RECEIVED", "payload":{"kvPrimary":132}}}
    pushed_transformer = client.post("/api/v1/sync/push", json={"operations":[sync_transformer]}, headers={"X-CSRF-Token":csrf})
    assert pushed_transformer.status_code == 200 and pushed_transformer.json()["results"][0]["status"] == "accepted", pushed_transformer.text
    op = {"operation_id":f"op-{run_id}", "device_id":f"device-{run_id}", "entity_type":"commissioning", "entity_id":f"record-{run_id}", "kind":"create", "data":{"status":"DRAFT", "payload":{"ok":True}}}
    pushed = client.post("/api/v1/sync/push", json={"operations":[op]}, headers={"X-CSRF-Token":csrf})
    assert pushed.status_code == 200 and pushed.json()["results"][0]["status"] == "accepted", pushed.text
    replay = client.post("/api/v1/sync/push", json={"operations":[op]}, headers={"X-CSRF-Token":csrf})
    assert replay.json() == pushed.json()
    assert len(client.get("/api/v1/sync/pull").json()["items"]) >= 1
    assert client.get("/api/v1/audit").status_code == 200
    assert client.post("/api/v1/auth/logout", headers={"X-CSRF-Token":csrf}).status_code == 200
    assert client.get("/api/v1/projects").status_code == 401
    _dev_mailbox.clear()
    reset_request = client.post("/api/v1/auth/password/reset/request", json={"email":user.email})
    assert reset_request.status_code == 200 and _dev_mailbox
    blocked_reset_request = client.post("/api/v1/auth/password/reset/request", json={"email":user.email})
    assert blocked_reset_request.status_code == 429 and blocked_reset_request.json()["detail"]["code"] == "PASSWORD_RESET_RATE_LIMITED"
    reset_token = _dev_mailbox[-1]["body"].split(": ", 1)[1]
    reset = client.post("/api/v1/auth/password/reset", json={"token":reset_token, "new_password":"ResetSmokePass-123!"})
    assert reset.status_code == 200
    assert client.post("/api/v1/auth/password/reset", json={"token":reset_token, "new_password":"AnotherSmokePass-123!"}).status_code == 400
    reset_login = client.post("/api/v1/auth/login", json={"email":user.email, "password":"ResetSmokePass-123!"})
    assert reset_login.status_code == 200
    deactivate = client.post("/api/v1/auth/deactivate", json={"current_password":"ResetSmokePass-123!"}, headers={"X-CSRF-Token":reset_login.json()["csrf_token"]})
    assert deactivate.status_code == 200, deactivate.text
    assert client.get("/api/v1/auth/me").status_code == 401
    assert client.post("/api/v1/auth/login", json={"email":user.email, "password":"ResetSmokePass-123!"}).status_code == 401
print("API smoke: PASS")
engine.dispose()
if not smoke_database_url: smoke_db.unlink(missing_ok=True)

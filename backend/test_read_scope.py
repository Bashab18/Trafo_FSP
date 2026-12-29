"""Who may read, and link records to, which rows inside one organisation."""

import json
from types import SimpleNamespace
from uuid import uuid4

import pytest

from api_test_support import Member, TenantSettingGuard, make_tenant
from app import access, policy
from app.approval_rules import SIGNING_ROLES
from app.db import SessionLocal
from app.models import ChangeLog

SECRETS = {"budget": 250.5, "contractNumber": "CNT-SECRET", "sapProjectId": "SAP-SECRET", "notes": "Internal margin note"}


@pytest.fixture
def org():
    tenant = make_tenant()
    admin = Member(tenant, "ADMIN")
    projects = [admin.ok("POST", "projects", {"name": f"Project {n}", "payload": {"title": f"P{n}", **SECRETS}})["id"] for n in "AB"]
    units = [admin.ok("POST", "transformers", {"tag": f"T-{n}", "project_id": projects[n]})["id"] for n in (0, 1)]
    return SimpleNamespace(tenant=tenant, admin=admin, pa=projects[0], pb=projects[1], ta=units[0], tb=units[1],
                           rep=Member(tenant, "CUSTOMER_REP", assigned=units[0]))


def record(member, transformer=None, record_type="complaints", **body):
    return member.ok("POST", f"records/{record_type}", {"record_type": record_type, "transformer_id": transformer,
                                                        "payload": {"title": "Note"}, **body})["id"]


def ids(member, path):
    return {row["id"] for row in member.ok("GET", path)["items"]}


def code(response):
    return response.status_code, response.json()["detail"]["code"]


def test_representative_reads_only_the_assigned_transformer(org):
    mine, theirs, loose = record(org.admin, org.ta), record(org.admin, org.tb), record(org.admin)
    own = record(org.rep)
    assert ids(org.rep, "transformers") == {org.ta}
    assert ids(org.rep, "projects") == {org.pa}
    assert ids(org.rep, "records/complaints") == {mine, own}
    assert org.rep.call("GET", f"records/complaints/{mine}").status_code == 200
    for path, expected in [(f"records/complaints/{theirs}", "RECORD_NOT_FOUND"), (f"records/complaints/{loose}", "RECORD_NOT_FOUND"),
                           (f"transformers/{org.tb}", "TRANSFORMER_NOT_FOUND"), (f"projects/{org.pb}", "PROJECT_NOT_FOUND")]:
        assert code(org.rep.call("GET", path)) == (404, expected)
    pulled = {item["entity_id"] for item in org.rep.pull()[0]}
    assert pulled == {org.ta, org.pa, mine, own}


def test_project_is_shown_without_commercial_fields(org):
    record(org.admin, org.ta)
    pulled = [item["data"] for item in org.rep.pull()[0] if item["entity_type"] == "project"]
    rows = [org.rep.ok("GET", f"projects/{org.pa}"), *org.rep.ok("GET", "projects")["items"], *pulled]
    assert len(rows) >= 3
    for row in rows:
        assert row["payload"] == {"title": "PA"} and row["validation_state"] == {}
    assert org.admin.ok("GET", f"projects/{org.pa}")["payload"]["budget"] == 250.5


def test_without_assignment_only_own_records(org):
    rep = Member(org.tenant, "CUSTOMER_REP")
    record(org.admin, org.ta), record(org.admin)
    own = record(rep)
    assert ids(rep, "transformers") == ids(rep, "projects") == set()
    assert ids(rep, "records/complaints") == {own}
    assert {item["entity_id"] for item in rep.pull()[0]} == {own}


def test_internal_extra_role_widens_the_scope(org):
    theirs = record(org.admin, org.tb)
    wide = Member(org.tenant, "CUSTOMER_REP", ["QA_INSPECTOR"], org.ta)
    assert ids(wide, "transformers") == {org.ta, org.tb}
    assert theirs in ids(wide, "records/complaints")
    assert wide.ok("GET", f"projects/{org.pb}")["payload"]["budget"] == 250.5
    # ADMIN is never honoured as an extra role, and unknown roles grant nothing.
    for role, extra in [("CUSTOMER_REP", ["ADMIN"]), ("CUSTOMER_REP", ["NEW_ROLE"]), ("NEW_ROLE", [])]:
        assert access.is_transformer_scoped(SimpleNamespace(role=role, extra_roles=extra))


def test_indirectly_linked_records_stay_hidden(org):
    order = record(org.admin, org.ta, "workOrders")
    child = record(org.admin, None, "checklistItems", payload={"workOrderId": order})
    direct = record(org.admin, None, "checklistItems", payload={"workOrderId": order, "transformerId": org.ta})
    assert org.rep.call("GET", f"records/workOrders/{order}").status_code == 200
    assert org.rep.call("GET", f"records/checklistItems/{child}").status_code == 404
    # A transformer link inside the business data is lifted to the envelope, so it counts as a direct link.
    pulled = {item["entity_id"] for item in org.rep.pull()[0]}
    assert child not in pulled and direct in pulled


def test_scoped_writes_answer_as_not_found(org):
    theirs = record(org.admin, org.tb)
    path = f"records/complaints/{theirs}"
    assert code(org.rep.call("PATCH", path, {"base_version": 99})) == (404, "RECORD_NOT_FOUND")
    assert code(org.rep.call("DELETE", path, {"base_version": 99})) == (404, "RECORD_NOT_FOUND")
    for kind in ("update", "delete"):
        result = org.rep.push("complaints", theirs, kind, {"title": "x"}, version=99)
        assert result["error"]["code"] == "UNKNOWN_ENTITY" and "current" not in result
        assert result["error"] == org.rep.push("complaints", str(uuid4()), kind, {"title": "x"}, version=99)["error"]
    assert "current" not in org.rep.push("complaints", theirs, "create", {"title": "x"})
    vacuum = record(org.admin, org.tb, "vacuumLogs", payload={"vacuumLeakRate": 160})
    override = {"result": True, "reason": "Independent retest verified", "version": 99}
    assert code(org.rep.call("POST", f"records/vacuumLogs/{vacuum}/result-override", override)) == (404, "RECORD_NOT_FOUND")


def test_scoped_member_cannot_link_outside_the_scope(org):
    base = {"record_type": "complaints", "payload": {"title": "x"}}
    for link, expected in [({"transformer_id": org.tb}, "TRANSFORMER_NOT_FOUND"), ({"project_id": org.pb}, "PROJECT_NOT_FOUND"),
                           ({"payload": {"transformerId": org.tb}}, "TRANSFORMER_NOT_FOUND")]:
        assert code(org.rep.call("POST", "records/complaints", {**base, **link})) == (404, expected)
        assert org.rep.push("complaints", str(uuid4()), "create", {"payload": {"title": "x"}, **link})["error"]["code"] == expected
    own = record(org.rep, org.ta, project_id=org.pa)
    assert code(org.rep.call("PATCH", f"records/complaints/{own}", {"base_version": 1, "transformer_id": org.tb, "project_id": None})) == (404, "TRANSFORMER_NOT_FOUND")
    assert org.rep.push("complaints", own, "update", {"transformerId": org.tb, "projectId": org.pb}, 1)["error"]["code"] == "TRANSFORMER_NOT_FOUND"
    # Somebody else moved it: the creator can still read and edit it where it is.
    org.admin.ok("PATCH", f"records/complaints/{own}", {"base_version": 1, "transformer_id": org.tb, "project_id": org.pb})
    assert org.rep.ok("PATCH", f"records/complaints/{own}", {"base_version": 2, "payload": {"title": "y"}})["version"] == 3


@pytest.mark.parametrize("record_type", ["signatures", "complaints"])
def test_work_order_of_another_transformer_looks_like_a_missing_one(org, record_type):
    mine, theirs, loose = (record(org.admin, unit, "workOrders") for unit in (org.ta, org.tb, None))
    for link in ({}, {"transformer_id": org.ta}):
        for order in (theirs, loose, str(uuid4())):
            body = {"record_type": record_type, "payload": {"workOrderId": order}, **link}
            assert code(org.rep.call("POST", f"records/{record_type}", body)) == (404, "TRANSFORMER_NOT_FOUND")
            pushed = org.rep.push(record_type, str(uuid4()), "create", {"workOrderId": order, **link})
            assert pushed["error"]["code"] == "TRANSFORMER_NOT_FOUND"
        assert record(org.rep, record_type=record_type, payload={"workOrderId": mine}, **({"transformer": org.ta} if link else {}))


@pytest.mark.parametrize("kind", ["create", "update", "delete"])
def test_hidden_projects_and_transformers_answer_as_missing(org, kind):
    for entity_type, hidden in (("project", org.pb), ("transformer", org.tb)):
        answers = [org.rep.push(entity_type, entity_id, kind, {"name": "x"})["error"] for entity_id in (hidden, str(uuid4()))]
        assert answers[0] == answers[1] == {"code": "FORBIDDEN"}


def test_scoped_roles_cannot_write_projects_or_transformers():
    # The project and transformer write routes rely on this and have no scope check.
    for roles in (policy.PROJECT_WRITE_ROLES, policy.TRANSFORMER_WRITE_ROLES):
        assert set(roles) <= access.ORGANISATION_ROLES


def test_moved_record_is_withdrawn_without_its_new_content(org):
    moved = record(org.admin, org.ta, payload={"title": "before"})
    items, _ = org.rep.pull()
    assert moved in {item["entity_id"] for item in items}
    cursor = items[-1]["cursor"]
    org.admin.ok("PATCH", f"records/complaints/{moved}", {"base_version": 1, "transformer_id": org.tb, "payload": {"title": "SECRET"}})
    org.admin.ok("PATCH", f"records/complaints/{moved}", {"base_version": 2, "payload": {"title": "SECRET 2"}})
    assert org.rep.call("GET", f"records/complaints/{moved}").status_code == 404
    later, _ = org.rep.pull(cursor=cursor)
    assert [(i["entity_id"], i["kind"], i["version"], i["data"]) for i in later] == [(moved, "delete", 2, {"id": moved, "version": 2})]
    # A new device gets no trace of the content, not even the old copy.
    assert all(item["kind"] == "delete" for item in org.rep.pull()[0] if item["entity_id"] == moved)
    # Moving it back makes it readable again.
    org.admin.ok("PATCH", f"records/complaints/{moved}", {"base_version": 3, "transformer_id": org.ta, "payload": {"title": "back"}})
    final = [item for item in org.rep.pull()[0] if item["entity_id"] == moved]
    assert final[-1]["kind"] == "update" and final[-1]["data"]["payload"]["title"] == "back"
    assert "SECRET" not in str(final)


def test_pull_does_not_parse_stored_payloads_in_the_database(org):
    # PostgreSQL's ->> refuses a payload with a \\u0000 escape, which would end the customer's sync for good.
    from sqlalchemy import event
    from app.db import engine
    moved = record(org.admin, org.ta, payload={"title": "a\x00b"})
    org.admin.ok("PATCH", f"records/complaints/{moved}", {"base_version": 1, "transformer_id": org.tb})
    statements = []
    listener = lambda _connection, _cursor, statement, *_: statements.append(statement)  # noqa: E731
    event.listen(engine, "before_cursor_execute", listener)
    try:
        items = org.rep.pull()[0]
    finally:
        event.remove(engine, "before_cursor_execute", listener)
    assert [item["kind"] for item in items if item["entity_id"] == moved] == ["delete"]
    assert not any("JSON_EXTRACT" in statement.upper() for statement in statements)


def test_half_a_character_cannot_break_reading_for_everybody(org):
    # A cut-off emoji: valid JSON, but no response holding it can be encoded.
    def send(member, path, body):  # as the browser does, with the half character as an escape
        response = member.client.post(f"/api/v1/{path}", content=json.dumps(body),
                                      headers={**member.headers, "Content-Type": "application/json"})
        assert response.status_code == 200, response.text
        return response.json()
    own = send(org.rep, "records/complaints", {"record_type": "complaints", "payload": {"title": "Oil \ud83d"}})
    assert own["payload"]["title"] == "Oil \ufffd"
    pushed = send(org.rep, "sync/push", {"operations": [{
        "operation_id": uuid4().hex, "device_id": "test", "entity_type": "complaints", "entity_id": str(uuid4()),
        "kind": "create", "data": {"title": "\ud83d", "notes": "\U0001f600"}}]})["results"][0]
    assert pushed["data"]["payload"] == {"title": "\ufffd", "notes": "\U0001f600"}
    assert send(org.admin, "projects", {"name": "P", "payload": {"title": "\ud83d"}})["payload"]["title"] == "\ufffd"
    assert own["id"] in {item["entity_id"] for item in org.admin.pull()[0]}


def test_record_id_of_another_organisation_is_a_conflict_not_a_crash(org, monkeypatch):
    # PostgreSQL row security hides the other row from the lookup, so only the insert notices.
    from sqlalchemy.orm import Session
    from app.models import Record
    taken = record(Member(make_tenant(), "ADMIN"))
    real = Session.get
    monkeypatch.setattr(Session, "get", lambda self, entity, *args, **kw: None if entity is Record else real(self, entity, *args, **kw))
    answer = org.admin.call("POST", "records/complaints", {"record_type": "complaints", "id": taken, "payload": {}})
    assert code(answer) == (409, "ID_CONFLICT")


def test_tombstones_follow_the_scope(org):
    mine, theirs = record(org.admin, org.ta), record(org.admin, org.tb)
    for row in (mine, theirs):
        org.admin.ok("DELETE", f"records/complaints/{row}", {"base_version": 1})
    items = org.rep.pull()[0]
    assert [i["kind"] for i in items if i["entity_id"] == mine] == ["create", "delete"]
    assert theirs not in {item["entity_id"] for item in items}


def test_transformer_joining_a_project_brings_that_project_along(org):
    cursor = org.rep.pull()[0][-1]["cursor"]
    org.admin.ok("PATCH", f"transformers/{org.ta}", {"project_id": org.pb, "base_version": 1})
    items, _ = org.rep.pull(cursor=cursor)
    assert [(i["entity_type"], i["entity_id"]) for i in items] == [("transformer", org.ta), ("project", org.pb)]
    assert items[1]["data"]["payload"] == {"title": "PB"}
    assert ids(org.rep, "projects") == {org.pb}


def test_paging_over_mixed_rows_loses_and_repeats_nothing(org):
    # Irregular gaps, so a skipped position cannot always land on a hidden row.
    shown = [n for n in range(60) if n % 5 in (0, 3) or n % 7 == 0]
    rows = [record(org.admin, org.ta if n in shown else org.tb) for n in range(60)]
    expected = [rows[n] for n in shown]
    listed, offset = [], "0"
    while offset is not None:
        page = org.rep.ok("GET", f"records/complaints?limit=4&offset={offset}")
        assert len(page["items"]) == 4 or page["next_cursor"] is None
        listed += [row["id"] for row in page["items"]]
        offset = page["next_cursor"]
    assert listed == expected
    for limit in (1, 3, 7, 100):
        items, _ = org.rep.pull(limit=limit)
        assert [i["entity_id"] for i in items if i["entity_type"] == "complaints"] == expected, limit


def test_long_hidden_stretch_gives_an_empty_page_and_then_the_visible_row(org):
    hidden = record(org.admin, org.tb)
    with SessionLocal() as db:
        payload = org.admin.ok("GET", f"records/complaints/{hidden}")
        db.add_all([ChangeLog(tenant_id=org.tenant, entity_type="complaints", entity_id=hidden, kind="update", version=n,
                              payload=payload, actor_id=org.admin.id) for n in range(2, 60)])
        db.commit()
    start = org.rep.pull()[0][-1]["cursor"]
    visible = record(org.admin, org.ta)
    page = org.rep.ok("GET", f"sync/pull?cursor={start}&limit=2")
    assert page["items"] == [] and page["has_more"] is True and page["next_cursor"] > start
    items, _ = org.rep.pull(limit=2, cursor=start)
    assert [item["entity_id"] for item in items] == [visible]


def test_type_limits_apply_to_every_other_role(org, monkeypatch):
    engineer = Member(org.tenant, "FIELD_ENGINEER")
    manager = Member(org.tenant, "SERVICE_MANAGER")
    foreign, own = record(org.admin, org.ta), record(engineer, org.ta)
    org.admin.ok("DELETE", f"records/complaints/{record(org.admin)}", {"base_version": 1})
    monkeypatch.setattr(access, "can_read_type", lambda primary, extra, kind: primary == "ADMIN" or kind != "complaints")
    assert ids(engineer, "records/complaints") == {own}
    assert engineer.call("GET", f"records/complaints/{foreign}").status_code == 404
    assert {i["entity_id"] for i in engineer.pull()[0] if i["entity_type"] == "complaints"} == {own}
    assert engineer.push("complaints", foreign, "update", {"title": "x"}, 99)["error"]["code"] == "UNKNOWN_ENTITY"
    events = [e for e in manager.ok("GET", "audit")["items"] if e["entity_type"] == "complaints"]
    assert events and all(event["details"] == {"redacted": True} for event in events)
    assert any("before" in e["details"] for e in org.admin.ok("GET", "audit")["items"] if e["entity_type"] == "complaints")


def test_replayed_push_result_is_checked_again(org):
    engineer = Member(org.tenant, "FIELD_ENGINEER")
    args = ("complaints", str(uuid4()), "create", {"title": "SECRET", "transformer_id": org.tb})
    first = engineer.push(*args, operation_id="same-op")
    assert engineer.push(*args, operation_id="same-op") == first
    replay = org.rep.push(*args, operation_id="same-op")
    assert replay == {"operation_id": "same-op", "status": "accepted", "server_version": 1}


def test_assignment_is_admin_only_validated_audited_and_revokes_sessions(org):
    other = Member(make_tenant(), "ADMIN")
    foreign_unit = other.ok("POST", "transformers", {"tag": "FOREIGN"})["id"]
    path = f"admin/users/{org.rep.id}/assigned-transformer"
    assert org.rep.login().json()["assigned_transformer_id"] == org.ta
    assert org.rep.ok("GET", "auth/me")["assigned_transformer_id"] == org.ta
    assert org.rep.call("PUT", path, {"transformer_id": org.tb}).status_code == 403
    assert Member(org.tenant, "SERVICE_MANAGER").call("PUT", path, {"transformer_id": org.tb}).status_code == 403
    assert code(org.admin.call("PUT", path, {"transformer_id": foreign_unit})) == (404, "TRANSFORMER_NOT_FOUND")
    assert other.call("PUT", path, {"transformer_id": foreign_unit}).status_code == 404
    assert org.admin.call("PUT", path, {}).status_code == 422
    assert org.rep.call("GET", "auth/me").status_code == 200
    with TenantSettingGuard() as guard:
        saved = guard.request(org.admin, "PUT", path, {"transformer_id": org.tb})
    assert saved.json()["user"]["assigned_transformer_id"] == org.tb
    assert org.rep.call("GET", "auth/me").status_code == 401
    assert org.rep.login().json()["assigned_transformer_id"] == org.tb
    assert ids(org.rep, "transformers") == {org.tb}
    assert org.admin.ok("PUT", path, {"transformer_id": None})["user"]["assigned_transformer_id"] is None
    assert any(u["id"] == org.rep.id and u["assigned_transformer_id"] is None for u in org.admin.ok("GET", "admin/users")["items"])
    changes = [e["details"] for e in org.admin.ok("GET", "audit")["items"] if e["action"] == "user.assigned_transformer_change"]
    assert {"old_transformer_id": org.ta, "new_transformer_id": org.tb} in changes and len(changes) == 2


def test_files_on_a_project_are_not_for_scoped_members(org):
    with SessionLocal() as db:
        from app.models import Project, TenantMembership, Transformer, User
        from sqlalchemy import select
        def ident(member):
            return {"user": db.get(User, member.id), "tenant": SimpleNamespace(id=org.tenant),
                    "membership": db.scalar(select(TenantMembership).where(TenantMembership.user_id == member.id))}
        project, unit, other = db.get(Project, org.pa), db.get(Transformer, org.ta), db.get(Transformer, org.tb)
        assert access.can_read_owner(db, ident(org.rep), "transformer", unit)
        assert not access.can_read_owner(db, ident(org.rep), "transformer", other)
        assert not access.can_read_owner(db, ident(org.rep), "project", project)
        assert access.can_read_owner(db, ident(org.admin), "project", project)


@pytest.mark.parametrize("record_type", ["workCertificates", "signatures"])
@pytest.mark.parametrize("path", ["direct", "sync"])
def test_records_of_a_work_order_reach_the_customer(org, record_type, path):
    payload = {"certCode": "WC-1"} if record_type == "workCertificates" else {
        "currentStep": 0, "events": [], "signingChain": [{"role": role, "status": "PENDING"} for role in SIGNING_ROLES]}
    seen = {}
    for name, unit in (("mine", org.ta), ("theirs", org.tb)):
        data = {**payload, "workOrderId": record(org.admin, unit, "workOrders")}
        status = "DRAFT" if record_type == "workCertificates" else "PENDING"
        if path == "direct":
            seen[name] = org.admin.ok("POST", f"records/{record_type}", {"record_type": record_type, "status": status, "payload": data})["id"]
        else:
            seen[name] = str(uuid4())
            pushed = org.admin.push(record_type, seen[name], "create", {**data, "status": status})
            assert pushed["status"] == "accepted", pushed
    assert ids(org.rep, f"records/{record_type}") == {seen["mine"]}
    assert seen["mine"] in {item["entity_id"] for item in org.rep.pull()[0]}


def test_reading_with_the_token_of_a_replaced_session_is_refused():
    """Another account signed in behind an open app: its data must not reach that app's store."""
    tenant_id = make_tenant()
    member, stale = Member(tenant_id, "SERVICE_MANAGER"), {"X-CSRF-Token": "token-of-the-earlier-session"}
    for path in ("sync/pull", "projects", "attachments?owner_type=project&owner_id=x"):
        refused = member.client.get(f"/api/v1/{path}", headers=stale)
        assert (refused.status_code, refused.json()["detail"]["code"]) == (403, "CSRF_REQUIRED"), path
    assert member.client.get("/api/v1/sync/pull").status_code == 200
    assert member.call("GET", "sync/pull").status_code == 200

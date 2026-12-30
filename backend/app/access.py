"""Which stored rows a signed-in member may read or write to.

Tenant isolation is enforced elsewhere (tenant filters and PostgreSQL row
security). This module narrows access inside one organisation:

* A customer representative is *transformer-scoped*: the assigned transformer,
  that transformer's project without internal and commercial fields, records
  filed directly against that transformer, and records they created themselves.
  With no assignment only their own records are left.
* Holding any other role, as primary or extra role, gives organisation-wide
  access. Record types are still limited by ``policy.can_read_type``.
* Everybody may read what they created.

Records that reach a transformer only through another record (``workOrderId``,
``stepId``, ``permitId`` or a ``transformerId`` buried in the payload) are NOT
exposed to a scoped member. The parent can move without the child changing, so
the child's change-log entries could be neither shown nor withdrawn reliably.
Such a record becomes visible once its own ``transformer_id`` is set.

Rows outside the scope are reported exactly like rows that do not exist.
"""

from sqlalchemy import false, or_, select

from .models import ChangeLog, Project, Record, Transformer
from .policy import GRANTABLE_ROLES, can_read_type
from .record_registry import RECORD_TYPES

ORGANISATION_ROLES = (GRANTABLE_ROLES | {"ADMIN"}) - {"CUSTOMER_REP"}

# An allow-list, so a field added to projects later stays internal by default.
# Left out on purpose: budget, contractNumber, sapProjectId, contractType, notes.
CUSTOMER_PROJECT_FIELDS = frozenset({
    "projectCode", "title", "name", "status", "description", "clientName", "client",
    "clientContactPerson", "substationName", "substation", "voltageClass", "stateCode",
    "region", "siteAddress", "latitude", "longitude", "contractedDate", "mobilisationDate",
    "targetDate", "completionDate", "managerId", "safetyOfficerId", "scopeTransformerCount",
    "warrantyMonths", "dlpMonths",
})

# Change-log windows read per request while looking for a visible row.
MAX_PULL_WINDOWS = 10


def is_transformer_scoped(membership) -> bool:
    """True unless the membership holds a role with organisation-wide access."""
    roles = {membership.role, *(set(membership.extra_roles or []) & GRANTABLE_ROLES)}
    return not roles & ORGANISATION_ROLES


def _type_readable(ident, record_type: str) -> bool:
    membership = ident["membership"]
    return can_read_type(membership.role, membership.extra_roles, record_type)


def _assigned(ident) -> str | None:
    return ident["membership"].assigned_transformer_id or None


def _assigned_project(db, ident) -> str | None:
    """Current project of the assigned transformer; looked up once per request."""
    if "_assigned_project" not in ident:
        ident["_assigned_project"] = db.scalar(select(Transformer.project_id).where(
            Transformer.id == _assigned(ident), Transformer.tenant_id == ident["tenant"].id,
        )) if _assigned(ident) else None
    return ident["_assigned_project"]


def _visible(db, ident, entity_type: str, entity_id, created_by, transformer_id) -> bool:
    if created_by == ident["user"].id:
        return True
    scoped = is_transformer_scoped(ident["membership"])
    if entity_type == "project":
        return not scoped or (entity_id is not None and entity_id == _assigned_project(db, ident))
    if entity_type == "transformer":
        return not scoped or (entity_id is not None and entity_id == _assigned(ident))
    if not _type_readable(ident, entity_type):
        return False
    return not scoped or (transformer_id is not None and transformer_id == _assigned(ident))


def can_read_row(db, ident, entity_type: str, row) -> bool:
    """Whether the member may read this project, transformer or record row."""
    return _visible(db, ident, getattr(row, "record_type", entity_type), row.id,
                    row.created_by, getattr(row, "transformer_id", None))


def can_read_owner(db, ident, owner_type: str, owner_row) -> bool:
    """Whether the member may read files attached to this row.

    Project files are contracts and similar papers, so a scoped member does not
    get them even though the project itself is visible in reduced form.
    """
    if owner_type == "project" and is_transformer_scoped(ident["membership"]) and owner_row.created_by != ident["user"].id:
        return False
    return can_read_row(db, ident, owner_type, owner_row)


def visible_clause(db, ident, entity_type: str):
    """The same rule as ``can_read_row`` as a SQL condition for list routes."""
    model = {"project": Project, "transformer": Transformer}.get(entity_type, Record)
    own = model.created_by == ident["user"].id
    scoped = is_transformer_scoped(ident["membership"])
    if model is Record:
        if not _type_readable(ident, entity_type):
            return own
        column, allowed = Record.transformer_id, _assigned(ident)
    elif model is Project:
        column, allowed = Project.id, _assigned_project(db, ident) if scoped else None
    else:
        column, allowed = Transformer.id, _assigned(ident)
    if not scoped:
        return model.tenant_id == ident["tenant"].id
    return or_(own, column == allowed if allowed else false())


def present(ident, entity_type: str, data: dict) -> dict:
    """Drop internal project fields from a dumped row for a scoped member."""
    if (entity_type != "project" or data.get("created_by") == ident["user"].id
            or not is_transformer_scoped(ident["membership"])):
        return data
    payload = {k: v for k, v in (data.get("payload") or {}).items() if k in CUSTOMER_PROJECT_FIELDS}
    return {**data, "payload": payload, "validation_state": {}}


def inherit_links(db, ident, record_type: str, payload: dict, project_id, transformer_id):
    """Links for a new record that names only its work order.

    The browser stores certificates and signature chains by work order alone, so
    without this the customer who has to sign them could never see them.
    """
    order_id = payload.get("workOrderId")
    if record_type not in {"signatures", "workCertificates"} or transformer_id or not isinstance(order_id, str):
        return project_id, transformer_id
    order = db.scalar(select(Record).where(
        Record.id == order_id, Record.record_type == "workOrders",
        Record.tenant_id == ident["tenant"].id, Record.deleted_at.is_(None)))
    if order is None or (project_id and order.project_id and project_id != order.project_id):
        return project_id, transformer_id
    return project_id or order.project_id, order.transformer_id


def denied_target(db, ident, project_id, transformer_id, payload=None, row=None) -> str | None:
    """Name the link ("PROJECT"/"TRANSFORMER") a scoped member may not write to.

    Links that are not being changed are accepted, so members can keep editing
    their own record after somebody else moved it.
    """
    if not is_transformer_scoped(ident["membership"]):
        return None
    payload = payload or {}
    before = (row.payload or {}) if row is not None else {}
    links = [
        # First, and reported like the others, so a hidden order looks like a missing one.
        ("TRANSFORMER", Record, payload.get("workOrderId"), before.get("workOrderId")),
        ("TRANSFORMER", Transformer, transformer_id, getattr(row, "transformer_id", None)),
        ("PROJECT", Project, project_id, getattr(row, "project_id", None)),
        *(("TRANSFORMER", Transformer, payload.get(key), before.get(key)) for key in ("transformerId", "transformer_id")),
        *(("PROJECT", Project, payload.get(key), before.get(key)) for key in ("projectId", "project_id")),
    ]
    for name, model, target, current in links:
        if not target or target == current:
            continue
        found = db.scalar(select(model).where(model.id == target, model.tenant_id == ident["tenant"].id)) if isinstance(target, str) else None
        if found is None or not can_read_row(db, ident, model.__name__.lower(), found):
            return name
    return None


def replayed_result(db, ident, entity_type: str, stored: dict) -> dict:
    """Re-check a stored sync answer: access may have changed since it was saved."""
    snapshot = stored.get("data") or stored.get("current")
    if not snapshot:
        return stored
    entity_type, entity_id = snapshot.get("record_type", entity_type), snapshot.get("id")
    model = {"project": Project, "transformer": Transformer}.get(entity_type, Record)
    row = db.scalar(select(model).where(model.id == entity_id, model.tenant_id == ident["tenant"].id))
    if row is not None and can_read_row(db, ident, entity_type, row) and _visible(
            db, ident, entity_type, entity_id, snapshot.get("created_by"), snapshot.get("transformer_id")):
        return {**stored, **{key: present(ident, entity_type, stored[key]) for key in ("data", "current") if stored.get(key)}}
    if stored.get("status") == "conflict":
        return {"operation_id": stored.get("operation_id"), "status": "rejected", "error": {"code": "UNKNOWN_ENTITY"}}
    return {key: value for key, value in stored.items() if key not in {"data", "current"}}


def audit_view(ident, event: dict) -> dict:
    """Keep the event but hide row snapshots of record types the member may not read."""
    if event["entity_type"] in RECORD_TYPES and not _type_readable(ident, event["entity_type"]):
        return {**event, "details": {"redacted": True}}
    return event


def _item(change, data: dict, kind: str | None = None) -> dict:
    return {"cursor": change.sequence, "entity_type": change.entity_type, "entity_id": change.entity_id,
            "kind": kind or change.kind, "version": change.version, "data": data}


def _visible_items(db, ident, changes, dump) -> list[dict]:
    if not is_transformer_scoped(ident["membership"]):
        return [_item(c, c.payload) for c in changes
                if _visible(db, ident, c.entity_type, c.entity_id, c.payload.get("created_by"), None)]

    tenant_id, me, assigned = ident["tenant"].id, ident["user"].id, _assigned(ident)
    others = {c.entity_id for c in changes
              if c.entity_type not in {"project", "transformer"} and c.payload.get("created_by") != me}
    # Position before each change that shows the record somewhere else.
    left = {(c.entity_id, c.version - 1) for c in changes
            if c.entity_id in others and c.payload.get("transformer_id") != assigned}
    here_now, here_versions = set(), set()
    if others and assigned:
        # A snapshot is only shown while the record is still on the transformer.
        here_now = set(db.scalars(select(Record.id).where(
            Record.tenant_id == tenant_id, Record.id.in_(others), Record.transformer_id == assigned)))
        # Compared here, because PostgreSQL's ->> fails on a payload holding a \u0000 escape.
        here_versions = {(row.entity_id, row.version) for row in db.execute(select(
            ChangeLog.entity_id, ChangeLog.version, ChangeLog.payload).where(
            ChangeLog.tenant_id == tenant_id, ChangeLog.entity_id.in_({entity for entity, _ in left}),
            ChangeLog.version.in_({version for _, version in left})))
            if row.payload.get("transformer_id") == assigned}
    items, project_sent = [], False
    for c in changes:
        data = c.payload
        if _visible(db, ident, c.entity_type, c.entity_id, data.get("created_by"), data.get("transformer_id")):
            if c.entity_id in others and c.entity_id not in here_now:
                continue
            items.append(_item(c, present(ident, c.entity_type, data)))
            if c.entity_type == "transformer" and c.entity_id == assigned and not project_sent:
                # The transformer may just have joined a project whose own
                # changes lie behind the reader's cursor.
                project = db.scalar(select(Project).where(
                    Project.id == _assigned_project(db, ident), Project.tenant_id == tenant_id, Project.deleted_at.is_(None)))
                if project is not None:
                    project_sent = True
                    items.append({"cursor": c.sequence, "entity_type": "project", "entity_id": project.id, "kind": "update",
                                  "version": project.version, "data": present(ident, "project", dump(project))})
        elif (c.entity_id in others and data.get("transformer_id") != assigned
              and (c.entity_id, c.version - 1) in here_versions and _type_readable(ident, c.entity_type)):
            # Moved away: tell the device to drop its copy, without the new content.
            items.append(_item(c, {"id": c.entity_id, "version": c.version}, "delete"))
    return items


def pull_page(db, ident, cursor: int, limit: int, dump) -> dict:
    """One page of visible changes.

    The cursor follows every change read, visible or not, and never passes one
    that was not checked. A page can therefore be empty with ``has_more`` true.
    """
    items, has_more = [], True
    for _ in range(MAX_PULL_WINDOWS):
        changes = db.scalars(select(ChangeLog).where(
            ChangeLog.tenant_id == ident["tenant"].id, ChangeLog.sequence > cursor,
        ).order_by(ChangeLog.sequence).limit(limit)).all()
        items = _visible_items(db, ident, changes, dump)
        cursor = changes[-1].sequence if changes else cursor
        has_more = len(changes) == limit
        if items or not has_more:
            break
    return {"items": items, "next_cursor": cursor, "has_more": has_more}

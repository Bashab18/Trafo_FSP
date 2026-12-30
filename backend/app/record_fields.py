"""Split a client record into envelope fields and business data.

The browser sends a flat record; other clients nest the business data under
``record`` or ``payload``. Both forms are reduced to the same shape here, so a
business field is only removed when it really is envelope data, and a project or
transformer link always reaches the scope checks wherever it was written.
"""

from __future__ import annotations

import json
from typing import Any

from .record_registry import RECORD_TYPES, default_status

LINKS = {"project_id": "projectId", "transformer_id": "transformerId"}
MAX_STATUS = 40
MAX_ID = 36

# Transport and server-owned keys. `kind`, `version` and `entityId` are plausible
# business names, so they are only removed when they carry the envelope's value.
ENVELOPE_KEYS = frozenset({
    "operation_id", "device_id", "entity_type", "entity_id", "base_version", "status",
    "project_id", "projectId", "transformer_id", "transformerId", "id", "serverVersion",
    "createdAt", "updatedAt", "deletedAt", "created_at", "updated_at", "deleted_at",
    "tenant_id", "created_by", "record_type",
})
_AMBIGUOUS_KEYS = frozenset({"kind", "version", "entityId"})


def readable_json(data: dict) -> dict:
    """Replace half characters (a cut-off emoji), which no response could be encoded with."""
    try:
        json.dumps(data, ensure_ascii=False, allow_nan=False).encode()
        return data
    except UnicodeEncodeError:
        text = json.dumps(data, ensure_ascii=False)
        return json.loads(text.encode("utf-16", "surrogatepass").decode("utf-16", "replace"))


class InvalidRecordField(ValueError):
    """An envelope field has the wrong type, length or conflicting values."""


def _text(value: Any, limit: int, key: str) -> str | None:
    """None and blank both mean "not set"; anything else must fit its column."""
    if value is None:
        return None
    if not isinstance(value, str) or len(value) > limit:
        raise InvalidRecordField(f"{key} must be text of at most {limit} characters.")
    return value if value.strip() else None


def _take(sources: tuple[dict, ...], keys: tuple[str, ...], limit: int) -> tuple[bool, str | None]:
    """Read one envelope value; every place that sets it must agree."""
    values = [_text(source[key], limit, key) for source in sources for key in keys if key in source]
    chosen = next((value for value in values if value is not None), None)
    if any(value is not None and value != chosen for value in values):
        raise InvalidRecordField(f"{keys[0]} is given twice with different values.")
    return bool(values), chosen


def _unwrap(data: dict) -> tuple[Any, bool]:
    """Return (business data, whether it was nested)."""
    for key in ("record", "payload"):
        # A flat record may itself use the word, so its neighbours decide.
        if data.get(key) is not None and not set(data) - ENVELOPE_KEYS - _AMBIGUOUS_KEYS - {"record", "payload"}:
            return data[key], True
    return data, False


def _is_envelope(key: str, value: Any, record_type: str, entity_id: str, kind: str) -> bool:
    if key == "version":
        # Documents carry a business revision; elsewhere a number is the row counter.
        return record_type != "documents" and isinstance(value, int)
    if key == "entityId":
        return value == entity_id
    if key == "kind":
        return value == kind
    return key in ENVELOPE_KEYS


def normalize_sync_data(record_type: str, entity_id: str, kind: str, data: dict) -> dict:
    """Return {payload, status?, project_id?, transformer_id?} for a record operation.

    A key is present only when the client supplied it (a create always has a
    status). Types that are not records, and deletes, are not business data.
    """
    if record_type not in RECORD_TYPES:
        return data
    if kind == "delete":
        return {}
    business, nested = _unwrap(data)
    if not isinstance(business, dict):
        return {"payload": business}
    sources = (data, business) if nested else (data,)
    result: dict[str, Any] = {}
    # The envelope status is the one that is validated, so it beats a stale copy
    # left in the business data; that copy is always removed.
    status = next(filter(None, (_text(s.get("status"), MAX_STATUS, "status") for s in sources)), None)
    if status is not None:
        result["status"] = status
    elif kind == "create":
        result["status"] = default_status(record_type)
    for column, alias in LINKS.items():
        given, value = _take(sources, (column, alias), MAX_ID)
        if given:
            result[column] = value
    result["payload"] = {
        key: value for key, value in business.items()
        if not (key in ENVELOPE_KEYS if nested else _is_envelope(key, value, record_type, entity_id, kind))
    }
    return result


def normalize_record_body(record_type: str, body: Any, *, creating: bool) -> None:
    """Apply the same rules to a direct create/patch body, in place."""
    given = body.model_fields_set
    envelope = {key: getattr(body, key) for key in ("status", *LINKS) if key in given}
    kind = "create" if creating else "update"
    data = normalize_sync_data(record_type, "", kind, {**envelope, "payload": body.payload or {}})
    body.status = data.get("status")
    if body.payload is not None:
        body.payload = data["payload"]
    for column in LINKS:
        if column in data:
            setattr(body, column, data[column])

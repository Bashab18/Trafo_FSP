"""Server rules shared by direct record creation and offline sync."""

from datetime import datetime, timezone
from math import isfinite
import re

from .validation_catalogue import validate_by_rule


def validate_catalogue_field(rule_id: str, value, *, required: bool = False) -> dict[str, list[str]]:
    """Server-side entry point for the canonical field/rule catalogue."""
    return validate_by_rule(rule_id, value, required=required)

RELEASE_STATUSES = {"PASSED", "RELEASED", "ISSUED", "APPROVED", "COMPLETE", "COMPLETED"}
APPROVED_STATES = {"APPROVED", "ISSUED", "RELEASED", "ENERGISED", "ENERGIZED"}
APPROVAL_ROLES = {
    "documents": {"ADMIN", "SERVICE_MANAGER", "PLANT_HEAD"},
    "protectionSettings": {"ADMIN", "PLANT_HEAD"},
    "permit_to_work": {"ADMIN", "SAFETY_OFFICER"},
    "hotWorkPermits": {"ADMIN", "SAFETY_OFFICER"},
    "chargingClearances": {"ADMIN", "PLANT_HEAD"},
}
TRANSITIONS = {
    "documents": {"DRAFT": {"UNDER_REVIEW"}, "UNDER_REVIEW": {"APPROVED", "DRAFT"},
                  "APPROVED": {"SUPERSEDED", "OBSOLETE"}},
    "protectionSettings": {"DRAFT": {"PENDING REVIEW"},
                            "PENDING REVIEW": {"APPROVED", "DRAFT"},
                            "APPROVED": {"SUPERSEDED"}},
    "permit_to_work": {"DRAFT": {"ISSUED", "CLOSED"}, "ISSUED": {"ACTIVE", "CLOSED"},
                       "ACTIVE": {"SUSPENDED", "CLOSED"}, "SUSPENDED": {"CLOSED"}},
}
BOUNDS = {
    "humidity": 100, "relativeHumidity": 100, "powerFactor": 1, "pf": 1,
    "slope1Pct": 100, "slope2Pct": 100, "oilLevelAlarmPct": 100,
    "iDiffMinPct": 100, "refPickupPct": 100, "inrush2ndHarmPct": 100,
    "inrush5thHarmPct": 100,
    "hvTms": 100, "lvTms": 100,
    "otiAlarmC": 200, "otiTripC": 200, "wtiAlarmC": 200, "wtiTripC": 200,
}
PROTECTION_NONNEGATIVE = {
    "iNomA", "ibp1Pu", "ibp2Pu", "iDiffHsPu", "tripTimeMs", "refDelayMs",
    "refRstabOhm", "hvOcPickupA", "hvTms", "hvInstPickupA", "hvInstDelayMs",
    "lvOcPickupA", "lvTms", "lvInstPickupA", "lvInstDelayMs", "otiAlarmC",
    "otiTripC", "wtiAlarmC", "wtiTripC", "prdTripKpa", "ov59DelayS",
    "uv27DelayS", "of81oDelayS", "uf81uDelayS",
}


def _number(value, key, errors, upper=None):
    if value is None or value == "":
        return None
    try:
        number = float(value)
    except (TypeError, ValueError):
        errors[key] = "Enter a number."
        return None
    if not isfinite(number) or number < 0 or (upper is not None and number > upper):
        errors[key] = f"Enter a value from 0 to {upper}." if upper is not None else "Enter a non-negative finite number."
    return number


def _validate_vacuum_result(payload, errors):
    """Match the vacuumLogs form's leak-rate calculation (mmHg·L/min).

    Normalize the accepted payload so direct writes and sync persist the same
    derived value. An absent reading cannot establish a passing result.
    """
    raw = payload.get("vacuumLeakRate")
    if isinstance(raw, bool) or (isinstance(raw, str) and not raw.strip()):
        errors["vacuumLeakRate"] = "Enter a non-negative finite leak rate."
        return
    rate = _number(raw, "vacuumLeakRate", errors)
    if "vacuumLeakRate" in errors:
        return
    derived = None if rate is None else rate < 150
    supplied = payload.get("leakRatePass")
    if supplied is not None and (not isinstance(supplied, bool) or supplied is not derived):
        errors["leakRatePass"] = "Leak rate result must match the recorded measurement."
        return
    payload["leakRatePass"] = derived


def validate_record(record_type: str, payload: dict, status: str, *, creating: bool,
                    creator_id: str | None, actor_id: str, previous_status: str | None = None,
                    actor_roles: set[str] | None = None, previous_payload: dict | None = None) -> dict[str, str]:
    errors: dict[str, str] = {}
    status = status.upper()
    previous_status = previous_status.upper() if previous_status else None
    if creating and status in RELEASE_STATUSES | APPROVED_STATES:
        errors["status"] = "Create a draft before release or approval."
    elif previous_status and status != previous_status and record_type in TRANSITIONS:
        if status not in TRANSITIONS[record_type].get(previous_status, set()):
            errors["status"] = "This status transition is not permitted."

    approving = status in APPROVED_STATES and status != previous_status
    if approving:
        if creator_id == actor_id:
            errors["status"] = "The creator cannot approve or release their own record."
        if actor_roles is not None and record_type in APPROVAL_ROLES and not (actor_roles & APPROVAL_ROLES[record_type]):
            errors["status"] = "Your role cannot approve or issue this record."
        if record_type in {"documents", "protectionSettings"}:
            preparer = payload.get("preparedById") or creator_id
            reviewer = payload.get("reviewedById")
            if not reviewer or reviewer == preparer:
                errors["reviewedById"] = "A separate reviewer is required."
            if payload.get("approvedById") != actor_id:
                errors["approvedById"] = "The approver must be the signed-in user."
            if not payload.get("approvedDate") and record_type == "protectionSettings":
                errors["approvedDate"] = "Approval date is required."

    for key, upper in BOUNDS.items():
        if key in payload:
            _number(payload[key], key, errors, upper)

    if record_type == "vacuumLogs":
        _validate_vacuum_result(payload, errors)
        override = payload.get("resultOverride")
        old = (previous_payload or {}).get("resultOverride")
        if override is not None and override != old:
            if not isinstance(override, dict) or set(override) - {"result", "reason"}:
                errors["resultOverride"] = "Submit only a result and reason."
            elif not actor_roles or not actor_roles.intersection({"PLANT_HEAD", "QA_INSPECTOR"}) or creating or actor_id == creator_id:
                errors["resultOverride"] = "A separate authorized reviewer must record the override."
            elif not isinstance(override.get("result"), bool) or not isinstance(override.get("reason"), str) or not 10 <= len(override["reason"].strip()) <= 500:
                errors["resultOverride"] = "Provide a boolean result and a reason of 10–500 characters."
            elif errors.get("vacuumLeakRate") or payload.get("leakRatePass") is None:
                errors["resultOverride"] = "A valid measurement is required."
            else:
                payload["resultOverride"] = {"result": override["result"], "reason": override["reason"].strip(),
                                             "actorId": actor_id, "timestamp": datetime.now(timezone.utc).isoformat()}
        elif old and override is None:
            errors["resultOverride"] = "An audited override cannot be removed."
        if old and previous_payload and payload.get("vacuumLeakRate") != previous_payload.get("vacuumLeakRate"):
            errors["vacuumLeakRate"] = "An overridden measurement cannot be changed. Create a new record."
        if (override or old) and status in RELEASE_STATUSES | APPROVED_STATES:
            errors["status"] = "An overridden result cannot release or approve a record."

    if record_type == "protectionSettings":
        for key in PROTECTION_NONNEGATIVE:
            if key in payload:
                _number(payload[key], key, errors)
        for key in ("ctRatioHV", "ctRatioLV", "refCtRatio", "hvCtRatio", "lvCtRatio"):
            value = payload.get(key)
            if value and not re.fullmatch(r"\s*\d+(?:\.\d+)?\s*/\s*[1-9]\d*(?:\.\d+)?\s*", str(value)):
                errors[key] = "Enter a positive CT ratio such as 600/1."
        for alarm, trip in (("otiAlarmC", "otiTripC"), ("wtiAlarmC", "wtiTripC")):
            a, b = payload.get(alarm), payload.get(trip)
            if a is not None and b is not None and alarm not in errors and trip not in errors and float(a) >= float(b):
                errors[trip] = "Trip temperature must exceed alarm temperature."
        prepared = payload.get("datePrepared")
        if prepared:
            try:
                if datetime.fromisoformat(str(prepared).replace("Z", "+00:00")).date() > datetime.now(timezone.utc).date():
                    errors["datePrepared"] = "Preparation date cannot be in the future."
            except ValueError:
                errors["datePrepared"] = "Enter a valid preparation date."

    if record_type == "permit_to_work" and status in {"ISSUED", "ACTIVE"}:
        if not (payload.get("hazards") or payload.get("hazardType")):
            errors["hazardType"] = "Identify hazards before issuing the permit."
        valid_to = payload.get("validTo")
        if valid_to:
            try:
                expiry = datetime.fromisoformat(str(valid_to).replace("Z", "+00:00"))
                if expiry.replace(tzinfo=expiry.tzinfo or timezone.utc) <= datetime.now(timezone.utc):
                    errors["validTo"] = "Permit validity has expired."
            except ValueError:
                errors["validTo"] = "Enter a valid expiry date."
    return errors

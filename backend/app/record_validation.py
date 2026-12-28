"""Rules applied to records from both direct requests and offline sync."""

from math import isfinite


RELEASE_STATUSES = {"PASSED", "RELEASED", "ISSUED", "APPROVED", "COMPLETE", "COMPLETED"}


def validate_record(record_type: str, payload: dict, status: str, *, creating: bool,
                    creator_id: str | None, actor_id: str) -> dict[str, str]:
    errors: dict[str, str] = {}
    if creating and status.upper() in RELEASE_STATUSES:
        errors["status"] = "Create a draft before release or approval."
    elif status.upper() in RELEASE_STATUSES and creator_id == actor_id:
        errors["status"] = "The creator cannot approve or release their own record."

    for key, upper in (("humidity", 100), ("relativeHumidity", 100),
                       ("powerFactor", 1), ("pf", 1), ("slope1Pct", 100),
                       ("slope2Pct", 100), ("oilLevelAlarmPct", 100)):
        value = payload.get(key)
        if value is None or value == "":
            continue
        try:
            number = float(value)
        except (TypeError, ValueError):
            errors[key] = "Enter a number."
            continue
        if not isfinite(number) or not 0 <= number <= upper:
            errors[key] = f"Enter a value from 0 to {upper}."

    if record_type == "permit_to_work" and status.upper() in {"ISSUED", "ACTIVE"}:
        if not payload.get("hazards"):
            errors["hazards"] = "Identify hazards before issuing the permit."
    return errors

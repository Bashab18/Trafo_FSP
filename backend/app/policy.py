"""Shared authorization and record-release policy.

Keeping policy decisions here gives routes a narrow seam and keeps the test
surface independent from HTTP serialization.
"""

GRANTABLE_ROLES = frozenset({
    "VIEWER", "FIELD_ENGINEER", "QA_INSPECTOR", "MANUFACTURER_ENGINEER",
    "PROJECT_MANAGER", "SERVICE_MANAGER", "PLANT_HEAD", "SAFETY_OFFICER",
    "CUSTOMER_REP", "THIRD_PARTY_INSPECTOR",
})

RELEASE_STATUSES = frozenset({"PASSED", "RELEASED", "ISSUED", "APPROVED", "COMPLETE", "COMPLETED"})
PROJECT_WRITE_ROLES = ("ADMIN", "PROJECT_MANAGER", "SERVICE_MANAGER", "PLANT_HEAD")
TRANSFORMER_WRITE_ROLES = ("ADMIN", "PROJECT_MANAGER", "SERVICE_MANAGER", "MANUFACTURER_ENGINEER")
RECORD_WRITE_ROLES = tuple(sorted((GRANTABLE_ROLES | {"ADMIN"}) - {"VIEWER"}))


def has_role(primary: str, extra_roles: list[str] | None, allowed: set[str]) -> bool:
    """Return whether a membership satisfies a role predicate."""
    return primary in allowed or bool(set(extra_roles or []) & (allowed - {"ADMIN"}))


def requires_release_gate(status: str) -> bool:
    return status.upper() in RELEASE_STATUSES


def can_write_type(primary: str, extra_roles: list[str] | None, record_type: str) -> bool:
    """Whether a membership may create or change this record type."""
    return has_role(primary, extra_roles, set(RECORD_WRITE_ROLES))


def can_read_type(primary: str, extra_roles: list[str] | None, record_type: str) -> bool:
    """Whether a membership may read this record type."""
    return True

"""Typed record payloads and transport envelopes for the Phase 3 API boundary.

These models preserve unrecognized business fields until each catalogue label
has a verified browser payload key. They must not silently discard input.
"""

from __future__ import annotations

from math import isfinite
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, create_model, model_validator

from .record_registry import RECORD_TYPES
from .validation_catalogue import validate_by_rule

# Only verified browser keys are bound to catalogue rules. Workflow, role and
# cross-field rules remain in record_validation.validate_record.
FIELD_RULES: dict[str, dict[str, str]] = {
    "vacuumLogs": {"vacuumLeakRate": "NUM_NONNEG"},
    "protectionSettings": {"relayMake": "TEXT_SHORT", "relayModel": "TEXT_SHORT",
                           "relaySerial": "CODE_SERIAL", "firmware": "CODE"},
    "oil_quality": {"labName": "TEXT_NAME", "reportNo": "CODE"},
    "incident": {"title": "TEXT_NAME", "description": "TEXT_LONG",
                 "location": "TEXT_NAME", "rootCause": "TEXT_LONG"},
    "defect": {"title": "TEXT_NAME", "description": "TEXT_LONG",
               "location": "TEXT_NAME", "rootCause": "TEXT_LONG"},
    "hotWorkPermits": {"location": "TEXT_NAME", "description": "TEXT_LONG"},
    "documents": {"documentTitle": "TEXT_NAME"},
    "riskAssessments": {"title": "TEXT_NAME"},
    "chargingClearances": {"notes": "TEXT_LONG"},
    "workOrders": {"notes": "TEXT_LONG"},
}

FIELD_TYPES: dict[str, dict[str, Any]] = {
    "test": {"stepId": str | None, "testType": str | None,
             "measuredValue": float | None},
    "dga": {"h2": float | None, "ch4": float | None,
            "sampleMethod": str | None},
    "permit_to_work": {"title": str | None, "hazardType": list[str] | None,
                       "precautions": list[str] | None},
    "loto": {"equipmentTag": str | None, "lockoutType": str | None,
             "notes": str | None},
    "workOrders": {"workOrderCode": str | None, "priority": str | None,
                   "notes": str | None},
    "chargingClearances": {"clearanceNumber": str | None,
                           "workOrderId": str | None, "notes": str | None},
    "postChargingChecks": {"checkType": str | None, "hvVoltageKv": float | None,
                           "notes": str | None},
    "preCommTests": {"testType": str | None, "humidityPct": float | None,
                     "remarks": str | None},
    "commissioningChecklists": {"startDate": str | None,
                                "earthPitResistance": float | None,
                                "finalised": bool | None},
    "postCommLogs": {"logType": str | None, "loadMVA": float | None,
                     "notes": str | None},
    "dielectricTests": {"testCode": str | None, "testType": str | None,
                        "testVoltage_kVrms": float | None},
    "riskAssessments": {"raCode": str | None, "title": str | None,
                        "hazards": list[Any] | None},
    "vacuumLogs": {"vacuumLeakRate": float | None, "leakRatePass": bool | None},
    "protectionSettings": {"relayMake": str | None, "relayModel": str | None,
                           "relaySerial": str | None, "firmware": str | None},
    "oil_quality": {"labName": str | None, "reportNo": str | None},
    "incident": {"title": str | None, "description": str | None,
                 "location": str | None, "rootCause": str | None},
    "defect": {"title": str | None, "description": str | None,
               "location": str | None, "rootCause": str | None},
    "hotWorkPermits": {"location": str | None, "description": str | None},
    "documents": {"documentTitle": str | None},
}


def _finite(value: Any) -> bool:
    if isinstance(value, float):
        return isfinite(value)
    if isinstance(value, dict):
        return all(_finite(item) for item in value.values())
    if isinstance(value, list):
        return all(_finite(item) for item in value)
    return True


class BusinessPayload(BaseModel):
    model_config = ConfigDict(extra="allow")

    @model_validator(mode="after")
    def validate_business_fields(self):
        data = self.model_dump(exclude_unset=True)
        if not _finite(data):
            raise ValueError("Payload numbers must be finite.")
        for key, rule in FIELD_RULES.get(self.__class__.record_type, {}).items():
            if key in data and data[key] is not None:
                errors = validate_by_rule(rule, data[key])["errors"]
                if errors:
                    raise ValueError(f"{key}: {' '.join(errors)}")
        return self


PAYLOAD_SCHEMAS: dict[str, type[BusinessPayload]] = {}
for _record_type in sorted(RECORD_TYPES):
    _fields = {key: (annotation, None)
               for key, annotation in FIELD_TYPES.get(_record_type, {}).items()}
    _schema = create_model(f"{_record_type[0].upper()}{_record_type[1:]}Payload",
                           __base__=BusinessPayload, **_fields)
    _schema.record_type = _record_type
    PAYLOAD_SCHEMAS[_record_type] = _schema


class RecordEnvelope(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    id: str | None = None
    record_type: str
    transformer_id: str | None = None
    project_id: str | None = None
    status: str = "DRAFT"
    payload: dict[str, Any] = Field(default_factory=dict)

    @model_validator(mode="after")
    def validate_payload(self):
        schema = PAYLOAD_SCHEMAS.get(self.record_type)
        if schema is None:
            raise ValueError(f"Unsupported record type: {self.record_type}")
        schema.model_validate(self.payload)
        return self


class SyncEnvelope(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    operation_id: str = Field(min_length=1, max_length=120)
    device_id: str = Field(min_length=1, max_length=120)
    entity_type: str
    entity_id: str = Field(min_length=1, max_length=36)
    kind: str
    base_version: int | None = Field(default=None, ge=1)
    data: dict[str, Any] = Field(default_factory=dict)

    @model_validator(mode="after")
    def validate_transport(self):
        if self.entity_type not in RECORD_TYPES:
            raise ValueError(f"Unsupported record type: {self.entity_type}")
        if self.kind not in {"create", "update", "delete"}:
            raise ValueError(f"Unsupported operation: {self.kind}")
        if self.kind != "delete":
            business = self.data.get("record", self.data.get("payload", self.data))
            if not isinstance(business, dict):
                raise ValueError("Business payload must be an object.")
            PAYLOAD_SCHEMAS[self.entity_type].model_validate(business)
        return self


def validate_payload(record_type: str, payload: dict[str, Any]) -> BusinessPayload:
    """Return the typed business payload without dropping unknown fields."""
    if record_type not in PAYLOAD_SCHEMAS:
        raise ValueError(f"Unsupported record type: {record_type}")
    return PAYLOAD_SCHEMAS[record_type].model_validate(payload)

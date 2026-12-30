import pytest
from pydantic import ValidationError

from app.record_registry import FIELD_RECORD_TYPES, LOCAL_RECORD_TYPES, RECORD_TYPES
from app.record_schemas import (
    FIELD_TYPES,
    PAYLOAD_SCHEMAS,
    RecordEnvelope,
    SyncEnvelope,
    validate_payload,
)

# Keys below are persisted by js/db.js fixtures or the corresponding js/views
# save handlers. Two registry aliases have no browser writes to verify yet.
REPRESENTATIVE_FIELDS = {
    "test": ({"stepId": "step-1", "testType": "BDV", "measuredValue": 74},
             {"measuredValue": {"bad": 1}}),
    "dga": ({"h2": 45, "ch4": 12, "sampleMethod": "ONLINE"}, {"h2": {"bad": 1}}),
    "permit_to_work": ({"title": "Site  inspection", "hazardType": ["HV"],
                        "precautions": ["Use PPE"]}, {"hazardType": "HV"}),
    "loto": ({"equipmentTag": "TX-1", "lockoutType": "ELECTRICAL", "notes": "Safe  state"},
             {"lockoutType": ["ELECTRICAL"]}),
    "workOrders": ({"workOrderCode": "WO-1", "priority": "HIGH", "notes": "Two  spaces"},
                   {"priority": ["HIGH"]}),
    "chargingClearances": ({"clearanceNumber": "CC-1", "workOrderId": "WO-1",
                            "notes": "Two  spaces"}, {"workOrderId": ["WO-1"]}),
    "postChargingChecks": ({"checkType": "VOLTAGE", "hvVoltageKv": 220,
                            "notes": "Two  spaces"}, {"hvVoltageKv": {"bad": 1}}),
    "preCommTests": ({"testType": "IR", "humidityPct": 65,
                      "remarks": "Two  spaces"}, {"humidityPct": {"bad": 1}}),
    "commissioningChecklists": ({"startDate": "2025-04-01", "earthPitResistance": 0.5,
                                 "finalised": False}, {"finalised": "invalid"}),
    "postCommLogs": ({"logType": "ENERGISATION", "loadMVA": 10,
                      "notes": "Two  spaces"}, {"loadMVA": {"bad": 1}}),
    "dielectricTests": ({"testCode": "HVT-1", "testType": "AC",
                         "testVoltage_kVrms": 200}, {"testVoltage_kVrms": {"bad": 1}}),
    "riskAssessments": ({"raCode": "RA-1", "title": "Site  hazards",
                         "hazards": []}, {"hazards": "high"}),
}


@pytest.mark.parametrize("record_type", sorted(REPRESENTATIVE_FIELDS))
def test_verified_family_fields_are_typed_and_unknown_fields_survive(record_type):
    good, bad = REPRESENTATIVE_FIELDS[record_type]
    assert set(good) <= set(FIELD_TYPES[record_type])
    result = validate_payload(record_type, {**good, "legacyField": "kept  intact"})
    assert result.model_dump(exclude_unset=True) == {**good, "legacyField": "kept  intact"}
    with pytest.raises(ValidationError):
        validate_payload(record_type, {**good, **bad})


def test_registry_only_aliases_have_no_verified_browser_payload_keys():
    # Field records are stored as the browser sends them, without typed fields.
    assert set(FIELD_TYPES) == set(PAYLOAD_SCHEMAS) - {"commissioning", "post_commissioning"} - FIELD_RECORD_TYPES


def test_every_canonical_family_has_distinct_typed_schema():
    assert frozenset(PAYLOAD_SCHEMAS) == RECORD_TYPES
    assert frozenset(LOCAL_RECORD_TYPES.values()) == RECORD_TYPES
    assert len(set(PAYLOAD_SCHEMAS.values())) == len(RECORD_TYPES)
    for record_type in RECORD_TYPES:
        assert validate_payload(record_type, {"notes": "two  spaces"}).model_dump(exclude_unset=True) == {"notes": "two  spaces"}


def test_transport_and_business_payload_are_separate():
    envelope = RecordEnvelope(record_type="incident", project_id="p1",
                              payload={"title": "Site  incident", "description": "literal <b>tag</b>"})
    assert envelope.payload["title"] == "Site  incident"
    assert "project_id" not in validate_payload("incident", envelope.payload).model_dump()
    with pytest.raises(ValidationError):
        RecordEnvelope(record_type="incident", payload={}, tenant_id="foreign")
    with pytest.raises(ValidationError):
        RecordEnvelope(record_type="unknown", payload={})


def test_documented_field_rules_and_finite_numbers():
    for record_type, payload in [
        ("incident", {"title": " "}),
        ("defect", {"description": "x" * 2001}),
        ("vacuumLogs", {"vacuumLeakRate": -1}),
        ("vacuumLogs", {"vacuumLeakRate": float("nan")}),
        ("test", {"rows": [{"reading": float("inf")}]})
    ]:
        with pytest.raises(ValidationError):
            validate_payload(record_type, payload)
    assert validate_payload("vacuumLogs", {"vacuumLeakRate": 0}).vacuumLeakRate == 0


def test_sync_envelope_checks_operation_and_nested_business_data():
    base = {"operation_id": "op1", "device_id": "device1", "entity_type": "incident",
            "entity_id": "id1", "kind": "create"}
    assert SyncEnvelope(**base, data={"record": {"title": "Valid  title"}}).data["record"]["title"] == "Valid  title"
    with pytest.raises(ValidationError):
        SyncEnvelope(**base, data={"record": {"title": " "}})
    with pytest.raises(ValidationError):
        SyncEnvelope(**{**base, "entity_type": "unknown"})
    with pytest.raises(ValidationError):
        SyncEnvelope(**{**base, "kind": "purge"})
    assert SyncEnvelope(**{**base, "kind": "delete"}, data={}).kind == "delete"

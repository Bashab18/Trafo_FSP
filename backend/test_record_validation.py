from app.record_validation import validate_record


def check(payload, status="DRAFT", record_type="test", creating=False, creator_id="other"):
    return validate_record(record_type, payload, status, creating=creating,
                           creator_id=creator_id, actor_id="actor")


def test_numeric_boundaries():
    assert check({"humidity": 100, "powerFactor": 1}) == {}
    assert set(check({"humidity": 101, "powerFactor": "NaN"})) == {"humidity", "powerFactor"}
    assert "slope1Pct" in check({"slope1Pct": 101})


def test_release_requires_draft_and_distinct_actor():
    assert "status" in check({}, "APPROVED", creating=True)
    assert "status" in check({}, "APPROVED", creator_id="actor")
    assert check({}, "APPROVED") == {}


def test_permit_hazards():
    assert "hazards" in check({}, "ISSUED", "permit_to_work")

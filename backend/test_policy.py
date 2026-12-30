from app.policy import has_role, requires_release_gate


def test_extra_role_grants_non_admin_permission():
    assert has_role("VIEWER", ["PROJECT_MANAGER"], {"ADMIN", "PROJECT_MANAGER"})
    assert not has_role("VIEWER", [], {"ADMIN"})


def test_release_statuses_are_case_insensitive():
    assert requires_release_gate("approved")
    assert not requires_release_gate("draft")

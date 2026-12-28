# Phase 1 validation exceptions

This register prevents legacy or implementation-specific rules from silently
overriding the normalized specification.

| Exception ID | Area | Current behavior | Specification reference | Decision | Owner | Status |
|---|---|---|---|---|---|---|
| EX-001 | `backend/app/record_validation.py` | Legacy record-level numeric bounds and protection settings remain in the existing workflow validator. | `validation_catalogue.json`, Rule IDs including `TMS`, `HUMIDITY`, `PF`, and field rows using those rules. | Treat the catalogue as authoritative. Migrate field-level payload validation before enabling a conflicting rule in a new workflow. | validation-platform | documented migration exception |
| EX-002 | Existing frontend views | View-local `Validate.check` rules are not yet proven to cover every normalized field row. | `coverage_report.csv` | Do not extend a view-local rule without a Rule ID; migrate in the next implementation phase. | frontend-platform | documented migration exception |

These are temporary migration records, not permission to ship a contradiction.

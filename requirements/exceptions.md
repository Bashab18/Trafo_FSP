# Phase 1 validation exceptions

This register prevents legacy or implementation-specific rules from silently
overriding the normalized specification.

| Exception ID | Area | Current behavior | Specification reference | Decision | Owner | Status |
|---|---|---|---|---|---|---|
| EX-001 | `backend/app/record_validation.py` | Legacy record-level numeric bounds and protection settings remain in the existing workflow validator. | `validation_catalogue.json`, Rule IDs including `TMS`, `HUMIDITY`, `PF`, and field rows using those rules. | Treat the catalogue as authoritative. Migrate field-level payload validation before enabling a conflicting rule in a new workflow. | validation-platform | documented migration exception |
| EX-002 | Existing frontend views | View-local `Validate.check` rules are not yet proven to cover every normalized field row. | `coverage_report.csv` | Do not extend a view-local rule without a Rule ID; migrate in the next implementation phase. | frontend-platform | documented migration exception |
| EX-003 | Phase 3 record payload schemas | Verified browser payload keys are typed for 19 of 21 registered families (55 keys). The `commissioning` and `post_commissioning` aliases have no verified browser writes; unknown keys remain preserved. | `validation_catalogue.json`, `requirements_matrix.csv`, `sources/coverage-workbook.xlsx` | Do not infer payload keys from display labels or reject historical data without a verified mapping. Add field bindings and tests as mappings are confirmed. | backend-platform | open coverage exception |
| EX-004 | Legacy update and delete requests | `base_version` remains optional for existing sync clients and direct project/transformer PATCH calls; conflicts are enforced when a version is supplied. | Phase 3 version-conflict gate; existing browser queue contract | Migrate every client write to `serverVersion`, then require a base version for updates and deletes. | sync-platform | open compatibility exception |

These are temporary migration records, not permission to ship a contradiction.

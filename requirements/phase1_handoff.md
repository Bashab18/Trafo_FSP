# Transformer FSP Phase 1 handoff

## Outcome

Phase 1 now has a source-indexed, normalized requirements matrix with 1,185
field requirements and a canonical catalogue with 170 reusable Rule IDs. The
catalogue is consumed by frontend and backend adapters, contract tests, and the
coverage report. The source files are committed under `requirements/sources/`
with a SHA-256 manifest.

## Behavior locked by the specification

- Impossible or malformed values are blocked.
- Abnormal but credible engineering readings are saved with a visible warning.
- Derived values and results are read-only and recalculated by the system.
- Required selectors and checklist evidence begin blank or Pending; nothing
  safety-critical is silently defaulted to a passing value.
- Server/API/import validation is authoritative and must share the catalogue.
- Text preserves internal spaces, trims ends only, escapes output everywhere,
  and never silently truncates.
- Approval requires an authorized actor different from the creator/reviewer,
  and transitions are audit-logged.
- Exports honor filters and protect against spreadsheet formula injection.
- Future actuals cannot affect Latest, Current, or KPI values.

## Traceability and source roles

The workbook is the field/rule authority (`Validation spec!A1:O1186` and
`Rule catalogue!A1:I171`). PDF pages 1–5 and the Word specification provide the
global validation model and assumptions. The gap register (`Gap register!A1:J116`
and `Roadmap!A1:C5`) is the capability and priority register. Typical numeric
limits remain provisional until confirmed by project/nameplate/manufacturer or
contract evidence.

## Implementation gate

No later implementation may add a validation rule unless it references a
catalogue Rule ID or an exception in `exceptions.md`. A rule that conflicts
with the catalogue must not be shipped silently. The generated contract checks
fail if a field references a missing Rule ID or if the catalogue row counts
change unexpectedly.

## Verification

Passed locally:

- Normalization produced 1,185 matrix rows and 170 rules.
- Source manifest contains all four supplied artifacts.
- Frontend catalogue contract test validates every field Rule ID.
- Backend catalogue contract test validates every field Rule ID and portable
  examples/boundaries.

Still intentionally open for the next implementation phase:

- Existing view-local validators and API record payloads are not yet fully
  migrated to every field row.
- Cross-field, role, approval, and engineering acceptance rules need record
  context and remain in workflow adapters until their fields are wired.
- The current QA `Current Result` column is preserved as source evidence; it is
  not treated as implementation coverage.

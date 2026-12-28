# ADR-0001: Deepen cross-cutting modules around real seams

## Status

Accepted

## Context

Recent changes repeatedly touched synchronization, server hydration, roles,
validation, and deployment. Their decisions are spread across browser views,
registries, and the backend entry module. This creates shallow interfaces and
low locality for changes that cross the browser/backend seam.

## Decision

Prefer deep modules around real seams: synchronization contracts, persistence,
role policy, record validation, and request routing. Keep HTTP and UI rendering
as adapters. A new abstraction must pass the deletion test: deleting it should
concentrate complexity rather than merely move it.

## Consequences

Focused tests become the interface test surface. New record types and roles
should be added to one authoritative policy/contract location per runtime, with
consistency checks where browser and backend contracts meet. Broad rewrites of
feature views are lower priority than improving locality in these modules.

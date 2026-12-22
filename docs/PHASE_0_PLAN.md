# Phase 0 — Application plan

## Purpose and scope

Transformer FSP is a field commissioning and service system for power-transformer OEMs. It keeps project, transformer, inspection, test, safety, defect, evidence, audit, and handover records connected to one transformer lifecycle.

The browser application remains usable offline through IndexedDB. The FastAPI service is the shared system of record when connected: PostgreSQL stores tenant-scoped records, audit history, sync changes, sessions, and attachment metadata; private attachment storage holds uploaded evidence.

## Users and roles

| Role | Primary responsibility | Backend scope |
|---|---|---|
| ADMIN | Tenant administration and privileged operations | Full access within the tenant |
| PROJECT_MANAGER | Project and transformer coordination | Create/update projects and transformers; read tenant records |
| SERVICE_MANAGER | Service oversight and audit review | Read tenant data and audit events |
| PLANT_HEAD | Plant-level review and audit | Read tenant data and audit events |
| ENGINEER | Field commissioning work | Read tenant data; write through approved record/sync routes |
| QA | Quality review and evidence checks | Read tenant data; write approved records |
| SAFETY | Permit and safety records | Read tenant data; write approved records |
| CUSTOMER | Customer-facing review | Read-only assigned scope in the frontend |
| VIEWER | Read-only operational visibility | Read-only tenant scope |

The API currently enforces the roles implemented in its route dependencies. Any frontend-only role or lifecycle restriction must be added to the API before production use.

## Data and integrations

- Identity: users, memberships, roles, sessions, CSRF tokens, MFA secrets, reset and verification tokens.
- Operational data: tenants, projects, transformers, commissioning records, change log, audit events, sync idempotency records.
- Evidence: attachment metadata and private filesystem/object-storage keys; file contents are never public by default.
- External dependencies: PostgreSQL, SMTP-compatible email delivery in deployed environments, and browser IndexedDB/local storage for offline operation.
- No payment data is required by the application.

## Environments and ownership

| Environment | Data policy | Database | Deployment owner | Backup/incident owner |
|---|---|---|---|---|
| Local | Synthetic developer data only | Local PostgreSQL | Developer | Developer |
| Development | Synthetic or explicitly anonymized data | Isolated development PostgreSQL | Engineering | Engineering |
| Staging | Sanitized test data only | Isolated staging PostgreSQL | Engineering/QA | Engineering |
| Production | Customer data | Private production PostgreSQL | Operations | Operations |

Production credentials, SMTP credentials, database URLs, and signing secrets belong in protected deployment variables or a secret manager. They must not be copied into this repository or reused in lower environments.

## Architecture and data flow

```mermaid
flowchart LR
    Browser[Browser PWA\nIndexedDB + offline outbox]
    Proxy[HTTPS reverse proxy/CDN]
    API[FastAPI API\nversioned /api/v1]
    DB[(Private PostgreSQL)]
    Files[(Private attachment storage)]
    Mail[SMTP provider]
    Browser -->|HTTPS + CSRF| Proxy --> API
    API --> DB
    API --> Files
    API --> Mail
    Browser -->|offline writes| Browser
```

```mermaid
sequenceDiagram
    participant U as User browser
    participant A as API
    participant D as PostgreSQL
    U->>A: Login credentials (+ optional MFA)
    A->>D: Verify user, membership, session
    A-->>U: HttpOnly session cookie + CSRF token
    U->>A: Scoped read/write request
    A->>D: Validate session, role, tenant, payload
    D-->>A: Authorized result
    A-->>U: Safe response + request ID on errors
```

## Initial risk register

| ID | Severity | Risk | Current control | Remaining action |
|---|---|---|---|---|
| R-01 | Critical | Cross-tenant data access | Tenant predicates and IDOR smoke tests | Expand role-by-role authorization matrix tests |
| R-02 | High | Credential abuse | Argon2, MFA, login lockout, reset throttling | Add distributed rate limiting for multi-instance deployment |
| R-03 | High | Evidence upload abuse | MIME/size/hash checks, private keys, owner validation | Add malware scanning at deployment boundary |
| R-04 | High | Database loss or operator overreach | Migrations and tenant-scoped ORM access | Add least-privilege runtime role and backup/restore runbook |
| R-05 | High | Secret exposure | `.gitignore`, CI secret scan, safe error responses | Configure deployment secret manager and rotation |
| R-06 | Medium | Offline conflict or stale writes | Version checks, idempotent sync, change log | Add conflict-resolution UX and concurrency tests |
| R-07 | Medium | Browser XSS in legacy views | CSP and static checks | Complete escaped rendering migration and CSP nonce rollout |
| R-08 | Low | Availability during dependency outage | Health/readiness endpoints and offline PWA | Add monitoring, alerting, and recovery objectives |

## Access review baseline

Public endpoints are limited to liveness, readiness, and login/reset initiation. Authenticated routes require a server session; mutating cookie-based routes require the CSRF token; role-protected routes enforce the role on the backend. Project, transformer, record, audit, sync, and attachment queries must always include tenant scope. This baseline is verified by the smoke suite and is expanded in later phase-specific tests.


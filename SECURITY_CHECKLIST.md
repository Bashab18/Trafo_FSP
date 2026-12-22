# Security and delivery checklist

This file maps the application plan to verifiable repository checks. CI verifies
the application and source-controlled configuration. Infrastructure controls that
require a deployed host, DNS, certificate, firewall, WAF, or secret manager are
explicitly marked as deployment-owned and are not claimed as passing locally.

## Implemented and CI-tested

- Versioned FastAPI routes with Pydantic request validation and tenant scoping.
- Argon2 password hashes, expiring/revocable HttpOnly sessions, CSRF checks, and
  role checks on write endpoints.
- Request size limits, security response headers, login backoff, pagination,
  attachment size/type/hash validation, audit events, idempotent sync, and
  optimistic version conflicts.
- Migration smoke test, API integration smoke test, JavaScript syntax checks,
  frontend asset/secret/accessibility checks, and repository secret scan.
- `.env.example` contains placeholders only; real `.env` files are ignored.

## Deployment-owned before production

- HTTPS certificate issuance/renewal, HTTP-to-HTTPS redirect, HSTS validation.
- CDN/WAF, public port scan, firewall default-deny rules, private database
  networking, non-root process/container verification, and OS/image patching.
- Managed secret storage, production backup/restore drills, retention policy,
  malware scanning for uploaded files, email delivery for password reset and
  verification, MFA provider, and incident/backup ownership assignments.

These items require the target hosting account and should be completed in the
staging deployment gate before production promotion.

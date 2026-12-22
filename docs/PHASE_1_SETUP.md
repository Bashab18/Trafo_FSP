# Phase 1 — Repository and development setup

## Supported local setup

The repository has two independently documented toolchains:

1. Backend: Python 3.11+, a virtual environment, PostgreSQL, and the dependencies in `backend/pyproject.toml`.
2. Frontend: a static PWA served by any local HTTP server; the only Node toolchain dependency is under `scripts/` for document-generation utilities.

```powershell
git clone https://github.com/nabhya8013/Trafo_FSP.git
Set-Location Trafo_FSP

Set-Location backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
python -m pip install -e ".[test]"
Copy-Item .env.example .env
alembic upgrade head
python smoke_test.py
Set-Location ..

node frontend_ci_test.mjs
```

The backend `.env.example` contains placeholders only. Local secrets belong in
`backend/.env`, which is ignored. Production secrets must be supplied through
protected deployment variables or a secret manager.

## Quality gates

- `python -m compileall -q backend/app` catches Python syntax/import compilation errors.
- `ruff check backend/app backend/smoke_test.py --select E9,F` catches Python syntax and undefined-name errors.
- `node --check` runs against every tracked frontend JavaScript file in CI.
- `node frontend_ci_test.mjs` checks frontend assets, accessibility markers, and source secrets.
- `python -m pip check` verifies installed Python dependency consistency.
- `git diff --check` rejects whitespace errors.
- `.pre-commit-config.yaml` provides the same focused Ruff check before commits.

Run the backend smoke test twice when changing persistence code: once with its
default temporary SQLite database and once with `SMOKE_DATABASE_URL` pointed at
the local PostgreSQL database.

## Dependency audit status

Python dependencies are checked for consistency in CI and the backend lock
surface is constrained by `pyproject.toml`. `npm audit --audit-level=high` on
the document-generation utility currently reports two high-severity transitive
`image-size` advisories inherited by `pptxgenjs@4.0.1`; npm reports no
non-breaking fixed version. That utility is not part of the deployed PWA or API.
The finding is recorded here so it is visible rather than silently ignored; it
must be resolved or formally accepted before using the document-generation
toolchain in a production build.

## Workflow

- `main` is the protected integration branch.
- Each change is isolated in a focused commit and must pass `.github/workflows/ci.yml` before it is considered complete.
- Feature work should use a `codex/` or other short-lived feature branch and be merged through review when branch protection is enabled.


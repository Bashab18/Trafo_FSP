# Transformer FSP backend

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item .env.example .env
python -m app.seed
uvicorn app.main:app --reload --port 8001
```

OpenAPI is at `http://127.0.0.1:8001/docs`. Login returns a CSRF token; send it as `X-CSRF-Token` on mutating requests.

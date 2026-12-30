# Tech

Backend: Python 3.12, FastAPI, Pydantic v2, SQLModel on SQLite, PyMuPDF, pdfplumber, rapidfuzz.
Frontend: React, Vite, TypeScript, Tailwind, shadcn/ui, react-pdf.
Live updates: Server-Sent Events at `/api/runs/{id}/events`.
LLM: provider-agnostic `LLMClient` with a `ReplayClient` cache keyed by (prompt hash, file hash).
Test data: reportlab and Pillow, with ground-truth JSON per PDF.

## Commands (create these as the project grows)
- Backend dev: `cd backend && uvicorn app.main:app --reload`
- Frontend dev: `cd frontend && npm run dev`
- Tests: `cd backend && pytest -q`
- Generate data: `python tools/generate_invoices.py`
- Eval: `python tools/run_eval.py`
- Reset demo state: `python tools/reset_demo.py`
- Everything: `docker compose up --build` (one container, UI and API on :8080)

## Env
`LLM_PROVIDER`, `LLM_MODEL`, `LLM_API_KEY`, `LLM_BASE_URL`, `LLM_MODE=live|replay`. Keep secrets in `.env`, which is gitignored.

## Conventions on structure
One pipeline stage per module in `backend/app/pipeline/`. One rule per module in `backend/app/rules/`. Policy in `backend/config/*.yaml`.

## Built since Day 1 (actual state)
- LLM: OpenRouter via `app/llm/openai_adapter.py`, offline `fake.py`, cache inside `client.py`. See docs/SETUP.md.
- Evidence boxes: PyMuPDF `search_for`. Page images: `/api/runs/{id}/page/{n}.png`.
- Rule tolerances edited in the UI are stored in `backend/config/overrides.yaml`.
- Eval: `python tools/run_eval.py [--real|--fake] [--write]`. Browser test: `cd frontend && npx playwright test`.
- Deployment: one root `Dockerfile` builds the UI and serves it from FastAPI on `$PORT`. State lives in `/app/var` and is seeded on first start. Hosted default is `LLM_MODE=replay`. `ACCESS_PASSPHRASE` (optional) guards live-model use, demo reset and rule edits. See docs/DEPLOY.md.
- Eval and tools write to a throwaway database, never the app's.

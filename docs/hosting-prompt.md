# Hosting prompt (code changes)

Run: `cd ~/invoice-iq && kiro-cli chat --agent backend-engineer`, then paste everything below the line.

---

Task: make InvoiceIQ deployable as a single container on a Docker web host (Render first, Fly.io compatible). Read `plan.md`, `AGENTS.md`, `docs/SETUP.md`, `docker-compose.yml`, both Dockerfiles, `frontend/nginx.conf`, `.gitignore` and `.env.example` first. Do not change pipeline, rules or UI behaviour. Existing tests and the 8 demo scenarios must keep passing. Work autonomously and commit at the end.

## Required changes
1. **Single image.** Add a root `Dockerfile` with a multi-stage build: build the frontend (node), then copy `dist/` into the Python image. Keep `docker compose up --build` working and opening the UI on http://localhost:8080 (one service is fine).
2. **Serve the UI from FastAPI.** Mount the built files, with an `index.html` fallback for client-side routes, and keep every `/api/*` route working. SSE must stay unbuffered (set `Cache-Control: no-cache` and `X-Accel-Buffering: no`).
3. **Port.** Listen on `$PORT` (default 8000 locally; compose maps it to 8080).
4. **Self-seeding on a fresh disk.** On startup, if the database or seed state is missing, create it from `data/seed/*.csv` and the prior invoices, so a restart on an ephemeral filesystem gives a working app. Make `POST /api/demo/reset` and `tools/reset_demo.py` restore the identical state. Add a test for starting from an empty data directory.
5. **Sample library works in the container.** Confirm the sample PDFs (`data/invoices`) and ground truth are in the image and the Process page runs them with one click. Fix `.gitignore` or add a `.dockerignore` so nothing needed is excluded and `.venv`, `node_modules`, `.git`, caches, test screenshots and `.env` are excluded.
6. **Response cache in the image.** The committed replay cache must cover all demo scenarios and be read in `LLM_MODE=replay` with no API key and no network. Test it: run H1, H2, E1 B and C, E2, E3, E4, E5 with `LLM_MODE=replay` and the key unset, and assert the expected decisions.
7. **Hosted-mode settings (all via env, safe defaults).**
   - `LLM_MODE=replay` as the hosted default.
   - `UPLOAD_MAX_MB` (default 10) and a PDF type check on uploads.
   - Optional `ACCESS_PASSPHRASE`: when set, live-model use and demo reset require it (header, plus a small prompt in the UI). When unset, uploading a file that is not in the cache returns a clear message ("not in the demo cache; live mode is disabled on this host"), not a stack trace.
   - `STAGE_PACE_MS` stays configurable.
   - `/api/health` reports mode, config version and hosted/replay status, and the existing Demo mode strip shows them.
8. **Host config.** Add `render.yaml` (Docker web service, health check `/api/health`, secrets as `sync: false`, `LLM_MODE=replay`) and a `fly.toml` equivalent. Add `docs/DEPLOY.md` with exact click-by-click steps for Render, the env vars to set, how to wake a sleeping instance, and how to verify.
9. **Docs.** Update `README.md` (hosted URL placeholder, run-locally section, fix stale status text) and the status section of `docs/project-overview.md`. Add a `docs/progress.md` entry.

## Verification (report results, do not just claim)
- Build the root image. Run it with only `PORT=9000` and no `.env`. `curl /api/health`, fetch `/` and a deep link such as `/runs`, then run all 8 scenarios through the API and confirm the decisions.
- Confirm SSE events arrive incrementally (`curl -N` with timestamps).
- Start with an empty data directory and confirm it seeds itself and the dashboard works.
- `pytest -q` passes. Playwright smoke passes if it can run here.
- `git check-ignore .env` succeeds and no secret is in the image or the repo.

## Out of scope
New features, an auth system beyond the optional passphrase, a database change, paid services.

## Finish
Commit with a clear message. Print: files changed, test and curl results, the exact steps I must do by hand on Render (account, connect repo, env vars), and any risks you found.

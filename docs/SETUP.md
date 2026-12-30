# Setup

## Run it (no key needed)

```bash
cp .env.example .env
docker compose up --build
```

Open http://localhost:8080. One container serves the UI and the API (the API docs are at http://localhost:8080/docs).

The container runs in replay mode by default. With no key, the app answers the 33 sample invoices from the response cache in `data/replay_cache/`. The header badge says "No API key: cached answers". Uploading a PDF that is not a sample needs a key, because nothing is cached for it.

## Use the real model (OpenRouter)

1. Create a key at https://openrouter.ai/keys. The default models are free, so no credit is needed.
2. Put it in `.env`: `LLM_API_KEY=sk-or-...` (never commit `.env`; it is gitignored).
3. Check the connection:

```bash
python tools/check_llm.py        # needs: pip install -r backend/requirements.txt
```

It prints the settings with the key masked, then makes one text call and one image call. Exit code 0 means ready.

4. Restart: `docker compose up --build`. The badge turns green: "Live model: particle-ai/particle-1:free".

Default models, picked from OpenRouter's public model list (they both read images):

| Use | Model | Variable |
|---|---|---|
| Text invoices, explanations | `particle-ai/particle-1:free` | `LLM_MODEL` |
| Scanned invoices (vision) | `particle-ai/particle-1:free` | `LLM_VISION_MODEL` |
| Tried next if a model errors or is rate-limited | `nvidia/nemotron-3.5-super-vl:free`, `prime-intellect/intellect-4:free` | `LLM_FALLBACK_MODELS` |

Free models change and get rate-limited upstream (HTTP 429, shared by all users). Measured on 2026-12-28: extraction takes 34 to 115 s per invoice on free models, and the free tier allows about 50 requests a day, so the full 33-invoice eval does not fit in one day. Adding a few dollars of credit to the OpenRouter account lifts the daily limit, and a paid fast model brings a run down to seconds. If one disappears, pick another from https://openrouter.ai/models?max_price=0 and change the variable. Scans (E2 and others) are the most likely to need a stronger vision model.

## Hosting

See [DEPLOY.md](DEPLOY.md) for Render and Fly.io. `ACCESS_PASSPHRASE` is optional locally. When set, the live model, demo reset and rule edits need it (Unlock button in the header).

## Modes

| `LLM_MODE` | Behaviour |
|---|---|
| `live` (default) | Calls the model when a key is set and refreshes the cache. If the call fails, or there is no key, it serves the cached answer if one exists. |
| `replay` | Cached answers only, even with a key. Use for a demo that must not depend on the network. |

`LLM_CACHE_FALLBACK=0` turns off the "serve the cache when a live call fails" behaviour, so failures show up as errors. `tools/run_eval.py --real` does this for you.

`LLM_PROVIDER=fake` uses an offline stand-in. It is not a model: it returns the ground-truth fields of the generated samples and fails on any other file.

The cache key is the hash of the task, prompts, page images and file hash. After you change a prompt, re-record: `python tools/record_replay.py` (real model if a key is set) or `python tools/record_replay.py --fake`. Cache entries record which provider and model produced them.

## Measure the real model

```bash
python tools/run_eval.py --real --write
```

This runs all 33 invoices through the real model with no cache fallback and writes `docs/eval-report.md`. Do this before recording the video and quote the real numbers, including misses.

## Demo day

```bash
python tools/reset_demo.py         # or press Alt+R in the UI
```

Order: H1, E1 invoice B then C, E2, E3, E4, E5, Dashboard, Rules. For a network-proof demo set `LLM_MODE=replay`, after recording the cache with the model you will show.

`STAGE_PACE_MS` (default 350) pauses before each stage so the live view is watchable when answers come from the cache. It is not counted in the processing time on screen. Set it to 0 for full speed.

## Develop

```bash
python -m venv backend/.venv && backend/.venv/bin/pip install -r backend/requirements-dev.txt
cd backend && .venv/bin/pytest -q                 # 70+ tests, includes golden tests for all 33 invoices
python tools/generate_seed.py                     # seed CSVs (deterministic)
python tools/generate_invoices.py                 # PDFs + ground truth (deterministic)
cd backend && DATABASE_URL=sqlite:///../var/dev.db uvicorn app.main:app --reload   # API on :8000
cd frontend && npm install && npm run dev         # UI on :5173, proxies /api to :8000
cd frontend && npx playwright test                # browser smoke test against http://localhost:8080
```

The container runs as uid 1000. The compose file mounts `data/replay_cache` so answers recorded from a live model persist. If your host user has a different uid, `chown` that folder or change the `useradd -u` line in the `Dockerfile`.

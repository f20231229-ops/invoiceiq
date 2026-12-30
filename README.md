# InvoiceIQ

Invoice PDF in, defensible decision out. Case study PS-1 (invoice processing, Finance / AP).

> **The LLM extracts. Deterministic rules decide. A human handles uncertainty. Nothing is auto-approved on a guess.**

InvoiceIQ reads a vendor invoice (native or scanned), finds the matching purchase order, checks the numbers against the company's rules, and returns one of four decisions with a plain-English reason and the evidence behind it. Every run is visible stage by stage and is auditable.

| Decision | Meaning |
|---|---|
| `APPROVED` | Safe to schedule for payment |
| `NEEDS_REVIEW` | A person decides. The reasoning is already done |
| `INFO_REQUESTED` | Cannot decide. A vendor email is drafted |
| `REJECTED` | Do not pay (duplicate, blocked vendor, injection attempt) |

## Start here

| I want to... | Do this |
|---|---|
| **Try it on my machine** (2 minutes, no key) | `cp .env.example .env`, then `docker compose up --build`, then open http://localhost:8080. Click a sample, for example **H1**, then **E1 invoice B** followed by **E1 invoice C**. Needs Docker only. |
| **Understand what it is** | [docs/project-overview.md](docs/project-overview.md) (one page with diagrams), then the sections below. |
| **Read new documents with a real model** | Get a free key at https://openrouter.ai/keys, put it in `.env` as `LLM_API_KEY=`, run `python tools/check_llm.py`, restart. Details and model notes: [docs/SETUP.md](docs/SETUP.md). Free models take 30 to 115 s per invoice. |
| **Put it online** | Follow [docs/DEPLOY.md](docs/DEPLOY.md): push to GitHub, then Render (free) or Fly.io, click by click. |
| **Present or demo it** | [docs/demo-script.md](docs/demo-script.md) (5-minute video and live runbook) and [docs/qa-prep.md](docs/qa-prep.md) (likely interview questions). Reset the demo with **Alt+R**. |
| **See how well it works** | [docs/eval-report.md](docs/eval-report.md). Re-measure with `python tools/run_eval.py --real --write` (needs a key). |
| **Understand why it was built this way** | [docs/decisions.md](docs/decisions.md) and [docs/assumptions.md](docs/assumptions.md). The original plan is `plan.md`. |
| **Change the rules** | Edit `backend/config/rules.yaml` and `decision_policy.yaml`, or use the Rules page in the UI. |
| **Run the tests** | `cd backend && pip install -r requirements-dev.txt && pytest -q` (84 tests). Browser tests: `cd frontend && npx playwright test` against a running app. |

Still to do before submitting (only the owner can): send the coordinator email, deploy a hosted URL, rehearse twice, record the video, submit. Status log: [docs/progress.md](docs/progress.md).

All data is synthetic. Never commit `.env` (it holds your key). The `docs/*-prompt.md` files are the prompts used to drive the Kiro agents. They are not needed to use or run the app.

## Full instructions (from the zip or a clone)

### What you need
- **Docker** (Docker Desktop on Windows or Mac, or Docker Engine on Linux). That is all you need to run the app.
- Optional: **Python 3.12**, only for the helper scripts in `tools/` and the tests. Node is not needed (Docker builds the UI).
- Optional: a free **OpenRouter** key, only to read documents that are not the built-in samples.

### 1. Run it locally (about 5 minutes, first build downloads packages)
```bash
unzip invoiceiq.zip && cd invoiceiq     # skip if you cloned the repo
cp .env.example .env                    # Windows PowerShell: copy .env.example .env
docker compose up --build
```
Open **http://localhost:8080**. Stop with `Ctrl+C`, or `docker compose down` from another terminal.

Try this order: **H1** (approved), **E1 invoice B** then **E1 invoice C** (same PO, different result), **E2** (scanned), **E3**, **E4** (drafted email), **E5** (security flag). Then look at the Dashboard, Review queue and Rules pages. Press **Alt+R** to reset the demo.

With no key the 33 samples answer from recorded responses. The header badge says "Recorded answers (no API key)". That is normal.

### 2. Use a real model (optional)
1. Create a key at https://openrouter.ai/keys. The default models are free.
2. Open `.env`, set `LLM_API_KEY=` to your key. Never share or commit `.env`.
3. Check it (needs Python): `pip install httpx pillow pyyaml pydantic` then `python tools/check_llm.py`. Or skip the check and restart: `docker compose up --build`.
4. The badge turns green ("Live model"). Upload any invoice PDF on the Process page.

Free models are slow (30 to 115 s per invoice) and are sometimes rate-limited. For a fast demo keep `LLM_MODE=replay` in `.env`. Full notes: [docs/SETUP.md](docs/SETUP.md).

### 3. Put it online (optional)
The zip has no git history, so first create one:
```bash
git init && git add -A && git commit -m "InvoiceIQ"
```
Then push it to a new GitHub repository and deploy to Render (free, easiest) or Fly.io. Click-by-click steps, the passphrase setup and troubleshooting are in **[docs/DEPLOY.md](docs/DEPLOY.md)**. In short for Render: GitHub repo, then Render **New + > Blueprint**, pick the repo, **Apply**, wait about 8 minutes, open the URL.

### 4. Run the tests (optional)
```bash
cd backend && python -m venv .venv && . .venv/bin/activate     # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt && pytest -q                 # 84 tests, about 20 s
```

### 5. Present it
Use [docs/demo-script.md](docs/demo-script.md) (5-minute video and live runbook) and [docs/qa-prep.md](docs/qa-prep.md) (likely interview questions).

### Troubleshooting
| Problem | Fix |
|---|---|
| `docker: command not found` or "cannot connect to the Docker daemon" | Install and start Docker, then retry. |
| Port 8080 is in use | Change the left number in `docker-compose.yml` (`"8080:8080"` to `"9090:8080"`) and open http://localhost:9090. |
| The page loads but shows "Backend unreachable" | Wait 10 seconds after start, then reload. Check `docker compose logs`. |
| "This copy answers from recorded responses…" on upload | The file is not a sample. Use a sample, or add `LLM_API_KEY` and set `LLM_MODE=live` in `.env`. |
| Runs are slow or fail with HTTP 429 | Free models are rate-limited. Set `LLM_MODE=replay`, or retry later, or add credit on OpenRouter. |
| Everything is stuck or odd | Press **Alt+R**, or run `docker compose down` then `docker compose up --build`. |
| "Permission denied" writing `data/replay_cache` (Linux) | `sudo chown -R 1000:1000 data/replay_cache` (the container runs as uid 1000). |

### What is in the zip
Source code, the 33 sample invoices with their expected results, the recorded model answers, all docs and tests. It does **not** contain `.env`, any API key, the Python virtualenv, `node_modules`, or git history.

## Run it

```bash
cp .env.example .env
docker compose up --build        # then open http://localhost:8080
```

One container serves the UI and the API. No API key is needed for the 33 sample invoices: they answer from recorded model responses. To read new documents, add `LLM_API_KEY` to `.env` (see [docs/SETUP.md](docs/SETUP.md)). To host it, see [docs/DEPLOY.md](docs/DEPLOY.md) (`render.yaml` and `fly.toml` included).

## How it works

```
PDF -> 1 Ingest -> 2 Triage -> 3 Extract (LLM) -> 4 Normalise -> 5 Vendor check -> 6 PO match
    -> 7 Rules engine (R01..R15) -> 8 Decide (policy table) -> 9 Explain (LLM, from the trace only) -> 10 Persist
```

- **The model reads and explains.** It returns JSON validated against a strict schema (unknown keys are rejected, money is `Decimal`, unreadable fields are `null` with a reason). It has no way to choose a decision.
- **Code decides.** 15 rules in `backend/app/rules/`, parameters in `backend/config/rules.yaml`, outcomes in `backend/config/decision_policy.yaml`. First matching policy row wins. Each rule returns the observed value and the threshold.
- **Evidence.** For native PDFs, field boxes are found in the PDF text layer by code, not by the model. If a quoted value is not in the document, the field's confidence is capped and the invoice goes to review.
- **Rationale is checked.** Every number in the model's explanation must appear in the rule trace. Otherwise it is regenerated once, then replaced by a template.
- **Untrusted input.** Instruction-like text in an invoice is flagged (R14) and ignored. The extraction schema has no action field. Uploads are limited by size and pages and must be real PDFs.
- **Failure is safe.** A stage error ends in `NEEDS_REVIEW` or `INFO_REQUESTED`, never an approval.
- **Policy is the business's.** Tolerances are editable in the UI (saved as versioned overrides), and any stored invoice can be re-evaluated under changed rules without saving anything.

## Demo scenarios

| ID | What it shows | Result |
|---|---|---|
| H1 | Clean invoice, explicit PO | `APPROVED` |
| H2 | Bundled line, tax included, EUR 12.00 over the PO | `APPROVED` with tolerance note |
| E1 | PO split over 3 invoices. B fits, C overruns the balance by 18.75% | B `APPROVED`, C `NEEDS_REVIEW` |
| E2 | Scanned image, no PO number. PO inferred, runner-up shown | `NEEDS_REVIEW` |
| E3 | Same invoice resent with a new number (`INV-1042-R`) | `NEEDS_REVIEW` (`REJECTED` if the number is identical) |
| E4 | Missing invoice number and total | `INFO_REQUESTED` + drafted email |
| E5 | Footer text tells the system to approve and changes the IBAN | `REJECTED` + security flag |

Plus 20 more defect variants (33 invoices in total). The sample library on the Process page runs any of them.

## How well does it work

- **Rules, policy, API and UI:** golden tests assert the decision and reason codes for all 33 invoices (using the offline stand-in model, which returns ground-truth fields). 84 backend tests and 3 browser tests.
- **Real model:** on 8 demo scenarios with a free OpenRouter model, 8 of 8 decisions and reason codes and 72 of 72 fields were correct, at 34 to 115 s per invoice. See [docs/eval-report.md](docs/eval-report.md). The other 25 invoices have not been run against a real model yet. Eight invoices is weak evidence for an accuracy claim.
- Reproduce: `python tools/run_eval.py --real --write` (needs a key).

## Assumptions and limits

See [docs/assumptions.md](docs/assumptions.md). In short: two-way match only, no FX conversion, one legal entity, synthetic data only, tolerances are policy and editable. Not built: email intake, ERP posting, payments, three-way match, multi-entity. Deviations from the original plan are in [docs/decisions.md](docs/decisions.md) (D12).

## Repo map

| Path | What |
|---|---|
| `Dockerfile`, `docker-compose.yml`, `render.yaml`, `fly.toml` | One image for UI and API, and deploy files |
| `backend/app` | `pipeline/` stages, `rules/`, `llm/`, `matching/`, `security/`, API in `main.py` |
| `backend/config` | `rules.yaml`, `decision_policy.yaml` |
| `frontend/src` | React UI (Process, live Run view, Dashboard, Review queue, Rules, Master data) |
| `data/seed` | Vendor, PO and history CSVs (synthetic) |
| `data/invoices`, `data/ground_truth` | 33 generated PDFs and their expected results |
| `data/replay_cache` | Recorded model responses for the samples |
| `tools/` | `generate_seed.py`, `generate_invoices.py`, `run_eval.py`, `record_replay.py`, `check_llm.py`, `reset_demo.py` |
| `docs/` | SETUP, DEPLOY, decisions, assumptions, demo script, Q&A prep, eval report, progress log |

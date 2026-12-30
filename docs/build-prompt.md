# Master build prompt

Run: `cd ~/invoice-iq && kiro-cli chat --agent lead`, then paste everything below the line.

---

You are the lead engineer for InvoiceIQ. Read `plan.md`, `AGENTS.md`, `docs/progress.md`, `docs/decisions.md` and the skills in `.kiro/skills/`. Day 1 and the seed data are done. Build everything else from plan.md sections 3 to 12, working autonomously until the Definition of Done in section 14 is met. Stop and ask me only if you are blocked by something I must do.

## Operating rules
- Work through the plan's milestones in order (data generator, extraction, rules, API with SSE, UI, eval, polish, docs). For each, adopt the matching specialist role: read that agent's prompt in `.kiro/agents/<name>.json`, follow its write scope and skills.
- Do not wait for me between milestones. After each one: run `pytest -q`, run the affected demo scenarios, append a line to `docs/progress.md`, and `git commit` with the scenario IDs.
- Never weaken a test to pass it. Fix the code.
- Use synthetic data only. Never print or commit secrets. `.env` is gitignored.

## LLM setup
- The only external service is OpenRouter (OpenAI-compatible, base URL `https://openrouter.ai/api/v1`). I will add `LLM_API_KEY` to `.env` myself. Do not ask for it and do not create a real key.
- Read `.env` through the config layer. Set `.env.example` defaults for OpenRouter: `LLM_PROVIDER=openai`, `LLM_BASE_URL=https://openrouter.ai/api/v1`, `LLM_MODE=live`.
- Choose the default model by querying the public `https://openrouter.ai/api/v1/models` list: prefer a `:free` model with image input and structured output support for scans, and a free text model as fallback. Put both in `.env.example` as `LLM_MODEL` (text) and `LLM_VISION_MODEL`, and make the client retry on 429 with backoff and fall back to the other model. Do not hard-code model IDs in code.
- Build the `ReplayClient` cache and `tools/record_replay.py`. Commit a cache for all demo scenarios once recorded, so the app works with `LLM_MODE=replay` and no key.
- Until my key exists, develop and test using a deterministic `FakeLLMClient` that returns the ground truth, so every test and the UI work offline. With a key present, run the real extraction path and report field accuracy against ground truth.
- Add `tools/check_llm.py` that sends one tiny text request and one tiny image request and prints OK or the exact error. I will run it right after adding my key.

## Deliverables (all must work with `docker compose up --build`)
1. `tools/generate_invoices.py` and PDFs plus ground truth for H1, H2, E1 to E5 and 30+ eval invoices. Render 3 PDFs to PNG and check them visually.
2. Pipeline stages 1 to 10, rules R01 to R15, decision policy, grounded explanations, vendor email draft.
3. FastAPI: upload, runs list and detail, SSE events, file serving, config get and put, review actions, dashboard, master data, demo reset, health with LLM mode.
4. React UI: Process page with sample library (one click runs H1, H2, E1 to E5), Live Run view, Run Detail, Dashboard, Review Queue, Rules page, Master data. Polished, with loading, empty and error states.
5. `tools/run_eval.py` and `docs/eval-report.md` with real numbers. Golden tests for every scenario. A Playwright smoke test.
6. `tools/reset_demo.py` (under 5 seconds), README with Mermaid architecture, `docs/demo-script.md`, `docs/qa-prep.md`.
7. `docs/SETUP.md`: the exact steps for me, which should be only: copy `.env.example` to `.env`, paste the key, run `python tools/check_llm.py`, run `docker compose up --build`, open http://localhost:8080.

## Scenario expectations (must pass)
H1 APPROVED. H2 APPROVED with tolerance note. E1 invoices A and B APPROVED, C NEEDS_REVIEW (over balance). E2 NEEDS_REVIEW with candidate scores. E3 NEEDS_REVIEW (DUP_FUZZY). E4 INFO_REQUESTED with draft email. E5 REJECTED with injection flag.

## Finish
When done, print: what was built, test and eval results, the scenarios that pass, known gaps, and the exact commands I should run. Then list anything I still need to do by hand.

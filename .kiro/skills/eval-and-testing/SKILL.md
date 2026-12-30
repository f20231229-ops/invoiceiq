---
name: eval-and-testing
description: Golden tests, eval harness and metrics, regression gate, and Playwright smoke test for InvoiceIQ. Use when writing tests, running or reporting evals, or verifying demo scenarios.
---

# Eval and testing

## Layers
1. **Unit:** each rule (pass, fail, boundary), normalisation helpers (dates, money, invoice numbers), fuzzy scoring.
2. **Golden scenario tests:** H1, H2, E1 to E5. Assert decision, reason codes, and key rule-trace values (for example remaining balance 8000.00). Run with `LLM_MODE=replay` for determinism.
3. **API tests:** upload, SSE order and completeness, idempotent re-upload, reset.
4. **E2E:** Playwright smoke: upload H1 from the UI, see all 10 stages complete, decision card shows APPROVED, dashboard lists the run.
5. **Eval harness:** `tools/run_eval.py` over `data/invoices/eval` with ground truth.

## Eval report contents
- Field-level extraction accuracy (per field, native vs scanned).
- Null correctness for missing-field cases.
- Decision accuracy and confusion matrix.
- **Precision of APPROVED** (a wrongly approved invoice is the costly error). Target 100%.
- Median and p95 latency.
- Table of every miss: file, expected, got, suspected cause, owner.
Write it to `docs/eval-report.md` and show a summary table in the Dashboard.

## Rules for QA
- Never loosen an assertion to make a test pass. Report the defect to the owning agent.
- When live and replay results differ, treat it as a prompt or cache problem and investigate.
- Run the eval in live mode at least once before submission and after any prompt change. Then refresh the replay cache.
- Report numbers as measured, including failures.

## Regression gate
Before any "done": `pytest -q` green, golden scenarios green, `run_eval.py` shows no drop in APPROVED precision, Playwright smoke green.

## Demo readiness checks
Reset takes under 5 seconds and restores E1 ledger state. Each scenario completes in under 20 seconds in live mode. No console errors. Replay mode works with the network off.

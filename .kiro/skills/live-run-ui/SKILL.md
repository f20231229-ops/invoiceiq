---
name: live-run-ui
description: SSE event contract, pipeline stage rail, PDF evidence viewer, dashboard and design guidance for the InvoiceIQ frontend and the backend runner that feeds it. Use when building the UI or the run event stream.
---

# Live run UI and event contract

## Stages (fixed IDs, in order)
`ingest, triage, extract, normalise, vendor_check, po_match, rules, decide, explain, persist`

## SSE
`GET /api/runs/{run_id}/events` streams `text/event-stream`. Events are replayable: `Last-Event-ID` resumes from `seq`. Completed runs replay their stored events, so Run Detail uses the same component.

Event shape:
```
{ run_id, seq, ts, stage, status: "started"|"progress"|"completed"|"warn"|"failed",
  summary: "one line, plain English",
  payload: { ...stage specific, JSON safe },
  duration_ms }
```
Final event: `stage: "run"`, `status: "completed"`, `payload: Decision`.

Stage payload highlights:
- triage: `{mode, text_quality, pages}`
- extract: `{fields: {name: {value, confidence, page, bbox}}, missing_fields}` (may stream `progress` events as fields resolve)
- vendor_check: `{matched_vendor, score, bank_match}`
- po_match: `{mode: explicit|implied, best, runner_up, components}`
- rules: `{results: RuleResult[]}`
- decide: `{decision, reason_codes}`
- explain: `{rationale, vendor_email?}`

## REST
`POST /api/runs` (multipart file, optional scenario tag) returns `{run_id}`. `GET /api/runs` (filters: status, vendor, decision, date). `GET /api/runs/{id}`. `GET /api/runs/{id}/file`. `POST /api/runs/{id}/rerun`. `GET/PUT /api/config/rules`. `POST /api/review/{id}/action`. `GET /api/dashboard`. `GET /api/master/vendors|pos`. `POST /api/demo/reset`. `GET /api/health` (includes LLM mode).

## Screens
See plan.md section 7. Layout of Live Run: stage rail on the left, PDF viewer centre, extracted fields right, decision card across the bottom.

## Interaction details
- Stage states: pending (grey), running (spinner), done (check), warn (triangle), failed (cross). Always icon plus text.
- Show duration per stage. Show a total timer.
- Field chips show confidence as a coloured dot with the number on hover. Clicking a field scrolls the PDF to its bounding box and highlights it. Use normalised coordinates (0 to 1) so zoom works.
- Decision card: colour by outcome, title sentence, reason code chips, rationale, next action button (for example "Open draft email").
- PO ledger bar: total, billed, this invoice, remaining, overrun segment in red.
- Dashboard KPIs: touchless rate, median processing time, exceptions open, dollars blocked. Charts: decisions over time, reason-code bar. Table with server-side filters.
- "Demo mode" strip: LLM live or replay, config version, reset button.

## Build approach
Start with a mock event player in the frontend so UI work does not wait for the backend. Use shadcn/ui, Tailwind, lucide icons, TanStack Query, and a small SSE hook. Keep one design token file for colours. Check 1280 and 1920 widths. Add a Playwright smoke test: upload H1, wait for APPROVED, check dashboard row.

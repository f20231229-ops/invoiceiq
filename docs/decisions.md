# Architecture decisions

Owner: architect. Contracts live in `backend/app/schemas.py` (draft v0.1). Format per record: context, options, choice, consequence.

## Stage contracts

Every stage is `run(ctx: PipelineContext) -> StageResult`. A stage reads earlier fields of the context and sets its own.

| # | Stage | Reads | Sets | On failure |
|---|---|---|---|---|
| 1 | ingest | upload bytes | `IngestResult` | no run created, HTTP 4xx |
| 2 | triage | ingest | `TriageResult` | route to `vision`, continue |
| 3 | extract | ingest, triage | `ExtractResult` | `extraction=None` + reason, end `INFO_REQUESTED` (UNREADABLE) |
| 4 | normalise | extract | `NormalisedInvoice` | `PIPELINE_ERROR`, `NEEDS_REVIEW` |
| 5 | vendor_check | normalised | `VendorCheckResult` | `status=unknown`, continue |
| 6 | po_match | normalised, vendor | `PoMatchResult` | `method=none`, continue |
| 7 | rules | all above | `list[RuleResult]` | `PIPELINE_ERROR`, `NEEDS_REVIEW` |
| 8 | decide | rules, policy | `Decision` | `PIPELINE_ERROR`, `NEEDS_REVIEW` |
| 9 | explain | decision | `ExplanationResult` | template text from the trace, decision unchanged |
| 10 | persist | all | DB rows, audit log | `failed` event, run marked errored, ledger untouched |

Failure ends in `StageError.safe_terminal`, typed as `INFO_REQUESTED | NEEDS_REVIEW`. `APPROVED` cannot be expressed as an error outcome.

## Money and numbers

- All money fields use `Money` (Decimal, floats rejected by a before-validator).
- `RuleResult.observed/threshold` reject float.
- Scores (`Confidence`, bbox) are floats on purpose. They are not money.
- JSON: Decimal serialises as a string. Parse LLM JSON with `parse_float=Decimal` or `model_validate_json`.

## Decision records

### D1. Decimal storage in SQLite
- Context: SQLite has no decimal type. SQLModel's `Numeric` on SQLite converts through float and warns.
- Options: (a) `Numeric`, (b) integer minor units, (c) TEXT through a `TypeDecorator`.
- Choice: (c). Store the canonical string, load as `Decimal`.
- Consequence: no float round-trip, and it works on Postgres later. SQL `SUM` is not usable on the column, so ledger totals are computed in Python inside one transaction. Fine at demo scale.

### D2. Strict schema with `extra="forbid"`
- Context: the LLM could add fields such as `action` or `approve`.
- Options: ignore extras, or reject them.
- Choice: reject. `InvoiceExtraction` has no action or decision field.
- Consequence: an extra key triggers the one repair retry, and then `UNREADABLE`. Prompt-injection output cannot smuggle in a field that downstream code reads.

### D3. Rule IDs and reason codes are separate
- Context: the plan uses `R08 CUM_BALANCE` and the reason code `PO_OVER_BALANCE` for the same event. E1 must show the code.
- Options: one namespace, or a mapping.
- Choice: `RuleResult.rule_id` identifies the check. `reason_codes` is a closed enum, emitted by the rule on fail or warn. The rule-to-code mapping lives in `decision_policy.yaml`.
- Consequence: one rule can emit several codes. R07 emits `AMOUNT_TOLERANCE`, and R08 emits `PO_OVER_BALANCE`. Both fire on E1 and the trace shows both.

### D4. Decision invariants in the schema
- Context: "nothing is auto-approved on a guess" should hold even if `decide` has a bug.
- Choice: `Decision` validation fails if the decision is `APPROVED` with any failed rule, or if a non-approved decision has no reason code, or if the rule trace is empty.
- Consequence: a bad `decide` raises instead of approving. The runner turns the exception into `PIPELINE_ERROR` and `NEEDS_REVIEW`. These are shape checks only. Precedence stays in YAML.

### D5. Rationale is a view, filled after the decision
- Context: stage 9 runs after stage 8, but `Decision.rationale` is part of the stored decision.
- Choice: `decide` sets `rationale=""`. `persist` copies `ExplanationResult.rationale` into it. The explanation records `numbers_not_in_trace`. If the check fails twice, it falls back to a template (`used_template_fallback=True`).
- Consequence: no model text can change the decision, and the UI always has a grounded rationale.

### D6. Exact-duplicate file re-upload
- Context: plan section 3 says a repeated file hash "still continues, to log why". Section 6.5 says re-upload "returns the earlier run link". These conflict.
- Options: (a) return the old run and create no new one, (b) create a new run that rejects with a link.
- Choice: (b). `IngestResult.prior_run_id_same_hash` is set and R01 emits `DUP_FILE`. The new run is `REJECTED`.
- Consequence: the dashboard counts the blocked duplicate (the $ blocked KPI), and the audit log is complete. The UI shows a "see earlier run" link. Confirmed by the user on 2026-12-26.

### D7. Ledger updates on human approval
- Context: plan section 3 updates the PO ledger only if `APPROVED`. A reviewer who approves a `NEEDS_REVIEW` invoice would otherwise leave the ledger stale, and E1 would drift.
- Choice: `persist` and the review endpoint share one `post_to_ledger(run_id)` function. It runs when a run is `APPROVED` or when a `review_action` approves it. It is idempotent per run, enforced by a unique key on `(po_number, run_id)`.
- Consequence: backend-engineer implements one function with two callers. The ledger is always the sum of posted runs.

### D8. Missing upstream data produces `skip`, not errors
- Context: an unreadable or incomplete extraction means stages 4 to 6 have partial or no input.
- Choice: every rule treats `None` inputs as `status=skip` with a message. Policy step 4 (`INFO_REQUESTED`) fires before anything that needs the skipped data.
- Consequence: the trace is complete for every run, and no rule raises on missing data.

### D9. Matching is on net (tax-exclusive) amounts
- Context: invoices carry tax separately, embedded, or zero-rated (H1, H2). PO values in `data/seed` are tax-exclusive.
- Choice: `normalise` derives a net amount (subtotal, or total minus tax when tax is inclusive). R07 and R08 compare net. The PO ledger sums `net_total` of approved invoices.
- Consequence: H2 (tax inclusive, EUR 10,012.00 net against a EUR 10,000.00 PO) is a EUR 12.00 variance, inside the auto limit.

### D10. Fixed "as of" date for date rules
- Context: R11 rejects invoices older than 180 days. Seed and invoice dates are fixed in 2026, so the demo would start failing as real time passes.
- Choice: rules read today's date from a setting `AS_OF_DATE` (default: real today). Demo and tests set `AS_OF_DATE=2026-12-26`.
- Consequence: add `AS_OF_DATE` to `.env.example` and the compose file when the rules engine is built.

### D11. Expected amount for partial invoices (R07)
- Context: E1 invoice B (10,000) is a valid partial bill against PO-2041 (remaining 18,000). Comparing it with the PO remaining would fail.
- Choice: R07 expected amount is the PO remaining when the invoice covers the whole balance. Otherwise it is the sum of the PO line(s) the invoice lines best match. If neither applies, expected is the remaining balance.
- Consequence: B matches line "Phase 2" (10,000.00) and passes. C (9,500.00) is 1,500.00 above "Phase 3" (8,000.00) and also exceeds the remaining balance, so R07 and R08 both fail. rules-engineer to implement and test both.

### D12. Deviations from plan.md, made on purpose
| Plan | Built | Why |
|---|---|---|
| pdfplumber for word boxes | PyMuPDF `search_for` | One library does text, boxes and page images. Fewer moving parts. |
| `react-pdf` viewer | Server-rendered page PNG with overlay boxes | No worker or CORS setup. Scans and native PDFs behave the same. |
| shadcn/ui | Tailwind components in `ui.tsx` | The shadcn install needs an interactive CLI. The look is equivalent for this scope. |
| Rules editor writes YAML | Edits go to `backend/config/overrides.yaml`, merged over `rules.yaml` | Keeps the commented, reviewed `rules.yaml` intact. Overrides are cleared by reset. |
| Anthropic adapter | Not built | OpenRouter is OpenAI-compatible and covers many models. Add an adapter only if a second provider is needed. |
| E4 "balance due as candidate total" | Not built | The invoice number is also missing, so the decision is `INFO_REQUESTED` either way. |
| `ReplayClient` as a separate class | Cache inside `LLMClient` | One code path. Mode `live` falls back to the cache. Mode `replay` is cache-only. |

### D13. Offline fake provider and what it proves
`LLM_PROVIDER=fake` returns the ground-truth fields of the generated samples (looked up by file hash) and formats explanations from the rule trace. It exists so tests, the UI and the cached demo work without a key. It proves that rules, policy, API and UI are correct. It does not measure extraction quality, so `run_eval.py` prints a warning when it is used. The shipped `data/replay_cache` was recorded with it. Re-record with a real model (`tools/record_replay.py`) before presenting.

### D14. Matching details that came out of testing
- An explicit PO reference that does not exist gives `PO_NOT_FOUND`. There is no fallback to implied matching.
- The implied PO date component is 1.0 from the PO date up to 120 days later (`implied_date_window_days`), then decays. E2 is invoiced 107 days after its PO.
- E2 scores 1.00 for PO-3010 and 0.90 for the decoy PO-3011. The lead of 0.10 is below the required 0.15, so a person confirms. This is the designed outcome.
- R02 is skipped when R01 already found an exact duplicate.
- Vendor matching refuses a name match when the tax ID on the invoice differs from the master.

### D15. Single image, hosted defaults and access control
- One image serves the built UI (`/app/static`) and the API on `$PORT`. Unknown non-API paths return `index.html` so client routes survive a refresh. Unknown `/api/...` paths return JSON 404.
- State (SQLite, uploads) lives in `/app/var`, created empty and seeded at startup. A wiped or fresh disk therefore never leaves the app empty. Samples, ground truth and the response cache are baked into the image read-only.
- The image defaults to `LLM_MODE=replay`. A request can use the live model only if a key is set and either no `ACCESS_PASSPHRASE` is configured or the request carries the right passphrase (`X-Access-Passphrase`). Otherwise the client is "recorded only". An upload with no recorded extraction for its exact bytes is refused up front with HTTP 422 and a message that says what to do.
- The passphrase also guards demo reset and rule edits (shared state). A wrong passphrase is a 401, not a silent downgrade. Sample runs never need it.
- Uploads: size limit (`MAX_UPLOAD_MB`, default 5, checked from Content-Length and while reading), PDF signature check, page limit (`MAX_PAGES`, default 10), then opened with PyMuPDF.
- PyMuPDF is pinned below 2.0 (`>=1.24.3,<1.26`). The 2.x line pulls ONNX and numpy (+250 MB) for layout features this app does not use.
- Generated scan PDFs are byte-identical only for the same PyMuPDF version. The cache is keyed by file hash, so regenerate the invoices and re-record the cache together, or not at all.
- Known limits: one uvicorn worker (SQLite and the in-process run pool), the shared passphrase is not per-user authentication, and the free-plan disk is ephemeral.

## Database tables (column intent for `models.py`)

| Table | Key columns |
|---|---|
| `vendors` | id, name, tax_id, email_domain, status, tolerance_override_json |
| `vendor_bank_accounts` | id, vendor_id, iban, last4, bank_name, active |
| `purchase_orders` | po_number (pk), vendor_id, currency, total (TEXT dec), status, po_date |
| `po_lines` | id, po_number, line_no, description, quantity, unit_price, amount, received_qty? |
| `po_ledger_postings` | id, po_number, run_id, amount, posted_at, source (`auto` or `review`). Unique `(po_number, run_id)`. |
| `invoices` | id, run_id, sha256, file_path, vendor_id?, invoice_number_norm?, invoice_date?, total?, currency?, extraction_json |
| `runs` | id, created_at, file_name, sha256, llm_mode, config_version, status, final_decision, duration_ms |
| `run_events` | id, run_id, seq, ts, stage, status, summary, payload_json, duration_ms. Unique `(run_id, seq)`. |
| `decisions` | run_id (pk), decision, reason_codes_json, rationale, rule_trace_json, evidence_json, confidence, next_action_json, security_flag |
| `review_actions` | id, run_id, reviewer, action, note (required), created_at |
| `audit_log` | id, ts, actor, event, run_id?, detail_json. Append-only: no update or delete path in the app. |
| `config_versions` | version (hash), created_at, rules_yaml, policy_yaml |

The `invoices` index on `(vendor_id, invoice_number_norm)` backs R01. The index on `(vendor_id, total, invoice_date)` backs R02.

## Review of other agents' interfaces: mismatches found

1. **Write scope.** plan.md section 9 gives `schemas.py` to backend-engineer. The architect drafted it for this hand-off. backend-engineer owns it from here, and changes need an entry in this file.
2. **Reason-code names in plan.md.** E1 uses `PO_OVER_BALANCE`, and section 4 names rules `AMOUNT_TOL` and `CUM_BALANCE`. `ReasonCode` now has `AMOUNT_TOLERANCE` and `PO_OVER_BALANCE`. rules-engineer should use these names in the YAML.
3. **Unknown vendor.** Precedence step 3 says `REJECTED` or `NEEDS_REVIEW` by config. `decision_policy.yaml` needs an explicit key (suggest `unknown_vendor_outcome: NEEDS_REVIEW`).
4. **Bank mismatch on E5.** E5 expects `REJECTED`, but `BANK_CHANGE` alone is `NEEDS_REVIEW`. The rejection comes from `INJECTION_DETECTED` at step 1. The policy must not reject on `BANK_CHANGE` by itself.
5. **Extraction before the LLM client exists.** `ExtractResult.llm_mode` reports `live` or `replay`. The `ReplayClient` interface has to expose which one served the call.
6. **`extract` field names versus `normalise`.** `NormalisedInvoice` adds `invoice_number_norm` and `po_reference_norm`. R01 and PO lookup must use these, not the raw strings.

## Open questions for you

- None. `on_hold` vendors go to `NEEDS_REVIEW` with `VENDOR_ON_HOLD` (confirmed by the user on 2026-12-26).

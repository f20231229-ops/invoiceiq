# Assumptions and process map

Source: plan.md sections 1 and 3. Keep this file in sync if either changes.

## Assumptions

1. One legal entity buys. There is a single AP inbox. Invoices arrive as PDFs, either uploaded or dropped in a watched folder that stands in for email.
2. A PO master exists as a table (CSV loaded into the database) with lines, totals, currency, and status.
3. Scope is two-way match (invoice vs PO). Three-way match (goods receipt) is an extension. A `received_qty` column is modelled but optional.
4. Invoices in the PO currency are processed automatically. A currency mismatch goes to review. There is no FX engine.
5. Tolerances are policy, not truth. They live in `backend/config/rules.yaml` and are editable.
6. All data is synthetic. No real vendor or personal data is used.
7. The manual handling baseline is 6 minutes per invoice. This is an assumption, used only for the dashboard's time-saved figure.
8. The LLM never picks a decision. It extracts fields and writes explanations from the rule trace.

## Out of scope (and how it would be added)

| Item | How we would add it |
|---|---|
| Email ingestion | Mailbox poller that saves attachments and calls the same ingest endpoint |
| ERP posting | Adapter that posts only `APPROVED` runs, using the stored decision as payload |
| Payment execution | Left to the ERP payment run. InvoiceIQ outputs a payment-ready flag only |
| FX conversion | Rate table keyed by date, with a currency-aware tolerance check |
| Multi-entity | Add `entity_id` to vendors, POs, and config versions |
| Three-way match | Use `received_qty` on PO lines as an extra rule (R16) |
| OCR training | Not needed. Vision LLM with Tesseract fallback |

## Process map

```
INPUT: invoice.pdf
  1 INGEST             hash, page count, store original, create run_id; flag DUP_FILE
  2 TRIAGE             native vs scanned; text quality; injection scan
  3 EXTRACT            LLM -> InvoiceExtraction (schema-validated); one repair retry
  4 NORMALISE+VERIFY   dates, Decimal money, currency, tax mode; recompute totals
  5 VENDOR CHECK       match vendor master; status; bank details
  6 PO MATCH           explicit lookup, else score candidates; keep runner-up
  7 RULES ENGINE       R01 to R15; each rule emits a RuleResult with numbers
  8 DECIDE             precedence table from decision_policy.yaml
  9 EXPLAIN            LLM writes rationale from the rule trace only; number check
 10 PERSIST+NOTIFY     decision, PO ledger (APPROVED only), audit log, final event
OUTPUT: decision card, rule trace, evidence, draft email or review task
```

## Decision precedence (first match wins)

1. Injection with an attempted instruction: `REJECTED`
2. Exact duplicate (vendor + invoice number, or file hash): `REJECTED`
3. Vendor blocked or unknown: `REJECTED` (unknown may go to `NEEDS_REVIEW` per config)
4. Missing critical field or unreadable: `INFO_REQUESTED`
5. Fuzzy duplicate: `NEEDS_REVIEW`
6. No PO match: `NEEDS_REVIEW`
7. Cumulative overrun, tolerance exceeded, currency mismatch, bank change, low confidence, or implied PO below auto threshold: `NEEDS_REVIEW`
8. Otherwise: `APPROVED`

## Failure behaviour

A stage failure emits a `failed` event and ends in `INFO_REQUESTED` or `NEEDS_REVIEW` with `PIPELINE_ERROR`. The pipeline never approves on error.

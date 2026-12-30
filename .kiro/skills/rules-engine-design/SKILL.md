---
name: rules-engine-design
description: Rule contract, YAML policy, decision precedence, PO matching and scoring, cumulative ledger, and grounded explanations for InvoiceIQ. Use when writing vendor_check, po_match, rules, decide, or explain.
---

# Rules engine design

## RuleResult contract
```
{rule_id, name, status: pass|fail|warn|skip, severity: low|med|high,
 observed, threshold, message, reason_code, outcome_if_failed}
```
`observed` and `threshold` are always populated with real numbers. A rule that cannot run returns `skip` with the reason (for example no PO found).

## Layout
One module per rule in `backend/app/rules/`, registered in `registry.py`. Parameters come from `config/rules.yaml`. Precedence and outcomes come from `config/decision_policy.yaml`. Both carry a version hash stored on every run.

## Decision
`decide()` takes the list of RuleResults and applies the precedence table in plan.md section 3: first matching row wins. Return decision, reason_codes (all failing rules, ordered by precedence), next_action, confidence. No model call here.

## Vendor matching
Order: exact tax ID, then normalised name (strip Inc, Ltd, GmbH, punctuation) with rapidfuzz token_set_ratio, then email domain. Auto-accept at 0.92 or above with tax ID agreement. Otherwise low-confidence match goes to review. Compare bank details against the master and raise BANK_CHANGE on mismatch.

## PO matching
1. **Explicit:** normalise the printed reference (strip "PO", spaces, leading zeros) and look it up. Check vendor agreement. A vendor mismatch is a failure.
2. **Implied:** candidates = open POs for the matched vendor. Score = 0.45 amount proximity (against remaining balance and line totals) + 0.30 description similarity (token overlap against PO line text) + 0.15 date window + 0.10 currency match. Return best, runner-up, and the margin.
3. Auto-accept an implied match only if score at least 0.85 and margin at least 0.15. Otherwise NEEDS_REVIEW with both candidates shown.
Keep weights in config, and show the component scores in the UI.

## Cumulative ledger
`remaining = po_total - sum(approved invoices on this PO)`. Evaluate the new invoice against `remaining`. Only `APPROVED` decisions change the ledger. A human approval from the review queue also updates it, with an audit entry. Wrap updates in a transaction.

## Tolerance bands
`delta = abs(invoice_total - expected)`. `auto_limit = max(abs_floor, pct * expected)`. Within auto limit: pass. Within review limit: warn with note, outcome APPROVED_WITH_NOTE (decision stays APPROVED, note recorded) or NEEDS_REVIEW per policy. Beyond: fail.
Expected is the PO remaining for a full-balance invoice, or the matching line total when line matching is available.

## Duplicates
Normalise invoice numbers (upper, strip non-alphanumerics, strip leading zeros). Exact key: (vendor_id, normalised number). Fuzzy: same vendor, same total, date within N days, and either edit distance at most 2 or one number missing. Never auto-approve when a fuzzy duplicate exists.

## Explanations
Input to the model: the decision, reason codes, and rule trace only. Output: 2 to 4 sentences, outcome first, key numbers included. Post-check: extract every number from the text and confirm it is in the trace or the extraction; if not, regenerate once, then fall back to a template string. For INFO_REQUESTED also produce a vendor email that lists only the missing fields, polite and specific, with no internal policy details.

## Tests
Per rule: one passing case, one failing case, one boundary case (exactly at the threshold). Per scenario: golden test on decision and reason codes. Property test: money never becomes float.

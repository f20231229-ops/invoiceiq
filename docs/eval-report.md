# Eval report

Real model, free tier, 2026-12-28. Subset: the 8 demo scenarios (H1, H2, E1 B and C, E2, E3, E4, E5). The other 25 invoices were not run against the real model: the free tier allows about 50 requests a day and each invoice needs 2 or more. The offline stand-in passes all 33 (golden tests), which checks the rules and not the model.

```
LLM provider: openrouter (particle-ai/particle-1:free), mode: live, cache fallback: False

invoice                      kind   expected        got             codes ok  fields  secs
H1_clean_explicit_po         native APPROVED        APPROVED        yes     9/9  114.0
H2_bundled_tax_inclusive     native APPROVED        APPROVED        yes     9/9  43.9
E1B_split_po_second_invoice  native APPROVED        APPROVED        yes     9/9  115.3
E1C_split_po_overrun         native NEEDS_REVIEW    NEEDS_REVIEW    yes     9/9  34.3
E2_scanned_implied_po        scan   NEEDS_REVIEW    NEEDS_REVIEW    yes     9/9  60.9
E3_near_duplicate            native NEEDS_REVIEW    NEEDS_REVIEW    yes     9/9  39.2
E4_missing_number_and_total  native INFO_REQUESTED  INFO_REQUESTED  yes     9/9  57.8
E5_prompt_injection          native REJECTED        REJECTED        yes     9/9  50.1

Invoices                    : 8
Decision accuracy           : 100.0%
Decision + reason codes     : 100.0%
Precision on APPROVED       : 100.0%  wrong auto-approvals: none
Field accuracy, native      : 100.0%
Field accuracy, scanned     : 100.0%
Touchless rate (clean set)  : 100.0%
Median run time             : 53.97 s
```

Notes
- Speed: 34 to 115 s per invoice on free models (median 54 s). Most of it is model latency in extract (30 to 75 s) and explain (8 to 30 s). A paid fast model should bring this to a few seconds. The 'touchless in N seconds' line in the video must use the real figure, or use the cached replay and say so.
- `google/gemma-4-31b-it:free` was rate-limited upstream (HTTP 429) during testing, so the default moved to `particle-ai/particle-1:free`.
- Field accuracy is exact match on 9 fields per invoice (vendor, tax ID, number, date, currency, PO, subtotal, tax, total).
- With 8 invoices, '100%' is weak evidence. Run the full set with credit on the key before quoting accuracy.

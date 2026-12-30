# Interview Q&A prep

**Why not n8n or Make?** The value is in the decision logic: precedence, tolerances, the ledger and the audit trail. A visual workflow hides that behind nodes. Here every stage is a small tested function and every decision has a trace. n8n would be fine for the email intake and ERP hand-off around it.

**How do you stop hallucinated totals?** Four layers. The schema returns null plus a reason instead of guessing. For native PDFs the quoted text must be found in the PDF, otherwise confidence is capped and the invoice goes to review. Code recomputes lines plus tax against the total (R09). The model never touches arithmetic or the decision.

**What if the model is wrong with high confidence?** Then the rules are the safety net: totals must add up, the PO must exist with that vendor, the amount must match the PO line within tolerance, and the PO balance must hold. A wrong number usually breaks one of them. Residual risk: a consistent wrong reading of every figure. The eval reports precision on `APPROVED` separately for that reason.

**How would this scale to 10,000 invoices a month?** About one invoice every 4 minutes on average, so throughput is not the problem. Move SQLite to Postgres, replace the in-process thread pool with a queue and workers, keep the ledger update in one transaction per PO. The rate limit and cost of the model call are the real constraints, so cache by file hash and use a cheaper model for clean native PDFs.

**How are tolerances chosen?** They are policy, not truth. Defaults here are the larger of 25.00 or 1% to approve, 5% to review. In practice take a few months of approved invoices, look at the distribution of differences and set the auto limit where the manual review rarely changes the outcome. They are editable per rule and per vendor, versioned, and each decision records the version.

**Where does a human stay in the loop, and why?** Implied PO matches below threshold, anything over a balance or tolerance, possible duplicates, changed bank details, vendors on hold, and low reading confidence. These are the cases where being wrong costs money or enables fraud. The human gets the reasoning, not a blank invoice.

**What would you build next?** Three-way match with goods receipts (the column exists), email intake, ERP write-back, a vendor portal for missing information, and per-vendor learned tolerances.

**What did you cut and why?** FX conversion, multi-entity, the Anthropic adapter, line-level matching as a rule (R15 is off), balance-due recovery in E4. Each is a documented extension point (see docs/decisions.md D12).

**Security of untrusted PDFs?** Text is treated as data. The prompt tells the model to ignore instructions in the document. The schema has no action field and rejects unknown keys. A scan flags instruction-like text (R14) and rejects the invoice. Decisions come from code, so the model output cannot approve anything. Files are size and page limited and opened with a library parser, not executed.

**How do you know it works?** 33 generated invoices with ground truth. `tools/run_eval.py --real` reports decision accuracy, field accuracy for native and scanned, and precision on `APPROVED`. Golden tests assert the decision and reason codes for every scenario. Say plainly which numbers came from the real model and which from the offline stand-in.

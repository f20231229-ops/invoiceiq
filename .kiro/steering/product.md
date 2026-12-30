# Product

InvoiceIQ turns a vendor invoice PDF into one of four decisions: APPROVED, NEEDS_REVIEW, INFO_REQUESTED, REJECTED. Each decision has reason codes, a plain-English rationale, evidence from the document, and a rule trace.

Audience: a non-technical AP manager (the buyer) and an interviewer watching a live run.

Thesis: the LLM extracts, deterministic rules decide, humans handle uncertainty.

Demo scenarios (must always work):
- H1 clean PDF, explicit PO, exact match: APPROVED
- H2 bundled lines, embedded tax, small variance within tolerance: APPROVED with note
- E1 PO split across invoices, third overruns the balance: NEEDS_REVIEW
- E2 scanned image, implied PO: NEEDS_REVIEW with candidate scores
- E3 near-duplicate resubmission with a new number: NEEDS_REVIEW (or REJECTED if identical number)
- E4 missing invoice number and total: INFO_REQUESTED with drafted vendor email
- E5 prompt-injection text plus changed bank details: REJECTED with security flag

Tone of UI copy and explanations: plain, specific, numbers included, no jargon.

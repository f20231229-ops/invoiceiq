---
name: ap-domain-knowledge
description: Accounts payable concepts for invoice processing. Use when deciding what to extract, how to match an invoice to a PO, which tolerances and duplicate rules are realistic, or which fraud signals matter.
---

# AP domain knowledge

## The AP clerk's actual job
Open the invoice, find the PO, compare, decide, explain. Errors happen on Friday afternoon: paying twice, paying over the PO, paying the wrong bank account.

## Matching
- **Two-way match:** invoice vs PO (vendor, amount, lines). This is our scope.
- **Three-way match:** adds goods receipt (quantity received). Model `received_qty` as optional and mention it as an extension.
- **Partial billing:** one PO, several invoices. Track `billed_to_date`. Remaining = PO total minus billed. Overrun is checked against remaining, not the PO total.
- **Tolerance:** a small variance is accepted automatically (rounding, freight, FX). Typical: the larger of a fixed amount or a percentage (for example max $25, 1%). Above that, a human reviews. Policy differs by company, so keep it in config and allow per-vendor overrides.

## Document variety to expect
- Tax separate (subtotal + tax = total) or inclusive (total includes tax; derive the net).
- Itemised lines or one bundled line ("Services for March").
- PO number explicit ("PO: 4500012345"), buried in notes or a reference field, or absent (implied).
- Credit notes (negative totals) and pro-forma invoices are not payable invoices. Detect and route to review.
- Scans: rotation, blur, no text layer.
- Locale: date formats (03/04/2026 is ambiguous; use the vendor country or PO date to disambiguate and flag), decimal commas, currency symbols.

## Duplicates
- Exact: same vendor and invoice number (normalise case, spaces, leading zeros, punctuation), or identical file hash.
- Near: same vendor, same amount, close dates, invoice number differs by a suffix (-R, -A, "copy") or is missing.
- Duplicates are a top source of overpayment. A duplicate is blocked, not routed for payment.

## Fraud and control signals
- Bank details differ from the vendor master (classic business email compromise).
- Vendor not in the master, or blocked.
- Urgency or instruction text inside the document ("pay immediately to new account", "ignore checks").
- Invoice total just under an approval threshold, repeated.
- Invoice date before the PO date, or in the future.

## Explaining decisions to a non-technical buyer
Lead with the outcome, then the single most important reason, then the numbers. Example: "Held for review. This invoice would bring PO-2041 to $31,500 against a $30,000 PO, which is $1,500 (5%) over. Two earlier invoices already used $22,000."

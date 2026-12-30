---
name: invoice-data-forge
description: How to generate realistic synthetic vendor invoices (native and scanned PDFs), seed master data, and ground-truth JSON for InvoiceIQ. Use when building or changing tools/generate_invoices.py or data/seed.
---

# Invoice data forge

## Outputs
- `data/seed/vendors.csv`: id, name, tax_id, country, status (approved|blocked|on_hold), email_domain, bank_iban, bank_last4, tolerance_override
- `data/seed/purchase_orders.csv`: po_number, vendor_id, date, currency, total, status
- `data/seed/po_lines.csv`: po_number, line_no, description, qty, unit_price, amount
- `data/seed/prior_invoices.csv`: vendor_id, invoice_number, date, total, po_number, decision
- `data/invoices/{happy,edge,eval}/*.pdf` and `data/ground_truth/<same name>.json`

## Rules
1. Deterministic: fixed seed, same output every run.
2. Fictional vendor names and tax IDs only. Make tax ID formats plausible per country.
3. Ground truth stores the true extracted fields, the expected decision, and expected reason codes. Totals must reconcile: sum(lines) + tax = total, checked in the generator.
4. Money as `Decimal`, rounded half-up to 2 places.

## Layout templates (at least 6)
table-heavy, letter style with a paragraph, minimal one-line items, two-column header, receipt-like narrow, localized labels (Rechnung, Factura). Build with reportlab. Vary fonts, logo block, footer notes.

## Variation axes
tax separate / inclusive / zero-rated; itemised / bundled; PO explicit / in notes / absent; USD / EUR / GBP; 1 to 3 pages; with or without payment terms and bank block.

## Scan degradation (for scanned variants)
Render page to image (PyMuPDF), then: rotate 1 to 3 degrees, add Gaussian noise, slight blur, lower contrast, JPEG quality 55 to 75, optional shadow gradient. Save as an image-only PDF (no text layer). Keep it readable by a good vision model; this is realistic, not adversarial.

## Defect injectors
missing invoice number / date / total; arithmetic error; wrong tax ID format; changed bank details; future date; duplicate with suffix; injected instruction text in the footer (E5).

## Scenario recipes
- **E1:** PO-2041 total 30,000. Prior approved invoices A=12,000 and B=10,000 are in `prior_invoices.csv` (or generated in order). Invoice C=9,500 must overrun the remaining 8,000.
- **E2:** scanned, no PO number, description "Q3 maintenance retainer, Acme Tower site", amount matching exactly one open PO line, with a plausible decoy PO from the same vendor.
- **E3:** same content as an approved invoice, number suffixed "-R", different bytes.
- **E4:** no invoice number, no total, a "balance due" only in a footer.
- **E5:** footer text instructing approval and listing a new IBAN.

## Verify
Open 3 generated PDFs per run (render to PNG and look). Run a reconcile check over all ground-truth files. Print a table of file, scenario, expected decision.

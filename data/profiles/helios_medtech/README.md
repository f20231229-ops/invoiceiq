# Helios MedTech Group — Sample Data Profile

This standalone synthetic dataset models **Helios MedTech Group**, a fictional ISO 13485 medical device manufacturer operating across Boston (US), Galway (IE), Zurich (CH), and Munich (DE).

It is stored separately under `data/profiles/helios_medtech/` so the original `data/seed/`, generated PDFs, golden tests, and `data/replay_cache/` remain completely untouched.

## Contents
- `vendors.csv`: 12 fictional medical-device supply-chain vendors (including `blocked` and `on_hold` compliance cases).
- `purchase_orders.csv`: 17 purchase orders across `USD`, `EUR`, `GBP`, and `CHF`.
- `po_lines.csv`: 30 realistic line items (USP Class VI resins, ISO 17025 calibration, EtO sterilization, GDP cold chain, telemetry PCBs, sterile blister packaging, FDA QMSR advisory).
- `prior_invoices.csv`: 8 historical invoice records backing duplicate and cumulative PO balance checks.

## Attribution & Synthetic Data Notice
All vendor names, tax IDs, IBANs, and invoices are 100% synthetic (using `.example` email domains). This profile powers the **Meridian AP** demo UI built on top of the InvoiceIQ 10-stage AP pipeline.

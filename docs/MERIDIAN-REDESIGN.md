# Meridian AP — Distinct Demo Redesign

> **Attribution:** Meridian AP is a redesigned demo frontend and synthetic MedTech data profile built on top of the **InvoiceIQ** 10-stage deterministic Accounts Payable pipeline. All original backend files, seed CSVs, golden PDFs, and replay caches remain untouched.

## What Changed

### 1. Frontend & Navigation (`frontend/src/`)
- **New visual identity:** Dark-slate sidebar (`#0F172A`), warm alabaster workspace (`#F6F7F9`), teal-emerald primary accent (`#0D9488`), `Plus Jakarta Sans` + `Inter` + `JetBrains Mono` typography, and zero new npm runtime dependencies (all icons and SVG charts are self-contained).
- **New app shell (`App.tsx`):** Persistent left sidebar with mobile drawer, live Exception Queue badge, transient toast alerts, `Alt+R` reset shortcut, and a **Preview ↔ Live API** data source toggle.
- **Redesigned screens:**
  - `pages/Overview.tsx` — Executive Command Center with STP gauge ring, 6 KPI tiles, interactive stacked daily volume chart, interactive outcome donut chart, **Ardent Partners 2025–2026 AP benchmark meters**, exception driver bars, and filterable invoice ledger.
  - `pages/Intake.tsx` — Split drag-and-drop upload + 6-step Recommended Demo Sequence card + searchable scenario library.
  - `pages/RunInspector.tsx` — Horizontal 10-stage live progress stepper, Executive Decision Banner (with copyable vendor email draft & quarantined security alert), interactive invoice document viewer with zoom & field highlighting, and 6-tab inspection drawer (`Fields`, `Match`, `Rules`, `Ledger`, `Audit`, `JSON`).
  - `pages/ReviewQueue.tsx` — Exception triage queue with 1-click quick-note chips and Approve / Reject / Request Info actions.
  - `pages/RulesStudio.tsx` — Slider-based tolerance controls (`R05`, `R07`, `R08`, `R12`), live Before/After What-If Simulator, Decision Precedence Waterfall, searchable Rule Catalog, and Version History.
  - `pages/MasterData.tsx` — Tabbed Purchase Order Ledger (expandable line items + utilization bars) and Supplier Compliance Master.

*Note:* The original page files (`Dashboard.tsx`, `Process.tsx`, `Run.tsx`, `Review.tsx`, `Rules.tsx`, `Master.tsx`, `api.ts`, `ui.tsx`) were left untouched in `frontend/src/` for reference.

### 2. New Fictional Company & Internet-Grounded Data
- **Fictional buyer:** **Helios MedTech Group** (ISO 13485 medical device manufacturer across Boston, Galway, Zurich, and Munich).
- **12 synthetic suppliers** (`.example` domains) covering resins, cleanroom consumables, ISO 17025 calibration, EtO sterilization, GDP cold chain, Class III telemetry PCBs, air freight, sterile blister packaging, FDA QMSR advisory, cryogenic dewars, EHS disposal (`blocked`), and cleanroom staffing (`on_hold`).
- **Standalone CSV profile:** Saved in `data/profiles/helios_medtech/` (`vendors.csv`, `purchase_orders.csv`, `po_lines.csv`, `prior_invoices.csv`) without altering `data/seed/`.
- **Industry benchmarks referenced in UI:** Public figures from Ardent Partners *State of ePayables / AP Metrics that Matter* (2025–2026) and healthcare/medtech AP studies:
  - Cost per invoice: Best-in-Class `$2.78` vs Industry Avg `$10.90` (manual legacy `$19.83`)
  - Exception rate: Best-in-Class `11.8%` vs Industry Avg `19.9%`
  - Touchless STP rate: Best-in-Class `55.2%` vs Industry Avg `34.8%`
  - Cycle time: Best-in-Class `3.1 days` vs Industry Avg `11.6 days`
  - Duplicate rate: Best-in-Class `<0.05%` vs Traditional `0.3%` (~`$280` est. recovery cost)
  - MedTech DPO median: `35–45 days` (Helios target `42 days`)

### 3. Connecting the API Later
`frontend/src/services/dataClient.ts` automatically probes `/api/health`:
- **Preview Mode (default when backend isn't running):** Runs an interactive client-side simulation persisted in `localStorage` with zero error banners, real live PO balance updates (run `E1-B` then `E1-C`), and real rule What-If simulation (`HM2`, `E2`, `E1-C`).
- **Live API Mode:** As soon as the FastAPI backend is reachable at `/api`, the sidebar **Live API** toggle unlocks automatically and connects to the exact existing endpoints (`/api/samples`, `/api/runs`, `/api/runs/{id}/events`, `/api/runs/{id}/page/{p}.png`, `/api/review/queue`, `/api/rules`, `/api/master`, `/api/dashboard`, `/api/admin/reset`).

### 4. Local Verification
From `C:\Users\ASUS\Projects\invoiceiq\frontend`:
```bash
npm run build   # runs tsc --noEmit && vite build
npm run dev     # starts Vite dev server on http://localhost:5173
```
If you want to run the existing Playwright smoke tests against the original InvoiceIQ selectors, keep in mind the new UI labels/routes were intentionally redesigned.

## Licensing & Reuse Note
Before presenting this demo externally or distributing it commercially, confirm you have permission to reuse the underlying InvoiceIQ implementation and retain appropriate attribution.

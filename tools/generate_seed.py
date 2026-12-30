#!/usr/bin/env python3
"""Generate the synthetic seed master data into data/seed/*.csv.

Deterministic: fixed seed, same output every run. All names, tax IDs and bank
numbers are fictional. IBAN check digits are "00", so none can be valid.

Conventions (see docs/decisions.md D9):
  * PO total and PO line amounts are TAX-EXCLUSIVE (net). Matching uses net.
  * prior_invoices has net_total, tax and total (gross). The PO ledger sums
    net_total of rows with decision APPROVED.
  * Dates are fixed in 2026 and meant to be evaluated with AS_OF_DATE=2026-12-26.
"""
from __future__ import annotations

import csv
import random
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path

OUT = Path(__file__).resolve().parents[1] / "data" / "seed"
RNG = random.Random(47)
D = Decimal
CENT = D("0.01")


def q(x: Decimal) -> Decimal:
    return x.quantize(CENT, rounding=ROUND_HALF_UP)


def digits(n: int) -> str:
    return "".join(str(RNG.randint(0, 9)) for _ in range(n))


def iban(country: str) -> str:
    if country == "DE":
        return f"DE00{digits(18)}"
    if country == "ES":
        return f"ES00{digits(20)}"
    if country == "GB":
        return f"GB00TEST{digits(14)}"
    return ""


# id, name, tax_id, country, status, email_domain, tolerance_override
VENDORS = [
    ("V001", "Brightline Office Supplies Inc.", "81-4402917", "US", "approved", "brightline-office.example", ""),
    ("V002", "Summit Building Maintenance Inc.", "52-7731048", "US", "approved", "summitbm.example", ""),
    ("V003", "Kestrel Logistics Ltd", "GB482910336", "GB", "approved", "kestrel-logistics.example", ""),
    ("V004", "Orion Cloud Services GmbH", "DE318274650", "DE", "approved", "orion-cloud.example", "auto_pct:0.02"),
    ("V005", "Pacifica Industrial Supply S.A.", "ESB48201937", "ES", "approved", "pacifica-supply.example", ""),
    ("V006", "Redwood Consulting Group LLC", "47-2095581", "US", "approved", "redwoodcg.example", ""),
    ("V007", "Lumen Marketing Studio Ltd", "GB603118274", "GB", "approved", "lumen-studio.example", ""),
    ("V008", "Cobalt IT Hardware Inc.", "36-9184472", "US", "approved", "cobalt-hw.example", ""),
    ("V009", "Tidewater Catering Co.", "27-5530916", "US", "approved", "tidewater-catering.example", ""),
    ("V010", "Quantum Freight Partners Ltd", "GB719356048", "GB", "approved", "quantum-freight.example", ""),
    ("V011", "Greystone Demolition Co.", "63-1120487", "US", "blocked", "greystone-demo.example", ""),
    ("V012", "Fernwood Temp Staffing Inc.", "74-3318295", "US", "on_hold", "fernwood-staffing.example", ""),
]

# po_number, vendor_id, date, currency, status, description, lines[(desc, qty, unit_price)]
POS = [
    ("PO-1001", "V001", "2026-10-02", "USD", "open", "Q4 office consumables", [
        ("A4 copy paper, 5000 sheets per case", 100, "32.00"),
        ("Toner cartridge, black", 20, "54.00"),
        ("Desk organiser", 40, "13.50")]),                                    # 4,820.00 (H1)
    ("PO-1002", "V005", "2026-09-15", "EUR", "open", "Packaging supplies Q3", [
        ("Corrugated shipping boxes", 400, "12.50"),
        ("Bubble wrap roll", 100, "22.00"),
        ("Pallet stretch wrap", 200, "14.00")]),                              # 10,000.00 (H2)
    ("PO-1003", "V004", "2026-07-01", "EUR", "open", "Platform subscription and onboarding", [
        ("Platform subscription, 12 months", 12, "700.00"),
        ("Onboarding support", 1, "1200.00")]),                               # 9,600.00
    ("PO-1004", "V003", "2026-09-05", "GBP", "open", "Regional freight, autumn", [
        ("Pallet freight, UK to DE", 24, "310.00"),
        ("Customs handling", 6, "145.00")]),                                  # 8,310.00
    ("PO-1005", "V007", "2026-08-20", "GBP", "open", "Autumn campaign creative", [
        ("Campaign concept and design", 1, "6500.00"),
        ("Social media assets pack", 1, "2400.00"),
        ("Print-ready brochure layout", 2, "950.00")]),                       # 10,800.00
    ("PO-1006", "V001", "2026-06-12", "USD", "open", "Ergonomic furniture", [
        ("Height-adjustable desk", 6, "480.00"),
        ("Task chair", 6, "220.00"),
        ("Monitor arm", 6, "70.00")]),                                        # 4,620.00
    ("PO-1007", "V008", "2026-10-20", "USD", "open", "Peripherals refresh", [
        ("Wireless keyboard and mouse set", 25, "48.00"),
        ("27in monitor", 10, "230.00")]),                                     # 3,500.00
    ("PO-2041", "V006", "2026-08-03", "USD", "open", "Process automation project", [
        ("Phase 1: discovery and design", 1, "12000.00"),
        ("Phase 2: implementation", 1, "10000.00"),
        ("Phase 3: training and handover", 1, "8000.00")]),                   # 30,000.00 (E1)
    ("PO-2042", "V006", "2026-10-10", "USD", "open", "Data quality audit", [
        ("Audit fieldwork", 40, "150.00"),
        ("Findings report", 1, "1500.00")]),                                  # 7,500.00
    ("PO-3010", "V002", "2026-06-20", "USD", "open", "Q3 maintenance retainer, Acme Tower site", [
        ("Maintenance retainer, Acme Tower, July", 1, "6000.00"),
        ("Maintenance retainer, Acme Tower, August", 1, "6000.00"),
        ("Maintenance retainer, Acme Tower, September", 1, "6000.00")]),      # 18,000.00 (E2 target)
    ("PO-3011", "V002", "2026-06-25", "USD", "open", "Q3 maintenance retainer, Lakeside Plaza site", [
        ("Maintenance retainer, Lakeside Plaza, July", 1, "5500.00"),
        ("Maintenance retainer, Lakeside Plaza, August", 1, "5500.00"),
        ("Maintenance retainer, Lakeside Plaza, September", 1, "5500.00")]),  # 16,500.00 (E2 decoy)
    ("PO-3012", "V002", "2026-05-02", "USD", "closed", "Annual elevator inspection", [
        ("Elevator inspection and certification", 3, "1400.00")]),            # 4,200.00
    ("PO-4005", "V008", "2026-10-28", "USD", "open", "Laptop order, finance team", [
        ("Business laptop 14in", 3, "1850.00"),
        ("USB-C dock", 10, "120.00"),
        ("Extended warranty, 3 years", 3, "200.00")]),                        # 7,350.00 (E3)
    ("PO-4006", "V008", "2026-03-11", "USD", "closed", "Network switches", [
        ("24-port managed switch", 4, "640.00")]),                            # 2,560.00
    ("PO-5002", "V009", "2026-11-02", "USD", "open", "Leadership offsite catering", [
        ("Lunch buffet, per person", 60, "28.00"),
        ("Coffee service, per day", 2, "180.00"),
        ("Venue service fee", 1, "600.00")]),                                 # 2,640.00 (E4)
    ("PO-5003", "V009", "2026-09-09", "USD", "open", "Quarterly town hall catering", [
        ("Sandwich platters", 12, "85.00"),
        ("Beverage package", 1, "420.00")]),                                  # 1,440.00
    ("PO-6001", "V010", "2026-11-05", "GBP", "open", "December container freight", [
        ("Container drayage, port to DC", 4, "1100.00"),
        ("Detention charges", 1, "1500.00")]),                                # 5,900.00 (E5)
    ("PO-6002", "V010", "2026-09-22", "GBP", "open", "Cross-dock handling", [
        ("Cross-dock handling, per pallet", 120, "18.00"),
        ("Storage, per pallet-week", 80, "9.50")]),                           # 2,920.00
    ("PO-7001", "V011", "2026-08-14", "USD", "open", "Site clearance works", [
        ("Site clearance", 1, "14500.00"),
        ("Waste removal", 1, "3200.00")]),                                    # 17,700.00 (blocked vendor)
    ("PO-7002", "V012", "2026-10-06", "USD", "open", "Temporary staffing, warehouse", [
        ("Temp warehouse operative, per week", 40, "620.00")]),               # 24,800.00 (on hold vendor)
    ("PO-8001", "V003", "2026-11-12", "GBP", "open", "Warehouse relocation transport", [
        ("Removal vehicle with crew, per day", 5, "980.00"),
        ("Packing materials", 1, "640.00")]),                                 # 5,540.00
    ("PO-8002", "V004", "2026-10-15", "EUR", "open", "Security audit and monitoring add-on", [
        ("Security audit", 1, "4200.00"),
        ("Monitoring add-on, 12 months", 12, "150.00")]),                     # 6,000.00
    ("PO-8003", "V005", "2026-07-30", "EUR", "open", "Pallets and racking", [
        ("Euro pallet", 300, "9.20"),
        ("Racking beam set", 8, "175.00"),
        ("Safety netting", 4, "220.00")]),                                    # 5,040.00
    ("PO-8004", "V007", "2026-05-18", "GBP", "cancelled", "Trade show collateral", [
        ("Roll-up banner", 6, "135.00")]),                                    # 810.00
    ("PO-8005", "V009", "2026-04-04", "USD", "closed", "Spring client event catering", [
        ("Canape selection, per person", 80, "22.50"),
        ("Bar service", 1, "950.00")]),                                       # 2,750.00
]

# vendor_id, invoice_number, date, po_number, net_total, tax_rate, decision
PRIOR = [
    ("V006", "RCG-0412", "2026-09-30", "PO-2041", "12000.00", "0", "APPROVED"),     # E1 invoice A
    ("V006", "RCG-0398", "2026-10-28", "PO-2042", "3000.00", "0", "APPROVED"),
    ("V008", "INV-1042", "2026-11-18", "PO-4005", "7350.00", "0.08", "APPROVED"),   # E3 original
    ("V008", "INV-0987", "2026-04-20", "PO-4006", "2560.00", "0.08", "APPROVED"),
    ("V001", "BL-20602", "2026-07-08", "PO-1006", "1500.00", "0.08", "APPROVED"),
    ("V001", "BL-20817", "2026-08-14", "PO-1006", "900.00", "0.08", "APPROVED"),
    ("V003", "KL-5521", "2026-10-02", "PO-1004", "3100.00", "0", "APPROVED"),
    ("V004", "RE-2026-0331", "2026-08-05", "PO-1003", "4200.00", "0.19", "APPROVED"),
    ("V007", "LM-0097", "2026-09-18", "PO-1005", "6500.00", "0.20", "APPROVED"),
    ("V002", "SBM-3380", "2026-06-02", "PO-3012", "4200.00", "0", "APPROVED"),
    ("V009", "TC-2210", "2026-10-01", "PO-5003", "840.00", "0", "APPROVED"),
    ("V009", "TC-2188", "2026-04-28", "PO-8005", "2750.00", "0", "APPROVED"),
    ("V010", "QF-7710", "2026-10-14", "PO-6002", "1460.00", "0.20", "APPROVED"),
    ("V012", "FT-4102", "2026-10-30", "PO-7002", "6200.00", "0", "REJECTED"),
    ("V005", "PF-1180", "2026-08-28", "PO-8003", "1800.00", "0.21", "APPROVED"),
]


def write(name: str, header: list[str], rows: list[list[object]]) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    with (OUT / name).open("w", newline="") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(header)
        w.writerows(rows)


def main() -> None:
    country = {v[0]: v[3] for v in VENDORS}

    vrows = []
    for vid, name, tax, ctry, status, dom, tol in VENDORS:
        ib = iban(ctry)
        last4 = ib[-4:] if ib else digits(4)
        vrows.append([vid, name, tax, ctry, status, dom, ib, last4, tol])
    write("vendors.csv",
          ["id", "name", "tax_id", "country", "status", "email_domain", "bank_iban", "bank_last4", "tolerance_override"],
          vrows)

    porows, lrows = [], []
    for po, vid, dt, cur, status, desc, lines in POS:
        total = D(0)
        for i, (ld, qty, price) in enumerate(lines, 1):
            amt = q(D(qty) * D(price))
            total += amt
            lrows.append([po, i, ld, qty, price, f"{amt:.2f}"])
        porows.append([po, vid, dt, cur, f"{total:.2f}", status, desc])
    write("purchase_orders.csv",
          ["po_number", "vendor_id", "date", "currency", "total", "status", "description"], porows)
    write("po_lines.csv",
          ["po_number", "line_no", "description", "qty", "unit_price", "amount"], lrows)

    po_cur = {r[0]: r[3] for r in POS}
    irows = []
    for vid, num, dt, po, net, rate, decision in PRIOR:
        netd = D(net)
        tax = q(netd * D(rate))
        irows.append([vid, num, dt, po_cur[po], f"{netd:.2f}", f"{tax:.2f}", f"{netd + tax:.2f}", po, decision])
    write("prior_invoices.csv",
          ["vendor_id", "invoice_number", "date", "currency", "net_total", "tax", "total", "po_number", "decision"],
          irows)
    print(f"wrote {len(vrows)} vendors, {len(porows)} POs, {len(lrows)} PO lines, {len(irows)} prior invoices -> {OUT}")


if __name__ == "__main__":
    main()

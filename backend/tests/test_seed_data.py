"""Consistency checks on data/seed. Each scenario's setup must hold."""
import csv
from collections import defaultdict
from decimal import Decimal as D
from pathlib import Path

import pytest

SEED = Path(__file__).resolve().parents[2] / "data" / "seed"


def rows(name: str) -> list[dict[str, str]]:
    with (SEED / name).open() as f:
        return list(csv.DictReader(f))


VENDORS = {r["id"]: r for r in rows("vendors.csv")}
POS = {r["po_number"]: r for r in rows("purchase_orders.csv")}
LINES = rows("po_lines.csv")
PRIOR = rows("prior_invoices.csv")


def billed(po: str) -> D:
    return sum((D(r["net_total"]) for r in PRIOR if r["po_number"] == po and r["decision"] == "APPROVED"), D(0))


def test_sizes_match_plan() -> None:
    assert len(VENDORS) == 12 and len(POS) == 25 and len(PRIOR) == 15
    statuses = [v["status"] for v in VENDORS.values()]
    assert statuses.count("approved") == 10 and statuses.count("blocked") == 1 and statuses.count("on_hold") == 1


def test_po_has_one_to_six_lines_and_total_reconciles() -> None:
    by_po: dict[str, list[dict[str, str]]] = defaultdict(list)
    for r in LINES:
        by_po[r["po_number"]].append(r)
        assert D(r["qty"]) * D(r["unit_price"]) == D(r["amount"])
    assert set(by_po) == set(POS)
    for po, ls in by_po.items():
        assert 1 <= len(ls) <= 6
        assert sum(D(r["amount"]) for r in ls) == D(POS[po]["total"]), po


def test_references_are_valid_and_nothing_overbilled() -> None:
    for p in POS.values():
        assert p["vendor_id"] in VENDORS
    for r in PRIOR:
        assert r["po_number"] in POS and POS[r["po_number"]]["vendor_id"] == r["vendor_id"]
        assert D(r["net_total"]) + D(r["tax"]) == D(r["total"])
        assert r["currency"] == POS[r["po_number"]]["currency"]
    for po, p in POS.items():
        assert billed(po) <= D(p["total"]), po
        if p["status"] == "closed":
            assert billed(po) == D(p["total"]), po
        if p["status"] == "cancelled":
            assert billed(po) == 0


def test_vendor_ids_unique_and_bank_data_present_for_approved() -> None:
    assert len({v["tax_id"] for v in VENDORS.values()}) == 12
    for v in VENDORS.values():
        assert len(v["bank_last4"]) == 4
        if v["country"] != "US":
            assert v["bank_iban"].endswith(v["bank_last4"])
            assert v["bank_iban"][2:4] == "00"  # never a valid IBAN


def test_E1_split_po() -> None:
    assert D(POS["PO-2041"]["total"]) == D("30000.00")
    remaining_before_b = D("30000") - billed("PO-2041")
    assert remaining_before_b == D("18000.00")          # only invoice A is prior
    remaining_before_c = remaining_before_b - D("10000.00")  # B passes
    assert remaining_before_c == D("8000.00")
    overrun = (D("9500.00") - remaining_before_c) / remaining_before_c
    assert overrun == D("0.1875")


def test_E2_implied_po_has_close_decoy() -> None:
    v2 = [p for p in POS.values() if p["vendor_id"] == "V002" and p["status"] == "open"]
    assert {p["po_number"] for p in v2} == {"PO-3010", "PO-3011"}
    target, decoy = POS["PO-3010"], POS["PO-3011"]
    assert "Acme Tower" in target["description"] and "Acme Tower" not in decoy["description"]
    assert D(target["total"]) == D("18000.00") and D(decoy["total"]) != D(target["total"])


def test_E3_original_exists_and_approved() -> None:
    orig = [r for r in PRIOR if r["invoice_number"] == "INV-1042"]
    assert len(orig) == 1 and orig[0]["vendor_id"] == "V008" and orig[0]["decision"] == "APPROVED"
    assert orig[0]["total"] == "7938.00"


def test_E5_vendor_has_bank_on_file() -> None:
    v = VENDORS["V010"]
    assert v["bank_iban"].startswith("GB00") and POS["PO-6001"]["currency"] == "GBP"


def test_H1_H2_E4_pos() -> None:
    assert POS["PO-1001"]["total"] == "4820.00" and billed("PO-1001") == 0
    assert POS["PO-1002"]["total"] == "10000.00" and POS["PO-1002"]["currency"] == "EUR"
    assert POS["PO-5002"]["total"] == "2640.00"


def test_blocked_and_hold_vendors_have_open_pos() -> None:
    assert POS["PO-7001"]["vendor_id"] == "V011" and VENDORS["V011"]["status"] == "blocked"
    assert POS["PO-7002"]["vendor_id"] == "V012" and VENDORS["V012"]["status"] == "on_hold"

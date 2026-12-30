"""Load data/seed/*.csv into the database. Reset wipes everything and reseeds."""
from __future__ import annotations

import csv
from datetime import date
from decimal import Decimal
from pathlib import Path

from sqlmodel import Session, SQLModel, select

from app.db import engine, init_db
from app.models import (PoLedgerPosting, PoLine, PriorInvoice, PurchaseOrder, Vendor, VendorBankAccount)
from app.settings import load_settings


def norm_invoice_number(s: str | None) -> str:
    if not s:
        return ""
    out = "".join(ch for ch in s.upper() if ch.isalnum())
    return out.lstrip("0") or out


def _rows(path: Path) -> list[dict[str, str]]:
    with path.open() as f:
        return list(csv.DictReader(f))


def seed(session: Session) -> None:
    d = load_settings().seed_dir
    for r in _rows(d / "vendors.csv"):
        session.add(Vendor(id=r["id"], name=r["name"], tax_id=r["tax_id"], email_domain=r["email_domain"],
                           status=r["status"], country=r["country"],
                           tolerance_override=_tol(r["tolerance_override"])))
        session.add(VendorBankAccount(vendor_id=r["id"], iban=r["bank_iban"] or None, last4=r["bank_last4"],
                                      bank_name=None, active=True))
    for r in _rows(d / "purchase_orders.csv"):
        session.add(PurchaseOrder(po_number=r["po_number"], vendor_id=r["vendor_id"], currency=r["currency"],
                                  total=Decimal(r["total"]), status=r["status"],
                                  po_date=date.fromisoformat(r["date"]), description=r["description"]))
    for r in _rows(d / "po_lines.csv"):
        session.add(PoLine(po_number=r["po_number"], line_no=int(r["line_no"]), description=r["description"],
                           quantity=Decimal(r["qty"]), unit_price=Decimal(r["unit_price"]),
                           amount=Decimal(r["amount"])))
    for r in _rows(d / "prior_invoices.csv"):
        session.add(PriorInvoice(
            vendor_id=r["vendor_id"], invoice_number=r["invoice_number"],
            invoice_number_norm=norm_invoice_number(r["invoice_number"]),
            invoice_date=date.fromisoformat(r["date"]), currency=r["currency"],
            net_total=Decimal(r["net_total"]), total=Decimal(r["total"]), po_number=r["po_number"],
            decision=r["decision"], source="seed", run_id=f"seed:{r['invoice_number']}"))
        if r["decision"] == "APPROVED":
            session.add(PoLedgerPosting(po_number=r["po_number"], run_id=f"seed:{r['invoice_number']}",
                                        amount=Decimal(r["net_total"]), source="seed"))
    session.commit()


def _tol(s: str) -> dict | None:
    if not s:
        return None
    k, v = s.split(":")
    return {k: v}


def reset_db() -> None:
    SQLModel.metadata.drop_all(engine)
    SQLModel.metadata.create_all(engine)
    with Session(engine) as s:
        seed(s)


def ensure_seeded() -> None:
    init_db()
    with Session(engine) as s:
        if s.exec(select(Vendor)).first() is None:
            seed(s)

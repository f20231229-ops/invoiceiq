"""Stage 4: canonical forms, recomputed arithmetic, net amount, missing critical fields."""
from __future__ import annotations

import re
from decimal import ROUND_HALF_UP, Decimal
from typing import Optional

from app.config_loader import Config
from app.pipeline.base import RunState, ok
from app.schemas import BankDetails, NormalisedInvoice, Stage, StageResult
from app.seed import norm_invoice_number

CENT = Decimal("0.01")


def q(x: Decimal) -> Decimal:
    return x.quantize(CENT, rounding=ROUND_HALF_UP)


def norm_po(ref: Optional[str]) -> Optional[str]:
    if not ref:
        return None
    s = re.sub(r"(?i)\b(purchase order|order|po|p\.o\.|no\.?|nr\.?|n\.º)\b", " ", ref)
    s = re.sub(r"[^A-Za-z0-9]", "", s).upper()
    return (s.lstrip("0") or s) or None


CRITICAL_ATTR = {"vendor_name": "vendor_name", "invoice_number": "invoice_number", "invoice_date": "invoice_date",
                 "total": "total", "currency": "currency"}


def normalise(ext, cfg: Config) -> NormalisedInvoice:  # ext: InvoiceExtraction | None
    if ext is None:
        return NormalisedInvoice(
            vendor_name=None, vendor_tax_id=None, invoice_number_raw=None, invoice_number_norm=None,
            invoice_date=None, currency=None, po_reference_norm=None, lines=[], subtotal=None, tax_amount=None,
            tax_inclusive=None, total=None, bank=BankDetails(),
            missing_critical=list(cfg.params("R13")["critical_fields"]))
    lines_sum = sum((ln.amount for ln in ext.lines), Decimal(0)) if ext.lines else None
    tol = cfg.dec("R09", "per_line_tolerance") * max(1, len(ext.lines))
    deltas: list[Decimal] = []
    expected_total = None
    if lines_sum is not None:
        if ext.tax_inclusive:
            expected_total = lines_sum
        else:
            expected_total = lines_sum + (ext.tax_amount or Decimal(0))
        if ext.total is not None:
            deltas.append(ext.total - expected_total)
        if ext.subtotal is not None and not ext.tax_inclusive:
            deltas.append(ext.subtotal - lines_sum)
    math_delta = max(deltas, key=abs) if deltas else None
    # net amount (decisions D9)
    tax = ext.tax_amount
    if ext.tax_inclusive and ext.total is not None and tax is not None:
        net = ext.total - tax
    elif ext.subtotal is not None:
        net = ext.subtotal
    elif lines_sum is not None and not ext.tax_inclusive:
        net = lines_sum
    elif ext.total is not None and tax is not None:
        net = ext.total - tax
    else:
        net = ext.total
    # per-line net
    line_nets: list[Decimal] = []
    rate: Optional[Decimal] = None
    if ext.tax_inclusive and ext.total is not None and tax is not None and (ext.total - tax) != 0:
        rate = tax / (ext.total - tax)
    for ln in ext.lines:
        if ext.tax_inclusive:
            r = ln.tax_rate if ln.tax_rate is not None else rate
            line_nets.append(q(ln.amount / (1 + r)) if r is not None else ln.amount)
        else:
            line_nets.append(ln.amount)
    n = NormalisedInvoice(
        vendor_name=ext.vendor_name, vendor_tax_id=ext.vendor_tax_id, invoice_number_raw=ext.invoice_number,
        invoice_number_norm=norm_invoice_number(ext.invoice_number) or None, invoice_date=ext.invoice_date,
        currency=ext.currency, po_reference_norm=norm_po(ext.po_reference), lines=ext.lines,
        subtotal=ext.subtotal, tax_amount=ext.tax_amount, tax_inclusive=ext.tax_inclusive, total=ext.total,
        bank=ext.bank, net_amount=net, line_nets=line_nets, extraction_notes=ext.notes,
        lines_sum=lines_sum, expected_total=expected_total, math_delta=math_delta,
        field_confidence={k: v.confidence for k, v in ext.field_meta.items()},
    )
    crit = cfg.params("R13")["critical_fields"]
    n.missing_critical = [f for f in crit
                          if getattr(ext, CRITICAL_ATTR[f], None) in (None, "", [])]
    return n


def run(st: RunState) -> StageResult:
    ext = st.ctx.extract.extraction if st.ctx.extract else None
    n = normalise(ext, st.cfg)
    st.ctx.normalised = n
    bits = []
    if n.net_amount is not None:
        bits.append(f"net {n.net_amount} {n.currency or ''}".strip())
    if n.math_delta is not None:
        bits.append(f"arithmetic difference {n.math_delta}")
    if n.missing_critical:
        bits.append("missing: " + ", ".join(n.missing_critical))
    return ok(Stage.NORMALISE, "; ".join(bits) or "normalised", {"normalised": n.model_dump(mode="json")})

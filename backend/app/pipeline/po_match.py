"""Stage 6: explicit PO lookup, else implied scoring with a visible runner-up."""
from __future__ import annotations

from decimal import Decimal

from sqlmodel import Session, select

from app.matching.po_score import amount_component, date_component, description_component
from app.models import PoLedgerPosting, PoLine, PurchaseOrder
from app.pipeline.base import RunState, ok
from app.pipeline.normalise import norm_po
from app.schemas import (PoCandidate, PoLedger, PoMatchMethod, PoMatchResult, PoStatus, Stage, StageResult)


def billed_to_date(session: Session, po_number: str, exclude_run: str | None = None) -> Decimal:
    rows = session.exec(select(PoLedgerPosting).where(PoLedgerPosting.po_number == po_number))
    return sum((r.amount for r in rows if r.run_id != exclude_run), Decimal(0))


def build_ledger(session: Session, po: PurchaseOrder, this_invoice: Decimal, exclude_run: str | None = None) -> PoLedger:
    billed = billed_to_date(session, po.po_number, exclude_run)
    before = po.total - billed
    return PoLedger(po_number=po.po_number, currency=po.currency, status=PoStatus(po.status), po_total=po.total,
                    billed_to_date=billed, this_invoice=this_invoice, remaining_before=before,
                    remaining_after=before - this_invoice)


def run(st: RunState) -> StageResult:
    n = st.ctx.normalised
    v = st.ctx.vendor
    assert n is not None and v is not None
    cfg, session = st.cfg, st.session
    this = n.net_amount or Decimal(0)
    res: PoMatchResult

    if n.po_reference_norm:
        pos = {norm_po(p.po_number): p for p in session.exec(select(PurchaseOrder))}
        po = pos.get(n.po_reference_norm)
        if po is None:
            res = PoMatchResult(method=PoMatchMethod.NONE, explicit_ref=n.po_reference_norm,
                                note=f"PO reference '{n.po_reference_norm}' does not exist")
        else:
            res = PoMatchResult(method=PoMatchMethod.EXPLICIT, po_number=po.po_number, po_vendor_id=po.vendor_id,
                                score=1.0, explicit_ref=n.po_reference_norm,
                                ledger=build_ledger(session, po, this, st.exclude_run))
    elif v.vendor_id:
        w = {k: float(Decimal(str(x))) for k, x in cfg.params("R05")["weights"].items()}
        window = int(cfg.params("R05")["implied_date_window_days"])
        floor = float(cfg.dec("R05", "implied_candidate_floor"))
        inv_text = " ".join([ln.description for ln in n.lines] + [n.extraction_notes or ""]).strip()
        cands: list[tuple[PoCandidate, PurchaseOrder]] = []
        for po in session.exec(select(PurchaseOrder).where(PurchaseOrder.vendor_id == v.vendor_id,
                                                           PurchaseOrder.status == "open")):
            lines = list(session.exec(select(PoLine).where(PoLine.po_number == po.po_number)))
            remaining = po.total - billed_to_date(session, po.po_number, st.exclude_run)
            comps = {
                "amount": amount_component(this, remaining, po.total, [l.amount for l in lines]),
                "description": description_component(inv_text, po.description or "", [l.description for l in lines]),
                "date_window": date_component(n.invoice_date, po.po_date, window),
                "currency": 1.0 if (n.currency and n.currency == po.currency) else 0.0,
            }
            score = sum(w[k] * comps[k] for k in w)
            cands.append((PoCandidate(po_number=po.po_number, score=round(min(1.0, score), 3),
                                      components={k: round(x, 3) for k, x in comps.items()},
                                      remaining_balance=remaining), po))
        cands.sort(key=lambda c: -c[0].score)
        if cands and cands[0][0].score >= floor:
            best, po = cands[0]
            runner = cands[1][0] if len(cands) > 1 else None
            margin = best.score - (runner.score if runner else 0.0)
            res = PoMatchResult(method=PoMatchMethod.IMPLIED, po_number=po.po_number, po_vendor_id=po.vendor_id,
                                score=best.score, runner_up=runner, candidates=[c for c, _ in cands[:4]],
                                margin=round(margin, 3), ledger=build_ledger(session, po, this, st.exclude_run))
        else:
            res = PoMatchResult(method=PoMatchMethod.NONE, candidates=[c for c, _ in cands[:4]],
                                note="No open PO for this vendor scored above the minimum")
    else:
        res = PoMatchResult(method=PoMatchMethod.NONE, note="No PO reference and the vendor is not known")
    st.ctx.po = res
    if res.method == PoMatchMethod.NONE:
        msg = res.note or "No PO found"
    elif res.method == PoMatchMethod.EXPLICIT:
        msg = f"Explicit reference {res.po_number}, remaining {res.ledger.remaining_before if res.ledger else '?'}"
    else:
        ru = f", runner-up {res.runner_up.po_number} {res.runner_up.score}" if res.runner_up else ""
        msg = f"Implied match {res.po_number} (score {res.score}{ru})"
    return ok(Stage.PO_MATCH, msg, res.model_dump(mode="json"))

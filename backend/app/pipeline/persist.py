"""Stage 10: the only stage with side effects (decision rows, PO ledger, audit log)."""
from __future__ import annotations

from datetime import datetime, timezone
from decimal import Decimal

from sqlmodel import Session, select

from app.models import AuditLog, DecisionRow, Invoice, PoLedgerPosting, PriorInvoice, Run
from app.pipeline.base import RunState, ok
from app.schemas import DecisionType, Stage, StageResult
from app.seed import norm_invoice_number


def post_to_ledger(session: Session, run_id: str, source: str) -> bool:
    """Idempotent per (po, run). Used by auto-approval and by a human approval in the review queue."""
    run = session.get(Run, run_id)
    ctx = (run.context or {}) if run else {}
    po = (ctx.get("po") or {})
    ledger = po.get("ledger")
    if not ledger:
        return False
    exists = session.exec(select(PoLedgerPosting).where(PoLedgerPosting.po_number == ledger["po_number"],
                                                        PoLedgerPosting.run_id == run_id)).first()
    if exists:
        return False
    session.add(PoLedgerPosting(po_number=ledger["po_number"], run_id=run_id, amount=Decimal(ledger["this_invoice"]),
                                source=source))
    session.add(AuditLog(actor="system" if source == "auto" else source, event="ledger_posted", run_id=run_id,
                         detail={"po": ledger["po_number"], "amount": ledger["this_invoice"]}))
    return True


def audit(session: Session, actor: str, event: str, run_id: str | None, detail: dict) -> None:
    session.add(AuditLog(actor=actor, event=event, run_id=run_id, detail=detail))


def run(st: RunState) -> StageResult:
    c, d, s = st.ctx, st.ctx.decision, st.session
    assert d is not None and c.ingest is not None
    n = c.normalised
    run_row = s.get(Run, st.run_id)
    assert run_row is not None
    now = datetime.now(timezone.utc)
    s.add(DecisionRow(run_id=st.run_id, decision=d.decision.value, reason_codes=[x.value for x in d.reason_codes],
                      rationale=d.rationale, rule_trace=[r.model_dump(mode="json") for r in d.rule_trace],
                      evidence=[e.model_dump(mode="json") for e in d.evidence], confidence=d.confidence,
                      next_action=d.next_action.model_dump(mode="json"), security_flag=d.security_flag,
                      config_version=d.config_version))
    s.add(Invoice(run_id=st.run_id, sha256=c.ingest.sha256, file_path=c.ingest.file_path,
                  vendor_id=c.vendor.vendor_id if c.vendor else None,
                  invoice_number_norm=n.invoice_number_norm if n else None, invoice_date=n.invoice_date if n else None,
                  currency=n.currency if n else None, total=n.total if n else None,
                  extraction=c.extract.extraction.model_dump(mode="json") if c.extract and c.extract.extraction else None))
    if c.vendor and c.vendor.vendor_id and n and n.invoice_number_norm:
        s.add(PriorInvoice(vendor_id=c.vendor.vendor_id, invoice_number=n.invoice_number_raw or "",
                           invoice_number_norm=n.invoice_number_norm, invoice_date=n.invoice_date, currency=n.currency,
                           net_total=n.net_amount, total=n.total, po_number=c.po.po_number if c.po else None,
                           decision=d.decision.value, source="run", run_id=st.run_id))
    run_row.system_decision = d.decision.value
    run_row.final_decision = d.decision.value
    run_row.reason_codes = [x.value for x in d.reason_codes]
    run_row.security_flag = d.security_flag
    run_row.vendor_id = c.vendor.vendor_id if c.vendor else None
    run_row.vendor_name = (c.vendor.matched_name if c.vendor and c.vendor.matched_name else (n.vendor_name if n else None))
    run_row.invoice_number = n.invoice_number_raw if n else None
    run_row.total = n.total if n else None
    run_row.currency = n.currency if n else None
    run_row.config_version = d.config_version
    run_row.llm_mode = st.llm.mode
    run_row.context = c.model_dump(mode="json")
    s.flush()
    posted = False
    if d.decision == DecisionType.APPROVED and c.po and c.po.ledger:
        posted = post_to_ledger(s, st.run_id, "auto")
    audit(s, "system", "decision", st.run_id, {"decision": d.decision.value,
                                               "reason_codes": [x.value for x in d.reason_codes],
                                               "config_version": d.config_version, "ledger_posted": posted})
    s.commit()
    return ok(Stage.PERSIST, "Saved decision and audit entry" + ("; PO ledger updated" if posted else ""),
              {"ledger_posted": posted})

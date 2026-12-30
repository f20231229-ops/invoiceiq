from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal
from typing import Iterable, Optional

from sqlmodel import Session, select

from app.config_loader import Config
from app.models import PoLine, PurchaseOrder, Vendor
from app.schemas import (IngestResult, InvoiceExtraction, NormalisedInvoice, PoMatchResult, ReasonCode,
                         RuleResult, RuleStatus, Severity, TriageResult, VendorCheckResult)


def m(x: Optional[Decimal]) -> str:
    return "n/a" if x is None else f"{x:,.2f}"


def pct(x: Decimal) -> str:
    return f"{x:.2f}%"


@dataclass
class RuleContext:
    run_id: str
    cfg: Config
    session: Session
    today: date
    ingest: Optional[IngestResult]
    triage: Optional[TriageResult]
    extraction: Optional[InvoiceExtraction]
    n: NormalisedInvoice
    vendor: VendorCheckResult
    po: PoMatchResult
    results: dict[str, RuleResult] = field(default_factory=dict)

    @property
    def po_row(self) -> Optional[PurchaseOrder]:
        return self.session.get(PurchaseOrder, self.po.po_number) if self.po.po_number else None

    def po_lines(self) -> list[PoLine]:
        if not self.po.po_number:
            return []
        return list(self.session.exec(select(PoLine).where(PoLine.po_number == self.po.po_number)
                                      .order_by(PoLine.line_no)))  # type: ignore[arg-type]

    def vendor_row(self) -> Optional[Vendor]:
        return self.session.get(Vendor, self.vendor.vendor_id) if self.vendor.vendor_id else None

    @property
    def currency(self) -> str:
        return self.n.currency or ""


def _num(v):
    """Scores are floats upstream. Rule results carry Decimal only (no float anywhere in the trace)."""
    return Decimal(str(round(v, 3))) if isinstance(v, float) else v


def result(rc: RuleContext, rid: str, status: RuleStatus, message: str, *, observed=None, threshold=None,
           unit: Optional[str] = None, codes: Iterable[ReasonCode] = (), severity: Optional[Severity] = None) -> RuleResult:
    r = rc.cfg.rule(rid)
    sev = severity or Severity(r.get("severity", "medium"))
    if status in (RuleStatus.PASS, RuleStatus.SKIP) and severity is None:
        sev = Severity.INFO
    return RuleResult(rule_id=rid, name=r["name"], status=status, severity=sev, observed=_num(observed),
                      threshold=_num(threshold), unit=unit, message=message, reason_codes=list(codes))

from decimal import Decimal

from app.rules.base import RuleContext, m, pct, result
from app.schemas import PoMatchMethod, ReasonCode, RuleStatus

ID = "R08"


def run(rc: RuleContext):
    n, po = rc.n, rc.po
    if po.method == PoMatchMethod.NONE or po.ledger is None or n.net_amount is None:
        return result(rc, ID, RuleStatus.SKIP, "Needs a PO and an invoice amount")
    tol = rc.cfg.dec(ID, "tolerance_pct")
    lg = po.ledger
    limit = lg.po_total * (1 + tol)
    cumulative = lg.billed_to_date + n.net_amount
    cur = rc.currency
    if cumulative <= limit:
        return result(rc, ID, RuleStatus.PASS,
                      f"Billed so far {m(lg.billed_to_date)} plus this invoice {m(n.net_amount)} = {m(cumulative)}, within the PO total of {m(lg.po_total)} {cur}",
                      observed=cumulative, threshold=limit, unit=cur)
    over = n.net_amount - lg.remaining_before
    over_pct = (over / lg.remaining_before * 100) if lg.remaining_before > 0 else Decimal(0)
    tail = f", over the remaining {m(lg.remaining_before)} by {m(over)} ({pct(over_pct)})" if lg.remaining_before > 0 else \
        f", and nothing is left on the PO (remaining {m(lg.remaining_before)})"
    return result(rc, ID, RuleStatus.FAIL,
                  f"Billed so far {m(lg.billed_to_date)} plus this invoice {m(n.net_amount)} = {m(cumulative)}, above the PO total of {m(lg.po_total)} {cur}{tail}",
                  observed=cumulative, threshold=limit, unit=cur, codes=[ReasonCode.PO_OVER_BALANCE])

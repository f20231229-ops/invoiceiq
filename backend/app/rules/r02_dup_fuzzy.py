from datetime import timedelta

from sqlmodel import select

from app.matching.fuzzy import edit_distance
from app.models import PriorInvoice
from app.rules.base import RuleContext, m, result
from app.schemas import ReasonCode, RuleStatus

ID = "R02"


def run(rc: RuleContext):
    p = rc.cfg.params(ID)
    r01 = rc.results.get("R01")
    if r01 and r01.status.value == "fail":
        return result(rc, ID, RuleStatus.SKIP, "An exact duplicate was already found")
    n, v = rc.n, rc.vendor
    if not v.vendor_id or n.total is None:
        return result(rc, ID, RuleStatus.SKIP, "Needs a known vendor and an invoice total to look for near-duplicates")
    window = int(p["date_window_days"])
    maxd = int(p["max_number_edit_distance"])
    for prior in rc.session.exec(select(PriorInvoice).where(PriorInvoice.vendor_id == v.vendor_id,
                                                            PriorInvoice.run_id != rc.run_id)):  # type: ignore[arg-type]
        same_amount = prior.total == n.total or (n.net_amount is not None and prior.net_total == n.net_amount)
        if not same_amount:
            continue
        if n.invoice_date and prior.invoice_date and abs((n.invoice_date - prior.invoice_date).days) > window:
            continue
        a, b = n.invoice_number_norm, prior.invoice_number_norm
        if a and b:
            d = edit_distance(a, b)
            if d > maxd or d == 0:
                continue
            why = f"invoice number {n.invoice_number_raw} is {d} edit(s) from {prior.invoice_number}"
        elif p["treat_missing_number_as_match"]:
            why = "the invoice number is missing"
        else:
            continue
        days = abs((n.invoice_date - prior.invoice_date).days) if n.invoice_date and prior.invoice_date else None
        gap = f", {days} days apart" if days is not None else ""
        return result(rc, ID, RuleStatus.FAIL,
                      f"Looks like a resubmission of {prior.invoice_number}: same vendor, same total {m(prior.total)}{gap}, {why}",
                      observed=days, threshold=window, unit="days", codes=[ReasonCode.DUP_FUZZY])
    return result(rc, ID, RuleStatus.PASS, f"No earlier invoice from this vendor with the same total within {window} days",
                  threshold=window, unit="days")

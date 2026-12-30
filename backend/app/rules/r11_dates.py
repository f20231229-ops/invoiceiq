from datetime import timedelta

from app.rules.base import RuleContext, result
from app.schemas import PoMatchMethod, ReasonCode, RuleStatus

ID = "R11"


def run(rc: RuleContext):
    d = rc.n.invoice_date
    if d is None:
        return result(rc, ID, RuleStatus.SKIP, "No invoice date to check")
    p = rc.cfg.params(ID)
    age = (rc.today - d).days
    if d > rc.today and not p["allow_future"]:
        return result(rc, ID, RuleStatus.FAIL, f"Invoice date {d.isoformat()} is {-age} days in the future (today is {rc.today.isoformat()})",
                      observed=age, threshold=0, unit="days", codes=[ReasonCode.DATE_INVALID])
    if age > int(p["max_age_days"]):
        return result(rc, ID, RuleStatus.FAIL, f"Invoice date {d.isoformat()} is {age} days old, older than the {p['max_age_days']}-day limit",
                      observed=age, threshold=int(p["max_age_days"]), unit="days", codes=[ReasonCode.DATE_INVALID])
    po_date = None
    if p["must_not_precede_po_date"] and rc.po.method != PoMatchMethod.NONE and rc.po_row:
        po_date = rc.po_row.po_date
        if po_date and d < po_date:
            return result(rc, ID, RuleStatus.FAIL, f"Invoice date {d.isoformat()} is before the PO date {po_date.isoformat()}",
                          observed=d.isoformat(), threshold=po_date.isoformat(), codes=[ReasonCode.DATE_INVALID])
    return result(rc, ID, RuleStatus.PASS, f"Invoice date {d.isoformat()} is {age} days old, within the {p['max_age_days']}-day limit",
                  observed=age, threshold=int(p["max_age_days"]), unit="days")

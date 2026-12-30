from app.rules.base import RuleContext, result
from app.schemas import PoMatchMethod, ReasonCode, RuleStatus

ID = "R06"


def run(rc: RuleContext):
    if rc.po.method == PoMatchMethod.NONE or not rc.po.ledger:
        return result(rc, ID, RuleStatus.SKIP, "No PO to check")
    st = rc.po.ledger.status.value
    if st in rc.cfg.params(ID)["allowed_statuses"]:
        return result(rc, ID, RuleStatus.PASS, f"{rc.po.po_number} is {st}", observed=st, threshold="open")
    return result(rc, ID, RuleStatus.FAIL, f"{rc.po.po_number} is {st}, not open", observed=st, threshold="open",
                  codes=[ReasonCode.PO_NOT_OPEN])

from app.rules.base import RuleContext, result
from app.schemas import PoMatchMethod, ReasonCode, RuleStatus

ID = "R10"


def run(rc: RuleContext):
    if rc.po.method == PoMatchMethod.NONE or rc.po.ledger is None or not rc.n.currency:
        return result(rc, ID, RuleStatus.SKIP, "Needs a PO and an invoice currency")
    pc = rc.po.ledger.currency
    if pc == rc.n.currency:
        return result(rc, ID, RuleStatus.PASS, f"Invoice and PO are both in {pc}", observed=rc.n.currency, threshold=pc)
    return result(rc, ID, RuleStatus.FAIL, f"The invoice is in {rc.n.currency} but the PO is in {pc}",
                  observed=rc.n.currency, threshold=pc, codes=[ReasonCode.CURRENCY_MISMATCH])

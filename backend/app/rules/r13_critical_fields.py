from app.rules.base import RuleContext, result
from app.schemas import ReasonCode, RuleStatus

ID = "R13"


def run(rc: RuleContext):
    if rc.extraction is None:
        return result(rc, ID, RuleStatus.FAIL, "The invoice could not be read into the required fields", observed="unreadable", threshold="all critical fields", codes=[ReasonCode.UNREADABLE])
    missing = rc.n.missing_critical
    if missing:
        names = ", ".join(x.replace("_", " ") for x in missing)
        return result(rc, ID, RuleStatus.FAIL, f"Missing critical field(s): {names}", observed=len(missing), threshold=0,
                      codes=[ReasonCode.MISSING_FIELDS])
    return result(rc, ID, RuleStatus.PASS, "Vendor, invoice number, date, total and currency are all present", observed=0, threshold=0)

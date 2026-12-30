from app.rules.base import RuleContext, result
from app.schemas import ReasonCode, RuleStatus, Severity, VendorStatus

ID = "R03"


def run(rc: RuleContext):
    v = rc.vendor
    if v.status == VendorStatus.APPROVED:
        return result(rc, ID, RuleStatus.PASS, f"{v.matched_name} is an approved vendor", observed="approved", threshold="approved")
    if v.status == VendorStatus.ON_HOLD:
        return result(rc, ID, RuleStatus.FAIL, f"{v.matched_name} is on hold in the vendor master", observed="on_hold",
                      threshold="approved", codes=[ReasonCode.VENDOR_ON_HOLD], severity=Severity.MEDIUM)
    if v.status == VendorStatus.BLOCKED:
        return result(rc, ID, RuleStatus.FAIL, f"{v.matched_name} is blocked in the vendor master", observed="blocked",
                      threshold="approved", codes=[ReasonCode.VENDOR_BLOCKED], severity=Severity.HIGH)
    name = rc.n.vendor_name or "The sender"
    return result(rc, ID, RuleStatus.FAIL, f"{name} is not in the vendor master (best match score {v.match_score:.2f})",
                  observed="unknown", threshold="approved", codes=[ReasonCode.VENDOR_UNKNOWN], severity=Severity.HIGH)

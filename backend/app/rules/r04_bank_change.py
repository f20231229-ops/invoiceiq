from app.rules.base import RuleContext, result
from app.schemas import ReasonCode, RuleStatus

ID = "R04"


def run(rc: RuleContext):
    v = rc.vendor
    if not v.vendor_id:
        return result(rc, ID, RuleStatus.SKIP, "Vendor is not known, so there are no bank details to compare")
    if v.bank_matches_master is None:
        return result(rc, ID, RuleStatus.SKIP, "No bank details on the invoice")
    exp = ", ".join(v.bank_expected_last4) or "none"
    if v.bank_matches_master:
        return result(rc, ID, RuleStatus.PASS, f"Bank account ending {v.bank_observed_last4} matches the vendor master",
                      observed=v.bank_observed_last4, threshold=exp)
    return result(rc, ID, RuleStatus.FAIL,
                  f"Bank account ending {v.bank_observed_last4} on the invoice is not on file for {v.matched_name} (on file: ending {exp})",
                  observed=v.bank_observed_last4, threshold=exp, codes=[ReasonCode.BANK_CHANGE])

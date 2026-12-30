from app.rules.base import RuleContext, result
from app.schemas import PoMatchMethod, ReasonCode, RuleStatus

ID = "R05"


def run(rc: RuleContext):
    p, po = rc.cfg.params(ID), rc.po
    auto = rc.cfg.dec(ID, "implied_auto_min_score")
    margin_min = rc.cfg.dec(ID, "implied_min_margin_over_runner_up")
    if po.method == PoMatchMethod.NONE:
        return result(rc, ID, RuleStatus.FAIL, (po.note or "No matching PO was found") + ".", observed=None,
                      threshold=float(auto), codes=[ReasonCode.PO_NOT_FOUND])
    if po.method == PoMatchMethod.EXPLICIT:
        if rc.vendor.vendor_id and po.po_vendor_id != rc.vendor.vendor_id:
            return result(rc, ID, RuleStatus.FAIL,
                          f"{po.po_number} belongs to a different vendor than {rc.vendor.matched_name}",
                          observed=po.po_vendor_id, threshold=rc.vendor.vendor_id, codes=[ReasonCode.PO_NOT_FOUND])
        return result(rc, ID, RuleStatus.PASS, f"{po.po_number} found from the printed reference", observed=1.0, threshold=1.0)
    score, margin = po.score or 0.0, po.margin or 0.0
    ru = f"; runner-up {po.runner_up.po_number} scored {po.runner_up.score:.2f}" if po.runner_up else ""
    desc = (f"No PO number on the invoice. Best candidate {po.po_number} scored {score:.2f}, "
            f"{margin:.2f} ahead of the next{ru}")
    if score >= float(auto) and margin >= float(margin_min):
        return result(rc, ID, RuleStatus.PASS, desc + ". Strong enough to accept without review",
                      observed=score, threshold=float(auto))
    return result(rc, ID, RuleStatus.FAIL,
                  desc + f". Needs a person to confirm (minimum score {float(auto):.2f}, minimum lead {float(margin_min):.2f})",
                  observed=score, threshold=float(auto), codes=[ReasonCode.PO_IMPLIED])

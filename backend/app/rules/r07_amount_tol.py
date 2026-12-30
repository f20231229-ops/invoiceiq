from decimal import Decimal

from app.matching.fuzzy import text_score
from app.rules.base import RuleContext, m, pct, result
from app.schemas import PoMatchMethod, ReasonCode, RuleStatus, Severity

ID = "R07"
LINE_MATCH_MIN = 0.70


def _expected(rc: RuleContext, net: Decimal, remaining: Decimal, review_pct: Decimal):
    """Decisions D11: full balance, else matching PO lines, else the remaining balance."""
    if remaining > 0 and abs(net - remaining) <= review_pct * remaining:
        return remaining, "the PO remaining balance"
    po_lines = rc.po_lines()
    if rc.n.lines and po_lines:
        total, used = Decimal(0), []
        for ln in rc.n.lines:
            best = max(po_lines, key=lambda pl: text_score(ln.description, pl.description))
            if text_score(ln.description, best.description) < LINE_MATCH_MIN:
                break
            if ln.quantity is not None and best.unit_price is not None:
                total += ln.quantity * best.unit_price
            else:
                total += best.amount
            used.append(best.description)
        else:
            return total, "the matching PO line(s): " + "; ".join(dict.fromkeys(used))
    po_total = rc.po.ledger.po_total if rc.po.ledger else net
    return (remaining if remaining > 0 else po_total), "the PO remaining balance (no PO line matched)"


def run(rc: RuleContext):
    n, po = rc.n, rc.po
    if po.method == PoMatchMethod.NONE or po.ledger is None or n.net_amount is None:
        return result(rc, ID, RuleStatus.SKIP, "Needs a PO and an invoice amount")
    p = rc.cfg.params(ID)
    floor, auto_pct, review_pct = Decimal(str(p["abs_floor"])), Decimal(str(p["auto_pct"])), Decimal(str(p["review_pct"]))
    ov = (rc.vendor_row().tolerance_override if rc.vendor_row() else None) or {}
    ov = {**p.get("per_vendor_override", {}).get(rc.vendor.vendor_id or "", {}), **ov}
    floor = Decimal(str(ov.get("abs_floor", floor)))
    auto_pct = Decimal(str(ov.get("auto_pct", auto_pct)))
    review_pct = Decimal(str(ov.get("review_pct", review_pct)))
    net = n.net_amount
    expected, basis = _expected(rc, net, po.ledger.remaining_before, review_pct)
    delta = abs(net - expected)
    auto_limit = max(floor, auto_pct * expected)
    review_limit = max(auto_limit, review_pct * expected)
    pc = (delta / expected * 100) if expected else Decimal(0)
    cur = rc.currency
    core = f"Invoice net {m(net)} {cur} vs expected {m(expected)} ({basis}): difference {m(delta)} ({pct(pc)})"
    if delta <= auto_limit:
        codes = [ReasonCode.WITHIN_TOLERANCE] if (delta > 0 and p.get("within_auto_note")) else []
        return result(rc, ID, RuleStatus.PASS, f"{core}, inside the automatic limit of {m(auto_limit)}",
                      observed=delta, threshold=auto_limit, unit=cur, codes=codes)
    if delta <= review_limit:
        return result(rc, ID, RuleStatus.WARN, f"{core}, above the automatic limit of {m(auto_limit)} but within the review limit of {m(review_limit)}",
                      observed=delta, threshold=auto_limit, unit=cur, codes=[ReasonCode.AMOUNT_TOLERANCE])
    return result(rc, ID, RuleStatus.FAIL, f"{core}, above the review limit of {m(review_limit)}",
                  observed=delta, threshold=auto_limit, unit=cur, codes=[ReasonCode.AMOUNT_TOLERANCE], severity=Severity.HIGH)

from app.rules.base import RuleContext, m, result
from app.schemas import ReasonCode, RuleStatus

ID = "R09"


def run(rc: RuleContext):
    n = rc.n
    if n.math_delta is None:
        return result(rc, ID, RuleStatus.SKIP, "Not enough figures on the invoice to recompute the total")
    tol = rc.cfg.dec(ID, "per_line_tolerance") * max(1, len(n.lines))
    if abs(n.math_delta) <= tol:
        return result(rc, ID, RuleStatus.PASS, f"Lines and tax add up to the printed total (difference {m(abs(n.math_delta))})",
                      observed=abs(n.math_delta), threshold=tol, unit=rc.currency)
    return result(rc, ID, RuleStatus.FAIL,
                  f"The figures do not add up: lines {m(n.lines_sum)} with tax give {m(n.expected_total)}, but the printed total is {m(n.total)} (difference {m(abs(n.math_delta))})",
                  observed=abs(n.math_delta), threshold=tol, unit=rc.currency, codes=[ReasonCode.MATH_MISMATCH])

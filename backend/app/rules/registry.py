from __future__ import annotations

from app.rules import (r01_dup_exact, r02_dup_fuzzy, r03_vendor_status, r04_bank_change, r05_po_exists,
                       r06_po_status, r07_amount_tol, r08_cum_balance, r09_math, r10_currency, r11_dates,
                       r12_confidence, r13_critical_fields, r14_injection, r15_line_match)
from app.rules.base import RuleContext, result
from app.schemas import RuleResult, RuleStatus

REGISTRY = [r01_dup_exact, r02_dup_fuzzy, r03_vendor_status, r04_bank_change, r05_po_exists, r06_po_status,
            r07_amount_tol, r08_cum_balance, r09_math, r10_currency, r11_dates, r12_confidence,
            r13_critical_fields, r14_injection, r15_line_match]


def evaluate(rc: RuleContext) -> list[RuleResult]:
    out: list[RuleResult] = []
    for mod in REGISTRY:
        if not rc.cfg.enabled(mod.ID):
            res = result(rc, mod.ID, RuleStatus.SKIP, "Switched off in the rules configuration")
        else:
            res = mod.run(rc)
        rc.results[mod.ID] = res
        out.append(res)
    return out

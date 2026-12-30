from app.rules.base import RuleContext, result
from app.schemas import ReasonCode, RuleStatus

ID = "R14"


def run(rc: RuleContext):
    f = rc.triage.injection_findings if rc.triage else []
    if not f:
        return result(rc, ID, RuleStatus.PASS, "No instruction-like text found in the document", observed=0, threshold=0)
    hit = [x for x in f if x.targets_system] if rc.cfg.params(ID)["require_system_targeting"] else f
    snippet = f[0].snippet[:110]
    bank = " It also announces new bank details." if any(x.mentions_bank_change for x in f) else ""
    if hit:
        return result(rc, ID, RuleStatus.FAIL, f"The document contains text that tries to instruct the system: \"{snippet}\". It was ignored.{bank}",
                      observed=len(hit), threshold=0, codes=[ReasonCode.INJECTION_DETECTED])
    return result(rc, ID, RuleStatus.WARN, f"Instruction-like wording found but not aimed at the system: \"{snippet}\"", observed=len(f), threshold=0)

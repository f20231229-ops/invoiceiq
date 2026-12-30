from app.rules.base import RuleContext, result
from app.schemas import ReasonCode, RuleStatus

ID = "R12"


def run(rc: RuleContext):
    if rc.extraction is None:
        return result(rc, ID, RuleStatus.SKIP, "Nothing was extracted")
    p = rc.cfg.params(ID)
    floor = float(rc.cfg.dec(ID, "floor"))
    meta = rc.extraction.field_meta
    low = {k: meta[k].confidence for k in p["critical_fields"] if k in meta and meta[k].confidence < floor}
    lowest = min((meta[k].confidence for k in p["critical_fields"] if k in meta), default=None)
    if low:
        txt = ", ".join(f"{k.replace('_', ' ')} {v:.2f}" for k, v in sorted(low.items()))
        return result(rc, ID, RuleStatus.FAIL, f"Low reading confidence: {txt} (minimum {floor:.2f})",
                      observed=min(low.values()), threshold=floor, codes=[ReasonCode.LOW_CONFIDENCE])
    return result(rc, ID, RuleStatus.PASS,
                  f"All critical fields were read with confidence of at least {floor:.2f}" + (f" (lowest {lowest:.2f})" if lowest is not None else ""),
                  observed=lowest, threshold=floor)

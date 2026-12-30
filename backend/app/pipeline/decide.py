"""Stage 8: deterministic precedence table from decision_policy.yaml. No model call."""
from __future__ import annotations

from app.config_loader import Config
from app.pipeline.base import RunState, ok
from app.schemas import (Decision, DecisionType, Evidence, NextAction, PipelineContext, ReasonCode, RuleResult,
                         RuleStatus, Stage, StageResult)

EVIDENCE_FIELDS = ["vendor_name", "invoice_number", "invoice_date", "po_reference", "total", "currency",
                   "subtotal", "tax_amount", "vendor_tax_id"]


def _evidence(ctx: PipelineContext) -> list[Evidence]:
    ext = ctx.extract.extraction if ctx.extract else None
    if ext is None:
        return []
    out = []
    for f in EVIDENCE_FIELDS:
        fm = ext.field_meta.get(f)
        val = getattr(ext, f, None)
        if fm is None or val is None:
            continue
        out.append(Evidence(field=f, value=str(val), page=fm.page, bbox=fm.bbox, text_span=fm.text_span,
                            confidence=fm.confidence))
    return out


def _confidence(ctx: PipelineContext) -> float:
    vals: list[float] = []
    ext = ctx.extract.extraction if ctx.extract else None
    if ext is None:
        return 0.0
    crit = [fm.confidence for k, fm in ext.field_meta.items() if k in ("vendor_name", "invoice_number", "invoice_date", "total", "currency")]
    if crit:
        vals.append(min(crit))
    if ctx.vendor and ctx.vendor.vendor_id:
        vals.append(ctx.vendor.match_score)
    if ctx.po and ctx.po.score is not None:
        vals.append(ctx.po.score)
    return round(min(vals), 2) if vals else 0.0


def decide_from(rules: list[RuleResult], cfg: Config, ctx: PipelineContext) -> Decision:
    policy = cfg.policy
    emitted: list[ReasonCode] = []
    notes: list[ReasonCode] = []
    for r in rules:
        for c in r.reason_codes:
            if r.status in (RuleStatus.FAIL, RuleStatus.WARN):
                if c not in emitted:
                    emitted.append(c)
            elif c.value in policy["default"].get("note_codes", []) and c not in notes:
                notes.append(c)
    steps = policy["precedence"]
    step_of = {c: s["step"] for s in steps for c in s["when_any"]}
    chosen = next((s for s in steps if any(c.value in s["when_any"] for c in emitted)), None)
    emitted.sort(key=lambda c: step_of.get(c.value, 99))
    if chosen is None:
        outcome = DecisionType(policy["default"]["outcome"])
        action = NextAction(**policy["default"]["next_action"])
        codes = notes
        step_no = len(steps) + 1
        security = False
    else:
        matched = [c.value for c in emitted if c.value in chosen["when_any"]]
        ov = chosen.get("outcome_overrides", {})
        out_name = chosen["outcome"]
        if matched and all(m in ov for m in matched):
            out_name = ov[matched[0]]
            if out_name.startswith("@"):
                out_name = policy[out_name[1:]]
        outcome = DecisionType(out_name)
        action = NextAction(**chosen["next_action"])
        codes = emitted
        step_no = chosen["step"]
        security = bool(chosen.get("security_flag"))
    if action.kind == "route_to_reviewer" and action.target:
        action.target = policy.get("review_queues", {}).get(action.target, action.target)
    return Decision(decision=outcome, reason_codes=codes, rule_trace=rules, evidence=_evidence(ctx),
                    confidence=_confidence(ctx), next_action=action, config_version=cfg.version,
                    decided_by_precedence_step=step_no, security_flag=security)


def run(st: RunState) -> StageResult:
    d = decide_from(st.ctx.rules, st.cfg, st.ctx)
    st.ctx.decision = d
    codes = ", ".join(c.value for c in d.reason_codes) or "none"
    return ok(Stage.DECIDE, f"{d.decision.value} (policy step {d.decided_by_precedence_step}); reasons: {codes}",
              {"decision": d.decision.value, "reason_codes": [c.value for c in d.reason_codes],
               "step": d.decided_by_precedence_step, "next_action": d.next_action.model_dump(mode="json"),
               "confidence": d.confidence})

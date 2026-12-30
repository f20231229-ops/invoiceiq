"""Stage 7: run every rule, emit one RuleResult each (skips included)."""
from __future__ import annotations

from app.pipeline.base import RunState, ok
from app.rules.base import RuleContext
from app.rules.registry import evaluate
from app.schemas import Stage, StageResult
from app.settings import today


def build_rule_context(st: RunState) -> RuleContext:
    c = st.ctx
    assert c.normalised and c.vendor and c.po
    return RuleContext(run_id=st.run_id, cfg=st.cfg, session=st.session, today=today(st.settings), ingest=c.ingest,
                       triage=c.triage, extraction=c.extract.extraction if c.extract else None, n=c.normalised,
                       vendor=c.vendor, po=c.po)


def run(st: RunState) -> StageResult:
    rules = evaluate(build_rule_context(st))
    st.ctx.rules = rules
    cnt = {s: sum(1 for r in rules if r.status.value == s) for s in ("pass", "warn", "fail", "skip")}
    msg = f"{cnt['pass']} passed, {cnt['fail']} failed, {cnt['warn']} warnings, {cnt['skip']} skipped"
    return ok(Stage.RULES, msg, {"rule_trace": [r.model_dump(mode="json") for r in rules], "counts": cnt})

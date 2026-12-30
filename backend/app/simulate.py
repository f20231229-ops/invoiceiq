"""What-if: re-evaluate a stored run (stages 4 to 8) under the current or modified rules. Persists nothing."""
from __future__ import annotations

from pathlib import Path

from sqlmodel import Session

from app.config_loader import Config, _deep_merge, load_config, validate
from app.llm.client import LLMClient
from app.models import Run
from app.pipeline import decide, normalise, po_match, rules_engine, vendor_check
from app.pipeline.base import RunState
from app.schemas import PipelineContext
from app.settings import load_settings


def config_with(extra_rules_overrides: dict | None) -> Config:
    cfg = load_config()
    if extra_rules_overrides:
        cfg.rules = _deep_merge(cfg.rules, {"rules": extra_rules_overrides})
        validate(cfg.rules, cfg.policy)
        cfg.version = cfg.version + "+whatif"
    return cfg


def simulate(session: Session, run_id: str, extra_rules_overrides: dict | None = None) -> dict:
    run = session.get(Run, run_id)
    if run is None or not run.context:
        raise KeyError(run_id)
    cfg = config_with(extra_rules_overrides)
    old = PipelineContext.model_validate(run.context)
    ctx = PipelineContext(run_id=run_id, config_version=cfg.version, ingest=old.ingest, triage=old.triage, extract=old.extract)
    s = load_settings()
    st = RunState(run_id=run_id, ctx=ctx, cfg=cfg, settings=s, llm=LLMClient(s), session=session,
                  pdf_path=Path(run.file_path), file_name=run.file_name, exclude_run=run_id)
    for fn in (normalise.run, vendor_check.run, po_match.run, rules_engine.run, decide.run):
        fn(st)
    d = ctx.decision
    assert d is not None
    before = {r["rule_id"]: r for r in (run.context.get("rules") or [])}
    changed = []
    for r in d.rule_trace:
        b = before.get(r.rule_id)
        if b and (b["status"] != r.status.value or b["message"] != r.message):
            changed.append({"rule_id": r.rule_id, "name": r.name, "before": b["status"], "after": r.status.value,
                            "message": r.message})
    return {"decision": d.decision.value, "reason_codes": [c.value for c in d.reason_codes],
            "original_decision": run.system_decision, "original_reason_codes": run.reason_codes,
            "changed": d.decision.value != run.system_decision, "rules_changed": changed,
            "rule_trace": [r.model_dump(mode="json") for r in d.rule_trace], "config_version": cfg.version}

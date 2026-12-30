"""Stage loop: runs the 10 stages, writes one event per transition, isolates errors.

A failed stage never ends in approval. It ends in NEEDS_REVIEW (PIPELINE_ERROR) or INFO_REQUESTED (UNREADABLE).
Events are stored in the database. The SSE endpoint reads them from there.
"""
from __future__ import annotations

import logging
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from typing import Callable

from sqlmodel import Session, select

from app.config_loader import Config, load_config
from app.db import engine
from app.llm.client import LLMClient
from app.models import AuditLog, Run, RunEventRow
from app.pipeline import (decide, explain, extract, normalise, persist, po_match, rules_engine, triage,
                          vendor_check)
from app.pipeline.base import RunState, StageFailure
from app.pipeline.ingest import ingest
from app.schemas import (Decision, DecisionType, EventStatus, IngestResult, PipelineContext, ReasonCode, RuleResult,
                         RuleStatus, Severity, Stage, StageResult)
from app.settings import Settings, load_settings

log = logging.getLogger("invoiceiq.runner")
_pool = ThreadPoolExecutor(max_workers=4, thread_name_prefix="run")

STAGES: list[tuple[Stage, Callable[[RunState], StageResult]]] = [
    (Stage.TRIAGE, triage.run), (Stage.EXTRACT, extract.run), (Stage.NORMALISE, normalise.run),
    (Stage.VENDOR_CHECK, vendor_check.run), (Stage.PO_MATCH, po_match.run), (Stage.RULES, rules_engine.run),
    (Stage.DECIDE, decide.run), (Stage.EXPLAIN, explain.run), (Stage.PERSIST, persist.run),
]
PRE_DECISION = {Stage.TRIAGE, Stage.EXTRACT, Stage.NORMALISE, Stage.VENDOR_CHECK, Stage.PO_MATCH, Stage.RULES}


class Emitter:
    def __init__(self, session: Session, run_id: str) -> None:
        self.s, self.run_id = session, run_id
        self.seq = (session.exec(select(RunEventRow).where(RunEventRow.run_id == run_id)).all().__len__())

    def __call__(self, stage: Stage, status: EventStatus, summary: str, payload: dict | None = None,
                 duration_ms: int | None = None) -> None:
        self.s.add(RunEventRow(run_id=self.run_id, seq=self.seq, ts=datetime.now(timezone.utc), stage=stage.value,
                               status=status.value, summary=summary, payload=payload or {}, duration_ms=duration_ms))
        self.s.commit()
        self.seq += 1


def safe_decision(st: RunState, stage: Stage, message: str, kind: str) -> Decision:
    """Terminal state after a stage failure. Never APPROVED."""
    unreadable = kind == "INFO_REQUESTED"
    code = ReasonCode.UNREADABLE if unreadable else ReasonCode.PIPELINE_ERROR
    trace = [RuleResult(rule_id="R99", name="PIPELINE", status=RuleStatus.FAIL, severity=Severity.HIGH,
                        observed=stage.value, threshold="no errors", message=f"The {stage.value} stage could not finish: {message}",
                        reason_codes=[code])]
    step = next(s for s in st.cfg.policy["precedence"] if code.value in s["when_any"])
    from app.schemas import NextAction
    return Decision(decision=DecisionType(step["outcome"]), reason_codes=[code], rule_trace=trace, evidence=[],
                    confidence=0.0, next_action=NextAction(**step["next_action"]), config_version=st.cfg.version,
                    decided_by_precedence_step=step["step"])


def execute(run_id: str, ing: IngestResult, settings: Settings | None = None, cfg: Config | None = None,
            allow_live: bool = True) -> None:
    settings = settings or load_settings()
    cfg = cfg or load_config(settings.config_dir)
    t_run = time.monotonic()
    with Session(engine) as session:
        run_row = session.get(Run, run_id)
        assert run_row is not None
        run_row.config_version = cfg.version
        session.commit()
        ctx = PipelineContext(run_id=run_id, config_version=cfg.version, ingest=ing)
        st = RunState(run_id=run_id, ctx=ctx, cfg=cfg, settings=settings, llm=LLMClient(settings, allow_live=allow_live), session=session,
                      pdf_path=__import__("pathlib").Path(ing.file_path), file_name=ing.file_name)
        emit = Emitter(session, run_id)
        failed: str | None = None
        paced = 0.0
        for stage, fn in STAGES:
            if settings.stage_pace_ms:
                time.sleep(settings.stage_pace_ms / 1000)
                paced += settings.stage_pace_ms / 1000
            if failed and stage in PRE_DECISION:
                emit(stage, EventStatus.STARTED, "Skipped")
                emit(stage, EventStatus.COMPLETED, "Skipped because an earlier stage failed", {"skipped": True}, 0)
                continue
            emit(stage, EventStatus.STARTED, f"{stage.value} started")
            t0 = time.monotonic()
            try:
                if stage == Stage.DECIDE and failed:
                    raise StageFailure(failed)  # replaced below by the safe decision
                res = fn(st)
                if not res.ok:
                    raise StageFailure(res.summary, res.error.safe_terminal if res.error else "NEEDS_REVIEW")
                emit(stage, EventStatus.COMPLETED, res.summary, res.payload, int((time.monotonic() - t0) * 1000))
            except StageFailure as ex:
                ms = int((time.monotonic() - t0) * 1000)
                if stage == Stage.DECIDE and failed:
                    d = safe_decision(st, st.ctx.error.stage if st.ctx.error else stage, failed, st.ctx.error.safe_terminal if st.ctx.error else "NEEDS_REVIEW")
                    st.ctx.decision = d
                    emit(stage, EventStatus.COMPLETED, f"{d.decision.value}: stopped safely after an error", {"decision": d.decision.value, "reason_codes": [c.value for c in d.reason_codes]}, ms)
                    continue
                failed = str(ex)
                from app.schemas import StageError
                st.ctx.error = StageError(stage=stage, error_type="StageFailure", message=str(ex),
                                          safe_terminal=ex.safe_terminal)  # type: ignore[arg-type]
                emit(stage, EventStatus.FAILED, str(ex), {"error": str(ex)}, ms)
            except Exception as ex:  # noqa: BLE001 (any stage bug must end in a safe state, never an approval)
                ms = int((time.monotonic() - t0) * 1000)
                log.exception("stage %s crashed", stage.value)
                session.rollback()
                failed = f"{type(ex).__name__}: {ex}"
                from app.schemas import StageError
                st.ctx.error = StageError(stage=stage, error_type=type(ex).__name__, message=str(ex)[:300],
                                          safe_terminal="NEEDS_REVIEW")
                emit(stage, EventStatus.FAILED, f"{type(ex).__name__}: {str(ex)[:200]}", {"error": str(ex)[:300]}, ms)
                if stage in (Stage.EXPLAIN, Stage.PERSIST) and st.ctx.decision is None:
                    continue
                if stage == Stage.PERSIST:
                    run_row = session.get(Run, run_id)
                    if run_row:
                        run_row.status = "errored"
                        session.commit()
                    return
                if stage == Stage.EXPLAIN:
                    failed = None  # decision stands, rationale falls back to the template
                    from app.pipeline.explain import _decision_block, template_rationale
                    st.ctx.decision.rationale = template_rationale(_decision_block(st.ctx.decision))  # type: ignore[union-attr]
        run_row = session.get(Run, run_id)
        if run_row and run_row.status == "running":
            run_row.status = "completed"
            run_row.duration_ms = int((time.monotonic() - t_run - paced) * 1000)
            session.commit()


def start_run(session: Session, data: bytes, file_name: str, settings: Settings | None = None,
              sample_name: str | None = None, background: bool = True, allow_live: bool = True) -> tuple[str, IngestResult]:
    settings = settings or load_settings()
    t0 = time.monotonic()
    ing = ingest(session, data, file_name, settings, sample_name)
    em = Emitter(session, ing.run_id)
    em(Stage.INGEST, EventStatus.STARTED, "Received file")
    note = f"{ing.page_count} page(s), sha256 {ing.sha256[:10]}"
    if ing.prior_run_id_same_hash:
        note += f"; this exact file was already processed in run {ing.prior_run_id_same_hash}"
    em(Stage.INGEST, EventStatus.COMPLETED, note, {"sha256": ing.sha256, "pages": ing.page_count,
                                                  "prior_run_id_same_hash": ing.prior_run_id_same_hash},
       int((time.monotonic() - t0) * 1000))
    if background:
        _pool.submit(execute, ing.run_id, ing, settings, None, allow_live)
    else:
        execute(ing.run_id, ing, settings, None, allow_live)
    return ing.run_id, ing

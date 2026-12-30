from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Optional

from sqlmodel import Session

from app.config_loader import Config
from app.llm.client import LLMClient
from app.schemas import PipelineContext, Stage, StageError, StageResult
from app.settings import Settings


class StageFailure(Exception):
    """A stage cannot continue. The runner turns this into a safe terminal state, never an approval."""

    def __init__(self, message: str, safe_terminal: str = "NEEDS_REVIEW") -> None:
        super().__init__(message)
        self.safe_terminal = safe_terminal


@dataclass
class RunState:
    run_id: str
    ctx: PipelineContext
    cfg: Config
    settings: Settings
    llm: LLMClient
    session: Session
    pdf_path: Path
    file_name: str
    text_pages: list[str] = field(default_factory=list)
    llm_notes: dict[str, Any] = field(default_factory=dict)  # provider/model/served per call, for the UI
    exclude_run: str | None = None  # simulate: ignore this run's own ledger posting


def ok(stage: Stage, summary: str, payload: Optional[dict] = None) -> StageResult:
    return StageResult(stage=stage, ok=True, summary=summary, payload=payload or {})


def fail(stage: Stage, summary: str, err_type: str, safe: str = "NEEDS_REVIEW") -> StageResult:
    return StageResult(stage=stage, ok=False, summary=summary,
                       error=StageError(stage=stage, error_type=err_type, message=summary, safe_terminal=safe))  # type: ignore[arg-type]

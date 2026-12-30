"""Stage 2: native vs scanned, text quality, injection scan on raw text."""
from __future__ import annotations

import pymupdf

from app.pipeline.base import RunState, ok
from app.schemas import DocKind, Stage, StageResult, TriageResult
from app.security.injection import scan_text


def run(st: RunState) -> StageResult:
    findings = []
    pages_text: list[str] = []
    with pymupdf.open(st.pdf_path) as doc:
        for i, page in enumerate(doc, 1):
            t = page.get_text("text") or ""
            pages_text.append(t)
            findings += scan_text(t, i)
    st.text_pages = pages_text
    per_page = [len(t.strip()) for t in pages_text]
    with_text = sum(1 for n in per_page if n >= 80)
    if with_text == 0:
        kind, route, quality = DocKind.SCANNED, "vision", 0.0
    elif with_text < len(per_page):
        kind, route, quality = DocKind.MIXED, "vision", 0.5
    else:
        kind, route = DocKind.NATIVE, "text"
        quality = min(1.0, (sum(per_page) / len(per_page)) / 400)
    st.ctx.triage = TriageResult(kind=kind, text_quality=round(quality, 2), route=route,  # type: ignore[arg-type]
                                 injection_findings=findings)
    msg = f"{kind.value} document, route: {route}"
    if findings:
        msg += f", {len(findings)} instruction-like pattern(s) found"
    return ok(Stage.TRIAGE, msg, {"kind": kind.value, "route": route, "text_quality": round(quality, 2),
                                  "injection_findings": [f.model_dump(mode="json") for f in findings]})

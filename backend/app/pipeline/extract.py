"""Stage 3: LLM extraction into InvoiceExtraction, one repair retry, evidence boxes computed by code."""
from __future__ import annotations

import json
import re
from decimal import Decimal
from pathlib import Path
from typing import Any

import pymupdf
from pydantic import ValidationError

from app.llm.types import LLMError, LLMRequest
from app.pipeline.base import RunState, StageFailure, ok
from app.schemas import (BBox, ExtractionSource, ExtractResult, InvoiceExtraction, Stage, StageResult)
from app.security.injection import scan_text

PROMPTS = Path(__file__).resolve().parents[1] / "llm" / "prompts"
MONEY_TOP = ("subtotal", "tax_amount", "total")
CRITICAL_META = ("vendor_name", "invoice_number", "invoice_date", "total", "po_reference", "currency")
AMOUNT_FIELDS = {"subtotal", "tax_amount", "total"}


def _money(v: Any) -> Any:
    if not isinstance(v, str):
        return v
    s = re.sub(r"[^0-9.,\-]", "", v)
    if not s:
        return None
    if "," in s and "." in s:
        s = s.replace(".", "").replace(",", ".") if s.rfind(",") > s.rfind(".") else s.replace(",", "")
    elif "," in s:
        s = s.replace(",", ".") if re.search(r",\d{1,2}$", s) else s.replace(",", "")
    return s


def parse_json(text: str) -> dict:
    a, b = text.find("{"), text.rfind("}")
    if a < 0 or b < a:
        raise ValueError("no JSON object in the response")
    data = json.loads(text[a: b + 1], parse_float=Decimal)
    if not isinstance(data, dict):
        raise ValueError("response is not a JSON object")
    return data


def clean(data: dict, source: ExtractionSource) -> dict:
    """Light, lossless-or-rejecting clean-up of common model formatting slips. No value is invented."""
    d = dict(data)
    for k in MONEY_TOP:
        if k in d:
            d[k] = _money(d[k])
    for ln in d.get("lines") or []:
        if isinstance(ln, dict):
            for k in ("quantity", "unit_price", "amount"):
                if k in ln:
                    ln[k] = _money(ln[k])
            r = ln.get("tax_rate")
            if isinstance(r, (int, float, Decimal)) and Decimal(str(r)) > 1:
                ln["tax_rate"] = Decimal(str(r)) / 100
            if isinstance(ln.get("tax_rate"), str):
                ln["tax_rate"] = _money(ln["tax_rate"])
    if isinstance(d.get("currency"), str):
        d["currency"] = d["currency"].strip().upper()
    bank = d.get("bank") or {}
    if isinstance(bank, dict):
        if isinstance(bank.get("iban"), str):
            bank["iban"] = re.sub(r"\s+", "", bank["iban"]).upper() or None
        l4 = bank.get("account_last4")
        if l4 is not None:
            digits = re.sub(r"\D", "", str(l4))
            bank["account_last4"] = digits[-4:] if len(digits) >= 4 else None
        d["bank"] = bank
    mf = d.get("missing_fields") or []
    d["missing_fields"] = [{"field": m, "reason": "not present"} if isinstance(m, str) else m for m in mf]
    meta = {}
    for k, v in (d.get("field_meta") or {}).items():
        if not isinstance(v, dict):
            continue
        try:
            conf = float(v.get("confidence", 0.5))
        except (TypeError, ValueError):
            conf = 0.5
        meta[k] = {"confidence": min(1.0, max(0.0, conf)), "page": int(v.get("page") or 1),
                   "text_span": v.get("text_span") if isinstance(v.get("text_span"), str) else None,
                   "source": source.value}
    d["field_meta"] = meta
    return d


def _render(path: Path, max_pages: int = 3, fast: bool = False) -> tuple[bytes, ...]:
    """Use compact JPEG for live vision scans; keep PNG for replay mode cache-key compatibility."""
    out = []
    scale = 1.25 if fast else 1.6
    with pymupdf.open(path) as doc:
        for page in list(doc)[:max_pages]:
            pix = page.get_pixmap(matrix=pymupdf.Matrix(scale, scale), alpha=False)
            out.append(pix.tobytes("jpeg", jpg_quality=75) if fast else pix.tobytes("png"))
    return tuple(out)


def locate_evidence(ext: InvoiceExtraction, path: Path) -> list[str]:
    """Compute bboxes by searching the text layer. Cap confidence where the quoted text is not in the document."""
    notes: list[str] = []
    with pymupdf.open(path) as doc:
        for key, fm in ext.field_meta.items():
            candidates = [c for c in (fm.text_span, _value_str(ext, key)) if c]
            found = None
            pages = [fm.page - 1] + [i for i in range(doc.page_count) if i != fm.page - 1]
            for needle in candidates:
                for pi in pages:
                    if not 0 <= pi < doc.page_count:
                        continue
                    rects = doc[pi].search_for(needle)
                    if rects:
                        r = rects[-1] if key in AMOUNT_FIELDS else rects[0]
                        pr = doc[pi].rect
                        found = (pi + 1, BBox(x0=max(0, r.x0 / pr.width), y0=max(0, r.y0 / pr.height),
                                              x1=min(1, r.x1 / pr.width), y1=min(1, r.y1 / pr.height)))
                        break
                if found:
                    break
            if found:
                fm.page, fm.bbox = found
            elif key in CRITICAL_META:
                fm.confidence = min(fm.confidence, 0.5)
                notes.append(f"{key}: quoted text not found in the document")
    return notes


def _cap_blurry_scan_confidence(ext: InvoiceExtraction, images: tuple[bytes, ...]) -> None:
    """Cap critical field confidence on degraded/blurry live scans so R12 flags them reliably."""
    try:
        import io
        from PIL import Image, ImageFilter, ImageStat
    except ImportError:
        return
    lap = ImageFilter.Kernel((3, 3), [0, 1, 0, 1, -4, 1, 0, 1, 0], scale=1, offset=128)
    scores = []
    for raw in images:
        with Image.open(io.BytesIO(raw)) as im:
            scores.append(ImageStat.Stat(im.convert("L").filter(lap)).stddev[0])
    if scores and min(scores) < 15.5:
        for k in CRITICAL_META:
            fm = ext.field_meta.get(k)
            if fm is not None:
                fm.confidence = min(fm.confidence, 0.70)


def _value_str(ext: InvoiceExtraction, key: str) -> str | None:
    v = getattr(ext, key, None)
    return None if v is None else str(v)


def run(st: RunState) -> StageResult:
    tri = st.ctx.triage
    assert tri is not None and st.ctx.ingest is not None
    system = (PROMPTS / "extract_system.md").read_text()
    tmpl = (PROMPTS / "extract_user.md").read_text()
    vision = tri.route != "text"
    if vision:
        images = _render(st.pdf_path, fast=(st.llm.mode == "live"))
        user = tmpl.replace("{{SOURCE_NOTE}}", "The document is attached as page images.").replace(
            "{{DOCUMENT}}", f"(see the {len(images)} attached page image(s))")
        source = ExtractionSource.VISION
    else:
        images = ()
        doc_text = "\n".join(f"--- page {i} ---\n{t.strip()}" for i, t in enumerate(st.text_pages, 1))
        user = tmpl.replace("{{SOURCE_NOTE}}", "The text below was read from the PDF text layer.").replace(
            "{{DOCUMENT}}", doc_text)
        source = ExtractionSource.TEXT

    ext: InvoiceExtraction | None = None
    last_err = ""
    attempts = 0
    resp = None
    for attempt in (1, 2):
        attempts = attempt
        u = user if attempt == 1 else (
            user + f"\n\nYour previous reply was rejected: {last_err}\nReturn the corrected JSON object only.")
        try:
            resp = st.llm.complete(LLMRequest(task="extract", system=system, user=u,
                                              file_hash=st.ctx.ingest.sha256, images=images))
        except LLMError as ex:
            raise StageFailure(f"The model could not be reached: {ex}") from ex
        try:
            ext = InvoiceExtraction.model_validate(clean(parse_json(resp.text), source))
            break
        except (ValueError, ValidationError) as ex:
            last_err = str(ex)[:400]
            print(f"[EXTRACT] attempt {attempt} validation failed: {last_err}", flush=True)
            ext = None
    assert resp is not None
    print(f"[EXTRACT] route={'vision' if vision else 'text'} attempts={attempts} model={resp.model} served={resp.served}", flush=True)
    st.llm_notes["extract"] = {"provider": resp.provider, "model": resp.model, "served": resp.served}
    if ext is None:
        st.ctx.extract = ExtractResult(extraction=None, source=source, attempts=attempts,
                                       llm_mode=resp.served, unreadable_reason=f"model output failed validation: {last_err}")
        return ok(Stage.EXTRACT, "Could not read the invoice into the required format", {"unreadable": True,
                                                                                         "reason": last_err})
    grounding: list[str] = []
    if not vision:
        grounding = locate_evidence(ext, st.pdf_path)
    elif resp.served == "live" and images:
        _cap_blurry_scan_confidence(ext, images)
    # second injection pass on what the model reported (covers scans, where there is no text layer)
    blob = " \n".join(filter(None, [ext.notes, ext.payment_terms, *(ln.description for ln in ext.lines)]))
    seen = {(f.pattern_id) for f in tri.injection_findings}
    for f in scan_text(blob):
        if f.pattern_id not in seen:
            tri.injection_findings.append(f)
    st.ctx.extract = ExtractResult(extraction=ext, source=source, attempts=attempts, llm_mode=resp.served)
    st.llm_notes["grounding"] = grounding
    n = sum(1 for fm in ext.field_meta.values() if fm.bbox)
    msg = (f"Read {len([k for k in ext.field_meta])} fields via {'vision' if vision else 'text'} "
           f"({resp.provider}:{resp.model}, {resp.served})")
    if grounding:
        msg += f"; {len(grounding)} not found in text"
    return ok(Stage.EXTRACT, msg, {"extraction": ext.model_dump(mode="json"), "provider": resp.provider,
                                   "model": resp.model, "served": resp.served, "attempts": attempts,
                                   "fields_with_evidence_box": n, "grounding_warnings": grounding})
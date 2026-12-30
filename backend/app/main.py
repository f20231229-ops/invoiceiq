"""FastAPI app: runs, live events (SSE), review queue, dashboard, rules, master data."""
from __future__ import annotations

import asyncio
import hashlib
import json
import os
import shutil
from collections import Counter, defaultdict
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from decimal import Decimal
from pathlib import Path
from typing import AsyncIterator, Optional

import pymupdf
import yaml
from fastapi import Depends, FastAPI, File, HTTPException, Query, Request, UploadFile
from fastapi.responses import FileResponse, Response, StreamingResponse
from pydantic import BaseModel, Field
from sqlmodel import Session, select

from app import access
from app.config_loader import ConfigError, load_config, validate
from app.llm.client import LLMClient
from app.db import engine, get_session
from app.models import (AuditLog, ConfigVersion, DecisionRow, PoLedgerPosting, PoLine, PurchaseOrder, ReviewAction,
                        Run, RunEventRow, Vendor)
from app.pipeline.ingest import BadUpload, check_pdf_bytes
from app.pipeline.persist import audit, post_to_ledger
from app.pipeline.runner import start_run
from app.seed import ensure_seeded, reset_db
from app.settings import DATA_DIR, load_settings, today
from app.simulate import simulate

MANUAL_MINUTES = 6  # stated assumption: minutes of manual handling per invoice


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    ensure_seeded()
    with Session(engine) as s:
        record_config_version(s)
    yield


app = FastAPI(title="InvoiceIQ", version="0.1.0", lifespan=lifespan)


def record_config_version(s: Session) -> str:
    cfg = load_config()
    if s.get(ConfigVersion, cfg.version) is None:
        d = cfg_dir()
        ov = d / "overrides.yaml"
        s.add(ConfigVersion(version=cfg.version, rules_yaml=(d / "rules.yaml").read_text() + ("\n# overrides\n" + ov.read_text() if ov.is_file() else ""),
                            policy_yaml=(d / "decision_policy.yaml").read_text()))
        s.commit()
    return cfg.version


def cfg_dir() -> Path:
    return load_settings().config_dir


def _json(v):  # Decimal-safe
    return str(v) if isinstance(v, Decimal) else v


# ------------------------------------------------------------------ health
@app.get("/api/health")
def health(s: Session = Depends(get_session)) -> dict:
    st = load_settings()
    cache = len(list(st.replay_cache_dir.glob("*.json"))) if st.replay_cache_dir.is_dir() else 0
    return {"status": "ok", "service": "invoiceiq", "version": app.version,
            "llm": {"provider": st.llm_provider, "mode": st.llm_mode, "model": st.llm_model,
                    "vision_model": st.llm_vision_model, "has_key": st.has_key, "cache_entries": cache},
            "access": {"passphrase_required": access.required()},
            "limits": {"max_upload_mb": st.max_upload_mb, "max_pages": st.max_pages},
            "as_of_date": today(st).isoformat(), "config_version": load_config().version,
            "runs": int(s.exec(select(__import__("sqlalchemy").func.count()).select_from(Run)).one())}


# ------------------------------------------------------------------ samples
def _samples() -> list[dict]:
    out = []
    for p in sorted((DATA_DIR / "ground_truth").glob("*.json")):
        g = json.loads(p.read_text())
        out.append({"name": g["name"], "folder": g["folder"], "scenario": g["scenario"], "title": g["title"],
                    "blurb": g["blurb"], "scanned": g["scanned"], "pages": g["pages"],
                    "expected_decision": g["expected"]["decision"]})
    rank = {"happy": 0, "edge": 1, "eval": 2}
    return sorted(out, key=lambda x: (rank[x["folder"]], x["name"]))


@app.get("/api/samples")
def samples() -> list[dict]:
    return _samples()


@app.post("/api/runs/sample/{name}")
def run_sample(name: str, s: Session = Depends(get_session), live: bool = Depends(access.live_allowed)) -> dict:
    match = next((x for x in _samples() if x["name"] == name), None)
    if match is None:
        raise HTTPException(404, "Unknown sample")
    path = DATA_DIR / "invoices" / match["folder"] / f"{name}.pdf"
    run_id, ing = start_run(s, path.read_bytes(), f"{name}.pdf", sample_name=name, allow_live=live)
    return {"run_id": run_id, "duplicate_of": ing.prior_run_id_same_hash}


@app.middleware("http")
async def limit_upload_size(request: Request, call_next):
    """Refuse oversized uploads from the Content-Length header, before the body is read."""
    if request.method == "POST" and request.url.path == "/api/runs":
        limit = (load_settings().max_upload_mb + 1) * 1024 * 1024
        cl = request.headers.get("content-length")
        if cl and cl.isdigit() and int(cl) > limit:
            from fastapi.responses import JSONResponse
            return JSONResponse({"detail": f"The file is larger than the {load_settings().max_upload_mb} MB limit."}, status_code=413)
    return await call_next(request)


@app.post("/api/runs")
async def upload(file: UploadFile = File(...), s: Session = Depends(get_session),
                 live: bool = Depends(access.live_allowed)) -> dict:
    st = load_settings()
    limit = st.max_upload_mb * 1024 * 1024
    chunks, size = [], 0
    while chunk := await file.read(1024 * 1024):
        size += len(chunk)
        if size > limit:
            raise HTTPException(413, f"The file is larger than the {st.max_upload_mb} MB limit.")
        chunks.append(chunk)
    data = b"".join(chunks)
    try:
        check_pdf_bytes(data, st)
    except BadUpload as ex:
        raise HTTPException(415 if "not a PDF" in str(ex) else 413, str(ex)) from ex
    client = LLMClient(st, allow_live=live)
    if not client.live_possible and not client.has_recorded_extraction(hashlib.sha256(data).hexdigest()):
        raise HTTPException(422, access.recorded_only_message())
    try:
        run_id, ing = start_run(s, data, file.filename or "upload.pdf", allow_live=live)
    except BadUpload as ex:
        raise HTTPException(400, str(ex)) from ex
    return {"run_id": run_id, "duplicate_of": ing.prior_run_id_same_hash}


@app.post("/api/access/check")
def access_check(_: None = Depends(access.require_admin)) -> dict:
    return {"ok": True}


# ------------------------------------------------------------------ runs
def _run_summary(r: Run) -> dict:
    return {"id": r.id, "created_at": r.created_at.isoformat(), "file_name": r.file_name, "status": r.status,
            "decision": r.final_decision, "system_decision": r.system_decision, "reviewed": r.reviewed,
            "vendor_id": r.vendor_id, "vendor_name": r.vendor_name, "invoice_number": r.invoice_number,
            "total": _json(r.total), "currency": r.currency, "reason_codes": r.reason_codes or [],
            "security_flag": r.security_flag, "duration_ms": r.duration_ms, "llm_mode": r.llm_mode,
            "sample_name": r.sample_name}


@app.get("/api/runs")
def list_runs(decision: Optional[str] = None, vendor: Optional[str] = None, q: Optional[str] = None,
              date_from: Optional[str] = None, date_to: Optional[str] = None,
              limit: int = Query(200, le=1000), s: Session = Depends(get_session)) -> list[dict]:
    rows = s.exec(select(Run).order_by(Run.created_at.desc())).all()  # type: ignore[attr-defined]
    out = []
    for r in rows:
        if decision and r.final_decision != decision:
            continue
        if vendor and vendor.lower() not in (r.vendor_name or "").lower() and vendor != r.vendor_id:
            continue
        if q and q.lower() not in " ".join(filter(None, [r.file_name, r.invoice_number, r.vendor_name, r.id])).lower():
            continue
        if date_from and r.created_at.date().isoformat() < date_from:
            continue
        if date_to and r.created_at.date().isoformat() > date_to:
            continue
        out.append(_run_summary(r))
        if len(out) >= limit:
            break
    return out


@app.get("/api/runs/{run_id}")
def get_run(run_id: str, s: Session = Depends(get_session)) -> dict:
    r = s.get(Run, run_id)
    if r is None:
        raise HTTPException(404, "Run not found")
    d = s.get(DecisionRow, run_id)
    events = s.exec(select(RunEventRow).where(RunEventRow.run_id == run_id).order_by(RunEventRow.seq)).all()  # type: ignore[arg-type]
    reviews = s.exec(select(ReviewAction).where(ReviewAction.run_id == run_id).order_by(ReviewAction.created_at)).all()  # type: ignore[arg-type]
    audits = s.exec(select(AuditLog).where(AuditLog.run_id == run_id).order_by(AuditLog.id)).all()  # type: ignore[arg-type]
    return {
        "run": _run_summary(r),
        "decision": None if d is None else {
            "decision": d.decision, "reason_codes": d.reason_codes, "rationale": d.rationale, "rule_trace": d.rule_trace,
            "evidence": d.evidence, "confidence": d.confidence, "next_action": d.next_action,
            "security_flag": d.security_flag, "config_version": d.config_version},
        "context": r.context,
        "events": [_event(e) for e in events],
        "reviews": [{"reviewer": x.reviewer, "action": x.action, "note": x.note, "created_at": x.created_at.isoformat()} for x in reviews],
        "audit": [{"ts": a.ts.isoformat(), "actor": a.actor, "event": a.event, "detail": a.detail} for a in audits],
    }


def _event(e: RunEventRow) -> dict:
    return {"run_id": e.run_id, "seq": e.seq, "ts": e.ts.isoformat(), "stage": e.stage, "status": e.status,
            "summary": e.summary, "payload": e.payload, "duration_ms": e.duration_ms}


@app.get("/api/runs/{run_id}/events")
async def run_events(run_id: str, after: int = -1) -> StreamingResponse:
    def _exists() -> bool:
        with Session(engine) as s:
            return s.get(Run, run_id) is not None

    if not await asyncio.to_thread(_exists):
        raise HTTPException(404, "Run not found")

    def _poll(last_seq: int) -> tuple[list[tuple[int, dict]], bool]:
        with Session(engine) as s:
            rows = s.exec(select(RunEventRow).where(RunEventRow.run_id == run_id, RunEventRow.seq > last_seq)
                          .order_by(RunEventRow.seq)).all()  # type: ignore[arg-type]
            run = s.get(Run, run_id)
            done = run is not None and run.status in ("completed", "errored")
            return [(e.seq, _event(e)) for e in rows], done

    async def gen() -> AsyncIterator[str]:
        last = after
        idle = 0
        while True:
            rows, done = await asyncio.to_thread(_poll, last)
            for seq, payload in rows:
                last = seq
                yield f"id: {seq}\nevent: stage\ndata: {json.dumps(payload)}\n\n"
            if done and not rows:
                yield "event: end\ndata: {}\n\n"
                return
            idle = 0 if rows else idle + 1
            if idle > 1800:  # ~10 minutes
                return
            await asyncio.sleep(0.35)

    return StreamingResponse(gen(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


@app.get("/api/runs/{run_id}/file")
def run_file(run_id: str, s: Session = Depends(get_session)) -> FileResponse:
    r = s.get(Run, run_id)
    if r is None or not Path(r.file_path).is_file():
        raise HTTPException(404, "File not found")
    return FileResponse(r.file_path, media_type="application/pdf", filename=r.file_name)


@app.get("/api/runs/{run_id}/page/{page}.png")
def run_page(run_id: str, page: int, s: Session = Depends(get_session)) -> Response:
    """Server-rendered page image. The UI overlays evidence boxes on it, so scans and native PDFs behave alike."""
    r = s.get(Run, run_id)
    if r is None or not Path(r.file_path).is_file():
        raise HTTPException(404, "File not found")
    with pymupdf.open(r.file_path) as doc:
        if not 1 <= page <= doc.page_count:
            raise HTTPException(404, "No such page")
        png = doc[page - 1].get_pixmap(matrix=pymupdf.Matrix(1.8, 1.8), alpha=False).tobytes("png")
    return Response(png, media_type="image/png", headers={"Cache-Control": "private, max-age=3600"})


class SimulateBody(BaseModel):
    rules_overrides: Optional[dict] = None


@app.post("/api/runs/{run_id}/simulate")
def simulate_run(run_id: str, body: SimulateBody, s: Session = Depends(get_session)) -> dict:
    try:
        return simulate(s, run_id, body.rules_overrides)
    except KeyError as ex:
        raise HTTPException(404, "Run not found or has no stored context") from ex
    except ConfigError as ex:
        raise HTTPException(400, str(ex)) from ex


# ------------------------------------------------------------------ review
class ReviewBody(BaseModel):
    action: str = Field(pattern="^(approve|reject|request_info)$")
    note: str = Field(min_length=3, max_length=1000)
    reviewer: str = Field(default="AP reviewer", max_length=80)


@app.get("/api/review/queue")
def review_queue(s: Session = Depends(get_session)) -> list[dict]:
    rows = s.exec(select(Run).where(Run.system_decision == "NEEDS_REVIEW", Run.reviewed == False)  # noqa: E712
                  .order_by(Run.created_at.desc())).all()  # type: ignore[attr-defined]
    out = []
    for r in rows:
        d = s.get(DecisionRow, r.id)
        out.append({**_run_summary(r), "rationale": d.rationale if d else "", "next_action": d.next_action if d else {},
                    "confidence": d.confidence if d else None})
    return out


@app.post("/api/runs/{run_id}/review")
def review(run_id: str, body: ReviewBody, s: Session = Depends(get_session)) -> dict:
    r = s.get(Run, run_id)
    if r is None:
        raise HTTPException(404, "Run not found")
    if r.system_decision != "NEEDS_REVIEW" or r.reviewed:
        raise HTTPException(409, "Only unreviewed NEEDS_REVIEW runs can be reviewed")
    new = {"approve": "APPROVED", "reject": "REJECTED", "request_info": "INFO_REQUESTED"}[body.action]
    s.add(ReviewAction(run_id=run_id, reviewer=body.reviewer, action=body.action, note=body.note))
    r.reviewed, r.final_decision = True, new
    posted = False
    if body.action == "approve":
        posted = post_to_ledger(s, run_id, "review")
    audit(s, body.reviewer, "review_" + body.action, run_id, {"note": body.note, "system_decision": r.system_decision,
                                                              "final_decision": new, "ledger_posted": posted})
    s.commit()
    return {"run_id": run_id, "final_decision": new, "ledger_posted": posted}


# ------------------------------------------------------------------ dashboard
@app.get("/api/dashboard")
def dashboard(s: Session = Depends(get_session)) -> dict:
    runs = [r for r in s.exec(select(Run)).all() if r.status == "completed"]
    n = len(runs)
    by_dec = Counter(r.system_decision for r in runs)
    touchless = by_dec.get("APPROVED", 0)
    blocked: dict[str, Decimal] = defaultdict(Decimal)
    for r in runs:
        codes = set(r.reason_codes or [])
        if r.total is not None and (r.system_decision == "REJECTED" or codes & {"DUP_FUZZY", "PO_OVER_BALANCE"}):
            blocked[r.currency or "?"] += r.total
    reasons = Counter(c for r in runs if r.system_decision != "APPROVED" for c in (r.reason_codes or []))
    by_day: dict[str, Counter] = defaultdict(Counter)
    for r in runs:
        by_day[r.created_at.date().isoformat()][r.system_decision or "?"] += 1
    durs = [r.duration_ms for r in runs if r.duration_ms]
    return {
        "total_runs": n, "by_decision": dict(by_dec),
        "touchless_rate": (touchless / n) if n else 0.0, "touchless_count": touchless,
        "avg_seconds": (sum(durs) / len(durs) / 1000) if durs else 0.0,
        "exceptions": n - touchless, "overrides": sum(1 for r in runs if r.reviewed),
        "blocked_amount": {k: str(v) for k, v in blocked.items()},
        "minutes_saved": touchless * MANUAL_MINUTES, "manual_minutes_assumption": MANUAL_MINUTES,
        "reason_codes": [{"code": k, "count": v} for k, v in reasons.most_common()],
        "over_time": [{"day": d, **dict(c)} for d, c in sorted(by_day.items())],
        "pending_review": sum(1 for r in runs if r.system_decision == "NEEDS_REVIEW" and not r.reviewed),
    }


# ------------------------------------------------------------------ rules
@app.get("/api/rules")
def get_rules(s: Session = Depends(get_session)) -> dict:
    cfg = load_config()
    versions = s.exec(select(ConfigVersion).order_by(ConfigVersion.created_at.desc())).all()  # type: ignore[attr-defined]
    return {"version": cfg.version, "label": cfg.label, "rules": cfg.rules["rules"], "policy": cfg.policy,
            "overrides": cfg.overrides,
            "versions": [{"version": v.version, "created_at": v.created_at.isoformat()} for v in versions]}


class OverridesBody(BaseModel):
    rules_overrides: dict


@app.put("/api/rules/overrides")
def put_overrides(body: OverridesBody, s: Session = Depends(get_session), _: None = Depends(access.require_admin)) -> dict:
    """Tolerance edits go to overrides.yaml, so the documented rules.yaml keeps its comments."""
    d = cfg_dir()
    path = d / "overrides.yaml"
    current = yaml.safe_load(path.read_text()) if path.is_file() else {}
    from app.config_loader import _deep_merge
    merged = _deep_merge((current or {}).get("rules_overrides", {}), body.rules_overrides)
    candidate = _deep_merge(load_config().rules, {"rules": merged})
    try:
        validate(candidate, load_config().policy)
        for rid, patch in merged.items():
            if rid not in candidate["rules"]:
                raise ConfigError(f"unknown rule {rid}")
            for k, v in (patch.get("params") or {}).items():
                if isinstance(v, float):
                    raise ConfigError(f"{rid}.{k}: send decimals as strings")
    except ConfigError as ex:
        raise HTTPException(400, str(ex)) from ex
    path.write_text("# Written by the Rules page. Merged over rules.yaml. Reset by tools/reset_demo.py.\n" +
                    yaml.safe_dump({"rules_overrides": merged}, sort_keys=True))
    audit(s, "AP admin", "rules_changed", None, {"overrides": merged})
    s.commit()
    return {"version": record_config_version(s)}


# ------------------------------------------------------------------ master data
@app.get("/api/master")
def master(s: Session = Depends(get_session)) -> dict:
    vendors = s.exec(select(Vendor).order_by(Vendor.id)).all()
    posted: dict[str, Decimal] = defaultdict(Decimal)
    for p in s.exec(select(PoLedgerPosting)).all():
        posted[p.po_number] += p.amount
    pos = []
    for po in s.exec(select(PurchaseOrder).order_by(PurchaseOrder.po_number)).all():
        lines = s.exec(select(PoLine).where(PoLine.po_number == po.po_number).order_by(PoLine.line_no)).all()  # type: ignore[arg-type]
        b = posted.get(po.po_number, Decimal(0))
        pos.append({"po_number": po.po_number, "vendor_id": po.vendor_id, "currency": po.currency, "total": str(po.total),
                    "status": po.status, "po_date": po.po_date.isoformat() if po.po_date else None,
                    "description": po.description, "billed": str(b), "remaining": str(po.total - b),
                    "lines": [{"line_no": l.line_no, "description": l.description, "quantity": str(l.quantity),
                               "unit_price": str(l.unit_price), "amount": str(l.amount)} for l in lines]})
    return {"vendors": [{"id": v.id, "name": v.name, "tax_id": v.tax_id, "country": v.country, "status": v.status,
                         "email_domain": v.email_domain} for v in vendors], "purchase_orders": pos}


# ------------------------------------------------------------------ admin
@app.post("/api/admin/reset")
def admin_reset(_: None = Depends(access.require_admin)) -> dict:
    st = load_settings()
    reset_db()
    shutil.rmtree(st.upload_dir, ignore_errors=True)
    ov = cfg_dir() / "overrides.yaml"
    if ov.is_file():
        ov.unlink()
    with Session(engine) as s:
        record_config_version(s)
    return {"status": "reset"}


# ------------------------------------------------------------------ UI (single-image deployment)
STATIC_DIR = Path(os.environ.get("STATIC_DIR", Path(__file__).resolve().parents[1] / "static"))


@app.get("/api/{rest:path}", include_in_schema=False)
def api_not_found(rest: str) -> Response:
    raise HTTPException(404, "No such API route")


@app.get("/{path:path}", include_in_schema=False)
def spa(path: str) -> FileResponse:
    """Serve the built React app. Unknown paths get index.html so client-side routes survive a refresh."""
    root = STATIC_DIR.resolve()
    if not (root / "index.html").is_file():
        raise HTTPException(404, "The UI is not built. Run the frontend build or use the Docker image.")
    target = (root / path).resolve()
    if path and root in target.parents and target.is_file():
        return FileResponse(target, headers={"Cache-Control": "public, max-age=31536000, immutable"} if "/assets/" in f"/{path}" else None)
    return FileResponse(root / "index.html", headers={"Cache-Control": "no-cache"})

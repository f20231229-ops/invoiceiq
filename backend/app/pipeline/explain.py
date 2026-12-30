"""Stage 9: writes the rationale (and vendor email) from the rule trace only.

Uses the grounded deterministic template by default (FAST_EXPLAIN=1) to avoid extra LLM latency.
Set FAST_EXPLAIN=0 to generate wording with the LLM (with two attempts before template fallback).
"""
from __future__ import annotations

import json
import os
import re
from decimal import Decimal, InvalidOperation
from pathlib import Path

from app.llm.fake import FakeProvider
from app.llm.types import LLMError, LLMRequest
from app.pipeline.base import RunState, ok
from app.schemas import (DecisionType, ExplanationResult, RuleStatus, Stage, StageResult, VendorEmailDraft)

PROMPTS = Path(__file__).resolve().parents[1] / "llm" / "prompts"
NUM = re.compile(r"\d[\d,]*(?:\.\d+)?")
LABELS = {"vendor_name": "Vendor name", "invoice_number": "Invoice number", "invoice_date": "Invoice date",
          "total": "Invoice total", "currency": "Currency"}


def numbers_in(text: str) -> set[Decimal]:
    out = set()
    for m in NUM.findall(text):
        try:
            out.add(Decimal(m.replace(",", "")))
        except InvalidOperation:
            continue
    return out


def _decision_block(d) -> dict:
    return {"decision": d.decision.value, "reason_codes": [c.value for c in d.reason_codes],
            "rule_trace": [{"name": r.name, "status": r.status.value,
                            "observed": None if r.observed is None else str(r.observed),
                            "threshold": None if r.threshold is None else str(r.threshold), "message": r.message}
                           for r in d.rule_trace if r.status != RuleStatus.SKIP]}


def template_rationale(block: dict) -> str:
    return FakeProvider._explain(block)


def _call_json(st: RunState, task: str, system: str, user: str) -> dict:
    resp = st.llm.complete(LLMRequest(task=task, system=system, user=user,
                                      file_hash=st.ctx.ingest.sha256 if st.ctx.ingest else "", budget_s=25.0))
    a, b = resp.text.find("{"), resp.text.rfind("}")
    st.llm_notes[task] = {"provider": resp.provider, "model": resp.model, "served": resp.served}
    return json.loads(resp.text[a: b + 1])


def run(st: RunState) -> StageResult:
    d = st.ctx.decision
    assert d is not None
    block = _decision_block(d)
    allowed = numbers_in(json.dumps(block))
    fast_explain = os.getenv("FAST_EXPLAIN", "1").lower() not in ("0", "false", "no")

    text, bad, used_template = "", [], False
    if fast_explain:
        text, used_template = template_rationale(block), True
        bad = sorted(numbers_in(text) - allowed)
        st.llm_notes["explain"] = {"provider": "template", "model": "deterministic", "served": "template"}
    else:
        system = (PROMPTS / "explain_system.md").read_text()
        user = f"<decision>\n{json.dumps(block, indent=1)}\n</decision>"
        for attempt in (1, 2):
            try:
                u = user if attempt == 1 else (
                    user + f"\n\nYour previous reply used numbers that are not in the decision block: "
                           f"{sorted(map(str, bad))}. Use only numbers from the block.")
                text = str(_call_json(st, "explain", system, u).get("rationale", "")).strip()
            except (LLMError, ValueError, KeyError):
                text = ""
            bad = sorted(numbers_in(text) - allowed)
            if text and not bad:
                break
            text = ""
        if not text:
            text, used_template = template_rationale(block), True
            bad = sorted(numbers_in(text) - allowed)

    email = None
    if d.decision == DecisionType.INFO_REQUESTED:
        n = st.ctx.normalised
        fields = [LABELS.get(f, f.replace("_", " ").capitalize()) for f in (n.missing_critical if n else [])]
        if not fields:
            fields = ["A clear, complete copy of the invoice as a PDF"]
        vendor = n.vendor_name if n and n.vendor_name else "your company"
        ref = n.invoice_number_raw if n and n.invoice_number_raw else ""
        if fast_explain:
            fb = FakeProvider._email({"fields": fields, "reference": ref})
            subject, body = fb["subject"], fb["body"]
            st.llm_notes["email"] = {"provider": "template", "model": "deterministic", "served": "template"}
        else:
            sys_e = (PROMPTS / "email_system.md").read_text()
            try:
                data = _call_json(st, "email", sys_e,
                                  f"<missing>\n{json.dumps({'fields': fields, 'reference': ref, 'vendor': vendor})}\n</missing>")
                subject, body = str(data["subject"]), str(data["body"])
                if not all(f.lower() in body.lower() for f in fields):
                    raise ValueError("email does not list every requested field")
            except (LLMError, ValueError, KeyError):
                fb = FakeProvider._email({"fields": fields, "reference": ref})
                subject, body = fb["subject"], fb["body"]
        dom = st.ctx.extract.extraction.vendor_email_domain if st.ctx.extract and st.ctx.extract.extraction else None
        email = VendorEmailDraft(to=f"billing@{dom}" if dom else None, subject=subject, body=body, requested_fields=fields)

    ex = ExplanationResult(rationale=text, vendor_email=email, numbers_in_text=sorted(map(str, numbers_in(text))),
                           numbers_not_in_trace=[str(x) for x in bad], grounded=not bad, used_template_fallback=used_template)
    st.ctx.explanation = ex
    d.rationale = text
    note = " (template used)" if used_template else ""
    return ok(Stage.EXPLAIN, f"Rationale written{note}; every number checked against the rule trace" + ("; vendor email drafted" if email else ""),
              {"explanation": ex.model_dump(mode="json")})
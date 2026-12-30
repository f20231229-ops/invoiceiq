"""Run the generated invoices through the pipeline in a fixed order and compare with ground truth.

Used by tools/run_eval.py and by the golden tests. Starts from a freshly seeded database.
"""
from __future__ import annotations

import json
import statistics
import time
from dataclasses import dataclass, field
from decimal import Decimal
from pathlib import Path

from sqlmodel import Session

from app.db import engine
from app.models import DecisionRow, Run
from app.pipeline.runner import start_run
from app.seed import reset_db
from app.settings import DATA_DIR, load_settings

ORDER = ["H1", "H2", "H3", "H4", "H5", "H6", "E1B", "E1C", "E2", "E3_", "E3X", "E4", "E5"] + [f"X{i:02d}" for i in range(1, 21)]
FIELDS = ["vendor_name", "vendor_tax_id", "invoice_number", "invoice_date", "currency", "po_reference",
          "subtotal", "tax_amount", "total"]


@dataclass
class Case:
    name: str
    scanned: bool
    expected_decision: str
    expected_codes: list[str]
    decision: str = ""
    codes: list[str] = field(default_factory=list)
    run_id: str = ""
    seconds: float = 0.0
    fields_ok: int = 0
    fields_total: int = 0
    field_misses: list[str] = field(default_factory=list)
    touchless: bool = False

    @property
    def decision_ok(self) -> bool:
        return self.decision == self.expected_decision

    @property
    def exact_ok(self) -> bool:
        return self.decision_ok and sorted(self.codes) == sorted(self.expected_codes)


def _eq(a, b) -> bool:
    if a in (None, "") and b in (None, ""):
        return True
    if a is None or b is None:
        return False
    try:
        return Decimal(str(a)) == Decimal(str(b))
    except Exception:  # noqa: BLE001 (non-numeric strings compare as text)
        return str(a).strip().lower() == str(b).strip().lower()


def ordered_names(gt: dict[str, dict]) -> list[str]:
    out: list[str] = []
    for pre in ORDER:
        out += [k for k in sorted(gt) if k.startswith(pre) and k not in out]
    out += [k for k in sorted(gt) if k not in out]
    return out


def run_eval(only: list[str] | None = None) -> list[Case]:
    gt = {p.stem: json.loads(p.read_text()) for p in (DATA_DIR / "ground_truth").glob("*.json")}
    reset_db()
    settings = load_settings()
    cases: list[Case] = []
    for name in ordered_names(gt):
        if only and not any(name.startswith(o) for o in only):
            continue
        g = gt[name]
        data = (DATA_DIR / "invoices" / g["pdf"]).read_bytes()
        c = Case(name, g["scanned"], g["expected"]["decision"], g["expected"]["reason_codes"])
        with Session(engine) as s:
            t0 = time.monotonic()
            rid, _ = start_run(s, data, f"{name}.pdf", settings, sample_name=name, background=False)
            c.seconds = time.monotonic() - t0
            run, dec = s.get(Run, rid), s.get(DecisionRow, rid)
            c.run_id, c.decision, c.codes = rid, dec.decision if dec else "NONE", list(dec.reason_codes) if dec else []
            ext = ((run.context or {}).get("extract") or {}).get("extraction") if run else None
            truth = g["extraction"]
            for f in FIELDS:
                c.fields_total += 1
                if ext is not None and _eq(ext.get(f), truth.get(f)):
                    c.fields_ok += 1
                else:
                    c.field_misses.append(f)
            c.touchless = c.decision == "APPROVED"
        cases.append(c)
    return cases


def summarise(cases: list[Case]) -> dict:
    n = len(cases)
    approved = [c for c in cases if c.decision == "APPROVED"]
    nat = [c for c in cases if not c.scanned]
    scan = [c for c in cases if c.scanned]

    def fa(cs: list[Case]) -> float:
        t = sum(c.fields_total for c in cs)
        return (sum(c.fields_ok for c in cs) / t) if t else 0.0

    clean = [c for c in cases if c.expected_decision == "APPROVED"]
    return {
        "invoices": n,
        "decision_accuracy": sum(c.decision_ok for c in cases) / n if n else 0,
        "decision_and_reason_accuracy": sum(c.exact_ok for c in cases) / n if n else 0,
        "approved_precision": (sum(c.expected_decision == "APPROVED" for c in approved) / len(approved)) if approved else 1.0,
        "wrong_auto_approvals": [c.name for c in approved if c.expected_decision != "APPROVED"],
        "field_accuracy_native": fa(nat), "field_accuracy_scanned": fa(scan),
        "touchless_rate_on_clean": (sum(c.touchless for c in clean) / len(clean)) if clean else 0,
        "median_seconds": statistics.median(c.seconds for c in cases) if cases else 0,
    }

#!/usr/bin/env python3
"""Run all generated invoices through the pipeline and print accuracy.

  python tools/run_eval.py            # uses .env (provider, mode)
  python tools/run_eval.py --real     # forces live calls, no cache fallback: measures the real model
  python tools/run_eval.py --fake     # offline stand-in provider (checks rules and decisions only)
  python tools/run_eval.py --write    # also writes docs/eval-report.md

Uses a throwaway database, so it never touches the app's data.
"""
import _common  # noqa: F401  (sets sys.path)
import argparse
import os
import sys

ap = argparse.ArgumentParser()
ap.add_argument("--real", action="store_true")
ap.add_argument("--fake", action="store_true")
ap.add_argument("--write", action="store_true")
ap.add_argument("only", nargs="*", help="name prefixes, e.g. H1 E2")
a = ap.parse_args()
if a.real:
    os.environ["LLM_MODE"] = "live"
    os.environ["LLM_CACHE_FALLBACK"] = "0"
if a.fake:
    os.environ["LLM_PROVIDER"] = "fake"
    os.environ["LLM_MODE"] = "live"
os.environ.setdefault("AS_OF_DATE", "2026-12-26")
os.environ["STAGE_PACE_MS"] = "0"
import tempfile  # eval uses a throwaway database and upload folder, never the app's data
_tmp = tempfile.mkdtemp(prefix="invoiceiq-eval-")
os.environ["DATABASE_URL"] = f"sqlite:///{_tmp}/eval.db"
os.environ["UPLOAD_DIR"] = f"{_tmp}/uploads"

from app.evalrun import run_eval, summarise  # noqa: E402
from app.settings import load_settings  # noqa: E402

s = load_settings()
if s.llm_provider != "fake" and not s.has_key and a.real:
    sys.exit("No LLM_API_KEY set. Add it to .env, or run with --fake.")
cases = run_eval(a.only or None)
sm = summarise(cases)
w = max(len(c.name) for c in cases)
lines = [f"{'invoice':{w}}  {'kind':6} {'expected':15} {'got':15} codes ok  fields  secs"]
for c in cases:
    mark = "yes" if c.exact_ok else ("dec" if c.decision_ok else "NO ")
    lines.append(f"{c.name:{w}}  {'scan' if c.scanned else 'native':6} {c.expected_decision:15} {c.decision:15} {mark:8}"
                 f"{c.fields_ok}/{c.fields_total}  {c.seconds:4.1f}" + (f"  misses: {','.join(c.field_misses)}" if c.field_misses else ""))
head = f"LLM provider: {s.llm_provider} ({s.llm_model}), mode: {s.llm_mode}, cache fallback: {s.llm_cache_fallback}"
tail = [
    f"Invoices                    : {sm['invoices']}",
    f"Decision accuracy           : {sm['decision_accuracy']:.1%}",
    f"Decision + reason codes     : {sm['decision_and_reason_accuracy']:.1%}",
    f"Precision on APPROVED       : {sm['approved_precision']:.1%}  wrong auto-approvals: {sm['wrong_auto_approvals'] or 'none'}",
    f"Field accuracy, native      : {sm['field_accuracy_native']:.1%}",
    f"Field accuracy, scanned     : {sm['field_accuracy_scanned']:.1%}",
    f"Touchless rate (clean set)  : {sm['touchless_rate_on_clean']:.1%}",
    f"Median run time             : {sm['median_seconds']:.2f} s",
]
if s.llm_provider == "fake":
    tail.append("NOTE: provider is the offline fake, which returns ground-truth fields. Field accuracy is not a model measurement.")
out = "\n".join([head, "", *lines, "", *tail])
print(out)
if a.write:
    from pathlib import Path
    Path("docs/eval-report.md").write_text("# Eval report\n\n```\n" + out + "\n```\n")
sys.exit(0 if sm["decision_accuracy"] >= 0.95 and not sm["wrong_auto_approvals"] else 1)

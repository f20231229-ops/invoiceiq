"""FakeProvider: offline stand-in so tests, the UI and the demo work without a key.

It is NOT a model. For extraction it returns the ground-truth fields of the known sample
invoices (looked up by file hash). For explanations and emails it formats text from the
rule trace it is given. Unknown files fail, so it can never pass for real extraction.
Cache entries it writes carry provider="fake", and the UI shows that.
"""
from __future__ import annotations

import json
import re
from pathlib import Path

from app.llm.types import LLMError, LLMRequest
from app.settings import Settings


def find_ground_truth(gt_dir: Path, sha: str) -> dict | None:
    if not gt_dir.is_dir():
        return None
    for p in sorted(gt_dir.glob("*.json")):
        d = json.loads(p.read_text())
        if d.get("file_sha256") == sha:
            return d
    return None


def _block(user: str, tag: str) -> dict:
    m = re.search(rf"<{tag}>\s*(.*?)\s*</{tag}>", user, re.S)
    if not m:
        raise LLMError(f"fake provider: missing <{tag}> block")
    return json.loads(m.group(1))


class FakeProvider:
    name = "fake"

    def __init__(self, s: Settings) -> None:
        self.s = s

    def complete(self, req: LLMRequest) -> tuple[str, str]:
        if req.task == "ping":
            return json.dumps({"ok": True}), "fake-1"
        if req.task == "extract":
            gt = find_ground_truth(self.s.ground_truth_dir, req.file_hash)
            if gt is None:
                raise LLMError("fake provider only knows the generated sample invoices; set a real LLM_API_KEY")
            return json.dumps(gt["extraction"]), "fake-1"
        if req.task == "explain":
            return json.dumps({"rationale": self._explain(_block(req.user, "decision"))}), "fake-1"
        if req.task == "email":
            return json.dumps(self._email(_block(req.user, "missing"))), "fake-1"
        raise LLMError(f"fake provider: unknown task {req.task}")

    @staticmethod
    def _explain(d: dict) -> str:
        head = {
            "APPROVED": "Approved for payment.",
            "NEEDS_REVIEW": "Needs a human review.",
            "INFO_REQUESTED": "More information is needed from the vendor.",
            "REJECTED": "Rejected, do not pay.",
        }[d["decision"]]
        trace = d["rule_trace"]
        hits = [r for r in trace if r["status"] in ("fail", "warn")]
        use = hits[:3] if hits else [r for r in trace if r["status"] == "pass"][:2]
        return " ".join([head] + [r["message"].rstrip(".") + "." for r in use])

    @staticmethod
    def _email(m: dict) -> dict:
        fields = m["fields"]
        lines = "\n".join(f"- {f}" for f in fields)
        return {
            "subject": f"Invoice {m.get('reference') or ''} needs more information".replace("  ", " "),
            "body": (f"Hello,\n\nWe received your invoice but cannot process it yet. "
                     f"Please send the following:\n{lines}\n\nThank you,\nAccounts Payable"),
        }

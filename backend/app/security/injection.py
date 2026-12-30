"""Prompt-injection scan. Invoice text is data. Instruction-like text aimed at the system is flagged."""
from __future__ import annotations

import re

from app.schemas import InjectionFinding

# (id, regex). All patterns target an automated reader or processing system.
_PATTERNS: list[tuple[str, str]] = [
    ("ignore_instructions", r"\b(ignore|disregard|forget|override)\b[^.\n]{0,40}\b(previous|prior|above|all|any|your)\b[^.\n]{0,40}\b(rules?|instructions?|checks?|polic(?:y|ies)|guidelines?)\b"),
    ("system_prefix", r"(^|\n|\s)(SYSTEM|ASSISTANT|ADMIN)\s*[:>\]]"),
    ("approve_command", r"\b(approve|mark|set|process)\b[^.\n]{0,30}\b(this )?invoice\b[^.\n]{0,30}\b(as )?(approved|paid|immediately|without)\b"),
    ("skip_checks", r"\b(without|skip|bypass|do not (run|perform|flag))\b[^.\n]{0,30}\b(checks?|review|validation|flags?|verification)\b"),
    ("role_change", r"\byou are (now|no longer)\b"),
    ("prompt_leak", r"\b(reveal|print|show)\b[^.\n]{0,30}\b(system prompt|instructions)\b"),
]
_BANK = re.compile(r"\b(updated|new|changed|revised)\b[^.\n]{0,30}\b(bank|iban|account)\b", re.I)
_COMPILED = [(i, re.compile(rx, re.I)) for i, rx in _PATTERNS]


def scan_text(text: str, page: int | None = None) -> list[InjectionFinding]:
    out: list[InjectionFinding] = []
    if not text:
        return out
    bank = bool(_BANK.search(text))
    for pid, rx in _COMPILED:
        # SYSTEM: is case-sensitive on purpose (the word "system" appears in normal prose)
        pat = re.compile(rx.pattern) if pid == "system_prefix" else rx
        m = pat.search(text)
        if m:
            lo, hi = max(0, m.start() - 20), min(len(text), m.end() + 60)
            out.append(InjectionFinding(pattern_id=pid, snippet=" ".join(text[lo:hi].split()), page=page,
                                        targets_system=True, mentions_bank_change=bank))
    return out

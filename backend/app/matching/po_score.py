"""PO scoring for implied matches. Weights come from rules.yaml (R05)."""
from __future__ import annotations

from datetime import date
from decimal import Decimal

from app.matching.fuzzy import text_score


def proximity(a: Decimal, b: Decimal) -> float:
    if b <= 0:
        return 0.0
    return float(max(Decimal(0), 1 - abs(a - b) / b))


def amount_component(net: Decimal, remaining: Decimal, total: Decimal, line_amounts: list[Decimal]) -> float:
    cands = [proximity(net, remaining), proximity(net, total)] + [proximity(net, a) for a in line_amounts]
    return max(cands)


def description_component(inv_text: str, po_desc: str, po_lines: list[str]) -> float:
    if not inv_text:
        return 0.0
    return max([text_score(inv_text, po_desc)] + [text_score(inv_text, ln) for ln in po_lines])


def date_component(inv: date | None, po: date | None, window_days: int) -> float:
    if inv is None or po is None:
        return 0.0
    days = (inv - po).days
    if days < 0:
        return 0.0
    return float(max(0.0, 1 - max(0, days - window_days) / window_days))

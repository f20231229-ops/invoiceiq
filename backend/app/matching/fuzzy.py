"""Small fuzzy helpers around rapidfuzz."""
from __future__ import annotations

import re

from rapidfuzz import fuzz
from rapidfuzz.distance import Levenshtein

_SUFFIX = re.compile(r"\b(inc|incorporated|ltd|limited|llc|llp|gmbh|co|corp|corporation|s\.?a|sa|plc|ag)\b\.?", re.I)


def norm_name(s: str) -> str:
    s = _SUFFIX.sub(" ", s.lower())
    return re.sub(r"[^a-z0-9]+", " ", s).strip()


def name_score(a: str, b: str) -> float:
    return fuzz.token_set_ratio(norm_name(a), norm_name(b)) / 100.0


def text_score(a: str, b: str) -> float:
    return fuzz.token_set_ratio(a.lower(), b.lower()) / 100.0


def edit_distance(a: str, b: str) -> int:
    return Levenshtein.distance(a, b)

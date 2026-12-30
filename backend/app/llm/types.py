from __future__ import annotations

from dataclasses import dataclass
from typing import Literal, Optional, Protocol


class LLMError(Exception):
    """Provider call failed (network, HTTP, bad output)."""


class CacheMiss(LLMError):
    """Replay mode, no cached response, and no way to call live."""


@dataclass
class LLMRequest:
    task: str  # "extract" | "explain" | "email" | "ping"
    system: str
    user: str
    file_hash: str = ""
    images: tuple[bytes, ...] = ()  # PNG bytes; non-empty selects the vision model
    budget_s: float | None = None  # give up after this many seconds in total (explanations use a short one)


@dataclass
class LLMResponse:
    text: str
    provider: str  # openrouter | fake
    model: str
    served: Literal["live", "replay"]
    cache_key: str
    latency_ms: int = 0


class Provider(Protocol):
    name: str

    def complete(self, req: LLMRequest) -> tuple[str, str]:
        """Return (text, model_used). Raise LLMError on failure."""
        ...


def mask(s: Optional[str]) -> str:
    return "(not set)" if not s else f"set, {len(s)} chars"

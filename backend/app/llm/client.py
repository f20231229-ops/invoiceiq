"""LLMClient: provider + replay cache. Cache key = sha256(task, prompts, images, file hash)."""
from __future__ import annotations

import hashlib
import json
import time
from pathlib import Path

from app.llm.fake import FakeProvider
from app.llm.openai_adapter import OpenAICompatProvider
from app.llm.types import CacheMiss, LLMError, LLMRequest, LLMResponse, Provider
from app.settings import Settings, load_settings


def cache_key(req: LLMRequest) -> str:
    h = hashlib.sha256()
    for part in (req.task, req.system, req.user, req.file_hash):
        h.update(part.encode())
        h.update(b"\x00")
    for img in req.images:
        h.update(hashlib.sha256(img).digest())
    return h.hexdigest()


class LLMClient:
    def __init__(self, s: Settings | None = None, provider: Provider | None = None, allow_live: bool = True) -> None:
        self.s = s or load_settings()
        self.allow_live = allow_live  # False: recorded answers only, whatever the mode and key
        self.provider: Provider = provider or (
            FakeProvider(self.s) if self.s.llm_provider == "fake" else OpenAICompatProvider(self.s)
        )

    @property
    def mode(self) -> str:
        return self.s.llm_mode

    def _path(self, key: str) -> Path:
        return self.s.replay_cache_dir / f"{key}.json"

    def _read(self, key: str) -> LLMResponse | None:
        p = self._path(key)
        if not p.is_file():
            return None
        d = json.loads(p.read_text())
        return LLMResponse(text=d["text"], provider=d["provider"], model=d["model"],
                           served="replay", cache_key=key)

    def _write(self, req: LLMRequest, key: str, text: str, model: str) -> None:
        self.s.replay_cache_dir.mkdir(parents=True, exist_ok=True)
        self._path(key).write_text(json.dumps(
            {"task": req.task, "file_hash": req.file_hash, "provider": self.provider.name,
             "model": model, "text": text}, indent=1))

    def complete(self, req: LLMRequest) -> LLMResponse:
        key = cache_key(req)
        if self.s.llm_mode == "replay" or not self.allow_live:
            hit = self._read(key)
            if hit:
                return hit
            if not self.allow_live or not self._live_on_miss():
                from app.access import recorded_only_message
                raise CacheMiss(recorded_only_message(self.s))
        t0 = time.monotonic()
        try:
            text, model = self.provider.complete(req)
        except LLMError:
            hit = self._read(key) if self.s.llm_cache_fallback else None  # live failed: use the cache if we have it
            if hit:
                return hit
            raise
        self._write(req, key, text, model)
        return LLMResponse(text=text, provider=self.provider.name, model=model, served="live",
                           cache_key=key, latency_ms=int((time.monotonic() - t0) * 1000))

    def _live_on_miss(self) -> bool:
        """Replay mode is recorded-only, except for an unlocked visitor on a server that has a passphrase and a key."""
        if self.s.llm_provider == "fake":
            return True
        from app.access import required
        return self.s.has_key and required()

    @property
    def live_possible(self) -> bool:
        """Could this client call a model for a document it has no recording for?"""
        if not self.allow_live:
            return False
        if self.s.llm_mode == "replay":
            return self._live_on_miss()
        return self.s.llm_provider == "fake" or self.s.has_key

    def has_recorded_extraction(self, file_hash: str) -> bool:
        """True if the cache holds an extraction recorded for exactly this file."""
        d = self.s.replay_cache_dir
        if not d.is_dir():
            return False
        for p in d.glob("*.json"):
            try:
                e = json.loads(p.read_text())
            except ValueError:
                continue
            if e.get("task") == "extract" and e.get("file_hash") == file_hash:
                return True
        return False

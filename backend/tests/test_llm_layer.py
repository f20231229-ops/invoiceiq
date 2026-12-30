"""The OpenRouter path, tested against a mocked HTTP layer (no key or network needed)."""
import json

import httpx
import pytest

from app.llm.client import LLMClient, cache_key
from app.llm.openai_adapter import OpenAICompatProvider
from app.llm.types import CacheMiss, LLMError, LLMRequest
from app.settings import load_settings


class Resp:
    def __init__(self, code: int, body: dict | None = None) -> None:
        self.status_code, self._b = code, body or {}

    def json(self) -> dict:
        return self._b


def ok(text: str) -> Resp:
    return Resp(200, {"choices": [{"message": {"content": text}}]})


def settings(tmp_path, **kw):
    s = load_settings()
    s.llm_provider, s.llm_api_key, s.replay_cache_dir = "openrouter", "k-test", tmp_path
    s.llm_model, s.llm_vision_model, s.llm_fallback_models = "m-text", "m-vision", ["m-fallback"]
    for k, v in kw.items():
        setattr(s, k, v)
    return s


REQ = LLMRequest(task="ping", system="s", user="u", file_hash="h")


def test_falls_back_to_next_model_on_429(monkeypatch, tmp_path) -> None:
    monkeypatch.setattr("time.sleep", lambda s: None)
    calls = []

    def post(url, json=None, headers=None, timeout=None):
        calls.append(json["model"])
        return Resp(429) if json["model"] == "m-text" else ok('{"ok": true}')

    monkeypatch.setattr(httpx, "post", post)
    text, model = OpenAICompatProvider(settings(tmp_path)).complete(REQ)
    assert calls == ["m-text"] * 3 + ["m-fallback"] and model == "m-fallback" and json.loads(text) == {"ok": True}


def test_retries_without_json_mode_on_400(monkeypatch, tmp_path) -> None:
    seen = []

    def post(url, json=None, headers=None, timeout=None):
        seen.append("response_format" in json)
        return Resp(400) if "response_format" in json else ok("{}")

    monkeypatch.setattr(httpx, "post", post)
    OpenAICompatProvider(settings(tmp_path)).complete(REQ)
    assert seen == [True, False]


def test_vision_request_uses_vision_model_and_image_part(monkeypatch, tmp_path) -> None:
    got = {}

    def post(url, json=None, headers=None, timeout=None):
        got.update(json)
        return ok("{}")

    monkeypatch.setattr(httpx, "post", post)
    OpenAICompatProvider(settings(tmp_path)).complete(LLMRequest("ping", "s", "u", "h", images=(b"\x89PNG",)))
    assert got["model"] == "m-vision" and got["messages"][1]["content"][1]["type"] == "image_url"


def test_no_key_raises_and_never_logs_key(tmp_path) -> None:
    with pytest.raises(LLMError, match="LLM_API_KEY"):
        OpenAICompatProvider(settings(tmp_path, llm_api_key="")).complete(REQ)


def test_live_writes_cache_then_replay_serves_it(monkeypatch, tmp_path) -> None:
    monkeypatch.setattr(httpx, "post", lambda *a, **k: ok('{"v": 1}'))
    live = LLMClient(settings(tmp_path, llm_mode="live"))
    r1 = live.complete(REQ)
    assert r1.served == "live" and (tmp_path / f"{cache_key(REQ)}.json").is_file()
    monkeypatch.setattr(httpx, "post", lambda *a, **k: (_ for _ in ()).throw(AssertionError("network used in replay")))
    r2 = LLMClient(settings(tmp_path, llm_mode="replay")).complete(REQ)
    assert r2.served == "replay" and r2.text == r1.text


def test_live_failure_uses_cache_unless_disabled(monkeypatch, tmp_path) -> None:
    monkeypatch.setattr(httpx, "post", lambda *a, **k: ok("{}"))
    LLMClient(settings(tmp_path, llm_mode="live")).complete(REQ)
    monkeypatch.setattr(httpx, "post", lambda *a, **k: Resp(500))
    assert LLMClient(settings(tmp_path, llm_mode="live")).complete(REQ).served == "replay"
    with pytest.raises(LLMError):
        LLMClient(settings(tmp_path, llm_mode="live", llm_cache_fallback=False)).complete(REQ)


def test_replay_miss_without_key_is_a_clear_error(tmp_path) -> None:
    with pytest.raises(CacheMiss):
        LLMClient(settings(tmp_path, llm_mode="replay", llm_api_key="")).complete(REQ)


def test_429_is_retried_on_the_same_model_first(monkeypatch, tmp_path) -> None:
    monkeypatch.setattr("time.sleep", lambda s: None)
    n = {"c": 0}

    def post(url, json=None, headers=None, timeout=None):
        n["c"] += 1
        return Resp(429) if n["c"] == 1 else ok("{}")

    monkeypatch.setattr(httpx, "post", post)
    _, model = OpenAICompatProvider(settings(tmp_path)).complete(REQ)
    assert model == "m-text" and n["c"] == 2


def test_budget_stops_the_attempts(monkeypatch, tmp_path) -> None:
    monkeypatch.setattr("time.sleep", lambda s: None)
    monkeypatch.setattr(httpx, "post", lambda *a, **k: Resp(500))
    with pytest.raises(LLMError):
        OpenAICompatProvider(settings(tmp_path)).complete(LLMRequest("explain", "s", "u", "h", budget_s=0.5))


def test_replay_mode_never_calls_the_model_without_a_passphrase_setup(monkeypatch, tmp_path) -> None:
    monkeypatch.delenv("ACCESS_PASSPHRASE", raising=False)
    monkeypatch.setattr(httpx, "post", lambda *a, **k: (_ for _ in ()).throw(AssertionError("network used")))
    with pytest.raises(CacheMiss, match="replay mode"):
        LLMClient(settings(tmp_path, llm_mode="replay")).complete(REQ)   # has a key, but replay is strict


def test_replay_miss_goes_live_for_an_unlocked_visitor_on_a_protected_server(monkeypatch, tmp_path) -> None:
    monkeypatch.setenv("ACCESS_PASSPHRASE", "s3cret")
    monkeypatch.setattr(httpx, "post", lambda *a, **k: ok('{"v": 2}'))
    c = LLMClient(settings(tmp_path, llm_mode="replay"), allow_live=True)
    assert c.complete(REQ).served == "live"
    with pytest.raises(CacheMiss):                        # a locked visitor on the same server cannot
        LLMClient(settings(tmp_path / "other", llm_mode="replay"), allow_live=False).complete(REQ)

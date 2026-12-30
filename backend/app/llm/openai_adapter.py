"""OpenAI-compatible chat adapter (OpenRouter / Gemini). Fast hedged failover with keep-alive and cooldown."""
from __future__ import annotations

import base64
import os
import threading
import time
from concurrent.futures import FIRST_COMPLETED, Future, ThreadPoolExecutor, wait

import httpx

from app.llm.types import LLMError, LLMRequest
from app.settings import Settings

_SHARED_CLIENT = httpx.Client(
    limits=httpx.Limits(max_keepalive_connections=16, max_connections=32),
    http2=False,
)
_HEDGE_POOL = ThreadPoolExecutor(max_workers=8, thread_name_prefix="llm-hedge")
_COOLDOWN_LOCK = threading.Lock()
_COOLDOWN_UNTIL: dict[tuple[str, str], float] = {}


class OpenAICompatProvider:
    name = "openrouter"

    def __init__(self, s: Settings) -> None:
        self.s = s
        self._client = _SHARED_CLIENT

    def _is_gemini(self) -> bool:
        return "generativelanguage.googleapis.com" in self.s.llm_base_url

    def _set_cooldown(self, model: str, seconds: float) -> None:
        if not self._is_gemini() or seconds <= 0:
            return
        with _COOLDOWN_LOCK:
            _COOLDOWN_UNTIL[(self.s.llm_base_url, model)] = time.monotonic() + seconds

    def _models(self, vision: bool) -> list[str]:
        first = self.s.llm_vision_model if vision else self.s.llm_model
        out = [first]
        for m in self.s.llm_fallback_models:
            if m not in out:
                out.append(m)
        if self._is_gemini() and len(out) > 1:
            now = time.monotonic()
            with _COOLDOWN_LOCK:
                ready = [m for m in out if _COOLDOWN_UNTIL.get((self.s.llm_base_url, m), 0.0) <= now]
                cooling = [m for m in out if m not in ready]
            return ready + cooling
        return out

    def _messages(self, req: LLMRequest) -> list[dict]:
        if req.images:
            parts: list[dict] = [{"type": "text", "text": req.user}]
            for img in req.images:
                mime = "image/jpeg" if img[:2] == b"\xff\xd8" else "image/png"
                b64 = base64.b64encode(img).decode()
                parts.append({"type": "image_url", "image_url": {"url": f"data:{mime};base64,{b64}"}})
            user: object = parts
        else:
            user = req.user
        system = req.system
        if req.task == "extract":
            system += (
                "\nOutput compact minified single-line JSON with no extra whitespace or indentation."
                "\nOnly include field_meta entries for non-null fields among: "
                "vendor_name, invoice_number, invoice_date, total, po_reference, currency "
                "(omit any null field from field_meta). Keep each text_span under 40 chars."
                "\nFor DD.MM.YYYY or European/German/EUR dates (e.g. 02.12.2026), interpret day-first (2026-12-02)."
            )
        return [{"role": "system", "content": system}, {"role": "user", "content": user}]

    def _complete_one(
        self,
        req: LLMRequest,
        model: str,
        messages: list[dict],
        headers: dict[str, str],
        max_tokens: int,
        disable_reasoning: bool,
        per_model_cap: float,
        t_start: float,
        is_last: bool,
    ) -> tuple[str, str]:
        body: dict[str, object] = {
            "model": model,
            "messages": messages,
            "temperature": 0,
            "response_format": {"type": "json_object"},
            "max_tokens": max_tokens,
        }
        if disable_reasoning:
            if self._is_gemini():
                body["reasoning_effort"] = "minimal"
            else:
                body["reasoning"] = {"enabled": False}
        tries = 0
        last_err = f"{model}: failed"
        while tries < 4:
            tries += 1
            left = None if req.budget_s is None else req.budget_s - (time.monotonic() - t_start)
            if left is not None and left <= 1:
                raise LLMError(f"time budget used ({model})")
            timeout = per_model_cap if left is None else min(per_model_cap, left)
            t_call = time.monotonic()
            try:
                r = self._client.post(
                    f"{self.s.llm_base_url}/chat/completions",
                    json=body,
                    headers=headers,
                    timeout=timeout,
                )
            except httpx.HTTPError as ex:
                self._set_cooldown(model, 20.0)
                elapsed_ms = int((time.monotonic() - t_call) * 1000)
                last_err = f"{model}: {type(ex).__name__}"
                print(f"[LLM] {req.task} {model} -> {type(ex).__name__} ({elapsed_ms} ms), failing over", flush=True)
                break
            elapsed_ms = int((time.monotonic() - t_call) * 1000)
            if r.status_code == 400:
                err_low = r.text.lower()
                if "reasoning_effort" in body and ("reasoning" in err_low or "thinking" in err_low):
                    body.pop("reasoning_effort")
                    continue
                if "reasoning" in body and "reasoning" in err_low:
                    body.pop("reasoning")
                    continue
                if "response_format" in body and ("response_format" in err_low or "json" in err_low):
                    body.pop("response_format")
                    continue
                if "reasoning_effort" in body:
                    body.pop("reasoning_effort")
                    continue
                if "reasoning" in body:
                    body.pop("reasoning")
                    continue
                if "response_format" in body:
                    body.pop("response_format")
                    continue
                last_err = f"{model}: HTTP 400"
                print(f"[LLM] {req.task} {model} -> HTTP 400 ({elapsed_ms} ms): {r.text[:160]}", flush=True)
                break
            if r.status_code == 429:
                self._set_cooldown(model, 60.0)
                if is_last and not self._is_gemini() and tries < 2:
                    print(f"[LLM] {req.task} {model} -> HTTP 429 ({elapsed_ms} ms), retrying once in 3s", flush=True)
                    time.sleep(3)
                    continue
                last_err = f"{model}: HTTP 429"
                print(f"[LLM] {req.task} {model} -> HTTP 429 ({elapsed_ms} ms), failing over", flush=True)
                break
            if r.status_code >= 500:
                if is_last and tries < 2:
                    print(f"[LLM] {req.task} {model} -> HTTP {r.status_code} ({elapsed_ms} ms), retrying in 0.6s", flush=True)
                    time.sleep(0.6)
                    continue
                self._set_cooldown(model, 15.0)
                last_err = f"{model}: HTTP {r.status_code}"
                print(f"[LLM] {req.task} {model} -> HTTP {r.status_code} ({elapsed_ms} ms), failing over", flush=True)
                break
            if r.status_code != 200:
                last_err = f"{model}: HTTP {r.status_code}"
                print(f"[LLM] {req.task} {model} -> HTTP {r.status_code} ({elapsed_ms} ms)", flush=True)
                break
            try:
                data = r.json()
                text = data["choices"][0]["message"]["content"]
            except (KeyError, IndexError, ValueError, TypeError):
                last_err = f"{model}: malformed response"
                print(f"[LLM] {req.task} {model} -> malformed ({elapsed_ms} ms)", flush=True)
                break
            usage = data.get("usage") or {}
            details = usage.get("completion_tokens_details") or {}
            r_tok = details.get("reasoning_tokens", 0)
            print(
                f"[LLM] {req.task} {model} -> OK {elapsed_ms} ms "
                f"(in={usage.get('prompt_tokens','?')} out={usage.get('completion_tokens','?')} reasoning={r_tok})",
                flush=True,
            )
            if isinstance(text, str) and text.strip():
                return text, model
            last_err = f"{model}: empty response"
            break
        raise LLMError(last_err)

    def complete(self, req: LLMRequest) -> tuple[str, str]:
        if not self.s.has_key:
            raise LLMError("LLM_API_KEY is not set")
        headers = {
            "Authorization": f"Bearer {self.s.llm_api_key}",
            "Content-Type": "application/json",
        }
        if "openrouter.ai" in self.s.llm_base_url:
            headers["HTTP-Referer"] = "https://invoiceiq.example"
            headers["X-Title"] = "InvoiceIQ"
        disable_reasoning = os.getenv("LLM_DISABLE_REASONING", "1").lower() not in ("0", "false", "no")
        per_model_cap = float(os.getenv("LLM_MODEL_TIMEOUT_S", str(self.s.llm_timeout_s)))
        hedge_after_s = float(os.getenv("LLM_HEDGE_DELAY_S", "2.5"))
        max_tokens = 8000 if req.task == "extract" else 512
        models = self._models(bool(req.images))
        messages = self._messages(req)
        errors: list[str] = []
        t_start = time.monotonic()

        if len(models) == 1 or hedge_after_s <= 0:
            for i, model in enumerate(models):
                try:
                    return self._complete_one(
                        req, model, messages, headers, max_tokens,
                        disable_reasoning, per_model_cap, t_start, i == len(models) - 1,
                    )
                except LLMError as ex:
                    errors.append(str(ex))
            raise LLMError("all models failed: " + "; ".join(errors))

        pending: dict[Future[tuple[str, str]], str] = {}
        next_idx = 0

        def _launch(i: int) -> None:
            m = models[i]
            fut = _HEDGE_POOL.submit(
                self._complete_one,
                req, m, messages, headers, max_tokens,
                disable_reasoning, per_model_cap, t_start, i == len(models) - 1,
            )
            pending[fut] = m

        _launch(next_idx)
        next_idx += 1

        while pending or next_idx < len(models):
            elapsed = time.monotonic() - t_start
            left = None if req.budget_s is None else req.budget_s - elapsed
            if left is not None and left <= 0.5:
                raise LLMError("time budget used: " + "; ".join(errors))
            if not pending:
                _launch(next_idx)
                next_idx += 1
            if next_idx < len(models) and len(pending) < 2:
                wait_t: float | None = max(0.0, hedge_after_s - elapsed)
            else:
                wait_t = left
            if left is not None and wait_t is not None:
                wait_t = min(wait_t, left)
            done, _ = wait(pending, timeout=wait_t, return_when=FIRST_COMPLETED)
            if not done:
                if next_idx < len(models):
                    slow_m = next(iter(pending.values()))
                    print(f"[LLM] {req.task} {slow_m} >{hedge_after_s:.1f}s, hedging with {models[next_idx]}", flush=True)
                    _launch(next_idx)
                    next_idx += 1
                continue
            for fut in done:
                pending.pop(fut, None)
                try:
                    return fut.result()
                except LLMError as ex:
                    errors.append(str(ex))
        if errors and all(any(tok in e for tok in ("429", "503", "Timeout")) for e in errors):
            left = None if req.budget_s is None else req.budget_s - (time.monotonic() - t_start)
            if left is None or left > 4.0:
                print(f"[LLM] {req.task} all models busy, retrying after 2.5s cooldown", flush=True)
                time.sleep(2.5)
                for m in models[:2]:
                    try:
                        return self._complete_one(
                            req, m, messages, headers, max_tokens,
                            disable_reasoning, per_model_cap, t_start, False,
                        )
                    except LLMError as ex:
                        errors.append(str(ex))
        raise LLMError("all models failed: " + "; ".join(errors))

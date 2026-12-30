#!/usr/bin/env python3
"""Check the LLM setup. Prints settings (key masked), then makes one text call and one vision call.

Usage: python tools/check_llm.py
"""
from __future__ import annotations

import io
import json
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))

from app.llm.client import LLMClient  # noqa: E402
from app.llm.types import LLMError, LLMRequest, mask  # noqa: E402
from app.settings import load_settings  # noqa: E402


def main() -> int:
    s = load_settings()
    print(f"provider      : {s.llm_provider}")
    print(f"mode          : {s.llm_mode}")
    print(f"text model    : {s.llm_model}")
    print(f"vision model  : {s.llm_vision_model}")
    print(f"fallbacks     : {', '.join(s.llm_fallback_models) or '(none)'}")
    print(f"base url      : {s.llm_base_url}")
    print(f"api key       : {mask(s.llm_api_key)}")
    if s.llm_provider != "fake" and not s.has_key:
        print("\nNo LLM_API_KEY. The app still runs on the replay cache (sample invoices only).")
        print("Set LLM_API_KEY in .env to test the real model.")
        return 1

    s.llm_mode = "live"  # a check must hit the provider, not the cache
    client = LLMClient(s)
    ok = True

    t0 = time.monotonic()
    try:
        r = client.complete(LLMRequest(task="ping", system="Reply with JSON only.",
                                       user='Return {"ok": true}', file_hash="check"))
        data = json.loads(r.text[r.text.find("{"): r.text.rfind("}") + 1])
        print(f"\n[text]   OK  model={r.model}  {int((time.monotonic() - t0) * 1000)} ms  reply={data}")
    except (LLMError, ValueError) as ex:
        print(f"\n[text]   FAILED  {ex}")
        ok = False

    try:
        from PIL import Image, ImageDraw, ImageFont
        img = Image.new("RGB", (1100, 140), "white")
        d = ImageDraw.Draw(img)
        d.text((20, 45), "INVOICE No. INV-7391   TOTAL 128.50 USD", fill="black", font=ImageFont.load_default(size=44))
        buf = io.BytesIO()
        img.save(buf, "PNG")
        t0 = time.monotonic()
        r = client.complete(LLMRequest(
            task="ping", system="Reply with JSON only.", file_hash="check-vision",
            user='Read the invoice number in the image. Return {"invoice_number": "..."}',
            images=(buf.getvalue(),)))
        print(f"[vision] {'OK' if 'INV-7391' in r.text else 'UNSURE'}  model={r.model}  "
              f"{int((time.monotonic() - t0) * 1000)} ms  reply={r.text.strip()[:80]}")
    except (LLMError, ImportError) as ex:
        print(f"[vision] FAILED  {ex}")
        ok = False
    print("\nResult:", "ready" if ok else "problems found (see above)")
    return 0 if ok else 2


if __name__ == "__main__":
    raise SystemExit(main())

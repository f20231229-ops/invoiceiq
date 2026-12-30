#!/usr/bin/env python3
"""Fill the response cache (data/replay_cache) by running every sample through the configured provider.

  python tools/record_replay.py            # records with the provider in .env (real model if a key is set)
  python tools/record_replay.py --fake     # records with the offline fake (no key needed)

Run it again after changing a prompt: the cache key includes the prompt text.
"""
import _common  # noqa: F401
import argparse
import os

ap = argparse.ArgumentParser()
ap.add_argument("--fake", action="store_true")
a = ap.parse_args()
os.environ["LLM_MODE"] = "live"
if a.fake:
    os.environ["LLM_PROVIDER"] = "fake"
os.environ.setdefault("AS_OF_DATE", "2026-12-26")
os.environ["STAGE_PACE_MS"] = "0"
import tempfile  # eval uses a throwaway database and upload folder, never the app's data
_tmp = tempfile.mkdtemp(prefix="invoiceiq-eval-")
os.environ["DATABASE_URL"] = f"sqlite:///{_tmp}/eval.db"
os.environ["UPLOAD_DIR"] = f"{_tmp}/uploads"
from app.evalrun import run_eval  # noqa: E402
from app.settings import load_settings  # noqa: E402

s = load_settings()
print(f"Recording with provider={s.llm_provider} model={s.llm_model} into {s.replay_cache_dir}")
cases = run_eval()
n = len(list(s.replay_cache_dir.glob("*.json")))
print(f"Ran {len(cases)} invoices. Cache now holds {n} responses.")

"""Test environment: temp database, fake LLM provider, fixed as-of date. Set before app imports."""
import os
import tempfile
from pathlib import Path

_tmp = Path(tempfile.mkdtemp(prefix="invoiceiq-test-"))
os.environ["DATABASE_URL"] = f"sqlite:///{_tmp}/test.db"
os.environ["LLM_PROVIDER"] = "fake"
os.environ["LLM_MODE"] = "live"
os.environ["LLM_API_KEY"] = ""
os.environ["AS_OF_DATE"] = "2026-12-26"
os.environ["STAGE_PACE_MS"] = "0"
os.environ["UPLOAD_DIR"] = str(_tmp / "uploads")
os.environ["REPLAY_CACHE_DIR"] = str(_tmp / "cache")

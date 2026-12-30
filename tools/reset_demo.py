#!/usr/bin/env python3
"""Restore the demo to its clean state: reseed vendors, POs and history, clear runs and rule overrides.

Uses the running backend if it answers on BACKEND_URL (default http://localhost:8000), else resets the database directly.
"""
import _common  # noqa: F401
import os
import time
import urllib.request

t0 = time.time()
url = os.environ.get("BACKEND_URL", "http://localhost:8000") + "/api/admin/reset"
try:
    urllib.request.urlopen(urllib.request.Request(url, method="POST"), timeout=10).read()
    how = "via the running backend"
except Exception:  # noqa: BLE001 (any connection problem means: do it directly)
    import shutil
    from app.seed import reset_db
    from app.settings import load_settings
    reset_db()
    shutil.rmtree(load_settings().upload_dir, ignore_errors=True)
    ov = load_settings().config_dir / "overrides.yaml"
    if ov.is_file():
        ov.unlink()
    how = "directly on the database"
print(f"Demo reset {how} in {time.time() - t0:.1f} s")

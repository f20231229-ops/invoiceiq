"""Environment settings. Reads the repo-root .env if present (real env wins). Never logs secrets."""
from __future__ import annotations

import os
from dataclasses import dataclass, field
from datetime import date
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
DATA_DIR = Path(os.environ.get("DATA_DIR", REPO_ROOT / "data"))


def _load_dotenv() -> None:
    for p in (REPO_ROOT / ".env", Path("/app/.env")):
        if p.is_file():
            for line in p.read_text().splitlines():
                line = line.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                k, v = line.split("=", 1)
                os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


_load_dotenv()


@dataclass
class Settings:
    llm_provider: str = "openrouter"  # openrouter | fake
    llm_mode: str = "live"  # live | replay
    llm_model: str = "particle-ai/particle-1:free"
    llm_vision_model: str = "particle-ai/particle-1:free"
    llm_fallback_models: list[str] = field(default_factory=list)
    llm_api_key: str = ""
    llm_base_url: str = "https://openrouter.ai/api/v1"
    llm_timeout_s: float = 90.0
    max_upload_mb: int = 5
    max_pages: int = 10
    stage_pace_ms: int = 0  # demo pacing: pause after each stage so the live view is watchable (not counted in timings)
    llm_cache_fallback: bool = True  # if the live call fails, serve the cached response when one exists
    replay_cache_dir: Path = DATA_DIR / "replay_cache"
    ground_truth_dir: Path = DATA_DIR / "ground_truth"
    upload_dir: Path = DATA_DIR / "uploads"
    seed_dir: Path = DATA_DIR / "seed"
    config_dir: Path = Path(os.environ.get("CONFIG_DIR", REPO_ROOT / "backend" / "config"))
    as_of_date: date | None = None

    @property
    def has_key(self) -> bool:
        return bool(self.llm_api_key.strip())


def load_settings() -> Settings:
    e = os.environ.get
    s = Settings()
    s.llm_provider = (e("LLM_PROVIDER") or s.llm_provider).lower()
    s.llm_mode = (e("LLM_MODE") or s.llm_mode).lower()
    s.llm_model = e("LLM_MODEL") or s.llm_model
    s.llm_vision_model = e("LLM_VISION_MODEL") or s.llm_vision_model
    fb = e("LLM_FALLBACK_MODELS")
    s.llm_fallback_models = [m.strip() for m in fb.split(",") if m.strip()] if fb is not None else [
        "nvidia/nemotron-3.5-super-vl:free", "prime-intellect/intellect-4:free"
    ]
    s.llm_api_key = e("LLM_API_KEY", "")
    s.llm_base_url = (e("LLM_BASE_URL") or s.llm_base_url).rstrip("/")
    s.llm_timeout_s = float(e("LLM_TIMEOUT_S") or s.llm_timeout_s)
    s.stage_pace_ms = int(e("STAGE_PACE_MS") or 0)
    s.max_upload_mb = max(1, int(e("MAX_UPLOAD_MB") or 5))
    s.max_pages = max(1, int(e("MAX_PAGES") or 10))
    s.llm_cache_fallback = (e("LLM_CACHE_FALLBACK", "1") or "1").lower() not in ("0", "false", "no")
    if e("AS_OF_DATE"):
        s.as_of_date = date.fromisoformat(e("AS_OF_DATE", ""))
    s.replay_cache_dir = Path(e("REPLAY_CACHE_DIR") or s.replay_cache_dir)
    s.upload_dir = Path(e("UPLOAD_DIR") or s.upload_dir)
    return s


def today(s: Settings | None = None) -> date:
    s = s or load_settings()
    return s.as_of_date or date.today()

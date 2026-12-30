"""Optional shared passphrase for anything that spends model credit or changes shared demo state."""
from __future__ import annotations

import hmac
import os

from fastapi import Header, HTTPException

from app.settings import load_settings


def passphrase() -> str:
    return os.environ.get("ACCESS_PASSPHRASE", "").strip()


def required() -> bool:
    return bool(passphrase())


def _valid(given: str | None) -> bool:
    return bool(given) and hmac.compare_digest(given.encode(), passphrase().encode())


def live_allowed(x_access_passphrase: str | None = Header(default=None)) -> bool:
    """True when the caller may use the live model. Open when no passphrase is configured.

    A wrong passphrase is an error, not a silent downgrade, so the user sees why live mode did not start.
    """
    if not required():
        return True
    if x_access_passphrase is None or x_access_passphrase == "":
        return False
    if not _valid(x_access_passphrase):
        raise HTTPException(401, "The access passphrase is not correct.")
    return True


def require_admin(x_access_passphrase: str | None = Header(default=None)) -> None:
    """Guards demo reset and rule edits. Open when no passphrase is configured."""
    if required() and not _valid(x_access_passphrase):
        raise HTTPException(401, "This action needs the access passphrase. Use Unlock in the header.")


def recorded_only_message(s=None) -> str:
    s = s or load_settings()
    base = "This copy answers from recorded responses, and none is recorded for this document. Try one of the sample invoices"
    if required():
        return base + ", or unlock the live model with the access passphrase (Unlock, top right)."
    if not s.has_key:
        return base + ", or set LLM_API_KEY on the server to read new documents."
    if s.llm_mode == "replay":
        return base + ". The server is in replay mode (LLM_MODE=replay), so it will not call the model."
    return base + "."

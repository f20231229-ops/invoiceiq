"""Load and validate rules.yaml + decision_policy.yaml (+ optional overrides.yaml)."""
from __future__ import annotations

import copy
import hashlib
from dataclasses import dataclass
from decimal import Decimal
from pathlib import Path
from typing import Any

import yaml

from app.schemas import DecisionType, ReasonCode
from app.settings import load_settings


class ConfigError(Exception):
    pass


def _deep_merge(a: dict, b: dict) -> dict:
    out = copy.deepcopy(a)
    for k, v in b.items():
        if isinstance(v, dict) and isinstance(out.get(k), dict):
            out[k] = _deep_merge(out[k], v)
        else:
            out[k] = v
    return out


@dataclass
class Config:
    rules: dict[str, Any]
    policy: dict[str, Any]
    overrides: dict[str, Any]
    version: str
    label: str

    def rule(self, rid: str) -> dict[str, Any]:
        return self.rules["rules"][rid]

    def params(self, rid: str) -> dict[str, Any]:
        return self.rule(rid).get("params", {})

    def dec(self, rid: str, key: str) -> Decimal:
        return Decimal(str(self.params(rid)[key]))

    def enabled(self, rid: str) -> bool:
        return bool(self.rule(rid).get("enabled", True))


def validate(rules: dict, policy: dict) -> None:
    allc = {c.value for c in ReasonCode}
    valid_outcomes = {d.value for d in DecisionType}
    for rid, r in rules["rules"].items():
        bad = set(r.get("emits", [])) - allc
        if bad:
            raise ConfigError(f"{rid} emits unknown reason codes {bad}")
    seen: set[str] = set()
    for step in policy["precedence"]:
        if step["outcome"] not in valid_outcomes:
            raise ConfigError(f"step {step['step']}: bad outcome {step['outcome']}")
        bad = set(step["when_any"]) - allc
        if bad:
            raise ConfigError(f"step {step['step']}: unknown codes {bad}")
        seen |= set(step["when_any"])
    seen |= set(policy["default"].get("note_codes", [])) | set(policy.get("informational_codes", []))
    missing = allc - seen
    if missing:
        raise ConfigError(f"reason codes not handled by the policy: {sorted(missing)}")
    if policy["unknown_vendor_outcome"] not in valid_outcomes:
        raise ConfigError("unknown_vendor_outcome is not a valid outcome")


def load_config(config_dir: Path | None = None) -> Config:
    d = config_dir or load_settings().config_dir
    rtxt = (d / "rules.yaml").read_text()
    ptxt = (d / "decision_policy.yaml").read_text()
    otxt = (d / "overrides.yaml").read_text() if (d / "overrides.yaml").is_file() else ""
    rules = yaml.safe_load(rtxt)
    policy = yaml.safe_load(ptxt)
    overrides = yaml.safe_load(otxt) or {}
    rules = _deep_merge(rules, {"rules": overrides.get("rules_overrides", {})})
    validate(rules, policy)
    version = hashlib.sha256((rtxt + "\n--\n" + ptxt + "\n--\n" + otxt).encode()).hexdigest()[:12]
    return Config(rules=rules, policy=policy, overrides=overrides, version=version,
                  label=rules.get("version_label", ""))

"""Static checks that the YAML policy and the ReasonCode enum agree."""
from pathlib import Path

import yaml

from app.schemas import DecisionType, ReasonCode

CFG = Path(__file__).resolve().parents[1] / "config"
RULES = yaml.safe_load((CFG / "rules.yaml").read_text())
POLICY = yaml.safe_load((CFG / "decision_policy.yaml").read_text())
ALL = {c.value for c in ReasonCode}


def _policy_codes() -> set[str]:
    codes: set[str] = set()
    for step in POLICY["precedence"]:
        codes |= set(step["when_any"])
    codes |= set(POLICY["default"]["note_codes"]) | set(POLICY["informational_codes"])
    return codes


def test_rules_emit_known_codes() -> None:
    for rid, r in RULES["rules"].items():
        assert set(r["emits"]) <= ALL, rid


def test_policy_uses_known_codes_and_covers_all() -> None:
    assert _policy_codes() == ALL


def test_every_emitted_code_is_handled_by_policy() -> None:
    emitted = {c for r in RULES["rules"].values() for c in r["emits"]}
    assert emitted - _policy_codes() == set()


def test_steps_are_ordered_and_outcomes_valid() -> None:
    steps = [s["step"] for s in POLICY["precedence"]]
    assert steps == sorted(steps) == list(range(1, len(steps) + 1))
    valid = {d.value for d in DecisionType}
    assert all(s["outcome"] in valid for s in POLICY["precedence"])
    assert POLICY["default"]["outcome"] == "APPROVED"
    assert POLICY["unknown_vendor_outcome"] in valid


def test_no_unquoted_float_thresholds() -> None:
    def walk(o: object, path: str = "") -> None:
        if isinstance(o, dict):
            for k, v in o.items():
                walk(v, f"{path}.{k}")
        elif isinstance(o, list):
            for i, v in enumerate(o):
                walk(v, f"{path}[{i}]")
        else:
            assert not isinstance(o, float), f"unquoted float at {path}"
    walk(RULES)
    walk(POLICY)

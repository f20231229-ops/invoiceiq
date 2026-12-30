"""Golden tests: every generated invoice must give its expected decision and reason codes."""
import pytest

from app.evalrun import Case, run_eval, summarise


@pytest.fixture(scope="module")
def cases() -> dict[str, Case]:
    return {c.name: c for c in run_eval()}


def test_there_are_30_plus_invoices(cases) -> None:
    assert len(cases) >= 30


@pytest.mark.parametrize("prefix", ["H1", "H2", "H3", "H4", "H5", "H6", "E1B", "E1C", "E2", "E3_", "E3X", "E4", "E5"])
def test_demo_scenarios(cases, prefix: str) -> None:
    c = next(v for k, v in cases.items() if k.startswith(prefix))
    assert c.decision == c.expected_decision, c.name
    assert sorted(c.codes) == sorted(c.expected_codes), c.name


def test_every_eval_invoice(cases) -> None:
    bad = [(c.name, c.decision, c.codes) for c in cases.values() if not c.exact_ok]
    assert not bad, bad


def test_no_wrong_auto_approvals(cases) -> None:
    assert summarise(list(cases.values()))["wrong_auto_approvals"] == []

from datetime import datetime, timezone
from decimal import Decimal

import pytest
from pydantic import ValidationError

from app.schemas import (
    Decision, DecisionType, InvoiceExtraction, NextAction, ReasonCode,
    RuleResult, RuleStatus, Severity, StageResult,
)


def _rule(status: RuleStatus = RuleStatus.PASS) -> RuleResult:
    return RuleResult(
        rule_id="R07", name="AMOUNT_TOL", status=status, severity=Severity.LOW,
        observed=Decimal("12.00"), threshold=Decimal("25.00"), message="ok",
    )


def test_money_rejects_float() -> None:
    with pytest.raises(ValidationError):
        InvoiceExtraction(total=10.5)


def test_money_accepts_json_decimal_text() -> None:
    e = InvoiceExtraction.model_validate_json('{"total": 10450.00}')
    assert e.total == Decimal("10450.00")


def test_extraction_forbids_action_field() -> None:
    with pytest.raises(ValidationError):
        InvoiceExtraction.model_validate({"approve": True})


def test_rule_result_rejects_float() -> None:
    with pytest.raises(ValidationError):
        RuleResult(rule_id="R07", name="X", status=RuleStatus.PASS,
                   severity=Severity.LOW, observed=1.5, message="m")


def test_approved_with_failed_rule_is_invalid() -> None:
    with pytest.raises(ValidationError):
        Decision(decision=DecisionType.APPROVED, reason_codes=[],
                 rule_trace=[_rule(RuleStatus.FAIL)], confidence=0.9,
                 next_action=NextAction(kind="schedule_payment"), config_version="v")


def test_non_approved_needs_reason_code() -> None:
    with pytest.raises(ValidationError):
        Decision(decision=DecisionType.NEEDS_REVIEW, reason_codes=[],
                 rule_trace=[_rule()], confidence=0.9,
                 next_action=NextAction(kind="route_to_reviewer"), config_version="v")


def test_valid_review_decision() -> None:
    d = Decision(decision=DecisionType.NEEDS_REVIEW,
                 reason_codes=[ReasonCode.PO_OVER_BALANCE],
                 rule_trace=[_rule(RuleStatus.FAIL)], confidence=0.9,
                 next_action=NextAction(kind="route_to_reviewer"), config_version="v")
    assert d.decision is DecisionType.NEEDS_REVIEW


def test_stage_result_error_iff_not_ok() -> None:
    from app.schemas import Stage
    with pytest.raises(ValidationError):
        StageResult(stage=Stage.INGEST, ok=False, summary="x")


def test_json_number_keeps_exact_decimal() -> None:
    e = InvoiceExtraction.model_validate_json('{"total": 10450.10, "subtotal": 0.1}')
    assert e.total == Decimal("10450.10")
    assert e.subtotal == Decimal("0.1")

"""Cross-stage data contracts for InvoiceIQ (DRAFT v0.1, architect).

Contains types only, no application logic. Validators here check shape and
invariants, never business rules. Business rules live in app/rules/.

Money rule: every money field is Decimal. Floats are rejected at validation.
LLM JSON must be parsed with parse_float=Decimal, or via model_validate_json.
"""
from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal
from enum import Enum
from typing import Annotated, Any, Literal, Optional, Union

from pydantic import BaseModel, BeforeValidator, ConfigDict, Field, ValidationInfo, model_validator


# --------------------------------------------------------------------------
# Primitives
# --------------------------------------------------------------------------
def _reject_float(v: Any, info: ValidationInfo) -> Any:
    """Reject Python floats. JSON numbers (validate_json) are allowed: pydantic
    parses them straight to Decimal without a float round-trip."""
    if info.mode == "python" and isinstance(v, float):
        raise ValueError("money must be Decimal, str, or int, never float")
    return v


Money = Annotated[Decimal, BeforeValidator(_reject_float)]
Confidence = Annotated[float, Field(ge=0.0, le=1.0)]  # float is fine for scores
Currency = Annotated[str, Field(pattern=r"^[A-Z]{3}$")]  # ISO 4217


class _Model(BaseModel):
    """Base: forbid unknown keys so LLM output with extra fields fails fast."""

    model_config = ConfigDict(extra="forbid", frozen=False)


# --------------------------------------------------------------------------
# Enums
# --------------------------------------------------------------------------
class DecisionType(str, Enum):
    APPROVED = "APPROVED"
    NEEDS_REVIEW = "NEEDS_REVIEW"
    INFO_REQUESTED = "INFO_REQUESTED"
    REJECTED = "REJECTED"


class Stage(str, Enum):
    INGEST = "ingest"
    TRIAGE = "triage"
    EXTRACT = "extract"
    NORMALISE = "normalise"
    VENDOR_CHECK = "vendor_check"
    PO_MATCH = "po_match"
    RULES = "rules"
    DECIDE = "decide"
    EXPLAIN = "explain"
    PERSIST = "persist"


class EventStatus(str, Enum):
    STARTED = "started"
    PROGRESS = "progress"
    COMPLETED = "completed"
    FAILED = "failed"


class RuleStatus(str, Enum):
    PASS = "pass"
    FAIL = "fail"
    WARN = "warn"
    SKIP = "skip"


class Severity(str, Enum):
    INFO = "info"
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"


class VendorStatus(str, Enum):
    APPROVED = "approved"
    ON_HOLD = "on_hold"
    BLOCKED = "blocked"
    UNKNOWN = "unknown"  # not in master


class PoStatus(str, Enum):
    OPEN = "open"
    CLOSED = "closed"
    CANCELLED = "cancelled"


class ExtractionSource(str, Enum):
    TEXT = "text"
    VISION = "vision"
    OCR = "ocr"


class DocKind(str, Enum):
    NATIVE = "native"
    SCANNED = "scanned"
    MIXED = "mixed"


class PoMatchMethod(str, Enum):
    EXPLICIT = "explicit"
    IMPLIED = "implied"
    NONE = "none"


class ReasonCode(str, Enum):
    """Closed set. A rule maps to codes through decision_policy.yaml."""

    # Rejections
    INJECTION_DETECTED = "INJECTION_DETECTED"
    DUP_EXACT = "DUP_EXACT"
    DUP_FILE = "DUP_FILE"
    VENDOR_BLOCKED = "VENDOR_BLOCKED"
    VENDOR_UNKNOWN = "VENDOR_UNKNOWN"
    # Info requested
    MISSING_FIELDS = "MISSING_FIELDS"
    UNREADABLE = "UNREADABLE"
    # Review
    DUP_FUZZY = "DUP_FUZZY"
    VENDOR_ON_HOLD = "VENDOR_ON_HOLD"
    BANK_CHANGE = "BANK_CHANGE"
    PO_NOT_FOUND = "PO_NOT_FOUND"
    PO_IMPLIED = "PO_IMPLIED"
    PO_NOT_OPEN = "PO_NOT_OPEN"
    PO_OVER_BALANCE = "PO_OVER_BALANCE"
    AMOUNT_TOLERANCE = "AMOUNT_TOLERANCE"
    MATH_MISMATCH = "MATH_MISMATCH"
    CURRENCY_MISMATCH = "CURRENCY_MISMATCH"
    DATE_INVALID = "DATE_INVALID"
    LOW_CONFIDENCE = "LOW_CONFIDENCE"
    LINE_MISMATCH = "LINE_MISMATCH"
    PIPELINE_ERROR = "PIPELINE_ERROR"
    # Informational on APPROVED
    WITHIN_TOLERANCE = "WITHIN_TOLERANCE"


# --------------------------------------------------------------------------
# Stage 3: LLM extraction output (validated)
# --------------------------------------------------------------------------
class BBox(_Model):
    """Page-relative coordinates in [0, 1], origin top-left."""

    x0: float = Field(ge=0, le=1)
    y0: float = Field(ge=0, le=1)
    x1: float = Field(ge=0, le=1)
    y1: float = Field(ge=0, le=1)


class FieldMeta(_Model):
    confidence: Confidence
    page: int = Field(ge=1)
    bbox: Optional[BBox] = None
    text_span: Optional[str] = None  # verbatim snippet; must exist in source text for native docs
    source: ExtractionSource


class MissingField(_Model):
    field: str
    reason: str  # e.g. "not present", "illegible", "ambiguous between two values"


class BankDetails(_Model):
    iban: Optional[str] = None
    account_last4: Optional[str] = Field(default=None, pattern=r"^\d{4}$")
    bank_name: Optional[str] = None


class LineItem(_Model):
    description: str
    quantity: Optional[Decimal] = None
    unit_price: Optional[Money] = None
    amount: Money
    tax_rate: Optional[Decimal] = Field(default=None, ge=0, le=1)  # 0.19 = 19%


class InvoiceExtraction(_Model):
    """What the LLM returns. No action or decision fields exist by design."""

    vendor_name: Optional[str] = None
    vendor_tax_id: Optional[str] = None
    vendor_address: Optional[str] = None
    vendor_email_domain: Optional[str] = None

    invoice_number: Optional[str] = None
    invoice_date: Optional[date] = None
    due_date: Optional[date] = None
    currency: Optional[Currency] = None
    po_reference: Optional[str] = None  # as printed

    lines: list[LineItem] = Field(default_factory=list)
    subtotal: Optional[Money] = None
    tax_amount: Optional[Money] = None
    tax_inclusive: Optional[bool] = None
    total: Optional[Money] = None

    bank: BankDetails = Field(default_factory=BankDetails)
    payment_terms: Optional[str] = None

    field_meta: dict[str, FieldMeta] = Field(default_factory=dict)
    missing_fields: list[MissingField] = Field(default_factory=list)
    notes: Optional[str] = None


# --------------------------------------------------------------------------
# Stage inputs and outputs
# --------------------------------------------------------------------------
class IngestResult(_Model):
    run_id: str
    file_name: str
    file_path: str
    sha256: str = Field(pattern=r"^[0-9a-f]{64}$")
    page_count: int = Field(ge=1)
    prior_run_id_same_hash: Optional[str] = None  # set when DUP_FILE


class InjectionFinding(_Model):
    pattern_id: str
    snippet: str
    page: Optional[int] = None
    targets_system: bool  # instruction aimed at the processing system
    mentions_bank_change: bool = False


class TriageResult(_Model):
    kind: DocKind
    text_quality: Confidence  # 0 = no usable text layer
    language: Optional[str] = None
    route: Literal["text", "vision", "ocr"]
    injection_findings: list[InjectionFinding] = Field(default_factory=list)


class ExtractResult(_Model):
    extraction: Optional[InvoiceExtraction] = None  # None only if unreadable
    source: ExtractionSource
    attempts: int = Field(ge=1, le=2)  # 1 + one repair retry
    llm_mode: Literal["live", "replay"]
    unreadable_reason: Optional[str] = None

    @model_validator(mode="after")
    def _unreadable_has_reason(self) -> "ExtractResult":
        if self.extraction is None and not self.unreadable_reason:
            raise ValueError("unreadable extraction must carry a reason")
        return self


class NormalisedInvoice(_Model):
    """Stage 4 output. Same fields, canonical types, plus recomputed numbers."""

    vendor_name: Optional[str]
    vendor_tax_id: Optional[str]
    invoice_number_raw: Optional[str]
    invoice_number_norm: Optional[str]  # uppercased, separators stripped
    invoice_date: Optional[date]
    currency: Optional[Currency]
    po_reference_norm: Optional[str]
    lines: list[LineItem]
    subtotal: Optional[Money]
    tax_amount: Optional[Money]
    tax_inclusive: Optional[bool]
    total: Optional[Money]
    bank: BankDetails

    net_amount: Optional[Money] = None  # tax-exclusive amount used for matching (decisions D9)
    line_nets: list[Money] = Field(default_factory=list)  # per-line net, aligned with `lines`
    extraction_notes: Optional[str] = None
    lines_sum: Optional[Money] = None  # recomputed
    expected_total: Optional[Money] = None  # recomputed from lines + tax mode
    math_delta: Optional[Money] = None  # total - expected_total
    total_candidate_source: Optional[str] = None  # e.g. "balance_due", only if arithmetic confirms
    missing_critical: list[str] = Field(default_factory=list)
    field_confidence: dict[str, Confidence] = Field(default_factory=dict)


class VendorCheckResult(_Model):
    vendor_id: Optional[str] = None
    matched_name: Optional[str] = None
    match_score: Confidence = 0.0
    match_basis: list[str] = Field(default_factory=list)  # ["tax_id", "name", "domain"]
    status: VendorStatus
    bank_matches_master: Optional[bool] = None  # None when invoice has no bank data
    bank_observed_last4: Optional[str] = None
    bank_expected_last4: list[str] = Field(default_factory=list)


class PoCandidate(_Model):
    po_number: str
    score: Confidence
    components: dict[str, Confidence]  # vendor, amount, description, date_window
    remaining_balance: Money


class PoLedger(_Model):
    po_number: str
    currency: Currency
    status: PoStatus
    po_total: Money
    billed_to_date: Money
    this_invoice: Money
    remaining_before: Money
    remaining_after: Money


class PoMatchResult(_Model):
    method: PoMatchMethod
    po_number: Optional[str] = None
    po_vendor_id: Optional[str] = None
    explicit_ref: Optional[str] = None  # normalised reference that was looked up
    note: Optional[str] = None
    margin: Optional[float] = None  # best minus runner-up, implied matches only
    score: Optional[Confidence] = None  # 1.0 for explicit
    runner_up: Optional[PoCandidate] = None
    candidates: list[PoCandidate] = Field(default_factory=list)
    ledger: Optional[PoLedger] = None

    @model_validator(mode="after")
    def _none_has_no_po(self) -> "PoMatchResult":
        if self.method == PoMatchMethod.NONE and self.po_number is not None:
            raise ValueError("method NONE cannot carry a po_number")
        if self.method != PoMatchMethod.NONE and self.po_number is None:
            raise ValueError("a match method requires a po_number")
        return self


# --------------------------------------------------------------------------
# Stage 7: rules
# --------------------------------------------------------------------------
Scalar = Annotated[Union[Decimal, int, str, bool, None], BeforeValidator(_reject_float)]


class RuleResult(_Model):
    rule_id: str = Field(pattern=r"^R\d{2}$")
    name: str  # e.g. "AMOUNT_TOL"
    status: RuleStatus
    severity: Severity
    observed: Scalar = None
    threshold: Scalar = None
    unit: Optional[str] = None  # "USD", "%", "days", "score"
    message: str  # numbers included, plain English
    reason_codes: list[ReasonCode] = Field(default_factory=list)  # emitted when status is fail/warn



# --------------------------------------------------------------------------
# Stage 8: decision
# --------------------------------------------------------------------------
class Evidence(_Model):
    field: str
    value: str  # display form
    page: int = Field(ge=1)
    bbox: Optional[BBox] = None
    text_span: Optional[str] = None
    confidence: Optional[Confidence] = None


class NextAction(_Model):
    kind: Literal["schedule_payment", "route_to_reviewer", "email_vendor", "security_review", "none"]
    target: Optional[str] = None  # e.g. reviewer queue name
    detail: Optional[str] = None


class Decision(_Model):
    decision: DecisionType
    reason_codes: list[ReasonCode]
    rationale: str = ""  # filled by stage 9. Never used for decisions.
    rule_trace: list[RuleResult]
    evidence: list[Evidence] = Field(default_factory=list)
    confidence: Confidence
    next_action: NextAction
    config_version: str
    decided_by_precedence_step: Optional[int] = None  # which policy row fired
    security_flag: bool = False

    @model_validator(mode="after")
    def _invariants(self) -> "Decision":
        if not self.rule_trace:
            raise ValueError("a decision must carry a rule trace")
        if self.decision == DecisionType.APPROVED and any(
            r.status == RuleStatus.FAIL for r in self.rule_trace
        ):
            raise ValueError("APPROVED cannot coexist with a failed rule")
        if self.decision != DecisionType.APPROVED and not self.reason_codes:
            raise ValueError("non-approved decisions need at least one reason code")
        return self


# --------------------------------------------------------------------------
# Stage 9: explanation
# --------------------------------------------------------------------------
class VendorEmailDraft(_Model):
    to: Optional[str] = None
    subject: str
    body: str
    requested_fields: list[str]  # must equal the missing fields, nothing more


class ExplanationResult(_Model):
    rationale: str
    vendor_email: Optional[VendorEmailDraft] = None
    numbers_in_text: list[str] = Field(default_factory=list)
    numbers_not_in_trace: list[str] = Field(default_factory=list)
    grounded: bool  # True only if numbers_not_in_trace is empty
    used_template_fallback: bool = False  # True when LLM failed the number check twice

    @model_validator(mode="after")
    def _grounded_consistent(self) -> "ExplanationResult":
        if self.grounded and self.numbers_not_in_trace:
            raise ValueError("grounded=True contradicts numbers_not_in_trace")
        return self


# --------------------------------------------------------------------------
# Events (SSE) and stage plumbing
# --------------------------------------------------------------------------
class RunEvent(_Model):
    run_id: str
    seq: int = Field(ge=0)
    ts: datetime
    stage: Stage
    status: EventStatus
    summary: str  # one line
    payload: dict[str, Any] = Field(default_factory=dict)  # JSON-safe; Decimal as str
    duration_ms: Optional[int] = Field(default=None, ge=0)  # set on completed/failed


class StageError(_Model):
    stage: Stage
    error_type: str
    message: str
    safe_terminal: Literal["INFO_REQUESTED", "NEEDS_REVIEW"]  # never APPROVED


class PipelineContext(_Model):
    """Carried through the runner. Each stage reads earlier fields and sets its own."""

    run_id: str
    config_version: str
    ingest: Optional[IngestResult] = None
    triage: Optional[TriageResult] = None
    extract: Optional[ExtractResult] = None
    normalised: Optional[NormalisedInvoice] = None
    vendor: Optional[VendorCheckResult] = None
    po: Optional[PoMatchResult] = None
    rules: list[RuleResult] = Field(default_factory=list)
    decision: Optional[Decision] = None
    explanation: Optional[ExplanationResult] = None
    error: Optional[StageError] = None


class StageResult(_Model):
    """Return type of every stage: run(ctx) -> StageResult."""

    stage: Stage
    ok: bool
    summary: str
    payload: dict[str, Any] = Field(default_factory=dict)
    error: Optional[StageError] = None

    @model_validator(mode="after")
    def _error_iff_not_ok(self) -> "StageResult":
        if self.ok == (self.error is not None):
            raise ValueError("error must be set exactly when ok is False")
        return self

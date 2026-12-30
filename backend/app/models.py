"""SQLModel tables. Column intent is in docs/decisions.md. Stubs: no logic here."""
from __future__ import annotations

from datetime import date, datetime, timezone
from decimal import Decimal
from typing import Optional

from sqlalchemy import Column, JSON, UniqueConstraint
from sqlmodel import Field, SQLModel

from app.db import DecimalText


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _money() -> Column:
    return Column(DecimalText, nullable=True)


class Vendor(SQLModel, table=True):
    __tablename__ = "vendors"
    id: str = Field(primary_key=True)
    name: str
    tax_id: Optional[str] = Field(default=None, index=True)
    email_domain: Optional[str] = None
    status: str = "approved"  # approved | on_hold | blocked
    country: Optional[str] = None
    tolerance_override: Optional[dict] = Field(default=None, sa_column=Column(JSON))


class VendorBankAccount(SQLModel, table=True):
    __tablename__ = "vendor_bank_accounts"
    id: Optional[int] = Field(default=None, primary_key=True)
    vendor_id: str = Field(foreign_key="vendors.id", index=True)
    iban: Optional[str] = None
    last4: Optional[str] = None
    bank_name: Optional[str] = None
    active: bool = True


class PurchaseOrder(SQLModel, table=True):
    __tablename__ = "purchase_orders"
    po_number: str = Field(primary_key=True)
    vendor_id: str = Field(foreign_key="vendors.id", index=True)
    currency: str
    total: Decimal = Field(sa_column=Column(DecimalText, nullable=False))
    status: str = "open"  # open | closed | cancelled
    po_date: Optional[date] = None
    description: Optional[str] = None


class PoLine(SQLModel, table=True):
    __tablename__ = "po_lines"
    id: Optional[int] = Field(default=None, primary_key=True)
    po_number: str = Field(foreign_key="purchase_orders.po_number", index=True)
    line_no: int
    description: str
    quantity: Optional[Decimal] = Field(default=None, sa_column=_money())
    unit_price: Optional[Decimal] = Field(default=None, sa_column=_money())
    amount: Decimal = Field(sa_column=Column(DecimalText, nullable=False))
    received_qty: Optional[Decimal] = Field(default=None, sa_column=_money())  # extension point


class PoLedgerPosting(SQLModel, table=True):
    __tablename__ = "po_ledger_postings"
    __table_args__ = (UniqueConstraint("po_number", "run_id", name="uq_posting_po_run"),)
    id: Optional[int] = Field(default=None, primary_key=True)
    po_number: str = Field(foreign_key="purchase_orders.po_number", index=True)
    run_id: str = Field(index=True)
    amount: Decimal = Field(sa_column=Column(DecimalText, nullable=False))
    source: str = "auto"  # auto | review
    posted_at: datetime = Field(default_factory=_now)


class Run(SQLModel, table=True):
    __tablename__ = "runs"
    id: str = Field(primary_key=True)
    created_at: datetime = Field(default_factory=_now, index=True)
    file_name: str
    file_path: str
    sha256: str = Field(index=True)
    llm_mode: str = "replay"
    config_version: str = ""
    status: str = "running"  # running | completed | errored
    final_decision: Optional[str] = Field(default=None, index=True)  # includes human overrides
    system_decision: Optional[str] = None  # what the process decided before any human action
    duration_ms: Optional[int] = None
    vendor_id: Optional[str] = Field(default=None, index=True)
    vendor_name: Optional[str] = None
    invoice_number: Optional[str] = None
    total: Optional[Decimal] = Field(default=None, sa_column=Column(DecimalText, nullable=True))
    currency: Optional[str] = None
    reason_codes: list = Field(default_factory=list, sa_column=Column(JSON))
    security_flag: bool = False
    reviewed: bool = False
    sample_name: Optional[str] = None
    context: Optional[dict] = Field(default=None, sa_column=Column(JSON))


class Invoice(SQLModel, table=True):
    __tablename__ = "invoices"
    id: Optional[int] = Field(default=None, primary_key=True)
    run_id: str = Field(foreign_key="runs.id", index=True)
    sha256: str = Field(index=True)
    file_path: str
    vendor_id: Optional[str] = Field(default=None, index=True)
    invoice_number_norm: Optional[str] = Field(default=None, index=True)
    invoice_date: Optional[date] = None
    currency: Optional[str] = None
    total: Optional[Decimal] = Field(default=None, sa_column=_money())
    extraction: Optional[dict] = Field(default=None, sa_column=Column(JSON))


class PriorInvoice(SQLModel, table=True):
    """Every invoice the process has seen (seeded history plus processed runs). Backs R01 and R02."""

    __tablename__ = "prior_invoices"
    id: Optional[int] = Field(default=None, primary_key=True)
    vendor_id: str = Field(index=True)
    invoice_number: str
    invoice_number_norm: str = Field(index=True)
    invoice_date: Optional[date] = None
    currency: Optional[str] = None
    net_total: Optional[Decimal] = Field(default=None, sa_column=_money())
    total: Optional[Decimal] = Field(default=None, sa_column=_money())
    po_number: Optional[str] = None
    decision: str
    source: str = "seed"  # seed | run
    run_id: Optional[str] = Field(default=None, index=True)


class RunEventRow(SQLModel, table=True):
    __tablename__ = "run_events"
    __table_args__ = (UniqueConstraint("run_id", "seq", name="uq_event_run_seq"),)
    id: Optional[int] = Field(default=None, primary_key=True)
    run_id: str = Field(foreign_key="runs.id", index=True)
    seq: int
    ts: datetime = Field(default_factory=_now)
    stage: str
    status: str
    summary: str
    payload: dict = Field(default_factory=dict, sa_column=Column(JSON))
    duration_ms: Optional[int] = None


class DecisionRow(SQLModel, table=True):
    __tablename__ = "decisions"
    run_id: str = Field(primary_key=True, foreign_key="runs.id")
    decision: str = Field(index=True)
    reason_codes: list = Field(default_factory=list, sa_column=Column(JSON))
    rationale: str = ""
    rule_trace: list = Field(default_factory=list, sa_column=Column(JSON))
    evidence: list = Field(default_factory=list, sa_column=Column(JSON))
    confidence: float = 0.0
    next_action: dict = Field(default_factory=dict, sa_column=Column(JSON))
    security_flag: bool = False
    config_version: str = ""


class ReviewAction(SQLModel, table=True):
    __tablename__ = "review_actions"
    id: Optional[int] = Field(default=None, primary_key=True)
    run_id: str = Field(foreign_key="runs.id", index=True)
    reviewer: str
    action: str  # approve | reject | request_info
    note: str  # required, enforced at the API
    created_at: datetime = Field(default_factory=_now)


class AuditLog(SQLModel, table=True):
    """Append-only. The app exposes no update or delete path for this table."""

    __tablename__ = "audit_log"
    id: Optional[int] = Field(default=None, primary_key=True)
    ts: datetime = Field(default_factory=_now, index=True)
    actor: str
    event: str
    run_id: Optional[str] = Field(default=None, index=True)
    detail: dict = Field(default_factory=dict, sa_column=Column(JSON))


class ConfigVersion(SQLModel, table=True):
    __tablename__ = "config_versions"
    version: str = Field(primary_key=True)  # content hash
    created_at: datetime = Field(default_factory=_now)
    rules_yaml: str
    policy_yaml: str

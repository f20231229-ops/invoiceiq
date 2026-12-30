"""Stage 5: match the vendor to the master; status; bank details."""
from __future__ import annotations

import re

from sqlmodel import select

from app.matching.fuzzy import name_score
from app.models import Vendor, VendorBankAccount
from app.pipeline.base import RunState, ok
from app.schemas import Stage, StageResult, VendorCheckResult, VendorStatus


def _tax(s: str | None) -> str:
    return re.sub(r"[^A-Z0-9]", "", (s or "").upper())


def run(st: RunState) -> StageResult:
    n = st.ctx.normalised
    assert n is not None
    cfg = st.cfg
    vendors = list(st.session.exec(select(Vendor)))
    min_score = float(cfg.dec("R03", "min_vendor_match_score"))
    best: Vendor | None = None
    best_score, basis = 0.0, []
    inv_tax = _tax(n.vendor_tax_id)
    domain = None
    if st.ctx.extract and st.ctx.extract.extraction:
        domain = (st.ctx.extract.extraction.vendor_email_domain or "").lower() or None
    for v in vendors:
        b: list[str] = []
        sc = name_score(n.vendor_name, v.name) if n.vendor_name else 0.0
        if inv_tax and inv_tax == _tax(v.tax_id):
            b.append("tax_id")
            sc = max(sc, 0.95)
        elif inv_tax and v.tax_id and sc >= min_score:
            continue  # same name but a different tax ID: do not accept as the same vendor
        if sc >= min_score and "name" not in b and n.vendor_name:
            b.append("name")
        if domain and v.email_domain and domain == v.email_domain.lower():
            b.append("domain")
            sc = min(1.0, sc + 0.02) if sc >= 0.6 else sc
        if sc > best_score:
            best, best_score, basis = v, sc, b
    matched = best is not None and (("tax_id" in basis) or best_score >= min_score)
    if not matched:
        st.ctx.vendor = VendorCheckResult(status=VendorStatus.UNKNOWN, match_score=round(best_score, 2),
                                          match_basis=basis)
        return ok(Stage.VENDOR_CHECK, f"Vendor '{n.vendor_name or 'unreadable'}' is not in the vendor master",
                  st.ctx.vendor.model_dump(mode="json"))
    assert best is not None
    banks = list(st.session.exec(select(VendorBankAccount).where(VendorBankAccount.vendor_id == best.id,
                                                                 VendorBankAccount.active == True)))  # noqa: E712
    exp_last4 = sorted({b.last4 for b in banks if b.last4})
    obs_iban = (n.bank.iban or "").replace(" ", "").upper()
    obs_last4 = n.bank.account_last4 or (obs_iban[-4:] if obs_iban else None)
    matches = None
    if obs_iban:
        matches = obs_iban in {(b.iban or "").upper() for b in banks}
    elif obs_last4:
        matches = obs_last4 in exp_last4
    status = VendorStatus(best.status)
    st.ctx.vendor = VendorCheckResult(
        vendor_id=best.id, matched_name=best.name, match_score=round(best_score, 2), match_basis=basis, status=status,
        bank_matches_master=matches, bank_observed_last4=obs_last4, bank_expected_last4=exp_last4)
    bank_txt = "" if matches is None else (", bank details match" if matches else ", BANK DETAILS DIFFER")
    return ok(Stage.VENDOR_CHECK, f"{best.name} ({best.id}), status {best.status}, matched on {'+'.join(basis)}{bank_txt}",
              st.ctx.vendor.model_dump(mode="json"))

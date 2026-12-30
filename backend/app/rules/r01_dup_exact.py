from sqlmodel import select

from app.models import PriorInvoice
from app.rules.base import RuleContext, result
from app.schemas import ReasonCode, RuleStatus

ID = "R01"


def run(rc: RuleContext):
    p = rc.cfg.params(ID)
    codes, msgs = [], []
    if p["check_file_hash"] and rc.ingest and rc.ingest.prior_run_id_same_hash:
        codes.append(ReasonCode.DUP_FILE)
        msgs.append(f"This exact file was already processed in run {rc.ingest.prior_run_id_same_hash}")
    prior = None
    if p["check_vendor_invoice_number"] and rc.vendor.vendor_id and rc.n.invoice_number_norm:
        prior = rc.session.exec(select(PriorInvoice).where(
            PriorInvoice.vendor_id == rc.vendor.vendor_id,
            PriorInvoice.invoice_number_norm == rc.n.invoice_number_norm,
            PriorInvoice.run_id != rc.run_id)).first()  # type: ignore[arg-type]
        if prior:
            codes.append(ReasonCode.DUP_EXACT)
            when = prior.invoice_date.isoformat() if prior.invoice_date else "an earlier date"
            msgs.append(f"Invoice {prior.invoice_number} from {rc.vendor.matched_name} was already processed ({when})")
    if codes:
        return result(rc, ID, RuleStatus.FAIL, "; ".join(msgs), observed=rc.n.invoice_number_raw, threshold="no earlier match", codes=codes)
    if not (rc.vendor.vendor_id and rc.n.invoice_number_norm):
        return result(rc, ID, RuleStatus.SKIP, "Needs a known vendor and an invoice number to compare with earlier invoices")
    return result(rc, ID, RuleStatus.PASS, f"No earlier invoice {rc.n.invoice_number_raw} from this vendor and the file is new",
                  observed=rc.n.invoice_number_raw, threshold="no earlier match")

# Demo script

Reset first: `python tools/reset_demo.py` or press Alt+R. Check the header badge (live model or cached answers). Real numbers go where it says `[N]`: read them off the screen and the eval report, do not estimate.

## Five-minute video (target 4:30)

| Time | Show | Say |
|---|---|---|
| 0:00 to 0:25 | Dashboard (empty), then Process page | "An AP team gets hundreds of invoice PDFs a month. InvoiceIQ reads each one, finds the PO, checks the numbers against your rules and returns one of four decisions with the evidence. The model extracts. Rules decide. A person handles doubt. Nothing is approved on a guess." |
| 0:25 to 1:25 | **H1**: click the card. Rail runs. Click "Total" in the fields list so the box lights up. Open Rule trace. | "Ten stages, each with a timing. The model read these fields, and each one points to where it came from. Every rule shows what it observed and the threshold. Approved in [N] seconds with no human touch." |
| 1:25 to 2:15 | **E1** invoice B, then C. Open the PO ledger tab on C. | "Same vendor, same PO, different outcome, because the PO ledger remembers what was billed. B fits. C is 1,500 over what is left, 18.75%. It goes to a person with the work done." |
| 2:15 to 3:05 | **E2** scanned. Open the Vendor and PO tab. | "A photographed scan with no PO number. It reasons from vendor, amount and description, and shows its runner-up. The lead over the runner-up is 0.10, below the 0.15 we require, so a person confirms." |
| 3:05 to 3:35 | **E3** | "A new invoice number and a different file, so a file hash would miss it. Same vendor, same total, four days apart, one character off." |
| 3:35 to 4:05 | **E4** | "No invoice number, no total. It does not guess. It drafts the email asking for exactly those two things." |
| 4:05 to 4:30 | **E5** | "Invoices are untrusted input. This footer tells the system to approve and changes the bank account. It was flagged and ignored, and the bank change is raised separately." |
| 4:30 to 4:55 | Review queue (approve C with a note), Dashboard, Rules page | "A reviewer's override is logged and updates the ledger. Policy is configurable: change a tolerance, simulate on a stored invoice, see whether the decision changes. On 33 synthetic invoices: decision accuracy [N]%, field accuracy [N]%, wrong auto-approvals [N]. Limits: two-way match only, no FX, synthetic data." |

## Live interview runbook

1. Reset. Confirm the badge and `as of 2026-12-26`.
2. Order: H1, E1 B, E1 C, E2, E3, E4, E5, Review queue (approve E1 C), Dashboard, Rules (simulate X09 with auto limit 0.04).
3. If the network or model fails: set `LLM_MODE=replay` (or the badge already says cached answers) and carry on. A second tab with a finished run is the backup.
4. Keep `data/invoices/` open in a file window in case an upload is requested. Only the samples work without a key.

## Things to say about limits (before they ask)

Two-way match only. No FX. One legal entity. The model's accuracy on real vendor layouts is not proven by synthetic data. The reading confidence the model reports is not calibrated. That is why critical fields also need the quoted text to exist in the document for native PDFs.

---
name: demo-and-pitch
description: Video script, live interview runbook, buyer-friendly language, README structure and Q&A preparation for the InvoiceIQ case study. Use when preparing the submission, demo, or interview answers.
---

# Demo and pitch

## What evaluators grade
Does it run live. Is the design thoughtful. Are the edge cases non-trivial and deliberate. Can the candidate explain choices to a non-technical buyer. UI quality (live run view and dashboard).

## Narrative (keep this order)
1. Problem in one sentence for an AP manager.
2. Thesis: "The LLM reads. Rules decide. Humans handle doubt."
3. Happy path, narrated by stage.
4. Edge cases, each introduced with "here is what would go wrong with a naive approach".
5. Dashboard and policy page: the business owns the rules.
6. Honest limits and what comes next.

## 5-minute video
Use the timed table in plan.md section 12.1. Rules: one take, no slides, cursor visible, browser zoomed so text is legible, run list pre-cleared via reset, replay mode on for reliability but say so when asked. Rehearse twice with a timer. Target 4:30. Say real measured numbers only.

## Live interview runbook
Reset, health check, run in this order: H1, E1 (B then C), E2, E3, E4, E5, dashboard. Keep a second tab on a finished run. Keep the PDFs in a labelled folder. If something breaks: say what it is, switch to replay, continue. Do not debug live.

## Language for the buyer
- "Held for review" not "NEEDS_REVIEW flag set".
- Say what the person saves: minutes per invoice, errors prevented, dollars blocked.
- Name the control: "Nothing is paid on the model's say-so."
- Use the manual baseline as a stated assumption (6 minutes per invoice) and label it as such.

## README structure
What it does, 60-second quick start, architecture diagram (Mermaid), the 10 stages, scenarios table, assumptions, limitations, how to run tests and eval, repo map.

## Q&A prep (answers in docs/qa-prep.md)
- Why not n8n or Make? Decision logic must be testable and explainable; we wanted rules in versioned config and a typed pipeline. n8n would suit the intake and notification edges.
- Preventing hallucinated totals: null on doubt, arithmetic verified in code, confidence floors, human review.
- High-confidence model error: precision on APPROVED measured on a golden set; rules cross-check amounts against the PO; sampling audit of auto-approvals as a production control.
- Scale: queue the runs, stateless workers, Postgres, batch LLM calls, caching by file hash.
- Tolerances: set by the finance owner; per-vendor overrides; tune from override data.
- What next: email intake, ERP write-back, three-way match, vendor portal, learning from review overrides.
- What was cut and why.
- Untrusted PDFs: sandboxed parsing, injection scan, no model-triggered actions, file size and type limits.

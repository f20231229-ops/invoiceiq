import type {
  DashboardMetrics,
  DecisionType,
  MasterDataResponse,
  PoLedger,
  PoRecord,
  RuleStatus,
  RulesConfigResponse,
  RunDetail,
  RunEvent,
  RunSummary,
  SampleItem,
  SimulationResult,
} from "../types";
import {
  COMPANY_PROFILE,
  HELIOS_SCENARIOS,
  HELIOS_VENDORS,
  INITIAL_HELIOS_POS,
  INITIAL_RULES_CONFIG,
  PIPELINE_STAGES,
  SEEDED_RUN_BLUEPRINTS,
} from "./heliosData";

const STORAGE_KEY = "meridian.ap.preview.v1";

interface PreviewState {
  runs: RunDetail[];
  pos: PoRecord[];
  rules: RulesConfigResponse;
  seqCounter: number;
}

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

function buildIso(daysAgo: number, timeStr: string): string {
  const base = new Date(`${COMPANY_PROFILE.asOfDate}T${timeStr}Z`);
  base.setUTCDate(base.getUTCDate() - daysAgo);
  return base.toISOString();
}

function buildEventsForScenario(
  scenarioName: string,
  completedUpTo: number = PIPELINE_STAGES.length,
): RunEvent[] {
  const sc = HELIOS_SCENARIOS.find((s) => s.sample.name === scenarioName) ?? HELIOS_SCENARIOS[0];
  const ext = sc.extraction;
  const events: RunEvent[] = [];
  const stepDurations = [48, 92, sc.isScan ? 1180 : 620, 64, 110, 145, 88, 32, 310, 56];

  for (let i = 0; i < Math.min(completedUpTo, PIPELINE_STAGES.length); i++) {
    const stage = PIPELINE_STAGES[i];
    let summary: string = stage.what;
    let payload: Record<string, unknown> = {};

    if (stage.key === "ingest") {
      summary = `${sc.sample.pages} page${sc.sample.pages > 1 ? "s" : ""} verified · SHA-256 recorded`;
      payload = { pages: sc.sample.pages, sha256: `hm_${scenarioName.toLowerCase().slice(0, 12)}` };
    } else if (stage.key === "triage") {
      const findings = sc.injectionFindings ?? [];
      summary = findings.length
        ? `${findings.length} instruction-like finding${findings.length > 1 ? "s" : ""} flagged`
        : sc.isScan
          ? "Scanned image detected · routing to vision read"
          : "Native text PDF · clean security screen";
      payload = { scanned: Boolean(sc.isScan), injection_findings: findings };
    } else if (stage.key === "extract") {
      const missingCount = ext.missing_fields?.length ?? 0;
      summary = missingCount
        ? `Extracted fields (${missingCount} missing, not guessed)`
        : `Read ${Object.keys(ext.field_meta ?? {}).length} fields with evidence`;
      payload = { extraction: clone(ext), grounding_warnings: sc.groundingWarnings ?? [] };
    } else if (stage.key === "normalise") {
      summary = ext.total
        ? `Verified ${ext.currency ?? ""} ${ext.total} & date ${ext.invoice_date ?? "n/a"}`
        : "Flagged missing critical totals";
    } else if (stage.key === "vendor_check") {
      summary = `${sc.vendorMatch.matched_name ?? "Unknown"} · ${sc.vendorMatch.status}`;
      payload = clone(sc.vendorMatch) as unknown as Record<string, unknown>;
    } else if (stage.key === "po_match") {
      summary =
        sc.poMatch.method === "explicit"
          ? `Explicit match: ${sc.poMatch.po_number}`
          : sc.poMatch.method === "implied"
            ? `Inferred ${sc.poMatch.po_number} (score ${(sc.poMatch.score ?? 0).toFixed(2)})`
            : "No matching PO found";
      payload = clone(sc.poMatch) as unknown as Record<string, unknown>;
    } else if (stage.key === "rules") {
      const fail = sc.ruleTrace.filter((r) => r.status === "fail").length;
      const warn = sc.ruleTrace.filter((r) => r.status === "warn").length;
      summary = `${sc.ruleTrace.length} rules checked · ${fail} fail, ${warn} warn`;
      payload = { rule_trace: clone(sc.ruleTrace), counts: { fail, warn } };
    } else if (stage.key === "decide") {
      summary = `Policy outcome: ${sc.decision}`;
      payload = { decision: sc.decision, reason_codes: sc.reasonCodes };
    } else if (stage.key === "explain") {
      summary = sc.vendorEmail ? "Drafted clarification email from trace" : "Rationale verified against rule trace";
      payload = {
        explanation: {
          vendor_email: sc.vendorEmail ?? null,
          used_template_fallback: false,
        },
      };
    } else if (stage.key === "persist") {
      summary = sc.decision === "APPROVED" ? "Saved decision & posted to PO ledger" : "Saved decision & queued audit trail";
    }

    events.push({
      seq: i + 1,
      stage: stage.key,
      status: "completed",
      summary,
      payload,
      duration_ms: stepDurations[i],
    });
  }
  return events;
}

function makeRunDetailFromScenario(
  id: string,
  scenarioName: string,
  createdAt: string,
  opts?: {
    running?: boolean;
    reviewed?: boolean;
    overrideDecision?: DecisionType;
    reviewNote?: string;
    customFileName?: string;
    configVersion?: string;
    ledgerSnapshot?: PoLedger | null;
  },
): RunDetail {
  const sc = HELIOS_SCENARIOS.find((s) => s.sample.name === scenarioName) ?? HELIOS_SCENARIOS[0];
  const ext = sc.extraction;
  const finalDec: DecisionType = opts?.overrideDecision ?? sc.decision;
  const isRunning = Boolean(opts?.running);
  const poClone = clone(sc.poMatch);
  if (opts?.ledgerSnapshot !== undefined) {
    poClone.ledger = opts.ledgerSnapshot;
  }

  const run: RunSummary = {
    id,
    created_at: createdAt,
    file_name: opts?.customFileName ?? `${sc.sample.name}.pdf`,
    status: isRunning ? "running" : "completed",
    decision: isRunning ? null : finalDec,
    system_decision: sc.decision,
    reviewed: Boolean(opts?.reviewed),
    vendor_id: sc.vendorId,
    vendor_name: ext.vendor_name ?? sc.vendorMatch.matched_name ?? null,
    invoice_number: ext.invoice_number ?? null,
    total: ext.total !== null && ext.total !== undefined ? String(ext.total) : null,
    currency: ext.currency ?? null,
    reason_codes: [...sc.reasonCodes],
    security_flag: sc.securityFlag,
    duration_ms: isRunning ? null : sc.baseDurationMs,
    llm_mode: "preview",
    sample_name: sc.sample.name,
    category: sc.category,
    po_number: poClone.po_number ?? null,
    confidence: sc.confidence,
    rationale: sc.rationale,
    next_action: clone(sc.nextAction),
    scanned: Boolean(sc.isScan),
  };

  const reviews =
    opts?.reviewed && opts.reviewNote
      ? [
          {
            reviewer: "Elena Vance (AP Lead)",
            action: finalDec === "APPROVED" ? "approve" : finalDec === "REJECTED" ? "reject" : "request_info",
            note: opts.reviewNote,
            created_at: createdAt,
          },
        ]
      : [];

  const audit = isRunning
    ? []
    : [
        {
          ts: createdAt,
          actor: "meridian-pipeline",
          event: "decision_recorded",
          detail: {
            system_decision: sc.decision,
            config_version: opts?.configVersion ?? INITIAL_RULES_CONFIG.version,
            reason_codes: sc.reasonCodes,
            security_flag: sc.securityFlag,
          },
        },
        ...(opts?.reviewed && opts.reviewNote
          ? [
              {
                ts: createdAt,
                actor: "Elena Vance (AP Lead)",
                event: `review_${finalDec === "APPROVED" ? "approve" : finalDec === "REJECTED" ? "reject" : "request_info"}`,
                detail: { note: opts.reviewNote, final_decision: finalDec },
              },
            ]
          : []),
      ];

  return {
    run,
    decision: isRunning
      ? null
      : {
          decision: sc.decision,
          reason_codes: [...sc.reasonCodes],
          rationale: sc.rationale,
          rule_trace: clone(sc.ruleTrace),
          evidence: [],
          confidence: sc.confidence,
          next_action: clone(sc.nextAction),
          security_flag: sc.securityFlag,
          config_version: opts?.configVersion ?? INITIAL_RULES_CONFIG.version,
        },
    context: {
      ingest: { page_count: sc.sample.pages, sha256: `hm_${scenarioName.toLowerCase().slice(0, 12)}` },
      triage: { scanned: Boolean(sc.isScan), injection_findings: sc.injectionFindings ?? [] },
      extract: { extraction: clone(ext), llm_mode: "preview", grounding_warnings: sc.groundingWarnings ?? [] },
      vendor: clone(sc.vendorMatch),
      po: poClone,
      explanation: { vendor_email: sc.vendorEmail ?? null, used_template_fallback: false },
    },
    events: isRunning ? buildEventsForScenario(scenarioName, 1) : buildEventsForScenario(scenarioName),
    reviews,
    audit,
  };
}

function createInitialState(): PreviewState {
  const pos = clone(INITIAL_HELIOS_POS);
  // Pre-seed ledger snapshot consistent with HPO-4201 initial 14,000 billed before E1-B/C runs
  const runs = SEEDED_RUN_BLUEPRINTS.map((bp) =>
    makeRunDetailFromScenario(bp.id, bp.scenarioName, buildIso(bp.daysAgo, bp.time), {
      reviewed: bp.reviewed,
      overrideDecision: bp.overrideDecision,
      reviewNote: bp.reviewNote,
    }),
  );
  return {
    runs,
    pos,
    rules: clone(INITIAL_RULES_CONFIG),
    seqCounter: 100,
  };
}

function loadState(): PreviewState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as PreviewState;
      if (parsed && Array.isArray(parsed.runs) && Array.isArray(parsed.pos) && parsed.rules) {
        return parsed;
      }
    }
  } catch {
    // ignore corrupt localStorage
  }
  return createInitialState();
}

let state: PreviewState = loadState();
const listeners = new Set<() => void>();

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
  listeners.forEach((fn) => fn());
}

export function subscribePreview(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function resetPreviewState(): void {
  state = createInitialState();
  saveState();
}

export function getPreviewSamples(): SampleItem[] {
  return HELIOS_SCENARIOS.map((s) => s.sample);
}

export function getPreviewScenarioMeta(sampleName?: string | null) {
  return HELIOS_SCENARIOS.find((s) => s.sample.name === sampleName) ?? null;
}

export function getPreviewRuns(): RunSummary[] {
  return [...state.runs]
    .sort((a, b) => (a.run.created_at < b.run.created_at ? 1 : -1))
    .map((d) => ({
      ...d.run,
      rationale: d.decision?.rationale ?? d.run.rationale,
      next_action: d.decision?.next_action ?? d.run.next_action,
      confidence: d.decision?.confidence ?? d.run.confidence,
    }));
}

export function getPreviewRun(id: string): RunDetail | null {
  const found = state.runs.find((r) => r.run.id === id);
  return found ? clone(found) : null;
}

export function startPreviewSampleRun(sampleName: string, customFileName?: string): { run_id: string } {
  const sc = HELIOS_SCENARIOS.find((s) => s.sample.name === sampleName) ?? HELIOS_SCENARIOS[0];
  state.seqCounter += 1;
  const runId = `run-live-${state.seqCounter}`;
  const nowIso = new Date().toISOString();

  // Compute live PO ledger dynamically if scenario ties to a PO
  const poRecord = sc.poMatch.po_number ? state.pos.find((p) => p.po_number === sc.poMatch.po_number) : undefined;
  const thisNet = Number(sc.extraction.subtotal ?? sc.extraction.total ?? 0);
  const dynamicLedger = poRecord
    ? {
        po_number: poRecord.po_number,
        status: poRecord.status,
        po_total: poRecord.total,
        billed_to_date: poRecord.billed,
        this_invoice: thisNet.toFixed(2),
        remaining_before: poRecord.remaining,
        remaining_after: (Number(poRecord.remaining) - thisNet).toFixed(2),
      }
    : null;

  const runningDetail = makeRunDetailFromScenario(runId, sc.sample.name, nowIso, {
    running: true,
    customFileName,
    configVersion: state.rules.version,
    ledgerSnapshot: dynamicLedger,
  });

  state.runs.unshift(runningDetail);
  saveState();

  // Animate stages progressively so the user experiences a realistic live run!
  const finalDetail = makeRunDetailFromScenario(runId, sc.sample.name, nowIso, {
    running: false,
    customFileName,
    configVersion: state.rules.version,
    ledgerSnapshot: dynamicLedger,
  });

  // Evaluate live dynamic ledger overrun for E1-B / E1-C so running B then C visibly changes outcome
  if (poRecord && sc.sample.name === "E1C_split_audit_overrun") {
    const remAfter = Number(poRecord.remaining) - thisNet;
    if (remAfter >= -Number(poRecord.total) * Number(state.rules.rules.R08.params.tolerance_pct ?? 0.01)) {
      finalDetail.run.decision = "APPROVED";
      finalDetail.run.system_decision = "APPROVED";
      finalDetail.run.reason_codes = [];
      if (finalDetail.decision) {
        finalDetail.decision.decision = "APPROVED";
        finalDetail.decision.reason_codes = [];
        finalDetail.decision.rationale = `Auto-approved under current PO balance: HPO-4201 had ${Number(poRecord.remaining).toLocaleString()} USD remaining, sufficient for ${thisNet.toLocaleString()} USD.`;
      }
    } else {
      const overAmt = Math.abs(remAfter);
      finalDetail.run.decision = "NEEDS_REVIEW";
      finalDetail.run.system_decision = "NEEDS_REVIEW";
      finalDetail.run.reason_codes = ["PO_OVER_BALANCE"];
      if (finalDetail.decision) {
        finalDetail.decision.rationale = `Held for human review: HPO-4201 has ${Number(poRecord.remaining).toLocaleString()} USD remaining, so this ${thisNet.toLocaleString()} USD invoice overruns the PO by ${overAmt.toLocaleString()} USD.`;
      }
    }
  }

  let step = 1;
  const tick = () => {
    const target = state.runs.find((r) => r.run.id === runId);
    if (!target) return;
    step += 1;
    if (step < PIPELINE_STAGES.length) {
      target.events = finalDetail.events.slice(0, step);
      saveState();
      window.setTimeout(tick, step === 3 ? 650 : 280);
    } else {
      // Finalize run & post to ledger if approved
      target.run = finalDetail.run;
      target.decision = finalDetail.decision;
      target.events = finalDetail.events;
      target.audit = finalDetail.audit;
      target.context = finalDetail.context;
      if (target.run.decision === "APPROVED" && poRecord && sc.sample.name === "E1B_split_audit_phase2") {
        const nextBilled = Math.min(Number(poRecord.total), Number(poRecord.billed) + thisNet);
        poRecord.billed = nextBilled.toFixed(2);
        poRecord.remaining = Math.max(0, Number(poRecord.total) - nextBilled).toFixed(2);
      }
      saveState();
    }
  };
  window.setTimeout(tick, 320);

  return { run_id: runId };
}

export function reviewPreviewRun(
  runId: string,
  action: "approve" | "reject" | "request_info",
  note: string,
  reviewer = "Elena Vance (AP Lead)",
): { run_id: string; final_decision: DecisionType; ledger_posted: boolean } {
  const detail = state.runs.find((r) => r.run.id === runId);
  if (!detail) throw new Error("Run not found");
  const newDec: DecisionType = action === "approve" ? "APPROVED" : action === "reject" ? "REJECTED" : "INFO_REQUESTED";
  detail.run.reviewed = true;
  detail.run.decision = newDec;
  detail.reviews.push({
    reviewer,
    action,
    note,
    created_at: new Date().toISOString(),
  });
  let ledgerPosted = false;
  if (action === "approve" && detail.run.po_number) {
    const po = state.pos.find((p) => p.po_number === detail.run.po_number);
    if (po) {
      const amt = Number(detail.context?.extract?.extraction?.subtotal ?? detail.run.total ?? 0);
      po.billed = (Number(po.billed) + amt).toFixed(2);
      po.remaining = (Number(po.total) - Number(po.billed)).toFixed(2);
      ledgerPosted = true;
    }
  }
  detail.audit.push({
    ts: new Date().toISOString(),
    actor: reviewer,
    event: `review_${action}`,
    detail: { note, system_decision: detail.run.system_decision, final_decision: newDec, ledger_posted: ledgerPosted },
  });
  saveState();
  return { run_id: runId, final_decision: newDec, ledger_posted: ledgerPosted };
}

export function getPreviewReviewQueue(): RunSummary[] {
  return getPreviewRuns().filter((r) => r.system_decision === "NEEDS_REVIEW" && !r.reviewed);
}

export function getPreviewDashboard(): DashboardMetrics {
  const completed = state.runs.filter((r) => r.run.status === "completed").map((d) => d.run);
  const n = completed.length;
  const byDec: Record<string, number> = {};
  const blocked: Record<string, number> = {};
  const reasonCounts: Record<string, number> = {};
  const byDay: Record<string, Record<string, number>> = {};
  let touchless = 0;
  let overrides = 0;
  let pendingReview = 0;
  let durSum = 0;
  let durCount = 0;

  for (const r of completed) {
    const sys = r.system_decision ?? "NEEDS_REVIEW";
    byDec[sys] = (byDec[sys] ?? 0) + 1;
    if (sys === "APPROVED") touchless += 1;
    if (r.reviewed) overrides += 1;
    if (sys === "NEEDS_REVIEW" && !r.reviewed) pendingReview += 1;
    if (r.duration_ms) {
      durSum += r.duration_ms;
      durCount += 1;
    }

    const codes = new Set(r.reason_codes ?? []);
    if (r.total !== null && (sys === "REJECTED" || codes.has("DUP_FUZZY") || codes.has("PO_OVER_BALANCE"))) {
      const cur = r.currency ?? "USD";
      blocked[cur] = (blocked[cur] ?? 0) + Number(r.total);
    }
    if (sys !== "APPROVED") {
      for (const c of r.reason_codes ?? []) {
        reasonCounts[c] = (reasonCounts[c] ?? 0) + 1;
      }
    }
    const day = r.created_at.slice(0, 10);
    byDay[day] = byDay[day] ?? {};
    byDay[day][sys] = (byDay[day][sys] ?? 0) + 1;
  }

  const blockedStr: Record<string, string> = {};
  Object.entries(blocked).forEach(([k, v]) => (blockedStr[k] = v.toFixed(2)));

  return {
    total_runs: n,
    by_decision: byDec,
    touchless_rate: n ? touchless / n : 0,
    touchless_count: touchless,
    avg_seconds: durCount ? durSum / durCount / 1000 : 0,
    exceptions: n - touchless,
    overrides,
    blocked_amount: blockedStr,
    minutes_saved: touchless * 9, // grounded in industry manual benchmark (~9 min handling)
    manual_minutes_assumption: 9,
    reason_codes: Object.entries(reasonCounts)
      .map(([code, count]) => ({ code, count }))
      .sort((a, b) => b.count - a.count),
    over_time: Object.entries(byDay)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([day, counts]) => ({ day, ...counts })),
    pending_review: pendingReview,
  };
}

export function getPreviewMaster(): MasterDataResponse {
  return {
    vendors: clone(HELIOS_VENDORS),
    purchase_orders: clone(state.pos),
  };
}

export function getPreviewRules(): RulesConfigResponse {
  return clone(state.rules);
}

export function savePreviewOverrides(rulesOverrides: Record<string, { params?: Record<string, string> }>): { version: string } {
  Object.entries(rulesOverrides).forEach(([ruleId, patch]) => {
    if (state.rules.rules[ruleId] && patch.params) {
      Object.entries(patch.params).forEach(([k, v]) => {
        state.rules.rules[ruleId].params[k] = v;
      });
    }
  });
  const shortHash = Math.random().toString(16).slice(2, 6);
  const newVersion = `v2.4.${state.rules.versions.length}-${shortHash}`;
  state.rules.version = newVersion;
  state.rules.versions.unshift({ version: newVersion, created_at: new Date().toISOString() });
  saveState();
  return { version: newVersion };
}

export function simulatePreviewRun(
  runId: string,
  rulesOverrides?: Record<string, { params?: Record<string, string> }>,
): SimulationResult {
  const detail = state.runs.find((r) => r.run.id === runId);
  if (!detail || !detail.decision) throw new Error("Run not found");

  const mergedParams = (ruleId: string, key: string): number => {
    const patchVal = rulesOverrides?.[ruleId]?.params?.[key];
    if (patchVal !== undefined) return Number(patchVal);
    return Number(state.rules.rules[ruleId]?.params[key] ?? 0);
  };

  const orig = detail.run.system_decision ?? detail.decision.decision;
  let nextDec: DecisionType = orig;
  const changed: SimulationResult["rules_changed"] = [];

  // Realistic R07 tolerance check (e.g., HM2 has EUR 18.00 variance on 14,500.00 EUR)
  if (detail.run.sample_name === "HM2_sterilization_tolerance") {
    const floor = mergedParams("R07", "abs_floor");
    const autoPct = mergedParams("R07", "auto_pct");
    const allowed = Math.max(floor, 14500 * autoPct);
    if (18.0 > allowed) {
      nextDec = "NEEDS_REVIEW";
      changed.push({
        rule_id: "R07",
        name: "Amount variance tolerance",
        before: "pass",
        after: "fail",
        message: `EUR 18.00 variance exceeds tightened limit of EUR ${allowed.toFixed(2)}.`,
      });
    }
  }

  // Realistic R05 implied PO check (e.g., E2 has score 0.82)
  if (detail.run.sample_name === "E2_scanned_implied_po") {
    const minScore = mergedParams("R05", "implied_auto_min_score");
    if (0.82 >= minScore) {
      nextDec = "APPROVED";
      changed.push({
        rule_id: "R05",
        name: "Purchase order exists",
        before: "warn",
        after: "pass",
        message: `Inferred score 0.82 now meets lowered auto-accept threshold ${minScore.toFixed(2)}.`,
      });
    }
  }

  // Realistic R08 cumulative balance check (e.g., E1-C overruns by 2,200 on 36,000 PO = 6.11%)
  if (detail.run.sample_name === "E1C_split_audit_overrun") {
    const tolPct = mergedParams("R08", "tolerance_pct");
    const allowedTotal = 36000 * (1 + tolPct);
    if (38200 <= allowedTotal) {
      nextDec = "APPROVED";
      changed.push({
        rule_id: "R08",
        name: "Cumulative PO balance",
        before: "fail",
        after: "pass",
        message: `38,200.00 USD fits inside raised PO cap ${allowedTotal.toFixed(2)} USD (${(tolPct * 100).toFixed(1)}% overrun tolerance).`,
      });
    }
  }

  // Realistic R12 confidence floor check (e.g., E2 lowest critical confidence is 0.86)
  if (detail.run.sample_name === "E2_scanned_implied_po") {
    const floor = mergedParams("R12", "floor");
    if (0.86 < floor) {
      nextDec = "NEEDS_REVIEW";
      changed.push({
        rule_id: "R12",
        name: "Extraction confidence floor",
        before: "pass",
        after: "warn",
        message: `Lowest critical confidence 0.86 falls below raised floor ${floor.toFixed(2)}.`,
      });
    }
  }

  // If still APPROVED and no rule failed, ensure no stale review
  if (changed.length === 0) {
    nextDec = orig;
  } else {
    const hasFailure = changed.some((c) => c.after === "fail" || c.after === "warn");
    if (!hasFailure && changed.every((c) => c.after === ("pass" as RuleStatus))) {
      nextDec = "APPROVED";
    }
  }

  return {
    original_decision: orig,
    decision: nextDec,
    changed: nextDec !== orig,
    config_version: state.rules.version,
    rules_changed: changed,
  };
}

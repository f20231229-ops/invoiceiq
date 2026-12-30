import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import type {
  ExtractionData,
  FieldMeta,
  PoMatch,
  RuleTraceItem,
  RunDetail,
  RunEvent,
  VendorMatch,
} from "../types";
import { FIELD_LABELS, PIPELINE_STAGES, REASON_LABELS } from "../demo/heliosData";
import { getPreviewScenarioMeta, subscribePreview } from "../demo/previewStore";
import {
  fetchRunDetail,
  formatMoney,
  getDataMode,
  simulateRulesOnRun,
} from "../services/dataClient";
import {
  IconArrowLeft,
  IconCheck,
  IconCopy,
  IconMail,
  IconShieldAlert,
  IconZoomIn,
  IconZoomOut,
} from "../components/Icons";
import {
  ConfidencePill,
  DECISION_STYLES,
  DecisionBadge,
  ErrorBanner,
  LoadingState,
  Panel,
  PreviewInvoiceDocument,
  RuleStatusPill,
  Tag,
} from "../components/UiPrimitives";

const NON_BLOCKING = new Set(["WITHIN_TOLERANCE"]);

function computeStageState(events: RunEvent[], key: string): "pending" | "running" | "done" | "warn" | "failed" {
  const list = events.filter((e) => e.stage === key);
  if (list.length === 0) return "pending";
  const last = list[list.length - 1];
  if (last.status === "failed") return "failed";
  if (last.status !== "completed") return "running";
  const p = last.payload as Record<string, unknown>;
  const counts = p.counts as { fail?: number; warn?: number } | undefined;
  if (key === "rules" && ((counts?.fail ?? 0) + (counts?.warn ?? 0) > 0)) return "warn";
  const inj = p.injection_findings as unknown[] | undefined;
  if (key === "triage" && (inj?.length ?? 0) > 0) return "warn";
  if (key === "vendor_check" && p.status && p.status !== "approved") return "warn";
  if (key === "po_match" && p.method && p.method !== "explicit") return "warn";
  return "done";
}

function LivePdfViewer({
  runId,
  pages,
  meta,
  selected,
  onPick,
}: {
  runId: string;
  pages: number;
  meta: Record<string, FieldMeta>;
  selected: string | null;
  onPick: (k: string) => void;
}) {
  const [page, setPage] = useState(1);
  useEffect(() => {
    if (selected && meta[selected]?.page) setPage(meta[selected].page);
  }, [selected, meta]);
  const boxes = Object.entries(meta).filter(([, m]) => m.bbox && m.page === page);

  return (
    <div className="space-y-2.5">
      {pages > 1 && (
        <div className="flex gap-1.5">
          {Array.from({ length: pages }, (_, i) => i + 1).map((p) => (
            <button
              key={p}
              onClick={() => setPage(p)}
              className={`rounded-lg px-2.5 py-1 text-xs font-medium ${
                p === page ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              Page {p}
            </button>
          ))}
        </div>
      )}
      <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <img src={`/api/runs/${runId}/page/${page}.png`} alt={`Invoice page ${page}`} className="block w-full" />
        {boxes.map(([k, m]) => {
          if (!m.bbox) return null;
          const b = m.bbox;
          const sel = k === selected;
          return (
            <button
              key={k}
              onClick={() => onPick(k)}
              title={`${FIELD_LABELS[k] ?? k}: ${m.text_span ?? ""}`}
              className={`absolute rounded-sm border-2 transition ${
                sel ? "border-[#C19F2C] bg-[#FAF4E1]/70" : "border-[#00978D]/80 bg-[#E6F4F2]/40 hover:bg-[#E6F4F2]/70"
              }`}
              style={{
                left: `${b.x0 * 100 - 0.4}%`,
                top: `${b.y0 * 100 - 0.2}%`,
                width: `${(b.x1 - b.x0) * 100 + 0.8}%`,
                height: `${(b.y1 - b.y0) * 100 + 0.4}%`,
              }}
            />
          );
        })}
      </div>
      <p className="text-[11px] text-slate-500">
        {boxes.length
          ? "Click any highlighted bounding box to inspect the extracted field."
          : "No text-layer evidence boxes on this page (scanned PDF)."}
      </p>
    </div>
  );
}

export default function RunInspector() {
  const { id = "" } = useParams();
  const [detail, setDetail] = useState<RunDetail | null>(null);
  const [events, setEvents] = useState<RunEvent[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [tab, setTab] = useState<"fields" | "match" | "rules" | "ledger" | "audit" | "raw">("fields");
  const [selectedField, setSelectedField] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [simMsg, setSimMsg] = useState<string | null>(null);
  const [copiedEmail, setCopiedEmail] = useState(false);
  const esRef = useRef<EventSource | null>(null);

  const mergeEvents = useCallback((incoming: RunEvent[]) => {
    setEvents((prev) => {
      const map = new Map(prev.map((e) => [e.seq, e]));
      incoming.forEach((e) => map.set(e.seq, e));
      return [...map.values()].sort((a, b) => a.seq - b.seq);
    });
  }, []);

  const loadRun = useCallback(async () => {
    try {
      const d = await fetchRunDetail(id);
      setDetail(d);
      mergeEvents(d.events);
      setErr(null);
      return d;
    } catch (e) {
      setErr((e as Error).message);
      return null;
    }
  }, [id, mergeEvents]);

  useEffect(() => {
    setDetail(null);
    setEvents([]);
    setSelectedField(null);
    setSimMsg(null);
    setZoom(1);
    let cancelled = false;
    let poll: number | null = null;

    void loadRun().then((d) => {
      if (cancelled || !d || d.run.status !== "running") return;
      if (getDataMode() === "live") {
        const es = new EventSource(`/api/runs/${id}/events`);
        esRef.current = es;
        es.addEventListener("stage", (ev) => mergeEvents([JSON.parse((ev as MessageEvent).data) as RunEvent]));
        es.addEventListener("end", () => {
          es.close();
          void loadRun();
        });
      }
      poll = window.setInterval(() => {
        void loadRun().then((x) => {
          if (x && x.run.status !== "running" && poll !== null) window.clearInterval(poll);
        });
      }, 450);
    });

    const unsubPreview = subscribePreview(() => {
      if (getDataMode() === "preview") void loadRun();
    });

    return () => {
      cancelled = true;
      unsubPreview();
      esRef.current?.close();
      if (poll !== null) window.clearInterval(poll);
    };
  }, [id, loadRun, mergeEvents]);

  const stagePayload = useCallback(
    (key: string): Record<string, unknown> | null => {
      const done = events.filter((e) => e.stage === key && e.status === "completed");
      return done.length ? done[done.length - 1].payload : null;
    },
    [events],
  );

  const ctx = detail?.context ?? null;
  const ext: ExtractionData | null =
    (stagePayload("extract")?.extraction as ExtractionData | undefined) ?? ctx?.extract?.extraction ?? null;
  const vendor: VendorMatch | null = (stagePayload("vendor_check") as unknown as VendorMatch | null) ?? ctx?.vendor ?? null;
  const po: PoMatch | null = (stagePayload("po_match") as unknown as PoMatch | null) ?? ctx?.po ?? null;
  const trace: RuleTraceItem[] | null =
    (stagePayload("rules")?.rule_trace as RuleTraceItem[] | undefined) ?? detail?.decision?.rule_trace ?? null;
  const expl =
    (stagePayload("explain")?.explanation as { vendor_email?: { to?: string | null; subject: string; body: string } | null; used_template_fallback?: boolean } | undefined) ??
    ctx?.explanation ??
    null;
  const pages = Number(stagePayload("ingest")?.pages ?? ctx?.ingest?.page_count ?? 1);
  const meta: Record<string, FieldMeta> = useMemo(() => ext?.field_meta ?? {}, [ext]);

  const scenarioMeta = getPreviewScenarioMeta(detail?.run.sample_name);
  const isPreviewMode = detail?.run.llm_mode === "preview" || getDataMode() === "preview";

  const handleRerunSim = async () => {
    try {
      const res = await simulateRulesOnRun(id, {});
      setSimMsg(
        res.changed
          ? `Under active policy (${res.config_version}), outcome shifts from ${res.original_decision} to ${res.decision}.`
          : `Unchanged under active policy (${res.config_version}): ${res.decision}.`,
      );
    } catch (e) {
      setSimMsg((e as Error).message);
    }
  };

  if (err && !detail) return <ErrorBanner message={err} onRetry={() => void loadRun()} />;
  if (!detail) return <LoadingState label="Opening run inspector" />;

  const running = detail.run.status === "running";
  const decision = detail.decision;
  const cur = ext?.currency ?? detail.run.currency ?? "USD";
  const completedCount = PIPELINE_STAGES.filter((s) => {
    const st = computeStageState(events, s.key);
    return st === "done" || st === "warn" || st === "failed";
  }).length;
  const progressPct = (completedCount / PIPELINE_STAGES.length) * 100;

  const decStyle = decision ? DECISION_STYLES[decision.decision] : null;
  const emailDraft = expl?.vendor_email;

  return (
    <div className="space-y-5">
      {/* Header row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <Link
            to="/intake"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-sm hover:bg-slate-50"
          >
            <IconArrowLeft className="h-3.5 w-3.5" />
            Intake
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-slate-900">{detail.run.file_name}</h2>
              {running ? (
                <Tag tone="blue">● Live pipeline</Tag>
              ) : (
                <Tag tone="slate">Completed</Tag>
              )}
              {detail.run.reviewed && <Tag tone="amber">Human override</Tag>}
            </div>
            <div className="mt-0.5 text-xs text-slate-500">
              {detail.run.vendor_name ?? "Supplier pending"} · Run ID <span className="font-mono">{id}</span>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {detail.run.duration_ms && (
            <span className="rounded-lg bg-slate-100 px-2.5 py-1 font-mono text-xs text-slate-600 tabular-nums">
              {(detail.run.duration_ms / 1000).toFixed(2)}s
            </span>
          )}
          <DecisionBadge decision={running ? null : detail.run.decision} size="md" />
        </div>
      </div>

      {/* Horizontal 10-Stage Pipeline Stepper */}
      <section className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm">
        <div className="mb-3 flex items-center justify-between text-xs">
          <span className="font-semibold text-slate-800">
            10-Stage Pipeline Progress
          </span>
          <span className="font-mono text-slate-500 tabular-nums">
            {completedCount} / {PIPELINE_STAGES.length} stages
          </span>
        </div>
        <div className="mb-4 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
          <div
            className="h-1.5 rounded-full bg-[#00978D] transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5 lg:grid-cols-10">
          {PIPELINE_STAGES.map((stage, idx) => {
            const st = computeStageState(events, stage.key);
            const last = [...events].reverse().find((e) => e.stage === stage.key && e.status === "completed");
            const cls = {
              pending: "border-[#DAD6E8] bg-[#F6F5FA] text-[#7D78B8]",
              running: "border-[#7D78B8] bg-[#ECEAF5] text-[#433D75] ring-2 ring-[#B5B1D8]/50",
              done: "border-[#9FD4CE] bg-[#E6F4F2] text-[#00665F]",
              warn: "border-[#E5D292] bg-[#FAF4E1] text-[#7A610C]",
              failed: "border-[#E3BCC3] bg-[#F9ECEF] text-[#852B39]",
            }[st];
            return (
              <button
                key={stage.key}
                onClick={() => {
                  if (stage.key === "rules") setTab("rules");
                  else if (stage.key === "vendor_check" || stage.key === "po_match") setTab("match");
                  else if (stage.key === "persist") setTab("audit");
                  else setTab("fields");
                }}
                title={`${stage.label}: ${last?.summary ?? stage.what}`}
                className={`flex flex-col items-start rounded-xl border px-2.5 py-2 text-left transition hover:brightness-95 ${cls}`}
              >
                <div className="flex w-full items-center justify-between gap-1 text-[10px] font-bold">
                  <span>{idx + 1}</span>
                  <span>
                    {st === "done" ? "✓" : st === "warn" ? "!" : st === "failed" ? "✕" : st === "running" ? "◔" : "○"}
                  </span>
                </div>
                <span className="mt-0.5 truncate text-[11px] font-semibold">{stage.short}</span>
                <span className="font-mono text-[9px] opacity-70 tabular-nums">
                  {last?.duration_ms ? `${last.duration_ms}ms` : st === "running" ? "…" : "—"}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Executive Decision Card */}
      {!running && decision && decStyle && (
        <section
          role="region"
          aria-label="Decision"
          className={`rounded-2xl border-2 bg-white p-5 shadow-sm ${decStyle.border}`}
        >
          {decision.security_flag && (
            <div className="mb-4 flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-xs font-semibold text-white">
              <IconShieldAlert className="h-4 w-4 shrink-0" />
              Security flag raised: instruction-like text detected inside the document and completely ignored by the extraction schema.
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <DecisionBadge decision={decision.decision} size="lg" />
            {detail.run.reviewed && (
              <span className="inline-flex items-center gap-1.5 text-xs text-slate-600">
                Overridden by reviewer to <DecisionBadge decision={detail.run.decision} size="sm" />
              </span>
            )}
            <div className="flex flex-wrap gap-1.5">
              {decision.reason_codes.map((c) => (
                <Tag key={c} mono tone={NON_BLOCKING.has(c) ? "teal" : c === "INJECTION_DETECTED" || c === "VENDOR_BLOCKED" ? "red" : "amber"}>
                  {c}
                </Tag>
              ))}
            </div>
            <div className="ml-auto flex items-center gap-2 text-xs text-slate-500">
              <span>Confidence</span>
              <ConfidencePill value={decision.confidence} />
            </div>
          </div>

          <p className="mt-3 text-sm leading-relaxed text-slate-800">{decision.rationale}</p>

          {decision.reason_codes.length > 0 && (
            <ul className="mt-2.5 space-y-1 text-xs text-slate-600">
              {decision.reason_codes.map((c) => (
                <li key={c} className="flex items-center gap-2">
                  <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
                  <span>{REASON_LABELS[c] ?? c}</span>
                </li>
              ))}
            </ul>
          )}

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3.5 text-xs">
            <div className="text-slate-600">
              <b className="text-slate-900">Next action:</b> {decision.next_action.detail ?? decision.next_action.kind}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {decision.decision === "NEEDS_REVIEW" && !detail.run.reviewed && (
                <Link
                  to="/review"
                  className="rounded-xl bg-amber-500 px-3.5 py-1.5 font-semibold text-white shadow-sm hover:bg-amber-600"
                >
                  Decide in queue
                </Link>
              )}
              <button
                onClick={() => void handleRerunSim()}
                className="rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
              >
                Re-run with active rules
              </button>
            </div>
          </div>

          {simMsg && (
            <div className="mt-3 rounded-lg border border-[#C7C3E2] bg-[#ECEAF5] px-3.5 py-2 text-xs text-[#433D75]">
              {simMsg}
            </div>
          )}

          {emailDraft && (
            <div className="mt-4 rounded-xl border border-sky-200 bg-sky-50/70 p-4">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-sky-900">
                  <IconMail className="h-4 w-4 text-sky-600" />
                  Drafted vendor clarification email (not sent automatically)
                </span>
                <button
                  onClick={() => {
                    void navigator.clipboard?.writeText(`Subject: ${emailDraft.subject}\n\n${emailDraft.body}`);
                    setCopiedEmail(true);
                    window.setTimeout(() => setCopiedEmail(false), 1800);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-sky-800 hover:bg-sky-100"
                >
                  {copiedEmail ? <IconCheck className="h-3 w-3" /> : <IconCopy className="h-3 w-3" />}
                  {copiedEmail ? "Copied" : "Copy draft"}
                </button>
              </div>
              <div className="text-xs text-slate-600">
                <b>To:</b> {emailDraft.to ?? "billing@supplier.example"} · <b>Subject:</b> {emailDraft.subject}
              </div>
              <pre className="mt-2 whitespace-pre-wrap rounded-lg bg-white/80 p-3 font-sans text-xs leading-relaxed text-slate-800 ring-1 ring-sky-100">
                {emailDraft.body}
              </pre>
            </div>
          )}

          <div className="mt-3 text-[11px] text-slate-400">
            Policy version <span className="font-mono">{decision.config_version}</span> ·{" "}
            {expl?.used_template_fallback ? "deterministic template rationale" : "rationale verified against rule trace"}
          </div>
        </section>
      )}

      {running && (
        <div className="hd-tint rounded-xl border-dashed p-6 text-center text-sm font-medium text-[#433D75]">
          Processing pipeline in real time… the decision card will appear once stage 10 completes.
        </div>
      )}

      {/* Split Inspection Workspace */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Document viewer */}
        <Panel
          title="Document & Evidence"
          subtitle={isPreviewMode ? "Interactive synthetic invoice preview" : "PDF page with text-layer bounding boxes"}
          className="xl:col-span-6"
          right={
            isPreviewMode ? (
              <div className="flex items-center gap-1">
                <button
                  onClick={() => setZoom((z) => Math.max(0.8, Number((z - 0.1).toFixed(1))))}
                  className="rounded-lg border border-slate-200 p-1 text-slate-600 hover:bg-slate-50"
                  aria-label="Zoom out"
                >
                  <IconZoomOut className="h-3.5 w-3.5" />
                </button>
                <span className="w-10 text-center font-mono text-[11px] text-slate-500">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  onClick={() => setZoom((z) => Math.min(1.3, Number((z + 0.1).toFixed(1))))}
                  className="rounded-lg border border-slate-200 p-1 text-slate-600 hover:bg-slate-50"
                  aria-label="Zoom in"
                >
                  <IconZoomIn className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : undefined
          }
        >
          {isPreviewMode ? (
            <PreviewInvoiceDocument
              ext={ext}
              meta={meta}
              selected={selectedField}
              onPick={(k) => {
                setSelectedField(k);
                setTab("fields");
              }}
              isScan={Boolean(scenarioMeta?.isScan ?? detail.run.scanned)}
              docHeaderNote={scenarioMeta?.docHeaderNote}
              injectionFooter={scenarioMeta?.docInjectionFooter}
              zoom={zoom}
            />
          ) : (
            <LivePdfViewer
              runId={id}
              pages={pages}
              meta={meta}
              selected={selectedField}
              onPick={(k) => {
                setSelectedField(k);
                setTab("fields");
              }}
            />
          )}
        </Panel>

        {/* Tabbed details drawer */}
        <Panel
          title="Inspection Details"
          className="xl:col-span-6"
          noPad
          right={
            <div className="flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1">
              {(
                [
                  ["fields", "Fields"],
                  ["match", "Match"],
                  ["rules", "Rules"],
                  ["ledger", "Ledger"],
                  ["audit", "Audit"],
                  ["raw", "JSON"],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  onClick={() => setTab(k)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                    tab === k ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          }
        >
          <div className="max-h-[640px] overflow-auto p-5 thin-scroll">
            {tab === "fields" && (
              <div className="space-y-4">
                {!ext ? (
                  <p className="text-sm text-slate-500">Waiting for extraction stage…</p>
                ) : (
                  <>
                    <table className="w-full text-xs">
                      <tbody className="divide-y divide-slate-100">
                        {Object.keys(FIELD_LABELS)
                          .filter((k) => {
                            const val = (ext as unknown as Record<string, unknown>)[k];
                            return val !== null && val !== undefined;
                          })
                          .map((k) => {
                            const val = String((ext as unknown as Record<string, unknown>)[k]);
                            const active = selectedField === k;
                            return (
                              <tr
                                key={k}
                                onClick={() => setSelectedField(k)}
                                className={`cursor-pointer transition ${
                                  active ? "bg-amber-50" : "hover:bg-slate-50"
                                }`}
                              >
                                <td className="py-2.5 pr-3 text-slate-500">{FIELD_LABELS[k]}</td>
                                <td className="py-2.5 font-mono font-medium text-slate-900">{val}</td>
                                <td className="py-2.5 text-right">
                                  <ConfidencePill value={meta[k]?.confidence} />
                                </td>
                              </tr>
                            );
                          })}
                      </tbody>
                    </table>

                    {(ext.missing_fields?.length ?? 0) > 0 && (
                      <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                        <div className="font-semibold">Missing fields (intentionally not guessed):</div>
                        <ul className="mt-1 list-disc space-y-0.5 pl-4">
                          {ext.missing_fields!.map((m) => (
                            <li key={m.field}>
                              <b>{FIELD_LABELS[m.field] ?? m.field}:</b> {m.reason}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {(ext.lines?.length ?? 0) > 0 && (
                      <div>
                        <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                          Extracted Line Items
                        </div>
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="border-b border-slate-200 text-left text-[10px] font-semibold uppercase text-slate-500">
                              <th className="py-1.5">Description</th>
                              <th className="py-1.5 text-right">Qty</th>
                              <th className="py-1.5 text-right">Unit</th>
                              <th className="py-1.5 text-right">Amount</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {ext.lines!.map((l, i) => (
                              <tr key={i}>
                                <td className="py-2 pr-2 text-slate-800">{l.description}</td>
                                <td className="py-2 text-right tabular-nums text-slate-600">{l.quantity ?? "—"}</td>
                                <td className="py-2 text-right font-mono tabular-nums text-slate-600">
                                  {l.unit_price ? formatMoney(l.unit_price) : "—"}
                                </td>
                                <td className="py-2 text-right font-mono font-semibold tabular-nums text-slate-900">
                                  {formatMoney(l.amount)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {tab === "match" && (
              <div className="space-y-5 text-xs">
                <div>
                  <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Vendor Verification
                  </div>
                  {!vendor ? (
                    <p className="text-slate-500">Waiting for vendor check…</p>
                  ) : (
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-slate-900">
                          {vendor.matched_name ?? "No vendor match"}
                        </span>
                        {vendor.vendor_id && <Tag mono>{vendor.vendor_id}</Tag>}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <Tag tone={vendor.status === "approved" ? "green" : vendor.status === "blocked" ? "red" : "amber"}>
                          status: {vendor.status}
                        </Tag>
                        <Tag tone="teal">score {(vendor.match_score * 100).toFixed(0)}%</Tag>
                        {(vendor.match_basis ?? []).map((b) => (
                          <Tag key={b} tone="blue">
                            {b}
                          </Tag>
                        ))}
                        {vendor.bank_matches_master === true && <Tag tone="green">Bank verified</Tag>}
                        {vendor.bank_matches_master === false && (
                          <Tag tone="red">Bank mismatch (…{vendor.bank_observed_last4})</Tag>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                <div>
                  <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Purchase Order Match
                  </div>
                  {!po ? (
                    <p className="text-slate-500">Waiting for PO matching…</p>
                  ) : po.method === "none" ? (
                    <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-rose-900">
                      {po.note ?? "No matching purchase order found."}
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-sm font-bold text-slate-900">{po.po_number}</span>
                          <Tag tone={po.method === "explicit" ? "green" : "amber"}>
                            {po.method === "explicit" ? "Explicitly printed" : "Inferred match"}
                          </Tag>
                          {po.score !== undefined && po.score !== null && po.method === "implied" && (
                            <span className="text-slate-500">
                              score <b className="text-slate-800">{po.score.toFixed(2)}</b>
                              {po.margin ? ` · lead +${po.margin.toFixed(2)}` : ""}
                            </span>
                          )}
                        </div>
                      </div>

                      {po.method === "implied" && po.candidates && po.candidates.length > 0 && (
                        <div className="space-y-2.5">
                          <div className="text-[11px] font-semibold text-slate-500">Candidate Scoring Breakdown</div>
                          {po.candidates.map((cand, idx) => (
                            <div
                              key={cand.po_number}
                              className={`rounded-lg border p-3 ${
                                idx === 0 ? "border-[#9FD4CE] bg-[#E6F4F2]/50" : "border-[#DAD6E8] bg-white"
                              }`}
                            >
                              <div className="flex items-center justify-between">
                                <span className="font-mono font-bold text-[#182022]">
                                  {cand.po_number}{" "}
                                  <span className="font-sans text-[10px] font-medium text-[#525B61]">
                                    {idx === 0 ? "Best match" : "Runner-up"}
                                  </span>
                                </span>
                                <span className="font-mono font-bold text-[#007A72]">{cand.score.toFixed(2)}</span>
                              </div>
                              <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5 sm:grid-cols-4">
                                {Object.entries(cand.components).map(([k, val]) => (
                                  <div key={k}>
                                    <div className="flex justify-between text-[10px] text-[#525B61]">
                                      <span>{k.replace("_", " ")}</span>
                                      <span className="font-mono">{val.toFixed(2)}</span>
                                    </div>
                                    <div className="mt-0.5 h-1.5 rounded-full bg-[#ECEAF5]">
                                      <div
                                        className="h-1.5 rounded-full bg-[#00978D]"
                                        style={{ width: `${Math.min(100, val * 100)}%` }}
                                      />
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {tab === "rules" && (
              <div>
                {!trace ? (
                  <p className="text-sm text-slate-500">Rules have not executed yet…</p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {trace.map((r) => (
                      <div key={r.rule_id} className={`py-3 ${r.status === "skip" ? "opacity-50" : ""}`}>
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[11px] font-semibold text-slate-500">{r.rule_id}</span>
                            <span className="text-xs font-semibold text-slate-900">{r.name}</span>
                          </div>
                          <RuleStatusPill status={r.status} />
                        </div>
                        <p className="mt-1 text-xs text-slate-600">{r.message}</p>
                        {(r.threshold !== null && r.threshold !== undefined) || (r.reason_codes?.length ?? 0) > 0 ? (
                          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                            {r.threshold !== null && r.threshold !== undefined && (
                              <span className="font-mono">
                                observed {String(r.observed)} · threshold {String(r.threshold)}
                                {r.unit ? ` ${r.unit}` : ""}
                              </span>
                            )}
                            {r.reason_codes?.map((c) => (
                              <Tag key={c} mono tone={NON_BLOCKING.has(c) ? "teal" : "amber"}>
                                {c}
                              </Tag>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {tab === "ledger" && (
              <div>
                {(() => {
                  const led = po?.ledger;
                  if (!led) {
                    return <p className="text-sm text-slate-500">No PO ledger impact recorded for this run.</p>;
                  }
                  const total = Number(led.po_total);
                  const billed = Number(led.billed_to_date);
                  const thisInv = Number(led.this_invoice);
                  const scale = Math.max(1, total, billed + thisInv);
                  const remAfter = Number(led.remaining_after);
                  const over = remAfter < 0;
                  return (
                    <div className="space-y-4 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-sm font-bold text-slate-900">{led.po_number}</span>
                        <Tag tone="teal">{led.status}</Tag>
                      </div>

                      <div className="relative h-10 overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
                        <div
                          className="absolute inset-y-0 left-0 bg-slate-500 transition-all duration-500"
                          style={{ width: `${(billed / scale) * 100}%` }}
                          title="Previously billed"
                        />
                        <div
                          className={`absolute inset-y-0 transition-all duration-500 ${over ? "bg-[#A94151]" : "bg-[#00978D]"}`}
                          style={{ left: `${(billed / scale) * 100}%`, width: `${(thisInv / scale) * 100}%` }}
                          title="This invoice"
                        />
                        <div
                          className="absolute inset-y-0 border-r-2 border-dashed border-slate-950"
                          style={{ left: `${(total / scale) * 100}%` }}
                          title="PO cap"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div className="rounded-xl bg-slate-50 p-3">
                          <div className="text-slate-500">PO Authorized Total</div>
                          <div className="mt-0.5 font-mono text-sm font-bold text-slate-900 tabular-nums">
                            {formatMoney(total, cur)}
                          </div>
                        </div>
                        <div className="rounded-xl bg-slate-50 p-3">
                          <div className="text-slate-500">Previously Billed</div>
                          <div className="mt-0.5 font-mono text-sm font-bold text-slate-700 tabular-nums">
                            {formatMoney(billed, cur)}
                          </div>
                        </div>
                        <div className="rounded-lg bg-[#ECEAF5]/70 p-3">
                          <div className="text-[#525B61]">This Invoice (Net)</div>
                          <div className="mt-0.5 font-mono text-sm font-bold text-[#007A72] tabular-nums">
                            {formatMoney(thisInv, cur)}
                          </div>
                        </div>
                        <div className="rounded-xl bg-slate-50 p-3">
                          <div className="text-slate-500">Remaining Before</div>
                          <div className="mt-0.5 font-mono text-sm font-bold text-slate-900 tabular-nums">
                            {formatMoney(led.remaining_before, cur)}
                          </div>
                        </div>
                      </div>

                      <div
                        className={`rounded-xl border p-3.5 font-semibold ${
                          over
                            ? "border-rose-200 bg-rose-50 text-rose-900"
                            : "border-emerald-200 bg-emerald-50 text-emerald-900"
                        }`}
                      >
                        {over
                          ? `Exceeds authorized PO balance by ${formatMoney(-remAfter, cur)}`
                          : `${formatMoney(remAfter, cur)} remaining on PO after posting`}
                      </div>
                    </div>
                  );
                })()}
              </div>
            )}

            {tab === "audit" && (
              <div className="space-y-3 text-xs">
                {detail.reviews.map((rev, i) => (
                  <div key={`rev-${i}`} className="rounded-xl border border-amber-200 bg-amber-50 p-3">
                    <div className="font-semibold text-amber-900">
                      Human Review ({rev.action}) · {rev.reviewer}
                    </div>
                    <div className="mt-1 text-amber-800">“{rev.note}”</div>
                    <div className="mt-1 font-mono text-[10px] text-amber-700/70">{rev.created_at}</div>
                  </div>
                ))}
                {detail.audit.length === 0 ? (
                  <p className="text-slate-500">No audit entries logged yet.</p>
                ) : (
                  detail.audit.map((a, i) => (
                    <div key={i} className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-slate-900">{a.event}</span>
                        <span className="text-[10px] text-slate-400">{a.ts.slice(0, 19).replace("T", " ")}</span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500">actor: {a.actor}</div>
                      <pre className="mt-2 overflow-auto rounded-lg bg-white p-2 font-mono text-[10px] text-slate-600 ring-1 ring-slate-100">
                        {JSON.stringify(a.detail, null, 2)}
                      </pre>
                    </div>
                  ))
                )}
              </div>
            )}

            {tab === "raw" && (
              <pre className="overflow-auto rounded-xl bg-slate-900 p-4 font-mono text-[11px] leading-relaxed text-slate-200">
                {JSON.stringify({ extraction: ext, vendor, po, decision: detail.decision }, null, 2)}
              </pre>
            )}
          </div>
        </Panel>
      </div>
    </div>
  );
}

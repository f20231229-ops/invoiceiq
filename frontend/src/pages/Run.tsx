import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Json, STAGES, api, money, post } from "../api";
import { Card, Chip, ConfChip, DecisionBadge, ErrorBox, Spinner, StatusPill } from "../ui";

const REASONS: Record<string, string> = {
  INJECTION_DETECTED: "Text in the document tried to instruct the system",
  DUP_EXACT: "Same vendor and invoice number already processed",
  DUP_FILE: "This exact file was already processed",
  VENDOR_BLOCKED: "Vendor is blocked",
  VENDOR_UNKNOWN: "Vendor is not in the master",
  VENDOR_ON_HOLD: "Vendor is on hold",
  MISSING_FIELDS: "Critical fields are missing",
  UNREADABLE: "Document could not be read",
  DUP_FUZZY: "Looks like a resubmission",
  BANK_CHANGE: "Bank details differ from the master",
  PO_NOT_FOUND: "No matching purchase order",
  PO_IMPLIED: "PO inferred, not printed",
  PO_NOT_OPEN: "PO is not open",
  PO_OVER_BALANCE: "Exceeds the PO balance",
  AMOUNT_TOLERANCE: "Amount differs from the PO",
  MATH_MISMATCH: "Totals do not add up",
  CURRENCY_MISMATCH: "Currency differs from the PO",
  DATE_INVALID: "Invoice date is not acceptable",
  LOW_CONFIDENCE: "Low reading confidence",
  LINE_MISMATCH: "Lines differ from the PO",
  PIPELINE_ERROR: "A processing step failed",
  WITHIN_TOLERANCE: "Small variance, inside tolerance",
};
const BLOCKING = new Set(["WITHIN_TOLERANCE"]);
const FIELD_LABEL: Record<string, string> = {
  vendor_name: "Vendor", vendor_tax_id: "Vendor tax ID", vendor_email_domain: "Vendor email", invoice_number: "Invoice number",
  invoice_date: "Invoice date", due_date: "Due date", po_reference: "PO reference", currency: "Currency", subtotal: "Subtotal",
  tax_amount: "Tax", total: "Total",
};

type Ev = { seq: number; stage: string; status: string; summary: string; payload: Json; duration_ms: number | null };

function stageState(evs: Ev[], key: string): "pending" | "running" | "done" | "warn" | "failed" {
  const l = evs.filter((e) => e.stage === key);
  if (!l.length) return "pending";
  const last = l[l.length - 1];
  if (last.status === "failed") return "failed";
  if (last.status !== "completed") return "running";
  const p = last.payload;
  if (key === "rules" && (p.counts?.fail ?? 0) + (p.counts?.warn ?? 0) > 0) return "warn";
  if (key === "triage" && (p.injection_findings?.length ?? 0) > 0) return "warn";
  if (key === "extract" && (p.grounding_warnings?.length ?? 0) > 0) return "warn";
  if (key === "vendor_check" && p.status && p.status !== "approved") return "warn";
  if (key === "po_match" && p.method !== "explicit") return "warn";
  return "done";
}

function StageRail({ evs, selected, onSelect }: { evs: Ev[]; selected: string | null; onSelect: (k: string) => void }) {
  return (
    <ol className="space-y-1" aria-label="Pipeline stages">
      {STAGES.map((s, i) => {
        const st = stageState(evs, s.key);
        const last = [...evs].reverse().find((e) => e.stage === s.key && e.status !== "started");
        const icon = { pending: "○", running: "◔", done: "✓", warn: "!", failed: "✕" }[st];
        const tone = {
          pending: "text-slate-400 border-slate-200",
          running: "text-blue-700 border-blue-400 bg-blue-50",
          done: "text-green-800 border-green-200 bg-white",
          warn: "text-amber-800 border-amber-300 bg-amber-50",
          failed: "text-red-800 border-red-300 bg-red-50",
        }[st];
        return (
          <li key={s.key}>
            <button
              onClick={() => onSelect(s.key)}
              className={`w-full rounded border px-2 py-1.5 text-left text-sm transition ${tone} ${selected === s.key ? "ring-2 ring-slate-400" : ""}`}
              title={s.what}
            >
              <div className="flex items-center gap-2">
                <span className={`w-4 text-center font-bold ${st === "running" ? "animate-pulse" : ""}`} aria-hidden>{icon}</span>
                <span className="font-medium">{i + 1}. {s.label}</span>
                <span className="ml-auto text-xs tabular-nums text-slate-500">{last?.duration_ms !== null && last?.duration_ms !== undefined ? `${last.duration_ms} ms` : ""}</span>
              </div>
              <div className="ml-6 truncate text-xs text-slate-500">
                {st === "pending" ? s.what : st === "running" ? "Working…" : last?.summary}
              </div>
              <span className="sr-only">{st}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

function Viewer({ runId, pages, meta, selected, onPick }: { runId: string; pages: number; meta: Json; selected: string | null; onPick: (k: string) => void }) {
  const [page, setPage] = useState(1);
  const boxes = Object.entries(meta).filter(([, m]) => m.bbox && m.page === page) as [string, Json][];
  useEffect(() => {
    if (selected && meta[selected]?.page) setPage(meta[selected].page);
  }, [selected, meta]);
  return (
    <div>
      {pages > 1 && (
        <div className="mb-2 flex gap-1">
          {Array.from({ length: pages }, (_, i) => i + 1).map((p) => (
            <button key={p} onClick={() => setPage(p)} className={`rounded px-2 py-0.5 text-xs ${p === page ? "bg-slate-900 text-white" : "bg-slate-100"}`}>
              Page {p}
            </button>
          ))}
        </div>
      )}
      <div className="relative overflow-hidden rounded border border-slate-300 bg-white">
        <img src={`/api/runs/${runId}/page/${page}.png`} alt={`Invoice page ${page}`} className="block w-full" />
        {boxes.map(([k, m]) => {
          const b = m.bbox;
          const sel = k === selected;
          return (
            <button
              key={k}
              onClick={() => onPick(k)}
              title={`${FIELD_LABEL[k] ?? k}: ${m.text_span ?? ""}`}
              className={`absolute rounded-sm border-2 transition-opacity duration-500 ${sel ? "border-amber-500 bg-amber-300/40" : "border-blue-500/70 bg-blue-300/20 hover:bg-blue-300/40"}`}
              style={{ left: `${b.x0 * 100 - 0.4}%`, top: `${b.y0 * 100 - 0.2}%`, width: `${(b.x1 - b.x0) * 100 + 0.8}%`, height: `${(b.y1 - b.y0) * 100 + 0.4}%` }}
            />
          );
        })}
      </div>
      <div className="mt-1 text-xs text-slate-500">
        {boxes.length ? "Click a box to see the field. Boxes come from the PDF text layer." : "No evidence boxes on this page yet (scanned pages have no text layer)."}
      </div>
    </div>
  );
}

function FieldsTab({ ext, selected, onPick }: { ext: Json | null; selected: string | null; onPick: (k: string) => void }) {
  if (!ext) return <div className="p-4 text-sm text-slate-500">Waiting for extraction…</div>;
  const meta: Json = ext.field_meta ?? {};
  const keys = Object.keys(FIELD_LABEL).filter((k) => ext[k] !== null && ext[k] !== undefined);
  return (
    <div className="space-y-3">
      <table className="w-full text-sm">
        <tbody>
          {keys.map((k) => (
            <tr key={k} onClick={() => onPick(k)} className={`cursor-pointer border-b border-slate-100 hover:bg-slate-50 ${selected === k ? "bg-amber-50" : ""}`}>
              <td className="py-1.5 pr-2 text-slate-500">{FIELD_LABEL[k]}</td>
              <td className="py-1.5 font-medium">{String(ext[k])}</td>
              <td className="py-1.5 text-right"><ConfChip c={meta[k]?.confidence} /></td>
              <td className="py-1.5 pl-2 text-right text-xs text-slate-400">{meta[k] ? `p${meta[k].page}${meta[k].bbox ? " ▣" : ""}` : ""}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {(ext.missing_fields?.length ?? 0) > 0 && (
        <div className="rounded border border-amber-300 bg-amber-50 p-2 text-sm">
          <b>Not found (not guessed):</b>
          <ul className="list-disc pl-5">
            {ext.missing_fields.map((m: Json) => <li key={m.field}>{FIELD_LABEL[m.field] ?? m.field}: {m.reason}</li>)}
          </ul>
        </div>
      )}
      {(ext.lines?.length ?? 0) > 0 && (
        <div>
          <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Lines</div>
          <table className="w-full text-xs">
            <thead><tr className="text-left text-slate-500"><th>Description</th><th className="text-right">Qty</th><th className="text-right">Unit</th><th className="text-right">Amount</th></tr></thead>
            <tbody>
              {ext.lines.map((l: Json, i: number) => (
                <tr key={i} className="border-t border-slate-100">
                  <td className="py-1">{l.description}</td><td className="text-right">{l.quantity ?? ""}</td>
                  <td className="text-right">{l.unit_price ? money(l.unit_price) : ""}</td><td className="text-right">{money(l.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {ext.notes && <div className="rounded bg-slate-50 p-2 text-xs text-slate-600"><b>Model notes:</b> {ext.notes}</div>}
    </div>
  );
}

function RulesTab({ trace }: { trace: Json[] | null }) {
  if (!trace) return <div className="p-4 text-sm text-slate-500">Rules have not run yet…</div>;
  return (
    <table className="w-full text-sm">
      <thead><tr className="border-b text-left text-xs text-slate-500"><th className="py-1">Rule</th><th>Result</th><th>What was checked</th></tr></thead>
      <tbody>
        {trace.map((r) => (
          <tr key={r.rule_id} className={`border-b border-slate-100 align-top ${r.status === "skip" ? "text-slate-400" : ""}`}>
            <td className="py-1.5 pr-2 whitespace-nowrap"><span className="font-mono text-xs">{r.rule_id}</span> {r.name}</td>
            <td className="pr-2"><StatusPill status={r.status} /></td>
            <td className="py-1.5">
              {r.message}
              {r.status !== "skip" && r.threshold !== null && r.threshold !== undefined && (
                <div className="text-xs text-slate-500">observed {String(r.observed)} · threshold {String(r.threshold)}{r.unit ? ` ${r.unit}` : ""}</div>
              )}
              {r.reason_codes?.length > 0 && <div className="mt-0.5 flex gap-1">{r.reason_codes.map((c: string) => <Chip key={c} tone={BLOCKING.has(c) ? "slate" : "amber"}>{c}</Chip>)}</div>}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function MatchTab({ vendor, po }: { vendor: Json | null; po: Json | null }) {
  return (
    <div className="space-y-4 text-sm">
      <div>
        <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Vendor</div>
        {!vendor ? <span className="text-slate-500">Waiting…</span> : (
          <div className="rounded border border-slate-200 p-2">
            <div className="font-medium">{vendor.matched_name ?? "No match in the vendor master"} {vendor.vendor_id && <Chip>{vendor.vendor_id}</Chip>}</div>
            <div className="mt-1 flex flex-wrap gap-1">
              <Chip tone={vendor.status === "approved" ? "green" : vendor.status === "unknown" ? "red" : "amber"}>{vendor.status}</Chip>
              <Chip>score {vendor.match_score}</Chip>
              {(vendor.match_basis ?? []).map((b: string) => <Chip key={b} tone="blue">{b}</Chip>)}
              {vendor.bank_matches_master === true && <Chip tone="green">bank matches</Chip>}
              {vendor.bank_matches_master === false && <Chip tone="red">bank differs (ending {vendor.bank_observed_last4})</Chip>}
            </div>
          </div>
        )}
      </div>
      <div>
        <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Purchase order</div>
        {!po ? <span className="text-slate-500">Waiting…</span> : po.method === "none" ? (
          <div className="rounded border border-red-200 bg-red-50 p-2">{po.note ?? "No PO found"}</div>
        ) : (
          <div className="space-y-2">
            <div className="rounded border border-slate-200 p-2">
              <span className="font-medium">{po.po_number}</span> <Chip tone={po.method === "explicit" ? "green" : "amber"}>{po.method === "explicit" ? "printed on invoice" : "inferred"}</Chip>
              {po.score !== null && po.method === "implied" && <span className="ml-2 text-xs text-slate-500">score {Number(po.score).toFixed(2)}, lead {Number(po.margin ?? 0).toFixed(2)}</span>}
            </div>
            {po.method === "implied" && po.candidates?.length > 0 && (
              <table className="w-full text-xs">
                <thead><tr className="text-left text-slate-500"><th>Candidate</th><th>Score</th><th>Amount</th><th>Description</th><th>Date</th><th>Currency</th></tr></thead>
                <tbody>
                  {po.candidates.map((c: Json, i: number) => (
                    <tr key={c.po_number} className={`border-t border-slate-100 ${i === 0 ? "font-semibold" : ""}`}>
                      <td className="py-1">{c.po_number} {i === 0 ? "★" : i === 1 ? "(runner-up)" : ""}</td>
                      <td>{Number(c.score).toFixed(2)}</td>
                      {["amount", "description", "date_window", "currency"].map((k) => <td key={k}>{Number(c.components[k]).toFixed(2)}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function LedgerTab({ ledger, cur }: { ledger: Json | null; cur: string }) {
  if (!ledger) return <div className="p-4 text-sm text-slate-500">No PO ledger for this run.</div>;
  const total = Number(ledger.po_total), billed = Number(ledger.billed_to_date), thisInv = Number(ledger.this_invoice);
  const scale = Math.max(total, billed + thisInv);
  const over = billed + thisInv > total;
  const w = (v: number) => `${Math.max(0, (v / scale) * 100)}%`;
  const remainingAfter = Number(ledger.remaining_after);
  return (
    <div className="space-y-3 text-sm">
      <div className="font-medium">{ledger.po_number} <Chip>{ledger.status}</Chip></div>
      <div className="relative h-9 overflow-hidden rounded border border-slate-300 bg-slate-100">
        <div className="absolute inset-y-0 left-0 bg-slate-500" style={{ width: w(billed) }} title="Billed to date" />
        <div className={`absolute inset-y-0 ${over ? "bg-red-500" : "bg-blue-500"}`} style={{ left: w(billed), width: w(thisInv) }} title="This invoice" />
        <div className="absolute inset-y-0 border-r-2 border-dashed border-slate-900" style={{ left: w(total) }} title="PO total" />
      </div>
      <div className="grid grid-cols-2 gap-2 text-xs">
        <div><span className="mr-1 inline-block h-2 w-2 bg-slate-500" />Billed so far: <b>{money(billed, cur)}</b></div>
        <div><span className={`mr-1 inline-block h-2 w-2 ${over ? "bg-red-500" : "bg-blue-500"}`} />This invoice: <b>{money(thisInv, cur)}</b></div>
        <div>PO total: <b>{money(total, cur)}</b> (dashed line)</div>
        <div>Remaining before: <b>{money(ledger.remaining_before, cur)}</b></div>
      </div>
      <div className={`rounded p-2 ${remainingAfter < 0 ? "bg-red-50 text-red-900" : "bg-green-50 text-green-900"}`}>
        {remainingAfter < 0 ? `✕ Over the PO by ${money(-remainingAfter, cur)}` : `✓ ${money(remainingAfter, cur)} would remain on the PO`}
      </div>
    </div>
  );
}

function DecisionCard({ d, run, expl, id, onSim, sim }: { d: Json; run: Json; expl: Json | null; id: string; onSim: () => void; sim: string | null }) {
  const email = expl?.vendor_email;
  const ring = { APPROVED: "border-green-500", NEEDS_REVIEW: "border-amber-500", INFO_REQUESTED: "border-blue-500", REJECTED: "border-red-500" }[d.decision as string] ?? "border-slate-300";
  const action = d.next_action ?? {};
  const actionText: Record<string, string> = {
    schedule_payment: "Schedule for payment", route_to_reviewer: `Route to ${action.target ?? "a reviewer"}`, email_vendor: "Email the vendor",
    security_review: "Send to security review", none: "No action",
  };
  const finalDec = run.decision;
  return (
    <div className={`animate-[fadein_0.5s_ease] rounded-lg border-2 bg-white p-4 shadow-md ${ring}`} role="region" aria-label="Decision">
      {d.security_flag && <div className="mb-3 rounded bg-red-600 px-3 py-1.5 text-sm font-medium text-white">⚠ Security flag: instruction-like text was found in this document and ignored.</div>}
      <div className="flex flex-wrap items-center gap-3">
        <DecisionBadge decision={d.decision} size="lg" />
        {run.reviewed && <span className="text-sm text-slate-600">Reviewer changed this to <DecisionBadge decision={finalDec} size="sm" /></span>}
        <div className="flex flex-wrap gap-1">
          {d.reason_codes.map((c: string) => <Chip key={c} tone={BLOCKING.has(c) ? "slate" : "amber"}>{c}</Chip>)}
        </div>
        <div className="ml-auto text-sm text-slate-500">
          confidence {Math.round(d.confidence * 100)}%{run.duration_ms ? ` · processed in ${(run.duration_ms / 1000).toFixed(1)} s` : ""}
        </div>
      </div>
      <p className="mt-3 text-base leading-relaxed">{d.rationale}</p>
      {d.reason_codes.length > 0 && (
        <ul className="mt-2 list-disc pl-5 text-sm text-slate-600">{d.reason_codes.map((c: string) => <li key={c}>{REASONS[c] ?? c}</li>)}</ul>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-3 text-sm">
        <span><b>Next:</b> {actionText[action.kind] ?? action.kind}{action.detail ? `. ${action.detail}` : ""}</span>
        <span className="ml-auto flex items-center gap-2">
          {d.decision === "NEEDS_REVIEW" && !run.reviewed && <Link to="/review" className="rounded bg-amber-500 px-3 py-1 font-medium text-white hover:bg-amber-600">Open review queue</Link>}
          <button onClick={onSim} className="rounded border border-slate-300 px-3 py-1 hover:bg-slate-50" title="Re-evaluate this invoice under the current rules without saving anything">Re-run with current rules</button>
        </span>
      </div>
      {sim && <div className="mt-2 rounded bg-slate-50 p-2 text-sm text-slate-700">{sim}</div>}
      {email && (
        <div className="mt-3 rounded border border-blue-200 bg-blue-50 p-3 text-sm">
          <div className="mb-1 font-semibold text-blue-900">Draft email to the vendor (nothing is sent)</div>
          <div className="text-slate-600">To: {email.to ?? "(vendor email unknown)"}</div>
          <div className="text-slate-600">Subject: {email.subject}</div>
          <pre className="mt-2 whitespace-pre-wrap font-sans text-slate-800">{email.body}</pre>
        </div>
      )}
      <div className="mt-2 text-xs text-slate-400">Run {id} · rules version {d.config_version} · {expl?.used_template_fallback ? "rationale from template" : "rationale checked against the rule trace"}</div>
    </div>
  );
}

export default function Run() {
  const { id = "" } = useParams();
  const [detail, setDetail] = useState<Json | null>(null);
  const [events, setEvents] = useState<Ev[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [tab, setTab] = useState("fields");
  const [selected, setSelected] = useState<string | null>(null);
  const [sim, setSim] = useState<string | null>(null);
  const esRef = useRef<EventSource | null>(null);

  const merge = useCallback((incoming: Ev[]) => {
    setEvents((prev) => {
      const m = new Map(prev.map((e) => [e.seq, e]));
      incoming.forEach((e) => m.set(e.seq, e));
      return [...m.values()].sort((a, b) => a.seq - b.seq);
    });
  }, []);

  const load = useCallback(async () => {
    try {
      const d = await api<Json>(`/api/runs/${id}`);
      setDetail(d);
      merge(d.events);
      setErr(null);
      return d;
    } catch (e) {
      setErr((e as Error).message);
      return null;
    }
  }, [id, merge]);

  useEffect(() => {
    setDetail(null);
    setEvents([]);
    setSim(null);
    setSelected(null);
    let cancelled = false;
    let poll: ReturnType<typeof setInterval> | null = null;
    void load().then((d) => {
      if (cancelled || !d || d.run.status !== "running") return;
      const es = new EventSource(`/api/runs/${id}/events`);
      esRef.current = es;
      es.addEventListener("stage", (ev) => merge([JSON.parse((ev as MessageEvent).data) as Ev]));
      es.addEventListener("end", () => {
        es.close();
        void load();
      });
      poll = setInterval(() => void load().then((x) => x && x.run.status !== "running" && poll && clearInterval(poll)), 2500);
    });
    return () => {
      cancelled = true;
      esRef.current?.close();
      if (poll) clearInterval(poll);
    };
  }, [id, load, merge]);

  const payload = useCallback((k: string): Json | null => {
    const l = events.filter((e) => e.stage === k && e.status === "completed");
    return l.length ? l[l.length - 1].payload : null;
  }, [events]);

  const ctx: Json | null = detail?.context ?? null;
  const ext: Json | null = payload("extract")?.extraction ?? ctx?.extract?.extraction ?? null;
  const vendor = payload("vendor_check") ?? ctx?.vendor ?? null;
  const po = payload("po_match") ?? ctx?.po ?? null;
  const trace: Json[] | null = payload("rules")?.rule_trace ?? detail?.decision?.rule_trace ?? null;
  const expl = payload("explain")?.explanation ?? ctx?.explanation ?? null;
  const pages = payload("ingest")?.pages ?? ctx?.ingest?.page_count ?? 1;
  const meta: Json = useMemo(() => ext?.field_meta ?? {}, [ext]);
  const done = detail?.run.status === "completed" && detail.decision;
  const cur = ext?.currency ?? "";

  const doSim = async () => {
    try {
      const r = await post(`/api/runs/${id}/simulate`, {});
      setSim(r.changed ? `Under the current rules this would now be ${r.decision} (it was ${r.original_decision}).` : `Same result under the current rules: ${r.decision}. Rules version ${r.config_version}.`);
    } catch (e) {
      setSim((e as Error).message);
    }
  };

  if (err && !detail) return <ErrorBox message={err} retry={() => void load()} />;
  if (!detail) return <Spinner label="Loading run" />;

  const tabs = [["fields", "Extracted fields"], ["match", "Vendor and PO"], ["rules", "Rule trace"], ["ledger", "PO ledger"], ["audit", "Audit"], ["raw", "Raw JSON"]];
  const running = detail.run.status === "running";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Link to="/" className="text-sm text-blue-700 hover:underline">← All samples</Link>
        <h1 className="text-lg font-semibold">{detail.run.file_name}</h1>
        {running ? <Chip tone="blue">● Live</Chip> : <Chip>finished</Chip>}
        <span className="text-xs text-slate-500">
          {Object.entries(ctx?.extract ? { model: `${ctx.extract.llm_mode}` } : {}).map(([, v]) => `answers: ${v}`)}
        </span>
        {detail.run.status === "errored" && <Chip tone="red">Run errored</Chip>}
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[300px_minmax(0,1fr)_minmax(0,520px)]">
        <Card title="Pipeline">
          <StageRail evs={events} selected={null} onSelect={(k) => setTab(k === "rules" ? "rules" : k === "po_match" || k === "vendor_check" ? "match" : "fields")} />
        </Card>
        <Card title="Document and evidence">
          <Viewer runId={id} pages={pages} meta={meta} selected={selected} onPick={(k) => { setSelected(k); setTab("fields"); }} />
        </Card>
        <Card
          title="Details"
          right={<div className="flex flex-wrap justify-end gap-1">{tabs.map(([k, l]) => (
            <button key={k} onClick={() => setTab(k)} className={`whitespace-nowrap rounded px-2 py-1 text-xs ${tab === k ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-700"}`}>{l}</button>
          ))}</div>}
        >
          <div className="max-h-[640px] overflow-auto">
            {tab === "fields" && <FieldsTab ext={ext} selected={selected} onPick={setSelected} />}
            {tab === "match" && <MatchTab vendor={vendor} po={po} />}
            {tab === "rules" && <RulesTab trace={trace} />}
            {tab === "ledger" && <LedgerTab ledger={po?.ledger ?? null} cur={cur} />}
            {tab === "audit" && (
              <div className="space-y-2 text-sm">
                {detail.audit.length === 0 && <div className="text-slate-500">No audit entries yet.</div>}
                {detail.audit.map((a: Json, i: number) => (
                  <div key={i} className="rounded border border-slate-200 p-2"><b>{a.event}</b> by {a.actor} <span className="text-xs text-slate-400">{a.ts}</span><pre className="mt-1 whitespace-pre-wrap text-xs text-slate-600">{JSON.stringify(a.detail, null, 1)}</pre></div>
                ))}
                {detail.reviews.map((r: Json, i: number) => <div key={i} className="rounded bg-amber-50 p-2">Review: {r.action} by {r.reviewer}. “{r.note}”</div>)}
              </div>
            )}
            {tab === "raw" && <pre className="whitespace-pre-wrap text-xs">{JSON.stringify({ extraction: ext, vendor, po, decision: detail.decision }, null, 1)}</pre>}
          </div>
        </Card>
      </div>

      {done ? (
        <DecisionCard d={detail.decision} run={detail.run} expl={expl} id={id} onSim={() => void doSim()} sim={sim} />
      ) : running ? (
        <div className="rounded-lg border border-dashed border-slate-300 bg-white p-6 text-center text-slate-500">The decision appears here when all stages finish…</div>
      ) : (
        <ErrorBox message="This run finished without a decision. Check the audit tab." />
      )}
    </div>
  );
}

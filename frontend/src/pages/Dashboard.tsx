import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { DECISIONS, Json, money, useApi } from "../api";
import { Card, Chip, DecisionBadge, Empty, ErrorBox, Spinner } from "../ui";

function Kpi({ label, value, sub, tone = "slate" }: { label: string; value: string; sub?: string; tone?: string }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
      <div className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</div>
      <div className={`mt-1 text-3xl font-semibold ${tone === "green" ? "text-green-700" : tone === "red" ? "text-red-700" : "text-slate-900"}`}>{value}</div>
      {sub && <div className="mt-1 text-xs text-slate-500">{sub}</div>}
    </div>
  );
}

const BAR: Record<string, string> = { APPROVED: "bg-green-500", NEEDS_REVIEW: "bg-amber-500", INFO_REQUESTED: "bg-blue-500", REJECTED: "bg-red-500" };

export default function Dashboard() {
  const nav = useNavigate();
  const { data: d, error, loading, reload } = useApi<Json>("/api/dashboard", 4000);
  const { data: runs } = useApi<Json[]>("/api/runs?limit=500", 4000);
  const [f, setF] = useState({ decision: "", vendor: "", q: "", from: "", to: "" });
  const [sort, setSort] = useState<{ k: string; dir: 1 | -1 }>({ k: "created_at", dir: -1 });

  const rows = useMemo(() => {
    const r = (runs ?? []).filter(
      (x) =>
        (!f.decision || x.decision === f.decision) &&
        (!f.vendor || (x.vendor_name ?? "").toLowerCase().includes(f.vendor.toLowerCase())) &&
        (!f.q || [x.file_name, x.invoice_number, x.id].join(" ").toLowerCase().includes(f.q.toLowerCase())) &&
        (!f.from || x.created_at.slice(0, 10) >= f.from) &&
        (!f.to || x.created_at.slice(0, 10) <= f.to),
    );
    return [...r].sort((a, b) => (String(a[sort.k] ?? "") > String(b[sort.k] ?? "") ? sort.dir : -sort.dir));
  }, [runs, f, sort]);

  if (loading && !d) return <Spinner label="Loading dashboard" />;
  if (error && !d) return <ErrorBox message={error} retry={reload} />;
  if (!d) return null;
  const maxReason = Math.max(1, ...d.reason_codes.map((r: Json) => r.count));
  const maxDay = Math.max(1, ...d.over_time.map((x: Json) => Object.entries(x).filter(([k]) => k !== "day").reduce((s, [, v]) => s + Number(v), 0)));
  const blocked = Object.entries(d.blocked_amount as Json).map(([c, v]) => money(v as string, c)).join(" + ") || "0.00";
  const th = (k: string, label: string) => (
    <th className="cursor-pointer select-none px-2 py-2 text-left" onClick={() => setSort((s) => ({ k, dir: s.k === k ? ((-s.dir) as 1 | -1) : 1 }))}>
      {label} {sort.k === k ? (sort.dir === 1 ? "▲" : "▼") : ""}
    </th>
  );

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Dashboard</h1>
      {d.total_runs === 0 && <Empty title="No invoices processed yet" hint="Go to Process and run a sample invoice. Figures appear here." />}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Kpi label="Invoices processed" value={String(d.total_runs)} sub={`${d.pending_review} waiting for review`} />
        <Kpi label="Touchless rate" value={`${Math.round(d.touchless_rate * 100)}%`} sub={`${d.touchless_count} approved with no human touch`} tone="green" />
        <Kpi label="Avg processing time" value={`${d.avg_seconds.toFixed(1)} s`} sub={`vs ${d.manual_minutes_assumption} min by hand (assumption)`} />
        <Kpi label="Time saved" value={`${d.minutes_saved} min`} sub={`${d.manual_minutes_assumption} min × touchless invoices`} />
        <Kpi label="Exceptions" value={String(d.exceptions)} sub={`${d.overrides} human overrides logged`} />
        <Kpi label="Money blocked" value={blocked} sub="rejected invoices, duplicates and overruns" tone="red" />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card title="Why invoices were stopped (reason codes)">
          {d.reason_codes.length === 0 ? <Empty title="Nothing stopped yet" /> : (
            <ul className="space-y-1.5">
              {d.reason_codes.map((r: Json) => (
                <li key={r.code} className="flex items-center gap-2 text-sm">
                  <span className="w-44 shrink-0 truncate font-mono text-xs">{r.code}</span>
                  <div className="h-4 flex-1 rounded bg-slate-100"><div className="h-4 rounded bg-slate-700" style={{ width: `${(r.count / maxReason) * 100}%` }} /></div>
                  <span className="w-6 text-right tabular-nums">{r.count}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Decisions by day">
          {d.over_time.length === 0 ? <Empty title="No runs yet" /> : (
            <div className="space-y-2">
              {d.over_time.map((x: Json) => (
                <div key={x.day} className="flex items-center gap-2 text-sm">
                  <span className="w-24 text-xs text-slate-500">{x.day}</span>
                  <div className="flex h-5 flex-1 overflow-hidden rounded bg-slate-100">
                    {Object.keys(DECISIONS).map((k) => x[k] ? <div key={k} className={BAR[k]} style={{ width: `${(x[k] / maxDay) * 100}%` }} title={`${DECISIONS[k].label}: ${x[k]}`} /> : null)}
                  </div>
                </div>
              ))}
              <div className="flex flex-wrap gap-3 pt-1 text-xs text-slate-600">
                {Object.entries(DECISIONS).map(([k, v]) => <span key={k}><span className={`mr-1 inline-block h-2 w-2 ${BAR[k]}`} />{v.icon} {v.label} ({d.by_decision[k] ?? 0})</span>)}
              </div>
            </div>
          )}
        </Card>
      </div>

      <Card title="All runs">
        <div className="mb-3 flex flex-wrap gap-2 text-sm">
          <select aria-label="Decision" className="rounded border px-2 py-1" value={f.decision} onChange={(e) => setF({ ...f, decision: e.target.value })}>
            <option value="">All decisions</option>
            {Object.entries(DECISIONS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
          <input aria-label="Vendor" placeholder="Vendor" className="rounded border px-2 py-1" value={f.vendor} onChange={(e) => setF({ ...f, vendor: e.target.value })} />
          <input aria-label="Search" placeholder="File, invoice no., run id" className="w-56 rounded border px-2 py-1" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} />
          <input aria-label="From date" type="date" className="rounded border px-2 py-1" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} />
          <input aria-label="To date" type="date" className="rounded border px-2 py-1" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} />
          <button className="rounded border px-2 py-1 text-slate-600 hover:bg-slate-50" onClick={() => setF({ decision: "", vendor: "", q: "", from: "", to: "" })}>Clear</button>
          <span className="ml-auto self-center text-slate-500">{rows.length} shown</span>
        </div>
        {rows.length === 0 ? <Empty title="No runs match" hint="Change the filters or process an invoice." /> : (
          <div className="overflow-auto">
            <table className="w-full text-sm">
              <thead className="border-b text-xs uppercase text-slate-500"><tr>{th("created_at", "When")}{th("file_name", "File")}{th("vendor_name", "Vendor")}{th("invoice_number", "Invoice")}{th("total", "Total")}{th("decision", "Decision")}<th className="px-2 text-left">Reasons</th>{th("duration_ms", "Time")}</tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} onClick={() => nav(`/runs/${r.id}`)} className="cursor-pointer border-b border-slate-100 hover:bg-slate-50">
                    <td className="px-2 py-1.5 text-xs text-slate-500">{r.created_at.slice(11, 19)}</td>
                    <td className="px-2">{r.file_name}</td>
                    <td className="px-2">{r.vendor_name ?? "–"}</td>
                    <td className="px-2">{r.invoice_number ?? "–"}</td>
                    <td className="px-2 text-right tabular-nums">{r.total ? money(r.total, r.currency) : "–"}</td>
                    <td className="px-2"><DecisionBadge decision={r.status === "running" ? null : r.decision} size="sm" />{r.reviewed && <span className="ml-1 text-xs text-slate-500">(reviewed)</span>}{r.security_flag && <span className="ml-1">⚠</span>}</td>
                    <td className="px-2"><div className="flex flex-wrap gap-1">{(r.reason_codes ?? []).slice(0, 3).map((c: string) => <Chip key={c}>{c}</Chip>)}</div></td>
                    <td className="px-2 text-right text-xs tabular-nums">{r.duration_ms ? `${(r.duration_ms / 1000).toFixed(1)} s` : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

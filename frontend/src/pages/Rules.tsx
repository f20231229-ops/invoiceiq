import { useEffect, useState } from "react";
import { Json, post, put, useApi } from "../api";
import { Card, Chip, DecisionBadge, ErrorBox, Spinner } from "../ui";

// Editable policy numbers: [rule, param, label, help]
const EDIT: [string, string, string, string][] = [
  ["R07", "abs_floor", "Amount tolerance: fixed floor", "Auto limit is the larger of this floor and the percentage below"],
  ["R07", "auto_pct", "Amount tolerance: auto limit (fraction)", "0.01 means 1% of the expected amount"],
  ["R07", "review_pct", "Amount tolerance: review limit (fraction)", "Above this the difference is marked high severity"],
  ["R08", "tolerance_pct", "PO balance: allowed overrun (fraction)", "Cumulative billing may exceed the PO total by this much"],
  ["R05", "implied_auto_min_score", "Implied PO: minimum score to accept", "Below this a person confirms the PO"],
  ["R12", "floor", "Reading confidence floor", "Critical fields read below this go to review"],
];

export default function Rules() {
  const { data, error, loading, reload } = useApi<Json>("/api/rules");
  const { data: runs } = useApi<Json[]>("/api/runs?limit=200");
  const [vals, setVals] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<string | null>(null);
  const [runId, setRunId] = useState("");
  const [sim, setSim] = useState<Json | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!data) return;
    const v: Record<string, string> = {};
    EDIT.forEach(([r, k]) => (v[`${r}.${k}`] = String(data.rules[r].params[k])));
    setVals(v);
  }, [data]);

  if (loading && !data) return <Spinner label="Loading rules" />;
  if (error && !data) return <ErrorBox message={error} retry={reload} />;
  if (!data) return null;

  const overrides = () => {
    const o: Json = {};
    EDIT.forEach(([r, k]) => {
      if (vals[`${r}.${k}`] !== String(data.rules[r].params[k])) (o[r] ??= { params: {} }).params[k] = vals[`${r}.${k}`];
    });
    return o;
  };
  const changed = Object.keys(overrides()).length > 0;

  const save = async () => {
    setErr(null);
    try {
      const r = await put("/api/rules/overrides", { rules_overrides: overrides() });
      setMsg(`Saved. New rules version ${r.version}. It applies to the next invoice.`);
      reload();
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  const simulate = async () => {
    setErr(null);
    setSim(null);
    try {
      setSim(await post(`/api/runs/${runId}/simulate`, { rules_overrides: overrides() }));
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">Rules and policy</h1>
        <p className="text-slate-600">Policy belongs to the business, not the code. Numbers live in <code>rules.yaml</code>, outcomes in <code>decision_policy.yaml</code>. Edits here are saved as overrides and create a new version. Each decision records the version it used.</p>
        <p className="mt-1 text-sm text-slate-500">Current version <Chip tone="blue">{data.version}</Chip> {data.label}</p>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Tolerances and thresholds">
          <div className="space-y-3">
            {EDIT.map(([r, k, label, help]) => (
              <label key={`${r}${k}`} className="block text-sm">
                <span className="font-medium">{label}</span> <span className="font-mono text-xs text-slate-400">{r}.{k}</span>
                <input className="mt-0.5 block w-40 rounded border border-slate-300 px-2 py-1" value={vals[`${r}.${k}`] ?? ""} onChange={(e) => setVals({ ...vals, [`${r}.${k}`]: e.target.value })} />
                <span className="text-xs text-slate-500">{help}</span>
              </label>
            ))}
            <div className="flex items-center gap-2">
              <button disabled={!changed} onClick={() => void save()} className="rounded bg-slate-900 px-3 py-1.5 text-sm text-white disabled:opacity-40">Save as new version</button>
              {msg && <span className="text-sm text-green-800">{msg}</span>}
            </div>
          </div>
        </Card>

        <Card title="What if? Simulate on a processed invoice">
          <p className="mb-2 text-sm text-slate-600">Pick a run, change a number on the left (do not save), and see whether the decision would change. Nothing is stored.</p>
          <select aria-label="Run to simulate" className="w-full rounded border px-2 py-1 text-sm" value={runId} onChange={(e) => { setRunId(e.target.value); setSim(null); }}>
            <option value="">Choose a processed invoice…</option>
            {(runs ?? []).filter((r) => r.status === "completed").map((r) => <option key={r.id} value={r.id}>{r.file_name} ({r.decision})</option>)}
          </select>
          <button disabled={!runId} onClick={() => void simulate()} className="mt-2 rounded border border-slate-400 px-3 py-1.5 text-sm hover:bg-slate-50 disabled:opacity-40">Simulate</button>
          {err && <div className="mt-2 text-sm text-red-700" role="alert">{err}</div>}
          {sim && (
            <div className="mt-3 space-y-2 text-sm">
              <div className="flex items-center gap-2">Before <DecisionBadge decision={sim.original_decision} size="sm" /> → After <DecisionBadge decision={sim.decision} size="sm" /> {sim.changed ? <Chip tone="amber">decision changed</Chip> : <Chip>no change</Chip>}</div>
              {sim.rules_changed.map((r: Json) => <div key={r.rule_id} className="rounded bg-slate-50 p-2"><b>{r.rule_id} {r.name}</b>: {r.before} → {r.after}<div className="text-xs text-slate-600">{r.message}</div></div>)}
              {sim.rules_changed.length === 0 && <div className="text-slate-500">No rule outcome changed.</div>}
            </div>
          )}
        </Card>
      </div>

      <Card title="Decision precedence (first match wins)">
        <table className="w-full text-sm">
          <thead className="border-b text-left text-xs uppercase text-slate-500"><tr><th className="py-1">Step</th><th>Name</th><th>Triggered by</th><th>Outcome</th></tr></thead>
          <tbody>
            {data.policy.precedence.map((s: Json) => (
              <tr key={s.step} className="border-b border-slate-100 align-top">
                <td className="py-1.5">{s.step}</td><td>{s.name}</td>
                <td><div className="flex flex-wrap gap-1">{s.when_any.map((c: string) => <Chip key={c}>{c}</Chip>)}</div></td>
                <td><DecisionBadge decision={s.outcome} size="sm" />{s.outcome_overrides && <span className="ml-1 text-xs text-slate-500">(unknown vendor: {data.policy.unknown_vendor_outcome})</span>}</td>
              </tr>
            ))}
            <tr><td className="py-1.5">{data.policy.precedence.length + 1}</td><td>default</td><td className="text-slate-500">nothing above fired</td><td><DecisionBadge decision={data.policy.default.outcome} size="sm" /></td></tr>
          </tbody>
        </table>
      </Card>

      <Card title="All rules">
        <table className="w-full text-sm">
          <thead className="border-b text-left text-xs uppercase text-slate-500"><tr><th className="py-1">ID</th><th>Rule</th><th>On</th><th>Severity</th><th>Parameters</th><th>Emits</th></tr></thead>
          <tbody>
            {Object.entries(data.rules).map(([id, r]) => {
              const rr = r as Json;
              return (
                <tr key={id} className="border-b border-slate-100 align-top">
                  <td className="py-1.5 font-mono text-xs">{id}</td><td>{rr.name}</td><td>{rr.enabled ? "✓ on" : "– off"}</td><td>{rr.severity}</td>
                  <td className="font-mono text-xs text-slate-600">{Object.entries(rr.params ?? {}).map(([k, v]) => `${k}=${typeof v === "object" ? JSON.stringify(v) : String(v)}`).join(", ")}</td>
                  <td><div className="flex flex-wrap gap-1">{rr.emits.map((c: string) => <Chip key={c}>{c}</Chip>)}</div></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>

      <Card title="Version history">
        <ul className="text-sm">{data.versions.map((v: Json) => <li key={v.version}><span className="font-mono">{v.version}</span> <span className="text-slate-500">{v.created_at}</span>{v.version === data.version && <Chip tone="green">current</Chip>}</li>)}</ul>
      </Card>
    </div>
  );
}

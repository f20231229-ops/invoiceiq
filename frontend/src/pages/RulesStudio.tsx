import { useEffect, useState } from "react";
import type { SimulationResult } from "../types";
import {
  fetchRules,
  fetchRuns,
  saveRuleOverrides,
  simulateRulesOnRun,
  useDataQuery,
} from "../services/dataClient";
import {
  IconArrowRight,
  IconCheck,
  IconSearch,
  IconSliders,
  IconSpark,
} from "../components/Icons";
import {
  DecisionBadge,
  ErrorBanner,
  LoadingState,
  Panel,
  RuleStatusPill,
  Tag,
} from "../components/UiPrimitives";

const EDITABLE_CONTROLS: {
  rule: string;
  param: string;
  label: string;
  help: string;
  min: number;
  max: number;
  step: number;
  unit?: string;
}[] = [
  {
    rule: "R07",
    param: "abs_floor",
    label: "Amount variance fixed floor",
    help: "Minimum allowed discrepancy before percentage tolerance applies",
    min: 0,
    max: 100,
    step: 5,
    unit: "cur",
  },
  {
    rule: "R07",
    param: "auto_pct",
    label: "Amount variance auto limit",
    help: "Fraction of expected amount (0.01 = 1.0%)",
    min: 0,
    max: 0.1,
    step: 0.005,
  },
  {
    rule: "R07",
    param: "review_pct",
    label: "Amount variance high-severity limit",
    help: "Above this fraction the discrepancy is escalated as high severity",
    min: 0.01,
    max: 0.25,
    step: 0.01,
  },
  {
    rule: "R08",
    param: "tolerance_pct",
    label: "Cumulative PO balance overrun",
    help: "Allowed overrun beyond authorized PO total (0.01 = 1.0%)",
    min: 0,
    max: 0.15,
    step: 0.01,
  },
  {
    rule: "R05",
    param: "implied_auto_min_score",
    label: "Implied PO auto-accept score",
    help: "Minimum inference confidence to skip human confirmation",
    min: 0.5,
    max: 0.99,
    step: 0.01,
  },
  {
    rule: "R12",
    param: "floor",
    label: "Extraction confidence floor",
    help: "Critical fields read below this confidence route to review",
    min: 0.5,
    max: 0.98,
    step: 0.02,
  },
];

export default function RulesStudio() {
  const { data, error, loading, reload } = useDataQuery(fetchRules);
  const { data: runs } = useDataQuery(() => fetchRuns(200));

  const [vals, setVals] = useState<Record<string, string>>({});
  const [selectedRunId, setSelectedRunId] = useState("");
  const [simResult, setSimResult] = useState<SimulationResult | null>(null);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const [actionErr, setActionErr] = useState<string | null>(null);
  const [ruleSearch, setRuleSearch] = useState("");

  useEffect(() => {
    if (!data) return;
    const next: Record<string, string> = {};
    EDITABLE_CONTROLS.forEach((c) => {
      next[`${c.rule}.${c.param}`] = String(data.rules[c.rule]?.params[c.param] ?? "");
    });
    setVals(next);
  }, [data]);

  if (loading && !data) return <LoadingState label="Loading policy rules" />;
  if (error && !data) return <ErrorBanner message={error} onRetry={reload} />;
  if (!data) return null;

  const computeOverrides = (): Record<string, { params: Record<string, string> }> => {
    const out: Record<string, { params: Record<string, string> }> = {};
    EDITABLE_CONTROLS.forEach((c) => {
      const k = `${c.rule}.${c.param}`;
      const original = String(data.rules[c.rule]?.params[c.param] ?? "");
      if (vals[k] !== undefined && vals[k] !== original) {
        out[c.rule] = out[c.rule] ?? { params: {} };
        out[c.rule].params[c.param] = vals[k];
      }
    });
    return out;
  };

  const pendingOverrides = computeOverrides();
  const hasChanges = Object.keys(pendingOverrides).length > 0;

  const handleSave = async () => {
    setActionErr(null);
    setSaveMsg(null);
    try {
      const res = await saveRuleOverrides(pendingOverrides);
      setSaveMsg(`Saved as version ${res.version}. Applies to all future runs.`);
      reload();
    } catch (e) {
      setActionErr((e as Error).message);
    }
  };

  const handleSimulate = async () => {
    if (!selectedRunId) return;
    setActionErr(null);
    try {
      const res = await simulateRulesOnRun(selectedRunId, pendingOverrides);
      setSimResult(res);
    } catch (e) {
      setActionErr((e as Error).message);
    }
  };

  const handleResetInputs = () => {
    const next: Record<string, string> = {};
    EDITABLE_CONTROLS.forEach((c) => {
      next[`${c.rule}.${c.param}`] = String(data.rules[c.rule]?.params[c.param] ?? "");
    });
    setVals(next);
    setSimResult(null);
  };

  const q = ruleSearch.trim().toLowerCase();
  const ruleEntries = Object.entries(data.rules).filter(([id, r]) => {
    if (!q) return true;
    return [id, r.name, r.severity, ...r.emits].join(" ").toLowerCase().includes(q);
  });

  const completedRuns = (runs ?? []).filter((r) => r.status === "completed");

  return (
    <div className="space-y-6">
      {/* Header summary strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white px-5 py-4 shadow-sm">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#9FD4CE] bg-[#E6F4F2] text-[#007A72]">
            <IconSliders className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-base font-semibold text-[#182022]">{data.label}</h2>
            <p className="text-xs text-slate-500">
              Policy parameters are separated from application code. Every run snapshots the version used.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Tag tone="teal" mono>
            active: {data.version}
          </Tag>
          {hasChanges && <Tag tone="amber">Unsaved edits</Tag>}
        </div>
      </div>

      {/* Controls + What-If Simulator */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <Panel
          title="Tolerances & Thresholds"
          subtitle="Adjust sliders or type exact values — test on the right before saving"
          className="xl:col-span-7"
          right={
            hasChanges ? (
              <button
                onClick={handleResetInputs}
                className="text-xs font-medium text-slate-500 hover:text-slate-800"
              >
                Discard edits
              </button>
            ) : undefined
          }
        >
          <div className="space-y-5">
            {EDITABLE_CONTROLS.map((ctrl) => {
              const key = `${ctrl.rule}.${ctrl.param}`;
              const val = vals[key] ?? "0";
              const orig = String(data.rules[ctrl.rule]?.params[ctrl.param] ?? "");
              const modified = val !== orig;
              return (
                <div
                  key={key}
                  className={`rounded-lg border p-3.5 transition ${
                    modified ? "border-[#9FD4CE] bg-[#E6F4F2]/60" : "border-[#DAD6E8] bg-[#F6F5FA]"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="text-xs font-semibold text-slate-900">{ctrl.label}</span>{" "}
                      <span className="font-mono text-[10px] text-slate-400">
                        {ctrl.rule}.{ctrl.param}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      {modified && (
                        <span className="font-mono text-[10px] text-slate-400 line-through">{orig}</span>
                      )}
                      <input
                        type="number"
                        step={ctrl.step}
                        aria-label={ctrl.label}
                        value={val}
                        onChange={(e) => {
                          setVals((prev) => ({ ...prev, [key]: e.target.value }));
                          setSimResult(null);
                        }}
                        className="w-24 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-right font-mono text-xs font-semibold text-slate-900"
                      />
                    </div>
                  </div>
                  <input
                    type="range"
                    min={ctrl.min}
                    max={ctrl.max}
                    step={ctrl.step}
                    value={Number(val) || 0}
                    onChange={(e) => {
                      setVals((prev) => ({ ...prev, [key]: e.target.value }));
                      setSimResult(null);
                    }}
                    className="brand-slider mt-3 w-full"
                  />
                  <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500">
                    <span>{ctrl.help}</span>
                    {ctrl.unit && <span className="font-mono text-[10px] text-slate-400">{ctrl.unit}</span>}
                  </div>
                </div>
              );
            })}

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                disabled={!hasChanges}
                onClick={() => void handleSave()}
                className="hd-btn-primary inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold"
              >
                <IconCheck className="h-3.5 w-3.5" />
                Save as new policy version
              </button>
              {saveMsg && <span className="text-xs font-medium text-emerald-700">{saveMsg}</span>}
            </div>
          </div>
        </Panel>

        <Panel
          title="What-If Simulator"
          subtitle="Dry-run draft tolerances against any processed invoice (nothing is saved)"
          right={<Tag tone="teal">Zero side-effects</Tag>}
          className="xl:col-span-5"
        >
          <div className="space-y-4">
            <div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600 ring-1 ring-slate-100">
              <div className="flex items-center gap-1.5 font-semibold text-slate-800">
                <IconSpark className="h-3.5 w-3.5 text-[#007A72]" />
                Try these live tests:
              </div>
              <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[11px]">
                <li>Pick <b>HM2</b> &amp; lower <code>R07.abs_floor</code> to <b>10</b> and <code>auto_pct</code> to <b>0</b></li>
                <li>Pick <b>E2</b> &amp; lower <code>R05.implied_auto_min_score</code> to <b>0.80</b></li>
                <li>Pick <b>E1-C</b> &amp; raise <code>R08.tolerance_pct</code> to <b>0.08</b></li>
              </ul>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Select processed invoice
              </label>
              <select
                aria-label="Run to simulate"
                value={selectedRunId}
                onChange={(e) => {
                  setSelectedRunId(e.target.value);
                  setSimResult(null);
                }}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800"
              >
                <option value="">Choose an invoice run…</option>
                {completedRuns.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.file_name} · {r.decision}
                  </option>
                ))}
              </select>
            </div>

            <button
              disabled={!selectedRunId}
              onClick={() => void handleSimulate()}
              className="hd-btn-primary w-full rounded-lg px-4 py-2.5 text-xs font-semibold"
            >
              Simulate outcome with current sliders
            </button>

            {actionErr && <ErrorBanner message={actionErr} />}

            {simResult && (
              <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                <div className="flex flex-wrap items-center justify-center gap-3">
                  <DecisionBadge decision={simResult.original_decision} size="sm" />
                  <IconArrowRight className="h-4 w-4 text-slate-400" />
                  <DecisionBadge decision={simResult.decision} size="sm" />
                </div>
                <div className="text-center">
                  {simResult.changed ? (
                    <Tag tone="amber">Policy change alters outcome</Tag>
                  ) : (
                    <Tag tone="slate">Outcome remains unchanged</Tag>
                  )}
                </div>

                {simResult.rules_changed.length > 0 ? (
                  <div className="space-y-2 pt-1">
                    {simResult.rules_changed.map((rc) => (
                      <div key={rc.rule_id} className="rounded-xl bg-white p-3 text-xs shadow-sm ring-1 ring-slate-200/80">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900">
                            <span className="font-mono text-slate-500">{rc.rule_id}</span> {rc.name}
                          </span>
                          <span className="flex items-center gap-1">
                            <RuleStatusPill status={rc.before} />
                            <span className="text-slate-400">→</span>
                            <RuleStatusPill status={rc.after} />
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] text-slate-600">{rc.message}</p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-center text-[11px] text-slate-500">
                    No individual rule changed status under these parameters.
                  </p>
                )}
              </div>
            )}
          </div>
        </Panel>
      </div>

      {/* Decision Precedence Waterfall */}
      <Panel
        title="Decision Precedence Waterfall"
        subtitle="Evaluated top-to-bottom — first matching policy row wins deterministically"
        noPad
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-xs">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/70 text-left text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="px-5 py-3">Order</th>
                <th className="px-3 py-3">Policy Stage</th>
                <th className="px-3 py-3">Triggered By</th>
                <th className="px-5 py-3 text-right">Outcome</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.policy.precedence.map((step) => (
                <tr key={step.step} className="hover:bg-slate-50/70">
                  <td className="px-5 py-3 font-mono font-bold text-slate-500">#{step.step}</td>
                  <td className="px-3 py-3 font-semibold text-slate-900">{step.name}</td>
                  <td className="px-3 py-3">
                    <div className="flex flex-wrap gap-1">
                      {step.when_any.map((code) => (
                        <Tag key={code} mono>
                          {code}
                        </Tag>
                      ))}
                    </div>
                  </td>
                  <td className="px-5 py-3 text-right">
                    <DecisionBadge decision={step.outcome} size="sm" />
                  </td>
                </tr>
              ))}
              <tr className="bg-emerald-50/40">
                <td className="px-5 py-3 font-mono font-bold text-emerald-700">#{data.policy.precedence.length + 1}</td>
                <td className="px-3 py-3 font-semibold text-emerald-900">Default fallback</td>
                <td className="px-3 py-3 text-emerald-700">No blocking or warning rules fired</td>
                <td className="px-5 py-3 text-right">
                  <DecisionBadge decision={data.policy.default.outcome} size="sm" />
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </Panel>

      {/* Complete Rules Catalog & Versions */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <Panel
          title="Rule Catalog (R01–R15)"
          noPad
          className="xl:col-span-9"
          right={
            <div className="relative">
              <IconSearch className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                placeholder="Search rules…"
                value={ruleSearch}
                onChange={(e) => setRuleSearch(e.target.value)}
                className="w-44 rounded-xl border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs focus:bg-white"
              />
            </div>
          }
        >
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-xs">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-left text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="px-5 py-2.5">Rule</th>
                  <th className="px-3 py-2.5">State</th>
                  <th className="px-3 py-2.5">Severity</th>
                  <th className="px-3 py-2.5">Parameters</th>
                  <th className="px-5 py-2.5">Emits</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {ruleEntries.map(([id, rule]) => (
                  <tr key={id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-2.5">
                      <span className="font-mono font-bold text-slate-600">{id}</span>{" "}
                      <span className="font-medium text-slate-900">{rule.name}</span>
                    </td>
                    <td className="px-3 py-2.5">
                      <Tag tone={rule.enabled ? "green" : "slate"}>{rule.enabled ? "Active" : "Off"}</Tag>
                    </td>
                    <td className="px-3 py-2.5 capitalize text-slate-600">{rule.severity}</td>
                    <td className="px-3 py-2.5 font-mono text-[11px] text-slate-500">
                      {Object.entries(rule.params ?? {})
                        .map(([k, v]) => `${k}=${typeof v === "object" ? JSON.stringify(v) : String(v)}`)
                        .join(", ")}
                    </td>
                    <td className="px-5 py-2.5">
                      <div className="flex flex-wrap gap-1">
                        {rule.emits.map((c) => (
                          <Tag key={c} mono>
                            {c}
                          </Tag>
                        ))}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel title="Version History" className="xl:col-span-3">
          <ul className="space-y-3 text-xs">
            {data.versions.map((v) => (
              <li
                key={v.version}
                className="flex flex-col gap-1 rounded-xl border border-slate-100 bg-slate-50/70 p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-slate-900">{v.version}</span>
                  {v.version === data.version && <Tag tone="green">Current</Tag>}
                </div>
                <span className="text-[11px] text-slate-400">{v.created_at.slice(0, 19).replace("T", " ")}</span>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </div>
  );
}

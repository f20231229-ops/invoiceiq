import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import type { DecisionType } from "../types";
import { AP_BENCHMARKS, COMPANY_PROFILE, REASON_LABELS } from "../demo/heliosData";
import {
  fetchDashboard,
  fetchRuns,
  formatCompactCurrency,
  formatMoney,
  useDataQuery,
} from "../services/dataClient";
import { BenchmarkMeter, DonutChart, GaugeRing, StackedActivityChart } from "../components/Charts";
import {
  IconAlert,
  IconArrowRight,
  IconCheck,
  IconClock,
  IconFileText,
  IconPlay,
  IconSearch,
  IconShield,
  IconShieldAlert,
  IconTrendingUp,
  IconZap,
} from "../components/Icons";
import {
  DecisionBadge,
  EmptyState,
  ErrorBanner,
  LoadingState,
  Panel,
  StatCard,
  Tag,
} from "../components/UiPrimitives";

const FILTER_OPTIONS: { key: "" | DecisionType; label: string }[] = [
  { key: "", label: "All" },
  { key: "APPROVED", label: "Approved" },
  { key: "NEEDS_REVIEW", label: "Needs review" },
  { key: "INFO_REQUESTED", label: "Info requested" },
  { key: "REJECTED", label: "Rejected" },
];

export default function Overview() {
  const nav = useNavigate();
  const { data: dash, error, loading, reload } = useDataQuery(fetchDashboard, [], 4500);
  const { data: runs } = useDataQuery(() => fetchRuns(500), [], 4500);

  const [decisionFilter, setDecisionFilter] = useState<"" | DecisionType>("");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<{ k: "created_at" | "vendor_name" | "total" | "duration_ms"; dir: 1 | -1 }>({
    k: "created_at",
    dir: -1,
  });

  const filteredRuns = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = (runs ?? []).filter((r) => {
      if (decisionFilter && r.decision !== decisionFilter) return false;
      if (q) {
        const hay = [r.file_name, r.vendor_name, r.invoice_number, r.po_number, r.category, r.id]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sort.k === "total" || sort.k === "duration_ms") {
        const av = Number(a[sort.k] ?? 0);
        const bv = Number(b[sort.k] ?? 0);
        return (av - bv) * sort.dir;
      }
      const av = String(a[sort.k] ?? "");
      const bv = String(b[sort.k] ?? "");
      return av > bv ? sort.dir : -sort.dir;
    });
  }, [runs, decisionFilter, search, sort]);

  if (loading && !dash) return <LoadingState label="Loading AP command center" />;
  if (error && !dash) return <ErrorBanner message={error} onRetry={reload} />;
  if (!dash) return null;

  const touchlessPct = Math.round(dash.touchless_rate * 100);
  const exceptionPct = dash.total_runs ? Math.round((dash.exceptions / dash.total_runs) * 100) : 0;
  const estSavingsUsd = Math.round(
    dash.touchless_count * (AP_BENCHMARKS.costPerInvoice.industryAvg - AP_BENCHMARKS.costPerInvoice.bestInClass),
  );
  const blockedSummary =
    Object.entries(dash.blocked_amount)
      .map(([c, v]) => `${formatCompactCurrency(Number(v), c === "EUR" ? "€" : c === "GBP" ? "£" : c === "CHF" ? "CHF " : "$")}`)
      .join(" + ") || "$0";

  const maxReason = Math.max(1, ...dash.reason_codes.map((r) => r.count));
  const donutSegments = [
    { key: "APPROVED", label: "Approved", value: dash.by_decision.APPROVED ?? 0, color: "#00978D" },
    { key: "NEEDS_REVIEW", label: "Needs review", value: dash.by_decision.NEEDS_REVIEW ?? 0, color: "#C19F2C" },
    { key: "INFO_REQUESTED", label: "Info requested", value: dash.by_decision.INFO_REQUESTED ?? 0, color: "#7D78B8" },
    { key: "REJECTED", label: "Rejected", value: dash.by_decision.REJECTED ?? 0, color: "#A94151" },
  ];

  const toggleSort = (k: typeof sort.k) =>
    setSort((prev) => ({ k, dir: prev.k === k ? (prev.dir === 1 ? -1 : 1) : -1 }));

  const sortArrow = (k: typeof sort.k) => (sort.k === k ? (sort.dir === 1 ? " ▲" : " ▼") : "");

  return (
    <div className="space-y-6">
      {/* Hydrangea Editorial Summary Strip */}
      <section className="hd-card rounded-xl p-6">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
          <div className="max-w-2xl space-y-2">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#635E8C]">
              <IconShield className="h-3.5 w-3.5 text-[#00978D]" />
              {COMPANY_PROFILE.division} · {COMPANY_PROFILE.hubs}
            </div>
            <h2 className="text-2xl font-semibold tracking-tight text-[#182022]">
              Zero guesswork in accounts payable.
            </h2>
            <p className="text-sm leading-relaxed text-[#525B61]">
              AI reads the document and cites field evidence. Deterministic rules decide against open POs and supplier
              compliance. Uncertain cases route cleanly to your team with the reasoning prepared.
            </p>
            <div className="flex flex-wrap items-center gap-2.5 pt-2">
              <Link
                to="/intake"
                className="hd-btn-primary inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold"
              >
                <IconPlay className="h-3.5 w-3.5" />
                Run invoice scenario
              </Link>
              <Link
                to="/review"
                className="inline-flex items-center gap-2 rounded-lg border border-[#DAD6E8] bg-[#ECEAF5]/70 px-4 py-2 text-xs font-semibold text-[#433D75] transition hover:bg-[#ECEAF5]"
              >
                Open exception queue ({dash.pending_review})
                <IconArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>

          <div className="hd-tint flex items-center gap-6 rounded-xl px-5 py-4">
            <GaugeRing
              pct={touchlessPct}
              label="Straight-Through Rate"
              sub={`vs ${AP_BENCHMARKS.touchlessRatePct.industryAvg}% industry avg`}
              tone="light"
            />
            <div className="hidden h-12 w-px bg-[#DAD6E8] sm:block" />
            <div className="hidden space-y-0.5 text-xs sm:block">
              <div className="text-[#525B61]">Benchmark target</div>
              <div className="text-xl font-semibold text-[#182022] tabular-nums">
                {AP_BENCHMARKS.touchlessRatePct.bestInClass}%
              </div>
              <div className="text-[11px] font-semibold text-[#007A72]">Best-in-class STP</div>
            </div>
          </div>
        </div>
      </section>

      {/* Primary KPI Grid */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard
          label="Invoices Processed"
          value={String(dash.total_runs)}
          sub={`${dash.pending_review} waiting for review`}
          accent="teal"
          icon={<IconFileText className="h-4 w-4" />}
        />
        <StatCard
          label="Touchless STP Rate"
          value={`${touchlessPct}%`}
          sub={`${dash.touchless_count} auto-approved`}
          trend={touchlessPct >= AP_BENCHMARKS.touchlessRatePct.industryAvg ? "Above avg" : "Demo mix"}
          accent="green"
          icon={<IconCheck className="h-4 w-4" />}
        />
        <StatCard
          label="Avg Pipeline Speed"
          value={`${dash.avg_seconds.toFixed(1)} s`}
          sub={`vs ${dash.manual_minutes_assumption} min manual review`}
          accent="teal"
          icon={<IconZap className="h-4 w-4" />}
        />
        <StatCard
          label="Est. Processing Savings"
          value={`$${estSavingsUsd}`}
          sub={`${dash.minutes_saved} min reclaimed`}
          trend="$8.12 / inv"
          accent="green"
          icon={<IconTrendingUp className="h-4 w-4" />}
        />
        <StatCard
          label="Active Exceptions"
          value={String(dash.exceptions)}
          sub={`${dash.overrides} human override${dash.overrides === 1 ? "" : "s"}`}
          accent="amber"
          icon={<IconAlert className="h-4 w-4" />}
        />
        <StatCard
          label="Exposure Blocked"
          value={blockedSummary}
          sub="duplicates, fraud & overruns"
          accent="red"
          icon={<IconShieldAlert className="h-4 w-4" />}
        />
      </section>

      {/* Charts Row */}
      <section className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <Panel
          title="Daily Processing Volume"
          subtitle="Stacked decisions across recent intake days"
          className="xl:col-span-7"
        >
          <StackedActivityChart data={dash.over_time} />
        </Panel>

        <Panel
          title="Decision Distribution"
          subtitle="Automated system outcomes before human override"
          className="xl:col-span-5"
        >
          <DonutChart
            segments={donutSegments}
            centerValue={String(dash.total_runs)}
            centerLabel="Total runs"
          />
        </Panel>
      </section>

      {/* Industry Benchmarks & Exception Drivers */}
      <section className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <Panel
          title="AP Industry Benchmark Comparison"
          subtitle={AP_BENCHMARKS.sourceLabel}
          right={<Tag>External data</Tag>}
          className="xl:col-span-6"
        >
          <div className="space-y-5">
            <BenchmarkMeter
              label="Straight-Through (Touchless) Rate"
              currentLabel={`${touchlessPct}%`}
              currentPct={touchlessPct}
              industryLabel={`${AP_BENCHMARKS.touchlessRatePct.industryAvg}%`}
              industryPct={AP_BENCHMARKS.touchlessRatePct.industryAvg}
              bestLabel={`${AP_BENCHMARKS.touchlessRatePct.bestInClass}%`}
              bestPct={AP_BENCHMARKS.touchlessRatePct.bestInClass}
              note="Higher is better"
            />
            <BenchmarkMeter
              label="Cost Per Processed Invoice"
              currentLabel={`$${AP_BENCHMARKS.costPerInvoice.bestInClass.toFixed(2)} est.`}
              currentPct={14}
              industryLabel={`$${AP_BENCHMARKS.costPerInvoice.industryAvg.toFixed(2)}`}
              industryPct={55}
              bestLabel={`$${AP_BENCHMARKS.costPerInvoice.bestInClass.toFixed(2)}`}
              bestPct={14}
              note="vs $19.83 legacy manual"
              higherIsBetter={false}
            />
            <BenchmarkMeter
              label="Invoice Exception Rate"
              currentLabel={`${exceptionPct}% (test mix)`}
              currentPct={Math.min(100, exceptionPct)}
              industryLabel={`${AP_BENCHMARKS.exceptionRatePct.industryAvg}%`}
              industryPct={AP_BENCHMARKS.exceptionRatePct.industryAvg}
              bestLabel={`${AP_BENCHMARKS.exceptionRatePct.bestInClass}%`}
              bestPct={AP_BENCHMARKS.exceptionRatePct.bestInClass}
              note="Demo includes fault injections"
              higherIsBetter={false}
            />
            <div className="hd-tint flex flex-wrap items-center justify-between gap-2 rounded-lg px-3.5 py-2.5 text-xs">
              <span className="inline-flex items-center gap-1.5 text-[#525B61]">
                <IconClock className="h-3.5 w-3.5 text-[#007A72]" />
                Target MedTech DPO: <b className="text-[#182022]">{AP_BENCHMARKS.dpoDays.heliosTarget} days</b>
              </span>
              <span className="text-[#525B61]">
                Sector median {AP_BENCHMARKS.dpoDays.medtechMedianMin}–{AP_BENCHMARKS.dpoDays.medtechMedianMax}d · Dup recovery ~${AP_BENCHMARKS.duplicateRatePct.recoveryCostUsd}/err
              </span>
            </div>
          </div>
        </Panel>

        <Panel
          title="Why Invoices Were Stopped"
          subtitle="Triggered deterministic rule reason codes"
          className="xl:col-span-6"
        >
          {dash.reason_codes.length === 0 ? (
            <EmptyState title="No exceptions recorded yet" hint="Run edge cases like E1-C, E3, or E5 to see rule analytics here." />
          ) : (
            <ul className="space-y-3">
              {dash.reason_codes.slice(0, 7).map((r) => (
                <li key={r.code} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex min-w-0 items-center gap-2">
                      <Tag mono tone={r.code === "INJECTION_DETECTED" || r.code === "VENDOR_BLOCKED" || r.code === "DUP_EXACT" ? "red" : "amber"}>
                        {r.code}
                      </Tag>
                      <span className="truncate text-slate-600">{REASON_LABELS[r.code] ?? r.code}</span>
                    </div>
                    <span className="shrink-0 font-semibold text-slate-900 tabular-nums">{r.count}</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[#ECEAF5]">
                    <div
                      className={`h-2 rounded-full transition-all duration-500 ${
                        r.code === "INJECTION_DETECTED" || r.code === "VENDOR_BLOCKED"
                          ? "bg-[#A94151]"
                          : "bg-[#7D78B8]"
                      }`}
                      style={{ width: `${(r.count / maxReason) * 100}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </section>

      {/* Recent Runs Ledger */}
      <Panel
        title="Processed Invoice Ledger"
        subtitle={`${filteredRuns.length} run${filteredRuns.length === 1 ? "" : "s"} shown · Click any row for full evidence & audit trace`}
        noPad
        right={
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <IconSearch className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                aria-label="Search invoices"
                placeholder="Search vendor, PO, invoice…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-52 rounded-lg border border-[#DAD6E8] bg-[#F6F5FA] py-1.5 pl-8 pr-3 text-xs text-[#182022] placeholder:text-[#6B6791] focus:bg-white"
              />
            </div>
            <div className="flex items-center gap-0.5 rounded-lg bg-[#ECEAF5] p-0.5">
              {FILTER_OPTIONS.map((opt) => (
                <button
                  key={opt.label}
                  onClick={() => setDecisionFilter(opt.key)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                    decisionFilter === opt.key
                      ? "bg-white text-[#182022] shadow-sm"
                      : "text-[#525B61] hover:text-[#182022]"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        }
      >
        {filteredRuns.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="No matching invoice runs"
              hint="Try clearing the search query or run a new scenario from Invoice Intake."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#DAD6E8] bg-[#F6F5FA] text-left text-[11px] font-medium uppercase tracking-wider text-[#635E8C]">
                  <th className="cursor-pointer px-5 py-2.5 select-none" onClick={() => toggleSort("created_at")}>
                    Processed{sortArrow("created_at")}
                  </th>
                  <th className="cursor-pointer px-3 py-2.5 select-none" onClick={() => toggleSort("vendor_name")}>
                    Supplier{sortArrow("vendor_name")}
                  </th>
                  <th className="px-3 py-2.5">Invoice / PO</th>
                  <th className="cursor-pointer px-3 py-2.5 text-right select-none" onClick={() => toggleSort("total")}>
                    Total{sortArrow("total")}
                  </th>
                  <th className="px-3 py-2.5">Decision</th>
                  <th className="px-3 py-2.5">Reason Codes</th>
                  <th className="cursor-pointer px-5 py-2.5 text-right select-none" onClick={() => toggleSort("duration_ms")}>
                    Time{sortArrow("duration_ms")}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECEAF5]">
                {filteredRuns.map((r) => (
                  <tr
                    key={r.id}
                    onClick={() => nav(`/runs/${r.id}`)}
                    className="cursor-pointer transition hover:bg-[#ECEAF5]/55"
                  >
                    <td className="whitespace-nowrap px-5 py-3 text-xs text-slate-500 tabular-nums">
                      <div>{r.created_at.slice(0, 10)}</div>
                      <div className="text-[11px] text-slate-400">{r.created_at.slice(11, 19)}</div>
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-2 font-medium text-slate-900">
                        <span className="truncate">{r.vendor_name ?? "Unknown supplier"}</span>
                        {r.security_flag && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700" title="Security flag">
                            <IconShieldAlert className="h-3 w-3" /> SEC
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {r.category ?? r.file_name}
                        {r.scanned ? " · Scanned PDF" : ""}
                      </div>
                    </td>
                    <td className="px-3 py-3 font-mono text-xs text-slate-700">
                      <div className="font-medium text-slate-900">{r.invoice_number ?? "Missing #"}</div>
                      <div className="text-[11px] text-slate-400">{r.po_number ?? "No PO printed"}</div>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums">
                      {r.total ? formatMoney(r.total, r.currency) : "—"}
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-1.5">
                        <DecisionBadge decision={r.status === "running" ? null : r.decision} size="sm" />
                        {r.reviewed && <span className="text-[10px] font-medium text-slate-500">override</span>}
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex flex-wrap gap-1">
                        {r.reason_codes.length === 0 ? (
                          <span className="text-xs text-slate-400">—</span>
                        ) : (
                          r.reason_codes.slice(0, 2).map((code) => (
                            <Tag key={code} mono tone={code === "WITHIN_TOLERANCE" ? "teal" : code === "INJECTION_DETECTED" || code === "VENDOR_BLOCKED" ? "red" : "amber"}>
                              {code}
                            </Tag>
                          ))
                        )}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-right font-mono text-xs text-slate-500 tabular-nums">
                      {r.duration_ms ? `${(r.duration_ms / 1000).toFixed(1)}s` : "…"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}

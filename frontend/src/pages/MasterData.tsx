import { Fragment, useMemo, useState } from "react";
import { fetchMasterData, formatMoney, useDataQuery } from "../services/dataClient";
import {
  IconBuilding,
  IconCheck,
  IconChevronDown,
  IconDatabase,
  IconSearch,
  IconShieldAlert,
} from "../components/Icons";
import { ErrorBanner, LoadingState, Panel, StatCard, Tag } from "../components/UiPrimitives";

export default function MasterData() {
  const { data, error, loading, reload } = useDataQuery(fetchMasterData, [], 5000);
  const [tab, setTab] = useState<"pos" | "vendors">("pos");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [expandedPo, setExpandedPo] = useState<string | null>(null);

  const vendorMap = useMemo(() => {
    const m = new Map<string, string>();
    (data?.vendors ?? []).forEach((v) => m.set(v.id, v.name));
    return m;
  }, [data]);

  const filteredPos = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.purchase_orders ?? []).filter((p) => {
      if (statusFilter && p.status !== statusFilter) return false;
      if (q) {
        const hay = [p.po_number, p.vendor_id, vendorMap.get(p.vendor_id) ?? "", p.description, p.category ?? ""]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data, search, statusFilter, vendorMap]);

  const filteredVendors = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.vendors ?? []).filter((v) => {
      if (statusFilter && v.status !== statusFilter) return false;
      if (q) {
        const hay = [v.id, v.name, v.tax_id, v.country, v.email_domain, v.category ?? "", v.compliance_tag ?? ""]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data, search, statusFilter]);

  if (loading && !data) return <LoadingState label="Loading vendors & PO ledger" />;
  if (error && !data) return <ErrorBanner message={error} onRetry={reload} />;
  if (!data) return null;

  const approvedCount = data.vendors.filter((v) => v.status === "approved").length;
  const riskCount = data.vendors.filter((v) => v.status !== "approved").length;
  const openPos = data.purchase_orders.filter((p) => p.status === "open");
  const totalCommittedPct = (() => {
    const tot = openPos.reduce((s, p) => s + Number(p.total), 0);
    const bil = openPos.reduce((s, p) => s + Number(p.billed), 0);
    return tot ? Math.round((bil / tot) * 100) : 0;
  })();

  const statusTone = (s: string) =>
    s === "approved" || s === "open" ? "green" : s === "on_hold" ? "amber" : "red";

  return (
    <div className="space-y-6">
      {/* KPI strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Active Suppliers"
          value={String(approvedCount)}
          sub={`of ${data.vendors.length} total in master`}
          accent="teal"
          icon={<IconBuilding className="h-4 w-4" />}
        />
        <StatCard
          label="Compliance Flags"
          value={String(riskCount)}
          sub="blocked or on-hold suppliers"
          accent={riskCount > 0 ? "red" : "green"}
          icon={<IconShieldAlert className="h-4 w-4" />}
        />
        <StatCard
          label="Open Purchase Orders"
          value={String(openPos.length)}
          sub={`of ${data.purchase_orders.length} total POs`}
          accent="teal"
          icon={<IconDatabase className="h-4 w-4" />}
        />
        <StatCard
          label="Open PO Utilization"
          value={`${totalCommittedPct}%`}
          sub="cumulative approved billings"
          accent="green"
          icon={<IconCheck className="h-4 w-4" />}
        />
      </div>

      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="hd-card flex items-center gap-1 rounded-lg p-1">
          <button
            onClick={() => {
              setTab("pos");
              setStatusFilter("");
            }}
            className={`rounded-md px-4 py-1.5 text-xs font-semibold transition ${
              tab === "pos" ? "bg-[#007A72] text-white" : "text-[#525B61] hover:bg-[#ECEAF5] hover:text-[#182022]"
            }`}
          >
            Purchase Orders ({data.purchase_orders.length})
          </button>
          <button
            onClick={() => {
              setTab("vendors");
              setStatusFilter("");
            }}
            className={`rounded-md px-4 py-1.5 text-xs font-semibold transition ${
              tab === "vendors" ? "bg-[#007A72] text-white" : "text-[#525B61] hover:bg-[#ECEAF5] hover:text-[#182022]"
            }`}
          >
            Suppliers ({data.vendors.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 shadow-sm"
          >
            <option value="">All statuses</option>
            {tab === "pos" ? (
              <>
                <option value="open">Open</option>
                <option value="closed">Closed</option>
                <option value="cancelled">Cancelled</option>
              </>
            ) : (
              <>
                <option value="approved">Approved</option>
                <option value="on_hold">On hold</option>
                <option value="blocked">Blocked</option>
              </>
            )}
          </select>

          <div className="relative">
            <IconSearch className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              placeholder={tab === "pos" ? "Search PO, supplier, item…" : "Search supplier, tax ID, country…"}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-60 rounded-xl border border-slate-200 bg-white py-2 pl-8 pr-3 text-xs text-slate-800 shadow-sm placeholder:text-slate-400"
            />
          </div>
        </div>
      </div>

      {/* PO Ledger View */}
      {tab === "pos" && (
        <Panel
          title="Purchase Orders & Live Ledger"
          subtitle="Click any row to expand line items · Billed includes approved invoices only"
          noPad
        >
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-xs">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-left text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="px-5 py-3">PO Number</th>
                  <th className="px-3 py-3">Supplier &amp; Scope</th>
                  <th className="px-3 py-3 text-right">Authorized</th>
                  <th className="px-3 py-3 text-right">Billed</th>
                  <th className="px-3 py-3 text-right">Remaining</th>
                  <th className="px-3 py-3">Utilization</th>
                  <th className="px-5 py-3 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredPos.map((po) => {
                  const total = Number(po.total);
                  const billed = Number(po.billed);
                  const remaining = Number(po.remaining);
                  const pct = total > 0 ? Math.min(100, Math.round((billed / total) * 100)) : 0;
                  const isOpen = expandedPo === po.po_number;
                  return (
                    <Fragment key={po.po_number}>
                      <tr
                        onClick={() => setExpandedPo(isOpen ? null : po.po_number)}
                        className="cursor-pointer transition hover:bg-[#ECEAF5]/55"
                      >
                        <td className="px-5 py-3">
                          <div className="flex items-center gap-1.5 font-mono font-bold text-slate-900">
                            <IconChevronDown
                              className={`h-3.5 w-3.5 text-slate-400 transition-transform ${isOpen ? "rotate-180" : ""}`}
                            />
                            {po.po_number}
                          </div>
                          {po.po_date && <div className="pl-5 text-[10px] text-slate-400">{po.po_date}</div>}
                        </td>
                        <td className="px-3 py-3">
                          <div className="font-semibold text-slate-900">
                            {vendorMap.get(po.vendor_id) ?? po.vendor_id}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {po.description}
                            {po.category && <span className="ml-1.5 text-[#635E8C]">· {po.category}</span>}
                          </div>
                        </td>
                        <td className="px-3 py-3 text-right font-mono font-semibold text-slate-900 tabular-nums">
                          {formatMoney(po.total, po.currency)}
                        </td>
                        <td className="px-3 py-3 text-right font-mono text-slate-600 tabular-nums">
                          {formatMoney(po.billed)}
                        </td>
                        <td
                          className={`px-3 py-3 text-right font-mono font-semibold tabular-nums ${
                            remaining < 0 ? "text-rose-600" : "text-emerald-700"
                          }`}
                        >
                          {formatMoney(po.remaining)}
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex items-center gap-2">
                            <div className="h-2 w-28 overflow-hidden rounded-full bg-[#ECEAF5]">
                              <div
                                className={`h-2 rounded-full transition-all ${
                                  remaining < 0 ? "bg-[#A94151]" : pct >= 95 ? "bg-[#C19F2C]" : "bg-[#00978D]"
                                }`}
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            <span className="w-8 font-mono text-[10px] text-slate-500 tabular-nums">{pct}%</span>
                          </div>
                        </td>
                        <td className="px-5 py-3 text-right">
                          <Tag tone={statusTone(po.status)}>{po.status}</Tag>
                        </td>
                      </tr>
                      {isOpen && (
                        <tr className="bg-slate-50/80">
                          <td colSpan={7} className="px-8 py-4">
                            <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                              Line Items ({po.lines.length})
                            </div>
                            <table className="w-full rounded-xl bg-white text-xs ring-1 ring-slate-200/80">
                              <thead>
                                <tr className="border-b border-slate-100 text-left text-[10px] uppercase text-slate-400">
                                  <th className="px-3 py-2">#</th>
                                  <th className="px-3 py-2">Description</th>
                                  <th className="px-3 py-2 text-right">Qty</th>
                                  <th className="px-3 py-2 text-right">Unit Price</th>
                                  <th className="px-3 py-2 text-right">Line Amount</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {po.lines.map((l) => (
                                  <tr key={l.line_no}>
                                    <td className="px-3 py-2 font-mono text-slate-400">{l.line_no}</td>
                                    <td className="px-3 py-2 font-medium text-slate-800">{l.description}</td>
                                    <td className="px-3 py-2 text-right tabular-nums text-slate-600">{l.quantity}</td>
                                    <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-600">
                                      {formatMoney(l.unit_price)}
                                    </td>
                                    <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums text-slate-900">
                                      {formatMoney(l.amount, po.currency)}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      {/* Vendors Directory */}
      {tab === "vendors" && (
        <Panel
          title="Supplier Compliance Master"
          subtitle="Verified tax IDs, bank account endings & ISO / GDP compliance tags"
          noPad
        >
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-xs">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-left text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="px-5 py-3">ID</th>
                  <th className="px-3 py-3">Supplier</th>
                  <th className="px-3 py-3">Tax / VAT ID</th>
                  <th className="px-3 py-3">Country</th>
                  <th className="px-3 py-3">Bank End</th>
                  <th className="px-3 py-3">Compliance / Category</th>
                  <th className="px-5 py-3 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredVendors.map((v) => (
                  <tr key={v.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3 font-mono font-bold text-slate-500">{v.id}</td>
                    <td className="px-3 py-3">
                      <div className="font-semibold text-slate-900">{v.name}</div>
                      <div className="text-[11px] text-slate-400">{v.email_domain}</div>
                    </td>
                    <td className="px-3 py-3 font-mono text-slate-600">{v.tax_id}</td>
                    <td className="px-3 py-3 font-semibold text-slate-700">{v.country}</td>
                    <td className="px-3 py-3 font-mono text-slate-600">
                      {v.bank_last4 ? `•••• ${v.bank_last4}` : "—"}
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex flex-wrap gap-1">
                        {v.category && <Tag tone="teal">{v.category}</Tag>}
                        {v.compliance_tag && (
                          <Tag tone={v.status === "blocked" ? "red" : v.status === "on_hold" ? "amber" : "slate"}>
                            {v.compliance_tag}
                          </Tag>
                        )}
                        {v.tolerance_override && <Tag tone="blue">{v.tolerance_override}</Tag>}
                      </div>
                    </td>
                    <td className="px-5 py-3 text-right">
                      <Tag tone={statusTone(v.status)}>{v.status.replace("_", " ")}</Tag>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
    </div>
  );
}

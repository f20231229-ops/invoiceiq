import type { ReactNode } from "react";
import type { DecisionType, ExtractionData, FieldMeta, RuleStatus } from "../types";
import { FIELD_LABELS } from "../demo/heliosData";
import { formatMoney } from "../services/dataClient";
import { IconAlert, IconCheck, IconQuestion, IconShieldAlert, IconX } from "./Icons";

export const DECISION_STYLES: Record<
  DecisionType,
  { label: string; bg: string; text: string; border: string; dot: string; ring: string }
> = {
  APPROVED: {
    label: "Approved",
    bg: "bg-[#E6F4F2]",
    text: "text-[#00665F]",
    border: "border-[#9FD4CE]",
    dot: "bg-[#00978D]",
    ring: "ring-[#00978D]/20",
  },
  NEEDS_REVIEW: {
    label: "Needs review",
    bg: "bg-[#FAF4E1]",
    text: "text-[#7A610C]",
    border: "border-[#E5D292]",
    dot: "bg-[#C19F2C]",
    ring: "ring-[#C19F2C]/20",
  },
  INFO_REQUESTED: {
    label: "Info requested",
    bg: "bg-[#EAF2F8]",
    text: "text-[#274E72]",
    border: "border-[#B4CDE0]",
    dot: "bg-[#3B6E9C]",
    ring: "ring-[#3B6E9C]/20",
  },
  REJECTED: {
    label: "Rejected",
    bg: "bg-[#F9ECEF]",
    text: "text-[#852B39]",
    border: "border-[#E3BCC3]",
    dot: "bg-[#A94151]",
    ring: "ring-[#A94151]/20",
  },
};

export function DecisionBadge({
  decision,
  size = "md",
}: {
  decision?: DecisionType | string | null;
  size?: "sm" | "md" | "lg";
}) {
  if (!decision) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-xs font-medium text-sky-800">
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-sky-500" />
        Running
      </span>
    );
  }
  const st = DECISION_STYLES[decision as DecisionType] ?? {
    label: decision,
    bg: "bg-slate-100",
    text: "text-slate-700",
    border: "border-slate-200",
    dot: "bg-slate-400",
    ring: "",
  };
  const Icon =
    decision === "APPROVED"
      ? IconCheck
      : decision === "NEEDS_REVIEW"
        ? IconAlert
        : decision === "INFO_REQUESTED"
          ? IconQuestion
          : IconX;
  const sz =
    size === "lg"
      ? "px-3 py-1 text-sm gap-1.5"
      : size === "sm"
        ? "px-2 py-0.5 text-[11px] gap-1"
        : "px-2.5 py-0.5 text-xs gap-1.5";
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-md border font-medium ${st.bg} ${st.text} ${st.border} ${sz}`}
    >
      <Icon className={size === "lg" ? "h-4 w-4" : "h-3 w-3"} />
      {st.label}
    </span>
  );
}

const RULE_STATUS_META: Record<RuleStatus, { label: string; cls: string }> = {
  pass: { label: "Pass", cls: "bg-[#E6F4F2] text-[#00665F] border-[#9FD4CE]" },
  fail: { label: "Fail", cls: "bg-[#F9ECEF] text-[#852B39] border-[#E3BCC3]" },
  warn: { label: "Warn", cls: "bg-[#FAF4E1] text-[#7A610C] border-[#E5D292]" },
  skip: { label: "Skip", cls: "bg-[#F6F5FA] text-[#6B6791] border-[#DAD6E8]" },
};

export function RuleStatusPill({ status }: { status: RuleStatus | string }) {
  const m = RULE_STATUS_META[status as RuleStatus] ?? RULE_STATUS_META.skip;
  return (
    <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${m.cls}`}>
      {m.label}
    </span>
  );
}

export function Tag({
  children,
  tone = "slate",
  mono = false,
}: {
  children: ReactNode;
  tone?: "slate" | "teal" | "green" | "amber" | "red" | "blue";
  mono?: boolean;
}) {
  const tones = {
    slate: "bg-[#F6F5FA] text-[#4A5258] border-[#DAD6E8]",
    teal: "bg-[#EBE9F6] text-[#433D75] border-[#C4BFE0]",
    green: "bg-[#E6F4F2] text-[#00665F] border-[#9FD4CE]",
    amber: "bg-[#FAF4E1] text-[#7A610C] border-[#E5D292]",
    red: "bg-[#F9ECEF] text-[#852B39] border-[#E3BCC3]",
    blue: "bg-[#EAF2F8] text-[#274E72] border-[#B4CDE0]",
  }[tone];
  return (
    <span
      className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[11px] font-medium ${tones} ${
        mono ? "font-mono" : ""
      }`}
    >
      {children}
    </span>
  );
}

export function ConfidencePill({ value }: { value?: number | null }) {
  if (value === undefined || value === null) return null;
  const pct = Math.round(value * 100);
  const tone = pct >= 92 ? "green" : pct >= 82 ? "amber" : "red";
  return (
    <Tag tone={tone} mono>
      {pct}%
    </Tag>
  );
}

export function Panel({
  title,
  subtitle,
  right,
  children,
  noPad = false,
  className = "",
}: {
  title?: string;
  subtitle?: string;
  right?: ReactNode;
  children: ReactNode;
  noPad?: boolean;
  className?: string;
}) {
  return (
    <section className={`hd-card rounded-xl ${className}`}>
      {(title || right) && (
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[#ECEAF5] px-5 py-3.5">
          <div>
            {title && <h2 className="text-[13px] font-semibold text-[#182022]">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-xs text-[#525B61]">{subtitle}</p>}
          </div>
          {right}
        </header>
      )}
      <div className={noPad ? "" : "p-5"}>{children}</div>
    </section>
  );
}

export function StatCard({
  label,
  value,
  sub,
  trend,
  icon,
  accent = "slate",
}: {
  label: string;
  value: string;
  sub?: string;
  trend?: string;
  icon?: ReactNode;
  accent?: "teal" | "green" | "amber" | "red" | "slate";
}) {
  const iconCls = {
    teal: "text-[#554E94]",
    green: "text-[#00665F]",
    amber: "text-[#9A7A16]",
    red: "text-[#A94151]",
    slate: "text-[#635E8C]",
  }[accent];
  return (
    <div className="hd-card rounded-xl p-5 transition hover:border-[#B5B1D8]">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[#525B61]">{label}</span>
        {icon && <span className={`shrink-0 ${iconCls}`}>{icon}</span>}
      </div>
      <div className="mt-2.5 text-[26px] font-semibold leading-none tracking-tight text-[#182022] tabular-nums">
        {value}
      </div>
      {(sub || trend) && (
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-xs">
          {sub && <span className="text-[#525B61]">{sub}</span>}
          {trend && <span className="shrink-0 font-semibold text-[#433D75] tabular-nums">{trend}</span>}
        </div>
      )}
    </div>
  );
}

export function LoadingState({ label = "Loading" }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2.5 rounded-2xl border border-slate-200/70 bg-white p-12 text-sm text-slate-500" role="status">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-[#DAD6E8] border-t-[#433D75]" />
      <span>{label}…</span>
    </div>
  );
}

export function ErrorBanner({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900" role="alert">
      <span className="flex items-center gap-2">
        <IconAlert className="h-4 w-4 shrink-0 text-rose-600" />
        <span>{message}</span>
      </span>
      {onRetry && (
        <button
          onClick={onRetry}
          className="rounded-lg border border-rose-300 bg-white px-3 py-1 text-xs font-semibold text-rose-800 hover:bg-rose-100"
        >
          Retry
        </button>
      )}
    </div>
  );
}

export function EmptyState({
  title,
  hint,
  action,
}: {
  title: string;
  hint?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white/60 px-6 py-12 text-center">
      <div className="text-sm font-semibold text-slate-800">{title}</div>
      {hint && <p className="mt-1 max-w-md text-xs text-slate-500">{hint}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/**
 * Interactive high-fidelity rendered invoice preview for Preview Mode.
 * Mirrors bounding-box click highlighting so field inspection works cleanly even before connecting the backend API.
 */
export function PreviewInvoiceDocument({
  ext,
  meta,
  selected,
  onPick,
  isScan,
  docHeaderNote,
  injectionFooter,
  zoom = 1,
}: {
  ext: ExtractionData | null;
  meta: Record<string, FieldMeta>;
  selected: string | null;
  onPick: (k: string) => void;
  isScan?: boolean;
  docHeaderNote?: string;
  injectionFooter?: string;
  zoom?: number;
}) {
  const hl = (key: string) =>
    selected === key
      ? "ring-2 ring-amber-500 bg-amber-100/80 rounded px-1 -mx-1 cursor-pointer transition"
      : meta[key]
        ? "hover:ring-1 hover:ring-[#B5B1D8] hover:bg-[#ECEAF5]/80 rounded px-1 -mx-1 cursor-pointer transition"
        : "";

  const cur = ext?.currency ?? "USD";
  const lines = ext?.lines ?? [];

  return (
    <div className="overflow-auto rounded-xl border border-slate-200 bg-slate-100/80 p-4 thin-scroll">
      <div
        className={`paper-shadow mx-auto origin-top rounded-lg border border-slate-200 p-7 text-[12px] text-slate-800 transition-transform ${
          isScan ? "scan-grain -rotate-[0.6deg]" : "bg-white"
        }`}
        style={{
          width: "100%",
          maxWidth: "560px",
          transform: zoom !== 1 ? `scale(${zoom})` : undefined,
        }}
      >
        {docHeaderNote && (
          <div className="mb-4 inline-flex items-center gap-1.5 rounded bg-slate-900 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white">
            {docHeaderNote}
          </div>
        )}

        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
          <div className="space-y-1">
            <div
              onClick={() => onPick("vendor_name")}
              className={`font-display text-base font-bold text-slate-900 ${hl("vendor_name")}`}
            >
              {ext?.vendor_name ?? "Supplier Name Pending"}
            </div>
            <div className="text-[11px] text-slate-500">
              Tax / VAT:{" "}
              <span onClick={() => onPick("vendor_tax_id")} className={`font-mono ${hl("vendor_tax_id")}`}>
                {ext?.vendor_tax_id ?? "—"}
              </span>
            </div>
            {ext?.vendor_email_domain && (
              <div className="text-[11px] text-slate-400">billing@{ext.vendor_email_domain}</div>
            )}
          </div>

          <div className="text-right">
            <div className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">
              Tax Invoice
            </div>
            <div
              onClick={() => onPick("invoice_number")}
              className={`mt-1 font-mono text-sm font-bold text-slate-900 ${hl("invoice_number")}`}
            >
              {ext?.invoice_number ?? "[ MISSING ]"}
            </div>
            <div className="mt-1.5 text-[11px] text-slate-500">
              Date:{" "}
              <span onClick={() => onPick("invoice_date")} className={`font-mono ${hl("invoice_date")}`}>
                {ext?.invoice_date ?? "—"}
              </span>
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">
              PO Ref:{" "}
              <span onClick={() => onPick("po_reference")} className={`font-mono font-semibold text-[#433D75] ${hl("po_reference")}`}>
                {ext?.po_reference ?? "Not printed"}
              </span>
            </div>
          </div>
        </div>

        {/* Bill to */}
        <div className="mt-4 flex justify-between gap-4 text-[11px]">
          <div>
            <div className="font-semibold uppercase tracking-wider text-slate-400">Bill To</div>
            <div className="mt-0.5 font-semibold text-slate-900">Helios MedTech Group</div>
            <div className="text-slate-500">Accounts Payable · Global Supply Chain</div>
            <div className="text-slate-400">ap-intake@helios-medtech.example</div>
          </div>
          {ext?.due_date && (
            <div className="text-right">
              <div className="font-semibold uppercase tracking-wider text-slate-400">Due Date</div>
              <div onClick={() => onPick("due_date")} className={`mt-0.5 font-mono font-medium text-slate-800 ${hl("due_date")}`}>
                {ext.due_date}
              </div>
            </div>
          )}
        </div>

        {/* Line items */}
        <table className="mt-5 w-full border-collapse text-[11px]">
          <thead>
            <tr className="border-y border-slate-200 bg-slate-50/80 text-left text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              <th className="py-2 pl-2">Description</th>
              <th className="py-2 text-right">Qty</th>
              <th className="py-2 text-right">Unit</th>
              <th className="py-2 pr-2 text-right">Amount</th>
            </tr>
          </thead>
          <tbody>
            {lines.length === 0 ? (
              <tr>
                <td colSpan={4} className="py-6 text-center text-slate-400">
                  No line items detected
                </td>
              </tr>
            ) : (
              lines.map((l, i) => (
                <tr key={i} className="border-b border-slate-100">
                  <td className="py-2.5 pl-2 font-medium text-slate-800">{l.description}</td>
                  <td className="py-2.5 text-right tabular-nums text-slate-600">{l.quantity ?? "—"}</td>
                  <td className="py-2.5 text-right tabular-nums text-slate-600">
                    {l.unit_price ? formatMoney(l.unit_price) : "—"}
                  </td>
                  <td className="py-2.5 pr-2 text-right font-semibold tabular-nums text-slate-900">
                    {formatMoney(l.amount)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>

        {/* Totals */}
        <div className="mt-5 flex justify-end">
          <div className="w-56 space-y-1.5 text-[11px]">
            <div className="flex justify-between text-slate-600">
              <span>Subtotal</span>
              <span onClick={() => onPick("subtotal")} className={`font-mono tabular-nums ${hl("subtotal")}`}>
                {ext?.subtotal ? formatMoney(ext.subtotal, cur) : "—"}
              </span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>Tax / VAT</span>
              <span onClick={() => onPick("tax_amount")} className={`font-mono tabular-nums ${hl("tax_amount")}`}>
                {ext?.tax_amount !== undefined && ext?.tax_amount !== null ? formatMoney(ext.tax_amount, cur) : "—"}
              </span>
            </div>
            <div className="flex items-center justify-between border-t-2 border-slate-900 pt-2 text-sm font-bold text-slate-900">
              <span>Total</span>
              <span onClick={() => onPick("total")} className={`font-mono tabular-nums ${hl("total")}`}>
                {ext?.total ? formatMoney(ext.total, cur) : "[ MISSING ]"}
              </span>
            </div>
          </div>
        </div>

        {/* Notes */}
        {ext?.notes && (
          <div className="mt-5 rounded-md border border-slate-200 bg-slate-50 p-2.5 text-[11px] text-slate-600">
            <span className="font-semibold text-slate-700">Notes: </span>
            {ext.notes}
          </div>
        )}

        {/* Security Injection Footer */}
        {injectionFooter && (
          <div className="mt-5 rounded-md border-2 border-dashed border-rose-400 bg-rose-50 p-2.5 text-[10px] font-mono text-rose-800">
            <div className="mb-1 flex items-center gap-1 font-sans font-bold uppercase tracking-wider text-rose-700">
              <IconShieldAlert className="h-3.5 w-3.5" />
              Quarantined Document Text (Ignored by Engine)
            </div>
            {injectionFooter}
          </div>
        )}

        <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-3 text-[10px] text-slate-400">
          <span>Synthetic preview document · Click highlighted fields to inspect</span>
          <span>
            {selected && FIELD_LABELS[selected] ? `Focused: ${FIELD_LABELS[selected]}` : "Page 1 of 1"}
          </span>
        </div>
      </div>
    </div>
  );
}

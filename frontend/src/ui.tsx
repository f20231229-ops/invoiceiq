import { ReactNode } from "react";
import { DECISIONS } from "./api";

export function DecisionBadge({ decision, size = "md" }: { decision?: string | null; size?: "sm" | "md" | "lg" }) {
  if (!decision) return <span className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-600">… running</span>;
  const d = DECISIONS[decision] ?? { label: decision, icon: "·", cls: "bg-slate-100 text-slate-800" };
  const sz = size === "lg" ? "px-3 py-1 text-base" : size === "sm" ? "px-1.5 py-0.5 text-xs" : "px-2 py-0.5 text-sm";
  return (
    <span className={`inline-flex items-center gap-1 rounded font-medium ${d.cls} ${sz}`}>
      <span aria-hidden>{d.icon}</span>
      {d.label}
    </span>
  );
}

const STATUS: Record<string, { icon: string; cls: string; label: string }> = {
  pass: { icon: "✓", cls: "text-green-800 bg-green-50", label: "Pass" },
  fail: { icon: "✕", cls: "text-red-800 bg-red-50", label: "Fail" },
  warn: { icon: "!", cls: "text-amber-800 bg-amber-50", label: "Warn" },
  skip: { icon: "–", cls: "text-slate-500 bg-slate-50", label: "Skip" },
};

export function StatusPill({ status }: { status: string }) {
  const s = STATUS[status] ?? STATUS.skip;
  return (
    <span className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-medium ${s.cls}`}>
      <span aria-hidden>{s.icon}</span>
      {s.label}
    </span>
  );
}

export function Chip({ children, tone = "slate" }: { children: ReactNode; tone?: "slate" | "green" | "amber" | "red" | "blue" }) {
  const t = {
    slate: "bg-slate-100 text-slate-700",
    green: "bg-green-100 text-green-800",
    amber: "bg-amber-100 text-amber-900",
    red: "bg-red-100 text-red-800",
    blue: "bg-blue-100 text-blue-800",
  }[tone];
  return <span className={`inline-block rounded px-1.5 py-0.5 text-xs font-medium ${t}`}>{children}</span>;
}

export function ConfChip({ c }: { c?: number | null }) {
  if (c === undefined || c === null) return null;
  const tone = c >= 0.9 ? "green" : c >= 0.8 ? "amber" : "red";
  return <Chip tone={tone}>{Math.round(c * 100)}%</Chip>;
}

export function Spinner({ label = "Loading" }: { label?: string }) {
  return (
    <div className="flex items-center gap-2 p-6 text-slate-500" role="status">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-slate-600" />
      {label}…
    </div>
  );
}

export function ErrorBox({ message, retry }: { message: string; retry?: () => void }) {
  return (
    <div className="m-4 rounded border border-red-300 bg-red-50 p-4 text-sm text-red-900" role="alert">
      <b>Something went wrong.</b> {message}
      {retry && (
        <button className="ml-3 rounded border border-red-400 px-2 py-0.5 hover:bg-red-100" onClick={retry}>
          Try again
        </button>
      )}
    </div>
  );
}

export function Empty({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="rounded border border-dashed border-slate-300 p-8 text-center text-slate-500">
      <div className="font-medium text-slate-700">{title}</div>
      {hint && <div className="mt-1 text-sm">{hint}</div>}
    </div>
  );
}

export function Card({ title, children, right }: { title?: string; children: ReactNode; right?: ReactNode }) {
  return (
    <section className="rounded-lg border border-slate-200 bg-white shadow-sm">
      {title && (
        <header className="flex items-center justify-between border-b border-slate-100 px-4 py-2">
          <h2 className="text-sm font-semibold text-slate-800">{title}</h2>
          {right}
        </header>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

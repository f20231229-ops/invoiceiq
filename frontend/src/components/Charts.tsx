import { useState } from "react";

export interface DonutSegment {
  key: string;
  label: string;
  value: number;
  color: string;
}

export function DonutChart({
  segments,
  centerValue,
  centerLabel,
  size = 176,
}: {
  segments: DonutSegment[];
  centerValue: string;
  centerLabel: string;
  size?: number;
}) {
  const [hoverKey, setHoverKey] = useState<string | null>(null);
  const total = segments.reduce((sum, s) => sum + s.value, 0);
  const strokeWidth = 22;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  let cumulative = 0;
  const active = segments.find((s) => s.key === hoverKey);

  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="#ECEAF5"
            strokeWidth={strokeWidth}
          />
          {total > 0 &&
            segments
              .filter((s) => s.value > 0)
              .map((seg) => {
                const frac = seg.value / total;
                const dash = Math.max(0, frac * circumference - 2);
                const offset = -cumulative * circumference;
                cumulative += frac;
                const isHover = hoverKey === seg.key;
                return (
                  <circle
                    key={seg.key}
                    cx={size / 2}
                    cy={size / 2}
                    r={radius}
                    fill="none"
                    stroke={seg.color}
                    strokeWidth={isHover ? strokeWidth + 4 : strokeWidth}
                    strokeDasharray={`${dash} ${circumference}`}
                    strokeDashoffset={offset}
                    className="cursor-pointer transition-all duration-200"
                    onMouseEnter={() => setHoverKey(seg.key)}
                    onMouseLeave={() => setHoverKey(null)}
                  />
                );
              })}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-2xl font-bold tracking-tight text-zinc-900 tabular-nums">
            {active ? active.value : centerValue}
          </span>
          <span className="text-[11px] font-medium text-zinc-500">
            {active ? active.label : centerLabel}
          </span>
        </div>
      </div>

      <div className="w-full space-y-2.5">
        {segments.map((s) => {
          const pct = total > 0 ? Math.round((s.value / total) * 100) : 0;
          return (
            <div
              key={s.key}
              onMouseEnter={() => setHoverKey(s.key)}
              onMouseLeave={() => setHoverKey(null)}
              className={`flex cursor-default items-center justify-between rounded-md px-2.5 py-1.5 text-sm transition ${
                hoverKey === s.key ? "bg-[#ECEAF5]" : ""
              }`}
            >
              <span className="flex items-center gap-2.5">
                <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: s.color }} />
                <span className="font-medium text-zinc-700">{s.label}</span>
              </span>
              <span className="flex items-center gap-2 tabular-nums">
                <span className="font-semibold text-zinc-900">{s.value}</span>
                <span className="w-9 text-right text-xs text-zinc-400">{pct}%</span>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export interface StackedDay {
  day: string;
  [k: string]: string | number;
}

const SERIES_META = [
  { key: "APPROVED", label: "Approved", color: "#00978D" },
  { key: "NEEDS_REVIEW", label: "Needs review", color: "#C19F2C" },
  { key: "INFO_REQUESTED", label: "Info requested", color: "#3B6E9C" },
  { key: "REJECTED", label: "Rejected", color: "#A94151" },
] as const;

export function StackedActivityChart({ data }: { data: StackedDay[] }) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  if (data.length === 0) {
    return (
      <div className="flex h-48 items-center justify-center rounded-lg border border-dashed border-slate-200 text-sm text-slate-400">
        Process invoices to populate daily volume
      </div>
    );
  }

  const maxTotal = Math.max(
    1,
    ...data.map((d) => SERIES_META.reduce((s, m) => s + Number(d[m.key] ?? 0), 0)),
  );
  const niceMax = Math.max(2, Math.ceil(maxTotal / 2) * 2);

  return (
    <div className="space-y-4">
      <div className="relative h-52 w-full">
        {/* Horizontal guide lines */}
        {[0, 0.5, 1].map((frac) => (
          <div
            key={frac}
            className="pointer-events-none absolute inset-x-0 flex items-center"
            style={{ bottom: `${28 + frac * 164}px` }}
          >
            <span className="w-6 text-right text-[10px] font-medium text-slate-400 tabular-nums">
              {Math.round(niceMax * frac)}
            </span>
            <div className="ml-2 flex-1 border-t border-dashed border-slate-200/80" />
          </div>
        ))}

        {/* Bars */}
        <div className="absolute inset-x-8 bottom-0 top-2 flex items-end justify-around gap-2">
          {data.map((d, idx) => {
            const total = SERIES_META.reduce((s, m) => s + Number(d[m.key] ?? 0), 0);
            const barPx = (total / niceMax) * 164;
            const shortDay = d.day.length >= 10 ? `${d.day.slice(5, 7)}/${d.day.slice(8, 10)}` : d.day;
            const isHover = hoveredIdx === idx;
            return (
              <div
                key={d.day}
                className="relative flex flex-1 flex-col items-center justify-end"
                style={{ height: "100%" }}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
              >
                {isHover && (
                  <div className="pointer-events-none absolute bottom-[calc(100%-12px)] z-10 min-w-[140px] rounded-lg bg-[#182022] px-3 py-2 text-xs text-white shadow-xl">
                    <div className="mb-1 font-semibold text-slate-200">{d.day}</div>
                    {SERIES_META.map((m) => {
                      const val = Number(d[m.key] ?? 0);
                      if (!val) return null;
                      return (
                        <div key={m.key} className="flex items-center justify-between gap-3 py-0.5 tabular-nums">
                          <span className="flex items-center gap-1.5 text-slate-300">
                            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: m.color }} />
                            {m.label}
                          </span>
                          <span className="font-semibold">{val}</span>
                        </div>
                      );
                    })}
                  </div>
                )}
                <div
                  className={`flex w-full max-w-[38px] flex-col-reverse overflow-hidden rounded-t-md transition-all duration-200 ${
                    isHover ? "brightness-110" : ""
                  }`}
                  style={{ height: `${Math.max(4, barPx)}px` }}
                >
                  {SERIES_META.map((m) => {
                    const val = Number(d[m.key] ?? 0);
                    if (!val || total === 0) return null;
                    return (
                      <div
                        key={m.key}
                        style={{
                          height: `${(val / total) * 100}%`,
                          backgroundColor: m.color,
                        }}
                      />
                    );
                  })}
                </div>
                <span className="mt-2 h-5 text-[11px] font-medium text-slate-500 tabular-nums">
                  {shortDay}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-4 border-t border-slate-100 pt-3 text-xs text-slate-600">
        {SERIES_META.map((m) => (
          <span key={m.key} className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: m.color }} />
            {m.label}
          </span>
        ))}
      </div>
    </div>
  );
}

export function BenchmarkMeter({
  label,
  currentLabel,
  currentPct,
  industryLabel,
  industryPct,
  bestLabel,
  bestPct,
  note,
  higherIsBetter = true,
}: {
  label: string;
  currentLabel: string;
  currentPct: number;
  industryLabel: string;
  industryPct: number;
  bestLabel: string;
  bestPct: number;
  note: string;
  higherIsBetter?: boolean;
}) {
  const clamp = (n: number) => Math.max(4, Math.min(100, n));
  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-xs font-medium text-[#182022]">{label}</span>
        <span className="text-xs font-semibold text-[#433D75] tabular-nums">{currentLabel}</span>
      </div>
      <div className="relative h-2 w-full rounded-full bg-[#ECEAF5]">
        <div
          className="h-2 rounded-full bg-[#554E94] transition-all duration-500"
          style={{ width: `${clamp(currentPct)}%` }}
        />
        <span
          className="absolute -top-1 h-4 w-0.5 rounded bg-[#B5B1D8]"
          style={{ left: `${clamp(industryPct)}%` }}
          title={`Industry average: ${industryLabel}`}
        />
        <span
          className="absolute -top-1 h-4 w-0.5 rounded bg-[#182022]"
          style={{ left: `${clamp(bestPct)}%` }}
          title={`Best-in-class: ${bestLabel}`}
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#525B61]">
        <span>
          Avg <b className="font-medium text-[#182022]">{industryLabel}</b> · Best-in-class{" "}
          <b className="font-medium text-[#433D75]">{bestLabel}</b>
          {!higherIsBetter && " (lower is better)"}
        </span>
        <span className="text-[#7D78B8]">{note}</span>
      </div>
    </div>
  );
}

export function GaugeRing({
  pct,
  label,
  sub,
  tone = "light",
}: {
  pct: number;
  label: string;
  sub?: string;
  tone?: "light" | "dark";
}) {
  const size = 84;
  const stroke = 8;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(100, pct));
  const dark = tone === "dark";
  return (
    <div className="flex items-center gap-3.5">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={dark ? "rgba(255,255,255,0.16)" : "#DAD6E8"}
            strokeWidth={stroke}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={dark ? "#B5B1D8" : "#433D75"}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={`${(clamped / 100) * c} ${c}`}
            className="transition-all duration-500"
          />
        </svg>
        <div
          className={`absolute inset-0 flex items-center justify-center text-base font-bold tabular-nums ${
            dark ? "text-white" : "text-zinc-900"
          }`}
        >
          {Math.round(clamped)}%
        </div>
      </div>
      <div>
        <div className={`text-sm font-semibold ${dark ? "text-white" : "text-zinc-900"}`}>{label}</div>
        {sub && <div className={`text-xs ${dark ? "text-zinc-300" : "text-zinc-500"}`}>{sub}</div>}
      </div>
    </div>
  );
}

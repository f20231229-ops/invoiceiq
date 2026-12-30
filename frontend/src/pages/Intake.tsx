import { useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { SampleItem } from "../types";
import {
  fetchSamples,
  startSampleRun,
  uploadInvoiceFile,
  useDataMode,
  useDataQuery,
} from "../services/dataClient";
import {
  IconArrowRight,
  IconFileText,
  IconPlay,
  IconSearch,
  IconSpark,
  IconUpload,
} from "../components/Icons";
import {
  DecisionBadge,
  EmptyState,
  ErrorBanner,
  LoadingState,
  Tag,
} from "../components/UiPrimitives";

const FOLDER_META: { key: SampleItem["folder"]; title: string; subtitle: string }[] = [
  {
    key: "happy",
    title: "Straight-through matches",
    subtitle: "Clean supplier invoices expected to auto-approve with zero manual touch",
  },
  {
    key: "edge",
    title: "Core workflow edge cases",
    subtitle: "Split PO ledgers, scanned OCR inference, fuzzy duplicates, missing fields & prompt injection",
  },
  {
    key: "eval",
    title: "Compliance & defect scenarios",
    subtitle: "Blocked vendors, arithmetic mismatches, FX discrepancies & exact duplicates",
  },
];

const GUIDED_TOUR = [
  { step: "1", code: "HM1", name: "HM1_clean_resin_lot", label: "Clean approve" },
  { step: "2", code: "E1-B", name: "E1B_split_audit_phase2", label: "Split PO (fits)" },
  { step: "3", code: "E1-C", name: "E1C_split_audit_overrun", label: "Split PO (overrun)" },
  { step: "4", code: "E2", name: "E2_scanned_implied_po", label: "Scanned match" },
  { step: "5", code: "E4", name: "E4_missing_fields_email", label: "Draft email" },
  { step: "6", code: "E5", name: "E5_prompt_injection_iban", label: "Injection block" },
];

export default function Intake() {
  const nav = useNavigate();
  const { mode } = useDataMode();
  const { data: samples, error, loading, reload } = useDataQuery(fetchSamples);
  const [busy, setBusy] = useState<string | null>(null);
  const [actionErr, setActionErr] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [folderFilter, setFolderFilter] = useState<"" | SampleItem["folder"]>("");
  const [search, setSearch] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const launch = async (promise: Promise<{ run_id: string }>, id: string) => {
    setBusy(id);
    setActionErr(null);
    try {
      const res = await promise;
      nav(`/runs/${res.run_id}`);
    } catch (e) {
      setActionErr((e as Error).message);
      setBusy(null);
    }
  };

  const handleFile = (file: File) => {
    void launch(uploadInvoiceFile(file), "upload");
  };

  const visibleSamples = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (samples ?? []).filter((s) => {
      if (folderFilter && s.folder !== folderFilter) return false;
      if (q) {
        const hay = [s.title, s.blurb, s.vendor_name, s.category, s.scenario].filter(Boolean).join(" ").toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [samples, folderFilter, search]);

  return (
    <div className="space-y-6">
      {/* Split Upload + Guided Tour Row */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            const f = e.dataTransfer.files[0];
            if (f) handleFile(f);
          }}
          className={`xl:col-span-7 flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition ${
            dragActive
              ? "border-[#00978D] bg-[#E6F4F2]"
              : "border-[#C7C3E2] bg-white hover:border-[#00978D]"
          }`}
        >
          <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-lg border border-[#9FD4CE] bg-[#E6F4F2] text-[#007A72]">
            <IconUpload className="h-5 w-5" />
          </div>
          <h2 className="text-base font-semibold text-[#182022]">
            Drop an invoice PDF to run the 10-stage pipeline
          </h2>
          <p className="mt-1 max-w-md text-xs text-[#525B61]">
            {mode === "live"
              ? "Uploads are validated against server PDF limits and processed via your configured model."
              : "In Preview mode, dropped files simulate an instant stage-by-stage walkthrough (tip: try filenames containing 'scan', 'dup', 'miss', or 'fraud')."}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <button
              onClick={() => fileRef.current?.click()}
              disabled={busy !== null}
              className="hd-btn-primary inline-flex items-center gap-2 rounded-lg px-5 py-2 text-xs font-semibold"
            >
              <IconFileText className="h-4 w-4" />
              {busy === "upload" ? "Launching pipeline…" : "Choose PDF file"}
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/pdf"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleFile(f);
              }}
            />
          </div>
        </div>

        {/* Guided Demo Sequence */}
        <div className="hd-tint xl:col-span-5 rounded-xl p-5">
          <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-[#433D75]">
            <IconSpark className="h-3.5 w-3.5 text-[#00978D]" />
            Recommended Demo Sequence
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-[#525B61]">
            Walk stakeholders through every guardrail in 3 minutes. Run <b>E1-B</b> before <b>E1-C</b> to watch the
            live PO ledger flip from approval to exception review.
          </p>
          <div className="mt-4 grid grid-cols-2 gap-2">
            {GUIDED_TOUR.map((t) => (
              <button
                key={t.name}
                disabled={busy !== null || mode === "live"}
                onClick={() => void launch(startSampleRun(t.name), t.name)}
                className="hd-card group flex items-center gap-2 rounded-lg px-3 py-2 text-left text-xs transition hover:border-[#00978D] disabled:cursor-not-allowed disabled:opacity-50"
                title={mode === "live" ? "Select a live backend sample below" : `Launch ${t.name}`}
              >
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-[#ECEAF5] font-mono text-[10px] font-semibold text-[#433D75]">
                  {t.step}
                </span>
                <span className="min-w-0 flex-1 truncate">
                  <span className="block font-semibold text-[#182022]">{t.code}</span>
                  <span className="block truncate text-[10px] text-[#525B61]">{t.label}</span>
                </span>
                <IconArrowRight className="h-3.5 w-3.5 shrink-0 text-[#7D78B8] transition group-hover:translate-x-0.5 group-hover:text-[#007A72]" />
              </button>
            ))}
          </div>
        </div>
      </div>

      {actionErr && <ErrorBanner message={actionErr} />}

      {/* Filter Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="hd-card flex flex-wrap items-center gap-1 rounded-lg p-1">
          {(
            [
              { key: "", label: "All scenarios" },
              { key: "happy", label: "Clean matches" },
              { key: "edge", label: "Edge cases" },
              { key: "eval", label: "Defects & risks" },
            ] as const
          ).map((f) => (
            <button
              key={f.label}
              onClick={() => setFolderFilter(f.key)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                folderFilter === f.key
                  ? "bg-[#007A72] text-white"
                  : "text-[#525B61] hover:bg-[#ECEAF5] hover:text-[#182022]"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="relative">
          <IconSearch className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
          <input
            type="search"
            aria-label="Filter scenarios"
            placeholder="Filter by vendor, category, scenario…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-64 rounded-lg border border-stone-200 bg-white py-2 pl-8 pr-3 text-xs text-zinc-800 placeholder:text-zinc-400"
          />
        </div>
      </div>

      {loading && <LoadingState label="Loading scenario library" />}
      {error && <ErrorBanner message={error} onRetry={reload} />}

      {/* Scenario Groups */}
      {samples &&
        visibleSamples.length === 0 && (
          <EmptyState
            title="No scenarios match your filter"
            hint="Clear the search query or switch back to All scenarios."
          />
        )}

      {samples &&
        FOLDER_META.map((group) => {
          const items = visibleSamples.filter((s) => s.folder === group.key);
          if (items.length === 0) return null;
          return (
            <section key={group.key} className="space-y-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">{group.title}</h3>
                <p className="text-xs text-slate-500">{group.subtitle}</p>
              </div>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                {items.map((s) => (
                  <button
                    key={s.name}
                    onClick={() => void launch(startSampleRun(s.name), s.name)}
                    disabled={busy !== null}
                    className="hd-card group flex flex-col rounded-xl p-4 text-left transition hover:border-[#00978D] disabled:opacity-60"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-mono text-[11px] font-medium text-[#635E8C]">
                        {s.scenario}
                        {s.category ? ` · ${s.category}` : ""}
                      </span>
                      <DecisionBadge decision={s.expected_decision} size="sm" />
                    </div>
                    <div className="mt-2 font-semibold text-zinc-900">
                      {s.title}
                    </div>
                    <p className="mt-1 flex-1 text-xs leading-relaxed text-slate-500">{s.blurb}</p>

                    {(s.vendor_name || s.amount_label) && (
                      <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs">
                        <span className="truncate font-medium text-slate-700">{s.vendor_name ?? ""}</span>
                        {s.amount_label && (
                          <span className="shrink-0 font-mono font-semibold text-slate-900 tabular-nums">
                            {s.amount_label}
                          </span>
                        )}
                      </div>
                    )}

                    <div className="mt-3 flex flex-wrap items-center gap-1.5">
                      <Tag tone={s.scanned ? "amber" : "slate"}>
                        {s.scanned ? "Scanned OCR" : "Native PDF"}
                      </Tag>
                      {s.highlights?.slice(0, 2).map((h) => (
                        <Tag key={h}>{h}</Tag>
                      ))}
                      <span className="ml-auto inline-flex items-center gap-1 text-[11px] font-semibold text-[#007A72] opacity-80 transition group-hover:opacity-100">
                        {busy === s.name ? (
                          "Starting…"
                        ) : (
                          <>
                            <IconPlay className="h-3 w-3" /> Run
                          </>
                        )}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          );
        })}
    </div>
  );
}

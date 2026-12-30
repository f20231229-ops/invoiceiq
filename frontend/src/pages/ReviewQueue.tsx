import { useState } from "react";
import { Link } from "react-router-dom";
import type { RunSummary } from "../types";
import { REASON_LABELS } from "../demo/heliosData";
import { fetchReviewQueue, formatMoney, submitReview, useDataQuery } from "../services/dataClient";
import {
  IconArrowRight,
  IconCheck,
  IconClock,
  IconQuestion,
  IconX,
} from "../components/Icons";
import {
  ConfidencePill,
  DecisionBadge,
  EmptyState,
  ErrorBanner,
  LoadingState,
  Tag,
} from "../components/UiPrimitives";

const QUICK_NOTES = [
  "Approved per verified change order",
  "Confirmed duplicate resubmission — reject",
  "Requested revised PDF from supplier",
];

function ReviewItemCard({ item, onResolved }: { item: RunSummary; onResolved: () => void }) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const act = async (action: "approve" | "reject" | "request_info") => {
    if (note.trim().length < 3) {
      setErr("Add a brief audit note (at least 3 characters) before recording your decision.");
      return;
    }
    setBusy(action);
    setErr(null);
    try {
      await submitReview(item.id, action, note.trim());
      onResolved();
    } catch (e) {
      setErr((e as Error).message);
      setBusy(null);
    }
  };

  return (
    <article className="hd-card rounded-xl p-5 transition hover:border-[#B5B1D8]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <DecisionBadge decision={item.system_decision} size="sm" />
            <Link
              to={`/runs/${item.id}`}
              className="text-base font-semibold text-[#182022] hover:text-[#007A72] hover:underline"
            >
              {item.vendor_name ?? "Unknown supplier"}
            </Link>
            <span className="font-mono text-xs text-slate-500">
              {item.invoice_number ?? "No #"}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1">
              <IconClock className="h-3.5 w-3.5" />
              {item.created_at.slice(0, 10)}
            </span>
            {item.category && <span>· {item.category}</span>}
            {item.po_number && (
              <span className="font-mono text-slate-600">· {item.po_number}</span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-3">
          {item.total && (
            <span className="font-mono text-base font-bold text-slate-900 tabular-nums">
              {formatMoney(item.total, item.currency)}
            </span>
          )}
          <ConfidencePill value={item.confidence} />
          <Link
            to={`/runs/${item.id}`}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
          >
            Inspect <IconArrowRight className="h-3 w-3" />
          </Link>
        </div>
      </div>

      {item.rationale && (
        <p className="mt-3 rounded-xl bg-slate-50 p-3 text-xs leading-relaxed text-slate-700 ring-1 ring-slate-100">
          {item.rationale}
        </p>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        {item.reason_codes.map((c) => (
          <Tag key={c} tone="amber" mono>
            {c}
          </Tag>
        ))}
        {item.reason_codes.slice(0, 1).map((c) => (
          <span key={`lbl-${c}`} className="text-xs text-slate-500">
            {REASON_LABELS[c]}
          </span>
        ))}
        {item.next_action?.target && (
          <span className="ml-auto text-[11px] font-medium text-slate-500">
            Routed to <b className="text-slate-700">{item.next_action.target}</b>
          </span>
        )}
      </div>

      {/* Quick note suggestions */}
      <div className="mt-4 flex flex-wrap items-center gap-1.5">
        <span className="text-[11px] font-medium text-slate-400">Quick note:</span>
        {QUICK_NOTES.map((qn) => (
          <button
            key={qn}
            type="button"
            onClick={() => {
              setNote(qn);
              setErr(null);
            }}
            className="rounded-md border border-[#DAD6E8] bg-[#F6F5FA] px-2.5 py-0.5 text-[11px] text-[#433D75] transition hover:border-[#00978D] hover:bg-[#E6F4F2] hover:text-[#00665F]"
          >
            {qn}
          </button>
        ))}
      </div>

      <div className="mt-3 flex flex-col gap-2.5 sm:flex-row sm:items-stretch">
        <textarea
          aria-label="Reviewer audit note"
          rows={2}
          className="flex-1 rounded-lg border border-[#DAD6E8] bg-white p-2.5 text-xs text-[#182022] placeholder:text-[#7D78B8]"
          placeholder="Required audit note explaining your override or resolution…"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        <div className="flex flex-row gap-2 sm:flex-col sm:justify-between">
          <div className="flex gap-2">
            <button
              disabled={busy !== null}
              onClick={() => void act("approve")}
              className="hd-btn-primary inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold"
            >
              <IconCheck className="h-3.5 w-3.5" />
              {busy === "approve" ? "Saving…" : "Approve"}
            </button>
            <button
              disabled={busy !== null}
              onClick={() => void act("reject")}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#E3BCC3] bg-[#F9ECEF] px-3.5 py-2 text-xs font-semibold text-[#852B39] transition hover:bg-[#f2dce0] disabled:opacity-50"
            >
              <IconX className="h-3.5 w-3.5" />
              Reject
            </button>
          </div>
          <button
            disabled={busy !== null}
            onClick={() => void act("request_info")}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#C7C3E2] bg-[#ECEAF5] px-3.5 py-1.5 text-xs font-semibold text-[#433D75] transition hover:bg-[#e1def0] disabled:opacity-50"
          >
            <IconQuestion className="h-3.5 w-3.5" />
            Request info
          </button>
        </div>
      </div>

      {err && (
        <div className="mt-2.5 text-xs font-medium text-[#852B39]" role="alert">
          {err}
        </div>
      )}
    </article>
  );
}

export default function ReviewQueue() {
  const { data, error, loading, reload } = useDataQuery(fetchReviewQueue, [], 5000);

  if (loading && !data) return <LoadingState label="Loading exception queue" />;
  if (error && !data) return <ErrorBanner message={error} onRetry={reload} />;

  const items = data ?? [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white px-5 py-4 shadow-sm">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            {items.length} exception{items.length === 1 ? "" : "s"} awaiting human sign-off
          </h2>
          <p className="text-xs text-slate-500">
            Approving posts directly to the PO ledger. Every action and note is written to the immutable audit trail.
          </p>
        </div>
        <Link
          to="/intake"
          className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
        >
          Run another scenario
        </Link>
      </div>

      {items.length === 0 ? (
        <EmptyState
          title="Exception queue is clear"
          hint="All invoices are resolved. Launch edge cases like E1-C, E2, or E3 from Invoice Intake to populate the queue."
          action={
            <Link
              to="/intake"
              className="hd-btn-primary rounded-lg px-4 py-2 text-xs font-semibold"
            >
              Go to Invoice Intake
            </Link>
          }
        />
      ) : (
        <div className="space-y-4">
          {items.map((item) => (
            <ReviewItemCard key={item.id} item={item} onResolved={reload} />
          ))}
        </div>
      )}
    </div>
  );
}

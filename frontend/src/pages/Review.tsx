import { useState } from "react";
import { Link } from "react-router-dom";
import { Json, money, post, useApi } from "../api";
import { Card, Chip, ConfChip, DecisionBadge, Empty, ErrorBox, Spinner } from "../ui";

function ReviewCard({ r, done }: { r: Json; done: () => void }) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const act = async (action: string) => {
    if (note.trim().length < 3) {
      setErr("Please write a short note (at least 3 characters). Overrides are logged.");
      return;
    }
    setBusy(true);
    try {
      await post(`/api/runs/${r.id}/review`, { action, note: note.trim() });
      done();
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-2">
        <DecisionBadge decision={r.system_decision} />
        <Link to={`/runs/${r.id}`} className="font-medium text-blue-700 hover:underline">{r.vendor_name ?? "Unknown vendor"} · {r.invoice_number ?? "no number"}</Link>
        <span className="tabular-nums text-slate-600">{r.total ? money(r.total, r.currency) : ""}</span>
        <ConfChip c={r.confidence} />
        <span className="ml-auto text-xs text-slate-400">{r.file_name}</span>
      </div>
      <p className="mt-2 text-slate-800">{r.rationale}</p>
      <div className="mt-2 flex flex-wrap gap-1">{(r.reason_codes ?? []).map((c: string) => <Chip key={c} tone="amber">{c}</Chip>)}</div>
      {r.next_action?.target && <div className="mt-1 text-sm text-slate-500">Routed to {r.next_action.target}</div>}
      <div className="mt-3 flex flex-wrap items-start gap-2">
        <textarea
          aria-label="Reviewer note"
          className="min-h-[38px] flex-1 rounded border border-slate-300 p-2 text-sm"
          placeholder="Required note for the audit log (why this decision?)"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        <button disabled={busy} onClick={() => void act("approve")} className="rounded bg-green-600 px-3 py-2 text-sm font-medium text-white hover:bg-green-700 disabled:opacity-50">✓ Approve</button>
        <button disabled={busy} onClick={() => void act("reject")} className="rounded bg-red-600 px-3 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50">✕ Reject</button>
        <button disabled={busy} onClick={() => void act("request_info")} className="rounded bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">? Request info</button>
      </div>
      {err && <div className="mt-2 text-sm text-red-700" role="alert">{err}</div>}
    </Card>
  );
}

export default function Review() {
  const { data, error, loading, reload } = useApi<Json[]>("/api/review/queue", 5000);
  if (loading && !data) return <Spinner label="Loading the queue" />;
  if (error && !data) return <ErrorBox message={error} retry={reload} />;
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">Review queue</h1>
        <p className="text-slate-600">Invoices the process would not decide alone. The work is done: you see the reasoning and make the call. Approving updates the PO ledger. Every override is logged.</p>
      </div>
      {data && data.length === 0 ? <Empty title="Nothing waiting for review" hint="Process an edge case such as E1 invoice C or E3 and it appears here." /> : data?.map((r) => <ReviewCard key={r.id} r={r} done={reload} />)}
    </div>
  );
}

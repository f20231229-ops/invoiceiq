import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Json, api, post, useApi } from "../api";
import { Card, Chip, DecisionBadge, ErrorBox, Spinner } from "../ui";

const GROUPS: { key: string; title: string; hint: string }[] = [
  { key: "happy", title: "Clean invoices (H1 to H6)", hint: "Should be approved with no human touch" },
  { key: "edge", title: "Edge cases (E1 to E5)", hint: "Each one tests a different part of the process" },
  { key: "eval", title: "More test invoices", hint: "Defects: wrong totals, blocked vendor, stale date, and so on" },
];

export default function Process() {
  const nav = useNavigate();
  const { data: samples, error, loading, reload } = useApi<Json[]>("/api/samples");
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const go = async (p: Promise<Json>, id: string) => {
    setBusy(id);
    setErr(null);
    try {
      const r = await p;
      nav(`/runs/${r.run_id}`);
    } catch (e) {
      setErr((e as Error).message);
      setBusy(null);
    }
  };
  const upload = (f: File) => {
    const fd = new FormData();
    fd.append("file", f);
    return go(api("/api/runs", { method: "POST", body: fd }), "upload");
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">From PDF to a decision you can defend</h1>
        <p className="mt-1 max-w-3xl text-slate-600">
          Drop an invoice. InvoiceIQ reads it, finds the purchase order, checks the numbers against your rules and returns one of four decisions with the
          evidence. The model reads. Code decides. Anything uncertain goes to a person with the work already done.
        </p>
      </div>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          const f = e.dataTransfer.files[0];
          if (f) void upload(f);
        }}
        className={`flex flex-col items-center justify-center rounded-lg border-2 border-dashed p-8 text-center transition ${drag ? "border-blue-500 bg-blue-50" : "border-slate-300 bg-white"}`}
      >
        <div className="text-lg font-medium">Drop an invoice PDF here</div>
        <div className="text-sm text-slate-500">or</div>
        <button
          className="mt-2 rounded bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-50"
          onClick={() => fileRef.current?.click()}
          disabled={busy !== null}
        >
          {busy === "upload" ? "Uploading…" : "Choose a file"}
        </button>
        <input ref={fileRef} type="file" accept="application/pdf" className="hidden" onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])} />
        <div className="mt-2 text-xs text-slate-500">Max size and page count are set by the server. Documents outside the sample library need a live model (see the header badge).</div>
      </div>
      {err && <ErrorBox message={err} />}

      <h2 className="text-lg font-semibold">Sample library</h2>
      {loading && <Spinner label="Loading samples" />}
      {error && <ErrorBox message={error} retry={reload} />}
      {samples &&
        GROUPS.map((g) => (
          <div key={g.key}>
            <div className="mb-2 flex items-baseline gap-3">
              <h3 className="font-medium">{g.title}</h3>
              <span className="text-sm text-slate-500">{g.hint}</span>
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
              {samples
                .filter((s) => s.folder === g.key)
                .map((s) => (
                  <button
                    key={s.name}
                    onClick={() => void go(post(`/api/runs/sample/${s.name}`), s.name)}
                    disabled={busy !== null}
                    className="rounded-lg border border-slate-200 bg-white p-3 text-left shadow-sm transition hover:border-blue-400 hover:shadow disabled:opacity-60"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="font-medium">{s.title}</div>
                      {busy === s.name && <span className="text-xs text-slate-500">starting…</span>}
                    </div>
                    <div className="mt-1 text-sm text-slate-600">{s.blurb}</div>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <Chip tone={s.scanned ? "amber" : "slate"}>{s.scanned ? "scanned image" : "native PDF"}</Chip>
                      {s.pages > 1 && <Chip>{s.pages} pages</Chip>}
                      <span className="ml-auto flex items-center gap-1 text-xs text-slate-500">
                        expected <DecisionBadge decision={s.expected_decision} size="sm" />
                      </span>
                    </div>
                  </button>
                ))}
            </div>
          </div>
        ))}
      <Card title="Tip for the E1 demo">
        <p className="text-sm text-slate-600">Run <b>E1 invoice B</b> first, then <b>E1 invoice C</b>. The same vendor and PO get different outcomes because the PO ledger remembers what was already billed. Press <kbd className="rounded border px-1">Alt</kbd>+<kbd className="rounded border px-1">R</kbd> to reset the demo.</p>
      </Card>
    </div>
  );
}

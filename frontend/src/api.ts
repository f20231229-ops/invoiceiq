import { useCallback, useEffect, useState } from "react";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Json = Record<string, any>;

const PASS_KEY = "invoiceiq.passphrase";
export const getPass = (): string => sessionStorage.getItem(PASS_KEY) ?? "";
export const setPass = (v: string): void => (v ? sessionStorage.setItem(PASS_KEY, v) : sessionStorage.removeItem(PASS_KEY));

export async function api<T = Json>(path: string, init?: RequestInit): Promise<T> {
  const pass = getPass();
  const headers = new Headers(init?.headers);
  if (pass) headers.set("X-Access-Passphrase", pass);
  const r = await fetch(path, { ...init, headers });
  if (!r.ok) {
    let msg = `${r.status} ${r.statusText}`;
    try {
      const j = await r.json();
      msg = typeof j.detail === "string" ? j.detail : JSON.stringify(j.detail ?? j);
    } catch {
      /* keep status text */
    }
    throw new Error(msg);
  }
  return (await r.json()) as T;
}

export function post<T = Json>(path: string, body?: unknown): Promise<T> {
  return api<T>(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

export function put<T = Json>(path: string, body: unknown): Promise<T> {
  return api<T>(path, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
}

export function useApi<T = Json>(path: string | null, refreshMs = 0) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const load = useCallback(() => {
    if (!path) return;
    api<T>(path)
      .then((d) => {
        setData(d);
        setError(null);
      })
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
  }, [path]);
  useEffect(() => {
    setLoading(true);
    load();
    if (!refreshMs) return;
    const t = setInterval(load, refreshMs);
    return () => clearInterval(t);
  }, [load, refreshMs]);
  return { data, error, loading, reload: load };
}

export const STAGES = [
  { key: "ingest", label: "Ingest", what: "Hash the file, count pages, store the original" },
  { key: "triage", label: "Triage", what: "Native text or scan? Look for instruction-like text" },
  { key: "extract", label: "Extract", what: "Model reads the fields, with page evidence" },
  { key: "normalise", label: "Normalise and verify", what: "Clean formats, recompute totals, find missing fields" },
  { key: "vendor_check", label: "Vendor check", what: "Match the vendor master, check status and bank" },
  { key: "po_match", label: "PO match", what: "Find the purchase order and its remaining balance" },
  { key: "rules", label: "Rules engine", what: "Run every rule and record the numbers" },
  { key: "decide", label: "Decide", what: "Apply the policy table. Code decides, not the model" },
  { key: "explain", label: "Explain", what: "Write the rationale from the rule trace only" },
  { key: "persist", label: "Persist", what: "Save the decision, PO ledger and audit entry" },
] as const;

export const DECISIONS: Record<string, { label: string; icon: string; cls: string; ring: string }> = {
  APPROVED: { label: "Approved", icon: "✓", cls: "bg-green-100 text-green-900", ring: "border-green-500" },
  NEEDS_REVIEW: { label: "Needs review", icon: "!", cls: "bg-amber-100 text-amber-900", ring: "border-amber-500" },
  INFO_REQUESTED: { label: "Info requested", icon: "?", cls: "bg-blue-100 text-blue-900", ring: "border-blue-500" },
  REJECTED: { label: "Rejected", icon: "✕", cls: "bg-red-100 text-red-900", ring: "border-red-500" },
};

export function money(v: string | number | null | undefined, cur?: string | null): string {
  if (v === null || v === undefined || v === "") return "n/a";
  const n = Number(v);
  if (Number.isNaN(n)) return String(v);
  return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + (cur ? ` ${cur}` : "");
}

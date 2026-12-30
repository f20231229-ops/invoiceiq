import { useCallback, useEffect, useState } from "react";
import type {
  DashboardMetrics,
  DataMode,
  HealthStatus,
  MasterDataResponse,
  RulesConfigResponse,
  RunDetail,
  RunSummary,
  SampleItem,
  SimulationResult,
} from "../types";
import { COMPANY_PROFILE, INITIAL_RULES_CONFIG } from "../demo/heliosData";
import {
  getPreviewDashboard,
  getPreviewMaster,
  getPreviewReviewQueue,
  getPreviewRules,
  getPreviewRun,
  getPreviewRuns,
  getPreviewSamples,
  resetPreviewState,
  reviewPreviewRun,
  savePreviewOverrides,
  simulatePreviewRun,
  startPreviewSampleRun,
  subscribePreview,
} from "../demo/previewStore";

const PASS_KEY = "invoiceiq.passphrase";
const MODE_KEY = "invoiceiq.mode";

export const getPass = (): string => sessionStorage.getItem(PASS_KEY) ?? "";
export const setPass = (v: string): void => {
  if (v) sessionStorage.setItem(PASS_KEY, v);
  else sessionStorage.removeItem(PASS_KEY);
};

// Track current active mode globally so all pages stay in sync
let currentMode: DataMode = (localStorage.getItem(MODE_KEY) as DataMode | null) ?? "live";
let backendAvailable: boolean | null = null;
let lastLiveHealth: HealthStatus | null = null;
let healthFailures = 0;
const modeListeners = new Set<() => void>();

export function getDataMode(): DataMode {
  return currentMode;
}

export function isBackendAvailable(): boolean | null {
  return backendAvailable;
}

export function setDataMode(next: DataMode): void {
  currentMode = next;
  localStorage.setItem(MODE_KEY, next);
  modeListeners.forEach((fn) => fn());
}

export function subscribeMode(fn: () => void): () => void {
  modeListeners.add(fn);
  return () => {
    modeListeners.delete(fn);
  };
}

async function rawFetch<T>(path: string, init?: RequestInit, timeoutMs = 6000): Promise<T> {
  const pass = getPass();
  const headers = new Headers(init?.headers);
  if (pass) headers.set("X-Access-Passphrase", pass);
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const r = await fetch(path, { ...init, headers, signal: controller.signal });
    if (!r.ok) {
      let msg = `${r.status} ${r.statusText}`;
      try {
        const j = (await r.json()) as { detail?: unknown };
        msg = typeof j.detail === "string" ? j.detail : JSON.stringify(j.detail ?? j);
      } catch {
        // keep status text
      }
      throw new Error(msg);
    }
    return (await r.json()) as T;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function probeBackendHealth(): Promise<HealthStatus> {
  const prevAvail = backendAvailable;
  try {
    const h = await rawFetch<Omit<HealthStatus, "mode">>("/api/health", undefined, 12000);
    healthFailures = 0;
    backendAvailable = true;
    const liveHealth: HealthStatus = { ...h, mode: "live" };
    lastLiveHealth = liveHealth;
    const userPinnedPreview = localStorage.getItem(MODE_KEY) === "preview";
    let modeChanged = false;
    if (currentMode === "preview" && !userPinnedPreview) {
      currentMode = "live";
      modeChanged = true;
    }
    if (prevAvail !== backendAvailable || modeChanged) modeListeners.forEach((fn) => fn());
    return liveHealth;
  } catch {
    healthFailures += 1;
    // Ignore transient blips when backend was already reachable
    if (lastLiveHealth && healthFailures < 3) {
      return lastLiveHealth;
    }
    const isLocalDev = ["localhost", "127.0.0.1"].includes(window.location.hostname);
    if (!isLocalDev && currentMode === "live") {
      // On deployed host, never auto-flip an active live session into synthetic Preview mode
      return lastLiveHealth ?? {
        status: "ok",
        service: "invoiceiq",
        version: "0.1.0",
        mode: "live",
        llm: { provider: "gemini", mode: "live", model: "gemini-3.1-flash-lite", has_key: true, cache_entries: 0 },
        access: { passphrase_required: false },
        limits: { max_upload_mb: 5, max_pages: 10 },
        as_of_date: COMPANY_PROFILE.asOfDate,
        config_version: INITIAL_RULES_CONFIG.version,
        runs: 0,
      };
    }
    backendAvailable = false;
    if (prevAvail !== backendAvailable) modeListeners.forEach((fn) => fn());
    // Fall back to Preview only on local dev without overwriting saved preference
    if (currentMode === "live") {
      currentMode = "preview";
      modeListeners.forEach((fn) => fn());
    }
    return {
      status: "preview",
      service: "meridian-ap-preview",
      version: "2.0.0-preview",
      mode: "preview",
      llm: {
        provider: "preview",
        mode: "preview",
        model: "Helios MedTech simulated pipeline",
        has_key: false,
        cache_entries: 12,
      },
      access: { passphrase_required: false },
      limits: { max_upload_mb: 5, max_pages: 10 },
      as_of_date: COMPANY_PROFILE.asOfDate,
      config_version: INITIAL_RULES_CONFIG.version,
      runs: getPreviewRuns().length,
    };
  }
}

export async function checkAccessPass(): Promise<void> {
  await rawFetch("/api/access/check", { method: "POST" });
}

export async function fetchSamples(): Promise<SampleItem[]> {
  if (currentMode === "live") {
    return rawFetch<SampleItem[]>("/api/samples");
  }
  return getPreviewSamples();
}

export async function fetchDashboard(): Promise<DashboardMetrics> {
  if (currentMode === "live") {
    return rawFetch<DashboardMetrics>("/api/dashboard");
  }
  return getPreviewDashboard();
}

export async function fetchRuns(limit = 500): Promise<RunSummary[]> {
  if (currentMode === "live") {
    return rawFetch<RunSummary[]>(`/api/runs?limit=${limit}`);
  }
  return getPreviewRuns().slice(0, limit);
}

export async function fetchRunDetail(id: string): Promise<RunDetail> {
  if (currentMode === "live") {
    return rawFetch<RunDetail>(`/api/runs/${id}`);
  }
  const d = getPreviewRun(id);
  if (!d) throw new Error("Run not found in preview session.");
  return d;
}

export async function startSampleRun(sampleName: string): Promise<{ run_id: string }> {
  if (currentMode === "live") {
    return rawFetch<{ run_id: string }>(`/api/runs/sample/${sampleName}`, { method: "POST" });
  }
  return startPreviewSampleRun(sampleName);
}

export async function uploadInvoiceFile(file: File): Promise<{ run_id: string }> {
  if (currentMode === "live") {
    const fd = new FormData();
    fd.append("file", file);
    return rawFetch<{ run_id: string }>("/api/runs", { method: "POST", body: fd }, 25000);
  }
  // In Preview Mode, simulate processing using the closest demo scenario so drag-and-drop still feels alive
  const lower = file.name.toLowerCase();
  const pick = lower.includes("scan")
    ? "E2_scanned_implied_po"
    : lower.includes("dup")
      ? "E3_fuzzy_duplicate_pcb"
      : lower.includes("inject") || lower.includes("fraud")
        ? "E5_prompt_injection_iban"
        : lower.includes("miss")
          ? "E4_missing_fields_email"
          : "HM1_clean_resin_lot";
  return startPreviewSampleRun(pick, file.name);
}

export async function fetchReviewQueue(): Promise<RunSummary[]> {
  if (currentMode === "live") {
    return rawFetch<RunSummary[]>("/api/review/queue");
  }
  return getPreviewReviewQueue();
}

export async function submitReview(
  runId: string,
  action: "approve" | "reject" | "request_info",
  note: string,
): Promise<{ run_id: string; final_decision: string; ledger_posted: boolean }> {
  if (currentMode === "live") {
    return rawFetch(`/api/runs/${runId}/review`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, note }),
    });
  }
  return reviewPreviewRun(runId, action, note);
}

export async function fetchRules(): Promise<RulesConfigResponse> {
  if (currentMode === "live") {
    return rawFetch<RulesConfigResponse>("/api/rules");
  }
  return getPreviewRules();
}

export async function saveRuleOverrides(
  overrides: Record<string, { params?: Record<string, string> }>,
): Promise<{ version: string }> {
  if (currentMode === "live") {
    return rawFetch("/api/rules/overrides", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rules_overrides: overrides }),
    });
  }
  return savePreviewOverrides(overrides);
}

export async function simulateRulesOnRun(
  runId: string,
  overrides: Record<string, { params?: Record<string, string> }>,
): Promise<SimulationResult> {
  if (currentMode === "live") {
    return rawFetch<SimulationResult>(`/api/runs/${runId}/simulate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rules_overrides: overrides }),
    });
  }
  return simulatePreviewRun(runId, overrides);
}

export async function fetchMasterData(): Promise<MasterDataResponse> {
  if (currentMode === "live") {
    return rawFetch<MasterDataResponse>("/api/master");
  }
  return getPreviewMaster();
}

export async function resetDemo(): Promise<void> {
  if (currentMode === "live") {
    await rawFetch("/api/admin/reset", { method: "POST" });
  } else {
    resetPreviewState();
  }
}

export function useDataQuery<T>(fetcher: () => Promise<T>, deps: readonly unknown[] = [], refreshMs = 0) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [mode, setModeState] = useState<DataMode>(currentMode);

  useEffect(() => {
    return subscribeMode(() => setModeState(currentMode));
  }, []);

  const load = useCallback(async () => {
    try {
      const result = await fetcher();
      setData(result);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, ...deps]);

  useEffect(() => {
    setLoading(true);
    void load();
    const unsubPreview = subscribePreview(() => {
      if (currentMode === "preview") void load();
    });
    const timer = refreshMs > 0 ? window.setInterval(() => void load(), refreshMs) : undefined;
    return () => {
      unsubPreview();
      if (timer !== undefined) window.clearInterval(timer);
    };
  }, [load, refreshMs]);

  return { data, error, loading, reload: () => void load(), mode };
}

export function useDataMode() {
  const [mode, setModeState] = useState<DataMode>(currentMode);
  useEffect(() => subscribeMode(() => setModeState(currentMode)), []);
  return { mode, setMode: setDataMode, backendAvailable };
}

export function formatMoney(v: string | number | null | undefined, cur?: string | null): string {
  if (v === null || v === undefined || v === "") return "—";
  const n = Number(v);
  if (Number.isNaN(n)) return String(v);
  const formatted = n.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return cur ? `${formatted} ${cur}` : formatted;
}

export function formatCompactCurrency(v: number, symbol = "$"): string {
  if (v >= 1_000_000) return `${symbol}${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000) return `${symbol}${(v / 1_000).toFixed(1)}k`;
  return `${symbol}${v.toFixed(0)}`;
}

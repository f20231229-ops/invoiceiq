import { useCallback, useEffect, useState } from "react";
import { NavLink, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import type { HealthStatus } from "./types";
import { COMPANY_PROFILE } from "./demo/heliosData";
import {
  checkAccessPass,
  fetchReviewQueue,
  getPass,
  probeBackendHealth,
  resetDemo,
  setPass,
  useDataMode,
  useDataQuery,
} from "./services/dataClient";
import {
  IconBuilding,
  IconDashboard,
  IconInbox,
  IconLock,
  IconMenu,
  IconPlus,
  IconRefresh,
  IconSliders,
  IconUpload,
  IconX,
  MeridianLogo,
} from "./components/Icons";
import Overview from "./pages/Overview";
import Intake from "./pages/Intake";
import RunInspector from "./pages/RunInspector";
import ReviewQueue from "./pages/ReviewQueue";
import RulesStudio from "./pages/RulesStudio";
import MasterData from "./pages/MasterData";

const PAGE_TITLES: Record<string, { title: string; subtitle: string }> = {
  "/": { title: "Overview", subtitle: `${COMPANY_PROFILE.name} · Accounts Payable Command Center` },
  "/dashboard": { title: "Overview", subtitle: `${COMPANY_PROFILE.name} · Accounts Payable Command Center` },
  "/intake": { title: "Invoice Intake", subtitle: "Upload a PDF or launch a guided MedTech scenario" },
  "/process": { title: "Invoice Intake", subtitle: "Upload a PDF or launch a guided MedTech scenario" },
  "/review": { title: "Exception Queue", subtitle: "Human-in-the-loop decisions with full reasoning attached" },
  "/rules": { title: "Policy & Rules", subtitle: "Editable tolerances, what-if simulator & precedence logic" },
  "/master": { title: "Vendors & POs", subtitle: "Supplier compliance master & live purchase order ledger" },
};

function UnlockControl({ required, onChanged }: { required: boolean; onChanged: () => void }) {
  const [unlocked, setUnlocked] = useState(getPass() !== "");
  const [err, setErr] = useState<string | null>(null);
  if (!required) return null;

  const toggle = async () => {
    if (unlocked) {
      setPass("");
      setUnlocked(false);
      onChanged();
      return;
    }
    const v = window.prompt("Enter access passphrase to unlock live API edits & reset:");
    if (!v) return;
    setPass(v);
    try {
      await checkAccessPass();
      setUnlocked(true);
      setErr(null);
      onChanged();
    } catch (e) {
      setPass("");
      setErr((e as Error).message);
    }
  };

  return (
    <span className="inline-flex items-center gap-1.5">
      <button
        onClick={() => void toggle()}
        className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition ${
          unlocked
            ? "border-green-300 bg-green-50 text-green-800"
            : "border-stone-300 bg-white text-zinc-700 hover:bg-stone-50"
        }`}
      >
        <IconLock className="h-3.5 w-3.5" />
        {unlocked ? "Unlocked" : "Unlock live"}
      </button>
      {err && (
        <span className="text-xs text-red-700" role="alert">
          {err}
        </span>
      )}
    </span>
  );
}

export default function App() {
  const nav = useNavigate();
  const loc = useLocation();
  const { mode, setMode, backendAvailable } = useDataMode();
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const { data: queue } = useDataQuery(fetchReviewQueue, [], 4500);
  const pendingCount = queue?.length ?? 0;

  const refreshHealth = useCallback(async () => {
    const h = await probeBackendHealth();
    setHealth(h);
  }, []);

  useEffect(() => {
    void refreshHealth();
    const timer = window.setInterval(() => void refreshHealth(), 15000);
    return () => window.clearInterval(timer);
  }, [refreshHealth]);

  useEffect(() => {
    setMobileOpen(false);
  }, [loc.pathname]);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2800);
  };

  const handleReset = useCallback(async () => {
    if (!window.confirm("Reset demo data? This restores the initial PO ledger and sample runs.")) return;
    try {
      await resetDemo();
      nav("/");
      showToast("Demo data restored to initial state.");
    } catch (e) {
      showToast((e as Error).message);
    }
  }, [nav]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey && e.key.toLowerCase() === "r") {
        e.preventDefault();
        void handleReset();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [handleReset]);

  const isRunPage = loc.pathname.startsWith("/runs/");
  const pageMeta = isRunPage
    ? { title: "Run Inspector", subtitle: "Stage-by-stage audit, evidence overlays & decision rationale" }
    : PAGE_TITLES[loc.pathname] ?? { title: "Meridian AP", subtitle: COMPANY_PROFILE.name };

  const navItems = [
    { to: "/", label: "Overview", icon: IconDashboard, end: true },
    { to: "/intake", label: "Invoice Intake", icon: IconUpload },
    { to: "/review", label: "Exception Queue", icon: IconInbox, badge: pendingCount },
    { to: "/rules", label: "Policy & Rules", icon: IconSliders },
    { to: "/master", label: "Vendors & POs", icon: IconBuilding },
  ];

  const liveActive = mode === "live" && health?.mode === "live";

  const sidebarContent = (
    <div className="hd-sidebar flex h-full flex-col">
      {/* Brand header */}
      <div className="flex items-center justify-between px-4 py-5">
        <NavLink to="/" className="flex items-center gap-2.5">
          <MeridianLogo className="h-8 w-8 shrink-0" />
          <div className="leading-tight">
            <div className="text-[15px] font-bold tracking-tight text-[#182022]">
              Meridian <span className="font-semibold text-[#554E94]">AP</span>
            </div>
            <div className="text-[11px] font-medium text-[#525B61]">Helios MedTech Group</div>
          </div>
        </NavLink>
        <button
          onClick={() => setMobileOpen(false)}
          className="rounded-md p-1 text-[#525B61] hover:bg-white/70 hover:text-[#182022] lg:hidden"
          aria-label="Close navigation"
        >
          <IconX className="h-5 w-5" />
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-1 px-3 py-1" aria-label="Main navigation">
        <div className="px-2.5 pb-2 pt-1 text-[10px] font-semibold uppercase tracking-widest text-[#635E8C]">
          Workspace
        </div>
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `group relative flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition ${
                  isActive
                    ? "hd-nav-active"
                    : "border border-transparent text-[#3F4650] hover:bg-white/60 hover:text-[#182022]"
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <span className="hd-nav-active-bar absolute inset-y-1.5 left-0 w-[3px] rounded-full" />
                  )}
                  <Icon
                    className={`h-4 w-4 ${
                      isActive ? "text-[#433D75]" : "text-[#6B6791] group-hover:text-[#433D75]"
                    }`}
                  />
                  <span className="flex-1">{item.label}</span>
                  {item.badge !== undefined && item.badge > 0 && (
                    <span className="rounded-md border border-[#E5D292] bg-[#FAF4E1] px-1.5 py-0.5 text-[11px] font-semibold text-[#7A610C] tabular-nums">
                      {item.badge}
                    </span>
                  )}
                </>
              )}
            </NavLink>
          );
        })}
      </nav>

      {/* Data source & controls */}
      <div className="space-y-3 border-t border-[#DAD6E8] p-3.5">
        <div className="hd-card rounded-lg p-3">
          <div className="flex items-center justify-between text-[11px] font-semibold text-[#182022]">
            <span>Data source</span>
            <span className={`inline-flex items-center gap-1.5 ${liveActive ? "text-[#00665F]" : "text-[#433D75]"}`}>
              <span
                className={`h-1.5 w-1.5 rounded-full ${liveActive ? "bg-[#00978D]" : "bg-[#7D78B8]"}`}
              />
              {liveActive ? "Live API" : "Preview"}
            </span>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-1 rounded-md bg-[#ECEAF5] p-0.5 text-[11px] font-medium">
            <button
              onClick={() => {
                setMode("preview");
                showToast("Switched to Helios MedTech preview dataset.");
              }}
              className={`rounded py-1 transition ${
                mode === "preview"
                  ? "bg-white text-[#182022] shadow-sm"
                  : "text-[#525B61] hover:text-[#182022]"
              }`}
            >
              Preview
            </button>
            <button
              onClick={() => {
                if (backendAvailable) {
                  setMode("live");
                  showToast("Connected to live FastAPI backend.");
                } else {
                  showToast("Backend API not detected yet — stay in Preview mode for now.");
                }
              }}
              className={`rounded py-1 transition ${
                mode === "live"
                  ? "bg-[#433D75] text-white shadow-sm"
                  : backendAvailable
                    ? "text-[#3F4650] hover:text-[#182022]"
                    : "cursor-not-allowed text-[#7D78B8]/70"
              }`}
              title={backendAvailable ? "Switch to live FastAPI backend" : "Connect FastAPI backend on port 8000 to enable"}
            >
              Live API
            </button>
          </div>
          <p className="mt-2 text-[10px] leading-relaxed text-[#525B61]">
            {liveActive
              ? `Connected to ${health?.llm.model ?? "backend"} (as of ${health?.as_of_date ?? "—"}).`
              : "Synthetic Helios MedTech data. Connect FastAPI later when ready."}
          </p>
        </div>

        <button
          onClick={() => void handleReset()}
          className="hd-card flex w-full items-center justify-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium text-[#182022] transition hover:bg-[#EBE9F6]"
        >
          <IconRefresh className="h-3.5 w-3.5 text-[#554E94]" />
          Reset demo
          <kbd className="ml-auto rounded border border-[#DAD6E8] bg-[#F6F5FA] px-1.5 py-0.5 font-mono text-[10px] text-[#525B61]">
            Alt+R
          </kbd>
        </button>

        {/* Honest attribution notice */}
        <p className="px-0.5 text-[10px] leading-relaxed text-[#525B61]">
          Meridian AP demo UI · built on the <span className="font-semibold text-[#433D75]">InvoiceIQ</span> 10-stage pipeline. Palette: Wada #15 Hydrangea.
        </p>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#F6F5FA]">
      {/* Desktop persistent sidebar */}
      <aside className="hidden w-60 shrink-0 lg:fixed lg:inset-y-0 lg:flex lg:flex-col">
        {sidebarContent}
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-[#182022]/35 backdrop-blur-[1px]" onClick={() => setMobileOpen(false)} />
          <div className="relative w-60 max-w-[82vw]">{sidebarContent}</div>
        </div>
      )}

      {/* Main content area */}
      <div className="flex min-w-0 flex-1 flex-col lg:pl-60">
        {/* Top bar */}
        <header className="hd-topbar sticky top-0 z-30 backdrop-blur-md">
          <div className="mx-auto flex max-w-[1380px] items-center gap-3 px-4 py-3 sm:px-6 lg:px-8">
            <button
              onClick={() => setMobileOpen(true)}
              className="hd-card rounded-md p-1.5 text-[#525B61] hover:text-[#182022] lg:hidden"
              aria-label="Open menu"
            >
              <IconMenu className="h-5 w-5" />
            </button>

            <div className="min-w-0 flex-1">
              <h1 className="truncate text-[17px] font-semibold tracking-tight text-[#182022]">
                {pageMeta.title}
              </h1>
              <p className="hidden truncate text-xs text-[#525B61] sm:block">{pageMeta.subtitle}</p>
            </div>

            <div className="flex items-center gap-2 sm:gap-2.5">
              {health?.access.passphrase_required && mode === "live" && (
                <UnlockControl required onChanged={() => void refreshHealth()} />
              )}
              <span
                className={`hidden items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium md:inline-flex ${
                  liveActive
                    ? "border-[#9FD4CE] bg-[#E6F4F2] text-[#00665F]"
                    : "border-[#DAD6E8] bg-white text-[#433D75]"
                }`}
                title={liveActive ? `Config ${health?.config_version}` : "Interactive client-side simulation"}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${liveActive ? "bg-[#00978D]" : "bg-[#B5B1D8]"}`}
                />
                {liveActive ? "Backend connected" : `Preview · ${COMPANY_PROFILE.asOfDate}`}
              </span>

              <NavLink
                to="/intake"
                className="hd-btn-primary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold"
              >
                <IconPlus className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Process Invoice</span>
                <span className="sm:hidden">New</span>
              </NavLink>
            </div>
          </div>
        </header>

        {/* Main view */}
        <main className="mx-auto w-full max-w-[1380px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <Routes>
            <Route path="/" element={<Overview />} />
            <Route path="/dashboard" element={<Overview />} />
            <Route path="/intake" element={<Intake />} />
            <Route path="/process" element={<Intake />} />
            <Route path="/runs/:id" element={<RunInspector />} />
            <Route path="/review" element={<ReviewQueue />} />
            <Route path="/rules" element={<RulesStudio />} />
            <Route path="/master" element={<MasterData />} />
            <Route path="*" element={<Overview />} />
          </Routes>
        </main>
      </div>

      {/* Transient toast notification */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 rounded-lg bg-[#182022] px-4 py-2.5 text-xs font-medium text-white shadow-xl"
        >
          {toast}
        </div>
      )}
    </div>
  );
}

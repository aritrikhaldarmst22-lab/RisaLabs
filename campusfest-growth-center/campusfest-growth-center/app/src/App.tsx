import React, { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { CleanData } from "./lib/pipeline";
import type { Filters, Ops } from "./lib/types";
import { store, type StoreState } from "./lib/store";
import { mergedCampaigns, allOwners, SEGMENT_OF } from "./lib/engine";
import { Toasts, fmtDate } from "./components/ui";
import { Overview } from "./pages/Overview";
import { Campaigns } from "./pages/Campaigns";
import { Trends } from "./pages/Trends";
import { Tasks } from "./pages/Tasks";
import { Analyst, AnalystProvider, useAnalyst } from "./pages/Analyst";
import { DataPage } from "./pages/DataPage";
import { Plan } from "./pages/Plan";
import { Copilot } from "./components/Copilot";

export interface AppCtxT {
  data: CleanData; model: any; ops: Ops; storeState: StoreState; asOf: string; setAsOf: (d: string) => void;
  filters: Filters; setFilters: (f: Filters) => void; toast: (text: string, tone?: "good" | "bad") => void; go: (view: string) => void;
}
const AppCtx = createContext<AppCtxT>(null!);
export const useApp = () => useContext(AppCtx);

const VIEWS = [
  { id: "overview", label: "Command center" }, { id: "campaigns", label: "Campaigns" }, { id: "trends", label: "Funnel & trends" },
  { id: "tasks", label: "Tasks" }, { id: "analyst", label: "AI analyst" }, { id: "data", label: "Data & definitions" }, { id: "plan", label: "2027 Bengaluru plan" },
];

export default function App({ data, model }: { data: CleanData; model: any }) {
  const storeState = useSyncExternalStore(store.subscribe, store.getState);
  const ops = useMemo(() => store.ops(), [storeState.version]);
  const [asOf, setAsOfRaw] = useState<string>(() => { try { return sessionStorage.getItem("gc_asof") || data.historyEnd; } catch { return data.historyEnd; } });
  const setAsOf = useCallback((d: string) => { const v = d < data.historyStart ? data.historyStart : d > data.historyEnd ? data.historyEnd : d; setAsOfRaw(v); try { sessionStorage.setItem("gc_asof", v); } catch { /* ignore */ } }, [data]);
  const [filters, setFilters] = useState<Filters>({});
  const [view, setView] = useState<string>(() => (VIEWS.some((v) => `#${v.id}` === location.hash) ? location.hash.slice(1) : "overview"));
  const [toasts, setToasts] = useState<{ id: number; text: string; tone?: "good" | "bad" }[]>([]);
  const toast = useCallback((text: string, tone?: "good" | "bad") => { const id = Date.now() + Math.random(); setToasts((t) => [...t, { id, text, tone }]); setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200); }, []);
  const go = useCallback((v: string) => { setView(v); try { history.replaceState(null, "", `#${v}`); } catch { location.hash = v; } window.scrollTo({ top: 0 }); }, []);
  useEffect(() => { const h = () => { const v = location.hash.slice(1); if (VIEWS.some((x) => x.id === v)) setView(v); }; window.addEventListener("hashchange", h); return () => window.removeEventListener("hashchange", h); }, []);
  useEffect(() => { if (storeState.lastError) toast(storeState.lastError, "bad"); }, [storeState.lastError, toast]);
  const ctx: AppCtxT = { data, model, ops, storeState, asOf, setAsOf, filters, setFilters, toast, go };
  return (
    <AppCtx.Provider value={ctx}>
      <AnalystProvider>
        <div className="min-h-screen md:grid" style={{ gridTemplateColumns: "232px minmax(0,1fr)" }}>
          <Sidebar view={view} />
          <div className="min-w-0">
            <TopBar view={view} />
            <main className="p-3 md:p-5 pb-24 md:pb-24 max-w-[1400px] mx-auto">
              {view === "overview" && <Overview />}
              {view === "campaigns" && <Campaigns />}
              {view === "trends" && <Trends />}
              {view === "tasks" && <Tasks />}
              {view === "analyst" && <Analyst full />}
              {view === "data" && <DataPage />}
              {view === "plan" && <Plan />}
            </main>
          </div>
        </div>
        {view !== "analyst" && <AnalystDrawer />}
        <Copilot view={view} />
        <Toasts items={toasts} />
      </AnalystProvider>
    </AppCtx.Provider>
  );
}

function Sidebar({ view }: { view: string }) {
  const { go, storeState } = useApp();
  return (
    <aside className="md:sticky md:top-0 md:h-screen flex md:flex-col gap-1 p-3 overflow-x-auto" style={{ background: "var(--night)", color: "var(--night-ink)" }}>
      <div className="hidden md:block px-2 pt-1 pb-4">
        <div className="display text-[17px] leading-tight">CampusFest<br />Growth Center</div>
        <div className="text-[11px] mt-1" style={{ color: "var(--night-ink-2)" }}>Challenge A · Attendee growth</div>
      </div>
      {VIEWS.map((v) => (
        <a key={v.id} href={`#${v.id}`} onClick={(e) => { e.preventDefault(); go(v.id); }} aria-current={view === v.id ? "page" : undefined}
          className="block shrink-0 rounded-md px-3 py-2 text-[13.5px] whitespace-nowrap" style={{ background: view === v.id ? "var(--night-2)" : "transparent", color: view === v.id ? "#fff" : "var(--night-ink-2)", fontWeight: view === v.id ? 600 : 500 }}>
          {v.label}
        </a>
      ))}
      <div className="hidden md:block mt-auto px-2 text-[11px] leading-snug" style={{ color: "var(--night-ink-2)" }}>
        <div><span style={{ color: storeState.mode === "shared" ? "#53c556" : "#fbb315" }}>●</span> {storeState.mode === "shared" ? "Shared workspace" : storeState.mode === "sandbox" ? "Private sandbox" : "Connecting…"}</div>
        <div className="mt-2">Source: synthetic CampusFest 2025 attendee dataset. Built by Aritrik Haldar for the RISA Labs Growth APM assignment.</div>
      </div>
    </aside>
  );
}

const PRESETS = [
  { d: "2025-04-20", l: "Final (20 Apr)" }, { d: "2025-04-13", l: "Event end (13 Apr)" }, { d: "2025-04-12", l: "Event day 1" },
  { d: "2025-04-01", l: "T-11 days (1 Apr)" }, { d: "2025-03-15", l: "Revised plan (15 Mar)" }, { d: "2025-02-15", l: "Mid-Feb" },
];

function TopBar({ view }: { view: string }) {
  const { data, ops, asOf, setAsOf, filters, setFilters, storeState } = useApp();
  const { openDrawer } = useAnalyst();
  const [open, setOpen] = useState(false);
  const boxRef = React.useRef<HTMLDivElement>(null);
  const camps = mergedCampaigns(data, ops, asOf);
  const owners = allOwners(data, ops);
  const channels = [...new Set(camps.map((c) => c.channel))].sort();
  const segments = [...new Set([...Object.values(SEGMENT_OF), ...camps.map((c) => c.segment)])].sort();
  const set = (k: keyof Filters, v: any) => setFilters({ ...filters, [k]: v || undefined });
  const chips: { k: keyof Filters; label: string }[] = [];
  if (filters.campaign_ids?.length) chips.push({ k: "campaign_ids", label: camps.find((c) => c.campaign_id === filters.campaign_ids![0])?.name ?? filters.campaign_ids[0] });
  if (filters.channel) chips.push({ k: "channel", label: `Channel: ${filters.channel}` });
  if (filters.owner_id) chips.push({ k: "owner_id", label: `Owner: ${owners.find((o) => o.owner_id === filters.owner_id)?.owner_name ?? filters.owner_id}` });
  if (filters.status) chips.push({ k: "status", label: `Status: ${filters.status}` });
  if (filters.segment) chips.push({ k: "segment", label: `Segment: ${filters.segment}` });
  const usesSnapshot = view !== "plan", usesFilters = ["overview", "campaigns", "trends", "analyst"].includes(view);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("mousedown", away); window.addEventListener("keydown", esc);
    return () => { window.removeEventListener("mousedown", away); window.removeEventListener("keydown", esc); };
  }, [open]);
  return (
    <div className="sticky top-0 z-30 border-b hair" style={{ background: "color-mix(in srgb, var(--bg) 92%, transparent)", backdropFilter: "blur(6px)" }}>
      <div className="max-w-[1400px] mx-auto px-3 md:px-5 py-2 flex flex-wrap items-center gap-2">
        {usesSnapshot ? (
          <div className="flex items-center gap-1.5" title="Snapshot = end of day (IST). Every number, task and AI answer uses only records on or before this date.">
            <span className="text-[12px] font-semibold ink2">Data as of</span>
            <input type="date" className="inp num" style={{ height: 32 }} value={asOf} min={data.historyStart} max={data.historyEnd} onChange={(e) => e.target.value && setAsOf(e.target.value)} aria-label="Snapshot date" />
            <select className="sel" style={{ height: 32, fontSize: 13 }} value="" onChange={(e) => e.target.value && setAsOf(e.target.value)} aria-label="Snapshot presets">
              <option value="">Jump to…</option>
              {PRESETS.map((p) => <option key={p.d} value={p.d}>{p.l}</option>)}
            </select>
          </div>
        ) : <span className="text-[12.5px] muted">This page models CampusFest 2027; it does not use the 2025 snapshot or filters.</span>}
        {usesFilters && (
          <div className="relative" ref={boxRef}>
            <button className="btn btn-sm" aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen((o) => !o)}>Filters{chips.length ? ` (${chips.length})` : ""} ▾</button>
            {open && (
              <div role="dialog" aria-label="Filters" className="panel absolute left-0 top-[38px] z-40 p-3 shadow-xl grid gap-2.5" style={{ width: 340 }}>
                <label className="block"><span className="lbl">Campaign</span>
                  <select className="sel w-full" value={filters.campaign_ids?.[0] ?? ""} onChange={(e) => set("campaign_ids", e.target.value ? [e.target.value] : undefined)}>
                    <option value="">All campaigns</option>{camps.filter((c) => !c.archived).map((c) => <option key={c.campaign_id} value={c.campaign_id}>{c.name}</option>)}
                  </select></label>
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="block"><span className="lbl">Channel</span>
                    <select className="sel w-full" value={filters.channel ?? ""} onChange={(e) => set("channel", e.target.value)}><option value="">All</option>{channels.map((c) => <option key={c} value={c}>{c}</option>)}</select></label>
                  <label className="block"><span className="lbl">Owner</span>
                    <select className="sel w-full" value={filters.owner_id ?? ""} onChange={(e) => set("owner_id", e.target.value)}><option value="">All</option>{owners.map((o) => <option key={o.owner_id} value={o.owner_id}>{o.owner_name}</option>)}</select></label>
                  <label className="block"><span className="lbl">Status</span>
                    <select className="sel w-full" value={filters.status ?? ""} onChange={(e) => set("status", e.target.value)}><option value="">All</option>{["planned", "active", "paused", "completed", "archived"].map((x) => <option key={x} value={x}>{x}</option>)}</select></label>
                  <label className="block"><span className="lbl">Audience segment</span>
                    <select className="sel w-full" value={filters.segment ?? ""} onChange={(e) => set("segment", e.target.value)}><option value="">All</option>{segments.map((x) => <option key={x} value={x}>{x}</option>)}</select></label>
                </div>
                <div className="text-[11.5px] muted">Filtered views exclude walk-ins and event-level goals; goals become the sum of campaign targets.</div>
                <div className="flex justify-end gap-2"><button className="btn btn-sm" onClick={() => setFilters({})} disabled={!chips.length}>Clear all</button><button className="btn btn-sm btn-primary" onClick={() => setOpen(false)}>Done</button></div>
              </div>
            )}
          </div>
        )}
        {usesFilters && chips.map((c) => <span key={c.k} className="chip" style={{ height: 26 }}>{c.label}<button aria-label={`Remove filter ${c.label}`} className="ml-1 muted" onClick={() => set(c.k, undefined)}>✕</button></span>)}
        {usesFilters && chips.length > 0 && <button className="btn btn-sm" onClick={() => setFilters({})}>Clear filters</button>}
        <div className="ml-auto flex items-center gap-2">
          <ModeChip />
          <button className="btn btn-primary btn-sm" style={{ height: 32 }} onClick={() => openDrawer()} title="Ask the AI growth analyst about the data on screen">Ask AI analyst</button>
        </div>
      </div>
      {storeState.lastError && <div className="max-w-[1400px] mx-auto px-3 md:px-5 pb-2"><div className="panel px-3 py-1.5 text-[12.5px] sev-high" style={{ borderLeft: "4px solid var(--critical)" }}>{storeState.lastError}</div></div>}
    </div>
  );
}

/** Where saves go, in one compact chip (the full explanation is in its tooltip). */
function ModeChip() {
  const { storeState } = useApp();
  if (storeState.mode === "shared") return null;
  const sandbox = storeState.mode === "sandbox";
  return (
    <span className="flex items-center gap-1.5">
      <span className="chip" style={{ height: 26, borderColor: sandbox ? "var(--warn)" : "var(--line)" }} title={storeState.reason}>
        <span aria-hidden style={{ color: sandbox ? "#c98a00" : "var(--ink-3)" }}>●</span>{sandbox ? "Private sandbox: saved in this browser" : "Connecting…"}
      </span>
      {!storeState.localPersist && <span className="chip sev-high" style={{ height: 26 }} title="Browser storage is blocked: sandbox changes last until reload">not persisted</span>}
      {sandbox && storeState.sandboxChanges > 0 && <button className="btn btn-sm" style={{ height: 26, fontSize: 12 }} onClick={() => store.resetSandbox()}>Discard {storeState.sandboxChanges} change{storeState.sandboxChanges === 1 ? "" : "s"}</button>}
    </span>
  );
}

function AnalystDrawer() {
  const { drawerOpen, closeDrawer } = useAnalyst();
  if (!drawerOpen) return null;
  return (
    <div className="fixed inset-y-0 right-0 z-40 w-full max-w-[560px] shadow-2xl border-l hair flex flex-col" style={{ background: "var(--bg)" }} role="complementary" aria-label="AI analyst">
      <div className="flex items-center justify-between px-4 py-2.5 border-b hair" style={{ background: "var(--panel)" }}>
        <div className="display text-[15px]">AI growth analyst</div>
        <button className="btn btn-sm" onClick={closeDrawer} aria-label="Close analyst">✕</button>
      </div>
      <div className="flex-1 min-h-0"><Analyst /></div>
    </div>
  );
}

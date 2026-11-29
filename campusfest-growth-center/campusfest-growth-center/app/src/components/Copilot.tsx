// Proactive growth copilot: watches the live data and speaks first.
// - On load and whenever the snapshot changes: a briefing plus alerts computed by lib/proactive (no model call).
// - After every edit: a before/after note of what was recalculated (store change events).
// - Each alert offers: Ask AI why (hands the question to the AI analyst), Show me (opens the page),
//   Draft task (pre-filled card; saved only after the user confirms) and Dismiss.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../App";
import { useAnalyst, ProposalCard, nextTaskId } from "../pages/Analyst";
import { buildNudges, briefing, pulse, changeNudge, nudgeKey, type Nudge, type Pulse } from "../lib/proactive";
import { requestFocus, takeFocus, onFocus } from "../lib/focus";
import { store } from "../lib/store";
import type { Proposal } from "../ai/tools";
import type { TaskDoc } from "../lib/types";
import { fmtDate } from "./ui";

const LS = { dismissed: "gc_copilot_dismissed_v1", seen: "gc_copilot_seen_v1", quiet: "gc_copilot_quiet_v1" };
const readSet = (k: string) => { try { return new Set<string>(JSON.parse(localStorage.getItem(k) || "[]")); } catch { return new Set<string>(); } };
const writeSet = (k: string, s: Set<string>) => { try { localStorage.setItem(k, JSON.stringify([...s].slice(-400))); } catch { /* storage blocked: session only */ } };
const SEV_COLOR = { high: "var(--critical)", medium: "var(--warn)", low: "var(--ink-3)", info: "var(--c1)" } as const;
const SEV_LABEL = { high: "High priority", medium: "Worth a look", low: "Low priority", info: "FYI" } as const;
const TAG_CLASS: Record<string, string> = { Observed: "tag-obs", Calculated: "tag-calc", Inference: "tag-inf", Assumption: "tag-asm", "Missing data": "tag-miss" };
const VERDICT_STYLE = { scale: ["var(--good)", "SCALE"], change: ["var(--warn)", "CHANGE"], stop: ["var(--critical)", "STOP"] } as const;
const PAGE_LABEL: Record<string, string> = { overview: "Command center", campaigns: "Campaigns", trends: "Funnel & trends", tasks: "Tasks", data: "Data & definitions" };
const urgent = (n: Nudge) => n.severity === "high" || n.severity === "medium";

export function Spark({ size = 18 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden fill="currentColor"><path d="M12 2l1.9 5.6L19.5 9.5l-5.6 1.9L12 17l-1.9-5.6L4.5 9.5l5.6-1.9z" /><path d="M19 14l.9 2.6 2.6.9-2.6.9L19 21l-.9-2.6-2.6-.9 2.6-.9z" opacity=".75" /></svg>;
}

export function Copilot({ view }: { view: string }) {
  const { data, ops, asOf, toast, go } = useApp();
  const { askNow, drawerOpen } = useAnalyst();
  const [open, setOpen] = useState(false);
  const [quiet, setQuiet] = useState(() => { try { return localStorage.getItem(LS.quiet) === "1"; } catch { return false; } });
  const [dismissed, setDismissed] = useState(() => readSet(LS.dismissed));
  const [seen, setSeen] = useState(() => readSet(LS.seen));
  const [changes, setChanges] = useState<Nudge[]>([]);
  const [peek, setPeekRaw] = useState<{ n: Nudge; ctx: "greeting" | "page" | "change" } | null>(null);
  const setPeek = (n: Nudge | null, ctx: "greeting" | "page" | "change" = "page") => setPeekRaw(n ? { n, ctx } : null);
  const [drafts, setDrafts] = useState<Record<string, Proposal>>({});
  const [showAll, setShowAll] = useState(false);
  const [q, setQ] = useState("");
  const announced = useRef(new Set<string>()); // snapshot dates whose top alert has already popped up this session
  const holdAlertPeeks = useRef(0); // after an edit, its own impact note speaks first
  const quietRef = useRef(quiet); quietRef.current = quiet;
  const openRef = useRef(open); openRef.current = open;

  const nudges = useMemo(() => buildNudges(data, ops, asOf), [data, ops, asOf]);
  const brief = useMemo(() => briefing(data, ops, asOf, nudges), [data, ops, asOf, nudges]);
  const live = nudges.filter((n) => !dismissed.has(nudgeKey(n)));
  const unseen = live.filter((n) => urgent(n) && !seen.has(nudgeKey(n)));
  const unseenChanges = changes.filter((c) => !seen.has(c.id));
  const badge = unseen.length + unseenChanges.length;

  // before/after impact of every user edit
  const ctx = useRef({ data, asOf }); ctx.current = { data, asOf };
  const before = useRef<Pulse | null>(null);
  useEffect(() => store.onChange((e) => {
    const { data: d, asOf: a } = ctx.current;
    if (e.phase === "before") { before.current = pulse(d, store.ops(), a); return; }
    if (!before.current) return;
    const n = changeNudge(before.current, pulse(d, store.ops(), a), e.summary, e.entity);
    before.current = null;
    setChanges((c) => [n, ...c].slice(0, 6));
    holdAlertPeeks.current = Date.now() + 20000;
    if (!quietRef.current && !openRef.current) setPeek(n, "change");
  }), []);
  useEffect(() => { setChanges([]); }, [asOf]);
  // other parts of the app (e.g. the command center's "Needs attention") can open the panel
  useEffect(() => { if (takeFocus("copilot")) setOpen(true); return onFocus(() => { if (takeFocus("copilot")) { setPeek(null); setOpen(true); } }); }, []);

  // speak first, briefly: a one-line greeting on the command center (whose "Needs attention" already lists the alerts),
  // and on other pages only an unseen urgent alert about that page. Once per page per snapshot, never cycling.
  const pageTop = view === "overview" ? unseen[0] : unseen.find((n) => n.view === view);
  const announceKey = `${asOf}|${view}`;
  useEffect(() => {
    if (!pageTop || quiet || open || drawerOpen || announced.current.has(announceKey)) return;
    const t = setTimeout(() => { announced.current.add(announceKey); if (Date.now() > holdAlertPeeks.current) setPeek(pageTop, view === "overview" ? "greeting" : "page"); }, 1200);
    return () => clearTimeout(t);
  }, [announceKey, pageTop ? nudgeKey(pageTop) : "", quiet, open, drawerOpen]);
  useEffect(() => { if (!peek) return; const t = setTimeout(() => setPeekRaw(null), peek.ctx === "change" ? 14000 : 9000); return () => clearTimeout(t); }, [peek]);

  const markSeen = useCallback((list: Nudge[]) => {
    setSeen((s) => { const n = new Set(s); list.forEach((x) => n.add(x.kind === "change" ? x.id : nudgeKey(x))); writeSet(LS.seen, n); return n; });
  }, []);
  useEffect(() => { if (open) { markSeen([...live, ...changes]); setPeek(null); } }, [open, live.length, changes.length]);
  useEffect(() => { if (!open) return; const k = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false); window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [open]);

  const dismiss = (n: Nudge) => setDismissed((s) => { const x = new Set(s); x.add(nudgeKey(n)); writeSet(LS.dismissed, x); return x; });
  const restore = () => { setDismissed(new Set()); writeSet(LS.dismissed, new Set()); };
  const toggleQuiet = () => { const v = !quiet; setQuiet(v); try { localStorage.setItem(LS.quiet, v ? "1" : "0"); } catch { /* ignore */ } if (v) setPeek(null); };
  const ask = (n: Nudge) => { setOpen(false); setPeek(null); askNow(n.ask, n.tool); };
  const show = (n: Nudge) => {
    if (n.campaign_id && n.view === "campaigns") requestFocus("campaign", n.campaign_id);
    if (n.view === "tasks" && n.id === "overdue") requestFocus("tasks-tab", "overdue");
    setPeek(null); setOpen(false); go(n.view);
  };
  const goTasks = () => { setOpen(false); setPeek(null); go("tasks"); };
  const startDraft = (n: Nudge) => {
    if (!n.task) return;
    setDrafts((d) => ({ ...d, [n.id]: d[n.id]?.status === "pending" ? d[n.id] : { proposal_id: `C-${n.id}`, ...n.task!, status: "pending" } }));
  };
  const confirm = async (n: Nudge, p: Proposal, e: Proposal) => {
    const id = nextTaskId(ops.tasks), now = new Date().toISOString();
    const doc: TaskDoc = { task_id: id, title: e.title.trim(), description: e.description, campaign_id: e.campaign_id, owner_id: e.owner_id, priority: e.priority, status: "todo", due_date: e.due_date, created_date: asOf, next_action: e.next_action,
      notes: `Created from a copilot alert ("${n.title}"), confirmed by the user.`, source: "copilot", origin_ref: n.id, ai_rationale: e.rationale, history: [{ date: asOf, status: "todo", at: now }], created_at: now, updated_at: now };
    if (!doc.title) { toast("Task needs a title", "bad"); return; }
    await store.put("tasks", id, doc, `Task ${id} created from copilot alert (confirmed by user): ${doc.title}`);
    setDrafts((d) => ({ ...d, [n.id]: { ...e, status: "saved", saved_task_id: id } }));
    toast(`Saved ${id}: it is now in Tasks`, "good");
  };

  const onPage = view in PAGE_LABEL && view !== "overview" ? live.filter((n) => n.view === view) : [];
  const rest = live.filter((n) => !onPage.includes(n));
  const attention = rest.filter((n) => n.kind !== "win" && n.severity !== "info");
  const fyi = rest.filter((n) => !attention.includes(n));
  const shown = showAll ? attention : attention.slice(0, 5);

  if (drawerOpen) return null;
  return (
    <>
      {open && (
        <div role="dialog" aria-label="Growth copilot" className="panel fixed z-40 right-4 bottom-[76px] w-[410px] max-w-[calc(100vw-2rem)] shadow-2xl flex flex-col" style={{ maxHeight: "min(74vh, 760px)" }}>
          <header className="flex items-center gap-2 px-3 py-2.5 border-b hair">
            <span className="grid place-items-center rounded-full w-8 h-8" style={{ background: "var(--ink)", color: "var(--panel)" }}><Spark size={16} /></span>
            <div className="min-w-0">
              <div className="font-semibold text-[14px] leading-tight">Growth copilot</div>
              <div className="text-[11.5px] muted leading-tight">Watching the whole event, live</div>
            </div>
            <button className="btn btn-sm ml-auto" style={{ fontSize: 12 }} aria-pressed={!quiet} onClick={toggleQuiet} title="When on, the copilot pops up new alerts and the impact of each edit">{quiet ? "🔕 Pop-ups off" : "🔔 Pop-ups on"}</button>
            <button className="btn btn-sm" onClick={() => setOpen(false)} aria-label="Close copilot">✕</button>
          </header>
          <div className="flex-1 overflow-y-auto px-3 py-3 space-y-2.5" data-testid="copilot-feed">
            <Bubble>
              <div className="text-[11.5px] muted mb-0.5">Briefing · {fmtDate(asOf)} · {brief.phase.replace("_", "-")}</div>
              <div className="text-[13px]">{brief.text} <span className={`chip ${TAG_CLASS[brief.tag]}`} style={{ height: 19, fontSize: 11 }}>{brief.tag}</span></div>
            </Bubble>
            {changes.map((c) => <ChangeCard key={c.id} n={c} onAsk={() => ask(c)} />)}
            {onPage.length > 0 && <Section>On this page · {PAGE_LABEL[view]}</Section>}
            {onPage.map((n) => <NudgeCard key={n.id} n={n} draft={drafts[n.id]} onAsk={() => ask(n)} onShow={() => show(n)} onDraft={() => startDraft(n)} onDismiss={() => dismiss(n)} onConfirm={(p, e) => confirm(n, p, e)} onDiscard={() => setDrafts((d) => ({ ...d, [n.id]: { ...d[n.id], status: "discarded" } }))} goTasks={goTasks} />)}
            {attention.length > 0 && <Section>{onPage.length ? "Elsewhere" : "Needs attention"} · {attention.length}</Section>}
            {shown.map((n) => <NudgeCard key={n.id} n={n} draft={drafts[n.id]} onAsk={() => ask(n)} onShow={() => show(n)} onDraft={() => startDraft(n)} onDismiss={() => dismiss(n)} onConfirm={(p, e) => confirm(n, p, e)} onDiscard={() => setDrafts((d) => ({ ...d, [n.id]: { ...d[n.id], status: "discarded" } }))} goTasks={goTasks} />)}
            {attention.length > shown.length && <button className="btn btn-sm w-full justify-center" onClick={() => setShowAll(true)}>Show {attention.length - shown.length} more</button>}
            {fyi.length > 0 && <Section>Working well and FYI · {fyi.length}</Section>}
            {fyi.map((n) => <NudgeCard key={n.id} n={n} compact draft={drafts[n.id]} onAsk={() => ask(n)} onShow={() => show(n)} onDraft={() => startDraft(n)} onDismiss={() => dismiss(n)} onConfirm={(p, e) => confirm(n, p, e)} onDiscard={() => setDrafts((d) => ({ ...d, [n.id]: { ...d[n.id], status: "discarded" } }))} goTasks={goTasks} />)}
            {live.length === 0 && <div className="muted text-[13px]">Nothing needs attention at this snapshot.</div>}
            {dismissed.size > 0 && nudges.some((n) => dismissed.has(nudgeKey(n))) && <button className="text-[12px] underline muted" onClick={restore}>Restore {nudges.filter((n) => dismissed.has(nudgeKey(n))).length} dismissed alert(s)</button>}
            <div className="text-[11px] muted leading-snug pt-1">Alerts come from the same rules and numbers as the dashboard (Data & definitions → decision rules). The AI analyst explains them; tasks are saved only when you confirm.</div>
          </div>
          <form className="flex gap-2 p-2.5 border-t hair" onSubmit={(e) => { e.preventDefault(); if (!q.trim()) return; const x = q.trim(); setQ(""); setOpen(false); askNow(x); }}>
            <input className="inp flex-1" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ask the AI analyst anything…" aria-label="Ask the AI analyst" />
            <button className="btn btn-primary" disabled={!q.trim()}>Ask</button>
          </form>
        </div>
      )}
      {!open && peek && (
        <div role="status" aria-live="polite" className="panel fixed z-40 right-4 bottom-[72px] w-[320px] max-w-[calc(100vw-2rem)] shadow-xl px-3 py-2.5" style={{ borderLeft: `4px solid ${peek.ctx === "change" ? "var(--c1)" : SEV_COLOR[peek.n.severity]}` }} data-testid="copilot-peek">
          <div className="flex items-start gap-2">
            <span className="mt-0.5" style={{ color: "var(--ink)" }}><Spark size={15} /></span>
            <div className="flex-1 min-w-0">
              <div className="text-[11px] muted">{peek.ctx === "change" ? "Copilot recalculated" : peek.ctx === "greeting" ? `Copilot · ${unseen.length} alert${unseen.length === 1 ? "" : "s"} need${unseen.length === 1 ? "s" : ""} attention; top one:` : "Copilot noticed on this page"}</div>
              <div className="font-semibold text-[13px] leading-snug">{peek.ctx === "change" ? peek.n.title.replace(/^Recalculated after: /, "") : peek.n.title}</div>
              {peek.ctx !== "greeting" && <div className="text-[12px] ink2 mt-0.5" style={{ display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{peek.ctx === "change" && peek.n.lines?.length ? peek.n.lines.slice(0, 3).join(" · ") : peek.n.body}</div>}
            </div>
            <button className="text-[13px] muted" onClick={() => setPeekRaw(null)} aria-label="Hide notification">✕</button>
          </div>
          <div className="flex gap-1.5 mt-1.5 pl-6">
            <button className="btn btn-sm btn-primary" style={{ height: 28 }} onClick={() => setOpen(true)}>Open copilot</button>
            {peek.ctx !== "change" && <button className="btn btn-sm" style={{ height: 28 }} onClick={() => ask(peek.n)}>Ask AI why</button>}
          </div>
        </div>
      )}
      <button className="fixed z-40 right-4 bottom-4 h-12 pl-3.5 pr-4 rounded-full shadow-xl flex items-center gap-2" style={{ background: "var(--ink)", color: "var(--panel)" }}
        onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={`${open ? "Close" : "Open"} growth copilot${badge ? ` (${badge} new)` : ""}`} data-testid="copilot-launcher">
        <Spark /><span className="font-semibold text-[13.5px]">Copilot</span>
        {badge > 0 && <span className="grid place-items-center min-w-[20px] h-[20px] px-1 rounded-full text-[11.5px] font-bold" style={{ background: "var(--critical)", color: "#fff" }} data-testid="copilot-badge">{badge}</span>}
      </button>
    </>
  );
}

function Bubble({ children }: { children: React.ReactNode }) {
  return <div className="rounded-lg px-3 py-2" style={{ background: "var(--panel-2)" }}>{children}</div>;
}
function Section({ children }: { children: React.ReactNode }) {
  return <div className="text-[11px] font-semibold uppercase tracking-wide muted pt-1">{children}</div>;
}

function ChangeCard({ n, onAsk }: { n: Nudge; onAsk: () => void }) {
  return (
    <div className="rounded-lg border hair p-2.5" style={{ borderLeft: "3px solid var(--c1)" }} data-testid="copilot-change">
      <div className="text-[11px] muted">Just now · recalculated</div>
      <div className="font-semibold text-[13px] leading-snug">{n.title.replace(/^Recalculated after: /, "")}</div>
      {n.lines?.length ? <ul className="text-[12.5px] ink2 mt-1 space-y-0.5">{n.lines.map((l, i) => <li key={i} className="num">• {l}</li>)}</ul> : null}
      <div className="text-[12px] muted mt-1">{n.body}</div>
      <div className="flex gap-1.5 mt-1.5 items-center"><span className={`chip ${TAG_CLASS[n.tag]}`} style={{ height: 19, fontSize: 11 }}>{n.tag}</span><button className="btn btn-sm ml-auto" onClick={onAsk}>Ask AI what it means</button></div>
    </div>
  );
}

function NudgeCard({ n, compact, draft, onAsk, onShow, onDraft, onDismiss, onConfirm, onDiscard, goTasks }: { n: Nudge; compact?: boolean; draft?: Proposal; onAsk: () => void; onShow: () => void; onDraft: () => void; onDismiss: () => void; onConfirm: (p: Proposal, e: Proposal) => void; onDiscard: () => void; goTasks: () => void }) {
  const v = n.verdict ? VERDICT_STYLE[n.verdict] : null;
  return (
    <div className="rounded-lg border hair p-2.5" style={{ borderLeft: `3px solid ${n.kind === "win" ? "var(--good)" : SEV_COLOR[n.severity]}` }} data-testid="copilot-nudge">
      <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide" style={{ color: n.kind === "win" ? "var(--good-ink)" : n.severity === "high" ? "var(--critical-ink)" : "var(--ink-3)" }}>
        {n.kind === "win" ? "Working well" : n.kind === "opportunity" ? "Opportunity" : SEV_LABEL[n.severity]}
        {v && <span className="chip" style={{ height: 18, fontSize: 10.5, borderColor: v[0], color: "var(--ink)", background: `color-mix(in srgb, ${v[0]} 14%, transparent)` }}>{v[1]}</span>}
      </div>
      <div className="font-semibold text-[13.5px] leading-snug mt-0.5">{n.title}</div>
      {!compact && <div className="text-[12.5px] ink2 mt-0.5">{n.body}</div>}
      <div className="flex flex-wrap gap-1 mt-1.5 items-center">
        <span className={`chip ${TAG_CLASS[n.tag]}`} style={{ height: 19, fontSize: 11 }}>{n.tag}</span>
        {n.confidence && <span className="chip" style={{ height: 19, fontSize: 11 }}>confidence: {n.confidence}</span>}
      </div>
      {!!n.lines?.length && <ul className="text-[12px] ink2 mt-1.5 space-y-0.5" aria-label="Supporting findings">{n.lines.slice(0, compact ? 5 : 6).map((l, i) => <li key={i} className="num">• {l}</li>)}</ul>}
      {n.caveat && !compact && <div className="text-[11.5px] muted mt-1 leading-snug"><span className="font-semibold">Caveat:</span> {n.caveat}</div>}
      <div className="flex flex-wrap gap-1.5 mt-2 items-center">
        <button className="btn btn-sm" onClick={onAsk}>Ask AI why</button>
        <button className="btn btn-sm" onClick={onShow}>Show me</button>
        {n.task && (n.tracked_by ? draft?.status !== "saved" && <span className="chip">Tracked by {n.tracked_by}</span> : (!draft || draft.status === "discarded") && <button className="btn btn-sm" onClick={onDraft}>Draft task</button>)}
        <button className="btn btn-sm ml-auto" onClick={onDismiss} aria-label={`Dismiss: ${n.title}`} title="Dismiss">✕</button>
      </div>
      {draft && draft.status !== "discarded" && <ProposalCard p={draft} onConfirm={onConfirm} onDiscard={onDiscard} goTasks={goTasks} />}
    </div>
  );
}

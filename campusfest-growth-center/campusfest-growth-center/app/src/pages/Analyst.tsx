import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useApp } from "../App";
import { askAnalyst, getSample, type ChatMsg, type ToolTrace } from "../ai/agent";
import { buildTools, type Proposal } from "../ai/tools";
import { store } from "../lib/store";
import { allOwners, mergedCampaigns, phaseOf, addDays } from "../lib/engine";
import { followUps } from "../ai/followups";
import type { TaskDoc } from "../lib/types";
import { Markdown, fmtDate } from "../components/ui";

export interface PendingAsk { q: string; tool?: { name: string; args: Record<string, unknown> } }
interface AnalystCtxT { messages: ChatMsg[]; setMessages: React.Dispatch<React.SetStateAction<ChatMsg[]>>; proposals: Record<string, Proposal>; setProposals: React.Dispatch<React.SetStateAction<Record<string, Proposal>>>; drawerOpen: boolean; openDrawer: (q?: string) => void; closeDrawer: () => void; draft: string; setDraft: (s: string) => void; pending: PendingAsk | null; askNow: (q: string, tool?: PendingAsk["tool"]) => void; clearPending: () => void }
const Ctx = createContext<AnalystCtxT>(null!);
export const useAnalyst = () => useContext(Ctx);
export function AnalystProvider({ children }: { children: React.ReactNode }) {
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [proposals, setProposals] = useState<Record<string, Proposal>>({});
  const [drawerOpen, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState<PendingAsk | null>(null);
  const openDrawer = useCallback((q?: string) => { if (q) setDraft(q); setOpen(true); }, []);
  /** One click = one question: opens the analyst and sends it (or, without Claude, runs the tool it would start with). */
  const askNow = useCallback((q: string, tool?: PendingAsk["tool"]) => { setPending({ q, tool }); setOpen(true); }, []);
  const clearPending = useCallback(() => setPending(null), []);
  return <Ctx.Provider value={{ messages, setMessages, proposals, setProposals, drawerOpen, openDrawer, closeDrawer: () => setOpen(false), draft, setDraft, pending, askNow, clearPending }}>{children}</Ctx.Provider>;
}

export function nextTaskId(tasks: Record<string, TaskDoc>): string {
  const n = Object.keys(tasks).map((k) => parseInt(k.replace(/\D/g, ""), 10)).filter((x) => !isNaN(x));
  let id = `T-${String((n.length ? Math.max(...n) : 0) + 1).padStart(3, "0")}`;
  if (tasks[id]) id += `-${Math.random().toString(36).slice(2, 5)}`;
  return id;
}

function suggestions(phase: string): string[] {
  const common = ["How are we performing against the target?", "Where is the largest funnel drop-off, and which campaign drives it?", "Which campaign gives the lowest cost per attendee?", "Which campaign is underperforming despite high spend?", "What happens if I move ₹20,000 from Paid Social to College Partnerships?", "Which owner has the most overdue tasks?", "What changed compared with last week?", "What should we prioritise tomorrow?"];
  if (phase === "pre_event") return ["What is the likely final attendance at the current pace?", ...common.filter((q) => !q.includes("lowest cost per attendee"))];
  return common;
}

export function Analyst({ full }: { full?: boolean }) {
  const app = useApp();
  const { data, asOf, filters, ops, toast, go } = app;
  const { messages, setMessages, proposals, setProposals, draft, setDraft, pending, clearPending } = useAnalyst();
  const [consoleSeed, setConsoleSeed] = useState<PendingAsk | null>(null);
  const [sample, setSample] = useState<any | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [tier, setTier] = useState<"quick" | "default" | "complex">("default");
  const [disabledReason, setDisabledReason] = useState<string | null>(null);
  const ctlRef = useRef<AbortController | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const ctxRef = useRef({ data, ops, asOf, filters });
  ctxRef.current = { data, ops, asOf, filters };

  useEffect(() => { let live = true; getSample().then((s) => { if (live) setSample(s); }); return () => { live = false; }; }, []);
  useEffect(() => { endRef.current?.scrollIntoView({ block: "end" }); }, [messages]);

  const send = async (q: string) => {
    const question = q.trim(); if (!question || busy || !sample) return;
    const uid = `u${Date.now()}`, aid = `a${Date.now()}`;
    const history = messages;
    setMessages((m) => [...m, { id: uid, role: "user", content: question, asOf }, { id: aid, role: "assistant", content: "", pending: true, traces: [], asOf }]);
    setDraft(""); setBusy(true);
    const ctl = new AbortController(); ctlRef.current = ctl;
    const upd = (patch: Partial<ChatMsg>) => setMessages((m) => m.map((x) => (x.id === aid ? { ...x, ...patch } : x)));
    try {
      const res = await askAnalyst(sample, () => ctxRef.current, history, question, {
        tier, signal: ctl.signal, onText: (t) => upd({ content: t }), onTrace: (t) => upd({ traces: t }),
        onProposal: (p) => { setProposals((ps) => ({ ...ps, [p.proposal_id]: p })); setMessages((m) => m.map((x) => (x.id === aid ? { ...x, proposals: [...(x.proposals ?? []), p.proposal_id] } : x))); },
      });
      upd({ content: res.text, traces: res.traces, pending: false, mode: res.mode });
    } catch (e: any) {
      const code = e?.code ?? "error";
      const copy: Record<string, string> = { not_granted: "Claude access was not allowed for this page, so the analyst is off for this visit. Use the tool console below.", sampling_disabled: "Claude is not available for this account.", rate_limited: "Too many requests right now. Wait a moment and ask again.", session_expired: "Please sign in to Claude again.", cancelled: "Stopped.", refused: "Claude declined this request; try rephrasing.", empty_completion: "No answer came back; try a narrower question.", prompt_too_large: "The conversation is too long; clear it and ask again." };
      if (["not_granted", "sampling_disabled", "not_declared", "capability_disabled"].includes(code)) setDisabledReason(copy[code] ?? "The analyst is unavailable in this view.");
      upd({ pending: false, content: code === "refused" ? "" : e?.text ?? "", error: copy[code] ?? `The analyst could not answer (${code}). Try again.` });
    } finally { setBusy(false); ctlRef.current = null; }
  };

  // questions handed over by the copilot or "Ask AI why" buttons
  useEffect(() => {
    if (!pending || sample === undefined) return;
    if (sample && !disabledReason) { if (!busy) { const q = pending.q; clearPending(); void send(q); } }
    else { setConsoleSeed(pending); clearPending(); }
  }, [pending, sample, busy, disabledReason]);

  const confirm = async (p: Proposal, edited: Proposal) => {
    const id = nextTaskId(ops.tasks);
    const now = new Date().toISOString();
    const doc: TaskDoc = { task_id: id, title: edited.title.trim(), description: edited.description, campaign_id: edited.campaign_id, owner_id: edited.owner_id, priority: edited.priority, status: "todo", due_date: edited.due_date, created_date: asOf, next_action: edited.next_action, notes: `Created from AI analyst proposal ${p.proposal_id}.`, source: "ai", ai_rationale: edited.rationale, history: [{ date: asOf, status: "todo", at: now }], created_at: now, updated_at: now };
    if (!doc.title) { toast("Task needs a title", "bad"); return; }
    await store.put("tasks", id, doc, `Task ${id} created from AI proposal (confirmed by user): ${doc.title}`);
    setProposals((ps) => ({ ...ps, [p.proposal_id]: { ...edited, status: "saved", saved_task_id: id } }));
    toast(`Saved ${id} — it is now in Tasks`, "good");
  };

  const phase = phaseOf(data, asOf);
  return (
    <div className={`flex flex-col ${full ? "gap-3" : "h-full"}`}>
      {full && (
        <div>
          <h1 className="text-[24px]">AI growth analyst</h1>
          <p className="muted text-[13px] max-w-3xl">Answers come from tool calls into the same calculation engine as the dashboard, run at question time on the current snapshot ({fmtDate(asOf)}), filters, campaigns, targets and tasks. The model explains and recommends; it does not do the arithmetic. It can propose tasks, but only you can save them.</p>
        </div>
      )}
      <div className={`flex flex-col ${full ? "panel" : "flex-1 min-h-0"}`} style={full ? { minHeight: 560 } : undefined}>
        <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b hair text-[12px]">
          <span className="chip">{sample === undefined ? "Connecting to Claude…" : sample && !disabledReason ? "Claude connected" : "Claude unavailable"}</span>
          <label className="flex items-center gap-1">Depth
            <select className="sel" style={{ height: 28, fontSize: 12 }} value={tier} onChange={(e) => setTier(e.target.value as any)}>
              <option value="quick">Fast</option><option value="default">Standard</option><option value="complex">Deep</option>
            </select></label>
          <span className="muted">Snapshot {fmtDate(asOf)}{Object.values(filters).some((v) => (Array.isArray(v) ? v.length : !!v)) ? " · filters on" : ""}</span>
          {messages.length > 0 && <button className="btn btn-sm ml-auto" onClick={() => { setMessages([]); setProposals({}); }} disabled={busy}>Clear chat</button>}
        </div>
        <div className={`${full ? "" : "flex-1"} overflow-y-auto px-3 py-3 space-y-3`} style={full ? { maxHeight: "62vh", minHeight: 360 } : undefined}>
          {messages.length === 0 && (
            <div className="text-[13px]">
              <div className="muted mb-2">Try one of these. Answers state their scope and tag each claim as observed, calculated, inference, recommendation, assumption or missing data.</div>
              <div className="flex flex-wrap gap-1.5">{suggestions(phase).map((q) => <button key={q} className="chip" style={{ height: "auto", padding: "4px 10px", cursor: "pointer", textAlign: "left", whiteSpace: "normal" }} onClick={() => setDraft(q)}>{q}</button>)}</div>
            </div>
          )}
          {messages.map((m) => <Message key={m.id} m={m} proposals={proposals} onConfirm={confirm} onDiscard={(p) => setProposals((ps) => ({ ...ps, [p.proposal_id]: { ...p, status: "discarded" } }))} goTasks={() => go("tasks")} />)}
          {(() => {
            const last = messages[messages.length - 1];
            if (!last || last.role !== "assistant" || last.pending || last.error || busy || !sample || disabledReason) return null;
            return (
              <div className="flex flex-wrap gap-1.5 items-center" aria-label="Suggested follow-up questions">
                <span className="text-[12px] muted">Follow up:</span>
                {followUps(last, data, ops, asOf).map((q) => <button key={q} className="chip" style={{ height: "auto", padding: "4px 10px", cursor: "pointer", textAlign: "left", whiteSpace: "normal" }} onClick={() => void send(q)}>{q}</button>)}
              </div>
            );
          })()}
          <div ref={endRef} />
        </div>
        {sample === null || disabledReason ? (
          <ToolConsole key={consoleSeed?.q ?? "none"} seed={consoleSeed} reason={disabledReason ?? "This view cannot reach Claude (not signed in, or opened outside a Claude viewer). The analyst's tools still work: run them below to see exactly what the AI would read."} />
        ) : (
          <form className="flex gap-2 p-3 border-t hair" onSubmit={(e) => { e.preventDefault(); send(draft); }}>
            <textarea className="inp flex-1" rows={2} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Ask about performance, bottlenecks, budgets, forecasts or tasks…" aria-label="Question for the analyst"
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(draft); } }} disabled={sample === undefined} />
            {busy ? <button type="button" className="btn" onClick={() => ctlRef.current?.abort()}>Stop</button> : <button className="btn btn-primary" disabled={!draft.trim() || !sample}>Ask</button>}
          </form>
        )}
      </div>
    </div>
  );
}

function Message({ m, proposals, onConfirm, onDiscard, goTasks }: { m: ChatMsg; proposals: Record<string, Proposal>; onConfirm: (p: Proposal, e: Proposal) => void; onDiscard: (p: Proposal) => void; goTasks: () => void }) {
  if (m.role === "user") return <div className="flex justify-end"><div className="rounded-lg px-3 py-2 max-w-[85%] text-[13.5px]" style={{ background: "var(--ink)", color: "var(--panel)" }}>{m.content}</div></div>;
  return (
    <div className="panel px-3 py-2.5 text-[13.5px]">
      {m.pending && !m.content && <div className="muted">{m.traces?.length ? `Checking data: ${m.traces.map((t) => t.name).join(" → ")}…` : "Thinking…"}</div>}
      {m.content && <Markdown text={m.content} />}
      {m.error && <div className="text-[13px] mt-1" style={{ color: "var(--critical-ink)" }}>{m.error}</div>}
      {(m.proposals ?? []).map((id) => proposals[id] && <ProposalCard key={id} p={proposals[id]} onConfirm={onConfirm} onDiscard={onDiscard} goTasks={goTasks} />)}
      {!!m.traces?.length && (
        <details className="mt-2 text-[12px]">
          <summary className="cursor-pointer muted">Evidence: {m.traces.length} tool call(s) on snapshot {m.asOf}{m.mode ? ` · ${m.mode}` : ""}</summary>
          <div className="mt-1.5 space-y-1.5">{m.traces.map((t, i) => <Trace key={i} t={t} />)}</div>
        </details>
      )}
    </div>
  );
}
function Trace({ t }: { t: ToolTrace }) {
  return (
    <div className="rounded-md p-2" style={{ background: "var(--panel-2)" }}>
      <div><strong>{t.name}</strong> <span className="muted">{JSON.stringify(t.input)}</span>{t.ms !== undefined && <span className="muted"> · {t.ms} ms</span>}</div>
      {t.error ? <div style={{ color: "var(--critical-ink)" }}>Error: {t.error}</div> : t.output !== undefined && <pre className="scroll text-[11px] mt-1" style={{ maxHeight: 180 }}>{JSON.stringify(t.output, null, 1).slice(0, 4000)}</pre>}
    </div>
  );
}

export function ProposalCard({ p, onConfirm, onDiscard, goTasks }: { p: Proposal; onConfirm: (p: Proposal, e: Proposal) => void; onDiscard: (p: Proposal) => void; goTasks: () => void }) {
  const { data, ops, asOf } = useApp();
  const [e, setE] = useState<Proposal>(p);
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (p.status !== "pending") setE(p); }, [p]);
  const owners = allOwners(data, ops), camps = mergedCampaigns(data, ops, asOf).filter((c) => !c.archived);
  if (p.status === "saved") return <div className="mt-2 rounded-md px-3 py-2 text-[13px]" style={{ background: "color-mix(in srgb, var(--good) 12%, transparent)" }}>✓ Saved as <strong>{p.saved_task_id}</strong> “{p.title}”. <button className="underline" onClick={goTasks}>Open Tasks</button></div>;
  if (p.status === "discarded") return <div className="mt-2 muted text-[12px]">Proposal discarded; nothing was saved.</div>;
  const invalid = !e.title.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(e.due_date) || e.due_date < asOf;
  return (
    <div className="mt-2 rounded-lg border p-3" style={{ borderColor: "var(--ink)", borderStyle: "dashed" }}>
      <div className="text-[12px] font-semibold mb-2">Proposed task — not saved until you confirm</div>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="sm:col-span-2"><span className="lbl">Title</span><input className="inp w-full" value={e.title} onChange={(x) => setE({ ...e, title: x.target.value })} /></label>
        <label><span className="lbl">Owner</span><select className="sel w-full" value={e.owner_id ?? ""} onChange={(x) => setE({ ...e, owner_id: x.target.value || null })}><option value="">Unassigned</option>{owners.map((o) => <option key={o.owner_id} value={o.owner_id}>{o.owner_name} ({o.owner_id})</option>)}</select></label>
        <label><span className="lbl">Campaign</span><select className="sel w-full" value={e.campaign_id ?? ""} onChange={(x) => setE({ ...e, campaign_id: x.target.value || null })}><option value="">None</option>{camps.map((c) => <option key={c.campaign_id} value={c.campaign_id}>{c.name}</option>)}</select></label>
        <label><span className="lbl">Priority</span><select className="sel w-full" value={e.priority} onChange={(x) => setE({ ...e, priority: x.target.value as any })}>{["high", "medium", "low"].map((v) => <option key={v}>{v}</option>)}</select></label>
        <label><span className="lbl">Due date</span><input type="date" className="inp w-full" value={e.due_date} min={asOf} onChange={(x) => setE({ ...e, due_date: x.target.value })} /></label>
        <label className="sm:col-span-2"><span className="lbl">Next action</span><input className="inp w-full" value={e.next_action} onChange={(x) => setE({ ...e, next_action: x.target.value })} /></label>
        <label className="sm:col-span-2"><span className="lbl">Description</span><textarea className="inp w-full" rows={2} value={e.description} onChange={(x) => setE({ ...e, description: x.target.value })} /></label>
      </div>
      <div className="text-[12px] muted mt-2"><strong>Evidence:</strong> {e.rationale}</div>
      {e.due_date < asOf && <div className="text-[12px] mt-1" style={{ color: "var(--critical-ink)" }}>Due date is before the snapshot date ({asOf}).</div>}
      <div className="flex gap-2 mt-2.5">
        <button className="btn btn-primary btn-sm" disabled={invalid || saving} onClick={async () => { setSaving(true); await onConfirm(p, e); setSaving(false); }}>{saving ? "Saving…" : "Confirm & save task"}</button>
        <button className="btn btn-sm" onClick={() => onDiscard(p)}>Discard</button>
      </div>
    </div>
  );
}

function ToolConsole({ reason, seed }: { reason: string; seed?: PendingAsk | null }) {
  const { data, ops, asOf, filters } = useApp();
  const tools = buildTools(() => ({ data, ops, asOf, filters }), { onProposal: () => {} }).filter((t) => t.name !== "propose_task");
  const seedTool = seed?.tool && tools.some((t) => t.name === seed.tool!.name) ? seed.tool : null;
  const [name, setName] = useState(seedTool?.name ?? "diagnose");
  const [args, setArgs] = useState(seedTool ? JSON.stringify(seedTool.args) : "{}");
  const [out, setOut] = useState<string>("");
  const run = async (n = name, a = args) => { try { const t = tools.find((x) => x.name === n)!; const res = await (t.execute as any)(JSON.parse(a || "{}"), {}); setOut(JSON.stringify(res, null, 1)); } catch (e: any) { setOut(`Error: ${e?.message ?? e}`); } };
  useEffect(() => { if (seedTool) void run(seedTool.name, JSON.stringify(seedTool.args)); }, []);
  return (
    <div className="p-3 border-t hair text-[13px]">
      {seed && <div className="rounded-md px-3 py-2 mb-2" style={{ background: "var(--panel-2)" }}><span className="font-semibold">Question:</span> {seed.q}{seedTool && <div className="text-[12px] muted mt-0.5">Claude cannot answer here, so the tool the analyst would start with ({seedTool.name}) ran on the live data below.</div>}</div>}
      <div className="muted mb-2">{reason}</div>
      <div className="flex flex-wrap gap-2 items-end">
        <label><span className="lbl">Tool</span><select className="sel" value={name} onChange={(e) => { setName(e.target.value); setArgs(e.target.value === "simulate_budget_change" ? '{"campaign_id":"C04","delta_inr":20000}' : e.target.value === "query_records" ? '{"table":"checkins","filters":[{"field":"result","op":"eq","value":"denied"}]}' : e.target.value === "get_trend" ? '{"metric":"registrations","granularity":"week"}' : e.target.value === "lookup_entity" ? '{"query":"Harsh Kapoor"}' : "{}"); }}>{tools.map((t) => <option key={t.name}>{t.name}</option>)}</select></label>
        <label className="flex-1 min-w-[200px]"><span className="lbl">Input (JSON)</span><input className="inp w-full num" value={args} onChange={(e) => setArgs(e.target.value)} /></label>
        <button className="btn btn-primary" onClick={() => run()}>Run tool</button>
      </div>
      {out && <pre className="scroll text-[11px] mt-2 p-2 rounded-md" style={{ background: "var(--panel-2)", maxHeight: 320 }}>{out}</pre>}
    </div>
  );
}

import React, { useEffect, useMemo, useState } from "react";
import { takeFocus, onFocus } from "../lib/focus";
import { useApp } from "../App";
import { tasksAsOf, ownerWorkload, campaignsWithoutOwnerOrNextAction, allOwners, mergedCampaigns, addDays, type TaskView } from "../lib/engine";
import type { TaskDoc, Priority, TaskStatus } from "../lib/types";
import { store } from "../lib/store";
import { Panel, Modal, Field, StatusBadge, Empty, fmtDate } from "../components/ui";
import { nextTaskId } from "./Analyst";

const STATUS: TaskStatus[] = ["todo", "in_progress", "blocked", "done"];
const SLABEL: Record<TaskStatus, string> = { todo: "To do", in_progress: "In progress", blocked: "Blocked", done: "Done" };
const PTONE: Record<Priority, "bad" | "warn" | "neutral"> = { high: "bad", medium: "warn", low: "neutral" };

export function Tasks() {
  const { data, ops, asOf } = useApp();
  const [tab, setTab] = useState<"open" | "all" | "overdue" | "upcoming" | "high" | "blocked" | "done">(() => (takeFocus("tasks-tab") as any) ?? "open");
  useEffect(() => onFocus(() => { const t = takeFocus("tasks-tab"); if (t) setTab(t as any); }), []);
  const [owner, setOwner] = useState(""); const [camp, setCamp] = useState(""); const [q, setQ] = useState("");
  const [edit, setEdit] = useState<TaskDoc | null>(null); const [creating, setCreating] = useState(false); const [prefillCamp, setPrefillCamp] = useState<string | null>(null);
  const { visible, hidden_future } = useMemo(() => tasksAsOf(data, ops, asOf), [data, ops, asOf]);
  const work = useMemo(() => ownerWorkload(data, ops, asOf), [data, ops, asOf]);
  const gaps = useMemo(() => campaignsWithoutOwnerOrNextAction(data, ops, asOf), [data, ops, asOf]);
  const owners = allOwners(data, ops); const camps = mergedCampaigns(data, ops, asOf);
  const open = visible.filter((t) => t.status_as_of !== "done");
  const upcoming = open.filter((t) => !t.overdue && t.days_to_due <= 7);
  const overdue = visible.filter((t) => t.overdue), high = open.filter((t) => t.priority === "high"), blocked = open.filter((t) => t.status_as_of === "blocked"), done = visible.filter((t) => t.status_as_of === "done");
  let list: TaskView[] = tab === "open" ? open : tab === "overdue" ? overdue : tab === "upcoming" ? upcoming : tab === "high" ? high : tab === "blocked" ? blocked : tab === "done" ? done : visible;
  if (owner) list = list.filter((t) => (owner === "__none" ? !t.owner_id : t.owner_id === owner));
  if (camp) list = list.filter((t) => t.campaign_id === camp);
  if (q.trim()) list = list.filter((t) => `${t.task_id} ${t.title} ${t.description} ${t.next_action}`.toLowerCase().includes(q.toLowerCase()));
  list = [...list].sort((a, b) => Number(b.overdue) - Number(a.overdue) || (a.status_as_of === "done" ? 1 : 0) - (b.status_as_of === "done" ? 1 : 0) || (a.due_date < b.due_date ? -1 : 1));

  const quick = async (t: TaskView, patch: Partial<TaskDoc>, summary: string) => {
    const now = new Date().toISOString();
    const doc: TaskDoc = { ...stripView(t), ...patch, updated_at: now };
    if (patch.status && patch.status !== t.status_as_of) doc.history = [...(t.history ?? []), { date: asOf, status: patch.status, at: now }];
    await store.put("tasks", t.task_id, doc, summary);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div><h1 className="text-[24px]">Tasks & execution</h1><p className="muted text-[13px]">Overdue and upcoming are relative to the snapshot date ({fmtDate(asOf)}). {hidden_future ? `${hidden_future} task(s) created after this date are hidden.` : ""}</p></div>
        <button className="btn btn-primary" onClick={() => setCreating(true)}>New task</button>
      </div>
      <div className="panel px-4 py-3 space-y-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[12.5px] font-semibold ink2 mr-1">Workload</span>
          {work.map((w) => (
            <button key={w.owner_id} className="chip" style={{ height: 28, cursor: "pointer", ...(owner === w.owner_id ? { background: "var(--ink)", color: "var(--panel)", borderColor: "var(--ink)" } : {}) }}
              onClick={() => { setOwner(owner === w.owner_id ? "" : w.owner_id); setTab("open"); }} title={`${w.owner_name}: ${w.open_tasks} open, ${w.overdue_tasks} overdue, ${w.high_priority_open} high priority · ${w.campaigns.length} campaign(s). Click to filter.`}>
              {w.owner_name} <span className="num" style={{ fontWeight: 700 }}>{w.open_tasks}</span>{w.overdue_tasks > 0 && <span className="num" style={{ color: owner === w.owner_id ? undefined : "var(--critical-ink)", fontWeight: 700 }}>· {w.overdue_tasks} overdue</span>}
            </button>
          ))}
          {open.some((t) => !t.owner_id) && <button className="chip" style={{ height: 28, cursor: "pointer", color: "var(--critical-ink)" }} onClick={() => { setOwner("__none"); setTab("open"); }}>Unassigned <span className="num" style={{ fontWeight: 700 }}>{open.filter((t) => !t.owner_id).length}</span></button>}
        </div>
        {gaps.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
            <span className="sev-high font-semibold">No next action:</span>
            {gaps.map((g) => <span key={g.campaign_id} className="inline-flex items-center gap-1.5">{g.name}<span className="muted">({g.missing_owner ? "no owner" : ""}{g.missing_owner && g.missing_next_action ? ", " : ""}{g.missing_next_action ? "no open task" : ""})</span><button className="btn btn-sm" style={{ height: 26 }} onClick={() => { setPrefillCamp(g.campaign_id); setCreating(true); }}>Add task</button></span>)}
          </div>
        )}
      </div>
      <div>
        <Panel title="Task list" actions={
          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Task views">
            {([["open", "Open", open.length, false], ["overdue", "Overdue", overdue.length, true], ["upcoming", "Due in 7 days", upcoming.length, false], ["high", "High priority", high.length, false], ["blocked", "Blocked", blocked.length, true], ["done", "Done", done.length, false], ["all", "All", visible.length, false]] as const).map(([k, l, n, alarm]) => (
              <button key={k} role="tab" aria-selected={tab === k} className="btn btn-sm" style={tab === k ? { background: "var(--ink)", color: "var(--panel)" } : undefined} onClick={() => setTab(k)}>
                {l} <span className="num" style={{ fontWeight: 700, color: tab === k ? undefined : alarm && n > 0 ? "var(--critical-ink)" : "var(--ink-3)" }}>{n}</span>
              </button>
            ))}
          </div>}>
          <div className="flex flex-wrap gap-2 mb-2">
            <select className="sel" value={owner} onChange={(e) => setOwner(e.target.value)} aria-label="Filter by owner"><option value="">All owners</option><option value="__none">Unassigned</option>{owners.map((o) => <option key={o.owner_id} value={o.owner_id}>{o.owner_name}</option>)}</select>
            <select className="sel" value={camp} onChange={(e) => setCamp(e.target.value)} aria-label="Filter by campaign"><option value="">All campaigns</option>{camps.map((c) => <option key={c.campaign_id} value={c.campaign_id}>{c.name}</option>)}</select>
            <input className="inp flex-1 min-w-[160px]" placeholder="Search tasks" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search tasks" />
          </div>
          {list.length === 0 ? <Empty title="No tasks match">Change the filters or create a task.</Empty> : (
            <div className="scroll"><table className="tbl text-[13px]">
              <thead><tr><th>Task · next action</th><th>Owner</th><th>Priority</th><th>Status</th><th>Due</th><th></th></tr></thead>
              <tbody>{list.map((t) => (
                <tr key={t.task_id}>
                  <td style={{ minWidth: 260 }}><button className="text-left font-medium hover:underline" onClick={() => setEdit(stripView(t))}>{t.title}</button><div className="text-[11.5px] muted">{t.task_id} · {t.campaign_name ?? "no campaign"} · created {fmtDate(t.created_date)}{t.source === "ai" ? " · from AI" : t.source === "copilot" ? " · from copilot" : ""}</div>{t.next_action && <div className="text-[12px] ink2 mt-0.5"><span className="muted">Next:</span> {t.next_action}</div>}</td>
                  <td><select className="sel" style={{ height: 30, fontSize: 12.5 }} value={t.owner_id ?? ""} aria-label="Reassign owner" onChange={(e) => quick(t, { owner_id: e.target.value || null }, `Task ${t.task_id} reassigned to ${e.target.value || "nobody"}`)}><option value="">Unassigned</option>{owners.map((o) => <option key={o.owner_id} value={o.owner_id}>{o.owner_name}</option>)}</select></td>
                  <td><select className="sel" style={{ height: 30, fontSize: 12.5 }} value={t.priority} aria-label="Priority" onChange={(e) => quick(t, { priority: e.target.value as Priority }, `Task ${t.task_id} priority → ${e.target.value}`)}>{["high", "medium", "low"].map((p) => <option key={p}>{p}</option>)}</select></td>
                  <td><select className="sel" style={{ height: 30, fontSize: 12.5 }} value={t.status_as_of} aria-label="Status" onChange={(e) => quick(t, { status: e.target.value as TaskStatus }, `Task ${t.task_id} status → ${e.target.value}`)}>{STATUS.map((s) => <option key={s} value={s}>{SLABEL[s]}</option>)}</select></td>
                  <td className="whitespace-nowrap">{fmtDate(t.due_date)}{t.overdue && <div><StatusBadge tone="bad">overdue {-t.days_to_due}d</StatusBadge></div>}</td>
                  <td>{t.status_as_of !== "done" && <button className="btn btn-sm" onClick={() => quick(t, { status: "done" }, `Task ${t.task_id} marked complete`)}>Complete</button>}</td>
                </tr>))}</tbody>
            </table></div>
          )}
        </Panel>
      </div>
      {(creating || edit) && <TaskModal open existing={edit} prefill={creating ? { campaign_id: prefillCamp } : undefined} onClose={() => { setCreating(false); setEdit(null); setPrefillCamp(null); }} />}
    </div>
  );
}
function stripView(t: TaskView): TaskDoc { const { status_as_of, overdue, days_to_due, owner_name, campaign_name, ...rest } = t as any; return { ...rest, status: status_as_of ?? rest.status }; }

export function TaskModal({ open, onClose, existing, prefill }: { open: boolean; onClose: () => void; existing?: TaskDoc | null; prefill?: Partial<TaskDoc> }) {
  const { data, ops, asOf, toast } = useApp();
  const owners = allOwners(data, ops); const camps = mergedCampaigns(data, ops, asOf).filter((c) => !c.archived || c.campaign_id === existing?.campaign_id);
  const [f, setF] = useState<TaskDoc>(() => existing ?? { task_id: "", title: "", description: "", campaign_id: null, owner_id: null, priority: "medium", status: "todo", due_date: addDays(asOf, 3), created_date: asOf, next_action: "", notes: "", source: "manual", history: [], created_at: "", updated_at: "", ...prefill } as TaskDoc);
  const [err, setErr] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false); const [confirmDel, setConfirmDel] = useState(false);
  const set = (k: keyof TaskDoc, v: any) => setF({ ...f, [k]: v });
  const validate = () => {
    const e: Record<string, string> = {};
    if (f.title.trim().length < 3) e.title = "Give the task a title (at least 3 characters)";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f.due_date)) e.due_date = "Pick a due date";
    else if (f.due_date < f.created_date) e.due_date = `Due date is before the created date (${f.created_date})`;
    if (f.status !== "done" && !f.next_action.trim()) e.next_action = "Add the concrete next action";
    setErr(e); return !Object.keys(e).length;
  };
  const save = async () => {
    if (!validate()) return;
    setSaving(true);
    const now = new Date().toISOString();
    const id = existing?.task_id ?? nextTaskId(ops.tasks);
    const statusChanged = !existing || existing.status !== f.status;
    const doc: TaskDoc = { ...f, task_id: id, title: f.title.trim(), created_at: existing?.created_at ?? now, updated_at: now, history: statusChanged ? [...(existing?.history ?? []), { date: existing ? asOf : f.created_date, status: f.status, at: now }] : f.history };
    await store.put("tasks", id, doc, existing ? `Task ${id} edited` : `Task ${id} created: ${doc.title}`);
    toast(existing ? `Updated ${id}` : `Created ${id}`, "good"); setSaving(false); onClose();
  };
  return (
    <Modal open={open} onClose={onClose} title={existing ? `Edit ${existing.task_id}` : "New task"} wide>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2"><Field label="Task name" error={err.title}><input className="inp w-full" value={f.title} onChange={(e) => set("title", e.target.value)} /></Field></div>
        <div className="sm:col-span-2"><Field label="Description"><textarea className="inp w-full" rows={3} value={f.description} onChange={(e) => set("description", e.target.value)} /></Field></div>
        <Field label="Linked campaign"><select className="sel w-full" value={f.campaign_id ?? ""} onChange={(e) => set("campaign_id", e.target.value || null)}><option value="">None</option>{camps.map((c) => <option key={c.campaign_id} value={c.campaign_id}>{c.name} ({c.campaign_id})</option>)}</select></Field>
        <Field label="Owner" hint={!f.owner_id ? "Unassigned tasks are flagged in workload views" : undefined}><select className="sel w-full" value={f.owner_id ?? ""} onChange={(e) => set("owner_id", e.target.value || null)}><option value="">Unassigned</option>{owners.map((o) => <option key={o.owner_id} value={o.owner_id}>{o.owner_name} ({o.owner_id})</option>)}</select></Field>
        <Field label="Priority"><select className="sel w-full" value={f.priority} onChange={(e) => set("priority", e.target.value)}>{["high", "medium", "low"].map((p) => <option key={p}>{p}</option>)}</select></Field>
        <Field label="Status"><select className="sel w-full" value={f.status} onChange={(e) => set("status", e.target.value)}>{STATUS.map((s) => <option key={s} value={s}>{SLABEL[s]}</option>)}</select></Field>
        <Field label="Created date (snapshot timeline)"><input type="date" className="inp w-full" value={f.created_date} max={asOf} disabled={!!existing} onChange={(e) => set("created_date", e.target.value)} /></Field>
        <Field label="Due date" error={err.due_date}><input type="date" className="inp w-full" value={f.due_date} onChange={(e) => set("due_date", e.target.value)} /></Field>
        <div className="sm:col-span-2"><Field label="Next action" error={err.next_action}><input className="inp w-full" value={f.next_action} onChange={(e) => set("next_action", e.target.value)} /></Field></div>
        <div className="sm:col-span-2"><Field label="Notes"><textarea className="inp w-full" rows={2} value={f.notes} onChange={(e) => set("notes", e.target.value)} /></Field></div>
        {f.ai_rationale && <div className="sm:col-span-2 text-[12px] muted">AI evidence at creation: {f.ai_rationale}</div>}
        {existing?.history?.length ? <div className="sm:col-span-2 text-[12px] muted">History: {existing.history.map((h) => `${h.date} ${SLABEL[h.status]}`).join(" → ")}</div> : null}
      </div>
      <div className="flex flex-wrap gap-2 mt-4">
        <button className="btn btn-primary" onClick={save} disabled={saving}>{saving ? "Saving…" : existing ? "Save changes" : "Create task"}</button>
        <button className="btn" onClick={onClose}>Cancel</button>
        {existing && (confirmDel ? <span className="flex items-center gap-2 ml-auto text-[13px]">Delete this task? <button className="btn btn-sm btn-danger" onClick={async () => { await store.remove("tasks", existing.task_id, `Task ${existing.task_id} deleted`); toast(`Deleted ${existing.task_id}`); onClose(); }}>Delete</button><button className="btn btn-sm" onClick={() => setConfirmDel(false)}>Keep</button></span> : <button className="btn btn-danger ml-auto" onClick={() => setConfirmDel(true)}>Delete…</button>)}
      </div>
    </Modal>
  );
}

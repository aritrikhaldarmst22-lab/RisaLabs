import React, { useEffect, useMemo, useState } from "react";
import { takeFocus, onFocus } from "../lib/focus";
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip } from "recharts";
import { useApp } from "../App";
import { campaignPerformance, mergedCampaigns, allOwners, phaseOf, entriesFor, dailySeries, SEGMENT_OF, type CampaignPerf } from "../lib/engine";
import type { CampaignDoc, PerfEntryDoc, CampaignStatus } from "../lib/types";
import { store } from "../lib/store";
import { Panel, Modal, Field, StatusBadge, Empty, fmtInt, fmtInr, fmtPct, fmtDate, fmtDateShort, campaignColor } from "../components/ui";
import { useAnalyst } from "./Analyst";

const CHANNELS = ["ambassadors", "paid_social", "creators", "college_partners", "referrals", "organic", "community", "events", "email", "other"];

const FIELD_LABEL: Record<string, string> = { name: "name", channel: "channel", owner_id: "owner", budget_inr: "budget", target_registrations: "registration target", target_attendees: "attendee target", planned_start: "start", planned_end: "end" };
const fieldVal = (k: string, v: unknown) => (v === null || v === undefined || v === "" ? "—" : k === "budget_inr" ? `₹${Number(v).toLocaleString("en-IN")}` : String(v));

export function Campaigns() {
  const { data, ops, asOf, filters } = useApp();
  const [showArchived, setShowArchived] = useState(false);
  const [sort, setSort] = useState<{ k: string; dir: 1 | -1 }>({ k: "spend", dir: -1 });
  const [editing, setEditing] = useState<CampaignPerf | "new" | null>(null);
  const [detail, setDetail] = useState<string | null>(() => takeFocus("campaign"));
  useEffect(() => onFocus(() => { const id = takeFocus("campaign"); if (id) setDetail(id); }), []);
  const perf = useMemo(() => campaignPerformance(data, ops, asOf, { ...filters, include_archived: showArchived }), [data, ops, asOf, filters, showArchived]);
  const phase = phaseOf(data, asOf);
  const post = phase === "post_event";
  const allIds = mergedCampaigns(data, ops, asOf).map((c) => c.campaign_id);
  const val = (c: CampaignPerf): number | string => ({ name: c.name, spend: c.counts.spend, regs: c.counts.registrations, out: post ? c.counts.attendees_registered : c.counts.confirmed, conv: (post ? c.rates.reg_to_att : c.rates.id_to_reg) ?? -1, eff: (post ? c.cpa : c.cpl) ?? 1e9, trend: c.trend.regs_last7 - c.trend.regs_prev7 } as any)[sort.k];
  const rows = [...perf].sort((a, b) => { const x = val(a), y = val(b); return (x < y ? -1 : x > y ? 1 : 0) * sort.dir; });
  const th = (k: string, label: string, right = true) => <th className={right ? "r" : ""}><button className="font-semibold" onClick={() => setSort({ k, dir: sort.k === k ? (sort.dir === 1 ? -1 : 1) : -1 })}>{label}{sort.k === k ? (sort.dir === 1 ? " ↑" : " ↓") : ""}</button></th>;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div><h1 className="text-[24px]">Campaigns</h1><p className="muted text-[13px] max-w-3xl">Results are computed from the source records plus any result entries you add, as of {fmtDate(asOf)}. Budgets and targets are planning values: seeded assumptions (marked ◇) until you edit them. Attendance is attributed to the registration's source campaign, which is not proof of incremental impact.</p></div>
        <div className="flex gap-2"><label className="flex items-center gap-1.5 text-[13px]"><input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} /> Show archived</label><button className="btn btn-primary" onClick={() => setEditing("new")}>New campaign</button></div>
      </div>
      <Panel title={`${rows.length} campaign(s)`} subtitle={post ? "Outcome = verified attendees from the campaign's registrations; efficiency = cost per verified attendee." : "Before the event, outcome = confirmed registrations; efficiency = cost per identified person; attendance not yet observable."}>
        {rows.length === 0 ? <Empty title="No campaigns match the filters" /> : (
          <div className="scroll"><table className="tbl text-[12.5px]">
            <thead><tr>{th("name", "Campaign · channel", false)}<th>Owner</th><th className="r">Target ◇</th>{th("out", post ? "Attended" : "Confirmed")}{th("regs", "Registered")}{th("conv", post ? "Reg→att" : "Id→reg")}{th("spend", "Spend")}<th className="r">Budget</th>{th("eff", post ? "₹ / attendee" : "₹ / identified")}<th>Recommendation</th></tr></thead>
            <tbody>{rows.map((c) => (
              <tr key={c.campaign_id} className="cursor-pointer" onClick={() => setDetail(c.campaign_id)}>
                <td style={{ minWidth: 170 }}><span className="inline-block w-2.5 h-2.5 rounded-sm mr-1.5 align-middle" style={{ background: campaignColor(c.campaign_id, allIds) }} /><span className="font-medium">{c.name}</span><div className="text-[11px] muted">{c.campaign_id} · {c.channel} · <span style={{ color: c.status === "active" ? "var(--c1)" : c.status === "paused" ? "#b07800" : undefined }}>{c.status}{c.status_source === "override" ? "*" : ""}</span>{c.origin === "app" ? " · created in app" : ""}{c.counts.manual.entries ? ` · ${c.counts.manual.entries} result entr${c.counts.manual.entries > 1 ? "ies" : "y"}` : ""}</div></td>
                <td className="whitespace-nowrap">{c.owner_name ?? <span className="sev-high">Unassigned</span>}</td>
                <td className="r">{fmtInt(post ? c.target_attendees : c.target_registrations)}<div className="text-[11px] muted">{post ? "attendees" : "registrations"}{c.assumption_note && !c.edited ? " ◇" : ""}</div></td>
                <td className="r">{fmtInt(post ? c.counts.attendees_registered : c.counts.confirmed)}{(post ? c.att_target_pct : c.reg_target_pct) !== null && <div className="text-[11px]" style={{ color: (post ? c.att_target_pct! : c.reg_target_pct!) >= 1 ? "var(--good-ink)" : "var(--ink-3)" }}>{fmtPct(post ? c.att_target_pct : c.reg_target_pct, 0)} of target</div>}</td>
                <td className="r">{fmtInt(c.counts.registrations)}{!post && <div className="text-[11px] muted whitespace-nowrap" title="New registrations in the last 7 days vs the 7 days before">{c.trend.direction === "up" ? "▲" : c.trend.direction === "down" ? "▼" : "▬"} {c.trend.regs_last7} last 7d</div>}</td>
                <td className="r">{fmtPct(post ? c.rates.reg_to_att : c.rates.id_to_reg)}</td>
                <td className="r">{fmtInr(c.counts.spend)}</td>
                <td className="r">{fmtInr(c.budget_inr)}{c.budget_used !== null && <div className="text-[11px]" style={{ color: c.budget_used > 1 ? "var(--critical-ink)" : "var(--ink-3)" }}>{fmtPct(c.budget_used, 0)} used</div>}</td>
                <td className="r">{fmtInr(post ? c.cpa : c.cpl)}</td>
                <td className="whitespace-nowrap" title={c.recommendation.reason}><StatusBadge tone={c.recommendation.tone}>{c.recommendation.action}</StatusBadge></td>
              </tr>))}</tbody>
          </table></div>
        )}
        <div className="text-[11.5px] muted mt-2">◇ planning assumption (not in source data) · * status set manually · hover a recommendation for its rule · click a row for details, edits, notes and result entries.</div>
      </Panel>
      {editing && <CampaignModal existing={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
      {detail && <CampaignDetail id={detail} onClose={() => setDetail(null)} onEdit={(c) => { setDetail(null); setEditing(c); }} />}
    </div>
  );
}

function CampaignDetail({ id, onClose, onEdit }: { id: string; onClose: () => void; onEdit: (c: CampaignPerf) => void }) {
  const { data, ops, asOf, toast } = useApp();
  const { askNow } = useAnalyst();
  const c = campaignPerformance(data, ops, asOf, { include_archived: true }).find((x) => x.campaign_id === id);
  const series = useMemo(() => dailySeries(data, ops, asOf, { campaign_ids: [id], include_archived: true }), [data, ops, asOf, id]);
  const [entry, setEntry] = useState(false);
  const [note, setNote] = useState("");
  if (!c) return null;
  const k = c.counts;
  const saveDoc = async (patch: Partial<CampaignDoc>, summary: string) => {
    const base: CampaignDoc = ops.campaigns[id] ?? { campaign_id: id, origin: c.origin };
    await store.put("campaigns", id, { ...base, ...patch, campaign_id: id, origin: c.origin, updated_at: new Date().toISOString(), updated_by: "user" }, summary);
  };
  const entries = entriesFor(ops, id);
  const stages: [string, number, number | null][] = [["Identified", k.identified, null], ["Started registration", k.reg_start_people, c.rates.id_to_start], ["Registered", k.registrations, c.rates.start_to_reg], ["Confirmed", k.confirmed, c.rates.reg_to_conf], ["Verified attendees", k.attendees_registered, c.rates.conf_to_att]];
  return (
    <Modal open onClose={onClose} title={`${c.name} (${c.campaign_id})`} wide>
      <div className="flex flex-wrap gap-2 mb-3">
        <StatusBadge tone={c.recommendation.tone}>{c.recommendation.action}</StatusBadge><span className="chip">{c.channel}</span><span className="chip">{c.owner_name ?? "No owner"}</span><span className="chip">{fmtDate(c.planned_start)} → {fmtDate(c.planned_end)}</span><span className="chip">status: {c.status}</span>
      </div>
      <div className="text-[13px] ink2 mb-3">{c.objective}<div className="muted">Audience: {c.audience}</div></div>
      <div className="grid gap-3 md:grid-cols-2">
        <div>
          <div className="lbl">Campaign funnel (unique people, as of {fmtDate(asOf)})</div>
          <table className="tbl text-[13px]"><tbody>{stages.map(([l, v, r]) => <tr key={l}><td>{l}</td><td className="r">{fmtInt(v)}</td><td className="r muted">{r !== null ? fmtPct(r) : ""}</td></tr>)}</tbody></table>
          <div className="text-[12px] muted mt-1">Spend {fmtInr(k.spend)} · ₹/identified {fmtInr(c.cpl)} · ₹/registration {fmtInr(c.cp_reg)} · ₹/attendee {fmtInr(c.cpa)} · cancelled {k.cancelled} · opted out {k.optouts}</div>
        </div>
        <div>
          <div className="lbl">Cumulative registrations</div>
          <div style={{ height: 170 }}><ResponsiveContainer><LineChart data={series} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}><CartesianGrid vertical={false} /><XAxis dataKey="date" tickFormatter={fmtDateShort} minTickGap={36} /><YAxis width={40} /><Tooltip labelFormatter={(l) => fmtDate(String(l))} /><Line isAnimationActive={false} dataKey="registrations" name="Registered" stroke="var(--c1)" dot={false} strokeWidth={2} /><Line isAnimationActive={false} dataKey="attendees" name="Attended" stroke="var(--ink)" dot={false} strokeWidth={2} /></LineChart></ResponsiveContainer></div>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 mt-3">
        <button className="btn btn-primary btn-sm" onClick={() => onEdit(c)}>Edit details, budget & targets</button>
        <button className="btn btn-sm" onClick={() => setEntry(true)}>Add result entry</button>
        {c.status !== "paused" ? <button className="btn btn-sm" onClick={() => saveDoc({ status_override: "paused" }, `Campaign ${id} paused`).then(() => toast(`${c.name} paused`, "good"))}>Pause</button> : <button className="btn btn-sm" onClick={() => saveDoc({ status_override: "active" }, `Campaign ${id} resumed`).then(() => toast(`${c.name} resumed`, "good"))}>Resume</button>}
        {c.archived ? <button className="btn btn-sm" onClick={() => saveDoc({ archived: false }, `Campaign ${id} restored`)}>Restore</button> : <button className="btn btn-sm btn-danger" onClick={() => saveDoc({ archived: true }, `Campaign ${id} archived`).then(() => { toast(`${c.name} archived (its real results still count in event totals)`, "good"); onClose(); })}>Archive</button>}
        <button className="btn btn-sm" onClick={() => { onClose(); askNow(`Diagnose campaign ${c.campaign_id} (${c.name}): where does it lose people and what should we do?`, { name: "get_funnel", args: { campaign_id: c.campaign_id } }); }}>Ask AI about this campaign</button>
      </div>
      <div className="mt-4">
        <div className="lbl">Notes</div>
        {c.notes ? <pre className="text-[12.5px] whitespace-pre-wrap p-2 rounded-md" style={{ background: "var(--panel-2)", fontFamily: "inherit" }}>{c.notes}</pre> : <div className="text-[12px] muted">No notes yet.</div>}
        <div className="flex gap-2 mt-1.5"><input className="inp flex-1" placeholder="Add a note" value={note} onChange={(e) => setNote(e.target.value)} /><button className="btn btn-sm" disabled={!note.trim()} onClick={async () => { await saveDoc({ notes: `${c.notes ? c.notes + "\n" : ""}${asOf}: ${note.trim()}` }, `Note added to ${id}`); setNote(""); }}>Add note</button></div>
      </div>
      <div className="mt-4">
        <div className="lbl">Result entries (manual / imported aggregates)</div>
        {entries.length === 0 ? <div className="text-[12px] muted">None. Source records drive this campaign's numbers.</div> : (
          <table className="tbl text-[12.5px]"><thead><tr><th>Date</th><th className="r">Spend</th><th className="r">Identified</th><th className="r">Registered</th><th className="r">Confirmed</th><th className="r">Attended</th><th>Note</th><th></th></tr></thead>
            <tbody>{entries.map((e) => <tr key={e.entry_id}><td>{e.date}{e.date > asOf && <div className="text-[11px] muted">after snapshot</div>}</td><td className="r">{fmtInr(e.spend_inr)}</td><td className="r">{e.identified}</td><td className="r">{e.registrations}</td><td className="r">{e.confirmed}</td><td className="r">{e.attendees}</td><td>{e.note}</td><td><button className="btn btn-sm btn-danger" onClick={() => store.remove("entries", e.entry_id, `Result entry ${e.entry_id} deleted from ${id}`)}>Delete</button></td></tr>)}</tbody></table>
        )}
      </div>
      {entry && <EntryModal campaignId={id} onClose={() => setEntry(false)} />}
    </Modal>
  );
}

export function CampaignModal({ existing, onClose }: { existing: CampaignPerf | null; onClose: () => void }) {
  const { data, ops, asOf, toast } = useApp();
  const owners = allOwners(data, ops);
  const all = mergedCampaigns(data, ops, asOf);
  const [f, setF] = useState(() => ({
    name: existing?.name ?? "", channel: existing?.channel ?? "college_partners", owner_id: existing?.owner_id ?? "", audience: existing?.audience ?? "", objective: existing?.objective ?? "",
    segment: existing?.segment ?? "", planned_start: existing?.planned_start ?? asOf, planned_end: existing?.planned_end ?? data.eventEndDate,
    budget_inr: existing?.budget_inr?.toString() ?? "", target_registrations: existing?.target_registrations?.toString() ?? "", target_attendees: existing?.target_attendees?.toString() ?? "",
    status_override: (existing?.status_source === "override" ? existing.status : "") as CampaignStatus | "", notes: existing?.notes ?? "",
  }));
  const [err, setErr] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const set = (k: string, v: string) => setF({ ...f, [k]: v });
  const intOrNull = (s: string) => (s.trim() === "" ? null : Number(s));
  const validate = () => {
    const e: Record<string, string> = {};
    const name = f.name.trim();
    if (name.length < 3) e.name = "Name is required (3+ characters)";
    else if (all.some((c) => c.name.trim().toLowerCase() === name.toLowerCase() && c.campaign_id !== existing?.campaign_id)) e.name = "Another campaign already uses this name";
    if (!f.channel) e.channel = "Choose a channel";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f.planned_start)) e.planned_start = "Start date required";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f.planned_end)) e.planned_end = "End date required";
    else if (f.planned_end < f.planned_start) e.planned_end = "End date is before the start date";
    for (const k of ["budget_inr", "target_registrations", "target_attendees"]) { const v = intOrNull((f as any)[k]); if (v !== null && (!Number.isFinite(v) || v < 0 || !Number.isInteger(v))) e[k] = "Whole number, 0 or more"; }
    const tr = intOrNull(f.target_registrations), ta = intOrNull(f.target_attendees);
    if (tr !== null && ta !== null && ta > tr) e.target_attendees = "Attendee target exceeds the registration target";
    if (!f.owner_id) e.owner_id = "Assign an owner (accountability)";
    setErr(e); return !Object.keys(e).length;
  };
  const save = async () => {
    if (!validate()) return;
    setSaving(true);
    const nums = Object.keys(ops.campaigns).concat(data.campaigns.map((c) => c.campaign_id)).map((k) => parseInt(k.replace(/\D/g, ""), 10)).filter((x) => !isNaN(x));
    const id = existing?.campaign_id ?? `C${String(Math.max(7, ...nums) + 1).padStart(2, "0")}`;
    const prev = ops.campaigns[id];
    const doc: CampaignDoc = {
      ...(prev ?? {}), campaign_id: id, origin: existing?.origin ?? "app", name: f.name.trim(), channel: f.channel, owner_id: f.owner_id || null, audience: f.audience, objective: f.objective,
      segment: f.segment || SEGMENT_OF[f.channel] || "Other", planned_start: f.planned_start, planned_end: f.planned_end,
      budget_inr: intOrNull(f.budget_inr), target_registrations: intOrNull(f.target_registrations), target_attendees: intOrNull(f.target_attendees),
      status_override: (f.status_override || null) as any, notes: f.notes, archived: existing?.archived ?? false,
      assumption_note: existing && prev?.assumption_note && prev.budget_inr === intOrNull(f.budget_inr) && prev.target_attendees === intOrNull(f.target_attendees) && prev.target_registrations === intOrNull(f.target_registrations) ? prev.assumption_note : undefined,
      updated_at: new Date().toISOString(), updated_by: "user",
    };
    const changes = existing ? ["name", "channel", "owner_id", "budget_inr", "target_registrations", "target_attendees", "planned_start", "planned_end"].filter((k) => (existing as any)[k] !== (doc as any)[k]).map((k) => `${FIELD_LABEL[k] ?? k}: ${fieldVal(k, (existing as any)[k])} → ${fieldVal(k, (doc as any)[k])}`) : [];
    await store.put("campaigns", id, JSON.parse(JSON.stringify(doc)), existing ? `Campaign ${id} edited (${changes.join("; ") || "details"})` : `Campaign ${id} created: ${doc.name}, budget ₹${doc.budget_inr ?? 0}`);
    toast(existing ? `Saved ${doc.name}` : `Created ${doc.name} (${id})`, "good"); setSaving(false); onClose();
  };
  return (
    <Modal open onClose={onClose} title={existing ? `Edit ${existing.name}` : "New campaign"} wide>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Campaign name" error={err.name}><input className="inp w-full" value={f.name} onChange={(e) => set("name", e.target.value)} /></Field>
        <Field label="Channel" error={err.channel}><select className="sel w-full" value={f.channel} onChange={(e) => set("channel", e.target.value)}>{[...new Set([...CHANNELS, f.channel])].map((c) => <option key={c}>{c}</option>)}</select></Field>
        <Field label="Owner" error={err.owner_id}><select className="sel w-full" value={f.owner_id} onChange={(e) => set("owner_id", e.target.value)}><option value="">Choose owner…</option>{owners.map((o) => <option key={o.owner_id} value={o.owner_id}>{o.owner_name} ({o.owner_id})</option>)}</select></Field>
        <Field label="Audience segment" hint="Blank = derived from channel"><input className="inp w-full" value={f.segment} onChange={(e) => set("segment", e.target.value)} placeholder={SEGMENT_OF[f.channel] ?? "Other"} /></Field>
        <div className="sm:col-span-2"><Field label="Target audience"><input className="inp w-full" value={f.audience} onChange={(e) => set("audience", e.target.value)} /></Field></div>
        <div className="sm:col-span-2"><Field label="Objective"><input className="inp w-full" value={f.objective} onChange={(e) => set("objective", e.target.value)} /></Field></div>
        <Field label="Planned start" error={err.planned_start}><input type="date" className="inp w-full" value={f.planned_start} onChange={(e) => set("planned_start", e.target.value)} /></Field>
        <Field label="Planned end" error={err.planned_end}><input type="date" className="inp w-full" value={f.planned_end} onChange={(e) => set("planned_end", e.target.value)} /></Field>
        <Field label="Budget (₹)" error={err.budget_inr}><input inputMode="numeric" className="inp w-full num" value={f.budget_inr} onChange={(e) => set("budget_inr", e.target.value.replace(/[^\d]/g, ""))} /></Field>
        <Field label="Status" hint="Blank = derived from planned dates"><select className="sel w-full" value={f.status_override} onChange={(e) => set("status_override", e.target.value)}><option value="">Automatic</option>{["planned", "active", "paused", "completed"].map((s) => <option key={s}>{s}</option>)}</select></Field>
        <Field label="Registration target (people)" error={err.target_registrations}><input inputMode="numeric" className="inp w-full num" value={f.target_registrations} onChange={(e) => set("target_registrations", e.target.value.replace(/[^\d]/g, ""))} /></Field>
        <Field label="Attendee target (people)" error={err.target_attendees}><input inputMode="numeric" className="inp w-full num" value={f.target_attendees} onChange={(e) => set("target_attendees", e.target.value.replace(/[^\d]/g, ""))} /></Field>
        <div className="sm:col-span-2"><Field label="Notes"><textarea className="inp w-full" rows={2} value={f.notes} onChange={(e) => set("notes", e.target.value)} /></Field></div>
      </div>
      {existing?.assumption_note && <div className="text-[12px] muted mt-2">◇ {existing.assumption_note}</div>}
      <div className="flex gap-2 mt-4"><button className="btn btn-primary" disabled={saving} onClick={save}>{saving ? "Saving…" : existing ? "Save changes" : "Create campaign"}</button><button className="btn" onClick={onClose}>Cancel</button></div>
    </Modal>
  );
}

function EntryModal({ campaignId, onClose }: { campaignId: string; onClose: () => void }) {
  const { data, asOf, toast } = useApp();
  const [f, setF] = useState({ date: asOf, spend_inr: "0", impressions: "0", clicks: "0", sessions: "0", identified: "0", registrations: "0", confirmed: "0", attendees: "0", note: "" });
  const [err, setErr] = useState<Record<string, string>>({});
  const set = (k: string, v: string) => setF({ ...f, [k]: v });
  const n = (s: string) => Number(s);
  const save = async () => {
    const e: Record<string, string> = {};
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f.date)) e.date = "Date required";
    else if (f.date < data.historyStart || f.date > data.historyEnd) e.date = `Must be within ${data.historyStart}..${data.historyEnd}`;
    for (const k of ["impressions", "clicks", "sessions", "identified", "registrations", "confirmed", "attendees"]) if (!Number.isInteger(n((f as any)[k])) || n((f as any)[k]) < 0) e[k] = "Whole number ≥ 0";
    if (!Number.isInteger(n(f.spend_inr))) e.spend_inr = "Whole rupees (negative = vendor credit)";
    if (n(f.confirmed) > n(f.registrations)) e.confirmed = "Cannot exceed registrations in the same entry";
    if (n(f.attendees) > 0 && f.date < data.eventStartDate) e.attendees = `Attendance can only be recorded from the event start (${data.eventStartDate})`;
    if (n(f.clicks) > n(f.impressions) && n(f.impressions) > 0) e.clicks = "Clicks exceed impressions";
    if (!f.note.trim()) e.note = "Say where the numbers come from";
    setErr(e); if (Object.keys(e).length) return;
    const id = `E-${Date.now().toString(36)}`;
    const doc: PerfEntryDoc = { entry_id: id, campaign_id: campaignId, date: f.date, spend_inr: n(f.spend_inr), impressions: n(f.impressions), clicks: n(f.clicks), sessions: n(f.sessions), identified: n(f.identified), registrations: n(f.registrations), confirmed: n(f.confirmed), attendees: n(f.attendees), note: f.note.trim(), created_at: new Date().toISOString() };
    await store.put("entries", id, doc, `Result entry for ${campaignId} on ${f.date}: spend ₹${doc.spend_inr}, +${doc.registrations} registrations, +${doc.attendees} attendees`);
    toast("Result entry saved; analytics updated", "good"); onClose();
  };
  const num = (k: string, label: string) => <Field label={label} error={err[k]}><input inputMode="numeric" className="inp w-full num" value={(f as any)[k]} onChange={(e) => set(k, e.target.value.replace(/[^\d-]/g, ""))} /></Field>;
  return (
    <Modal open onClose={onClose} title={`Add result entry · ${campaignId}`}>
      <p className="text-[12.5px] muted mb-3">Aggregate counts for one day (e.g. a partner's report or a corrected figure). People counts are assumed to be NEW unique people not already in the source records; they cannot be de-duplicated against person IDs, and every metric that uses them is flagged as including manual entries.</p>
      <div className="grid gap-3 grid-cols-2">
        <Field label="Date (IST)" error={err.date}><input type="date" className="inp w-full" value={f.date} onChange={(e) => set("date", e.target.value)} /></Field>
        {num("spend_inr", "Net spend (₹)")}{num("impressions", "Impressions (activity)")}{num("clicks", "Clicks (activity)")}{num("sessions", "Landing sessions (activity)")}{num("identified", "New identified people")}{num("registrations", "New registrations")}{num("confirmed", "Of which confirmed")}{num("attendees", "Verified attendees")}
        <div className="col-span-2"><Field label="Source / note" error={err.note}><input className="inp w-full" value={f.note} onChange={(e) => set("note", e.target.value)} placeholder="e.g. Partner college report, 3 Apr" /></Field></div>
      </div>
      <div className="flex gap-2 mt-4"><button className="btn btn-primary" onClick={save}>Save entry</button><button className="btn" onClick={onClose}>Cancel</button></div>
    </Modal>
  );
}

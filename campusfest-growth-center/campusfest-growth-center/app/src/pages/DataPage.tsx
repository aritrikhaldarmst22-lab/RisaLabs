import React, { useMemo, useState } from "react";
import { useApp } from "../App";
import { allTargetVersions, allOwners, targetAsOf, DEFAULT_SETTINGS, QUERY_TABLES } from "../lib/engine";
import { DEFINITIONS, RULE_DOCS } from "../lib/definitions";
import { store } from "../lib/store";
import type { TargetVersionDoc, OwnerDoc } from "../lib/types";
import { Panel, Field, StatusBadge, fmtInt, fmtInr, fmtDate } from "../components/ui";

export function DataPage() {
  const { data, ops, asOf, toast, storeState } = useApp();
  const versions = allTargetVersions(data, ops);
  const inForce = targetAsOf(data, ops, asOf);
  const s = { ...DEFAULT_SETTINGS, ...ops.settings };
  const [set, setSet] = useState({ showup_prior: String(s.showup_prior), walkin_share: String(s.walkin_share), registration_close: s.registration_close, runrate_days: String(s.runrate_days), beta: String(s.beta) });
  const [tv, setTv] = useState({ effective: `${asOf}T09:00`, label: "", identified: String(inForce?.identified_goal ?? ""), regs: String(inForce?.registration_goal ?? ""), att: String(inForce?.attendee_goal ?? ""), budget: String(inForce?.budget_inr ?? "") });
  const [tvErr, setTvErr] = useState("");
  const [owner, setOwner] = useState({ name: "", role: "" });
  const [tbl, setTbl] = useState("checkins"); const [q, setQ] = useState("");
  const [sec, setSec] = useState<"pipeline" | "definitions" | "targets" | "records" | "log">("pipeline");
  const rows = useMemo(() => { const src: any[] = (({ people: data.people, lead_interactions: data.interactions, registrations: data.registrations, registration_history: data.history, checkins: data.checkins, campaign_daily: data.daily }) as any)[tbl]; const s2 = q.trim().toLowerCase(); return (s2 ? src.filter((r) => Object.values(r).some((v) => String(v ?? "").toLowerCase().includes(s2))) : src).slice(0, 60); }, [data, tbl, q]);

  const saveSettings = async () => {
    const v = { showup_prior: Number(set.showup_prior), walkin_share: Number(set.walkin_share), registration_close: set.registration_close, runrate_days: Number(set.runrate_days), beta: Number(set.beta) };
    if (!(v.showup_prior > 0 && v.showup_prior <= 1) || !(v.walkin_share >= 0 && v.walkin_share <= 0.5) || !(v.runrate_days >= 3 && v.runrate_days <= 60) || !(v.beta >= 0.3 && v.beta <= 0.95) || !/^\d{4}-\d{2}-\d{2}$/.test(v.registration_close)) { toast("Check the ranges: show-up 0–1, walk-in 0–0.5, run-rate 3–60 days, β 0.3–0.95", "bad"); return; }
    await store.setSettings(v); toast("Forecast assumptions saved; forecasts recalculated", "good");
  };
  const addVersion = async () => {
    const n = (x: string) => Number(x);
    if (!tv.label.trim()) return setTvErr("Name the target version");
    if ([tv.identified, tv.regs, tv.att, tv.budget].some((x) => !Number.isInteger(n(x)) || n(x) <= 0)) return setTvErr("All goals and the budget must be positive whole numbers");
    if (n(tv.att) > n(tv.regs)) return setTvErr("Attendee goal cannot exceed the registration goal");
    const eff = `${tv.effective.slice(0, 16)}:00`;
    if (eff.slice(0, 10) < data.historyStart || eff.slice(0, 10) > data.historyEnd) return setTvErr(`Effective date must be within ${data.historyStart}..${data.historyEnd}`);
    if (versions.some((v) => v.effective_at === eff)) return setTvErr("A version already takes effect at that exact time");
    setTvErr("");
    const id = `TV-${Date.now().toString(36)}`;
    const doc: TargetVersionDoc = { version_id: id, effective_at: eff, identified_external_people_goal: n(tv.identified), registration_goal: n(tv.regs), unique_external_visitors_goal: n(tv.att), marketing_budget_inr: n(tv.budget), target_version: tv.label.trim(), created_at: new Date().toISOString(), origin: "app" };
    await store.put("targets", id, doc, `Target version '${doc.target_version}' effective ${eff}: attendees ${doc.unique_external_visitors_goal}, registrations ${doc.registration_goal}, budget ₹${doc.marketing_budget_inr}`);
    toast("Target version added; goals in force updated from its effective time", "good");
  };
  return (
    <div className="space-y-4">
      <div><h1 className="text-[24px]">Data & definitions</h1><p className="muted text-[13px] max-w-3xl">Raw source → validation → de-duplication → joins → snapshot logic → metric engine → dashboard and AI. The original records are loaded unmodified on every visit; your changes live in a separate layer ({storeState.mode === "shared" ? "shared workspace" : "browser sandbox"}).</p></div>
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Data sections">
        {([["pipeline", "Pipeline & quality"], ["definitions", "Definitions & rules"], ["targets", "Targets & settings"], ["records", "Source records"], ["log", `Change log (${ops.audit.length})`]] as const).map(([k, l]) => (
          <button key={k} role="tab" aria-selected={sec === k} className="btn btn-sm" style={sec === k ? { background: "var(--ink)", color: "var(--panel)" } : undefined} onClick={() => setSec(k)}>{l}</button>
        ))}
      </div>
      {sec === "pipeline" && (
      <Panel title="Pipeline audit (runs in your browser at load)">
        <div className="scroll"><table className="tbl text-[13px]"><thead><tr><th>Table</th><th>Stable key</th><th className="r">Raw rows</th><th className="r">Exact repeats removed</th><th className="r">Conflicting IDs</th><th className="r">Clean rows</th></tr></thead>
          <tbody>{data.dq.tables.map((t) => <tr key={t.table}><td>{t.table}</td><td>{t.key}</td><td className="r">{fmtInt(t.raw_rows)}</td><td className="r">{t.exact_duplicates_removed}</td><td className="r">{t.conflicting_ids}</td><td className="r">{fmtInt(t.unique_rows)}</td></tr>)}</tbody></table></div>
        <div className="mt-3 space-y-1.5">{data.dq.issues.map((i, k) => <div key={k} className="text-[13px] flex gap-2"><StatusBadge tone={i.severity === "error" ? "bad" : i.severity === "warning" ? "warn" : "info"}>{i.severity}</StatusBadge><span><strong>{i.table}</strong>: {i.message}{i.examples?.length ? <span className="muted"> ({i.examples.slice(0, 4).join("; ")})</span> : null}</span></div>)}</div>
      </Panel>
      )}
      {sec === "definitions" && (<>
      <Panel title="Metric definitions" subtitle="Formula, sources, filters, counting unit, snapshot rule, assumptions and limitations of every derived metric.">
        <div className="scroll"><table className="tbl text-[12.5px]"><thead><tr><th>Metric</th><th>Formula</th><th>Sources</th><th>Filters</th><th>Unit</th><th>Assumptions</th><th>Limitations</th></tr></thead>
          <tbody>{DEFINITIONS.map((d) => <tr key={d.metric}><td className="font-medium">{d.metric}</td><td>{d.formula}</td><td>{d.sources}</td><td>{d.filters}</td><td className="whitespace-nowrap">{d.unit}</td><td>{d.assumptions}</td><td>{d.limitations}</td></tr>)}</tbody></table></div>
        <div className="text-[12px] muted mt-2">Snapshot rule for all: {DEFINITIONS[0].snapshot}.</div>
      </Panel>
      <Panel title="Decision rules (shared by the campaign table, diagnostics, the copilot and the AI)">
        <table className="tbl text-[13px]"><tbody>{RULE_DOCS.map(([a, b]) => <tr key={a}><td className="font-medium w-[260px]">{a}</td><td>{b}</td></tr>)}</tbody></table>
      </Panel>
      </>)}
      {sec === "targets" && (
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Target versions" subtitle={`In force on ${fmtDate(asOf)}: ${inForce?.target_version ?? "none"}. Versions are full-state; the latest effective one applies.`}>
          <table className="tbl text-[12.5px]"><thead><tr><th>Version</th><th>Effective</th><th className="r">Identified</th><th className="r">Registered</th><th className="r">Attendees</th><th className="r">Budget</th></tr></thead>
            <tbody>{versions.map((v) => <tr key={v.effective_at + v.target_version}><td>{v.target_version} <span className="muted text-[11px]">{v.origin}</span></td><td>{v.effective_at.replace("T", " ")}</td><td className="r">{fmtInt(v.identified_goal)}</td><td className="r">{fmtInt(v.registration_goal)}</td><td className="r">{fmtInt(v.attendee_goal)}</td><td className="r">{fmtInr(v.budget_inr)}</td></tr>)}</tbody></table>
          <div className="grid gap-2 grid-cols-2 mt-3">
            <Field label="Version name"><input className="inp w-full" value={tv.label} onChange={(e) => setTv({ ...tv, label: e.target.value })} placeholder="e.g. Stretch plan" /></Field>
            <Field label="Effective at (IST)"><input type="datetime-local" className="inp w-full" value={tv.effective} onChange={(e) => setTv({ ...tv, effective: e.target.value })} /></Field>
            <Field label="Identified goal"><input className="inp w-full num" value={tv.identified} onChange={(e) => setTv({ ...tv, identified: e.target.value })} /></Field>
            <Field label="Registration goal"><input className="inp w-full num" value={tv.regs} onChange={(e) => setTv({ ...tv, regs: e.target.value })} /></Field>
            <Field label="Attendee goal"><input className="inp w-full num" value={tv.att} onChange={(e) => setTv({ ...tv, att: e.target.value })} /></Field>
            <Field label="Approved budget (₹)"><input className="inp w-full num" value={tv.budget} onChange={(e) => setTv({ ...tv, budget: e.target.value })} /></Field>
          </div>
          {tvErr && <div className="text-[12px] mt-1" style={{ color: "var(--critical-ink)" }}>{tvErr}</div>}
          <button className="btn btn-primary btn-sm mt-2" onClick={addVersion}>Add target version</button>
        </Panel>
        <div className="space-y-4">
          <Panel title="Forecast & scenario assumptions" subtitle="Used by forecasts, diagnostics and the AI. Not observed data.">
            <div className="grid gap-2 grid-cols-2">
              <Field label="Show-up prior (confirmed → attend)" hint="0–1; default 0.70"><input className="inp w-full num" value={set.showup_prior} onChange={(e) => setSet({ ...set, showup_prior: e.target.value })} /></Field>
              <Field label="Walk-in share" hint="of registered attendees; default 0.05"><input className="inp w-full num" value={set.walkin_share} onChange={(e) => setSet({ ...set, walkin_share: e.target.value })} /></Field>
              <Field label="Registration close"><input type="date" className="inp w-full" value={set.registration_close} onChange={(e) => setSet({ ...set, registration_close: e.target.value })} /></Field>
              <Field label="Run-rate window (days)"><input className="inp w-full num" value={set.runrate_days} onChange={(e) => setSet({ ...set, runrate_days: e.target.value })} /></Field>
              <Field label="Response-curve β" hint="diminishing returns, 0.3–0.95"><input className="inp w-full num" value={set.beta} onChange={(e) => setSet({ ...set, beta: e.target.value })} /></Field>
            </div>
            <button className="btn btn-primary btn-sm mt-2" onClick={saveSettings}>Save assumptions</button>
          </Panel>
          <Panel title="Team (owners)">
            <div className="flex flex-wrap gap-1.5">{allOwners(data, ops).map((o) => <span key={o.owner_id} className="chip">{o.owner_name} · {o.owner_id}</span>)}</div>
            <div className="flex gap-2 mt-2"><input className="inp flex-1" placeholder="New owner name" value={owner.name} onChange={(e) => setOwner({ ...owner, name: e.target.value })} /><button className="btn btn-sm" disabled={owner.name.trim().length < 3} onClick={async () => {
              const ids = allOwners(data, ops).map((o) => parseInt(o.owner_id.replace(/\D/g, ""), 10)).filter((x) => !isNaN(x));
              const id = `T${String(Math.max(6, ...ids) + 1).padStart(2, "0")}`;
              if (allOwners(data, ops).some((o) => o.owner_name.toLowerCase() === owner.name.trim().toLowerCase())) { toast("An owner with that name exists; names are labels, add a distinguishing detail", "bad"); return; }
              const doc: OwnerDoc = { owner_id: id, owner_name: owner.name.trim(), role: owner.role, origin: "app" };
              await store.put("owners", id, doc, `Owner ${id} added: ${doc.owner_name}`); setOwner({ name: "", role: "" }); toast(`Added ${doc.owner_name} (${id})`, "good");
            }}>Add owner</button></div>
          </Panel>
        </div>
      </div>
      )}
      {sec === "records" && (
      <Panel title="Source records explorer" subtitle="Original rows (exact repeats removed). Up to 60 shown; search any value.">
        <div className="flex flex-wrap gap-2 mb-2"><select className="sel" value={tbl} onChange={(e) => setTbl(e.target.value)}>{Object.keys(QUERY_TABLES).map((t) => <option key={t}>{t}</option>)}</select><input className="inp flex-1 min-w-[200px]" placeholder="Search (ID, name, status…)" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <div className="scroll" style={{ maxHeight: 380 }}><table className="tbl text-[12px]"><thead><tr>{rows[0] && Object.keys(rows[0]).map((k) => <th key={k}>{k}</th>)}</tr></thead><tbody>{rows.map((r, i) => <tr key={i}>{Object.values(r).map((v, j) => <td key={j} className="whitespace-nowrap">{v === null ? <span className="muted">null</span> : String(v)}</td>)}</tr>)}</tbody></table></div>
        <div className="text-[12px] muted mt-2">Raw JSON for every sheet is published beside this page under data/raw/ (lossless conversion of the supplied workbook).</div>
      </Panel>
      )}
      {sec === "log" && (
      <Panel title="Change log" subtitle="Every saved change, newest first (shared workspace + this browser's sandbox).">
        {ops.audit.length === 0 ? <div className="text-[13px] muted">No changes yet.</div> : <table className="tbl text-[12.5px]"><tbody>{ops.audit.slice(0, 80).map((a) => <tr key={a.audit_id}><td className="whitespace-nowrap muted">{new Date(a.at).toLocaleString("en-IN")}</td><td><StatusBadge tone={a.mode === "shared" ? "info" : "warn"}>{a.mode}</StatusBadge></td><td>{a.summary}</td></tr>)}</tbody></table>}
      </Panel>
      )}
    </div>
  );
}

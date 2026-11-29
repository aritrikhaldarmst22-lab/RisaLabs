import React, { useMemo } from "react";
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend } from "recharts";
import { useApp } from "../App";
import { campaignPerformance, dailySeries, weeklyByCampaign, overview, phaseOf, mergedCampaigns } from "../lib/engine";
import { Panel, fmtInt, fmtInr, fmtInrK, fmtPct, fmtDate, fmtDateShort, campaignColor } from "../components/ui";

export function Trends() {
  const { data, ops, asOf, filters } = useApp();
  const perf = useMemo(() => campaignPerformance(data, ops, asOf, filters).filter((c) => !c.archived), [data, ops, asOf, filters]);
  const weekly = useMemo(() => weeklyByCampaign(data, ops, asOf, filters), [data, ops, asOf, filters]);
  const series = useMemo(() => dailySeries(data, ops, asOf, filters), [data, ops, asOf, filters]);
  const ov = useMemo(() => overview(data, ops, asOf, filters), [data, ops, asOf, filters]);
  const phase = phaseOf(data, asOf), post = phase === "post_event";
  const allIds = mergedCampaigns(data, ops, asOf).map((c) => c.campaign_id);
  const conv = series.filter((p) => p.identified >= 300).map((p) => ({ date: p.date, id_to_reg: p.registrations / Math.max(1, p.identified), reg_to_conf: p.confirmed / Math.max(1, p.registrations) }));
  const eff = perf.map((c) => ({ c, v: post ? c.cpa : c.cpl })).filter((x) => x.v !== null).sort((a, b) => a.v! - b.v!);
  const maxEff = Math.max(1, ...eff.map((x) => x.v!));
  const avgEff = post ? ov.cpa_attributed : ov.cpl;
  const fc = ov.forecast;
  const scale = Math.max(fc.high, fc.target ?? 0, fc.actual_to_date, 1) * 1.08;
  return (
    <div className="space-y-4">
      <div><h1 className="text-[24px]">Funnel & trends</h1><p className="muted text-[13px]">Every chart uses the same engine as the command center and the AI analyst. Data as of {fmtDate(asOf)}.</p></div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="New registrations per week, by campaign" subtitle="Unique people registering (weeks start Monday). Colour follows the campaign.">
          <div style={{ height: 280 }}><ResponsiveContainer><LineChart data={weekly} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}><CartesianGrid vertical={false} /><XAxis dataKey="week" tickFormatter={fmtDateShort} minTickGap={24} /><YAxis width={40} /><Tooltip labelFormatter={(l) => `Week of ${fmtDate(String(l))}`} />
            <Legend />{perf.map((c) => <Line isAnimationActive={false} key={c.campaign_id} dataKey={c.campaign_id} name={c.name} stroke={campaignColor(c.campaign_id, allIds)} strokeWidth={2} dot={{ r: 2 }} />)}</LineChart></ResponsiveContainer></div>
        </Panel>
        <Panel title="Conversion trend (cumulative)" subtitle="Cumulative to each day, from 300 identified people. Lagged: people identified in the last ~2 weeks have not had time to register, so recent values understate final conversion.">
          <div style={{ height: 280 }}><ResponsiveContainer><LineChart data={conv} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}><CartesianGrid vertical={false} /><XAxis dataKey="date" tickFormatter={fmtDateShort} minTickGap={40} /><YAxis width={44} domain={[0, 1]} ticks={[0, 0.25, 0.5, 0.75, 1]} tickFormatter={(v) => fmtPct(v, 0)} /><Tooltip formatter={(v: any, n: any) => [fmtPct(v), n]} labelFormatter={(l) => fmtDate(String(l))} /><Legend />
            <Line isAnimationActive={false} dataKey="id_to_reg" name="Identified → registered" stroke="var(--c1)" strokeWidth={2} dot={false} /><Line isAnimationActive={false} dataKey="reg_to_conf" name="Registered → confirmed" stroke="var(--c3)" strokeWidth={2} dot={false} /></LineChart></ResponsiveContainer></div>
        </Panel>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title={post ? "Cost per verified attendee, by campaign" : "Cost per identified person, by campaign"} subtitle={`Lower is better. Line = ${post ? "attributed" : "overall"} average ${fmtInr(avgEff)}.`}>
          <div className="space-y-2">{eff.map(({ c, v }) => (
            <div key={c.campaign_id} className="flex items-center gap-3 text-[13px]">
              <div className="w-[34%] truncate" title={c.name}>{c.name}</div>
              <div className="flex-1 relative h-5 rounded" style={{ background: "var(--panel-2)" }}>
                <div className="absolute inset-y-0 left-0 rounded" style={{ width: `${(v! / maxEff) * 100}%`, background: campaignColor(c.campaign_id, allIds) }} />
                {avgEff ? <div className="absolute inset-y-[-3px] w-[2px]" style={{ left: `${(avgEff / maxEff) * 100}%`, background: "var(--ink)" }} /> : null}
              </div>
              <div className="w-[84px] text-right num">{fmtInr(v)}</div>
            </div>))}</div>
          <div className="text-[11.5px] muted mt-2">Attribution = recorded source campaign; efficiency differences are associations, not proof of incremental impact.</div>
        </Panel>
        <Panel title="Budget utilisation by campaign" subtitle="Net spend vs campaign budget (◇ budgets are planning assumptions unless edited).">
          <div className="space-y-2">{perf.map((c) => { const u = c.budget_used; return (
            <div key={c.campaign_id} className="flex items-center gap-3 text-[13px]">
              <div className="w-[34%] truncate" title={c.name}>{c.name}</div>
              <div className="flex-1 relative h-5 rounded" style={{ background: "var(--panel-2)" }}>
                <div className="absolute inset-y-0 left-0 rounded" style={{ width: `${Math.min(100, (u ?? 0) * 100 / 1.3)}%`, background: u !== null && u > 1 ? "var(--critical)" : "var(--c2)" }} />
                <div className="absolute inset-y-[-3px] w-[2px]" style={{ left: `${100 / 1.3}%`, background: "var(--ink)" }} title="100% of budget" />
              </div>
              <div className="w-[120px] text-right num">{fmtPct(u, 0)} <span className="muted text-[11px]">of {fmtInr(c.budget_inr)}</span></div>
            </div>); })}</div>
          <div className="text-[11.5px] muted mt-2">Black line = 100% of campaign budget. Event-level: {fmtInr(ov.budget.spent)} of {fmtInr(ov.budget.approved)} ({fmtPct(ov.budget.used)}).</div>
        </Panel>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Actual vs target, by campaign" subtitle={post ? "Verified attendees vs attendee target ◇" : "Registrations vs registration target ◇"}>
          <div className="scroll"><table className="tbl text-[13px]"><thead><tr><th>Campaign</th><th className="r">Actual</th><th className="r">Target</th><th className="r">Achieved</th><th className="r">Gap</th></tr></thead>
            <tbody>{perf.map((c) => { const a = post ? c.counts.attendees_registered : c.counts.registrations; const t = post ? c.target_attendees : c.target_registrations; return (
              <tr key={c.campaign_id}><td>{c.name}</td><td className="r">{fmtInt(a)}</td><td className="r">{fmtInt(t)}</td><td className="r" style={{ color: t ? (a >= t ? "var(--good-ink)" : "var(--critical-ink)") : undefined }}>{t ? fmtPct(a / t, 0) : "—"}</td><td className="r">{t ? fmtInt(Math.max(0, t - a)) : "—"}</td></tr>); })}</tbody></table></div>
        </Panel>
        <Panel title="Forecast vs remaining target" subtitle={phase === "post_event" ? "Event complete: forecast = observed." : `Run-rate × confirmation × show-up prior (${fmtPct(fc.showup, 0)}). Range = prior ±10 pts.`}>
          <div className="space-y-3 pt-2">
            {([["Verified so far", fc.actual_to_date, "var(--ink)"], ["Forecast (central)", fc.attendees_forecast, "var(--c1)"]] as const).map(([l, v, col]) => (
              <div key={l} className="flex items-center gap-3 text-[13px]"><div className="w-[34%]">{l}</div><div className="flex-1 relative h-6 rounded" style={{ background: "var(--panel-2)" }}><div className="absolute inset-y-0 left-0 rounded" style={{ width: `${(v / scale) * 100}%`, background: col }} />{l.startsWith("Forecast") && <div className="absolute inset-y-[6px] rounded" style={{ left: `${(fc.low / scale) * 100}%`, width: `${((fc.high - fc.low) / scale) * 100}%`, border: "2px solid var(--ink)" }} title="range" />}{fc.target ? <div className="absolute inset-y-[-4px] w-[2px]" style={{ left: `${(fc.target / scale) * 100}%`, background: "var(--critical)" }} /> : null}</div><div className="w-[84px] text-right num">{fmtInt(v)}</div></div>))}
            <div className="text-[13px] ink2">Goal {fmtInt(fc.target)} (red line). Remaining to goal from forecast: <strong>{fmtInt(fc.gap_to_target)}</strong>{fc.required_extra_registrations ? <> → needs ≈{fmtInt(fc.required_extra_registrations)} more registrations ({fc.required_runrate?.toFixed(1)}/day for {fc.days_left} days)</> : null}.</div>
            <ul className="text-[12px] muted list-disc pl-4">{fc.assumptions.map((a) => <li key={a}>{a}</li>)}</ul>
          </div>
        </Panel>
      </div>
      <Panel title="Cumulative net spend vs approved budget" subtitle="Debits minus vendor credits by posting date, against the approved budget in force.">
        <div style={{ height: 240 }}>
          <ResponsiveContainer>
            <LineChart data={series} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="date" tickFormatter={fmtDateShort} minTickGap={40} />
              <YAxis width={56} tickFormatter={(v) => fmtInrK(v)} />
              <Tooltip formatter={(v: any, n: any) => [fmtInr(v), n]} labelFormatter={(l) => fmtDate(String(l))} />
              <Legend />
              <Line isAnimationActive={false} type="stepAfter" dataKey="spend" name="Net spend" stroke="var(--c2)" strokeWidth={2} dot={false} />
              {!ov.filtered && <Line isAnimationActive={false} type="stepAfter" dataKey="budget" name="Approved budget" stroke="var(--ink-3)" strokeDasharray="5 4" strokeWidth={1.5} dot={false} />}
            </LineChart>
          </ResponsiveContainer>
        </div>
      </Panel>
    </div>
  );
}

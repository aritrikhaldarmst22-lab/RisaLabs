import React, { useMemo } from "react";
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ReferenceLine } from "recharts";
import { useApp } from "../App";
import { overview, campaignPerformance, dailySeries, phaseOf } from "../lib/engine";
import { buildNudges, verdictOf, type Nudge, type Verdict } from "../lib/proactive";
import { requestFocus } from "../lib/focus";
import { Panel, StatusBadge, Delta, fmtInt, fmtInr, fmtPct, fmtDate, fmtDateShort, campaignColor } from "../components/ui";
import { useAnalyst } from "./Analyst";

const SEV = { high: "var(--critical)", medium: "var(--warn)", low: "var(--ink-3)", info: "var(--c1)" } as const;
const VERDICTS: { v: Verdict | "hold"; label: string; color: string; note: string }[] = [
  { v: "scale", label: "Scale", color: "var(--good)", note: "cost ≤ 0.8× average" },
  { v: "change", label: "Change", color: "var(--warn)", note: "conversion or budget problem" },
  { v: "stop", label: "Stop", color: "var(--critical)", note: "cost ≥ 1.4–1.5× average" },
  { v: "hold", label: "Hold", color: "var(--ink-3)", note: "near average or too little data" },
];

export function Overview() {
  const { data, ops, asOf, filters, go } = useApp();
  const { askNow } = useAnalyst();
  const ov = useMemo(() => overview(data, ops, asOf, filters), [data, ops, asOf, filters]);
  const perf = useMemo(() => campaignPerformance(data, ops, asOf, filters).filter((c) => !c.archived), [data, ops, asOf, filters]);
  const series = useMemo(() => dailySeries(data, ops, asOf, filters), [data, ops, asOf, filters]);
  const nudges = useMemo(() => buildNudges(data, ops, asOf), [data, ops, asOf]);
  const phase = phaseOf(data, asOf);
  const fc = ov.forecast, post = phase === "post_event";
  const worst = ov.funnel.filter((f) => f.unit === "people" && f.drop !== null && (f.key !== "attended" || phase !== "pre_event")).sort((a, b) => (b.drop ?? 0) - (a.drop ?? 0))[0];
  const prevLabel = worst ? ov.funnel[ov.funnel.indexOf(worst) - 1]?.label : null;
  const allIds = data.campaigns.map((c) => c.campaign_id).concat(Object.keys(ops.campaigns).filter((k) => !data.campaigns.some((c) => c.campaign_id === k)));
  const goal = ov.primary.target, regGoal = ov.funnel.find((f) => f.key === "registrations")?.target ?? null;
  const attention = nudges.filter((n) => n.kind !== "win" && (n.severity === "high" || n.severity === "medium")).slice(0, 3);
  const urgentCount = nudges.filter((n) => n.kind !== "win" && (n.severity === "high" || n.severity === "medium")).length;

  const headline = post
    ? `${fmtInt(ov.primary.actual)} unique verified external attendees${goal ? `: ${fmtPct(ov.primary.achievement)} of the ${fmtInt(goal)} goal` : ""}${worst && (worst.drop ?? 0) > 0 ? `. Biggest leak: ${prevLabel} → ${worst.label} (${fmtInt(worst.drop)} people).` : "."}`
    : phase === "during_event" ? `Event in progress: ${fmtInt(ov.primary.actual)} verified attendees so far; forecast ${fmtInt(fc.attendees_forecast)}${goal ? ` vs goal ${fmtInt(goal)}` : ""}.`
    : `Forecast ${fmtInt(fc.attendees_forecast)} attendees (range ${fmtInt(fc.low)}–${fmtInt(fc.high)})${goal ? ` vs goal ${fmtInt(goal)}` : ""}; ${fmtInt(ov.counts.registrations)} registered, ${fc.days_left} days of registration left.`;

  const groups = VERDICTS.map((g) => ({ ...g, items: perf.filter((c) => (verdictOf(c.recommendation.action) ?? "hold") === g.v).map((c) => ({ c, cost: post ? c.cpa : c.cpl })).sort((a, b) => (a.cost ?? Infinity) - (b.cost ?? Infinity)) }));

  return (
    <div className="space-y-4">
      <div>
        <div className="flex flex-wrap items-center gap-2"><h1 className="text-[24px]">Command center</h1><StatusBadge tone={post ? "neutral" : "info"}>{post ? "Post-event" : phase === "during_event" ? "Event live" : "Pre-event"}</StatusBadge>{ov.target && <span className="chip">Target: {ov.target.target_version} (from {fmtDate(ov.target.effective_at)})</span>}</div>
        <p className="text-[16px] mt-1 max-w-4xl display" style={{ fontWeight: 500 }}>{headline}</p>
      </div>

      <div className="grid gap-2.5 grid-cols-2 lg:grid-cols-4">
        <Stat label="Verified external attendees" value={fmtInt(ov.primary.actual)} progress={goal ? (post ? ov.primary.actual : fc.attendees_forecast) / goal : null} progressTone={post ? "solid" : "forecast"}
          title="Distinct external person_id with an admitted + verified check-in on or before the snapshot"
          sub={ov.filtered ? "attributed to the filtered campaigns" : post || phase === "during_event" ? (goal ? `${fmtPct(ov.primary.achievement)} of the ${fmtInt(goal)} goal · ${fmtInt(ov.primary.gap)} to go` : "no goal in force") : `forecast ${fmtInt(fc.attendees_forecast)} (${fmtInt(fc.low)}–${fmtInt(fc.high)})${goal ? ` vs goal ${fmtInt(goal)}` : ""}`}
          foot={!ov.filtered && post ? `incl. ${fmtInt(ov.counts.walk_ins)} walk-ins · unique people` : !post ? `show-up prior ${fmtPct(fc.showup, 0)} (assumption)` : undefined} />
        <Stat label="Registrations" value={fmtInt(ov.counts.registrations)} progress={regGoal ? ov.counts.registrations / regGoal : null}
          sub={regGoal ? `of the ${fmtInt(regGoal)} goal` : "unique people"} foot={<span>last 7 days <Delta v={ov.counts.registrations - ov.prev7.registrations} /></span>} />
        <Stat label="Cost per verified attendee" value={fmtInr(ov.cpa)}
          sub={ov.cpa === null ? `no attendance yet · ${fmtInr(ov.cp_reg)} per registration` : `${fmtInr(ov.cp_reg)} per registration · ${fmtInr(ov.cpl)} per identified`}
          foot={ov.cpa !== null ? `2025 net spend ÷ unique attendees` : undefined} />
        <Stat label="Budget used" value={fmtInr(ov.budget.spent)} progress={ov.budget.used} danger={ov.budget.used !== null && ov.budget.used > 1}
          sub={ov.budget.approved ? `${fmtPct(ov.budget.used)} of ${fmtInr(ov.budget.approved)} · ${fmtInr(ov.budget.remaining)} left` : "no approved budget"} foot="net of vendor credits" />
      </div>

      <div className="grid gap-4 items-start lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div className="space-y-4 min-w-0">
          <Panel title="Growth funnel" subtitle="Unique people at each stage, with the conversion and drop-off between stages." actions={<button className="btn btn-sm" onClick={() => go("trends")}>Trends →</button>}>
            <Funnel ov={ov} />
          </Panel>
        <Panel title="Registrations and attendance vs target" subtitle="Cumulative unique people. Dashed line: linear pacing to the registration goal in force (an assumption for pacing only).">
          <div style={{ height: 230 }}>
            <ResponsiveContainer>
              <LineChart data={series} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid vertical={false} />
                <XAxis dataKey="date" tickFormatter={fmtDateShort} minTickGap={40} />
                <YAxis width={48} tickFormatter={(v) => fmtInt(v)} />
                <Tooltip formatter={(v: any, n: any) => [fmtInt(v), n]} labelFormatter={(l) => fmtDate(String(l))} />
                <Legend />
                <Line isAnimationActive={false} type="monotone" dataKey="registrations" name="Registered" stroke="var(--c1)" strokeWidth={2} dot={false} />
                <Line isAnimationActive={false} type="monotone" dataKey="confirmed" name="Confirmed" stroke="var(--c3)" strokeWidth={2} dot={false} />
                <Line isAnimationActive={false} type="monotone" dataKey="attendees" name="Verified attendees" stroke="var(--ink)" strokeWidth={2} dot={false} />
                {!ov.filtered && <Line isAnimationActive={false} type="monotone" dataKey="target_regs" name="Registration pacing" stroke="var(--ink-3)" strokeDasharray="5 4" strokeWidth={1.5} dot={false} />}
                {goal && <ReferenceLine y={goal} stroke="var(--critical)" strokeDasharray="3 3" label={{ value: `Attendee goal ${fmtInt(goal)}`, position: "insideTopLeft", fill: "var(--ink-2)", fontSize: 11 }} />}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Panel>
        </div>
        <div className="space-y-4 min-w-0">
          <Panel title="Needs attention" subtitle={`Top alerts for the whole event · ${fmtDate(asOf)}`} actions={<button className="btn btn-sm" onClick={() => requestFocus("copilot", "open")}>All {urgentCount} in copilot</button>}>
            <div className="space-y-2.5">
              {attention.map((n) => <AttentionRow key={n.id} n={n} onAsk={() => askNow(n.ask, n.tool)} onOpen={() => requestFocus("copilot", "open")} />)}
              {!attention.length && <div className="muted text-[13px]">Nothing urgent at this snapshot.</div>}
            </div>
          </Panel>
          <Panel title="Scale · change · stop" subtitle={`Each campaign's rule verdict on ${post ? "cost per verified attendee" : "cost per identified person and conversion"}.`} actions={<button className="btn btn-sm" onClick={() => go("campaigns")}>Campaigns →</button>}>
            <div className="space-y-2">
              {groups.filter((g) => g.items.length || g.v !== "hold").map((g) => (
                <div key={g.v} className="flex gap-2.5 items-start">
                  <span className="chip shrink-0 justify-center" style={{ width: 64, borderColor: g.color, background: `color-mix(in srgb, ${g.color} 14%, transparent)`, color: "var(--ink)", fontWeight: 600 }}>{g.label}</span>
                  <div className="flex flex-wrap gap-1.5 min-w-0">
                    {g.items.length ? g.items.map(({ c, cost }) => (
                      <span key={c.campaign_id} className="inline-flex items-center gap-1 rounded-md border hair px-2 py-0.5 text-[12.5px]" title={c.recommendation.reason}>
                        <span className="inline-block w-2 h-2 rounded-sm" style={{ background: campaignColor(c.campaign_id, allIds) }} />{c.name}<span className="muted num">{fmtInr(cost)}</span>
                      </span>
                    )) : <span className="muted text-[13px] py-0.5">none</span>}
                  </div>
                </div>
              ))}
              <div className="text-[11.5px] muted pt-1">Thresholds: <button className="underline" onClick={() => go("data")}>Data & definitions → decision rules</button>. Attribution is not proof of incremental impact.</div>
            </div>
          </Panel>
        </div>
      </div>

    </div>
  );
}

function Stat({ label, value, sub, foot, progress, progressTone = "solid", danger, title }: { label: string; value: React.ReactNode; sub?: React.ReactNode; foot?: React.ReactNode; progress?: number | null; progressTone?: "solid" | "forecast"; danger?: boolean; title?: string }) {
  const p = progress === null || progress === undefined || !isFinite(progress) ? null : Math.max(0, progress);
  return (
    <div className="panel px-3.5 py-3" title={title} data-testid="kpi">
      <div className="text-[12.5px] ink2 font-medium">{label}</div>
      <div className="display num text-[28px] leading-tight mt-0.5" style={{ color: danger ? "var(--critical-ink)" : undefined }}>{value}</div>
      {p !== null && (
        <div className="h-1.5 rounded-full mt-1.5 overflow-hidden" style={{ background: "var(--panel-2)" }} aria-hidden>
          <div className="h-full rounded-full" style={{ width: `${Math.min(100, p * 100)}%`, background: danger || p > 1.0001 && label === "Budget used" ? "var(--critical)" : progressTone === "forecast" ? "color-mix(in srgb, var(--people) 45%, transparent)" : "var(--people)" }} />
        </div>
      )}
      {sub && <div className="text-[12.5px] ink2 mt-1.5 leading-snug">{sub}</div>}
      {foot && <div className="text-[11.5px] muted mt-0.5">{foot}</div>}
    </div>
  );
}

function AttentionRow({ n, onAsk, onOpen }: { n: Nudge; onAsk: () => void; onOpen: () => void }) {
  return (
    <div className="flex gap-2.5 items-start">
      <span className="mt-1.5 w-2 h-2 rounded-full shrink-0" style={{ background: SEV[n.severity] }} aria-label={`${n.severity} priority`} />
      <div className="min-w-0 flex-1">
        <div className="font-semibold text-[13.5px] leading-snug">{n.title}</div>
        <div className="text-[12.5px] ink2 mt-0.5" style={{ display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{n.body}</div>
        <div className="flex gap-3 mt-1 text-[12.5px]">
          <button className="underline" onClick={onAsk}>Ask AI why</button>
          <button className="underline" onClick={onOpen}>{n.task ? "Act on it" : "Details"}</button>
          {n.tracked_by && <span className="muted">tracked by {n.tracked_by}</span>}
        </div>
      </div>
    </div>
  );
}

function Funnel({ ov }: { ov: ReturnType<typeof overview> }) {
  const people = ov.funnel.filter((f) => f.unit === "people");
  const act = ov.funnel.filter((f) => f.unit === "activity");
  const max = Math.max(1, ...people.map((p) => p.value));
  const worst = [...people].filter((p) => p.drop !== null).sort((a, b) => (b.drop ?? 0) - (a.drop ?? 0))[0];
  const d7 = (s: typeof people[number]) => (s.prev !== null && s.value - s.prev !== 0 ? <span className="text-[11px] ml-1"><Delta v={s.value - s.prev} /></span> : null);
  return (
    <div className="space-y-1.5" role="table" aria-label="People funnel">
      <div className="text-[12px] muted pb-1">Reach: {act.map((a) => `${fmtInt(a.value)} ${a.label.replace("Landing-page ", "").toLowerCase()}`).join(" · ")} (activity, not people) · red markers: goals in force</div>
      {people.map((s) => (
        <div key={s.key} role="row">
          {s.conv_from_prev !== null && (
            <div className="text-[11.5px] pl-2 py-0.5" style={{ color: s === worst ? "var(--critical-ink)" : "var(--ink-3)" }}>
              ↓ {fmtPct(s.conv_from_prev)} convert · −{fmtInt(s.drop)} drop{s === worst ? " · largest drop" : ""}
            </div>
          )}
          <div className="flex items-center gap-3">
            <div className="w-[38%] sm:w-[34%] text-[13px] leading-tight" role="cell">{s.label}</div>
            <div className="flex-1 relative h-6 rounded" style={{ background: "var(--panel-2)" }} role="cell">
              <div className="absolute inset-y-0 left-0 rounded" style={{ width: `${(s.value / max) * 100}%`, background: s.key === "attended" ? "var(--ink)" : "var(--people)" }} />
              {s.target ? <div className="absolute inset-y-[-3px] w-[2px]" title={`Target ${fmtInt(s.target)}`} style={{ left: `${Math.min(100, (s.target / max) * 100)}%`, background: "var(--critical)" }} /> : null}
            </div>
            <div className="w-[96px] text-right display num text-[15px]" role="cell">{fmtInt(s.value)}{d7(s)}</div>
          </div>
        </div>
      ))}
      {!ov.filtered && <div className="flex items-center gap-3 pt-1"><div className="w-[38%] sm:w-[34%] text-[13px]">+ Walk-ins</div><div className="flex-1 text-[12px] muted">verified at the gate, no registration</div><div className="w-[96px] text-right display num text-[15px]">{fmtInt(ov.counts.walk_ins)}</div></div>}
      <div className="flex items-center gap-3 pt-1 border-t hair"><div className="w-[38%] sm:w-[34%] text-[13px] font-semibold">= Unique verified attendees</div><div className="flex-1 text-[12px] muted">{ov.primary.target ? <>goal {fmtInt(ov.primary.target)}{ov.primary.achievement !== null ? ` · ${fmtPct(ov.primary.achievement)}` : ""}</> : null}</div><div className="w-[96px] text-right display num text-[17px]">{fmtInt(ov.counts.attendees)}</div></div>
      <div className="text-[12px] muted pt-1">Leakage: {fmtInt(ov.counts.cancelled)} cancelled · {fmtInt(ov.counts.waitlisted)} waitlisted · {fmtInt(ov.counts.interested)} never confirmed · {fmtInt(ov.counts.optouts)} opted out of messages.</div>
    </div>
  );
}

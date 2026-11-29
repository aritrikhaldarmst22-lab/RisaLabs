// Proactive copilot engine. Turns the live engine output into short, evidence-tagged nudges and measures the
// before/after impact of every edit. Pure functions over (data, ops, asOf): no model call, so every number is
// reproducible, unit-tested and identical to what the dashboard and the AI analyst's tools return.
import type { CleanData } from "./pipeline";
import type { Ops, Priority } from "./types";
import { diagnose, type Insight } from "./diagnostics";
import { campaignPerformance, overview, tasksAsOf, addDays, phaseOf, type CampaignPerf } from "./engine";

export type NudgeTag = "Observed" | "Calculated" | "Inference" | "Assumption" | "Missing data";
export type NudgeView = "overview" | "campaigns" | "trends" | "tasks" | "data";
export type Verdict = "scale" | "change" | "stop";
export interface TaskDraft { title: string; description: string; campaign_id: string | null; owner_id: string | null; priority: Priority; due_date: string; next_action: string; rationale: string }
export interface ToolHint { name: string; args: Record<string, unknown> }
export interface Nudge {
  id: string;
  kind: "alert" | "opportunity" | "win" | "movement" | "execution" | "data" | "change";
  severity: "high" | "medium" | "low" | "info";
  title: string; body: string; tag: NudgeTag;
  confidence?: "high" | "medium" | "low"; caveat?: string;
  campaign_id?: string | null; verdict?: Verdict | null;
  view: NudgeView;
  /** Question handed to the AI analyst by "Ask AI why". */
  ask: string;
  /** Tool the analyst would start with; used directly when Claude is unavailable. */
  tool?: ToolHint;
  /** Pre-filled task. Never saved without the user's confirmation. */
  task?: TaskDraft;
  /** Open task that already tracks this nudge (no second draft offered). */
  tracked_by?: string | null;
  /** Change nudges: one line per recalculated metric. */
  lines?: string[];
  at?: string;
}

const N = (x: number) => Math.round(x).toLocaleString("en-IN");
const INR = (x: number | null | undefined) => (x === null || x === undefined || !isFinite(x) ? "n/a" : `₹${N(x)}`);
const SIGNED = (x: number) => `${x > 0 ? "+" : x < 0 ? "−" : "±"}${N(Math.abs(x))}`;
const PCT = (x: number) => `${(x * 100).toFixed(1)}%`;
const SEV = { high: 0, medium: 1, low: 2, info: 3 } as const;
const KIND = { alert: 0, opportunity: 1, execution: 2, movement: 3, change: 4, win: 5, data: 6 } as const;
const DUE_DAYS = { high: 2, medium: 4, low: 7, info: 7 } as const;
const firstClause = (s: string) => s.split(/[;:(]/)[0].trim();

/** Engine recommendation → the deck's scale / change / stop language. */
export function verdictOf(action: string): Verdict | null {
  if (/^(Cut|Reduce spend)/.test(action)) return "stop";
  if (/^(Fix|Run reconfirmation|Over budget)/.test(action)) return "change";
  if (/^Scale/.test(action)) return "scale";
  return null;
}
export const nudgeKey = (n: Pick<Nudge, "id" | "title">) => `${n.id}|${n.title}`;
const confOf = (n: number): Nudge["confidence"] => (n >= 300 ? "high" : n >= 100 ? "medium" : "low");

function fromInsight(i: Insight, asOf: string, perf: Map<string, CampaignPerf>, phase: string): Nudge | null {
  const camp = i.campaign_id ? perf.get(i.campaign_id) : undefined;
  const name = camp?.name ?? null;
  const verdict = camp && i.kind !== "bottleneck" && i.kind !== "reallocation" ? verdictOf(camp.recommendation.action) : null;
  const base = { id: i.id, severity: i.severity, title: i.title, body: i.detail, confidence: i.confidence, caveat: i.causal_note, campaign_id: i.campaign_id ?? null, verdict };
  const draft = (title: string, next: string): TaskDraft => ({
    title: title.slice(0, 120), description: i.detail.slice(0, 600), campaign_id: i.campaign_id ?? null, owner_id: i.owner_id ?? camp?.owner_id ?? null,
    priority: i.severity === "high" ? "high" : i.severity === "medium" ? "medium" : "low", due_date: addDays(asOf, DUE_DAYS[i.severity]),
    next_action: next.slice(0, 200),
    rationale: [i.title, ...i.evidence.slice(0, 3), i.causal_note ? `Caveat: ${i.causal_note}` : ""].filter(Boolean).join(" · ").slice(0, 600),
  });
  switch (i.kind) {
    case "bottleneck": {
      const stage = String(i.meta?.stage ?? "");
      return { ...base, kind: "alert", tag: "Observed", view: "trends",
        ask: `Explain the largest funnel drop ("${i.title}"): which campaign drives it, what evidence supports that, and what should we do first?`,
        tool: { name: "get_funnel", args: {} },
        task: draft(`${stage === "attended" ? "Show-up push" : firstClause(i.suggested_action ?? "Fix the drop-off")}${name ? `: ${name}` : ""}`, i.suggested_action ?? "Find the drop-off step and test one fix") };
    }
    case "underperformance":
      return { ...base, kind: "alert", tag: "Calculated", view: "campaigns",
        ask: `Should we scale, change or stop ${name ?? "this campaign"}? Compare its cost per outcome and show-up with the other campaigns, and say what the data cannot tell us.`,
        tool: { name: "get_campaigns", args: { sort_by: phase === "post_event" ? "cpa" : "cpl" } },
        task: draft(`Decide scale / change / stop: ${name ?? i.title}`, i.suggested_action ?? "Cut prospecting spend, keep retargeting, review in 7 days") };
    case "strength":
      return { ...base, kind: "win", tag: "Calculated", view: "campaigns",
        ask: `Can we scale ${name ?? "this campaign"}? Simulate adding ₹20,000 and give the expected gain with its range and risks.`,
        tool: i.campaign_id ? { name: "simulate_budget_change", args: { campaign_id: i.campaign_id, delta_inr: 20000 } } : { name: "get_campaigns", args: {} },
        task: draft(`Plan a capped scale test: ${name ?? i.title}`, "Add budget in one step with a spend cap and a stop rule; review after 7 days") };
    case "conversion":
      return { ...base, kind: "alert", tag: "Calculated", view: "campaigns",
        ask: `Why does ${name ?? "this campaign"} convert worse at ${i.metric.name}? Is the gap statistically solid, and what would you test first?`,
        tool: { name: "get_funnel", args: i.campaign_id ? { campaign_id: i.campaign_id } : {} },
        task: draft(`Fix ${i.metric.name}: ${name ?? ""}`.trim(), `Find where people drop at ${i.metric.name} and A/B test one fix`) };
    case "spend_anomaly":
      return { ...base, kind: "alert", tag: "Observed", view: "campaigns",
        ask: `Explain this spend alert ("${i.title}"): is it a real problem or a data artefact, and what should we do?`,
        tool: { name: "get_campaigns", args: { sort_by: "spend" } },
        task: i.id === "post-event-postings" ? undefined : draft(`Review spend: ${name ?? firstClause(i.title)}`, i.suggested_action ?? "Check the postings with finance; correct or approve them") };
    case "target_shortfall": {
      const portfolio = !i.campaign_id;
      return { ...base, kind: "alert", tag: phase === "post_event" ? "Observed" : "Assumption", view: portfolio ? "overview" : "campaigns",
        ask: portfolio ? "How far are we from the attendee goal, and which levers would close the gap at the lowest cost per attendee?" : `Why did ${name} miss its target, and is the target or the campaign the problem?`,
        tool: portfolio ? { name: "forecast_outcome", args: {} } : { name: "get_campaigns", args: {} },
        task: portfolio && phase !== "post_event" ? draft("Close the gap to the attendee goal", "Agree levers, owners and a daily registration run-rate target") : undefined };
    }
    case "reallocation": {
      const m = i.meta ?? {};
      return { ...base, kind: "opportunity", tag: "Assumption", view: "campaigns",
        ask: `${i.title}. Simulate it and give the expected net change, the range and the risks.`,
        tool: { name: "simulate_budget_change", args: { from_campaign_id: m.from, to_campaign_id: m.to, amount_inr: m.amount } },
        task: draft(`Test reallocation: ${i.title.replace(/^Reallocation option: /, "")}`, i.suggested_action ?? "Move a first tranche with a 2-week holdout") };
    }
    case "execution":
      return { ...base, kind: "execution", tag: "Observed", view: "tasks",
        ask: i.id === "overdue" ? "Which overdue tasks matter most for attendance, and who should act first?" : "Which live campaigns have no owner or next action, and what should each one's next action be?",
        tool: { name: "get_tasks", args: i.id === "overdue" ? { overdue_only: true } : {} } };
    case "data_quality":
      return { ...base, kind: "data", tag: "Observed", view: "data",
        ask: "Which data-quality issues could change our numbers, and how does the dashboard handle them?", tool: { name: "diagnose", args: {} } };
  }
  return null;
}

const P1 = (x: number | null | undefined) => (x === null || x === undefined || !isFinite(x) ? "n/a" : `${(x * 100).toFixed(1)}%`);
function metricText(i: Insight): string {
  const { value: v, benchmark: b, unit } = i.metric;
  if (v === null || v === undefined) return "";
  const f = unit === "pct" ? P1 : unit === "inr" ? INR : (x: number) => N(x);
  return b !== null && b !== undefined ? `${f(v)} vs ${f(b)}` : f(v);
}
const stripName = (title: string, name: string) => title.replace(`: ${name}`, "").replace(/^(.)/, (m) => m.toUpperCase());
const KIND_RANK: Record<string, number> = { underperformance: 0, conversion: 1, spend_anomaly: 2, target_shortfall: 3 };

/** Every nudge for the whole event at a snapshot, most urgent first. Campaign findings are grouped per campaign. */
export function buildNudges(data: CleanData, ops: Ops, asOf: string): Nudge[] {
  const phase = phaseOf(data, asOf);
  const perfList = campaignPerformance(data, ops, asOf).filter((c) => !c.archived);
  const perf = new Map(perfList.map((c) => [c.campaign_id, c]));
  let insights = diagnose(data, ops, asOf, {});
  // collapse per-posting spend spikes into one finding
  const spikes = insights.filter((i) => i.id.startsWith("spike-"));
  if (spikes.length > 1) {
    const top = [...spikes].sort((a, b) => (b.metric.value ?? 0) - (a.metric.value ?? 0))[0];
    insights = insights.filter((i) => !i.id.startsWith("spike-"));
    insights.push({ ...top, id: "spikes", campaign_id: undefined, title: `${spikes.length} spend spikes; largest ${top.title.replace(/^Spend spike: /, "")}`, detail: `${top.detail} Others: ${spikes.filter((x) => x !== top).map((x) => x.title.replace(/^Spend spike: /, "")).slice(0, 4).join("; ")}.` });
  }
  // the data-quality note repeats the post-event postings finding when that is its only warning
  // and before those postings exist at the snapshot it describes records the user cannot see yet
  const firstPost = data.daily.filter((d) => d.activity_date > data.eventEndDate).map((d) => d.activity_date).sort()[0];
  const onlyPostEvent = (i: Insight) => i.id === "dq" && i.metric.value === 1 && /after the event/.test(i.detail);
  if (insights.some((i) => i.id === "post-event-postings") || (firstPost && asOf < firstPost)) insights = insights.filter((i) => !onlyPostEvent(i));

  const isCampaignFinding = (i: Insight) => !!i.campaign_id && !["bottleneck", "reallocation", "strength"].includes(i.kind);
  const out: Nudge[] = [];
  for (const i of insights.filter((x) => !isCampaignFinding(x))) { const n = fromInsight(i, asOf, perf, phase); if (n) out.push(n); }

  // one card per campaign: its most severe finding leads, the rest become evidence lines
  const byCamp = new Map<string, Insight[]>();
  for (const i of insights.filter(isCampaignFinding)) byCamp.set(i.campaign_id!, [...(byCamp.get(i.campaign_id!) ?? []), i]);
  for (const [cid, list] of byCamp) {
    list.sort((a, b) => SEV[a.severity] - SEV[b.severity] || (KIND_RANK[a.kind] ?? 9) - (KIND_RANK[b.kind] ?? 9));
    const n = fromInsight(list[0], asOf, perf, phase);
    if (!n) continue;
    const name = perf.get(cid)?.name ?? cid;
    n.id = `camp-${cid}`;
    n.title = `${name} · ${stripName(list[0].title, name)}`;
    n.lines = list.slice(1).map((o) => { const m = metricText(o); return `${stripName(o.title, name)}${m ? ` (${m})` : ""}`; });
    if (list.length > 1) n.ask = `${name} shows ${list.length} warning signs: ${list.map((o) => stripName(o.title, name).toLowerCase()).join("; ")}. Should we scale, change or stop it? Use the data, and say what it cannot tell us.`;
    out.push(n);
  }

  // scale / change / stop verdicts the diagnostics did not already raise for that campaign
  const covered = new Set(out.filter((n) => n.campaign_id && n.kind !== "change").map((n) => `${n.campaign_id}|${n.kind === "win" ? "win" : "alert"}`));
  for (const c of perfList) {
    const v = verdictOf(c.recommendation.action);
    if (!v) continue;
    const win = v === "scale";
    if (covered.has(`${c.campaign_id}|${win ? "win" : "alert"}`)) continue;
    const n = phase === "post_event" ? c.counts.attendees_registered : c.counts.identified;
    out.push({
      id: `verdict-${c.campaign_id}`, kind: win ? "win" : "alert", severity: v === "stop" ? "high" : v === "change" ? "medium" : "info",
      title: `${c.name} · ${v === "stop" ? "Stop rule" : v === "change" ? "Change rule" : "Scale rule"}`, body: `${c.recommendation.action}. ${c.recommendation.reason}.`,
      tag: "Calculated", confidence: confOf(n), campaign_id: c.campaign_id, verdict: v, view: "campaigns",
      ask: `${c.name} triggers the ${v.toUpperCase()} rule (${c.recommendation.reason}). Is that justified by the data, and what exactly should we do?`,
      tool: { name: "get_campaigns", args: { campaign_ids: [c.campaign_id] } },
      task: {
        title: `${v === "stop" ? "Stop / reallocate" : v === "change" ? c.recommendation.action : "Scale test"}: ${c.name}`.slice(0, 120), description: `${c.recommendation.action}: ${c.recommendation.reason}.`,
        campaign_id: c.campaign_id, owner_id: c.owner_id ?? null, priority: v === "stop" ? "high" : v === "change" ? "medium" : "low", due_date: addDays(asOf, v === "stop" ? 2 : 4),
        next_action: v === "stop" ? "Pause prospecting spend and move the budget to the best-performing campaign" : v === "change" ? c.recommendation.action : "Add budget in one step with a spend cap and a stop rule",
        rationale: `Rule ${v.toUpperCase()}: ${c.recommendation.reason} (snapshot ${asOf}).`,
      },
    });
  }

  // what is working: one card listing every scale candidate, cheapest first
  const wins = out.filter((n) => n.kind === "win");
  if (wins.length > 1) {
    const cost = (n: Nudge) => { const c = n.campaign_id ? perf.get(n.campaign_id) : undefined; return (phase === "post_event" ? c?.cpa : c?.cpl) ?? Infinity; };
    wins.sort((a, b) => cost(a) - cost(b));
    const names = wins.map((n) => (n.campaign_id ? perf.get(n.campaign_id)?.name : null) ?? n.title);
    const unit = phase === "post_event" ? "per verified attendee" : "per identified person";
    const lead = wins[0];
    out.splice(0, out.length, ...out.filter((n) => n.kind !== "win"));
    out.push({
      id: "wins", kind: "win", severity: "info", tag: "Calculated", view: "campaigns", campaign_id: lead.campaign_id, verdict: "scale", confidence: lead.confidence,
      title: `Scale candidates: ${names.slice(0, 2).join(", ")}${names.length > 2 ? ` +${names.length - 2} more` : ""}`,
      body: `Lowest cost ${unit} at this snapshot. Scale in capped steps: returns diminish as spend grows.`,
      lines: wins.map((n, k) => `${names[k]}: ${INR(cost(n))} ${unit}`),
      ask: `Which of these campaigns should get more budget (${names.join(", ")}), how much, and what gain should we expect given diminishing returns?`,
      tool: { name: "get_campaigns", args: { sort_by: phase === "post_event" ? "cpa" : "cpl" } },
      task: lead.task, caveat: "Attribution uses the recorded registration source; incrementality is not measured.",
    });
  }

  // what moved this week (leading indicator) — only while registrations are still coming in
  if (phase !== "post_event") {
    const last = perfList.reduce((a, c) => a + c.trend.regs_last7, 0), prev = perfList.reduce((a, c) => a + c.trend.regs_prev7, 0);
    if (last + prev > 0) {
      const movers = perfList.map((c) => ({ c, d: c.trend.regs_last7 - c.trend.regs_prev7 })).filter((m) => m.d !== 0).sort((a, b) => Math.abs(b.d) - Math.abs(a.d)).slice(0, 2);
      const change = prev ? (last - prev) / prev : null;
      out.push({
        id: "movement", kind: "movement", severity: change !== null && change <= -0.2 ? "medium" : "info",
        title: `Registrations this week: ${N(last)} vs ${N(prev)} the week before${change !== null ? ` (${change >= 0 ? "+" : ""}${(change * 100).toFixed(0)}%)` : ""}`,
        body: movers.length ? `Biggest movers: ${movers.map((m) => `${m.c.name} ${SIGNED(m.d)} (${m.c.trend.regs_last7} vs ${m.c.trend.regs_prev7})`).join("; ")}.` : "No campaign changed pace.",
        tag: "Observed", confidence: confOf(last + prev), view: "trends",
        ask: "What is driving the change in registrations this week versus last week, by campaign? Is it pace, conversion or spend?",
        tool: { name: "get_trend", args: { metric: "registrations", granularity: "week" } },
      });
    }
  }

  // link to open tasks that already track a nudge
  const open = tasksAsOf(data, ops, asOf).visible.filter((t) => t.status_as_of !== "done");
  for (const n of out) {
    const t = open.find((x) => x.origin_ref === n.id) ?? (n.task ? open.find((x) => x.title.trim().toLowerCase() === n.task!.title.trim().toLowerCase()) : undefined);
    n.tracked_by = t?.task_id ?? null;
  }
  return out.sort((a, b) => SEV[a.severity] - SEV[b.severity] || KIND[a.kind] - KIND[b.kind]);
}

export interface Briefing { text: string; tag: NudgeTag; phase: string }
export function briefing(data: CleanData, ops: Ops, asOf: string, nudges: Nudge[]): Briefing {
  const ov = overview(data, ops, asOf), fc = ov.forecast, goal = ov.primary.target;
  const high = nudges.filter((n) => n.severity === "high").length;
  const overdue = tasksAsOf(data, ops, asOf).visible.filter((t) => t.overdue).length;
  const vsGoal = (x: number) => (goal ? ` vs goal ${N(goal)} (${PCT(x / goal)})` : "");
  const head = ov.phase === "post_event" ? `${N(ov.primary.actual)} verified attendees${vsGoal(ov.primary.actual)}`
    : ov.phase === "during_event" ? `${N(ov.primary.actual)} verified so far; forecast ${N(fc.attendees_forecast)}${vsGoal(fc.attendees_forecast)}`
    : `Forecast ${N(fc.attendees_forecast)} attendees (range ${N(fc.low)}–${N(fc.high)})${vsGoal(fc.attendees_forecast)}; ${N(ov.counts.registrations)} registered with ${fc.days_left} days to go`;
  return { text: `${head}. ${high} high-priority alert${high === 1 ? "" : "s"}, ${overdue} overdue task${overdue === 1 ? "" : "s"}.`, tag: ov.phase === "pre_event" ? "Assumption" : "Observed", phase: ov.phase };
}

// ---------------- before / after impact of an edit ----------------
export interface Pulse {
  asOf: string; phase: string; outcome: number; registrations: number; spend: number; budget_used: number | null; overdue: number; open: number;
  camps: Record<string, { name: string; action: string; cost: number | null; budget: number | null; status: string }>;
  alerts: Record<string, string>;
}
export function pulse(data: CleanData, ops: Ops, asOf: string): Pulse {
  const ov = overview(data, ops, asOf);
  const camps: Pulse["camps"] = {};
  for (const c of campaignPerformance(data, ops, asOf)) camps[c.campaign_id] = { name: c.name, action: c.recommendation.action, cost: ov.phase === "post_event" ? c.cpa : c.cpl, budget: c.budget_inr ?? null, status: c.archived ? "archived" : c.status };
  const tv = tasksAsOf(data, ops, asOf).visible;
  const alerts: Record<string, string> = {};
  for (const i of diagnose(data, ops, asOf, {})) if (i.severity === "high" || i.severity === "medium") alerts[i.id] = i.title;
  return { asOf, phase: ov.phase, outcome: ov.phase === "post_event" ? ov.primary.actual : ov.forecast.attendees_forecast, registrations: ov.counts.registrations, spend: ov.counts.spend, budget_used: ov.budget.used,
    overdue: tv.filter((t) => t.overdue).length, open: tv.filter((t) => t.status_as_of !== "done").length, camps, alerts };
}

export function diffPulse(a: Pulse, b: Pulse): string[] {
  if (a.asOf !== b.asOf) return [];
  const L: string[] = [];
  const outcomeLabel = b.phase === "post_event" ? "Verified attendees" : "Forecast attendees";
  if (Math.round(a.outcome) !== Math.round(b.outcome)) L.push(`${outcomeLabel}: ${N(a.outcome)} → ${N(b.outcome)} (${SIGNED(b.outcome - a.outcome)})`);
  if (a.registrations !== b.registrations) L.push(`Registrations: ${N(a.registrations)} → ${N(b.registrations)} (${SIGNED(b.registrations - a.registrations)})`);
  if (Math.round(a.spend) !== Math.round(b.spend)) L.push(`Spend: ${INR(a.spend)} → ${INR(b.spend)}${b.budget_used !== null ? ` (${PCT(b.budget_used)} of budget)` : ""}`);
  const unit = b.phase === "post_event" ? "cost per attendee" : "cost per identified person";
  for (const id of new Set([...Object.keys(a.camps), ...Object.keys(b.camps)])) {
    const x = a.camps[id], y = b.camps[id];
    if (!x && y) { L.push(`New campaign: ${y.name} (${id})`); continue; }
    if (x && !y) { L.push(`Removed: ${x.name} (${id})`); continue; }
    if (!x || !y) continue;
    if (x.status !== y.status) L.push(`${y.name}: status ${x.status} → ${y.status}`);
    if (x.budget !== y.budget) L.push(`${y.name}: budget ${INR(x.budget)} → ${INR(y.budget)}`);
    if (x.cost !== null && y.cost !== null && Math.round(x.cost) !== Math.round(y.cost)) L.push(`${y.name}: ${unit} ${INR(x.cost)} → ${INR(y.cost)}`);
    else if ((x.cost === null) !== (y.cost === null)) L.push(`${y.name}: ${unit} ${INR(x.cost)} → ${INR(y.cost)}`);
    if (x.action !== y.action) L.push(`${y.name}: recommendation “${x.action}” → “${y.action}”`);
  }
  if (a.overdue !== b.overdue) L.push(`Overdue tasks: ${a.overdue} → ${b.overdue}`);
  if (a.open !== b.open) L.push(`Open tasks: ${a.open} → ${b.open}`);
  for (const [id, t] of Object.entries(b.alerts)) if (!a.alerts[id]) L.push(`New alert: ${t}`);
  for (const [id, t] of Object.entries(a.alerts)) if (!b.alerts[id]) L.push(`Cleared: ${t}`);
  return L;
}

const VIEW_OF_ENTITY: Record<string, NudgeView> = { campaigns: "campaigns", entries: "campaigns", tasks: "tasks", targets: "data", owners: "data", settings: "data" };
export function changeNudge(before: Pulse, after: Pulse, summary: string, entity: string, at = new Date().toISOString()): Nudge {
  const lines = diffPulse(before, after);
  const material = lines.some((l) => !/^(Open tasks|Overdue tasks)/.test(l));
  return {
    id: `change-${at}`, kind: "change", severity: lines.some((l) => l.startsWith("New alert")) ? "medium" : "info", at,
    title: `Recalculated after: ${summary}`,
    body: lines.length ? (material ? "Every view and the AI analyst now use these numbers." : "Task tracking updated; event KPIs unchanged.")
      : `No KPI, forecast or alert changed at the ${after.asOf} snapshot. If the edit is dated after the snapshot, move the snapshot date to see it.`,
    lines: lines.slice(0, 8).concat(lines.length > 8 ? [`+${lines.length - 8} more changes`] : []),
    tag: "Calculated", view: VIEW_OF_ENTITY[entity] ?? "overview",
    ask: `What changed after "${summary}", and does it change what we should do next?`, tool: { name: "get_recent_changes", args: { limit: 5 } },
  };
}

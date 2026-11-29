// Tool functions the AI analyst can call. Each wraps the SAME engine used by the dashboard,
// reads live application state at call time, and returns compact JSON. Arithmetic happens here, not in the model.
import type { CleanData } from "../lib/pipeline";
import type { Ops, Filters, Priority } from "../lib/types";
import { overview, campaignPerformance, dailySeries, forecast, simulateBudgetChange, tasksAsOf, ownerWorkload, campaignsWithoutOwnerOrNextAction, queryRecords, lookupEntity, mergedCampaigns, allOwners, wilson, addDays, hasFilter, QUERY_TABLES, allTargetVersions } from "../lib/engine";
import { diagnose, actionCandidates } from "../lib/diagnostics";

export interface ToolCtx { data: CleanData; ops: Ops; asOf: string; filters: Filters }
export interface Proposal { proposal_id: string; title: string; description: string; campaign_id: string | null; owner_id: string | null; priority: Priority; due_date: string; next_action: string; rationale: string; status: "pending" | "saved" | "discarded"; saved_task_id?: string }
export interface ToolHooks { onProposal: (p: Proposal) => void; onCall?: (name: string, input: unknown) => void; onResult?: (name: string, output: unknown, error?: string) => void }

const r0 = (x: number | null | undefined) => (x === null || x === undefined || !isFinite(x) ? null : Math.round(x));
const r1 = (x: number | null | undefined) => (x === null || x === undefined || !isFinite(x) ? null : Math.round(x * 10) / 10);
const pc = (x: number | null | undefined) => (x === null || x === undefined || !isFinite(x) ? null : Math.round(x * 1000) / 10); // percent with 1 dp

function resolveAsOf(ctx: ToolCtx, v: unknown): string {
  if (v === undefined || v === null || v === "") return ctx.asOf;
  const s = String(v).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) throw new Error(`as_of must be YYYY-MM-DD, got '${v}'`);
  if (s < ctx.data.historyStart || s > ctx.data.historyEnd) throw new Error(`as_of ${s} is outside the data coverage ${ctx.data.historyStart}..${ctx.data.historyEnd}`);
  return s;
}
function scopeOf(ctx: ToolCtx, input: any): { filters: Filters; scope: string } {
  if (input?.ignore_ui_filters || !hasFilter(ctx.filters)) return { filters: {}, scope: "whole event (no filters)" };
  const f = ctx.filters;
  return { filters: f, scope: `UI filters: ${[f.campaign_ids?.length ? `campaigns=${f.campaign_ids.join(",")}` : "", f.channel ? `channel=${f.channel}` : "", f.owner_id ? `owner=${f.owner_id}` : "", f.status ? `status=${f.status}` : "", f.segment ? `segment=${f.segment}` : ""].filter(Boolean).join("; ")} (walk-ins excluded)` };
}
function campaignIdOrThrow(ctx: ToolCtx, id: unknown): string {
  const s = String(id ?? "").trim();
  const all = mergedCampaigns(ctx.data, ctx.ops, ctx.asOf);
  const hit = all.find((c) => c.campaign_id.toLowerCase() === s.toLowerCase());
  if (hit) return hit.campaign_id;
  const byName = all.filter((c) => c.name.toLowerCase() === s.toLowerCase());
  if (byName.length === 1) return byName[0].campaign_id;
  throw new Error(`Unknown campaign '${s}'. Use a campaign_id from: ${all.map((c) => `${c.campaign_id}=${c.name}`).join(", ")}`);
}
const ufilt = { type: "boolean", description: "true = whole event regardless of the dashboard's active filters" };
const asOfProp = { type: "string", description: "Snapshot date YYYY-MM-DD (end of day IST). Omit to use the dashboard's current snapshot." };

export function buildTools(get: () => ToolCtx, hooks: ToolHooks) {
  const wrap = (name: string, fn: (input: any, ctx: ToolCtx) => unknown) => async (input: any) => {
    hooks.onCall?.(name, input);
    try { const out = fn(input ?? {}, get()); hooks.onResult?.(name, out); return out; }
    catch (e: any) { hooks.onResult?.(name, null, String(e?.message ?? e)); throw e; }
  };
  return [
    {
      name: "get_overview", description: "Headline KPIs for a snapshot: verified unique external attendees vs goal, gap, forecast, budget used/remaining, cost per attendee, conversion, target version in force, phase (pre/during/post event), data-quality notes. Start here for 'how are we doing' questions.",
      inputSchema: { type: "object", properties: { as_of: asOfProp, ignore_ui_filters: ufilt } },
      execute: wrap("get_overview", (i, ctx) => {
        const asOf = resolveAsOf(ctx, i.as_of); const { filters, scope } = scopeOf(ctx, i);
        const o = overview(ctx.data, ctx.ops, asOf, filters);
        return {
          as_of: `${asOf} end of day IST`, data_window: `${ctx.data.historyStart}..${asOf}`, phase: o.phase, scope, event: `${ctx.data.eventStartDate}..${ctx.data.eventEndDate} (CampusFest 2025, synthetic data)`,
          target_version: o.target ? { name: o.target.target_version, effective_at: o.target.effective_at, origin: o.target.origin, attendee_goal: o.target.attendee_goal, registration_goal: o.target.registration_goal, identified_goal: o.target.identified_goal, budget_inr: o.target.budget_inr } : null,
          primary_outcome: { metric: "unique verified external attendees (admitted+verified check-in, person_type=external, distinct person_id)", actual: o.primary.actual, of_which_walk_ins: o.counts.walk_ins, goal: o.primary.target, achievement_pct: pc(o.primary.achievement), gap: o.primary.gap },
          registrations: { gross_people: o.counts.registrations, goal: o.target?.registration_goal ?? null, confirmed: o.counts.confirmed, interested: o.counts.interested, waitlisted: o.counts.waitlisted, cancelled: o.counts.cancelled },
          identified_people: { via_campaigns: o.counts.identified, walk_in_identities: o.counts.identified_walkin, goal: o.target?.identified_goal ?? null },
          budget: { approved_inr: o.budget.approved, spent_net_inr: o.budget.spent, remaining_inr: o.budget.remaining, used_pct: pc(o.budget.used), sum_of_campaign_budgets_inr: o.budget.campaign_budgets },
          efficiency: { cost_per_verified_attendee_inr: r0(o.cpa), cost_per_attributed_attendee_inr: r0(o.cpa_attributed), cost_per_registration_inr: r0(o.cp_reg), cost_per_identified_person_inr: r0(o.cpl), identified_to_attended_pct: pc(o.overall_conversion) },
          forecast: { attendees: r0(o.forecast.attendees_forecast), low: r0(o.forecast.low), high: r0(o.forecast.high), method: o.forecast.method, assumptions: o.forecast.assumptions },
          last_7_days: { new_registrations: o.counts.registrations - o.prev7.registrations, new_identified: o.counts.identified - o.prev7.identified, spend_inr: o.counts.spend - o.prev7.spend, new_attendees: o.counts.attendees - o.prev7.attendees },
          data_quality: ctx.data.dq.issues.map((x) => `${x.severity}: ${x.message}`),
        };
      }),
    },
    {
      name: "get_funnel", description: "Funnel stages with counts, stage-to-stage conversion, drop-off count and %, comparison with a previous snapshot (compare_days earlier) and with targets. People stages are unique people; impressions/sessions are anonymous activity and must not be mixed with people.",
      inputSchema: { type: "object", properties: { as_of: asOfProp, campaign_id: { type: "string", description: "Optional campaign_id for a single-campaign funnel" }, compare_days: { type: "number", description: "Compare with the snapshot this many days earlier (default 7)" }, ignore_ui_filters: ufilt } },
      execute: wrap("get_funnel", (i, ctx) => {
        const asOf = resolveAsOf(ctx, i.as_of); let { filters, scope } = scopeOf(ctx, i);
        if (i.campaign_id) { const id = campaignIdOrThrow(ctx, i.campaign_id); filters = { campaign_ids: [id] }; scope = `campaign ${id}`; }
        const days = Math.max(1, Math.min(90, Number(i.compare_days) || 7));
        const prevDate = addDays(asOf, -days);
        const o = overview(ctx.data, ctx.ops, asOf, filters); const p = prevDate >= ctx.data.historyStart ? overview(ctx.data, ctx.ops, prevDate, filters) : null;
        return {
          as_of: asOf, compared_with: p ? prevDate : null, scope, phase: o.phase,
          stages: o.funnel.map((s, idx) => ({ stage: s.label, unit: s.unit, value: s.value, previous_value: p ? p.funnel[idx].value : null, change: p ? s.value - p.funnel[idx].value : null, conversion_from_previous_pct: pc(s.conv_from_prev), drop_off: s.drop, drop_off_pct: pc(s.drop_pct), target: s.target, note: s.note })),
          walk_in_attendees: o.counts.walk_ins, total_unique_attendees: o.counts.attendees,
          leakage_detail: { cancelled: o.counts.cancelled, waitlisted: o.counts.waitlisted, never_confirmed_interested: o.counts.interested, opted_out_people: o.counts.optouts },
        };
      }),
    },
    {
      name: "get_campaigns", description: "Campaign table: channel, owner, status, budget & targets (planning values), spend, identified, registrations, confirmed, attendees, conversion rates with 95% CIs, cost per identified/registration/attendee, last-7 vs previous-7-day trend and the rule-based recommendation. Use for rankings and comparisons (pass campaign_ids to compare specific ones).",
      inputSchema: { type: "object", properties: { as_of: asOfProp, campaign_ids: { type: "array", items: { type: "string" } }, sort_by: { type: "string", enum: ["cpa", "cpl", "spend", "registrations", "attendees", "reg_to_att", "id_to_reg"] }, include_archived: { type: "boolean" }, ignore_ui_filters: ufilt } },
      execute: wrap("get_campaigns", (i, ctx) => {
        const asOf = resolveAsOf(ctx, i.as_of); const { filters, scope } = scopeOf(ctx, i);
        const f: Filters = { ...filters, include_archived: !!i.include_archived };
        if (Array.isArray(i.campaign_ids) && i.campaign_ids.length) f.campaign_ids = i.campaign_ids.map((x: unknown) => campaignIdOrThrow(ctx, x));
        let rows = campaignPerformance(ctx.data, ctx.ops, asOf, f);
        const key = String(i.sort_by ?? "");
        const val = (r: any) => key === "cpa" ? r.cpa ?? r.cpa_forecast : key === "cpl" ? r.cpl : key === "spend" ? r.counts.spend : key === "registrations" ? r.counts.registrations : key === "attendees" ? r.counts.attendees_registered : key === "reg_to_att" ? r.rates.reg_to_att : key === "id_to_reg" ? r.rates.id_to_reg : null;
        if (key) rows = [...rows].sort((a, b) => (val(a) ?? Infinity) - (val(b) ?? Infinity));
        return {
          as_of: asOf, scope, note: "Campaign budgets and targets are planning values (seeded assumptions unless edited in the app). Attendance is attributed to the registration's recorded source campaign; attribution is not incrementality.",
          campaigns: rows.map((r) => {
            const k = r.counts; const ci = (a: number, b: number) => { const w = wilson(a, b); return w ? [pc(w[0]), pc(w[1])] : null; };
            return {
              campaign_id: r.campaign_id, name: r.name, channel: r.channel, segment: r.segment, owner_id: r.owner_id, owner_name: r.owner_name, status: r.status, origin: r.origin,
              budget_inr: r.budget_inr, target_registrations: r.target_registrations, target_attendees: r.target_attendees,
              spend_inr: k.spend, budget_used_pct: pc(r.budget_used), identified: k.identified, registrations: k.registrations, confirmed: k.confirmed, cancelled: k.cancelled, attendees: k.attendees_registered,
              id_to_reg_pct: pc(r.rates.id_to_reg), id_to_reg_ci: ci(k.registrations, k.identified), reg_to_conf_pct: pc(r.rates.reg_to_conf), conf_to_att_pct: pc(r.rates.conf_to_att), reg_to_att_pct: pc(r.rates.reg_to_att), reg_to_att_ci: ci(k.attendees_registered, k.registrations),
              cost_per_identified_inr: r0(r.cpl), cost_per_registration_inr: r0(r.cp_reg), cost_per_attendee_inr: r0(r.cpa), forecast_cost_per_attendee_inr: r0(r.cpa_forecast),
              spend_share_pct: pc(r.spend_share), outcome_share_pct: pc(r.outcome_share), target_attendee_achievement_pct: pc(r.att_target_pct),
              last7: { registrations: r.trend.regs_last7, prev7: r.trend.regs_prev7, spend_inr: r.trend.spend_last7, direction: r.trend.direction },
              manual_entries: k.manual.entries ? k.manual : undefined, recommendation: `${r.recommendation.action}: ${r.recommendation.reason}`,
            };
          }),
        };
      }),
    },
    {
      name: "get_trend", description: "Time series for one metric (registrations, identified, confirmed, attendees, spend, impressions, sessions), daily or weekly, cumulative or per-period, optionally for one campaign.",
      inputSchema: { type: "object", properties: { metric: { type: "string", enum: ["registrations", "identified", "confirmed", "attendees", "spend", "impressions", "sessions"] }, campaign_id: { type: "string" }, from: { type: "string" }, to: { type: "string" }, granularity: { type: "string", enum: ["day", "week"] }, cumulative: { type: "boolean" }, ignore_ui_filters: ufilt }, required: ["metric"] },
      execute: wrap("get_trend", (i, ctx) => {
        const to = resolveAsOf(ctx, i.to); const from = i.from ? resolveAsOf(ctx, i.from) : ctx.data.historyStart;
        let { filters, scope } = scopeOf(ctx, i);
        if (i.campaign_id) { const id = campaignIdOrThrow(ctx, i.campaign_id); filters = { campaign_ids: [id] }; scope = `campaign ${id}`; }
        const s = dailySeries(ctx.data, ctx.ops, to, filters).filter((p) => p.date >= from);
        const m = String(i.metric);
        const per: Record<string, (p: any, prev: any) => number> = {
          registrations: (p, q) => p.registrations - (q?.registrations ?? 0), identified: (p, q) => p.identified - (q?.identified ?? 0), confirmed: (p, q) => p.confirmed - (q?.confirmed ?? 0),
          attendees: (p, q) => p.attendees - (q?.attendees ?? 0), spend: (p) => p.spend_day, impressions: (p) => p.impressions_day, sessions: (p) => p.sessions_day,
        };
        if (!per[m]) throw new Error("metric must be one of " + Object.keys(per).join(", "));
        const full = dailySeries(ctx.data, ctx.ops, to, filters);
        const prevOf = (d: string) => full.find((x) => x.date === addDays(d, -1));
        let pts = s.map((p) => ({ date: p.date, value: per[m](p, prevOf(p.date)) }));
        if (i.granularity === "week" || pts.length > 60) {
          const w = new Map<string, number>(); for (const p of pts) { const d = new Date(`${p.date}T00:00:00Z`).getUTCDay(); const k = addDays(p.date, -((d + 6) % 7)); w.set(k, (w.get(k) || 0) + p.value); }
          pts = [...w.entries()].map(([date, value]) => ({ date: `week of ${date}`, value }));
        }
        if (i.cumulative) { let c = 0; pts = pts.map((p) => ({ ...p, value: (c += p.value) })); }
        return { metric: m, unit: ["impressions", "sessions"].includes(m) ? "anonymous activity events" : m === "spend" ? "INR net posted" : "unique people", scope, from, to, points: pts };
      }),
    },
    {
      name: "diagnose", description: "Automated diagnosis: largest funnel bottleneck and the campaign driving it, strongest and underperforming campaigns, statistically tested conversion gaps, abnormal spend (over budget, spikes, spend-vs-outcome imbalance, post-event postings), target shortfalls, a quantified reallocation option, overdue execution. Each item has evidence, date range, confidence and causal caveat.",
      inputSchema: { type: "object", properties: { as_of: asOfProp, campaign_id: { type: "string" }, ignore_ui_filters: ufilt } },
      execute: wrap("diagnose", (i, ctx) => {
        const asOf = resolveAsOf(ctx, i.as_of); const { filters, scope } = scopeOf(ctx, i);
        let ins = diagnose(ctx.data, ctx.ops, asOf, filters);
        if (i.campaign_id) { const id = campaignIdOrThrow(ctx, i.campaign_id); ins = ins.filter((x) => !x.campaign_id || x.campaign_id === id); }
        return { as_of: asOf, scope, insights: ins.map((x) => ({ id: x.id, kind: x.kind, severity: x.severity, title: x.title, detail: x.detail, metric: x.metric, campaign_id: x.campaign_id, owner_id: x.owner_id, evidence: x.evidence.slice(0, 8), suggested_action: x.suggested_action, confidence: x.confidence, causal_note: x.causal_note, date_range: x.date_range })) };
      }),
    },
    {
      name: "forecast_outcome", description: "Forecast of final unique verified external attendees with low/high range and every assumption; optional what-if overrides for show-up rate or walk-in share (not saved). After the event it returns observed actuals.",
      inputSchema: { type: "object", properties: { as_of: asOfProp, showup_rate: { type: "number", description: "0-1, overrides the show-up prior for this answer only" }, walkin_share: { type: "number" }, ignore_ui_filters: ufilt } },
      execute: wrap("forecast_outcome", (i, ctx) => {
        const asOf = resolveAsOf(ctx, i.as_of); const { filters, scope } = scopeOf(ctx, i);
        const over: any = {}; if (i.showup_rate !== undefined) over.showup_prior = Math.min(1, Math.max(0, Number(i.showup_rate))); if (i.walkin_share !== undefined) over.walkin_share = Math.min(0.5, Math.max(0, Number(i.walkin_share)));
        const f = forecast(ctx.data, ctx.ops, asOf, filters, over);
        return { as_of: asOf, scope, ...f, registrations_forecast: r1(f.registrations_forecast), confirmed_forecast: r1(f.confirmed_forecast), attendees_forecast: r0(f.attendees_forecast), low: r0(f.low), high: r0(f.high), runrate_per_day: r1(f.runrate_per_day), required_extra_registrations: r0(f.required_extra_registrations), required_runrate: r1(f.required_runrate) };
      }),
    },
    {
      name: "simulate_budget_change", description: "Scenario: effect of changing a campaign's budget by delta_inr, or moving amount_inr from one campaign to another, using a diminishing-returns curve (outcome ∝ spend^beta) on observed campaign results. Returns central estimate, range (beta 0.5-0.85), marginal cost and warnings. A planning estimate, not a causal prediction.",
      inputSchema: { type: "object", properties: { campaign_id: { type: "string" }, delta_inr: { type: "number" }, from_campaign_id: { type: "string" }, to_campaign_id: { type: "string" }, amount_inr: { type: "number" }, beta: { type: "number" }, as_of: asOfProp } },
      execute: wrap("simulate_budget_change", (i, ctx) => {
        const asOf = resolveAsOf(ctx, i.as_of); const beta = i.beta !== undefined ? Math.min(0.95, Math.max(0.3, Number(i.beta))) : undefined;
        const fmt = (s: ReturnType<typeof simulateBudgetChange>) => ({ ...s, base_outcome: r1(s.base_outcome), new_outcome: r1(s.new_outcome), delta_outcome: r1(s.delta_outcome), delta_low: r1(s.delta_low), delta_high: r1(s.delta_high), marginal_cost: r0(s.marginal_cost), new_cost_per_outcome: r0(s.new_cost_per_outcome) });
        if (i.from_campaign_id && i.to_campaign_id) {
          const amt = Math.abs(Number(i.amount_inr) || 0); if (!amt) throw new Error("amount_inr required");
          const a = simulateBudgetChange(ctx.data, ctx.ops, asOf, campaignIdOrThrow(ctx, i.from_campaign_id), -amt, beta), b = simulateBudgetChange(ctx.data, ctx.ops, asOf, campaignIdOrThrow(ctx, i.to_campaign_id), amt, beta);
          return { as_of: asOf, type: "reallocation", amount_inr: amt, from: fmt(a), to: fmt(b), net_delta_outcome: r1(a.delta_outcome + b.delta_outcome), net_range: [r1(a.delta_high + b.delta_low), r1(a.delta_low + b.delta_high)] };
        }
        if (!i.campaign_id) throw new Error("Provide campaign_id + delta_inr, or from_campaign_id + to_campaign_id + amount_inr");
        return { as_of: asOf, type: "single", ...fmt(simulateBudgetChange(ctx.data, ctx.ops, asOf, campaignIdOrThrow(ctx, i.campaign_id), Number(i.delta_inr) || 0, beta)) };
      }),
    },
    {
      name: "get_tasks", description: "Tasks as of the snapshot (overdue relative to the snapshot date), owner workload (open, overdue, high-priority, blocked tasks plus each owner's campaign results) and campaigns lacking an owner or a next action.",
      inputSchema: { type: "object", properties: { owner_id: { type: "string" }, campaign_id: { type: "string" }, status: { type: "string", enum: ["todo", "in_progress", "blocked", "done"] }, priority: { type: "string", enum: ["high", "medium", "low"] }, overdue_only: { type: "boolean" }, as_of: asOfProp } },
      execute: wrap("get_tasks", (i, ctx) => {
        const asOf = resolveAsOf(ctx, i.as_of);
        const { visible, hidden_future } = tasksAsOf(ctx.data, ctx.ops, asOf);
        let t = visible;
        if (i.owner_id) t = t.filter((x) => x.owner_id === String(i.owner_id)); if (i.campaign_id) t = t.filter((x) => x.campaign_id === campaignIdOrThrow(ctx, i.campaign_id));
        if (i.status) t = t.filter((x) => x.status_as_of === i.status); if (i.priority) t = t.filter((x) => x.priority === i.priority); if (i.overdue_only) t = t.filter((x) => x.overdue);
        return {
          as_of: asOf, tasks_created_after_snapshot_hidden: hidden_future,
          tasks: t.sort((a, b) => (a.due_date < b.due_date ? -1 : 1)).slice(0, 40).map((x) => ({ task_id: x.task_id, title: x.title, campaign_id: x.campaign_id, campaign: x.campaign_name, owner_id: x.owner_id, owner: x.owner_name, priority: x.priority, status: x.status_as_of, due_date: x.due_date, overdue: x.overdue, days_to_due: x.days_to_due, next_action: x.next_action, source: x.source })),
          owner_workload: ownerWorkload(ctx.data, ctx.ops, asOf).map((o) => ({ ...o, cpa: r0(o.cpa) })),
          campaigns_missing_owner_or_next_action: campaignsWithoutOwnerOrNextAction(ctx.data, ctx.ops, asOf),
        };
      }),
    },
    {
      name: "recommend_actions", description: "Deterministic, evidence-backed action candidates derived from the diagnostics (what to scale, fix, cut or unblock), each with priority, owner, campaign, confidence and caveat. Use before recommending; explain and prioritise them, do not invent new numbers.",
      inputSchema: { type: "object", properties: { as_of: asOfProp } },
      execute: wrap("recommend_actions", (i, ctx) => ({ as_of: resolveAsOf(ctx, i.as_of), candidates: actionCandidates(ctx.data, ctx.ops, resolveAsOf(ctx, i.as_of)) })),
    },
    {
      name: "query_records", description: `Count or sum cleaned source records at a snapshot for questions other tools do not cover. Tables and fields: ${Object.entries(QUERY_TABLES).map(([t, s]) => `${t}(${s.fields.join(",")})`).join("; ")}. metric: 'count' | 'count_distinct:<field>' | 'sum:<field>'. Filters: [{field, op: eq|neq|in|contains|gte|lte|is_null|not_null, value}]. Records after the snapshot are excluded automatically. registrations.latest_status is the status as of the snapshot.`,
      inputSchema: { type: "object", properties: { table: { type: "string", enum: Object.keys(QUERY_TABLES) }, filters: { type: "array", items: { type: "object", properties: { field: { type: "string" }, op: { type: "string" }, value: {} }, required: ["field", "op"] } }, metric: { type: "string" }, group_by: { type: "string" }, as_of: asOfProp }, required: ["table"] },
      execute: wrap("query_records", (i, ctx) => queryRecords(ctx.data, resolveAsOf(ctx, i.as_of), String(i.table), Array.isArray(i.filters) ? i.filters : [], i.metric ? String(i.metric) : "count", i.group_by ? String(i.group_by) : undefined)),
    },
    {
      name: "lookup_entity", description: "Find campaigns, owners or people by name or ID. Names are labels, not identities: several people can share a name; always report and use IDs.",
      inputSchema: { type: "object", properties: { query: { type: "string" } }, required: ["query"] },
      execute: wrap("lookup_entity", (i, ctx) => ({ ...lookupEntity(ctx.data, ctx.ops, ctx.asOf, String(i.query ?? "")), owners_all: allOwners(ctx.data, ctx.ops) })),
    },
    {
      name: "get_recent_changes", description: "Edits made in the Growth Center (campaign/target/budget/status changes, new campaigns, result entries, task changes) from the audit log, plus target versions. Use for 'what changed' questions about application data.",
      inputSchema: { type: "object", properties: { limit: { type: "number" } } },
      execute: wrap("get_recent_changes", (i, ctx) => ({ audit: ctx.ops.audit.slice(0, Math.min(40, Number(i.limit) || 20)).map((a) => ({ at: a.at, action: a.action, entity: a.entity, id: a.entity_id, summary: a.summary, saved_to: a.mode })), target_versions: allTargetVersions(ctx.data, ctx.ops), manual_result_entries: Object.values(ctx.ops.entries).map((e) => ({ entry_id: e.entry_id, campaign_id: e.campaign_id, date: e.date, spend_inr: e.spend_inr, identified: e.identified, registrations: e.registrations, confirmed: e.confirmed, attendees: e.attendees, note: e.note })) })),
    },
    {
      name: "propose_task", description: "Propose ONE task for the user to review. It is NOT saved: the user must click Confirm on the card. Call only when the user asks for a task/action item or agrees to create one. Use a real owner_id and campaign_id.",
      inputSchema: { type: "object", properties: { title: { type: "string" }, description: { type: "string" }, campaign_id: { type: "string" }, owner_id: { type: "string" }, priority: { type: "string", enum: ["high", "medium", "low"] }, due_date: { type: "string", description: "YYYY-MM-DD" }, next_action: { type: "string" }, rationale: { type: "string", description: "The evidence behind the task" } }, required: ["title", "priority", "due_date", "next_action", "rationale"] },
      execute: wrap("propose_task", (i, ctx) => {
        const owners = allOwners(ctx.data, ctx.ops);
        const owner = i.owner_id ? owners.find((o) => o.owner_id === String(i.owner_id) || o.owner_name.toLowerCase() === String(i.owner_id).toLowerCase()) : null;
        if (i.owner_id && !owner) throw new Error(`Unknown owner '${i.owner_id}'. Owners: ${owners.map((o) => `${o.owner_id}=${o.owner_name}`).join(", ")}`);
        const cid = i.campaign_id ? campaignIdOrThrow(ctx, i.campaign_id) : null;
        const due = String(i.due_date ?? "").slice(0, 10); if (!/^\d{4}-\d{2}-\d{2}$/.test(due)) throw new Error("due_date must be YYYY-MM-DD");
        const p: Proposal = { proposal_id: `P-${Date.now().toString(36)}`, title: String(i.title).slice(0, 140), description: String(i.description ?? "").slice(0, 800), campaign_id: cid, owner_id: owner?.owner_id ?? null, priority: (["high", "medium", "low"].includes(i.priority) ? i.priority : "medium") as Priority, due_date: due, next_action: String(i.next_action).slice(0, 200), rationale: String(i.rationale).slice(0, 800), status: "pending" };
        hooks.onProposal(p);
        return { proposal_id: p.proposal_id, status: "awaiting_user_confirmation", note: "Shown to the user as a card. NOT saved until the user clicks Confirm. Do not say it was created or saved." };
      }),
    },
  ];
}

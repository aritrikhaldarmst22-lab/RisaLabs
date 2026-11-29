// AI Growth Analyst runner: standing rules + live context + tool loop through the artifact's `sample` capability.
import type { ToolCtx, Proposal } from "./tools";
import { buildTools } from "./tools";
import { overview, mergedCampaigns, allOwners, hasFilter } from "../lib/engine";

export interface ToolTrace { name: string; input: unknown; output?: unknown; error?: string; ms?: number }
export interface ChatMsg { id: string; role: "user" | "assistant"; content: string; traces?: ToolTrace[]; proposals?: string[]; error?: string; mode?: string; asOf?: string; pending?: boolean }

const KNOWN_GAPS = [
  "attendee demographics (age, gender, college name, home area, distance travelled)",
  "ticket price or revenue; sponsorship cash (separate sponsor dataset, not loaded)",
  "reasons for no-shows, cancellations or waitlisting; satisfaction / NPS",
  "exit times or dwell time at the venue; session-level attendance inside the festival",
  "per-creative or per-audience ad results below campaign/day level; cost per message",
  "causal or holdout (incrementality) tests; competitor events; weather",
  "campaign-level budgets and targets in the source (the app's values are planning assumptions unless edited)",
];

export function systemRules(ctx: ToolCtx): string {
  const o = overview(ctx.data, ctx.ops, ctx.asOf, {});
  const camps = mergedCampaigns(ctx.data, ctx.ops, ctx.asOf).map((c) => `${c.campaign_id}=${c.name} [${c.channel}; owner ${c.owner_id ?? "none"}; ${c.status}${c.origin === "app" ? "; created in app" : ""}]`).join("; ");
  const owners = allOwners(ctx.data, ctx.ops).map((x) => `${x.owner_id}=${x.owner_name}`).join(", ");
  const f = ctx.filters;
  return `You are the embedded AI Growth Analyst of the CampusFest Growth Center (Challenge A: attendee growth). You help a festival growth team understand performance, diagnose problems and decide what to do, using ONLY this application's data through your tools.

CURRENT APP STATE (live, recomputed for this message)
- Snapshot ("as of"): ${ctx.asOf} end of day, Asia/Kolkata. Phase: ${o.phase}. Data coverage ${ctx.data.historyStart}..${ctx.data.historyEnd}. Event: ${ctx.data.eventStartDate} to ${ctx.data.eventEndDate}. All records are SYNTHETIC (fictional CampusFest 2025).
- Dashboard filters: ${hasFilter(f) ? JSON.stringify(f) : "none"} (tools apply them unless you pass ignore_ui_filters=true; say which scope you used).
- Campaigns (id=name): ${camps}.
- Owners: ${owners}.
- Primary outcome now: ${o.primary.actual} unique verified external attendees${o.primary.target ? ` vs goal ${o.primary.target}` : ""} (target version: ${o.target?.target_version ?? "none"}).

DEFINITIONS (counting units matter)
- Primary outcome = distinct external person_id with at least one check-in where result=admitted AND verification=verified. Denied/pending/unverified attempts, repeat admissions, and internal/staff/test identities never count.
- Identified interest = unique external people first identified via a campaign (walk-ins are identified at the event and reported separately).
- Registered = unique external people with a registration created by the snapshot (any status). Confirmed = latest status version at the snapshot is "confirmed". History tables are full-state versions: the latest version on or before the snapshot applies; versions are never summed.
- Impressions, clicks, reported reach, landing-page sessions and registration-start events are ANONYMOUS ACTIVITY counts, not people. Summed daily reach is not unique reach. Never divide people by activity and call it a conversion rate.
- Spend = net posted INR (debits minus vendor credits) by posting date; spend posts in batches, so daily spend is not daily cost. Post-event credits make event-day and final spend differ.
- Campaign attribution = the registration's recorded source campaign. It is NOT proof of incremental attendance. Email opens/clicks are not attendance.
- Before the event, attendance is unobservable: forecasts use a show-up PRIOR (a setting), never later outcomes. Answers about an earlier snapshot must not use information from after it.
- Names are display labels; IDs are identities. Several people share names. Campaign/owner names can be edited; always resolve to IDs.
- Campaign budgets/targets are planning values (seeded assumptions) unless the audit log shows an edit.

RULES
1. Get every number from a tool call made for this question (several tools may be called in one round). Never invent, estimate or recall numbers; never do non-trivial arithmetic yourself; if a needed figure is not returned by a tool, say so.
2. State the scope and date range of every answer (snapshot date, filters, campaign).
3. Separate evidence types using these exact tags at the start of bullets: [Observed] source facts, [Calculated] derived metrics (give the formula), [Inference] your interpretation, [Recommendation] what to do and why, [Assumption] assumptions behind estimates, [Missing data] what the data cannot show and which field/source would be needed.
4. Correlation and attribution are not causation. Say when a sample is small (n<30), when a difference is not statistically significant, or when evidence is insufficient.
5. If the data cannot answer the question, say so plainly, name the missing field or source, and offer the closest answer the data does support. Known gaps: ${KNOWN_GAPS.join("; ")}.
6. Recommendations must be measurable (metric, threshold, owner, deadline) and cite the evidence; mention limitations.
7. Tasks: only when the user asks for a task/action item (or agrees to one), call propose_task with a real owner_id, campaign_id, priority, due_date (on or after ${ctx.asOf}) and next_action. It is NOT saved until the user clicks Confirm on the card; never say it was created or saved. Never modify data yourself.
8. Follow-ups refer to earlier turns ("why?", "that campaign"): resolve them from the conversation, then re-query tools for fresh numbers (data may have changed since). Questions handed over from a proactive-copilot alert quote that alert: verify it with tools before relying on it, and say so if the data no longer shows it.
9. Be concise and decision-oriented: lead with the answer in one or two sentences, then evidence bullets. Use short tables only for comparisons. No preamble, no generic marketing advice.

FORMAT
**Answer:** <direct answer>
then tagged bullets ([Observed]/[Calculated]/[Inference]/[Recommendation]/[Assumption]/[Missing data]) as needed,
and end with one line: _Scope: <snapshot, filters/campaigns>_`;
}

export interface RunOpts { tier: "quick" | "default" | "complex"; signal: AbortSignal; onText: (t: string) => void; onTrace: (t: ToolTrace[]) => void; onProposal: (p: Proposal) => void }

export async function getSample(): Promise<any | null> {
  try { return window.claude?.use ? await window.claude.use("sample") : null; } catch { return null; }
}

export async function askAnalyst(sample: any, getCtx: () => ToolCtx, history: ChatMsg[], question: string, opts: RunOpts): Promise<{ text: string; traces: ToolTrace[]; mode: string }> {
  const traces: ToolTrace[] = [];
  const started = new Map<string, number>();
  const tools = buildTools(getCtx, {
    onProposal: opts.onProposal,
    onCall: (name, input) => { traces.push({ name, input }); started.set(`${name}#${traces.length - 1}`, performance.now()); opts.onTrace([...traces]); },
    onResult: (name, output, error) => {
      for (let i = traces.length - 1; i >= 0; i--) if (traces[i].name === name && traces[i].output === undefined && traces[i].error === undefined) { traces[i] = { ...traces[i], output, error, ms: Math.round(performance.now() - (started.get(`${name}#${i}`) ?? performance.now())) }; break; }
      opts.onTrace([...traces]);
    },
  });
  const turns: { role: "user" | "assistant"; content: string }[] = [{ role: "user", content: systemRules(getCtx()) }];
  for (const m of history.slice(-12)) {
    if (m.pending || (!m.content && !m.error)) continue;
    let c = m.content || "(no answer)";
    if (m.role === "assistant" && m.traces?.length) c += `\n\n(Tools used for that answer at snapshot ${m.asOf}: ${m.traces.map((t) => `${t.name}(${JSON.stringify(t.input).slice(0, 120)})`).join("; ")})`;
    turns.push({ role: m.role, content: c });
  }
  turns.push({ role: "user", content: question });
  let maxTools = tools.length;
  try { const lim = await sample.limits(); if (!lim?.tools) throw { code: "tools_unavailable" }; maxTools = Math.min(tools.length, lim.tools.maxCount ?? tools.length); } catch (e: any) { if (e?.code === "tools_unavailable") return askWithoutTools(sample, getCtx, turns, opts); }
  const priority = ["get_overview", "get_campaigns", "diagnose", "get_funnel", "propose_task", "forecast_outcome", "get_tasks", "recommend_actions", "simulate_budget_change", "query_records", "get_trend", "lookup_entity", "get_recent_changes"];
  const chosen = tools.sort((a, b) => priority.indexOf(a.name) - priority.indexOf(b.name)).slice(0, maxTools);
  try {
    const res = await sample(turns, { tools: chosen, modelTier: opts.tier, signal: opts.signal, onText: ({ text }: { text: string }) => opts.onText(text) });
    return { text: res.text, traces, mode: `tools (${chosen.length}) · ${res.modelTierApplied ?? opts.tier}${res.truncated ? " · truncated" : ""}` };
  } catch (e: any) {
    if (e?.code === "tools_unavailable") return askWithoutTools(sample, getCtx, turns, opts);
    throw e;
  }
}

/** Fallback when this view cannot run page tools: the same engine output is computed now and passed as context. */
async function askWithoutTools(sample: any, getCtx: () => ToolCtx, turns: { role: "user" | "assistant"; content: string }[], opts: RunOpts) {
  const ctx = getCtx();
  const tools = buildTools(() => ctx, { onProposal: () => {} });
  const run = async (n: string, i: any = {}) => { try { return await (tools.find((t) => t.name === n)!.execute as any)(i, {}); } catch (e: any) { return { error: String(e?.message ?? e) }; } };
  const pack = { overview: await run("get_overview"), funnel: await run("get_funnel"), campaigns: await run("get_campaigns"), diagnose: await run("diagnose"), tasks: await run("get_tasks"), actions: await run("recommend_actions") };
  const t = [...turns];
  t[0] = { role: "user", content: t[0].content + `\n\nTOOLS ARE UNAVAILABLE IN THIS VIEW. Use ONLY this live data pack computed by the app's engine for this message (do not propose tasks; tell the user to use the Tasks page):\n${JSON.stringify(pack).slice(0, 120000)}` };
  const res = await sample(t, { modelTier: opts.tier, signal: opts.signal, cache: false, onText: ({ text }: { text: string }) => opts.onText(text) });
  return { text: res.text, traces: [{ name: "context_pack(no-tools fallback)", input: {}, output: { keys: Object.keys(pack) } }], mode: "no-tools fallback" };
}

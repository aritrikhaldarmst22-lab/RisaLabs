// Automated diagnostics. Every insight carries its supporting metric, date range and confidence.
import type { CleanData } from "./pipeline";
import type { Ops, Filters } from "./types";
import { campaignPerformance, overview, phaseOf, RULES, twoPropP, wilson, simulateBudgetChange, tasksAsOf, campaignsWithoutOwnerOrNextAction, safeDiv, DEFAULT_SETTINGS, addDays } from "./engine";

export interface Insight {
  id: string; kind: "strength" | "underperformance" | "bottleneck" | "spend_anomaly" | "conversion" | "target_shortfall" | "reallocation" | "execution" | "data_quality";
  severity: "high" | "medium" | "low" | "info"; title: string; detail: string;
  metric: { name: string; value: number | null; benchmark?: number | null; unit: "pct" | "inr" | "count" | "ratio" };
  date_range: string; campaign_id?: string; owner_id?: string | null; evidence: string[]; suggested_action?: string;
  confidence: "high" | "medium" | "low"; causal_note?: string; meta?: Record<string, string | number>;
}
const P = (x: number | null | undefined) => (x === null || x === undefined ? "n/a" : `${(x * 100).toFixed(1)}%`);
const I = (x: number) => Math.round(x).toLocaleString("en-IN");
const INR = (x: number | null | undefined) => (x === null || x === undefined ? "n/a" : `₹${Math.round(x).toLocaleString("en-IN")}`);

export function diagnose(data: CleanData, ops: Ops, asOf: string, filters: Filters = {}): Insight[] {
  const out: Insight[] = [];
  const ov = overview(data, ops, asOf, filters);
  const perf = campaignPerformance(data, ops, asOf, filters).filter((c) => !c.archived);
  const phase = phaseOf(data, asOf);
  const range = `${data.historyStart} → ${asOf} (end of day IST)`;
  const s = { ...DEFAULT_SETTINGS, ...ops.settings };
  const judged = perf.filter((c) => c.counts.identified >= RULES.min_identified || c.counts.registrations >= RULES.min_regs);
  const conf = (n: number): Insight["confidence"] => (n >= 300 ? "high" : n >= 100 ? "medium" : "low");

  // 1. Funnel bottleneck: largest people drop between observed stages
  const stages = ov.funnel.filter((f) => f.unit === "people" && f.drop !== null && (f.key !== "attended" || phase !== "pre_event"));
  const worst = [...stages].sort((a, b) => (b.drop ?? 0) - (a.drop ?? 0))[0];
  if (worst && (worst.drop ?? 0) > 0) {
    const keyRate: Record<string, (c: typeof perf[number]) => [number, number]> = {
      starts: (c) => [c.counts.reg_start_people, c.counts.identified], registrations: (c) => [c.counts.registrations, c.counts.reg_start_people],
      confirmed: (c) => [c.counts.confirmed, c.counts.registrations], attended: (c) => [c.counts.attendees_registered, c.counts.confirmed],
    };
    const fn = keyRate[worst.key];
    let culprit = ""; let culpritId: string | undefined; let culpritOwner: string | null | undefined;
    if (fn) {
      const totK = judged.reduce((a, c) => a + fn(c)[0], 0), totN = judged.reduce((a, c) => a + fn(c)[1], 0);
      const overall = safeDiv(totK, totN) ?? 0;
      const excess = judged.map((c) => { const [k, n] = fn(c); return { c, lost: n - k, excess: n * overall - k, rate: safeDiv(k, n) }; }).sort((a, b) => b.excess - a.excess);
      const top = excess[0];
      if (top && top.excess > 0) { culprit = `${top.c.name} (${top.c.campaign_id}) contributes the most excess loss: ${top.lost} lost at ${P(top.rate)} vs ${P(overall)} overall (≈${Math.round(top.excess)} more than if it converted at the overall rate).`; culpritId = top.c.campaign_id; culpritOwner = top.c.owner_id; }
    }
    out.push({
      id: "bottleneck", kind: "bottleneck", severity: "high", title: `Largest funnel drop: ${ov.funnel[ov.funnel.indexOf(worst) - 1]?.label ?? "previous stage"} → ${worst.label}`,
      detail: `${worst.drop} people (${P(worst.drop_pct)}) are lost at this step. ${culprit}`,
      metric: { name: "stage drop-off (people)", value: worst.drop, benchmark: null, unit: "count" }, date_range: range, campaign_id: culpritId, owner_id: culpritOwner, meta: { stage: worst.key },
      evidence: stages.map((f) => `${f.label}: ${f.value.toLocaleString("en-IN")} (conversion ${P(f.conv_from_prev)}, drop ${f.drop})`),
      suggested_action: worst.key === "attended" ? "Show-up engine: reminders, QR pass, reconfirmation 72h before; prioritise the culprit campaign's registrants" : worst.key === "confirmed" ? "Reconfirmation sequence and waitlist backfill" : worst.key === "registrations" ? "Shorten the registration form; fix the drop-off step" : "Improve the hand-off from interest to registration",
      confidence: conf(worst.value), causal_note: "Drop-off location is observed; reasons for it are not recorded in the data.",
    });
  }

  // 2. Strongest / underperforming campaigns
  if (phase === "post_event") {
    const withCpa = judged.filter((c) => c.cpa !== null && c.counts.attendees_registered >= 50).sort((a, b) => a.cpa! - b.cpa!);
    const avg = ov.cpa_attributed;
    withCpa.slice(0, 2).forEach((c, i) => out.push({ id: `strong-${c.campaign_id}`, kind: "strength", severity: "info", title: `${i === 0 ? "Most" : "2nd most"} efficient: ${c.name}`, detail: `CPA ${INR(c.cpa)} vs ${INR(avg)} attributed average; registration→attendance ${P(c.rates.reg_to_att)}.`, metric: { name: "cost per verified attendee", value: c.cpa, benchmark: avg, unit: "inr" }, date_range: range, campaign_id: c.campaign_id, owner_id: c.owner_id, evidence: [`Spend ${INR(c.counts.spend)}`, `${c.counts.attendees_registered} verified attendees`, `${c.counts.registrations} registrations`], suggested_action: "Candidate to scale in the next edition (test marginal returns before large increases)", confidence: conf(c.counts.attendees_registered), causal_note: "Attribution = recorded registration source; not proof of incremental attendance." }));
    for (const c of judged) {
      if (c.cpa !== null && avg && c.cpa >= RULES.cpa_cut_ratio * avg) out.push({ id: `under-${c.campaign_id}`, kind: "underperformance", severity: (c.spend_share ?? 0) >= RULES.spend_share_material ? "high" : "medium", title: `High cost, weak outcome: ${c.name}`, detail: `CPA ${INR(c.cpa)} is ${(c.cpa / avg).toFixed(1)}× the ${INR(avg)} average; it took ${P(c.spend_share)} of spend for ${P(c.outcome_share)} of attributed attendees.`, metric: { name: "cost per verified attendee", value: c.cpa, benchmark: avg, unit: "inr" }, date_range: range, campaign_id: c.campaign_id, owner_id: c.owner_id, evidence: [`Spend ${INR(c.counts.spend)}`, `Registration→attendance ${P(c.rates.reg_to_att)}`, `Identified→registration ${P(c.rates.id_to_reg)}`], suggested_action: "Reallocate budget or redesign (retargeting only, show-up gating)", confidence: conf(c.counts.registrations), causal_note: "Spend and attendance are associated through attribution; incrementality is unmeasured." });
    }
  } else {
    const withCpl = judged.filter((c) => c.cpl !== null).sort((a, b) => a.cpl! - b.cpl!);
    const avgCpl = ov.cpl;
    withCpl.slice(0, 2).forEach((c, i) => out.push({ id: `strong-${c.campaign_id}`, kind: "strength", severity: "info", title: `${i === 0 ? "Cheapest" : "2nd cheapest"} identified interest: ${c.name}`, detail: `Cost per identified person ${INR(c.cpl)} vs ${INR(avgCpl)} average; identified→registration ${P(c.rates.id_to_reg)}.`, metric: { name: "cost per identified person", value: c.cpl, benchmark: avgCpl, unit: "inr" }, date_range: range, campaign_id: c.campaign_id, owner_id: c.owner_id, evidence: [`Spend ${INR(c.counts.spend)}`, `${c.counts.identified} identified`, `${c.counts.registrations} registrations`], confidence: conf(c.counts.identified), causal_note: "Attendance not yet observable; based on leading indicators only." }));
    for (const c of judged) if (c.cpl !== null && avgCpl && c.cpl >= RULES.cpl_cut_ratio * avgCpl) out.push({ id: `under-${c.campaign_id}`, kind: "underperformance", severity: "medium", title: `Expensive interest: ${c.name}`, detail: `Cost per identified person ${INR(c.cpl)} vs ${INR(avgCpl)} average.`, metric: { name: "cost per identified person", value: c.cpl, benchmark: avgCpl, unit: "inr" }, date_range: range, campaign_id: c.campaign_id, owner_id: c.owner_id, evidence: [`Spend ${INR(c.counts.spend)}`, `${c.counts.identified} identified`], confidence: conf(c.counts.identified) });
  }

  // 3. Conversion gaps with significance (campaign vs rest)
  const tests: { key: string; label: string; k: (c: any) => number; n: (c: any) => number; onlyPost?: boolean }[] = [
    { key: "id_to_reg", label: "identified→registration", k: (c) => c.counts.registrations, n: (c) => c.counts.identified },
    { key: "reg_to_conf", label: "registration→confirmed", k: (c) => c.counts.confirmed, n: (c) => c.counts.registrations },
    { key: "conf_to_att", label: "confirmed→attended", k: (c) => c.counts.attendees_registered, n: (c) => c.counts.confirmed, onlyPost: true },
  ];
  for (const t of tests) {
    if (t.onlyPost && phase !== "post_event") continue;
    for (const c of judged) {
      const k1 = t.k(c), n1 = t.n(c);
      const rest = judged.filter((x) => x !== c); const k2 = rest.reduce((a, x) => a + t.k(x), 0), n2 = rest.reduce((a, x) => a + t.n(x), 0);
      if (n1 < RULES.min_regs || n2 < RULES.min_regs) continue;
      const r1 = k1 / n1, r2 = k2 / n2, p = twoPropP(k1, n1, k2, n2);
      if (r1 < r2 - 0.05 && p !== null && p < 0.05) {
        const ci = wilson(k1, n1);
        out.push({ id: `conv-${t.key}-${c.campaign_id}`, kind: "conversion", severity: r2 - r1 >= 0.15 ? "high" : "medium", title: `Weak ${t.label}: ${c.name}`, detail: `${P(r1)} (95% CI ${P(ci?.[0])}–${P(ci?.[1])}, n=${n1}) vs ${P(r2)} for other campaigns (n=${n2}); difference is statistically significant (p=${p < 0.001 ? "<0.001" : p.toFixed(3)}).`, metric: { name: t.label, value: r1, benchmark: r2, unit: "pct" }, date_range: range, campaign_id: c.campaign_id, owner_id: c.owner_id, evidence: [`${k1} of ${n1}`, `rest: ${k2} of ${n2}`], confidence: "high", causal_note: "Significant difference in conversion; the cause (audience intent, offer, timing) is not identified by the data." });
      }
    }
  }

  // 4. Spend anomalies
  for (const c of perf) {
    if (c.budget_inr && c.counts.spend > c.budget_inr) out.push({ id: `over-${c.campaign_id}`, kind: "spend_anomaly", severity: "high", title: `Over campaign budget: ${c.name}`, detail: `Spend ${INR(c.counts.spend)} exceeds the ${INR(c.budget_inr)} campaign budget (${P(c.budget_used)}).`, metric: { name: "budget used", value: c.budget_used, benchmark: 1, unit: "pct" }, date_range: range, campaign_id: c.campaign_id, owner_id: c.owner_id, evidence: [`Budget is a planning value (${c.assumption_note ? "assumption" : "set in app"})`], suggested_action: "Freeze further postings or approve a budget change", confidence: "high" });
    if ((c.status === "paused" || c.archived) && c.trend.spend_last7 > 0) out.push({ id: `pausedspend-${c.campaign_id}`, kind: "spend_anomaly", severity: "medium", title: `Spend while ${c.status}: ${c.name}`, detail: `${INR(c.trend.spend_last7)} posted in the last 7 days although the campaign is ${c.status}.`, metric: { name: "spend last 7 days", value: c.trend.spend_last7, unit: "inr" }, date_range: `${addDays(asOf, -6)} → ${asOf}`, campaign_id: c.campaign_id, owner_id: c.owner_id, evidence: [], confidence: "high" });
    if (c.spend_share !== null && c.outcome_share !== null && c.spend_share - c.outcome_share >= RULES.imbalance_pp && c.counts.spend > 0) out.push({ id: `imb-${c.campaign_id}`, kind: "spend_anomaly", severity: "medium", title: `Spend share exceeds outcome share: ${c.name}`, detail: `${P(c.spend_share)} of spend vs ${P(c.outcome_share)} of ${phase === "post_event" ? "attributed attendees" : "confirmed registrations"}.`, metric: { name: "spend share − outcome share", value: c.spend_share - c.outcome_share, unit: "pct" }, date_range: range, campaign_id: c.campaign_id, owner_id: c.owner_id, evidence: [`Spend ${INR(c.counts.spend)}`], confidence: conf(c.counts.registrations) });
  }
  const spikes = data.daily.filter((d) => d.activity_date <= asOf && d.marketing_spend_inr > 0).reduce((m, d) => { (m[d.campaign_id] ||= []).push(d); return m; }, {} as Record<string, typeof data.daily>);
  for (const [cid, rows] of Object.entries(spikes)) {
    const vals = rows.map((r) => r.marketing_spend_inr).sort((a, b) => a - b); const med = vals[Math.floor(vals.length / 2)];
    for (const r of rows) if (vals.length >= 4 && r.marketing_spend_inr > RULES.spend_spike_ratio * med) out.push({ id: `spike-${r.activity_id}`, kind: "spend_anomaly", severity: "medium", title: `Spend spike: ${r.campaign_name} on ${r.activity_date}`, detail: `${INR(r.marketing_spend_inr)} vs median posting ${INR(med)}.`, metric: { name: "posting amount", value: r.marketing_spend_inr, benchmark: med, unit: "inr" }, date_range: r.activity_date, campaign_id: cid, evidence: [r.activity_id], confidence: "medium" });
  }
  const post = data.daily.filter((d) => d.activity_date > data.eventEndDate && d.activity_date <= asOf);
  if (post.length) out.push({ id: "post-event-postings", kind: "spend_anomaly", severity: "low", title: "Post-event ledger adjustments", detail: `${post.length} posting(s) after the event: ${post.map((d) => `${d.campaign_name} ${d.activity_date} ${INR(d.marketing_spend_inr)}`).join("; ")}. Event-day spend and final spend differ.`, metric: { name: "post-event net postings", value: post.reduce((a, d) => a + d.marketing_spend_inr, 0), unit: "inr" }, date_range: `${data.eventEndDate} → ${asOf}`, evidence: post.map((d) => d.activity_id), confidence: "high" });
  if (!ov.filtered && ov.budget.approved && phase !== "post_event") {
    const back = 14; const spentRecent = ov.counts.spend - overview(data, ops, addDays(asOf, -back), filters).counts.spend;
    const daysLeft = Math.max(0, Math.round((new Date(`${data.eventEndDate}T00:00:00Z`).getTime() - new Date(`${asOf}T00:00:00Z`).getTime()) / 86400000));
    const projected = ov.counts.spend + (spentRecent / back) * daysLeft;
    if (projected > ov.budget.approved) out.push({ id: "budget-pace", kind: "spend_anomaly", severity: "high", title: "Projected to exceed approved budget", detail: `At the last ${back}-day pace, spend reaches ${INR(projected)} by event end vs ${INR(ov.budget.approved)} approved.`, metric: { name: "projected spend", value: projected, benchmark: ov.budget.approved, unit: "inr" }, date_range: range, evidence: [`Spent ${INR(ov.counts.spend)}`, `${INR(spentRecent)} in last ${back} days`], confidence: "medium" });
  }

  // 5. Target shortfall (forecast vs target)
  const fc = ov.forecast;
  if (fc.target && fc.attendees_forecast < fc.target) out.push({ id: "shortfall-attendees", kind: "target_shortfall", severity: fc.attendees_forecast < 0.9 * fc.target ? "high" : "medium", title: phase === "post_event" ? "Attendee goal missed" : "Forecast below attendee goal", detail: phase === "post_event" ? `${I(fc.actual_to_date)} verified unique external attendees vs goal ${I(fc.target)} (${P(fc.actual_to_date / fc.target)}).` : `Forecast ${I(fc.attendees_forecast)} (range ${I(fc.low)}–${I(fc.high)}) vs goal ${I(fc.target)}. Closing the gap needs ≈${I(fc.required_extra_registrations ?? 0)} extra registrations (${(fc.required_runrate ?? 0).toFixed(1)}/day over ${fc.days_left} days).`, metric: { name: phase === "post_event" ? "attendees" : "forecast attendees", value: phase === "post_event" ? fc.actual_to_date : fc.attendees_forecast, benchmark: fc.target, unit: "count" }, date_range: range, evidence: fc.assumptions, confidence: phase === "post_event" ? "high" : "low", causal_note: phase === "post_event" ? undefined : "Forecast depends on the show-up prior; treat as a planning estimate." });
  if (!ov.filtered && ov.target && ov.counts.registrations < ov.target.registration_goal && (phase === "post_event" || fc.registrations_forecast < ov.target.registration_goal)) out.push({ id: "shortfall-registrations", kind: "target_shortfall", severity: "medium", title: "Registrations below goal", detail: `${I(ov.counts.registrations)} registrations${phase === "post_event" ? "" : ` (forecast ${I(fc.registrations_forecast)})`} vs goal ${I(ov.target.registration_goal)} (${ov.target.target_version}).`, metric: { name: "registrations", value: ov.counts.registrations, benchmark: ov.target.registration_goal, unit: "count" }, date_range: range, evidence: [`Target version effective ${ov.target.effective_at}`], confidence: "high" });
  for (const c of perf) if (c.target_attendees && phase === "post_event" && c.att_target_pct !== null && c.att_target_pct < 0.8) out.push({ id: `ctarget-${c.campaign_id}`, kind: "target_shortfall", severity: "low", title: `Campaign target missed: ${c.name}`, detail: `${c.counts.attendees_registered} attendees vs target ${c.target_attendees} (${P(c.att_target_pct)}).`, metric: { name: "attendee target achievement", value: c.att_target_pct, benchmark: 1, unit: "pct" }, date_range: range, campaign_id: c.campaign_id, owner_id: c.owner_id, evidence: [c.assumption_note ? "Campaign target is a planning assumption (not in source)" : "Campaign target set in app"], confidence: "medium" });

  // 6. Reallocation opportunity: from the worst to the best cost-per-outcome campaign, quantified with the response curve
  const ranked = judged.filter((c) => (phase === "post_event" ? c.cpa : c.cpa_forecast) !== null && c.counts.spend > 0).sort((a, b) => (phase === "post_event" ? a.cpa! - b.cpa! : a.cpa_forecast! - b.cpa_forecast!));
  if (ranked.length >= 2) {
    const best = ranked[0], worstC = ranked[ranked.length - 1];
    const move = Math.round(Math.min(worstC.counts.spend * 0.3, 30000) / 1000) * 1000;
    if (move > 0 && best.campaign_id !== worstC.campaign_id) {
      const a = simulateBudgetChange(data, ops, asOf, worstC.campaign_id, -move), b = simulateBudgetChange(data, ops, asOf, best.campaign_id, move);
      out.push({ id: "realloc", kind: "reallocation", severity: "medium", title: `Reallocation option: ${INR(move)} from ${worstC.name} to ${best.name}`, detail: `Estimated net ${a.delta_outcome + b.delta_outcome >= 0 ? "+" : ""}${Math.round(a.delta_outcome + b.delta_outcome)} ${a.outcome_unit.split(" (")[0]} (β=${a.beta}; range ${Math.round(a.delta_high + b.delta_low)} to ${Math.round(a.delta_low + b.delta_high)}).`, metric: { name: "net outcome change", value: a.delta_outcome + b.delta_outcome, unit: "count" }, date_range: range, evidence: [`${worstC.name}: ${INR(phase === "post_event" ? worstC.cpa : worstC.cpa_forecast)} per outcome`, `${best.name}: ${INR(phase === "post_event" ? best.cpa : best.cpa_forecast)} per outcome`, ...a.warnings, ...b.warnings], suggested_action: "Test with a 2-week holdout before moving the full amount", confidence: "low", causal_note: "Scenario from an assumed diminishing-returns curve; channel capacity and incrementality are not measured.", campaign_id: worstC.campaign_id, owner_id: worstC.owner_id, meta: { from: worstC.campaign_id, to: best.campaign_id, amount: move } });
    }
  }

  // 7. Execution health
  const { visible } = tasksAsOf(data, ops, asOf);
  const overdue = visible.filter((t) => t.overdue);
  if (overdue.length) {
    const byOwner = new Map<string, number>(); for (const t of overdue) byOwner.set(t.owner_name ?? "Unassigned", (byOwner.get(t.owner_name ?? "Unassigned") || 0) + 1);
    const top = [...byOwner.entries()].sort((a, b) => b[1] - a[1]);
    out.push({ id: "overdue", kind: "execution", severity: overdue.some((t) => t.priority === "high") ? "high" : "medium", title: `${overdue.length} overdue task(s)`, detail: `Most overdue: ${top.map(([o, n]) => `${o} (${n})`).join(", ")}.`, metric: { name: "overdue tasks", value: overdue.length, unit: "count" }, date_range: `due before ${asOf}`, evidence: overdue.slice(0, 6).map((t) => `${t.task_id} ${t.title} — due ${t.due_date}, ${t.owner_name ?? "unassigned"}`), confidence: "high" });
  }
  const gaps = campaignsWithoutOwnerOrNextAction(data, ops, asOf).filter((g) => perf.some((c) => c.campaign_id === g.campaign_id && c.status !== "completed"));
  if (gaps.length) out.push({ id: "no-next-action", kind: "execution", severity: "low", title: `${gaps.length} live campaign(s) without owner or next action`, detail: gaps.map((g) => `${g.name}${g.missing_owner ? " (no owner)" : ""}${g.missing_next_action ? " (no open task with next action)" : ""}`).join("; "), metric: { name: "campaigns", value: gaps.length, unit: "count" }, date_range: asOf, evidence: [], confidence: "high" });

  // 8. Data quality
  const dqErr = data.dq.issues.filter((i) => i.severity !== "info");
  if (dqErr.length) out.push({ id: "dq", kind: "data_quality", severity: "low", title: `${dqErr.length} data-quality warning(s)`, detail: dqErr.map((i) => i.message).join("; "), metric: { name: "warnings", value: dqErr.length, unit: "count" }, date_range: "source load", evidence: [], confidence: "high" });
  const order = { high: 0, medium: 1, low: 2, info: 3 } as const;
  return out.sort((a, b) => order[a.severity] - order[b.severity]);
}

/** Deterministic action candidates; the AI explains/ranks them, never invents its own numbers. */
export function actionCandidates(data: CleanData, ops: Ops, asOf: string) {
  const ins = diagnose(data, ops, asOf, {});
  return ins.filter((i) => i.suggested_action || i.kind === "execution").slice(0, 8).map((i) => ({
    insight_id: i.id, title: i.title, why: i.detail, action: i.suggested_action ?? "Resolve overdue items / assign next actions", campaign_id: i.campaign_id ?? null, owner_id: i.owner_id ?? null,
    priority: i.severity === "high" ? "high" : i.severity === "medium" ? "medium" : "low", confidence: i.confidence, caveat: i.causal_note ?? null, date_range: i.date_range,
  }));
}

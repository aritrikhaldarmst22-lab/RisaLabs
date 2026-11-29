// Metric engine: the single calculation layer used by every dashboard view AND every AI tool.
// All functions are pure: (clean source data + operational records + as-of date + filters) -> numbers.
import type { CleanData } from "./pipeline";
import type { Ops, Filters, CampaignDoc, CampaignStatus, TaskDoc, PerfEntryDoc, SettingsDoc } from "./types";

export const DEFAULT_SETTINGS: SettingsDoc = { showup_prior: 0.7, walkin_share: 0.05, registration_close: "2025-04-11", runrate_days: 14, beta: 0.7 };
export const RULES = {
  min_identified: 50, min_regs: 30,
  cpa_scale_ratio: 0.8, cpa_cut_ratio: 1.5, spend_share_material: 0.15,
  showup_gap_pp: 0.10, id_reg_gap_pp: 0.08, conf_gap_pp: 0.05, cpl_cut_ratio: 1.4, cpl_scale_ratio: 0.8,
  spend_spike_ratio: 2.5, imbalance_pp: 0.12,
};
export const SEGMENT_OF: Record<string, string> = {
  college_partners: "Institutional partners", community: "Institutional partners",
  ambassadors: "Peer network", referrals: "Peer network",
  paid_social: "Digital discovery", creators: "Digital discovery", organic: "Digital discovery",
};

// ---------------- date helpers (IST day strings) ----------------
export const cutoffOf = (d: string) => `${d}T23:59:59`;
export function addDays(d: string, n: number): string {
  const t = new Date(`${d}T00:00:00Z`).getTime() + n * 86400000;
  return new Date(t).toISOString().slice(0, 10);
}
export function dayDiff(a: string, b: string): number { return Math.round((new Date(`${a}T00:00:00Z`).getTime() - new Date(`${b}T00:00:00Z`).getTime()) / 86400000); }
export const safeDiv = (a: number, b: number): number | null => (b ? a / b : null);
export const pct = (a: number, b: number) => safeDiv(a, b);

// ---------------- statistics ----------------
export function wilson(k: number, n: number, z = 1.96): [number, number] | null {
  if (!n) return null;
  const p = k / n, d = 1 + (z * z) / n, c = p + (z * z) / (2 * n), m = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  return [(c - m) / d, (c + m) / d];
}
/** two-sided two-proportion z-test p-value */
export function twoPropP(k1: number, n1: number, k2: number, n2: number): number | null {
  if (n1 < 1 || n2 < 1) return null;
  const p = (k1 + k2) / (n1 + n2); const se = Math.sqrt(p * (1 - p) * (1 / n1 + 1 / n2));
  if (!se) return null;
  const z = Math.abs(k1 / n1 - k2 / n2) / se;
  // normal CDF approximation (Abramowitz-Stegun)
  const t = 1 / (1 + 0.2316419 * z), dd = 0.3989423 * Math.exp((-z * z) / 2);
  const q = dd * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return 2 * q;
}

// ---------------- campaigns (source + operational overlay) ----------------
export interface Campaign {
  campaign_id: string; name: string; channel: string; owner_id: string | null; owner_name: string | null;
  audience: string; segment: string; objective: string; planned_start: string; planned_end: string;
  budget_inr: number | null; target_registrations: number | null; target_attendees: number | null;
  status: CampaignStatus | "archived"; status_source: "override" | "dates" | "archived"; archived: boolean; notes: string;
  origin: "source" | "app"; assumption_note: string | null; edited: boolean;
}

export function ownerNameOf(data: CleanData, ops: Ops, id: string | null | undefined): string | null {
  if (!id) return null;
  return ops.owners[id]?.owner_name ?? data.sourceOwners.get(id) ?? null;
}
export function allOwners(data: CleanData, ops: Ops): { owner_id: string; owner_name: string }[] {
  const m = new Map<string, string>();
  for (const [id, n] of data.sourceOwners) m.set(id, n);
  for (const o of Object.values(ops.owners)) m.set(o.owner_id, o.owner_name);
  return [...m.entries()].map(([owner_id, owner_name]) => ({ owner_id, owner_name })).sort((a, b) => a.owner_id.localeCompare(b.owner_id));
}

export function campaignStatus(doc: { planned_start: string; planned_end: string; status_override?: CampaignStatus | null; archived?: boolean }, asOf: string): { status: Campaign["status"]; source: Campaign["status_source"] } {
  if (doc.archived) return { status: "archived", source: "archived" };
  if (doc.status_override) return { status: doc.status_override, source: "override" };
  if (asOf < doc.planned_start) return { status: "planned", source: "dates" };
  if (asOf > doc.planned_end) return { status: "completed", source: "dates" };
  return { status: "active", source: "dates" };
}

export function mergedCampaigns(data: CleanData, ops: Ops, asOf: string): Campaign[] {
  const out: Campaign[] = [];
  const seen = new Set<string>();
  for (const c of data.campaigns) {
    const o: Partial<CampaignDoc> = ops.campaigns[c.campaign_id] ?? {};
    const base = {
      planned_start: o.planned_start ?? c.planned_start_at.slice(0, 10), planned_end: o.planned_end ?? c.planned_end_at.slice(0, 10),
      status_override: o.status_override ?? null, archived: !!o.archived,
    };
    const st = campaignStatus(base, asOf);
    const owner_id = o.owner_id !== undefined ? o.owner_id : c.owner_id;
    out.push({
      campaign_id: c.campaign_id, name: o.name ?? c.campaign_name, channel: o.channel ?? c.channel, owner_id, owner_name: ownerNameOf(data, ops, owner_id),
      audience: o.audience ?? c.target_audience, segment: o.segment ?? SEGMENT_OF[o.channel ?? c.channel] ?? "Other", objective: o.objective ?? c.objective,
      planned_start: base.planned_start, planned_end: base.planned_end,
      budget_inr: o.budget_inr ?? null, target_registrations: o.target_registrations ?? null, target_attendees: o.target_attendees ?? null,
      status: st.status, status_source: st.source, archived: base.archived, notes: o.notes ?? "", origin: "source",
      assumption_note: o.assumption_note ?? null, edited: !!o.updated_by && o.updated_by !== "seed",
    });
    seen.add(c.campaign_id);
  }
  for (const o of Object.values(ops.campaigns)) {
    if (seen.has(o.campaign_id) || o.origin !== "app") continue;
    const st = campaignStatus({ planned_start: o.planned_start!, planned_end: o.planned_end!, status_override: o.status_override, archived: o.archived }, asOf);
    out.push({
      campaign_id: o.campaign_id, name: o.name ?? o.campaign_id, channel: o.channel ?? "other", owner_id: o.owner_id ?? null, owner_name: ownerNameOf(data, ops, o.owner_id),
      audience: o.audience ?? "", segment: o.segment ?? SEGMENT_OF[o.channel ?? ""] ?? "Other", objective: o.objective ?? "",
      planned_start: o.planned_start!, planned_end: o.planned_end!, budget_inr: o.budget_inr ?? null, target_registrations: o.target_registrations ?? null,
      target_attendees: o.target_attendees ?? null, status: st.status, status_source: st.source, archived: !!o.archived, notes: o.notes ?? "",
      origin: "app", assumption_note: o.assumption_note ?? null, edited: true,
    });
  }
  return out;
}

export function filterCampaigns(cs: Campaign[], f: Filters): Campaign[] {
  return cs.filter((c) =>
    (f.include_archived || f.status === "archived" || !c.archived) &&
    (!f.campaign_ids?.length || f.campaign_ids.includes(c.campaign_id)) &&
    (!f.channel || c.channel === f.channel) && (!f.owner_id || c.owner_id === f.owner_id) &&
    (!f.status || c.status === f.status) && (!f.segment || c.segment === f.segment));
}
export const hasFilter = (f: Filters) => !!(f.campaign_ids?.length || f.channel || f.owner_id || f.status || f.segment);

// ---------------- targets ----------------
export interface TargetVersion { target_version: string; effective_at: string; identified_goal: number; registration_goal: number; attendee_goal: number; budget_inr: number; origin: "source" | "app" }
export function allTargetVersions(data: CleanData, ops: Ops): TargetVersion[] {
  const v: TargetVersion[] = data.targets.map((t) => ({ target_version: t.target_version, effective_at: t.effective_at, identified_goal: t.identified_external_people_goal, registration_goal: t.registration_goal, attendee_goal: t.unique_external_visitors_goal, budget_inr: t.marketing_budget_inr, origin: "source" as const }));
  for (const t of Object.values(ops.targets)) v.push({ target_version: t.target_version, effective_at: t.effective_at, identified_goal: t.identified_external_people_goal, registration_goal: t.registration_goal, attendee_goal: t.unique_external_visitors_goal, budget_inr: t.marketing_budget_inr, origin: "app" });
  return v.sort((a, b) => (a.effective_at < b.effective_at ? -1 : 1));
}
export function targetAsOf(data: CleanData, ops: Ops, asOf: string): TargetVersion | null {
  const cut = cutoffOf(asOf);
  const v = allTargetVersions(data, ops).filter((t) => t.effective_at <= cut);
  return v.length ? v[v.length - 1] : null;
}

// ---------------- core counts ----------------
export interface Counts {
  impressions: number; clicks: number; reach_sum: number; sessions: number; reg_start_events: number; spend: number;
  identified: number; identified_walkin: number; reg_start_people: number; registrations: number; confirmed: number; interested: number; waitlisted: number; cancelled: number;
  attendees: number; attendees_registered: number; walk_ins: number; optouts: number;
  brochure: number; questions: number; email_opened: number;
  manual: { spend: number; identified: number; registrations: number; confirmed: number; attendees: number; entries: number };
}
const emptyCounts = (): Counts => ({ impressions: 0, clicks: 0, reach_sum: 0, sessions: 0, reg_start_events: 0, spend: 0, identified: 0, identified_walkin: 0, reg_start_people: 0, registrations: 0, confirmed: 0, interested: 0, waitlisted: 0, cancelled: 0, attendees: 0, attendees_registered: 0, walk_ins: 0, optouts: 0, brochure: 0, questions: 0, email_opened: 0, manual: { spend: 0, identified: 0, registrations: 0, confirmed: 0, attendees: 0, entries: 0 } });

export function statusAsOf(data: CleanData, registration_id: string, cut: string): string | null {
  const hs = data.histByReg.get(registration_id);
  if (!hs) return null;
  let s: string | null = null;
  for (const h of hs) { if (h.effective_at <= cut) s = h.status; else break; }
  return s;
}

/** Counts per campaign id (key "__walkin__" holds unattributed walk-ins) as of end of day asOf. */
export function countsByCampaign(data: CleanData, ops: Ops, asOf: string): Map<string, Counts> {
  const cut = cutoffOf(asOf);
  const m = new Map<string, Counts>();
  const g = (id: string | null) => { const k = id ?? "__walkin__"; if (!m.has(k)) m.set(k, emptyCounts()); return m.get(k)!; };
  for (const c of data.campaigns) g(c.campaign_id);
  for (const d of data.daily) {
    if (d.activity_date > asOf) continue;
    const c = g(d.campaign_id);
    c.impressions += d.impressions; c.clicks += d.clicks; c.reach_sum += d.reported_reach; c.sessions += d.landing_page_sessions; c.reg_start_events += d.registration_starts; c.spend += d.marketing_spend_inr;
  }
  for (const p of data.people) {
    if (p.person_type !== "external" || p.first_seen_at > cut) continue;
    if (p.first_touch_source === "campaign") g(p.first_campaign_id).identified++;
    else if (p.first_touch_source === "walk_in") g(null).identified_walkin++;
  }
  const seen: Record<string, Set<string>> = { registration_start: new Set(), opted_out: new Set(), brochure_download: new Set(), event_question_submitted: new Set(), nurture_email_opened: new Set() };
  for (const i of data.interactions) {
    if (i.occurred_at > cut || !(i.event_type in seen)) continue;
    const p = data.personById.get(i.person_id);
    if (!p || p.person_type !== "external") continue;
    const key = `${i.campaign_id}|${i.person_id}`;
    const s = seen[i.event_type];
    if (s.has(key)) continue;
    s.add(key);
    const c = g(i.campaign_id);
    if (i.event_type === "registration_start") c.reg_start_people++;
    else if (i.event_type === "opted_out") c.optouts++;
    else if (i.event_type === "brochure_download") c.brochure++;
    else if (i.event_type === "event_question_submitted") c.questions++;
    else c.email_opened++;
  }
  for (const r of data.registrations) {
    if (r.registered_at > cut) continue;
    const p = data.personById.get(r.person_id);
    if (!p || p.person_type !== "external") continue;
    const c = g(r.campaign_id);
    c.registrations++;
    const st = statusAsOf(data, r.registration_id, cut);
    if (st === "confirmed") c.confirmed++; else if (st === "interested") c.interested++; else if (st === "waitlisted") c.waitlisted++; else if (st === "cancelled") c.cancelled++;
  }
  const att = new Map<string, string | null>(); // person -> campaign (registration campaign) for verified external admissions
  for (const k of data.checkins) {
    if (k.occurred_at > cut || k.result !== "admitted" || k.verification !== "verified") continue;
    const p = data.personById.get(k.person_id);
    if (!p || p.person_type !== "external") continue;
    if (!att.has(k.person_id)) att.set(k.person_id, k.registration_id ? (data.regById.get(k.registration_id)?.campaign_id ?? k.campaign_id) : null);
  }
  for (const [, cid] of att) {
    const c = g(cid); c.attendees++;
    if (cid) c.attendees_registered++; else c.walk_ins++;
  }
  for (const e of Object.values(ops.entries)) {
    if (e.date > asOf) continue;
    const c = g(e.campaign_id);
    c.spend += e.spend_inr; c.impressions += e.impressions; c.clicks += e.clicks; c.sessions += e.sessions;
    c.identified += e.identified; c.reg_start_people += e.registrations; c.registrations += e.registrations; c.confirmed += e.confirmed;
    c.attendees += e.attendees; c.attendees_registered += e.attendees;
    c.manual.spend += e.spend_inr; c.manual.identified += e.identified; c.manual.registrations += e.registrations; c.manual.confirmed += e.confirmed; c.manual.attendees += e.attendees; c.manual.entries++;
  }
  return m;
}

export function sumCounts(list: Counts[]): Counts {
  const t = emptyCounts();
  for (const c of list) {
    for (const k of Object.keys(t) as (keyof Counts)[]) { if (k !== "manual") (t as any)[k] += (c as any)[k]; }
    for (const k of Object.keys(t.manual) as (keyof Counts["manual"])[]) t.manual[k] += c.manual[k];
  }
  return t;
}

// ---------------- campaign performance ----------------
export interface Rates { ctr: number | null; id_to_start: number | null; start_to_reg: number | null; id_to_reg: number | null; reg_to_conf: number | null; conf_to_att: number | null; reg_to_att: number | null; id_to_att: number | null }
export function ratesOf(c: Counts): Rates {
  return {
    ctr: pct(c.clicks, c.impressions), id_to_start: pct(c.reg_start_people, c.identified), start_to_reg: pct(c.registrations, c.reg_start_people),
    id_to_reg: pct(c.registrations, c.identified), reg_to_conf: pct(c.confirmed, c.registrations),
    conf_to_att: pct(c.attendees_registered, c.confirmed), reg_to_att: pct(c.attendees_registered, c.registrations), id_to_att: pct(c.attendees_registered, c.identified),
  };
}
export interface CampaignPerf extends Campaign {
  counts: Counts; rates: Rates; cpl: number | null; cp_reg: number | null; cpa: number | null; cpa_forecast: number | null;
  budget_used: number | null; reg_target_pct: number | null; att_target_pct: number | null; spend_share: number | null; outcome_share: number | null;
  trend: { regs_last7: number; regs_prev7: number; identified_last7: number; identified_prev7: number; spend_last7: number; spend_prev7: number; direction: "up" | "down" | "flat" };
  recommendation: { action: string; reason: string; tone: "good" | "bad" | "warn" | "neutral" };
}

export function phaseOf(data: CleanData, asOf: string): "pre_event" | "during_event" | "post_event" {
  if (asOf < data.eventStartDate) return "pre_event";
  if (asOf < data.eventEndDate) return "during_event";
  return "post_event";
}

export function campaignPerformance(data: CleanData, ops: Ops, asOf: string, filters: Filters = {}): CampaignPerf[] {
  const settings = { ...DEFAULT_SETTINGS, ...ops.settings };
  const camps = filterCampaigns(mergedCampaigns(data, ops, asOf), filters);
  const now = countsByCampaign(data, ops, asOf);
  const d7 = countsByCampaign(data, ops, addDays(asOf, -7));
  const d14 = countsByCampaign(data, ops, addDays(asOf, -14));
  const allCampaignCounts = sumCounts([...now.entries()].filter(([k]) => k !== "__walkin__").map(([, v]) => v));
  const phase = phaseOf(data, asOf);
  const rows: CampaignPerf[] = camps.map((c) => {
    const k = now.get(c.campaign_id) ?? emptyCounts();
    const a = d7.get(c.campaign_id) ?? emptyCounts();
    const b = d14.get(c.campaign_id) ?? emptyCounts();
    const rates = ratesOf(k);
    const cpaF = phase === "post_event" ? safeDiv(k.spend, k.attendees_registered) : safeDiv(k.spend, k.confirmed * settings.showup_prior);
    const regsLast7 = k.registrations - a.registrations, regsPrev7 = a.registrations - b.registrations;
    return {
      ...c, counts: k, rates, cpl: safeDiv(k.spend, k.identified), cp_reg: safeDiv(k.spend, k.registrations), cpa: safeDiv(k.spend, k.attendees_registered), cpa_forecast: cpaF,
      budget_used: c.budget_inr ? k.spend / c.budget_inr : null, reg_target_pct: c.target_registrations ? k.registrations / c.target_registrations : null,
      att_target_pct: c.target_attendees ? k.attendees_registered / c.target_attendees : null,
      spend_share: safeDiv(k.spend, allCampaignCounts.spend),
      outcome_share: phase === "post_event" ? safeDiv(k.attendees_registered, allCampaignCounts.attendees_registered) : safeDiv(k.confirmed, allCampaignCounts.confirmed),
      trend: { regs_last7: regsLast7, regs_prev7: regsPrev7, identified_last7: k.identified - a.identified, identified_prev7: a.identified - b.identified, spend_last7: k.spend - a.spend, spend_prev7: a.spend - b.spend, direction: regsLast7 > regsPrev7 * 1.1 ? "up" : regsLast7 < regsPrev7 * 0.9 ? "down" : "flat" },
      recommendation: { action: "", reason: "", tone: "neutral" as const },
    };
  });
  // recommendations need cross-campaign benchmarks
  const tot = ratesOf(allCampaignCounts);
  const totCpa = phase === "post_event" ? safeDiv(allCampaignCounts.spend, allCampaignCounts.attendees_registered) : safeDiv(allCampaignCounts.spend, allCampaignCounts.confirmed * settings.showup_prior);
  const totCpl = safeDiv(allCampaignCounts.spend, allCampaignCounts.identified);
  for (const r of rows) r.recommendation = recommend(r, phase, tot, totCpa, totCpl, data, asOf);
  return rows;
}

function recommend(r: CampaignPerf, phase: string, tot: Rates, totCpa: number | null, totCpl: number | null, data: CleanData, asOf: string): CampaignPerf["recommendation"] {
  const k = r.counts;
  if (r.archived) return { action: "Archived", reason: "Excluded from planning", tone: "neutral" };
  if (r.status === "planned" && k.identified === 0) return { action: "Launch check", reason: `Starts ${r.planned_start}; no results yet`, tone: "neutral" };
  if (k.identified < RULES.min_identified && k.registrations < RULES.min_regs) return { action: "Insufficient data", reason: `${k.identified} identified people (< ${RULES.min_identified}); too few to judge`, tone: "neutral" };
  const f = (x: number | null) => (x === null ? "n/a" : `${(x * 100).toFixed(1)}%`);
  if (phase === "post_event") {
    if (r.cpa !== null && totCpa && r.cpa >= RULES.cpa_cut_ratio * totCpa && (r.spend_share ?? 0) >= RULES.spend_share_material)
      return { action: "Cut / reallocate", reason: `CPA ₹${Math.round(r.cpa)} vs ₹${Math.round(totCpa)} average; ${f(r.spend_share)} of spend for ${f(r.outcome_share)} of attendees`, tone: "bad" };
    if (r.rates.reg_to_att !== null && tot.reg_to_att !== null && r.rates.reg_to_att < tot.reg_to_att - RULES.showup_gap_pp)
      return { action: "Fix show-up", reason: `Registration→attendance ${f(r.rates.reg_to_att)} vs ${f(tot.reg_to_att)} overall`, tone: "warn" };
    if (r.cpa !== null && totCpa && r.cpa <= RULES.cpa_scale_ratio * totCpa)
      return { action: "Scale next edition", reason: `CPA ₹${Math.round(r.cpa)} ≤ 80% of ₹${Math.round(totCpa)} average; show-up ${f(r.rates.reg_to_att)}`, tone: "good" };
    return { action: "Maintain", reason: `CPA ₹${r.cpa ? Math.round(r.cpa) : "n/a"} near average`, tone: "neutral" };
  }
  // pre-event / during: leading indicators only (no future attendance used)
  if (r.rates.id_to_reg !== null && tot.id_to_reg !== null && r.rates.id_to_reg < tot.id_to_reg - RULES.id_reg_gap_pp)
    return { action: "Fix registration conversion", reason: `Identified→registration ${f(r.rates.id_to_reg)} vs ${f(tot.id_to_reg)} overall`, tone: "warn" };
  if (r.rates.reg_to_conf !== null && tot.reg_to_conf !== null && r.rates.reg_to_conf < tot.reg_to_conf - RULES.conf_gap_pp)
    return { action: "Run reconfirmation", reason: `Registration→confirmed ${f(r.rates.reg_to_conf)} vs ${f(tot.reg_to_conf)} overall`, tone: "warn" };
  if (r.cpl !== null && totCpl && r.cpl >= RULES.cpl_cut_ratio * totCpl)
    return { action: "Reduce spend / retarget", reason: `Cost per identified person ₹${Math.round(r.cpl)} vs ₹${Math.round(totCpl)} average`, tone: "bad" };
  if (r.cpl !== null && totCpl && r.cpl <= RULES.cpl_scale_ratio * totCpl && (r.rates.id_to_reg ?? 0) >= (tot.id_to_reg ?? 1))
    return { action: "Scale", reason: `Cost per identified person ₹${Math.round(r.cpl)} (≤80% of ₹${Math.round(totCpl)}) with above-average registration conversion`, tone: "good" };
  if (r.budget_used !== null && r.budget_used > 1) return { action: "Over budget", reason: `Spend is ${f(r.budget_used)} of campaign budget`, tone: "bad" };
  return { action: "Maintain", reason: "Leading indicators near average", tone: "neutral" };
}

// ---------------- overview / funnel ----------------
export interface FunnelStage { key: string; label: string; unit: "activity" | "people"; value: number; prev: number | null; conv_from_prev: number | null; drop: number | null; drop_pct: number | null; target: number | null; note?: string }
export interface Overview {
  as_of: string; phase: string; filtered: boolean; campaigns_in_scope: number;
  target: TargetVersion | null; counts: Counts; prev7: Counts; rates: Rates;
  primary: { actual: number; target: number | null; achievement: number | null; gap: number | null };
  budget: { approved: number | null; spent: number; remaining: number | null; used: number | null; campaign_budgets: number };
  cpa: number | null; cpa_attributed: number | null; cpl: number | null; cp_reg: number | null; overall_conversion: number | null;
  funnel: FunnelStage[]; forecast: Forecast;
}

export function overview(data: CleanData, ops: Ops, asOf: string, filters: Filters = {}): Overview {
  const filtered = hasFilter(filters);
  const camps = filterCampaigns(mergedCampaigns(data, ops, asOf), filters);
  const ids = new Set(camps.map((c) => c.campaign_id));
  const pick = (m: Map<string, Counts>) => sumCounts([...m.entries()].filter(([k]) => (k === "__walkin__" ? !filtered : !filtered || ids.has(k))).map(([, v]) => v));
  const counts = pick(countsByCampaign(data, ops, asOf));
  const prev7 = pick(countsByCampaign(data, ops, addDays(asOf, -7)));
  const target = targetAsOf(data, ops, asOf);
  const rates = ratesOf(counts);
  const fc = forecast(data, ops, asOf, filters);
  const goalAtt = filtered ? camps.reduce((s, c) => s + (c.target_attendees ?? 0), 0) || null : target?.attendee_goal ?? null;
  const goalReg = filtered ? camps.reduce((s, c) => s + (c.target_registrations ?? 0), 0) || null : target?.registration_goal ?? null;
  const approved = filtered ? camps.reduce((s, c) => s + (c.budget_inr ?? 0), 0) || null : target?.budget_inr ?? null;
  const st = (key: string, label: string, unit: FunnelStage["unit"], v: number, p: number, prevStage: number | null, tgt: number | null, note?: string): FunnelStage => ({
    key, label, unit, value: v, prev: p, conv_from_prev: unit === "people" && prevStage !== null ? safeDiv(v, prevStage) : null,
    drop: unit === "people" && prevStage !== null ? prevStage - v : null, drop_pct: unit === "people" && prevStage !== null ? safeDiv(prevStage - v, prevStage) : null, target: tgt, note,
  });
  const funnel: FunnelStage[] = [
    st("impressions", "Impressions", "activity", counts.impressions, prev7.impressions, null, null, "Anonymous platform events, not people"),
    st("sessions", "Landing-page sessions", "activity", counts.sessions, prev7.sessions, null, null, "Anonymous sessions incl. repeats"),
    st("identified", "Identified interest", "people", counts.identified, prev7.identified, null, filtered ? null : target?.identified_goal ?? null, "Unique external people identified via campaigns (walk-ins excluded)"),
    st("starts", "Registration started", "people", counts.reg_start_people, prev7.reg_start_people, counts.identified, null, "Unique people with an identified registration_start"),
    st("registrations", "Registered", "people", counts.registrations, prev7.registrations, counts.reg_start_people, goalReg, "Unique external people with a registration (any status)"),
    st("confirmed", "Confirmed (eligible)", "people", counts.confirmed, prev7.confirmed, counts.registrations, null, "Latest status = confirmed at the snapshot"),
    st("attended", "Verified attendees (registered)", "people", counts.attendees_registered, prev7.attendees_registered, counts.confirmed, null, "Admitted + verified external, unique person"),
  ];
  const primaryActual = counts.attendees; // includes walk-ins when unfiltered
  return {
    as_of: asOf, phase: phaseOf(data, asOf), filtered, campaigns_in_scope: camps.length, target, counts, prev7, rates,
    primary: { actual: primaryActual, target: goalAtt, achievement: goalAtt ? primaryActual / goalAtt : null, gap: goalAtt !== null ? Math.max(0, goalAtt - primaryActual) : null },
    budget: { approved, spent: counts.spend, remaining: approved !== null ? approved - counts.spend : null, used: approved ? counts.spend / approved : null, campaign_budgets: camps.filter((c) => !c.archived).reduce((s, c) => s + (c.budget_inr ?? 0), 0) },
    cpa: safeDiv(counts.spend, counts.attendees), cpa_attributed: safeDiv(counts.spend - 0, counts.attendees_registered), cpl: safeDiv(counts.spend, counts.identified), cp_reg: safeDiv(counts.spend, counts.registrations),
    overall_conversion: rates.id_to_att, funnel, forecast: fc,
  };
}

// ---------------- forecast ----------------
export interface Forecast {
  phase: string; method: string; registrations_now: number; runrate_per_day: number; days_left: number; registrations_forecast: number;
  confirmation_rate: number; confirmed_forecast: number; showup: number; showup_source: string; walkin_share: number;
  attendees_forecast: number; low: number; high: number; actual_to_date: number; target: number | null; gap_to_target: number | null;
  required_extra_registrations: number | null; required_runrate: number | null; assumptions: string[];
}
export function forecast(data: CleanData, ops: Ops, asOf: string, filters: Filters = {}, over: Partial<SettingsDoc> = {}): Forecast {
  const s = { ...DEFAULT_SETTINGS, ...ops.settings, ...over };
  const filtered = hasFilter(filters);
  const camps = filterCampaigns(mergedCampaigns(data, ops, asOf), filters);
  const ids = new Set(camps.map((c) => c.campaign_id));
  const pick = (m: Map<string, Counts>) => sumCounts([...m.entries()].filter(([k]) => (k === "__walkin__" ? !filtered : !filtered || ids.has(k))).map(([, v]) => v));
  const now = pick(countsByCampaign(data, ops, asOf));
  const back = pick(countsByCampaign(data, ops, addDays(asOf, -s.runrate_days)));
  const target = filtered ? camps.reduce((a, c) => a + (c.target_attendees ?? 0), 0) || null : targetAsOf(data, ops, asOf)?.attendee_goal ?? null;
  const phase = phaseOf(data, asOf);
  const assumptions: string[] = [];
  if (phase === "post_event") {
    return { phase, method: "Actual (event complete)", registrations_now: now.registrations, runrate_per_day: 0, days_left: 0, registrations_forecast: now.registrations, confirmation_rate: safeDiv(now.confirmed, now.registrations) ?? 0, confirmed_forecast: now.confirmed, showup: safeDiv(now.attendees_registered, now.confirmed) ?? 0, showup_source: "observed", walkin_share: safeDiv(now.walk_ins, now.attendees_registered) ?? 0, attendees_forecast: now.attendees, low: now.attendees, high: now.attendees, actual_to_date: now.attendees, target, gap_to_target: target !== null ? Math.max(0, target - now.attendees) : null, required_extra_registrations: null, required_runrate: null, assumptions: ["Event finished: forecast equals observed verified attendance."] };
  }
  const regClose = s.registration_close;
  const daysLeft = Math.max(0, dayDiff(regClose, asOf));
  const runrate = Math.max(0, (now.registrations - back.registrations) / s.runrate_days);
  const regsF = now.registrations + runrate * daysLeft;
  // confirmation rate on a mature cohort (registered >= 7 days before the snapshot), measured as of the snapshot
  const cut = cutoffOf(asOf), matureCut = cutoffOf(addDays(asOf, -7));
  let mN = 0, mC = 0;
  for (const r of data.registrations) {
    if (r.registered_at > matureCut) continue;
    if (filtered && !ids.has(r.campaign_id)) continue;
    const p = data.personById.get(r.person_id); if (!p || p.person_type !== "external") continue;
    mN++; if (statusAsOf(data, r.registration_id, cut) === "confirmed") mC++;
  }
  const confRate = mN >= 50 ? mC / mN : 0.85;
  assumptions.push(mN >= 50 ? `Confirmation rate ${(confRate * 100).toFixed(1)}% observed on ${mN} registrations at least 7 days old` : "Confirmation rate 85% prior (fewer than 50 mature registrations)");
  const confF = Math.max(now.confirmed, regsF * confRate);
  const showup = s.showup_prior;
  assumptions.push(`Show-up ${(showup * 100).toFixed(0)}% of confirmed (planning prior, editable; no attendance is observable before the event)`);
  assumptions.push(`Walk-ins ${(s.walkin_share * 100).toFixed(0)}% of registered attendees (prior)`);
  assumptions.push(`Registrations continue at the last ${s.runrate_days}-day run-rate (${runrate.toFixed(1)}/day) until registration close ${regClose}`);
  const att = (sh: number) => confF * sh * (1 + s.walkin_share);
  let attF = att(showup), low = att(Math.max(0, showup - 0.1)), high = att(Math.min(1, showup + 0.1));
  const actual = now.attendees;
  if (phase === "during_event") { attF = Math.max(attF, actual); low = Math.max(low, actual); high = Math.max(high, actual); assumptions.push(`Event in progress: ${actual} verified attendees so far`); }
  const gap = target !== null ? Math.max(0, target - attF) : null;
  const reqExtra = gap && confRate && showup ? gap / (showup * (1 + s.walkin_share) * confRate) : null;
  return { phase, method: "Run-rate × confirmation × show-up prior", registrations_now: now.registrations, runrate_per_day: runrate, days_left: daysLeft, registrations_forecast: regsF, confirmation_rate: confRate, confirmed_forecast: confF, showup, showup_source: "prior (setting)", walkin_share: s.walkin_share, attendees_forecast: attF, low, high, actual_to_date: actual, target, gap_to_target: gap, required_extra_registrations: reqExtra, required_runrate: reqExtra !== null && daysLeft > 0 ? reqExtra / daysLeft : null, assumptions };
}

// ---------------- time series ----------------
export interface SeriesPoint { date: string; identified: number; registrations: number; confirmed: number; attendees: number; spend: number; spend_day: number; regs_day: number; impressions_day: number; sessions_day: number; target_regs: number | null; target_att: number | null; budget: number | null }
export function dailySeries(data: CleanData, ops: Ops, asOf: string, filters: Filters = {}, from?: string): SeriesPoint[] {
  const start = from ?? data.historyStart;
  const filtered = hasFilter(filters);
  const ids = new Set(filterCampaigns(mergedCampaigns(data, ops, asOf), filters).map((c) => c.campaign_id));
  const inScope = (cid: string | null) => (cid === null ? !filtered : !filtered || ids.has(cid));
  const n = Math.max(1, dayDiff(asOf, start) + 1);
  const idx = (d: string) => dayDiff(d, start);
  const z = () => new Array(n).fill(0);
  const ident = z(), regs = z(), conf = z(), att = z(), spend = z(), impr = z(), sess = z();
  const add = (arr: number[], d: string, v: number) => { const i = idx(d); if (i >= 0 && i < n) arr[i] += v; else if (i < 0) arr[0] += v; };
  for (const p of data.people) if (p.person_type === "external" && p.first_touch_source === "campaign" && inScope(p.first_campaign_id) && p.first_seen_at.slice(0, 10) <= asOf) add(ident, p.first_seen_at.slice(0, 10), 1);
  for (const r of data.registrations) {
    const p = data.personById.get(r.person_id); if (!p || p.person_type !== "external" || !inScope(r.campaign_id)) continue;
    if (r.registered_at.slice(0, 10) > asOf) continue;
    add(regs, r.registered_at.slice(0, 10), 1);
    // end-of-day confirmed status timeline
    const hs = data.histByReg.get(r.registration_id) ?? [];
    let prevConfirmed = false;
    const byDay = new Map<string, string>();
    for (const h of hs) if (h.effective_at.slice(0, 10) <= asOf) byDay.set(h.effective_at.slice(0, 10), h.status);
    for (const [d, s] of [...byDay.entries()].sort()) { const c = s === "confirmed"; if (c !== prevConfirmed) { add(conf, d, c ? 1 : -1); prevConfirmed = c; } }
  }
  const firstAdm = new Map<string, { d: string; cid: string | null }>();
  for (const k of data.checkins) {
    if (k.result !== "admitted" || k.verification !== "verified") continue;
    const p = data.personById.get(k.person_id); if (!p || p.person_type !== "external") continue;
    const d = k.occurred_at.slice(0, 10); if (d > asOf) continue;
    const cid = k.registration_id ? data.regById.get(k.registration_id)?.campaign_id ?? null : null;
    const ex = firstAdm.get(k.person_id); if (!ex || d < ex.d) firstAdm.set(k.person_id, { d, cid });
  }
  for (const v of firstAdm.values()) if (inScope(v.cid)) add(att, v.d, 1);
  for (const d of data.daily) if (inScope(d.campaign_id) && d.activity_date <= asOf) { add(spend, d.activity_date, d.marketing_spend_inr); add(impr, d.activity_date, d.impressions); add(sess, d.activity_date, d.landing_page_sessions); }
  for (const e of Object.values(ops.entries)) if (inScope(e.campaign_id) && e.date <= asOf) { add(spend, e.date, e.spend_inr); add(ident, e.date, e.identified); add(regs, e.date, e.registrations); add(conf, e.date, e.confirmed); add(att, e.date, e.attendees); add(impr, e.date, e.impressions); add(sess, e.date, e.sessions); }
  const out: SeriesPoint[] = [];
  let ci = 0, cr = 0, cc = 0, ca = 0, cs = 0;
  // linear pacing line from campaign start to registration close for the target in force on each day
  const versions = allTargetVersions(data, ops);
  const s = { ...DEFAULT_SETTINGS, ...ops.settings };
  const paceStart = data.campaigns.reduce((m, c) => (c.planned_start_at.slice(0, 10) < m ? c.planned_start_at.slice(0, 10) : m), "9999");
  for (let i = 0; i < n; i++) {
    const date = addDays(start, i);
    ci += ident[i]; cr += regs[i]; cc += conf[i]; ca += att[i]; cs += spend[i];
    const tv = [...versions].filter((v) => v.effective_at <= cutoffOf(date)).pop();
    const frac = Math.min(1, Math.max(0, dayDiff(date, paceStart) / Math.max(1, dayDiff(s.registration_close, paceStart))));
    out.push({ date, identified: ci, registrations: cr, confirmed: cc, attendees: ca, spend: cs, spend_day: spend[i], regs_day: regs[i], impressions_day: impr[i], sessions_day: sess[i], target_regs: !filtered && tv ? Math.round(tv.registration_goal * frac) : null, target_att: !filtered && tv ? tv.attendee_goal : null, budget: !filtered && tv ? tv.budget_inr : null });
  }
  return out;
}

export function weeklyByCampaign(data: CleanData, ops: Ops, asOf: string, filters: Filters = {}): { week: string; [cid: string]: number | string }[] {
  const ids = filterCampaigns(mergedCampaigns(data, ops, asOf), filters).map((c) => c.campaign_id);
  const weeks = new Map<string, Record<string, number>>();
  const wk = (d: string) => { const day = new Date(`${d}T00:00:00Z`).getUTCDay(); return addDays(d, -((day + 6) % 7)); };
  for (const r of data.registrations) {
    if (r.registered_at.slice(0, 10) > asOf || !ids.includes(r.campaign_id)) continue;
    const p = data.personById.get(r.person_id); if (!p || p.person_type !== "external") continue;
    const w = wk(r.registered_at.slice(0, 10)); if (!weeks.has(w)) weeks.set(w, {});
    const o = weeks.get(w)!; o[r.campaign_id] = (o[r.campaign_id] || 0) + 1;
  }
  for (const e of Object.values(ops.entries)) {
    if (e.date > asOf || !ids.includes(e.campaign_id) || !e.registrations) continue;
    const w = wk(e.date); if (!weeks.has(w)) weeks.set(w, {}); const o = weeks.get(w)!; o[e.campaign_id] = (o[e.campaign_id] || 0) + e.registrations;
  }
  return [...weeks.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([week, o]) => ({ week, ...o }));
}

// ---------------- tasks ----------------
export function taskStatusAsOf(t: TaskDoc, asOf: string): TaskDoc["status"] {
  let s: TaskDoc["status"] = "todo";
  const hist = [...(t.history ?? [])].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.at < b.at ? -1 : 1));
  if (!hist.length) return t.status;
  for (const h of hist) if (h.date <= asOf) s = h.status;
  return s;
}
export interface TaskView extends TaskDoc { status_as_of: TaskDoc["status"]; overdue: boolean; days_to_due: number; owner_name: string | null; campaign_name: string | null }
export function tasksAsOf(data: CleanData, ops: Ops, asOf: string): { visible: TaskView[]; hidden_future: number } {
  const camps = new Map(mergedCampaigns(data, ops, asOf).map((c) => [c.campaign_id, c.name]));
  const all = Object.values(ops.tasks);
  const visible = all.filter((t) => t.created_date <= asOf).map((t) => {
    const s = taskStatusAsOf(t, asOf);
    return { ...t, status_as_of: s, overdue: s !== "done" && t.due_date < asOf, days_to_due: dayDiff(t.due_date, asOf), owner_name: ownerNameOf(data, ops, t.owner_id), campaign_name: t.campaign_id ? camps.get(t.campaign_id) ?? null : null };
  });
  return { visible, hidden_future: all.length - visible.length };
}
export function ownerWorkload(data: CleanData, ops: Ops, asOf: string) {
  const { visible } = tasksAsOf(data, ops, asOf);
  const perf = campaignPerformance(data, ops, asOf, {});
  return allOwners(data, ops).map((o) => {
    const mine = visible.filter((t) => t.owner_id === o.owner_id);
    const camps = perf.filter((c) => c.owner_id === o.owner_id && !c.archived);
    const spend = camps.reduce((s, c) => s + c.counts.spend, 0), att = camps.reduce((s, c) => s + c.counts.attendees_registered, 0), regs = camps.reduce((s, c) => s + c.counts.registrations, 0), conf = camps.reduce((s, c) => s + c.counts.confirmed, 0);
    return {
      owner_id: o.owner_id, owner_name: o.owner_name, campaigns: camps.map((c) => c.campaign_id), spend, registrations: regs, confirmed: conf, attendees: att, cpa: safeDiv(spend, att),
      open_tasks: mine.filter((t) => t.status_as_of !== "done").length, overdue_tasks: mine.filter((t) => t.overdue).length, high_priority_open: mine.filter((t) => t.status_as_of !== "done" && t.priority === "high").length,
      blocked: mine.filter((t) => t.status_as_of === "blocked").length,
    };
  });
}
export function campaignsWithoutOwnerOrNextAction(data: CleanData, ops: Ops, asOf: string) {
  const { visible } = tasksAsOf(data, ops, asOf);
  return mergedCampaigns(data, ops, asOf).filter((c) => !c.archived).map((c) => {
    const open = visible.filter((t) => t.campaign_id === c.campaign_id && t.status_as_of !== "done" && t.next_action.trim());
    return { campaign_id: c.campaign_id, name: c.name, owner_id: c.owner_id, missing_owner: !c.owner_id, missing_next_action: open.length === 0 };
  }).filter((x) => x.missing_owner || x.missing_next_action);
}

// ---------------- simulation ----------------
export interface Simulation { campaign_id: string; name: string; delta_inr: number; base_spend: number; new_spend: number; beta: number; basis: string; outcome_unit: string; base_outcome: number; new_outcome: number; delta_outcome: number; delta_low: number; delta_high: number; marginal_cost: number | null; new_cost_per_outcome: number | null; warnings: string[]; assumptions: string[] }
export function simulateBudgetChange(data: CleanData, ops: Ops, asOf: string, campaign_id: string, delta_inr: number, beta?: number): Simulation {
  const s = { ...DEFAULT_SETTINGS, ...ops.settings };
  const b = beta ?? s.beta;
  const perf = campaignPerformance(data, ops, asOf, { include_archived: true }).find((c) => c.campaign_id === campaign_id);
  if (!perf) throw new Error(`Unknown campaign_id ${campaign_id}`);
  const phase = phaseOf(data, asOf);
  const k = perf.counts;
  const post = phase === "post_event";
  const baseOutcome = post ? k.attendees_registered : k.confirmed * s.showup_prior;
  const unit = post ? "verified attendees (counterfactual for next edition)" : `forecast attendees (confirmed × ${Math.round(s.showup_prior * 100)}% show-up prior)`;
  const warnings: string[] = [];
  if (k.spend <= 0) warnings.push("Campaign has no positive spend to scale from; response curve undefined");
  const ns = k.spend + delta_inr;
  if (ns < 0) warnings.push("Reduction exceeds spend to date; capped at zero");
  const ratio = k.spend > 0 ? Math.max(0, ns) / k.spend : 0;
  const curve = (beta_: number) => (k.spend > 0 ? baseOutcome * Math.pow(ratio, beta_) : baseOutcome);
  const newO = curve(b);
  if (Math.abs(delta_inr) > k.spend) warnings.push("Change is larger than total spend to date: well outside observed range, low confidence");
  if (baseOutcome < 30) warnings.push("Small base outcome (<30): estimate is not reliable");
  return {
    campaign_id, name: perf.name, delta_inr, base_spend: k.spend, new_spend: Math.max(0, ns), beta: b, basis: post ? "observed attendees" : "confirmed registrations × show-up prior",
    outcome_unit: unit, base_outcome: baseOutcome, new_outcome: newO, delta_outcome: newO - baseOutcome, delta_low: curve(0.5) - baseOutcome, delta_high: curve(0.85) - baseOutcome,
    marginal_cost: newO !== baseOutcome ? delta_inr / (newO - baseOutcome) : null, new_cost_per_outcome: safeDiv(Math.max(0, ns), newO), warnings,
    assumptions: [`Diminishing returns: outcome ∝ spend^β with β=${b} (range 0.5–0.85 shown). β is an assumption, not estimated from causal data.`, "Attribution is the recorded source campaign, not proven incrementality.", post ? "Post-event: read as a planning estimate for the next edition." : "Pre-event: outcome uses the show-up prior; no attendance is observable yet."],
  };
}

// ---------------- flexible record query (for unfamiliar questions) ----------------
export const QUERY_TABLES: Record<string, { time: string | null; fields: string[] }> = {
  people: { time: "first_seen_at", fields: ["person_id", "person_name", "person_type", "first_touch_source", "first_campaign_id", "first_campaign_name", "owner_id", "first_seen_at"] },
  lead_interactions: { time: "occurred_at", fields: ["interaction_id", "person_id", "person_name", "event_type", "campaign_id", "campaign_name", "owner_id", "occurred_at"] },
  registrations: { time: "registered_at", fields: ["registration_id", "person_id", "person_name", "campaign_id", "campaign_name", "owner_id", "registered_at", "latest_status", "person_type"] },
  registration_history: { time: "effective_at", fields: ["history_id", "registration_id", "person_id", "status", "campaign_id", "effective_at"] },
  checkins: { time: "occurred_at", fields: ["event_id", "person_id", "person_name", "registration_id", "campaign_id", "result", "verification", "source", "occurred_at", "person_type"] },
  campaign_daily: { time: "activity_date", fields: ["activity_id", "campaign_id", "campaign_name", "owner_id", "activity_date", "impressions", "clicks", "reported_reach", "landing_page_sessions", "registration_starts", "marketing_spend_inr", "platform"] },
};
export interface QueryFilter { field: string; op: "eq" | "neq" | "in" | "contains" | "gte" | "lte" | "is_null" | "not_null"; value?: unknown }
export function queryRecords(data: CleanData, asOf: string, table: string, filters: QueryFilter[] = [], metric = "count", group_by?: string, limit = 8) {
  const spec = QUERY_TABLES[table];
  if (!spec) throw new Error(`Unknown table '${table}'. Available: ${Object.keys(QUERY_TABLES).join(", ")}`);
  const cut = table === "campaign_daily" ? asOf : cutoffOf(asOf);
  let rows: any[] = (({ people: data.people, lead_interactions: data.interactions, registrations: data.registrations, registration_history: data.history, checkins: data.checkins, campaign_daily: data.daily }) as any)[table];
  if (table === "registrations") rows = rows.map((r) => ({ ...r, latest_status: statusAsOf(data, r.registration_id, cutoffOf(asOf)), person_type: data.personById.get(r.person_id)?.person_type }));
  if (table === "checkins") rows = rows.map((r) => ({ ...r, person_type: data.personById.get(r.person_id)?.person_type }));
  if (spec.time) rows = rows.filter((r) => String(r[spec.time!]) <= cut);
  for (const f of filters) {
    if (!spec.fields.includes(f.field)) throw new Error(`Field '${f.field}' not available on ${table}. Fields: ${spec.fields.join(", ")}`);
    rows = rows.filter((r) => {
      const v = r[f.field];
      switch (f.op) {
        case "eq": return String(v) === String(f.value);
        case "neq": return String(v) !== String(f.value);
        case "in": return Array.isArray(f.value) && f.value.map(String).includes(String(v));
        case "contains": return String(v ?? "").toLowerCase().includes(String(f.value ?? "").toLowerCase());
        case "gte": return String(v) >= String(f.value) || (typeof v === "number" && v >= Number(f.value));
        case "lte": return String(v) <= String(f.value) || (typeof v === "number" && v <= Number(f.value));
        case "is_null": return v === null || v === undefined;
        case "not_null": return v !== null && v !== undefined;
        default: throw new Error(`Unknown op ${f.op}`);
      }
    });
  }
  const agg = (rs: any[]) => {
    if (metric === "count") return rs.length;
    const [kind, field] = metric.split(":");
    if (!field || !spec.fields.includes(field)) throw new Error(`metric must be 'count', 'count_distinct:<field>' or 'sum:<field>'`);
    if (kind === "count_distinct") return new Set(rs.map((r) => r[field])).size;
    if (kind === "sum") return rs.reduce((s, r) => s + (Number(r[field]) || 0), 0);
    throw new Error(`Unknown metric ${metric}`);
  };
  const result: any = { table, as_of: asOf, time_field: spec.time, filters, metric, value: agg(rows), rows_matched: rows.length };
  if (group_by) {
    if (!spec.fields.includes(group_by)) throw new Error(`group_by '${group_by}' not available`);
    const g = new Map<string, any[]>();
    for (const r of rows) { const k = String(r[group_by]); if (!g.has(k)) g.set(k, []); g.get(k)!.push(r); }
    result.groups = [...g.entries()].map(([key, rs]) => ({ key, value: agg(rs) })).sort((a, b) => b.value - a.value).slice(0, 25);
  }
  result.sample = rows.slice(0, limit).map((r) => Object.fromEntries(spec.fields.filter((f) => r[f] !== undefined).slice(0, 7).map((f) => [f, r[f]])));
  return result;
}

export function lookupEntity(data: CleanData, ops: Ops, asOf: string, q: string) {
  const s = q.trim().toLowerCase();
  const camps = mergedCampaigns(data, ops, asOf).filter((c) => c.campaign_id.toLowerCase() === s || c.name.toLowerCase().includes(s) || c.channel.toLowerCase().includes(s)).map((c) => ({ type: "campaign", id: c.campaign_id, name: c.name, channel: c.channel, owner_id: c.owner_id, owner_name: c.owner_name, origin: c.origin, archived: c.archived }));
  const owners = allOwners(data, ops).filter((o) => o.owner_id.toLowerCase() === s || o.owner_name.toLowerCase().includes(s)).map((o) => ({ type: "owner", id: o.owner_id, name: o.owner_name }));
  const ppl = data.people.filter((p) => p.person_id.toLowerCase() === s || p.person_name.toLowerCase().includes(s)).slice(0, 15).map((p) => ({ type: "person", id: p.person_id, name: p.person_name, person_type: p.person_type, first_touch_source: p.first_touch_source, first_campaign_id: p.first_campaign_id, registration_id: data.regByPerson.get(p.person_id)?.registration_id ?? null }));
  const names = new Map<string, number>(); for (const p of ppl) names.set(p.name, (names.get(p.name) || 0) + 1);
  return { query: q, campaigns: camps, owners, people: ppl, note: [...names.values()].some((v) => v > 1) ? "Several people share a display name: they are different person_id values and must not be merged." : undefined };
}

export function entriesFor(ops: Ops, campaign_id: string): PerfEntryDoc[] { return Object.values(ops.entries).filter((e) => e.campaign_id === campaign_id).sort((a, b) => (a.date < b.date ? -1 : 1)); }

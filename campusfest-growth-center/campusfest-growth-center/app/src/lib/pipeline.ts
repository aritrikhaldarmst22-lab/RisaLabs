// Raw source -> validation -> deduplication -> indexes. Pure functions (run in browser at load and in tests).
import type { RawTables, EventRow, TargetRow, CampaignRow, DailyRow, PersonRow, InteractionRow, RegistrationRow, RegHistoryRow, CheckinRow, DQIssue, DQTableStat } from "./types";

export const TABLES: (keyof RawTables)[] = ["event", "targets", "campaigns", "campaign_daily", "people", "lead_interactions", "registrations", "registration_history", "checkins"];
export const KEYS: Partial<Record<keyof RawTables, string>> = {
  campaigns: "campaign_id", campaign_daily: "activity_id", people: "person_id", lead_interactions: "interaction_id",
  registrations: "registration_id", registration_history: "history_id", checkins: "event_id",
};

export interface CleanData {
  event: EventRow; targets: TargetRow[]; campaigns: CampaignRow[];
  daily: DailyRow[]; people: PersonRow[]; interactions: InteractionRow[]; registrations: RegistrationRow[];
  history: RegHistoryRow[]; checkins: CheckinRow[];
  personById: Map<string, PersonRow>; regById: Map<string, RegistrationRow>; regByPerson: Map<string, RegistrationRow>;
  histByReg: Map<string, RegHistoryRow[]>;            // sorted ascending (effective_at, history_id)
  sourceOwners: Map<string, string>;                   // owner_id -> owner_name
  dq: { tables: DQTableStat[]; issues: DQIssue[] };
  rawCounts: Record<string, number>;
  eventStartDate: string; eventEndDate: string; historyStart: string; historyEnd: string;
}

function dedupe<T extends Record<string, any>>(rows: T[], key: string, table: string, stats: DQTableStat[], issues: DQIssue[]): T[] {
  const seen = new Map<string, string>();
  const out: T[] = [];
  let exact = 0;
  const conflicts: string[] = [];
  for (const r of rows) {
    const id = r[key];
    const sig = JSON.stringify(r);
    if (seen.has(id)) {
      if (seen.get(id) === sig) exact++;
      else conflicts.push(id);
      continue;
    }
    seen.set(id, sig);
    out.push(r);
  }
  stats.push({ table, raw_rows: rows.length, unique_rows: out.length, exact_duplicates_removed: exact, conflicting_ids: conflicts.length, key });
  if (exact) issues.push({ table, severity: "info", code: "exact_duplicate", message: `${exact} exact repeated ${key} record(s) (import retries) counted once`, count: exact });
  if (conflicts.length) issues.push({ table, severity: "error", code: "conflicting_duplicate", message: `${conflicts.length} ${key} value(s) repeat with different payloads; first copy kept`, count: conflicts.length, examples: conflicts.slice(0, 5) });
  return out;
}

const ENUMS: Record<string, Record<string, string[]>> = {
  people: { person_type: ["external", "internal", "staff", "test"], first_touch_source: ["campaign", "internal_registration", "walk_in", "event_access"] },
  lead_interactions: { event_type: ["page_visit", "brochure_download", "registration_start", "event_question_submitted", "nurture_email_sent", "nurture_email_opened", "nurture_email_clicked", "opted_out"] },
  registration_history: { status: ["interested", "confirmed", "cancelled", "waitlisted"] },
  checkins: { result: ["admitted", "denied", "pending"], verification: ["verified", "unverified"], source: ["scanner", "manual"] },
};
const REQUIRED: Record<string, string[]> = {
  campaigns: ["campaign_id", "campaign_name", "owner_id"], campaign_daily: ["activity_id", "campaign_id", "activity_date", "marketing_spend_inr"],
  people: ["person_id", "person_type", "first_seen_at"], lead_interactions: ["interaction_id", "person_id", "occurred_at", "event_type"],
  registrations: ["registration_id", "person_id", "registered_at", "campaign_id"], registration_history: ["history_id", "registration_id", "effective_at", "status"],
  checkins: ["event_id", "person_id", "occurred_at", "result", "verification"], targets: ["effective_at", "unique_external_visitors_goal", "marketing_budget_inr"],
};

export function buildClean(raw: RawTables): CleanData {
  const stats: DQTableStat[] = [];
  const issues: DQIssue[] = [];
  const rawCounts: Record<string, number> = {};
  for (const t of TABLES) rawCounts[t] = (raw[t] as any[]).length;

  // 1. validation: required fields and enumerations
  for (const [t, cols] of Object.entries(REQUIRED)) {
    const rows = (raw as any)[t] as any[];
    for (const c of cols) {
      const missing = rows.filter((r) => r[c] === null || r[c] === undefined || r[c] === "").length;
      if (missing) issues.push({ table: t, severity: "error", code: "missing_required", message: `${missing} row(s) missing required field ${c}`, count: missing });
    }
  }
  for (const [t, cols] of Object.entries(ENUMS)) {
    const rows = (raw as any)[t] as any[];
    for (const [c, allowed] of Object.entries(cols)) {
      const bad = rows.filter((r) => !allowed.includes(r[c]));
      if (bad.length) issues.push({ table: t, severity: "error", code: "invalid_enum", message: `${bad.length} row(s) with unexpected ${c}`, count: bad.length, examples: bad.slice(0, 3).map((r) => String(r[c])) });
    }
  }

  // 2. dedupe on stable IDs
  const campaigns = dedupe(raw.campaigns, "campaign_id", "campaigns", stats, issues);
  const daily = dedupe(raw.campaign_daily, "activity_id", "campaign_daily", stats, issues);
  const people = dedupe(raw.people, "person_id", "people", stats, issues);
  const interactions = dedupe(raw.lead_interactions, "interaction_id", "lead_interactions", stats, issues);
  const registrations = dedupe(raw.registrations, "registration_id", "registrations", stats, issues);
  const history = dedupe(raw.registration_history, "history_id", "registration_history", stats, issues);
  const checkins = dedupe(raw.checkins, "event_id", "checkins", stats, issues);

  // 3. indexes + referential integrity
  const personById = new Map(people.map((p) => [p.person_id, p]));
  const regById = new Map(registrations.map((r) => [r.registration_id, r]));
  const regByPerson = new Map(registrations.map((r) => [r.person_id, r]));
  const campIds = new Set(campaigns.map((c) => c.campaign_id));
  const histByReg = new Map<string, RegHistoryRow[]>();
  for (const h of history) {
    if (!histByReg.has(h.registration_id)) histByReg.set(h.registration_id, []);
    histByReg.get(h.registration_id)!.push(h);
  }
  for (const arr of histByReg.values()) arr.sort((a, b) => (a.effective_at < b.effective_at ? -1 : a.effective_at > b.effective_at ? 1 : a.history_id < b.history_id ? -1 : 1));

  const orphanRegs = registrations.filter((r) => !personById.has(r.person_id)).length;
  if (orphanRegs) issues.push({ table: "registrations", severity: "error", code: "orphan", message: `${orphanRegs} registration(s) reference unknown person_id`, count: orphanRegs });
  const orphanHist = history.filter((h) => !regById.has(h.registration_id)).length;
  if (orphanHist) issues.push({ table: "registration_history", severity: "error", code: "orphan", message: `${orphanHist} history version(s) reference unknown registration_id`, count: orphanHist });
  const badChkReg = checkins.filter((k) => k.registration_id && (!regById.has(k.registration_id) || regById.get(k.registration_id)!.person_id !== k.person_id)).length;
  if (badChkReg) issues.push({ table: "checkins", severity: "error", code: "reg_person_mismatch", message: `${badChkReg} check-in(s) whose registration belongs to another person`, count: badChkReg });
  const unknownCamp = [...daily, ...registrations].filter((r: any) => r.campaign_id && !campIds.has(r.campaign_id)).length;
  if (unknownCamp) issues.push({ table: "campaign_daily/registrations", severity: "error", code: "unknown_campaign", message: `${unknownCamp} row(s) reference unknown campaign_id`, count: unknownCamp });

  // 4. informative checks the analyst (and the AI) must respect
  const nameCount = new Map<string, Set<string>>();
  for (const p of people) { if (!nameCount.has(p.person_name)) nameCount.set(p.person_name, new Set()); nameCount.get(p.person_name)!.add(p.person_id); }
  const shared = [...nameCount.entries()].filter(([, s]) => s.size > 1);
  if (shared.length) issues.push({ table: "people", severity: "info", code: "shared_names", message: `${shared.length} display name(s) belong to more than one person_id; identity is always person_id`, count: shared.length, examples: shared.map(([n, s]) => `${n} (${[...s].join(", ")})`) });
  const nonExt = people.filter((p) => p.person_type !== "external");
  if (nonExt.length) issues.push({ table: "people", severity: "info", code: "non_external", message: `${nonExt.length} internal/staff/test identities excluded from external attendee metrics`, count: nonExt.length });
  const failed = checkins.filter((k) => !(k.result === "admitted" && k.verification === "verified"));
  if (failed.length) issues.push({ table: "checkins", severity: "info", code: "not_verified_admission", message: `${failed.length} check-in observation(s) denied or pending/unverified; not counted as attendance`, count: failed.length });
  const multi = new Map<string, number>();
  for (const k of checkins) if (k.result === "admitted" && k.verification === "verified") multi.set(k.person_id, (multi.get(k.person_id) || 0) + 1);
  const repeaters = [...multi.values()].filter((v) => v > 1).length;
  if (repeaters) issues.push({ table: "checkins", severity: "info", code: "repeat_admissions", message: `${repeaters} people have more than one verified admission (re-entry / both days); counted once`, count: repeaters });
  const credits = daily.filter((d) => d.marketing_spend_inr < 0);
  if (credits.length) issues.push({ table: "campaign_daily", severity: "info", code: "vendor_credit", message: `${credits.length} negative spend posting(s) (vendor credits) netted on posting date`, count: credits.length, examples: credits.map((d) => `${d.activity_id} ${d.marketing_spend_inr}`) });
  const ev = raw.event[0];
  const eventEndDate = ev.event_ends_at.slice(0, 10);
  const post = daily.filter((d) => d.activity_date > eventEndDate);
  if (post.length) issues.push({ table: "campaign_daily", severity: "warning", code: "post_event_adjustment", message: `${post.length} spend posting(s) dated after the event (post-event corrections); event-day and final snapshots differ`, count: post.length, examples: post.map((d) => `${d.activity_id} ${d.activity_date} ${d.marketing_spend_inr}`) });
  const zeroSpendDays = daily.filter((d) => d.marketing_spend_inr === 0).length;
  issues.push({ table: "campaign_daily", severity: "info", code: "batched_postings", message: `Spend is posted in batches: ${daily.length - zeroSpendDays} of ${daily.length} daily rows carry spend; daily spend is not daily activity cost`, count: daily.length - zeroSpendDays });
  issues.push({ table: "campaign_daily", severity: "info", code: "anonymous_activity", message: "Impressions, clicks, reach, sessions and registration-start events are anonymous activity counts, not unique people; summed reach is not unique reach", count: 0 });
  const owners = new Map<string, string>();
  const ownerConflicts = new Set<string>();
  for (const r of [...campaigns, ...daily, ...people] as any[]) {
    if (!r.owner_id) continue;
    if (owners.has(r.owner_id) && owners.get(r.owner_id) !== r.owner_name) ownerConflicts.add(r.owner_id);
    owners.set(r.owner_id, r.owner_name);
  }
  if (ownerConflicts.size) issues.push({ table: "owners", severity: "warning", code: "owner_label_conflict", message: `owner_id(s) with differing names: ${[...ownerConflicts].join(", ")}`, count: ownerConflicts.size });

  return {
    event: ev, targets: [...raw.targets].sort((a, b) => (a.effective_at < b.effective_at ? -1 : 1)), campaigns, daily, people, interactions, registrations, history, checkins,
    personById, regById, regByPerson, histByReg, sourceOwners: owners,
    dq: { tables: stats, issues }, rawCounts,
    eventStartDate: ev.event_starts_at.slice(0, 10), eventEndDate, historyStart: ev.history_start, historyEnd: ev.history_end,
  };
}

/** Browser loader: fetches every raw table published beside the page. */
export async function fetchRaw(base = "data/raw/", onProgress?: (done: number, total: number) => void): Promise<RawTables> {
  let done = 0;
  const entries = await Promise.all(TABLES.map(async (t) => {
    const res = await fetch(`${base}${t}.json`);
    if (!res.ok) throw new Error(`Could not load ${t}.json (${res.status})`);
    const rows = await res.json();
    onProgress?.(++done, TABLES.length);
    return [t, rows] as const;
  }));
  return Object.fromEntries(entries) as unknown as RawTables;
}

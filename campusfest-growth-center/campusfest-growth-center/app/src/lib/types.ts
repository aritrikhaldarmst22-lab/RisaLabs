// ---------- Source rows (exact columns of the supplied Attendee Dataset; timestamps IST, naive ISO) ----------
export interface EventRow { event_name: string; history_start: string; history_end: string; event_starts_at: string; event_ends_at: string; timezone: string; currency: string; fictional: boolean }
export interface TargetRow { effective_at: string; identified_external_people_goal: number; registration_goal: number; unique_external_visitors_goal: number; marketing_budget_inr: number; target_version: string }
export interface CampaignRow { campaign_name: string; channel: string; target_audience: string; objective: string; owner_name: string; created_at: string; planned_start_at: string; planned_end_at: string; campaign_id: string; owner_id: string }
export interface DailyRow { campaign_name: string; owner_name: string; activity_date: string; impressions: number; clicks: number; reported_reach: number; landing_page_sessions: number; registration_starts: number; marketing_spend_inr: number; platform: string; activity_id: string; campaign_id: string; owner_id: string }
export interface PersonRow { person_name: string; person_type: "external" | "internal" | "staff" | "test"; first_seen_at: string; first_touch_source: string; first_campaign_name: string | null; owner_name: string; person_id: string; first_campaign_id: string | null; owner_id: string }
export interface InteractionRow { person_name: string; campaign_name: string; owner_name: string; occurred_at: string; event_type: string; detail: string; interaction_id: string; person_id: string; campaign_id: string; owner_id: string }
export interface RegistrationRow { person_name: string; campaign_name: string; owner_name: string; registered_at: string; registration_id: string; person_id: string; campaign_id: string; owner_id: string }
export interface RegHistoryRow { person_name: string; campaign_name: string; owner_name: string; effective_at: string; status: "interested" | "confirmed" | "cancelled" | "waitlisted"; history_id: string; registration_id: string; person_id: string; campaign_id: string; owner_id: string }
export interface CheckinRow { person_name: string; campaign_name: string | null; owner_name: string; occurred_at: string; result: "admitted" | "denied" | "pending"; verification: "verified" | "unverified"; source: "scanner" | "manual"; event_id: string; person_id: string; registration_id: string | null; campaign_id: string | null; owner_id: string }

export interface RawTables {
  event: EventRow[]; targets: TargetRow[]; campaigns: CampaignRow[]; campaign_daily: DailyRow[]; people: PersonRow[];
  lead_interactions: InteractionRow[]; registrations: RegistrationRow[]; registration_history: RegHistoryRow[]; checkins: CheckinRow[];
}
export type TableName = keyof RawTables;

export interface DQIssue { table: string; severity: "info" | "warning" | "error"; code: string; message: string; count: number; examples?: string[] }
export interface DQTableStat { table: string; raw_rows: number; unique_rows: number; exact_duplicates_removed: number; conflicting_ids: number; key: string }

// ---------- Operational records (persisted in db / sandbox) ----------
export type CampaignStatus = "planned" | "active" | "paused" | "completed";
export interface CampaignDoc {
  campaign_id: string;
  origin: "source" | "app";
  name?: string; channel?: string; owner_id?: string | null; audience?: string; segment?: string; objective?: string;
  planned_start?: string; planned_end?: string;            // YYYY-MM-DD
  budget_inr?: number | null; target_registrations?: number | null; target_attendees?: number | null;
  status_override?: CampaignStatus | null; archived?: boolean; notes?: string;
  assumption_note?: string;                                  // why budget/targets are planning assumptions
  updated_at?: string; updated_by?: string;
}
export interface PerfEntryDoc {
  entry_id: string; campaign_id: string; date: string;      // YYYY-MM-DD (IST day)
  spend_inr: number; impressions: number; clicks: number; sessions: number;
  identified: number; registrations: number; confirmed: number; attendees: number;
  note: string; created_at: string; created_by?: string;
}
export type TaskStatus = "todo" | "in_progress" | "blocked" | "done";
export type Priority = "high" | "medium" | "low";
export interface TaskDoc {
  task_id: string; title: string; description: string; campaign_id: string | null; owner_id: string | null;
  priority: Priority; status: TaskStatus; due_date: string; created_date: string; next_action: string; notes: string;
  source: "manual" | "ai" | "seed" | "copilot"; ai_rationale?: string; origin_ref?: string;
  history: { date: string; status: TaskStatus; at: string }[];
  created_at: string; updated_at: string;
}
export interface TargetVersionDoc { version_id: string; effective_at: string; identified_external_people_goal: number; registration_goal: number; unique_external_visitors_goal: number; marketing_budget_inr: number; target_version: string; created_at: string; origin: "app" }
export interface OwnerDoc { owner_id: string; owner_name: string; role?: string; origin: "source" | "app" }
export interface SettingsDoc { showup_prior: number; walkin_share: number; registration_close: string; runrate_days: number; beta: number; default_as_of?: string }
export interface AuditDoc { audit_id: string; at: string; action: string; entity: string; entity_id: string; summary: string; mode: "shared" | "sandbox" }

export interface Ops {
  campaigns: Record<string, CampaignDoc>; entries: Record<string, PerfEntryDoc>; tasks: Record<string, TaskDoc>;
  targets: Record<string, TargetVersionDoc>; owners: Record<string, OwnerDoc>; settings: SettingsDoc; audit: AuditDoc[];
}

export interface Filters { campaign_ids?: string[]; channel?: string; owner_id?: string; status?: CampaignStatus | "archived"; segment?: string; include_archived?: boolean }

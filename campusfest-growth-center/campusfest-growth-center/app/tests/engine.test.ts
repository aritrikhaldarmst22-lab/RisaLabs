import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { buildClean, TABLES } from "../src/lib/pipeline";
import { overview, countsByCampaign, campaignPerformance, forecast, dailySeries, queryRecords, lookupEntity, simulateBudgetChange, tasksAsOf, targetAsOf, DEFAULT_SETTINGS } from "../src/lib/engine";
import { diagnose } from "../src/lib/diagnostics";
import type { Ops, RawTables } from "../src/lib/types";

const dir = path.join(__dirname, "../public/data/raw");
const raw = Object.fromEntries(TABLES.map((t) => [t, JSON.parse(fs.readFileSync(path.join(dir, `${t}.json`), "utf8"))])) as unknown as RawTables;
const ref = JSON.parse(fs.readFileSync(path.join(__dirname, "reference_metrics.json"), "utf8"));
const data = buildClean(raw);
const emptyOps = (): Ops => ({ campaigns: {}, entries: {}, tasks: {}, targets: {}, owners: {}, settings: { ...DEFAULT_SETTINGS }, audit: [] });

describe("pipeline: dedupe & validation", () => {
  it("removes exact import repeats by stable ID", () => {
    const t = Object.fromEntries(data.dq.tables.map((s) => [s.table, s]));
    expect(t.campaign_daily.exact_duplicates_removed).toBe(2);
    expect(t.registration_history.exact_duplicates_removed).toBe(4);
    expect(t.checkins.exact_duplicates_removed).toBe(20);
    expect(t.checkins.unique_rows).toBe(3370);
    expect(data.dq.issues.filter((i) => i.severity === "error")).toEqual([]);
  });
  it("flags shared display names without merging people", () => {
    const i = data.dq.issues.find((x) => x.code === "shared_names")!;
    expect(i.count).toBe(3);
    expect(data.people.length).toBe(3685);
  });
});

describe("engine matches independent Python reference (all snapshot dates)", () => {
  const ops = emptyOps();
  for (const r of ref.overall) {
    it(`overall @ ${r.as_of}`, () => {
      const ov = overview(data, ops, r.as_of);
      const c = ov.counts;
      expect(ov.target?.target_version ?? null).toBe(r.target_version);
      expect(c.impressions).toBe(r.impressions);
      expect(c.clicks).toBe(r.clicks);
      expect(c.sessions).toBe(r.sessions);
      expect(c.spend).toBe(r.spend_inr);
      expect(c.identified).toBe(r.identified_campaign);
      expect(c.identified + c.identified_walkin).toBe(r.identified_external);
      expect(c.reg_start_people).toBe(r.registration_start_people);
      expect(c.registrations).toBe(r.registrations);
      expect(c.confirmed).toBe(r.status_confirmed);
      expect(c.interested).toBe(r.status_interested);
      expect(c.waitlisted).toBe(r.status_waitlisted);
      expect(c.cancelled).toBe(r.status_cancelled);
      expect(c.attendees).toBe(r.attendees);
      expect(c.walk_ins).toBe(r.attendees_walk_in);
      if (r.cost_per_attendee !== null) expect(Math.round((ov.cpa ?? 0) * 100) / 100).toBeCloseTo(r.cost_per_attendee, 2);
    });
  }
  for (const r of ref.by_campaign) {
    it(`campaign ${r.campaign} @ ${r.as_of}`, () => {
      const c = countsByCampaign(data, ops, r.as_of).get(r.campaign)!;
      expect(c.spend).toBe(r.spend_inr);
      expect(c.identified).toBe(r.identified_campaign);
      expect(c.reg_start_people).toBe(r.registration_start_people);
      expect(c.registrations).toBe(r.registrations);
      expect(c.confirmed).toBe(r.status_confirmed);
      expect(c.attendees).toBe(r.attendees);
    });
  }
});

describe("traps from the brief", () => {
  const ops = emptyOps();
  it("counts unique external verified people, not admission rows or staff", () => {
    const ov = overview(data, ops, "2025-04-20");
    expect(ov.counts.attendees).toBe(2050);           // not 3,290 admission rows, not 2,090 incl. internal/staff/test
    expect(ov.counts.walk_ins).toBe(125);
  });
  it("no future leakage into earlier snapshots", () => {
    expect(overview(data, ops, "2025-04-11").counts.attendees).toBe(0);
    expect(overview(data, ops, "2025-04-12").counts.attendees).toBe(1430);
    expect(overview(data, ops, "2025-03-14").target?.target_version).toBe("Attendee launch plan");
    expect(overview(data, ops, "2025-03-15").target?.target_version).toBe("Attendee revised plan");
  });
  it("latest history version, never summed", () => {
    const ov = overview(data, ops, "2025-04-20");
    expect(ov.counts.confirmed + ov.counts.cancelled + ov.counts.waitlisted + ov.counts.interested).toBe(ov.counts.registrations);
  });
  it("event-day vs final spend (post-event credits)", () => {
    expect(overview(data, ops, "2025-04-13").counts.spend).toBe(276500);
    expect(overview(data, ops, "2025-04-20").counts.spend).toBe(274000);
  });
  it("query tool respects snapshot and counts distinct people", () => {
    const q = queryRecords(data, "2025-04-20", "checkins", [{ field: "result", op: "eq", value: "denied" }], "count");
    expect(q.value).toBe(50);
    const d = queryRecords(data, "2025-04-20", "checkins", [{ field: "result", op: "eq", value: "admitted" }, { field: "verification", op: "eq", value: "verified" }, { field: "person_type", op: "eq", value: "external" }], "count_distinct:person_id");
    expect(d.value).toBe(2050);
    expect(queryRecords(data, "2025-03-01", "checkins", [], "count").value).toBe(0);
  });
  it("lookup separates same-name people", () => {
    const l = lookupEntity(data, ops, "2025-04-20", "Harsh Kapoor");
    expect(l.people.length).toBe(2);
    expect(new Set(l.people.map((p) => p.id)).size).toBe(2);
  });
});

describe("operational overlay changes analytics", () => {
  it("manual entries, budgets and targets flow into metrics", () => {
    const ops = emptyOps();
    const before = overview(data, ops, "2025-04-20");
    ops.entries.e1 = { entry_id: "e1", campaign_id: "C04", date: "2025-04-05", spend_inr: 10000, impressions: 0, clicks: 0, sessions: 0, identified: 100, registrations: 80, confirmed: 70, attendees: 60, note: "test", created_at: "x" };
    ops.targets.t1 = { version_id: "t1", effective_at: "2025-04-15T09:00:00", identified_external_people_goal: 4000, registration_goal: 3500, unique_external_visitors_goal: 2500, marketing_budget_inr: 320000, target_version: "Test", created_at: "x", origin: "app" };
    const after = overview(data, ops, "2025-04-20");
    expect(after.counts.spend).toBe(before.counts.spend + 10000);
    expect(after.counts.attendees).toBe(before.counts.attendees + 60);
    expect(after.target?.attendee_goal).toBe(2500);
    expect(overview(data, ops, "2025-04-04").counts.registrations).toBe(overview(data, emptyOps(), "2025-04-04").counts.registrations);
  });
  it("forecast uses no future attendance and responds to the show-up setting", () => {
    const ops = emptyOps();
    const f1 = forecast(data, ops, "2025-03-31");
    expect(f1.actual_to_date).toBe(0);
    ops.settings.showup_prior = 0.8;
    const f2 = forecast(data, ops, "2025-03-31");
    expect(f2.attendees_forecast).toBeGreaterThan(f1.attendees_forecast);
  });
  it("simulation is monotonic and flags extrapolation", () => {
    const s = simulateBudgetChange(data, emptyOps(), "2025-04-20", "C04", 31000);
    expect(s.delta_outcome).toBeGreaterThan(0);
    expect(s.delta_outcome).toBeLessThan(385);       // diminishing returns: doubling spend < doubles outcome
  });
  it("tasks: created-after-snapshot hidden; overdue relative to as-of", () => {
    const ops = emptyOps();
    ops.tasks.t = { task_id: "t", title: "x", description: "", campaign_id: "C02", owner_id: "T04", priority: "high", status: "todo", due_date: "2025-04-01", created_date: "2025-03-20", next_action: "y", notes: "", source: "manual", history: [{ date: "2025-03-20", status: "todo", at: "a" }], created_at: "a", updated_at: "a" };
    expect(tasksAsOf(data, ops, "2025-03-19").visible.length).toBe(0);
    expect(tasksAsOf(data, ops, "2025-04-02").visible[0].overdue).toBe(true);
  });
  it("diagnostics run at pre, during and post event", () => {
    for (const d of ["2025-03-01", "2025-04-12", "2025-04-20"]) expect(diagnose(data, emptyOps(), d).length).toBeGreaterThan(0);
    const post = diagnose(data, emptyOps(), "2025-04-20");
    expect(post.find((i) => i.kind === "bottleneck")?.title).toContain("Verified attendees");
    const series = dailySeries(data, emptyOps(), "2025-04-20");
    expect(series[series.length - 1].registrations).toBe(2800);
    expect(series[series.length - 1].attendees).toBe(2050);
    expect(series[series.length - 1].confirmed).toBe(2500);
  });
});

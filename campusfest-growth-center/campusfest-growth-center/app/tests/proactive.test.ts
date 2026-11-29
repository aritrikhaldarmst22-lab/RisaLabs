import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { buildClean, TABLES } from "../src/lib/pipeline";
import { DEFAULT_SETTINGS, campaignPerformance, allOwners, mergedCampaigns, forecast, overview } from "../src/lib/engine";
import { buildNudges, briefing, pulse, diffPulse, changeNudge, verdictOf, nudgeKey } from "../src/lib/proactive";
import { buildTools } from "../src/ai/tools";
import { OpsStore } from "../src/lib/store";
import type { Ops, RawTables, TaskDoc } from "../src/lib/types";

const dir = path.join(__dirname, "../public/data/raw");
const raw = Object.fromEntries(TABLES.map((t) => [t, JSON.parse(fs.readFileSync(path.join(dir, `${t}.json`), "utf8"))])) as unknown as RawTables;
const data = buildClean(raw);
const seed = JSON.parse(fs.readFileSync(path.join(__dirname, "../public/data/seed/ops_seed.json"), "utf8"));
const ops = (): Ops => ({ campaigns: JSON.parse(JSON.stringify(seed.campaigns)), entries: {}, tasks: JSON.parse(JSON.stringify(seed.tasks)), targets: {}, owners: {}, settings: { ...DEFAULT_SETTINGS }, audit: [] });
const TOOL_NAMES = new Set(buildTools(() => ({ data, ops: ops(), asOf: "2025-04-13", filters: {} }), { onProposal: () => {} }).map((t) => t.name));
const VIEWS = new Set(["overview", "campaigns", "trends", "tasks", "data"]);
const TAGS = new Set(["Observed", "Calculated", "Inference", "Assumption", "Missing data"]);
const task = (id: string, extra: Partial<TaskDoc>): TaskDoc => ({ task_id: id, title: "t", description: "", campaign_id: null, owner_id: null, priority: "medium", status: "todo", due_date: "2025-04-20", created_date: "2025-04-01", next_action: "x", notes: "", source: "copilot", history: [{ date: "2025-04-01", status: "todo", at: "2025-04-01T00:00:00Z" }], created_at: "2025-04-01T00:00:00Z", updated_at: "2025-04-01T00:00:00Z", ...extra });

describe("Proactive copilot: nudges are grounded in the live engine", () => {
  for (const asOf of ["2025-03-15", "2025-03-31", "2025-04-12", "2025-04-13", "2025-04-20"]) {
    it(`every nudge at ${asOf} is actionable, valid and traceable`, () => {
      const o = ops(), n = buildNudges(data, o, asOf);
      const owners = new Set(allOwners(data, o).map((x) => x.owner_id)), camps = new Set(mergedCampaigns(data, o, asOf).map((c) => c.campaign_id));
      expect(n.length).toBeGreaterThan(3);
      expect(new Set(n.map((x) => x.id)).size).toBe(n.length);
      for (const x of n) {
        expect(x.ask.length).toBeGreaterThan(20);
        expect(VIEWS.has(x.view)).toBe(true);
        expect(TAGS.has(x.tag)).toBe(true);
        if (x.tool) expect(TOOL_NAMES.has(x.tool.name)).toBe(true);
        if (x.task) {
          expect(x.task.due_date >= asOf).toBe(true);
          if (x.task.owner_id) expect(owners.has(x.task.owner_id)).toBe(true);
          if (x.task.campaign_id) expect(camps.has(x.task.campaign_id)).toBe(true);
          expect(x.task.title.length).toBeGreaterThan(3);
        }
      }
      // one alert card per campaign: no campaign is repeated across campaign cards
      const campCards = n.filter((x) => x.id.startsWith("camp-") || x.id.startsWith("verdict-")).map((x) => x.campaign_id);
      expect(new Set(campCards).size).toBe(campCards.length);
    });
  }

  it("event end: bottleneck names Paid Social and drafts a task for its owner; the Paid Social card carries the engine's CPA", () => {
    const asOf = "2025-04-13", o = ops(), n = buildNudges(data, o, asOf);
    const perf = campaignPerformance(data, o, asOf), ps = perf.find((c) => c.campaign_id === "C02")!;
    const b = n.find((x) => x.id === "bottleneck")!;
    expect(b.title).toContain("Verified attendees");
    expect(b.campaign_id).toBe("C02");
    expect(b.task?.owner_id).toBe(ps.owner_id);
    expect(b.verdict ?? null).toBeNull();
    const card = n.find((x) => x.id === "camp-C02")!;
    expect(card.verdict).toBe("stop");
    expect(card.body).toContain(`₹${Math.round(ps.cpa!)}`);
    expect(card.lines!.length).toBeGreaterThanOrEqual(3);
    expect(n.some((x) => x.kind === "movement")).toBe(false); // registration is closed after the event
  });

  it("pre-event: forecast shortfall is tagged as an assumption, and the weekly movement equals the campaign trends", () => {
    const asOf = "2025-03-31", o = ops(), n = buildNudges(data, o, asOf);
    const s = n.find((x) => x.id === "shortfall-attendees")!;
    expect(s.tag).toBe("Assumption");
    expect(s.body).toContain(Math.round(forecast(data, o, asOf).attendees_forecast).toLocaleString("en-IN"));
    const perf = campaignPerformance(data, o, asOf).filter((c) => !c.archived);
    const last = perf.reduce((a, c) => a + c.trend.regs_last7, 0), prev = perf.reduce((a, c) => a + c.trend.regs_prev7, 0);
    const m = n.find((x) => x.id === "movement")!;
    expect(m.title).toContain(`${last.toLocaleString("en-IN")} vs ${prev.toLocaleString("en-IN")}`);
    // post-event ledger corrections are not visible at this snapshot, so no data-quality nudge about them
    expect(n.some((x) => x.id === "dq" && /after the event/.test(x.body))).toBe(false);
  });

  it("scale candidates are merged into one card, cheapest first", () => {
    const n = buildNudges(data, ops(), "2025-04-20");
    const wins = n.filter((x) => x.kind === "win");
    expect(wins.length).toBe(1);
    expect(wins[0].lines![0]).toMatch(/^Student Referrals: ₹69 per verified attendee$/);
  });

  it("a nudge already tracked by an open task offers no second draft; a finished task does not count", () => {
    const o = ops();
    o.tasks["T-900"] = task("T-900", { origin_ref: "camp-C02", campaign_id: "C02" });
    expect(buildNudges(data, o, "2025-04-13").find((x) => x.id === "camp-C02")!.tracked_by).toBe("T-900");
    o.tasks["T-900"] = task("T-900", { origin_ref: "camp-C02", campaign_id: "C02", status: "done", history: [{ date: "2025-04-01", status: "todo", at: "x" }, { date: "2025-04-05", status: "done", at: "y" }] });
    expect(buildNudges(data, o, "2025-04-13").find((x) => x.id === "camp-C02")!.tracked_by).toBeNull();
  });

  it("ids and titles are stable for the same state (dismissals persist)", () => {
    const a = buildNudges(data, ops(), "2025-04-13").map(nudgeKey), b = buildNudges(data, ops(), "2025-04-13").map(nudgeKey);
    expect(a).toEqual(b);
  });

  it("briefing states the primary outcome against the goal", () => {
    const o = ops(), n = buildNudges(data, o, "2025-04-13");
    const t = briefing(data, o, "2025-04-13", n).text;
    expect(t).toContain("2,050 verified attendees vs goal 2,200 (93.2%)");
    const pre = briefing(data, o, "2025-03-31", buildNudges(data, o, "2025-03-31"));
    expect(pre.text).toMatch(/^Forecast 1,877 attendees \(range 1,609–2,145\)/);
    expect(pre.tag).toBe("Assumption");
  });

  it("verdict language maps engine recommendations to scale / change / stop", () => {
    expect(verdictOf("Cut / reallocate")).toBe("stop");
    expect(verdictOf("Reduce spend / retarget")).toBe("stop");
    expect(verdictOf("Fix show-up")).toBe("change");
    expect(verdictOf("Run reconfirmation")).toBe("change");
    expect(verdictOf("Scale next edition")).toBe("scale");
    expect(verdictOf("Maintain")).toBeNull();
    expect(verdictOf("Insufficient data")).toBeNull();
  });
});

describe("Proactive copilot: before/after impact of edits", () => {
  it("a result entry inside the snapshot moves the forecast, registrations and spend by the right amounts", () => {
    const asOf = "2025-03-31", o = ops(), a = pulse(data, o, asOf);
    o.entries["E-T1"] = { entry_id: "E-T1", campaign_id: "C04", date: "2025-03-30", spend_inr: 2000, impressions: 0, clicks: 0, sessions: 0, identified: 60, registrations: 50, confirmed: 45, attendees: 0, note: "test", created_at: "2025-03-30T00:00:00Z" } as any;
    const b = pulse(data, o, asOf), lines = diffPulse(a, b);
    const f0 = Math.round(forecast(data, ops(), asOf).attendees_forecast), f1 = Math.round(forecast(data, o, asOf).attendees_forecast);
    expect(f1).not.toBe(f0);
    expect(lines).toContain(`Forecast attendees: ${f0.toLocaleString("en-IN")} → ${f1.toLocaleString("en-IN")} (+${(f1 - f0).toLocaleString("en-IN")})`);
    expect(lines.some((l) => l.startsWith("Registrations: ") && l.endsWith("(+50)"))).toBe(true);
    expect(lines.some((l) => l.startsWith("Spend: ₹2,48,150 → ₹2,50,150"))).toBe(true);
    const n = changeNudge(a, b, "Result entry added to C04", "entries");
    expect(n.kind).toBe("change");
    expect(n.view).toBe("campaigns");
    expect(n.body).toContain("Every view and the AI analyst now use these numbers");
  });

  it("an edit dated after the snapshot changes nothing and says so", () => {
    const asOf = "2025-03-31", o = ops(), a = pulse(data, o, asOf);
    o.entries["E-T2"] = { entry_id: "E-T2", campaign_id: "C04", date: "2025-04-10", spend_inr: 9000, impressions: 0, clicks: 0, sessions: 0, identified: 90, registrations: 80, confirmed: 70, attendees: 0, note: "future", created_at: "2025-04-10T00:00:00Z" } as any;
    const b = pulse(data, o, asOf);
    expect(diffPulse(a, b)).toEqual([]);
    expect(changeNudge(a, b, "Result entry added", "entries").body).toMatch(/No KPI, forecast or alert changed at the 2025-03-31 snapshot/);
  });

  it("a budget cut that flips a campaign over budget raises a new alert line", () => {
    const asOf = "2025-04-13", o = ops(), a = pulse(data, o, asOf);
    o.campaigns.C05 = { ...o.campaigns.C05, budget_inr: 10000 };
    const lines = diffPulse(a, pulse(data, o, asOf));
    expect(lines.some((l) => /Student Referrals: budget ₹\d[\d,]* → ₹10,000/.test(l))).toBe(true);
    expect(lines.some((l) => l.startsWith("New alert: Over campaign budget: Student Referrals"))).toBe(true);
    expect(overview(data, o, asOf).primary.actual).toBe(2050); // budgets are plans: they never change observed outcomes
  });

  it("the store announces every write before and after it lands", async () => {
    const st = new OpsStore();
    await st.init(seed);
    const ev: string[] = [];
    const off = st.onChange((e) => ev.push(`${e.phase}:${e.entity}:${e.id}`));
    await st.put("tasks", "T-950", task("T-950", {}), "test");
    await st.setSettings({ showup_prior: 0.75 });
    off();
    await st.put("tasks", "T-951", task("T-951", {}), "after unsubscribe");
    expect(ev).toEqual(["before:tasks:T-950", "after:tasks:T-950", "before:settings:forecast", "after:settings:forecast"]);
  });
});

import { followUps } from "../src/ai/followups";
describe("AI analyst: proactive follow-ups are grounded in the tools used and live campaigns", () => {
  it("after a campaign answer it offers the worst→best reallocation by name and a task hand-off", () => {
    const f = followUps({ id: "a", role: "assistant", content: "x", traces: [{ name: "get_campaigns", input: {} }] }, data, ops(), "2025-04-13");
    expect(f).toContain("What happens if we move ₹20,000 from Creator Partners to Student Referrals?");
    expect(f).toContain("Turn the top recommendation into a task for its owner.");
    expect(f.length).toBeLessThanOrEqual(3);
  });
  it("pre-event it ranks by cost per identified person, and always keeps an honesty prompt available", () => {
    const f = followUps({ id: "a", role: "assistant", content: "x", traces: [{ name: "forecast_outcome", input: {} }] }, data, ops(), "2025-03-31");
    expect(f).toEqual(["What would the forecast be if show-up were 5 points higher?", "What can the data not tell us here?"]);
  });
});

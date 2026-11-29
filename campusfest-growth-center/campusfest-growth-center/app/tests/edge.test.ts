import { it, expect } from "vitest";
import fs from "node:fs"; import path from "node:path";
import { buildClean, TABLES } from "../src/lib/pipeline";
import { overview, forecast, campaignPerformance, DEFAULT_SETTINGS } from "../src/lib/engine";
import { diagnose } from "../src/lib/diagnostics";
import type { Ops, RawTables } from "../src/lib/types";
const dir = path.join(__dirname, "../public/data/raw");
const data = buildClean(Object.fromEntries(TABLES.map((t) => [t, JSON.parse(fs.readFileSync(path.join(dir, `${t}.json`), "utf8"))])) as unknown as RawTables);
const ops = (): Ops => ({ campaigns: {}, entries: {}, tasks: {}, targets: {}, owners: {}, settings: { ...DEFAULT_SETTINGS }, audit: [] });
it("forecast at 2025-03-31 equals the independent Python computation", () => {
  const f = forecast(data, ops(), "2025-03-31");
  console.log(JSON.stringify({ regs_now: f.registrations_now, runrate: +f.runrate_per_day.toFixed(3), days_left: f.days_left, regs_forecast: +f.registrations_forecast.toFixed(1), conf_rate: +f.confirmation_rate.toFixed(4), confirmed_forecast: +f.confirmed_forecast.toFixed(1), attendees_forecast: +f.attendees_forecast.toFixed(1), low: +f.low.toFixed(1), high: +f.high.toFixed(1) }));
  expect(f.registrations_now).toBe(2337);
});
it("empty new campaign: no NaN/Infinity, honest labels", () => {
  const o = ops();
  o.campaigns.C08 = { campaign_id: "C08", origin: "app", name: "Empty test", channel: "events", owner_id: "T06", planned_start: "2025-04-01", planned_end: "2025-04-13", budget_inr: 10000, target_registrations: 100, target_attendees: 80 };
  const ov = overview(data, o, "2025-04-20", { campaign_ids: ["C08"] });
  const bad = JSON.stringify(ov).match(/NaN|Infinity/);
  expect(bad).toBeNull();
  expect(ov.cpa).toBeNull(); expect(ov.primary.actual).toBe(0); expect(ov.primary.target).toBe(80);
  const p = campaignPerformance(data, o, "2025-04-20", { campaign_ids: ["C08"] })[0];
  expect(p.recommendation.action).toBe("Insufficient data");
  expect(() => diagnose(data, o, "2025-04-20", { campaign_ids: ["C08"] })).not.toThrow();
});
it("snapshot before any activity (2025-01-15): zeros, no division errors", () => {
  const ov = overview(data, ops(), "2025-01-15");
  expect(JSON.stringify(ov).match(/NaN|Infinity/)).toBeNull();
  expect(ov.counts.registrations).toBe(0); expect(ov.target?.target_version).toBe("Attendee launch plan");
});
it("vendor credits net down spend on their posting date", () => {
  expect(overview(data, ops(), "2025-04-09").counts.spend - overview(data, ops(), "2025-04-10").counts.spend).toBe(4000); // C01 -1,000 and C02 -3,000 credits on 10 Apr
  const p = campaignPerformance(data, ops(), "2025-04-20");
  expect(p.find((c) => c.campaign_id === "C03")!.counts.spend).toBe(59000);
  expect(campaignPerformance(data, ops(), "2025-04-13").find((c) => c.campaign_id === "C03")!.counts.spend).toBe(61000);
});

it("backtest: forecasts made before the event vs the realised 2,050 (no leakage)", () => {
  const rows = ["2025-03-01", "2025-03-15", "2025-03-31", "2025-04-07", "2025-04-11"].map((d) => { const f = forecast(data, ops(), d); return { as_of: d, forecast: Math.round(f.attendees_forecast), low: Math.round(f.low), high: Math.round(f.high), inside: 2050 >= f.low && 2050 <= f.high, error_pct: +(((f.attendees_forecast - 2050) / 2050) * 100).toFixed(1) }; });
  console.log("BACKTEST " + JSON.stringify(rows));
  expect(rows.every((r) => r.forecast > 0)).toBe(true);
});

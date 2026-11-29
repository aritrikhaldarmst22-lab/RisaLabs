import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { buildClean, TABLES } from "../src/lib/pipeline";
import { DEFAULT_SETTINGS } from "../src/lib/engine";
import { buildTools, type Proposal } from "../src/ai/tools";
import { systemRules } from "../src/ai/agent";
import type { Ops, RawTables } from "../src/lib/types";

const dir = path.join(__dirname, "../public/data/raw");
const raw = Object.fromEntries(TABLES.map((t) => [t, JSON.parse(fs.readFileSync(path.join(dir, `${t}.json`), "utf8"))])) as unknown as RawTables;
const data = buildClean(raw);
const seed = JSON.parse(fs.readFileSync(path.join(__dirname, "../public/data/seed/ops_seed.json"), "utf8"));
const ops = (): Ops => ({ campaigns: { ...seed.campaigns }, entries: {}, tasks: { ...seed.tasks }, targets: {}, owners: {}, settings: { ...DEFAULT_SETTINGS }, audit: [] });
const proposals: Proposal[] = [];
const mk = (asOf = "2025-04-20", o = ops(), filters = {}) => buildTools(() => ({ data, ops: o, asOf, filters }), { onProposal: (p) => proposals.push(p) });
const run = async (tools: any[], name: string, input: any = {}) => tools.find((t) => t.name === name)!.execute(input, {});

describe("AI tools: every tool runs on live state and stays under the 32 KB result limit", () => {
  const cases: [string, any][] = [
    ["get_overview", {}], ["get_funnel", { compare_days: 7 }], ["get_funnel", { campaign_id: "C02" }], ["get_campaigns", { sort_by: "cpa" }],
    ["get_trend", { metric: "registrations", granularity: "week" }], ["diagnose", {}], ["forecast_outcome", { as_of: "2025-03-31" }],
    ["simulate_budget_change", { from_campaign_id: "C02", to_campaign_id: "C04", amount_inr: 20000 }], ["get_tasks", { overdue_only: true }],
    ["recommend_actions", {}], ["query_records", { table: "lead_interactions", filters: [{ field: "event_type", op: "eq", value: "brochure_download" }], metric: "count_distinct:person_id" }],
    ["lookup_entity", { query: "Karan Batra" }], ["get_recent_changes", {}],
  ];
  for (const [name, input] of cases) {
    it(`${name} ${JSON.stringify(input)}`, async () => {
      const out = await run(mk(), name, input);
      const size = JSON.stringify(out).length;
      expect(size).toBeLessThan(32000);
      expect(out).toBeTruthy();
    });
  }
  it("headline numbers match the engine", async () => {
    const o = await run(mk(), "get_overview");
    expect(o.primary_outcome.actual).toBe(2050);
    expect(o.primary_outcome.goal).toBe(2200);
    expect(o.primary_outcome.achievement_pct).toBe(93.2);
    const c = await run(mk(), "get_campaigns", { sort_by: "cpa" });
    expect(c.campaigns[0].campaign_id).toBe("C05");          // lowest final-snapshot cost per attendee
    expect(c.campaigns.at(-1).campaign_id).toBe("C03");
    const q = await run(mk(), "query_records", { table: "lead_interactions", filters: [{ field: "event_type", op: "eq", value: "brochure_download" }], metric: "count_distinct:person_id" });
    expect(q.value).toBe(1818);
  });
});

describe("AI tools: adversarial and edge inputs fail loudly instead of inventing", () => {
  it("unknown campaign lists the valid IDs", async () => { await expect(run(mk(), "get_funnel", { campaign_id: "C99" })).rejects.toThrow(/Unknown campaign 'C99'.*C01=Campus Ambassadors/); });
  it("campaign name resolves to its ID", async () => { const f = await run(mk(), "get_funnel", { campaign_id: "Paid Social" }); expect(f.scope).toBe("campaign C02"); });
  it("snapshot outside coverage is rejected", async () => { await expect(run(mk(), "get_overview", { as_of: "2026-01-01" })).rejects.toThrow(/outside the data coverage/); });
  it("unknown query field is rejected with the field list", async () => { await expect(run(mk(), "query_records", { table: "people", filters: [{ field: "college", op: "eq", value: "x" }] })).rejects.toThrow(/Field 'college' not available/); });
  it("earlier snapshot never sees later attendance", async () => { const o = await run(mk("2025-04-05"), "get_overview"); expect(o.primary_outcome.actual).toBe(0); expect(o.phase).toBe("pre_event"); });
  it("filters from the dashboard are applied and reported", async () => { const o = await run(mk("2025-04-20", ops(), { channel: "paid_social" }), "get_overview"); expect(o.scope).toMatch(/channel=paid_social/); expect(o.primary_outcome.actual).toBe(340); });
  it("propose_task never saves; it only creates a pending proposal", async () => {
    const o = ops(); const before = Object.keys(o.tasks).length;
    const r = await run(mk("2025-04-20", o), "propose_task", { title: "Fix Paid Social show-up", owner_id: "T04", campaign_id: "C02", priority: "high", due_date: "2025-04-25", next_action: "Draft reminder flow", rationale: "reg→attend 50%" });
    expect(r.status).toBe("awaiting_user_confirmation");
    expect(Object.keys(o.tasks).length).toBe(before);
    expect(proposals.at(-1)!.owner_id).toBe("T04");
  });
  it("propose_task rejects unknown owners", async () => { await expect(run(mk(), "propose_task", { title: "x", owner_id: "T99", priority: "high", due_date: "2025-04-25", next_action: "y", rationale: "z" })).rejects.toThrow(/Unknown owner/); });
  it("changed data changes tool answers (budget + result entry)", async () => {
    const o = ops();
    o.campaigns.C02 = { ...o.campaigns.C02, budget_inr: 80000, updated_by: "user" };
    o.entries.e = { entry_id: "e", campaign_id: "C04", date: "2025-04-12", spend_inr: 5000, impressions: 0, clicks: 0, sessions: 0, identified: 100, registrations: 80, confirmed: 70, attendees: 60, note: "test", created_at: "x" };
    const ov = await run(mk("2025-04-20", o), "get_overview");
    expect(ov.primary_outcome.actual).toBe(2110);
    const d = await run(mk("2025-04-20", o), "diagnose");
    expect(d.insights.some((i: any) => i.id === "over-C02")).toBe(true);
  });
  it("system prompt is compact and carries the live state", () => {
    const p = systemRules({ data, ops: ops(), asOf: "2025-04-20", filters: {} });
    expect(p.length).toBeLessThan(12000);
    expect(p).toContain("2050 unique verified external attendees vs goal 2200");
  });
});

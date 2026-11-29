import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { buildClean, TABLES } from "../src/lib/pipeline";
import { DEFAULT_SETTINGS } from "../src/lib/engine";
import { askAnalyst } from "../src/ai/agent";
import type { Ops, RawTables } from "../src/lib/types";

// PLUMBING test only: a scripted stand-in for the platform's `sample` drives the tool loop the way the
// real capability does (calls page tools, then returns text). It verifies wiring, not answer quality.
const dir = path.join(__dirname, "../public/data/raw");
const raw = Object.fromEntries(TABLES.map((t) => [t, JSON.parse(fs.readFileSync(path.join(dir, `${t}.json`), "utf8"))])) as unknown as RawTables;
const data = buildClean(raw);
const ops: Ops = { campaigns: {}, entries: {}, tasks: {}, targets: {}, owners: {}, settings: { ...DEFAULT_SETTINGS }, audit: [] };
const ctx = () => ({ data, ops, asOf: "2025-04-20", filters: {} });

function fakeSample(script: (tools: any[]) => Promise<string>, withTools = true) {
  const f: any = async (turns: any[], opts: any) => {
    f.lastTurns = turns; f.lastOpts = opts;
    const text = opts.tools ? await script(opts.tools) : "no-tools answer";
    opts.onText?.({ text, delta: text });
    return { text, truncated: false, modelTierApplied: opts.modelTier };
  };
  f.limits = async () => (withTools ? { maxPromptBytes: 262144, tools: { maxCount: 20 } } : { maxPromptBytes: 262144 });
  return f;
}

describe("agent runner plumbing", () => {
  it("passes live rules + history, runs tools, records traces and proposals", async () => {
    const proposals: any[] = [];
    const s = fakeSample(async (tools) => {
      const t = (n: string) => tools.find((x: any) => x.name === n);
      const ov = await t("get_overview").execute({}, {});
      await t("diagnose").execute({}, {});
      await t("propose_task").execute({ title: "Fix show-up", owner_id: "T04", campaign_id: "C02", priority: "high", due_date: "2025-04-25", next_action: "Draft reminders", rationale: "50% reg→attend" }, {});
      return `**Answer:** ${ov.primary_outcome.actual} attendees.`;
    });
    const res = await askAnalyst(s, ctx, [{ id: "1", role: "user", content: "earlier q" }, { id: "2", role: "assistant", content: "earlier a", traces: [{ name: "get_overview", input: {} }], asOf: "2025-04-20" }], "How are we doing?", { tier: "default", signal: new AbortController().signal, onText: () => {}, onTrace: () => {}, onProposal: (p) => proposals.push(p) });
    expect(res.text).toContain("2050 attendees");
    expect(res.traces.map((t) => t.name)).toEqual(["get_overview", "diagnose", "propose_task"]);
    expect(res.traces.every((t) => t.output !== undefined && t.ms !== undefined)).toBe(true);
    expect(proposals).toHaveLength(1);
    expect(s.lastTurns[0].content).toContain("CURRENT APP STATE");
    expect(s.lastTurns.at(-1)).toEqual({ role: "user", content: "How are we doing?" });
    expect(s.lastTurns[2].content).toContain("Tools used for that answer");
    expect(s.lastOpts.tools.length).toBe(13);
    expect(s.lastOpts.cache).toBeUndefined();
  });
  it("tool errors are returned to the model, not swallowed", async () => {
    let msg = "";
    const s = fakeSample(async (tools) => { try { await tools.find((x: any) => x.name === "get_funnel").execute({ campaign_id: "C42" }, {}); } catch (e: any) { msg = e.message; } return "ok"; });
    const res = await askAnalyst(s, ctx, [], "q", { tier: "quick", signal: new AbortController().signal, onText: () => {}, onTrace: () => {}, onProposal: () => {} });
    expect(msg).toMatch(/Unknown campaign 'C42'/);
    expect(res.traces[0].error).toMatch(/Unknown campaign/);
  });
  it("falls back to a live context pack when the view cannot run tools", async () => {
    const s = fakeSample(async () => "unused", false);
    const res = await askAnalyst(s, ctx, [], "q", { tier: "default", signal: new AbortController().signal, onText: () => {}, onTrace: () => {}, onProposal: () => {} });
    expect(res.mode).toBe("no-tools fallback");
    expect(s.lastTurns[0].content).toContain("TOOLS ARE UNAVAILABLE IN THIS VIEW");
    expect(s.lastTurns[0].content).toContain('"actual":2050');
  });
});

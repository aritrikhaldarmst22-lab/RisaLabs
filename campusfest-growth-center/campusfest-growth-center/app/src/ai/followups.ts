// Proactive follow-up questions offered after each analyst answer: chosen from the tools the answer used,
// and named with live campaign data (cheapest and most expensive campaign at the snapshot).
import type { ChatMsg } from "./agent";
import type { CleanData } from "../lib/pipeline";
import type { Ops } from "../lib/types";
import { campaignPerformance, phaseOf } from "../lib/engine";

/** Proactive follow-ups after an answer, chosen from the tools it used and named with live campaign data. */
export function followUps(m: ChatMsg, data: CleanData, ops: Ops, asOf: string): string[] {
  const used = new Set((m.traces ?? []).map((t) => t.name));
  const post = phaseOf(data, asOf) === "post_event";
  const cost = (c: ReturnType<typeof campaignPerformance>[number]) => (post ? c.cpa : c.cpl);
  const ranked = campaignPerformance(data, ops, asOf).filter((c) => !c.archived && c.counts.spend > 0 && cost(c) !== null).sort((a, b) => cost(a)! - cost(b)!);
  const best = ranked[0], worst = ranked[ranked.length - 1];
  const out: string[] = [];
  if (used.has("get_overview") || used.has("get_funnel") || used.has("diagnose")) out.push("Which campaign drives the biggest drop-off, and how many people would we recover at the average rate?");
  if ((used.has("get_campaigns") || used.has("diagnose") || used.has("recommend_actions")) && best && worst && best !== worst) out.push(`What happens if we move ₹20,000 from ${worst.name} to ${best.name}?`);
  if (used.has("simulate_budget_change")) out.push("How uncertain is that estimate, and what would make it wrong?");
  if (used.has("forecast_outcome")) out.push("What would the forecast be if show-up were 5 points higher?");
  if (used.has("get_tasks")) out.push("Who is most overloaded, and which task should be reassigned first?");
  if (used.has("diagnose") || used.has("recommend_actions") || used.has("get_campaigns")) out.push("Turn the top recommendation into a task for its owner.");
  out.push("What can the data not tell us here?");
  return [...new Set(out)].slice(0, 3);
}


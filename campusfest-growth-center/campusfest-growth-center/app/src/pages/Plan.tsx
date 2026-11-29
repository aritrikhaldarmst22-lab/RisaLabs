import React, { useMemo, useState } from "react";
import { useApp } from "../App";
import { Panel, Kpi, fmtInt, fmtInr, fmtPct } from "../components/ui";

const CH = ["college_partners", "referrals", "ambassadors", "community", "paid_social", "creators", "organic"] as const;
const LABEL: Record<string, string> = { college_partners: "S1 College partnerships", referrals: "S2 Squad referrals", ambassadors: "S3 Ambassadors", community: "S3 Communities", paid_social: "S5 Paid retargeting", creators: "S5 Creators (pay-per-reg)", organic: "S5 Organic / listings", showup_engine: "S4 Show-up engine" };

/** JS port of scripts/growth_model.py (identical formulas) so the plan can be stress-tested live. */
function run(bench: any, walkinRatio: number, p: any) {
  const rows: Record<string, any> = {};
  for (const ch of CH) {
    const b = bench[ch], s = p.budget[ch] ?? 0, beta = Math.min(0.95, Math.max(0.3, p.beta[ch] + (p.beta_shift ?? 0)));
    const I = s > 0 ? b.I0 * Math.pow(s / b.s0, beta) * p.market_depth : 0;
    const p_reg = Math.min(0.95, b.p_reg + (ch === "paid_social" || ch === "creators" ? p.reg_uplift_paid : 0));
    const R = I * p_reg, C = R * b.p_conf, A = C * (1 - (1 - b.p_show) * (1 - p.noshow_reduction));
    rows[ch] = { spend: s, I, R, C, A, cpl: I ? s / I : null };
  }
  if (p.referral_k) {
    const extraR = (rows.college_partners.R + rows.ambassadors.R) * p.referral_k, b = bench.referrals;
    const extraC = extraR * b.p_conf, extraA = extraC * (1 - (1 - b.p_show) * (1 - p.noshow_reduction));
    rows.referrals = { ...rows.referrals, I: rows.referrals.I + extraR / b.p_reg, R: rows.referrals.R + extraR, C: rows.referrals.C + extraC, A: rows.referrals.A + extraA };
  }
  const regAtt = CH.reduce((s, c) => s + rows[c].A, 0), walk = regAtt * walkinRatio, spend = Object.values(p.budget as Record<string, number>).reduce((a, b) => a + b, 0);
  return { rows, tot: { spend, I: CH.reduce((s, c) => s + rows[c].I, 0), R: CH.reduce((s, c) => s + rows[c].R, 0), C: CH.reduce((s, c) => s + rows[c].C, 0), regAtt, walk, att: regAtt + walk, cpa: spend / (regAtt + walk) } };
}

export function Plan() {
  const { model } = useApp();
  const base = model?.scenarios?.base, stretch = model?.scenarios?.stretch;
  const [p, setP] = useState(() => JSON.parse(JSON.stringify({ ...base.assumptions, beta_shift: 0 })));
  const live = useMemo(() => run(model.benchmarks_2025, model.walkin_ratio, p), [p, model]);
  if (!model) return <div className="muted">Model file not loaded.</div>;
  const setB = (ch: string, v: number) => setP({ ...p, budget: { ...p.budget, [ch]: Math.max(0, v) } });
  const reset = (which: "base" | "stretch") => setP(JSON.parse(JSON.stringify({ ...(which === "base" ? base : stretch).assumptions, beta_shift: 0 })));
  const b25 = model.benchmarks_2025;
  return (
    <div className="space-y-4">
      <div><h1 className="text-[24px]">CampusFest 2027 · Bengaluru plan</h1><p className="muted text-[13px] max-w-4xl">The slide-1 model, live. Unit economics per channel are the CampusFest 2025 observed benchmarks (event-day snapshot); scaling uses diminishing returns (identified ∝ spend^β). Every lever below is an explicit assumption. Base = {fmtInt(base.totals.attendees)} attendees at {fmtInr(base.totals.spend)}; stretch = {fmtInt(stretch.totals.attendees)} at {fmtInr(stretch.totals.spend)}.</p></div>
      <div className="grid gap-2.5 grid-cols-2 md:grid-cols-4">
        <Kpi big label="Unique verified attendees" value={fmtInt(live.tot.att)} sub={`${(live.tot.att / model.total_attendees_2025).toFixed(2)}× 2025's ${fmtInt(model.total_attendees_2025)} · incl. ${fmtInt(live.tot.walk)} walk-ins`} />
        <Kpi big label="Budget" value={fmtInr(live.tot.spend)} sub={`2025: ${fmtInr(model.spend_2025_event_day)}`} />
        <Kpi big label="Cost per attendee" value={fmtInr(live.tot.cpa)} sub="2025: ₹135" />
        <Kpi big label="Registrations" value={fmtInt(live.tot.R)} sub={`from ${fmtInt(live.tot.I)} identified people (${fmtPct(live.tot.I / model.scenarios.base.capacity.addressable_students_point)} of ≈${(model.scenarios.base.capacity.addressable_students_point / 1e5).toFixed(1)} lakh students)`} />
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <Panel title="Channel model" subtitle="Edit budgets; conversion rates are 2025 observed values except the stated uplifts." actions={<><button className="btn btn-sm" onClick={() => reset("base")}>Load base</button><button className="btn btn-sm" onClick={() => reset("stretch")}>Load stretch</button></>}>
          <div className="scroll"><table className="tbl text-[12.5px]"><thead><tr><th>Strategy / channel</th><th className="r">Budget ₹</th><th className="r">Cost per lead</th><th className="r">Identified</th><th className="r">Regs</th><th className="r">Attend</th></tr></thead>
            <tbody>{CH.map((ch) => { const r = live.rows[ch], b = b25[ch]; return (
              <tr key={ch}><td>{LABEL[ch]}</td><td className="r"><input className="inp num text-right" style={{ width: 96, height: 30 }} value={p.budget[ch]} onChange={(e) => setB(ch, Number(e.target.value.replace(/\D/g, "")) || 0)} aria-label={`${LABEL[ch]} budget`} /></td><td className="r">{fmtInr(r.cpl)}<div className="text-[11px] muted">2025 {fmtInr(b.cpl)}</div></td><td className="r">{fmtInt(r.I)}</td><td className="r">{fmtInt(r.R)}</td><td className="r" title={`2025 show-up of confirmed: ${fmtPct(b.p_show)}`}>{fmtInt(r.A)}<div className="text-[11px] muted">show-up {fmtPct(b.p_show, 0)}</div></td></tr>); })}
              <tr><td>{LABEL.showup_engine}</td><td className="r"><input className="inp num text-right" style={{ width: 96, height: 30 }} value={p.budget.showup_engine} onChange={(e) => setB("showup_engine", Number(e.target.value.replace(/\D/g, "")) || 0)} aria-label="Show-up engine budget" /></td><td colSpan={4} className="muted text-[12px]">Reminders, QR pass, reconfirmation, waitlist backfill</td></tr></tbody></table></div>
        </Panel>
        <Panel title="Assumption levers" subtitle="Ranges are where the evidence supports them.">
          <div className="space-y-3 text-[13px]">
            <Slider label="Elasticity shift (β ± for all channels)" v={p.beta_shift} min={-0.2} max={0.1} step={0.05} fmt={(x) => (x >= 0 ? "+" : "") + x.toFixed(2)} on={(v) => setP({ ...p, beta_shift: v })} note="Base β: partnerships/ambassadors 0.80, referrals/community 0.70–0.75, paid/creators 0.85, organic 0.50" />
            <Slider label="S4 relative no-show reduction" v={p.noshow_reduction} min={0} max={0.35} step={0.05} fmt={(x) => fmtPct(x, 0)} on={(v) => setP({ ...p, noshow_reduction: v })} note="Systematic review: automated reminders cut non-attendance by 29% of baseline (healthcare); base uses 15%, stretch 25%" />
            <Slider label="S5 CRO uplift (identified→registration, paid)" v={p.reg_uplift_paid} min={0} max={0.1} step={0.01} fmt={(x) => `+${(x * 100).toFixed(0)} pts`} on={(v) => setP({ ...p, reg_uplift_paid: v })} note="2025 paid social 70.8% vs 86–90% for other channels. A +5-pt lift needs ≈1,220 people per arm to detect (the season gives ≈340), so digital is judged on cost" />
            <Slider label="S2 squad-pass k (extra regs per partnership/ambassador reg)" v={p.referral_k} min={0} max={0.15} step={0.01} fmt={(x) => x.toFixed(2)} on={(v) => setP({ ...p, referral_k: v })} note="Plan 0.08. A/B vs a plain share link reads at W−6 on ≈640 registrants per arm: stop below 0.06 (not above zero), scale at 0.10+" />
            <Slider label="Bengaluru market depth (not credited in targets)" v={p.market_depth} min={0.9} max={1.2} step={0.05} fmt={(x) => `${x.toFixed(2)}×`} on={(v) => setP({ ...p, market_depth: v })} note="Upside only; targets use 1.00×" />
          </div>
        </Panel>
      </div>
      {model.deck?.path && <PathPanel path={model.deck.path} />}
      <Panel title="How the target adds up (no double counting)" subtitle="Bets layered in a fixed order on a re-run of the 2025 plan; each person counted once, by first touch; S4 last because it multiplies every registration.">
        <div className="scroll"><table className="tbl text-[13px]">
          <thead><tr><th>Step</th><th className="r">Base: change</th><th className="r">Base: attendees</th><th className="r">Stretch: change</th><th className="r">Stretch: attendees</th></tr></thead>
          <tbody>{model.scenarios.base.waterfall.map((w: any, i: number) => { const st = model.scenarios.stretch.waterfall[i]; const d = (x: number) => (x ? (x > 0 ? "+" : "−") + fmtInt(Math.abs(x)) : ""); return (
            <tr key={w.step}><td>{w.step}</td><td className="r" style={{ color: w.increment < 0 ? "var(--critical-ink)" : undefined }}>{d(w.increment)}</td><td className="r font-semibold">{fmtInt(w.attendees)}</td><td className="r" style={{ color: st.increment < 0 ? "var(--critical-ink)" : undefined }}>{d(st.increment)}</td><td className="r font-semibold">{fmtInt(st.attendees)}</td></tr>); })}</tbody>
        </table></div>
      </Panel>
      <Panel title="Capacity checks (stretch)">
        <div className="grid gap-2 md:grid-cols-4 text-[13px]">
          <div><div className="lbl">Partner colleges needed</div>{fmtInt(stretch.capacity.partner_colleges_needed_at_25_regs)} at 25 regs each = {fmtPct(stretch.capacity.partner_college_share_of_city)} of Bengaluru Urban's {fmtInt(model.research.bengaluru_urban_colleges)} colleges (AISHE {model.research.aishe_round ?? "2021-22"})</div>
          <div><div className="lbl">Team</div>{stretch.capacity.partnership_managers_at_15_colleges.toFixed(1)} partnership managers at 15 colleges each; {fmtInt(stretch.capacity.ambassadors_needed_at_10_regs)} ambassadors at 10 regs each</div>
          <div><div className="lbl">Venue</div>Busiest day ≈ {fmtInt(stretch.capacity.max_day_unique_visitors)} unique visitors; peak on-site ≈ {fmtInt(stretch.capacity.peak_concurrent_at_60pct_of_day)} (assumed 60% of daily) — under the 5,000 crowd-permission threshold in Karnataka's 2025 Bill</div>
          <div><div className="lbl">Messaging cost</div>5 WhatsApp utility messages per registration ≈ {fmtInr(stretch.capacity.whatsapp_cost_5_msgs_per_reg)} before GST and provider fees</div>
        </div>
      </Panel>
    </div>
  );
}
/** Slide 1's "why this number, and why not more", from scripts/growth_model.py deck_analytics(). */
function PathPanel({ path: P }: { path: any }) {
  const b = P.beyond_stretch_plus_1L;
  const rows: [string, number, number, number | null, string][] = [
    ["2025 actual", P.y2025.budget, P.y2025.attendees, null, "Observed, event-day snapshot"],
    ["Same money, our mix", P.same_money_base_mix.budget, P.same_money_base_mix.attendees, 0, "2025's budget spent in the base mix; no channel converts better than in 2025"],
    ["Base", P.base.budget, P.base.attendees, P.base.inr_per_extra_vs_same_money, "More budget on the same unit economics, with diminishing returns"],
    ["Stretch", P.stretch.budget, P.stretch.attendees, P.stretch.inr_per_extra_vs_base, `₹90k released at W−6 only to bets in SCALE, plus tested levers (+${fmtInt(P.stretch.from_tested_levers)})`],
    ["+₹1L (not planned)", b.budget, b.attendees, b.avg_inr_per_extra, `Partners and ambassadors at capacity: needs referrals at ${b.spend_multiple_vs_2025.referrals.toFixed(0)}× their 2025 scale, beyond any evidence`],
  ];
  return (
    <Panel title="Why this number, and why not more" subtitle="Each step's cost per extra attendee; past the stretch, partner capacity and evidence run out before money does.">
      <div className="scroll"><table className="tbl text-[13px]">
        <thead><tr><th>Step</th><th className="r">Budget</th><th className="r">Attendees</th><th className="r">Extra</th><th className="r">₹ per extra attendee</th><th>Why</th></tr></thead>
        <tbody>{rows.map(([name, bud, att, per], i) => { const prev = i ? Math.round(rows[i - 1][2]) : null; return (
          <tr key={name}><td className={i === 4 ? "muted" : undefined}>{name}</td><td className="r">{fmtInr(bud)}</td><td className="r font-semibold">{fmtInt(att)}</td><td className="r">{prev === null ? "" : "+" + fmtInt(Math.round(att) - prev)}</td><td className="r">{per === null ? "" : per === 0 ? "₹0 (same money)" : fmtInr(per)}</td><td className="muted text-[12px]">{rows[i][4]}</td></tr>); })}</tbody>
      </table></div>
    </Panel>
  );
}
function Slider({ label, v, min, max, step, fmt, on, note }: { label: string; v: number; min: number; max: number; step: number; fmt: (x: number) => string; on: (v: number) => void; note: string }) {
  return <label className="block"><div className="flex justify-between"><span className="font-medium">{label}</span><span className="num">{fmt(v)}</span></div><input type="range" className="w-full" min={min} max={max} step={step} value={v} onChange={(e) => on(Number(e.target.value))} /><div className="text-[11.5px] muted">{note}</div></label>;
}

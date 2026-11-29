"""
CampusFest 2027 Bengaluru - attendee growth model (base vs stretch).

Every input is either (a) observed in the CampusFest 2025 dataset (event-day snapshot 2025-04-13),
(b) sourced external research, or (c) an explicit, labelled assumption with a range.

Mechanics per acquisition channel c:
  identified_c(s) = I0_c * (s / s0_c) ** beta_c          # diminishing returns; CPL rises as (s/s0)^(1-beta)
  registrations   = identified * p_reg_c                    # 2025 observed identified->registration
  confirmed       = registrations * p_conf_c                # 2025 observed registration->confirmed
  attended        = confirmed * (1 - noshow_c * (1 - r))    # r = relative no-show reduction from S4 show-up engine
  walk-ins        = attended_registered * walkin_ratio      # 2025 observed 125 / 1,925
Marginal CPA = d(spend)/d(attended), reported so a reviewer can see where spending more stops paying.
"""
import json, sys, copy
import pandas as pd, warnings
warnings.filterwarnings("ignore")

SRC = sys.argv[1] if len(sys.argv) > 1 else "data/Attendee_Dataset.xlsx"
OUT = sys.argv[2] if len(sys.argv) > 2 else "model/growth_model.json"

# ---------- (a) 2025 benchmarks from the dataset, event-day snapshot ----------
X = pd.read_excel(SRC, sheet_name=None)
S = {k: v.dropna(how="all") for k, v in X.items()}
dm = S["Daily Marketing"].drop_duplicates(); ppl = S["People"]; reg = S["Registrations"]
rh = S["Registration History"].drop_duplicates(); chk = S["Check-ins"].drop_duplicates(); camp = S["Campaigns"]
cut = pd.Timestamp("2025-04-13 23:59:59")
ext = set(ppl[ppl.person_type == "external"].person_id)
lat = rh[rh.effective_at <= cut].sort_values(["registration_id", "effective_at", "history_id"]).groupby("registration_id").tail(1)
ok = chk[(chk.result == "admitted") & (chk.verification == "verified") & (chk.occurred_at <= cut) & chk.person_id.isin(ext)]
bench = {}
for _, c in camp.iterrows():
    cid = c.campaign_id
    s0 = float(dm[(dm.campaign_id == cid) & (dm.activity_date <= cut)].marketing_spend_inr.sum())
    I0 = int(((ppl.first_campaign_id == cid) & ppl.person_id.isin(ext)).sum())
    r = reg[(reg.campaign_id == cid) & reg.person_id.isin(ext)]
    R0 = len(r)
    C0 = int((lat[lat.registration_id.isin(r.registration_id)].status == "confirmed").sum())
    A0 = int(ok[ok.campaign_id == cid].person_id.nunique())
    bench[c.channel] = dict(campaign_id=cid, campaign=c.campaign_name, s0=s0, I0=I0, R0=R0, C0=C0, A0=A0,
                            cpl=s0 / I0, p_reg=R0 / I0, p_conf=C0 / R0, p_show=A0 / C0, cpa=s0 / A0)
walk_ins_2025 = int(ok[ok.registration_id.isna()].person_id.nunique())
reg_att_2025 = int(ok[ok.registration_id.notna()].person_id.nunique())
WALKIN_RATIO = walk_ins_2025 / reg_att_2025              # 125 / 1925 = 0.0649
DAY_SHARE = {d: int(v) for d, v in ok.assign(day=ok.occurred_at.dt.date.astype(str)).groupby("day").person_id.nunique().items()}
TOTAL_2025 = int(ok.person_id.nunique())
SPEND_2025 = float(dm[dm.activity_date <= cut].marketing_spend_inr.sum())

# ---------- (b) sourced external research (see README section B for links) ----------
RESEARCH = {
    "aishe_round": "2023-24",
    "bengaluru_urban_colleges": 1148,          # AISHE 2023-24 (released 2026): highest of any district (Jaipur 742, Pune 517, Hyderabad 465)
    "karnataka_avg_enrolment_per_college": 433, # AISHE 2023-24 as reported by Deccan Herald (2021-22: 413)
    "namma_metro_km_nov_2026": 103.6,           # Pink Line elevated section opened Nov 2026
    "crowd_bill_threshold": 5000,               # Karnataka Crowd Control Bill 2025: permission for 5,000+ (under House Committee)
    "reminder_noshow_reduction_review": 0.29,   # automated reminders: 29% relative cut in non-attendance (systematic review, healthcare)
    "whatsapp_utility_inr_per_msg": 0.115,      # Meta India rate card, utility template
}

# ---------- (c) plan + assumptions ----------
# Each 2027 strategy re-uses the unit economics of the 2025 channel it scales.
PLAN = {
  "base": {
    "budget": {   # INR
      "college_partners": 130000, "referrals": 55000, "ambassadors": 80000, "community": 30000,
      "paid_social": 50000, "creators": 10000, "organic": 15000, "showup_engine": 15000,
    },
    "beta": {"college_partners": 0.80, "referrals": 0.70, "ambassadors": 0.80, "community": 0.75,
             "paid_social": 0.85, "creators": 0.85, "organic": 0.50},
    "market_depth": 1.00,          # Bengaluru demand multiplier on identified leads (1.0 = no credit for bigger city)
    "noshow_reduction": 0.15,      # S4: half the 29% automated-reminder effect (context-transfer haircut)
    "reg_uplift_paid": 0.00,       # S5 CRO uplift on identified->registration for paid/creator traffic (absolute pp)
    "referral_k": 0.00,            # S2 squad-pass extra registrations per partner/ambassador registration (incremental)
  },
  "stretch": {
    "budget": {   # base + INR 90k tranche released at the Week-6 gate, only into channels beating their CPA gate
      "college_partners": 175000, "referrals": 75000, "ambassadors": 95000, "community": 35000,
      "paid_social": 50000, "creators": 10000, "organic": 15000, "showup_engine": 20000,
    },
    "beta": {"college_partners": 0.80, "referrals": 0.70, "ambassadors": 0.80, "community": 0.75,
             "paid_social": 0.85, "creators": 0.85, "organic": 0.50},   # SAME elasticities as base (no unproven efficiency credit)
    "market_depth": 1.00,          # Bengaluru depth NOT credited; listed as unmodelled upside
    "noshow_reduction": 0.25,      # S4 at full design (reminders + QR pass + reconfirm + waitlist backfill); below the 29% review mean
    "reg_uplift_paid": 0.05,       # S5: landing page + 1-step form for paid/creator traffic (+5pp identified->registration)
    "referral_k": 0.08,            # S2: squad passes add 8 registrations per 100 partnership/ambassador registrations
  },
}
STRATEGY_OF = {"college_partners": "S1", "referrals": "S2", "ambassadors": "S3", "community": "S3",
               "paid_social": "S5", "creators": "S5", "organic": "S5", "showup_engine": "S4"}


def channel_out(ch, spend, p):
    b = bench[ch]
    beta = p["beta"][ch]
    I = b["I0"] * (spend / b["s0"]) ** beta * p["market_depth"] if spend > 0 else 0.0
    p_reg = min(0.95, b["p_reg"] + (p["reg_uplift_paid"] if ch in ("paid_social", "creators") else 0.0))
    R = I * p_reg
    C = R * b["p_conf"]
    noshow = 1 - b["p_show"]
    A = C * (1 - noshow * (1 - p["noshow_reduction"]))
    return dict(spend=spend, identified=I, cpl=spend / I if I else None, p_reg=p_reg, registrations=R,
                p_conf=b["p_conf"], confirmed=C, p_show=A / C if C else None, attended=A)


def run(p):
    rows = {ch: channel_out(ch, p["budget"][ch], p) for ch in p["beta"]}
    # S2 squad passes: extra registrations riding on partnership + ambassador registrations (referral economics)
    k = p["referral_k"]
    if k:
        base_regs = rows["college_partners"]["registrations"] + rows["ambassadors"]["registrations"]
        extra_R = base_regs * k
        b = bench["referrals"]
        extra_C = extra_R * b["p_conf"]
        extra_A = extra_C * (1 - (1 - b["p_show"]) * (1 - p["noshow_reduction"]))
        r = rows["referrals"]
        r["identified"] += extra_R / b["p_reg"]; r["registrations"] += extra_R; r["confirmed"] += extra_C; r["attended"] += extra_A
        r["squad_pass_extra_attended"] = extra_A
    reg_att = sum(r["attended"] for r in rows.values())
    walk = reg_att * WALKIN_RATIO
    total = reg_att + walk
    spend = sum(p["budget"].values())
    tot = dict(spend=spend, identified=sum(r["identified"] for r in rows.values()),
               registrations=sum(r["registrations"] for r in rows.values()),
               confirmed=sum(r["confirmed"] for r in rows.values()), attended_registered=reg_att,
               walk_ins=walk, attendees=total, cpa=spend / total)
    return rows, tot


def marginal_cpa(p, ch, step=10000):
    q = copy.deepcopy(p); _, t0 = run(q)
    q["budget"][ch] += step; _, t1 = run(q)
    return step / (t1["attendees"] - t0["attendees"])


def waterfall(p_final):
    """Incremental contribution by strategy, layered in priority order so nothing is double counted.
    Start: re-run 2025 mix and budget in Bengaluru (2,050 attendees)."""
    steps = []
    # counterfactual: 2025 budget & mix, no new levers
    p0 = copy.deepcopy(p_final)
    for ch in p0["budget"]:
        p0["budget"][ch] = bench[ch]["s0"] if ch in bench else 0
    p0.update(market_depth=1.0, noshow_reduction=0.0, reg_uplift_paid=0.0, referral_k=0.0)
    p0["beta"] = PLAN["base"]["beta"]
    _, t = run(p0); prev = t["attendees"]
    steps.append(("2025 plan re-run (counterfactual)", prev, 0.0, t["spend"]))
    order = [("Stop: cut broad digital prospecting", ["paid_social", "creators", "organic"], {}),
             ("S1 College Partnerships (Campus Cup)", ["college_partners"], {}),
             ("S2 Squad Pass Referrals", ["referrals"], {"referral_k": p_final["referral_k"]}),
             ("S3 Campus Captains & Clubs", ["ambassadors", "community"], {}),
             ("S5 Pay-for-results Digital (one-step form)", [], {"reg_uplift_paid": p_final["reg_uplift_paid"]}),
             ("S4 Show-up Engine", ["showup_engine"], {"noshow_reduction": p_final["noshow_reduction"]}),
             ("Bengaluru market depth (not credited)", [], {"market_depth": p_final["market_depth"]})]
    cur = p0
    for name, chs, extra in order:
        cur = copy.deepcopy(cur)
        for ch in chs:
            cur["budget"][ch] = p_final["budget"][ch]
        cur.update(extra)
        _, t = run(cur)
        steps.append((name, t["attendees"], t["attendees"] - prev, t["spend"]))
        prev = t["attendees"]
    return steps


def main():
    out = {"benchmarks_2025": bench, "walkin_ratio": WALKIN_RATIO, "total_attendees_2025": TOTAL_2025,
           "spend_2025_event_day": SPEND_2025, "day_unique_2025": DAY_SHARE, "research": RESEARCH, "scenarios": {}}
    for name, p in PLAN.items():
        rows, tot = run(p)
        mcpa = {ch: marginal_cpa(p, ch) for ch in p["beta"]}
        wf = waterfall(p)
        # capacity checks
        day1_share = DAY_SHARE[min(DAY_SHARE)] / TOTAL_2025
        day_peak_unique = tot["attendees"] * max(v / TOTAL_2025 for v in DAY_SHARE.values())
        out["scenarios"][name] = {
            "assumptions": p, "channels": rows, "totals": tot, "marginal_cpa_next_10k": mcpa,
            "waterfall": [{"step": s, "attendees": a, "increment": d, "spend": sp} for s, a, d, sp in wf],
            "capacity": {
                "max_day_unique_visitors": day_peak_unique,
                "identified_share_of_addressable": tot["identified"] / (RESEARCH["bengaluru_urban_colleges"] * RESEARCH["karnataka_avg_enrolment_per_college"]),
                "addressable_students_point": RESEARCH["bengaluru_urban_colleges"] * RESEARCH["karnataka_avg_enrolment_per_college"],
                "partner_colleges_needed_at_25_regs": rows["college_partners"]["registrations"] / 25,
                "partner_college_share_of_city": rows["college_partners"]["registrations"] / 25 / RESEARCH["bengaluru_urban_colleges"],
                "partnership_managers_at_15_colleges": rows["college_partners"]["registrations"] / 25 / 15,
                "ambassadors_needed_at_10_regs": rows["ambassadors"]["registrations"] / 10,
                "peak_concurrent_at_60pct_of_day": day_peak_unique * 0.6,
                "whatsapp_cost_5_msgs_per_reg": tot["registrations"] * 5 * RESEARCH["whatsapp_utility_inr_per_msg"],
            },
        }
        print(f"\n===== {name.upper()} =====  budget INR {tot['spend']:,.0f}")
        for ch, r in rows.items():
            print(f"  {ch:17s} s={r['spend']:>8,.0f} I={r['identified']:>7.0f} CPL={r['cpl'] or 0:>6.0f} R={r['registrations']:>6.0f} C={r['confirmed']:>6.0f} A={r['attended']:>6.0f} show={r['p_show'] or 0:.3f}  mCPA={mcpa[ch]:>6.0f}")
        print(f"  TOTAL identified={tot['identified']:.0f} regs={tot['registrations']:.0f} confirmed={tot['confirmed']:.0f} reg_att={tot['attended_registered']:.0f} walk={tot['walk_ins']:.0f} ATTENDEES={tot['attendees']:.0f} CPA={tot['cpa']:.0f}")
        for s, a, d, sp in wf:
            print(f"   {s:38s} -> {a:7.0f}  (+{d:6.0f})  spend {sp:,.0f}")
        print("  capacity:", {k: round(v, 4) for k, v in out['scenarios'][name]['capacity'].items()})
    with open(OUT, "w") as f:
        json.dump(out, f, indent=1, default=float)


if __name__ == "__main__":
    main()


# ---------------- sensitivity + strategy scoring (appended) ----------------
def sensitivity():
    res = []
    for beta_shift in (-0.2, -0.1, 0.0, 0.1):
        for nsr in (0.0, 0.15, 0.25):
            q = copy.deepcopy(PLAN["base"])
            q["beta"] = {k: min(0.95, max(0.3, v + beta_shift)) for k, v in q["beta"].items()}
            q["noshow_reduction"] = nsr
            _, t = run(q)
            res.append({"beta_shift": beta_shift, "noshow_reduction": nsr, "attendees": t["attendees"], "cpa": t["cpa"]})
    return res


def scoring(base_wf, stretch_wf):
    inc_b = {s["step"].split(" ")[0]: s for s in base_wf}
    inc_s = {s["step"].split(" ")[0]: s for s in stretch_wf}
    extra_spend_base = {"S1": PLAN["base"]["budget"]["college_partners"] - bench["college_partners"]["s0"],
                        "S2": PLAN["base"]["budget"]["referrals"] - bench["referrals"]["s0"],
                        "S4": PLAN["base"]["budget"]["showup_engine"],
                        "S3": PLAN["base"]["budget"]["ambassadors"] + PLAN["base"]["budget"]["community"] - bench["ambassadors"]["s0"] - bench["community"]["s0"],
                        "S5": PLAN["base"]["budget"]["paid_social"] + PLAN["base"]["budget"]["creators"] + PLAN["base"]["budget"]["organic"]}
    # criteria 1-5; weights sum to 1. Evidence = how much of the effect is observed in the 2025 data.
    W = {"impact": 0.35, "efficiency": 0.20, "evidence": 0.20, "speed": 0.10, "risk": 0.15}
    crit = {
        "S1": {"impact": 5, "efficiency": 5, "evidence": 5, "speed": 2, "risk": 3},
        "S2": {"impact": 4, "efficiency": 5, "evidence": 4, "speed": 3, "risk": 3},
        "S3": {"impact": 4, "efficiency": 4, "evidence": 4, "speed": 3, "risk": 3},
        "S4": {"impact": 2, "efficiency": 3, "evidence": 3, "speed": 4, "risk": 5},
        "S5": {"impact": 1, "efficiency": 2, "evidence": 3, "speed": 5, "risk": 3},
    }
    out = {}
    for s, c in crit.items():
        out[s] = {"criteria": c, "score": round(sum(W[k] * v for k, v in c.items()), 2),
                  "incremental_base": inc_b.get(s, {}).get("increment"), "incremental_stretch": inc_s.get(s, {}).get("increment"),
                  "extra_spend_base": extra_spend_base[s]}
    return {"weights": W, "strategies": out}


def frontier(levers="base", step=2500, top=700000):
    """Best achievable attendees for each total budget: greedy allocation of INR `step` increments to whichever
    acquisition channel adds the most attendees next (the response curves are concave, so greedy is optimal up to
    the step size). The show-up engine is a fixed cost at its plan level. Same 2025 unit economics, no city credit."""
    p = copy.deepcopy(PLAN[levers])
    fixed = p["budget"]["showup_engine"]
    chans = list(p["beta"])
    alloc = {ch: 0.0 for ch in chans}
    def total(a):
        q = copy.deepcopy(p); q["budget"] = {**a, "showup_engine": fixed}
        return run(q)[1]["attendees"]
    pts, cur, spent = [], 0.0, fixed
    pts.append({"budget": spent, "attendees": 0.0, "alloc": dict(alloc)})
    while spent < top:
        best, gain = None, -1
        for ch in chans:
            a = dict(alloc); a[ch] += step
            g = total(a) - cur
            if g > gain: best, gain = ch, g
        alloc[best] += step; cur += gain; spent += step
        pts.append({"budget": spent, "attendees": cur, "alloc": dict(alloc), "marginal_cpa": step / gain if gain > 0 else None})
    return pts


def frontier_summary(pts, plan_total):
    def at(b):
        lo = max([x for x in pts if x["budget"] <= b], key=lambda x: x["budget"])
        return lo
    out = {"curve": [{"budget": x["budget"], "attendees": x["attendees"], "marginal_cpa": x.get("marginal_cpa")} for x in pts if x["budget"] % 25000 == 0 or x is pts[-1]]}
    for label, b in (("same_as_2025_spend", SPEND_2025), ("2025_approved_budget", 300000), ("base_budget", 385000), ("stretch_budget", 475000)):
        x = at(b)
        out[label] = {"budget": x["budget"], "attendees": x["attendees"], "marginal_cpa": x.get("marginal_cpa"), "alloc": x["alloc"]}
    # where the next rupee stops paying: first budget at which the marginal cost per extra attendee exceeds each line
    for line in (150, 200, 274):
        hit = next((x for x in pts if x.get("marginal_cpa") and x["marginal_cpa"] > line), None)
        out[f"budget_where_marginal_cpa_exceeds_{line}"] = {"budget": hit["budget"], "attendees": hit["attendees"]} if hit else None
    out["plan_total"] = plan_total
    return out


# ---------------- deck analytics: path to the target, ceiling, timing, test power ----------------
def _att(p):
    return run(p)[1]["attendees"]


def _greedy(p, extra, caps, step=2500):
    """Add `extra` INR to plan p in `step` increments, each to the channel that adds the most attendees (caps respected)."""
    q = copy.deepcopy(p); cur = _att(q); spent = 0.0; last = None
    while spent < extra - 1e-6:
        best, gain = None, -1.0
        for ch in q["beta"]:
            if ch in caps and q["budget"][ch] + step > caps[ch] + 1e-6:
                continue
            r = copy.deepcopy(q); r["budget"][ch] += step; g = _att(r) - cur
            if g > gain:
                best, gain = ch, g
        q["budget"][best] += step; cur += gain; spent += step; last = step / gain
    return q, cur, last


def _capped_frontier(p, budget, caps, step=2500):
    """Best attendees for `budget` with p's levers, the show-up engine at p's level and channel caps."""
    q = copy.deepcopy(p); fx = q["budget"]["showup_engine"]
    q["budget"] = {k: 0.0 for k in q["budget"]}; q["budget"]["showup_engine"] = fx
    out, cur, last = _greedy_from_zero(q, budget - fx, caps, step)
    return out, cur, last


def _greedy_from_zero(q, extra, caps, step):
    cur = 0.0; spent = 0.0; last = None
    while spent < extra - 1e-6:
        best, gain = None, -1.0
        for ch in q["beta"]:
            if ch in caps and q["budget"][ch] + step > caps[ch] + 1e-6:
                continue
            r = copy.deepcopy(q); r["budget"][ch] += step; g = _att(r) - cur
            if g > gain:
                best, gain = ch, g
        q["budget"][best] += step; cur += gain; spent += step; last = step / gain
    return q, cur, last


def deck_analytics():
    base, st = PLAN["base"], PLAN["stretch"]
    A_b, A_s = _att(base), _att(st)
    sb, ss = sum(base["budget"].values()), sum(st["budget"].values())
    # 1) same 2025 money spent in the base mix (base levers, all lines scaled pro rata)
    q = copy.deepcopy(base); f = SPEND_2025 / sb
    q["budget"] = {k: v * f for k, v in q["budget"].items()}
    same_money = _att(q)
    # theoretical best mix for the same money, 2025 economics only (no new levers, no show-up engine)
    z = copy.deepcopy(base); z.update(noshow_reduction=0.0, reg_uplift_paid=0.0, referral_k=0.0)
    z["budget"] = {k: 0.0 for k in z["budget"]}
    _, best_same, _ = _greedy_from_zero(z, SPEND_2025, {}, 2500)
    # 2) stretch split: the tranche alone (base levers) vs the tested levers
    m = copy.deepcopy(st); m.update(noshow_reduction=base["noshow_reduction"], reg_uplift_paid=0.0, referral_k=0.0)
    tranche_only = _att(m)
    # 3) the ceiling: partners and ambassadors capped at stretch capacity (72 colleges / 5 managers, 100 ambassadors)
    caps = {"college_partners": st["budget"]["college_partners"], "ambassadors": st["budget"]["ambassadors"]}
    q1, beyond, last1 = _greedy(st, 100000, caps)
    _, beyond_unc, last_unc = _greedy(st, 100000, {})
    mult = {ch: q1["budget"][ch] / bench[ch]["s0"] for ch in bench}
    # 4) plan vs best mix within the same capacity (gap = digital kept as a fast lever)
    cb = {"college_partners": base["budget"]["college_partners"], "ambassadors": base["budget"]["ambassadors"]}
    fb_alloc, fb, mb = _capped_frontier(base, sb, cb)
    fs_alloc, fs, ms = _capped_frontier(st, ss, caps)
    # 5) show-up: mix effect vs reminder (S4) effect, base plan
    n = copy.deepcopy(base); n.update(noshow_reduction=0.0)
    tn = run(n)[1]; tb = run(base)[1]
    show_mix = tn["attended_registered"] / tn["confirmed"]; show_base = tb["attended_registered"] / tb["confirmed"]
    y = {k: sum(v[k] for v in bench.values()) for k in ("C0", "A0")}
    show_2025 = y["A0"] / y["C0"]
    return {
        "path": {
            "y2025": {"budget": SPEND_2025, "attendees": TOTAL_2025},
            "same_money_base_mix": {"budget": SPEND_2025, "attendees": same_money},
            "same_money_best_mix_2025_economics": {"budget": SPEND_2025, "attendees": best_same},
            "base": {"budget": sb, "attendees": A_b, "inr_per_extra_vs_same_money": (sb - SPEND_2025) / (A_b - same_money)},
            "stretch": {"budget": ss, "attendees": A_s, "inr_per_extra_vs_base": (ss - sb) / (A_s - A_b),
                        "tranche_only_base_levers": tranche_only, "from_tested_levers": A_s - tranche_only},
            "beyond_stretch_plus_1L": {"budget": ss + 100000, "attendees": beyond, "avg_inr_per_extra": 100000 / (beyond - A_s),
                                       "last_marginal_inr": last1, "spend_multiple_vs_2025": mult,
                                       "uncapped_attendees": beyond_unc, "uncapped_last_marginal_inr": last_unc},
        },
        "hurdle_inr": {"value": 150, "basis": "cost of the next attendee at the stretch budget within capacity",
                       "marginal_at_stretch_capped": _capped_frontier(st, ss + 2500, caps)[2]},
        "plan_vs_capped_best_mix": {"base": {"plan": A_b, "best": fb, "share": A_b / fb, "best_alloc": fb_alloc["budget"]},
                                    "stretch": {"plan": A_s, "best": fs, "share": A_s / fs, "best_alloc": fs_alloc["budget"]},
                                    "digital_kept_inr": base["budget"]["paid_social"] + base["budget"]["creators"]},
        "showup_decomposition_base": {"y2025": show_2025, "mix_only": show_mix, "with_s4": show_base,
                                      "mix_pts": (show_mix - show_2025) * 100, "s4_pts": (show_base - show_mix) * 100},
    }


def registration_timing():
    """Share of 2025 external registrations made by k weeks before the event start (2025 pace)."""
    ev = S["Event"].iloc[0]; start = pd.Timestamp(ev.event_starts_at)
    r = reg[reg.person_id.isin(ext)].copy(); t = pd.to_datetime(r.registered_at)
    return {f"W-{k}": float((t <= start - pd.Timedelta(days=7 * k)).mean()) for k in range(12, -1, -1)} | {"T-3d": float((t <= start - pd.Timedelta(days=3)).mean())}


def test_power(timing):
    """Sample sizes and detectable effects for the in-season tests (80% power, two-sided 5%)."""
    from math import sqrt
    za, zb = 1.96, 0.8416
    b, s = PLAN["base"], PLAN["stretch"]
    tb, ts = run(b)[1], run(s)[1]
    out = {}
    # S4 show-up engine: 10% random holdout of confirmed registrants, outcome = attendance (final) / pass-open (in-season proxy)
    conf_t3 = tb["confirmed"] * timing["T-3d"]; hold = 0.10 * conf_t3; treat = conf_t3 - hold
    p0 = sum(v["A0"] for v in bench.values()) / sum(v["C0"] for v in bench.values())
    mde = (za + zb) * sqrt(p0 * (1 - p0) * (1 / hold + 1 / treat))
    eff_b = (1 - p0) * b["noshow_reduction"]; eff_s = (1 - p0) * s["noshow_reduction"]
    out["S4"] = {"holdout": hold, "treated": treat, "baseline_showup": p0, "mde_pts": mde * 100,
                 "plan_effect_pts": {"base": eff_b * 100, "stretch": eff_s * 100},
                 "holdout_cost_attendees": {"base": hold * eff_b, "stretch": 0.10 * ts["confirmed"] * timing["T-3d"] * eff_s}}
    # S5 one-step form: identified -> registered for paid + creator traffic, 50/50 split over the season
    pr = (bench["paid_social"]["R0"] + bench["creators"]["R0"]) / (bench["paid_social"]["I0"] + bench["creators"]["I0"])
    ch = run(s)[0]; n_id = ch["paid_social"]["identified"] + ch["creators"]["identified"]; per_arm = n_id / 2
    mde5 = (za + zb) * sqrt(2 * pr * (1 - pr) / per_arm)
    need = ((za + zb) ** 2) * (pr * (1 - pr) + (pr + s["reg_uplift_paid"]) * (1 - pr - s["reg_uplift_paid"])) / s["reg_uplift_paid"] ** 2
    out["S5"] = {"baseline_id_to_reg": pr, "identified_per_arm_season": per_arm, "mde_pts": mde5 * 100,
                 "plan_uplift_pts": s["reg_uplift_paid"] * 100, "per_arm_needed_for_plan_uplift": need}
    # S2 squad pass: new registrants randomised 50/50 from W-9; read at W-6 on registrants up to W-7 (7-day window)
    k_c = bench["referrals"]["R0"] / sum(v["R0"] for v in bench.values())
    q = s["referral_k"] / 3                      # squads of 4 = 1 registrant + 3 friends
    var_c = 1.5 * k_c                            # overdispersed referral counts (assumption: variance = 1.5 x mean)
    var_t = var_c + 9 * q * (1 - q)
    n2 = tb["registrations"] * timing["W-7"] / 2
    se = sqrt(var_c / n2 + var_t / n2)
    from statistics import NormalDist
    out["S2"] = {"k_control_2025": k_c, "per_arm_at_W-6": n2, "se": se, "mde_k": (za + zb) * se, "plan_dk": s["referral_k"],
                 "power_at_plan": 1 - NormalDist().cdf(za - s["referral_k"] / se), "significance_cutoff_dk": za * se,
                 "variance_assumption": "control variance = 1.5 x mean; squads of 4 add 9q(1-q) with q = plan k / 3"}
    return out


if __name__ == "__main__":
    data = json.load(open(OUT))
    data["frontier"] = {lv: frontier_summary(frontier(lv), data["scenarios"][lv]["totals"]["attendees"]) for lv in ("base", "stretch")}
    data["deck"] = deck_analytics()
    data["timing_2025"] = registration_timing()
    data["tests"] = test_power(data["timing_2025"])
    wb = {w["step"].split(" ")[0]: w["increment"] for w in data["scenarios"]["base"]["waterfall"]}
    ws = {w["step"].split(" ")[0]: w["increment"] for w in data["scenarios"]["stretch"]["waterfall"]}
    data["deck"]["s4_inr_per_extra_attendee"] = {"base": PLAN["base"]["budget"]["showup_engine"] / wb["S4"], "stretch": PLAN["stretch"]["budget"]["showup_engine"] / ws["S4"]}
    print("\nDECK:", json.dumps(data["deck"], indent=1, default=float)[:3000])
    print("TIMING:", {k: round(v, 3) for k, v in data["timing_2025"].items()})
    print("TESTS:", json.dumps(data["tests"], indent=1, default=float))
    for lv, fs in data["frontier"].items():
        print(f"\nFRONTIER ({lv} levers): plan {fs['plan_total']:.0f}")
        for k in ("same_as_2025_spend", "2025_approved_budget", "base_budget", "stretch_budget"):
            v = fs[k]; print(f"  {k:24s} budget {v['budget']:>8,.0f} -> {v['attendees']:7.0f} attendees, marginal CPA {v['marginal_cpa'] or 0:6.0f}  alloc {{" + ", ".join(f"{c}:{a/1000:.1f}k" for c, a in v['alloc'].items()) + "}")
        for line in (150, 200, 274):
            v = fs[f"budget_where_marginal_cpa_exceeds_{line}"]; print(f"  marginal CPA > {line}: at budget {v['budget'] if v else None} ({v['attendees'] if v else 0:.0f} attendees)")
    data["sensitivity_base"] = sensitivity()
    data["scoring"] = scoring(data["scenarios"]["base"]["waterfall"], data["scenarios"]["stretch"]["waterfall"])
    json.dump(data, open(OUT, "w"), indent=1, default=float)
    print("\nSENSITIVITY (base plan):")
    for r in data["sensitivity_base"]:
        print(f"  beta{r['beta_shift']:+.1f} noshow_red={r['noshow_reduction']:.2f} -> {r['attendees']:.0f} attendees, CPA {r['cpa']:.0f}")
    print("\nSCORING:", json.dumps(data["scoring"], indent=1))

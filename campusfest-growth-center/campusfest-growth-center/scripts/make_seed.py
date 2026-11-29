"""Seed operational records for the Growth Center (campaign planning values + task backlog).
Campaign budgets/targets do NOT exist in the source; they are planning assumptions derived transparently:
  - registration/attendee targets = revised event goals (15 Mar 2025) x campaign share of identified people at 15 Mar
  - campaign budget = revised approved budget (INR 300,000) x campaign share of net spend at 15 Mar, rounded to INR 1,000
"""
import json, sys
import pandas as pd, warnings
warnings.filterwarnings("ignore")
SRC, OUT = sys.argv[1], sys.argv[2]
X = pd.read_excel(SRC, sheet_name=None)
S = {k: v.dropna(how="all") for k, v in X.items()}
ppl, dm, camp, tg = S["People"], S["Daily Marketing"].drop_duplicates(), S["Campaigns"], S["Targets"]
cut = pd.Timestamp("2025-03-15 09:00:00")
rev = tg.sort_values("effective_at").iloc[-1]
idn = ppl[(ppl.person_type == "external") & (ppl.first_touch_source == "campaign") & (ppl.first_seen_at <= cut)].groupby("first_campaign_id").size()
spd = dm[dm.activity_date <= cut].groupby("campaign_id").marketing_spend_inr.sum()
note = ("Planning assumption (not in source): targets = revised goals (15 Mar 2025) x share of identified people at 15 Mar; "
        "budget = INR 300,000 x share of net spend at 15 Mar.")
campaigns = {}
for _, c in camp.iterrows():
    cid = c.campaign_id
    share_i = idn.get(cid, 0) / idn.sum()
    share_s = spd.get(cid, 0) / spd.sum()
    campaigns[cid] = {
        "campaign_id": cid, "origin": "source",
        "budget_inr": int(round(rev.marketing_budget_inr * share_s / 1000) * 1000),
        "target_registrations": int(round(rev.registration_goal * share_i / 5) * 5),
        "target_attendees": int(round(rev.unique_external_visitors_goal * share_i / 5) * 5),
        "assumption_note": note, "notes": "", "updated_by": "seed", "updated_at": "2025-03-15T09:00:00",
    }
# largest-remainder fix so planning budgets sum exactly to the approved INR 300,000
diff = int(rev.marketing_budget_inr) - sum(c["budget_inr"] for c in campaigns.values())
if diff:
    big = max(campaigns, key=lambda k: campaigns[k]["budget_inr"])
    campaigns[big]["budget_inr"] += diff
def task(tid, title, desc, cid, owner, pr, created, due, steps, nxt, notes=""):
    hist = [{"date": created, "status": "todo", "at": created + "T09:00:00"}]
    for d, s in steps:
        hist.append({"date": d, "status": s, "at": d + "T18:00:00"})
    return {"task_id": tid, "title": title, "description": desc, "campaign_id": cid, "owner_id": owner, "priority": pr, "status": hist[-1]["status"],
            "due_date": due, "created_date": created, "next_action": nxt, "notes": notes, "source": "seed", "history": hist,
            "created_at": created + "T09:00:00", "updated_at": hist[-1]["at"]}
T = [
 task("T-015", "Onboard 10 more partner colleges", "Extend college-partnership MoUs to 10 additional colleges' fest committees.", "C04", "T03", "high", "2025-02-20", "2025-03-05", [("2025-02-21", "in_progress"), ("2025-03-04", "done")], "Done: MoUs signed"),
 task("T-016", "Creator brief v2 with tracked links", "Re-brief creators with unique tracked registration links.", "C03", "T05", "medium", "2025-03-03", "2025-03-12", [("2025-03-05", "in_progress"), ("2025-03-14", "done")], "Done (2 days late)"),
 task("T-017", "Referral link QA for duplicate sign-ups", "Check referral links do not create duplicate registrations for one person.", "C05", "T06", "medium", "2025-03-10", "2025-03-17", [("2025-03-17", "done")], "Done"),
 task("T-018", "Re-plan budget to revised INR 3.0L", "Update channel budgets after the 15 Mar revised plan.", None, "T04", "high", "2025-03-12", "2025-03-15", [("2025-03-15", "done")], "Done"),
 task("T-010", "Fix Paid Social landing-page drop-off", "Paid Social identified->registration lags other channels; simplify the form for paid traffic.", "C02", "T04", "high", "2025-03-18", "2025-03-28", [("2025-03-19", "in_progress"), ("2025-03-30", "done")], "Done (late)"),
 task("T-011", "Reconfirmation push for unconfirmed registrations", "WhatsApp + email reconfirmation for 'interested' registrations older than 5 days.", "C02", "T04", "medium", "2025-04-01", "2025-04-06", [("2025-04-02", "in_progress"), ("2025-04-07", "done")], "Done"),
 task("T-008", "Gate scanner rehearsal", "Dry-run scanner + manual fallback; verify 'verified' flag on admission.", None, "T06", "high", "2025-04-05", "2025-04-10", [("2025-04-10", "done")], "Done"),
 task("T-007", "Day-before reminder broadcast", "Send QR pass + travel info to all confirmed registrants.", "C01", "T03", "high", "2025-04-08", "2025-04-11", [("2025-04-11", "done")], "Done"),
 task("T-002", "No-show analysis for Paid Social registrants", "Paid Social confirmed->attended is far below other channels; quantify and propose fixes for next edition.", "C02", "T04", "high", "2025-04-14", "2025-04-18", [("2025-04-15", "in_progress")], "Pull confirmed-vs-attended by registration week"),
 task("T-004", "Referral reward fulfilment", "Ship referral rewards to verified referrers only.", "C05", "T06", "high", "2025-04-14", "2025-04-17", [], "Export verified referrers list"),
 task("T-005", "Ambassador leaderboard payouts", "Pay ambassadors on verified attendance, not registrations.", "C01", "T03", "medium", "2025-04-14", "2025-04-19", [], "Join leaderboard to verified admissions"),
 task("T-003", "Partner-college feedback & renewal intent", "Collect feedback from partner colleges and intent for next edition.", "C04", "T03", "medium", "2025-04-14", "2025-04-25", [], "Send 5-question form to college coordinators"),
 task("T-006", "Post-event attendee survey", "Survey verified attendees (NPS, discovery source, travel).", "C06", "T04", "medium", "2025-04-14", "2025-04-21", [], "Draft survey"),
 task("T-014", "Community group thank-you & photo share", "Share photos with community groups that brought members.", "C07", "T05", "low", "2025-04-14", "2025-04-16", [("2025-04-16", "done")], "Done"),
 task("T-009", "Creator content rights for recap reel", "Clear usage rights before publishing recap.", "C03", "T05", "low", "2025-04-15", "2025-04-24", [("2025-04-16", "blocked")], "Waiting on 2 creators' consent", "Blocked: consent pending"),
 task("T-001", "Reconcile post-event vendor credits", "Match post-event ledger credits to vendor invoices.", "C03", "T05", "medium", "2025-04-16", "2025-04-22", [], "Match MD-C03-0416 to invoice"),
 task("T-013", "Waitlist release rules for next edition", "88 registrations ended waitlisted; define backfill rules when people cancel.", None, "T06", "low", "2025-04-17", "2025-04-30", [], "Draft rule: release within 24h of a cancellation"),
 task("T-012", "Draft 2027 Bengaluru partnership pipeline", "Build the 57-college target list for CampusFest 2027 Bengaluru.", "C04", "T03", "high", "2025-04-18", "2025-05-02", [], "List colleges within 10 min of a metro station"),
 task("T-019", "Shortlist Bengaluru venues near metro", "Venue capacity must keep peak on-site crowd under 5,000.", None, None, "medium", "2025-04-19", "2025-05-10", [], "Assign an owner"),
]
seed = {"version": 1, "generated_from": "Attendee Dataset.xlsx", "note": note,
        "campaigns": campaigns, "tasks": {t["task_id"]: t for t in T}, "entries": {}, "targets": {}, "owners": {},
        "settings": {"showup_prior": 0.7, "walkin_share": 0.05, "registration_close": "2025-04-11", "runrate_days": 14, "beta": 0.7}}
json.dump(seed, open(OUT, "w"), indent=1)
for cid, c in campaigns.items():
    print(cid, c["budget_inr"], c["target_registrations"], c["target_attendees"])
print("sum budget", sum(c["budget_inr"] for c in campaigns.values()), "sum reg tgt", sum(c["target_registrations"] for c in campaigns.values()), "sum att tgt", sum(c["target_attendees"] for c in campaigns.values()))

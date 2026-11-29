"""
CampusFest Growth Center - reference data pipeline (Python, independent of the app).

Raw xlsx -> lossless JSON (app/public/data/raw) -> validation -> dedupe -> snapshot metrics.
The app's TypeScript engine re-implements the same rules at runtime; this script produces
reference numbers used to verify it (tests/reference_metrics.json).

All timestamps are Asia/Kolkata (IST, +05:30) naive strings 'YYYY-MM-DDTHH:MM:SS'.
A snapshot date D means end of day: <= 'D T23:59:59'.
"""
import json, sys, os, math
from collections import defaultdict, Counter
import pandas as pd
import warnings
warnings.filterwarnings("ignore")

SRC = sys.argv[1] if len(sys.argv) > 1 else "data/Attendee_Dataset.xlsx"
OUT_RAW = sys.argv[2] if len(sys.argv) > 2 else "app/public/data/raw"
OUT_REF = sys.argv[3] if len(sys.argv) > 3 else "app/tests/reference_metrics.json"

SHEETS = {
    "Event": "event", "Targets": "targets", "Campaigns": "campaigns",
    "Daily Marketing": "campaign_daily", "People": "people",
    "Interest and Engagement": "lead_interactions", "Registrations": "registrations",
    "Registration History": "registration_history", "Check-ins": "checkins",
}
DATE_ONLY = {("campaign_daily", "activity_date"), ("event", "history_start"), ("event", "history_end")}


def to_json_value(table, col, v):
    if v is None or (isinstance(v, float) and math.isnan(v)):
        return None
    if isinstance(v, pd.Timestamp):
        return v.strftime("%Y-%m-%d") if (table, col) in DATE_ONLY else v.strftime("%Y-%m-%dT%H:%M:%S")
    if isinstance(v, float) and v.is_integer():
        return int(v)
    if hasattr(v, "item"):
        return v.item()
    return v


def load_raw():
    xl = pd.read_excel(SRC, sheet_name=None)
    raw = {}
    for sheet, name in SHEETS.items():
        df = xl[sheet].dropna(how="all")
        rows = []
        for rec in df.to_dict(orient="records"):
            rows.append({k: to_json_value(name, k, v) for k, v in rec.items()})
        raw[name] = rows
    # guides
    readme = xl["Read me"].dropna(how="all").to_dict(orient="records")
    guide = xl["Field guide"].dropna(how="all").to_dict(orient="records")
    raw["_readme"] = [{k: (None if (isinstance(v, float) and math.isnan(v)) else v) for k, v in r.items()} for r in readme]
    raw["_field_guide"] = [{k: (None if (isinstance(v, float) and math.isnan(v)) else v) for k, v in r.items()} for r in guide]
    return raw


def write_raw(raw):
    os.makedirs(OUT_RAW, exist_ok=True)
    manifest = {}
    for name, rows in raw.items():
        fn = os.path.join(OUT_RAW, f"{name.lstrip('_')}.json")
        with open(fn, "w", encoding="utf-8") as f:
            f.write("[\n")
            f.write(",\n".join(json.dumps(r, ensure_ascii=False, separators=(",", ":")) for r in rows))
            f.write("\n]\n")
        manifest[name.lstrip("_")] = {"rows": len(rows), "file": f"data/raw/{name.lstrip('_')}.json"}
    with open(os.path.join(OUT_RAW, "manifest.json"), "w") as f:
        json.dump({"source": "Attendee Dataset.xlsx (RISA Labs Growth APM assignment, synthetic CampusFest 2025)",
                   "conversion": "lossless sheet->JSON; timestamps IST naive ISO; empty rows dropped; no records altered",
                   "tables": manifest}, f, indent=2)
    return manifest


def dedupe(rows, key):
    """Keep first copy of each stable ID; report exact repeats and conflicting payloads."""
    seen, out, exact, conflicts = {}, [], 0, []
    for r in rows:
        k = r[key]
        if k in seen:
            if seen[k] == r:
                exact += 1
            else:
                conflicts.append(k)
            continue
        seen[k] = r
        out.append(r)
    return out, exact, conflicts


def clean(raw):
    c = {k: v for k, v in raw.items() if not k.startswith("_")}
    dq = {}
    for t, key in [("campaign_daily", "activity_id"), ("registration_history", "history_id"),
                   ("checkins", "event_id"), ("lead_interactions", "interaction_id"),
                   ("people", "person_id"), ("registrations", "registration_id")]:
        rows, exact, conf = dedupe(c[t], key)
        dq[t] = {"raw_rows": len(c[t]), "unique_rows": len(rows), "exact_duplicates_removed": exact, "conflicting_ids": conf}
        c[t] = rows
    return c, dq


def snapshot(c, as_of, campaign=None):
    """Reference metrics for one snapshot date (end of day IST). Optional campaign filter."""
    cut = as_of + "T23:59:59"
    ptype = {p["person_id"]: p["person_type"] for p in c["people"]}
    ext = {pid for pid, t in ptype.items() if t == "external"}
    camp_ok = (lambda cid: True) if campaign is None else (lambda cid: cid == campaign)

    # targets: latest version effective <= cutoff
    tv = [t for t in c["targets"] if t["effective_at"] <= cut]
    tv = sorted(tv, key=lambda t: t["effective_at"])[-1] if tv else None

    people = [p for p in c["people"] if p["person_type"] == "external" and p["first_seen_at"] <= cut]
    identified_campaign = [p for p in people if p["first_touch_source"] == "campaign" and camp_ok(p["first_campaign_id"])]
    identified_all = people if campaign is None else identified_campaign

    starts = {i["person_id"] for i in c["lead_interactions"]
              if i["event_type"] == "registration_start" and i["occurred_at"] <= cut and i["person_id"] in ext and camp_ok(i["campaign_id"])}
    regs = [r for r in c["registrations"] if r["registered_at"] <= cut and r["person_id"] in ext and camp_ok(r["campaign_id"])]
    reg_ids = {r["registration_id"] for r in regs}
    hist = defaultdict(list)
    for h in c["registration_history"]:
        if h["effective_at"] <= cut and h["registration_id"] in reg_ids:
            hist[h["registration_id"]].append(h)
    status = Counter()
    for rid, hs in hist.items():
        latest = sorted(hs, key=lambda h: (h["effective_at"], h["history_id"]))[-1]
        status[latest["status"]] += 1
    # admitted + verified + external, unique person
    att = {k["person_id"] for k in c["checkins"]
           if k["result"] == "admitted" and k["verification"] == "verified" and k["occurred_at"] <= cut
           and k["person_id"] in ext and (campaign is None or k["campaign_id"] == campaign)}
    att_registered = {k["person_id"] for k in c["checkins"]
                      if k["result"] == "admitted" and k["verification"] == "verified" and k["occurred_at"] <= cut
                      and k["person_id"] in ext and k["registration_id"] is not None and camp_ok(k["campaign_id"])}
    daily = [d for d in c["campaign_daily"] if d["activity_date"] <= as_of and camp_ok(d["campaign_id"])]
    spend = sum(d["marketing_spend_inr"] for d in daily)
    out = {
        "as_of": as_of, "campaign": campaign,
        "target_version": tv["target_version"] if tv else None,
        "goal_identified": tv["identified_external_people_goal"] if tv else None,
        "goal_registrations": tv["registration_goal"] if tv else None,
        "goal_attendees": tv["unique_external_visitors_goal"] if tv else None,
        "budget_inr": tv["marketing_budget_inr"] if tv else None,
        "impressions": sum(d["impressions"] for d in daily),
        "clicks": sum(d["clicks"] for d in daily),
        "reach_sum_not_unique": sum(d["reported_reach"] for d in daily),
        "sessions": sum(d["landing_page_sessions"] for d in daily),
        "registration_start_events": sum(d["registration_starts"] for d in daily),
        "spend_inr": spend,
        "identified_external": len(identified_all),
        "identified_campaign": len(identified_campaign),
        "registration_start_people": len(starts),
        "registrations": len(regs),
        "status_confirmed": status.get("confirmed", 0),
        "status_interested": status.get("interested", 0),
        "status_waitlisted": status.get("waitlisted", 0),
        "status_cancelled": status.get("cancelled", 0),
        "attendees": len(att),
        "attendees_registered": len(att_registered),
        "attendees_walk_in": len(att - att_registered) if campaign is None else 0,
    }
    out["cost_per_attendee"] = round(spend / len(att), 2) if att else None
    return out


def main():
    raw = load_raw()
    manifest = write_raw(raw)
    c, dq = clean(raw)
    dates = ["2025-01-15", "2025-02-15", "2025-03-14", "2025-03-15", "2025-03-31", "2025-04-10",
             "2025-04-11", "2025-04-12", "2025-04-13", "2025-04-16", "2025-04-20"]
    ref = {"overall": [snapshot(c, d) for d in dates],
           "by_campaign": [snapshot(c, d, cid) for d in ["2025-03-15", "2025-04-13", "2025-04-20"]
                           for cid in [x["campaign_id"] for x in c["campaigns"]]],
           "data_quality": dq}
    # extra trap checks
    names = Counter(p["person_name"] for p in c["people"])
    ref["traps"] = {
        "names_shared_by_multiple_people": sorted([n for n, k in names.items() if k > 1]),
        "admitted_verified_rows_all_types": sum(1 for k in c["checkins"] if k["result"] == "admitted" and k["verification"] == "verified"),
        "admitted_verified_unique_people_all_types": len({k["person_id"] for k in c["checkins"] if k["result"] == "admitted" and k["verification"] == "verified"}),
        "checkin_rows_denied": sum(1 for k in c["checkins"] if k["result"] == "denied"),
        "checkin_rows_pending_unverified": sum(1 for k in c["checkins"] if k["result"] == "pending"),
    }
    os.makedirs(os.path.dirname(OUT_REF), exist_ok=True)
    with open(OUT_REF, "w") as f:
        json.dump(ref, f, indent=1)
    print(json.dumps(manifest, indent=0)[:600])
    print("DQ:", json.dumps(dq))
    for r in ref["overall"]:
        print(r["as_of"], {k: r[k] for k in ["target_version", "identified_external", "registration_start_people", "registrations", "status_confirmed", "attendees", "attendees_walk_in", "spend_inr", "cost_per_attendee"]})
    print("traps:", ref["traps"])


if __name__ == "__main__":
    main()

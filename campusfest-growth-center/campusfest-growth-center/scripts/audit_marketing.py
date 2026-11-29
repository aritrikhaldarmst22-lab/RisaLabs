import pandas as pd, warnings
warnings.filterwarnings("ignore")
X = pd.read_excel("data/Attendee_Dataset.xlsx", sheet_name=None)
S = {k: v.dropna(how="all") for k, v in X.items()}
dm, li, ppl, reg = S["Daily Marketing"], S["Interest and Engagement"], S["People"], S["Registrations"]
dupe = dm[dm.duplicated(keep=False)]
print("DUPLICATE activity rows:\n", dupe[["activity_id","campaign_id","activity_date","marketing_spend_inr","platform"]].to_string())
g = dm.groupby("activity_id").apply(lambda d: len(d.drop_duplicates()))
print("conflicting activity ids:", (g>1).sum())
dmd = dm.drop_duplicates()
print("\nledger adjustments / negatives:\n", dmd[(dmd.platform=="marketing ledger adjustment") | (dmd.marketing_spend_inr<0)][["activity_id","campaign_id","activity_date","impressions","clicks","marketing_spend_inr","platform"]].to_string())
print("\npost-event rows (activity_date > 2025-04-13):\n", dmd[dmd.activity_date > "2025-04-13"][["activity_id","campaign_id","activity_date","impressions","marketing_spend_inr","platform"]].to_string())
print("\nnulls per column:", dmd.isna().sum()[dmd.isna().sum()>0].to_dict())
# per-campaign totals
agg = dmd.groupby(["campaign_id","campaign_name"]).agg(days=("activity_id","count"), first=("activity_date","min"), last=("activity_date","max"),
    impressions=("impressions","sum"), clicks=("clicks","sum"), reach_sum=("reported_reach","sum"), sessions=("landing_page_sessions","sum"),
    reg_starts=("registration_starts","sum"), spend=("marketing_spend_inr","sum")).reset_index()
print("\n", agg.to_string())
print("TOTAL spend:", dmd.marketing_spend_inr.sum(), "| spend <= 2025-04-13:", dmd[dmd.activity_date<="2025-04-13"].marketing_spend_inr.sum(), "| spend <= 2025-04-11:", dmd[dmd.activity_date<="2025-04-11"].marketing_spend_inr.sum())
print("Spend by month:", dmd.groupby(dmd.activity_date.dt.to_period("M")).marketing_spend_inr.sum().to_dict())
# zero-spend days share
print("rows with spend==0:", (dmd.marketing_spend_inr==0).sum(), "of", len(dmd))
# spend days per campaign distribution
print(dmd[dmd.marketing_spend_inr!=0].groupby("campaign_id").marketing_spend_inr.describe().to_string())
# interactions
lp = li.merge(ppl[["person_id","person_type"]], on="person_id", how="left")
print("\ninteractions by person_type:", lp.person_type.value_counts(dropna=False).to_dict())
print("interaction campaign != person's first campaign:", (lp.merge(ppl[["person_id","first_campaign_id"]], on="person_id").pipe(lambda d: (d.campaign_id!=d.first_campaign_id).sum())))
per = li.groupby("event_type").person_id.nunique()
print("distinct persons per event type:", per.to_dict())
print("events per person for registration_start:", li[li.event_type=="registration_start"].groupby("person_id").size().value_counts().to_dict())
# registration_start vs registration
rs = set(li[li.event_type=="registration_start"].person_id); rg = set(reg.person_id)
print("persons with reg_start:", len(rs), "| with registration:", len(rg), "| registered w/o identified start:", len(rg-rs), "| start w/o registration:", len(rs-rg))
# opted out persons who registered?
oo = set(li[li.event_type=="opted_out"].person_id)
print("opted-out persons:", len(oo), "| of which registered:", len(oo & rg))
# first_seen vs first page_visit
pv = li[li.event_type=="page_visit"].groupby("person_id").occurred_at.min()
fs = ppl.set_index("person_id").first_seen_at
cmp = pd.concat([pv.rename("pv"), fs.rename("fs")], axis=1).dropna()
print("first_seen != first page_visit:", (cmp.pv != cmp.fs).sum())
# registered_at earlier than first_seen?
rr = reg.merge(ppl[["person_id","first_seen_at"]], on="person_id")
print("registration before first_seen:", (rr.registered_at < rr.first_seen_at).sum())
# lead time first_seen -> registration (days)
rr["lag"] = (rr.registered_at - rr.first_seen_at).dt.total_seconds()/86400
print("lag days describe:", rr.lag.describe().round(2).to_dict())
# registrations by week
print("registrations by week:", reg.groupby(reg.registered_at.dt.to_period("W-SUN")).size().to_dict())

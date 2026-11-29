import pandas as pd, warnings
warnings.filterwarnings("ignore")
X = pd.read_excel("data/Attendee_Dataset.xlsx", sheet_name=None)
S = {k: v.dropna(how="all") for k, v in X.items()}
ppl, li, reg, rh, chk, dm, camp, tg = (S[k] for k in ["People","Interest and Engagement","Registrations","Registration History","Check-ins","Daily Marketing","Campaigns","Targets"])
print("TARGETS\n", tg.to_string())
print("\nCAMPAIGNS\n", camp[["campaign_id","campaign_name","channel","owner_id","owner_name","planned_start_at","planned_end_at"]].to_string())
# name collisions
nm = ppl.groupby("person_name").person_id.nunique()
print("\nNames shared by >1 person_id:", (nm>1).sum(), "| max persons per name:", nm.max())
# owners consistent?
print("owner ids->names:", ppl.groupby("owner_id").owner_name.unique().to_dict())
# person types x first touch
print("\nperson_type x first_touch_source\n", pd.crosstab(ppl.person_type, ppl.first_touch_source))
# registrations by person type
regp = reg.merge(ppl[["person_id","person_type"]], on="person_id", how="left")
print("\nregistrations by person_type:", regp.person_type.value_counts(dropna=False).to_dict())
print("registrations whose person not in People:", regp.person_type.isna().sum())
# registration campaign vs person's first campaign
m = reg.merge(ppl[["person_id","first_campaign_id"]], on="person_id")
print("reg campaign != first_campaign:", (m.campaign_id != m.first_campaign_id).sum())
# dedupe check-ins
chk_d = chk.drop_duplicates()
print("\ncheck-ins raw", len(chk), "after exact-dedupe", len(chk_d), "distinct event_id", chk.event_id.nunique())
# same event_id with different payload?
g = chk.groupby("event_id").apply(lambda d: len(d.drop_duplicates()))
print("event_ids with conflicting payloads:", (g>1).sum())
chk_d = chk_d.merge(ppl[["person_id","person_type","first_touch_source"]], on="person_id", how="left")
print("check-ins by result x verification\n", pd.crosstab(chk_d.result, chk_d.verification))
print("check-ins by person_type x result\n", pd.crosstab(chk_d.person_type, chk_d.result))
print("check-ins by source x result\n", pd.crosstab(chk_d.source, chk_d.result))
ok = chk_d[(chk_d.result=="admitted") & (chk_d.verification=="verified")]
print("\nadmitted+verified rows:", len(ok), "distinct persons:", ok.person_id.nunique())
okx = ok[ok.person_type=="external"]
print("EXTERNAL verified unique attendees:", okx.person_id.nunique())
print(" ... with registration_id:", okx[okx.registration_id.notna()].person_id.nunique(), " without:", okx[okx.registration_id.isna()].person_id.nunique())
print(" by first_touch_source:", okx.drop_duplicates("person_id").first_touch_source.value_counts().to_dict())
# per-day unique
okx["day"] = okx.occurred_at.dt.date
print(" by day unique persons:", okx.groupby("day").person_id.nunique().to_dict())
print(" persons on both days:", (okx.groupby("person_id").day.nunique()>1).sum())
print(" admissions per person dist:", okx.groupby("person_id").size().value_counts().to_dict())
# people with only failed attempts
allp = chk_d[chk_d.person_type=="external"].person_id.unique()
fail_only = set(allp) - set(okx.person_id)
print("external persons with check-in rows but NO verified admission:", len(fail_only))
# check-in registration consistency
cc = chk_d[chk_d.registration_id.notna()].merge(reg[["registration_id","person_id"]], on="registration_id", how="left", suffixes=("","_reg"))
print("check-in reg->person mismatch:", (cc.person_id != cc.person_id_reg).sum())
# check-in campaign vs registration campaign
cc2 = chk_d[chk_d.registration_id.notna()].merge(reg[["registration_id","campaign_id"]], on="registration_id", suffixes=("","_reg"))
print("check-in campaign != registration campaign:", (cc2.campaign_id != cc2.campaign_id_reg).sum())
# registration history
rh_d = rh.drop_duplicates()
g = rh.groupby("history_id").apply(lambda d: len(d.drop_duplicates()))
print("\nRH: raw", len(rh), "dedup", len(rh_d), "conflicting history ids", (g>1).sum())
latest = rh_d.sort_values(["registration_id","effective_at","history_id"]).groupby("registration_id").tail(1)
print("latest status (final, all time):", latest.status.value_counts().to_dict())
latest_ev = rh_d[rh_d.effective_at <= "2025-04-11 23:59:59"].sort_values(["registration_id","effective_at","history_id"]).groupby("registration_id").tail(1)
# ties on effective_at?
ties = rh_d.groupby(["registration_id","effective_at"]).size()
print("RH ties (same reg & same effective_at):", (ties>1).sum())
print("versions per registration:", rh_d.groupby("registration_id").size().value_counts().sort_index().to_dict())
# first status
first = rh_d.sort_values(["registration_id","effective_at"]).groupby("registration_id").head(1)
print("first status:", first.status.value_counts().to_dict())
# registered_at == first effective_at?
fm = first.merge(reg[["registration_id","registered_at"]], on="registration_id")
print("first RH effective_at != registered_at:", (fm.effective_at != fm.registered_at).sum())
# status transitions
rh_s = rh_d.sort_values(["registration_id","effective_at"])
rh_s["prev"] = rh_s.groupby("registration_id").status.shift()
print("transitions:", rh_s.dropna(subset=["prev"]).groupby(["prev","status"]).size().to_dict())
# attendance vs final status (external)
lat = latest.merge(regp[["registration_id","person_type"]], on="registration_id")
lat["attended"] = lat.person_id.isin(okx.person_id)
print("\nfinal status x attended (external)\n", pd.crosstab(lat[lat.person_type=="external"].status, lat[lat.person_type=="external"].attended))

import pandas as pd, warnings
warnings.filterwarnings("ignore")
X = pd.read_excel("data/Sponsor_Dataset.xlsx", sheet_name=None)
S = {k: v.dropna(how="all") for k, v in X.items()}
oh = S["Opportunity history"].drop_duplicates(); op = S["Partner opportunities"]; bq = S["Brand qualification"].drop_duplicates(); si = S["Sponsor interactions"].drop_duplicates()
lat = oh.sort_values(["opportunity_id","effective_at"]).groupby("opportunity_id").tail(1).merge(op[["opportunity_id","support_type","sponsor_campaign_id"]], on="opportunity_id")
print("final opp stage:", lat.stage.value_counts().to_dict())
conf = lat[lat.stage=="partner_confirmed"]
print("confirmed opps:", len(conf), "brands:", conf.brand_id.nunique(), "confirmed value total:", conf.confirmed_value_inr.sum(), "| cash-type:", conf[conf.support_type=="cash"].confirmed_value_inr.sum(), "| in-kind:", conf[conf.support_type=="in_kind"].confirmed_value_inr.sum())
print("proposed value pipeline (open):", lat[~lat.stage.isin(["partner_confirmed","lost","withdrawn"])].proposed_value_inr.sum())
print("confirmed deal size describe:", conf.confirmed_value_inr.describe().round(0).to_dict())
bl = bq.sort_values(["brand_id","effective_at"]).groupby("brand_id").tail(1)
print("final qualification:", bl.qualification_status.value_counts().to_dict())
print("brand with 2 opps:", op.brand_id.value_counts().head(2).to_dict())
print("attempts:", si.attempt_id.nunique(), "| brands touched:", si.brand_id.nunique(), "| contacts touched:", si.contact_id.nunique())
print("replied attempts:", si[si.event_type=="replied"].attempt_id.nunique(), "| meetings held brands:", si[si.event_type=="meeting_held"].brand_id.nunique())
print("conf by campaign:", conf.groupby("sponsor_campaign_id").size().to_dict())
print("Any cash-receipt / invoice fields?", [c for df in S.values() for c in df.columns if any(k in c.lower() for k in ["invoice","paid","receipt","collected","payment"])])

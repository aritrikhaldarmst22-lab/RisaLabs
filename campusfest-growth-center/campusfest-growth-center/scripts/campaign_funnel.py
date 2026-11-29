import pandas as pd, numpy as np, warnings
warnings.filterwarnings("ignore")
X = pd.read_excel("data/Attendee_Dataset.xlsx", sheet_name=None)
S = {k: v.dropna(how="all") for k, v in X.items()}
dm = S["Daily Marketing"].drop_duplicates(); li=S["Interest and Engagement"].drop_duplicates(); ppl=S["People"]; reg=S["Registrations"]
rh = S["Registration History"].drop_duplicates(); chk = S["Check-ins"].drop_duplicates(); camp=S["Campaigns"]
ext = set(ppl[ppl.person_type=="external"].person_id)
cut = pd.Timestamp("2025-04-13 23:59:59")
lat = rh[rh.effective_at<=cut].sort_values(["registration_id","effective_at"]).groupby("registration_id").tail(1)
ok = chk[(chk.result=="admitted")&(chk.verification=="verified")&(chk.occurred_at<=cut)&chk.person_id.isin(ext)]
rows=[]
for _,c in camp.iterrows():
    cid=c.campaign_id
    d = dm[(dm.campaign_id==cid)&(dm.activity_date<=cut)]
    idp = ppl[(ppl.first_campaign_id==cid)&ppl.person_id.isin(ext)&(ppl.first_seen_at<=cut)]
    starts = li[(li.campaign_id==cid)&(li.event_type=="registration_start")&(li.occurred_at<=cut)].person_id.nunique()
    r = reg[(reg.campaign_id==cid)&reg.person_id.isin(ext)&(reg.registered_at<=cut)]
    l = lat[lat.registration_id.isin(r.registration_id)]
    conf = (l.status=="confirmed").sum()
    att = ok[ok.campaign_id==cid].person_id.nunique()
    spend = d.marketing_spend_inr.sum()
    opt = li[(li.campaign_id==cid)&(li.event_type=="opted_out")].person_id.nunique()
    rows.append(dict(cid=cid, name=c.campaign_name, owner=c.owner_name, impr=d.impressions.sum(), clicks=d.clicks.sum(), sessions=d.landing_page_sessions.sum(),
        anon_starts=d.registration_starts.sum(), identified=len(idp), id_starts=starts, regs=len(r), confirmed=conf, cancelled=(l.status=="cancelled").sum(),
        waitlisted=(l.status=="waitlisted").sum(), interested=(l.status=="interested").sum(), attendees=att, spend=spend, optouts=opt))
f = pd.DataFrame(rows)
f["ctr%"]=(100*f.clicks/f.impr).round(2); f["sess->id%"]=(100*f.identified/f.sessions).round(1)
f["id->reg%"]=(100*f.regs/f.identified).round(1); f["start->reg%"]=(100*f.regs/f.id_starts).round(1)
f["reg->conf%"]=(100*f.confirmed/f.regs).round(1); f["conf->att%"]=(100*f.attendees/f.confirmed).round(1); f["reg->att%"]=(100*f.attendees/f.regs).round(1)
f["id->att%"]=(100*f.attendees/f.identified).round(1)
f["CPReg"]=(f.spend/f.regs).round(0); f["CPA"]=(f.spend/f.attendees).round(0); f["CPId"]=(f.spend/f.identified).round(0)
pd.set_option("display.width",250)
print(f[["cid","name","owner","impr","clicks","sessions","anon_starts","identified","id_starts","regs","confirmed","cancelled","waitlisted","interested","attendees","spend","optouts"]].to_string())
print(f[["cid","name","ctr%","sess->id%","id->reg%","start->reg%","reg->conf%","conf->att%","reg->att%","id->att%","CPId","CPReg","CPA"]].to_string())
tot = f.sum(numeric_only=True)
print("\nTOTAL", tot[["impr","clicks","sessions","anon_starts","identified","id_starts","regs","confirmed","attendees","spend"]].to_dict())
walk = ok[ok.campaign_id.isna()].person_id.nunique()
print("walk-in verified attendees (unattributed):", walk, "| total external verified:", ok.person_id.nunique())
print("overall CPA (all spend / all verified external attendees):", round(tot.spend/ok.person_id.nunique()), "| campaign-attributed CPA:", round(tot.spend/tot.attendees))
# Weekly campaign trend for regs and attendance by registration week
reg2 = reg[reg.person_id.isin(ext)].copy(); reg2["att"]=reg2.person_id.isin(ok.person_id)
reg2["wk"]=reg2.registered_at.dt.to_period("W-SUN")
print("\nshow-up rate by registration week:\n", reg2.groupby("wk").att.agg(["count","mean"]).round(3).to_string())
reg2["lead_days"]=(pd.Timestamp("2025-04-12")-reg2.registered_at).dt.days
reg2["bucket"]=pd.cut(reg2.lead_days,[-1,7,14,28,56,100])
print("\nshow-up by days-before-event bucket:\n", reg2.groupby("bucket").att.agg(["count","mean"]).round(3).to_string())
# engagement signals vs attendance (association only)
for et in ["brochure_download","event_question_submitted","nurture_email_opened","nurture_email_clicked","opted_out"]:
    s=set(li[li.event_type==et].person_id)
    reg2[et]=reg2.person_id.isin(s)
    print(f"{et}: regs with={reg2[et].sum()} showup_with={reg2[reg2[et]].att.mean():.3f} showup_without={reg2[~reg2[et]].att.mean():.3f}")

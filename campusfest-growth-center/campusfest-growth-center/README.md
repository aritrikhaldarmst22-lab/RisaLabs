# CampusFest Growth Center: RISA Labs Growth APM Assignment

**Candidate:** Aritrik Haldar · IIT (BHU) Varanasi · 22114007
**Challenge:** A, Attendee Growth (maximise unique people who actually attend)
**City:** Bengaluru · proposed CampusFest 2027, Sat–Sun 6–7 March 2027

| Deliverable | Where |
|---|---|
| 3-slide strategy (PDF) | `deliverables/RISA_Growth_Strategy.pdf` (editable source: `deliverables/RISA_Growth_Strategy.pptx`) |
| Working product | Live Growth Center (claude.ai artifact): https://claude.ai/artifact/5tuc6pSEK8L6d26HYuToqq. It is private until the owner shares it from its Share menu; see §J for access modes |
| Source code + data pipeline + model | This repository: `app/`, `scripts/`, `model/`, `deck/` |
| QA report | `deliverables/QA_Report.md` (screenshots and end-to-end results in `qa/`) |

> All CampusFest 2025 records are **synthetic** (supplied by RISA Labs). Nothing in this submission presents them as real festival results. External facts are cited in §L with access dates.

**Repository layout**

| Folder | Contents |
|---|---|
| `deliverables/` | The 3-slide deck (PDF and editable PPTX) and the QA report |
| `app/` | The Growth Center: React 18 + TypeScript + Vite; 95 tests in `app/tests/`; the converted dataset, seed and model in `app/public/data/` |
| `scripts/` | Python: workbook → JSON pipeline, seed, growth model, data audits, end-to-end tests and screenshots |
| `model/` | `growth_model.json`: every number on the slides |
| `deck/` | `build_deck.js`, which rebuilds the deck from the model |
| `qa/` | Screenshots and `e2e_results.json` (47 browser tests) |
| `data/` | The RISA Labs workbooks (synthetic) |

---

## A. Executive summary

- **Selected challenge:** A, Attendee Growth. The attendee workbook lets us measure the actual outcome: verified admissions, person by person. The sponsor workbook has no invoice, payment or receipt field, so "cash collected", Challenge B's outcome, cannot be observed (§B).
- **Primary metric:** unique external people with at least one check-in that is `admitted` **and** `verified`, de-duplicated by `person_id`. It excludes internal, staff and test identities, denied, pending or unverified attempts, and repeat admissions. In 2025 this was **2,050** (1,925 registered + 125 walk-ins) against a revised goal of 2,200 (93.2%), for ₹2,76,500 net spend by event day (₹135 per attendee).
- **Main strategic insight:** in 2025 the money went to reach, while attendance came from institutions and networks.

  | Channel | Share of spend | Share of attributed attendees | Reg→attend | Cost per attendee |
  |---|---|---|---|---|
  | Paid Social + Creators | 56% | 27% | 50% | ₹274–349 |
  | College Partnerships, Referrals, Organic, Community | 29% | 53% | 78–86% | ₹71–97 |

  The single largest leak was **confirmed → attended: 575 people (23%)**, and Paid Social alone accounts for ≈107 more lost people than the average rate would imply.
- **Target:** **base 3,435** unique verified external attendees for ₹3.85L (₹112 each), **stretch 4,364** for ₹4.75L (₹109 each), versus 2,050 for ₹2.77L in 2025. The base rests on 2025 observed unit economics with diminishing returns plus one sourced assumption (reminders cut no-shows by 15%, half the published effect); spent in this mix, 2025's own ₹2.77L would have bought ≈2,669 attendees instead of 2,050. The stretch adds a gated ₹0.90L tranche plus test-confirmed execution gains. Bengaluru's larger market is *not* credited. Above the stretch, partner and ambassador capacity binds before money does (§E).
- **Bets, ranked:**
  1. S1 College Partnerships (Campus Cup): double down
  2. S2 Squad Pass Referrals: double down
  3. S3 Campus Captains & Clubs: scale gradually
  4. S4 Show-up Engine: always on, with a 10% holdout
  5. S5 Pay-for-results Digital: a gated ₹75k test

  Broad paid prospecting stops.
- **Product:** a live Growth Center with seven views: command center, campaigns, funnel & trends, tasks, AI analyst, data & definitions, and the 2027 plan. It runs the full pipeline (raw → validation → de-duplication → joins → snapshot → metrics) in the browser on the original dataset. Each page does one job: the command center shows four KPIs, the funnel, the top three alerts and each campaign's scale / change / stop verdict, and the detail lives on the other pages.
  - Campaigns, tasks, results, targets and settings persist in the artifact database.
  - The embedded AI analyst answers through 13 tools that call the same calculation engine as the dashboard, and offers grounded follow-up questions after each answer.
  - A **proactive growth copilot** speaks first: on load it pops up the most urgent alert, keeps a live briefing and an alert feed (one card per campaign, tagged scale / change / stop), and after every edit posts a before/after note of what was recalculated. Each alert can be sent to the AI analyst, opened on its page, or turned into a pre-filled task.
  - Both the AI and the copilot only propose tasks; the user must confirm before anything is saved.

## B. Challenge selection

Both workbooks were audited sheet by sheet before choosing (scores 1–5):

| Criterion | A: Attendee | B: Sponsorship | Evidence |
|---|---|---|---|
| Data quality and completeness | 5 | 3 | A: person-level people, interactions, registrations, status history, check-ins with result and verification. B: pipeline only |
| End-to-end funnel calculable | 5 | 3 | A: impressions → sessions → identified → started → registered → confirmed → verified. B stops at `partner_confirmed` |
| Final outcome measurable | 5 | **1** | A: admitted + verified check-ins. B: no invoice/payment/receipt fields (checked every column); confirmed value ≠ cash |
| Campaign-level diagnosis | 5 | 2 | A: 7 campaigns, daily spend, 2,800 registrations. B: 6 campaigns, **no campaign spend**, only 24 confirmed deals |
| Data-grounded chatbot | 5 | 4 | Both have IDs and histories; A supports many more quantitative questions |
| Decisions on changing data | 5 | 4 | A: daily data, 2 target versions, post-event corrections |
| Room for experiments | 4 | 4 | Both |
| **Weighted (equal)** | **4.9** | **3.0** | |

Sponsor facts behind the scores: 180 brands, 270 contacts, 370 outreach attempts, 58 opportunities (one brand has two). There are 24 confirmed partnerships worth ₹22.4L *reported*, of which ₹2.4L is in-kind, and zero evidence of cash receipt. Challenge A was selected and the whole submission commits to it.

## C. City selection: Bengaluru

| Criterion (weight) | Bengaluru | Hyderabad | Delhi NCR | Pune | Mumbai |
|---|---|---|---|---|---|
| Partnership surface: number of colleges (25%) | **5**: 1,148, most of any Indian district | 4: 465 (+338 Ranga Reddy) | 3: no Delhi district in the 2023-24 top 7 | 4: 517 | 2: not in the 2023-24 top 7 |
| Reachable student base (15%) | 5: ≈4.97 lakh in colleges¹ | 4 | 5 | 3 | 4 |
| Transit to a venue (15%) | 4: 103.6 km metro, India's #2 (Nov 2026) | 3: 69 km | 5: 374.5 km | 2 | 4: ≈101–102 km |
| Venue and regulatory feasibility (15%) | **2**: few large venues; proposed crowd-permission law | 4 | 3 | 4 | 2 |
| Festival calendar competition (10%) | 3 | 4 | 2 | 3 | 2 |
| Sponsor and brand ecosystem (10%) | 5 | 4 | 5 | 3 | 5 |
| Cost and execution (10%) | 3 | 4 | 3 | 4 | 2 |
| **Weighted score** | **4.00** | 3.85 | 3.70 | 3.35 | 2.90 |

¹ 1,148 colleges × Karnataka's 433 average enrolment per college (AISHE 2023-24, released July 2026, as reported by Deccan Herald). This excludes universities' own departments and standalone institutes, so it is conservative. (The first draft used AISHE 2021-22: 1,106 × 413.)

**Why Bengaluru.** The #1 strategy (S1) needs many distinct institutions to partner with, and Bengaluru Urban has the most colleges of any district in India (1,148 in AISHE 2023-24; next is Jaipur with 742). The metro just passed 100 km (103.6 km after the Pink Line elevated section opened in November 2026), and ≈175 km is targeted by end-2027. The city's tech and consumer brand base also helps the sponsorship side.

**Constraints, designed in:**
- Large commercial events at Palace Grounds face restrictions, and big concerts have moved to NICE Grounds, Madavara.
- After the June 2025 Chinnaswamy stampede, Karnataka tabled a Crowd Control Bill requiring permission for gatherings of 5,000+. It was referred to a House Committee, and reported as sent for consultation in Feb 2026; I found no evidence that it is in force.
- The plan therefore uses a campus venue within 10 minutes of a metro station, a peak on-site cap of 4,500, police permission regardless, and timed entry.

**Fallback:** Hyderabad scores close. If a compliant venue is not secured by W−10, the same plan transfers.

**Limitations:**
- Scores other than the sourced counts and metro lengths are my judgement.
- College counts are from AISHE 2023-24 (released July 2026) as reported in the press; only the top seven districts were listed.
- Average enrolment is a state average.
- Festival dates must be validated against university exam calendars and the IPL fixture list.

## D. Dataset documentation

**Sheets used:** Event, Targets, Campaigns, Daily Marketing (`campaign_daily`), People, Interest and Engagement (`lead_interactions`), Registrations, Registration History, Check-ins, plus the Read me and Field guide. All are converted losslessly to JSON (`public/data/raw/*.json`), published with the app and loaded unmodified on every visit.

| Table | Raw rows | Stable key | Exact repeats removed | Clean rows |
|---|---:|---|---:|---:|
| campaign_daily | 483 | activity_id | 2 | 481 |
| registration_history | 5,911 | history_id | 4 | 5,907 |
| checkins | 3,390 | event_id | 20 | 3,370 |
| people / lead_interactions / registrations | 3,685 / 11,650 / 2,840 | person_id / interaction_id / registration_id | 0 | same |

No stable ID repeats with a *different* payload, so there are no conflicts.

**Relationships:**
- `people.person_id` → `registrations.person_id` (one registration per person) → `registration_history.registration_id` → `checkins.registration_id`.
- `campaign_id` links campaigns, daily rows, registrations, interactions and check-ins.
- `owner_id` is the team key (T03–T06 in this workbook).
- All 2,840 registration → person links, and every check-in → registration → person link, were verified. A check-in's campaign always equals its registration's campaign.

**Cleaning and counting rules (implemented twice, see §K):**
1. Snapshot date D means end of day IST. Every record with a timestamp after `D 23:59:59` is excluded; daily rows use `activity_date ≤ D`. Targets use the latest version with `effective_at ≤` the snapshot.
2. Registration status at a snapshot is the latest history version on or before it (tie-break `history_id`). Versions are never summed.
3. Identity is `person_id`. Three display names are shared by two people each (Harsh Kapoor, Karan Batra, Pranav Menon), and they are never merged.
4. External only: 3,625 external, 40 internal, 10 staff, 10 test. Internal/staff/test identities produced 40 admissions that are excluded.
5. Attendance = admitted + verified. Excluded: 50 denied and 30 pending/unverified rows. 60 external people had only failed attempts. 3,290 verified admission rows collapse to 2,090 unique people, of whom 2,050 are external.
6. Activity (impressions, clicks, reach, sessions, registration-start events) is anonymous and is never mixed with people counts. Summed reach is not unique reach.
7. Spend is net posted INR by posting date. Only 60 of 481 rows carry spend (batched postings). Credits: −₹1,000 (C01) and −₹3,000 (C02) on 10 Apr, then post-event −₹2,000 (C03, 16 Apr) and −₹500 (C05, 18 Apr). Event-day spend is ₹2,76,500 and final spend ₹2,74,000.
8. Attribution = the registration's recorded source campaign. It is reported as association, never as incremental impact.

**Headline 2025 results (synthetic):**

| Metric | Event-day (13 Apr) | Final (20 Apr) | Goal (revised plan, 15 Mar) |
|---|---:|---:|---:|
| Unique verified external attendees | 2,050 (1,925 registered + 125 walk-ins) | 2,050 | 2,200 → **93.2%** |
| Registered external people | 2,800 | 2,800 | 3,200 → 87.5% |
| Identified external people (incl. walk-ins) | 3,625 | 3,625 | 3,600 → 100.7% |
| Net spend | ₹2,76,500 | ₹2,74,000 | ₹3,00,000 budget |
| Cost per verified attendee | ₹134.9 | ₹133.7 | |

The launch plan (15 Jan 2025) had goals of 3,200 identified, 2,800 registrations, 1,800 attendees and a ₹2.4L budget.

**Data-quality limitations:**
- No demographics, college, home area or distance.
- No reasons for no-shows or cancellations, and no exit/dwell data.
- No campaign-level budgets or targets: the app's values are planning assumptions (derivation below).
- No causal or holdout data.
- The engagement → show-up links are associations only (brochure downloaders showed up 74.7% vs 61.9%; email openers 68.9% vs 68.7%).

**Seeded planning values.** These are not in the source and are labelled ◇ in the app:
- Campaign registration/attendee targets = revised goals × the campaign's share of identified people at 15 Mar 09:00.
- Campaign budgets = ₹3,00,000 × share of net spend at 15 Mar (largest-remainder so they sum exactly).
- The seed is `public/data/seed/ops_seed.json`, generated by `scripts/make_seed.py`. Nineteen seed tasks sit on the 2025 timeline.

## E. Quantitative model (slide 1)

Code: `scripts/growth_model.py`, output `model/growth_model.json`. The same formulas are ported to the app's "2027 Bengaluru plan" page. Unit economics are CampusFest 2025 observed values at the **event-day snapshot**:

| 2025 channel | Spend | Identified | CPL | Id→reg | Reg→confirmed | Confirmed→attended | CPA |
|---|---:|---:|---:|---:|---:|---:|---:|
| College Partnerships (C04) | ₹31,000 | 500 | ₹62 | 90.0% | 93.3% | 91.7% | ₹81 |
| Student Referrals (C05) | ₹19,500 | 410 | ₹48 | 85.4% | 91.4% | 85.9% | ₹71 |
| Organic Search (C06) | ₹14,000 | 290 | ₹48 | 86.2% | 90.0% | 86.7% | ₹72 |
| Community Groups (C07) | ₹16,000 | 250 | ₹64 | 80.0% | 92.5% | 89.2% | ₹97 |
| Campus Ambassadors (C01) | ₹42,000 | 600 | ₹70 | 86.7% | 92.3% | 81.2% | ₹108 |
| Paid Social (C02) | ₹93,000 | 960 | ₹97 | 70.8% | 85.3% | 58.6% | ₹274 |
| Creator Partners (C03) | ₹61,000 | 490 | ₹124 | 71.4% | 82.9% | 60.3% | ₹349 |

**Formulas (per channel c):**

```
identified_c   = I0_c × (budget_c / budget0_c)^β_c × market_depth            (market_depth = 1.00: not credited)
registrations_c = identified_c × p_reg_c   (+5 pts for paid/creators in stretch: CRO)
confirmed_c     = registrations_c × p_conf_c
attended_c      = confirmed_c × (1 − (1 − p_show_c) × (1 − r))                 (r = S4 no-show reduction)
squad extra     = (registrations_S1 + registrations_ambassadors) × k, converted at referral rates (stretch k = 0.08)
walk-ins        = Σ attended_c × 0.0649 (2025: 125 / 1,925)
β: partnerships 0.80, ambassadors 0.80, community 0.75, referrals 0.70, paid 0.85, creators 0.85, organic 0.50
```

**Plan and results:**

| Strategy / channel | Base budget | Identified | Regs | Attend | Stretch budget | Attend |
|---|---:|---:|---:|---:|---:|---:|
| S1 College partnerships | ₹1,30,000 | 1,574 | 1,417 | 1,229 | ₹1,75,000 | 1,572 |
| S2 Squad referrals | ₹55,000 | 847 | 723 | 582 | ₹75,000 | 918 |
| S3 Ambassadors | ₹80,000 | 1,005 | 871 | 676 | ₹95,000 | 793 |
| S3 Communities | ₹30,000 | 401 | 320 | 269 | ₹35,000 | 306 |
| S5 Paid retargeting | ₹50,000 | 566 | 401 | 222 | ₹50,000 | 253 |
| S5 Creators (pay per registration) | ₹10,000 | 105 | 75 | 41 | ₹10,000 | 47 |
| S5 Organic / listings | ₹15,000 | 300 | 259 | 207 | ₹15,000 | 210 |
| S4 Show-up engine | ₹15,000 | — | — | (r = 15%) | ₹20,000 | (r = 25%) |
| **Total** | **₹3,85,000** | **4,799** | **4,066** | 3,225 + 209 walk-ins = **3,435** | **₹4,75,000** | 4,098 + 266 = **4,364** |

- **Costs:**
  - Base: ₹80 per identified person · ₹95 per registration · ₹112 per attendee.
  - Stretch: ₹81 · ₹94 · ₹109.
  - 2025: ₹79 · ₹99 · ₹135.
- **Funnel (base):** identified→registered 84.7% (2025: 80.0%) · registered→confirmed 91.5% (89.3%) · confirmed→attended 86.7% (77.0%). Show-up rises 77.0% → 84.3% from channel mix alone, then → 86.7% with S4.
- **Audience sizing (bottom-up pools; *assumption):**

  | Segment | Pool | Base identified | Base attendees | Attendees ÷ pool |
  |---|---|---:|---:|---:|
  | Partner-college students | 57 colleges × 433 = 24.7k | 1,574 | 1,229 | 5.0% |
  | Friends of registrants | 4,066 × 5* = 20.3k | 847 | 582 | 2.9% |
  | Ambassador and club circles | 87 × 300* + 8k* ≈ 34k | 1,406 | 945 | 2.8% |
  | Open digital audience | ≈4.2 lakh | 971 | 470 | 0.11% |

  Top-down check: 4,799 identified = 0.97% of ≈4.97 lakh students, far from saturation.
- **Stretch (no unproven credit):**
  - Same β and market depth as the base.
  - +₹90k tranche released at the W−6 gate into channels in "scale": S1 +₹45k, S2 +₹20k, ambassadors +₹15k, community +₹5k, S4 +₹5k.
  - Execution levers, each tested before it counts: r = 25% (below the 29% automated-reminder mean in Hasvold & Wootton 2011), squad k = 0.08, CRO +5 pts on paid/creator identified→registration.
- **Incremental waterfall (no double counting).** The counterfactual is the 2025 plan re-run (2,050). Each person is counted once, by first touch. Steps are applied in order, with S4 last because it multiplies every registration:

  | Step | Base | Stretch |
  |---|---:|---:|
  | Stop broad digital prospecting | −287 | −287 |
  | S1 | +881 | +1,227 |
  | S2 | +312 | +614 |
  | S3 | +386 | +555 |
  | S5 CRO | 0 | +18 |
  | S4 | +93 | +187 |
  | **Total** | **3,435** | **4,364** |

- **Capacity:**
  - Busiest day ≈ 3,044 unique (stretch; 2025 day-1 share 69.8%) → ≈1,826 on-site at an assumed 60% concurrency, under the 4,500 cap.
  - 72 partner colleges at 25 registrations each = 6.3% of the city's 1,148 → 4.8 partnership managers at 15 colleges each.
  - ≈100 ambassadors at 10 registrations each.
  - Messaging: 5 WhatsApp utility messages per registration ≈ ₹2.9k before GST and provider fees (Meta India utility rate ₹0.115).
- **Sensitivity (base):** β −0.2…+0.1 × r 0–25% gives 2,832–3,816 attendees, above 2,050 in every case.
- **Why this number, and why not more (slide 1 chart; `deck_analytics()` in `scripts/growth_model.py`):**

  | Step | Budget | Attendees | Extra | ₹ per extra attendee | How it is computed |
  |---|---:|---:|---:|---:|---|
  | 2025 actual | ₹2,76,500 | 2,050 | | | Observed, event-day snapshot |
  | Same money, our mix | ₹2,76,500 | 2,669 | +619 | ₹0 | Base-plan budgets scaled pro rata to 2025's spend, base levers |
  | Base | ₹3,85,000 | 3,435 | +766 | ₹142 | The base plan |
  | Stretch | ₹4,75,000 | 4,364 | +929 | ₹97 | ₹90k tranche (+643 at base levers) plus the tested levers (+286) |
  | +₹1L, not planned | ₹5,75,000 | 5,020 | +656 | ₹152 | Greedy ₹2,500 steps with partners capped at ₹1.75L (72 colleges, 5 managers) and ambassadors at ₹95k (100); the money lands in referrals (7.2× their 2025 spend) and communities (3.9×) |

  - The best possible mix for 2025's money (2025 economics only, no new levers, greedy allocation) is 2,857, so "our mix" is not the most flattering figure available.
  - Without the caps, ₹1L more would add ≈785 at a last marginal cost of ₹132. Money is not the binding constraint; partner capacity and evidence are. S1 is already at 5.6× its 2025 spend in the stretch.
  - The plan is 95.9% (base) and 97.9% (stretch) of the best mix within the same caps. The gap is the ₹60k kept in paid retargeting and creators, the one lever that can be turned up within days if MoUs slip (slide 2 trade-offs).
  - Hurdle: within capacity, the next attendee at the stretch budget costs ≈₹155. The deck rounds this to ₹150 and uses it as the budget rule (slide 2) and the STOP cost line (slide 3).
  - Show-up: base show-up of confirmed rises from 77.0% to 86.7%; channel mix explains +7.3 pts and the S4 reminders +2.4 pts.
- **Forecast assumptions used by the app (editable on the Data page):**
  - Show-up prior 70% of confirmed before the event. It is not taken from 2025 outcomes, to avoid leakage.
  - Walk-in share 5%.
  - Registration close 11 Apr.
  - 14-day registration run-rate.
  - Response-curve β 0.7.

## F. Prioritisation (slide 2)

**Framework.** A weighted impact-feasibility score (1–5): incremental attendees 35% · cost per incremental attendee 20% · strength of 2025 evidence 20% · speed to impact 10% · execution risk 15%. Decision rule: a score of 3.9 or more means double down, 3.0–3.9 means scale gradually or keep running, and below 3.0 means test only.

| Rank | Strategy (lever) | Score | Incremental base / stretch | Gross attributed | Extra spend vs 2025 | Decision |
|---|---|---:|---|---|---:|---|
| 1 | S1 College Partnerships, Campus Cup (partnerships) | 4.40 | +881 / +1,227 | 1,229 / 1,572 | +₹99k | Double down |
| 2 | S2 Squad Pass Referrals (referral / network effects) | 3.95 | +312 / +614 | 582 / 918 | +₹35.5k | Double down |
| 3 | S3 Campus Captains & Clubs (community distribution) | 3.75 | +386 / +555 | 945 / 1,099 | +₹52k | Scale gradually |
| 4 | S4 Show-up Engine (retention / show-up) | 3.05 | +93 / +187 | applies to all | ₹15k | Always on with a 10% holdout |
| 5 | S5 Pay-for-results Digital (acquisition + conversion) | 2.30 | 0 / +18 (plus −287 from the prospecting cut) | 470 / 510 | ₹75k (was ₹1.68L) | Gated ₹75k test |

Mechanisms, tests, timelines, people and risks are on slide 2.

**Budget rule:** each bet gets money until its next attendee costs more than ₹150, the hurdle in §E. At plan spend, paid social's next attendee costs ₹222–252, which is why digital is held to a test.

**Timeline (slide 2; W0 = 6–7 Mar 2027, W−12 = 13 Dec 2026):** S1 and S3 test W−12→W−8 and scale W−8→W0. S2 tests W−9→W−6, once there is a registrant base, then scales. S4 sets up W−8→W−6 (WhatsApp template approval) and runs W−6→W0. S5 tests W−10→W−8 and continues only if it passes.

**Deliberate trade-offs:**
- ₹60k stays in digital even though it ranks 5th: it is the only lever that moves within days if MoUs slip. It costs ≈150 attendees against the best mix (the plan is 96% of it).
- S4 ranks 4th but is always on: ₹161 per extra attendee at base (above the hurdle), ₹107 at stretch, and it protects every other bet's attendance.

**Dependencies:**
- S2 needs registrants from S1/S3.
- S4 protects every other bet's attendance.
- S1 and S3 overlap on campuses. This is handled by first-touch attribution.

**Rejected:**
- Broad paid-social prospecting: ₹274 per attendee, 50% show-up.
- Celebrity-led promotion, hoardings, radio: no person-level attribution within 12 weeks, and they raise crowd risk.
- Bulk email nurture as the show-up lever: no association with show-up in 2025.

## G. Experimentation framework (slide 3)

| Bet | Leading signal · readout | Scale → action | Change → action | Stop → action |
|---|---|---|---|---|
| S1 | Registrations per college at day 14 vs plan pace (25 per college over the season, on the 2025 curve); first 10 colleges vs matched non-partners · W−8 | ≥120% of pace and CPL ≤ ₹85 (plan CPL ₹83) → sign 15 more colleges by W−6, release ₹45k | 80–120% or CPL ₹85–115 → add the Campus Cup hook, club events | <80% after 21 days or CPL > ₹115 (= ₹150 per attendee at partners' 2025 downstream rates) → no new MoUs, money to S2/S3 |
| S2 | Δk = extra registrations per registrant, squad offer vs plain share link, ≈640 per arm, 7-day window · W−6 | Δk ≥ 0.10 (plan 0.08) → +₹20k rewards, push squads at S1 colleges | 0.06–0.10 → A/B the reward (priority lane vs merch) | Δk < 0.06 (not significantly above zero) or duplicates > 5%† → stop paid rewards, keep the share link |
| S3 | Registrations per ambassador-week vs plan pace (≈1.0 at W−8, from 10 per ambassador over the season), % active · W−8 | ≥120% of pace and ≥70% active† → recruit 20 more by W−6 | 80–120% or 40–70% active → re-tier rewards, pair with S1 colleges | <80% for 2 weeks or <40% active → offboard the bottom 30%, money to S2 |
| S4 | Pass opens, treated vs a 10% no-reminder holdout (≈370) · T−3 | Gap ≥ +7 pts† → day-before calls for digital registrants | 0 to +7 pts → change timing and copy, add the metro route | Opt-outs > 5%† or gap < 0 → one essential message only |
| S5 | Forecast cost per attendee = CPL ÷ 2025 downstream rates, weekly once ₹20k is spent | ≤ ₹150 → +₹10k a week up to the ₹75k cap | ₹150–200 → swap creatives, pay creators only per verified registration | > ₹200 after ₹20k → pause, money to S2/S3 |

† Initial assumption with no 2025 baseline, reset after the first test window. Pace = count so far ÷ the share of the season's registrations that the 2025 curve had reached by that date.

**Why these thresholds:** SCALE means beating the plan by 20%. STOP means falling 20% short of plan pace, or a next attendee that costs more than the ₹150 hurdle (§E). CHANGE is the band in between. (The first draft used "≥15 registrations per college at day 14", about three times what the 25-per-season plan implies on 2025's back-loaded curve, so S1 could almost never have scaled.)

**Test power (80% power, two-sided 5%; `test_power()` in `scripts/growth_model.py`):**
- **S2 squad A/B.** New registrants are randomised 50/50 from W−9. At W−6, registrants up to W−7 (31.5% of the base's 4,066) give ≈641 per arm with a full 7-day window. Control k = 0.125 (2025 referral registrations ÷ all registrations). Variance assumption: control 1.5 × the mean (overdispersed counts); squads of four add 9q(1−q) with q = 0.08 / 3. SE 0.031, so the detectable Δk is 0.086 and the power at the planned 0.08 is 74%. The 5% significance cut-off is Δk 0.060, which is the STOP line.
- **S4 holdout.** 10% of ≈3,668 confirmed registrants at T−3 (98.6% of registrations exist by then) = ≈367 people. At 2025's 77.0% show-up the detectable effect is 6.5 pts, but the plan assumes +3.45 pts (base) or +5.75 (stretch). In-season the holdout therefore only stops S4 on harm (opt-outs, a negative gap); the attendance effect is read after the event. The holdout costs ≈13 attendees (base) or ≈26 (stretch).
- **S5 one-step form.** Paid + creator identified → registered was 71.0% in 2025. The season brings ≈336 identified people per arm, enough to detect ≈9.8 pts; the planned +5 pts would need ≈1,218 per arm. The form ships to everyone as a no-regret change, the A/B is read after the event, and digital is judged on its forecast cost per attendee instead.
- **S1 and S3** are estimation problems rather than A/B tests: verdicts compare pace with plan once at least 10 colleges or 30 ambassadors are active.

**Decide early (`timing_2025`):** share of 2025 external registrations made by each week before the event: W−8 21.0% · W−6 40.9% · W−3 67.5% · T−3 days 98.6%. So 79% of registrations are still to come at the W−8 readouts and 59% at the W−6 gate.

**Portfolio gates:**
- **W−6 (Gate 1):** release the ₹90k tranche only to bets in SCALE. It is also the last week to add colleges or ambassadors, the slow levers.
- **W−3 (Gate 2):** if the forecast is below 90% of base (3,091), only fast levers can still move the outcome: squad pushes to existing registrants, call-downs, and retargeting. (The first draft moved money to S1 at W−3; new MoUs cannot produce in three weeks, so that rule was dropped.)
- **T−3 (Gate 3):** if reconfirmation is below 80%†, start call-downs, release the waitlist and open walk-up registration.

**Evidence rules:** no verdict below 50 identified / 30 registrations per campaign, the same minimum the Growth Center enforces. Conversion gaps are tested with a two-proportion z-test at p < 0.05.

**In the product:** the Growth Center applies generic versions of these rules to live data, relative to the campaign average (for example, cost per identified person ≥ 1.4× average → STOP; ≤ 0.8× with above-average conversion → SCALE). The bet-specific thresholds above are the 2027 operating plan, entered as campaign targets and budgets. The copilot raises a breach as an alert without being asked (§I.2), the AI analyst investigates it with tools, and the action becomes a task only after the user confirms it. On the 2025 data the copilot flags Paid Social and Creator Partners as STOP (cost per attendee 1.9× and 2.4× the average) and lists five scale candidates led by Student Referrals (₹69 per attendee).

The same rules drive the app's campaign recommendations and diagnostics (Data & definitions → Decision rules). The 2027 plan page shows the slide 1 path ("Why this number, and why not more") from the same model file.

## H. Product architecture

```
Attendee_Dataset.xlsx ──(scripts/pipeline.py, lossless)──> data/raw/*.json  (published with the page, never modified)
          browser at load: fetch → validate (required fields, enums, referential integrity) → de-duplicate by stable ID
                        → index (person, registration, history) → CleanData
operational layer:  seed file (starter plan) ← shared artifact DB (campaigns, tasks, result entries, target versions,
                    owners, settings, audit) ← per-browser sandbox (only when the viewer cannot write the shared DB)
metric engine (src/lib/engine.ts, diagnostics.ts): pure functions f(CleanData, Ops, snapshot, filters)
          ├── dashboard views (React + Recharts)
          ├── proactive copilot (src/lib/proactive.ts → components/Copilot.tsx): alerts, briefing, before/after
          │     impact of each edit (store emits before/after events around every write); no model call
          └── AI tools (src/ai/tools.ts) → Claude via the artifact `sample` capability (tool calling)
```

- **Frontend:** React 18 + TypeScript + Vite + Tailwind 4 + Recharts, built as static files.
- **Backend and persistence:** the claude.ai artifact runtime. The `db` capability is a persistent, realtime JSON document store shared by viewers, with writes allowed for the owner and editors. Collections: `gc_campaigns`, `gc_tasks`, `gc_entries`, `gc_targets`, `gc_owners`, `gc_meta/settings`, `gc_audit`.
  - Deletes are soft (`deleted: true`) so they also override seed records and stay auditable.
  - Viewers who cannot write get a clearly labelled per-browser sandbox, and their edits never touch shared data.
- **Ingestion and updates:** source tables reload on every visit. Users update data through validated forms: campaign create/edit/archive, dated result entries (aggregate counts flagged as manual), versioned targets, and forecast settings. Every save writes an audit record.
- **Metric engine:** one module used by every chart, table, diagnostic and AI tool, so a KPI cannot differ between the dashboard and the chatbot. Snapshot logic is applied everywhere, including tasks: a task created after the snapshot is hidden, and status is replayed from its history.
- **Security:**
  - No API keys exist in the code. Claude calls run on the viewer's own Claude account through the platform, and the first call asks the viewer for consent.
  - Database writes require the platform's write permission.
  - All shared data is rendered as text (no HTML injection), and the AI's markdown renderer passes no HTML.
- **Deployment:** published as a multi-file claude.ai artifact (17 files: index.html, JS/CSS bundle, raw data, seed, model) with capabilities `db`, `user` and `sample` declared. Current version: 1795980015-9aba (adds the slide 1 path to the 2027 plan page, AISHE 2023-24 figures and the renamed bets; earlier: proactive copilot, chat follow-ups, decluttered layout).

## I. AI analyst behaviour

- **Retrieval at question time.** Each question sends standing rules plus a live context block, recomputed for that message: snapshot, phase, filters, campaign/owner IDs and the headline outcome. The model then calls tools that read the current merged state (source + shared DB + sandbox) through the engine. Nothing is pre-summarised or fine-tuned.
- **Tools (13):**
  - `get_overview`, `get_funnel`, `get_campaigns`, `get_trend`, `diagnose`
  - `forecast_outcome`, `simulate_budget_change`
  - `get_tasks`, `recommend_actions`
  - `query_records` (safe counts and sums over any cleaned table at a snapshot), `lookup_entity`, `get_recent_changes`
  - `propose_task`

  All arithmetic happens in the tools. Unknown IDs, out-of-range dates and unknown fields throw descriptive errors back to the model instead of returning guesses.
- **Grounding format.** Answers lead with the answer, then tagged bullets: `[Observed]`, `[Calculated]` (with formula), `[Inference]`, `[Recommendation]`, `[Assumption]`, `[Missing data]`. They end with the scope (snapshot and filters). The UI turns tags into chips and shows an evidence panel with every tool call, its input, output and timing.
- **Follow-ups.** The last 12 turns are resent; each earlier answer carries a summary of the tools it used. The rules instruct the model to re-query rather than reuse stale numbers, so changed data shows up.
- **Execution with confirmation.** `propose_task` only creates a pending card (owner, campaign, priority, due date, next action, evidence). The user can edit it and must click **Confirm & save**; only then is the task written to the database and shown in Tasks.
- **Uncertainty.** The rules list the known gaps (demographics, reasons for no-shows, revenue, dwell time, causal tests, campaign budgets/targets as assumptions). The model must name the missing field or source, flag n < 30, and never treat attribution as causation.
- **Degradation.** If page tools are unavailable, a live context pack computed by the same engine is sent instead. If Claude is unavailable (signed out or consent declined), the analyst shows a **tool console** that runs the same 12 read-only tools so a reviewer can still inspect the exact numbers.
- **Proactive follow-ups.** After each answer the chat offers up to three one-click follow-ups, chosen from the tools that answer used and named with live data (for example "What happens if we move ₹20,000 from Creator Partners to Student Referrals?" after a campaign comparison). "What can the data not tell us here?" is always available.

### I.2 Proactive growth copilot

The copilot is the part of the product that speaks first. It is deterministic: every alert comes from the same rules and numbers as the dashboard (`diagnose()`, campaign recommendations, tasks), so it needs no model call, costs nothing to run and is unit-tested. The AI analyst is used only when the user asks it to explain an alert.

- **When it speaks.** Rarely and briefly, so it adds signal rather than clutter:
  - On the command center, a one-line greeting naming the top alert (the page's "Needs attention" card already lists the details). On other pages, only an unseen urgent alert about that page, e.g. "Creator Partners · Expensive interest" on Campaigns. Each fires once per page per snapshot date and never cycles; a badge counts the unseen alerts.
  - After every edit (campaign, result entry, task, target, setting): a before/after note of what was recalculated at the current snapshot, e.g. "Student Referrals: budget ₹22,000 → ₹12,000 · New alert: Over campaign budget". The store fires `before` and `after` events around each write, and the copilot measures both states. If an edit is dated after the snapshot, the note says nothing changed and why.
- **What it shows.** A briefing (outcome or forecast vs goal, number of high-priority alerts and overdue tasks), then alerts grouped one card per campaign: the most severe finding leads, the rest are listed as evidence lines, and the campaign's rule verdict is shown as SCALE, CHANGE or STOP. Portfolio items (funnel bottleneck, goal shortfall, reallocation option, overdue tasks, data quality) have their own cards; scale candidates are merged into one card, cheapest first. Alerts relevant to the current page are listed first.
- **Honesty.** Each card carries an evidence tag (Observed, Calculated, Assumption), a confidence level from the sample size, and the diagnostic's caveat (e.g. "attribution is not incrementality"). Pre-event forecasts are tagged Assumption. Records dated after the snapshot are never used, including data-quality notes.
- **What the user can do with an alert.**
  - **Ask AI why:** hands a specific question to the AI analyst and sends it. Without Claude, the tool the analyst would start with runs on the live data instead.
  - **Show me:** opens the page, and for a campaign alert, that campaign's detail.
  - **Draft task:** a pre-filled card (title, owner = campaign owner, campaign, priority from severity, due date, next action, evidence). Nothing is saved until the user clicks Confirm. A saved task is linked to its alert, which then shows "Tracked by T-0xx" instead of offering a second draft.
  - **Dismiss** (remembered in this browser, restorable) and **Pop-ups on/off** (remembered).

## J. Setup instructions

**Use the live product (recommended).**
1. Open the link above while signed in to claude.ai.
2. As the owner, use **Share** to give reviewers access. Editors and contributors write to the shared workspace. View-only and external viewers can still use every feature, but their edits are kept as a private sandbox in their browser.
3. The AI analyst runs on the viewer's Claude account; the first question asks for permission.

**Run locally (no Claude features; sandbox persistence in localStorage):**

```bash
cd app
npm install                       # Node 20+
npm test                          # 95 unit/integration tests
npm run build && npx vite preview # http://localhost:4173
```

**Regenerate data, seed and model from the workbook:**

```bash
pip install -r requirements.txt
python scripts/pipeline.py  data/Attendee_Dataset.xlsx app/public/data/raw app/tests/reference_metrics.json
python scripts/make_seed.py data/Attendee_Dataset.xlsx app/public/data/seed/ops_seed.json
python scripts/growth_model.py data/Attendee_Dataset.xlsx model/growth_model.json && cp model/growth_model.json app/public/data/model/
```

**Database setup:** none. The artifact database is created on first write. To reset the shared workspace, delete the `gc_*` collections (owner); to reset a sandbox, use "Discard sandbox changes".

**Deploy elsewhere:** `dist/` is static. Persistence and AI need the claude.ai runtime (`window.claude.use("db" | "sample")`). Hosting on Vercel/Supabase would need a replacement store adapter (`src/lib/store.ts`) and a server-side LLM proxy with tool calling. Those were not built because no credentials were available, and the local build falls back to sandbox mode with the tool console.

**End-to-end tests (47 browser tests):**

```bash
pip install -r requirements.txt && python -m playwright install chromium
cd app && npm run build && npx vite preview --port 4173   # keep this running
python scripts/e2e.py                                      # from the repository root; writes qa/e2e_results.json
```

Set `CHROME_PATH` to use an installed Chrome instead of Playwright's Chromium.

**Deck:** `cd deck && npm install && node build_deck.js` (pptxgenjs 4). Every number is read from `model/growth_model.json`, and the script stops if the path or the waterfall disagrees with the scenarios. Convert to PDF with PowerPoint or LibreOffice (`soffice --headless --convert-to pdf`).

## K. Testing and limitations

Full detail is in `QA_Report.md`. Summary:

- **95 automated tests pass** (also re-run from a clean copy of this repository):
  - The engine matches an independent Python implementation at 11 snapshot dates and 21 campaign × date combinations.
  - Every trap in the brief is covered.
  - All 13 AI tools are checked for output size, adversarial inputs, confirmation gating and changed-data effects.
  - Agent tool-loop plumbing is covered.
  - Edge cases (empty campaign, no-activity snapshot, vendor credits) are covered, and the forecast matches an independent Python computation.
  - A forecast backtest is included: 4 of 5 pre-event forecasts contained the realised 2,050, and they run conservative.
  - 18 tests cover the proactive copilot and chat follow-ups: every alert at five snapshot dates is valid (real owners, campaigns and tools; due dates on or after the snapshot), numbers match the engine, campaigns are not repeated across cards, tracking links work, before/after notes report exact changes, and the store fires its events.
- **47 browser end-to-end tests pass** on the real UI (headless Chrome): CRUD, validation, persistence after reload, snapshot replay, filters, target versioning, the tool console, 11 layout checks (4 KPI tiles, no duplicate lists, no horizontal overflow on any page, filters in one popover, one data section at a time, tasks open on the Open view, pop-ups only once per page) and 16 copilot flows (greeting, badge, briefing, grouped STOP card, draft → confirm → Tasks, edit impact, show me, dismiss and pop-up settings across reload, ask-AI hand-off).

**Fully functional:** dashboard, filters and snapshots; campaigns (create, edit, archive, notes, pause, result entries); tasks (all CRUD, views, history); diagnostics; forecasts; simulator; target versions; settings; audit log; 2027 plan model; AI tools; proactive copilot; confirmation-gated task creation; sandbox fallback; phone-width layout.

**Known limitations:**
- AI answer quality depends on the live model; see the QA report for live-test status.
- Result entries are aggregate counts that cannot be de-duplicated against person IDs (flagged).
- Campaign budgets and targets are planning assumptions.
- Before the event, the forecast depends on a show-up prior.
- The simulator's β is assumed, not estimated.
- External viewers need a Claude sign-in to load shared data and use the AI.
- Without the claude.ai runtime the app runs in sandbox mode.
- The copilot reports edits made in this browser; edits made at the same time by another viewer update the numbers but do not get their own before/after note.

## L. Tools, libraries and sources

**Tools:**
- Claude (Anthropic) in a Claude agent workspace: analysis, code, documents.
- claude.ai artifacts (`db`, `user`, `sample` capabilities) for hosting.
- Python 3.13 (pandas, openpyxl, Playwright for screenshots and end-to-end tests).
- Node 22 with React 18, Vite 6, TypeScript 5.8, Tailwind 4, Recharts 2.15 and Vitest 3.
- pptxgenjs 4 and LibreOffice for the deck.
- Google Chrome headless.
- Everything was written for this submission; open-source libraries were used unmodified.

**Data:** RISA Labs-supplied `Attendee Dataset.xlsx` and `Sponsor Dataset.xlsx` (synthetic).

**External sources (accessed 29–30 Nov 2026):**
- AISHE 2022-23 and 2023-24 released 8 July 2026, Careers360: https://news.careers360.com/union-ministry-of-education-aishe-2022-23-24-report-higher-education-ger-heis-enrolment-female-ger-stem-students-enrolments/amp
- Colleges by district, AISHE 2023-24 (Bengaluru Urban 1,148; Jaipur 742; Pune 517; Hyderabad 465), Free Press Journal: https://www.freepressjournal.in/analysis/the-aishe-report-institutional-network-of-higher-education
- Top districts, AISHE 2023-24 (Jaipur 742, Pune 517, Hyderabad 465, Prayagraj 408, Nagpur 354, Ranga Reddy 338), Zee News: https://zeenews.india.com/education/50-districts-30-of-indias-colleges-the-hidden-geography-of-higher-education-3060810.html
- Karnataka: 433 average enrolment per college and 69 colleges per lakh 18–23 population (AISHE 2023-24), Deccan Herald: https://www.deccanherald.com/education/karnataka-continues-to-record-highest-college-density-in-india-past-5-years-aishe-report-4067791
- First-draft figures (AISHE 2021-22: Bengaluru Urban 1,106; Karnataka 413 per college), PTI via Careers360 and Deccan Herald: https://news.careers360.com/up-has-highest-number-of-colleges-in-country-followed-maharashtra-karnataka-aishe-report/amp
- Namma Metro 103.6 km after Pink Line opening (Nov 2026), Delhi 374.5 km: https://www.siasat.com/pink-lines-7-5-km-stretch-to-open-for-commuters-on-november-14-3576124/ and https://en.wikipedia.org/wiki/Namma_Metro
- Metro to ≈175 km by Dec 2027, ThePrint/PTI: https://theprint.in/india/bengaluru-will-have-175-km-of-metro-line-by-dec-2027-shivakumar/2810961
- Hyderabad Metro 69 km: https://housing.com/news/hyderabad-metro/
- Mumbai ≈101 km: https://www.homebazaar.com/knowledge/?p=29640
- Karnataka Crowd Control Bill 2025 (permission at 5,000+; referred to committee), PRS: https://prsindia.org/bills/state-legislative-briefs/the-karnataka-crowd-control-management-of-crowds-at-events-and-places-of-assembly-bill-2025
- Status Feb 2026, LiveLaw: https://www.livelaw.in/high-court/karnataka-high-court/karnataka-high-court-crowd-control-bill-chinnaswamy-stadium-stampede-524922
- Permission tiers, Deccan Herald: https://www.deccanherald.com/dhie/news-and-trends/2025/08/21/bill-on-crowd-management-tabled-in-karnataka-assembly
- Bengaluru venue constraints (Palace Grounds), Deccan Herald: https://www.deccanherald.com/amp/story/india%2Fkarnataka%2Fbengaluru%2Fno-room-to-rock-bengaluru-s-venue-crisis-muffles-the-music-3279756
- NICE Grounds concerts, YourStory: https://yourstory.com/ys-life/bengaluru-cheers-ed-sheeran-brings-the-house-down-2025-india-tour
- Hasvold PE, Wootton R. *Use of telephone and SMS reminders to improve attendance at hospital appointments: a systematic review.* J Telemed Telecare 2011;17(7):358-364, doi:10.1258/jtt.2011.110707: https://www.ncbi.nlm.nih.gov/pmc/articles/PMC3188816/
- Cochrane review of mobile phone messaging reminders (RR 1.14): https://pmc.ncbi.nlm.nih.gov/articles/PMC6485985
- WhatsApp Business Platform pricing (per-message), Meta: https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing
- India utility rate ₹0.115: https://telecrm.in/blog/whatsapp-business-api-pricing/

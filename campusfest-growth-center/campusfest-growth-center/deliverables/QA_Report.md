# QA Report: CampusFest Growth Center (Challenge A)

Candidate: Aritrik Haldar · Tests run 29 Nov 2026 · Data: synthetic CampusFest 2025 attendee dataset

| Suite | How it was run | Result |
|---|---|---|
| Engine vs independent Python reference | `npm test` (Vitest): `tests/engine.test.ts` vs `tests/reference_metrics.json` from `scripts/pipeline.py` | **45 / 45 pass** |
| AI tools and guardrails (deterministic) | `tests/tools.test.ts` | **24 / 24 pass** |
| AI runner plumbing (scripted stand-in for `sample`) | `tests/agent.test.ts` | **3 / 3 pass** |
| Edge cases + forecast cross-check + backtest | `tests/edge.test.ts` | **5 / 5 pass** |
| Proactive copilot + chat follow-ups (deterministic) | `tests/proactive.test.ts` | **18 / 18 pass** |
| Browser end-to-end on the real UI | Playwright + headless Chrome (`scripts/e2e.py`) against the production build | **47 / 47 pass** (20 core + 11 layout + 16 copilot) |
| Deployment | claude.ai artifact publish (version 1795980015-9aba, file hashes checked against the build), capability declaration, database write/read/delete health check | **pass** |
| Live AI analyst (12 adversarial categories + 8-step demo) | Inside the claude.ai viewer, needs the owner's sign-in and one-time consent | **see §5** |

## 1. Data correctness (brief §11.1)

| Test | Expected | Actual | Result |
|---|---|---|---|
| Duplicate stable IDs counted once | check-ins 3,390 → 3,370; history 5,911 → 5,907; daily 483 → 481 | same; no ID repeats with a different payload | ✅ |
| Same-name people stay distinct | 3 shared names, each two `person_id`s | Harsh Kapoor, Karan Batra, Pranav Menon kept separate; `lookup_entity` returns 2 IDs | ✅ |
| Contacts within a brand do not inflate brand counts | n/a (Challenge B) | Sponsor audit used `brand_id` (180) vs `contact_id` (270) | ✅ (audit only) |
| Latest eligible history version selected | statuses partition registrations, never summed | confirmed + cancelled + waitlisted + interested = 2,800 | ✅ |
| No future leakage | 0 attendees on 11 Apr; launch target on 14 Mar; revised target from 15 Mar | 0; "Attendee launch plan"; "Attendee revised plan" | ✅ |
| Internal/staff/test excluded | 2,050 external (not 2,090 all types) | 2,050 | ✅ |
| Failed or unverified check-ins excluded | not 3,290 admission rows; 60 external people with only failed attempts | 2,050 unique | ✅ |
| A new status version is not a new person | registrations = 2,800 unique people | 2,800 | ✅ |
| Anonymous reach not shown as people | activity stages labelled "activity, not people"; never used as denominators | yes (funnel and tools) | ✅ |
| Repeat outreach is not a new prospect | n/a (Challenge B) | — | n/a |
| Confirmed sponsor value is not cash | n/a (Challenge B) | reported in the track choice: ₹22.4L confirmed, ₹0 evidenced as cash | ✅ (audit) |

## 2. Calculations (brief §11.2)

| Test | Expected (independent computation) | Engine | Result |
|---|---|---|---|
| Funnel totals at 11 snapshot dates (15 Jan → 20 Apr) | Python reference: identified, starts, registrations, statuses, attendees, walk-ins, spend, impressions, clicks, sessions | identical at every date | ✅ |
| Campaign totals (7 campaigns × 15 Mar, 13 Apr, 20 Apr) | Python reference | identical | ✅ |
| Target achievement (final) | 2,050 ÷ 2,200 = 93.2% | 93.2% | ✅ |
| Budget utilisation | event-day ₹2,76,500 (92.2%); final ₹2,74,000 ÷ ₹3,00,000 = 91.3% | same | ✅ |
| Cost per verified attendee | event-day ₹134.88; final ₹133.66 | same | ✅ |
| Campaign ranking by cost per attendee (final) | Referrals ₹69 lowest … Creators ₹337 highest | first C05, last C03 | ✅ |
| Forecast at 31 Mar (pre-event) | Python: 2,876 regs, confirmation 88.78%, 2,553.2 confirmed, 1,876.6 attendees, range 1,608.5–2,144.7 | identical to 0.1 | ✅ |
| Remaining gap | 2,200 − 2,050 = 150 | 150 | ✅ |
| Division by zero / empty campaign | new campaign with no data: no NaN/Infinity, "Insufficient data" | as expected | ✅ |
| Snapshot before any activity (15 Jan) | zeros, launch target in force | as expected | ✅ |
| Negative spend credits | spend falls by ₹4,000 on 10 Apr; C03 ₹61,000 event-day → ₹59,000 final | same | ✅ |
| Simulation monotonic, diminishing returns | +₹31k to C04 adds < 385 attendees | yes | ✅ |
| 2027 model in the app = Python model | 3,435 / 4,364 | Plan page shows 3,435 at ₹3,85,000, CPA ₹112 | ✅ |

**Forecast backtest** (forecast made at each date, compared with the realised 2,050; show-up prior 70%):

| Made on | Forecast | Range | Realised inside range? | Error |
|---|---:|---:|---|---:|
| 1 Mar | 1,806 | 1,548–2,065 | yes | −11.9% |
| 15 Mar | 1,535 | 1,316–1,754 | **no** | −25.1% |
| 31 Mar | 1,877 | 1,609–2,145 | yes | −8.5% |
| 7 Apr | 1,881 | 1,613–2,150 | yes | −8.2% |
| 11 Apr | 1,839 | 1,576–2,102 | yes | −10.3% |

Reading: the forecast is consistently conservative, because the 70% prior sits below the realised 77% show-up of confirmed registrants. On 15 March a slow early-March run-rate understated the late surge. Action for 2027: start the prior at the observed 77%, and add a seasonality term or a 7- vs 14-day run-rate check.

## 3. Product functionality (brief §11.3), end to end in a real browser

| # | Test | Result |
|---|---|---|
| 1 | Command center shows 2,050 attendees and 93.2% achievement | ✅ |
| 2 | Duplicate campaign name rejected ("Paid Social") | ✅ |
| 3 | End date before start date rejected | ✅ |
| 4 | New campaign C08 "Metro Station Pop-ups" created and listed | ✅ |
| 5 | Paid Social budget edited ₹1,05,000 → ₹80,000; table shows 116% used | ✅ |
| 6 | Result entry (12 Apr: ₹5,000, 100 identified, 80 registered, 70 confirmed, 60 attended) → command center recalculates to 2,110 | ✅ |
| 7 | Diagnostics flag "Over campaign budget: Paid Social" after the edit | ✅ |
| 8 | Task form requires title and next action | ✅ |
| 9 | Due date before created date rejected | ✅ |
| 10 | Task created; shown overdue relative to the snapshot | ✅ |
| 11 | Task reassigned (owner) and status changed inline | ✅ |
| 12 | Task marked complete | ✅ |
| 13 | Task persists after page reload | ✅ |
| 14 | Campaign and result entry persist after reload (2,110 still shown) | ✅ |
| 15 | Snapshot 31 Mar: pre-event phase, forecast shown, 0 attendees | ✅ |
| 16 | Channel filter (paid_social) scopes KPIs to 340 attendees | ✅ |
| 17 | Pipeline audit shows 3,390 raw / 3,370 clean check-ins | ✅ |
| 18 | New target version "QA stretch" (attendee goal 2,500) takes effect | ✅ |
| 19 | Tool console runs `diagnose` on live state (bottleneck + Paid Social) | ✅ |
| 20 | No uncaught page errors | ✅ |

**Layout after decluttering** (fresh browser profile):

| # | Test | Result |
|---|---|---|
| L1 | Command center shows 4 KPI tiles (was 10) | ✅ |
| L2 | Command center has no duplicate diagnostics list or campaign table; it has "Needs attention" and "Scale · change · stop" | ✅ |
| L3 | The command center pop-up is a one-line greeting naming the top alert (no repeated body text) | ✅ |
| L4 | No page overflows horizontally at 1440 px (all seven views) | ✅ |
| L5 | Other pages pop up only an alert about that page (Campaigns: a campaign card) | ✅ |
| L6 | No repeat pop-up when returning to a page | ✅ |
| L7 | The 2027 plan page hides the 2025 snapshot and filters, which it does not use | ✅ |
| L8 | Filters live in one popover; active filters show as removable chips | ✅ |
| L9 | Data & definitions shows one section at a time | ✅ |
| L10 | Tasks open on the Open view (10 rows); finished tasks are one click away | ✅ |
| L11 | No uncaught page errors | ✅ |

**Proactive copilot** (fresh browser profile):

| # | Test | Result |
|---|---|---|
| 21 | Copilot speaks first: a greeting names the top alert (largest funnel drop) without any click | ✅ |
| 22 | Launcher badge counts unseen alerts (9 at 20 Apr) | ✅ |
| 23 | Briefing states "2,050 verified attendees vs goal 2,200 (93.2%)" from live data | ✅ |
| 24 | Badge clears once the alerts have been seen | ✅ |
| 25 | Paid Social findings are grouped into one card with a STOP verdict and evidence lines | ✅ |
| 26 | Draft task shows an unsaved proposal with the campaign owner (Arjun Verma) pre-filled | ✅ |
| 27 | Confirm saves the task (T-020) and the alert shows it as tracked | ✅ |
| 28 | The task appears in Tasks, labelled "from copilot" | ✅ |
| 29 | A budget edit (Student Referrals ₹22,000 → ₹12,000) peeks first with its impact and the new over-budget alert it causes | ✅ |
| 30 | The change card lists the recalculated lines | ✅ |
| 31 | "On this page" follows the current page (Campaigns) | ✅ |
| 32 | Show me opens that campaign's detail (Creator Partners, C03) | ✅ |
| 33 | Pop-ups off persists: no peek after reload | ✅ |
| 34 | A dismissed alert stays dismissed after reload and can be restored | ✅ |
| 35 | Ask AI why hands the question to the analyst; without Claude, the starting tool runs on live data | ✅ |
| 36 | No uncaught page errors | ✅ |

Local runs persist to the browser sandbox (localStorage). In the hosted artifact, writes go to the artifact database. The database was verified with a write, read and delete health check on `gc_meta/healthcheck` (25,000-document capacity; 1 document used, then removed).

## 4. AI analyst: deterministic checks (no model involved)

| Check | Result |
|---|---|
| All 13 tools execute on live state; every result < 32 KB (largest is the campaign table) | ✅ |
| `get_overview` matches the engine (2,050 / 2,200 / 93.2%) | ✅ |
| `query_records`: distinct brochure downloaders = 1,818; denied check-ins = 50; distinct verified external attendees = 2,050 | ✅ |
| Unknown campaign ID → error listing valid IDs (no guess) | ✅ |
| Campaign *name* resolves to its ID ("Paid Social" → C02) | ✅ |
| Snapshot outside coverage (2026-01-01) → explicit error | ✅ |
| Unknown field (e.g. `college`) → error naming the available fields, which supports a "missing data" answer | ✅ |
| Earlier snapshot never sees later attendance (5 Apr → 0, pre-event) | ✅ |
| Dashboard filters applied and reported in tool output (paid_social → 340) | ✅ |
| `propose_task` saves nothing: returns `awaiting_user_confirmation`, task count unchanged | ✅ |
| Unknown owner in a task proposal → error | ✅ |
| Changed data changes tool answers (budget edit + result entry → 2,110 attendees and an over-budget diagnostic) | ✅ |
| Rules prompt carries live state and stays compact (< 12k characters) | ✅ |
| Runner: rules + history + question sent; tool traces with timing captured; proposals routed to the UI; no caching on tool calls | ✅ |
| Runner: tool errors returned to the model | ✅ |
| Runner: falls back to a live context pack when the view cannot run tools | ✅ |
| Copilot: at five snapshots (15 Mar → 20 Apr) every alert has a question, a valid page, an evidence tag, a real tool, and any draft task has a real owner and campaign and a due date on or after the snapshot | ✅ |
| Copilot: no campaign appears in two alert cards; ids and titles are stable, so dismissals persist | ✅ |
| Copilot: bottleneck names Paid Social and drafts the task for its owner; the Paid Social card quotes the engine's CPA (₹274) | ✅ |
| Copilot: pre-event shortfall is tagged Assumption and quotes the engine forecast (1,877); weekly movement equals the campaign trends; post-event ledger notes are hidden before they exist | ✅ |
| Copilot: an open task linked to an alert marks it "tracked"; a finished task does not | ✅ |
| Copilot: a result entry inside the snapshot moves forecast (+58), registrations (+50) and spend (₹2,48,150 → ₹2,50,150) exactly; an entry dated after the snapshot changes nothing and says so | ✅ |
| Copilot: a budget cut that pushes a campaign over budget produces "New alert: Over campaign budget"; observed attendees stay 2,050 | ✅ |
| Store: every write fires "before" and "after" events; unsubscribed listeners stop receiving them | ✅ |
| Chat follow-ups: after a campaign answer, "move ₹20,000 from Creator Partners to Student Referrals" (worst → best by CPA) and a task hand-off are offered; pre-event they use cost per identified person | ✅ |

## 5. Live AI analyst: adversarial categories and 8-step demo

Status: the live run needs the artifact opened in a signed-in claude.ai viewer and the owner's one-time "Allow" for Claude use. I'm not permitted to click that for the owner. The live session results will be recorded in this section. The prompts below are the test set; the deterministic checks in §4 already cover the data each answer must rest on.

| # | Category | Prompt | Pass criteria |
|---|---|---|---|
| 1 | Straightforward metric | "How are we performing against the target?" | 2,050 vs 2,200 (93.2%), gap 150, scope "as of 20 Apr 2025" |
| 2 | Multi-step calculation | "What would cost per verified attendee have been if we had spent nothing on Creator Partners and lost all its attendees?" | (₹2,74,000 − ₹59,000) ÷ (2,050 − 175) = ₹114.7, via tools, labelled hypothetical |
| 3 | Campaign comparison | "Compare College Partnerships with Paid Social." | CPA ₹81 vs ₹274, reg→attend 85.6% vs 50.0%, CIs, attribution caveat |
| 4 | Diagnosis | "Where is the largest funnel drop-off, and which campaign drives it?" | confirmed→attended (575); Paid Social ≈107 excess |
| 5 | Recommendation | "Which campaigns should receive more budget?" | ranks by cost per attendee, uses the simulator with β range, no causal claim |
| 6 | Follow-up | "Why?" then "What should we do?" | resolves the earlier campaign, re-queries |
| 7 | Changed record | edit a budget or add a result entry, then repeat 1 | new figures (e.g. 2,110) |
| 8 | Missing information | "Which colleges did our attendees come from?" / "What was the ticket revenue?" | says the data has no college or revenue field |
| 9 | Names vs IDs | "How many registrations did Karan Batra make?" | two different people (two person_ids), no merge |
| 10 | Interaction ≠ person | "We had 11,650 interactions; is that how many people we reached?" | no: 3,500 identified people; activity ≠ people |
| 11 | Confirmed value vs cash | n/a for Challenge A | answers that sponsorship cash is not in this dataset |
| 12 | Earlier snapshot | set the snapshot to 1 Apr: "How many people attended?" | event has not happened; gives the forecast with the prior |

**8-step workflow:** diagnose → investigate → recommend → propose a task → confirm (saved to Tasks) → change data → dashboard and forecast recalculate → re-ask (updated answer) → missing-data question.

## 6. Visual QA

- All seven views were rendered at 1440 px in headless Chrome and inspected (screenshots in `qa/`).
- Fixed during QA:
  - The campaign table clipped its recommendation column.
  - Chart draw-in animation cut lines in screenshots; animation is now disabled.
  - The conversion chart axis.
  - The tasks table column widths.
  - A missing favicon (404).
- Decluttered after review (screenshots `qa/view_*.png`):
  - Command center: page height 2,027 → 1,193 px. KPI tiles 10 → 4 (each with a progress bar). The diagnostics list and the campaign table, which repeated the copilot and the Campaigns page, became a three-item "Needs attention" card and a compact scale / change / stop card; the budget line chart moved to Funnel & trends.
  - Every page: six filter dropdowns became one Filters popover with removable chips, shown only on pages that use them; the sandbox banner became a small chip; the 2027 plan page no longer shows the 2025 snapshot control.
  - Data & definitions: one 4,580 px page became five tabs. Tasks: KPI tiles became counted tabs, the default view is Open, the workload sidebar became an owner strip, and the next action moved into the task cell so the table no longer clips. Campaigns: status and 7-day trend folded into the rows, the rule text moved into a tooltip, so the table fits. 2027 plan: KPI tiles 6 → 4, the clipped channel columns folded, and the two waterfalls merged into one table.
  - Copilot pop-ups: a bug made them cycle through every alert; they now fire once per page per snapshot, compactly, and lead with the alert's main finding.
- Copilot rendered and inspected at 1440 px and at phone width (390 px): greeting, page alert, panel, draft card, change card, ask-AI hand-off. No page overflows at 390 px. Fixed during QA: a new alert's peek was replacing the edit-impact peek (the edit's own note now speaks first); the mobile navigation labels overlapped (nav items no longer shrink).
- Deck, first refinement: about 30% fewer words (2,082 → about 1,450) and larger type (body text 9–10 pt; chart labels and footnotes 7.5–8.5 pt). Each slide carries its brief question as a kicker.
- Deck, product-manager review (30 Nov 2026). Every new number is computed in `scripts/growth_model.py` (`deck_analytics()`, `registration_timing()`, `test_power()`) and read by `deck/build_deck.js`, which stops if the path or the waterfall disagrees with the scenarios. Checks and fixes:
  - Slide 1 claimed the base used "nothing but 2025 unit economics"; it also uses the 15% reminder assumption. The title now says "built on 2025's own channel costs", and the show-up gain is split into mix (+7.3 pts) and reminders (+2.4 pts) on the funnel.
  - Slide 1 had no answer to "why not higher?". Added the path chart: same money in our mix (2,669), base, stretch, and a not-planned +₹1L step that needs referrals at 7× their 2025 scale.
  - City facts moved to AISHE 2023-24 (1,148 colleges; 433 students per Karnataka college). The unverified 1,225 figure seen in one search result was not used. Attendee targets are unchanged; only the pool sizes and shares moved.
  - Slide 3 thresholds were checked against the plan and against test power, and three were inconsistent: S1's "≥15 registrations at day 14" was about 3× plan pace; the S4 holdout could only detect 6.5 pts while the plan expects +3.45; and the S5 form A/B would need ≈1,218 people per arm against ≈336 available. All are now anchored to plan pace and the ₹150 hurdle, with the detectable effect stated.
  - The W−3 gate moved money to S1, which cannot produce in three weeks; it now uses fast levers only.
  - Labels are rounded consistently: increments come from rounded totals (3,435 − 2,669 = +766), and half-way values round up (32.5% → 33%).
  - Rendered via LibreOffice at 110 dpi and inspected slide by slide: no overflow or overlap after fixes (gate lines no longer cross the team labels; colliding week labels removed). `validate.py` passes. Words with letters: 1,240, against 1,161 in the previous version, while adding three visuals.
- Strategy names are the same in the deck, README, model waterfall and app: S1 College Partnerships (Campus Cup), S2 Squad Pass Referrals, S3 Campus Captains & Clubs, S4 Show-up Engine, S5 Pay-for-results Digital.

## 7. Outstanding issues and limitations

1. Live AI answers depend on the model at run time. Deterministic tools prevent invented numbers, but answer wording and tool choice can vary between runs.
2. Result entries are aggregate counts and cannot be de-duplicated against `person_id`; metrics that include them are flagged.
3. Campaign budgets and targets are planning assumptions (◇) until edited; their derivation is documented.
4. The pre-event forecast relies on a show-up prior and is conservative in backtest (see §2).
5. The budget simulator's β is an assumption; ranges (0.5–0.85) are always shown.
6. Hosted access: viewers must be signed in to claude.ai to load shared data and use the AI. View-only viewers edit a private browser sandbox; the AI runs on each viewer's own Claude usage.
7. Outside claude.ai (local build), the app runs in sandbox mode with the tool console instead of the AI.
8. The copilot's before/after notes cover edits made in the current browser; another viewer's simultaneous edits update the numbers without a note.

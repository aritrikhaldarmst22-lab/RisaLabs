// RISA Growth APM assignment - 3-slide strategy deck (editable PPTX).
// Every number is read from model/growth_model.json (built by scripts/growth_model.py from the 2025 dataset).
const pptxgen = require("pptxgenjs");
const fs = require("fs");
const path = require("path");
// Optional: PPTX_SKILL points at a pptx skill folder whose apply_theme.js writes the theme colours into the file.
// Without it the deck is identical on screen (every colour is set explicitly); only the theme part keeps Office defaults.
const applyTheme = process.env.PPTX_SKILL ? require(process.env.PPTX_SKILL + "/scripts/apply_theme.js").applyTheme : async () => {};

const M = JSON.parse(fs.readFileSync(path.join(__dirname, "../model/growth_model.json"), "utf8"));
const B = M.scenarios.base, S = M.scenarios.stretch, BM = M.benchmarks_2025, D = M.deck, TT = M.tests, TM = M.timing_2025;
const n0 = (x) => Math.round(x).toLocaleString("en-IN");
const inr = (x) => "₹" + Math.round(x).toLocaleString("en-IN");
const L = (x) => "₹" + (x / 100000).toFixed(2).replace(/0$/, "") + "L";
const pct = (x, d = 1) => (x * 100 + 1e-9).toFixed(d) + "%";   // epsilon: 32.5 rounds to 33, not 32
const f1 = (x) => (x + 1e-9).toFixed(1);
const sum = (f) => Object.values(BM).reduce((a, v) => a + f(v), 0);
const r10 = (x) => Math.round(x / 10) * 10;

// ---- 2025 actuals, derived from the benchmark table (event-day snapshot)
const Y = { I: sum((v) => v.I0), R: sum((v) => v.R0), C: sum((v) => v.C0), A: sum((v) => v.A0), spend: sum((v) => v.s0) };
Y.walk = M.total_attendees_2025 - Y.A; Y.total = M.total_attendees_2025;
const REACH_2025 = 1029015, REACH_PER_ID = REACH_2025 / Y.I;
if (Y.I !== 3500 || Y.total !== 2050 || Y.spend !== 276500) throw new Error("2025 benchmark totals changed");
const chk = (sc) => { const t = sc.totals, w = Object.fromEntries(sc.waterfall.map((s) => [s.step, s.increment || 0]));
  const tot = Y.total + Object.values(w).reduce((a, b) => a + b, 0); if (Math.abs(tot - t.attendees) > 0.5) throw new Error("waterfall does not add up"); return w; };
const WB = chk(B), WS = chk(S);
const inc = (w, key) => Math.round(Object.entries(w).find(([k]) => k.startsWith(key))[1]);
const SC = M.scoring.strategies;
const P = D.path, HURDLE = D.hurdle_inr.value;
if (Math.abs(P.base.attendees - B.totals.attendees) > 0.5 || Math.abs(P.stretch.attendees - S.totals.attendees) > 0.5) throw new Error("path does not match scenarios");
const SENS = M.sensitivity_base.map((r) => r.attendees), LO = Math.min(...SENS), HI = Math.max(...SENS);
const COLLEGES = { b: Math.round(B.capacity.partner_colleges_needed_at_25_regs), s: Math.round(S.capacity.partner_colleges_needed_at_25_regs) };
const MANAGERS = Math.ceil(S.capacity.partnership_managers_at_15_colleges), AMBS = Math.round(S.capacity.ambassadors_needed_at_10_regs);
// thresholds derived from the plan and the hurdle (README §G)
const S1_SCALE_CPL = Math.ceil(B.channels.college_partners.cpl / 5) * 5;                                   // plan CPL, rounded up
const S1_STOP_CPL = Math.round((HURDLE * BM.college_partners.cpl / BM.college_partners.cpa) / 5) * 5;      // CPL at which cost per attendee = hurdle
const AMB_PACE_W8 = 10 * (TM["W-8"] - TM["W-9"]);                                                          // plan regs per ambassador-week at W-8
const left = (k) => 1 - TM[k];                                                                             // share of registrations still to come

const THEME = { name: "Control Room", headFontFace: "Calibri", bodyFontFace: "Calibri",
  colors: { dk1: "111417", lt1: "FFFFFF", dk2: "16191C", lt2: "F1F4F6", accent1: "257DE0", accent2: "DC3C3D", accent3: "0AAC23", accent4: "F2A600", accent5: "6B7680", accent6: "D5DBE0", hlink: "257DE0", folHlink: "6A4CE2" } };
const INK = "111417", INK2 = "3E4851", MUTED = "6B7680", LINE = "D5DBE0", PANEL = "F1F4F6", NIGHT = "16191C", BLUE = "257DE0", BLUE_D = "1B64BE", BLUE_L = "BFD9F6", SOFT = "98A3AD";
const DEC = { green: ["E3F4E5", "0B5D14", "0AAC23"], blue: ["EAF3FC", "174E8C", "257DE0"], amber: ["FFF1CC", "6B4600", "C98A00"], red: ["FBE3E3", "9E1C1D", "DC3C3D"] };

const pres = new pptxgen();
pres.layout = "LAYOUT_WIDE"; // 13.333 x 7.5 in
pres.theme = { headFontFace: "Calibri", bodyFontFace: "Calibri" };
pres.title = "CampusFest 2027 Bengaluru: attendee growth strategy";
pres.author = "Aritrik Haldar";
pres.subject = "RISA Labs Growth APM assignment, Challenge A";
const W = 13.333, X0 = 0.45, XR = W - 0.45, CW = XR - X0;

pres.defineSlideMaster({
  title: "CONTENT",
  background: { color: "FFFFFF" },
  objects: [
    { placeholder: { options: { name: "title", type: "title", x: X0, y: 0.8, w: CW, h: 0.8, fontFace: "Calibri", fontSize: 21, bold: true, color: INK, valign: "top", align: "left", margin: 0 }, text: "Title" } },
  ],
  slideNumber: { x: XR - 0.4, y: 7.12, w: 0.4, h: 0.22, fontFace: "Calibri", fontSize: 8, color: MUTED, align: "right" },
});

const T = (s, text, o) => s.addText(text, { margin: 0, isTextBox: true, fontFace: "Calibri", color: INK, valign: "top", ...o });
const bullets = (items, o = {}) => items.map((t, i) => ({ text: t, options: { bullet: { indent: 10 }, breakLine: i < items.length - 1, ...o } }));
function frame(s, n, kicker, title, sources) {
  T(s, [{ text: "Aritrik Haldar", options: { bold: true } }, { text: "   IIT (BHU) Varanasi  ·  22114007", options: { color: INK2 } }], { x: X0, y: 0.22, w: 6, h: 0.24, fontSize: 10, objectName: "Name" });
  T(s, `RISA Labs Growth APM  ·  Challenge A: Attendee Growth  ·  CampusFest 2027, Bengaluru`, { x: XR - 7, y: 0.22, w: 7, h: 0.24, fontSize: 9, color: MUTED, align: "right" });
  T(s, `${n}   ${kicker.toUpperCase()}`, { x: X0, y: 0.54, w: 8, h: 0.24, fontSize: 10, bold: true, color: BLUE, charSpacing: 1, objectName: "Question" });
  s.addText(title, { placeholder: "title" });
  T(s, sources, { x: X0, y: 7.0, w: CW - 0.6, h: 0.36, fontSize: 7.5, color: MUTED, objectName: "Sources" });
}
const card = (s, x, y, w, h, fill, name, line) => s.addShape(pres.shapes.RECTANGLE, { x, y, w, h, fill: { color: fill }, line: { color: line || fill, width: line ? 0.75 : 0 }, objectName: name });
const rule = (s, x, y, w, color = INK, width = 0.75) => s.addShape(pres.shapes.LINE, { x, y, w, h: 0, line: { color, width } });

// ============================== SLIDE 1 ==============================
{
  const s = pres.addSlide({ masterName: "CONTENT" });
  frame(s, 1, "How high can you aim?",
    `Aim for ${n0(S.totals.attendees)} verified attendees (${(S.totals.attendees / Y.total).toFixed(1)}× 2025): the ${n0(B.totals.attendees)} base case is built on 2025's own channel costs, and partner capacity, not money, sets the ceiling`,
    "Sources: CampusFest 2025 dataset (event-day snapshot, 13 Apr 2025); AISHE 2023-24 via Free Press Journal and Deccan Herald; Namma Metro (Nov 2026 reports); PRS on the Karnataka Crowd Control Bill 2025. Full model: README §E.");

  // --- target card (left, dark)
  const lx = X0, lw = 3.3, tx = lx + 0.22, tw = lw - 0.44;
  card(s, lx, 1.75, lw, 2.55, NIGHT, "Target card");
  T(s, "TARGET: UNIQUE VERIFIED ATTENDEES", { x: tx, y: 1.92, w: tw, h: 0.2, fontSize: 8.5, bold: true, color: SOFT, charSpacing: 0.5 });
  T(s, n0(S.totals.attendees), { x: tx, y: 2.14, w: tw, h: 0.66, fontSize: 46, bold: true, color: "FFFFFF" });
  T(s, `Stretch  ·  ${L(S.totals.spend)} budget  ·  ${inr(S.totals.cpa)} per attendee`, { x: tx, y: 2.88, w: tw, h: 0.2, fontSize: 10, color: "D7DDE2" });
  T(s, n0(B.totals.attendees), { x: tx, y: 3.16, w: tw, h: 0.46, fontSize: 30, bold: true, color: "FFFFFF" });
  T(s, `Base  ·  ${L(B.totals.spend)}  ·  ${inr(B.totals.cpa)} per attendee`, { x: tx, y: 3.64, w: tw, h: 0.2, fontSize: 10, color: "D7DDE2" });
  rule(s, tx, 3.92, tw, "3E4851");
  T(s, [{ text: n0(Y.total), options: { fontSize: 15, bold: true, color: SOFT } }, { text: `   2025 actual  ·  ${L(Y.spend)}  ·  ${inr(Y.spend / Y.total)}`, options: { fontSize: 9.5, color: SOFT } }], { x: tx, y: 3.97, w: tw, h: 0.28, valign: "middle" });

  // --- why Bengaluru (left, bottom)
  card(s, lx, 4.45, lw, 2.43, PANEL, "City card");
  T(s, "Why Bengaluru", { x: tx, y: 4.57, w: tw, h: 0.24, fontSize: 11.5, bold: true });
  T(s, bullets([
    `${n0(M.research.bengaluru_urban_colleges)} colleges, the most of any Indian district (next: Jaipur, 742): ≈${(S.capacity.addressable_students_point / 1e5).toFixed(1)} lakh students`,
    "103.6 km of metro (Nov 2026): a venue a short walk from a station",
    `Crowd bill (in committee): permission at 5,000+; the stretch peaks at ≈${n0(r10(S.capacity.peak_concurrent_at_60pct_of_day))} on site`,
    "Fallback: Hyderabad (3.85 vs 4.00 on the city scorecard)",
  ]), { x: tx, y: 4.88, w: tw, h: 1.95, fontSize: 10, color: INK2, paraSpaceAfter: 8 });

  // --- funnel (right, top)
  const fx = 4.0;
  T(s, "Funnel model: reach → registrations → attendees", { x: fx, y: 1.72, w: 5, h: 0.26, fontSize: 11.5, bold: true });
  const col = { bar: 5.62, barW: 2.22, b: 7.9, st: 8.6, y: 9.3, cv: 10.08 };
  const hdr = (t, x, w, al = "right", c = MUTED) => T(s, t, { x, y: 2.02, w, h: 0.2, fontSize: 8.5, bold: true, color: c, align: al });
  hdr("Base", col.b, 0.66, "right", INK); hdr("Stretch", col.st, 0.66, "right", BLUE_D); hdr("2025", col.y, 0.6); hdr("Base conversion (2025)  ·  why it moves", col.cv, XR - col.cv, "left");
  const sd = D.showup_decomposition_base;
  const rows = [
    ["Reach (impressions)", "act", REACH_PER_ID * B.totals.identified, REACH_PER_ID * S.totals.identified, REACH_2025, `≈${Math.round(REACH_PER_ID)} impressions per identified person`],
    ["Identified interest", "p", B.totals.identified, S.totals.identified, Y.I, "unique people, not clicks"],
    ["Registered", "p", B.totals.registrations, S.totals.registrations, Y.R, `${pct(B.totals.registrations / B.totals.identified)}  (${pct(Y.R / Y.I)})  ·  mix shifts to partners`],
    ["Confirmed", "p", B.totals.confirmed, S.totals.confirmed, Y.C, `${pct(B.totals.confirmed / B.totals.registrations)}  (${pct(Y.C / Y.R)})  ·  mix`],
    ["Attended (registered)", "p", B.totals.attended_registered, S.totals.attended_registered, Y.A, `${pct(B.totals.attended_registered / B.totals.confirmed)}  (${pct(Y.A / Y.C)})  ·  mix +${f1(sd.mix_pts)}, S4 +${f1(sd.s4_pts)} pts`],
    ["+ Walk-ins", "p", B.totals.walk_ins, S.totals.walk_ins, Y.walk, `${pct(M.walkin_ratio)} of attendees, as in 2025`],
    ["= Verified attendees", "tot", B.totals.attendees, S.totals.attendees, Y.total, `${inr(B.totals.cpa)} per attendee  (${inr(Y.spend / Y.total)})`],
  ];
  const fmt = (v) => (v >= 1e6 ? (v / 1e6).toFixed(2) + "M" : n0(v));
  let y = 2.25; const rh = 0.255, maxP = S.totals.identified;
  for (const [name, kind, b, st, y25, conv] of rows) {
    const tot = kind === "tot";
    T(s, name, { x: fx, y, w: col.bar - fx - 0.05, h: rh, fontSize: 10, bold: tot, valign: "middle" });
    if (kind === "act") {
      card(s, col.bar, y + 0.05, col.barW, rh - 0.1, "E9EDF0", "Reach bar");
      T(s, "activity, not people", { x: col.bar + 0.06, y: y + 0.05, w: col.barW, h: rh - 0.1, fontSize: 8, italic: true, color: MUTED, valign: "middle" });
    } else {
      card(s, col.bar, y + 0.045, Math.max(0.03, col.barW * st / maxP), rh - 0.09, BLUE_L, "Stretch bar");
      card(s, col.bar, y + 0.045, Math.max(0.03, col.barW * b / maxP), rh - 0.09, tot ? INK : BLUE, "Base bar");
    }
    const pre = kind === "act" ? "~" : "";
    T(s, pre + fmt(b), { x: col.b, y, w: 0.66, h: rh, fontSize: 10.5, bold: true, align: "right", valign: "middle" });
    T(s, pre + fmt(st), { x: col.st, y, w: 0.66, h: rh, fontSize: 10.5, bold: true, color: BLUE_D, align: "right", valign: "middle" });
    T(s, fmt(y25), { x: col.y, y, w: 0.6, h: rh, fontSize: 10, color: MUTED, align: "right", valign: "middle" });
    T(s, conv, { x: col.cv, y, w: XR - col.cv, h: rh, fontSize: 9, color: tot ? INK : INK2, bold: tot, valign: "middle" });
    if (tot) rule(s, fx, y, XR - fx);
    y += rh;
  }
  T(s, [{ text: "Acquisition cost, base: ", options: { bold: true, color: INK } },
    { text: `${inr(B.totals.spend / B.totals.identified)} per identified person · ${inr(B.totals.spend / B.totals.registrations)} per registration · ${inr(B.totals.cpa)} per attendee  (2025: ${inr(Y.spend / Y.I)} · ${inr(Y.spend / Y.R)} · ${inr(Y.spend / Y.total)}). No channel converts better than it did in 2025.` }],
    { x: fx, y: y + 0.06, w: XR - fx, h: 0.2, fontSize: 9, color: INK2 });

  // --- audiences (middle, bottom)
  const ax = fx, aw = 4.85;
  T(s, "Target audiences", { x: ax, y: 4.42, w: aw, h: 0.26, fontSize: 11.5, bold: true });
  const ch = B.channels, cap = B.capacity, per = M.research.karnataka_avg_enrolment_per_college;
  const pool = { s1: COLLEGES.b * per, s2: B.totals.registrations * 5, s3: Math.round(cap.ambassadors_needed_at_10_regs) * 300 + 8000 };
  pool.s5 = cap.addressable_students_point - pool.s1 - pool.s2 - pool.s3;
  const k = (v) => (v >= 1e5 ? "≈" + (v / 1e5).toFixed(1) + " lakh" : (v / 1000).toFixed(1) + "k");
  const c = (t, o = {}) => ({ text: t, options: { fontSize: 8.6, color: INK, valign: "middle", margin: [0.02, 0.04, 0.02, 0.04], border: [{ type: "none" }, { type: "none" }, { pt: 0.5, color: LINE }, { type: "none" }], ...o } });
  const h = (t, o = {}) => c(t, { bold: true, color: MUTED, fontSize: 8.3, border: [{ type: "none" }, { type: "none" }, { pt: 1, color: INK }, { type: "none" }], ...o });
  const came = (v) => pct(v.A0 / v.R0, 0);
  const aud = [
    ["P1", "Partner-college students", `${k(pool.s1)} (${COLLEGES.b} colleges)`, `${inr(BM.college_partners.cpa)} per attendee, the best; ${came(BM.college_partners)} came`, ch.college_partners.attended],
    ["P1", "Friends of registrants", `${k(pool.s2)} (5 each†)`, `${inr(BM.referrals.cpa)}, the cheapest; ${came(BM.referrals)} came`, ch.referrals.attended],
    ["P2", "Ambassador and club circles", `≈${Math.round(pool.s3 / 1000)}k†`, `${inr(BM.community.cpa)}–${inr(BM.ambassadors.cpa)}; ${came(BM.ambassadors)}–${came(BM.community)} came`, ch.ambassadors.attended + ch.community.attended],
    ["P3", "Rest of the city, via digital", k(pool.s5), `${inr(BM.paid_social.cpa)}–${inr(BM.creators.cpa)}; ${came(BM.paid_social)} came: retarget only`, ch.paid_social.attended + ch.creators.attended + ch.organic.attended],
    ["", "Walk-ins on the day", "—", `${pct(M.walkin_ratio)} of attendees`, B.totals.walk_ins],
  ];
  const at = [[h("Audience"), h("Reachable pool"), h("Why prioritise (2025)"), h("Attendees (base)", { align: "right" })]];
  for (const [p, name, pl, why, att] of aud) at.push([
    c([{ text: p ? p + "  " : "", options: { bold: true, color: p === "P3" ? MUTED : BLUE_D } }, { text: name, options: { bold: true } }]), c(pl), c(why, { color: INK2 }), c(n0(att), { align: "right", bold: true })]);
  at.push([c(`${n0(B.totals.identified)} identified = ${pct(cap.identified_share_of_addressable, 2)} of ${k(cap.addressable_students_point)} students: far from saturation  ·  † assumption`, { colspan: 4, italic: true, fontSize: 8.3, color: MUTED, border: [{ type: "none" }, { type: "none" }, { type: "none" }, { type: "none" }] })]);
  s.addTable(at, { x: ax, y: 4.68, w: aw, colW: [1.66, 0.96, 1.6, 0.63], rowH: [0.27, 0.33, 0.33, 0.33, 0.33, 0.29, 0.24], autoPage: false, objectName: "Audience table" });

  // --- ceiling staircase (right, bottom)
  const gx = ax + aw + 0.18, gw = XR - gx, gy = 4.42, gh = 6.88 - gy;
  card(s, gx, gy, gw, gh, PANEL, "Ceiling card");
  T(s, "Why this number, and why not more", { x: gx + 0.14, y: gy + 0.08, w: gw - 0.28, h: 0.22, fontSize: 10.5, bold: true });
  T(s, "Attendees at each budget  ·  ₹ = cost of each extra attendee", { x: gx + 0.14, y: gy + 0.3, w: gw - 0.28, h: 0.16, fontSize: 7.5, color: MUTED });
  const RD = (x) => Math.round(x), dlt = (a, b) => n0(RD(a) - RD(b));
  const bars = [
    { lab: "2025", sub: L(P.y2025.budget), v: P.y2025.attendees, fill: SOFT },
    { lab: "Our mix", sub: L(P.same_money_base_mix.budget), v: P.same_money_base_mix.attendees, fill: BLUE_L, note: `+${dlt(P.same_money_base_mix.attendees, P.y2025.attendees)}, same money` },
    { lab: "Base", sub: L(P.base.budget), v: P.base.attendees, fill: INK, note: `+${dlt(P.base.attendees, P.same_money_base_mix.attendees)} at ${inr(P.base.inr_per_extra_vs_same_money)}` },
    { lab: "Stretch", sub: L(P.stretch.budget), v: P.stretch.attendees, fill: BLUE, note: `+${dlt(P.stretch.attendees, P.base.attendees)} at ${inr(P.stretch.inr_per_extra_vs_base)}` },
    { lab: "+₹1L", sub: "not planned", v: P.beyond_stretch_plus_1L.attendees, fill: null, note: `+${dlt(P.beyond_stretch_plus_1L.attendees, P.stretch.attendees)} at ${inr(P.beyond_stretch_plus_1L.avg_inr_per_extra)}` },
  ];
  const base0 = gy + 1.7, topMax = gy + 0.78, sc = (base0 - topMax) / P.beyond_stretch_plus_1L.attendees;
  const slot = (gw - 0.28) / bars.length, bw = slot * 0.6;
  bars.forEach((b, i) => {
    const bx = gx + 0.14 + i * slot + (slot - bw) / 2, bh = b.v * sc, top = base0 - bh;
    if (b.fill) s.addShape(pres.shapes.RECTANGLE, { x: bx, y: top, w: bw, h: bh, fill: { color: b.fill }, line: { color: b.fill, width: 0 }, objectName: `Stair ${b.lab}` });
    else s.addShape(pres.shapes.RECTANGLE, { x: bx, y: top, w: bw, h: bh, fill: { color: "FFFFFF" }, line: { color: SOFT, width: 1, dashType: "dash" }, objectName: "Stair not planned" });
    T(s, (b.fill ? "" : "≈") + n0(b.v), { x: bx - 0.12, y: top - 0.17, w: bw + 0.24, h: 0.16, fontSize: 8.5, bold: true, align: "center", color: b.fill ? INK : MUTED });
    if (b.note) T(s, b.note, { x: bx - 0.16, y: top - 0.31, w: bw + 0.32, h: 0.14, fontSize: 6.8, align: "center", color: MUTED });
    T(s, [{ text: b.lab, options: { bold: true, color: b.fill ? INK2 : MUTED, breakLine: true } }, { text: b.sub, options: { color: MUTED } }], { x: bx - 0.15, y: base0 + 0.03, w: bw + 0.3, h: 0.28, fontSize: 7.3, align: "center" });
  });
  rule(s, gx + 0.14, base0, gw - 0.28, SOFT, 0.75);
  const bp = P.beyond_stretch_plus_1L;
  T(s, [{ text: "Ceiling: ", options: { bold: true, color: INK } },
    { text: `partners cap at ${COLLEGES.s} colleges (${MANAGERS} managers), ambassadors at ${AMBS}; ₹1L more would need referrals at ${bp.spend_multiple_vs_2025.referrals.toFixed(0)}× their 2025 scale. Stress-tested base: ${n0(LO)}–${n0(HI)}.` }],
    { x: gx + 0.14, y: base0 + 0.34, w: gw - 0.28, h: 6.86 - base0 - 0.34, fontSize: 7.6, color: INK2 });

  s.addNotes(`The goal metric is unique external people with an admitted, verified check-in; registrations are an input. Base ${n0(B.totals.attendees)} re-runs each 2025 channel's conversion rates and costs with diminishing returns on extra budget, plus one sourced assumption (reminders cut no-shows by 15%, half the published effect). Spent in our mix, 2025's own budget would have bought ${n0(P.same_money_base_mix.attendees)} attendees instead of ${n0(Y.total)}. The extra ₹1.08L in the base costs about ${inr(P.base.inr_per_extra_vs_same_money)} per extra attendee. The stretch adds a ₹90k tranche released at week -6 only to bets that pass their tests, plus squad passes, a stronger show-up engine and the one-step form once tested. Above the stretch, partners and ambassadors are at capacity and the next lakh would need referrals at ${bp.spend_multiple_vs_2025.referrals.toFixed(0)}× their 2025 scale, which no data supports, so ${n0(S.totals.attendees)} is the highest number I can defend.`);
}

// ============================== SLIDE 2 ==============================
{
  const s = pres.addSlide({ masterName: "CONTENT" });
  frame(s, 2, "Where will you place your bets?",
    "Double down on college partnerships and squad referrals, keep a show-up engine always on, and cut digital to a gated ₹75k test",
    `Extra attendees vs a re-run of the 2025 plan, bets added in a fixed order (cut → S1 → S2 → S3 → S5 → S4), each person counted once. Timeline: light = test, dark = scale, outline = if the test passes, ticks = gates; W0 = 6–7 Mar 2027. README §E–F.`);

  const C = [
    { x: X0, w: 2.38, h: "Bet  ·  decision  ·  score" },
    { x: 2.93, w: 3.12, h: "Concept and why it could work" },
    { x: 6.15, w: 1.1, h: "Extra attendees\nbase | stretch" },
    { x: 7.35, w: 2.05, h: "Budget  ·  team  ·  timeline" },
    { x: 9.52, w: 1.95, h: "How I'd test it  →  KPIs" },
    { x: 11.57, w: XR - 11.57, h: "Risks, dependencies" },
  ];
  C.forEach((c, i) => T(s, c.h, { x: c.x, y: i === 3 ? 1.6 : 1.74, w: c.w, h: i === 3 ? 0.22 : 0.34, fontSize: 8.5, bold: true, color: MUTED, valign: "bottom" }));
  // timeline scale for the Gantt column
  const gx = C[3].x, gw = C[3].w - 0.05, wk = (n) => gx + gw * (12 - n) / 12;
  [[12, "W−12"], [6, "W−6"], [3, "W−3"], [0, "W0"]].forEach(([n, t]) => T(s, t, { x: wk(n) - 0.3, y: 1.9, w: 0.6, h: 0.16, fontSize: 7, bold: n === 6 || n === 3, color: n === 6 || n === 3 ? INK2 : MUTED, align: n === 12 ? "left" : n === 0 ? "right" : "center", ...(n === 12 ? { x: wk(12) } : n === 0 ? { x: wk(0) - 0.6 } : {}) }));
  rule(s, X0, 2.1, CW, INK, 1);

  const came3 = (v) => pct(v.A0 / v.R0, 0);
  const bets = [
    { code: "S1", name: "College Partnerships", dec: "DOUBLE DOWN", tone: "green",
      what: `Campus Cup: MoUs with ${COLLEGES.b}–${COLLEGES.s} college fests, a QR link each; the college bringing the most verified attendees wins a stage slot. 2025's best channel: ${inr(BM.college_partners.cpa)} per attendee.`,
      inc: [inc(WB, "S1"), inc(WS, "S1")], budget: "₹1.30L | ₹1.75L", team: `${MANAGERS} managers`, gantt: [[12, 8, "t"], [8, 0, "r"]],
      test: "First 10 colleges vs matched non-partners", kpi: "regs per college, CPL",
      risk: "MoU delays; clashes with colleges' own fests" },
    { code: "S2", name: "Squad Pass Referrals", dec: "DOUBLE DOWN", tone: "green",
      what: `Register 4+ friends together for a priority lane and merch; the reward unlocks only when the squad checks in. Cheapest 2025 channel: ${inr(BM.referrals.cpa)} per attendee.`,
      inc: [inc(WB, "S2"), inc(WS, "S2")], budget: "₹55k | ₹75k", team: "1 owner", gantt: [[9, 6, "t"], [6, 0, "r"]],
      test: "A/B: squad offer vs plain share link", kpi: "Δk (extra regs per registrant), duplicates",
      risk: "Fake friends: dedupe by person; needs S1/S3 registrants" },
    { code: "S3", name: "Campus Captains & Clubs", dec: "SCALE GRADUALLY", tone: "blue",
      what: `~${AMBS} ambassadors and clubs paid per verified attendee, not per sign-up, on a live leaderboard. ${came3(BM.ambassadors)}–${came3(BM.community)} of their 2025 registrants came.`,
      inc: [inc(WB, "S3"), inc(WS, "S3")], budget: "₹1.10L | ₹1.30L", team: "1 coordinator", gantt: [[12, 8, "t"], [8, 0, "r"]],
      test: "Cohorts: pay per attendee vs per registration", kpi: "% active, regs per ambassador-week",
      risk: "Churn after week 3; overlaps S1 campuses" },
    { code: "S4", name: "Show-up Engine", dec: "ALWAYS ON", tone: "blue",
      what: `WhatsApp reminders, QR pass, 72-hour reconfirmation, waitlist backfill, metro route. ${n0(Y.C - Y.A)} confirmed people skipped 2025: its biggest leak.`,
      inc: [inc(WB, "S4"), inc(WS, "S4")], budget: "₹15k | ₹20k", team: "1 ops owner", gantt: [[8, 6, "t"], [6, 0, "r"]],
      test: "Random 10% no-reminder holdout", kpi: "pass opens, attendance, opt-outs",
      risk: "Message fatigue; WhatsApp template approval" },
    { code: "S5", name: "Pay-for-results Digital", dec: "TEST; CUT PROSPECTING", tone: "amber",
      what: `Stop broad prospecting; keep retargeting, pay creators per verified registration, one-step form. 2025 paid cost ${inr(BM.paid_social.cpa)}–${inr(BM.creators.cpa)} per attendee.`,
      inc: null, budget: "₹75k (was ₹1.68L)", team: "1 marketer", gantt: [[10, 8, "t"], [8, 0, "c"]],
      test: "5-creator pay-per-registration pilot; form A/B", kpi: "CPL, forecast cost per attendee",
      risk: "Small retargeting pool; inflated platform data" },
  ];
  let y = 2.17; const rh = 0.62, gap = 0.05;
  const gTop = y;
  bets.forEach((b, i) => {
    const [fill, txt, dot] = DEC[b.tone];
    card(s, X0, y, CW, rh, i % 2 ? "FFFFFF" : "F7F9FA", `Bet ${i + 1} row`);
    s.addShape(pres.shapes.RECTANGLE, { x: X0, y, w: 0.06, h: rh, fill: { color: dot }, line: { color: dot, width: 0 } });
    s.addShape(pres.shapes.OVAL, { x: X0 + 0.16, y: y + 0.09, w: 0.36, h: 0.36, fill: { color: dot }, line: { color: dot, width: 0 }, objectName: `Rank ${i + 1}` });
    T(s, String(i + 1), { x: X0 + 0.16, y: y + 0.09, w: 0.36, h: 0.36, fontSize: 14, bold: true, color: "FFFFFF", align: "center", valign: "middle" });
    T(s, [{ text: `${b.code} `, options: { color: MUTED } }, { text: b.name }], { x: X0 + 0.6, y: y + 0.05, w: 1.78, h: 0.36, fontSize: 10.5, bold: true, valign: "middle" });
    T(s, [{ text: b.dec, options: { bold: true, color: txt } }, { text: `   ${SC[b.code].score.toFixed(2)}`, options: { color: MUTED } }], { x: X0 + 0.6, y: y + 0.41, w: 1.78, h: 0.18, fontSize: 8.3 });
    T(s, b.what, { x: C[1].x, y: y + 0.04, w: C[1].w, h: rh - 0.08, fontSize: 8.8, color: INK2, valign: "middle" });
    if (b.inc) {
      T(s, [{ text: `+${n0(b.inc[0])}`, options: { fontSize: 16, bold: true, color: INK } }, { text: `  | +${n0(b.inc[1])}`, options: { fontSize: 10.5, bold: true, color: BLUE_D } }], { x: C[2].x, y: y + 0.06, w: C[2].w + 0.1, h: rh - 0.12, valign: "middle" });
    } else {
      const cut = inc(WB, "Stop"), cb = inc(WB, "S5"), cs = inc(WS, "S5");
      T(s, [{ text: `−${n0(Math.abs(cut))}`, options: { fontSize: 14, bold: true, color: DEC.red[1], breakLine: true } }, { text: `cut frees ₹93k`, options: { fontSize: 7.8, color: MUTED, breakLine: true } },
        { text: `form +${n0(cb)} | +${n0(cs)}`, options: { fontSize: 8.8, bold: true, color: INK2 } }], { x: C[2].x, y: y + 0.03, w: C[2].w + 0.1, h: rh - 0.06, valign: "middle" });
    }
    T(s, [{ text: b.budget, options: { bold: true, color: INK } }, { text: `  ·  ${b.team}` }], { x: gx, y: y + 0.08, w: C[3].w, h: 0.2, fontSize: 8.8, color: INK2 });
    // Gantt bar
    const by = y + 0.38, bh = 0.11;
    s.addShape(pres.shapes.RECTANGLE, { x: gx, y: by, w: gw, h: bh, fill: { color: "E9EDF0" }, line: { color: "E9EDF0", width: 0 }, objectName: `Timeline ${b.code} track` });
    for (const n of [6, 3]) s.addShape(pres.shapes.LINE, { x: wk(n), y: by - 0.06, w: 0, h: bh + 0.12, line: { color: INK2, width: 1 }, objectName: `Gate W-${n} ${b.code}` });
    for (const [from, to, kind] of b.gantt) {
      const x1 = wk(from), x2 = wk(to);
      if (kind === "t") s.addShape(pres.shapes.RECTANGLE, { x: x1, y: by, w: x2 - x1, h: bh, fill: { color: fill }, line: { color: dot, width: 0.75 }, objectName: `Timeline ${b.code} test` });
      else if (kind === "r") s.addShape(pres.shapes.RECTANGLE, { x: x1, y: by, w: x2 - x1, h: bh, fill: { color: dot }, line: { color: dot, width: 0 }, objectName: `Timeline ${b.code} run` });
      else s.addShape(pres.shapes.RECTANGLE, { x: x1, y: by, w: x2 - x1, h: bh, fill: { color: "FFFFFF" }, line: { color: dot, width: 1, dashType: "dash" }, objectName: `Timeline ${b.code} conditional` });
    }
    T(s, [{ text: b.test, options: { breakLine: true } }, { text: "→ " + b.kpi, options: { bold: true, color: INK } }], { x: C[4].x, y: y + 0.04, w: C[4].w, h: rh - 0.08, fontSize: 8.5, color: INK2, valign: "middle" });
    T(s, b.risk, { x: C[5].x, y: y + 0.05, w: C[5].w, h: rh - 0.1, fontSize: 8.5, color: INK2, valign: "middle" });
    y += rh + gap;
  });

  // ---- bottom band: framework | waterfall | trade-offs
  const by = y + 0.06, bh = 6.9 - by;
  const w1 = 3.55, w2 = 4.6, w3 = CW - w1 - w2 - 0.36;
  card(s, X0, by, w1, bh, PANEL, "Framework card");
  T(s, "How I ranked: weighted score (1–5)", { x: X0 + 0.14, y: by + 0.08, w: w1 - 0.28, h: 0.22, fontSize: 10, bold: true });
  const wt = [["Impact", M.scoring.weights.impact, INK], ["Efficiency", M.scoring.weights.efficiency, "3E4851"], ["Evidence", M.scoring.weights.evidence, "6B7680"], ["Speed", M.scoring.weights.speed, "98A3AD"], ["Risk", M.scoring.weights.risk, "C4CCD2"]];
  let wx = X0 + 0.14; const ww = w1 - 0.28;
  for (const [nm, v, colr] of wt) {
    s.addShape(pres.shapes.RECTANGLE, { x: wx, y: by + 0.36, w: ww * v, h: 0.34, fill: { color: colr }, line: { color: "FFFFFF", width: 1 } });
    T(s, [{ text: nm, options: { breakLine: true } }, { text: Math.round(v * 100) + "%" }], { x: wx, y: by + 0.36, w: ww * v, h: 0.34, fontSize: 7.3, bold: true, color: v >= 0.2 || nm === "Speed" ? "FFFFFF" : INK, align: "center", valign: "middle" });
    wx += ww * v;
  }
  T(s, "Efficiency = cost per extra attendee  ·  Evidence = strength of 2025 data", { x: X0 + 0.14, y: by + 0.74, w: w1 - 0.28, h: 0.15, fontSize: 7.3, color: MUTED });
  T(s, [{ text: "Decision rule: ", options: { bold: true, color: INK } }, { text: "≥ 3.9 double down · 3.0–3.9 scale or keep on · < 3.0 test", options: { breakLine: true } },
    { text: "Budget rule: ", options: { bold: true, color: INK } }, { text: `fund a bet until its next attendee costs > ₹${HURDLE}` }],
    { x: X0 + 0.14, y: by + 0.92, w: w1 - 0.28, h: 0.34, fontSize: 8, color: INK2 });

  const x2 = X0 + w1 + 0.18;
  card(s, x2, by, w2, bh, PANEL, "Waterfall card");
  T(s, `Adds up without double counting (base): ${n0(Y.total)} → ${n0(B.totals.attendees)}`, { x: x2 + 0.14, y: by + 0.08, w: w2 - 0.28, h: 0.22, fontSize: 10, bold: true });
  const steps = [["2025", Y.total, "base"], ["Cut", inc(WB, "Stop")], ["S1", inc(WB, "S1")], ["S2", inc(WB, "S2")], ["S3", inc(WB, "S3")], ["S5", inc(WB, "S5")], ["S4", inc(WB, "S4")], ["Total", B.totals.attendees, "base"]];
  const plotTop = by + 0.42, plotH = bh - 0.42 - 0.2, scw = plotH / 3600, slw = (w2 - 0.28) / steps.length, bwid = slw * 0.62;
  let run = 0;
  steps.forEach(([lab, v, kind], i) => {
    const xx = x2 + 0.14 + i * slw + (slw - bwid) / 2; let top, hgt, colr;
    if (kind === "base") { top = plotTop + plotH - v * scw; hgt = v * scw; colr = i === 0 ? SOFT : INK; run = v; }
    else { const a = run, b2 = run + v; top = plotTop + plotH - Math.max(a, b2) * scw; hgt = Math.max(0.015, Math.abs(v) * scw); colr = v < 0 ? DEC.red[2] : BLUE; run = b2; }
    s.addShape(pres.shapes.RECTANGLE, { x: xx, y: top, w: bwid, h: hgt, fill: { color: colr }, line: { color: colr, width: 0 } });
    T(s, kind === "base" ? n0(v) : (v > 0 ? "+" : v < 0 ? "−" : "") + n0(Math.abs(v)), { x: xx - 0.15, y: top - 0.16, w: bwid + 0.3, h: 0.15, fontSize: 7.5, bold: true, align: "center", color: v < 0 ? DEC.red[1] : INK });
    T(s, lab, { x: xx - 0.15, y: plotTop + plotH + 0.02, w: bwid + 0.3, h: 0.16, fontSize: 7.5, align: "center", color: MUTED });
  });

  const x3 = x2 + w2 + 0.18, pv = D.plan_vs_capped_best_mix, s4c = D.s4_inr_per_extra_attendee;
  card(s, x3, by, w3, bh, "FFF8E6", "Trade-offs card");
  T(s, "Deliberate trade-offs", { x: x3 + 0.14, y: by + 0.08, w: w3 - 0.28, h: 0.22, fontSize: 10, bold: true, color: DEC.amber[1] });
  T(s, bullets([
    `₹${pv.digital_kept_inr / 1000}k stays in digital, the one lever that moves in days if MoUs slip; cost ≈${r10(pv.base.best - pv.base.plan)} attendees (plan = ${pct(pv.base.share, 0)} of the best mix)`,
    `S4 ranks 4th but stays on: ${inr(s4c.base)} per extra attendee at base, ${inr(s4c.stretch)} at stretch, and it lifts every bet`,
    `Rejected: broad paid prospecting (${inr(BM.paid_social.cpa)} per attendee), celebrities and hoardings (no attribution, crowd risk), email show-up nudges (no 2025 effect)`,
  ]), { x: x3 + 0.14, y: by + 0.33, w: w3 - 0.24, h: bh - 0.38, fontSize: 8, color: INK, paraSpaceAfter: 2 });
  s.addNotes(`Ranking uses a weighted score: impact 35%, cost per incremental attendee 20%, strength of 2025 evidence 20%, speed 10%, execution risk 15%. Contributions are layered on a re-run of the 2025 plan in a fixed order, so overlapping bets are not double counted. The plan is ${pct(pv.base.share, 0)} (base) and ${pct(pv.stretch.share, 0)} (stretch) of the best mix within the same capacity; the gap is the ₹60k kept in digital as the only lever that can be turned up within days. Budget rule: each bet gets money until its next attendee costs more than ₹${HURDLE}, the cost of the next attendee at the stretch budget.`);
}

// ============================== SLIDE 3 ==============================
{
  const s = pres.addSlide({ masterName: "CONTENT" });
  frame(s, 3, "How will you know what's working?",
    `Every acquisition bet reads out by W−6, with ${pct(left("W-6"), 0)} of registrations still to come, against pre-set scale, change and stop thresholds`,
    `Pace = count so far ÷ the 2025 curve's share of the season. Hurdle ₹${HURDLE} = cost of the next attendee at the stretch budget. Power maths: README §G. † assumption, reset after the first window. No verdict below 50 identified or 30 registrations. Live app: claude.ai/artifact/5tuc6pSEK8L6d26HYuToqq`);

  const bd = [{ type: "none" }, { type: "none" }, { pt: 0.5, color: LINE }, { type: "none" }];
  const c = (t, o = {}) => ({ text: t, options: { fontSize: 8.5, color: INK2, valign: "middle", margin: [0.03, 0.06, 0.03, 0.06], border: bd, ...o } });
  const h = (t, colr = MUTED, fill) => c(t, { bold: true, color: colr, fontSize: 8.8, fill: fill ? { color: fill } : undefined, border: [{ type: "none" }, { type: "none" }, { pt: 1, color: INK }, { type: "none" }] });
  const rows = [[h("Bet"), h("Critical variable  ·  biggest risk"), h("Leading signal  ·  readout  ·  what it can detect"), h("SCALE if…  → do", DEC.green[1], DEC.green[0]), h("CHANGE if…  → do", DEC.amber[1], DEC.amber[0]), h("STOP if…  → do", DEC.red[1], DEC.red[0])]];
  const t4 = TT.S4, t5 = TT.S5, t2 = TT.S2;
  const R = [
    ["1", "College Partnerships", "Registrations per activated college · risk: MoU signed, campus never activates",
      "Pace per college at day 14, first 10 colleges vs matched non-partners · W−8",
      `≥120% of plan pace (25 per college) and CPL ≤ ₹${S1_SCALE_CPL} → sign 15 more by W−6`,
      `80–120% or CPL ₹${S1_SCALE_CPL}–${S1_STOP_CPL} → Campus Cup hook; club events`,
      `<80% after 21 days or CPL > ₹${S1_STOP_CPL} (= ₹${HURDLE} hurdle) → no new MoUs; money to S2/S3`],
    ["2", "Squad Pass", "Δk = extra regs per registrant · risk: fake friends",
      `Δk vs plain link, ≈${r10(t2["per_arm_at_W-6"])} per arm · W−6; ${pct(t2.power_at_plan, 0)} power at plan`,
      `Δk ≥ 0.10 (plan ${t2.plan_dk.toFixed(2)}) → +₹20k rewards; push squads at S1 colleges`,
      "0.06–0.10 → A/B the reward: priority lane vs merch",
      `< ${t2.significance_cutoff_dk.toFixed(2)} (not above zero) or duplicates > 5%† → stop rewards, keep the link`],
    ["3", "Campus Captains", "Output per ambassador · risk: churn after week 3",
      `Regs per ambassador-week vs plan pace (≈${AMB_PACE_W8.toFixed(1)} at W−8), % active · W−8`,
      "≥120% of pace and ≥70% active† → recruit 20 more by W−6",
      "80–120% or 40–70% active → re-tier rewards; pair with S1 colleges",
      "<80% for 2 weeks or <40% active → offboard bottom 30%; money to S2"],
    ["4", "Show-up Engine", "Confirmed → attended · risk: message fatigue",
      `Pass opens vs a 10% holdout (≈${r10(t4.holdout)}) · T−3. Detects ≥${f1(t4.mde_pts)} pts vs +${f1(t4.plan_effect_pts.base)} planned: true effect read post-event`,
      "Gap ≥ +7 pts† → day-before calls for digital registrants",
      "0 to +7 pts → change timing and copy; add the metro route",
      "Opt-outs > 5%† or gap < 0 → one essential message: stop on harm, not noise"],
    ["5", "Pay-for-results Digital", "Forecast cost per attendee · risk: inflated platform data",
      `CPL ÷ 2025 downstream rates, weekly after ₹20k. Form lift needs ${n0(Math.round(t5.per_arm_needed_for_plan_uplift / 10) * 10)} per arm (we get ≈${r10(t5.identified_per_arm_season)}): judge on cost`,
      `≤ ₹${HURDLE} hurdle → +₹10k a week up to the ₹75k cap`,
      `₹${HURDLE}–200 → swap creatives; pay creators only per verified registration`,
      "> ₹200 after ₹20k → pause; money to S2/S3"],
  ];
  const tone = ["green", "green", "blue", "blue", "amber"];
  R.forEach((r, i) => rows.push([
    c([{ text: r[0] + "  ", options: { bold: true, color: DEC[tone[i]][2] } }, { text: r[1], options: { bold: true, color: INK } }], { fontSize: 9.3 }),
    c(r[2]), c(r[3]),
    c(r[4], { fill: { color: "F2FAF3" }, color: DEC.green[1] }), c(r[5], { fill: { color: "FFF9E8" }, color: DEC.amber[1] }), c(r[6], { fill: { color: "FDF2F2" }, color: DEC.red[1] }),
  ]));
  s.addTable(rows, { x: X0, y: 1.72, w: CW, colW: [1.42, 1.98, 2.55, 2.16, 2.16, 2.163], rowH: [0.32, 0.56, 0.56, 0.56, 0.56, 0.56], autoPage: false, objectName: "Threshold table" });

  // ---- bottom left: decide-early timeline (share of registrations still to come, 2025 pace)
  const by = 5.0, bh = 6.9 - by, tw = 6.05;
  card(s, X0, by, tw, bh, PANEL, "Timeline card");
  T(s, "Decide early: registrations still to come (2025 pace)", { x: X0 + 0.14, y: by + 0.08, w: tw - 0.28, h: 0.22, fontSize: 10, bold: true });
  const cx = X0 + 0.16, cw = 2.75, cTop = by + 0.52, cBot = by + bh - 0.3, ch = cBot - cTop;
  const weeks = []; for (let k2 = 12; k2 >= 0; k2--) weeks.push(k2);
  const sl = cw / weeks.length, bw = sl * 0.68;
  const hi = { 8: "readouts", 6: "Gate 1", 3: "Gate 2" };
  weeks.forEach((k2, i) => {
    const v = left(`W-${k2}`), xx = cx + i * sl + (sl - bw) / 2, hh = Math.max(0.01, v * ch), strong = k2 in hi;
    s.addShape(pres.shapes.RECTANGLE, { x: xx, y: cBot - hh, w: bw, h: hh, fill: { color: strong ? (k2 === 8 ? BLUE_L : BLUE) : "C9D1D8" }, line: { color: "FFFFFF", width: 0 }, objectName: `Still to come W-${k2}` });
    if (strong) T(s, pct(v, 0), { x: xx - 0.12, y: cBot - hh - 0.16, w: bw + 0.24, h: 0.15, fontSize: 7.5, bold: true, align: "center", color: k2 === 8 ? BLUE_D : INK });
    if ([12, 8, 6, 3, 0].includes(k2)) T(s, k2 === 0 ? "W0" : `W−${k2}`, { x: xx - 0.14, y: cBot + 0.03, w: bw + 0.28, h: 0.14, fontSize: 6.8, align: "center", color: strong ? INK2 : MUTED, bold: strong });
  });
  rule(s, cx, cBot, cw, SOFT, 0.5);
  const gx3 = cx + cw + 0.18, gw3 = X0 + tw - 0.14 - gx3;
  T(s, [
    { text: `W−8  `, options: { bold: true, color: BLUE_D } }, { text: `Readouts: S1, S3, S5 (${pct(left("W-8"), 0)} still to come)`, options: { breakLine: true } },
    { text: `W−6  Gate 1  `, options: { bold: true, color: INK } }, { text: "₹90k only to bets in SCALE; last week to add colleges or ambassadors", options: { breakLine: true } },
    { text: `W−3  Gate 2  `, options: { bold: true, color: INK } }, { text: `forecast < ${n0(0.9 * B.totals.attendees)} (90% of base) → fast levers only: squad push, call-downs, retargeting`, options: { breakLine: true } },
    { text: `T−3  Gate 3  `, options: { bold: true, color: INK } }, { text: "reconfirmation < 80%† → call-downs, release the waitlist, open walk-up" },
  ], { x: gx3, y: by + 0.36, w: gw3, h: bh - 0.42, fontSize: 8, color: INK2, paraSpaceAfter: 4, valign: "top" });

  // ---- bottom right: how the Growth Center runs the loop + live screenshot
  const fx = X0 + tw + 0.2, imgW = 2.72, fw = XR - fx - imgW - 0.16;
  T(s, "Growth Center: AI does the legwork, you make the call", { x: fx, y: by, w: XR - fx, h: 0.24, fontSize: 10.5, bold: true });
  const steps = [
    ["Measure", "funnel, CPL, CPA and forecast vs each campaign's target and budget, any date"],
    ["Alert", "the copilot raises breaches unasked (cost per identified ≥ 1.4× average → STOP)"],
    ["Diagnose", "the AI analyst answers from live data via tools, marking evidence vs assumption"],
    ["Act", "it drafts the task (owner, due date, link to the alert); nothing saves until you confirm"],
  ];
  T(s, steps.flatMap(([t, d], i) => [{ text: `${i + 1}  ${t}: `, options: { bold: true, color: i === 3 ? DEC.green[1] : INK } }, { text: d, options: { breakLine: i < 3 } }]),
    { x: fx, y: by + 0.3, w: fw, h: bh - 0.3, fontSize: 8.4, color: INK2, paraSpaceAfter: 4 });
  const img = path.join(__dirname, "gc_copilot_thumb.png");
  const ix = XR - imgW;
  if (fs.existsSync(img)) {
    const dim = JSON.parse(fs.readFileSync(path.join(__dirname, "gc_copilot_thumb.json"), "utf8"));
    const iw = imgW, ih = iw * dim.h / dim.w;
    s.addImage({ path: img, x: ix, y: by + 0.34, w: iw, h: ih, altText: "Screenshot of the Growth Center copilot notification on the Campaigns page: Creator Partners, expensive interest, cost per identified person 119 rupees vs 75 average, with Open copilot and Ask AI why buttons", objectName: "Copilot screenshot" });
    T(s, "Live alert in the Growth Center, raised unasked", { x: ix, y: by + 0.4 + ih, w: imgW, h: 0.2, fontSize: 7.5, italic: true, color: MUTED });
  }
  s.addNotes(`Each bet has one leading indicator with a readout date before the money moves, and scale, change and stop thresholds anchored on the plan: scale at 120% of plan pace, stop below 80% or when the cost of the next attendee passes the ₹${HURDLE} hurdle. Tests are sized for what they can actually detect: the squad A/B has about ${pct(t2.power_at_plan, 0)} power at the planned effect by W-6; the show-up holdout can only see effects of ${t4.mde_pts.toFixed(1)} points, so in-season it only stops on harm and the attendance effect is read after the event; the one-step form lift would need ${n0(t5.per_arm_needed_for_plan_uplift)} people per arm, so digital is judged on cost. Because ${pct(left("W-6"), 0)} of registrations are still to come at W-6 on 2025's pace, decisions taken there still move most of the outcome. The Growth Center applies generic versions of these rules on live data, the copilot raises breaches without being asked, the AI analyst investigates with tools, and any action becomes a task only after the user confirms it.`);
}

(async () => {
  const out = path.join(__dirname, "RISA_Growth_Strategy.pptx");
  await pres.writeFile({ fileName: out });
  await applyTheme(out, THEME);
  // Drop the folder entries pptxgenjs writes into the zip: some cloud viewers refuse files that contain them.
  const JSZip = require("jszip");
  const src = await JSZip.loadAsync(fs.readFileSync(out)), clean = new JSZip();
  for (const [name, f] of Object.entries(src.files)) if (!f.dir) clean.file(name, await f.async("nodebuffer"), { createFolders: false });
  fs.writeFileSync(out, await clean.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }));
  console.log("wrote", out);
})();

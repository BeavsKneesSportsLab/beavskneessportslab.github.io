/* Portal GM — phase 5: the year rolls over. Players age a class and develop, seniors graduate, stars declare
   for the NFL, contracts reset to the new market value, every team signs a generated freshman class modeled on
   its real 2027 class, and the next portal opens with entrants chosen by who's stuck on the depth chart.
   Real players stay real as they age; only the new freshman classes (2028 on) are generated. */
"use strict";

const POS_TOP = { QB: 2500, WR: 900, EDGE: 900, CB: 650, DL: 650, RB: 450, S: 400, LB: 400, OL: 500, TE: 350, K: 60, P: 40, LS: 20 }; // $K
const LEVEL_PRICE = { 1: 1, 2: 0.65, 3: 0.4, 4: 0.35, 5: 0.25 };
const GROWTH = { FR: 6, SO: 4, JR: 2, SR: 1, "5th": 0.5 };         // OVR gained after the season a player just finished
const LOYALTY = 0.85;                                              // returning players re-sign at 85% of their new market value

// market price ($K) for a rating, the builder's formula with the value index recovered from OVR
function marketCurve(pos, r) { const m = Math.pow(clamp((r - 40) / 59, 0, 1), 1.25), top = POS_TOP[pos] || 300; return 5 + (top - 5) * Math.pow(m, 3.5); }
// new market price: the builder's formula at the new rating, times the player's own premium over it (capped 0.5x-2x)
function repriced(p, r, lv) {
  const prem = clamp(p.a / (marketCurve(p.pos, p.r) * (LEVEL_PRICE[p.lv] || 0.25)), 0.5, 2);
  return Math.max(5, Math.round(marketCurve(p.pos, r) * (LEVEL_PRICE[lv] || 0.25) * prem));
}
const portalDate = (yr) => new Date(Date.UTC(2027, 0, 4 + 364 * (yr - 2027)));   // always a Monday

/* ---------- development ---------- */
// Recruits are rated on a different scale (recruiting rank) than established players (production), so a recruit is first
// placed on the established-player distribution of his level by percentile, then starts ENTRY_GAP below it and grows
// FR +6, SO +4, JR +2, SR +1 (less near 99). Entering 6 below and growing ~6-7 keeps league talent stationary.
const ENTRY_GAP = 6;
let DEV = null;
const lvKey = (lv) => lv === 1 ? 1 : lv === 2 ? 2 : 3;
function devTables() {
  if (DEV) return DEV;
  const S = DATA.schema, ix = (k) => S.indexOf(k);
  DEV = { 1: { HS: [], ALL: [] }, 2: { HS: [], ALL: [] }, 3: { HS: [], ALL: [] } };
  for (const row of DATA.players) {
    const s = row[ix("s")], k = lvKey(row[ix("lv")]), r = row[ix("r")];
    if (s === 2 && row[ix("c")] === "HS") DEV[k].HS.push(r);
    else if (s === 0 && ["FR", "SO", "JR", "SR"].includes(row[ix("c")])) DEV[k].ALL.push(r);
  }
  if (!DEV[3].HS.length) DEV[3].HS = DEV[2].HS;
  for (const k in DEV) { DEV[k].HS.sort((a, b) => a - b); DEV[k].ALL.sort((a, b) => a - b); }
  return DEV;
}
function quantileOf(arr, r) { let lo = 0, hi = arr.length; while (lo < hi) { const m = (lo + hi) >> 1; if (arr[m] < r) lo = m + 1; else hi = m; } let e = lo; while (e < arr.length && arr[e] === r) e++; return (lo + e) / 2 / arr.length; }
const atQuantile = (arr, q) => arr[clamp(Math.floor(q * arr.length), 0, arr.length - 1)];
// a recruiting-scale rating placed on the established-player scale, before the entry gap
function recruitOnScale(r, lv) { const T = devTables()[lvKey(lv)]; return atQuantile(T.ALL, quantileOf(T.HS, r)); }
function growthOf(done, r) { return (GROWTH[done] != null ? GROWTH[done] : 2) * clamp((99 - r) / 25, 0.2, 1.2); }
function developed(p, done, bonus) {
  const g = growthOf(done, p.r);
  return p.r + (bonus ? g * 1.5 + 0.5 : g) + gauss() * 2;
}

/* ---------- generated players ---------- */
// G.gen holds every generated player as a compact record; they live in P after the real ones.
const GEN_KEYS = ["id", "n", "pos", "t", "r", "lv", "y", "a", "st", "h"];
function genPlayer(i, rec) {
  const o = {}; GEN_KEYS.forEach((k, j) => o[k] = rec[j]);
  return { i, id: o.id, n: o.n, h: o.h || "", pos: o.pos, g: o.pos === "EDGE" ? "DL" : o.pos, lv: o.lv, c: "HS", y: o.y, r: o.r, a: o.a, st: o.st, ep: 0, e: 0,
    home: o.t, oname: TEAMS[o.t].n, s0: 2, t: o.t, from: -1, status: "R", sal: o.a, ed: 0, dd: 0, ent: 0, jd: 0, offers: {}, intr: {}, vis: {}, calls: {}, gen: 1 };
}
let NAMES = null;
function namePools() {
  if (NAMES) return NAMES;
  const first = [], last = [];
  for (const row of DATA.players) { const n = row[DATA.schema.indexOf("n")].split(" ").filter((x) => !/^(jr\.?|sr\.?|ii|iii|iv|v)$/i.test(x)); if (n.length >= 2) { first.push(n[0]); last.push(n.slice(1).join(" ")); } }
  return (NAMES = { first, last });
}
function freshmanClass(t, n, yr) {
  // mirror the team's real 2027 high-school class: same positions, talent level and recruiting map, new names
  let tmpl = DATA.players.filter((row) => row[DATA.schema.indexOf("s")] === 2 && row[DATA.schema.indexOf("t")] === t);
  if (tmpl.length < 6) {   // thin real class: borrow from the team with the closest roster talent
    const near = TEAMS.map((_, i) => i).filter((i) => i !== t).sort((a, b) => Math.abs(G.ovr0[a] - G.ovr0[t]) - Math.abs(G.ovr0[b] - G.ovr0[t]))[0];
    tmpl = tmpl.concat(DATA.players.filter((row) => row[DATA.schema.indexOf("s")] === 2 && row[DATA.schema.indexOf("t")] === near));
  }
  const S = DATA.schema, col = (row, k) => row[S.indexOf(k)], names = namePools(), out = [];
  tmpl = tmpl.slice().sort((a, b) => col(b, "r") - col(a, "r"));
  for (let k = 0; k < n; k++) {
    const src = tmpl[k % tmpl.length], pos = col(src, "g"), lv = TEAMS[t].lv;
    const r = clamp(Math.round(recruitOnScale(col(src, "r"), lv) - ENTRY_GAP + gauss() * 3), 45, 92);
    const a = Math.max(5, Math.round(marketCurve(pos, r) * (LEVEL_PRICE[lv] || 0.25)));
    const nm = names.first[Math.floor(rng() * names.first.length)] + " " + names.last[Math.floor(rng() * names.last.length)];
    out.push([`g${yr}-${t}-${k}`, nm, pos, t, r, TEAMS[t].lv, 4, a, col(src, "st") || 0, col(src, "h") || ""]);
  }
  return out;
}

/* ---------- the rollover ---------- */
function rollover(goalId) {
  const c = career(), mine = G.team, yr = G.year + 1, rep = { grads: [], nfl: [], risers: [], fallers: [], fresh: [], pay0: payroll(mine) };
  const rebuild = G.goal === "rebuild";
  rosterIdx = null; invalidate();
  G.grad = {}; G.nflN = {};
  for (const p of P) {
    // last year's markers: previous NFL class and previous signees stop counting
    if (p.s0 === 4) p.s0 = 5;
    p.offers = {}; p.intr = {}; p.vis = {}; p.calls = {}; p.ret = 0; p.talk = 0; p.ed = 0; p.dd = 0; p.ent = 0; p.jd = 0; p.from = -1;
    if (p.status !== "R" && p.status !== "F") continue;                 // unsigned, cut, graduated, NFL: out of college football
    const done = cls27(p);                                               // the class he just played
    p.y -= 1;
    if (p.y <= 0) {                                                      // out of eligibility
      if (p.status === "R") { G.grad[p.t] = (G.grad[p.t] || 0) + 1; if (p.t === mine) rep.grads.push(p); setTeam(p, -1); }
      p.status = "G"; p.s0 = 6; continue;
    }
    if (p.status === "R" && (done === "JR" || done === "SR" || done === "5th")) {      // early NFL entry
      const q = p.r >= 93 ? 0.85 : p.r >= 90 ? 0.6 : p.r >= 87 ? 0.35 : p.r >= 84 ? 0.12 : 0;
      if (q && (TEAMS[p.t].lv === 1 || p.r >= 88) && rng() < q) {
        G.nflN[p.t] = (G.nflN[p.t] || 0) + 1; if (p.t === mine) rep.nfl.push(p);
        p.home = p.t; setTeam(p, -1); p.status = "X"; p.s0 = 4; continue;
      }
    }
    // development: young players grow most, with diminishing room near the top
    const r = clamp(Math.round(developed(p, done, rebuild && p.t === mine)), 40, 99);
    const lv = p.status === "R" ? TEAMS[p.t].lv : p.lv;
    p.a = repriced(p, r, lv); p.lv = lv;
    if (p.t === mine) (r - p.r >= 0 ? rep.risers : rep.fallers).push([p, r - p.r]);
    p.r = r; p.c = done;                                                 // cls27() now shows next year's class
    if (p.status === "R") { p.sal = Math.round(p.a * LOYALTY); p.home = p.t; p.oname = TEAMS[p.t].n; p.s0 = 0; }
    else p.s0 = -1;
  }
  rosterIdx = null; invalidate();
  // generated freshman classes
  G.gen = G.gen || [];
  TEAMS.forEach((_, t) => {
    const now = rosters()[t].length;
    const n = clamp(100 - now, 12, 32);       // sign enough freshmen to get back to ~100 before the portal
    const recs = freshmanClass(t, n, yr), g = groups(t);
    // real classes rarely include specialists: sign one wherever the K, P or LS spot has no backup behind it
    for (const k of ["K", "P", "LS"]) if (g[k].filter((p) => p.y > 0).length < 2) {
      const T = devTables()[lvKey(TEAMS[t].lv)].ALL, r = clamp(Math.round(atQuantile(T, 0.25 + rng() * 0.5) - ENTRY_GAP + gauss() * 3), 45, 85), names = namePools();
      recs.push([`g${yr}-${t}-${k}`, names.first[Math.floor(rng() * names.first.length)] + " " + names.last[Math.floor(rng() * names.last.length)], k, t, r, TEAMS[t].lv, 4,
        Math.max(5, Math.round(marketCurve(k, r) * (LEVEL_PRICE[TEAMS[t].lv] || 0.25))), 2, ""]);
    }
    for (const rec of recs) { G.gen.push(rec); const p = genPlayer(P.length, rec); P.push(p); if (t === mine) rep.fresh.push(p); }
  });
  rosterIdx = null; invalidate();
  // budgets: AI teams cover returning raises; yours = base x goal x boosters, never below what your returning players cost
  const goal = GOALS.find((g) => g.id === goalId), boost = c.nextBoost || 0;
  G.budgets = {};
  TEAMS.forEach((_, t) => { if (t !== mine) G.budgets[t] = Math.max(TEAMS[t].b, Math.round(payroll(t) * 1.06)); });
  const want = Math.round(G.baseBudget * goal.mult * (1 + boost)), floor = Math.round(payroll(mine) + 0.05 * G.baseBudget);
  G.budgets[mine] = Math.max(want, floor);
  rep.budgetWant = want; rep.budgetFloor = floor; rep.pay1 = payroll(mine); rep.boost = boost;
  // the next portal: who enters
  const yrsIn = TEAMS.map((_, t) => groups(t));
  let entrants = 0;
  for (const p of P) {
    if (p.status !== "R" && p.status !== "F") continue;
    let q;
    if (p.status === "F") q = p.r >= 70 ? 0.12 : 0.03;                  // FCS and unattached players moving up
    else {
      const t = p.t, k = p.g, rk = yrsIn[t][k].indexOf(p) + 1, n = DATA.starters[k];
      q = rk <= n ? 0.025 : rk <= DEPTH[k] ? 0.10 : 0.2;
      if (TEAMS[t].lv !== 1 && p.r >= teamOvr(t) + 4) q += 0.15;         // G5 standouts chase a bigger stage
      if (p.c === "FR") q += 0.03;
      if (p.gen && p.c === "HS") q = 0;                                  // brand-new freshmen don't transfer before playing
      if (t === mine && c.history.length && !c.history[c.history.length - 1].hit) q += 0.03;
      if (t === mine && c.fans < 40) q += 0.02;
    }
    p.ep = Math.round(q * 1000);
    if (rng() < q) { entrants++; p.ent = rng() < 0.45 ? 1 : 2 + Math.floor((WINDOW_DAYS - 1) * Math.pow(rng(), 1.7)); }
  }
  // the new year
  c.year += 1; G.year = yr; G.goal = goalId; G.boostUsed = boost; c.nextBoost = 0;
  G.day = 1; G.ap = AP_PER_DAY; G.done = false; G.phase = "portal"; G.dead = 0; G.pgrade = null; G.verdict = null; if (G.season) G.slate = slateOf(G.season.games); G.season = null; G.odds0 = null; G.news = []; G.tac = {}; G.chem = 0; G.tamp = {}; G.tampN = 0; G.tampCaught = 0;
  G.rep = { grads: rep.grads.length, nfl: rep.nfl.map((p) => p.i), fresh: rep.fresh.map((p) => p.i), risers: rep.risers.sort((a, b) => b[1] - a[1]).slice(0, 6).map(([p, d]) => [p.i, d]),
    fallers: rep.fallers.sort((a, b) => a[1] - b[1]).slice(0, 3).map(([p, d]) => [p.i, d]), pay0: rep.pay0, pay1: rep.pay1, want: rep.budgetWant, floor: rep.budgetFloor, boost, entrants };
  // day-1 entrants are in before the window opens; Jan rosters are measured after they leave, as in year one
  for (const p of P) if (p.ent === 1) { p.ent = 0; if (p.status === "R") { p.from = p.t; setTeam(p, -1); p.sal = 0; } p.status = "P"; p.ed = 1; p.dd = decideWeek(p, 1); }
  cache.pool = null; rosterIdx = null; invalidate();
  G.ovr0 = {}; TEAMS.forEach((_, i) => { G.ovr0[i] = teamOvr(i); });
  rkCache.key = null;
  news(1, `The ${yr} transfer portal opens with ${pool().length.toLocaleString()} players already in.`, false);
  const out = pool().filter((p) => p.from === mine).sort((a, b) => b.r - a.r);
  if (out.length) news(1, `${out.length} of your players are in the portal: ${out.slice(0, 4).map((p) => `${p.n} (${p.pos}, ${p.r})`).join(", ")}${out.length > 4 ? "…" : ""}`, true);
  processEntries(1); aiDay(1);
  UI.tab = "dash"; save(); renderAll(); showOffseasonReport();
}

/* ---------- picking next year's goal ---------- */
function openNextYear() {
  const c = career(), last = c.history[c.history.length - 1], yr = G.year + 1, boost = c.nextBoost || 0;
  UI.nextGoal = UI.nextGoal || (last && last.goal !== "rebuild" ? last.goal : "eight");
  const box = $("#mbox"); box.innerHTML = "";
  const draw = () => {
    box.innerHTML = "";
    box.append(h("div", null, h("button", { class: "x", onclick: closeModal }, "×"),
      h("h2", { style: { margin: "0 0 4px" } }, `Year ${c.year + 1} of ${MAX_YEARS}: the ${yr} season`),
      h("p", { class: "muted", style: { marginTop: 0 } }, `Job security ${c.job} · fans ${c.fans} · boosters ${boost ? (boost > 0 ? "+" : "−") + Math.round(Math.abs(boost) * 100) + "%" : "unchanged"} next year. Pick this year's goal; it sets your budget and what's on the line.`),
      h("div", { class: "goals pick" }, GOALS.map((gg) => {
        const off = gg.id === "rebuild" && last && last.goal === "rebuild";
        return h("div", { class: "goal" + (gg.id === UI.nextGoal ? " on" : "") + (off ? " off" : ""), onclick: () => { if (!off) { UI.nextGoal = gg.id; draw(); } } },
          h("b", null, gg.name), h("div", { class: "muted", style: { fontSize: "12px" } }, off ? "Not two rebuilds in a row." : gg.desc),
          h("div", { style: { fontSize: "12px", marginTop: "4px" } }, "Budget ≈ ", h("b", null, money(Math.round(G.baseBudget * gg.mult * (1 + boost))))));
      })),
      h("p", { class: "muted", style: { fontSize: "12px" } }, "Your budget never drops below what your returning players cost after raises, plus 5%."),
      h("button", { class: "btn pri big", onclick: () => { closeModal(); window.__skip = true; rollover(UI.nextGoal); window.__skip = false; save(); renderAll(); showOffseasonReport(); } }, `Open the ${yr} portal →`)));
  };
  draw();
  $("#modal").classList.remove("hidden");
}

/* ---------- the new year's welcome report ---------- */
function showYearReport() {
  const t = G.team, R = G.rep, c = career(), pi = (i) => P[i];
  const out = pool().filter((p) => p.from === t).sort((a, b) => b.r - a.r);
  const fresh = R.fresh.map(pi).sort((a, b) => b.r - a.r), nfl = R.nfl.map(pi);
  const list = (xs, f) => xs.length ? xs.map(f).join(", ") : "Nobody.";
  const box = $("#mbox"); box.innerHTML = "";
  box.append(h("div", null, h("button", { class: "x", onclick: closeModal }, "×"),
    h("div", { class: "row" }, logo(t, "lg"), h("h2", { style: { margin: 0 } }, `Year ${c.year} of ${MAX_YEARS}: the ${G.year} offseason`)),
    h("p", null, `It's ${dateOf(1)}, ${G.year}. Team OVR is `, h("b", null, teamOvr(t)), ` after a year of development and departures. Budget `, h("b", null, money(budgetOf(t))),
      R.boost ? ` (boosters ${R.boost > 0 ? "+" : "−"}${Math.round(Math.abs(R.boost) * 100)}%)` : "", `, committed ${money(payroll(t))}, room `, h("b", null, money(room(t))), "."),
    R.floor > R.want ? h("p", { class: "muted", style: { fontSize: "12px" } }, `Raises pushed your returning payroll to ${money(R.pay1)}, so boosters covered it: your budget is that plus 5% instead of the ${money(R.want)} your goal alone would give.`) : null,
    h("h3", null, "Development"),
    h("p", null, list(R.risers.map(([i, d]) => [pi(i), d]), ([p, d]) => `${p.n} (${p.pos}) ${p.r - d}→${p.r}`), R.fallers.length && R.fallers[0][1] < 0 ? h("span", { class: "muted" }, ` · Slipped: ${R.fallers.filter(([, d]) => d < 0).map(([i, d]) => `${pi(i).n} ${d}`).join(", ")}`) : null),
    h("p", { class: "muted", style: { fontSize: "12px" } }, `Every returning player re-signed at ${Math.round(LOYALTY * 100)}% of his new market value: payroll went from ${money(R.pay0)} before the year turned to ${money(R.pay1)}.`),
    h("h3", null, `Leaving: ${R.grads} graduated, ${nfl.length} to the NFL, ${out.length} in the portal so far`),
    nfl.length ? h("p", null, "NFL draft: ", list(nfl, (p) => `${p.n} (${p.pos} ${p.r})`)) : null,
    out.length ? h("p", null, "In the portal: ", list(out.slice(0, 8), (p) => `${p.n} (${p.pos} ${p.r})`), out.length > 8 ? "…" : "", h("span", { class: "muted" }, " Recruit them back if you want them.")) : null,
    h("h3", null, `Arriving: ${fresh.length} freshmen`),
    h("p", { class: "muted" }, list(fresh.slice(0, 8), (p) => `${p.n} (${p.pos} ${p.r})`) + (fresh.length > 8 ? "…" : ""), " ", h("i", null, "(generated, modeled on your real 2027 class)")),
    h("p", null, `${R.entrants.toLocaleString()} players across college football will hit the portal this window. More of yours may join them: check the At risk panel.`),
    h("button", { class: "btn pri", onclick: () => { closeModal(); UI.tab = "dash"; renderAll(); } }, "To the dashboard →")));
  $("#modal").classList.remove("hidden");
}

boot().catch((e) => { console.error(e); $("#app").innerHTML = `<div class="loading">Couldn't load the game data: ${e.message}</div>`; });

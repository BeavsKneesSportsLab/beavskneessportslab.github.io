/* Portal GM — college football offseason game (phase 1: setup + the portal window).
   All state lives in this browser (localStorage). Data: game-data.json, built by
   ~/cfb_moneyball/game_build.py from real rosters and the real 2027 portal. */
"use strict";

const SAVE_KEY = "portalgm.save.v1";
// G.day counts weeks: 1-5
const TURN_DAYS = 7;
const AP_PER_DAY = 40;           // actions per week
const WINDOW_DAYS = 3;           // weeks 1-3, Jan 4 - Jan 18: new entrants allowed
const FIRST_COMMIT = 3;          // nobody commits anywhere before week 3
const LAST_DAY = 5;              // week 5, Feb 1: signing deadline for anyone still in the portal
const ROSTER_MAX = 105;
const COST = { offer: 1, call: 1, visit: 4 };
const GROUPS = ["QB", "RB", "WR", "TE", "OL", "DL", "LB", "CB", "S", "K", "P", "LS"];
const POSITIONS = ["QB", "RB", "WR", "TE", "OL", "DL", "EDGE", "LB", "CB", "S", "K", "P", "LS"];
const GROUP_NAME = { QB: "Quarterback", RB: "Running back", WR: "Wide receiver", TE: "Tight end", OL: "Offensive line",
  DL: "Defensive line", EDGE: "Edge rusher", LB: "Linebacker", CB: "Cornerback", S: "Safety", K: "Kicker", P: "Punter", LS: "Long snapper" };
const WEIGHT = { QB: 3, RB: 1, WR: 1, TE: 0.9, OL: 1, DL: 1.1, LB: 0.9, CB: 1.1, S: 0.9, K: 0.4, P: 0.25, LS: 0.1 };
// Depth you actually need: starters plus a few backups. Anyone past this is a reserve and doesn't count.
const DEPTH = { QB: 2, RB: 3, WR: 5, TE: 3, OL: 7, DL: 6, LB: 4, CB: 4, S: 3, K: 1, P: 1, LS: 1 };
const viableFloor = (t) => Math.round(teamOvr(t) - 18);   // below this, a backup is a walk-on, not real depth
function depthCount(t, k) { const f = k === "K" || k === "P" || k === "LS" ? 0 : viableFloor(t); return groups(t)[k].slice(0, DEPTH[k]).filter((p) => p.r >= f).length; }
const GOALS = [
  { id: "natty", name: "Championship or bust", mult: 1.35, desc: "Boosters add 35%. Win it all: job +35. Anything less: job −25, angry fans, and a 25% chance you're fired." },
  { id: "playoff", name: "Make the playoff", mult: 1.15, desc: "Boosters add 15%. Make the 12-team field: job +20. Miss it: job −15 and a 10% firing chance." },
  { id: "eight", name: "Win 8 games", mult: 1.00, desc: "Standard budget. Hit it: job +12. Miss: job −10 and a 5% firing chance." },
  { id: "winning", name: "Above .500", mult: 0.90, desc: "Boosters hold back 10%. Missing a low bar hurts: job −15 and a 10% firing chance." },
  { id: "rebuild", name: "Rebuild and develop", mult: 0.80, desc: "Budget −20% now, +10% next year. Fans grumble (−8) even if it works. Win fewer than 3: job −12, 8% firing chance." },
];
const ROLES = { S: "Starter", R: "Rotation", D: "Depth" };

/* ---------- utilities ---------- */
const $ = (s) => document.querySelector(s);
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  if (attrs) for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "style" && typeof v === "object") Object.assign(el.style, v);
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "html") el.innerHTML = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const k of kids.flat(9)) if (k != null && k !== false) el.append(k.nodeType ? k : document.createTextNode(String(k)));
  return el;
}
function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function hash01(s) { let x = 2166136261; for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619); } return (x >>> 0) / 4294967296; }
const money = (k) => k >= 1000 ? "$" + (k / 1000).toFixed(k >= 10000 ? 1 : 2) + "M" : "$" + Math.round(k) + "K";
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const ovrClass = (r) => r >= 90 ? "o90" : r >= 80 ? "o80" : r >= 70 ? "o70" : r >= 60 ? "o60" : "o0";
const ovrEl = (r) => h("span", { class: "ovr " + ovrClass(r) }, r);
const logoUrl = (t) => `https://a.espncdn.com/i/teamlogos/ncaa/500/${t.id}.png`;
function logo(ti, cls) {
  if (ti < 0 || ti == null) return h("span", { class: "logo" });
  const img = h("img", { class: "logo " + (cls || ""), src: logoUrl(TEAMS[ti]), alt: "", loading: "lazy" });
  img.onerror = () => { img.style.visibility = "hidden"; };
  return img;
}
function dateOf(day) {
  if (day >= 1000) return day >= 1000 + 99 ? "Preseason" : `Week ${day - 1000}`;
  const d = new Date(Date.UTC(2027, 0, 4 + (day - 1) * TURN_DAYS + 364 * (((G && G.year) || 2027) - 2027)));
  return d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
}
function toast(msg) { const t = $("#toast"); t.textContent = msg; t.classList.remove("hidden"); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.add("hidden"), 2600); }

/* ---------- data + state ---------- */
let DATA, SCHED, TEAMS, P, G, rng;
let UI = { tab: "dash", board: { pos: "", min: 0, q: "", status: "avail", sort: "r", dir: -1, page: 0, src: "" }, setupTeam: null, setupGoal: "playoff", setupBudget: null, teamQ: "", teamConf: "" };
const cache = { groups: new Map(), ovr: new Map(), pool: null };

async function boot() {
  [DATA, SCHED] = await Promise.all(["game-data.json", "sched-data.json"].map((f) => fetch(f, { cache: "no-cache" }).then((r) => r.json())));
  TEAMS = DATA.teams;
  DATA.starters.DL = (DATA.starters.DL || 2) + (DATA.starters.EDGE || 2); delete DATA.starters.EDGE;
  if (!load()) renderSetup(); else { renderAll(); }
}

function freshPlayers() {
  const S = DATA.schema;
  return DATA.players.map((row, i) => {
    const o = {}; S.forEach((k, j) => o[k] = row[j]);
    const p = { i, id: o.id, n: o.n, h: o.h || "", pos: o.g, g: o.g === "EDGE" ? "DL" : o.g, lv: o.lv, c: o.c, y: o.y, r: o.r, a: o.a, st: o.st, ep: o.p, e: o.e,
      home: o.t, oname: o.o || (o.t >= 0 ? TEAMS[o.t].n : ""), s0: o.s,
      t: -1, from: -1, status: "F", sal: 0, ed: 0, dd: 0, ent: 0, jd: 0, offers: {}, intr: {}, vis: {}, calls: {} };
    // real 2027 high-school signees: recruiting-scale rating placed on the established-player scale (see year.js)
    if (o.s === 2 && o.c === "HS") p.r = clamp(Math.round(recruitOnScale(o.r, o.lv) - ENTRY_GAP), 45, 92);
    if (o.s === 0 || o.s === 2) { if (o.t >= 0) { p.t = o.t; p.status = "R"; p.sal = o.a; } else p.status = "F"; }
    else if (o.s === 1) { p.from = o.t; p.status = "P"; p.ed = 1; }
    else if (o.s === 4) { p.from = o.t; p.status = "X"; }
    return p;
  });
}

function newGame(team, goal, budget) {
  const seed = (Math.random() * 2 ** 31) | 0;
  rng = mulberry32(seed);
  P = freshPlayers();
  rosterIdx = null;
  const goalObj = GOALS.find((g) => g.id === goal);
  G = { v: 1, pace: 3, seed, rs: 0, team, goal, baseBudget: budget, budgets: {}, day: 1, ap: AP_PER_DAY, news: [], dead: 0,
    ovr0: {}, done: false, year: 2027 };
  G.budgets[team] = Math.round(budget * goalObj.mult);
  invalidate();
  TEAMS.forEach((t, i) => { G.ovr0[i] = teamOvr(i); });
  // who else will enter during the window (hidden until it happens)
  for (const p of P) {
    if ((p.status === "R" && p.s0 === 0) || p.status === "F") {
      if (p.ep > 0 && rng() < p.ep / 1000) p.ent = 1 + Math.floor(WINDOW_DAYS * Math.pow(rng(), 1.7));
    }
  }
  for (const p of P) if (p.status === "P") p.dd = decideWeek(p, 1);
  news(1, `The 2027 transfer portal opens with ${P.filter((p) => p.status === "P").length.toLocaleString()} players already in.`, false);
  const mine = P.filter((p) => p.status === "P" && p.from === team).sort((a, b) => b.r - a.r);
  if (mine.length) news(1, `${mine.length} of your players are in the portal: ${mine.slice(0, 4).map((p) => `${p.n} (${p.pos}, ${p.r})`).join(", ")}${mine.length > 4 ? "…" : ""}`, true);
  processEntries(1);
  aiDay(1);
  save();
  UI.tab = "dash";
  renderAll();
  showOffseasonReport();
}

function budgetOf(t) { return G.budgets[t] != null ? G.budgets[t] : TEAMS[t].b; }
function invalidate(t) { if (t == null) { cache.groups.clear(); cache.ovr.clear(); } else { cache.groups.delete(t); cache.ovr.delete(t); } cache.pool = null; }

let rosterIdx = null;
function rosters() {
  if (rosterIdx) return rosterIdx;
  rosterIdx = TEAMS.map(() => []);
  for (const p of P) if (p.status === "R" && p.t >= 0) rosterIdx[p.t].push(p);
  return rosterIdx;
}
function setTeam(p, t) {
  if (p.t >= 0 && rosterIdx) { const a = rosterIdx[p.t]; const k = a.indexOf(p); if (k >= 0) a.splice(k, 1); invalidate(p.t); }
  p.t = t;
  if (t >= 0) { p.status = "R"; if (rosterIdx) rosterIdx[t].push(p); invalidate(t); }
  cache.pool = null;
}
function groups(t) {
  let g = cache.groups.get(t);
  if (g) return g;
  g = {}; for (const k of GROUPS) g[k] = [];
  for (const p of rosters()[t]) g[p.g].push(p);
  for (const k of GROUPS) g[k].sort((a, b) => b.r - a.r);
  cache.groups.set(t, g);
  return g;
}
function teamOvr(t) {
  let v = cache.ovr.get(t);
  if (v != null) return v;
  const g = groups(t); let s = 0, w = 0;
  for (const k of GROUPS) {
    const n = DATA.starters[k];
    for (let i = 0; i < n; i++) { const r = g[k][i] ? g[k][i].r : 45; s += r * WEIGHT[k]; w += WEIGHT[k]; }
  }
  v = Math.round((s / w) * 10) / 10;
  cache.ovr.set(t, v);
  return v;
}
function payroll(t) { let s = 0; for (const p of rosters()[t]) s += p.sal; return s + (t === G.team ? G.dead : 0); }
function pendingOffers(t) { let s = 0; for (const p of pool()) { const o = p.offers[t]; if (o) s += o.amt; } return s; }
function room(t) { return budgetOf(t) - payroll(t); }
function pool() { if (!cache.pool) cache.pool = P.filter((p) => p.status === "P"); return cache.pool; }
function rankAt(t, p) { const arr = groups(t)[p.g]; let k = 1; for (const q of arr) { if (q !== p && q.r > p.r) k++; } return k; }
function prestige(t) { return clamp((G.ovr0[t] - 62) / 28, 0, 1) * 16 + (TEAMS[t].lv === 1 ? 4 : 0); }

/* which week he decides (3, 4 or 5). Bigger names take longer, and nobody decides the week he enters. */
function decideWeek(p, day) {
  const x = rng(), wk = p.r >= 88 ? (x < 0.2 ? 3 : x < 0.6 ? 4 : 5) : p.r >= 78 ? (x < 0.35 ? 3 : x < 0.7 ? 4 : 5) : (x < 0.45 ? 3 : x < 0.8 ? 4 : 5);
  return clamp(wk, Math.min(LAST_DAY, Math.max(FIRST_COMMIT, day + 1)), LAST_DAY);
}

/* ---------- player interest ----------
   Initial interest in a school (no offer yet) = prestige + moving up a level + closeness to home +
   projected playing time + former school + personal fit (random but fixed per player/school).
   An offer adds money (vs his ask), the role promise, and recruiting effort (calls, visits). */
const STATE_LL = { AL: [32.8, -86.8], AK: [61.4, -150], AZ: [34.2, -111.7], AR: [34.9, -92.4], CA: [36.8, -119.4], CO: [39, -105.5],
  CT: [41.6, -72.7], DE: [39, -75.5], DC: [38.9, -77], FL: [28.6, -82.4], GA: [32.7, -83.4], HI: [20.8, -156.3], ID: [44.4, -114.6],
  IL: [40, -89.2], IN: [39.9, -86.3], IA: [42.1, -93.5], KS: [38.5, -98.4], KY: [37.5, -85.3], LA: [31, -92], ME: [45.4, -69.2],
  MD: [39, -76.8], MA: [42.3, -71.8], MI: [43.3, -84.5], MN: [46.3, -94.3], MS: [32.7, -89.7], MO: [38.4, -92.5], MT: [47, -109.6],
  NE: [41.5, -99.8], NV: [39.3, -116.6], NH: [43.7, -71.6], NJ: [40.2, -74.7], NM: [34.4, -106.1], NY: [42.9, -75.5], NC: [35.6, -79.4],
  ND: [47.5, -100.5], OH: [40.3, -82.8], OK: [35.6, -97.5], OR: [43.9, -120.6], PA: [40.9, -77.8], RI: [41.7, -71.5], SC: [33.9, -80.9],
  SD: [44.4, -100.2], TN: [35.9, -86.4], TX: [31.5, -99.3], UT: [39.3, -111.7], VT: [44.1, -72.7], VA: [37.5, -78.9], WA: [47.4, -120.5],
  WV: [38.6, -80.6], WI: [44.6, -89.9], WY: [43, -107.6] };
function miles(a, b, c, d) {
  const r = Math.PI / 180, x = Math.sin((c - a) * r / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin((d - b) * r / 2) ** 2;
  return 7918 * Math.asin(Math.sqrt(x));
}
function proximity(p, t) {
  const T = TEAMS[t], ll = STATE_LL[p.h];
  if (!ll || !T.la) return { v: 0, d: null };
  if (T.st === p.h) return { v: 8, d: 0 };
  const d = miles(ll[0], ll[1], T.la, T.lo);
  return { v: d < 300 ? 6 : d < 600 ? 3 : d < 1000 ? 1 : 0, d };
}
function ptValue(p, t) { const n = DATA.starters[p.g], rk = rankAt(t, p); return { v: rk <= n ? 15 : rk <= 2 * n ? 5 : -6, rk, n }; }
function fit(p, t) { return (hash01(p.id + ":" + t + ":" + G.seed) - 0.5) * 16; }
function baseInterest(p, t) {
  const k = prio(p);
  let u = prestige(t) * (k === "win" ? 1.5 : 1) + (TEAMS[t].lv === 1 && p.lv >= 2 ? 6 : 0) + proximity(p, t).v * (k === "home" ? 1.75 : 1)
    + ptValue(p, t).v * (k === "pt" ? 1.4 : 1) + fit(p, t) * (k === "fit" ? 1.5 : 1);
  if (t === p.from) u += 6;
  return u;
}
function interestPct(p, t) { return Math.round(100 / (1 + Math.exp(-(baseInterest(p, t) + recruitPts(p, t) - 20) / 11))); }
function interestWhy(p, t) {
  const out = [], pr = proximity(p, t), pt = ptValue(p, t), f = fit(p, t);
  if (pr.d === 0) out.push(["📍 home state", 1]); else if (pr.v >= 3) out.push([`📍 ${Math.round(pr.d / 50) * 50} mi from home`, 1]);
  else if (pr.d != null && pr.d > 1500) out.push(["far from home", -1]);
  out.push(pt.rk <= pt.n ? ["⏱ would start", 1] : pt.rk <= 2 * pt.n ? [`⏱ #${pt.rk} on depth chart`, 0] : [`⏱ buried (#${pt.rk})`, -1]);
  if (prestige(t) >= 14) out.push(["★ big brand", 1]);
  if (TEAMS[t].lv === 1 && p.lv >= 2) out.push(["moving up", 1]);
  if (t === p.from) out.push(["former school", 1]);
  if (f > 4) out.push(["likes the fit", 1]); else if (f < -4) out.push(["not a fit", -1]);
  if (p.intr[t]) out.push([`recruited +${Math.round(p.intr[t])}`, 1]);
  return out;
}
function favorites(p, k) {
  return TEAMS.map((_, t) => ({ t, v: baseInterest(p, t) + recruitPts(p, t) })).sort((a, b) => b.v - a.v).slice(0, k)
    .map((x) => ({ t: x.t, pct: interestPct(p, x.t) }));
}

/* how much a player likes team t's offer (higher = better) */
function moneyValue(p, amt) { const ratio = amt / Math.max(5, p.a); return ratio <= 1 ? 40 * ratio : 40 + (prio(p) === "money" ? 48 : 32) * Math.log2(ratio); }
function score(p, t, o) {
  let u = moneyValue(p, o.amt) + baseInterest(p, t) + recruitPts(p, t);
  const pt = ptValue(p, t);
  if (o.role === "S") u += pt.rk <= pt.n + 1 ? 6 : 1; else if (o.role === "R") u += 2;
  return u;
}
function acceptable(p, o) { return o.amt >= 0.6 * p.a; }
const BATTLE_T = 5;   // higher = closer battles (a 5-point lead ~ 73%, a 10-point lead ~ 88%)
function battle(p) {
  const rows = Object.entries(p.offers).map(([t, o]) => ({ t: +t, o, s: score(p, +t, o), ok: acceptable(p, o) }));
  for (const r of rows) if (r.t === G.team && !canPay(r.o.amt)) { r.ok = false; r.broke = true; }   // he can't sign with you if you can't pay him
  const m = Math.max(...rows.map((r) => r.s));
  let z = 0; for (const r of rows) { r.w = Math.exp((r.s - m) / BATTLE_T) * (r.ok ? 1 : 0.02); z += r.w; }
  for (const r of rows) r.pct = z ? r.w / z : 0;
  return rows.sort((a, b) => b.pct - a.pct);
}
/* what you can see of a rival's offer: a ±15% band around it, fixed per player/school */
function offerRange(p, t, o) {
  const c = o.amt * (1 + (hash01(p.id + "~" + t) - 0.5) * 0.16);
  const step = c >= 1000 ? 50 : c >= 200 ? 25 : 5;
  return [Math.max(5, Math.floor(c * 0.87 / step) * step), Math.ceil(c * 1.13 / step) * step];
}
const CLASS27 = { HS: "FR", FR: "SO", SO: "JR", JR: "SR", SR: "5th", JC: "JR" };
const cls27 = (p) => CLASS27[p.c] || p.c || "—";

/* ---------- daily engine ---------- */
function news(day, text, me, pi) { G.news.unshift({ d: day, t: text, me: !!me, p: pi == null ? -1 : pi }); if (G.news.length > 400) G.news.length = 400; }

function processEntries(day) {
  if (day > WINDOW_DAYS) return;
  const notable = [];
  for (const p of P) {
    if (p.ent !== day) continue;
    p.ent = -1;
    if (p.status === "R") { p.from = p.t; setTeam(p, -1); p.sal = 0; }
    else p.from = -1;
    p.status = "P"; p.ed = day; p.dd = decideWeek(p, day);
    if (p.from === G.team) news(day, `🚨 ${p.n} (${p.pos}, ${p.r} OVR) entered the transfer portal.`, true, p.i);
    else if (p.r >= 84) notable.push(p);
  }
  cache.pool = null;
  notable.sort((a, b) => b.r - a.r).slice(0, 6).forEach((p) =>
    news(day, `${p.n} (${p.pos}, ${p.r}) from ${p.oname} entered the portal.`, false, p.i));
}

const RIVAL_RAISE = 0.35;        // chance a trailing school raises its offer each week
function aiDay(day, sweep) {       // sweep: offers only, no raises or recruiting
  const pl = pool();
  const byG = {}; for (const k of GROUPS) byG[k] = [];
  for (const p of pl) byG[p.g].push(p);
  for (const k of GROUPS) byG[k].sort((a, b) => b.r - a.r);
  const nNew = [0, 14, 12, 12, 10, 8][day] || 0;
  // stronger programs tend to move first each day (random, weighted by prestige)
  const order = TEAMS.map((_, i) => ({ i, k: rng() * 12 + prestige(i) })).sort((a, b) => b.k - a.k).map((x) => x.i);
  const bmemo = new Map(), lead = (p) => { if (!bmemo.has(p)) bmemo.set(p, battle(p)); return bmemo.get(p); };
  for (const t of order) {
    if (t === G.team) continue;
    const g = groups(t);
    let rm = room(t) - 0.3 * pendingOffers(t);   // most offers miss, so schools have more out than they could pay
    const rich = clamp(0.8 + budgetOf(t) / 40000, 0.85, 1.4) * clamp(room(t) / Math.max(1, budgetOf(t) * 0.12), 0.85, 1.05);
    const pendG = {}; for (const p of pl) if (p.offers[t]) pendG[p.g] = (pendG[p.g] || 0) + 1;
    const cands = [];
    let outstanding = 0; for (const p of pl) if (p.offers[t]) outstanding++;
    const luxury = room(t) >= budgetOf(t) * 0.06;   // money to spend: sign players who compete with starters
    if (outstanding < 30) {
      for (const k of GROUPS) {
        const n = DATA.starters[k], arr = g[k];
        const weakest = arr[n - 1] ? arr[n - 1].r : 45;
        const thin = depthCount(t, k) < DEPTH[k];
        if ((pendG[k] || 0) >= (k === "QB" ? 2 : n + 1)) continue;
        let seen = 0;
        for (const p of byG[k]) {
          if (p.offers[t] || p.from === t && p.r < weakest) continue;
          const gain = p.r - weakest;
          const lux = luxury && p.r >= 84 && gain > -4;
          if (gain <= 0 && !lux && !(thin && p.r >= 58)) break;
          const want = (gain > 0 ? gain : lux ? (gain + 4) * 0.6 : (p.r - 58) / 4) * (k === "QB" ? 1.6 : 1) + (p.r - 70) * 0.15;
          cands.push({ p, want, gain });
          if (Object.keys(p.offers).length < 10 && ++seen >= 25) break;
        }
      }
      cands.sort((a, b) => b.want - a.want);
      let made = 0;
      for (const c of cands) {
        if (made >= nNew) break;
        const amt = Math.round(c.p.a * (0.9 + 0.35 * rng()) * rich);
        if (amt > rm || (amt > rm * 0.5 && c.p.g !== "QB" && rm < budgetOf(t) * 0.5)) continue;
        // don't chase a battle you can't win: crowded fights only for schools he actually likes
        const nOff = Object.keys(c.p.offers).length, likes = interestPct(c.p, t);
        if (nOff >= 10 || (nOff >= 5 && likes < 55)) continue;   // nobody gets 20 offers: keeps every battle readable
        const b = lead(c.p); if (likes < 75 && b.length >= 4 && b[0].pct > 0.6) continue;
        if ((pendG[c.p.g] || 0) >= (c.p.g === "QB" ? 2 : DATA.starters[c.p.g] + 1)) continue;
        c.p.offers[t] = { amt, role: c.gain > 3 ? "S" : "R", day }; bmemo.delete(c.p);
        pendG[c.p.g] = (pendG[c.p.g] || 0) + 1;
        rm -= 0.3 * amt; made++;
      }
    }
    if (sweep) continue;
    const mine = pl.filter((p) => p.offers[t]).sort((a, b) => b.r - a.r).slice(0, 6);
    // a school that's behind but still in it can raise its offer
    if (day > 1) for (const p of mine) {
      const o = p.offers[t], r = o.day < day && lead(p).find((x) => x.t === t);
      if (!r || r.pct < 0.04 || r.pct > 0.5 || rng() >= RIVAL_RAISE) continue;
      const amt = Math.round(Math.min(o.amt * (1.1 + 0.25 * rng()), p.a * 1.9 * rich));
      if (amt < o.amt * 1.05 || amt - o.amt > rm) continue;
      rm -= amt - o.amt; o.amt = amt; o.up = day; bmemo.delete(p);
      if (p.offers[G.team]) news(day, `📈 ${TEAMS[t].n} raised its offer to ${p.n} (${p.pos}, ${p.r}).`, true, p.i);
    }
    // recruiting pushes: calls on top targets, an occasional visit
    mine.forEach((p, k) => {
      p.intr[t] = Math.min(22, (p.intr[t] || 0) + (k < 2 && !p.vis[t] && rng() < 0.5 ? (p.vis[t] = 1, 11) : k < 3 ? 7 : 4));
    });
  }
}

function decide(day) {
  if (day < FIRST_COMMIT) return;
  // Players decide one at a time in random order, and each signing is booked before the next player decides, so nobody
  // can go over budget. Players you have an offer out to are settled first, in advance() (see recruit.js).
  const order = pool().slice().sort(() => rng() - 0.5);
  for (const p of order) {
    if (p.status !== "P" || p.offers[G.team]) continue;
    const b = battle(p).filter((r) => r.ok), last = day >= LAST_DAY;
    if (!b.length) { if (day >= p.dd) p.dd = day + 1 + Math.floor(rng() * 2); continue; }
    if (!(last || day >= p.dd || (day - p.ed >= 1 && b[0].pct > 0.8 && rng() < 0.3))) continue;   // or an early commitment to a runaway leader
    const { r } = pickSchool(p, b);
    if (r) sign(p, r, b, day); else p.dd = day + 1;
  }
  cache.pool = null;
}
function sign(p, r, b, day) {
  const hadMe = !!p.offers[G.team];
  p.sal = r.o.amt; p.jd = day;
  const fromName = p.from >= 0 ? TEAMS[p.from].n : p.oname;
  setTeam(p, r.t);
  p.offers = {}; p.intr = {}; p.vis = {};
  const dest = TEAMS[r.t].n;
  if (r.t === G.team) news(day, `✅ COMMIT: ${p.n} (${p.pos}, ${p.r}) picks you over ${b.length - 1} other school${b.length === 2 ? "" : "s"}. ${money(p.sal)}/yr.`, true, p.i);
  else if (hadMe) news(day, `❌ Lost battle: ${p.n} (${p.pos}, ${p.r}) commits to ${dest}.`, true, p.i);
  else if (p.from === G.team) news(day, `${p.n}, your former ${p.pos}, commits to ${dest}${r.t === p.from ? " (back home)" : ""}.`, true, p.i);
  else if (p.r >= 85) news(day, `${p.n} (${p.pos}, ${p.r}) from ${fromName} commits to ${dest}.`, false, p.i);
  if (r.t !== G.team) {
    const arr = groups(r.t)[p.g], n = DATA.starters[p.g];
    const weakest = arr[n - 1] ? arr[n - 1].r : 45, thin = depthCount(r.t, p.g) < DEPTH[p.g];
    for (const q of pool()) if (q.g === p.g && q.offers[r.t] && q.r <= weakest && !thin) delete q.offers[r.t];
  }
}

function advance() {
  if (G.done) return;
  if (DEC) return drawDecision();
  const q = myDecisions(G.day);
  if (window.__skip) for (const d of q) settle(d.p, G.day, d.kind === "early" ? 1 : 0);   // simming: stand pat on everyone
  else if (q.length) return startDecisions(q);
  finishAdvance();
}
function finishAdvance() {
  const day = G.day;
  G.odds0 = {}; for (const p of pool()) if (p.offers[G.team]) G.odds0[p.id] = myPct(p);   // to show what changed this week
  decide(day);
  if (day >= LAST_DAY) {
    for (let k = 0; k < 4; k++) { aiDay(day, true); decide(day); }      // schools that missed out scramble for whoever is left
    for (const p of pool()) { p.status = "U"; p.offers = {}; }
    cache.pool = null;
    G.done = true;
    news(day, `The signing period is over. ${P.filter((p) => p.status === "U").length.toLocaleString()} players went unsigned.`, false);
    save(); renderAll(); UI.tab = "summary"; renderAll();
    return;
  }
  G.day = day + 1;
  G.ap = AP_PER_DAY;
  if (G.day === WINDOW_DAYS + 1) news(G.day, `The portal window has closed. Players already in it can still sign until ${dateOf(LAST_DAY)}.`, false);
  processEntries(G.day);
  aiDay(G.day); aiDay(G.day, true); aiDay(G.day, true);
  save();
  renderAll();
}
const myPct = (p) => { const r = battle(p).find((x) => x.t === G.team); return r ? r.pct : 0; };
function moveEl(p, now) {              // change in your odds since last week
  const was = G.odds0 && G.odds0[p.id]; if (was == null) return null;
  const d = Math.round(now * 100) - Math.round(was * 100);
  return Math.abs(d) < 2 ? null : h("span", { class: d > 0 ? "good" : "bad", style: { fontSize: "12px", fontWeight: 700 }, title: "Since last week" }, d > 0 ? ` ▲${d}` : ` ▼${-d}`);
}
const decidesEl = (p) => (p.dd <= G.day ? "this week" : `week ${p.dd}`);
function finishOffseason() {
  let guard = 0; window.__skip = true;
  while (!G.done && guard++ < 10) advance();
  window.__skip = false; save(); renderAll();
}

/* ---------- user actions ---------- */
function spend(n) { if (G.ap < n) { toast(`Not enough action points (need ${n}).`); return false; } G.ap -= n; return true; }
function makeOffer(p, amt, role) {
  if (p.status !== "P") return;
  amt = Math.round(amt);
  if (!(amt > 0)) return toast("Enter an amount.");
  const prev = p.offers[G.team];
  const committed = payroll(G.team) + pendingOffers(G.team) - (prev ? prev.amt : 0) + amt;
  if (committed > budgetOf(G.team) * 1.3) return toast("Your outstanding offers would run past 130% of your budget.");
  if (!spend(COST.offer)) return;
  p.offers[G.team] = { amt, role, day: G.day }; touchOffers();
  if (!prev || amt >= prev.amt * 1.1) { if (tryInsta(p, prev ? "raise" : "offer")) return; }
  if (amt < 0.6 * p.a) toast(`${p.n} won't take that seriously: it's under 60% of his asking price.`);
  else toast(prev ? `Offer updated for ${p.n}.` : `Offer sent to ${p.n}.`);
  save(); renderAll(); openPlayer(p.i);
}
function withdraw(p) { delete p.offers[G.team]; touchOffers(); save(); renderAll(); openPlayer(p.i); }
function callPlayer(p) {
  const c = p.calls[G.team] || 0;
  if (c >= 4) return toast("He's tired of your calls. Try a visit.");
  if (!spend(COST.call)) return;
  p.calls[G.team] = c + 1;
  addEffort(p, [4, 3, 2, 1][c]);
  save(); renderAll(); openPlayer(p.i);
}
function visitPlayer(p) {
  if (p.vis[G.team]) return toast("He's already visited.");
  if (!p.offers[G.team]) return toast("Make an offer before hosting a visit.");
  if (!spend(COST.visit)) return;
  p.vis[G.team] = 1; addEffort(p, prio(p) === "win" || prio(p) === "fit" ? 12 : 9);
  if (tryInsta(p, "campus visit")) return;
  toast(`${p.n} is on campus this weekend.`);
  save(); renderAll(); openPlayer(p.i);
}
/* ---------- retention: keep your own players out of the portal ----------
   Only players the sim might send into the portal can be kept (the real entrants are already in).
   You see a risk level, not whether he's actually leaving. */
function riskOf(p) {
  if (p.status !== "R" || p.t !== G.team || p.jd > 0 || p.s0 !== 0 || p.ret === 1 || G.done || G.day > WINDOW_DAYS) return 0;
  // locker-room intel: mostly right about who's leaving, with the odd false alarm
  const x = hash01(p.id + ":risk:" + G.seed);
  if (p.ent > G.day) return x < 0.7 ? 2 : 1;
  return p.ep >= 150 && x < 0.12 ? 1 : 0;
}
function retainResult(p, chance, how) {
  if (p.ent > G.day && rng() >= chance) {
    toast(`${p.n} is noncommittal. He might still leave.`);
    news(G.day, `🤔 ${how} with ${p.n} (${p.pos}, ${p.r}): he's noncommittal.`, true, p.i);
    return;
  }
  p.ent = 0; p.ret = 1;
  toast(`${p.n} is staying.`);
  news(G.day, `🤝 ${how} worked: ${p.n} (${p.pos}, ${p.r}) is staying.`, true, p.i);
}
function retainTalk(p) {
  if (p.talk) return toast("You've already had that talk.");
  if (!spend(2)) return;
  p.talk = 1;
  const pt = ptValue(p, G.team);
  retainResult(p, pt.rk <= pt.n ? 0.55 : 0.3, "A sit-down");
  save(); renderAll(); openPlayer(p.i);
}
function retainRaise(p, amt) {
  amt = Math.round(amt);
  if (!(amt > p.sal)) return toast(`A raise has to be more than his current ${money(p.sal)}.`);
  if (payroll(G.team) - p.sal + amt > budgetOf(G.team)) return toast("That raise would put you over budget.");
  if (!spend(1)) return;
  const chance = clamp(0.35 + (amt / p.a - 1) * 1.6, 0.35, 0.97);
  p.sal = amt;
  retainResult(p, chance, `A raise to ${money(amt)}`);
  save(); renderAll(); openPlayer(p.i);
}
function quickRaise(p, f) {
  const o = p.offers[G.team]; if (!o) return;
  makeOffer(p, Math.ceil(o.amt * f / 5) * 5, o.role); closeModal();
}

function releasePlayer(p) {
  const free = G.phase === "preseason";
  if (!confirm(free ? `Cut ${p.n} (${p.pos} ${p.r})? Preseason cuts are free.` : `Release ${p.n}? You still owe half his ${money(p.sal)} deal as dead money.`)) return;
  if (!free) G.dead += Math.round(p.sal / 2);
  setTeam(p, -1); p.status = "C"; p.sal = 0;
  news(G.day, `You released ${p.n} (${p.pos}, ${p.r}).`, true, p.i);
  save(); renderAll();
}

/* ---------- save / load ---------- */
function save() {
  if (window.__skip && G.day % 5 && !G.done) return;
  // per-player state; from year two on, ratings, eligibility, class and price change too
  // players gone from college football before this year are stored as a one-character tombstone
  const gone = (p) => p.t < 0 && p.from === -1 && p.s0 !== 4 && p.s0 !== 1 && (p.status === "G" || p.status === "X" || p.status === "U" || p.status === "C");
  const dyn = P.map((p) => gone(p) ? 0 : G.year > 2027 ? [p.t, p.from, p.status, p.sal, p.ed, p.dd, p.ent, p.jd, p.offers, p.intr, p.vis, p.calls, p.ret || 0, p.talk || 0, p.r, p.y, p.c, p.a, p.lv, p.home, p.s0, p.ep]
    : [p.t, p.from, p.status, p.sal, p.ed, p.dd, p.ent, p.jd, p.offers, p.intr, p.vis, p.calls, p.ret || 0, p.talk || 0]);
  // rng state: re-seed from a counter so reloads stay deterministic enough
  G.rs = (rng() * 2 ** 31) | 0;
  try { localStorage.setItem(SAVE_KEY, JSON.stringify({ G, dyn, built: DATA.built })); }
  catch (e) { toast("Couldn't save (browser storage is full)."); }
  rng = mulberry32(G.rs);
}
function load() {
  let raw; try { raw = localStorage.getItem(SAVE_KEY); } catch (e) { return false; }
  if (!raw) return false;
  try {
    const s = JSON.parse(raw);
    const nGen = (s.G.gen || []).length;
    if (s.dyn.length !== DATA.players.length + nGen) { localStorage.removeItem(SAVE_KEY); return false; }
    G = s.G; P = freshPlayers();
    (G.gen || []).forEach((rec) => P.push(genPlayer(P.length, rec)));
    s.dyn.forEach((d, i) => { const p = P[i];
      if (d === 0) { p.t = -1; p.from = -1; p.status = "G"; p.s0 = 6; p.offers = {}; return; }
      [p.t, p.from, p.status, p.sal, p.ed, p.dd, p.ent, p.jd, p.offers, p.intr, p.vis, p.calls, p.ret, p.talk] = d;
      if (d.length > 14) { [p.r, p.y, p.c, p.a, p.lv, p.home, p.s0, p.ep] = d.slice(14); if (p.home >= 0) p.oname = TEAMS[p.home].n; }
      p.calls = p.calls || {}; p.ret = p.ret || 0; p.talk = p.talk || 0; });
    if (!G.pace) {   // saves from the 28-day offseason: two old days = one turn
      const half = (d) => (d > 0 && d < 1000 ? Math.ceil(d / 2) : d);
      const was = G.day; G.day = half(G.day); G.ap = AP_PER_DAY; G.news.forEach((n) => { n.d = half(n.d); });
      for (const p of P) { p.ed = half(p.ed); p.dd = half(p.dd); p.ent = p.ent > was ? Math.max(half(p.ent), G.day + 1) : p.ent; p.jd = half(p.jd);
        for (const t in p.offers) p.offers[t].day = half(p.offers[t].day); }
      G.pace = 2;
    }
    rng = mulberry32(G.rs);
    rosterIdx = null; invalidate();
    if (G.pace < 3) toWeeks();
    return true;
  } catch (e) { console.error(e); return false; }
}
/* saves from the 14-turn offseason: about three old turns = one week */
function toWeeks() {
  const wk = (d) => (d > 0 && d < 1000 ? Math.min(LAST_DAY, Math.ceil(d / 2.8)) : d), was = G.day;
  G.day = wk(was); G.ap = AP_PER_DAY; G.news.forEach((n) => { n.d = wk(n.d); });
  for (const p of P) {
    if (p.ent > was) p.ent = G.day < WINDOW_DAYS ? clamp(wk(p.ent), G.day + 1, WINDOW_DAYS) : 0;
    p.ed = wk(p.ed); p.jd = wk(p.jd); p.dd = p.status === "P" ? clamp(wk(p.dd), Math.max(FIRST_COMMIT, G.day), LAST_DAY) : wk(p.dd);
    for (const t in p.offers) p.offers[t].day = wk(p.offers[t].day);
  }
  G.pace = 3;
  if (G.season && !G.season.week && (G.phase === "preseason" || G.phase === "season")) buildSchedule();   // no games played yet: use the real schedules
}
function resetGame() {
  if (!confirm("Start over? Your current save will be deleted.")) return;
  localStorage.removeItem(SAVE_KEY); G = null; rosterIdx = null; P = null; $("#hud").innerHTML = ""; closeModal(); renderSetup();
}

/* ---------- setup screen ---------- */
function renderSetup() {
  if (!P) { P = freshPlayers(); rosterIdx = null; invalidate(); }
  const app = $("#app"); app.innerHTML = "";
  const confs = [...new Set(TEAMS.map((t) => t.cf))].sort();
  const pick = UI.setupTeam;
  const list = TEAMS.map((t, i) => ({ t, i, ovr: teamOvr(i) }))
    .filter((x) => (!UI.teamConf || x.t.cf === UI.teamConf) && (!UI.teamQ || x.t.n.toLowerCase().includes(UI.teamQ.toLowerCase())))
    .sort((a, b) => b.ovr - a.ovr);
  app.append(
    h("div", { class: "kick flag" }, "COLLEGE FOOTBALL OFFSEASON · 2027"),
    h("h1", null, "Pick your program."),
    h("p", { class: "sub" }, "Real rosters and the real 2027 transfer portal. Your players in the portal leave on day one. Win portal battles with your budget, build a roster, and win a national title within five seasons without getting fired."),
    h("div", { class: "grid g2", style: { alignItems: "start" } },
      h("div", { class: "panel" },
        h("div", { class: "filters" },
          h("input", { placeholder: "Search teams", value: UI.teamQ, oninput: (e) => { UI.teamQ = e.target.value; renderSetup(); setTimeout(() => { const el = document.querySelector(".filters input"); el.focus(); el.setSelectionRange(99, 99); }); } }),
          h("select", { onchange: (e) => { UI.teamConf = e.target.value; renderSetup(); } },
            h("option", { value: "" }, "All conferences"), confs.map((c) => h("option", { value: c, selected: c === UI.teamConf }, c)))),
        h("div", { class: "teamgrid" }, list.map(({ t, i, ovr }) => h("div", { class: "tcard" + (pick === i ? " on" : ""), onclick: () => { UI.setupTeam = i; UI.setupBudget = null; renderSetup(); } },
          logo(i), h("div", null, h("div", { class: "nm" }, t.n), h("div", { class: "meta" }, `${t.cf} · OVR ${ovr} · ${money(t.b)}`)))))),
      pick == null ? h("div", { class: "panel muted" }, "← Choose a team to see its roster, budget and goals.") : setupPanel(pick)));
}
function setupPanel(i) {
  const t = TEAMS[i];
  const goal = GOALS.find((g) => g.id === UI.setupGoal);
  const base = UI.setupBudget != null ? UI.setupBudget : t.b;
  const leaving = P.filter((p) => (p.s0 === 1 || p.s0 === 4) && p.home === i);
  const portalOut = leaving.filter((p) => p.s0 === 1).sort((a, b) => b.r - a.r);
  const ret = P.filter((p) => p.status === "R" && p.t === i);
  const pay = ret.reduce((s, p) => s + p.sal, 0);
  const g = groups(i);
  const weak = GROUPS.filter((k) => k !== "LS").map((k) => ({ k, r: g[k].slice(0, DATA.starters[k]).reduce((s, p) => s + p.r, 0) / DATA.starters[k] || 45 })).sort((a, b) => a.r - b.r).slice(0, 3);
  const inp = h("input", { type: "number", step: "0.1", min: "0.1", value: (base / 1000).toFixed(1), style: { width: "110px" },
    onchange: (e) => { const v = parseFloat(e.target.value); if (v > 0) { UI.setupBudget = Math.round(v * 1000); renderSetup(); } } });
  return h("div", { class: "panel" },
    h("div", { class: "row" }, logo(i, "lg"), h("div", null, h("h2", { style: { margin: 0 } }, t.n + " " + t.m), h("div", { class: "muted" }, `${t.cf} · ${t.cap.toLocaleString()} seats`))),
    h("div", { class: "grid g4", style: { margin: "14px 0" } },
      stat("Team OVR", teamOvr(i), "returning roster"),
      stat("Returning payroll", money(pay), `${ret.length} players`),
      stat("Leaving", leaving.length + t.gr, `${portalOut.length} portal · ${t.nfl} NFL · ${t.gr} grads`)),
    portalOut.length ? h("p", { class: "muted", style: { fontSize: "13px" } }, "Already in the portal: ", portalOut.slice(0, 6).map((p) => `${p.n} (${p.pos} ${p.r})`).join(", "), portalOut.length > 6 ? ` +${portalOut.length - 6} more` : "") : null,
    h("p", { class: "muted", style: { fontSize: "13px" } }, "Thinnest spots: ", weak.map((w) => `${w.k} (${Math.round(w.r)})`).join(", ")),
    h("h3", { style: { marginTop: "16px" } }, "Player budget (NIL + revenue share)"),
    h("div", { class: "row" }, h("span", null, "$"), inp, h("span", null, "M per season"),
      UI.setupBudget != null ? h("button", { class: "btn sm", onclick: () => { UI.setupBudget = null; renderSetup(); } }, "Reset to estimate") : null),
    h("p", { class: "muted", style: { fontSize: "12px" } }, `Estimate ${money(t.b)}: 60% of the 2026 roster's market cost (${money(t.pay)}) plus 40% stadium-size revenue proxy. Change it to anything.`),
    h("h3", { style: { marginTop: "16px" } }, "2027 season goal"),
    h("div", { class: "goals" }, GOALS.map((gg) => h("div", { class: "goal" + (gg.id === UI.setupGoal ? " on" : ""), onclick: () => { UI.setupGoal = gg.id; renderSetup(); } },
      h("div", { class: "gn" }, gg.name), h("div", { class: "gm " + (gg.mult >= 1 ? "good" : "bad") }, (gg.mult >= 1 ? "+" : "") + Math.round((gg.mult - 1) * 100) + "% budget"),
      h("div", { class: "gd" }, gg.desc)))),
    h("p", { style: { marginTop: "14px" } }, "Season budget: ", h("b", null, money(Math.round(base * goal.mult))), h("span", { class: "muted" }, ` (${money(base)} × ${goal.mult.toFixed(2)})`)),
    h("button", { class: "btn pri big", style: { marginTop: "6px" }, onclick: () => newGame(i, UI.setupGoal, base) }, "Open the portal · Jan 4, 2027 →"));
}
function stat(k, v, d) { return h("div", { class: "panel stat" }, h("div", { class: "k" }, k), h("div", { class: "v" }, v), d ? h("div", { class: "d" }, d) : null); }

/* ---------- main game screens ---------- */
function renderHud() {
  const hud = $("#hud"); hud.innerHTML = "";
  if (!G) return;
  const rm = room(G.team), pend = pendingOffers(G.team);
  const phase = G.done ? "Signing period over" : `Week ${G.day} of ${LAST_DAY}${G.day < FIRST_COMMIT ? " · no commitments yet" : G.day === LAST_DAY ? " · final week" : ""}`;
  hud.append(
    h("div", { class: "row" }, logo(G.team), h("b", null, TEAMS[G.team].n)),
    h("div", null, h("span", { class: "k" }, dateOf(G.day) + ", " + G.year), h("span", { class: "v" }, phase)),
    h("div", null, h("span", { class: "k" }, "Cap room"), h("span", { class: "v" + (rm < 0 ? " neg" : "") }, money(rm))),
    h("div", { class: "hide-sm" }, h("span", { class: "k" }, "Offers out"), h("span", { class: "v" }, money(pend))),
    h("div", null, h("span", { class: "k" }, "Team OVR"), h("span", { class: "v" }, teamOvr(G.team))),
    h("div", null, h("span", { class: "k" }, "Actions"), h("span", { class: "v" }, `${G.ap}/${AP_PER_DAY}`)),
    G.done ? h("span") : h("button", { class: "btn pri", onclick: advance }, G.day === LAST_DAY ? "Finish ▸" : "Next week ▸"));
}
function renderAll() {
  if (window.__skip) return;
  if (!G) return renderSetup();
  if (G.phase && G.phase !== "portal") return renderSeason();
  renderHud();
  const app = $("#app"); app.innerHTML = "";
  const myBattles = pool().filter((p) => p.offers[G.team]).length;
  const tabs = [["dash", "Dashboard"], ["board", "Portal board"], ...(!G.done && G.day <= WINDOW_DAYS ? [["tamper", "Tamper"]] : []), ["offers", "My battles", myBattles], ["roster", "My roster"], ["league", "League"]];
  if (G.done) tabs.unshift(["summary", "Offseason summary"]);
  app.append(h("div", { class: "tabs" }, tabs.map(([k, n, b]) => h("button", { class: UI.tab === k ? "on" : "", onclick: () => { UI.tab = k; renderAll(); } }, n, b ? h("span", { class: "badge" }, b) : null)),
    h("span", { style: { marginLeft: "auto" } }),
    G.done ? null : h("button", { class: "btn sm", onclick: finishOffseason }, "Finish offseason"),
    h("button", { class: "btn sm", onclick: resetGame, style: { marginLeft: "6px" } }, "New game")));
  const v = { dash: viewDash, board: viewBoard, tamper: viewTamper, offers: viewOffers, roster: viewRoster, league: viewLeague, summary: viewSummary }[UI.tab] || viewDash;
  app.append(v());
}

function classScores() {
  const inc = TEAMS.map(() => []), out = TEAMS.map(() => []);
  for (const p of P) {
    if (p.status === "R" && p.jd > 0 && p.t >= 0) inc[p.t].push(p.r);
    if (p.from >= 0 && p.status !== "X" && (p.t !== p.from)) out[p.from].push(p.r);
  }
  const sc = (a) => a.sort((x, y) => y - x).reduce((s, r, k) => s + Math.max(0, r - 55) * Math.exp(-Math.pow(k / 11, 2)), 0);
  const rows = TEAMS.map((t, i) => ({ i, n: inc[i].length, out: out[i].length, score: sc(inc[i]) }));
  const order = [...rows].sort((a, b) => b.score - a.score);
  order.forEach((r, k) => r.rank = k + 1);
  return rows;
}

/* what each position group needs: an upgrade at a weak starting spot, or real depth behind it */
function needs(t) {
  const ovr = teamOvr(t), floor = viableFloor(t), g = groups(t);
  return GROUPS.map((k) => {
    const n = DATA.starters[k], T = DEPTH[k], arr = g[k];
    const special = k === "K" || k === "P" || k === "LS", fl = special ? 0 : floor;
    const starters = arr.slice(0, n), backups = arr.slice(n, T).filter((p) => p.r >= fl);
    const empty = n - starters.filter((p) => p.r >= fl).length;
    const weakest = starters.length >= n ? starters[n - 1].r : null;
    const gap = weakest == null ? 99 : ovr - weakest;
    let level = 0, what = "";
    if (empty > 0) { level = 3; what = `${empty} open starting spot${empty > 1 ? "s" : ""}`; }
    else if (!special && gap >= 8) { level = 3; what = `weak starter (${weakest})`; }
    else if (!special && gap >= 4) { level = 2; what = `starter upgrade (${weakest})`; }
    else if (backups.length < T - n) { level = special ? 0 : 1; what = `${T - n - backups.length} backup${T - n - backups.length > 1 ? "s" : ""} short`; }
    const target = special ? 50 : empty > 0 ? floor + 8 : level >= 2 ? weakest + 3 : floor + 6;
    const avail = pool().filter((p) => p.g === k && p.r >= target).length;
    return { k, n, T, starters, backups, level, what, target, avail };
  });
}
function findAt(k, min) {
  Object.assign(UI.board, { pos: k === "DL" ? "G:DL" : k, min: 0, minExact: min, status: "avail", sort: "r", dir: -1, page: 0, q: "", src: "" });
  UI.tab = "board"; renderAll();
}
function viewNeeds(t) {
  const list = needs(t).filter((x) => x.level > 0).sort((a, b) => b.level - a.level || b.n - a.n);
  const lv = ["", "Depth", "Upgrade", "Critical"], cls = ["", "", "acc", "bad"];
  return h("div", { class: "panel", style: { marginTop: "14px" } },
    h("h3", null, "Needed"),
    list.length ? h("div", { class: "needs" }, list.map((x) => h("div", { class: "need lv" + x.level },
      h("div", { class: "row", style: { justifyContent: "space-between" } }, h("b", null, GROUP_NAME[x.k]), h("span", { class: "chip " + cls[x.level] }, lv[x.level])),
      h("div", { style: { fontSize: "13px", margin: "4px 0" } }, x.what),
      h("div", { class: "row", style: { gap: "4px" } }, x.starters.map((p) => ovrEl(p.r)), x.backups.length ? h("span", { class: "muted", style: { fontSize: "12px" } }, " + ", x.backups.map((p) => p.r).join(", ")) : null),
      h("div", { class: "muted", style: { fontSize: "12px", marginTop: "4px" } }, `Need ${x.n} starter${x.n > 1 ? "s" : ""} + ${x.T - x.n} backup${x.T - x.n === 1 ? "" : "s"} · ${x.avail} in the portal at ${x.target}+`),
      h("button", { class: "btn sm", style: { marginTop: "6px" }, onclick: () => findAt(x.k, x.target) }, `Find ${x.target}+ ${x.k} →`))))
      : h("p", { class: "muted" }, "Every position group has its starters and backups. Upgrades only from here."));
}

function viewRisk(t) {
  const list = rosters()[t].filter((p) => riskOf(p) && p.r >= viableFloor(t)).sort((a, b) => riskOf(b) - riskOf(a) || b.r - a.r);
  if (!list.length) return null;
  return h("div", { class: "panel", style: { marginTop: "14px" } },
    h("h3", null, `At risk of entering the portal (${list.length})`),
    h("p", { class: "muted", style: { fontSize: "12px", marginTop: 0 } }, `Window closes ${dateOf(WINDOW_DAYS)}. Keep the ones you need: a sit-down (2 AP) or a raise (1 AP).`),
    h("div", { class: "row" }, list.slice(0, 12).map((p) => h("button", { class: "btn sm", onclick: () => openPlayer(p.i) },
      ovrEl(p.r), " ", p.n, " ", h("span", { class: "pos" }, p.pos), " ", h("span", { class: riskOf(p) === 2 ? "bad" : "flag" }, riskOf(p) === 2 ? "HIGH" : "MED")))));
}

function viewDash() {
  const t = G.team, cs = classScores()[t];
  const mineOut = P.filter((p) => p.from === t && p.status !== "X").sort((a, b) => b.r - a.r);
  const signees = P.filter((p) => p.t === t && p.jd > 0).sort((a, b) => b.r - a.r);
  const battles = pool().filter((p) => p.offers[t]).map((p) => ({ p, b: battle(p) })).sort((a, b) => b.p.r - a.p.r);
  const ovrRank = [...TEAMS.keys()].sort((a, b) => teamOvr(b) - teamOvr(a)).indexOf(t) + 1;
  const goal = GOALS.find((g) => g.id === G.goal);
  return h("div", null,
    h("div", { class: "grid g4" },
      stat("Team OVR", `${teamOvr(t)}`, `#${ovrRank} of ${TEAMS.length} · started ${G.ovr0[t]}`),
      stat("Portal class", cs.n ? `#${cs.rank}` : "—", `${cs.n} in · ${cs.out} out`),
      stat("Budget", money(budgetOf(t)), `${money(payroll(t))} committed · goal: ${goal.name}`),
      stat("Roster", rosters()[t].length, rosters()[t].length > ROSTER_MAX ? h("span", { class: "bad" }, `${rosters()[t].length - ROSTER_MAX} over the ${ROSTER_MAX} limit: cut before the season`) : `limit ${ROSTER_MAX}`)),
    viewNeeds(t),
    viewRisk(t),
    h("div", { class: "grid g2", style: { marginTop: "14px", alignItems: "start" } },
      h("div", { class: "grid" },
        h("div", { class: "panel" }, h("h3", null, "Active battles"),
          battles.length ? battles.slice(0, 8).map(({ p, b }) => battleRow(p, b)) : h("p", { class: "muted" }, "No offers out. Head to the Portal board."),
          battles.length > 8 ? h("button", { class: "btn sm", onclick: () => { UI.tab = "offers"; renderAll(); } }, `All ${battles.length} battles →`) : null),
        h("div", { class: "panel" }, h("h3", null, "Your departures"),
          mineOut.length ? h("table", null, h("tbody", null, mineOut.slice(0, 12).map((p) => h("tr", { class: "click", onclick: () => openPlayer(p.i) },
            h("td", null, ovrEl(p.r)), h("td", null, p.n, " ", h("span", { class: "pos" }, p.pos)),
            h("td", null, p.status === "P" ? h("span", { class: "chip acc" }, p.offers[t] ? "you're recruiting him" : "still available")
              : p.status === "R" ? h("span", null, logo(p.t), TEAMS[p.t].ab) : p.status === "U" ? "unsigned" : "")))))
            : h("p", { class: "muted" }, "Nobody has left… yet.")),
        signees.length ? h("div", { class: "panel" }, h("h3", null, "Signed"), signees.map((p) => h("div", { class: "row", style: { padding: "3px 0" } }, ovrEl(p.r), h("span", null, p.n), h("span", { class: "pos" }, p.pos), h("span", { class: "muted" }, money(p.sal))))) : null),
      h("div", { class: "panel" }, h("h3", null, "News"), newsList(60))));
}
function battleRow(p, b) {
  const me = b.find((r) => r.t === G.team);
  const lead = b[0];
  return h("div", { class: "row click", style: { padding: "6px 0", borderBottom: "1px solid var(--line)", cursor: "pointer" }, onclick: () => openPlayer(p.i) },
    ovrEl(p.r), h("div", { style: { flex: 1, minWidth: "120px" } }, h("b", null, p.n), " ", h("span", { class: "pos" }, p.pos), h("div", { class: "muted", style: { fontSize: "12px" } }, `${b.length} offer${b.length > 1 ? "s" : ""} · decides ${decidesEl(p)}`)),
    h("div", { style: { width: "130px" } }, h("div", { class: "bar me" }, h("div", { style: { width: Math.round((me ? me.pct : 0) * 100) + "%" } })),
      h("div", { style: { fontSize: "12px" } }, lead.t === G.team ? h("span", { class: "good" }, `You lead · ${Math.round(me.pct * 100)}%`, moveEl(p, me.pct)) : h("span", null, `You ${Math.round((me ? me.pct : 0) * 100)}%`, moveEl(p, me ? me.pct : 0), " · ", logo(lead.t), `${Math.round(lead.pct * 100)}%`))));
}
function newsList(n) {
  return h("div", { class: "news" }, G.news.slice(0, n).map((x) => h("div", { class: "it" + (x.me ? " me" : ""), onclick: x.p >= 0 ? () => openPlayer(x.p) : null, style: x.p >= 0 ? { cursor: "pointer" } : null },
    h("span", { class: "dt" }, dateOf(x.d)), x.t)));
}

function viewBoard() {
  const f = UI.board;
  let rows = P.filter((p) => f.status === "avail" ? p.status === "P" : f.status === "signed" ? p.jd > 0 : f.status === "watch" ? p.status === "P" && p.offers[G.team] : (p.status === "P" || p.jd > 0 || p.status === "U"));
  if (f.pos) rows = f.pos.startsWith("G:") ? rows.filter((p) => p.g === f.pos.slice(2)) : rows.filter((p) => p.pos === f.pos);
  if (f.min) rows = rows.filter((p) => p.r >= f.min);
  if (f.minExact) rows = rows.filter((p) => p.r >= f.minExact);
  if (f.src) rows = rows.filter((p) => f.src === "p4" ? p.lv === 1 : f.src === "g6" ? p.lv === 2 : p.lv >= 3);
  if (f.q) { const q = f.q.toLowerCase(); rows = rows.filter((p) => p.n.toLowerCase().includes(q) || (p.from >= 0 ? TEAMS[p.from].n : p.oname).toLowerCase().includes(q)); }
  const key = { r: (p) => p.r, a: (p) => p.a, n: (p) => p.n, g: (p) => GROUPS.indexOf(p.g), y: (p) => p.y, o: (p) => Object.keys(p.offers).length, i: (p) => p.status === "P" ? interestPct(p, G.team) : -1, f: (p) => p.from >= 0 ? TEAMS[p.from].n : p.oname }[f.sort];
  rows.sort((a, b) => { const x = key(a), y = key(b); return (x > y ? 1 : x < y ? -1 : 0) * f.dir; });
  const per = 50, pages = Math.max(1, Math.ceil(rows.length / per)); f.page = Math.min(f.page, pages - 1);
  const slice = rows.slice(f.page * per, f.page * per + per);
  const th = (k, label, cls) => h("th", { class: cls, onclick: () => { if (f.sort === k) f.dir *= -1; else { f.sort = k; f.dir = k === "n" || k === "f" || k === "g" ? 1 : -1; } renderAll(); } }, label + (f.sort === k ? (f.dir > 0 ? " ▲" : " ▼") : ""));
  const set = (k) => (e) => { f[k] = e.target.value; f.page = 0; renderAll(); };
  return h("div", { class: "panel" },
    h("div", { class: "filters" },
      h("input", { placeholder: "Search name or school", value: f.q, onchange: set("q") }),
      h("select", { onchange: set("status") }, [["avail", "In the portal"], ["watch", "My offers"], ["signed", "Signed"], ["all", "Everyone"]].map(([v, l]) => h("option", { value: v, selected: f.status === v }, l))),
      h("select", { onchange: set("pos") }, h("option", { value: "" }, "All positions"), POSITIONS.map((g) => h("option", { value: g, selected: f.pos === g }, g)), h("option", { value: "G:DL", selected: f.pos === "G:DL" }, "DL + EDGE")),
      h("select", { onchange: set("src") }, [["", "Any level"], ["p4", "From Power 4"], ["g6", "From Group of 5"], ["fcs", "From FCS/D2"]].map(([v, l]) => h("option", { value: v, selected: f.src === v }, l))),
      h("select", { onchange: (e) => { f.min = +e.target.value; f.minExact = 0; f.page = 0; renderAll(); } }, [0, 60, 70, 75, 80, 85, 90].map((v) => h("option", { value: v, selected: f.min === v }, v ? `${v}+ OVR` : "Any OVR"))),
      f.minExact ? h("span", { class: "chip acc" }, `${f.minExact}+ OVR `, h("a", { href: "#", onclick: (e) => { e.preventDefault(); f.minExact = 0; renderAll(); } }, "×")) : null,
      h("span", { class: "muted" }, `${rows.length.toLocaleString()} players`)),
    h("table", null,
      h("thead", null, h("tr", null, th("r", "OVR"), th("n", "Player"), th("g", "Pos"), th("y", "Yrs", "hide-sm"), th("f", "From"), th("a", "Ask", "num"), th("i", "Int.", "num"), th("o", "Offers", "num hide-sm"), h("th", null, "Status"))),
      h("tbody", null, slice.map((p) => {
        const b = p.status === "P" ? battle(p) : [];
        const mine = p.offers[G.team];
        return h("tr", { class: "click" + (mine ? " mine" : ""), onclick: () => openPlayer(p.i) },
          h("td", null, ovrEl(p.r)),
          h("td", null, h("b", null, p.n), p.st ? h("span", { class: "muted hide-sm" }, " " + "★".repeat(p.st)) : null, p.from === G.team ? h("span", { class: "flag" }, " YOURS") : null),
          h("td", null, h("span", { class: "pos" }, p.pos)),
          h("td", { class: "hide-sm" }, `${cls27(p)} · ${p.y}`),
          h("td", null, p.from >= 0 ? [logo(p.from), TEAMS[p.from].ab] : h("span", { class: "muted" }, p.oname)),
          h("td", { class: "num" }, money(p.a)),
          h("td", { class: "num" }, p.status === "P" ? intEl(interestPct(p, G.team)) : ""),
          h("td", { class: "num hide-sm" }, p.status === "P" ? Object.keys(p.offers).length : ""),
          h("td", null, p.status === "P" ? (b.length ? [logo(b[0].t), b[0].t === G.team ? h("span", { class: "good" }, "You lead") : TEAMS[b[0].t].ab] : h("span", { class: "muted" }, "no offers"))
            : p.status === "R" ? h("span", null, "→ ", logo(p.t), TEAMS[p.t].ab) : p.status === "U" ? h("span", { class: "muted" }, "unsigned") : ""));
      }))),
    h("div", { class: "pager" }, h("button", { class: "btn sm", disabled: f.page === 0, onclick: () => { f.page--; renderAll(); } }, "‹ Prev"),
      h("span", { class: "muted" }, `Page ${f.page + 1} of ${pages}`),
      h("button", { class: "btn sm", disabled: f.page >= pages - 1, onclick: () => { f.page++; renderAll(); } }, "Next ›")));
}

function viewOffers() {
  const t = G.team;
  const battles = pool().filter((p) => p.offers[t]).map((p) => ({ p, b: battle(p) })).sort((a, b) => b.p.r - a.p.r);
  const total = battles.reduce((s, x) => s + x.p.offers[t].amt, 0);
  return h("div", null, h("div", { class: "panel" },
    h("p", { class: room(t) < total ? "bad" : "muted" }, `${battles.length} active offers worth ${money(total)}, cap room ${money(room(t))}. ${room(t) < total ? "If too many accept, the ones you can't fit fall through." : ""}`),
    battles.length ? h("table", null,
      h("thead", null, h("tr", null, h("th", null, "OVR"), h("th", null, "Player"), h("th", { class: "num" }, "Your offer"), h("th", { class: "num hide-sm" }, "Rivals"), h("th", null, "Leader"), h("th", { class: "num" }, "You"), h("th", { class: "hide-sm" }, "Decides"), h("th", null, "Raise"))),
      h("tbody", null, battles.map(({ p, b }) => {
        const me = b.find((r) => r.t === t), lead = b[0], rr = rivalRange(p, t);
        const rg = Object.entries(p.offers).filter(([k]) => +k !== t).map(([k, o]) => offerRange(p, +k, o));
        return h("tr", { class: lead.t === t ? "mine" : "" },
          h("td", null, ovrEl(p.r)),
          h("td", { style: { cursor: "pointer" }, onclick: () => openPlayer(p.i) }, h("b", null, p.n), " ", h("span", { class: "pos" }, p.pos), h("div", { class: "muted", style: { fontSize: "12px" } }, `ask ${money(p.a)} · ${b.length} offers`)),
          h("td", { class: "num" }, money(me.o.amt), h("div", { class: "muted", style: { fontSize: "12px" } }, (me.o.amt / p.a).toFixed(2) + "× ask")),
          h("td", { class: "num hide-sm muted" }, rg.length ? `${money(Math.min(...rg.map((r) => r[0])))}–${money(Math.max(...rg.map((r) => r[1])))}` : "none"),
          h("td", null, lead.t === t ? h("span", { class: "good" }, "You") : [logo(lead.t), TEAMS[lead.t].ab, h("span", { class: "muted" }, ` ${Math.round(lead.pct * 100)}%`)]),
          h("td", { class: "num" }, h("b", { class: lead.t === t ? "good" : me.pct < 0.15 ? "bad" : "" }, Math.round(me.pct * 100) + "%"), moveEl(p, me.pct)),
          h("td", { class: "hide-sm muted" }, decidesEl(p)),
          h("td", null, h("button", { class: "btn sm", onclick: () => quickRaise(p, 1.1) }, "+10%"), " ", h("button", { class: "btn sm", onclick: () => quickRaise(p, 1.25) }, "+25%")));
      }))) : h("p", null, "No active offers."),
    battles.length ? h("p", { class: "muted", style: { fontSize: "12px" } }, "Each raise costs 1 action point. Rivals are scouted ranges (±15%).") : null), stackPanel());
}

function viewRoster() {
  const t = G.team, g = groups(t), floor = viableFloor(t);
  return h("div", null,
    h("p", { class: "muted" }, `${rosters()[t].length} players · payroll ${money(payroll(t))}${G.dead ? ` (incl. ${money(G.dead)} dead money)` : ""} · budget ${money(budgetOf(t))}. Bold = starter, normal = backup, faded = reserve (doesn't count). Backups under ${floor} OVR don't count as real depth.`),
    h("div", { class: "depth" }, GROUPS.map((k) => {
      const n = DATA.starters[k], T = DEPTH[k], have = depthCount(t, k);
      return h("div", { class: "panel grp" }, h("h3", null, h("span", null, GROUP_NAME[k]), h("span", { class: have < T ? "bad" : "good" }, `${have}/${T}`)),
        g[k].map((p, j) => h("div", { class: "pl" + (j < n ? " start" : j < T ? "" : " reserve") + (p.jd > 0 ? " new" : "") },
          ovrEl(p.r), h("span", { class: "nm", style: { cursor: "pointer" }, onclick: () => openPlayer(p.i) }, p.n, riskOf(p) ? h("span", { class: riskOf(p) === 2 ? "bad" : "flag", style: { fontSize: "11px", fontWeight: 800 } }, riskOf(p) === 2 ? " ⚠ HIGH" : " ⚠ MED") : null), h("span", { class: "muted" }, `${cls27(p)} ${p.y}y`), h("span", { class: "num muted" }, money(p.sal)),
          h("button", { class: "btn sm", title: "Release", onclick: () => releasePlayer(p) }, "×"))),
        have < T ? h("div", { class: "bad", style: { fontSize: "12px", marginTop: "4px" } }, `Need ${T - have} more (${n} starter${n > 1 ? "s" : ""} + ${T - n} backup${T - n === 1 ? "" : "s"})`) : null);
    })));
}
function viewLeague() {
  const cs = classScores();
  const rows = TEAMS.map((t, i) => ({ t, i, ovr: teamOvr(i), d: Math.round((teamOvr(i) - G.ovr0[i]) * 10) / 10, cs: cs[i], pay: payroll(i), b: budgetOf(i) }))
    .sort((a, b) => b.ovr - a.ovr);
  return h("div", { class: "panel" },
    h("p", { class: "muted" }, "Commissioner mode: edit any team's budget (in $M). Changes take effect right away for AI bidding."),
    h("table", null, h("thead", null, h("tr", null, h("th", null, "#"), h("th", null, "Team"), h("th", { class: "num" }, "OVR"), h("th", { class: "num" }, "Δ"), h("th", { class: "num" }, "Class"), h("th", { class: "num hide-sm" }, "In / Out"), h("th", { class: "num hide-sm" }, "Payroll"), h("th", { class: "num" }, "Budget"))),
      h("tbody", null, rows.map((x, k) => h("tr", { class: x.i === G.team ? "mine" : "" },
        h("td", null, k + 1), h("td", null, logo(x.i), x.t.n, h("span", { class: "muted hide-sm" }, " " + x.t.cf)),
        h("td", { class: "num" }, x.ovr), h("td", { class: "num " + (x.d > 0 ? "good" : x.d < 0 ? "bad" : "muted") }, (x.d > 0 ? "+" : "") + x.d),
        h("td", { class: "num" }, x.cs.n ? "#" + x.cs.rank : "—"), h("td", { class: "num hide-sm" }, `${x.cs.n} / ${x.cs.out}`),
        h("td", { class: "num hide-sm" }, money(x.pay)),
        h("td", { class: "num" }, h("input", { type: "number", step: "0.1", value: (x.b / 1000).toFixed(1), style: { width: "72px", background: "var(--panel2)", border: "1px solid var(--line)", borderRadius: "6px", padding: "2px 4px", textAlign: "right" },
          onchange: (e) => { const v = parseFloat(e.target.value); if (v > 0) { G.budgets[x.i] = Math.round(v * 1000); save(); renderHud(); toast(`${x.t.n} budget set to ${money(G.budgets[x.i])}.`); } } })))))));
}

function viewSummary() {
  const t = G.team, cs = classScores(), mine = cs[t];
  const signees = P.filter((p) => p.t === t && p.jd > 0).sort((a, b) => b.r - a.r);
  const lost = P.filter((p) => (p.from === t && p.t !== t && p.status !== "X") || (p.status === "C" && p.home === t)).sort((a, b) => b.r - a.r);
  const top = [...cs].sort((a, b) => a.rank - b.rank).slice(0, 10);
  const ovrRank = [...TEAMS.keys()].sort((a, b) => teamOvr(b) - teamOvr(a)).indexOf(t) + 1;
  return h("div", null,
    h("div", { class: "panel endcard" }, logo(t, "lg"),
      h("h1", null, `${TEAMS[t].n}: Team OVR ${G.ovr0[t]} → ${teamOvr(t)}`),
      h("p", { class: "sub", style: { margin: "0 auto" } }, `Portal class #${mine.rank} of ${TEAMS.length} · ${signees.length} signed, ${lost.length} lost · #${ovrRank} in the country by roster OVR · payroll ${money(payroll(t))} of ${money(budgetOf(t))}.`),
      h("div", { style: { maxWidth: "620px", margin: "14px auto", textAlign: "left" } }, portalGradeCard()),
      !G.phase || G.phase === "portal" ? h("button", { class: "btn pri big", style: { marginTop: "8px" }, onclick: startPreseason }, "Continue to preseason →") : null),
    h("div", { class: "grid g2", style: { marginTop: "14px", alignItems: "start" } },
      h("div", { class: "panel" }, h("h3", null, "Top portal classes"), h("table", null, h("tbody", null, top.map((r) => h("tr", { class: r.i === t ? "mine" : "" },
        h("td", null, "#" + r.rank), h("td", null, logo(r.i), TEAMS[r.i].n), h("td", { class: "num" }, `${r.n} signed`)))))),
      h("div", { class: "panel" }, h("h3", null, `Your class (${signees.length})`), signees.length ? h("table", null, h("tbody", null, signees.map((p) => h("tr", { class: "click", onclick: () => openPlayer(p.i) },
        h("td", null, ovrEl(p.r)), h("td", null, p.n, " ", h("span", { class: "pos" }, p.pos)), h("td", { class: "muted" }, p.from >= 0 ? [logo(p.from), TEAMS[p.from].ab] : p.oname), h("td", { class: "num" }, money(p.sal)))))) : h("p", { class: "muted" }, "Nobody.")),
      h("div", { class: "panel" }, h("h3", null, `Departures (${lost.length + P.filter((p) => p.s0 === 4 && p.home === t).length})`), h("table", null, h("tbody", null,
        lost.map((p) => h("tr", { class: "click", onclick: () => openPlayer(p.i) }, h("td", null, ovrEl(p.r)), h("td", null, p.n, " ", h("span", { class: "pos" }, p.pos)),
          h("td", null, p.status === "R" ? ["→ ", logo(p.t), TEAMS[p.t].ab] : p.status === "C" ? h("span", { class: "muted" }, "released") : h("span", { class: "muted" }, "unsigned")))),
        P.filter((p) => p.s0 === 4 && p.home === t).map((p) => h("tr", null, h("td", null, ovrEl(p.r)), h("td", null, p.n, " ", h("span", { class: "pos" }, p.pos)), h("td", { class: "muted" }, "NFL draft"))))),
        h("p", { class: "muted", style: { fontSize: "12px" } }, `Plus ${gradOf(t)} seniors out of eligibility.`))));
}

const intEl = (v) => h("span", { class: "int " + (v >= 65 ? "good" : v >= 35 ? "" : "bad"), title: "Interest in your program" }, v + "%");
function rivalRange(p, t) {
  const rg = Object.entries(p.offers).filter(([k]) => +k !== t).map(([k, o]) => offerRange(p, +k, o));
  if (!rg.length) return null;
  return `Rival offers: ${money(Math.min(...rg.map((r) => r[0])))} to ${money(Math.max(...rg.map((r) => r[1])))} (scouted ranges, ±15%). His ask is ${money(p.a)}.`;
}
const intLabel = (v) => v >= 80 ? "Very high" : v >= 65 ? "High" : v >= 45 ? "Medium" : v >= 25 ? "Low" : "Very low";

/* ---------- player modal ---------- */
function openPlayer(i) {
  const p = P[i], t = G.team;
  const box = $("#mbox"); box.innerHTML = "";
  const fromName = p.from >= 0 ? TEAMS[p.from].n : p.oname;
  const b = p.status === "P" ? battle(p) : [];
  const mine = p.offers[t];
  const g = groups(t)[p.g], n = DATA.starters[p.g];
  const rk = rankAt(t, p);
  const proj = p.t === t ? "" : rk <= n ? `Would start for you (#${rk} ${p.g}).` : `Would be #${rk} on your ${p.g} depth chart.`;
  const amt = h("input", { type: "number", min: "5", step: "5", value: mine ? mine.amt : p.a, style: { width: "110px" } });
  const role = h("select", null, Object.entries(ROLES).map(([k, v]) => h("option", { value: k, selected: (mine ? mine.role : rk <= n ? "S" : "R") === k }, v)));
  const projEl = h("div", { class: "muted", style: { fontSize: "13px", marginTop: "6px" } });
  const preview = () => {
    if (p.status !== "P") return;
    const keep = p.offers[t];
    p.offers[t] = { amt: +amt.value || 0, role: role.value, day: G.day };
    const bb = battle(p), k = bb.findIndex((r) => r.t === t), me = bb[k], insta = me.ok ? instaChance(p) : 0;
    if (keep) p.offers[t] = keep; else delete p.offers[t];
    projEl.textContent = !(+amt.value > 0) ? "" : me.broke ? `You only have ${money(Math.max(0, room(t)))} of cap room, so he couldn't sign.` : !me.ok ? "Under 60% of his ask: he won't consider it."
      : `At ${money(+amt.value)} (${(+amt.value / p.a).toFixed(2)}× his ask) you'd be at ${Math.round(me.pct * 100)}%, ${bb.length === 1 ? "the only offer so far" : `${k === 0 ? "leading" : "#" + (k + 1)} of ${bb.length}`}.${insta >= 0.05 && (!mine || +amt.value >= mine.amt * 1.1) ? ` About a ${Math.round(insta * 100)}% chance he commits on the spot.` : ""}`;
  };
  amt.addEventListener("input", preview); role.addEventListener("change", preview);
  box.append(h("div", null, 
    h("button", { class: "x", onclick: closeModal }, "×"),
    h("div", { class: "row" }, h("span", { style: { fontSize: "28px" } }, ovrEl(p.r)),
      h("div", null, h("h2", { style: { margin: 0 } }, p.n), h("div", { class: "muted" }, `${GROUP_NAME[p.pos]} · ${cls27(p)} · ${p.y} yr${p.y > 1 ? "s" : ""} left`, p.st ? ` · ${"★".repeat(p.st)} portal rating` : ""))),
    h("div", { class: "grid g4", style: { margin: "12px 0" } },
      stat(p.status === "R" ? "Team" : "From", h("span", { style: { fontSize: "16px" } }, p.status === "R" ? [logo(p.t), TEAMS[p.t].n] : [p.from >= 0 ? logo(p.from) : null, fromName])),
      stat(p.status === "R" ? "Salary" : "Asking", money(p.status === "R" ? p.sal : p.a), p.status === "P" ? "per season" : null),
      p.status === "P" ? stat("Decision", p.dd <= G.day ? "This week" : `Week ${p.dd}`, `entered ${dateOf(p.ed)}`) : null),
    proj ? h("p", null, proj, g[n - 1] && rk > n ? h("span", { class: "muted" }, ` Your current starters: ${g.slice(0, n).map((q) => `${q.n} (${q.r})`).join(", ")}.`) : null) : null,
    p.status === "P" ? h("div", null,
      h("h3", null, "His interest in you"),
      h("div", { class: "row", style: { marginBottom: "4px" } }, h("span", { style: { fontSize: "22px", fontWeight: 800 } }, intEl(interestPct(p, t))),
        h("span", null, intLabel(interestPct(p, t))), p.h ? h("span", { class: "muted" }, `· from ${p.h}`) : null),
      h("div", null, interestWhy(p, t).map(([txt, sgn]) => h("span", { class: "chip " + (sgn > 0 ? "good" : sgn < 0 ? "bad" : "") }, txt))),
      h("p", { class: "muted", style: { fontSize: "12px", margin: "6px 0 0" } }, "Before money: prestige, distance from home, playing time, fit, and recruiting effort. Early favorites: ",
        favorites(p, 5).map((f, k) => h("span", { style: { whiteSpace: "nowrap" } }, k ? ", " : "", logo(f.t), `${TEAMS[f.t].ab} ${f.pct}%`))),
      h("h3", { style: { marginTop: "14px" } }, "Recruiting battle"),
      b.length ? h("div", null,
        h("div", { class: "battle hdr muted" }, h("span"), h("span", null, "School"), h("span", null, "Offer"), h("span"), h("span", { class: "num" }, "Odds")),
        (mine ? topRows(b, 8) : b.slice(0, 8)).map((r) => { const rg = r.t === t ? null : offerRange(p, r.t, r.o); return h("div", { class: "battle" }, logo(r.t),
          h("span", null, TEAMS[r.t].n, r.t === t ? h("b", { class: "good" }, " (you)") : null, r.t === p.from ? h("span", { class: "muted" }, " · former") : null, p.vis[r.t] ? h("span", { class: "chip" }, "visited") : null, r.ok ? null : h("span", { class: "chip bad" }, r.broke ? "over your budget" : "lowball")),
          h("span", { class: "muted", style: { fontSize: "12px", whiteSpace: "nowrap" } }, r.t === t ? money(r.o.amt) : `${money(rg[0])}–${money(rg[1])}`),
          h("div", { class: "bar" + (r.t === t ? " me" : "") }, h("div", { style: { width: Math.round(r.pct * 100) + "%" } })), h("span", { class: "num" }, Math.round(r.pct * 100) + "%")); }),
        rivalRange(p, t) ? h("p", { class: "muted", style: { fontSize: "12px" } }, rivalRange(p, t)) : null)
        : h("p", { class: "muted" }, "No offers yet."),
      b.length > 8 ? h("p", { class: "muted" }, `+${b.length - 8} more schools`) : null,
      h("h3", { style: { marginTop: "14px" } }, mine ? `Your offer: ${money(mine.amt)} · ${ROLES[mine.role]}` : "Make an offer"),
      h("div", { class: "row" },
        h("div", { class: "field" }, h("label", null, "NIL per season ($K)"), amt),
        h("div", { class: "field" }, h("label", null, "Role promise"), role),
        h("button", { class: "btn pri", style: { alignSelf: "flex-end" }, onclick: () => makeOffer(p, +amt.value, role.value) }, (mine ? "Update" : "Offer") + ` · ${COST.offer} AP`),
        mine ? h("button", { class: "btn", style: { alignSelf: "flex-end" }, onclick: () => withdraw(p) }, "Withdraw") : null),
      projEl,
      (() => { const mi = b.find((r) => r.t === t), ri = b.find((r) => r.t !== t); return mi && ri ? h("div", { style: { marginTop: "8px" } }, compareEl(p, t, mi.o, ri.t, ri.o)) : null; })(),
      tacticsEl(p),
      h("p", { class: "muted", style: { fontSize: "12px", marginTop: "10px" } }, "Players weigh money against their asking price, playing time on your depth chart, your program's prestige, how hard you recruit them, and fit. The odds shown are the real odds. Offers under 60% of the ask are ignored. Rival offers are scouted ranges, not exact numbers."))
      : p.status === "R" && p.t === t ? retentionBlock(p) : p.status === "R" && p.t >= 0 ? tamperBlock(p) : null));
  $("#modal").classList.remove("hidden");
  preview();
}
function retentionBlock(p) {
  const rk = riskOf(p);
  const raise = h("input", { type: "number", step: "5", value: Math.max(Math.round(p.a * 1.25), p.sal + 5), style: { width: "110px" } });
  return h("div", null,
    rk ? h("div", null,
      h("h3", { style: { marginTop: "8px" } }, "Portal risk"),
      h("p", null, h("span", { class: "chip " + (rk === 2 ? "bad" : "acc") }, rk === 2 ? "⚠ High risk" : "Medium risk"),
        ` He might enter the portal before the window closes on ${dateOf(WINDOW_DAYS)}. His market value is ${money(p.a)}; you pay him ${money(p.sal)}.`),
      h("div", { class: "row" },
        h("button", { class: "btn", disabled: !!p.talk, onclick: () => retainTalk(p) }, "🗣 Sit down with him · 2 AP"),
        h("div", { class: "field" }, h("label", null, "Retention raise ($K/season)"), raise),
        h("button", { class: "btn pri", style: { alignSelf: "flex-end" }, onclick: () => retainRaise(p, +raise.value) }, "Offer raise · 1 AP")),
      h("p", { class: "muted", style: { fontSize: "12px" } }, "A sit-down works better if he starts for you. A raise works better the further above his market value it goes (1.5× is nearly certain), and the money counts against your budget either way."))
      : p.ret === 1 ? h("p", { class: "good" }, "🤝 Committed to staying.") : null,
    h("p", null, h("button", { class: "btn", onclick: () => { closeModal(); releasePlayer(p); } }, "Release player")));
}
function closeModal() { $("#modal").classList.add("hidden"); }
$("#modal").addEventListener("click", (e) => { if (e.target.id === "modal" && !DEC) closeModal(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeModal(); });

function gradOf(t) { return G.grad ? G.grad[t] || 0 : TEAMS[t].gr; }
function showOffseasonReport() {
  if (G.rep && G.year > 2027) return showYearReport();
  const t = G.team, T = TEAMS[t];
  const nfl = P.filter((p) => p.s0 === 4 && p.home === t).sort((a, b) => b.r - a.r);
  const out = P.filter((p) => p.from === t && p.status === "P").sort((a, b) => b.r - a.r);
  const hs = P.filter((p) => p.s0 === 2 && p.home === t).sort((a, b) => b.r - a.r);
  const box = $("#mbox"); box.innerHTML = "";
  box.append(h("div", null, h("button", { class: "x", onclick: closeModal }, "×"),
    h("div", { class: "row" }, logo(t, "lg"), h("h2", { style: { margin: 0 } }, `Welcome to ${T.n}, coach.`)),
    h("p", null, `It's ${dateOf(1)}, 2027 and the portal is open. Budget: `, h("b", null, money(budgetOf(t))), `. Committed: ${money(payroll(t))}. Room: `, h("b", null, money(room(t))), "."),
    h("h3", null, `Leaving (${out.length + nfl.length + T.gr} so far)`),
    h("p", null, out.length ? ["In the portal: ", out.map((p) => `${p.n} (${p.pos} ${p.r})`).join(", "), ". You can recruit them back, and they give their old school a small edge."] : "Nobody in the portal yet."),
    nfl.length ? h("p", null, "NFL draft: ", nfl.map((p) => `${p.n} (${p.pos} ${p.r})`).join(", ")) : null,
    h("p", { class: "muted" }, `${T.gr} seniors are out of eligibility.`),
    h("h3", null, `Arriving: ${hs.length} signees`),
    h("p", { class: "muted" }, hs.slice(0, 8).map((p) => `${p.n} (${p.pos} ${p.r})`).join(", ") + (hs.length > 8 ? "…" : "")),
    h("p", null, `The portal runs ${LAST_DAY} weeks and you get ${AP_PER_DAY} actions a week. Nobody commits until week ${FIRST_COMMIT}, so weeks 1 and 2 are for offers and recruiting. Offers cost ${COST.offer}, calls ${COST.call}, visits ${COST.visit}. More players will enter the portal until ${dateOf(WINDOW_DAYS)}, maybe some of yours.`),
    h("button", { class: "btn pri", onclick: () => { closeModal(); UI.tab = "board"; renderAll(); } }, "Go to the portal board →")));
  $("#modal").classList.remove("hidden");
}

// boot() is called at the end of season.js, once every script is loaded

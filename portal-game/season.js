/* Portal GM — phase 2: preseason cutdown, the 2027 season, conference title games, 12-team CFP.
   Game model (fit in game_build.py on the Sports Lab CFB power ratings): team rating in points =
   k * TeamOVR + b + coaching (AI teams only; you are the new coach). Margin ~ N(ratingDiff + HFA, sigma). */
"use strict";

const SEASON_START = Date.UTC(2027, 7, 28);   // Sat Aug 28, 2027 = week 1
const REG_GAMES = 12;
const ROUND_NAME = { 1: "CFP first round", 2: "CFP quarterfinal", 3: "CFP semifinal", 4: "National championship" };

/* ---------- small math ---------- */
function gauss() { let u = 0, v = 0; while (!u) u = rng(); while (!v) v = rng(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
function phi(x) { // standard normal CDF
  const t = 1 / (1 + 0.2316419 * Math.abs(x)), d = 0.3989423 * Math.exp(-x * x / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return x > 0 ? 1 - p : p;
}
const SCORES = [0, 3, 6, 7, 9, 10, 13, 14, 16, 17, 19, 20, 21, 23, 24, 26, 27, 28, 30, 31, 33, 34, 35, 37, 38, 41, 42, 44, 45, 48, 49, 51, 52, 55, 56, 59, 62, 63, 66, 70];
const snap = (x) => SCORES.reduce((b, s) => Math.abs(s - x) < Math.abs(b - x) ? s : b, 0);
const weekDate = (w) => new Date(SEASON_START + (364 * (G.year - 2027) + (w - 1) * 7) * 864e5).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

const sday = () => G.phase === "preseason" || !S() || !S().week ? 1099 : 1000 + S().week;

/* ---------- ratings ---------- */

function rating(t) {
  if (t < 0) return S().fcs;                              // FCS opponent
  const s = DATA.sim, co = t === G.team ? (G.chem || 0) : (TEAMS[t].co || 0);
  return s.k * teamOvr(t) + s.b + co;
}
const S = () => G.season;
const lastName = (n) => { const w = n.split(" ").filter((x) => !/^(jr\.?|sr\.?|ii|iii|iv|v)$/i.test(x)); return w[w.length - 1] || n; };
function expMargin(h, a, neutral) { return rating(h) - rating(a) + (neutral ? 0 : DATA.sim.hfa); }
function winProb(t, g) { const mu = expMargin(g.h, g.a, g.n); return g.h === t ? phi(mu / DATA.sim.sigma) : 1 - phi(mu / DATA.sim.sigma); }
const tname = (t, g) => t < 0 ? (g && g.f) || "FCS opponent" : TEAMS[t].n;
const tab = (t, g) => t < 0 ? "FCS" : TEAMS[t].ab;

/* ---------- preseason ---------- */
function startPreseason() {
  G.chem = chemOf(stacks());     // stacks among the starters you signed
  portalGrade();                 // lock in the portal grade before rosters change
  G.phase = "preseason";
  closeModal();
  // AI teams trim to 105: lowest-rated players outside their depth chart go first
  TEAMS.forEach((_, t) => { if (t !== G.team) cutTo(t, ROSTER_MAX); });
  buildSchedule();
  UI.tab = "pre";
  save(); renderAll();
}
function cutCandidates(t) {
  const g = groups(t), keep = new Set();
  for (const k of GROUPS) g[k].slice(0, DEPTH[k]).forEach((p) => keep.add(p));
  return rosters()[t].filter((p) => !keep.has(p)).sort((a, b) => a.r - b.r || b.sal - a.sal);
}
function cutTo(t, n) {
  const over = rosters()[t].length - n; if (over <= 0) return [];
  const cut = cutCandidates(t).slice(0, over);
  for (const p of cut) { setTeam(p, -1); p.status = "C"; p.sal = 0; }
  return cut;
}
function autoCutMine() {
  const cut = cutTo(G.team, ROSTER_MAX);
  if (cut.length) news(sday(), `✂️ Cut ${cut.length} reserves to get to ${ROSTER_MAX}: ${cut.slice(0, 6).map((p) => `${p.n} (${p.pos} ${p.r})`).join(", ")}${cut.length > 6 ? "…" : ""}`, true);
  save(); renderAll();
}

/* ---------- schedule ---------- */
/* Every season starts from a real slate (the 2026 regular season, then whatever you played last year) and trades opponents:
   if a plays b and c plays d, they can become a-d and c-b. Trades only happen between teams on the same level, so everyone keeps
   its real mix of conference, Power 4, Group of 5 and FCS games. Rivalries stay; other opponents rotate; non-conference games
   go to schools they've really played or that are close by. */
const pk = (a, b) => (a < b ? a + "-" + b : b + "-" + a);
let SX = null;                   // lookups built once from sched-data.json
function schedInfo() { return SX || (SX = { rival: new Set(SCHED.rival), late: new Set(SCHED.late), hist: SCHED.hist }); }
function matchCost(a, b, conf, last) {
  const x = schedInfo(), k = pk(a, b), n = x.hist[k] || 0, rep = last.has(k);
  if (conf) return (x.rival.has(k) ? -12 : 0) + (rep ? 1.5 : 0) + rng() * 1.5;
  const A = TEAMS[a], B = TEAMS[b];
  if (A.cf === B.cf && A.cf !== "FBS Independents") return 60;
  if (n >= 5) return -4;                                                    // annual non-conference rivalry
  const mi = miles(A.la, A.lo, B.la, B.lo);
  return (n ? 0.4 : 2.2 + mi / 350 + (A.lv === 1 && B.lv === 1 ? 1 : 0)) + mi / 900 + (rep ? 1.2 : 0) + rng() * 1.6;
}
function tradeOpponents(games, last) {
  const has = new Set(games.map((g) => pk(g.a, g.b))), memo = new Map();
  const cost = (a, b, c) => { const k = pk(a, b) + (c ? "c" : ""); if (!memo.has(k)) memo.set(k, matchCost(a, b, c, last)); return memo.get(k); };
  const pools = {}; for (const g of games) (pools[g.conf || ""] = pools[g.conf || ""] || []).push(g);
  for (const list of Object.values(pools)) {
    if (list.length < 2) continue;
    const N = list.length * 160;
    for (let it = 0; it < N; it++) {
      const g = list[Math.floor(rng() * list.length)], q = list[Math.floor(rng() * list.length)]; if (g === q) continue;
      const flip = rng() < 0.5, c = flip ? q.b : q.a, d = flip ? q.a : q.b, { a, b } = g;
      if (a === d || c === b || a === c || b === d || TEAMS[a].lv !== TEAMS[c].lv || TEAMS[b].lv !== TEAMS[d].lv) continue;
      const k1 = pk(a, d), k2 = pk(c, b); if (has.has(k1) || has.has(k2)) continue;
      const dc = cost(a, d, g.conf) + cost(c, b, g.conf) - cost(a, b, g.conf) - cost(c, d, g.conf), T = 1.5 * (1 - it / N);
      if (dc > 0 && !(T > 0.01 && rng() < Math.exp(-dc / T))) continue;
      has.delete(pk(a, b)); has.delete(pk(c, d)); has.add(k1); has.add(k2);
      g.b = d; q.a = c; q.b = b;
    }
  }
}
function slateOf(games) { return games.filter((g) => g.k === "R").map((g) => [g.h, g.a, g.conf ? 1 : 0]); }   // kept so next year can flip home and away
function buildSchedule() {
  const prev = G.slate || SCHED.base, last = new Set(), host = {};
  for (const [h, a] of prev) if (a >= 0) { last.add(pk(h, a)); host[pk(h, a)] = h; }
  const games = prev.filter((g) => g[1] >= 0).map(([a, b, c]) => ({ a, b, conf: c ? TEAMS[a].cf : null }));
  tradeOpponents(games, last);
  const allFcs = [...new Set(Object.values(SCHED.fcs).flat())];
  prev.filter((g) => g[1] < 0).forEach(([a]) => { const f = SCHED.fcs[a] || allFcs; games.push({ a, b: -1, conf: null, f: f[Math.floor(rng() * f.length)] }); });
  // weeks (1-14, 2 byes each): min-conflicts repair. Non-conference games lean early, conference games late.
  const NW = 14, occ = new Map(), key = (t, w) => t * 32 + w;
  const bump = (g, d) => { for (const t of [g.a, g.b]) if (t >= 0) occ.set(key(t, g.w), (occ.get(key(t, g.w)) || 0) + d); };
  const late = (g) => g.b >= 0 && schedInfo().late.has(pk(g.a, g.b));      // rivalry week
  const pen = (g, w) => late(g) ? (w === NW ? 0 : 0.9) : g.conf ? (w <= 3 ? 0.4 : 0) : (w <= 4 ? 0 : 0.15 + w * 0.01);
  for (const g of games) { g.w = late(g) ? NW : g.conf ? 4 + Math.floor(rng() * 11) : 1 + Math.floor(rng() * 4); bump(g, 1); }
  const clash = (g) => [g.a, g.b].some((t) => t >= 0 && occ.get(key(t, g.w)) > 1);
  for (let it = 0; it < 60000; it++) {
    const bad = games.filter(clash); if (!bad.length) break;
    const g = bad[Math.floor(rng() * bad.length)];
    if (it < 40000 && late(g) && rng() < 0.97) continue;                     // move the other game, not the rivalry
    bump(g, -1);
    let best = [], bc = 1e9;
    for (let w = 1; w <= NW; w++) {
      const c = [g.a, g.b].reduce((s, t) => s + (t >= 0 ? occ.get(key(t, w)) || 0 : 0), 0) + pen(g, w) + rng() * 0.05;
      if (c < bc - 1e-9) { bc = c; best = [w]; } else if (Math.abs(c - bc) < 1e-9) best.push(w);
    }
    g.w = rng() < 0.1 ? 1 + Math.floor(rng() * NW) : best[Math.floor(rng() * best.length)]; bump(g, 1);   // random walk escapes local minima
  }
  // home field: a repeat opponent returns the trip, a Power 4 school hosts a Group of 5 school, then even out the totals
  const homes = TEAMS.map(() => 0), out = [];
  for (const g of games) {
    const k = g.b < 0 ? null : pk(g.a, g.b), la = TEAMS[g.a].lv, lb = g.b < 0 ? 9 : TEAMS[g.b].lv;
    const buy = !g.conf && la !== lb && !(k in host && rng() < 0.25);
    g.home = g.b < 0 ? g.a : buy ? (la < lb ? g.a : g.b) : host[k] != null ? (host[k] === g.a ? g.b : g.a) : rng() < 0.5 ? g.a : g.b;
    g.fix = g.b < 0 || buy ? 2 : host[k] != null ? 1 : 0; homes[g.home]++;
  }
  const away = (g) => (g.home === g.a ? g.b : g.a), flipHome = (g) => { homes[g.home]--; g.home = away(g); homes[g.home]++; };
  const gap = (t) => Math.max(0, homes[t] - 7) + Math.max(0, 5 - homes[t]);
  for (let it = 0; it < 30000; it++) {
    const g = games[Math.floor(rng() * games.length)]; if (g.fix === 2) continue;
    const h = g.home, a = away(g), was = gap(h) + gap(a) + 0.12 * Math.abs(homes[h] - homes[a]); flipHome(g);
    if (gap(h) + gap(a) + 0.12 * Math.abs(homes[h] - homes[a]) + (g.fix ? 0.5 : 0) > was) flipHome(g); else if (g.fix) g.fix = 0;
  }
  for (const g of games) out.push({ w: g.w, h: g.home, a: away(g), n: 0, k: "R", conf: g.conf, f: g.f, hs: null, as: null });
  out.sort((x, y) => x.w - y.w);
  const lastReg = Math.max(...out.map((g) => g.w));
  G.season = { year: G.year, week: 0, lastReg, games: out, fcs: DATA.sim.k * 66 + DATA.sim.b, power: {}, ovrStart: {}, ccg: {}, champs: {}, field: null, done: false };
  TEAMS.forEach((_, t) => { S().power[t] = rating(t); S().ovrStart[t] = teamOvr(t); });
}

/* ---------- playing games ---------- */
function playGame(g) {
  const s = DATA.sim, mu = expMargin(g.h, g.a, g.n);
  let margin = mu + gauss() * s.sigma;
  const total = Math.max(17, 2 * s.avg + 0.25 * (rating(g.h) + rating(g.a) - 2 * (s.k * 80 + s.b)) + gauss() * 11);
  let hs = snap((total + margin) / 2), as = snap((total - margin) / 2);
  if (hs === as) { if (rng() < phi(mu / s.sigma)) hs += rng() < 0.6 ? 7 : 3; else as += rng() < 0.6 ? 7 : 3; g.ot = 1; }
  g.hs = hs; g.as = as;
  // in-season power: results move the needle, capped so blowouts don't run away
  const m = Math.max(-28, Math.min(28, hs - as)), d = 0.06 * (m - mu);
  if (g.h >= 0) S().power[g.h] += d;
  if (g.a >= 0) S().power[g.a] -= d;
}
function record(t, filter) {
  let w = 0, l = 0, cw = 0, cl = 0;
  for (const g of S().games) {
    if (g.hs == null || (g.h !== t && g.a !== t) || (filter && !filter(g))) continue;
    const won = (g.h === t) === (g.hs > g.as);
    if (won) w++; else l++;
    if (g.k === "R" && g.conf) { if (won) cw++; else cl++; }
  }
  return { w, l, cw, cl };
}
// Ranking = blend of team strength and résumé. A win counts more against a good opponent, a loss hurts more against a bad one.
let rkCache = { key: null, score: null, order: null };
function rankTable() {
  const s = S(), played = s.games.reduce((n, g) => n + (g.hs != null), 0), key = s.year + ":" + s.games.length + ":" + played;
  if (rkCache.key === key) return rkCache;
  const pw = s.power, ids = TEAMS.map((_, t) => t), mean = ids.reduce((a, t) => a + pw[t], 0) / ids.length;
  const q = (t) => (t < 0 ? s.fcs : pw[t]) - mean;
  const res = ids.map(() => 0);
  for (const g of s.games) {
    if (g.hs == null) continue;
    const w = g.hs > g.as ? g.h : g.a, l = g.hs > g.as ? g.a : g.h;
    if (w >= 0) res[w] += 2.4 + 0.13 * q(l);
    if (l >= 0) res[l] += -4.2 + 0.09 * q(w);
  }
  const score = ids.map((t) => 0.7 * (pw[t] - mean) + res[t] + (s.champs[t] ? 3 : 0));
  rkCache = { key, score, order: ids.slice().sort((a, b) => score[b] - score[a]) };
  return rkCache;
}
function rankScore(t) { return rankTable().score[t]; }
function top25() { return rankTable().order.slice(0, 25); }
function rankOf(t) { return rankTable().order.indexOf(t) + 1; }
const rk = (t) => { const r = t >= 0 ? rankOf(t) : 99; return r <= 25 ? `#${r} ` : ""; };

function standings(cf) {
  return TEAMS.map((t, i) => ({ i, t })).filter((x) => x.t.cf === cf).map((x) => ({ i: x.i, ...record(x.i) }))
    .sort((a, b) => (b.cw / Math.max(1, b.cw + b.cl)) - (a.cw / Math.max(1, a.cw + a.cl)) || (b.w - a.w) || rankScore(b.i) - rankScore(a.i));
}

function playWeek() {
  const s = S(); if (s.done) return;
  const w = s.week + 1;
  if (w <= s.lastReg) {
    for (const g of s.games) if (g.w === w && g.hs == null) playGame(g);
    s.week = w;
    reportWeek(w);
    if (w === s.lastReg) setupChampionships();
  } else if (s.stage === "ccg") {
    for (const g of s.games) if (g.k === "C" && g.hs == null) { playGame(g); const win = g.hs > g.as ? g.h : g.a; S().champs[win] = g.conf; }
    s.week = w; reportWeek(w);
    setupPlayoff();
  } else if (s.stage && s.stage.startsWith("cfp")) {
    const round = +s.stage.slice(3);
    for (const g of s.games) if (g.k === "P" && g.r === round && g.hs == null) playGame(g);
    s.week = w; reportWeek(w);
    advanceBracket(round);
  }
  save(); renderAll();
}
function simTo(stop) { window.__skip = true; let guard = 0; while (!S().done && guard++ < 30 && !stop()) playWeek(); window.__skip = false; save(); renderAll(); }

function setupChampionships() {
  const s = S(); s.stage = "ccg";
  const w = s.lastReg + 1;
  for (const cf of new Set(TEAMS.map((t) => t.cf))) {
    if (cf === "FBS Independents") continue;
    const st = standings(cf);
    if (st.length < 2) continue;
    const [a, b] = st;
    s.games.push({ w, h: a.i, a: b.i, n: 1, k: "C", conf: cf, hs: null, as: null, lbl: `${cf} Championship` });
  }
  news(sday(), "Conference championship matchups are set.", false);
}
function setupPlayoff() {
  const s = S(); s.stage = "cfp1";
  rkCache.key = null;
  const order = rankTable().order;
  const champs = order.filter((t) => s.champs[t]).slice(0, 5);
  const field = [...champs]; for (const t of order) { if (field.length >= 12) break; if (!field.includes(t)) field.push(t); }
  field.sort((a, b) => order.indexOf(a) - order.indexOf(b));       // straight seeding by ranking
  s.field = field;
  const w = s.lastReg + 2;
  [[4, 11], [5, 10], [6, 9], [7, 8]].forEach(([x, y]) => s.games.push({ w, h: field[x], a: field[y], n: 0, k: "P", r: 1, hs: null, as: null, seeds: [x + 1, y + 1], lbl: ROUND_NAME[1] }));
  const mine = field.indexOf(G.team);
  news(sday(), mine >= 0 ? `🏈 You're in the College Football Playoff as the #${mine + 1} seed!` : "The 12-team playoff field is set. You're not in it.", true);
}
function winnerOf(g) { return g.hs > g.as ? g.h : g.a; }
function advanceBracket(round) {
  const s = S(), f = s.field, w = s.week + 1;
  const res = s.games.filter((g) => g.k === "P" && g.r === round);
  if (round === 1) {
    const r1 = (x) => winnerOf(res.find((g) => g.seeds[0] === x));
    [[1, 8], [2, 7], [3, 6], [4, 5]].forEach(([top, x]) => s.games.push({ w, h: f[top - 1], a: r1(x), n: 1, k: "P", r: 2, hs: null, as: null, lbl: ROUND_NAME[2] }));
    s.stage = "cfp2";
  } else if (round === 2) {
    const [a, b, c, d] = res.map(winnerOf);
    s.games.push({ w, h: a, a: d, n: 1, k: "P", r: 3, hs: null, as: null, lbl: ROUND_NAME[3] }, { w, h: b, a: c, n: 1, k: "P", r: 3, hs: null, as: null, lbl: ROUND_NAME[3] });
    s.stage = "cfp3";
  } else if (round === 3) {
    const [a, b] = res.map(winnerOf);
    s.games.push({ w, h: a, a: b, n: 1, k: "P", r: 4, hs: null, as: null, lbl: ROUND_NAME[4] });
    s.stage = "cfp4";
  } else {
    s.champion = winnerOf(res[0]); s.done = true; s.stage = "final"; G.phase = "final";
    news(sday(), s.champion === G.team ? "🏆 NATIONAL CHAMPIONS!" : `${TEAMS[s.champion].n} wins the national championship.`, s.champion === G.team);
    onSeasonEnd();
    UI.tab = "final";
  }
}
function reportWeek(w) {
  const g = S().games.find((x) => x.w === w && (x.h === G.team || x.a === G.team));
  if (!g) return;
  const home = g.h === G.team, us = home ? g.hs : g.as, them = home ? g.as : g.hs, o = home ? g.a : g.h;
  const r = record(G.team), fd = onMyGame(g, us, them, o);
  news(sday(), `${us > them ? "✅ W" : "❌ L"} ${us}-${them} ${home ? "vs" : "at"} ${tname(o, g)}${g.lbl ? ` (${g.lbl})` : ""}${g.ot ? " (OT)" : ""}. Now ${r.w}-${r.l}. Fans ${fd >= 0 ? "+" : "−"}${Math.abs(fd)}.`, true);
}
function goalResult() {
  const r = record(G.team), s = S(), inCFP = s.field && s.field.includes(G.team);
  const won = s.champion === G.team;
  const res = { natty: won, playoff: !!inCFP, eight: r.w >= 8, winning: r.w > r.l, rebuild: r.w >= 3 }[G.goal];
  return { hit: !!res, r, inCFP, won };
}

/* ---------- grades ---------- */
const LETTERS = [[1.5, "A+"], [1.0, "A"], [0.6, "A-"], [0.3, "B+"], [0, "B"], [-0.3, "B-"], [-0.6, "C+"], [-1.0, "C"], [-1.4, "C-"], [-1.8, "D"], [-1e9, "F"]];
const letter = (z) => LETTERS.find(([c]) => z >= c)[1];
const gradeCls = (g) => g[0] === "A" ? "good" : g[0] === "B" ? "acc" : g[0] === "C" ? "muted" : "bad";
function ols(X, y) {            // tiny normal-equations solver
  const k = X[0].length, A = Array.from({ length: k }, () => Array(k + 1).fill(0));
  X.forEach((r, n) => { for (let i = 0; i < k; i++) { A[i][k] += r[i] * y[n]; for (let j = 0; j < k; j++) A[i][j] += r[i] * r[j]; } });
  for (let i = 0; i < k; i++) { let p = i; for (let r = i + 1; r < k; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r; [A[i], A[p]] = [A[p], A[i]];
    for (let r = 0; r < k; r++) if (r !== i) { const f = A[r][i] / A[i][i]; for (let c = i; c <= k; c++) A[r][c] -= f * A[i][c]; } }
  return A.map((r, i) => r[k] / r[i]);
}
// Portal grade: Team OVR gained vs what an AI team with your starting roster and budget gained this cycle. Frozen when the window closes.
function portalGrade() {
  if (G.pgrade) return G.pgrade;
  const t = G.team, ids = TEAMS.map((_, i) => i).filter((i) => i !== t);
  // expectation uses your budget, capped at the range real programs have (a custom $50M budget is graded like the biggest real one)
  const lo = Math.min(...ids.map(budgetOf)), hi = Math.max(...ids.map(budgetOf));
  const row = (i) => [1, G.ovr0[i], Math.log(clamp(budgetOf(i), lo, hi))], d = (i) => teamOvr(i) - G.ovr0[i];
  const beta = ols(ids.map(row), ids.map(d));
  const pred = (i) => row(i).reduce((s, v, j) => s + v * beta[j], 0);
  const sd = Math.sqrt(ids.reduce((s, i) => s + (d(i) - pred(i)) ** 2, 0) / (ids.length - 3)) || 1;
  const got = d(t), exp = pred(t), z = (got - exp) / sd;
  const better = ids.filter((i) => d(i) > got).length + 1, cs = classScores()[t];
  const g = { grade: letter(z), z: +z.toFixed(2), got: +got.toFixed(1), exp: +exp.toFixed(1), deltaRank: better, classRank: cs.rank };
  if (G.done) G.pgrade = g;
  return g;
}
function seasonGrade() {
  const t = G.team, s = S(), reg = myGames().filter((g) => g.k === "R");
  const E = reg.reduce((a, g) => a + winProb(t, g), 0), sd = Math.sqrt(reg.reduce((a, g) => { const p = winProb(t, g); return a + p * (1 - p); }, 0)) || 1;
  const W = record(t, (g) => g.k === "R").w, gr = goalResult();
  const ccg = s.games.find((g) => g.k === "C" && (g.h === t || g.a === t)), confChamp = ccg && winnerOf(ccg) === t;
  const cfpWins = s.games.filter((g) => g.k === "P" && (g.h === t || g.a === t) && g.hs != null && winnerOf(g) === t).length;
  const why = [[`${W} regular-season wins vs ${E.toFixed(1)} projected`, (W - E) / sd]];
  why.push([gr.hit ? "Hit your goal" : "Missed your goal", gr.hit ? 0.6 : -0.6]);
  if (confChamp) why.push([`Won the ${ccg.lbl}`, 0.4]);
  if (gr.inCFP) why.push(["Made the playoff", 0.3]);
  if (cfpWins) why.push([`${cfpWins} playoff win${cfpWins > 1 ? "s" : ""}`, 0.4 * cfpWins]);
  const z = why.reduce((a, [, v]) => a + v, 0);
  return { grade: gr.won ? "A+" : letter(z), why, E, W };
}
function gradeCard(title, g, lines) {
  return h("div", { class: "panel gradecard" },
    h("div", { class: "letter " + gradeCls(g) }, g),
    h("div", null, h("h3", { style: { margin: "0 0 4px" } }, title), h("ul", null, lines.map((l) => h("li", null, l)))));
}
function portalGradeCard() {
  const g = portalGrade(), sign = (v) => (v > 0 ? "+" : v < 0 ? "−" : "±") + Math.abs(v).toFixed(1);
  return gradeCard("Portal grade", g.grade, [
    `Team OVR ${sign(g.got)}, #${g.deltaRank} of ${TEAMS.length} in the country`,
    `A team with your starting roster and budget would expect ${sign(g.exp)}`,
    `Portal class #${g.classRank}`,
  ]);
}
function seasonGradeCard() {
  const g = seasonGrade(), sign = (v) => (v >= 0 ? "+" : "−") + Math.abs(v).toFixed(1);
  return gradeCard("Season grade", g.grade, g.why.map(([l, v]) => h("span", null, l, " ", h("span", { class: v >= 0 ? "good" : "bad" }, `(${sign(v)})`))));
}

/* ---------- views ---------- */
function renderSeason() {
  renderSeasonHud();
  const app = $("#app"); app.innerHTML = "";
  const tabs = G.phase === "preseason" ? [["pre", "Preseason"], ["sched", "Schedule"], ["roster", "My roster"], ["league", "League"], ["summary", "Offseason recap"]]
    : [["sched", "Season"], ["top25", "Top 25"], ["stand", "Standings"], ["cfp", "Playoff"], ["roster", "My roster"], ["summary", "Offseason recap"]];
  if (G.phase === "final") tabs.unshift(["final", "Season recap"]);
  if (!tabs.find(([k]) => k === UI.tab)) UI.tab = tabs[0][0];
  app.append(h("div", { class: "tabs" }, tabs.map(([k, n]) => h("button", { class: UI.tab === k ? "on" : "", onclick: () => { UI.tab = k; renderAll(); } }, n)),
    h("span", { style: { marginLeft: "auto" } }), h("button", { class: "btn sm", onclick: resetGame }, "New game")));
  const v = { pre: viewPreseason, sched: viewSchedule, top25: viewTop25, stand: viewStandings, cfp: viewPlayoff, final: viewFinal, roster: viewRoster, league: viewLeague, summary: viewSummary }[UI.tab];
  app.append(v());
}
function renderSeasonHud() {
  const hud = $("#hud"); hud.innerHTML = "";
  const s = S(), r = record(G.team);
  const label = G.phase === "preseason" ? "Preseason" : s.done ? "Season over" : s.week < s.lastReg ? `Week ${s.week + 1} next` : s.stage === "ccg" ? "Championship week" : ROUND_NAME[+String(s.stage).slice(3)] || "";
  const next = G.phase === "preseason" ? null : nextLabel();
  hud.append(
    h("div", { class: "row" }, logo(G.team), h("b", null, TEAMS[G.team].n)),
    h("div", null, h("span", { class: "k" }, `${G.year} season`), h("span", { class: "v" }, label)),
    h("div", null, h("span", { class: "k" }, "Record"), h("span", { class: "v" }, `${r.w}-${r.l}`, r.cw + r.cl ? h("span", { class: "muted" }, ` (${r.cw}-${r.cl})`) : "")),
    h("div", null, h("span", { class: "k" }, "Rank"), h("span", { class: "v" }, rankOf(G.team) <= 25 ? `#${rankOf(G.team)}` : "NR")),
    h("div", null, h("span", { class: "k" }, "Team OVR"), h("span", { class: "v" }, teamOvr(G.team))),
    ...careerHud(),
    next ? h("button", { class: "btn pri", onclick: playWeek }, next) : h("span"));
}
function nextLabel() {
  const s = S(); if (s.done) return null;
  if (s.week < s.lastReg) return `Play week ${s.week + 1} ▸`;
  if (s.stage === "ccg") return "Play championship week ▸";
  return `Play ${ROUND_NAME[+s.stage.slice(3)]} ▸`;
}
function myGames() { return S().games.filter((g) => g.h === G.team || g.a === G.team).sort((a, b) => a.w - b.w); }
function gameRow(g, t) {
  const home = g.h === t, o = home ? g.a : g.h, p = winProb(t, g);
  const played = g.hs != null, us = home ? g.hs : g.as, them = home ? g.as : g.hs;
  return h("tr", { class: played ? "" : "" },
    h("td", { class: "muted" }, g.k === "R" ? `Wk ${g.w}` : g.k === "C" ? "CCG" : `CFP`),
    h("td", { class: "muted hide-sm" }, weekDate(g.w)),
    h("td", null, g.n ? "vs " : home ? "vs " : "at ", o >= 0 ? logo(o) : null, h("span", { class: "muted" }, rk(o)), tname(o, g), g.conf && g.k === "R" ? h("span", { class: "chip" }, "conf") : null, g.lbl ? h("span", { class: "chip acc" }, g.lbl) : null),
    h("td", { class: "num" }, played ? h("b", { class: us > them ? "good" : "bad" }, `${us > them ? "W" : "L"} ${us}-${them}${g.ot ? " OT" : ""}`) : h("span", { class: p >= 0.5 ? "good" : "bad" }, `${Math.round(p * 100)}%`)),
    h("td", { class: "num muted hide-sm", title: "Projected line" }, played ? "" : (() => { const m = home ? expMargin(g.h, g.a, g.n) : -expMargin(g.h, g.a, g.n); return (m >= 0 ? "−" : "+") + Math.abs(m).toFixed(1); })()));
}
function withByes(games) {
  const reg = new Set(games.filter((g) => g.k === "R").map((g) => g.w)), out = [];
  for (let w = 1; w <= S().lastReg; w++) { const g = games.find((x) => x.k === "R" && x.w === w); out.push(g || { bye: 1, w }); }
  return out.concat(games.filter((g) => g.k !== "R"));
}
// Projected regular-season wins if your Team OVR were `ovr` instead of what it is now (same schedule, same opponents)
function projWinsAt(ovr) {
  const shift = DATA.sim.k * (ovr - teamOvr(G.team)), sg = DATA.sim.sigma;
  // ratings don't move with results, so this is the true preseason projection even after games are played
  return myGames().filter((g) => g.k === "R").reduce((s, g) => {
    const mu = (g.h === G.team ? 1 : -1) * expMargin(g.h, g.a, g.n) + shift;
    return s + phi(mu / sg);
  }, 0);
}
function portalImpact() {
  const o0 = G.ovr0[G.team], o1 = teamOvr(G.team), w0 = projWinsAt(o0), w1 = projWinsAt(o1);
  // Jan 4 rank among everyone's Jan 4 rosters; now among everyone's current rosters
  const r0 = 1 + TEAMS.filter((_, i) => i !== G.team && G.ovr0[i] > o0).length, r1 = 1 + TEAMS.filter((_, i) => i !== G.team && teamOvr(i) > o1).length;
  return { o0, o1, w0, w1, r0, r1 };
}
function impactPanel(compact) {
  const x = portalImpact(), dw = x.w1 - x.w0, dO = Math.round((x.o1 - x.o0) * 10) / 10;
  const cls = dw > 0.05 ? "good" : dw < -0.05 ? "bad" : "muted", sign = (v, d = 1) => (v > 0 ? "+" : v < 0 ? "−" : "±") + Math.abs(v).toFixed(d);
  const line = h("div", { class: "impact" },
    h("div", null, h("div", { class: "k" }, "Team OVR"), h("div", { class: "v" }, `${x.o0} → ${x.o1}`), h("div", { class: cls }, `${sign(dO)} · roster #${x.r0} → #${x.r1}`)),
    h("div", null, h("div", { class: "k" }, "Projected wins"), h("div", { class: "v" }, `${x.w0.toFixed(1)} → ${x.w1.toFixed(1)}`), h("div", { class: cls }, `${sign(dw)} wins`)),
    h("div", null, h("div", { class: "k" }, "Per game"), h("div", { class: "v" }, `${sign(DATA.sim.k * dO)} pts`), h("div", { class: "muted" }, "vs the Jan 4 roster")));
  if (compact) return line;
  return h("div", { class: "panel", style: { marginTop: "14px" } },
    h("h3", null, "Your portal's impact"),
    line,
    h("p", { class: "muted", style: { fontSize: "12px", margin: "8px 0 0" } },
      `Same ${REG_GAMES}-game schedule, played with the roster you had when the portal opened on Jan 4 vs the one you have now. Departures count against you, so holding even is a win if your starters were walking out.`));
}
function projWins() { return myGames().filter((g) => g.k === "R").reduce((s, g) => s + (g.hs != null ? ((g.h === G.team) === (g.hs > g.as) ? 1 : 0) : winProb(G.team, g)), 0); }

function viewPreseason() {
  const t = G.team, n = rosters()[t].length, over = n - ROSTER_MAX, goal = GOALS.find((g) => g.id === G.goal);
  const g = groups(t);
  const pre = rankOf(t);
  return h("div", null,
    h("div", { class: "grid g4" },
      stat("Team OVR", teamOvr(t), `#${[...TEAMS.keys()].sort((a, b) => teamOvr(b) - teamOvr(a)).indexOf(t) + 1} roster in the country`),
      stat("Preseason rank", pre <= 25 ? `#${pre}` : "Unranked", `rating ${rating(t).toFixed(1)} pts vs avg`),
      stat("Projected wins", projWins().toFixed(1), `of ${REG_GAMES} regular-season games`),
      stat("Goal", goal.name, "")),
    stakesPanel(),
    impactPanel(),
    (() => { const holes = GROUPS.filter((k) => g[k].length < DATA.starters[k]);
      return holes.length ? h("div", { class: "panel", style: { marginTop: "14px", borderColor: "var(--bad)" } },
        h("h3", null, "⚠️ Empty starting spots"),
        h("p", { style: { margin: 0 } }, holes.map((k) => `${k}: ${DATA.starters[k] - g[k].length} missing`).join(" · "), ". A walk-on rated 45 starts there, which drags your Team OVR down. The portal is closed, so this is the roster you play with.")) : null; })(),
    h("div", { class: "panel", style: { marginTop: "14px" } },
      h("h3", null, "Roster cutdown"),
      over > 0 ? h("div", null,
        h("p", null, h("b", { class: "bad" }, `${n} players: cut ${over} to get to ${ROSTER_MAX}.`), " Cuts before the season are free (no dead money). Auto-cut drops your lowest-rated reserves, never anyone on the depth chart."),
        h("div", { class: "row" }, h("button", { class: "btn pri", onclick: autoCutMine }, `Auto-cut ${over} reserves`), h("button", { class: "btn", onclick: () => { UI.tab = "roster"; renderAll(); } }, "Choose cuts on My roster")),
        h("p", { class: "muted", style: { fontSize: "12px" } }, "Auto-cut would drop: " + cutCandidates(t).slice(0, over).map((p) => `${p.n} (${p.pos} ${p.r})`).join(", ")))
        : h("p", { class: "good" }, `✓ ${n} players. You're at or under the ${ROSTER_MAX} limit.`)),
    h("div", { class: "panel", style: { marginTop: "14px" } },
      h("h3", null, "Depth chart (starters, set by rating)"),
      h("div", { class: "depthmini" }, GROUPS.map((k) => h("div", null, h("b", null, k), " ", g[k].slice(0, DATA.starters[k]).map((p) => h("span", { class: "chip", style: { cursor: "pointer" }, onclick: () => openPlayer(p.i) }, `${lastName(p.n)} ${p.r}`)))))),
    h("div", { class: "row", style: { marginTop: "16px" } },
      h("button", { class: "btn pri big", disabled: over > 0, onclick: () => { G.phase = "season"; UI.tab = "sched"; career().fans0 = career().fans; news(sday(), `The ${G.year} season kicks off.`, false); save(); renderAll(); } }, over > 0 ? `Cut ${over} more to start the season` : `Kick off the ${G.year} season →`),
      h("button", { class: "btn", onclick: () => { UI.tab = "sched"; renderAll(); } }, "See your schedule")));
}
function viewSchedule() {
  const s = S(), games = myGames(), r = record(G.team);
  const next = games.find((g) => g.hs == null);
  return h("div", null, G.phase === "season" && !s.done ? goalTracker() : null, h("div", { class: "grid g2", style: { alignItems: "start" } },
    h("div", { class: "panel" },
      h("div", { class: "row", style: { justifyContent: "space-between" } }, h("h3", { style: { margin: 0 } }, `Your ${G.year} schedule · ${r.w}-${r.l}`), h("span", { class: "muted" }, `Projected ${projWins().toFixed(1)} regular-season wins`)),
      h("table", { class: "sched", style: { marginTop: "8px" } }, h("tbody", null, withByes(games).map((g) => g.bye ? h("tr", { class: "bye" }, h("td", { class: "muted" }, `Wk ${g.w}`), h("td", { class: "muted hide-sm" }, weekDate(g.w)), h("td", { class: "muted", colspan: 3 }, "Bye week")) : gameRow(g, G.team)))),
      G.phase === "season" && !s.done ? h("div", { class: "row", style: { marginTop: "12px" } },
        h("button", { class: "btn pri", onclick: playWeek }, nextLabel()),
        s.week < s.lastReg ? h("button", { class: "btn", onclick: () => simTo(() => S().week >= S().lastReg) }, "Sim regular season") : null,
        h("button", { class: "btn", onclick: () => simTo(() => false) }, "Sim to the end")) : null,
      next && G.phase === "season" ? h("p", { class: "muted", style: { fontSize: "12px" } }, `Win % comes from the two teams' ratings (${DATA.sim.k.toFixed(1)} points per Team OVR point) plus ${DATA.sim.hfa.toFixed(0)} for home field. Any single game can swing ${Math.round(DATA.sim.sigma)} points either way.`) : null),
    h("div", { class: "panel" }, h("h3", null, "News"), newsList(40))));
}
function viewTop25() {
  const s = S();
  return h("div", { class: "panel" },
    h("h3", null, s.week === 0 ? "Preseason Top 25" : `Top 25 after week ${Math.min(s.week, s.lastReg)}${s.week > s.lastReg ? " (postseason)" : ""}`),
    h("table", null, h("thead", null, h("tr", null, h("th", null, "#"), h("th", null, "Team"), h("th", { class: "num" }, "Record"), h("th", { class: "num hide-sm" }, "OVR"), h("th", { class: "num" }, "Rating"))),
      h("tbody", null, top25().map((t, i) => { const r = record(t); return h("tr", { class: t === G.team ? "mine" : "" },
        h("td", null, i + 1), h("td", null, logo(t), TEAMS[t].n, S().champs[t] ? h("span", { class: "chip acc" }, "champ") : null, h("span", { class: "muted hide-sm" }, " " + TEAMS[t].cf)),
        h("td", { class: "num" }, `${r.w}-${r.l}`), h("td", { class: "num hide-sm" }, teamOvr(t)), h("td", { class: "num" }, S().power[t].toFixed(1))); }))),
    rankOf(G.team) > 25 ? h("p", { class: "muted" }, `${TEAMS[G.team].n} is #${rankOf(G.team)}.`) : null);
}
function viewStandings() {
  UI.conf = UI.conf || TEAMS[G.team].cf;
  const confs = [...new Set(TEAMS.map((t) => t.cf))].filter((c) => c !== "FBS Independents").sort();
  const st = standings(UI.conf);
  return h("div", { class: "panel" },
    h("div", { class: "filters" }, h("select", { onchange: (e) => { UI.conf = e.target.value; renderAll(); } }, confs.map((c) => h("option", { value: c, selected: c === UI.conf }, c)))),
    h("table", null, h("thead", null, h("tr", null, h("th", null, "Team"), h("th", { class: "num" }, "Conf"), h("th", { class: "num" }, "Overall"), h("th", { class: "num hide-sm" }, "OVR"), h("th", { class: "num" }, "Rank"))),
      h("tbody", null, st.map((x) => h("tr", { class: x.i === G.team ? "mine" : "" }, h("td", null, logo(x.i), TEAMS[x.i].n, S().champs[x.i] ? h("span", { class: "chip acc" }, "champ") : null),
        h("td", { class: "num" }, `${x.cw}-${x.cl}`), h("td", { class: "num" }, `${x.w}-${x.l}`), h("td", { class: "num hide-sm" }, teamOvr(x.i)), h("td", { class: "num" }, rankOf(x.i) <= 25 ? "#" + rankOf(x.i) : "—"))))));
}
function viewPlayoff() {
  const s = S();
  if (!s.field) {
    const order = rankTable().order;
    return h("div", { class: "panel" }, h("h3", null, "If the playoff started today"),
      h("p", { class: "muted" }, "12 teams: the 5 highest-ranked conference champions plus the next 7 highest-ranked teams, seeded straight by ranking. Seeds 1-4 get byes; first-round games are on the higher seed's campus."),
      h("ol", null, order.slice(0, 12).map((t) => h("li", { class: t === G.team ? "good" : "" }, logo(t), `${TEAMS[t].n} (${record(t).w}-${record(t).l})`))),
      !order.slice(0, 12).includes(G.team) ? h("p", null, `You're #${rankOf(G.team)}: the cut line is #12 for now (5 spots are saved for conference champions).`) : null);
  }
  const rounds = [1, 2, 3, 4].map((r) => s.games.filter((g) => g.k === "P" && g.r === r));
  const seed = (t) => s.field.indexOf(t) + 1;
  const cell = (g) => h("div", { class: "bk" }, [g.h, g.a].map((t, k) => { const sc = k ? g.as : g.hs, won = g.hs != null && winnerOf(g) === t;
    return h("div", { class: "bt" + (won ? " w" : "") + (t === G.team ? " me" : "") }, h("span", { class: "muted" }, seed(t) + " "), logo(t), TEAMS[t].ab, h("span", { class: "num" }, sc == null ? "" : sc)); }));
  return h("div", { class: "panel" },
    h("h3", null, `${G.year} College Football Playoff`),
    h("p", { class: "muted", style: { fontSize: "12px" } }, "Byes: ", s.field.slice(0, 4).map((t, i) => `${i + 1}. ${TEAMS[t].n}`).join(" · ")),
    h("div", { class: "bracket" }, rounds.map((gs, i) => h("div", { class: "col" }, h("div", { class: "rn" }, ROUND_NAME[i + 1]),
      gs.length ? gs.map(cell) : i === 1 ? [[1, "8/9"], [2, "7/10"], [3, "6/11"], [4, "5/12"]].map(([sd, w]) => { const t = s.field[sd - 1];
        return h("div", { class: "bk" }, h("div", { class: "bt" + (t === G.team ? " me" : "") }, h("span", { class: "muted" }, sd + " "), logo(t), TEAMS[t].ab, h("span")), h("div", { class: "bt muted" }, h("span"), h("span"), `Winner ${w}`, h("span"))); })
        : h("div", { class: "muted", style: { fontSize: "12px" } }, "TBD")))),
    s.champion != null ? h("p", { style: { marginTop: "12px", fontSize: "18px" } }, "🏆 ", logo(s.champion), h("b", null, `${TEAMS[s.champion].n} wins the national championship.`)) : null);
}
function viewFinal() {
  const s = S(), t = G.team, gr = goalResult(), r = gr.r, goal = GOALS.find((x) => x.id === G.goal);
  const st = standings(TEAMS[t].cf), place = st.findIndex((x) => x.i === t) + 1;
  const ccg = s.games.find((g) => g.k === "C" && (g.h === t || g.a === t));
  const cfp = s.games.filter((g) => g.k === "P" && (g.h === t || g.a === t));
  const lastCfp = cfp[cfp.length - 1];
  const cfpLine = !gr.inCFP ? "Missed the playoff" : gr.won ? "🏆 Won the national championship" : `Lost in the ${lastCfp ? lastCfp.lbl : "playoff"}`;
  return h("div", null,
    overBanner(),
    h("div", { class: "panel endcard" }, logo(t, "lg"),
      h("h1", null, gr.won ? "NATIONAL CHAMPIONS" : `${TEAMS[t].n}: ${r.w}-${r.l}`),
      h("p", { class: "sub", style: { margin: "0 auto" } }, `${r.cw}-${r.cl} in the ${TEAMS[t].cf} (${place}${["th", "st", "nd", "rd"][place] || "th"})${ccg ? ` · ${winnerOf(ccg) === t ? "won" : "lost"} the ${ccg.lbl}` : ""} · ${cfpLine} · final rank ${rankOf(t) <= 25 ? "#" + rankOf(t) : "unranked"}`),
      h("div", { style: { maxWidth: "620px", margin: "18px auto 0", textAlign: "left" } }, seasonGradeCard()),
      h("div", { style: { fontSize: "20px", fontWeight: 800, marginTop: "14px" } }, gr.hit ? "✅ Goal met: " : "❌ Goal missed: ", goal.name),
      verdictPanel(),
      h("div", { class: "panel", style: { maxWidth: "620px", margin: "14px auto 0", textAlign: "left" } }, h("h3", null, "What the portal was worth"), impactPanel(true),
        h("p", { class: "muted", style: { fontSize: "12px", margin: "8px 0 0" } }, `Projected regular-season wins before kickoff. You won ${r.w - (S().games.filter((g) => g.k !== "R" && (g.h === t || g.a === t) && winnerOf(g) === t).length)} in the regular season.`)),
      !G.over && G.verdict && G.verdict.revealed ? h("button", { class: "btn pri big", style: { marginTop: "16px" }, onclick: openNextYear }, `Start year ${career().year + 1}: the ${G.year + 1} offseason →`) : null),
    h("div", { class: "grid g2", style: { marginTop: "14px", alignItems: "start" } },
      h("div", { class: "panel" }, h("h3", null, "Your season"), h("table", { class: "sched" }, h("tbody", null, myGames().map((g) => gameRow(g, t))))),
      h("div", { class: "panel" }, h("h3", null, "Final Top 25"), h("table", null, h("tbody", null, top25().map((x, i) => h("tr", { class: x === t ? "mine" : "" }, h("td", null, i + 1), h("td", null, logo(x), TEAMS[x].n), h("td", { class: "num" }, `${record(x).w}-${record(x).l}`))))))));
}

// boot() is called at the end of career.js, the last script loaded

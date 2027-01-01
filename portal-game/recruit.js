/* Portal GM — how recruits decide, and what you can do about it.
   - The odds you see are the odds used: a decision is one draw from the battle percentages.
   - Every player you have an offer out to gets a decision-day popup, with one last chance to raise the offer.
   - Strong offers and recruiting work can close a player on the spot, or make him commit early.
   - Each player has one thing he cares about most. Tactics that hit it work better.
   - Stacks: players who fit together (QB + WR, former teammates, same home state) help you land each other. */
"use strict";

const EFFORT_CAP = 28;           // most a school can gain on a player from recruiting work
const PRIO = {
  money: { label: "Getting paid", icon: "💰", tip: "Money above his asking price counts 1.5×." },
  pt:    { label: "Playing time", icon: "⏱", tip: "Depth chart spot counts 1.4×." },
  win:   { label: "Winning at a big program", icon: "🏆", tip: "Prestige counts 1.5×." },
  home:  { label: "Being close to home", icon: "📍", tip: "Distance from home counts 1.75×." },
  fit:   { label: "The right scheme", icon: "🧩", tip: "Scheme fit counts 1.5×." },
};
function prio(p) {
  if (p._prio) return p._prio;
  const x = hash01(p.id + "!prio");
  return (p._prio = x < 0.3 ? "money" : x < 0.55 ? "pt" : x < 0.7 ? "win" : x < 0.85 ? "home" : "fit");
}
const tacs = (p) => ((G.tac && G.tac[p.id]) || {});
const knowsPrio = (p) => !!(p.calls[G.team] || p.vis[G.team] || Object.keys(tacs(p)).length);
const effort = (p) => p.intr[G.team] || 0;
function addEffort(p, n) { const c = effort(p); p.intr[G.team] = Math.max(c, Math.min(EFFORT_CAP, c + n)); }

/* ---------- stacks: players who help you land each other ---------- */
const PAIRS = { "QB|WR": "QB + receiver", "QB|TE": "QB + tight end", "OL|QB": "QB + his protection", "OL|RB": "Back + his line",
  "DL|LB": "Front seven", "CB|S": "Secondary", "CB|DL": "Rush + coverage" };
function linkOf(a, b) {
  if (a === b) return null;
  const why = []; let v = 0;
  if (a.from >= 0 && a.from === b.from) { why.push(`former ${TEAMS[a.from].ab} teammates`); v += 4; }
  const pr = PAIRS[[a.g, b.g].sort().join("|")];
  if (pr) { why.push(pr); v += 3; }
  if (a.h && a.h === b.h && v) { why.push(`both from ${a.h}`); v += 1; }
  return v ? { v, why: why.join(", "), pair: !!pr } : null;
}
let offV = 0; const touchOffers = () => { offV++; };
function myClass() {             // players you've signed this year or have an offer out to
  const key = `${G.seed}|${G.year}|${G.day}|${offV}`;
  if (cache.mineKey !== key) { cache.mineKey = key; cache.mine = P.filter((q) => (q.t === G.team && q.jd > 0) || (q.status === "P" && q.offers[G.team])); }
  return cache.mine;
}
function links(p) {
  const out = [];
  for (const q of myClass()) { const l = linkOf(p, q); if (l) { const signed = q.t === G.team; out.push({ q, why: l.why, signed, v: signed ? l.v : l.v * 0.4 }); } }
  return out.sort((a, b) => b.v - a.v).slice(0, 3);
}
const linkBonus = (p) => Math.min(9, links(p).reduce((s, l) => s + l.v, 0));
const recruitPts = (p, t) => (p.intr[t] || 0) + (t === G.team ? linkBonus(p) : 0);
/* on the field: each pair of signed starters who fit together is worth 0.2 points a game, up to 1. A player counts in one pair. */
function stacks() {
  const s = P.filter((q) => q.t === G.team && q.jd > 0 && rankAt(G.team, q) <= DATA.starters[q.g]), out = [];
  s.forEach((a, i) => s.slice(i + 1).forEach((b) => { const l = linkOf(a, b); if (l) out.push({ a, b, why: l.why, v: l.v }); }));
  const used = new Set();
  return out.sort((x, y) => y.v - x.v).filter((x) => !used.has(x.a) && !used.has(x.b) && used.add(x.a) && used.add(x.b));
}
const chemOf = (list) => Math.min(1, list.length * 2 / 10);

/* ---------- why a school is ahead ---------- */
function scoreParts(p, t, o) {
  const k = prio(p), pt = ptValue(p, t), rl = o.role === "S" ? (pt.rk <= pt.n + 1 ? 6 : 1) : o.role === "R" ? 2 : 0;
  return {
    money: moneyValue(p, o.amt),
    "playing time": pt.v * (k === "pt" ? 1.4 : 1) + rl,
    "bigger program": prestige(t) * (k === "win" ? 1.5 : 1) + (TEAMS[t].lv === 1 && p.lv >= 2 ? 6 : 0),
    "closer to home": proximity(p, t).v * (k === "home" ? 1.75 : 1),
    "scheme fit": fit(p, t) * (k === "fit" ? 1.5 : 1),
    "former school": t === p.from ? 6 : 0,
    recruiting: recruitPts(p, t),
  };
}
function compare(p, a, oa, b, ob) {            // school a against school b
  const x = scoreParts(p, a, oa), y = scoreParts(p, b, ob);
  return Object.keys(x).map((k) => [k, Math.round(x[k] - y[k])]).filter(([, v]) => Math.abs(v) >= 2).sort((m, n) => Math.abs(n[1]) - Math.abs(m[1]));
}
function compareEl(p, you, yo, them, to) {
  const d = compare(p, you, yo, them, to), up = d.filter(([, v]) => v > 0), dn = d.filter(([, v]) => v < 0);
  const chips = (l, c) => l.length ? l.map(([k, v]) => h("span", { class: "chip " + c }, `${k} +${Math.abs(v)}`)) : h("span", { class: "muted" }, "nothing");
  return h("div", { class: "versus" },
    h("div", null, h("span", { class: "muted" }, "You're ahead on: "), chips(up, "good")),
    h("div", null, h("span", { class: "muted" }, `${TEAMS[them].n} is ahead on: `), chips(dn, "bad")));
}

/* ---------- decisions ---------- */
const canPay = (amt) => payroll(G.team) + amt <= budgetOf(G.team) && rosters()[G.team].length < ROSTER_MAX + 5;
/* one honest draw from the battle odds; schools that can't pay or have no roster spot drop out and he picks again */
function pickSchool(p, b) {
  const long = b.filter((r) => r.pct < 0.03 && r.t !== G.team), left = b.filter((r) => !long.includes(r));   // no miracle wins by a 1% school
  while (left.length) {
    let z = left.reduce((s, r) => s + r.w, 0), x = rng() * z, k = 0;
    while (k < left.length - 1 && (x -= left[k].w) > 0) k++;
    const r = left[k];
    if (payroll(r.t) + r.o.amt <= budgetOf(r.t) && rosters()[r.t].length < ROSTER_MAX + 5) return { r };
    delete p.offers[r.t]; left.splice(k, 1);
    if (!left.length) left.push(...long.splice(0));      // everyone ahead of them dropped out
  }
  return { r: null };
}
/* settle one player. lock = chance your last-minute raise closes him before he weighs anyone else */
function settle(p, day, lock) {
  const all = battle(p), b = all.filter((r) => r.ok), me = b.find((r) => r.t === G.team), broke = all.find((r) => r.broke), lead = b.find((r) => r.t !== G.team) || null;
  const out = { p, me: me ? { o: { ...me.o }, pct: me.pct } : null, best: !!me && b.every((r) => r.o.amt <= me.o.amt), to: -1, locked: false, priced: !!broke };
  out.linked = pool().filter((q) => q !== p && q.offers[G.team] && linkOf(p, q)).map((q) => ({ q, why: linkOf(p, q).why }));
  let r = null;
  if (me && lock > 0 && rng() < lock) { r = me; out.locked = true; }
  else { const x = pickSchool(p, b); r = x.r; }
  if (broke) { delete p.offers[G.team]; news(day, `💸 You couldn't fit ${p.n} (${p.pos} ${p.r}) under your budget, so your offer was pulled.`, true, p.i); }
  if (!r) { p.dd = day + 1; touchOffers(); return out; }
  if (r.t !== G.team && me) out.vs = compareEl(p, G.team, me.o, r.t, r.o);
  out.pct = r.pct; out.to = r.t; out.amt = r.o.amt; out.rival = lead ? lead.t : -1;
  sign(p, r, b, day); touchOffers();
  return out;
}
/* chance he commits on the spot after a strong offer, a big raise or a visit */
function instaChance(p) {
  const o = p.offers[G.team]; if (G.day < FIRST_COMMIT || !o || !acceptable(p, o) || payroll(G.team) + o.amt > budgetOf(G.team) || rosters()[G.team].length >= ROSTER_MAX + 5) return 0;
  const me = battle(p).find((r) => r.t === G.team); if (me.pct < 0.4) return 0;
  const over = clamp(o.amt / p.a - 1, 0, 1);
  return clamp((0.04 + 0.35 * over + 0.2 * (effort(p) / EFFORT_CAP) + (prio(p) === "money" ? 0.15 * over : 0)) * me.pct, 0, 0.5);
}
function tryInsta(p, how) {
  if (window.__skip || G.done || p.status !== "P" || rng() >= instaChance(p)) return false;
  const out = settle(p, G.day, 1); if (out.to !== G.team) return false;
  save(); renderAll();
  showBox(resultEl(out, `He committed on the spot after your ${how}. No waiting for decision day.`), h("button", { class: "btn pri", onclick: closeModal }, "Welcome aboard"));
  return true;
}
/* your battles that end this turn: decision day arrived, he's ready to commit to you early, or a rival is about to close him */
function myDecisions(day) {
  const out = [];
  if (day < FIRST_COMMIT) return out;
  for (const p of pool()) {
    if (!p.offers[G.team]) continue;
    if (day >= p.dd || day >= LAST_DAY) { out.push({ p, kind: "due" }); continue; }
    if (p.ed >= day) continue;
    const b = battle(p);
    if (b[0].t === G.team) { if (rng() < 0.7 * instaChance(p)) out.push({ p, kind: "early" }); }
    else if (b[0].pct > 0.8 && rng() < 0.2) out.push({ p, kind: "rush" });
  }
  return out.sort((a, b) => (a.kind === "early" ? 0 : 1) - (b.kind === "early" ? 0 : 1) || b.p.r - a.p.r);
}
/* bigger raises close more often, and it works best when you were already in the fight */
const topRows = (b, n) => { const k = b.findIndex((r) => r.t === G.team); return k < n ? b.slice(0, n) : [...b.slice(0, n - 1), b[k]]; };
const lockChance = (p, was, amt, pct) => { const up = amt / Math.max(1, was) - 1; return up < 0.05 || amt < 0.6 * p.a ? 0 : clamp(1.2 * up, 0, 0.5) * clamp(amt / p.a - 0.4, 0, 1) * clamp(0.35 + 1.3 * pct, 0, 1); };

let DEC = null;
function startDecisions(q) { DEC = { q, i: 0 }; drawDecision(); }
function nextDecision() {
  // an earlier commitment this turn can't remove a later player, but check anyway
  do { DEC.i++; } while (DEC.i < DEC.q.length && (DEC.q[DEC.i].p.status !== "P" || !DEC.q[DEC.i].p.offers[G.team]));
  if (DEC.i >= DEC.q.length) { DEC = null; closeModal(); finishAdvance(); } else drawDecision();
}
function showBox(...kids) { const box = $("#mbox"); box.innerHTML = ""; box.append(h("div", null, ...kids)); $("#modal").classList.remove("hidden"); $("#modal").scrollTop = 0; }
const who = (p) => h("div", { class: "row" }, h("span", { style: { fontSize: "28px" } }, ovrEl(p.r)),
  h("div", null, h("h2", { style: { margin: 0 } }, p.n), h("div", { class: "muted" }, `${GROUP_NAME[p.pos]} · ${cls27(p)} · from ${p.from >= 0 ? TEAMS[p.from].n : p.oname}`)));
function drawDecision() {
  const { p, kind } = DEC.q[DEC.i], me = G.team, left = DEC.q.length - DEC.i, count = DEC.q.length > 1 ? ` · ${DEC.i + 1} of ${DEC.q.length}` : "";
  const done = (out, note) => showBox(resultEl(out, note), h("button", { class: "btn pri", onclick: nextDecision }, left > 1 ? "Next decision →" : "Continue →"));
  if (kind === "early") { const out = settle(p, G.day, 1); return done(out, out.to === me ? "He didn't wait for decision day. Your offer and recruiting did it." : ""); }
  const was = { ...p.offers[me] }, others = left - 1;
  const amt = h("input", { type: "number", min: "5", step: "5", value: was.amt, style: { width: "110px" } });
  const role = h("select", null, Object.entries(ROLES).map(([k, v]) => h("option", { value: k, selected: was.role === k }, v)));
  const rows = h("div"), out = h("div"), go = h("button", { class: "btn pri" });
  const odds = () => {
    p.offers[me] = { ...was, amt: Math.round(+amt.value) || 0, role: role.value };
    const b = battle(p), m = b.find((r) => r.t === me), lock = lockChance(p, was.amt, p.offers[me].amt, m.pct), fits = canPay(p.offers[me].amt);
    p.offers[me] = { ...was };
    return { b, m, lock, fits, total: m.ok ? lock + (1 - lock) * m.pct : 0 };
  };
  const base = odds();
  const draw = () => {
    const x = odds(), now = +amt.value || 0, lead = x.b.find((r) => r.t !== me), changed = now !== was.amt || role.value !== was.role;
    rows.innerHTML = ""; out.innerHTML = "";
    rows.append(...topRows(x.b, 5).map((r) => h("div", { class: "battle" }, logo(r.t), h("span", null, TEAMS[r.t].n, r.t === me ? h("b", { class: "good" }, " (you)") : null),
      h("span", { class: "muted", style: { fontSize: "12px", whiteSpace: "nowrap" } }, r.t === me ? money(now) : offerRange(p, r.t, r.o).map(money).join("–")),
      h("div", { class: "bar" + (r.t === me ? " me" : "") }, h("div", { style: { width: Math.round(r.pct * 100) + "%" } })), h("span", { class: "num" }, Math.round(r.pct * 100) + "%"))));
    out.append(...[
      lead ? compareEl(p, me, { ...was, amt: now, role: role.value }, lead.t, lead.o) : h("p", { class: "muted" }, "Nobody else has an offer in."),
      h("p", { style: { fontSize: "16px" } }, "Chance he picks you: ", h("b", { class: x.total >= 0.5 ? "good" : x.total >= 0.25 ? "warn" : "bad" }, Math.round(x.total * 100) + "%"),
        changed ? h("span", { class: "muted" }, ` (was ${Math.round(base.total * 100)}%)`) : null,
        x.lock > 0 ? h("span", { class: "muted" }, `. The raise alone has a ${Math.round(x.lock * 100)}% shot at closing him before he weighs the others.`) : null),
      !x.m.ok && !x.m.broke ? h("p", { class: "bad" }, "Your offer is under 60% of his ask. He won't consider it unless you raise it.") : null,
      !x.fits ? h("p", { class: "bad" }, `You have ${money(Math.max(0, room(me)))} of cap room, so he can't sign at this price. Lower the offer to fit, or let him go.`) : null].filter(Boolean));
    go.textContent = changed ? "Make the final push" : "Stand pat"; go.disabled = changed && (!x.fits || (base.fits && now < was.amt));
    go.onclick = () => { p.offers[me] = { ...was, amt: Math.round(now), role: role.value }; done(settle(p, G.day, x.lock)); };
  };
  amt.addEventListener("input", draw); role.addEventListener("change", draw);
  const quick = [0, 0.1, 0.25, 0.5].map((u) => h("button", { class: "btn sm", onclick: () => { amt.value = Math.round(was.amt * (1 + u) / 5) * 5; if (!u) { amt.value = was.amt; role.value = was.role; } draw(); } }, u ? `+${u * 100}%` : "No change"));
  if (!base.fits && room(me) >= 5) quick.push(h("button", { class: "btn sm", onclick: () => { amt.value = Math.floor(room(me)); draw(); } }, `Fit my room (${money(Math.floor(room(me)))})`));
  showBox(h("div", { class: "kicker" }, (kind === "rush" ? "⏰ He's about to commit elsewhere" : "📅 Decision day") + count), who(p),
    h("p", null, h("b", null, "Cares most about: "), `${PRIO[prio(p)].icon} ${PRIO[prio(p)].label}`, h("span", { class: "muted" }, ` · asking ${money(p.a)} · your budget room ${money(Math.max(0, room(me)))}`)),
    rows, h("h3", { style: { marginTop: "12px" } }, "Last chance to raise your offer"),
    h("div", { class: "row" }, h("div", { class: "field" }, h("label", null, "NIL per season ($K)"), amt), h("div", { class: "field" }, h("label", null, "Role promise"), role), quick),
    out, h("div", { class: "row" }, go, others ? h("button", { class: "btn", onclick: () => {
      const res = DEC.q.slice(DEC.i).filter((d) => d.p.status === "P" && d.p.offers[me]).map((d) => settle(d.p, G.day, d.kind === "early" ? 1 : 0));
      DEC.i = DEC.q.length;
      showBox(h("h2", null, "Decisions are in"), res.map((r) => h("p", null, r.to === me ? "🎉 " : r.to < 0 ? "⏳ " : "💔 ", h("b", null, r.p.n), ` (${r.p.pos}, ${r.p.r}) `, r.to === me ? "picks you." : r.to < 0 ? "is still undecided." : `picks ${TEAMS[r.to].n}. ${r.priced ? "You were out of cap room for him." : `You were at ${r.me ? Math.round(r.me.pct * 100) : 0}%.`}`)), h("button", { class: "btn pri", onclick: nextDecision }, "Continue →"));
    } }, `Stand pat on all ${left}`) : null));
  draw();
}
function resultEl(out, note) {
  const p = out.p, won = out.to === G.team;
  if (out.to < 0) return h("div", { class: "center" }, h("div", { style: { fontSize: "44px" } }, "⏳"), h("h2", null, `${p.n} is holding off.`),
    h("p", null, out.priced ? "You were out of cap room for him, so your offer was pulled. He's still available." : G.day >= LAST_DAY ? "He had no offer he'd take before the signing deadline." : "He doesn't have an offer he'll take yet. He's still available."));
  return h("div", { class: "center" }, h("div", { style: { fontSize: "44px" } }, won ? "🎉" : "💔"),
    h("h2", { class: won ? "good" : "" }, won ? `${p.n} commits to you!` : `${p.n} picks ${TEAMS[out.to].n}.`),
    h("p", { class: "muted" }, `${GROUP_NAME[p.pos]} · ${p.r} OVR`, won ? ` · ${money(out.amt)} a season` : ""),
    note ? h("p", null, note) : won && out.locked ? h("p", null, "Your last-minute raise closed it.") : null,
    won ? h("p", null, rankAt(G.team, p) <= DATA.starters[p.g] ? `He's your #${rankAt(G.team, p)} ${p.g} and starts right away.` : `He's #${rankAt(G.team, p)} on your ${p.g} depth chart.`)
      : out.priced ? h("p", { class: "bad" }, "You were out of cap room for him, so your offer was pulled.")
      : out.me ? h("div", null, h("p", null, out.best ? "You had the most money on the table, " : "", `${out.best ? "and" : "You"} had a ${Math.round(out.me.pct * 100)}% chance. ${TEAMS[out.to].n} had ${Math.round(out.pct * 100)}%.`), out.vs) : null,
    won && out.linked.length ? h("div", { class: "panel", style: { textAlign: "left" } }, h("h3", null, "Now easier to land"), out.linked.slice(0, 4).map(({ q, why }) => h("div", null, h("b", null, q.n), ` (${q.pos}, ${q.r}) `, h("span", { class: "muted" }, why)))) : null);
}

/* ---------- tactics (each once per player) ---------- */
const TACTICS = [
  { id: "home", icon: "🏠", name: "In-home visit", ap: 3, tip: "Meet the family. Best for players from nearby.",
    pts: (p) => (proximity(p, G.team).v >= 3 ? 7 : 4) + (prio(p) === "home" ? 4 : 0) },
  { id: "depth", icon: "📋", name: "Depth chart pitch", ap: 2, tip: "Show him his path to the field. Falls flat if he'd sit.",
    pts: (p) => { const v = ptValue(p, G.team); return (v.rk <= v.n ? 5 : v.rk <= 2 * v.n ? 2 : 0) + (prio(p) === "pt" && v.rk <= v.n ? 4 : 0); } },
  { id: "film", icon: "🎬", name: "Film session", ap: 2, tip: "Sell your scheme. Best when he already likes the fit.",
    pts: (p) => { const f = fit(p, G.team); return (f > 4 ? 6 : f > -4 ? 3 : 1) + (prio(p) === "fit" ? 4 : 0); } },
  { id: "nfl", icon: "🏈", name: "NFL and winning pitch", ap: 2, tip: "Sell development and titles. Best at bigger programs.",
    pts: (p) => Math.round(prestige(G.team) / 4) + (prio(p) === "win" ? 4 : 0) },
  { id: "mate", icon: "🤝", name: "Have a teammate call", ap: 2, tip: "A star starter reaches out. Much better from someone in his stack.",
    pts: (p) => (links(p).some((l) => l.signed) ? 8 : 3) },
];
function useTactic(p, id) {
  const x = TACTICS.find((k) => k.id === id);
  if (G.done || p.status !== "P" || tacs(p)[id]) return;
  const n = x.pts(p); if (!spend(x.ap)) return;
  G.tac = G.tac || {}; G.tac[p.id] = { ...tacs(p), [id]: 1 };
  addEffort(p, n);
  if (p.offers[G.team] && id === "home" && tryInsta(p, "in-home visit")) return;
  toast(`${x.name}: +${n} interest.`);
  save(); renderAll(); openPlayer(p.i);
}
function tacticsEl(p) {
  const known = knowsPrio(p), k = PRIO[prio(p)], ls = links(p), used = tacs(p), full = effort(p) >= EFFORT_CAP;
  return h("div", null,
    h("h3", { style: { marginTop: "14px" } }, "Recruiting tactics"),
    h("p", { style: { margin: "0 0 6px" } }, h("b", null, "Cares most about: "), known ? `${k.icon} ${k.label}. ` : "call him to find out. ", known ? h("span", { class: "muted" }, k.tip) : null),
    h("div", { class: "tactics" },
      h("button", { class: "btn", title: "Each call helps a little less", onclick: () => callPlayer(p), disabled: G.done || (p.calls[G.team] || 0) >= 4 }, `📞 Call (${p.calls[G.team] || 0}/4) · ${COST.call} AP`),
      h("button", { class: "btn", title: "Needs an offer first", onclick: () => visitPlayer(p), disabled: !!p.vis[G.team] || !p.offers[G.team] }, `🏟 Campus visit · ${COST.visit} AP`),
      TACTICS.map((x) => h("button", { class: "btn", title: x.tip, disabled: !!used[x.id], onclick: () => useTactic(p, x.id) }, `${x.icon} ${x.name}${known ? ` +${x.pts(p)}` : ""} · ${used[x.id] ? "done" : x.ap + " AP"}`))),
    h("p", { class: "muted", style: { fontSize: "12px", margin: "6px 0 0" } }, `Recruiting work so far: +${Math.round(effort(p))} of ${EFFORT_CAP} max${full ? " (maxed out)" : ""}.`),
    ls.length ? h("div", { style: { marginTop: "8px" } }, h("b", null, `Stack bonus +${Math.round(linkBonus(p))}: `), ls.map((l) => h("span", { class: "chip " + (l.signed ? "good" : "") }, `${l.q.n} (${l.q.pos}) ${l.signed ? "signed" : "offered"} · ${l.why}`))) : null);
}
/* targets in the portal who fit with players you've already signed */
function stackPanel() {
  const signed = P.filter((q) => q.t === G.team && q.jd > 0), done = stacks();
  if (!signed.length) return null;
  const sug = G.done ? [] : pool().filter((p) => !p.offers[G.team] && p.r >= 72 && rankAt(G.team, p) <= DATA.starters[p.g])
    .map((p) => ({ p, v: linkBonus(p), l: links(p).filter((l) => l.signed)[0] })).filter((x) => x.l).sort((a, b) => b.v + b.p.r / 4 - a.v - a.p.r / 4).slice(0, 6);
  return h("div", { class: "panel", style: { marginTop: "12px" } }, h("h3", null, "Stacks"),
    h("p", { class: "muted", style: { fontSize: "13px", marginTop: 0 } }, "Signed players help you land the ones who fit with them. Each pair of signed starters also adds 0.2 points a game, up to 1. A player counts in one pair."),
    done.length ? h("p", null, h("b", { class: "good" }, `+${chemOf(done).toFixed(1)} pts a game `), done.slice(0, 6).map((s) => h("span", { class: "chip good" }, `${s.a.n} + ${s.b.n}`)), done.length > 6 ? ` +${done.length - 6} more` : "") : null,
    sug.length ? h("div", null, h("b", null, "Targets who fit your class"), sug.map(({ p, l, v }) => h("div", { class: "row click", style: { padding: "5px 0", cursor: "pointer" }, onclick: () => openPlayer(p.i) },
      ovrEl(p.r), h("span", null, h("b", null, p.n), " ", h("span", { class: "pos" }, p.pos), h("span", { class: "muted" }, ` ${l.why} with ${l.q.n}`)), h("span", { class: "good" }, `+${Math.round(v)}`)))) : null);
}

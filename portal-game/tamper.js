/* Portal GM — phase 3: tampering. During the window you can secretly approach a player on another FBS roster and
   pitch him to enter the portal and join you. Once per player per year, 3 actions. It works more often on buried
   backups, players who like your program, players who'd start for you, and when the money beats what he makes.
   Every approach also risks the NCAA finding out: the deal dies, a quarter of the promise comes off your budget,
   and the AD docks your job security. */
"use strict";

const TAMPER_AP = 3;

function canTamper(p) {
  if (!G || G.done || G.day > WINDOW_DAYS || (G.phase && G.phase !== "portal")) return `Tampering is only possible while the portal window is open (weeks 1-${WINDOW_DAYS}).`;
  if (p.status !== "R" || p.t < 0 || p.t === G.team) return "Only players on other FBS rosters.";
  if (p.c === "HS") return "Freshmen who haven't played a down can't transfer yet.";
  if (G.tamp && G.tamp[p.id]) return "You already approached him this year.";
  if ((G.tampCaught || 0) >= 2) return "You're under NCAA investigation: no more tampering this year.";
  return null;
}
function tamperOdds(p, amt, role) {
  const me = G.team, his = p.t, n = DATA.starters[p.g], rkHis = groups(his)[p.g].indexOf(p) + 1, rkMe = rankAt(me, p);
  const worth = Math.max(5, p.sal, p.a), intr = interestPct(p, me) / 100;
  const parts = [
    [rkHis <= n ? "Starts where he is" : rkHis <= DEPTH[p.g] ? "Backup where he is" : "Buried on their depth chart", rkHis <= n ? -1.6 : rkHis <= DEPTH[p.g] ? 0 : 0.7],
    [role === "S" ? (rkMe <= n ? "You can promise him a starting job" : "Starter promise he won't believe") : "Rotation role", role === "S" ? (rkMe <= n ? 0.6 : -0.2) : -0.5],
    [`Likes your program (${Math.round(intr * 100)}%)`, 2.5 * (intr - 0.5)],
    [`Money: ${(amt / worth).toFixed(2)}× what he's worth now`, Math.log2(Math.max(0.25, amt / worth))],
    ["Your prestige vs his school's", (prestige(me) - prestige(his)) / 9],
  ];
  const z = -1.2 + parts.reduce((s, [, v]) => s + v, 0);
  const chance = clamp(1 / (1 + Math.exp(-z)), 0.02, 0.9);
  const detect = clamp(0.06 + (p.r >= 88 ? 0.06 : 0) + 0.012 * (G.tampN || 0), 0.03, 0.3);
  return { chance, detect, parts, rkHis, rkMe, n };
}
function tamper(p, amt, role) {
  const why = canTamper(p); if (why) { toast(why); return; }
  if (!(amt >= 0.6 * p.a)) { toast(`Promise at least ${money(Math.ceil(p.a * 0.6))} (60% of his market value).`); return; }
  if (room(G.team) - pendingOffers(G.team) < amt) { toast("You can't cover that promise with your remaining budget."); return; }
  if (!spend(TAMPER_AP)) return;
  const me = G.team, o = tamperOdds(p, amt, role), from = p.t;
  G.tamp = G.tamp || {}; G.tampN = (G.tampN || 0) + 1;
  if (rng() < o.detect) {
    const fine = Math.round(amt * 0.25);
    G.budgets[me] = budgetOf(me) - fine;
    if (typeof career === "function") { const c = career(); c.job = Math.max(0, c.job - 5); }
    G.tamp[p.id] = "caught"; G.tampCaught = (G.tampCaught || 0) + 1;
    news(G.day, `🚨 NCAA: ${TEAMS[me].n} caught tampering with ${p.n} (${TEAMS[from].ab}). The deal is dead, ${money(fine)} comes off your budget and your AD is not happy (job security −5).${G.tampCaught >= 2 ? " That's twice: you're under investigation and can't tamper again this year." : ""}`, true, p.i);
  } else if (rng() < o.chance) {
    p.ent = -1; p.from = from; setTeam(p, -1); p.sal = 0; p.status = "P"; p.ed = G.day; p.dd = decideWeek(p, G.day);
    p.intr[me] = (p.intr[me] || 0) + 14;
    p.offers[me] = { amt, role, day: G.day }; touchOffers();
    cache.pool = null;
    G.tamp[p.id] = "ok";
    news(G.day, `🤫 ${p.n} (${p.pos}, ${p.r}) entered the portal from ${TEAMS[from].n} after hearing your pitch. Your ${money(amt)} offer is in; rivals will come after him too.`, true, p.i);
  } else {
    p.intr[me] = (p.intr[me] || 0) - 4;
    G.tamp[p.id] = "no";
    news(G.day, `${p.n} (${TEAMS[from].ab}) heard you out and is staying put.`, true, p.i);
  }
  save(); closeModal(); renderAll();
  const res = G.tamp[p.id];
  toast(res === "ok" ? `${p.n} is in the portal. Your offer leads his list.` : res === "caught" ? "Caught. The NCAA has the texts." : `${p.n} said no.`);
}

/* ---------- views ---------- */
const pitchDefault = (p) => Math.round(Math.max(p.sal, p.a) * 1.5 / 5) * 5;
function openTamper(i) {
  const p = P[i], t = G.team, why = canTamper(p);
  const box = $("#mbox"); box.innerHTML = "";
  const rkMe = rankAt(t, p), n = DATA.starters[p.g];
  const amt = h("input", { type: "number", min: "5", step: "5", value: pitchDefault(p), style: { width: "110px" } });
  const role = h("select", null, [["S", "Starter"], ["R", "Rotation"]].map(([k, v]) => h("option", { value: k, selected: (rkMe <= n ? "S" : "R") === k }, v)));
  const out = h("div");
  const draw = () => {
    const o = tamperOdds(p, +amt.value || 0, role.value); out.innerHTML = "";
    out.append(
      h("div", { class: "grid g3", style: { margin: "10px 0" } },
        stat("Chance he enters", h("span", { class: o.chance >= 0.5 ? "good" : o.chance >= 0.25 ? "warn" : "bad" }, Math.round(o.chance * 100) + "%"), "and your offer is waiting"),
        stat("Chance you're caught", h("span", { class: o.detect >= 0.12 ? "bad" : "warn" }, Math.round(o.detect * 100) + "%"), `fine ${money(Math.round((+amt.value || 0) * 0.25))} · job −5`),
        stat("Cost", `${TAMPER_AP} AP`, `${G.ap} left this week`)),
      h("ul", { class: "parts" }, o.parts.map(([l, v]) => h("li", null, l, " ", h("b", { class: v > 0.05 ? "good" : v < -0.05 ? "bad" : "muted" }, (v >= 0 ? "+" : "−") + Math.abs(v).toFixed(1))))));
  };
  amt.addEventListener("input", draw); role.addEventListener("change", draw);
  box.append(h("div", null, h("button", { class: "x", onclick: closeModal }, "×"),
    h("div", { class: "row" }, h("span", { style: { fontSize: "28px" } }, ovrEl(p.r)),
      h("div", null, h("h2", { style: { margin: 0 } }, `Approach ${p.n}`), h("div", { class: "muted" }, `${GROUP_NAME[p.pos]} · ${cls27(p)} · `, logo(p.t), `${TEAMS[p.t].n} · paid ${money(p.sal)}, worth ${money(p.a)}`))),
    h("p", { style: { margin: "10px 0 0" } }, rkMe <= n ? `He'd start for you (#${rkMe} ${p.g}).` : `He'd be #${rkMe} on your ${p.g} depth chart.`,
      h("span", { class: "muted" }, " Tampering is against NCAA rules. If he bites, he enters the portal right away and your promise becomes your offer, with a head start on his interest. If he says no, he cools on you a little.")),
    h("div", { class: "row", style: { marginTop: "10px" } },
      h("div", { class: "field" }, h("label", null, "NIL promise ($K/season)"), amt),
      h("div", { class: "field" }, h("label", null, "Role"), role)),
    out,
    why ? h("p", { class: "bad" }, why) : h("button", { class: "btn pri", onclick: () => tamper(p, +amt.value, role.value) }, `Make the call · ${TAMPER_AP} AP`)));
  $("#modal").classList.remove("hidden");
  draw();
}
function tamperBlock(p) {
  const why = canTamper(p), res = G.tamp && G.tamp[p.id];
  return h("div", { style: { marginTop: "8px" } },
    h("h3", null, "Tampering"),
    res ? h("p", { class: res === "ok" ? "good" : "bad" }, res === "ok" ? "He entered the portal after your pitch." : res === "caught" ? "You were caught tampering with him." : "He turned down your pitch this year.")
      : why ? h("p", { class: "muted" }, why)
      : h("p", null, h("button", { class: "btn pri", onclick: () => openTamper(p.i) }, "🤫 Approach him…"), h("span", { class: "muted" }, " Pitch him to enter the portal and join you.")));
}
function viewTamper() {
  const t = G.team, f = UI.tamp = UI.tamp || { g: "", min: 0, start: true, q: "", sort: "best" };
  const open = !G.done && G.day <= WINDOW_DAYS;
  const floor = f.min || Math.round(viableFloor(t) + 14);
  let list = P.filter((p) => p.status === "R" && p.t >= 0 && p.t !== t && p.c !== "HS" && p.r >= floor && (!f.g || p.g === f.g)
    && (!f.q || p.n.toLowerCase().includes(f.q.toLowerCase()) || TEAMS[p.t].n.toLowerCase().includes(f.q.toLowerCase())));
  if (f.start) list = list.filter((p) => rankAt(t, p) <= DATA.starters[p.g]);
  const my = groups(t), weakest = (k) => (my[k][DATA.starters[k] - 1] || { r: 45 }).r;
  let rows = list.map((p) => ({ p, gain: p.r - weakest(p.g), o: tamperOdds(p, pitchDefault(p), rankAt(t, p) <= DATA.starters[p.g] ? "S" : "R") }));
  const key = { best: (x) => x.o.chance * Math.max(0, x.gain) * (G.tamp && G.tamp[x.p.id] ? 0 : 1), odds: (x) => x.o.chance, ovr: (x) => x.p.r, gain: (x) => x.gain }[f.sort || "best"];
  rows = rows.sort((a, b) => key(b) - key(a) || b.p.r - a.p.r).slice(0, 60);
  return h("div", null,
    h("div", { class: "panel", style: { marginBottom: "12px" } },
      h("p", { style: { margin: 0 } }, h("b", null, "Tampering. "), open ? `Pitch players on other rosters to enter the portal and join you. ${TAMPER_AP} actions per call, once per player a year. Buried backups listen; entrenched starters rarely do. Every call risks getting caught (${(G.tampN || 0)} call${G.tampN === 1 ? "" : "s"} so far this year; each one raises the risk; caught twice and you're under investigation for the rest of the year).` : "The window is closed. Tampering reopens with next year's portal.")),
    h("div", { class: "filters" },
      h("select", { onchange: (e) => { f.g = e.target.value; renderAll(); } }, h("option", { value: "" }, "All positions"), GROUPS.map((k) => h("option", { value: k, selected: f.g === k }, k))),
      h("input", { type: "number", placeholder: `Min OVR (${floor})`, value: f.min || "", style: { width: "120px" }, onchange: (e) => { f.min = +e.target.value || 0; renderAll(); } }),
      h("input", { type: "search", placeholder: "Player or school", value: f.q, onchange: (e) => { f.q = e.target.value; renderAll(); } }),
      h("select", { onchange: (e) => { f.sort = e.target.value; renderAll(); } }, [["best", "Best bets (odds × upgrade)"], ["odds", "Best odds"], ["gain", "Biggest upgrade"], ["ovr", "OVR"]].map(([k, v]) => h("option", { value: k, selected: (f.sort || "best") === k }, v))),
      h("label", { class: "row", style: { gap: "4px" } }, h("input", { type: "checkbox", checked: f.start, onchange: (e) => { f.start = e.target.checked; renderAll(); } }), "Would start for me")),
    h("div", { class: "panel" }, h("table", null,
      h("thead", null, h("tr", null, h("th", null, "OVR"), h("th", null, "Player"), h("th", null, "School"), h("th", { class: "hide-sm" }, "His role there"), h("th", { class: "num hide-sm" }, "Paid"), h("th", { class: "num" }, "Upgrade"), h("th", { class: "num hide-sm" }, "Interest"), h("th", { class: "num" }, "Chance"), h("th"))),
      h("tbody", null, rows.length ? rows.map(({ p, o, gain }) => { const res = G.tamp && G.tamp[p.id];
        return h("tr", { class: "click", onclick: () => openTamper(p.i) },
          h("td", null, ovrEl(p.r)), h("td", null, p.n, " ", h("span", { class: "pos" }, p.pos), h("span", { class: "muted" }, " " + cls27(p))),
          h("td", null, logo(p.t), TEAMS[p.t].ab), h("td", { class: "hide-sm muted" }, o.rkHis <= o.n ? "Starter" : `#${o.rkHis} ${p.g}`),
          h("td", { class: "num hide-sm" }, money(p.sal)), h("td", { class: "num " + (gain > 0 ? "good" : "muted") }, (gain > 0 ? "+" : "") + gain), h("td", { class: "num hide-sm" }, intEl(interestPct(p, t))),
          h("td", { class: "num" }, res ? h("span", { class: "chip " + (res === "ok" ? "good" : "bad") }, res === "ok" ? "in portal" : res === "caught" ? "caught" : "said no") : h("b", { class: o.chance >= 0.5 ? "good" : o.chance >= 0.25 ? "warn" : "bad" }, Math.round(o.chance * 100) + "%")),
          h("td", null, h("span", { class: "muted" }, "›"))); }) : h("tr", null, h("td", { colspan: 9, class: "muted" }, "Nobody matches.")))),
      h("p", { class: "muted", style: { fontSize: "12px" } }, `Upgrade = his OVR minus your weakest starter at his position. Chance assumes a pitch of 1.5× what he's worth now; open a player to change the money or the role.`)));
}

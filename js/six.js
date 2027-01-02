/* six.js — Magical 6 (best moneylines and spreads of the day, sized 5/4/3/2/2/2U) and the top 5 college hoops plays (1U each).
   cards/cards.json is pushed from the Mac by "Odds tracker/site_cards.py"; scores and results are worked out here from ESPN. */
const Six = { timer: null };
Six.scores = picks => liveScores(picks.map(p => ({ sport: p.sport, id: p.gid, date: p.start })));   // gid -> live state, scores by team id
Six.edge = (p, s) => {                              // points ahead of (+) or behind (-) the bet at this score, by team id
  const ids = Object.keys(s?.pts || {});
  return !(p.team in (s?.pts || {})) || ids.length !== 2 ? null : s.pts[p.team] - s.pts[ids.find(i => i !== p.team)] + (p.line || 0);
};
Six.grade = (p, s) => {                             // W / L / P from the final score; null until final
  const m = s?.done ? Six.edge(p, s) : null;
  return m == null ? null : m > 0 ? "W" : m < 0 ? "L" : "P";
};
Six.now = (p, s) => {                               // where the pick stands right now, in words
  const m = Six.edge(p, s);
  if (m == null) return null;
  const a = Math.abs(m), cls = m > 0 ? "up" : m < 0 ? "down" : "even";
  return { m, cls, t: p.line == null ? (m > 0 ? `Winning by ${a}` : m < 0 ? `Trailing by ${a}` : "Tied") : m > 0 ? `Covering by ${a}` : m < 0 ? `${a} short` : "On the number" };
};
Six.view = async () => {
  clearInterval(Six.timer);
  const on = stillOn();
  const d = await fetch("cards/cards.json", { cache: "no-cache" }).then(r => r.ok ? r.json() : null).catch(() => null);
  const all = d ? [...d.six, ...d.cbb] : [];
  const SD = {}, S = {};
  await Promise.all([...new Set(all.map(p => p.sport))].map(async x => { SD[x] = await sportData(x).catch(() => null); }));
  const res = p => ({ WIN: "W", LOSS: "L", PUSH: "P", VOID: "V" })[p.result] || Six.grade(p, S[p.gid]);
  const profit = p => { const r = res(p); return r === "W" ? p.units * (100 / p.pct - 1) : r === "L" ? -p.units : 0; };
  const days = [...new Set(all.map(p => p.day))].sort().reverse();
  let day = days[0];
  const need = () => all.filter(p => p.start && new Date(p.start) < Date.now() && !S[p.gid]?.done && (!p.result || p.day === day));
  const refresh = async () => { const n = need(); if (n.length) Object.assign(S, await Six.scores(n)); return n.length; };
  await refresh();
  if (!on()) return;
  const record = ps => {
    const g = ps.filter(p => ["W", "L", "P"].includes(res(p))), c = k => g.filter(p => res(p) === k).length, u = g.reduce((s, p) => s + profit(p), 0);
    return g.length ? { t: `${c("W")}-${c("L")}${c("P") ? "-" + c("P") : ""} · ${fmt.sgn(u, 2)}u`, cls: u > 0 ? "pos" : u < 0 ? "neg" : "" } : { t: "–", cls: "" };
  };
  const one = p => {                                 // one pick as a scoreboard: upcoming, live or final
    const d1 = SD[p.sport], r = res(p), s = S[p.gid], now = s?.pts ? Six.now(p, s) : null, t = d1 ? team(d1, p.team) : null;
    const state = s?.state === "in" && !r ? "in" : r || s?.state === "post" ? "post" : "pre", g = d1 && [...(d1.predictions || []), ...(d1.schedule || [])].find(x => x.id === p.gid);
    const ids = s?.sides?.length === 2 ? s.sides.map(x => x.id) : g ? [g.away, g.home] : null, names = p.game.split(" @ ");
    const sides = names.slice(0, 2).map((n, i) => {
      const id = ids?.[i], x = id && d1 ? team(d1, id) : null, e = s?.sides?.find(y => y.id === id);
      return { label: x?.short || e?.abbr || n, logo: x?.logo || e?.logo, color: x?.color || e?.color, score: state === "pre" ? null : Arc.score(s, id, i === 1), mine: id === p.team, href: x ? `#/${p.sport}/team/${id}` : null };
    });
    const cls = r === "W" ? "up" : r === "L" ? "down" : state === "in" ? now?.cls || "even" : "";
    const say = r === "V" ? "Void" : r ? `${{ W: "Won", L: "Lost", P: "Push" }[r]} ${fmt.sgn(profit(p), 2)}u` : state === "in" ? now?.t || "Live" : "";
    return h("article", { class: `lv-card ${state} ${cls}` },
      Arc.top({ key: p.gid, sport: p.sport, state, L: s, left: p.start ? Arc.when(p.start) : "Today", right: `${p.units}U`, units: true, sides }),
      h("div", { class: "lv-body" },
        h("div", { class: "lv-pick" }, h("b", {}, `${t?.short || t?.name || "?"} ${p.line == null ? "ML" : fmtSpread(p.line)}`),
          h("span", { class: "mono", title: `Novig's posted price when logged: ${p.pct}%` }, american(p.pct / 100)), h("span", { class: "chip league" }, SPORTS[p.sport].name), say ? h("strong", {}, say) : null),
        state !== "pre" && now ? Arc.tug(p.sport, now.m, ["Losing", p.line == null ? "Tied" : "Our line", "Winning"], now.t) : null,
        p.why ? h("div", { class: "small yak-why" }, p.why) : null));
  };
  const body = h("div");
  const sect = (title, sub, ps, none) => h("section", { class: "lv-wrap" }, h("div", { class: "lv-head" }, h("h2", { class: "plain" }, title), h("span", {}, sub)),
    ps.length ? h("div", { class: "lv-grid" }, ps.map(one)) : none ? h("div", { class: "muted" }, none) : null);
  const tape = ps => ps.filter(p => ["W", "L", "P"].includes(res(p))).map(p => h("span", { class: `lv-r ${res(p)}`, title: p.game }, res(p)));
  const draw = () => {
    const six = d.six.filter(p => p.day === day), cbb = d.cbb.filter(p => p.day === day);
    const tile = (lab, x) => h("div", { class: "yak-tile" }, h("span", {}, lab), h("b", { class: x.cls }, x.t));
    const live = [...six, ...cbb].filter(p => S[p.gid]?.state === "in" && S[p.gid].sides?.length === 2 && !res(p));
    const good = live.filter(p => Six.edge(p, S[p.gid]) > 0).length, done = tape([...six, ...cbb]);
    const note = (ps, t) => { const n = ps.filter(p => live.includes(p)).length; return `${t} · Novig prices${n ? ` · ${n} live above` : ""}`; };
    body.replaceChildren(
      live.length ? h("section", { class: "lv-wrap", "aria-label": "Live now" },
        h("div", { class: "lv-head" }, h("h2", {}, "Live now"), h("span", {}, `${good} of ${live.length} winning`), done.length ? h("div", { class: "lv-tape" }, done) : null),
        h("div", { class: "lv-grid" }, live.map(one))) : "",
      h("div", { class: "yak-hero" }, tile("Magical 6 this day", record(six)), tile("Magical 6 all-time", record(d.six)), tile("CBB this day", record(cbb)), tile("CBB all-time", record(d.cbb))),
      sect("✨ Magical 6", note(six, `${six.reduce((s, p) => s + p.units, 0)}U total`), six.filter(p => !live.includes(p)), six.length ? "" : "No Magical 6 this day."),
      sect("🏀 Top 5 CBB", note(cbb, "1U each"), cbb.filter(p => !live.includes(p)), cbb.length ? "" : "No CBB card this day."));
  };
  const pick = h("select", { class: "in", "aria-label": "Day", onchange: e => { day = e.target.value; draw(); refresh().then(n => { if (n && on()) draw(); }); } },
    days.map(x => h("option", { value: x, selected: x === day }, new Date(x + "T12:00:00").toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" }))));
  Arc.seen = {};
  mount(h("div", { class: "pr-hero" }, h("div", {}, h("h1", {}, "Magical 6"),
      h("p", {}, "Our six favorite moneylines and spreads of the day, plus our top 5 college hoops plays.")), days.length ? pick : null),
    days.length ? body : h("div", { class: "card empty" }, "The next card shows up here."),
    h("div", { class: "note" }, "Prices are Novig's when each pick was logged, before the game started; they move, so check yours. ",
      "Unit sizes rank how much we like a play. They aren't a proven edge: both cards are tests that began Jan 2, 2027 on this page. For fun and analysis, not betting advice."));
  if (!days.length) return;
  draw();
  Six.timer = setInterval(async () => { if (!on()) return clearInterval(Six.timer); if (!document.hidden && await refresh() && on()) draw(); }, 30e3);
};

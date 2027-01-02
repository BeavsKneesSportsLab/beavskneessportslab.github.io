/* six.js — Magical 6 (best moneylines and spreads of the day, sized 5/4/3/2/2/2U) and the top 5 college hoops plays (1U each).
   cards/cards.json is pushed from the Mac by "Odds tracker/site_cards.py"; scores and results are worked out here from ESPN. */
const Six = { timer: null };
Six.scores = async picks => {                       // gid -> {state, detail, pts: {teamId: score}}, one ESPN call per sport and date
  const day = p => new Date(p.start).toLocaleDateString("en-CA", { timeZone: "America/New_York" }).replace(/-/g, "");
  const out = {};
  await Promise.all([...new Set(picks.map(p => `${p.sport}|${day(p)}`))].map(async k => {
    const [sp, d] = k.split("|"), extra = sp === "cfb" ? "&groups=80&limit=300" : sp === "cbb" ? "&groups=50&limit=500" : "";
    try {
      const j = await fetch(`https://site.api.espn.com/apis/site/v2/sports/${SPORTS[sp].path}/scoreboard?dates=${d}${extra}`).then(r => r.json());
      for (const e of j.events || []) {
        const c = e.competitions[0], st = c.status?.type || {};
        out[e.id] = { state: st.state, done: !!st.completed, detail: st.shortDetail, half: st.name === "STATUS_HALFTIME", period: c.status?.period || 0, clock: c.status?.clock || 0,
                      pts: Object.fromEntries(c.competitors.map(x => [x.team.id, +x.score])), abbr: Object.fromEntries(c.competitors.map(x => [x.team.id, x.team.abbreviation])),
                      sides: c.competitors.slice().sort((a, b) => a.homeAway < b.homeAway ? -1 : 1).map(x => ({ id: x.team.id, abbr: x.team.abbreviation, logo: x.team.logo, color: "#" + (x.team.color || "444") })) };
      }
    } catch { /* keep the scheduled view */ }
  }));
  return out;
};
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
Six.CLOCK = { nba: [4, 720], cbb: [2, 1200], nfl: [4, 900], cfb: [4, 900], nhl: [3, 1200] };   // periods, seconds each
Six.SWING = { nba: 12, cbb: 12, nfl: 10, cfb: 10, nhl: 2 };                                      // lead that nearly fills the meter
Six.seen = {};                                      // last scores shown, so a change can pop
Six.live = (p, s) => {                              // arcade scoreboard for a game in progress
  const now = Six.now(p, s), [n, len] = Six.CLOCK[p.sport] || [4, 900], ot = s.period > n;
  const fill = i => ot || i < s.period - 1 ? 100 : i > s.period - 1 ? 0 : s.half ? 100 : Math.round(100 * (1 - Math.min(s.clock, len) / len));
  const x = now ? 50 + 46 * Math.tanh(now.m / (Six.SWING[p.sport] || 10)) : 50, old = Six.seen[p.gid] || {};
  Six.seen[p.gid] = s.pts;
  const mine = s.sides.find(t => t.id === p.team), side = t => {
    const up = t.id in old ? s.pts[t.id] - old[t.id] : 0;
    return h("div", { class: "lv-side" + (t.id === p.team ? " mine" : "") }, h("img", { src: t.logo || "", alt: "" }), h("span", {}, t.abbr),
      h("b", { class: "lv-num" + (up > 0 ? " bump" : "") }, s.pts[t.id], up > 0 ? h("i", { class: "lv-plus", "aria-hidden": "true" }, `+${up}`) : null));
  };
  return h("article", { class: `lv-card ${now?.cls || "even"}`, style: { "--a": s.sides[0].color, "--b": s.sides[1]?.color || "#444" } },
    h("div", { class: "lv-top" },
      h("div", { class: "lv-bar" }, h("span", { class: "lv-on" }, h("span", { class: "live-dot" }), s.half ? "Halftime" : s.detail), h("span", { class: "lv-u" }, `${p.units}U`)),
      h("div", { class: "lv-score" }, side(s.sides[0]), h("em", {}, "VS"), side(s.sides[1]))),
    h("div", { class: "lv-clock", title: "Game progress" }, Array.from({ length: n }, (_, i) => h("i", {}, h("u", { style: { width: fill(i) + "%" } })))),
    h("div", { class: "lv-body" },
      h("div", { class: "lv-pick" }, h("b", {}, `${mine?.abbr || ""} ${p.line == null ? "ML" : fmtSpread(p.line)}`), h("span", { class: "mono" }, american(p.pct / 100)), h("strong", {}, now?.t || "")),
      h("div", { class: "lv-tug", role: "img", "aria-label": now?.t || "" }, h("u", { style: x >= 50 ? { left: "50%", width: x - 50 + "%" } : { left: x + "%", width: 50 - x + "%" } }), h("s"), h("i", { style: { left: x + "%" } })),
      h("div", { class: "lv-ends" }, h("span", {}, "Losing"), h("span", {}, p.line == null ? "Tied" : "Our line"), h("span", {}, "Winning"))));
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
  const need = () => all.filter(p => p.start && new Date(p.start) < Date.now() && !p.result && !S[p.gid]?.done);
  const refresh = async () => { const n = need(); if (n.length) Object.assign(S, await Six.scores(n)); return n.length; };
  await refresh();
  if (!on()) return;
  const record = ps => {
    const g = ps.filter(p => ["W", "L", "P"].includes(res(p))), c = k => g.filter(p => res(p) === k).length, u = g.reduce((s, p) => s + profit(p), 0);
    return g.length ? { t: `${c("W")}-${c("L")}${c("P") ? "-" + c("P") : ""} · ${fmt.sgn(u, 2)}u`, cls: u > 0 ? "pos" : u < 0 ? "neg" : "" } : { t: "–", cls: "" };
  };
  const row = p => {
    const t = SD[p.sport] ? team(SD[p.sport], p.team) : { short: "?" }, r = res(p), s = S[p.gid], name = t.short || t.name;
    const score = s && s.state !== "pre" ? Object.keys(s.pts).map(i => `${s.abbr[i]} ${s.pts[i]}`).join(", ") : "";
    return h("div", { class: "yak-pick" + (r && r !== "V" ? ` r-${r}` : "") },
      h("div", { class: `yak-u u${p.units}` }, `${p.units}U`),
      t.logo ? h("img", { class: "yak-logo", src: t.logo, alt: "", loading: "lazy", style: { width: "44px", height: "44px" } }) : h("span", { class: "yak-logo ph", style: { width: "44px", height: "44px" } }, name.slice(0, 2)),
      h("div", { class: "yak-main" },
        h("div", { class: "yak-top" },
          h("b", { class: "yak-name" }, `${name} ${p.line == null ? "ML" : fmtSpread(p.line)}`),
          h("span", { class: "mono yak-odds", title: `Novig's posted price when logged: ${p.pct}%` }, american(p.pct / 100)),
          h("span", { class: "chip league" }, SPORTS[p.sport].name),
          r === "V" ? h("span", { class: "chip" }, "Void") : r ? h("span", { class: `chip ${r === "W" ? "good" : r === "L" ? "bad" : ""}` }, `${{ W: "Won", L: "Lost", P: "Push" }[r]} ${fmt.sgn(profit(p), 2)}u`)
            : s?.state === "in" ? h("span", { class: `lv-chip ${Six.now(p, s)?.cls || "even"}` }, h("span", { class: "live-dot" }), Six.now(p, s)?.t || "Live") : null),
        h("div", { class: "small muted yak-game" }, p.game, p.start ? ` · ${fmt.time(p.start)}` : "", score ? ` · ${score}` : ""),
        p.why ? h("div", { class: "small yak-why" }, p.why) : null));
  };
  const days = [...new Set(all.map(p => p.day))].sort().reverse();
  let day = days[0];
  const body = h("div");
  const card = (title, sub, ps, none) => h("div", { class: "card" }, h("div", { class: "card-head" }, h("h2", {}, title), h("span", { class: "muted small" }, sub)),
    ps.length ? ps.map(row) : h("div", { class: "muted" }, none));
  const tape = ps => ps.filter(p => ["W", "L", "P"].includes(res(p))).map(p => h("span", { class: `lv-r ${res(p)}`, title: p.game }, res(p)));
  const draw = () => {
    const six = d.six.filter(p => p.day === day), cbb = d.cbb.filter(p => p.day === day);
    const tile = (lab, x) => h("div", { class: "yak-tile" }, h("span", {}, lab), h("b", { class: x.cls }, x.t));
    const live = [...six, ...cbb].filter(p => S[p.gid]?.state === "in" && S[p.gid].sides?.length === 2 && !res(p));
    const good = live.filter(p => Six.edge(p, S[p.gid]) > 0).length, done = tape([...six, ...cbb]);
    body.replaceChildren(
      live.length ? h("section", { class: "lv-wrap", "aria-label": "Live now" },
        h("div", { class: "lv-head" }, h("h2", {}, "Live now"), h("span", {}, `${good} of ${live.length} winning`), done.length ? h("div", { class: "lv-tape" }, done) : null),
        h("div", { class: "lv-grid" }, live.map(p => Six.live(p, S[p.gid])))) : "",
      h("div", { class: "yak-hero" }, tile("Magical 6 this day", record(six)), tile("Magical 6 all-time", record(d.six)), tile("CBB this day", record(cbb)), tile("CBB all-time", record(d.cbb))),
      h("div", { class: "grid g2" },
        card("✨ Magical 6", `${six.reduce((s, p) => s + p.units, 0)}U total · Novig prices`, six, "No Magical 6 this day."),
        card("🏀 Top 5 CBB", "1U each · Novig prices", cbb, "No CBB card this day.")));
  };
  const pick = h("select", { class: "in", "aria-label": "Day", onchange: e => { day = e.target.value; draw(); } },
    days.map(x => h("option", { value: x, selected: x === day }, new Date(x + "T12:00:00").toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" }))));
  Six.seen = {};
  mount(h("div", { class: "pr-hero" }, h("div", {}, h("h1", {}, "Magical 6"),
      h("p", {}, "Our six favorite moneylines and spreads of the day, plus our top 5 college hoops plays.")), days.length ? pick : null),
    days.length ? body : h("div", { class: "card empty" }, "The next card shows up here."),
    h("div", { class: "note" }, "Prices are Novig's when each pick was logged, before the game started; they move, so check yours. ",
      "Unit sizes rank how much we like a play. They aren't a proven edge: both cards are tests that began Jan 2, 2027 on this page. For fun and analysis, not betting advice."));
  if (!days.length) return;
  draw();
  Six.timer = setInterval(async () => { if (!on()) return clearInterval(Six.timer); if (!document.hidden && await refresh() && on()) draw(); }, 30e3);
};

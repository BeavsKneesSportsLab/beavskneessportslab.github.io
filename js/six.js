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
        out[e.id] = { state: st.state, done: !!st.completed, detail: st.shortDetail, pts: Object.fromEntries(c.competitors.map(x => [x.team.id, +x.score])),
                      abbr: Object.fromEntries(c.competitors.map(x => [x.team.id, x.team.abbreviation])) };
      }
    } catch { /* keep the scheduled view */ }
  }));
  return out;
};
Six.grade = (p, s) => {                             // W / L / P from the final score, by team id; null until final
  const ids = Object.keys(s?.pts || {});
  if (!s?.done || !(p.team in s.pts) || ids.length !== 2) return null;
  const m = s.pts[p.team] - s.pts[ids.find(i => i !== p.team)] + (p.line || 0);
  return m > 0 ? "W" : m < 0 ? "L" : "P";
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
            : s?.state === "in" ? h("span", { class: "chip warn" }, h("span", { class: "live-dot" }), s.detail) : null),
        h("div", { class: "small muted yak-game" }, p.game, p.start ? ` · ${fmt.time(p.start)}` : "", score ? ` · ${score}` : ""),
        p.why ? h("div", { class: "small yak-why" }, p.why) : null));
  };
  const days = [...new Set(all.map(p => p.day))].sort().reverse();
  let day = days[0];
  const body = h("div");
  const card = (title, sub, ps, none) => h("div", { class: "card" }, h("div", { class: "card-head" }, h("h2", {}, title), h("span", { class: "muted small" }, sub)),
    ps.length ? ps.map(row) : h("div", { class: "muted" }, none));
  const draw = () => {
    const six = d.six.filter(p => p.day === day), cbb = d.cbb.filter(p => p.day === day);
    const tile = (lab, x) => h("div", { class: "yak-tile" }, h("span", {}, lab), h("b", { class: x.cls }, x.t));
    body.replaceChildren(
      h("div", { class: "toolbar" }, h("select", { class: "in", "aria-label": "Day", onchange: e => { day = e.target.value; draw(); } },
        days.map(x => h("option", { value: x, selected: x === day }, new Date(x + "T12:00:00").toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" }))))),
      h("div", { class: "yak-hero" }, tile("Magical 6 this day", record(six)), tile("Magical 6 all-time", record(d.six)), tile("CBB this day", record(cbb)), tile("CBB all-time", record(d.cbb))),
      h("div", { class: "grid g2" },
        card("✨ Magical 6", `${six.reduce((s, p) => s + p.units, 0)}U total · Novig prices`, six, "No Magical 6 this day."),
        card("🏀 Top 5 CBB", "1U each · Novig prices", cbb, "No CBB card this day.")));
  };
  mount(h("h1", {}, "Magical 6"),
    h("p", { class: "lede" }, "Our six favorite moneylines and spreads of the day, any sport, plus our top 5 college hoops plays."),
    days.length ? body : h("div", { class: "card empty" }, "The next card shows up here."),
    h("div", { class: "note" }, "Prices are Novig's when each pick was logged, before the game started; they move, so check yours. ",
      "Unit sizes rank how much we like a play. They aren't a proven edge: both cards are tests that began Jan 2, 2027 on this page. For fun and analysis, not betting advice."));
  if (!days.length) return;
  draw();
  Six.timer = setInterval(async () => { if (!on()) return clearInterval(Six.timer); if (!document.hidden && await refresh() && on()) draw(); }, 60e3);
};

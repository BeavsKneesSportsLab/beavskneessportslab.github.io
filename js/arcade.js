/* arcade.js — the scoreboard every game card shares (home, predictions, bowls, Magical 6).
   Live state comes from liveScores() in home.js; the look is the .lv- block in css/app.css. */
const Arc = { seen: {} };                            // last scores shown, so a change can pop
Arc.CLOCK = { nba: [4, 720], cbb: [2, 1200], nfl: [4, 900], cfb: [4, 900], nhl: [3, 1200] };   // periods, seconds each (baseball has no clock)
Arc.SWING = { nba: 12, cbb: 12, nfl: 10, cfb: 10, nhl: 2, mlb: 3 };                              // lead that nearly fills the meter
Arc.ink = color => {                                 // team color, darkened until white text reads on it
  const m = /^#?([0-9a-f]{6})$/i.exec(color || ""); if (!m) return "#3a3a3a";
  let c = [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16));
  const lum = () => c.map(v => (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
  while (lum() > 0.16) c = c.map(v => v * 0.93);
  return `rgb(${c.map(Math.round).join(",")})`;
};
Arc.score = (L, id, isHome) => !L || L.state === "pre" ? null : L.pts && id in L.pts ? L.pts[id] : isHome ? L.hs : L.as;   // by team id: home and away can differ at neutral sites
Arc.when = date => ptDay(date) === ptDay(Date.now()) ? fmt.time(date) : `${fmt.date(date)} · ${fmt.time(date)}`;
/* o: {key, sport, state, L, left, right, sides: [away, home]}; a side: {label, logo, color, score, big, cap, sub, mine, href, attrs, cls} */
Arc.top = o => {
  const live = o.state === "in", post = o.state === "post", L = o.L || {}, old = Arc.seen[o.key] || {};
  const sc = o.sides.map(s => s.score == null ? null : +s.score);
  const side = (s, i) => {
    const up = live && old[i] != null && sc[i] != null ? sc[i] - old[i] : 0;
    const lost = post && sc[0] != null && sc[i] < sc[1 - i];
    return h(s.attrs ? "button" : s.href ? "a" : "div", { class: `lv-side${s.mine ? " mine" : ""}${lost ? " lost" : ""} ${s.cls || ""}`, ...(s.attrs || (s.href ? { href: s.href } : {})) },
      s.logo ? h("img", { src: s.logo, alt: "", loading: "lazy" }) : h("span", { class: "lv-ph" }, "?"),
      h("span", { class: "lv-nm" }, s.label),
      s.sub ? h("small", {}, s.sub) : null,
      sc[i] != null ? h("b", { class: "lv-num" + (up > 0 ? " bump" : "") }, sc[i], up > 0 ? h("i", { class: "lv-plus", "aria-hidden": "true" }, `+${up}`) : null)
        : s.big ? h("b", { class: "lv-num sm" }, s.big) : null,
      sc[i] == null && s.cap ? h("small", {}, s.cap) : null);
  };
  if (live) Arc.seen[o.key] = sc;
  const K = Arc.CLOCK[o.sport];
  const fill = i => L.period > K[0] || i < L.period - 1 ? 100 : i > L.period - 1 ? 0 : L.half ? 100 : Math.round(100 * (1 - Math.min(L.clock, K[1]) / K[1]));
  return [h("div", { class: "lv-top", style: { "--a": Arc.ink(o.sides[0].color), "--b": Arc.ink(o.sides[1].color) } },
    h("div", { class: "lv-bar" },
      h("span", { class: "lv-on" }, live ? h("span", { class: "live-dot" }) : null, live ? (L.half ? "Halftime" : L.detail || "Live") : post ? L.detail || "Final" : o.left),
      o.right ? h("span", { class: o.units ? "lv-u" : "lv-on" }, o.right) : null),
    h("div", { class: "lv-score" }, side(o.sides[0], 0), h("em", {}, "VS"), side(o.sides[1], 1))),
    live && K && L.period ? h("div", { class: "lv-clock", title: "Game progress" }, Array.from({ length: K[0] }, (_, i) => h("i", {}, h("u", { style: { width: fill(i) + "%" } })))) : null];
};
/* marker on a bar: m > 0 goes right, and a lead of SWING nearly fills it */
Arc.tug = (sport, m, ends, label, plain) => {
  const x = 50 + 46 * Math.tanh(m / (Arc.SWING[sport] || 10));
  return [h("div", { class: "lv-tug" + (plain ? " plain" : ""), role: "img", "aria-label": label },
      h("u", { style: x >= 50 ? { left: "50%", width: x - 50 + "%" } : { left: x + "%", width: 50 - x + "%" } }), h("s"), h("i", { style: { left: x + "%" } })),
    h("div", { class: "lv-ends" }, ends.map(e => h("span", {}, e)))];
};
/* who leads a live game; home is on the right, like the scoreboard */
Arc.lead = (sport, as, hs, A, H) => {
  const m = hs - as, t = m === 0 ? "Tied" : `${m > 0 ? H : A} up ${Math.abs(m)}`;
  return [h("div", { class: "lv-lead" }, t), Arc.tug(sport, m, [A, "Tied", H], t, true)];
};

/* bowls.js — "Bowl Games": every FBS bowl and playoff game with our model's pick, the DraftKings line and the
   result, grading the model straight up and against the line as games go final. All from data/cfb.json
   (postseason games are ESPN week 1 of season type 3; "bowl" is the game's ESPN note, e.g. "Las Vegas Bowl"). */
const Bowls = {};
Bowls.view = async () => {
  const d = await sportData("cfb");
  const T = id => team(d, id);
  const real = id => id && !String(id).startsWith("-");
  const games = d.schedule.filter(g => g.week === 1 && g.date >= `${d.season || 2026}-12-01`).sort((a, b) => a.date.localeCompare(b.date));
  const isCFP = g => /playoff/i.test(g.bowl || "") || g.id in CFP_GIDS;
  const beavs = games.find(g => [g.home, g.away].includes("204"));

  const graded = games.map(g => {
    const ok = real(g.home) && real(g.away) && g.margin != null;
    const fav = ok ? (g.margin >= 0 ? g.home : g.away) : null;
    const fin = g.state === "post" && g.hs != null;
    const su = fin && ok ? ((g.hs > g.as) === (fav === g.home) ? "W" : "L") : null;
    const sp = g.mkt?.spread;
    let ats = null, atsSide = null;
    if (ok && sp != null) {
      atsSide = g.margin + sp > 0 ? g.home : g.away;                         // model's side vs the line
      if (fin) { const r = g.hs - g.as + sp; ats = r === 0 ? "P" : (r > 0) === (atsSide === g.home) ? "W" : "L"; }
    }
    return { g, ok, fav, fin, su, ats, atsSide };
  });
  const rec = k => { const r = graded.filter(x => x[k]); const w = r.filter(x => x[k] === "W").length, l = r.filter(x => x[k] === "L").length;
    return r.length ? `${w}-${l}${r.length - w - l ? "-" + (r.length - w - l) : ""}` : "0-0"; };
  const chip = (res, txt) => res ? h("span", { class: `chip ${res === "W" ? "good" : res === "L" ? "bad" : ""}` }, `${res === "W" ? "✓" : res === "L" ? "✗" : "Push"} ${txt}`) : null;

  const side = (x, id, s) => {
    const t = T(id);
    if (!real(id)) return h("div", { class: "tp-team muted" }, h("span", { class: "tp-nm" }, "TBD"), h("span", { class: "small" }, "playoff winner"));
    return h("a", { class: "tp-team" + (x.fav === id ? " tp-pick" : ""), href: `#/cfb/team/${id}` }, logo(t),
      t.ap ? h("span", { class: "muted small" }, `#${t.ap}`) : null, h("span", { class: "tp-nm" }, t.short),
      h("span", { class: "muted small" }, t.record || ""), x.fin ? h("b", { class: "tp-score" }, s) : null);
  };
  const card = x => {
    const g = x.g, name = g.bowl ? g.bowl.replace(/^College Football Playoff /, "CFP ") : g.venue || "Bowl game";
    const pFav = x.ok ? (x.fav === g.home ? g.pHome : 1 - g.pHome) : null;
    return h("div", { class: "card tp-game" + ([g.home, g.away].includes("204") ? " bw-beavs" : "") },
      h("div", { class: "card-head" }, h("h3", {}, name, isCFP(g) ? h("span", { class: "chip accent", style: { marginLeft: "6px" } }, "CFP") : null),
        h("span", { class: "muted small" }, x.fin ? "Final" : g.state === "in" ? (g.detail || "Live") : `${fmt.time(g.date)}${g.tv ? " · " + g.tv : ""}`)),
      side(x, g.away, g.as), side(x, g.home, g.hs),
      x.ok ? h("div", { class: "tp-calls" },
        h("div", {}, h("span", { class: "muted small" }, "Model "), h("b", {}, Math.abs(g.margin) < 0.5 ? "toss-up" : `${T(x.fav).short} by ${Math.abs(g.margin).toFixed(1)}`),
          pFav != null ? h("span", { class: "muted small" }, ` · ${fmt.pct(pFav)}`) : null, " ", chip(x.su, "SU")),
        g.mkt?.details ? h("div", {}, h("span", { class: "muted small" }, "DK "), h("b", {}, g.mkt.details),
          x.atsSide ? h("span", { class: "muted small" }, ` · model takes ${T(x.atsSide).abbr}`) : null, " ", chip(x.ats, "ATS")) : null)
        : h("div", { class: "small muted", style: { marginTop: "6px" } }, isCFP(g) ? h("a", { class: "link", href: "#/cfp" }, "Matchup set by the playoff → CFP Pick'em") : "Matchup TBD"),
      g.venue && g.bowl ? h("div", { class: "small muted", style: { marginTop: "4px" } }, g.venue) : null);
  };

  let filter = "all";
  const list = h("div");
  const draw = () => {
    const shown = graded.filter(x => filter === "all" || (filter === "cfp" ? isCFP(x.g) : !isCFP(x.g)));
    const days = [...new Set(shown.map(x => ptDay(x.g.date)))];
    list.replaceChildren(...days.map(day => h("div", {},
      h("h2", { class: "bw-day" }, new Date(day + "T12:00:00").toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })),
      h("div", { class: "grid g2 tp-grid" }, shown.filter(x => ptDay(x.g.date) === day).map(card)))));
  };
  const fin = graded.filter(x => x.fin).length;
  const bx = beavs && graded.find(x => x.g === beavs);
  const opp = beavs && T(beavs.home === "204" ? beavs.away : beavs.home);
  mount(
    h("h1", {}, "🏈 Bowl Games"),
    h("p", { class: "lede" }, `All ${games.length} postseason games, bowls and playoff, with our model's pick and the DraftKings line. The model's record grades itself as games go final.`),
    h("div", { class: "yak-hero" },
      h("div", { class: "yak-tile" }, h("span", {}, "Games"), h("b", {}, `${fin} / ${games.length} final`)),
      h("div", { class: "yak-tile" }, h("span", {}, "Model straight up"), h("b", {}, rec("su"))),
      h("div", { class: "yak-tile" }, h("span", {}, "Model vs the line"), h("b", {}, rec("ats"))),
      beavs ? h("div", { class: "yak-tile" }, h("span", {}, "🦫 Beavs"), h("b", {}, `vs ${opp.short}, ${new Date(beavs.date).toLocaleDateString(undefined, { month: "short", day: "numeric" })}`)) : null),
    bx ? h("div", { class: "bw-feature" }, h("h2", {}, "🦫 Oregon State's bowl"), card(bx)) : null,
    h("div", { class: "toolbar" }, seg([["all", "All games"], ["bowls", "Bowls"], ["cfp", "Playoff"]], filter, v => { filter = v; draw(); })),
    list,
    h("div", { class: "note" }, "Model = our power ratings on a neutral field (home field only for first-round playoff games on campus). \"Model takes\" is the side of the DraftKings spread the model's number is on. Lines update until kickoff and grade at the last line posted. Opt-outs and coaching changes hit bowls hard and the model doesn't see them. For fun, not betting advice."));
  draw();
};
const CFP_GIDS = { "401874295": 1, "401874296": 1, "401874297": 1, "401874298": 1, "401874299": 1, "401874320": 1, "401874321": 1, "401874342": 1, "401874300": 1, "401874301": 1, "401874322": 1 };

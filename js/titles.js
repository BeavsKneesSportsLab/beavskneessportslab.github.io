/* titles.js — "Title Picks": Parker's conference-championship calls and his 12-team CFP bracket.
   Hand-written (like ballot.js). Lines are DraftKings, locked when the picks were made; results, covers and
   the model's take come live from data/cfb.json + data/cfb_playoff.json, so it grades itself. */
const TITLE_PICKS = {
  madeAt: "2026-11-30",
  book: "DraftKings",
  // game: ESPN game id · win: team picked to win · ats: [team, line from that team's side]
  games: [
    { conf: "SEC", game: "401869545", win: "61", ats: ["251", 9.5] },
    { conf: "Big Ten", game: "401869534", win: "84", ats: ["26", 13.5] },
    { conf: "Big 12", game: "401869533", win: "2641", ats: ["2641", 2.5] },
    { conf: "ACC", game: "401858318", win: "2390", ats: ["2390", -3.5] },
    { conf: "Pac-12", game: "401869542", win: "68", ats: ["21", 16.5] },
    { conf: "Mountain West", game: "401874049", win: "167", ats: ["2449", 7] },
    { conf: "American", game: "401869532", win: "249", ats: ["249", 7.5] },
    { conf: "Sun Belt", game: "401869546", win: "290", ats: ["290", -3] },
    { conf: "Conference USA", game: "401869535", win: "2335", ats: ["2335", -13.5] },
    { conf: "MAC", game: "401869536", win: "2084", ats: ["2084", 7.5] },
  ],
  // 12-team CFP field, seed 1 first
  cfp: ["61", "2390", "87", "251", "2641", "254", "84", "2633", "154", "2294", "252", "68"],
};

const Titles = {};
Titles.view = async (embedded) => {
  const [d, po] = await Promise.all([sportData("cfb"), load("cfb_playoff").catch(() => null)]);
  const P = TITLE_PICKS;
  const G = Object.fromEntries(d.schedule.map(g => [g.id, g]));
  const T = id => team(d, id);
  const line = x => (x > 0 ? "+" : "") + x;
  const sgnPick = (tid, ln) => `${T(tid).short} ${ln === 0 ? "PK" : line(ln)}`;

  const graded = P.games.map(p => {
    const g = G[p.game] || {};
    const fin = g.state === "post" && g.hs != null;
    const mg = id => (id === g.home ? g.hs - g.as : g.as - g.hs);           // margin from that team's side
    const su = fin ? (mg(p.win) > 0 ? "W" : "L") : null;
    const c = fin ? mg(p.ats[0]) + p.ats[1] : null;
    const ats = fin ? (c > 0 ? "W" : c < 0 ? "L" : "P") : null;
    const both = p.win === p.ats[0];
    const mm = g.margin == null ? null : { fav: g.margin >= 0 ? g.home : g.away, by: Math.abs(g.margin) };
    return { ...p, g, fin, rSu: su, rAts: ats, both, mm };
  });
  const rec = k => { const r = graded.filter(x => x[k]); const w = r.filter(x => x[k] === "W").length, l = r.filter(x => x[k] === "L").length;
    return r.length ? `${w}-${l}${r.length - w - l ? "-" + (r.length - w - l) : ""}` : "0-0"; };
  const chip = (res, txt) => res ? h("span", { class: `chip ${res === "W" ? "good" : res === "L" ? "bad" : ""}` }, `${res === "W" ? "✓" : res === "L" ? "✗" : "Push"} ${txt}`) : null;

  const gameCard = x => {
    const g = x.g, a = T(g.away), hm = T(g.home);
    const side = (t, s) => h("div", { class: "tp-team" + (x.win === t.id ? " tp-pick" : "") }, logo(t), h("span", { class: "tp-nm" }, t.short),
      h("span", { class: "muted small" }, t.record || ""), x.fin ? h("b", { class: "tp-score" }, s) : null);
    return h("div", { class: "card tp-game" },
      h("div", { class: "card-head" }, h("h3", {}, x.conf), h("span", { class: "muted small" },
        x.fin ? "Final" : g.date ? `${fmt.date(g.date)} ${fmt.time(g.date)}${g.neutral ? " · neutral" : ""}${g.tv ? " · " + g.tv : ""}` : "")),
      side(a, g.as), side(hm, g.hs),
      h("div", { class: "tp-calls" },
        h("div", {}, h("span", { class: "muted small" }, "Winner "), h("b", {}, T(x.win).short), " ", chip(x.rSu, "SU")),
        h("div", {}, h("span", { class: "muted small" }, "Cover "), h("b", {}, sgnPick(...x.ats)), x.both ? h("span", { class: "muted small" }, " · win and cover") : null, " ", chip(x.rAts, "ATS"))),
      x.mm ? h("div", { class: "small muted", style: { marginTop: "6px" } }, x.mm.by < 0.5 ? "Our model: toss-up" : `Our model: ${T(x.mm.fav).short} by ${x.mm.by.toFixed(1)}`,
        g.mkt?.details ? ` · line now ${g.mkt.details}` : "") : null);
  };

  const pr = po ? Object.fromEntries(po.teams.map(t => [t.id, t])) : {};
  const pct = v => v == null ? "" : v >= 0.995 ? ">99%" : v < 0.005 ? "<1%" : Math.round(100 * v) + "%";
  const seed = (n) => { const id = P.cfp[n - 1], t = T(id);
    return h("a", { class: "seed", href: `#/cfb/team/${id}` }, h("span", { class: "seed-n" }, n), logo(t), h("span", { class: "seed-nm" }, t.short),
      h("span", { class: "muted small" }, t.record || ""),
      pr[id] ? h("span", { class: "muted small", title: "Our model's chance this team makes the playoff" }, `model ${pct(pr[id].cfp)}`) : null); };
  const pair = (a, b) => h("div", { class: "br-game" }, seed(a), h("span", { class: "muted small", style: { padding: "0 8px" } }, "vs"), seed(b));
  const modelIn = po ? new Set(po.bracket.map(b => b.id)) : null;
  const diff = modelIn ? { add: P.cfp.filter(id => !modelIn.has(id)), drop: [...modelIn].filter(id => !P.cfp.includes(id)) } : null;
  const bracket = h("div", { class: "card", style: { marginTop: "16px" } },
    h("div", { class: "card-head" }, h("h2", {}, "🏈 Parker's CFP bracket"), h("span", { class: "muted small" }, "Top 4 seeds get byes · higher seed hosts round one")),
    h("div", { class: "bracket" },
      h("div", { class: "br-col" }, h("h3", {}, "First-round byes"), [1, 2, 3, 4].map(seed)),
      h("div", { class: "br-col" }, h("h3", {}, "First round → plays in the quarterfinal vs"),
        [[5, 12, 4], [6, 11, 3], [7, 10, 2], [8, 9, 1]].map(([a, b, q]) => h("div", {}, pair(a, b),
          h("div", { class: "muted small", style: { margin: "2px 0 0 8px" } }, `Winner gets #${q} ${T(P.cfp[q - 1]).short}`))))),
    diff && (diff.add.length || diff.drop.length) ? h("p", { class: "small muted", style: { marginTop: "10px" } },
      "Vs our model's projected field: ", diff.add.length ? `Parker has ${diff.add.map(id => T(id).short).join(", ")} in` : "",
      diff.add.length && diff.drop.length ? "; " : "", diff.drop.length ? `the model has ${diff.drop.map(id => T(id).short).join(", ")} instead` : "", ".")
      : diff ? h("p", { class: "small muted", style: { marginTop: "10px" } }, "Same 12 teams as our model's projected field.") : null);

  const head = h("div", { class: "yak-hero" },
    h("div", { class: "yak-tile" }, h("span", {}, "Winners"), h("b", {}, rec("rSu"))),
    h("div", { class: "yak-tile" }, h("span", {}, "Against the spread"), h("b", {}, rec("rAts"))),
    h("div", { class: "yak-tile" }, h("span", {}, "Games final"), h("b", {}, `${graded.filter(x => x.fin).length} / ${graded.length}`)),
    h("div", { class: "yak-tile" }, h("span", {}, "Lines"), h("b", {}, `${P.book}, ${new Date(P.madeAt + "T12:00:00").toLocaleDateString(undefined, { month: "short", day: "numeric" })}`)));
  mount(
    h("h1", {}, "🏆 Title Picks"),
    h("p", { class: "lede" }, "Parker's call for every FBS conference championship: who wins, and who covers, at the line when the picks were made. Then his 12-team playoff field. Results grade themselves as the games go final."),
    head,
    h("div", { class: "grid g2 tp-grid" }, graded.map(gameCard)),
    bracket,
    h("div", { class: "note" }, "Lines are what DraftKings posted when the picks were made and don't change; \"line now\" is the current number. For fun, not betting advice."));
};

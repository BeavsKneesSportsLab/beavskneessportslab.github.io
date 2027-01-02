/* main.js — router + nav. Routes: #/  #/{sport}/{tab}[/args...] */
const ROUTES = {
  ratings: s => Views.ratings(s), predictions: s => Views.predictions(s), standings: s => Views.standings(s), hunt: s => Views.hunt(s),
  rumors: s => Views.rumors(s), record: s => Views.record(s), player: (s, a) => Players.page(s, a), compare: (s, a) => Players.compare(s, a), hotstove: s => Players.hotStove(s), cards: (s, a) => UFC.cards(a), results: (s, a) => UFC.results(a), rankings: () => UFC.rankings(), elo: () => UFC.elo(), ufcmarket: () => UFC.market(), fighter: (s, a) => UFC.fighter(a), projections: s => Views.projections(s), board: s => Views.board(s), teams: s => Views.teams(s), team: (s, a) => Views.team(s, a[0]),
  sim: (s, a) => Sim.view(s, a), trade: (s, a) => Trade.view(s, a),
  disappoint: () => CFB.disappoint(), playoff: () => CFB.playoff(), poll: () => CFB.poll(), bowls: () => Bowls.view(), cfp: () => CFP.view(), heisman: () => CFB.heisman(), recruiting: () => CFB.recruiting(), portal: () => CFB.portal(), nflpipe: (s, a) => CFB.nflPipe(a),
};

function drawNav(sport, tab) {
  $("#sportNav").replaceChildren(...Object.entries(SPORTS).map(([k, s]) =>
    h("a", { href: `#/${k}/${defaultTab(k)}`, class: k === sport ? "on" : "" }, s.name, s.featured ? h("span", { class: "star" }, "★") : null)));
  const wide = t => h("span", { class: "nav-wide" }, t);          // dropped on phones so the row stays short
  const link = (href, key, label) => h("a", { href, class: "pk-nav" + (key && tab === key ? " on" : "") }, label);
  $("#featNav").replaceChildren(link("#/props", "props", ["🎯 ", wide("Player "), "Props"]), link("#/six", "six", ["✨ Magic", wide("al"), " 6"]), link("#/best", "best", "Best Bets"), link("#/pickem", "pickem", "Pick'em"),
    link("#/cfp", "cfp", ["🏆 CFP", wide(" Pick'em")]), link("#/bowls", "bowls", "🏈 Bowls"), link("portal-game/", null, "🎮 Portal GM"), link("#/beavers", "beavers", "🦫 Beavers"));
  $("#subNav").replaceChildren(...(sport ? SPORTS[sport].tabs.map(([k, label]) =>
    h("a", { href: `#/${sport}/${k}`, class: k === tab || (["team", "player", "compare"].includes(tab) && k === "teams") || (tab === "fighter" && k === "elo") ? "on" : "" }, label)) : []));
  const on = $("#subNav a.on");
  if (on) on.scrollIntoView({ block: "nearest", inline: "nearest" });
  subArrows();
}

/* tab-row arrows: shown only when there are more tabs off that edge */
function subArrows() {
  const n = $("#subNav"), L = $("#subL"), R = $("#subR");
  if (!n || !L) return;
  L.hidden = n.scrollLeft < 4;
  R.hidden = n.scrollLeft + n.clientWidth >= n.scrollWidth - 4;
}
document.addEventListener("DOMContentLoaded", () => {
  const n = $("#subNav");
  if (!n) return;
  n.addEventListener("scroll", subArrows, { passive: true });
  addEventListener("resize", subArrows);
  $("#subL").onclick = () => n.scrollBy({ left: -0.7 * n.clientWidth });
  $("#subR").onclick = () => n.scrollBy({ left: 0.7 * n.clientWidth });
});

async function route() {
  if (/^#\/yak\b/.test(location.hash)) { location.replace("#/best"); return; }   // YAK's Picks was retired 12/3/26
  if (/^#\/(cfb\/)?titles\b/.test(location.hash)) { location.replace("#/cfp"); return; }   // Title Picks retired 12/7/26
  const parts = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
  const sport = SPORTS[parts[0]] ? parts[0] : null;
  const tab = sport ? parts[1] || defaultTab(sport) : ["pickem", "beavers", "about", "best", "six", "cfp", "bowls", "props"].includes(parts[0]) ? parts[0] : null;
  drawNav(sport, tab);
  const meta = await load("meta").catch(() => ({}));
  const m = sport && meta[sport];
  // stale-data banner: the cloud build runs daily; >36h old or a failed build means something broke
  const bad = Object.entries(meta).filter(([k, v]) => (!sport || k === sport) && (v.status !== "ok" || Date.now() - new Date(v.built) > 36 * 3600e3));
  const banner = $("#staleBanner");
  if (banner) {
    banner.hidden = !bad.length;
    banner.textContent = bad.length ? `Heads up: ${bad.map(([k]) => SPORTS[k]?.name || k).join(", ")} data hasn't refreshed since ${fmt.ago(bad[0][1].built)}. Numbers may be out of date.` : "";
  }
  $("#foot").replaceChildren(h("a", { class: "link", href: "#/about" }, "How it works"), " · ", (m ? `${SPORTS[sport].full} data built ${fmt.ago(m.built)}${m.status !== "ok" ? ` - LAST BUILD ${m.status.toUpperCase()}, showing older data` : ""}. ` : "") +
    "Beavs Knees Sports Lab - independent fan project, not affiliated with Oregon State University or any league. Sources: ESPN, NHL & MLB stats APIs, osubeavers.com, CollegeFootballData, PropLine, Trade Rumors network. Ratings are our own models. For fun and analysis, not betting advice.");
  $("#app").replaceChildren(h("div", { class: "loading" }, "Loading…"));
  try {
    if (tab === "pickem") await Pickem.view();
    else if (tab === "best") await Best.view();
    else if (tab === "six") await Six.view();
    else if (tab === "props" && !sport) await Props.view();
    else if (tab === "cfp" && !sport) await CFP.view();
    else if (tab === "bowls" && !sport) await Bowls.view();
    else if (tab === "about") About.view();
    else if (tab === "beavers") await (parts[1] ? OSU.team(parts[1]) : OSU.view());
    else if (!sport) await Views.home();
    else if (ROUTES[tab]) await ROUTES[tab](sport, parts.slice(2));
    else mount(h("div", { class: "card empty" }, "Unknown page."));
  } catch (e) { console.error(e); mount(errorBox(e)); }
}

(function theme() {
  const saved = (() => { try { return localStorage.getItem("theme"); } catch { return null; } })();
  document.documentElement.dataset.theme = saved || "dark";   // black + orange is the house look
  $("#themeBtn").addEventListener("click", () => {
    const dark = document.documentElement.dataset.theme === "dark";
    document.documentElement.dataset.theme = dark ? "light" : "dark";
    try { localStorage.setItem("theme", document.documentElement.dataset.theme); } catch {}
  });
})();
window.addEventListener("hashchange", route);
window.addEventListener("hashchange", () => {        // GoatCounter: count each tab as a page view
  try { window.goatcounter?.count?.({ path: location.pathname + location.hash.replace(/^#/, "") || "/" }); } catch {}
});
route();

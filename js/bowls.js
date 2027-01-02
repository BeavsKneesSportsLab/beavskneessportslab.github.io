/* bowls.js — "Bowl Games": every FBS bowl and playoff game with our model's pick, the DraftKings line and the
   result, grading the model straight up and against the line as games go final. All from data/cfb.json
   (postseason games are ESPN week 1 of season type 3; "bowl" is the game's ESPN note, e.g. "Las Vegas Bowl").
   Bowl pick'em: pick the winner of every non-playoff bowl, straight up, 1 point each, each game locking at its own
   kickoff. Same Supabase account/table as Pick'em: sport "cfb", week "2026-bowls", game_id "bowl-<ESPN id>", line null.
   The server stamps updated_at, so a pick saved after kickoff is void. Playoff games are picked on #/cfp. */
const BOWL_WEEK = "2026-bowls";
const Bowls = {};
Bowls.view = async () => {
  const d = await sportData("cfb");
  const T = id => team(d, id);
  const real = id => id && !String(id).startsWith("-");
  const games = d.schedule.filter(g => g.week === 1 && g.date >= `${d.season || 2026}-12-01`).sort((a, b) => a.date.localeCompare(b.date));
  const isCFP = g => /playoff/i.test(g.bowl || "") || g.id in CFP_GIDS;
  const beavs = games.find(g => [g.home, g.away].includes("204"));
  const here = stillOn();

  // ---------- pick'em state
  const { c, user, profile, all, names } = await pkState(BOWL_WEEK, "bowl-");
  if (!here()) return;
  const mine = {};
  for (const p of all) if (user && p.user_id === user.id) mine[p.game_id.slice(5)] = p.pick;
  const canPlay = !!(user && profile);
  const G = Object.fromEntries(games.map(g => [g.id, g]));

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

  const pickable = x => x.ok && !isCFP(x.g);
  const locked = x => new Date(x.g.date) <= new Date();
  const savePick = async (x, id) => {
    const { error } = await c.from("picks").upsert({ game_id: "bowl-" + x.g.id, sport: "cfb", week: BOWL_WEEK, pick: id, line: null }, { onConflict: "user_id,game_id" });
    if (error) { alert("Couldn't save that pick: " + error.message); return; }
    mine[x.g.id] = id; draw(); drawTop();
  };
  let live = {};
  const side = (x, id, isHome) => {
    const t = T(id), L = live[x.g.id];
    if (!real(id)) return { label: "TBD", sub: "playoff winner" };
    const score = Arc.score(L, id, isHome) ?? (x.g.state === "pre" ? null : isHome ? x.g.hs : x.g.as), p = x.ok ? (isHome ? x.g.pHome : 1 - x.g.pHome) : null;
    const out = { label: `${t.ap ? t.ap + " " : ""}${t.short}`, logo: t.logo, color: t.color, sub: t.record || "", score, big: p != null ? fmt.pct(p) : null, cap: "to win" };
    if (!pickable(x)) return { ...out, href: `#/cfb/team/${id}` };
    const on = mine[x.g.id] === id, won = x.fin && (id === x.g.home ? x.g.hs > x.g.as : x.g.as > x.g.hs);
    return { ...out, mine: on, cls: on && x.fin ? (won ? "hit" : "miss") : "",
      attrs: { type: "button", disabled: !canPlay || locked(x), title: canPlay ? (locked(x) ? "Locked at kickoff" : `Pick ${t.short} to win`) : "Sign in on the Pick'em page to play", onclick: () => savePick(x, id) } };
  };
  const card = x => {
    const g = x.g, name = g.bowl ? g.bowl.replace(/^College Football Playoff /, "CFP ") : g.venue || "Bowl game";
    const pFav = x.ok ? (x.fav === g.home ? g.pHome : 1 - g.pHome) : null;
    const L = live[g.id], state = x.fin ? "post" : L?.state && L.state !== "pre" ? L.state : g.state === "in" ? "in" : "pre";
    const as = Arc.score(L, g.away, false), hs = Arc.score(L, g.home, true);
    return h("div", { class: `lv-card game-on ${state}` + ([g.home, g.away].includes("204") ? " bw-beavs" : "") },
      Arc.top({ key: g.id, sport: "cfb", state, L: L || { detail: x.fin ? "Final" : g.detail }, left: fmt.time(g.date), right: (g.tv || "").split(",")[0], sides: [side(x, g.away, false), side(x, g.home, true)] }),
      h("div", { class: "lv-body" },
      h("h3", { class: "bw-name" }, name, isCFP(g) ? h("span", { class: "chip accent", style: { marginLeft: "6px" } }, "CFP") : null),
      state === "in" && hs != null ? Arc.lead("cfb", +as, +hs, T(g.away).abbr, T(g.home).abbr) : null,
      pickable(x) && mine[g.id] ? h("div", { class: "small", style: { marginTop: "4px" } }, h("span", { class: "muted" }, "Your pick: "), h("b", {}, T(mine[g.id]).short),
        x.fin ? h("span", { class: `chip ${mine[g.id] === (g.hs > g.as ? g.home : g.away) ? "good" : "bad"}`, style: { marginLeft: "6px" } }, mine[g.id] === (g.hs > g.as ? g.home : g.away) ? "✓ +1" : "✗") : null)
        : pickable(x) && canPlay && !locked(x) ? h("div", { class: "small muted", style: { marginTop: "4px" } }, "Tap a team to pick the winner") : null,
      x.ok ? h("div", { class: "tp-calls" },
        h("div", {}, h("span", { class: "muted small" }, "Model "), h("b", {}, Math.abs(g.margin) < 0.5 ? "toss-up" : `${T(x.fav).short} by ${Math.abs(g.margin).toFixed(1)}`),
          pFav != null ? h("span", { class: "muted small" }, ` · ${fmt.pct(pFav)}`) : null, " ", chip(x.su, "SU")),
        g.mkt?.details ? h("div", {}, h("span", { class: "muted small" }, "DK "), h("b", {}, g.mkt.details),
          x.atsSide ? h("span", { class: "muted small" }, ` · model takes ${T(x.atsSide).abbr}`) : null, " ", chip(x.ats, "ATS")) : null)
        : h("div", { class: "small muted", style: { marginTop: "6px" } }, isCFP(g) ? h("a", { class: "link", href: "#/cfp" }, "Matchup set by the playoff → CFP Pick'em") : "Matchup TBD"),
      g.venue && g.bowl ? h("div", { class: "small muted", style: { marginTop: "4px" } }, g.venue) : null));
  };

  // ---------- leaderboard: 1 point per correct winner; picks saved after kickoff are void
  const pg = graded.filter(pickable);
  const scoreOf = picks => { let w = 0, l = 0, n = 0;
    for (const x of pg) { const p = picks[x.g.id]; if (!p) continue; n++;
      if (x.fin) (p === (x.g.hs > x.g.as ? x.g.home : x.g.away) ? w++ : l++); }
    return { w, l, n }; };
  const board = () => {
    const by = {};
    for (const p of all) { const g = G[p.game_id.slice(5)]; if (!g || new Date(p.updated_at) > new Date(g.date)) continue; (by[p.user_id] ||= {})[g.id] = p.pick; }
    const rows = Object.entries(by).map(([u, picks]) => ({ who: names[u] || "anonymous", ...scoreOf(picks) }));
    rows.push({ who: "🦫 Beavs Model", bot: true, ...scoreOf(Object.fromEntries(pg.map(x => [x.g.id, x.fav]))) });
    return h("div", { class: "card tight", style: { marginBottom: "14px" } }, h("h2", {}, "Bowl Pick'em leaderboard"),
      table([
        { k: "rank", label: "#", num: true, nosort: true, fmt: (r, i) => i + 1 },
        { k: "who", label: "Player", nosort: true, fmt: r => h("b", { class: r.bot ? "muted" : "" }, r.who) },
        { k: "w", label: "Points", num: true, fmt: r => h("b", {}, r.w) },
        { k: "rec", label: "Record", nosort: true, fmt: r => `${r.w}-${r.l}` },
        { k: "n", label: "Picked", num: true, fmt: r => `${r.n} / ${pg.length}` },
      ], rows.sort((a, b) => b.w - a.w || a.l - b.l), { sort: "w" }),
      h("p", { class: "small muted" }, `${rows.length - 1} player${rows.length === 2 ? "" : "s"}. The model picks the favorite in every bowl. Ties go to fewer losses.`));
  };
  const top = h("div");
  const drawTop = () => {
    const n = pg.filter(x => mine[x.g.id]).length, open = pg.filter(x => !locked(x) && !mine[x.g.id]).length;
    top.replaceChildren(
      !c ? h("div", { class: "card empty" }, "Couldn't reach the pick'em service right now, so picks are off. Refresh in a minute.")
      : !user ? h("div", { class: "card pk-auth" }, h("b", {}, "Play Bowl Pick'em: "), h("span", { class: "muted" }, "pick the winner of every bowl. Same free account as Pick'em: "),
          h("a", { class: "link", href: "#/pickem" }, "sign in on the Pick'em page"), h("span", { class: "muted" }, ", then come back."))
      : !profile ? h("div", { class: "card pk-auth" }, "Pick a display name on the ", h("a", { class: "link", href: "#/pickem" }, "Pick'em page"), " first, then come back.")
      : h("div", { class: "toolbar cfp-bar" }, h("b", {}, profile.display_name), h("span", { class: "muted small" }, `${n} of ${pg.length} bowls picked${open ? ` · ${open} still open` : ""}`),
          open ? h("button", { class: "btn ghost", onclick: async () => {
            const rows = pg.filter(x => !locked(x) && !mine[x.g.id]).map(x => ({ game_id: "bowl-" + x.g.id, sport: "cfb", week: BOWL_WEEK, pick: x.fav, line: null }));
            const { error } = await c.from("picks").upsert(rows, { onConflict: "user_id,game_id" });
            if (error) alert("Couldn't save: " + error.message); else { rows.forEach(r => mine[r.game_id.slice(5)] = r.pick); draw(); drawTop(); }
          } }, "Fill the rest with the model's picks") : null),
      board());
  };

  let filter = "all";
  const list = h("div");
  const draw = () => {
    const shown = graded.filter(x => filter === "all" || (filter === "cfp" ? isCFP(x.g) : !isCFP(x.g)));
    const days = [...new Set(shown.map(x => ptDay(x.g.date)))];
    list.replaceChildren(...days.map(day => h("div", {},
      h("h2", { class: "bw-day" }, new Date(day + "T12:00:00").toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })),
      h("div", { class: "lv-grid" }, shown.filter(x => ptDay(x.g.date) === day).map(card)))));
  };
  const fin = graded.filter(x => x.fin).length;
  const bx = beavs && graded.find(x => x.g === beavs);
  const opp = beavs && T(beavs.home === "204" ? beavs.away : beavs.home);
  mount(
    h("h1", {}, "🏈 Bowl Games"),
    h("p", { class: "lede" }, `All ${games.length} postseason games with our model's pick and the DraftKings line. Bowl Pick'em: pick the winner of all ${graded.filter(pickable).length} bowls, 1 point each. Each pick locks at that game's kickoff, so you can pick as you go. Playoff games are picked in CFP Pick'em.`),
    h("div", { class: "yak-hero" },
      h("div", { class: "yak-tile" }, h("span", {}, "Games"), h("b", {}, `${fin} / ${games.length} final`)),
      h("div", { class: "yak-tile" }, h("span", {}, "Model straight up"), h("b", {}, rec("su"))),
      h("div", { class: "yak-tile" }, h("span", {}, "Model vs the line"), h("b", {}, rec("ats"))),
      beavs ? h("div", { class: "yak-tile" }, h("span", {}, "🦫 Beavs"), h("b", {}, `vs ${opp.short}, ${new Date(beavs.date).toLocaleDateString(undefined, { month: "short", day: "numeric" })}`)) : null),
    top,
    bx ? h("div", { class: "bw-feature" }, h("h2", {}, "🦫 Oregon State's bowl"), card(bx)) : null,
    h("div", { class: "toolbar" }, seg([["all", "All games"], ["bowls", "Bowls"], ["cfp", "Playoff"]], filter, v => { filter = v; draw(); })),
    list,
    h("div", { class: "note" }, "Model = our power ratings on a neutral field (home field only for first-round playoff games on campus). \"Model takes\" is the side of the DraftKings spread the model's number is on. Lines update until kickoff and grade at the last line posted. Opt-outs and coaching changes hit bowls hard and the model doesn't see them. For fun, not betting advice."));
  drawTop();
  draw();
  // live scores for bowls within a day of now; grading still waits for the site's own data
  Arc.seen = {};
  const poll = () => {
    if (!here()) return clearInterval(timer);
    const gs = games.filter(g => g.state !== "post" && Math.abs(new Date(g.date) - Date.now()) < 864e5).map(g => ({ id: g.id, date: g.date, sport: "cfb" }));
    if (gs.length) liveScores(gs).then(x => { if (!here()) return; live = x; draw(); });
  };
  const timer = setInterval(poll, 60000);
  poll();
};
const CFP_GIDS = { "401874295": 1, "401874296": 1, "401874297": 1, "401874298": 1, "401874299": 1, "401874320": 1, "401874321": 1, "401874342": 1, "401874300": 1, "401874301": 1, "401874322": 1 };

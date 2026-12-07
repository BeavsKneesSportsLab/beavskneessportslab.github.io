/* cfp.js — "CFP Pick'em": fill out the 12-team College Football Playoff bracket, one pick per game.
   Same Supabase account and `picks` table as Pick'em: rows are sport "cfb", week "2026-cfp", game_id "cfp-<slot>",
   pick = ESPN team id, line null (the weekly pick'em ignores them). The server stamps updated_at, so any pick saved
   after the first kickoff is void. Scoring 1 / 2 / 4 / 8 by round (28 max). Results come from data/cfb.json finals. */
const CFP = {};
const CFP_CFG = {
  week: "2026-cfp",
  lock: "2026-12-19T01:00:00Z",                       // first-round kickoff (Indiana at BYU): every pick locks
  // seed -> ESPN team id (CFP selection, Dec 6 2026)
  seeds: { 1: "61", 2: "254", 3: "87", 4: "154", 5: "251", 6: "2633", 7: "2390", 8: "252", 9: "84", 10: "2641", 11: "2294", 12: "68" },
  // round, ESPN game id when fixed, and what feeds each side: a seed number or another slot
  slots: {
    r89:  { rd: 0, gid: "401874295", a: 8, b: 9, name: "First round", site: "at BYU" },
    r512: { rd: 0, gid: "401874297", a: 5, b: 12, name: "First round", site: "at Texas" },
    r611: { rd: 0, gid: "401874296", a: 6, b: 11, name: "First round", site: "at Tennessee" },
    r710: { rd: 0, gid: "401874298", a: 7, b: 10, name: "First round", site: "at Miami" },
    q1: { rd: 1, gid: "401874342", a: 1, b: "r89", name: "Peach Bowl" },
    q4: { rd: 1, gid: "401874321", a: 4, b: "r512", name: "Rose Bowl" },
    q3: { rd: 1, gid: "401874320", a: 3, b: "r611", name: "Cotton Bowl" },
    q2: { rd: 1, gid: "401874299", a: 2, b: "r710", name: "Fiesta Bowl" },
    sA: { rd: 2, a: "q1", b: "q4", name: "Semifinal" },
    sB: { rd: 2, a: "q2", b: "q3", name: "Semifinal" },
    f:  { rd: 3, a: "sA", b: "sB", name: "National Championship" },
  },
  rounds: ["First round", "Quarterfinals", "Semifinals", "Title game"],
  pts: [1, 2, 4, 8],
};

/* side of a slot -> team id given a set of winners (picks or results); null if not decided yet */
function cfpSide(src, winners) { return typeof src === "number" ? CFP_CFG.seeds[src] : winners[src] || null; }

/* actual winners so far, from finals in the schedule. Semis and the final are matched by the two teams playing. */
function cfpResults(d) {
  const W = {}, S = CFP_CFG.slots, post = d.schedule.filter(g => g.state === "post" && g.hs != null);
  const byId = Object.fromEntries(post.map(g => [g.id, g]));
  for (const k of Object.keys(S)) {
    const s = S[k], ta = cfpSide(s.a, W), tb = cfpSide(s.b, W);
    if (!ta || !tb) continue;
    const g = (s.gid && byId[s.gid]) || post.find(x => [x.home, x.away].sort().join() === [ta, tb].sort().join() && x.date > "2026-12-15");
    if (g && [g.home, g.away].includes(ta) && [g.home, g.away].includes(tb)) W[k] = g.hs > g.as ? g.home : g.away;
  }
  return W;
}

/* model win prob for a vs b: the posted game's number when it exists, else rating gap on a neutral field */
function cfpProb(d, a, b) {
  const g = d.schedule.find(x => x.date > "2026-12-15" && [x.home, x.away].sort().join() === [a, b].sort().join() && x.pHome != null);
  if (g) return g.home === a ? g.pHome : 1 - g.pHome;
  const r = t => (team(d, t).now ?? team(d, t).rating ?? 0);
  return PHI((r(a) - r(b)) / (d.sigma || 15.8));
}

/* exact advancement odds for every team, walking the bracket (first round uses the home-field number) */
function cfpOdds(d, results) {
  const S = CFP_CFG.slots, dist = {};               // slot -> {team: P(wins this slot)}
  const feed = src => typeof src === "number" ? { [CFP_CFG.seeds[src]]: 1 } : dist[src];
  for (const k of Object.keys(S)) {
    const A = feed(S[k].a), B = feed(S[k].b), out = {};
    if (results[k]) { dist[k] = { [results[k]]: 1 }; continue; }
    for (const [a, pa] of Object.entries(A)) for (const [b, pb] of Object.entries(B)) {
      const p = cfpProb(d, a, b);
      out[a] = (out[a] || 0) + pa * pb * p; out[b] = (out[b] || 0) + pa * pb * (1 - p);
    }
    dist[k] = out;
  }
  return dist;
}

CFP.view = async () => {
  const here = stillOn();
  const d = await sportData("cfb");
  const S = CFP_CFG.slots, keys = Object.keys(S), T = id => team(d, id);
  const locked = new Date() >= new Date(CFP_CFG.lock);
  const results = cfpResults(d), odds = cfpOdds(d, results);
  // the model's bracket: the favorite in every game
  const modelPicks = {};
  for (const k of keys) { const a = cfpSide(S[k].a, modelPicks), b = cfpSide(S[k].b, modelPicks); modelPicks[k] = cfpProb(d, a, b) >= 0.5 ? a : b; }

  const c = await sb().catch(() => null);
  const session = c ? (await c.auth.getSession()).data.session : null;
  const user = session?.user || null;
  const profile = user ? (await c.from("profiles").select("id,display_name").eq("id", user.id).maybeSingle()).data : null;
  let all = [];
  if (c) {
    const r = await c.from("picks").select("user_id,game_id,pick,updated_at").eq("sport", "cfb").eq("week", CFP_CFG.week).limit(20000);
    all = (r.data || []).filter(p => p.game_id.startsWith("cfp-"));
  }
  const names = c && all.length ? Object.fromEntries(((await c.from("profiles").select("id,display_name")).data || []).map(p => [p.id, p.display_name])) : {};
  if (!here()) return;

  const mine = {};
  for (const p of all) if (user && p.user_id === user.id) mine[p.game_id.slice(4)] = p.pick;
  let draft = { ...mine }, dirty = false;

  // ---------- scoring
  const score = picks => {
    let pts = 0, max = 0, right = 0;
    const alive = new Set(Object.values(CFP_CFG.seeds));
    for (const k of keys) if (results[k]) { const s = S[k]; [cfpSide(s.a, results), cfpSide(s.b, results)].forEach(t => t !== results[k] && alive.delete(t)); }
    for (const k of keys) {
      const p = picks[k], v = CFP_CFG.pts[S[k].rd];
      if (!p) continue;
      if (results[k]) { if (results[k] === p) { pts += v; max += v; right++; } }
      else if (alive.has(p)) max += v;
    }
    return { pts, max, right };
  };

  // ---------- bracket
  const box = h("div");
  const status = h("span", { class: "muted small" });
  const pickSlot = (k, t) => {
    if (locked || !user || !profile) return;
    draft[k] = t; dirty = true;
    // clear later picks that no longer have that team available
    for (const k2 of keys) if (draft[k2] && ![cfpSide(S[k2].a, draft), cfpSide(S[k2].b, draft)].includes(draft[k2])) delete draft[k2];
    draw();
  };
  const sideBtn = (k, tid, picks, other) => {
    if (!tid) return h("div", { class: "cfp-team tbd muted small" }, "Pick the game before");
    const t = T(tid), seed = Object.entries(CFP_CFG.seeds).find(([, id]) => id === tid)?.[0];
    const res = results[k], mineP = picks[k] === tid;
    const cls = ["cfp-team", mineP ? "on" : "", res && mineP ? (res === tid ? "hit" : "miss") : "", res && res === tid ? "won" : ""].join(" ");
    const p = other ? cfpProb(d, tid, other) : null;       // head to head in the matchup shown
    return h("button", { class: cls, disabled: locked || !user || !profile, onclick: () => pickSlot(k, tid), title: `${t.name}${p != null ? ` · model ${fmt.pct(p)} to win this matchup` : ""}` },
      h("span", { class: "seed-n" }, seed), logo(t), h("span", { class: "cfp-nm" }, t.short),
      res === tid ? h("span", { class: "chip good" }, "W") : p != null && !res ? h("span", { class: "muted small" }, fmt.pct(p)) : null);
  };
  const gameBox = (k, picks) => {
    const s = S[k], g = s.gid && d.schedule.find(x => x.id === s.gid);
    return h("div", { class: "cfp-game" },
      h("div", { class: "muted small cfp-gh" }, h("b", {}, s.name), g?.date ? ` · ${fmt.date(g.date)}` : "", s.site ? ` · ${s.site}` : ""),
      sideBtn(k, cfpSide(s.a, picks), picks, cfpSide(s.b, picks)), sideBtn(k, cfpSide(s.b, picks), picks, cfpSide(s.a, picks)));
  };
  const bracket = picks => h("div", { class: "cfp-bracket" },
    CFP_CFG.rounds.map((r, i) => h("div", { class: "cfp-col" }, h("h3", {}, `${r} · ${CFP_CFG.pts[i]} pt${CFP_CFG.pts[i] > 1 ? "s" : ""}`),
      keys.filter(k => S[k].rd === i).map(k => gameBox(k, picks)))));

  const save = async () => {
    status.textContent = "Saving…";
    const rows = keys.filter(k => draft[k]).map(k => ({ game_id: "cfp-" + k, sport: "cfb", week: CFP_CFG.week, pick: draft[k], line: null }));
    const gone = keys.filter(k => mine[k] && !draft[k]).map(k => "cfp-" + k);
    const r1 = rows.length ? await c.from("picks").upsert(rows, { onConflict: "user_id,game_id" }) : {};
    const r2 = gone.length ? await c.from("picks").delete().eq("user_id", user.id).in("game_id", gone) : {};
    const err = r1.error || r2.error;
    if (err) { status.textContent = "Couldn't save: " + err.message; return; }
    CFP.view();
  };

  // ---------- leaderboard (every bracket, scored; picks saved after the lock don't count)
  const board = () => {
    const by = {};
    for (const p of all) if (new Date(p.updated_at) <= new Date(CFP_CFG.lock)) (by[p.user_id] ||= {})[p.game_id.slice(4)] = p.pick;
    const rows = Object.entries(by).map(([u, picks]) => ({ who: names[u] || "anonymous", champ: picks.f, n: Object.keys(picks).length, ...score(picks) }));
    rows.push({ who: "🦫 Beavs Model", bot: true, champ: modelPicks.f, n: 11, ...score(modelPicks) });
    const champs = {};
    for (const r of rows) if (!r.bot && r.champ) champs[r.champ] = (champs[r.champ] || 0) + 1;
    const nB = rows.filter(r => !r.bot).length;
    return h("div", { class: "grid g2", style: { marginTop: "16px" } },
      h("div", { class: "card tight" }, h("h2", {}, "Leaderboard"),
        table([
          { k: "rank", label: "#", num: true, nosort: true, fmt: (r, i) => i + 1 },
          { k: "who", label: "Bracket", nosort: true, fmt: r => h("b", { class: r.bot ? "muted" : "" }, r.who) },
          { k: "champ", label: "Champion", nosort: true, fmt: r => r.champ ? h("span", { class: "cfp-mini" }, logo(T(r.champ)), T(r.champ).abbr) : "–" },
          { k: "pts", label: "Points", num: true, fmt: r => h("b", {}, r.pts) },
          { k: "max", label: "Max", num: true, fmt: r => r.max },
        ], rows.sort((a, b) => b.pts - a.pts || b.max - a.max), { sort: "pts" }),
        !locked ? h("p", { class: "small muted" }, `${nB} bracket${nB === 1 ? "" : "s"} in. Points start counting when the first round kicks off.`) : null),
      h("div", { class: "card tight" }, h("h2", {}, "Who wins it all?"),
        table([
          { k: "t", label: "Team", nosort: true, fmt: r => h("a", { class: "cfp-mini", href: `#/cfb/team/${r.id}` }, h("span", { class: "seed-n" }, r.seed), logo(T(r.id)), T(r.id).short) },
          { k: "p", label: "Model title odds", num: true, fmt: r => r.p < 0.005 ? "<1%" : fmt.pct(r.p) },
          { k: "fans", label: "Brackets picking", num: true, fmt: r => nB ? fmt.pct((champs[r.id] || 0) / nB) : "–" },
        ], Object.entries(CFP_CFG.seeds).map(([seed, id]) => ({ id, seed, p: odds.f[id] || 0 })).sort((a, b) => b.p - a.p), { sort: "p" }),
        h("p", { class: "small muted" }, "Model odds play out the whole bracket from our power ratings, with home field in the first round and neutral sites after.")));
  };

  const draw = () => {
    const n = keys.filter(k => draft[k]).length, sc = score(locked ? mine : draft);
    const head = !c ? h("div", { class: "card empty" }, "Couldn't reach the pick'em service. The bracket still shows the model's odds.")
      : !user ? h("div", { class: "card pk-auth" }, h("b", {}, "Sign in to fill out a bracket. "),
          h("span", { class: "muted" }, "It's the same free account as Pick'em: "), h("a", { class: "link", href: "#/pickem" }, "sign in on the Pick'em page"), h("span", { class: "muted" }, ", then come back here."))
      : !profile ? h("div", { class: "card pk-auth" }, "Pick a display name on the ", h("a", { class: "link", href: "#/pickem" }, "Pick'em page"), " first, then come back.")
      : h("div", { class: "toolbar cfp-bar" },
          h("b", {}, profile.display_name), h("span", { class: "muted small" }, locked ? `Locked · ${sc.pts} pts, ${sc.max} max` : `${n} of 11 picked`),
          !locked ? h("button", { class: "btn", disabled: !dirty, onclick: save }, n === 11 ? "Save bracket" : "Save picks") : null,
          !locked ? h("button", { class: "btn ghost", onclick: () => { draft = { ...modelPicks }; dirty = true; draw(); } }, "Copy the model's bracket") : null,
          status);
    box.replaceChildren(head, bracket(user && profile ? (locked ? mine : draft) : modelPicks),
      !user || !profile ? h("p", { class: "small muted" }, "Showing the model's bracket: the favorite in every game.") : null);
  };

  mount(
    h("h1", {}, "🏆 CFP Pick'em"),
    h("p", { class: "lede" }, `Pick every game of the 12-team College Football Playoff. First round 1 point, quarterfinals 2, semis 4, title game 8, so 28 is perfect. Every pick locks at the first kickoff, ${fmt.date(CFP_CFG.lock)} ${fmt.time(CFP_CFG.lock)}. Can you beat the model?`),
    box, board(),
    h("div", { class: "note" }, "Seeds 1-4 get first-round byes; seeds 5-8 host the first round on campus. The percentage next to each team is our model's chance it wins that matchup; the title-odds table plays out every path. For fun, not betting advice."));
  draw();
};

/* props.js — Player Props: best-priced props in every sport the odds feed covers
   (data/props.json + props_ledger.json, built in the cloud by build/props.py). A price comparison, not a player model. */
const Props = {};
Props.view = async () => {
  const on = stillOn();
  const [d, L] = await Promise.all([load("props").catch(() => null), load("props_ledger").catch(() => null)]);
  if (!on()) return;
  const head = h("div", { class: "pr-hero" },
    h("div", {}, h("h1", {}, "Player Props"),
      h("p", {}, "Props likely to hit, and props that pay too much. Tap any player for the charts.")),
    h("button", { class: "pr-deal", type: "button", onclick: () => deal() }, h("span", { class: "pr-dice", "aria-hidden": "true" }, "🎲"), "Deal me a prop"));
  if (!d) return mount(head, h("div", { class: "card empty" }, "The first props board shows up at the next site update."));
  head.querySelector("button").disabled = false;

  const DEC = o => o > 0 ? 1 + o / 100 : 1 - 100 / o;
  const book = b => d.books[b] || b;
  const started = r => new Date(r.date) <= Date.now();
  const sports = d.sports.map(s => ({ ...s, hit: (s.hit || []).filter(r => !started(r)), value: s.value.filter(r => !started(r)), shop: s.shop.filter(r => !started(r)), popular: s.popular.filter(r => !started(r)) }))
    .filter(s => s.hit.length + s.value.length + s.shop.length + s.popular.length);
  const S = Object.fromEntries(sports.map(s => [s.k, s]));
  /* gap = fair chance minus what the price needs. Ranking on % return instead would fill the board with long shots. */
  const gap = r => r.fair - 1 / DEC(r.pr);
  const rank = r => gap(r) * Math.min(r.n, 6) / 6;                     // a gap backed by few books counts for less
  const heat = r => rank(r) >= 0.035 ? 3 : rank(r) >= 0.022 ? 2 : 1;
  const ou = r => r.line === 0.5 && r.s === "o" ? "1+" : (r.s === "o" ? "Over " : "Under ") + r.line;
  const hits = r => r.l10 && r.s ? r.l10.filter(v => r.s === "o" ? v > r.line : v < r.line).length : null;

  let sport = "all", kind = "fav", bk = "all", q = "", shown = 24, day = "all", odds = "all", order = "best";
  const read = () => { try { return JSON.parse(localStorage.getItem("propSlip") || "[]"); } catch { return []; } };
  let slip = read().filter(x => new Date(x.date) > Date.now());
  const save = () => { try { localStorage.setItem("propSlip", JSON.stringify(slip)); } catch {} };
  const key = (r, s) => [r.ev, r.name, r.m, r.line, s || r.s].join("|");

  const when = r => {
    const hr = (new Date(r.date) - Date.now()) / 36e5;
    if (hr <= 0) return "Started";
    return hr < 1 ? `in ${Math.max(1, Math.round(hr * 60))}m` : new Date(r.date).toDateString() === new Date().toDateString() ? fmt.time(r.date) : `${fmt.date(r.date)}, ${fmt.time(r.date)}`;
  };
  const face = (r, cls = "") => {
    const initials = r.name.split(" ").map(w => w[0]).slice(0, 2).join("");
    const el = h("div", { class: "pr-face " + cls }, r.logo ? h("img", { class: "pr-mark", src: r.logo, alt: "", loading: "lazy" }) : null);
    const fallback = () => el.append(h("span", { class: "pr-init" }, initials));
    if (r.img) el.append(h("img", { class: "pr-shot", src: r.img, alt: "", loading: "lazy", onerror: e => { e.target.remove(); fallback(); } }));
    else if ((r.logos || []).filter(Boolean).length === 2) el.append(h("div", { class: "pr-crests" }, r.logos.map(l => h("img", { src: l, alt: "", loading: "lazy" }))));
    else fallback();
    return el;
  };
  const wins = (r, v) => (r.s || "o") === "o" ? v > r.line : v < r.line;
  /* bars for the last 10 games against the line; big = the pop-up version with values and opponents */
  const bars = (r, vals, labels) => {
    const top = Math.max(r.line * 1.3, ...vals, 1), big = !!labels, n = vals.filter(v => wins(r, v)).length;
    return h("div", { class: "pr-chart" + (big ? " big" : ""), role: "img", "aria-label": `${r.mk}, last ${vals.length} games, oldest to newest: ${vals.join(", ")}. Line ${r.line}. Hit ${n}.` },
      h("div", { class: "pr-plot" }, h("div", { class: "pr-line", style: { bottom: 100 * r.line / top + "%" } }, h("span", {}, r.line)),
        vals.map((v, i) => h("div", { class: "pr-col", title: labels ? labels[i].title : String(v) }, h("b", {}, v), h("i", { class: wins(r, v) ? "y" : "", style: { height: Math.max(2, 100 * v / top) + "%" } })))),
      big ? h("div", { class: "pr-xlab" }, labels.map(l => h("span", {}, l.text))) : null);
  };
  const last10 = r => r.l10?.length ? h("div", { class: "pr-mini" }, h("div", { class: "pr-minih" }, h("span", {}, `Last ${r.l10.length}`), h("b", {}, `${r.l10.filter(v => wins(r, v)).length}/${r.l10.length}`)), bars(r, r.l10)) : null;
  const nth = n => n + (n % 100 > 10 && n % 100 < 14 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th");
  const oppLogo = r => r.home == null ? null : r.logos?.[r.home ? 0 : 1];
  const oppName = r => r.home == null ? null : r.game.split(" @ ")[r.home ? 0 : 1];
  /* rank 1 = gives up the most: good for an over, bad for an under */
  const side3 = (r, rank, of) => { const soft = rank <= of / 3, tough = rank > 2 * of / 3; return !soft && !tough ? "" : soft === ((r.s || "o") === "o") ? "good" : "bad"; };
  const rankText = (rank, of) => rank <= of / 2 ? `${rank === 1 ? "" : nth(rank) + " "}most` : `${rank === of ? "" : nth(of + 1 - rank) + " "}fewest`;
  const gives = what => what + (/interceptions|turnovers/.test(what) ? " forced" : " allowed");
  const matchup = r => {
    if (!r.mu || !oppName(r)) return null;
    const [what, rank, of] = r.mu;
    return h("div", { class: "pr-mu " + side3(r, rank, of), title: `${oppName(r)}: ${rankText(rank, of)} ${gives(what)} of ${of} teams` },
      oppLogo(r) ? h("img", { src: oppLogo(r), alt: oppName(r), loading: "lazy" }) : null, h("b", {}, "#" + (rank <= of / 2 ? rank : of + 1 - rank)), h("span", {}, `${rank <= of / 2 ? "most" : "fewest"} ${gives(what)}`));
  };
  const ring = p => h("div", { class: "pr-ring", style: { "--p": 100 * p }, role: "img", "aria-label": `${Math.round(100 * p)}% chance` }, h("b", {}, Math.round(100 * p) + "%"));
  const addBtn = (r, s, b, pr, label) => {
    const k = key(r, s), has = () => slip.some(x => x.k === k);
    const btn = h("button", { type: "button", class: "pr-add", onclick: e => {
      e.stopPropagation();
      if (has()) slip = slip.filter(x => x.k !== k);
      else slip = slip.filter(x => !(x.ev === r.ev && x.name === r.name && x.m === r.m)).concat({ k, ev: r.ev, name: r.name, m: r.m, mk: r.mk, line: r.line, s, bk: b, pr, date: r.date, game: r.game,
        fair: r.fair == null ? null : r.s ? r.fair : s === "o" ? r.fair : 1 - r.fair });
      save(); drawSlip(); sync();
    } });
    btn._sync = () => { btn.classList.toggle("on", has()); btn.replaceChildren(has() ? "✓ On slip" : label || "+ Slip"); btn.setAttribute("aria-pressed", has()); };
    btn._sync();
    return btn;
  };
  const sync = () => document.querySelectorAll(".pr-add").forEach(b => b._sync?.());

  const SIG = ["Books", "Season", "Last 10", "Matchup"];
  const card = (r, cls = "") => {
    const isHit = !!r.sig, val = r.edge != null && !isHit, f = val ? heat(r) : 0;
    const top = h("div", { class: "pr-top" }, face(r),
      h("div", { class: "pr-tag" }, h("span", {}, S[r.k]?.emoji, " ", [r.tm, r.pos].filter(Boolean).join(" · ") || S[r.k]?.name)),
      isHit ? ring(r.fair) : val ? h("div", { class: "pr-heat h" + f, title: `Fair chance is ${(100 * gap(r)).toFixed(1)} points better than this price needs` }, "🔥".repeat(f), ` +${(100 * gap(r)).toFixed(1)}`)
        : h("div", { class: "pr-heat shop", title: "Pays more than most books. Only one side is posted, so nobody can say what's fair." }, "🏷️ Best price"));
    const front = h("div", { class: "pr-body" },
      h("div", { class: "pr-name" }, r.name, r.q ? h("span", { class: "chip warn", title: "On the injury report" }, "Questionable") : null),
      h("div", { class: "pr-game" }, `${r.game} · ${when(r)}`),
      h("div", { class: "pr-pick" }, h("b", {}, ou(r)), h("span", {}, r.mk)),
      h("div", { class: "pr-price" }, h("b", {}, fmtML(r.pr)), h("span", {}, "at ", h("strong", {}, book(r.bk)))),
      r.r ? h("div", { class: "pr-res " + (r.r === "W" ? "good" : r.r === "L" ? "bad" : "") }, r.r === "W" ? `✓ Won (${r.act})` : r.r === "L" ? `✕ Lost (${r.act})` : "Void: did not play") : null,
      isHit ? h("div", { class: "pr-sig" }, SIG.map((n, i) => h("span", { class: r.sig[i] ? "y" : "" , title: r.sig[i] ? n + " agrees" : n + " doesn't agree" }, r.sig[i] ? "✓ " : "– ", n))) : null,
      last10(r), matchup(r),
      h("div", { class: "pr-foot" }, statsBtn(r), started(r) ? null : addBtn(r, r.s, r.bk, r.pr)));
    return h("article", { class: "pr-card " + cls + (val && f === 3 || isHit && r.fair >= 0.62 ? " hot" : ""), style: { "--tm": r.color || "#3a3f47" }, onclick: e => tap(e, r) }, top, front);
  };
  const star = r => h("article", { class: "pr-card star", style: { "--tm": r.color || "#3a3f47" }, onclick: e => tap(e, r) },
    h("div", { class: "pr-top" }, face(r), h("div", { class: "pr-tag" }, h("span", {}, S[r.k]?.emoji, " ", [r.tm, r.pos].filter(Boolean).join(" · ") || S[r.k]?.name))),
    h("div", { class: "pr-body" },
      h("div", { class: "pr-name" }, r.name, r.q ? h("span", { class: "chip warn" }, "Questionable") : null),
      h("div", { class: "pr-game" }, `${r.game} · ${when(r)}`),
      h("div", { class: "pr-pick" }, h("b", {}, r.u ? r.line : "1+"), h("span", {}, r.mk)),
      h("div", { class: "pr-two" }, [["o", r.o, r.u ? "Over" : "Yes"], ["u", r.u, "Under"]].filter(x => x[1]).map(([s, [b, p], lab]) =>
        h("div", {}, h("span", {}, `Best ${lab.toLowerCase()}`), h("b", {}, fmtML(p)), h("small", {}, book(b)), addBtn(r, s, b, p)))),
      last10(r), matchup(r),
      h("div", { class: "pr-foot" }, statsBtn(r))));

  /* ---------- player pop-up: how the value is worked out, last 10, averages, opponent ---------- */
  const statsBtn = r => h("button", { type: "button", class: "pr-stats", "aria-label": `Stats for ${r.name}`, onclick: () => openStats(r) }, "📈 Stats");
  const tap = (e, r) => { if (!e.target.closest("button, details, a, dialog")) openStats(r); };
  const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
  const sheet = h("dialog", { class: "pr-sheet", "aria-label": "Player stats", onclick: e => { if (e.target === sheet) sheet.close(); } });
  let asked = 0;
  const openStats = async r => {
    const mine = ++asked;
    if (dlg.open) dlg.close();
    sheet.replaceChildren(h("div", { class: "pr-sheetin" }, h("div", { class: "empty" }, "Loading stats…")));
    if (!sheet.open) sheet.showModal();
    const all = await load("props_detail").catch(() => null);
    if (mine !== asked) return;
    sheet.replaceChildren(sheetBody(r, all?.[[r.ev, r.name, r.m, r.line].join("|")] || {}));
    sheet.scrollTop = 0;
  };
  const sheetBody = (r, x) => {
    const over = (r.s || "o") === "o", win = v => wins(r, v), opp = oppName(r), refName = b => d.refs?.[b] || book(b);
    const sec = (title, ...kids) => h("section", {}, h("h3", {}, title), ...kids), parts = [];
    const bar = (name, p, right, cls) => h("div", { class: "pr-ref " + (cls || "") }, h("span", {}, name), h("i", {}, h("u", { style: { width: 100 * p + "%" } })), h("b", {}, right));

    if (x.log?.length) {
      const vals = x.log.map(g => g.v), all = x.season, here = r.home == null ? [] : r.home ? x.home : x.away;
      parts.push(sec(`Last ${vals.length} games`, bars(r, vals, x.log.map(g => ({ text: [g.at === "@" ? h("em", {}, "@") : null, g.opp], title: `${fmt.date(g.d)} ${g.at} ${g.opp}: ${g.v}` })))));
      const row = (name, a) => a?.length ? h("div", { class: "pr-rate" }, h("span", {}, name), h("i", {}, h("u", { class: a.filter(win).length / a.length >= .5 ? "y" : "", style: { width: 100 * a.filter(win).length / a.length + "%" } })),
        h("b", {}, `${a.filter(win).length}/${a.length}`), h("small", {}, `avg ${fmt.n(mean(a))}`)) : null;
      parts.push(sec("How often it hits", h("div", { class: "pr-refs" }, row("Season", all), all.length > 10 ? row("Last 10", vals) : null, all.length > 5 ? row("Last 5", vals.slice(-5)) : null,
        row(r.home ? "At home" : "On the road", here), opp ? row(`vs ${opp}`, x.vs) : null)));
    }
    if (x.opp?.length && opp) parts.push(sec([oppLogo(r) ? h("img", { src: oppLogo(r), alt: "" }) : null, `What ${opp} give up`],
      h("div", { class: "pr-ranks" }, x.opp.map(o => h("div", { class: "pr-rank " + side3(r, o.rank, o.of) },
        h("div", {}, h("span", {}, o.what), h("b", {}, `#${o.rank <= o.of / 2 ? o.rank : o.of + 1 - o.rank} ${o.rank <= o.of / 2 ? "most" : "fewest"}`)),
        h("div", { class: "pr-scale", title: `${o.v} a game, league average ${o.avg}` }, h("i", { style: { left: 100 * (o.of - o.rank) / (o.of - 1) + "%" } })),
        h("small", {}, h("span", {}, "Fewest"), h("span", {}, `${fmt.n(o.v)} a game (avg ${fmt.n(o.avg)})`), h("span", {}, "Most"))))),
      h("div", { class: "pr-key" }, h("span", { class: "good" }, "Helps"), h("span", {}, "Neutral"), h("span", { class: "bad" }, "Hurts"))));

    const refs = Object.entries(x.refs || {}).filter(([b]) => b !== r.bk).map(([b, p]) => [b, over ? p : 1 - p]).sort((a, b) => b[1] - a[1]);
    if (r.s && r.fair != null) {
      const need = 1 / DEC(r.pr), g = 100 * (r.fair - need);
      parts.push(sec("Is the price good?",
        h("div", { class: "pr-refs" }, bar("Fair chance", r.fair, fmt.pct(r.fair, 1)), bar("Price needs", need, fmt.pct(need, 1), "need")),
        h("p", { class: "pr-verdict " + (g >= 1.2 ? "good" : g > -1 ? "" : "bad") }, g >= 1.2 ? `Pays ${g.toFixed(1)} points more than fair` : g > -1 ? "About a fair price" : `Costs ${(-g).toFixed(1)} points more than fair`),
        h("details", { class: "pr-more" }, h("summary", {}, `What ${refs.length} other books think`), h("div", { class: "pr-refs" }, refs.map(([b, p]) => bar(refName(b), p, fmt.pct(p, 1)))),
          Object.keys(r.others || {}).length ? h("div", { class: "pr-books" }, Object.entries(r.others).map(([b, p]) => h("span", {}, book(b), " ", h("b", {}, fmtML(p))))) : null)));
    } else if (r.s) parts.push(sec("Prices", h("div", { class: "pr-books" }, [[r.bk, r.pr], ...Object.entries(r.others || {})].map(([b, p]) => h("span", {}, book(b), " ", h("b", {}, fmtML(p)))))));
    else if (r.fair != null) parts.push(sec("What the books think", h("div", { class: "pr-refs" }, bar("Over", r.fair, fmt.pct(r.fair, 1)), bar("Under", 1 - r.fair, fmt.pct(1 - r.fair, 1), "need"))));

    if (x.log?.length) {
      const row = (label, a) => h("tr", { class: "avg" }, h("td", { colspan: 3 }, label), a.map(v => h("td", { class: "num" }, v == null ? "–" : fmt.n(v))));
      parts.push(h("section", {}, h("details", { class: "pr-more" }, h("summary", {}, "Full game log"), h("div", { class: "pr-logwrap" }, h("table", { class: "t" },
        h("thead", {}, h("tr", {}, h("th", {}, "Date"), h("th", {}, "Opp"), h("th", {}, "Result"), x.cols.map(c => h("th", { class: "num" }, c)))),
        h("tbody", {}, row(`Season average (${x.season.length})`, x.avg), x.season.length > 5 ? row("Last 5 average", x.avg5) : null,
          x.log.slice().reverse().map(g => h("tr", {}, h("td", {}, new Date(g.d).toLocaleDateString(undefined, { month: "short", day: "numeric" })), h("td", {}, `${g.at} ${g.opp}`), h("td", {}, g.res), g.x.map(v => h("td", { class: "num" }, v == null ? "–" : v))))))))));
    } else parts.push(h("div", { class: "empty" }, "No game log for this player yet."));
    return h("div", { class: "pr-sheetin", style: { "--tm": r.color || "#3a3f47" } },
      h("div", { class: "pr-top" }, face(r), h("button", { class: "pr-x", type: "button", "aria-label": "Close", onclick: () => sheet.close() }, "✕")),
      h("div", { class: "pr-sheetbody" },
        h("div", { class: "pr-name" }, r.name, r.q ? h("span", { class: "chip warn" }, "Questionable") : null),
        h("div", { class: "pr-game" }, `${r.game} · ${when(r)}`),
        h("div", { class: "pr-pick" }, h("b", {}, r.s ? ou(r) : r.u ? `Over ${r.line}` : "1+"), h("span", {}, r.mk), r.s ? h("span", { class: "muted" }, `${fmtML(r.pr)} at ${book(r.bk)}`) : null),
        ...parts,
        h("div", { class: "pr-sheetfoot" }, r.s && !started(r) ? addBtn(r, r.s, r.bk, r.pr) : null,
          r.pid && SPORTS[r.k] ? h("a", { class: "btn ghost", href: playerHref(r.k, r.tid, r.pid), onclick: () => sheet.close() }, "Full player page") : null)));
  };

  /* ---------- deal a random value prop ---------- */
  const dlg = h("dialog", { class: "pr-dlg", "aria-label": "Dealt prop", onclick: e => { if (e.target === dlg) dlg.close(); } });
  const deal = () => {
    const all = sports.filter(s => sport === "all" || s.k === sport).flatMap(s => kind === "value" ? s.value : s.hit.length ? s.hit : s.value).filter(r => bk === "all" || r.bk === bk);
    const pool = all.length ? all : sports.flatMap(s => s.value);
    if (!pool.length) return;
    const r = pool[Math.floor(Math.random() * pool.length)];
    dlg.replaceChildren(card(r, "dealt"), h("div", { class: "pr-dlgbtns" },
      h("button", { class: "btn", type: "button", onclick: deal }, "🎲 Deal again"), h("button", { class: "btn ghost", type: "button", onclick: () => dlg.close() }, "Close")));
    if (!dlg.open) dlg.showModal();
  };

  /* ---------- slip ---------- */
  const slipEl = h("aside", { class: "pr-slip", "aria-label": "Your slip" });
  let open = false;
  const drawSlip = () => {
    slipEl.hidden = !slip.length;
    const wasPad = document.body; wasPad.classList.toggle("has-slip", !!slip.length);
    if (!slip.length) { open = false; return; }
    const dec = slip.reduce((x, r) => x * DEC(r.pr), 1), same = new Set(slip.map(r => r.ev)).size < slip.length, books = [...new Set(slip.map(r => r.bk))];
    const chance = slip.every(r => r.fair != null) && !same ? slip.reduce((x, r) => x * r.fair, 1) : null;
    const txt = () => slip.map(r => `${r.name} ${r.line === 0.5 && r.s === "o" ? "1+" : (r.s === "o" ? "over " : "under ") + r.line} ${r.mk} ${fmtML(r.pr)} (${book(r.bk)})`).join("\n");
    slipEl.replaceChildren(
      h("button", { class: "pr-slipbar", type: "button", "aria-expanded": open, onclick: () => { open = !open; drawSlip(); } },
        h("span", {}, "🎟️ My slip ", h("b", {}, slip.length)), h("span", {}, slip.length > 1 ? `Parlay ${dec.toFixed(2)}x` : fmtML(slip[0].pr), open ? " ▾" : " ▴")),
      ...(open ? [h("div", { class: "pr-sliplist" }, slip.map(r => h("div", {},
          h("span", {}, h("b", {}, r.name), h("small", {}, `${r.line === 0.5 && r.s === "o" ? "1+" : (r.s === "o" ? "Over " : "Under ") + r.line} ${r.mk} · ${book(r.bk)}`)),
          h("b", { class: "mono" }, fmtML(r.pr)),
          h("button", { type: "button", "aria-label": "Remove " + r.name, onclick: () => { slip = slip.filter(x => x.k !== r.k); save(); drawSlip(); sync(); } }, "✕")))),
        slip.length > 1 ? h("p", { class: "small muted" }, chance != null ? `About a ${(100 * chance).toFixed(1)}% chance all ${slip.length} hit. ` : "",
          books.length > 1 ? "These prices are at different books, so one parlay ticket won't pay this much. " : "",
          same ? "Two of these are from the same game; books price those together, so the real payout will differ." : "") : null,
        h("div", { class: "pr-slipbtns" },
          h("button", { class: "btn sm", type: "button", onclick: e => { const b = e.target; navigator.clipboard?.writeText(txt()).then(() => { b.textContent = "Copied"; }, () => { b.textContent = "Couldn't copy"; }); } }, "Copy slip"),
          h("button", { class: "btn ghost sm", type: "button", onclick: () => { slip = []; save(); drawSlip(); sync(); } }, "Clear"))] : []));
  };

  /* ---------- tracker ---------- */
  const favs = d.favs || [];
  const favPage = () => {
    const R = L?.recordFav || {}, n = (R.w || 0) + (R.l || 0), past = (L?.plays || []).filter(p => p.t === "fav" && p.r && p.r !== "V").sort((a, b) => b.date.localeCompare(a.date)).slice(0, 15);
    return [h("div", { class: "pr-favbar" },
        h("div", {}, h("b", {}, favs.length ? `Today's ${favs.length}` : "Today's picks"), h("span", {}, "Likely to hit, at a fair price. Locked once posted.")),
        h("div", { class: "pr-favrec" }, h("b", {}, n ? `${R.w}-${R.l}` : "0-0"), h("span", { class: R.u > 0 ? "pos" : R.u < 0 ? "neg" : "" }, n ? fmt.sgn(R.u, 2) + "u" : "New record")),
        past.length ? h("div", { class: "pr-favdots", role: "img", "aria-label": `Last ${past.length}: ${past.map(p => p.r).join(" ")}, newest first` }, past.map(p => h("i", { class: p.r === "W" ? "y" : "", title: `${p.name} ${ou(p)} ${p.mk}: ${p.act}` }, p.r))) : null),
      favs.length ? h("div", { class: "pr-grid" }, favs.map(r => card(r))) : h("div", { class: "card empty" }, "Today's picks post in the morning, once enough books are up. Some days nothing is good enough."),
      favs.length ? h("p", { class: "pr-note", style: { marginTop: "12px" } }, `Prices are from when each pick was locked${favs[0].at ? ` (${fmt.time(favs[0].at)})` : ""}; check before you bet.`) : ""];
  };

  let tk = "fav";
  const tracker = () => {
    const R = L?.[{ fav: "recordFav", hit: "recordHit", value: "record" }[tk]] || {}, ps = (L?.plays || []).filter(p => (p.t || "value") === tk).sort((a, b) => b.date.localeCompare(a.date)), n = (R.w || 0) + (R.l || 0);
    const kpi = (a, b, cls, t) => h("div", { class: "kpi", title: t || "" }, h("span", {}, a), h("b", { class: cls || "" }, b));
    const sg = x => x > 0 ? "pos" : x < 0 ? "neg" : "";
    return [h("div", { class: "card" }, h("div", { class: "card-head" }, h("h2", {}, "Is it working?"), seg([["fav", "Favorites"], ["hit", "Likely to hit"], ["value", "Best value"]], tk, v => { tk = v; draw(); })),
        h("div", { class: "kpis", style: { marginTop: 0 } }, kpi("Record", n ? `${R.w}-${R.l}` : "None yet"), kpi("Hit rate", n ? fmt.pct(R.w / n) : "–"), kpi("Expected", n ? fmt.pct(R.exp / n) : "–", "", "How often they should hit if our fair chances are right"),
          kpi("Units", n ? fmt.sgn(R.u, 2) + "u" : "–", sg(R.u)), kpi("Vs final price", R.clv == null ? "–" : fmt.sgn(100 * R.clv, 1) + "%", sg(R.clv), "Average edge against the last fair price before the game"), kpi("Waiting", R.pending || 0)),
        h("p", { class: "small muted", style: { margin: "10px 0 0" } }, "Favorites are up to 5 a day; the others are up to 8 per sport a day. 1 unit each, graded from the box score. It takes a few hundred to mean much.")),
      h("div", { class: "card tight", style: { marginTop: "16px" } }, h("h2", {}, "Every logged prop"),
        ps.length ? table([
          { k: "date", label: "Game", fmt: r => fmt.date(r.date) }, { k: "name", label: "Player" },
          { k: "pick", label: "Prop", nosort: true, fmt: r => `${ou(r)} ${r.mk}` }, { k: "pr", label: "Price", num: true, fmt: r => fmtML(r.pr) },
          { k: "bk", label: "Book", fmt: r => book(r.bk) }, { k: "fair", label: "Chance", num: true, fmt: r => fmt.pct(r.fair) },
          { k: "act", label: "Result", nosort: true, fmt: r => !r.r ? h("span", { class: "chip" }, "Waiting") : r.r === "V" ? h("span", { class: "chip" }, "Void") : h("span", { class: "chip " + (r.r === "W" ? "good" : "bad") }, `${r.r === "W" ? "Won" : "Lost"} (${r.act})`) },
        ], ps.slice(0, 200), { sort: "date" }) : h("div", { class: "empty" }, "Nothing logged yet."))];
  };

  /* ---------- board ---------- */
  const grid = h("div"), tabs = h("div", { class: "pr-sports", role: "group", "aria-label": "Sport" }), kinds = h("div", { class: "pr-kinds" }), days = h("div", { class: "pr-sports pr-days", role: "group", "aria-label": "Day" });
  const KIND = { fav: ["🤖 Model's favorites", "Model's favorites"], hit: ["🎯 Likely to hit", "Likely to hit"], value: ["💎 Best value", "Best value"], popular: ["⭐ Big names", "Big names"], shop: ["🏷️ Best prices", "Best prices"], track: ["📊 Tracker", "Tracker"] };
  const NOTE = {
    hit: "Books give these 55% or better, and the player's hit rate or matchup backs it up. They win more often but pay less.",
    value: "These pay more than the other books say they should. Many will lose; the price is the point.",
    popular: "The biggest names, with the best price on each side.",
    shop: "Who pays the most on scorers and long shots.",
  };
  const ABOUT = { champ: "The Championship is England's second division of soccer, one level below the Premier League. " };
  const dayOf = r => new Date(r.date).toDateString();
  const dayName = k => {
    const t = new Date(), m = new Date(); m.setDate(m.getDate() + 1);
    return k === t.toDateString() ? "Today" : k === m.toDateString() ? "Tomorrow" : fmt.date(k);
  };
  const inOdds = r => odds === "all" || (r.pr != null ? [r.pr] : [r.o?.[1], r.u?.[1]].filter(z => z != null)).some(p => (p < 0) === (odds === "minus"));
  const rows = () => sports.filter(s => sport === "all" || s.k === sport).flatMap(s => s[kind] || [])
    .filter(r => (day === "all" || dayOf(r) === day) && inOdds(r))
    .filter(r => bk === "all" || r.bk === bk || r.o?.[0] === bk || r.u?.[0] === bk)
    .filter(r => !q || (r.name + " " + r.game + " " + r.mk + " " + (r.tm || "")).toLowerCase().includes(q));
  /* "All" mixes sports: best of each in turn, so one sport can't fill the page */
  const mix = rs => {
    if (sport !== "all") return rs;
    const by = {}; rs.forEach(r => (by[r.k] ||= []).push(r));
    const out = []; while (Object.values(by).some(a => a.length)) Object.values(by).forEach(a => a.length && out.push(a.shift()));
    return out;
  };
  const draw = () => {
    tabs.replaceChildren(...[["all", "🔥", "All"], ...sports.map(s => [s.k, s.emoji, s.name])].map(([k, e, n]) =>
      h("button", { type: "button", class: k === sport ? "on" : "", "aria-pressed": k === sport, onclick: () => { sport = k; shown = 24; if (kind !== "track" && !rows().length) kind = ["hit", "value", "popular", "shop"].find(x => { const o = kind; kind = x; const y = rows().length; kind = o; return y; }) || kind; draw(); } }, h("span", { "aria-hidden": "true" }, e), n)));
    kinds.replaceChildren(...Object.entries(KIND).map(([k, [lab]]) => h("button", { type: "button", class: k === kind ? "on" : "", "aria-pressed": k === kind, onclick: () => { kind = k; shown = 24; draw(); } }, lab)));
    const have = [...new Set(sports.filter(s => sport === "all" || s.k === sport).flatMap(s => s[kind] || []).map(dayOf))].sort((a, b) => new Date(a) - new Date(b));
    if (day !== "all" && !have.includes(day)) day = "all";
    days.replaceChildren(...["all", ...have].map(k => h("button", { type: "button", class: k === day ? "on" : "", "aria-pressed": k === day, onclick: () => { day = k; shown = 24; draw(); } }, k === "all" ? "Any day" : dayName(k))));
    tools.hidden = tabs.hidden = days.hidden = kind === "track" || kind === "fav";
    if (kind === "fav") return grid.replaceChildren(...favPage());
    if (kind === "track") return grid.replaceChildren(...tracker());
    let rs = rows();
    if (kind === "value") rs.sort((a, b) => rank(b) - rank(a)); else if (kind === "hit") rs.sort((a, b) => b.ok - a.ok || b.fair - a.fair); else rs = mix(rs);
    if (order === "soon") rs.sort((a, b) => a.date.localeCompare(b.date));
    const s = S[sport];
    grid.replaceChildren(h("p", { class: "pr-note" }, ABOUT[sport] || "", NOTE[kind], h("span", {}, ` Prices from ${fmt.ago(s ? s.asOf : d.generated)}; check before you bet.`)),
      rs.length ? h("div", { class: "pr-grid" }, rs.slice(0, shown).map(r => kind === "popular" ? star(r) : card(r)))
        : h("div", { class: "card empty" }, q || bk !== "all" || odds !== "all" || day !== "all" ? "No props match those filters." :
            kind === "value" || kind === "hit" ? `None ${s ? "for " + s.name + " " : ""}right now. Not enough books post both sides yet; it usually fills in closer to game time.` : "Nothing here right now."),
      rs.length > shown ? h("button", { class: "btn ghost pr-showmore", type: "button", onclick: () => { shown += 24; draw(); } }, `Show more (${rs.length - shown})`) : "");
  };
  const used = new Set(sports.flatMap(s => [...s.hit, ...s.value, ...s.shop].map(r => r.bk)));
  const tools = h("div", { class: "toolbar pr-tools" },
    h("input", { type: "search", placeholder: "Find a player, team or stat", "aria-label": "Search props", oninput: e => { q = e.target.value.trim().toLowerCase(); shown = 24; draw(); } }),
    h("select", { "aria-label": "Sportsbook", onchange: e => { bk = e.target.value; shown = 24; draw(); } }, h("option", { value: "all" }, "Any book"),
      Object.entries(d.books).filter(([k]) => used.has(k)).map(([k, n]) => h("option", { value: k }, n))),
    h("select", { "aria-label": "Odds", onchange: e => { odds = e.target.value; shown = 24; draw(); } }, h("option", { value: "all" }, "Any odds"), h("option", { value: "minus" }, "Minus odds"), h("option", { value: "plus" }, "Plus odds")),
    h("select", { "aria-label": "Sort", onchange: e => { order = e.target.value; shown = 24; draw(); } }, h("option", { value: "best" }, "Best first"), h("option", { value: "soon" }, "Starting soonest")));
  kind = favs.length ? "fav" : ["hit", "value", "popular", "shop"].find(k => sports.some(s => s[k].length)) || "hit";
  draw(); drawSlip();
  mount(head, kinds, tabs, days, tools, grid,
    h("div", { class: "note" }, "\"Fair\" and the big percentage are the middle of the other books' odds with their cut removed. Exchange prices (Novig, ProphetX) can have little money behind them, and any price can be gone by the time you look. ",
      "Odds data: PropLine. For fun and analysis, not betting advice. 21+. Gambling problem? Call 1-800-GAMBLER."), slipEl, dlg, sheet);
};
window.addEventListener("hashchange", () => document.body.classList.remove("has-slip"));

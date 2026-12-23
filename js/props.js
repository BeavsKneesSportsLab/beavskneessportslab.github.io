/* props.js — Player Props: best-priced props in every sport the odds feed covers
   (data/props.json + props_ledger.json, built in the cloud by build/props.py). A price comparison, not a player model. */
const Props = {};
Props.view = async () => {
  const on = stillOn();
  const [d, L] = await Promise.all([load("props").catch(() => null), load("props_ledger").catch(() => null)]);
  if (!on()) return;
  const head = h("div", { class: "pr-hero" },
    h("div", {}, h("h1", {}, "Player Props"),
      h("p", {}, "We check every big sportsbook's price on the same prop, work out what's fair, and show you who's paying too much.")),
    h("button", { class: "pr-deal", type: "button", onclick: () => deal() }, h("span", { class: "pr-dice", "aria-hidden": "true" }, "🎲"), "Deal me a prop"));
  if (!d) return mount(head, h("div", { class: "card empty" }, "The first props board shows up at the next site update."));
  head.querySelector("button").disabled = false;

  const DEC = o => o > 0 ? 1 + o / 100 : 1 - 100 / o;
  const book = b => d.books[b] || b;
  const started = r => new Date(r.date) <= Date.now();
  const sports = d.sports.map(s => ({ ...s, value: s.value.filter(r => !started(r)), shop: s.shop.filter(r => !started(r)), popular: s.popular.filter(r => !started(r)) }))
    .filter(s => s.value.length + s.shop.length + s.popular.length);
  const S = Object.fromEntries(sports.map(s => [s.k, s]));
  /* gap = fair chance minus what the price needs. Ranking on % return instead would fill the board with long shots. */
  const gap = r => r.fair - 1 / DEC(r.pr);
  const rank = r => gap(r) * Math.min(r.n, 6) / 6;                     // a gap backed by few books counts for less
  const heat = r => rank(r) >= 0.035 ? 3 : rank(r) >= 0.022 ? 2 : 1;
  const ou = r => r.line === 0.5 && r.s === "o" ? "1+" : (r.s === "o" ? "Over " : "Under ") + r.line;
  const hits = r => r.l10 && r.s ? r.l10.filter(v => r.s === "o" ? v > r.line : v < r.line).length : null;

  let sport = "all", kind = "value", bk = "all", q = "", shown = 24, day = "all", odds = "all", order = "best";
  const read = () => { try { return JSON.parse(localStorage.getItem("propSlip") || "[]"); } catch { return []; } };
  let slip = read().filter(x => new Date(x.date) > Date.now());
  const save = () => { try { localStorage.setItem("propSlip", JSON.stringify(slip)); } catch {} };
  const key = (r, s) => [r.ev, r.name, r.m, r.line, s || r.s].join("|");

  const when = r => {
    const hr = (new Date(r.date) - Date.now()) / 36e5;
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
  /* last 10 games: filled = the pick would have won */
  const dots = r => {
    const n = hits(r);
    if (n == null || !r.l10.length) return null;
    return h("div", { class: "pr-l10", title: "Last games, oldest to newest: " + r.l10.join(", ") },
      h("span", { class: "pr-dots", "aria-hidden": "true" }, r.l10.map(v => h("i", { class: (r.s === "o" ? v > r.line : v < r.line) ? "y" : "" }))),
      h("span", {}, `Hit in ${n} of last ${r.l10.length}`));
  };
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

  const card = (r, cls = "") => {
    const val = r.edge != null, f = val ? heat(r) : 0, be = 1 / DEC(r.pr);
    const top = h("div", { class: "pr-top" }, face(r),
      h("div", { class: "pr-tag" }, h("span", {}, S[r.k]?.emoji, " ", [r.tm, r.pos].filter(Boolean).join(" · ") || S[r.k]?.name)),
      val ? h("div", { class: "pr-heat h" + f, title: `Fair chance is ${(100 * gap(r)).toFixed(1)} points better than this price needs` }, "🔥".repeat(f), ` +${(100 * gap(r)).toFixed(1)} pts`)
          : h("div", { class: "pr-heat shop", title: "Compared with the typical price. Only one side is posted, so we can't say what's fair." }, "🏷️ Best price"));
    const front = h("div", { class: "pr-body" },
      h("div", { class: "pr-name" }, r.name, r.q ? h("span", { class: "chip warn", title: "On the injury report" }, "Questionable") : null),
      h("div", { class: "pr-game" }, `${r.game} · ${when(r)}`),
      h("div", { class: "pr-pick" }, h("b", {}, ou(r)), h("span", {}, r.mk)),
      h("div", { class: "pr-price" }, h("b", {}, fmtML(r.pr)), h("span", {}, "at ", h("strong", {}, book(r.bk)))),
      val ? h("div", { class: "pr-meter" },
        h("div", { class: "pr-bar", role: "img", "aria-label": `Fair chance ${fmt.pct(r.fair)}, price needs ${fmt.pct(be)}` },
          h("i", { style: { width: 100 * r.fair + "%" } }), h("u", { style: { left: 100 * be + "%" } })),
        h("div", { class: "pr-mlab" }, h("span", {}, "Fair chance ", h("b", {}, fmt.pct(r.fair, 1))), h("span", {}, "Needs ", h("b", {}, fmt.pct(be, 1)))))
        : h("div", { class: "pr-mlab one" }, "Most books pay less for this one"),
      dots(r),
      h("details", { class: "pr-more" }, h("summary", {}, "Other books"),
        h("div", { class: "pr-books" }, Object.entries(r.others).map(([b, p]) => h("span", {}, book(b), " ", h("b", {}, fmtML(p)))),
          val ? h("small", {}, `Fair chance from ${r.n} other books${r.n < 5 ? " (thin: few books price this)" : ""}`) : null)),
      h("div", { class: "pr-foot" }, statsBtn(r), addBtn(r, r.s, r.bk, r.pr)));
    return h("article", { class: "pr-card " + cls + (val && f === 3 ? " hot" : ""), style: { "--tm": r.color || "#3a3f47" }, onclick: e => tap(e, r) }, top, front);
  };
  const star = r => h("article", { class: "pr-card star", style: { "--tm": r.color || "#3a3f47" }, onclick: e => tap(e, r) },
    h("div", { class: "pr-top" }, face(r), h("div", { class: "pr-tag" }, h("span", {}, S[r.k]?.emoji, " ", [r.tm, r.pos].filter(Boolean).join(" · ") || S[r.k]?.name))),
    h("div", { class: "pr-body" },
      h("div", { class: "pr-name" }, r.name, r.q ? h("span", { class: "chip warn" }, "Questionable") : null),
      h("div", { class: "pr-game" }, `${r.game} · ${when(r)}`),
      h("div", { class: "pr-pick" }, h("b", {}, r.u ? r.line : "1+"), h("span", {}, r.mk)),
      h("div", { class: "pr-two" }, [["o", r.o, r.u ? "Over" : "Yes"], ["u", r.u, "Under"]].filter(x => x[1]).map(([s, [b, p], lab]) =>
        h("div", {}, h("span", {}, `Best ${lab.toLowerCase()}`), h("b", {}, fmtML(p)), h("small", {}, book(b)), addBtn(r, s, b, p)))),
      r.l10?.length ? h("div", { class: "pr-l10" }, h("span", {}, "Last ", r.l10.slice(-5).length, ": ", h("b", {}, r.l10.slice(-5).join(", ")))) : null,
      h("div", { class: "pr-foot" }, statsBtn(r))));

  /* ---------- player pop-up: how the value is worked out, last 10, averages, opponent ---------- */
  const statsBtn = r => h("button", { type: "button", class: "pr-stats", "aria-label": `Stats for ${r.name}`, onclick: () => openStats(r) }, "📈 Stats");
  const tap = (e, r) => { if (!e.target.closest("button, details, a, dialog")) openStats(r); };
  const nth = n => n + (n % 100 > 10 && n % 100 < 14 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th");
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
    const side = r.s || "o", over = side === "o", val = r.edge != null, win = v => over ? v > r.line : v < r.line;
    const [away, home] = r.game.split(" @ "), opp = r.home == null ? null : r.home ? away : home, oppLogo = r.home == null ? null : r.logos?.[r.home ? 0 : 1];
    const pick = r.s ? ou(r) : r.u ? `Over ${r.line}` : "1+", refName = b => d.refs?.[b] || book(b);
    const sec = (title, ...kids) => h("section", {}, h("h3", {}, title), ...kids);
    const parts = [];

    /* where the value comes from */
    const refs = Object.entries(x.refs || {}).filter(([b]) => b !== r.bk).map(([b, p]) => [b, over ? p : 1 - p]).sort((a, b) => b[1] - a[1]);
    if (val) {
      const need = 1 / DEC(r.pr), top = Math.max(need, ...refs.map(z => z[1])) * 1.12;
      const line = (name, p, cls) => h("div", { class: "pr-ref " + (cls || "") }, h("span", {}, name), h("i", {}, h("u", { style: { width: 100 * p / top + "%" } })), h("b", {}, fmt.pct(p, 1)));
      parts.push(sec("Where the value comes from",
        h("p", {}, `We take each book's odds and remove its cut to get its real opinion. The middle of ${r.n} other books is `, h("b", {}, fmt.pct(r.fair, 1)),
          `. At ${fmtML(r.pr)}, ${book(r.bk)} only needs `, h("b", {}, fmt.pct(need, 1)), ` to break even. That ${(100 * gap(r)).toFixed(1)}-point gap is the value.`),
        h("div", { class: "pr-refs" }, line(`${book(r.bk)} price needs`, need, "need"), refs.map(([b, p]) => line(refName(b), p))),
        h("p", { class: "small muted" }, "The stats below don't go into that number. Use them to decide whether you agree with it.")));
    } else if (r.s) parts.push(sec("Why it's listed", h("p", {}, `Books only post one side of this prop, so their cut can't be removed and nobody can say what's fair. ${book(r.bk)} just pays more than most.`)));
    else if (r.fair != null) parts.push(sec("What the books think", h("p", {}, "With their cut removed, the books put the over at ", h("b", {}, fmt.pct(r.fair, 1)), " and the under at ", h("b", {}, fmt.pct(1 - r.fair, 1)), ".")));

    if (x.log?.length) {
      const L10 = x.log, vals = L10.map(g => g.v), S_ = x.season, top = Math.max(r.line * 1.25, ...vals, 1);
      const rate = a => `${a.filter(win).length} of ${a.length}`;
      const lab = g => [g.at === "@" ? h("em", {}, "@") : null, g.opp];
      parts.push(sec(`Last ${L10.length} games`,
        h("div", { class: "pr-chart", role: "img", "aria-label": `${r.mk}, oldest to newest: ${vals.join(", ")}. Line ${r.line}.` },
          h("div", { class: "pr-plot" }, h("div", { class: "pr-line", style: { bottom: 100 * r.line / top + "%" } }, h("span", {}, r.line)),
            L10.map(g => h("div", { class: "pr-col", title: `${fmt.date(g.d)} ${g.at} ${g.opp}: ${g.v}` }, h("b", {}, g.v), h("i", { class: win(g.v) ? "y" : "", style: { height: Math.max(1.5, 100 * g.v / top) + "%" } })))),
          h("div", { class: "pr-xlab" }, L10.map(g => h("span", {}, lab(g))))),
        h("p", { class: "small muted" }, `Green means ${pick.toLowerCase()} would have won. Newest game on the right.`)));
      const kpi = (a, b, c) => h("div", { class: "kpi" }, h("span", {}, a), h("b", {}, b), c ? h("small", {}, c) : null);
      const here = r.home == null ? [] : r.home ? x.home : x.away;
      parts.push(sec("Averages",
        h("div", { class: "kpis" }, kpi("Season", fmt.n(mean(S_)), `hit ${rate(S_)}`), S_.length > 10 ? kpi("Last 10", fmt.n(mean(vals)), `hit ${rate(vals)}`) : null,
          S_.length > 5 ? kpi("Last 5", fmt.n(mean(vals.slice(-5))), `hit ${rate(vals.slice(-5))}`) : null,
          here?.length ? kpi(r.home ? "At home" : "On the road", fmt.n(mean(here)), `hit ${rate(here)}`) : null)));
    }
    if (x.opp && opp) {
      const o = x.opp, few = o.rank > o.of / 2, pos = few ? o.of + 1 - o.rank : o.rank, soft = o.rank <= o.of / 3, tough = o.rank > 2 * o.of / 3;
      const word = o.v === o.avg ? "about average" : `${pos === 1 ? "" : nth(pos) + " "}${few ? "fewest" : "most"} of ${o.of} teams`;
      parts.push(sec("The matchup", h("div", { class: "pr-opp" }, oppLogo ? h("img", { src: oppLogo, alt: "" }) : null,
        h("div", {}, h("p", {}, h("b", {}, opp), ` ${S[r.k] && ["epl", "ucl", "liga", "seriea", "bundes", "ligue1", "champ", "mls"].includes(r.k) ? "concede" : "allow"} `, h("b", {}, fmt.n(o.v)), ` ${o.what} a game, ${word}. League average is ${fmt.n(o.avg)}.`),
          soft || tough ? h("span", { class: "chip " + (soft === over ? "good" : "bad") }, soft === over ? "Helps this pick" : "Hurts this pick") : h("span", { class: "chip" }, "Neutral matchup"),
          x.vs?.length ? h("p", { class: "small muted" }, `Against them this season: ${x.vs.join(", ")}`) : null))));
    }
    if (x.log?.length) {
      const row = (label, a) => h("tr", { class: "avg" }, h("td", { colspan: 3 }, label), a.map(v => h("td", { class: "num" }, v == null ? "–" : fmt.n(v))));
      parts.push(sec("Game log", h("div", { class: "pr-logwrap" }, h("table", { class: "t" },
        h("thead", {}, h("tr", {}, h("th", {}, "Date"), h("th", {}, "Opp"), h("th", {}, "Result"), x.cols.map(c => h("th", { class: "num" }, c)))),
        h("tbody", {}, row(`Season average (${x.season.length})`, x.avg), x.season.length > 5 ? row("Last 5 average", x.avg5) : null,
          x.log.slice().reverse().map(g => h("tr", {}, h("td", {}, new Date(g.d).toLocaleDateString(undefined, { month: "short", day: "numeric" })), h("td", {}, `${g.at} ${g.opp}`), h("td", {}, g.res), g.x.map(v => h("td", { class: "num" }, v == null ? "–" : v)))))))));
    } else parts.push(h("div", { class: "empty" }, "No game log for this player yet."));
    return h("div", { class: "pr-sheetin", style: { "--tm": r.color || "#3a3f47" } },
      h("div", { class: "pr-top" }, face(r), h("button", { class: "pr-x", type: "button", "aria-label": "Close", onclick: () => sheet.close() }, "✕")),
      h("div", { class: "pr-sheetbody" },
        h("div", { class: "pr-name" }, r.name, r.q ? h("span", { class: "chip warn" }, "Questionable") : null),
        h("div", { class: "pr-game" }, `${r.game} · ${when(r)}`),
        h("div", { class: "pr-pick" }, h("b", {}, r.s ? pick : r.u ? r.line : "1+"), h("span", {}, r.mk), r.s ? h("span", { class: "muted" }, `${fmtML(r.pr)} at ${book(r.bk)}`) : null),
        ...parts,
        h("div", { class: "pr-sheetfoot" }, r.s ? addBtn(r, r.s, r.bk, r.pr) : null,
          r.pid && SPORTS[r.k] ? h("a", { class: "btn ghost", href: playerHref(r.k, r.tid, r.pid), onclick: () => sheet.close() }, "Full player page") : null)));
  };

  /* ---------- deal a random value prop ---------- */
  const dlg = h("dialog", { class: "pr-dlg", "aria-label": "Dealt prop", onclick: e => { if (e.target === dlg) dlg.close(); } });
  const deal = () => {
    const all = sports.filter(s => sport === "all" || s.k === sport).flatMap(s => s.value).filter(r => bk === "all" || r.bk === bk);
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
  const tracker = () => {
    const R = L?.record || {}, ps = (L?.plays || []).slice().sort((a, b) => b.date.localeCompare(a.date)), n = (R.w || 0) + (R.l || 0);
    const kpi = (a, b, cls, t) => h("div", { class: "kpi", title: t || "" }, h("span", {}, a), h("b", { class: cls || "" }, b));
    const sg = x => x > 0 ? "pos" : x < 0 ? "neg" : "";
    return [h("div", { class: "card" }, h("h2", {}, "Is it working?"),
        h("p", { class: "small muted", style: { margin: "0 0 10px" } }, "We log up to 8 value props per sport each day at the price shown, 1 unit each, and grade them from the box score. It takes a few hundred before the record means much."),
        h("div", { class: "kpis", style: { marginTop: 0 } }, kpi("Record", n ? `${R.w}-${R.l}` : "None yet"),
          kpi("Units", n ? fmt.sgn(R.u, 2) + "u" : "–", sg(R.u)), kpi("Expected wins", n ? fmt.n(R.exp) : "–", "", "How many should have won if our fair chances are right"),
          kpi("Vs final price", R.clv == null ? "–" : fmt.sgn(100 * R.clv, 1) + "%", sg(R.clv), "Average edge against the last fair price before the game"), kpi("Waiting", R.pending || 0))),
      h("div", { class: "card tight", style: { marginTop: "16px" } }, h("h2", {}, "Every logged prop"),
        ps.length ? table([
          { k: "date", label: "Game", fmt: r => fmt.date(r.date) }, { k: "name", label: "Player" },
          { k: "pick", label: "Prop", nosort: true, fmt: r => `${ou(r)} ${r.mk}` }, { k: "pr", label: "Price", num: true, fmt: r => fmtML(r.pr) },
          { k: "bk", label: "Book", fmt: r => book(r.bk) }, { k: "edge", label: "Edge", num: true, fmt: r => "+" + (100 * r.edge).toFixed(1) + "%" },
          { k: "act", label: "Result", nosort: true, fmt: r => !r.r ? h("span", { class: "chip" }, "Waiting") : r.r === "V" ? h("span", { class: "chip" }, "Void") : h("span", { class: "chip " + (r.r === "W" ? "good" : "bad") }, `${r.r === "W" ? "Won" : "Lost"} (${r.act})`) },
        ], ps.slice(0, 200), { sort: "date" }) : h("div", { class: "empty" }, "Nothing logged yet."))];
  };

  /* ---------- board ---------- */
  const grid = h("div"), tabs = h("div", { class: "pr-sports", role: "group", "aria-label": "Sport" }), kinds = h("div", { class: "pr-kinds" }), days = h("div", { class: "pr-sports pr-days", role: "group", "aria-label": "Day" });
  const KIND = { value: ["💎 Best value", "Best value"], popular: ["⭐ Big names", "Big names"], shop: ["🏷️ Best prices", "Best prices"], track: ["📊 Tracker", "Tracker"] };
  const NOTE = {
    value: "The highest-paying price against what 3 to 11 other books say is fair. Bigger flame, bigger gap. Tap a player to see the math and their stats.",
    popular: "The headline prop for each sport's biggest names, with the best price on both sides.",
    shop: "Books only post one side of these (scorers, long shots), so nobody can say what's fair. This is just who pays the most.",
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
      h("button", { type: "button", class: k === sport ? "on" : "", "aria-pressed": k === sport, onclick: () => { sport = k; shown = 24; if (kind !== "track" && !rows().length) kind = ["value", "popular", "shop"].find(x => { const o = kind; kind = x; const y = rows().length; kind = o; return y; }) || kind; draw(); } }, h("span", { "aria-hidden": "true" }, e), n)));
    kinds.replaceChildren(...Object.entries(KIND).map(([k, [lab]]) => h("button", { type: "button", class: k === kind ? "on" : "", "aria-pressed": k === kind, onclick: () => { kind = k; shown = 24; draw(); } }, lab)));
    const have = [...new Set(sports.filter(s => sport === "all" || s.k === sport).flatMap(s => s[kind] || []).map(dayOf))].sort((a, b) => new Date(a) - new Date(b));
    if (day !== "all" && !have.includes(day)) day = "all";
    days.replaceChildren(...["all", ...have].map(k => h("button", { type: "button", class: k === day ? "on" : "", "aria-pressed": k === day, onclick: () => { day = k; shown = 24; draw(); } }, k === "all" ? "Any day" : dayName(k))));
    tools.hidden = tabs.hidden = days.hidden = kind === "track";
    if (kind === "track") return grid.replaceChildren(...tracker());
    let rs = rows();
    if (kind === "value") rs.sort((a, b) => rank(b) - rank(a)); else rs = mix(rs);
    if (order === "soon") rs.sort((a, b) => a.date.localeCompare(b.date));
    const s = S[sport];
    grid.replaceChildren(h("p", { class: "pr-note" }, ABOUT[sport] || "", NOTE[kind], h("span", {}, ` Prices from ${fmt.ago(s ? s.asOf : d.generated)}; check before you bet.`)),
      rs.length ? h("div", { class: "pr-grid" }, rs.slice(0, shown).map(r => kind === "popular" ? star(r) : card(r)))
        : h("div", { class: "card empty" }, q || bk !== "all" || odds !== "all" || day !== "all" ? "No props match those filters." :
            kind === "value" ? `No ${s ? s.name + " " : ""}value right now. Not enough books post both sides yet; it usually fills in closer to game time.` : "Nothing here right now."),
      rs.length > shown ? h("button", { class: "btn ghost pr-showmore", type: "button", onclick: () => { shown += 24; draw(); } }, `Show more (${rs.length - shown})`) : "");
  };
  const used = new Set(sports.flatMap(s => [...s.value, ...s.shop].map(r => r.bk)));
  const tools = h("div", { class: "toolbar pr-tools" },
    h("input", { type: "search", placeholder: "Find a player, team or stat", "aria-label": "Search props", oninput: e => { q = e.target.value.trim().toLowerCase(); shown = 24; draw(); } }),
    h("select", { "aria-label": "Sportsbook", onchange: e => { bk = e.target.value; shown = 24; draw(); } }, h("option", { value: "all" }, "Any book"),
      Object.entries(d.books).filter(([k]) => used.has(k)).map(([k, n]) => h("option", { value: k }, n))),
    h("select", { "aria-label": "Odds", onchange: e => { odds = e.target.value; shown = 24; draw(); } }, h("option", { value: "all" }, "Any odds"), h("option", { value: "minus" }, "Minus odds"), h("option", { value: "plus" }, "Plus odds")),
    h("select", { "aria-label": "Sort", onchange: e => { order = e.target.value; shown = 24; draw(); } }, h("option", { value: "best" }, "Best first"), h("option", { value: "soon" }, "Starting soonest")));
  if (!sports.some(s => s.value.length)) kind = sports.some(s => s.popular.length) ? "popular" : "shop";
  draw(); drawSlip();
  mount(head, kinds, tabs, days, tools, grid,
    h("div", { class: "note" }, "This compares prices; it doesn't predict players. \"Fair\" is the middle of the other books' odds with their cut removed. Exchange prices (Novig, ProphetX) can have little money behind them, and any price can be gone by the time you look. ",
      "Odds data: PropLine. For fun and analysis, not betting advice. 21+. Gambling problem? Call 1-800-GAMBLER."), slipEl, dlg, sheet);
};
window.addEventListener("hashchange", () => document.body.classList.remove("has-slip"));

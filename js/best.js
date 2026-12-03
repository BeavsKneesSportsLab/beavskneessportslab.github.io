/* best.js — Best Bets: the model's 10 favorite plays of the day, any sport, flat 1U each
   (data/best_bets.json, built in the cloud by build/best_bets.py). */
const Best = {};
Best.view = async () => {
  const [d, el] = await Promise.all([load("best_bets").catch(() => null), load("early_line").catch(() => null)]);
  const SP = { nfl: "NFL", nba: "NBA", nhl: "NHL", mlb: "MLB", cfb: "CFB", cbb: "CBB" };
  const pct = x => x == null ? "–" : (100 * x).toFixed(1) + "%";
  const intro = h("p", { class: "lede" },
    "Our models' ", h("b", {}, "10 favorite plays of the day"), ", from any sport: the spreads, totals and moneylines where the model disagrees most with the line, ",
    "after allowing for how noisy each sport's model is. One play per game, no more than 5 from one sport, every play a flat 1U, locked once and graded at the price taken.");
  if (!d) return mount(h("h1", {}, "Best Bets"), intro, h("div", { class: "card empty" }, "The first Best Bets card builds at the next update."));
  const days = Object.keys(d.cards || {}).sort().reverse();
  const SD = {};
  const sports = [...new Set(Object.values(d.cards).flatMap(c => (c.picks || []).concat(c.watch || []).map(p => p.sport))
    .concat((el?.picks || []).map(p => p.sport)))];
  await Promise.all(sports.map(async x => { SD[x] = await sportData(x).catch(() => null); }));
  const logo = (p, which, size) => {
    const sd = SD[p.sport], id = which === "home" ? p.homeId : p.awayId, t = sd && id ? team(sd, id) : null;
    return t?.logo ? h("img", { class: "yak-logo", src: t.logo, alt: "", loading: "lazy", style: { width: size + "px", height: size + "px" } })
                   : h("span", { class: "yak-logo ph", style: { width: size + "px", height: size + "px" } }, (p[which] || "?").split(" ").map(w => w[0]).slice(0, 2).join(""));
  };
  const chipRes = p => p.result ? h("span", { class: `chip ${p.result === "W" ? "good" : p.result === "L" ? "bad" : ""}` },
    `${p.result === "W" ? "Won" : p.result === "L" ? "Lost" : "Push"} ${fmt.sgn(p.profit, 2)}u`) : null;
  const chipWhen = p => {
    if (p.result) return null;
    const ms = new Date(p.date) - Date.now();
    if (ms <= 0) return h("span", { class: "chip warn" }, h("span", { class: "live-dot" }), "In progress");
    const hr = Math.floor(ms / 36e5), mn = Math.round((ms % 36e5) / 6e4);
    return h("span", { class: "chip" }, hr >= 20 ? fmt.time(p.date) : `Starts in ${hr ? hr + "h " : ""}${mn}m`);
  };
  const row = (p, watch) => h("div", { class: "yak-pick" + (watch ? " lean" : "") + (p.result ? ` r-${p.result}` : "") },
    h("div", { class: "yak-u u3" }, watch ? "–" : `${p.units}U`),
    p.market === "total" ? h("div", { class: "yak-pair" }, logo(p, "away", 30), logo(p, "home", 30)) : logo(p, p.side, 44),
    h("div", { class: "yak-main" },
      h("div", { class: "yak-top" },
        h("span", { class: "chip league" }, SP[p.sport] || p.sport),
        h("b", { class: "yak-name" }, p.pick), h("span", { class: "mono yak-odds" }, fmtML(p.odds)), chipRes(p), watch ? null : chipWhen(p),
        p.early ? h("span", { class: "chip", title: `Early tip: locked ${fmt.time(p.lockedAt)}, before the 1 PM card` }, "⏰ Early lock") : null,
        h("span", { class: "chip", title: p.market === "ml" ? "Model win chance minus the price's break-even" : "How far our model is from the line, in points" },
          p.market === "ml" ? `Edge ${p.gap}%` : `Gap ${p.gap}`)),
      h("div", { class: "small muted yak-game" }, logo(p, "away", 16), ` ${p.away} @ `, logo(p, "home", 16), ` ${p.home} · ${fmt.date(p.date)} ${fmt.time(p.date)}`,
        p.final ? ` · Final: ${p.final}` : "",
        p.clv != null && (p.clvSettled || !p.result) ? ` · CLV ${fmt.sgn(p.clv, 1)}` : p.result ? " · CLV pending (final closing line settles ~2 days after the game)" : ""),
      h("div", { class: "small yak-why" }, p.why.join(" · "))));
  const stats = ps => {
    const g = ps.filter(p => p.result);
    const w = g.filter(p => p.result === "W").length, l = g.filter(p => p.result === "L").length, pu = g.length - w - l;
    const risk = g.reduce((s, p) => s + p.units, 0), prof = g.reduce((s, p) => s + p.profit, 0);
    const cl = g.filter(p => p.clv != null && p.clvSettled);
    return { w, l, pu, n: g.length, risk, prof, roi: risk ? prof / risk : null, clv: cl.length ? cl.reduce((s, p) => s + p.clv, 0) / cl.length : null, pend: ps.length - g.length };
  };
  const all = days.flatMap(dd => (d.cards[dd].picks || []).map(p => ({ ...p, day: dd })));
  let day = days[0], view = "card";
  const body = h("div");
  const elCard = () => {
    if (!el) return null;
    const ps = (el.picks || []).slice().sort((a, b) => new Date(b.date) - new Date(a.date));
    const open = ps.filter(p => !p.result && !p.void), done = ps.filter(p => p.result && !p.void), voided = ps.filter(p => p.void);
    const R = el.record || {}, RU = el.rules || {};
    const recTile = sp => {
      const r = R[sp] || {}, n = (r.w || 0) + (r.l || 0);
      return h("div", { class: "kpi", title: RU[sp]?.label || "" },
        h("span", {}, `${SP[sp] || sp}${RU[sp]?.status === "trial" ? " (on trial)" : ""}`),
        h("b", { class: (r.units || 0) > 0 ? "pos" : (r.units || 0) < 0 ? "neg" : "" },
          n ? `${r.w}-${r.l}${r.p ? "-" + r.p : ""} · ${fmt.sgn(r.units, 2)}u` : "no picks yet"),
        r.clv != null ? h("span", { class: "small muted" }, `CLV ${fmt.sgn(r.clv, 2)} pts`) : null);
    };
    return h("div", { class: "card", style: { marginTop: "16px" } },
      h("div", { class: "card-head" }, h("h2", {}, "📅 Early Line"),
        h("span", { class: "muted small" }, "the model's side at the first line of the week · judged once · 1U")),
      h("p", { class: "small muted", style: { margin: "0 0 8px" } },
        "None of our models beats the closing line, but the market reliably moves toward them after the open: they know things the opening number doesn't. ",
        "So these are bet early, at the first line of the week, and only when the model disagrees with it by a lot. ",
        `CFB sides ${RU.cfb?.gap ?? 7}+ points off that line went ${RU.cfb?.record || "208-156 (57.1%), 2021-26"}, though not every season (2021 lost). `,
        `NFL at ${RU.nfl?.gap ?? 3}+ points is on trial: ${RU.nfl?.record || "one season"}, tracked to find out. `,
        "Graded at the line taken, with closing-line value. Bowls and playoffs aren't included."),
      h("div", { class: "kpis", style: { marginTop: 0 } }, Object.keys(RU).map(recTile)),
      open.length ? [h("h3", { style: { marginTop: "12px" } }, "Open picks"), ...open.map(p => row(p, false))]
        : h("div", { class: "muted", style: { marginTop: "8px" } }, "No open picks. New ones lock when next week's lines go up."),
      done.length ? [h("h3", { style: { marginTop: "12px" } }, "Graded"), ...done.slice(0, 12).map(p => row(p, false))] : null,
      voided.length ? h("div", { class: "small muted", style: { marginTop: "10px" } },
        voided.map(p => h("div", {}, h("b", {}, `${SP[p.sport] || p.sport} ${p.pick} — void. `), p.void))) : null);
  };
  const draw = () => {
    if (view === "card") {
      const c = day ? d.cards[day] : null, picks = c?.picks || [], watch = (c && c.status === "watch" && c.watch) || [];
      const s = stats(picks), at = stats(all);
      const tile = (lab, val, cls) => h("div", { class: "yak-tile" }, h("span", {}, lab), h("b", { class: cls || "" }, val));
      body.replaceChildren(...[
        days.length ? h("div", { class: "toolbar" },
          h("select", { class: "in", onchange: e => { day = e.target.value; draw(); } },
            days.map(x => h("option", { value: x, selected: x === day }, new Date(x + "T12:00:00").toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })))),
          h("span", { class: "muted small" }, c?.status === "watch" ? `On-watch list updated ${fmt.time(c.watchedAt)} · the card locks at 1 PM PT` : c ? `Card locked ${fmt.time(c.lockedAt)} · prices are what was available at lock` : "")) : null,
        h("div", { class: "yak-hero" },
          tile("Today's plays", `${picks.length}`),
          tile("Today", s.n ? `${s.w}-${s.l}${s.pu ? "-" + s.pu : ""} · ${fmt.sgn(s.prof, 2)}u` : "–", s.prof > 0 ? "pos" : s.prof < 0 ? "neg" : ""),
          tile("All-time", at.n ? `${at.w}-${at.l}${at.pu ? "-" + at.pu : ""} · ${fmt.sgn(at.prof, 2)}u` : "–", at.prof > 0 ? "pos" : at.prof < 0 ? "neg" : ""),
          tile("Avg CLV", at.clv == null ? "–" : `${fmt.sgn(at.clv, 2)} pts`, (at.clv || 0) > 0 ? "pos" : (at.clv || 0) < 0 ? "neg" : "")),
        h("div", { class: "card" },
          h("div", { class: "card-head" }, h("h2", {}, "✅ Best Bets"), h("span", { class: "muted small" }, `${picks.length} plays · ${picks.reduce((x, p) => x + p.units, 0)}U`)),
          picks.length ? picks.map(p => row(p, false))
            : h("div", { class: "muted" }, c?.status === "watch" ? "Nothing locked yet. Plays lock about an hour before tip, or at 1 PM PT." : day < (d.since || "") ? "No plays this day." : "No games with a model and a line today.")),
        watch.length ? h("div", { class: "card yak-leans", style: { marginTop: "16px" } },
          h("div", { class: "card-head" }, h("h2", {}, "👀 On watch"), h("span", { class: "muted small" }, "Unofficial · the model's top plays at the current lines · the card locks at 1 PM PT")),
          watch.map(p => row(p, true))) : null,
        elCard()].filter(Boolean));
    } else {
      const s = stats(all);
      const byDay = days.map(k => ({ k, ...stats(d.cards[k].picks || []) }));
      body.replaceChildren(
        h("div", { class: "card" }, h("h2", {}, "Best Bets tracker"),
          h("div", { class: "kpis", style: { marginTop: 0 } },
            h("div", { class: "kpi" }, h("span", {}, "Record"), h("b", {}, `${s.w}-${s.l}${s.pu ? "-" + s.pu : ""}`)),
            h("div", { class: "kpi" }, h("span", {}, "Units"), h("b", { class: s.prof >= 0 ? "pos" : "neg" }, `${fmt.sgn(s.prof, 2)}u`)),
            h("div", { class: "kpi" }, h("span", {}, "ROI"), h("b", { class: (s.roi || 0) >= 0 ? "pos" : "neg" }, s.roi == null ? "–" : fmt.sgn(100 * s.roi, 1) + "%")),
            h("div", { class: "kpi", title: "Points better (+) or worse than the closing line, on average" }, h("span", {}, "Avg CLV"), h("b", { class: (s.clv || 0) >= 0 ? "pos" : "neg" }, s.clv == null ? "–" : `${fmt.sgn(s.clv, 2)} pts`)),
            h("div", { class: "kpi" }, h("span", {}, "Pending"), h("b", {}, s.pend)))),
        h("div", { class: "card tight", style: { marginTop: "16px" } }, h("h2", {}, "Daily log"),
          byDay.length ? table([
            { k: "k", label: "Date" },
            { k: "rec", label: "Record", nosort: true, fmt: r => r.n ? `${r.w}-${r.l}${r.pu ? "-" + r.pu : ""}` : "–" },
            { k: "prof", label: "Units", num: true, fmt: r => r.n ? h("b", { class: r.prof >= 0 ? "pos" : "neg" }, fmt.sgn(r.prof, 2)) : "–" },
            { k: "pend", label: "Pending", num: true },
          ], byDay, { sort: "k" }) : h("div", { class: "muted small" }, "Nothing graded yet.")),
        elCard() || "");
    }
  };
  draw();
  mount(h("h1", {}, "Best Bets"), intro,
    h("div", { class: "toolbar" }, seg([["card", "Today's card"], ["tracker", "Tracker"]], view, v => { view = v; draw(); })),
    body,
    h("div", { class: "note" }, "Best Bets is the model's opinion. ",
      "Plays are ranked by how far each model is from the line, with at most 5 from any one sport. ",
      "Cards before Dec 2 used a stricter 2U card. For fun and analysis, not betting advice."));
};

/* Portal GM — phase 4: job security, fan happiness, booster money, the AD's firing decision, and the 5-year clock.
   Win the game = a national title within MAX_YEARS seasons. Lose = fired, or year 5 ends without one. */
"use strict";

const MAX_YEARS = 5, START_JOB = 60, START_FANS = 60;
// What each goal is worth at the end of the season: [job security, fans] if you hit it / miss it, and the AD's base firing risk on a miss
const STAKES = {
  natty:   { hit: [35, 35], miss: [-25, -20], risk: 25 },
  playoff: { hit: [20, 18], miss: [-15, -12], risk: 10 },
  eight:   { hit: [12, 10], miss: [-10, -8],  risk: 5 },
  winning: { hit: [6, 5],   miss: [-15, -12], risk: 10 },
  rebuild: { hit: [0, -8],  miss: [-12, -15], risk: 8 },
};
const GOAL_TEXT = { natty: "Win the national title", playoff: "Make the 12-team playoff", eight: "Win 8+ games", winning: "Finish above .500", rebuild: "Win 3+ games" };

function career() {
  if (!G.career) G.career = { year: 1, job: START_JOB, fans: START_FANS, fans0: START_FANS, history: [] };
  return G.career;
}
const cl100 = (x) => Math.max(0, Math.min(100, Math.round(x)));
const sgn = (v) => (v > 0 ? "+" : v < 0 ? "−" : "±") + Math.abs(v);

/* ---------- fans react to every game ---------- */
function onMyGame(g, us, them, o) {
  const c = career(), won = us > them, p = winProb(G.team, g);
  let d;
  if (g.k === "P") d = won ? (g.r === 4 ? 15 : 5) : -1;
  else if (g.k === "C") d = won ? 6 : -2;
  else if (won) d = 1.5 + (o >= 0 && rankOf(o) <= 25 ? 2 : 0) + (p < 0.4 ? 2 : 0);
  else d = -2 - (p > 0.7 ? 3 : 0) - (o < 0 ? 6 : 0) - (them - us >= 28 ? 1 : 0);
  d = Math.round(d);
  c.fans = cl100(c.fans + d);
  return d;
}

/* ---------- end of season: the verdict ---------- */
function onSeasonEnd() {
  const c = career(); if (G.verdict) return G.verdict;
  const gr = goalResult(), st = STAKES[G.goal], sg = seasonGrade(), s = S(), t = G.team;
  const perf = sg.why[0][1];                                   // regular-season wins vs projection, in standard deviations
  const ccg = s.games.find((g) => g.k === "C" && (g.h === t || g.a === t)), confChamp = !!(ccg && winnerOf(ccg) === t);
  const cfpWins = s.games.filter((g) => g.k === "P" && (g.h === t || g.a === t) && winnerOf(g) === t).length;
  const jobParts = [[gr.hit ? "Hit your goal" : "Missed your goal", gr.hit ? st.hit[0] : st.miss[0]], ["Wins vs projection", Math.round(4 * perf)]];
  if (confChamp) jobParts.push(["Conference title", 6]);
  if (cfpWins) jobParts.push([`${cfpWins} playoff win${cfpWins > 1 ? "s" : ""}`, 4 * cfpWins]);
  const fanParts = [[gr.hit ? "Goal met" : "Goal missed", gr.hit ? st.hit[1] : st.miss[1]]];
  const job0 = c.job, fansSeason = c.fans;                    // fans already moved game by game
  // AD patience: before the review, job security drifts 15% of the way back toward 55, so one bad year doesn't snowball
  const drift = Math.round(0.15 * (55 - job0));
  if (drift) jobParts.push([drift > 0 ? "AD's patience" : "Short memory", drift]);
  const job = cl100(job0 + jobParts.reduce((a, [, v]) => a + v, 0)), fans = cl100(fansSeason + fanParts[0][1]);
  // the AD's firing risk: the goal's stake if you missed, plus the hot seat when job security or fans are low
  const riskParts = [];
  if (!gr.hit && !gr.won) riskParts.push([`Missed "${GOALS.find((x) => x.id === G.goal).name}"`, st.risk]);
  const grace = c.year === 1;                                 // first-year coaches don't get the hot-seat add-on
  if (job < 35 && !grace) riskParts.push(["Hot seat (job security under 35)", Math.round((35 - job) * 1.5)]);
  if (fans < 25 && !grace) riskParts.push(["Fans in revolt (under 25)", Math.round((25 - fans) * 0.8)]);
  if (grace && (job < 35 || fans < 25)) riskParts.push(["First-year grace: no hot-seat add-on", 0]);
  let risk = Math.min(90, riskParts.reduce((a, [, v]) => a + v, 0));
  if (job <= 0) { risk = 100; riskParts.length = 0; riskParts.push(["Job security hit zero", 100]); }
  if (gr.won) risk = 0;
  const outcome = gr.won ? "won" : (rng() * 100 < risk) ? "fired" : c.year >= MAX_YEARS ? "expired" : "safe";
  const booster = (fans >= 75 ? 0.10 : fans >= 60 ? 0.05 : fans <= 30 ? -0.10 : fans <= 45 ? -0.05 : 0) + (G.goal === "rebuild" ? 0.10 : 0);
  G.verdict = { year: c.year, job0, job, fans0: c.fans0, fansSeason, fans, jobParts, fanParts, riskParts, risk, outcome, booster, revealed: gr.won, grade: sg.grade };
  c.job = job; c.fans = fans; c.nextBoost = booster;
  const r = gr.r;
  c.history.push({ year: G.year, team: t, goal: G.goal, w: r.w, l: r.l, hit: gr.hit, won: gr.won, cfp: gr.inCFP, grade: sg.grade, pgrade: G.pgrade ? G.pgrade.grade : null, job, fans, outcome });
  if (outcome !== "safe") G.over = outcome === "won" ? "won" : outcome;
  return G.verdict;
}
function revealVerdict() { G.verdict.revealed = true; save(); renderAll(); }

/* ---------- goal tracker (in season) ---------- */
function goalOdds() {
  // chance of the win goals from the remaining regular-season games (Poisson binomial); playoff goals report the cut line instead
  const t = G.team, rem = myGames().filter((g) => g.k === "R" && g.hs == null), W = record(t).w, L = record(t).l;
  let dist = [1];
  for (const g of rem) { const p = winProb(t, g), nd = Array(dist.length + 1).fill(0); dist.forEach((q, k) => { nd[k] += q * (1 - p); nd[k + 1] += q * p; }); dist = nd; }
  const P = (f) => dist.reduce((a, q, k) => a + (f(W + k, L + rem.length - k) ? q : 0), 0);
  if (G.goal === "eight") return { p: P((w) => w >= 8), txt: `${W} wins, need 8` };
  if (G.goal === "winning") return { p: P((w, l) => w > l), txt: `${W}-${L}, need a winning record` };
  if (G.goal === "rebuild") return { p: P((w) => w >= 3), txt: `${W} wins, need 3` };
  const rk = rankOf(t);
  return { p: null, txt: G.goal === "natty" ? `Ranked ${rk <= 25 ? "#" + rk : "outside the Top 25"}. Only the title counts.` : `Ranked ${rk <= 25 ? "#" + rk : "outside the Top 25"}. The field is the top 12 (5 spots go to conference champs).` };
}

/* ---------- views ---------- */
function meter(label, v, d) {
  const cls = v >= 60 ? "good" : v >= 35 ? "warn" : "bad";
  return h("div", { class: "meter" }, h("div", { class: "row", style: { justifyContent: "space-between" } }, h("span", { class: "k" }, label), h("b", { class: cls }, v, d != null && d !== 0 ? h("span", { class: "muted", style: { fontWeight: 500 } }, ` (${sgn(d)})`) : null)),
    h("div", { class: "bar" }, h("i", { class: cls, style: { width: v + "%" } })));
}
function careerHud() {
  const c = career();
  return [h("div", { class: "hide-sm" }, h("span", { class: "k" }, `Year ${c.year} of ${MAX_YEARS}`), h("span", { class: "v" }, `Job ${c.job} · Fans ${c.fans}`))];
}
function stakesPanel() {
  const c = career(), st = STAKES[G.goal], goal = GOALS.find((x) => x.id === G.goal);
  return h("div", { class: "panel", style: { marginTop: "14px" } },
    h("h3", null, `Year ${c.year} of ${MAX_YEARS}: what's on the line`),
    h("div", { class: "grid g3" },
      meter("Job security", c.job), meter("Fan happiness", c.fans),
      h("div", null, h("div", { class: "k muted", style: { fontSize: "11px", textTransform: "uppercase" } }, "Goal"), h("b", null, goal.name), h("div", { class: "muted", style: { fontSize: "12px" } }, GOAL_TEXT[G.goal]))),
    h("p", { style: { margin: "10px 0 0", fontSize: "13px" } },
      h("span", { class: "good" }, `Hit it: job ${sgn(st.hit[0])}, fans ${sgn(st.hit[1])}. `),
      h("span", { class: "bad" }, `Miss it: job ${sgn(st.miss[0])}, fans ${sgn(st.miss[1])}, and a ${st.risk}% chance the AD fires you. `),
      h("span", { class: "muted" }, c.year === 1 ? "Year 1 grace: no hot-seat risk beyond your goal. After that, job security under 35 adds hot-seat risk. Fans react to every game and set next year's booster money." : "Job security under 35 adds hot-seat risk on top. Fans react to every game and set next year's booster money.")),
    h("p", { class: "muted", style: { margin: "6px 0 0", fontSize: "12px" } }, `Win a national title by the end of year ${MAX_YEARS} (the ${2026 + MAX_YEARS} season) to win the game.`));
}
function goalTracker() {
  const o = goalOdds(), c = career();
  return h("div", { class: "panel", style: { marginBottom: "14px" } },
    h("div", { class: "grid g3", style: { alignItems: "center" } },
      h("div", null, h("div", { class: "muted", style: { fontSize: "11px", textTransform: "uppercase" } }, "Goal: " + GOALS.find((x) => x.id === G.goal).name),
        o.p != null ? h("div", { style: { fontSize: "22px", fontWeight: 800 } }, h("span", { class: o.p >= 0.6 ? "good" : o.p >= 0.3 ? "warn" : "bad" }, `${Math.round(o.p * 100)}%`), h("span", { class: "muted", style: { fontSize: "13px", fontWeight: 500 } }, " to hit it")) : null,
        h("div", { class: "muted", style: { fontSize: "12px" } }, o.txt)),
      meter("Job security", c.job), meter("Fan happiness", c.fans, c.fans - c.fans0)));
}
function verdictPanel() {
  const v = G.verdict || onSeasonEnd(), c = career();
  const line = (parts) => h("ul", { class: "parts" }, parts.map(([l, x]) => h("li", null, l, " ", h("b", { class: x > 0 ? "good" : x < 0 ? "bad" : "muted" }, sgn(x)))));
  const boost = Math.round(v.booster * 100);
  return h("div", { class: "panel", style: { maxWidth: "620px", margin: "14px auto 0", textAlign: "left" } },
    h("h3", null, "The athletic director's review"),
    h("div", { class: "grid g2" },
      h("div", null, meter("Job security", v.job, v.job - v.job0), line(v.jobParts)),
      h("div", null, meter("Fan happiness", v.fans, v.fans - v.fans0), line([["Game by game this season", v.fansSeason - v.fans0], ...v.fanParts]))),
    h("p", { style: { margin: "10px 0 0", fontSize: "13px" } }, "Boosters next year: ", h("b", { class: boost > 0 ? "good" : boost < 0 ? "bad" : "muted" }, boost ? `${sgn(boost)}% budget` : "no change"),
      G.goal === "rebuild" ? h("span", { class: "muted" }, " (includes the +10% rebuild payoff)") : null),
    v.outcome === "won" ? null : h("div", { class: "adbox" },
      h("div", null, h("span", { class: "muted" }, "Firing risk: "), h("b", { class: v.risk >= 25 ? "bad" : v.risk > 0 ? "warn" : "good" }, `${v.risk}%`),
        v.riskParts.length ? line(v.riskParts) : h("span", { class: "muted" }, " Nothing to worry about.")),
      !v.revealed ? h("button", { class: "btn pri big", onclick: revealVerdict }, "Meet with the AD →")
        : h("div", { class: "adverdict " + (v.outcome === "fired" ? "bad" : v.outcome === "expired" ? "warn" : "good") },
          v.outcome === "fired" ? "🚪 You're fired. The AD thanks you for your service."
            : v.outcome === "expired" ? `⏳ Your ${MAX_YEARS} years are up without a title. The school goes in another direction.`
            : v.risk > 0 ? `😮‍💨 You survive. The AD says next year needs to be better.` : "👍 The AD is happy. You're back next year.")));
}
function overBanner() {
  if (!G.over || (G.verdict && !G.verdict.revealed)) return null;
  const c = career(), won = G.over === "won";
  return h("div", { class: "panel endcard " + (won ? "winbanner" : "losebanner"), style: { marginBottom: "14px" } },
    h("h1", null, won ? `🏆 YOU WIN: National champions in year ${c.year}` : G.over === "fired" ? "GAME OVER: Fired" : `GAME OVER: No title in ${MAX_YEARS} years`),
    h("p", { class: "sub", style: { margin: "0 auto" } }, won ? `You took ${TEAMS[G.team].n} to the top of college football.` : "Start a new career, with the same team or a new one."),
    h("table", { style: { maxWidth: "620px", margin: "12px auto 0" } }, h("thead", null, h("tr", null, ["Season", "Goal", "Record", "Portal", "Season", "Job", "Fans"].map((x) => h("th", null, x)))),
      h("tbody", null, c.history.map((x) => h("tr", null, h("td", null, x.year), h("td", null, (x.hit ? "✅ " : "❌ ") + GOALS.find((g) => g.id === x.goal).name), h("td", null, `${x.w}-${x.l}`), h("td", null, x.pgrade || "—"), h("td", null, x.grade), h("td", null, x.job), h("td", null, x.fans))))),
    h("button", { class: "btn pri big", style: { marginTop: "12px" }, onclick: resetGame }, "New career"));
}

// boot() is called at the end of year.js, the last script loaded

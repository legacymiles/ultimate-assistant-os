// ---------------------------------------------------------------------------
// Trading Library — the words and the websites the owner and Claude share.
//
// The owner, 2026-12-31: "a trading websites, and terminology library page
// added also for me and u. so we are on the same page about terminology words
// when i am asking for things. words like hedging is pretty broad in what it
// can do."
//
// So every term carries two halves:
//   - `said`: the owner's own definition, word for word where they gave one.
//     Never reworded — it is the line both sides agreed on.
//   - `means`: what Claude takes the word to mean when the owner asks for it
//     in a build ("add hedging" → which hedging?). A broad word lists its
//     `kinds`, so the ask can be pinned to one before anything is built.
//
// Pure and server-safe. The same list feeds Trading Studio › Library, the
// Markdown copy Claude reads (`docs/trading-terms.md`, kept equal by the test)
// and `spotTerms`, which finds these words in a sentence.
// ---------------------------------------------------------------------------

export type TermGroup = "measure" | "test" | "market" | "style" | "risk";

export const TERM_GROUPS: readonly { id: TermGroup; label: string; line: string }[] = [
  { id: "measure", label: "Measuring a strategy", line: "The numbers that say whether a bot is any good." },
  { id: "test", label: "Testing & optimising", line: "How to know the numbers will hold on money it has not seen." },
  { id: "market", label: "Reading the market", line: "What the market is doing and who is pushing it." },
  { id: "style", label: "Strategy styles", line: "Families of ideas a bot can be built on." },
  { id: "risk", label: "Risk & positions", line: "Protecting the account while a trade is open." },
];

/** One flavour of a broad word. Pick one before building. */
export interface TermKind {
  name: string;
  line: string;
}

export interface Term {
  id: string;
  term: string;
  /** Other ways it gets written or said — matched by `spotTerms`. */
  aka: string[];
  group: TermGroup;
  /** The owner's definition, word for word. */
  said: string;
  /** What Claude takes it to mean when it is asked for in a build. */
  means: string;
  /** How it is worked out, in plain words. */
  formula?: string;
  /** A rule of thumb for a good reading, where one exists. */
  good?: string;
  /** The flavours of the word. */
  kinds?: TermKind[];
  /** A broad word: the kind must be named (or asked) before anything is built. */
  broad?: boolean;
  /** Ids of terms that go with this one. */
  related: string[];
  /** Ids of websites that show or use it. */
  seenOn: string[];
}

export interface TradingSite {
  id: string;
  name: string;
  url: string;
  /** One line: what the site is. */
  is: string;
  /** What we use it for, together. */
  useFor: string[];
  /** Term ids this site reports or depends on. */
  shows: string[];
}

export const TRADING_SITES: readonly TradingSite[] = [
  {
    id: "myfxbook",
    name: "Myfxbook",
    url: "https://www.myfxbook.com",
    is: "Verified track records and deep statistics for a real MT4/MT5 account.",
    useFor: [
      "Prove a bot's results: connect the account with the investor (read-only) password and the record is verified.",
      "Read win rate, profit factor, expectancy, drawdown and the monthly growth curve without building them ourselves.",
      "Compare a bot with public systems, and check the economic calendar and the community outlook (who is long, who is short).",
    ],
    shows: ["win-rate", "profit-factor", "expectancy", "max-drawdown", "sharpe-ratio", "recovery-factor", "risk-reward"],
  },
  {
    id: "fxblue",
    name: "FX Blue",
    url: "https://www.fxblue.com",
    is: "Free live statistics publisher and trading tools for MT4/MT5.",
    useFor: [
      "Publish an account's live stats with the FX Blue Publisher EA — a second, independent view next to Myfxbook.",
      "Use their free tools: trade simulator, correlation matrix, market sentiment and the Personal Trading Toolkit.",
      "Break results down by symbol, hour and day to find where a bot really earns and where it bleeds.",
    ],
    shows: ["win-rate", "profit-factor", "expectancy", "max-drawdown", "risk-reward", "hedging"],
  },
  {
    id: "mql5",
    name: "MQL5",
    url: "https://www.mql5.com",
    is: "MetaQuotes' home for MT4/MT5: the code reference, Code Base, Market, Signals and Freelance.",
    useFor: [
      "Look up the exact MQL4/MQL5 function when an EA is written or fixed (the documentation is the source of truth).",
      "Find free EAs and indicators in the Code Base to study, and paid ones in the Market to fingerprint.",
      "Signals: watch or copy other traders' accounts; Freelance: the place EA jobs are posted.",
    ],
    shows: ["bayesian-optimization", "walk-forward", "out-of-sample", "hedging", "max-drawdown", "profit-factor"],
  },
];

export const TERMS: readonly Term[] = [
  // ── Measuring a strategy ──────────────────────────────────────────────────
  {
    id: "win-rate",
    term: "Win Rate",
    aka: ["win %", "hit rate", "strike rate", "winrate"],
    group: "measure",
    said: "Percentage of trades that are profitable.",
    means: "Closed winning trades ÷ all closed trades. On its own it says nothing — a 90% win rate with a few huge losers loses money. Always read it with Risk-to-Reward or Expectancy.",
    formula: "winning trades ÷ total trades × 100",
    good: "Depends on R:R. 40% is fine at 1:2; 70% is needed near 1:0.5.",
    related: ["risk-reward", "expectancy", "profit-factor"],
    seenOn: ["myfxbook", "fxblue"],
  },
  {
    id: "profit-factor",
    term: "Profit Factor",
    aka: ["pf"],
    group: "measure",
    said: "Gross profits divided by gross losses.",
    means: "The first number to check on any backtest or live record. Above 1 makes money, below 1 loses it. A very high PF on few trades usually means curve fitting.",
    formula: "sum of winning trades ÷ |sum of losing trades|",
    good: "1.3–2.0 is healthy for a live bot. Over 3 on a backtest: suspect overfitting.",
    related: ["expectancy", "win-rate", "recovery-factor"],
    seenOn: ["myfxbook", "fxblue", "mql5"],
  },
  {
    id: "expectancy",
    term: "Expectancy",
    aka: ["expected value", "ev", "average trade"],
    group: "measure",
    said: "Average expected profit or loss per trade.",
    means: "What one more trade is worth on average, in money or in R. If it is positive the edge is real (given enough trades); if it is negative no money management fixes it.",
    formula: "(win rate × average win) − (loss rate × average loss)",
    good: "Positive, measured over 100+ trades. Quote it in R as well as dollars.",
    related: ["win-rate", "risk-reward", "edge"],
    seenOn: ["myfxbook", "fxblue"],
  },
  {
    id: "risk-reward",
    term: "Risk-to-Reward (R:R)",
    aka: ["r:r", "rr", "risk reward", "risk to reward", "reward to risk", "1r"],
    group: "measure",
    said: "How much you risk compared with potential profit.",
    means: "Stop-loss distance vs take-profit distance on a trade (planned), or average loss vs average win across trades (actual). When you say \"1:2\", it means risk 1 to make 2.",
    formula: "distance to stop ÷ distance to target (planned) · average loss ÷ average win (actual)",
    good: "Read it with win rate: the pair decides expectancy.",
    related: ["win-rate", "expectancy"],
    seenOn: ["myfxbook", "fxblue"],
  },
  {
    id: "max-drawdown",
    term: "Maximum Drawdown",
    aka: ["max dd", "max drawdown", "mdd", "drawdown", "dd"],
    group: "measure",
    said: "Largest decline in account equity.",
    means: "The deepest fall from a peak to the lowest point after it, measured on EQUITY (open trades included), not balance. Balance drawdown hides a grid or martingale sitting in a hole — always ask for equity.",
    formula: "(peak equity − lowest equity after it) ÷ peak equity × 100",
    good: "Under 20–25% for a bot run with real money; whatever it is, size so you can live through twice that.",
    related: ["recovery-factor", "monte-carlo", "hedging"],
    seenOn: ["myfxbook", "fxblue", "mql5"],
  },
  {
    id: "sharpe-ratio",
    term: "Sharpe Ratio",
    aka: ["sharpe"],
    group: "measure",
    said: "Return relative to volatility.",
    means: "How smooth the returns are for the profit they make. It punishes up-swings as much as down-swings, so a bot with big winning days scores lower than it deserves — read Sortino next to it.",
    formula: "(average return − risk-free rate) ÷ standard deviation of returns",
    good: "Above 1 is good, above 2 is very good (annualised, on daily returns).",
    related: ["sortino-ratio", "max-drawdown"],
    seenOn: ["myfxbook"],
  },
  {
    id: "sortino-ratio",
    term: "Sortino Ratio",
    aka: ["sortino"],
    group: "measure",
    said: "Return relative to downside volatility.",
    means: "Sharpe, but only the losing swings count as risk. The fairer number for bots that make money in bursts.",
    formula: "(average return − target) ÷ standard deviation of the negative returns only",
    good: "Above 2 is good. Should be higher than the Sharpe of the same bot.",
    related: ["sharpe-ratio", "max-drawdown"],
    seenOn: [],
  },
  {
    id: "recovery-factor",
    term: "Recovery Factor",
    aka: ["recovery"],
    group: "measure",
    said: "How well profits compensate for drawdown.",
    means: "Net profit ÷ maximum drawdown in money. How many times over the bot has paid back its worst hole. MT4/MT5 strategy tester reports it.",
    formula: "net profit ÷ maximum drawdown (money)",
    good: "Above 3 over the test; higher over a longer test.",
    related: ["max-drawdown", "profit-factor"],
    seenOn: ["myfxbook"],
  },
  {
    id: "edge",
    term: "Edge",
    aka: ["statistical edge", "trading edge"],
    group: "measure",
    said: "A statistical advantage over the market.",
    means: "A repeatable reason the bot should win more than it loses after spread, commission and slippage. Proven by positive expectancy that survives out-of-sample and Monte Carlo — not by a good-looking backtest.",
    related: ["expectancy", "out-of-sample", "monte-carlo"],
    seenOn: [],
  },

  // ── Testing & optimising ──────────────────────────────────────────────────
  {
    id: "monte-carlo",
    term: "Monte Carlo Simulation",
    aka: ["monte carlo", "mc", "monte-carlo"],
    group: "test",
    said: "Tests how a strategy might perform across many randomized trade sequences.",
    means: "Take the bot's real trades and reshuffle (or resample, or skip some, or worsen spread) thousands of times. The spread of results gives the drawdown you should actually expect — usually worse than the one backtest showed.",
    good: "Plan for the 95th-percentile drawdown, not the backtest's.",
    related: ["max-drawdown", "edge", "walk-forward"],
    seenOn: [],
  },
  {
    id: "bayesian-optimization",
    term: "Bayesian Optimization",
    aka: ["bayesian optimisation", "bayes opt", "bayesian"],
    group: "test",
    said: "Searches for robust parameters.",
    means: "A smarter way to search an EA's inputs than trying every combination: it learns from each test which settings look promising and tries those next. Aim it at robust plateaus — settings whose neighbours also work — not the single best peak.",
    related: ["walk-forward", "out-of-sample"],
    seenOn: ["mql5"],
  },
  {
    id: "walk-forward",
    term: "Walk-Forward Optimization",
    aka: ["walk forward", "wfo", "walk-forward analysis", "wfa"],
    group: "test",
    said: "Testing whether optimized strategies continue working on unseen data.",
    means: "Optimise on a window (say 12 months), then trade the next window (3 months) with those settings untouched; slide forward and repeat. The stitched-together unseen windows are the honest result.",
    good: "Walk-forward efficiency (unseen profit ÷ optimised profit) above 50%.",
    related: ["out-of-sample", "bayesian-optimization", "monte-carlo"],
    seenOn: ["mql5"],
  },
  {
    id: "out-of-sample",
    term: "Out-of-Sample Testing",
    aka: ["out of sample", "oos", "forward test", "holdout"],
    group: "test",
    said: "Testing a strategy on data it wasn't developed on.",
    means: "Keep a slice of history the bot never saw while being built or tuned, and test on it once at the end. If it falls apart there, the bot was fitted to noise. MT5's tester calls this the Forward period.",
    related: ["walk-forward", "edge"],
    seenOn: ["mql5"],
  },

  // ── Reading the market ────────────────────────────────────────────────────
  {
    id: "gex",
    term: "Gamma Exposure (GEX)",
    aka: ["gex", "gamma exposure", "dealer gamma"],
    group: "market",
    said: "Options-market positioning that can influence price behavior.",
    means: "How options dealers must hedge as price moves. Positive GEX: dealers sell rallies and buy dips, so price tends to pin and range. Negative GEX: they chase moves, so price runs further. For gold, read it from GLD / COMEX options.",
    related: ["market-regime", "liquidity-sweeps"],
    seenOn: [],
  },
  {
    id: "market-regime",
    term: "Market Regime Detection",
    aka: ["regime detection", "market regime", "regime filter", "regime"],
    group: "market",
    said: "Identifying trending, ranging, volatile, or quiet markets.",
    means: "A filter the bot checks before it trades: is the market trending, ranging, wild or asleep right now? Each strategy only runs in the regimes it was built for (e.g. ADX, ATR percentile, a hidden-Markov model).",
    kinds: [
      { name: "Trending", line: "Price keeps making new highs or lows — trend and breakout ideas work." },
      { name: "Ranging", line: "Price bounces between levels — mean reversion works." },
      { name: "Volatile", line: "Big fast candles — widen stops, cut size, or stand aside." },
      { name: "Quiet", line: "Tiny candles — spread eats the edge; most bots should sleep." },
    ],
    related: ["adaptive-trading", "mean-reversion", "gex"],
    seenOn: [],
  },
  {
    id: "order-flow",
    term: "Order Flow Analysis",
    aka: ["order flow", "orderflow", "footprint", "delta"],
    group: "market",
    said: "Studying buying and selling pressure.",
    means: "Reading who is hitting the bid vs lifting the offer (delta, footprint, DOM). Spot forex has no central tape, so it means tick volume or a futures feed (GC for gold) used as a stand-in.",
    related: ["volume-profile", "liquidity-sweeps"],
    seenOn: [],
  },
  {
    id: "liquidity-sweeps",
    term: "Liquidity Sweeps",
    aka: ["liquidity sweep", "stop hunt", "stop run", "liquidity grab", "sweep"],
    group: "market",
    said: "Price moves through liquidity areas where orders and stops may sit.",
    means: "A quick push through an obvious high/low (where stops cluster), then a snap back. As a signal: wait for the sweep and the reclaim, then trade the other way.",
    related: ["order-flow", "volume-profile", "gex"],
    seenOn: [],
  },
  {
    id: "volume-profile",
    term: "Volume Profile",
    aka: ["vp", "vpoc", "poc", "value area"],
    group: "market",
    said: "Identifying prices with significant trading activity.",
    means: "Volume stacked by PRICE, not time. The point of control (POC) and the value area (VAH/VAL) are the levels price is drawn back to or rejected from.",
    related: ["order-flow", "mean-reversion", "liquidity-sweeps"],
    seenOn: [],
  },

  // ── Strategy styles ───────────────────────────────────────────────────────
  {
    id: "mean-reversion",
    term: "Mean Reversion",
    aka: ["mean-reversion", "reversion", "fade"],
    group: "style",
    said: "Trading the expectation that price returns toward its average.",
    means: "Sell when price is stretched far above an average (MA, VWAP, Bollinger band) and buy when it is far below. Works in ranging regimes; dies in strong trends, so it needs a regime filter and a hard stop.",
    related: ["market-regime", "statistical-arbitrage", "volume-profile"],
    seenOn: [],
  },
  {
    id: "statistical-arbitrage",
    term: "Statistical Arbitrage",
    aka: ["stat arb", "statarb", "pairs trading", "pairs"],
    group: "style",
    said: "Exploiting statistical pricing relationships.",
    means: "Trade two or more instruments that normally move together (XAUUSD vs XAGUSD, EURUSD vs GBPUSD) when the gap between them stretches, betting it closes. Needs the pair to be cointegrated, not merely correlated.",
    related: ["mean-reversion", "hedging"],
    seenOn: [],
  },
  {
    id: "adaptive-trading",
    term: "Adaptive Algorithmic Trading",
    aka: ["adaptive trading", "adaptive algo", "adaptive ea", "adaptive"],
    group: "style",
    said: "Systems that adjust their behavior to changing market conditions.",
    means: "A bot whose settings move with the market (stops by ATR, size by volatility, strategy switched by regime), with rules fixed in advance. Not a bot that re-optimises itself on last week's data — that is curve fitting with extra steps.",
    related: ["market-regime", "walk-forward"],
    seenOn: [],
  },

  // ── Risk & positions ──────────────────────────────────────────────────────
  {
    id: "hedging",
    term: "Hedging",
    aka: ["hedge", "hedged", "lock", "locking"],
    group: "risk",
    said: "Pretty broad in what it can do.",
    broad: true,
    means: "Opening a position that gains when another one loses, to cap the damage. It is broad, so when you ask for hedging I ask which kind below — or name the one I picked — before building.",
    kinds: [
      { name: "Direct hedge (lock)", line: "Opposite trade, same symbol, same size — a buy and a sell on XAUUSD at once. Freezes the P/L; needs a hedging-mode account, not netting." },
      { name: "Partial hedge", line: "Opposite trade at a smaller size, to slow a loss without freezing it." },
      { name: "Grid / recovery hedge", line: "Opposite orders added as price moves against the basket, closed together at a basket target — the multi-order calculator's world. Drawdown is the risk." },
      { name: "Correlated-pair hedge", line: "Offset with a related symbol (long EURUSD, short GBPUSD). Leaves spread risk between the two." },
      { name: "Portfolio hedge", line: "Several bots chosen so their losing periods don't overlap." },
      { name: "Options hedge", line: "Buy a put/call against the position. Not on most MT4 brokers." },
    ],
    related: ["max-drawdown", "statistical-arbitrage", "risk-reward"],
    seenOn: ["fxblue", "mql5"],
  },
];

// ── Lookups ─────────────────────────────────────────────────────────────────

export function termById(id: string): Term | undefined {
  return TERMS.find((t) => t.id === id);
}

export function siteById(id: string): TradingSite | undefined {
  return TRADING_SITES.find((s) => s.id === id);
}

export function termsInGroup(group: TermGroup): Term[] {
  return TERMS.filter((t) => t.group === group);
}

/** Every spelling a term answers to, lower-cased, longest first. */
export function spellings(t: Term): string[] {
  const all = [t.term, t.term.replace(/\s*\(.*?\)\s*/g, " ").trim(), ...t.aka];
  return [...new Set(all.map((s) => s.toLowerCase()))].sort((a, b) => b.length - a.length);
}

function norm(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9:%]+/g, " ").trim();
}

/** Score a term against a search: 3 name, 2 alias, 1 anywhere in the text. 0 = no match. */
export function matchScore(t: Term, query: string): number {
  const q = norm(query);
  if (!q) return 1;
  if (norm(t.term).includes(q)) return 3;
  if (t.aka.some((a) => norm(a).includes(q))) return 2;
  const body = norm([t.said, t.means, t.formula ?? "", t.good ?? "", ...(t.kinds ?? []).map((k) => `${k.name} ${k.line}`)].join(" "));
  return body.includes(q) ? 1 : 0;
}

/** The library filtered by a search and a group, best matches first, ties in list order. */
export function searchTerms(query: string, group: TermGroup | "all" = "all"): Term[] {
  return TERMS
    .map((t, i) => ({ t, i, s: group === "all" || t.group === group ? matchScore(t, query) : 0 }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map((x) => x.t);
}

/**
 * The library's words found in a sentence, in the order they appear — so a
 * request like "add hedging and a better profit factor" can be answered with
 * the definitions it relies on. Short aliases ("dd", "pf", "mc") only count as
 * whole words.
 */
export function spotTerms(text: string): Term[] {
  const hay = ` ${norm(text)} `;
  const hits: { t: Term; at: number }[] = [];
  for (const t of TERMS) {
    let best = -1;
    for (const sp of spellings(t)) {
      const at = hay.indexOf(` ${norm(sp)} `);
      if (at >= 0 && (best < 0 || at < best)) best = at;
    }
    if (best >= 0) hits.push({ t, at: best });
  }
  return hits.sort((a, b) => a.at - b.at).map((h) => h.t);
}

/** A term that needs a kind picked before anything is built. */
export function isBroad(t: Term): boolean {
  return t.broad === true && (t.kinds?.length ?? 0) > 0;
}

// ── The copy Claude reads ───────────────────────────────────────────────────

export function libraryMarkdown(): string {
  const out: string[] = [
    "# Trading Library — the words we agree on",
    "",
    "_Generated from `src/lib/trading-library/library.ts` — edit there, then run_",
    "_`LIBRARY_WRITE=1 npx vitest run src/lib/trading-library/library.test.ts`. On screen: Trading Studio › Library._",
    "",
    "When the owner uses one of these words in a request, it means what is written here. **Said** is the",
    "owner's own definition, word for word. **Means** is how Claude builds it. A word marked **Broad**",
    "has kinds to pick from: name the kind you are building, or ask, before writing code.",
    "In the text, \"you\" is the owner and \"I\" is Claude.",
    "",
    "## Websites",
    "",
  ];
  for (const s of TRADING_SITES) {
    out.push(`### ${s.name} — ${s.url}`, "", s.is, "");
    for (const u of s.useFor) out.push(`- ${u}`);
    out.push("", `Shows: ${s.shows.map((id) => termById(id)?.term ?? id).join(", ")}`, "");
  }
  for (const g of TERM_GROUPS) {
    out.push(`## ${g.label}`, "", `_${g.line}_`, "");
    for (const t of termsInGroup(g.id)) {
      out.push(`### ${t.term}`, "");
      if (t.aka.length) out.push(`Also: ${t.aka.join(", ")}`, "");
      out.push(`- **Said:** ${t.said}`, `- **Means:** ${t.means}`);
      if (t.formula) out.push(`- **Worked out:** ${t.formula}`);
      if (t.good) out.push(`- **Good reading:** ${t.good}`);
      if (t.kinds) {
        out.push(t.broad ? "- **Broad — kinds (pick one):**" : "- **Kinds:**");
        for (const k of t.kinds) out.push(`  - *${k.name}* — ${k.line}`);
      }
      if (t.related.length) out.push(`- **Goes with:** ${t.related.map((id) => termById(id)?.term ?? id).join(", ")}`);
      out.push("");
    }
  }
  return out.join("\n");
}

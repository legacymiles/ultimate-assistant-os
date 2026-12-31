import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  TERMS,
  TERM_GROUPS,
  TRADING_SITES,
  isBroad,
  libraryMarkdown,
  searchTerms,
  siteById,
  spotTerms,
  termById,
} from "./library";

const DOC = join(__dirname, "..", "..", "..", "docs", "trading-terms.md");

describe("the owner's list (2026-12-31)", () => {
  it("has the three websites he named", () => {
    expect(TRADING_SITES.map((s) => s.name)).toEqual(["Myfxbook", "FX Blue", "MQL5"]);
    for (const s of TRADING_SITES) expect(s.url).toMatch(/^https:\/\/www\./);
  });

  it("has every term he named, with his definition word for word", () => {
    const want: Record<string, string> = {
      "Bayesian Optimization": "Searches for robust parameters.",
      "Win Rate": "Percentage of trades that are profitable.",
      "Profit Factor": "Gross profits divided by gross losses.",
      Expectancy: "Average expected profit or loss per trade.",
      "Risk-to-Reward (R:R)": "How much you risk compared with potential profit.",
      "Maximum Drawdown": "Largest decline in account equity.",
      "Sharpe Ratio": "Return relative to volatility.",
      "Sortino Ratio": "Return relative to downside volatility.",
      "Recovery Factor": "How well profits compensate for drawdown.",
      Edge: "A statistical advantage over the market.",
      "Monte Carlo Simulation": "Tests how a strategy might perform across many randomized trade sequences.",
      "Gamma Exposure (GEX)": "Options-market positioning that can influence price behavior.",
      "Market Regime Detection": "Identifying trending, ranging, volatile, or quiet markets.",
      "Mean Reversion": "Trading the expectation that price returns toward its average.",
      "Statistical Arbitrage": "Exploiting statistical pricing relationships.",
      "Order Flow Analysis": "Studying buying and selling pressure.",
      "Liquidity Sweeps": "Price moves through liquidity areas where orders and stops may sit.",
      "Volume Profile": "Identifying prices with significant trading activity.",
      "Adaptive Algorithmic Trading": "Systems that adjust their behavior to changing market conditions.",
      "Walk-Forward Optimization": "Testing whether optimized strategies continue working on unseen data.",
      "Out-of-Sample Testing": "Testing a strategy on data it wasn't developed on.",
    };
    for (const [term, said] of Object.entries(want)) {
      expect(TERMS.find((t) => t.term === term)?.said, term).toBe(said);
    }
  });

  it("treats hedging as broad, with kinds to pick from", () => {
    const h = termById("hedging")!;
    expect(isBroad(h)).toBe(true);
    expect(h.kinds!.length).toBeGreaterThanOrEqual(4);
    expect(isBroad(termById("win-rate")!)).toBe(false);
  });
});

describe("the data holds together", () => {
  it("has unique ids, a known group, and links that resolve", () => {
    const ids = TERMS.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    const groups = new Set(TERM_GROUPS.map((g) => g.id));
    for (const t of TERMS) {
      expect(groups.has(t.group), t.id).toBe(true);
      for (const r of t.related) expect(termById(r), `${t.id} → ${r}`).toBeDefined();
      for (const s of t.seenOn) expect(siteById(s), `${t.id} → ${s}`).toBeDefined();
      expect(t.related).not.toContain(t.id);
    }
    for (const s of TRADING_SITES) for (const id of s.shows) expect(termById(id), `${s.id} → ${id}`).toBeDefined();
  });

  it("gives every group at least one term", () => {
    for (const g of TERM_GROUPS) expect(TERMS.some((t) => t.group === g.id), g.id).toBe(true);
  });
});

describe("searchTerms", () => {
  it("returns everything for an empty search, in list order", () => {
    expect(searchTerms("").map((t) => t.id)).toEqual(TERMS.map((t) => t.id));
  });

  it("finds by name, then alias, then the text", () => {
    expect(searchTerms("sharpe")[0].id).toBe("sharpe-ratio");
    expect(searchTerms("wfo")[0].id).toBe("walk-forward");
    expect(searchTerms("cointegrated").map((t) => t.id)).toEqual(["statistical-arbitrage"]);
  });

  it("filters by group", () => {
    const r = searchTerms("", "test");
    expect(r.length).toBeGreaterThan(0);
    expect(r.every((t) => t.group === "test")).toBe(true);
  });
});

describe("spotTerms", () => {
  it("finds the words in a request, in the order they were said", () => {
    const r = spotTerms("add hedging to the bot and show me the profit factor and max DD");
    expect(r.map((t) => t.id)).toEqual(["hedging", "profit-factor", "max-drawdown"]);
  });

  it("matches short aliases only as whole words", () => {
    expect(spotTerms("odd address").map((t) => t.id)).toEqual([]);
    expect(spotTerms("what's the PF?").map((t) => t.id)).toEqual(["profit-factor"]);
  });

  it("matches R:R the way it is typed", () => {
    expect(spotTerms("aim for 1:2 R:R").map((t) => t.id)).toContain("risk-reward");
  });
});

describe("docs/trading-terms.md", () => {
  it("is the library as written in library.ts", () => {
    const want = libraryMarkdown();
    if (process.env.LIBRARY_WRITE === "1") writeFileSync(DOC, want);
    expect(readFileSync(DOC, "utf8")).toBe(want);
  });
});

import { describe, expect, it } from "vitest";
import { PROPERTY_CATEGORIES, bestForBudget, fitsBudget, rankCategories } from "./categories";
import { belowMarketPct, flip, itemFlip, maxOffer70, monthlyPayment, rental, SELL_CHANNELS } from "./math";
import {
  EMPTY_EDITS,
  checkSource,
  cleanZip,
  editSource,
  fillSearchUrl,
  mergeSources,
  openUrl,
  removeSource,
  restoreSource,
  type Source,
} from "./sources";

describe("categories", () => {
  it("covers every category the owner named", () => {
    const ids = PROPERTY_CATEGORIES.map((c) => c.id);
    for (const id of ["tax-lien", "land-bank", "pre-foreclosure", "probate", "sheriff-sale", "tax-deed", "bank-owned", "motivated-seller", "cashflowing", "fix-and-flip"]) {
      expect(ids).toContain(id);
    }
  });

  it("ranks cheaper, safer and capital-hungry the right way round", () => {
    expect(rankCategories("cheapest")[0].id).toBe("tax-lien");
    expect(rankCategories("safest")[0].risk).toBe(1);
    expect(rankCategories("most-capital")[0].id).toBe("fix-and-flip");
    // Every ranking holds every category exactly once.
    for (const by of ["cheapest", "safest", "most-capital", "fastest", "easiest"] as const) {
      expect(new Set(rankCategories(by).map((c) => c.id)).size).toBe(PROPERTY_CATEGORIES.length);
    }
  });

  it("matches a budget to what it can start", () => {
    const lien = PROPERTY_CATEGORIES.find((c) => c.id === "tax-lien")!;
    expect(fitsBudget(lien, 50)).toBe("not-yet");
    expect(fitsBudget(lien, 1_000)).toBe("stretch");
    expect(fitsBudget(lien, 10_000)).toBe("fits");
    expect(bestForBudget(500).fits).toBe(true);
    expect(bestForBudget(0).fits).toBe(false); // nothing starts at $0 — a $1 land-bank house still needs rehab money
    expect(bestForBudget(500_000).pick.risk).toBe(1);
  });
});

describe("property math", () => {
  it("computes a standard mortgage payment", () => {
    // $200k at 6% for 30 years ≈ $1,199.10.
    expect(Math.round(monthlyPayment(200_000, 6, 30))).toBe(1199);
    expect(monthlyPayment(12_000, 0, 1)).toBe(1_000);
  });

  it("finds the cash flow on a Tranchi-style cheap rental", () => {
    // $59,272 home renting at $1,561, bought cash.
    const r = rental({ price: 59_272, rent: 1_561, downPct: 100 });
    expect(r.mortgage).toBe(0);
    expect(r.cashFlowMonth).toBeGreaterThan(1_000);
    expect(r.verdict).toBe("strong");
    expect(r.rentToPricePct).toBeGreaterThan(2);
  });

  it("never flatters a deal when tax and insurance are unknown", () => {
    const r = rental({ price: 300_000, rent: 1_800 });
    expect(r.cashFlowMonth).toBeLessThan(0);
    expect(r.verdict).toBe("loses");
  });

  it("applies the 70% rule and prices a flip", () => {
    expect(maxOffer70(200_000, 30_000)).toBe(110_000);
    const f = flip({ price: 100_000, arv: 200_000, repairs: 30_000, months: 5, holdingMonth: 1_500 });
    expect(f.maxOffer).toBe(110_000);
    expect(f.headroom).toBe(10_000);
    expect(f.profit).toBe(200_000 - (100_000 + 2_000 + 33_000 + 7_500 + 16_000));
    expect(f.verdict).toBe("strong");
  });

  it("says how far below value", () => {
    expect(belowMarketPct(2_799, 155_000)).toBe(98);
    expect(belowMarketPct(200, 100)).toBe(0);
    expect(belowMarketPct(50, 0)).toBe(0);
  });
});

describe("item flips", () => {
  it("prices the owner's tractor trailer: $5k that sells for $20k", () => {
    const r = itemFlip({ ask: 5_000, resale: 20_000, transport: 800, buyerPremiumPct: 10, days: 21 });
    expect(r.cost).toBe(5_000 + 500 + 800);
    expect(r.profit).toBe(20_000 - 6_300);
    expect(r.grade).toBe("A");
    expect(r.profitPerDay).toBeCloseTo(13_700 / 21, 1);
  });

  it("takes platform fees off the sale and solves the max bid", () => {
    const ebay = SELL_CHANNELS.find((c) => c.id === "ebay")!;
    const r = itemFlip({ ask: 100, resale: 300, channel: ebay }, 30);
    expect(r.fees).toBe(Math.round(300 * 0.136 + 0.4));
    // At the max bid the return is the target.
    const atMax = itemFlip({ ask: r.maxBid, resale: 300, channel: ebay });
    expect(atMax.roiPct).toBeGreaterThanOrEqual(29);
    expect(atMax.roiPct).toBeLessThanOrEqual(31);
  });

  it("free stuff has unlimited return but a real profit", () => {
    const r = itemFlip({ ask: 0, resale: 150 });
    expect(r.profit).toBe(150);
    expect(r.grade).toBe("A");
  });

  it("grades a loser F", () => {
    expect(itemFlip({ ask: 500, resale: 400 }).grade).toBe("F");
  });
});

describe("sources", () => {
  const seed: Source[] = [
    { id: "redfin", app: "property", name: "Redfin", url: "https://www.redfin.com", category: "motivated-seller", scope: "zip", searchUrl: "https://www.redfin.com/zipcode/{zip}", needsAccount: false, why: "price drops", origin: "seed" },
    { id: "cl-free", app: "deals", name: "Craigslist free", url: "https://www.craigslist.org", category: "free", scope: "city", searchUrl: "https://{city}.craigslist.org/search/zip?postal={zip}", needsAccount: false, why: "free stuff", origin: "seed" },
  ];

  it("fills a search link and never leaves a placeholder", () => {
    expect(fillSearchUrl("https://www.redfin.com/zipcode/{zip}", { zip: "44108" })).toBe("https://www.redfin.com/zipcode/44108");
    expect(fillSearchUrl("https://{city}.craigslist.org/search/zip?postal={zip}", { city: "Los Angeles", zip: "90001" })).toBe(
      "https://losangeles.craigslist.org/search/zip?postal=90001",
    );
    expect(fillSearchUrl("https://x.com/s?q={q}", { q: "tractor trailer" })).toBe("https://x.com/s?q=tractor%20trailer");
    expect(fillSearchUrl("https://www.redfin.com/zipcode/{zip}", {})).toBeNull();
    expect(openUrl(seed[1], { zip: "90001" })).toEqual({ href: "https://www.craigslist.org", searched: false });
  });

  it("merges the owner's edits over the seed and survives a re-seed", () => {
    let e = editSource(EMPTY_EDITS, "redfin", { rating: 5, note: "best for drops" });
    e = removeSource(e, "cl-free");
    e = { ...e, added: [{ ...seed[0], id: "own-x", name: "Mine", url: "https://mine.example.com", origin: "owner" }] };
    const live = mergeSources(seed, e);
    expect(live.map((s) => s.id)).toEqual(["redfin", "own-x"]);
    expect(live[0].rating).toBe(5);
    expect(live[1].origin).toBe("owner");
    expect(mergeSources(seed, restoreSource(e, "cl-free")).map((s) => s.id)).toContain("cl-free");
    expect(removeSource(e, "own-x").added).toHaveLength(0);
  });

  it("checks what the owner types", () => {
    expect(checkSource({ name: "", url: "nope", app: "deals" }, seed)).toHaveLength(2);
    expect(checkSource({ name: "X", url: "https://x.example.com", searchUrl: "https://x.example.com/s", app: "deals" }, seed)[0]).toMatch(/\{zip\}/);
    expect(checkSource({ name: "Redfin", url: "https://redfin.com/", app: "property" }, seed)).toContain("That site is already on the list.");
    expect(checkSource({ name: "New", url: "https://new.example.com", app: "deals" }, seed)).toEqual([]);
  });

  it("cleans a zip", () => {
    expect(cleanZip(" 44108 ")).toBe("44108");
    expect(cleanZip("44108-1234")).toBe("44108");
    expect(cleanZip("4410")).toBeNull();
  });
});

describe("the researched seed", async () => {
  const { SEED_SOURCES } = await import("./sourcesSeed");
  const { PROPERTY_CATEGORIES, DEAL_CATEGORIES } = await import("./categories");
  const { EXTRA_KINDS } = await import("./sources");
  const known = new Set([...PROPERTY_CATEGORIES.map((c) => c.id), ...DEAL_CATEGORIES.map((c) => c.id), ...Object.keys(EXTRA_KINDS)]);
  const terms = { zip: "44108", q: "tractor trailer", city: "Cleveland", state: "OH", stateName: "ohio", county: "cuyahoga" };

  it("has 100+ property and 80+ deal sources with unique ids", () => {
    expect(SEED_SOURCES.filter((s) => s.app === "property").length).toBeGreaterThanOrEqual(100);
    expect(SEED_SOURCES.filter((s) => s.app === "deals").length).toBeGreaterThanOrEqual(80);
    expect(new Set(SEED_SOURCES.map((s) => s.id)).size).toBe(SEED_SOURCES.length);
  });

  it("files every source under a kind the pages know", () => {
    expect(SEED_SOURCES.filter((s) => !known.has(s.category)).map((s) => `${s.name}: ${s.category}`)).toEqual([]);
  });

  it("fills every search link with no placeholder left over", () => {
    for (const s of SEED_SOURCES) {
      expect(s.url).toMatch(/^https?:\/\//);
      if (!s.searchUrl) continue;
      const href = fillSearchUrl(s.searchUrl, terms);
      expect(href, s.name).not.toBeNull();
      expect(href, s.name).not.toMatch(/[{}]/);
      expect(() => new URL(href!)).not.toThrow();
    }
  });
});

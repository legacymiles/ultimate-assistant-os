import { describe, expect, it } from "vitest";
import { itemFlip } from "./math";
import { compactUsd, isoProfitPath, sortLots, spreadMultiple, spreadX, spreadY, GRADE_BANDS } from "./spread";
import { fromClearance, fromSurplus, fromSweep, lotFlip, mergeLots, resaleOf, sweepTerms, whenText } from "./spreadLots";
import type { Source } from "./sources";

describe("spread field geometry", () => {
  it("puts $10 at the left edge and $100k at the right, logarithmically", () => {
    expect(spreadX(10)).toBe(0);
    expect(spreadX(100_000)).toBe(100);
    expect(spreadX(1_000)).toBeCloseTo(50);
    expect(spreadX(1)).toBe(0);
    expect(spreadX(5_000_000)).toBe(100);
  });
  it("puts 1× on the floor and 6× at the top", () => {
    expect(spreadY(1)).toBe(100);
    expect(spreadY(6)).toBeCloseTo(0);
    expect(spreadY(0.4)).toBe(100);
    expect(spreadY(50)).toBeCloseTo(0);
  });
  it("grade A starts exactly where itemFlip says A (local sale, no fees)", () => {
    const a = itemFlip({ ask: 5_000, resale: 10_000 });
    expect(a.grade).toBe("A");
    expect(spreadMultiple(a.cost, 10_000)).toBe(2);
    expect(GRADE_BANDS[0].to).toBe(2);
    expect(itemFlip({ ask: 5_000, resale: 9_990 }).grade).toBe("B");
  });
  it("a free thing sits at the top; no resale has no multiple", () => {
    expect(spreadMultiple(0, 180)).toBe(6);
    expect(spreadMultiple(100, 0)).toBe(0);
  });
  it("draws a same-profit curve inside the box", () => {
    const d = isoProfitPath(2_000);
    expect(d.startsWith("M")).toBe(true);
    for (const n of d.match(/-?\d+(\.\d+)?/g)!.map(Number)) {
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThanOrEqual(1000);
    }
  });
  it("writes compact dollars", () => {
    expect(compactUsd(250)).toBe("$250");
    expect(compactUsd(1_250)).toBe("$1.3k");
    expect(compactUsd(15_000)).toBe("$15k");
    expect(compactUsd(-40)).toBe("-$40");
    expect(compactUsd(2_500_000)).toBe("$2.5M");
  });
});

describe("sortLots", () => {
  const rows = [
    { id: "a", price: 500, ends: "2027-01-09", profit: null, profitPerDay: null },
    { id: "b", price: 100, ends: "2026-12-30", profit: 900, profitPerDay: 30 },
    { id: "c", price: null, ends: null, profit: 2_000, profitPerDay: 66 },
  ];
  it("ranks known numbers first and keeps unknown ones in feed order", () => {
    expect(sortLots(rows, "ppd").map((r) => r.id)).toEqual(["c", "b", "a"]);
    expect(sortLots(rows, "profit").map((r) => r.id)).toEqual(["c", "b", "a"]);
    expect(sortLots(rows, "bid").map((r) => r.id)).toEqual(["b", "a", "c"]);
    expect(sortLots(rows, "ends").map((r) => r.id)).toEqual(["b", "a", "c"]);
  });
  it("does not change the list it was given", () => {
    const copy = [...rows];
    sortLots(rows, "bid");
    expect(rows).toEqual(copy);
  });
});

describe("lots from the feeds", () => {
  const SAMPLE = {
    id: "gsa-1-1-QSC-I-27-080-042",
    title: "NIKON CAMERA",
    bid: 125,
    bidders: 3,
    city: "DAYTON",
    state: "OH",
    zip: "45428",
    ends: "2026-12-28",
    agency: "VA",
    url: "https://www.gsaauctions.gov/auctions/preview/386597",
    image: null,
  };
  const lot = fromSurplus(SAMPLE);
  it("reads a GSA lot as government surplus with its real bid", () => {
    expect(lot.category).toBe("gov-surplus");
    expect(lot.title).toBe("Nikon Camera");
    expect(lot.where).toBe("Dayton, OH");
    expect(lot.price).toBe(125);
    expect(lot.endsLabel).toBe("ends");
    expect(fromSurplus({ ...SAMPLE, bid: 0 }).price).toBeNull();
  });
  it("reads the price out of a clearance title, or leaves it unknown", () => {
    expect(fromClearance({ title: "DREO heater $35 + Free S&H", url: "https://slickdeals.net/f/1?x=1", source: "Slickdeals", publishedAt: "" }).price).toBe(35);
    expect(fromClearance({ title: "Big sale today", url: "https://dealnews.com/a", source: "DealNews", publishedAt: "" }).price).toBeNull();
  });
  it("files a sweep row under its source's kind; free stuff costs nothing", () => {
    const sources = [{ id: "d-free", category: "free" } as Source];
    const r = fromSweep({ title: "Oak dresser", url: "https://x.org/1", snippet: "", host: "x.org", sourceId: "d-free", sourceName: "X", price: null, dates: [] }, "marketplace", sources);
    expect(r.category).toBe("free");
    expect(r.price).toBe(0);
    const u = fromSweep({ title: "Mower", url: "https://y.org/1", snippet: "", host: "y.org", sourceId: null, sourceName: "y.org", price: null, dates: [] }, "equipment", sources);
    expect(u.category).toBe("equipment");
    expect(u.price).toBeNull();
  });
  it("merges feeds without doubles", () => {
    expect(mergeLots([lot], [lot, { ...lot, key: "other" }]).length).toBe(2);
  });
  it("has flip numbers only when both a price and a resale are known", () => {
    expect(lotFlip({ price: 125 }, null)).toBeNull();
    expect(lotFlip({ price: null }, 250)).toBeNull();
    expect(lotFlip({ price: 125 }, 250)?.grade).toBe("A");
  });
  it("a typed sold price beats the AI estimate", () => {
    const resale = { low: 100, high: 500, typical: 250, why: "", checks: [], reader: "ai" as const };
    expect(resaleOf({ resale, typed: 400 })).toBe(400);
    expect(resaleOf({ resale, typed: null })).toBe(250);
    expect(resaleOf(undefined)).toBeNull();
  });
  it("writes when a lot ends or was posted", () => {
    const now = new Date("2026-12-27T15:00:00");
    expect(whenText({ ends: "2026-12-28", endsLabel: "ends" }, now)).toBe("Dec 28");
    expect(whenText({ ends: "2026-12-27", endsLabel: "ends" }, now)).toBe("Today");
    expect(whenText({ ends: "2026-12-27T12:00:00", endsLabel: "posted" }, now)).toBe("3 h ago");
    expect(whenText({ ends: null, endsLabel: "date" }, now)).toBe("—");
  });
  it("searches the kind's own words, made local with the city", () => {
    expect(sweepTerms("", "free", "Cleveland")).toBe("free Cleveland");
    expect(sweepTerms("tractor", "gov-surplus", "Cleveland")).toBe("tractor");
    expect(sweepTerms("", "marketplace", null)).toBeNull();
    expect(sweepTerms("cleveland mower", "marketplace", "Cleveland")).toBe("cleveland mower");
  });
});

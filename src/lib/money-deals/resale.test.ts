import { describe, expect, it } from "vitest";
import { normalizeResale, soldChecks } from "./resale";

describe("resale estimate", () => {
  it("reads a full answer and keeps typical inside the range", () => {
    const r = normalizeResale({ low: "$15,000", high: 24000, typical: 30000, why: "Year and tyres." }, "2016 Utility dry van trailer")!;
    expect(r).toMatchObject({ low: 15000, high: 24000, typical: 24000, reader: "ai" });
    expect(r.checks.map((c) => c.name)).toContain("TruckPaper");
  });
  it("fills a missing range around typical, and swaps a reversed one", () => {
    expect(normalizeResale({ typical: 1000 }, "couch")).toMatchObject({ low: 800, high: 1200 });
    expect(normalizeResale({ low: 900, high: 500, typical: 700 }, "couch")).toMatchObject({ low: 500, high: 900 });
  });
  it("refuses an answer with no price instead of inventing one", () => {
    expect(normalizeResale({ typical: 0 }, "stuff")).toBeNull();
    expect(normalizeResale(null, "stuff")).toBeNull();
  });
  it("always offers eBay sold listings, and equipment sites only for equipment", () => {
    expect(soldChecks("mini fridge").map((c) => c.name)).toEqual(["eBay sold listings", "Facebook Marketplace"]);
    expect(soldChecks("John Deere skid steer").map((c) => c.name)).toContain("MachineryTrader");
  });
});

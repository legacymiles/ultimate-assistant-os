import { describe, expect, it } from "vitest";
import { EMPTY_BOARD, addDates, addDeal, dealKey, markSeen, moveDeal, normalizeBoard, recordCheck, saveSearch, totals, upcoming, updateDeal, type Deal } from "./board";
import { calendarQueries, findDates, firstPrice, saleKindOf, sweepQueries, toSweepRows } from "./sweep";
import type { Source } from "./sources";

const deal = (over: Partial<Deal> = {}): Deal => ({
  id: Math.random().toString(36), kind: "property", title: "3 bd on Ashbury", category: "motivated-seller", url: "https://www.redfin.com/OH/Cleveland/1-Ashbury-Ave/home/1?utm=x",
  address: "1 Ashbury Ave", zip: "44108", price: 5216, value: 59272, valueSource: "County", rent: 1561, beds: 3, baths: 1, sqft: 1080,
  sourceName: "Redfin", image: null, stage: "watch", paid: null, soldFor: null, note: "", addedAt: "2026-12-27T00:00:00Z", movedAt: "2026-12-27T00:00:00Z", ...over,
});

describe("board", () => {
  it("never doubles a deal and keeps newest first", () => {
    let b = addDeal(EMPTY_BOARD, deal({ id: "a" })).board;
    b = addDeal(b, deal({ id: "b", url: "https://x.example.com/2", title: "Other" })).board;
    const again = addDeal(b, deal({ id: "c", url: "https://www.redfin.com/OH/Cleveland/1-Ashbury-Ave/home/1/" }));
    expect(again.existed).toBe(true);
    expect(again.board.deals.map((d) => d.id)).toEqual(["a", "b"]);
    expect(dealKey({ url: null, address: "1  Ashbury Ave", zip: "44108", title: "" })).toBe("1 ashbury ave|44108");
  });

  it("totals real profit only from what really sold", () => {
    let b = addDeal(EMPTY_BOARD, deal({ id: "a" })).board;
    b = addDeal(b, deal({ id: "t", kind: "thing", url: "https://gsa/1", price: 5000, value: 20000, category: "equipment" })).board;
    b = moveDeal(updateDeal(b, "t", { paid: 6300, soldFor: 19500 }), "t", "sold");
    const t = totals(b);
    expect(t.realProfit).toBe(13200);
    expect(t.soldCount).toBe(1);
    expect(t.watching).toBe(1);
    expect(t.paperSpread).toBe(59272 - 5216);
  });

  it("saved searches flag only what is new after the first look", () => {
    const { board } = saveSearch(EMPTY_BOARD, { app: "deals", label: "Trailers in OH", zip: "44108", q: "trailer", category: "equipment" });
    expect(saveSearch(board, { app: "deals", label: "dupe", zip: "44108", q: " Trailer ", category: "equipment" }).existed).toBe(true);
    let s = recordCheck(board.searches[0], ["a", "b"]);
    expect(s.newCount).toBe(0);
    s = recordCheck(s, ["a", "b", "c"]);
    expect(s.newCount).toBe(1);
    const cleared = markSeen({ ...board, searches: [s] }, s.id);
    expect(cleared.searches[0].newCount).toBe(0);
  });

  it("keeps sale dates unique and soonest first", () => {
    const d = (date: string, title: string) => ({ id: title + date, date, kind: "tax-deed", title, county: "Cuyahoga", state: "OH", url: null, note: "", origin: "found" as const });
    let b = addDates(EMPTY_BOARD, [d("2027-03-01", "B"), d("2027-01-10", "A")]);
    b = addDates(b, [d("2027-01-10", "a")]);
    expect(b.dates.map((x) => x.title)).toEqual(["A", "B"]);
    expect(upcoming(b, "2027-02-01").map((x) => x.title)).toEqual(["B"]);
  });

  it("survives junk from storage", () => {
    expect(normalizeBoard(null)).toEqual(EMPTY_BOARD);
    expect(normalizeBoard({ deals: [{ nope: 1 }], cash: -4 }).deals).toEqual([]);
  });
});

describe("sweep", () => {
  const sources: Source[] = [
    { id: "gd", app: "deals", name: "GovDeals", url: "https://www.govdeals.com", category: "gov-surplus", scope: "national", needsAccount: false, why: "", origin: "seed" },
    { id: "rf", app: "property", name: "RealForeclose", url: "https://www.realforeclose.com", category: "sheriff-sale", scope: "county", needsAccount: false, why: "", origin: "seed" },
    { id: "off", app: "deals", name: "Paused", url: "https://paused.example.com", category: "free", scope: "city", needsAccount: false, why: "", origin: "seed", paused: true },
  ];

  it("groups hosts into site: queries and skips paused sources", () => {
    const qs = sweepQueries(sources, "tractor trailer", 1);
    expect(qs).toHaveLength(2);
    expect(qs[0].q).toBe("tractor trailer (site:govdeals.com)");
  });

  it("reads prices and future dates from snippets", () => {
    expect(firstPrice("Current bid $5,000 ends soon")).toBe(5000);
    expect(firstPrice("only $18.5k")).toBe(18500);
    expect(firstPrice("$1,299.99 shipped")).toBe(1300);
    expect(firstPrice("no price")).toBeNull();
    expect(findDates("Sale on January 14, 2027 and 2/3/2027; old 1/1/2020", new Date("2026-12-27"))).toEqual(["2027-01-14", "2027-02-03"]);
  });

  it("ties results back to their source, subdomains included, without duplicates", () => {
    const rows = toSweepRows(
      [
        { title: "2014 Utility trailer", url: "https://www.govdeals.com/asset/1?x=1", description: "Current bid $5,000" },
        { title: "dupe", url: "https://www.govdeals.com/asset/1", description: "" },
        { title: "Cuyahoga sheriff sale", url: "https://cuyahoga.sheriffsaleauction.realforeclose.com/index", description: "Sale date 01/09/2027" },
      ],
      sources,
      new Date("2026-12-27"),
    );
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ sourceId: "gd", price: 5000 });
    expect(rows[1]).toMatchObject({ sourceId: "rf", dates: ["2027-01-09"] });
  });

  it("names the kind of sale and builds the calendar searches", () => {
    expect(saleKindOf("Cuyahoga County Sheriff Sale")).toBe("sheriff-sale");
    expect(saleKindOf("Tax Lien Certificate Sale")).toBe("tax-lien");
    expect(saleKindOf("Forfeited Land Sale")).toBe("tax-deed");
    expect(calendarQueries("Cuyahoga", "OH", 2027)[0]).toBe("Cuyahoga County OH tax deed sale 2027 dates");
  });
});

describe("analyze", async () => {
  const { guessListing, normalizeListing } = await import("./analyze");
  it("reads a pasted house listing by pattern without inventing numbers", () => {
    const l = guessListing("Investor special! 3 bd 1 ba 1,080 sqft at 1234 Ashbury Ave, Cleveland OH 44108. Asking $5,216. Zestimate: $59,272. Sold as-is, cash only.");
    expect(l).toMatchObject({ kind: "property", price: 5216, value: 59272, beds: 3, baths: 1, sqft: 1080, zip: "44108", category: "fix-and-flip", reader: "pattern" });
    expect(l.rent).toBeNull();
    expect(l.flags.length).toBe(2);
  });
  it("reads a thing and flags a wire-transfer scam", () => {
    const l = guessListing("2012 Utility reefer trailer, $5,000, pay by wire only");
    expect(l).toMatchObject({ kind: "thing", category: "equipment", price: 5000, year: 2012 });
    expect(l.flags[0]).toMatch(/scam/);
  });
  it("keeps only what the AI understood", () => {
    expect(normalizeListing({ title: "", price: 1 })).toBeNull();
    const l = normalizeListing({ title: "HUD home", kind: "property", category: "made-up", price: "$71,900", zip: "4411", flags: ["as-is", 3] })!;
    expect(l).toMatchObject({ price: 71900, zip: null, category: "motivated-seller", flags: ["as-is"] });
  });
});

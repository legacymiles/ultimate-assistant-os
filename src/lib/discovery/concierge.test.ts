import { describe, expect, it } from "vitest";

import { conciergeSystem, factsBlock, starters, type ConciergeFacts } from "./concierge";
import type { Shelf, ShelfItem } from "./server/shelves";
import type { Collection } from "./types";

function item(over: Partial<ShelfItem> = {}): ShelfItem {
  return {
    kind: "place",
    id: "p1",
    title: "The Kitchen",
    category: "restaurant",
    city: "Columbus",
    priceTier: "mid",
    distanceMi: 2.4,
    adultOnly: false,
    reasons: [],
    saveCount: 3,
    likeCount: 1,
    commentCount: 0,
    contributor: "Added by someone local",
    source: { kind: "community", url: "", label: "Added by a member" },
    score: 0.6,
    ...over,
  };
}

function shelf(items: ShelfItem[], over: Partial<Shelf> = {}): Shelf {
  return { id: "picked", title: "Picked for you", blurb: "Matched to what you save.", items, ...over };
}

function collection(over: Partial<Collection> = {}): Collection {
  return {
    id: "c1",
    userId: "u1",
    name: "Date Nights",
    description: "",
    autoKey: "date-nights",
    isPublic: false,
    itemCount: 4,
    followCount: 0,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...over,
  };
}

const base: ConciergeFacts = {
  where: "Columbus, Ohio",
  scopeLabel: "Within 25 miles",
  shelves: [shelf([item()])],
  collections: [collection()],
};

describe("factsBlock", () => {
  it("carries whether each listing has been checked, and who said so", () => {
    // The whole provenance system is worth nothing if the agent is handed a
    // flat list and left to present everything as equally certain.
    //
    // "Who said so" was added after a live answer: asked for free things with
    // a toddler, the model called six rows "unchecked reports from other
    // users" when all six shipped with the app. Right that they are
    // unverified, wrong about whose word it is.
    const unchecked = factsBlock(base);
    expect(unchecked).toContain("unchecked, added by someone local");

    const seeded = factsBlock({
      ...base,
      shelves: [shelf([item({ source: { kind: "seed", url: "", label: "Shipped" } })])],
    });
    expect(seeded).toContain("unchecked, shipped with the app");
    expect(seeded).not.toContain("added by someone local");

    const checked = factsBlock({
      ...base,
      shelves: [shelf([item({ source: { kind: "official", url: "", label: "City of Columbus", verifiedAt: new Date().toISOString() } })])],
    });
    expect(checked).toContain("checked, from the venue or council's own page");
    expect(checked).not.toContain("unchecked");
  });

  it("marks adult-only rows so the model can keep them out of family answers", () => {
    const block = factsBlock({
      ...base,
      shelves: [shelf([item({ title: "The Back Room", category: "nightlife", adultOnly: true })])],
    });
    expect(block).toContain("18+");
  });

  it("says plainly when nothing is loaded, rather than leaving an empty section", () => {
    // An empty listings section reads to a model as "no constraint", which is
    // exactly when one starts inventing restaurants.
    const block = factsBlock({ ...base, shelves: [shelf([])] });
    expect(block).toContain("LISTINGS: none loaded");
  });

  it("caps each shelf so a busy city does not fill the prompt", () => {
    const many = Array.from({ length: 40 }, (_, i) => item({ id: `p${i}`, title: `Place ${i}` }));
    const block = factsBlock({ ...base, shelves: [shelf(many)] }, 12);
    expect(block).toContain("Place 11");
    expect(block).not.toContain("Place 12");
  });

  it("names the collections that have something in them, and admits when none do", () => {
    expect(factsBlock(base)).toContain("Date Nights (4)");
    expect(factsBlock({ ...base, collections: [collection({ itemCount: 0 })] })).toContain("all empty so far");
  });

  it("says the location is missing instead of pretending to one", () => {
    const block = factsBlock({ ...base, where: "" });
    expect(block).toContain("not given");
  });
});

describe("conciergeSystem", () => {
  it("leads with the rule that stops it inventing places", () => {
    const sys = conciergeSystem(base, new Date("2026-12-17T12:00:00Z"));
    const first = sys.slice(sys.indexOf("1."), sys.indexOf("2."));
    expect(first).toContain("Only name places");
    expect(first).toContain("Never invent");
  });

  it("tells the model today's date, because every time answer depends on it", () => {
    expect(conciergeSystem(base, new Date("2026-12-17T12:00:00Z"))).toContain("Dec 17 2026");
  });

  it("forbids adult listings in answers about children", () => {
    expect(conciergeSystem(base)).toMatch(/Never recommend anything marked 18\+/);
  });

  it("tells it plainly that it cannot save or book, so it does not promise to", () => {
    expect(conciergeSystem(base)).toContain("cannot save, book or buy");
  });
});

describe("starters", () => {
  it("offers a birthday question only once a birthday is known", () => {
    expect(starters(base).some((s) => s.includes("birthday"))).toBe(false);
    expect(starters({ ...base, birthday: { month: 4, day: 2 } }).some((s) => s.includes("birthday"))).toBe(true);
  });

  it("offers a kids question when they keep a kids or family shelf", () => {
    const withKids = starters({ ...base, collections: [collection({ autoKey: "kids", name: "Kids" })] });
    expect(withKids.some((s) => s.includes("kids"))).toBe(true);
  });
});

import { existsSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";
import { categoryCounts, creators, filterStyles, heat, shelves, showCounts, sortStyles } from "./explore";
import { seedById, seedStyleprints, isSeedId } from "./seed";
import { filledFacets, specIsUsable } from "./spec";
import { FACET_IDS } from "./types";
import type { Styleprint } from "./types";

const NOW = Date.parse("2026-12-15T12:00:00Z");

function style(over: Partial<Styleprint> = {}): Styleprint {
  return {
    id: "sp_1",
    ownerId: "u1",
    creator: "ana",
    name: "A style",
    description: "",
    category: "Photography",
    spec: { facets: Object.fromEntries(FACET_IDS.map((f) => [f, ""])) as Styleprint["spec"]["facets"], positive: [], negative: [] },
    version: 1,
    history: [],
    visibility: "public",
    origin: "analyzed",
    parents: [],
    previews: [],
    examples: [],
    uses: 0,
    favorites: 0,
    createdAt: new Date(NOW - 86_400_000).toISOString(),
    updatedAt: new Date(NOW - 86_400_000).toISOString(),
    ...over,
  };
}

describe("trending", () => {
  it("prefers a young style with real use over an old one with more total uses", () => {
    const old = style({ id: "sp_old", uses: 500, createdAt: new Date(NOW - 500 * 86_400_000).toISOString() });
    const young = style({ id: "sp_young", uses: 40, createdAt: new Date(NOW - 2 * 86_400_000).toISOString() });
    expect(heat(young, NOW)).toBeGreaterThan(heat(old, NOW));
    expect(sortStyles([old, young], "trending", NOW)[0].id).toBe("sp_young");
  });

  it("still puts the most-used first under the Most used sort", () => {
    const old = style({ id: "sp_old", uses: 500, createdAt: new Date(NOW - 500 * 86_400_000).toISOString() });
    const young = style({ id: "sp_young", uses: 40, createdAt: new Date(NOW - 2 * 86_400_000).toISOString() });
    expect(sortStyles([young, old], "popular", NOW)[0].id).toBe("sp_old");
  });

  it("counts a favourite for less than a use", () => {
    const used = style({ id: "a", uses: 10 });
    const saved = style({ id: "b", favorites: 10 });
    expect(heat(used, NOW)).toBeGreaterThan(heat(saved, NOW));
  });

  it("never divides by zero on a style published this second", () => {
    expect(Number.isFinite(heat(style({ uses: 3, createdAt: new Date(NOW).toISOString() }), NOW))).toBe(true);
  });
});

describe("filtering", () => {
  const list = [
    style({ id: "a", name: "Direct Flash Night", category: "Photography" }),
    style({ id: "b", name: "Cold Luxury", category: "Fashion", origin: "mixed" }),
    style({ id: "c", name: "Window Light Film", category: "Portrait" }),
  ];

  it("matches on every word, in any order", () => {
    expect(filterStyles(list, { q: "night flash" }, NOW).map((s) => s.id)).toEqual(["a"]);
  });

  it("finds a style by what its spec says, not only by its name", () => {
    const withSpec = style({ id: "d", name: "Nameless", spec: { ...list[0].spec, facets: { ...list[0].spec.facets, lighting: "hard on-camera flash" } } });
    expect(filterStyles([...list, withSpec], { q: "on-camera" }, NOW).map((s) => s.id)).toEqual(["d"]);
  });

  it("narrows by category and by origin", () => {
    expect(filterStyles(list, { category: "Fashion" }, NOW).map((s) => s.id)).toEqual(["b"]);
    expect(filterStyles(list, { origin: "mixed" }, NOW).map((s) => s.id)).toEqual(["b"]);
  });

  it("returns everything for an empty search", () => {
    expect(filterStyles(list, { q: "   " }, NOW)).toHaveLength(3);
  });
});

describe("shelves", () => {
  it("leaves out a shelf with nothing on it rather than showing an empty row", () => {
    const ids = shelves([style({ id: "a" })], NOW).map((s) => s.id);
    expect(ids).not.toContain("featured");
    expect(ids).not.toContain("staff");
    expect(ids).toContain("trending");
  });

  it("never shows the same style on two shelves", () => {
    const list = [
      style({ id: "a", featured: true, staffPick: true, uses: 900 }),
      style({ id: "b", uses: 400 }),
      style({ id: "c", staffPick: true, uses: 50 }),
      style({ id: "d" }),
    ];
    const all = shelves(list, NOW).flatMap((s) => s.styles.map((x) => x.id));
    expect(all).toHaveLength(new Set(all).size);
    // and the one that is both featured and a staff pick is on Featured, which
    // comes first and claims it.
    expect(shelves(list, NOW).find((s) => s.id === "featured")?.styles.map((x) => x.id)).toEqual(["a"]);
    expect(shelves(list, NOW).find((s) => s.id === "staff")?.styles.map((x) => x.id)).toEqual(["c"]);
  });

  it("drops a shelf that the shelves above it emptied", () => {
    const list = [style({ id: "a", featured: true }), style({ id: "b" })];
    const ids = shelves(list, NOW).map((s) => s.id);
    expect(ids).toContain("featured");
    expect(ids).not.toContain("recent");
  });
});

describe("creators", () => {
  it("groups by account and sorts by who arrived most recently", () => {
    const list = [
      style({ id: "a", ownerId: "u1", creator: "ana", createdAt: new Date(NOW - 9 * 86_400_000).toISOString() }),
      style({ id: "b", ownerId: "u2", creator: "bo", createdAt: new Date(NOW - 1 * 86_400_000).toISOString() }),
      style({ id: "c", ownerId: "u1", creator: "ana", createdAt: new Date(NOW - 8 * 86_400_000).toISOString() }),
    ];
    const out = creators(list);
    expect(out.map((c) => c.handle)).toEqual(["bo", "ana"]);
    expect(out.find((c) => c.id === "u1")?.styles).toBe(2);
  });

  it("skips the starter set, which has no account behind it", () => {
    expect(creators([style({ id: "x", ownerId: null })])).toHaveLength(0);
  });
});

describe("the starter set", () => {
  const seeds = seedStyleprints();

  it("ships 227 published styles (40 looks + 75 productions + 112 shared with DTF Studio), each one distinct", () => {
    expect(seeds).toHaveLength(227);
    expect(seeds.every((s) => s.visibility === "public")).toBe(true);
    expect(new Set(seeds.map((s) => s.id)).size).toBe(227);
    expect(new Set(seeds.map((s) => s.name)).size).toBe(227);
  });

  it("gives every one of them a usable spec", () => {
    for (const s of seeds) {
      expect(specIsUsable(s.spec), s.name).toBe(true);
      expect(filledFacets(s.spec).length, s.name).toBeGreaterThanOrEqual(9);
    }
  });

  it("claims no picture it cannot show", () => {
    // Every example a seed carries is a file this repo ships, drawn on the
    // owner's own card by the model it names. The old version of this test
    // asserted seeds had NO pictures; the honesty rule it was protecting is
    // the same one, so it now checks the stronger thing: a seed may claim a
    // picture only when the picture is really there.
    const root = path.resolve(import.meta.dirname, "../../..", "..", "public");
    for (const s of seeds) {
      expect(s.previews, s.name).toHaveLength(0);
      expect(typeof s.look, s.name).toBe("string");
      for (const ex of s.examples) {
        expect(ex.src, s.name).toMatch(/^\/styleprint\/[a-z0-9-]+\.webp$/);
        expect(ex.model, `${s.name} ${ex.src}`).toBeTruthy();
        expect(ex.subject, `${s.name} ${ex.src}`).not.toBe("");
        expect(existsSync(path.join(root, ex.src)), `${s.name}: ${ex.src} is claimed but not in public/`).toBe(true);
      }
    }
  });

  it("keeps a swatch recipe for the styles whose pictures are not drawn yet", () => {
    // A style with no example falls back to its swatch, and the card says so.
    // That is the honest empty state, not a placeholder photograph.
    for (const s of seeds.filter((x) => x.examples.length === 0)) {
      expect(s.look, s.name).toBeTruthy();
    }
  });

  it("carries the anti-copy rule like any other style", () => {
    for (const s of seeds) expect(s.spec.negative.some((n) => /reproduce|copy/i.test(n)), s.name).toBe(true);
  });

  it("describes no subject in any facet", () => {
    // The scrub runs over seeds too — they go through cleanSpec on build, so a
    // seed that named a person or a place would arrive here already stripped.
    for (const s of seeds) {
      for (const [facet, text] of Object.entries(s.spec.facets)) {
        expect(text, `${s.name} / ${facet}`).not.toMatch(/\bwearing\b|\bholding\b/i);
      }
    }
  });

  it("covers every category the app offers a filter for", () => {
    const counts = categoryCounts(seeds);
    for (const c of ["Photography", "Portrait", "Fashion", "Music", "Film", "Experimental"]) {
      expect(counts[c], c).toBeGreaterThan(0);
    }
  });

  it("is addressable by id and recognisable as a seed", () => {
    expect(isSeedId(seeds[0].id)).toBe(true);
    expect(isSeedId("sp_abc123")).toBe(false);
    expect(seedById(seeds[0].id)?.name).toBe(seeds[0].name);
    expect(seedById("sp-seed-nope")).toBeNull();
  });

  it("fills both the Featured and Staff picks shelves on a fresh install", () => {
    const ids = shelves(seeds, NOW).map((s) => s.id);
    expect(ids).toContain("featured");
    expect(ids).toContain("staff");
  });
});

// ---------------------------------------------------------------------------
// Show: mine / favorites / everything, and the two date orders.
// The owner, 27 Dec 2026: "add a filter to the explore page users can search by
// date added, mine, favorites, name by aphabetical order, popularity etc."
// ---------------------------------------------------------------------------
describe("the Show filter", () => {
  const mine = style({ id: "a", ownerId: "me", name: "Anvil", createdAt: "2026-01-01T00:00:00.000Z", uses: 5 });
  const theirs = style({ id: "b", ownerId: "you", name: "Zebra", createdAt: "2026-06-01T00:00:00.000Z", uses: 50 });
  const seeded = style({ id: "c", ownerId: null, name: "Middle", createdAt: "2026-03-01T00:00:00.000Z", uses: 1 });
  const all = [mine, theirs, seeded];

  it("shows everything by default", () => {
    expect(filterStyles(all).map((s) => s.id).sort()).toEqual(["a", "b", "c"]);
  });

  it("'mine' keeps only the viewer's own", () => {
    expect(filterStyles(all, { show: "mine", viewerId: "me" }).map((s) => s.id)).toEqual(["a"]);
  });

  it("'mine' is empty when signed out, never everyone's", () => {
    expect(filterStyles(all, { show: "mine", viewerId: null })).toEqual([]);
    // A seeded style has ownerId null too: null must not match null here.
    expect(filterStyles(all, { show: "mine" })).toEqual([]);
  });

  it("'favorites' keeps only the ids the viewer saved", () => {
    expect(filterStyles(all, { show: "favorites", favorites: ["b", "c"] }).map((s) => s.id).sort()).toEqual(["b", "c"]);
    expect(filterStyles(all, { show: "favorites", favorites: [] })).toEqual([]);
  });

  it("stacks with the search box and the category pills", () => {
    expect(filterStyles(all, { show: "favorites", favorites: ["a", "b"], q: "zebra" }).map((s) => s.id)).toEqual(["b"]);
  });

  it("counts what each option would leave", () => {
    expect(showCounts(all, "me", ["b"])).toEqual({ all: 3, mine: 1, favorites: 1 });
    expect(showCounts(all, null, [])).toEqual({ all: 3, mine: 0, favorites: 0 });
  });

  it("sorts by date added, both ways, and by name", () => {
    expect(filterStyles(all, { sort: "newest" }).map((s) => s.id)).toEqual(["b", "c", "a"]);
    expect(filterStyles(all, { sort: "oldest" }).map((s) => s.id)).toEqual(["a", "c", "b"]);
    expect(filterStyles(all, { sort: "name" }).map((s) => s.name)).toEqual(["Anvil", "Middle", "Zebra"]);
    expect(filterStyles(all, { sort: "popular" }).map((s) => s.id)).toEqual(["b", "a", "c"]);
  });
});

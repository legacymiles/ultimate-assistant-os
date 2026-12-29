import { describe, expect, it } from "vitest";
import { SEED_SOURCES } from "./sourcesSeed";
import type { Source } from "./sources";
import {
  ALL_SOURCES,
  KIND_ORDER,
  isDefaultFilter,
  otherState,
  sourceState,
  kindLabel,
  kindRuns,
  kindsFor,
  matchSource,
  opensLine,
  sortSources,
  sourceTotals,
  templateParts,
} from "./sourcelist";

const src = (over: Partial<Source> = {}): Source => ({
  id: "x",
  app: "deals",
  name: "Test",
  url: "https://example.com",
  category: "free",
  scope: "national",
  searchUrl: null,
  needsAccount: false,
  why: "free things",
  origin: "seed",
  ...over,
});
const place = {
  zip: "44105",
  city: "Cleveland",
  state: "OH",
  stateName: "Ohio",
  county: "Cuyahoga",
};

describe("sourcelist", () => {
  it("knows the order and name of every kind in the seed", () => {
    for (const s of SEED_SOURCES) {
      expect(KIND_ORDER[s.app], `${s.id} ${s.category}`).toContain(s.category);
      expect(kindLabel(s.category)).not.toBe(s.category);
    }
    expect(kindsFor("deals")).toContain("sold-price");
    expect(kindsFor("property")[0]).toBe("tax-lien");
  });

  it("counts the true totals from the list", () => {
    const t = sourceTotals(SEED_SOURCES, place);
    expect(t.total).toBe(SEED_SOURCES.length);
    expect(t.property + t.deals).toBe(t.total);
    expect(t.searchedNow).toBeLessThanOrEqual(t.byPlace);
    const withQ = sourceTotals(SEED_SOURCES, { ...place, q: "trailer" });
    expect(withQ.searchedNow).toBeGreaterThanOrEqual(t.searchedNow);
  });

  it("sorts Property before Deals, by kind, and the runs add up", () => {
    const sorted = sortSources(SEED_SOURCES);
    const firstDeal = sorted.findIndex((s) => s.app === "deals");
    expect(sorted.slice(firstDeal).every((s) => s.app === "deals")).toBe(true);
    const runs = kindRuns(sorted);
    expect(runs.reduce((n, r) => n + r.count, 0)).toBe(sorted.length);
    expect(new Set(runs.map((r) => `${r.app}:${r.kind}`)).size).toBe(
      runs.length,
    );
    const own = sortSources([
      src({ id: "a" }),
      src({ id: "b", origin: "owner" }),
    ]);
    expect(own[0].id).toBe("b");
  });

  it("filters on every control", () => {
    const s = src({
      searchUrl: "https://example.com/?q={q}",
      needsAccount: true,
      paused: true,
      origin: "owner",
      note: "pallets near me",
    });
    expect(matchSource(s, ALL_SOURCES)).toBe(true);
    expect(matchSource(s, { ...ALL_SOURCES, app: "property" })).toBe(false);
    expect(matchSource(s, { ...ALL_SOURCES, account: "none" })).toBe(false);
    expect(matchSource(s, { ...ALL_SOURCES, status: "active" })).toBe(false);
    expect(matchSource(s, { ...ALL_SOURCES, origin: "seed" })).toBe(false);
    expect(matchSource(src(), { ...ALL_SOURCES, onlySearch: true })).toBe(
      false,
    );
    expect(matchSource(s, { ...ALL_SOURCES, find: "pallets" })).toBe(true);
    expect(matchSource(s, { ...ALL_SOURCES, find: "free things" })).toBe(true);
    expect(matchSource(s, { ...ALL_SOURCES, find: "boats" })).toBe(false);
    expect(isDefaultFilter(ALL_SOURCES)).toBe(true);
    expect(isDefaultFilter({ ...ALL_SOURCES, find: "  " })).toBe(true);
    expect(isDefaultFilter({ ...ALL_SOURCES, kind: "free" })).toBe(false);
  });

  it("shows each placeholder with the value it gets", () => {
    const parts = templateParts(
      "https://{city}.craigslist.org/search/zip?postal={zip}&query={q}",
      place,
    );
    expect(parts).toEqual([
      { text: "https://" },
      { key: "city", value: "cleveland" },
      { text: ".craigslist.org/search/zip?postal=" },
      { key: "zip", value: "44105" },
      { text: "&query=" },
      { key: "q", value: null },
    ]);
  });

  it("never searches a one-state site for a place in another state", () => {
    expect(
      sourceState({
        name: "RealAuction RealTaxLien - Arizona",
        reach: "by county",
      }),
    ).toBe("Arizona");
    expect(
      sourceState({ name: "WV tax sales", reach: "by state (West Virginia)" }),
    ).toBe("West Virginia");
    expect(sourceState({ name: "Zillow", reach: "national" })).toBeNull();
    expect(
      otherState(
        { name: "X", reach: "by state (Ohio), keyword + county" },
        "Ohio",
      ),
    ).toBeNull();
    const az = src({
      name: "RealTaxLien - Arizona",
      searchUrl: "https://{county}.arizonataxsale.com",
      url: "https://www.realauction.com",
    });
    expect(opensLine(az, place)).toMatchObject({
      searched: false,
      href: "https://www.realauction.com",
      hint: "Arizona only · home page",
    });
    expect(
      opensLine(az, {
        ...place,
        stateName: "Arizona",
        state: "AZ",
        county: "Maricopa",
      }),
    ).toMatchObject({
      searched: true,
      href: "https://maricopa.arizonataxsale.com",
    });
    expect(matchSource(az, { ...ALL_SOURCES, myState: true }, "Ohio")).toBe(
      false,
    );
    expect(matchSource(az, { ...ALL_SOURCES, myState: true }, undefined)).toBe(
      true,
    );
    expect(sourceTotals([az], place).otherState).toBe(1);
  });

  it("says when a link opens searched and when it opens the home page", () => {
    expect(
      opensLine(src({ searchUrl: "https://e.com/s?zip={zip}" }), place),
    ).toMatchObject({
      searched: true,
      href: "https://e.com/s?zip=44105",
      hint: "Opens searched",
      label: "e.com · 44105",
    });
    expect(
      opensLine(src({ searchUrl: "https://e.com/s?q={q}" }), place),
    ).toMatchObject({
      searched: false,
      href: "https://example.com",
      needs: true,
      hint: "Type a word to search it",
    });
    expect(opensLine(src(), place)).toMatchObject({
      searched: false,
      hint: "Home page",
      label: "example.com",
    });
  });
});

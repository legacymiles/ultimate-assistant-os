import { describe, expect, it } from "vitest";
import { matchesFilter, scoreWebsite, searchWebsites, shortlistFor, sortWebsites } from "./rank";
import type { Website } from "./types";

function site(partial: Partial<Website> & { key: string; title: string }): Website {
  return {
    url: `https://${partial.key}`,
    domain: partial.key.split("/")[0],
    description: "",
    tags: [],
    sources: [],
    saved: true,
    firstSeen: "2026-01-01T00:00:00.000Z",
    lastSeen: "2026-01-01T00:00:00.000Z",
    category: "Uncategorised",
    subcategory: "",
    allTags: [],
    products: [],
    topics: [],
    purpose: "",
    summary: "",
    searchTerms: [],
    favorite: false,
    visits: 0,
    index: null,
    status: "ok",
    ...partial,
  } as Website;
}

const printer = site({
  key: "acme-print.com",
  title: "Acme Print",
  category: "Printing & production",
  subcategory: "Poster printing",
  allTags: ["posters", "wholesale printing", "bulk orders"],
  products: ["posters", "banners"],
  purpose: "order printed posters in bulk",
  summary: "A trade printer taking bulk poster orders with cheap delivery.",
  searchTerms: ["cheap posters", "bulk poster printing"],
});
const frames = site({
  key: "bulkframes.com",
  title: "Bulk Frames",
  category: "Suppliers & wholesale",
  allTags: ["picture frames", "wholesale"],
  products: ["picture frames", "poster frames"],
  summary: "Wholesale picture frames and poster frames by the pallet.",
});
const news = site({ key: "bbc.co.uk", title: "BBC", category: "News & reading", allTags: ["news"] });
const all = [printer, frames, news];

describe("scoreWebsite", () => {
  it("scores the right site highest for a half-remembered description", () => {
    expect(scoreWebsite("wholesale picture frames", frames)).toBeGreaterThan(
      scoreWebsite("wholesale picture frames", printer),
    );
    expect(scoreWebsite("bulk poster printing", printer)).toBeGreaterThan(
      scoreWebsite("bulk poster printing", frames),
    );
  });

  it("is zero for a question the site has nothing to do with", () => {
    expect(scoreWebsite("picture frames", news)).toBe(0);
  });

  it("is zero for an empty question rather than ranking at random", () => {
    expect(scoreWebsite("   ", printer)).toBe(0);
  });
});

describe("searchWebsites", () => {
  it("shows nothing when nothing matches, instead of the whole library", () => {
    expect(searchWebsites(all, { query: "zzzz nothing here" })).toEqual([]);
  });

  it("returns everything with no query, favourites first", () => {
    const fav = { ...news, favorite: true };
    expect(searchWebsites([printer, frames, fav], {}).map((s) => s.key)[0]).toBe("bbc.co.uk");
  });

  it("stacks filters so each one narrows", () => {
    expect(searchWebsites(all, { category: "Printing & production" }).map((s) => s.key)).toEqual(["acme-print.com"]);
    expect(searchWebsites(all, { tags: ["wholesale"] }).map((s) => s.key)).toEqual(["bulkframes.com"]);
    expect(searchWebsites(all, { tags: ["wholesale", "picture frames"] })).toHaveLength(1);
    expect(searchWebsites(all, { tags: ["wholesale", "news"] })).toHaveLength(0);
    expect(searchWebsites(all, { domain: "bbc.co.uk" })).toHaveLength(1);
  });

  it("filters by the place a site was saved in", () => {
    const filed = site({
      key: "x.com/a",
      title: "X",
      sources: [{ kind: "list", id: "l1", label: "Shopping" }],
    });
    expect(matchesFilter(filed, { place: "Shopping" })).toBe(true);
    expect(matchesFilter(filed, { place: "Suppliers" })).toBe(false);
  });

  it("can show only the links that are dead, so they can be fixed or dropped", () => {
    const gone = { ...news, status: "dead" as const };
    expect(searchWebsites([printer, frames, gone], { deadOnly: true }).map((s) => s.key)).toEqual(["bbc.co.uk"]);
    // A site that merely refused the indexer is NOT dead — it still opens.
    const guarded = { ...printer, status: "unreachable" as const };
    expect(searchWebsites([guarded, gone], { deadOnly: true })).toHaveLength(1);
    expect(searchWebsites([guarded, gone], {})).toHaveLength(2);
  });

  it("keeps favourites and visited as their own views", () => {
    const visited = { ...printer, visits: 3 };
    expect(searchWebsites([visited, frames], { visitedOnly: true })).toHaveLength(1);
    expect(searchWebsites([visited, frames], { favoritesOnly: true })).toHaveLength(0);
  });
});

describe("sortWebsites", () => {
  it("sorts alphabetically, by date and by how often a site is opened", () => {
    const a = { ...printer, lastSeen: "2026-01-01T00:00:00.000Z", visits: 1 };
    const b = { ...frames, lastSeen: "2026-09-01T00:00:00.000Z", visits: 9 };
    expect(sortWebsites([b, a], "alpha").map((s) => s.title)).toEqual(["Acme Print", "Bulk Frames"]);
    expect(sortWebsites([a, b], "added").map((s) => s.key)).toEqual(["bulkframes.com", "acme-print.com"]);
    expect(sortWebsites([a, b], "visited").map((s) => s.key)).toEqual(["bulkframes.com", "acme-print.com"]);
  });
});

describe("shortlistFor", () => {
  it("hands the model the sites that could answer, not the library", () => {
    const list = shortlistFor(all, "where did I find wholesale picture frames", 5);
    expect(list[0].key).toBe("bulkframes.com");
    expect(list.length).toBeLessThanOrEqual(5);
  });

  it("finds a site by its category alone, with no word in common", () => {
    const list = shortlistFor(all, "printing", 5);
    expect(list.map((s) => s.key)).toContain("acme-print.com");
  });

  it("never hands over an empty prompt: with no match it offers the obvious ones", () => {
    const list = shortlistFor(all, "qwertyuiop", 5);
    expect(list.length).toBeGreaterThan(0);
  });

  it("is empty only when the library is", () => {
    expect(shortlistFor([], "anything")).toEqual([]);
  });
  it("hides a site that is only mentioned until it is asked for", () => {
    const mentioned = site({ key: "framesdirect.com", title: "Framesdirect", saved: false });
    expect(searchWebsites([printer, mentioned], {}).map((s) => s.key)).toEqual(["acme-print.com"]);
    expect(searchWebsites([printer, mentioned], { showMentioned: true })).toHaveLength(2);
    expect(matchesFilter(mentioned, {})).toBe(false);
    expect(matchesFilter(mentioned, { showMentioned: true })).toBe(true);
  });
});

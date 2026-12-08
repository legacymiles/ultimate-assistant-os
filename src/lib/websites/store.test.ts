import { describe, expect, it } from "vitest";
import { mergeWebsitesData, prune } from "./store";
import { emptyWebsitesData, type WebsiteEnrichment, type WebsitesData } from "./types";

function enrichment(key: string, indexedAt: string, category = "Uncategorised"): WebsiteEnrichment {
  return {
    key,
    status: "ok",
    category,
    subcategory: "",
    tags: [],
    products: [],
    topics: [],
    purpose: "",
    summary: "",
    searchTerms: [],
    engine: "ai",
    indexedAt,
  };
}

describe("mergeWebsitesData", () => {
  it("keeps the newer index of a site that both devices read", () => {
    const local: WebsitesData = { ...emptyWebsitesData(), enrichment: { a: enrichment("a", "2026-05-01", "Newer") } };
    const remote: WebsitesData = { ...emptyWebsitesData(), enrichment: { a: enrichment("a", "2026-01-01", "Older") } };
    expect(mergeWebsitesData(local, remote).enrichment.a.category).toBe("Newer");
    expect(mergeWebsitesData(remote, local).enrichment.a.category).toBe("Newer");
  });

  it("unions sites indexed on different devices rather than picking a side", () => {
    const merged = mergeWebsitesData(
      { ...emptyWebsitesData(), enrichment: { a: enrichment("a", "2026-01-01") } },
      { ...emptyWebsitesData(), enrichment: { b: enrichment("b", "2026-01-01") } },
    );
    expect(Object.keys(merged.enrichment).sort()).toEqual(["a", "b"]);
  });

  it("merges two devices' edits field by field, so neither undoes the other", () => {
    const merged = mergeWebsitesData(
      { ...emptyWebsitesData(), overrides: { a: { title: "Phone name", visits: 2 } } },
      { ...emptyWebsitesData(), overrides: { a: { favorite: true, visits: 5 } } },
    );
    expect(merged.overrides.a).toMatchObject({ title: "Phone name", favorite: true, visits: 5 });
  });

  it("takes the higher visit count, because both devices were counting", () => {
    const merged = mergeWebsitesData(
      { ...emptyWebsitesData(), overrides: { a: { visits: 9 } } },
      { ...emptyWebsitesData(), overrides: { a: { visits: 3 } } },
    );
    expect(merged.overrides.a.visits).toBe(9);
  });

  it("survives junk, a half-written blob and nothing at all", () => {
    expect(mergeWebsitesData(null, undefined)).toEqual(emptyWebsitesData());
    expect(mergeWebsitesData("nonsense", { enrichment: "also nonsense" })).toEqual(emptyWebsitesData());
  });

  it("de-duplicates the owner's own categories", () => {
    const merged = mergeWebsitesData(
      { ...emptyWebsitesData(), customCategories: ["Karting", "Karting"] },
      { ...emptyWebsitesData(), customCategories: ["Karting", "Props"] },
    );
    expect(merged.customCategories.sort()).toEqual(["Karting", "Props"]);
  });
});

describe("prune", () => {
  it("leaves a cache under the ceiling alone", () => {
    const data: WebsitesData = { ...emptyWebsitesData(), enrichment: { a: enrichment("a", "2026-01-01") } };
    expect(prune(data, new Set())).toBe(data);
  });

  it("never drops an override, only cached AI work", () => {
    const enrich: Record<string, WebsiteEnrichment> = {};
    for (let i = 0; i < 2100; i += 1) enrich[`k${i}`] = enrichment(`k${i}`, `2026-01-01T00:00:${String(i % 60).padStart(2, "0")}.000Z`);
    const data: WebsitesData = { enrichment: enrich, overrides: { k0: { favorite: true } }, customCategories: [] };
    const pruned = prune(data, new Set(["k2099"]));
    expect(Object.keys(pruned.enrichment).length).toBeLessThanOrEqual(2000);
    expect(pruned.enrichment.k2099).toBeDefined();
    expect(pruned.overrides.k0).toEqual({ favorite: true });
  });
});

import { describe, expect, it } from "vitest";
import { categoryTree, domainCounts, mergeAll, mergeWebsite, placeCounts, tagCounts } from "./merge";
import { emptyWebsitesData, type WebsiteEnrichment, type WebsiteRecord, type WebsitesData } from "./types";

const record: WebsiteRecord = {
  key: "acme-print.com",
  url: "https://acme-print.com",
  domain: "acme-print.com",
  title: "Acme Print",
  titleIsGuess: false,
  saved: true,
  description: "the one that did the posters",
  tags: ["supplier"],
  sources: [{ kind: "folder-website", id: "i1", label: "Suppliers › Printing" }],
  firstSeen: "2026-02-01T00:00:00.000Z",
  lastSeen: "2026-02-01T00:00:00.000Z",
};

const ai: WebsiteEnrichment = {
  key: "acme-print.com",
  status: "ok",
  category: "Printing & production",
  subcategory: "Poster printing",
  tags: ["posters", "bulk orders"],
  products: ["posters", "banners"],
  topics: ["large format printing"],
  purpose: "order printed posters in bulk",
  summary: "A trade printer taking bulk poster orders.",
  searchTerms: ["cheap posters"],
  engine: "ai",
  indexedAt: "2026-03-01T00:00:00.000Z",
};

describe("mergeWebsite", () => {
  it("shows the AI's work when the owner has not touched it", () => {
    const site = mergeWebsite(record, ai, emptyWebsitesData());
    expect(site.category).toBe("Printing & production");
    expect(site.summary).toBe(ai.summary);
    expect(site.status).toBe("ok");
    // The folder's own word for it survives alongside the generated tags.
    expect(site.allTags).toEqual(["supplier", "posters", "bulk orders"]);
  });

  it("says pending, not empty, before it has been indexed", () => {
    const site = mergeWebsite(record, undefined, emptyWebsitesData());
    expect(site.status).toBe("pending");
    expect(site.category).toBe("Uncategorised");
    expect(site.description).toBe("the one that did the posters");
  });

  it("lets the owner's edit outrank the AI, and a re-index never undoes it", () => {
    const data: WebsitesData = {
      ...emptyWebsitesData(),
      overrides: {
        "acme-print.com": { title: "Posters guy", category: "Suppliers & wholesale", tags: ["my-printer"], favorite: true },
      },
    };
    const site = mergeWebsite(record, ai, data);
    expect(site.title).toBe("Posters guy");
    expect(site.category).toBe("Suppliers & wholesale");
    expect(site.allTags).toEqual(["my-printer"]);
    expect(site.favorite).toBe(true);
    // Re-indexing replaces the enrichment; the override is read after it.
    const reindexed = mergeWebsite(record, { ...ai, category: "News & reading", tags: ["news"] }, data);
    expect(reindexed.category).toBe("Suppliers & wholesale");
    expect(reindexed.allTags).toEqual(["my-printer"]);
  });

  it("lets the page's own title replace a name guessed from the domain", () => {
    const guessed: WebsiteRecord = { ...record, title: "Pictureframes", titleIsGuess: true };
    const site = mergeWebsite(guessed, { ...ai, pageTitle: "PictureFrames.com | Custom Picture Frames & Framing" }, emptyWebsitesData());
    expect(site.title).toBe("PictureFrames.com");
  });

  it("never lets a page title replace a name a record actually gave the site", () => {
    const site = mergeWebsite(record, { ...ai, pageTitle: "Acme Printing Ltd | Trade Print" }, emptyWebsitesData());
    expect(site.title).toBe("Acme Print");
  });

  it("keeps the guess when the page title is a slogan rather than a name", () => {
    const guessed: WebsiteRecord = { ...record, title: "Pictureframes", titleIsGuess: true };
    const long = "The web's largest selection of ready made and custom picture frames shipped free";
    expect(mergeWebsite(guessed, { ...ai, pageTitle: long }, emptyWebsitesData()).title).toBe("Pictureframes");
  });

  it("drops a hidden site from every view without deleting anything", () => {
    const data: WebsitesData = { ...emptyWebsitesData(), overrides: { "acme-print.com": { hidden: true } } };
    expect(mergeAll([record], data)).toEqual([]);
  });
});

describe("the browsing facets", () => {
  const second: WebsiteRecord = { ...record, key: "bulkframes.com", url: "https://bulkframes.com", domain: "bulkframes.com", title: "Bulk Frames", tags: [], sources: [{ kind: "list", id: "l1", label: "Shopping" }] };
  const sites = mergeAll([record, second], {
    ...emptyWebsitesData(),
    enrichment: { "acme-print.com": ai, "bulkframes.com": { ...ai, key: "bulkframes.com", subcategory: "Frames", tags: ["frames"] } },
  });

  it("counts categories and their sub-categories", () => {
    const tree = categoryTree(sites);
    expect(tree[0]).toMatchObject({ name: "Printing & production", count: 2 });
    expect(tree[0].subs.map((s) => s.name).sort()).toEqual(["Frames", "Poster printing"]);
  });

  it("keeps a category the owner invented even while it is empty", () => {
    expect(categoryTree(sites, ["My go-tos"]).some((c) => c.name === "My go-tos")).toBe(true);
  });

  it("counts tags, domains and the places sites came from", () => {
    expect(tagCounts(sites).map((t) => t.name)).toContain("posters");
    expect(domainCounts(sites).map((d) => d.name).sort()).toEqual(["acme-print.com", "bulkframes.com"]);
    expect(placeCounts(sites).map((p) => p.name).sort()).toEqual(["Shopping", "Suppliers › Printing"]);
  });
});

import { describe, expect, it } from "vitest";
import { enrichmentPrompt, heuristicEnrichment, indexText, parseEnrichment, statusNote, targetOf } from "./enrich";
import type { WebsiteRecord } from "./types";

const record: WebsiteRecord = {
  key: "acme-print.com",
  url: "https://acme-print.com",
  domain: "acme-print.com",
  title: "Acme Print",
  titleIsGuess: false,
  saved: true,
  description: "the one that did the posters",
  tags: ["supplier"],
  sources: [{ kind: "folder-website", id: "i1", label: "Suppliers › Printing", title: "Acme Print" }],
  firstSeen: "",
  lastSeen: "",
};
const target = targetOf(record);

describe("targetOf", () => {
  it("hands the model what Jarvis already knows, including where it was saved", () => {
    expect(target.context).toContain("the one that did the posters");
    expect(target.context).toContain("Suppliers › Printing");
    expect(target.context).toContain("supplier");
  });
});

describe("enrichmentPrompt", () => {
  it("says the page could not be read, rather than letting the model guess", () => {
    expect(enrichmentPrompt(target, "")).toContain("could not be fetched");
  });

  it("includes the page text when there is some", () => {
    expect(enrichmentPrompt(target, "Bulk poster printing from 50 units")).toContain("Bulk poster printing");
  });
});

describe("parseEnrichment", () => {
  it("reads the model's answer even wrapped in prose and a code fence", () => {
    const raw = 'Sure! ```json\n{"category":"Printing & production","subcategory":"Posters","tags":["posters","bulk"],"products":["posters"],"topics":["printing"],"purpose":"order posters","summary":"A trade printer.","searchTerms":["cheap posters"]}\n``` Hope that helps.';
    const e = parseEnrichment(raw, target);
    expect(e).not.toBeNull();
    expect(e!.category).toBe("Printing & production");
    expect(e!.tags).toEqual(["posters", "bulk"]);
    expect(e!.engine).toBe("ai");
    expect(e!.status).toBe("ok");
  });

  it("accepts a comma string where a list belongs, because models send both", () => {
    const e = parseEnrichment('{"category":"Shopping & retail","tags":"frames, mouldings","products":"frames"}', target);
    expect(e!.tags).toEqual(["frames", "mouldings"]);
    expect(e!.products).toEqual(["frames"]);
  });

  it("matches a category case-insensitively and keeps an off-list one as typed", () => {
    expect(parseEnrichment('{"category":"printing & PRODUCTION"}', target)!.category).toBe("Printing & production");
    // One missing space used to create a SECOND category holding one site.
    expect(parseEnrichment('{"category":"AI &automation"}', target)!.category).toBe("AI & automation");
    expect(parseEnrichment('{"category":"  Video  and  film "}', target)!.category).toBe("Video and film");
    expect(parseEnrichment('{"category":"video & film"}', target)!.category).toBe("Video & film");
    expect(parseEnrichment('{"category":"Kart racing"}', target)!.category).toBe("Kart racing");
    expect(parseEnrichment("{}", target)!.category).toBe("Uncategorised");
  });

  it("returns null on something that is not an answer, so the caller can fall back", () => {
    expect(parseEnrichment("I cannot browse the web.", target)).toBeNull();
    expect(parseEnrichment('{"category": broken', target)).toBeNull();
  });

  it("says a dead link is dead, and a guarded one merely unread", () => {
    expect(statusNote("dead")).toContain("dead");
    expect(statusNote("unreachable")).not.toContain("dead");
    expect(parseEnrichment('{"category":"Shopping & retail"}', target, "dead")!.status).toBe("dead");
  });

  it("carries the failure through instead of pretending the page was read", () => {
    const e = parseEnrichment('{"category":"Uncategorised"}', target, "unreachable");
    expect(e!.status).toBe("unreachable");
    expect(statusNote("unreachable")).toContain("would not load");
  });
});

describe("heuristicEnrichment", () => {
  it("files a known kind of site from its address and admits it is a guess", () => {
    const e = heuristicEnrichment(targetOf({ ...record, url: "https://www.alibaba.com/x", key: "alibaba.com/x" }));
    expect(e.category).toBe("Suppliers & wholesale");
    expect(e.engine).toBe("heuristic");
    expect(statusNote(e.status)).toContain("guess");
  });

  it("falls back to Uncategorised rather than inventing one", () => {
    expect(heuristicEnrichment(targetOf({ ...record, url: "https://zzqq-unknown.com", key: "zzqq-unknown.com" })).category).toBe("Uncategorised");
  });
});

describe("indexText", () => {
  it("is everything a search could match, in one block", () => {
    const text = indexText(record, {
      key: record.key,
      status: "ok",
      category: "Printing & production",
      subcategory: "Posters",
      tags: ["bulk"],
      products: ["posters"],
      topics: ["printing"],
      purpose: "order posters in bulk",
      summary: "A trade printer.",
      searchTerms: ["cheap posters"],
      engine: "ai",
      indexedAt: "",
    });
    for (const needle of ["Acme Print", "acme-print.com", "order posters in bulk", "Sells: posters", "cheap posters", "Suppliers › Printing"]) {
      expect(text).toContain(needle);
    }
  });
  it("drops a sub-category that is really a sentence", () => {
    const sentence = parseEnrichment(
      JSON.stringify({ category: "Printing & production", subcategory: "Unknown — page could not be fetched" }),
      target,
      "dead",
    );
    expect(sentence?.subcategory).toBe("");

    const label = parseEnrichment(
      JSON.stringify({ category: "Printing & production", subcategory: "Poster printing" }),
      target,
    );
    expect(label?.subcategory).toBe("Poster printing");

    const empty = parseEnrichment(JSON.stringify({ category: "Shopping & retail", subcategory: "Unknown" }), target);
    expect(empty?.subcategory).toBe("");
  });
});

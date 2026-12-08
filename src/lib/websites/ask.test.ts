import { describe, expect, it } from "vitest";

import { askPrompt, askSystem, borrowPrompt, candidateOf, parseAnswer, sitesMentionedIn } from "./ask";
import type { Website } from "./types";

function site(over: Partial<Website> = {}): Website {
  return {
    key: "frameshop.com",
    url: "https://frameshop.com/wholesale",
    domain: "frameshop.com",
    title: "Frame Shop Wholesale",
    titleIsGuess: false,
    description: "Bulk picture frames",
    tags: [],
    sources: [{ kind: "note", label: "Frame sourcing notes", id: "n1", at: "2026-01-01T00:00:00.000Z" }],
    saved: true,
    firstSeen: "2026-01-01T00:00:00.000Z",
    lastSeen: "2026-01-01T00:00:00.000Z",
    category: "Suppliers",
    subcategory: "",
    allTags: ["frames", "wholesale"],
    products: ["picture frames"],
    topics: [],
    purpose: "buying frames in bulk",
    summary: "A wholesaler of picture frames.",
    searchTerms: [],
    favorite: false,
    visits: 0,
    index: null,
    status: "pending",
    ...over,
  } as Website;
}

describe("the lane reaches the model", () => {
  it("carries the purpose note, so the chat never refuses what it can do", () => {
    const s = askSystem();
    expect(s).toContain("Website library");
    expect(s.toLowerCase()).toContain("off-lane here, not forbidden");
    expect(s).toContain("Never tell the owner something is not what this chat is for");
  });

  it("still says the one thing the answer has to be", () => {
    expect(askSystem()).toContain('{"answer": string, "matches": [{"key": string, "why": string}]}');
  });
});

describe("the shelf the question is asked about", () => {
  it("names each site by key, so an answer can point at one", () => {
    const p = askPrompt("where did I get frames", [candidateOf(site())]);
    expect(p).toContain("Question: where did I get frames");
    expect(p).toContain("key: frameshop.com");
    expect(p).toContain("sells: picture frames");
    expect(p).toContain("saved in: Frame sourcing notes");
  });

  it("does not send the whole library", () => {
    const many = Array.from({ length: 40 }, (_, i) => candidateOf(site({ key: `k${i}`, domain: `d${i}.com` })));
    const p = askPrompt("x", many);
    expect(p).toContain("key: k19");
    expect(p).not.toContain("key: k20");
  });

  it("asks the borrowed agent to go and look, and gives it the shelf", () => {
    const p = borrowPrompt("do they still ship to Ohio", [candidateOf(site())]);
    expect(p).toContain("do they still ship to Ohio");
    expect(p).toContain("key: frameshop.com");
    expect(p).toContain("go and");
    // The agent cannot see the library, so the context is not optional.
    expect(p).toContain("saved sites that matched on words");
  });
});

describe("reading the answer", () => {
  const known = ["frameshop.com"];

  it("takes the plain JSON object", () => {
    const r = parseAnswer('{"answer":"Frame Shop.","matches":[{"key":"frameshop.com","why":"sells frames"}]}', known);
    expect(r?.answer).toBe("Frame Shop.");
    expect(r?.matches).toEqual([{ key: "frameshop.com", why: "sells frames" }]);
  });

  it("digs the object out of prose, because not every rung honours a schema", () => {
    const r = parseAnswer('Sure! Here you go:\n{"answer":"Frame Shop.","matches":[]}\nHope that helps.', known);
    expect(r?.answer).toBe("Frame Shop.");
  });

  it("drops a key the model invented rather than drawing a dead card", () => {
    const r = parseAnswer(
      '{"answer":"a","matches":[{"key":"frameshop.com","why":"x"},{"key":"made-up.com","why":"y"}]}',
      known,
    );
    expect(r?.matches.map((m) => m.key)).toEqual(["frameshop.com"]);
  });

  it("is null when there is nothing to show, so the caller can fall back", () => {
    expect(parseAnswer("I could not answer that.", known)).toBeNull();
    expect(parseAnswer('{"answer":"","matches":[]}', known)).toBeNull();
    expect(parseAnswer('{"answer": broken', known)).toBeNull();
  });
});

describe("which sites a borrowed agent's prose is about", () => {
  const frames = site();
  const etsy = site({ key: "etsy.com", domain: "etsy.com", title: "Etsy" });
  const sites = [frames, etsy];

  it("finds a site by its domain", () => {
    expect(sitesMentionedIn("Try frameshop.com — they still ship.", sites).map((s) => s.key)).toEqual([
      "frameshop.com",
    ]);
  });

  it("finds a site by its name when the domain is not written out", () => {
    expect(sitesMentionedIn("Frame Shop Wholesale is the one.", sites).map((s) => s.key)).toEqual(["frameshop.com"]);
  });

  it("does not match a name inside a longer word", () => {
    expect(sitesMentionedIn("I checked Etsybest instead.", sites)).toEqual([]);
    expect(sitesMentionedIn("I checked Etsy instead.", sites).map((s) => s.key)).toEqual(["etsy.com"]);
  });

  it("never lists the same site twice when both the domain and the name appear", () => {
    const got = sitesMentionedIn("Frame Shop Wholesale (frameshop.com) has them.", sites);
    expect(got.map((s) => s.key)).toEqual(["frameshop.com"]);
  });

  it("ignores a guessed title, which is only the domain read back", () => {
    const guessed = site({ key: "shop.io", domain: "shop.io", title: "Shop", titleIsGuess: true });
    expect(sitesMentionedIn("go to the shop", [guessed])).toEqual([]);
  });

  it("puts domain matches before name matches, so the surest card is first", () => {
    const got = sitesMentionedIn("Etsy, or etsy is not it — frameshop.com is.", sites);
    expect(got[0].key).toBe("frameshop.com");
  });
});

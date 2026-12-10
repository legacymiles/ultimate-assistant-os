import { describe, expect, it } from "vitest";

import {
  addReferences,
  cleanWhere,
  extOf,
  foldBrief,
  hasBrief,
  kindOfMime,
  MAX_REFERENCES,
  newReference,
  projectIdea,
  removeReference,
} from "./brief";

const AT = "2026-12-09T10:00:00.000Z";

describe("foldBrief — the original prompt survives", () => {
  it("keeps the first prompt as the original", () => {
    const first = foldBrief(undefined, { prompt: "A booking site for a bakery", source: "jarvis" }, AT);
    expect(first.prompt).toBe("A booking site for a bakery");
    expect(first.firstAt).toBe(AT);

    const later = foldBrief(first, { prompt: "Actually make the hero dark" }, "2026-12-10T10:00:00.000Z");
    expect(later.prompt.startsWith("A booking site for a bakery")).toBe(true);
    expect(later.prompt).toContain("Actually make the hero dark");
    expect(later.firstAt).toBe(AT);
  });

  it("does not append the same prompt twice", () => {
    const a = foldBrief(undefined, { prompt: "A booking site" }, AT);
    const b = foldBrief(a, { prompt: "A booking site" }, AT);
    expect(b.prompt).toBe("A booking site");
  });

  it("lets the overview be improved but never blanked", () => {
    const a = foldBrief(undefined, { prompt: "p", overview: "Takes bookings" }, AT);
    const b = foldBrief(a, { overview: "Takes bookings and sells gift cards" }, AT);
    expect(b.overview).toBe("Takes bookings and sells gift cards");
    const c = foldBrief(b, { prompt: "" }, AT);
    expect(c.overview).toBe("Takes bookings and sells gift cards");
  });

  it("merges where field by field, so one door never wipes another's", () => {
    const a = foldBrief(undefined, { where: { repo: "legacymiles/rosa-bakery" } }, AT);
    const b = foldBrief(a, { where: { previewUrl: "https://preview.example.com" } }, AT);
    expect(b.where).toEqual({ repo: "legacymiles/rosa-bakery", previewUrl: "https://preview.example.com" });
  });

  it("keeps the signal that filed it, and remembers who wrote it", () => {
    const a = foldBrief(undefined, { prompt: "p", signal: "for my client", source: "claude-code" }, AT);
    expect(a.signal).toBe("for my client");
    expect(a.source).toBe("claude-code");
  });

  it("knows when nothing was written", () => {
    expect(hasBrief(undefined)).toBe(false);
    expect(hasBrief(foldBrief(undefined, {}, AT))).toBe(false);
    expect(hasBrief(foldBrief(undefined, { prompt: "x" }, AT))).toBe(true);
  });
});

describe("cleanWhere", () => {
  it("reduces a GitHub URL to owner/name", () => {
    expect(cleanWhere({ repo: "https://github.com/legacymiles/rosa-bakery.git" }).repo).toBe("legacymiles/rosa-bakery");
    expect(cleanWhere({ repo: "legacymiles/rosa-bakery" }).repo).toBe("legacymiles/rosa-bakery");
  });

  it("refuses an address that is not one", () => {
    expect(cleanWhere({ previewUrl: "javascript:alert(1)" }).previewUrl).toBeUndefined();
    expect(cleanWhere({ liveUrl: "https://rosa.example.com" }).liveUrl).toBe("https://rosa.example.com");
    expect(cleanWhere({ previewUrl: "/apps/cook-connect" }).previewUrl).toBe("/apps/cook-connect");
  });
});

describe("references", () => {
  const ref = (name: string, bytes: number, kind: "image" | "video" = "image") =>
    newReference({ id: `ref_${name}`, kind, name, mime: kind === "video" ? "video/mp4" : "image/png", bytes, key: `k/${name}` }, AT);

  it("reads the kind off the mime type and refuses anything else", () => {
    expect(kindOfMime("image/png")).toBe("image");
    expect(kindOfMime("video/quicktime")).toBe("video");
    expect(kindOfMime("application/pdf")).toBe("");
    expect(kindOfMime("text/html")).toBe("");
  });

  it("picks an extension for the stored file", () => {
    expect(extOf("video/quicktime", "clip")).toBe("mov");
    expect(extOf("image/jpeg", "shot")).toBe("jpg");
    expect(extOf("image/png", "hero.PNG")).toBe("png");
  });

  it("keeps a thumb only when it is really a picture", () => {
    const good = newReference({ id: "a", kind: "image", key: "k", thumb: "data:image/png;base64,AAA" }, AT);
    expect(good.thumb).toBe("data:image/png;base64,AAA");
    const bad = newReference({ id: "b", kind: "image", key: "k", thumb: "https://elsewhere.example/x.png" }, AT);
    expect(bad.thumb).toBeUndefined();
  });

  it("does not add the same picture twice", () => {
    const one = addReferences([], [ref("hero.png", 1200)]);
    expect(one.added).toBe(1);
    const two = addReferences(one.references, [ref("hero.png", 1200)]);
    expect(two.added).toBe(0);
    expect(two.references).toHaveLength(1);
  });

  it("drops the oldest past the cap", () => {
    const many = Array.from({ length: MAX_REFERENCES + 3 }, (_, i) => ref(`r${i}.png`, i + 1));
    const out = addReferences([], many);
    expect(out.references).toHaveLength(MAX_REFERENCES);
    expect(out.dropped).toBe(3);
    expect(out.references[0].name).toBe("r3.png");
  });

  it("removes one by id and says which it was", () => {
    const list = addReferences([], [ref("a.png", 1), ref("b.png", 2)]).references;
    const out = removeReference(list, "ref_a.png");
    expect(out.removed?.name).toBe("a.png");
    expect(out.references).toHaveLength(1);
    expect(removeReference(list, "nope").removed).toBeNull();
  });
});

describe("projectIdea — what a model is told when it picks the project up", () => {
  it("names the client, the brief and the references", () => {
    const brief = foldBrief(
      undefined,
      {
        prompt: "A booking site for Rosa's Bakery, warm and simple",
        overview: "Takes table bookings and shows the daily menu.",
        where: { repo: "legacymiles/rosa-bakery", liveUrl: "https://rosa.example.com" },
      },
      AT,
    );
    const text = projectIdea({
      name: "Rosa's Bakery",
      clientName: "Rosa's Bakery",
      brief,
      references: [newReference({ id: "ref_1", kind: "image", name: "hero.png", key: "k", note: "this feeling" }, AT)],
    });
    expect(text).toContain("Built for Rosa's Bakery — a client project.");
    expect(text).toContain("A booking site for Rosa's Bakery");
    expect(text).toContain("Takes table bookings");
    expect(text).toContain("legacymiles/rosa-bakery");
    expect(text).toContain("hero.png — this feeling");
  });

  it("says plainly when it is the owner's own", () => {
    expect(projectIdea({ name: "Trading dashboard", clientName: "" })).toContain("The owner's own project.");
  });
});

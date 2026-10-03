import { describe, expect, it } from "vitest";
import { slugify, uniqueSlug, wordCount } from "./vibes";

describe("slugify", () => {
  it("lowercases and hyphenates a display name", () => {
    expect(slugify("Ghibli-esque Pastoral")).toBe("ghibli-esque-pastoral");
  });

  it("drops apostrophes and punctuation rather than encoding them", () => {
    expect(slugify("90's Nostalgia!")).toBe("90s-nostalgia");
  });

  it("strips accents instead of dropping the word", () => {
    expect(slugify("Cinéma Vérité")).toBe("cinema-verite");
  });

  it("never returns an empty slug", () => {
    expect(slugify("!!!")).toBe("vibe");
  });

  it("caps at 48 characters without leaving a trailing hyphen", () => {
    // The 48th character of this name is the separator, so a naive cap would
    // return a slug ending in "-".
    const slug = slugify(`${"x".repeat(47)} yyyy`);
    expect(slug).toBe("x".repeat(47));
    expect(slug.endsWith("-")).toBe(false);
  });
});

describe("uniqueSlug", () => {
  it("returns the base when it is free", () => {
    expect(uniqueSlug("spy-glasses-pov", ["nostalgia"])).toBe("spy-glasses-pov");
  });

  it("suffixes a number when the base is taken", () => {
    expect(uniqueSlug("nostalgia", ["nostalgia"])).toBe("nostalgia-2");
  });

  it("keeps counting past the first collision", () => {
    expect(uniqueSlug("nostalgia", ["nostalgia", "nostalgia-2"])).toBe("nostalgia-3");
  });
});

describe("wordCount", () => {
  it("counts words, not characters", () => {
    expect(wordCount("soft gouache skies over a hand-painted valley")).toBe(7);
  });

  it("ignores runs of whitespace", () => {
    expect(wordCount("  cartoon   ")).toBe(1);
  });
});

import { describe, expect, it } from "vitest";
import { MIN_VIBE_WORDS, slugify, uniqueSlug, validateVerdict, wordCount, type VibeMatch, type VibeProposal } from "./vibes";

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

/** A verdict the model got right, used as the base for each case below. */
function goodRaw() {
  return {
    ladder: {
      family: "animation",
      style: "cel anime",
      vibe: "soft gouache skies over a hand-painted pastoral valley",
    },
    confidence: { family: 0.95, style: 0.8, vibe: 0.62 },
    rivals: [
      { label: "generic 2010s anime", depth: "style", confidence: 0.3, why: "linework is too clean for this" },
    ],
    evidence: {
      palette: ["#8fc0e8", "#e8dfc0", "not-a-hex"],
      grain: "none, flat digital paint",
      lighting: "high key, soft ambient",
      era: "no era cues",
      framing: "wide establishing",
      subject: "landscape, no figures",
    },
    match: null as VibeMatch | null,
    proposal: {
      name: "Ghibli-esque Pastoral",
      slug: "Ghibli-esque Pastoral",
      icon: "🌾",
      brief: "You paint soft hand-made pastoral landscapes...",
      styleBlock: "hand-painted gouache skies, soft ambient light",
      aspect: "landscape",
      hue: [95, 200],
    } as Partial<VibeProposal> | null,
    lora: { verdict: "distinctive", why: "the sky treatment alone is identifiable" },
  };
}

describe("validateVerdict", () => {
  it("accepts a well-formed verdict with no problems", () => {
    const out = validateVerdict(goodRaw(), ["nostalgia"]);
    if (typeof out === "string") throw new Error(out);
    expect(out.problems).toEqual([]);
    expect(out.verdict.ladder.style).toBe("cel anime");
    expect(out.verdict.proposal?.slug).toBe("ghibli-esque-pastoral");
  });

  it("drops a vibeId that was not in the catalog we sent", () => {
    const raw = goodRaw();
    raw.match = { vibeId: "invented-vibe", confidence: 0.9, why: "looks like it" };
    raw.proposal = null;
    const out = validateVerdict(raw, ["nostalgia", "glamour"]);
    expect(typeof out).toBe("string");
  });

  it("keeps a vibeId that was in the catalog", () => {
    const raw = goodRaw();
    raw.match = { vibeId: "nostalgia", confidence: 0.94, why: "1990s disposable flash" };
    raw.proposal = null;
    const out = validateVerdict(raw, ["nostalgia", "glamour"]);
    if (typeof out === "string") throw new Error(out);
    expect(out.verdict.match?.vibeId).toBe("nostalgia");
    expect(out.problems).toEqual([]);
  });

  it("records a problem when an invented id had a proposal to fall back on", () => {
    const raw = goodRaw();
    raw.match = { vibeId: "invented-vibe", confidence: 0.9, why: "looks like it" };
    const out = validateVerdict(raw, ["nostalgia"]);
    if (typeof out === "string") throw new Error(out);
    expect(out.verdict.match).toBeNull();
    expect(out.verdict.proposal).not.toBeNull();
    expect(out.problems.map((p) => p.field)).toContain("match.vibeId");
  });

  it("flags a one-word deepest rung as a problem", () => {
    const raw = goodRaw();
    raw.ladder.vibe = "cartoon";
    const out = validateVerdict(raw, []);
    if (typeof out === "string") throw new Error(out);
    expect(out.problems.map((p) => p.field)).toContain("ladder.vibe");
  });

  it(`accepts a deepest rung of exactly ${MIN_VIBE_WORDS} words`, () => {
    const raw = goodRaw();
    raw.ladder.vibe = "soft gouache skies over painted valleys";
    const out = validateVerdict(raw, []);
    if (typeof out === "string") throw new Error(out);
    expect(out.problems).toEqual([]);
  });

  it("reads a confidence given as a percentage", () => {
    const raw = goodRaw();
    raw.confidence = { family: 95, style: 80, vibe: 62 } as never;
    const out = validateVerdict(raw, []);
    if (typeof out === "string") throw new Error(out);
    expect(out.verdict.confidence.family).toBeCloseTo(0.95);
  });

  it("keeps only real hex colours out of the palette", () => {
    const out = validateVerdict(goodRaw(), []);
    if (typeof out === "string") throw new Error(out);
    expect(out.verdict.evidence.palette).toEqual(["#8fc0e8", "#e8dfc0"]);
  });

  it("prefers a match over a proposal when the model sent both", () => {
    const raw = goodRaw();
    raw.match = { vibeId: "nostalgia", confidence: 0.7, why: "close enough" };
    const out = validateVerdict(raw, ["nostalgia"]);
    if (typeof out === "string") throw new Error(out);
    expect(out.verdict.match?.vibeId).toBe("nostalgia");
    expect(out.verdict.proposal).toBeNull();
  });

  it("fails when the model sent neither a match nor a proposal", () => {
    const raw = goodRaw();
    raw.match = null;
    raw.proposal = null;
    expect(typeof validateVerdict(raw, [])).toBe("string");
  });

  it("fails when a rung is missing entirely", () => {
    const raw = goodRaw();
    raw.ladder.style = "";
    expect(typeof validateVerdict(raw, [])).toBe("string");
  });

  it("notes a proposal that cannot become an agent", () => {
    const raw = goodRaw();
    raw.proposal!.brief = "";
    const out = validateVerdict(raw, []);
    if (typeof out === "string") throw new Error(out);
    expect(out.problems.map((p) => p.field)).toContain("proposal");
  });
});

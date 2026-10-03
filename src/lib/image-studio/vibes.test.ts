import { describe, expect, it } from "vitest";
import { AGENTS } from "./agents";
import { MIN_VIBE_WORDS, slugify, toCandidate, uniqueSlug, validateVerdict, vibeToAgent, wordCount } from "./vibes";
import { argumentTurns, readSystem, readUser, type ArgumentTurn } from "./vibe-prompt";
import { seedVibes } from "./vibes-seed";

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

/**
 * A verdict the model got right, used as the base for each case below.
 *
 * Deliberately typed loose. This function's whole job is accepting input a
 * model made up, so the fixture has to be able to hold malformed values — a
 * fixture typed as the validated shape forces `as never` casts that switch
 * type-checking off exactly where a test is trying to be wrong on purpose.
 */
function goodRaw(): Record<string, any> {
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
    match: null,
    proposal: {
      name: "Ghibli-esque Pastoral",
      slug: "Ghibli-esque Pastoral",
      icon: "🌾",
      brief: "You paint soft hand-made pastoral landscapes...",
      styleBlock: "hand-painted gouache skies, soft ambient light",
      aspect: "landscape",
      hue: [95, 200],
    },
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
    raw.confidence = { family: 95, style: 80, vibe: 62 };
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

  it("reports a non-string vibeId instead of dropping it silently", () => {
    const raw = goodRaw();
    raw.match = { vibeId: 42, confidence: 0.9, why: "looks like it" };
    const out = validateVerdict(raw, ["nostalgia"]);
    if (typeof out === "string") throw new Error(out);
    expect(out.verdict.match).toBeNull();
    expect(out.problems.map((p) => p.field)).toContain("match.vibeId");
  });

  it("reports a match sent as a bare string", () => {
    const raw = goodRaw();
    raw.match = "nostalgia";
    const out = validateVerdict(raw, ["nostalgia"]);
    if (typeof out === "string") throw new Error(out);
    expect(out.problems.map((p) => p.field)).toContain("match.vibeId");
  });

  it("says which id was invented when there is nothing left to save", () => {
    const raw = goodRaw();
    raw.match = { vibeId: "retro-90s-film-look", confidence: 0.9, why: "looks like it" };
    raw.proposal = null;
    const out = validateVerdict(raw, ["nostalgia"]);
    expect(typeof out).toBe("string");
    // The reason has to survive, or the caller reports the wrong failure.
    expect(out).toContain("retro-90s-film-look");
  });

  it("falls back rather than reading an explicitly null confidence as zero", () => {
    const raw = goodRaw();
    raw.confidence = { family: null, style: "", vibe: [] };
    const out = validateVerdict(raw, []);
    if (typeof out === "string") throw new Error(out);
    expect(out.verdict.confidence.family).toBeCloseTo(0.6);
    expect(out.verdict.confidence.style).toBeCloseTo(0.5);
    expect(out.verdict.confidence.vibe).toBeCloseTo(0.4);
  });

  it("falls back rather than reading a null hue as red", () => {
    const raw = goodRaw();
    raw.proposal.hue = [null, null];
    const out = validateVerdict(raw, []);
    if (typeof out === "string") throw new Error(out);
    expect(out.verdict.proposal?.hue).toEqual([210, 280]);
  });

  it("keeps the real rivals when the model leads with blank ones", () => {
    const raw = goodRaw();
    raw.rivals = [
      { label: "", depth: "style", confidence: 0.1, why: "" },
      { label: "", depth: "style", confidence: 0.1, why: "" },
      { label: "", depth: "style", confidence: 0.1, why: "" },
      { label: "", depth: "style", confidence: 0.1, why: "" },
      { label: "a real rival", depth: "family", confidence: 0.4, why: "worth considering" },
    ];
    const out = validateVerdict(raw, []);
    if (typeof out === "string") throw new Error(out);
    expect(out.verdict.rivals.map((r) => r.label)).toEqual(["a real rival"]);
  });

  it("reports a proposal that arrived without a name", () => {
    const raw = goodRaw();
    raw.proposal.name = "";
    const out = validateVerdict(raw, ["nostalgia"]);
    expect(typeof out).toBe("string");
    expect(out).toContain("without naming it");
  });

  it("does not manufacture a label problem by truncating a long rung", () => {
    const raw = goodRaw();
    // 60 six-character words: 419 characters, so the 400-cap bites — but far
    // more than six words survive it, which is the case that matters. A rung
    // whose first six words alone exceed the cap genuinely IS unreadable, and
    // flagging that one is correct.
    raw.ladder.vibe = Array.from({ length: 60 }, (_, i) => `word${String(i).padStart(2, "0")}`).join(" ");
    const out = validateVerdict(raw, []);
    if (typeof out === "string") throw new Error(out);
    expect(out.problems).toEqual([]);
    // Cut at the boundary, so the last word is whole and the next is absent.
    expect(out.verdict.ladder.vibe.endsWith("word56")).toBe(true);
    expect(out.verdict.ladder.vibe).not.toContain("word57");
    expect(out.verdict.ladder.vibe.length).toBeLessThanOrEqual(400);
  });

  it("never leaves a lone surrogate for Postgres to reject", () => {
    const raw = goodRaw();
    raw.proposal.icon = "\u{1F33E}".repeat(8);
    const out = validateVerdict(raw, []);
    if (typeof out === "string") throw new Error(out);
    const icon = out.verdict.proposal!.icon;
    for (let i = 0; i < icon.length; i++) {
      const code = icon.charCodeAt(i);
      if (code >= 0xd800 && code <= 0xdbff) {
        const next = icon.charCodeAt(i + 1);
        expect(next >= 0xdc00 && next <= 0xdfff).toBe(true);
        i++;
      } else {
        expect(code >= 0xdc00 && code <= 0xdfff).toBe(false);
      }
    }
  });
});

describe("seedVibes", () => {
  const seed = seedVibes();

  it("produces one vibe per built-in agent, keeping its id", () => {
    expect(seed.map((v) => v.id)).toEqual(AGENTS.map((a) => a.id));
  });

  it("marks every seed row builtin with an empty dataset", () => {
    for (const v of seed) {
      expect(v.kind).toBe("builtin");
      expect(v.datasetCount).toBe(0);
    }
  });

  it("carries each brief over untouched", () => {
    for (const agent of AGENTS) {
      const vibe = seed.find((v) => v.id === agent.id)!;
      expect(vibe.brief).toBe(agent.brief);
      expect(vibe.styleBlock).toBe(agent.styleBlock);
      expect(vibe.aspect).toBe(agent.aspect);
      expect(vibe.model).toBe(agent.model);
    }
  });

  it("gives every seed row a deepest rung that passes our own gate", () => {
    for (const v of seed) {
      expect(wordCount(v.vibe)).toBeGreaterThanOrEqual(MIN_VIBE_WORDS);
    }
  });

  it("round-trips back into the agent the composer reads", () => {
    const nostalgia = AGENTS.find((a) => a.id === "nostalgia")!;
    const back = vibeToAgent(seed.find((v) => v.id === "nostalgia")!);
    expect(back.brief).toBe(nostalgia.brief);
    expect(back.hue).toEqual(nostalgia.hue);
    expect(back.icon).toBe(nostalgia.icon);
  });
});

describe("readSystem", () => {
  const candidates = seedVibes().map(toCandidate);

  it("lists every candidate id the model is allowed to match", () => {
    const sys = readSystem(candidates);
    for (const c of candidates) expect(sys).toContain(c.id);
  });

  it("states the word floor for the deepest rung", () => {
    expect(readSystem(candidates)).toContain("at least 6 words");
  });

  it("forbids inventing an id", () => {
    expect(readSystem(candidates)).toMatch(/exactly as written|not in the list/i);
  });

  it("works with an empty library", () => {
    const sys = readSystem([]);
    expect(sys).toContain("The library is empty");
  });
});

describe("readUser", () => {
  it("attaches the image after the text", () => {
    const parts = readUser("I think this is 90s", "data:image/png;base64,AAA");
    expect(parts[0].type).toBe("text");
    expect(parts[1]).toEqual({ type: "image_url", image_url: { url: "data:image/png;base64,AAA" } });
  });

  it("marks the steer as a hint, not an answer", () => {
    const parts = readUser("I think this is 90s", "data:image/png;base64,AAA");
    expect(parts[0].type === "text" && parts[0].text).toContain("hint");
  });

  it("says plainly when no steer was given", () => {
    const parts = readUser("", "data:image/png;base64,AAA");
    expect(parts[0].type === "text" && parts[0].text).toContain("no hint");
  });
});

describe("argumentTurns", () => {
  const turns: ArgumentTurn[] = [
    { role: "user", text: "no, more Ghibli than cartoon" },
    { role: "assistant", text: '{"ladder":{"family":"animation"}}' },
  ];

  it("keeps the order of the argument", () => {
    const msgs = argumentTurns(turns);
    expect(msgs.map((m) => m.role)).toEqual(["user", "assistant"]);
  });

  it("keeps only the last 12 turns, so a long argument cannot grow unbounded", () => {
    const many: ArgumentTurn[] = Array.from({ length: 30 }, (_, i) => ({
      role: i % 2 === 0 ? "user" : "assistant",
      text: `turn ${i}`,
    }));
    const msgs = argumentTurns(many);
    expect(msgs).toHaveLength(12);
    expect(msgs[11].content).toContain("turn 29");
  });
});

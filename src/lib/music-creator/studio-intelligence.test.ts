import { describe, expect, it } from "vitest";
import { adlibsFromStrings, mergeAdlibs } from "./adlibs";
import { NO_CAPS, sanitizePersona, type ArtistPersona } from "./persona";
import { annotatedLines, emphasisIn, parseSections, planPerformance } from "./performance";
import { sanitizeResearch } from "./research";

const LYRICS = `[Intro]
Yeah

[Verse]
I pull up to the crib, lights off, key in the door
Your jacket still hanging like you coming back for more

[Chorus]
Say my name, say my name back
Say my name, say my name back`;

function persona(overrides: Partial<ArtistPersona> = {}): ArtistPersona {
  return {
    ...sanitizePersona(
      {
        tagline: "Melodic rap with sung hooks",
        summary: "Half-sung hooks over drill drums.",
        confidence: 80,
        voice: { tone: "mid tenor", flow: "rap cadence with sung hooks", delivery: "behind the beat" },
        writing: { themes: ["loss"], structure: "hook first", hooks: "repeat the title" },
        production: { genres: ["Drill", "Rap"], bpm: "140" },
      },
      "Test Artist",
      { caps: NO_CAPS },
    ),
    adlibs: adlibsFromStrings(["Yeah", "Oh-oh", "Let's go"]),
    performance: {
      emotion: "cold",
      vibrato: "narrow",
      breathiness: "dry",
      grit: "light",
      adlibFrequency: 0.5,
      harmonyDensity: 0.4,
      doubles: "ad-libs only",
      runs: "short",
      phrasing: "behind the beat",
      notes: "",
    },
    ...overrides,
  };
}

describe("lyric sections", () => {
  it("splits tags and keeps the words", () => {
    const sections = parseSections(LYRICS);
    expect(sections.map((s) => s.label)).toEqual(["Intro", "Verse", "Chorus"]);
    expect(sections[2].lines).toHaveLength(2);
    // Blank lines inside a section are spacing, not new sections.
    const spaced = parseSections("[Verse]\nline one\n\nline two\n\n[Chorus]\nhook");
    expect(spaced).toHaveLength(2);
    expect(spaced[0].lines).toEqual(["line one", "line two"]);
  });

  it("marks content words for emphasis, not stopwords", () => {
    expect(emphasisIn("I pull up to the crib")).toContain("crib");
    expect(emphasisIn("I pull up to the crib")).not.toContain("the");
  });
});

describe("performance planning", () => {
  it("raps verses and sings choruses for a rap persona", () => {
    const plan = planPerformance(LYRICS, persona());
    const verse = plan.sections.find((s) => s.label === "Verse");
    const chorus = plan.sections.find((s) => s.label === "Chorus");
    expect(verse?.lines[0].mode).toBe("rapped");
    expect(chorus?.lines[0].mode).toBe("sung");
    expect(chorus?.lines[0].harmony).toBe(true);
  });

  it("places a small number of ad-lib cues at section edges, not every line", () => {
    const plan = planPerformance(LYRICS, persona());
    expect(plan.cues.length).toBeGreaterThan(0);
    expect(plan.cues.length).toBeLessThanOrEqual(6);
    for (const cue of plan.cues) {
      expect(["start", "end"]).toContain(cue.at);
    }
    expect(plan.styleDirection).toMatch(/ad-libs/i);
  });

  it("respects a persona that wants almost no ad-libs", () => {
    const quiet = persona({ performance: { ...persona().performance!, adlibFrequency: 0.05 } });
    const plan = planPerformance(LYRICS, quiet);
    expect(plan.cues.length).toBeLessThanOrEqual(1);
  });

  it("produces an annotated sheet without changing the words", () => {
    const plan = planPerformance(LYRICS, persona());
    const sheet = annotatedLines(plan);
    expect(sheet).toContain("I pull up to the crib");
    expect(sheet).toContain("[Chorus]");
    expect(sheet).toContain("emphasis");
  });
});

describe("ad-lib library", () => {
  it("dedupes and caps the flat voice stamps", () => {
    const list = adlibsFromStrings(["Yeah", "Yeah", "Oh-oh"]);
    expect(list).toHaveLength(2);
    expect(list[0].frequency).toBeGreaterThan(0);
  });

  it("merges researched entries without duplicating existing text", () => {
    const existing = adlibsFromStrings(["Yeah"]);
    const merged = mergeAdlibs(existing, [
      {
        text: "Yeah",
        category: "exclamation",
        description: "dup",
        placement: "any",
        frequency: 0.8,
      },
      {
        text: "Konvict!",
        category: "signature",
        description: "stamp",
        placement: "intro",
        frequency: 0.7,
      },
    ]);
    expect(merged.filter((a) => a.text === "Yeah")).toHaveLength(1);
    expect(merged.some((a) => a.text === "Konvict!")).toBe(true);
  });
});

describe("research dossier", () => {
  const sources = [
    { title: "Interview", url: "https://example.com/interview", provider: "Jarvis Search", text: "He speaks softly.", read: true },
    { title: "Wiki", url: "https://en.wikipedia.org/wiki/Test", provider: "Wikipedia", text: "Biography.", read: true },
  ];

  it("keeps only cited URLs that were actually supplied", () => {
    const dossier = sanitizeResearch(
      {
        summary: "A soft-spoken tenor.",
        confidence: 88,
        findings: [
          {
            section: "voice",
            title: "Soft tenor",
            detail: "Sources describe a soft tenor.",
            evidence: ["https://example.com/interview", "https://invented.example/x"],
            confidence: 90,
          },
        ],
        adlibs: [],
        performance: {},
      },
      { sources, artist: "Test", searchProvider: "Jarvis Search", queries: ["q"], now: 1 },
    );
    expect(dossier.findings[0].evidence).toEqual(["https://example.com/interview"]);
    expect(dossier.sources).toHaveLength(2);
    expect(dossier.confidence).toBeLessThanOrEqual(95);
  });

  it("does not invent findings from an empty answer", () => {
    const dossier = sanitizeResearch({}, { sources, artist: "Test", searchProvider: "none", queries: [] });
    expect(dossier.findings).toEqual([]);
    expect(dossier.confidence).toBe(25);
  });
});

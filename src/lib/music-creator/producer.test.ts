import { describe, expect, it } from "vitest";
import {
  STYLE_LIMIT,
  askedConcepts,
  charCount,
  fillerIn,
  fitStyle,
  offlineProduce,
  producerUser,
  readDraft,
  readPlan,
  runQc,
  soundprintsUsed,
  tidyLyrics,
  type ProduceInput,
} from "./producer";
import { emptyProfile, emptySections } from "@/lib/soundprint/spec";
import type { SoundprintForSong } from "@/lib/soundprint/generation";

const IDEA = "Make me a dark club song with a crazy hook and singing behind the rapper. I want the production to have surprises.";
const input = (patch: Partial<ProduceInput> = {}): ProduceInput => ({
  style: IDEA,
  lyrics: "",
  lyricsMode: "write",
  useTaste: true,
  ...patch,
});

describe("fitStyle", () => {
  it("leaves a legal style alone", () => {
    expect(fitStyle("dark club, 124 BPM, elastic sub-bass")).toEqual({ style: "dark club, 124 BPM, elastic sub-bass", dropped: 0 });
  });

  it("drops whole clauses from the end, never mid-clause, to fit 1,000", () => {
    const clauses = Array.from({ length: 60 }, (_, i) => `clause number ${i} with some words`);
    const { style, dropped } = fitStyle(clauses.join(", "));
    expect(charCount(style)).toBeLessThanOrEqual(STYLE_LIMIT);
    expect(dropped).toBeGreaterThan(0);
    expect(style.startsWith("clause number 0 with some words")).toBe(true);
    expect(style).toMatch(/clause number \d+ with some words$/);
  });

  it("handles one giant clause on a word boundary", () => {
    const { style } = fitStyle("word ".repeat(400));
    expect(charCount(style)).toBeLessThanOrEqual(STYLE_LIMIT);
    expect(style.endsWith("word")).toBe(true);
  });
});

describe("filler", () => {
  it("catches generic filler and passes production language", () => {
    expect(fillerIn("professional production, amazing vocals, high quality").length).toBeGreaterThanOrEqual(3);
    expect(fillerIn("punchy four-on-the-floor drums, elastic sub-bass, hypnotic synth motif")).toEqual([]);
  });
});

describe("intent", () => {
  it("reads the concepts in a basic idea", () => {
    expect(askedConcepts(IDEA).map((c) => c.id)).toEqual(expect.arrayContaining(["club", "dark", "rap", "sung", "hook", "surprise", "buried"]));
  });

  it("fails QC when the optimiser turns a party song into a ballad", () => {
    const plan = readPlan({}, input());
    const draft = readDraft(
      { style: "tender piano ballad, 70 BPM, soft strings, breathy lead vocal", optimizedPrompt: "a sad ballad", arrangement: [] },
      input(),
    );
    const intent = runQc(input(), plan, draft).find((c) => c.id === "intent")!;
    expect(intent.pass).toBe(false);
    expect(intent.fix).toMatch(/club/);
  });
});

describe("lyrics", () => {
  it("strips production notes the engine would sing", () => {
    expect(tidyLyrics("[Verse]\nI walk in\n(beat drops)\nProduction: add reverb\nthey look")).toBe("[Verse]\nI walk in\nthey look");
  });

  it("keeps the user's lyrics byte-for-byte in keep mode", () => {
    const mine = "[Verse]\n(beat drops) my own line\n\n\n[Chorus]\nhey";
    const draft = readDraft({ lyrics: "something the model wrote" }, input({ lyrics: mine, lyricsMode: "keep" }));
    expect(draft.lyrics).toBe(mine);
  });
});

describe("offlineProduce", () => {
  it("keeps the idea, fits the limit and says it is rule-based", () => {
    const p = offlineProduce(input());
    expect(p.engine).toBe("local");
    expect(charCount(p.style)).toBeLessThanOrEqual(STYLE_LIMIT);
    expect(p.checks.find((c) => c.id === "intent")?.pass).toBe(true);
    expect(p.checks.find((c) => c.id === "limit")?.pass).toBe(true);
    expect(p.style).toMatch(/club/i);
    expect(p.style).toMatch(/rap/i);
    expect(p.warnings[0]).toMatch(/No AI key/);
  });

  it("never touches the user's own lyrics", () => {
    const p = offlineProduce(input({ lyrics: "[Chorus]\nmine", lyricsMode: "keep" }));
    expect(p.lyrics).toBe("[Chorus]\nmine");
  });
});

// ----- Soundprints reach the producer ---------------------------------------

const PRINT: SoundprintForSong = {
  id: "sp_abc123",
  name: "Playful Vocal Exchange",
  version: 3,
  spec: {
    name: "Playful Vocal Exchange",
    overview: "One.\n\nTwo.",
    tags: ["r&b"],
    techniques: [],
    prompt: { ...emptySections(), identity: "Bouncy R&B with a call-and-answer duet.", chorus: "1. Lead sings the phrase.\n2. Second voice answers it an octave up." },
    profile: { ...emptyProfile(), genres: ["R&B"], bpm: 96, vocalists: [{ role: "lead", voice: "male tenor" }, { role: "answer", voice: "female alto" }] },
    hues: [200, 300],
  },
};

describe("Soundprints in the producer", () => {
  it("hands the FULL saved prompt to the producer, not the overview", () => {
    const text = producerUser(input({ soundprints: [PRINT] }));
    expect(text).toContain("Second voice answers it an octave up.");
    expect(text).toContain("Playful Vocal Exchange");
  });

  it("records which Soundprint version shaped the song", () => {
    expect(soundprintsUsed(input())).toBeUndefined();
    const used = soundprintsUsed(input({ soundprints: [PRINT] }));
    expect(used?.[0]).toMatchObject({ id: "sp_abc123", version: 3 });
    expect(used?.[0].chars).toBeGreaterThan(50);
  });

  it("the offline producer uses the Soundprint and keeps the user's own words as the original", () => {
    const p = offlineProduce(input({ style: "make it slower", soundprints: [PRINT] }));
    expect(p.original.style).toBe("make it slower");
    expect(p.soundprints?.[0].version).toBe(3);
    expect(p.style.toLowerCase()).toMatch(/r&b|96|duet|call/);
    expect(p.checks.some((c) => c.id === "soundprint-sp_abc123")).toBe(true);
  });
});

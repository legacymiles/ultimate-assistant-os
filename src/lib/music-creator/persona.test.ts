import { describe, expect, it } from "vitest";
import {
  NO_CAPS,
  adlibScript,
  defaultModels,
  findPersona,
  fitStyleLine,
  normalizeArtist,
  offlinePersona,
  personaId,
  personaStyleLine,
  resolveModels,
  sanitizePersona,
  searchPersonas,
  type ArtistPersona,
  type ModelCaps,
} from "./persona";
import { offlineSongPlan, sanitizeSongPlan, tidySongLyrics } from "./song";

const CAPS: ModelCaps = {
  ai: true,
  gpu: true,
  auk: true,
  yue2: true,
  demucs: true,
  ffmpeg: true,
  fish: true,
  search: true,
};

const RAW = {
  aka: "Konvict",
  tagline: "Melodic club-R&B with a West African cadence",
  summary: "A half-sung tenor over glossy 2000s club-R&B.",
  confidence: 92,
  voice: {
    tone: "Light, nasal-forward tenor",
    timbre: "Warm centre, breathy top",
    range: "Tenor, light falsetto lift",
    accent: "Senegalese-tinged English vowels",
    delivery: "Laid-back, behind the beat",
    cadence: "Long vowels, clipped phrase ends",
    flow: "8-12 syllable pockets",
    adlibs: ["Konvict!", "Oh-oh", "Yeah!"],
    quirks: ["Rising tail on the last word"],
  },
  writing: {
    themes: ["love", "loyalty", "nightlife"],
    structure: "Hook first, two verses and a bridge",
    perspective: "Second person",
    rhyme: "Simple end rhymes",
    vocabulary: "Plain, conversational",
    hooks: "One repeated phrase",
  },
  production: {
    genres: ["R&B", "Hip-Hop"],
    era: "2004-2010",
    bpm: "88-108",
    keys: "C minor",
    instrumentation: ["808", "hand percussion", "glossy synth"],
    mix: "Wide chorus, clean low end",
    references: ["2000s club R&B"],
  },
};

function persona(overrides: Partial<ArtistPersona> = {}): ArtistPersona {
  return { ...sanitizePersona(RAW, "Akon", { caps: CAPS }), ...overrides };
}

describe("artist identity", () => {
  it("normalises case, punctuation and the 2Pac alias", () => {
    expect(normalizeArtist("  The Notorious B.I.G. ")).toBe("biggie");
    expect(normalizeArtist("2Pac")).toBe("tupac");
    expect(personaId("Akon")).toBe("ap_akon");
  });

  it("finds a saved persona under either name", () => {
    const saved = persona();
    expect(findPersona([saved], "akon")?.artist).toBe("Akon");
    expect(findPersona([saved], "Akon Lonely")?.artist).toBe("Akon");
    expect(findPersona([saved], "Drake")).toBeNull();
  });

  it("searches by name and genre, newest first when empty", () => {
    const list = [persona(), offlinePersona("Drake", { name: "Drake", genres: ["Rap"] }, undefined, NO_CAPS)];
    expect(searchPersonas(list, "rap").map((p) => p.artist)).toEqual(["Drake"]);
    const all = searchPersonas(list, "").map((p) => p.artist);
    expect(all).toHaveLength(2);
    expect(all).toEqual(expect.arrayContaining(["Akon", "Drake"]));
  });
});

describe("persona sanitising", () => {
  it("keeps the useful fields and caps confidence to what is filled", () => {
    const built = sanitizePersona(RAW, "Akon", { caps: CAPS });
    expect(built.voice.tone).toBe("Light, nasal-forward tenor");
    expect(built.production.genres).toEqual(["R&B", "Hip-Hop"]);
    expect(built.confidence).toBeGreaterThan(80);
    expect(built.models.voice).toBe("auk-clone");
  });

  it("does not invent a persona from an empty answer", () => {
    const built = sanitizePersona({}, "Nobody", { caps: CAPS });
    expect(built.voice.tone).toBe("");
    expect(built.confidence).toBe(0);
    expect(built.production.genres).toEqual([]);
    expect(built.artist).toBe("Nobody");
  });

  it("falls back to the catalogue's genres when the model omits them", () => {
    const built = sanitizePersona({ confidence: 70 }, "Akon", {
      caps: CAPS,
      catalogue: { name: "Akon", genres: ["R&B"] },
    });
    expect(built.production.genres).toEqual(["R&B"]);
  });
});

describe("the offline persona", () => {
  it("says it was not researched instead of inventing traits", () => {
    const built = offlinePersona("Akon", { name: "Akon", genres: ["R&B"], image: "https://x/y.jpg" }, undefined, NO_CAPS, 1);
    expect(built.source).toBe("offline");
    expect(built.voice.tone).toBe("");
    expect(built.summary).toMatch(/not researched|no research/i);
    expect(built.confidence).toBeLessThan(30);
    expect(built.models.music).toBe("none");
  });
});

describe("model selection", () => {
  it("picks what is available and turns off what is not", () => {
    expect(defaultModels(CAPS).music).toBe("yue2");
    const noGpu = defaultModels({ ...CAPS, gpu: false });
    expect(noGpu.voice).toBe("none");
    expect(noGpu.music).toBe("none");
    expect(noGpu.research).toBe("deep-research");
  });

  it("reports a choice that cannot run and falls back", () => {
    const { models, fellBack } = resolveModels({ voice: "auk-clone", music: "yue2" }, { ...CAPS, gpu: false });
    expect(models.voice).toBe("none");
    expect(fellBack.map((f) => f.slot).sort()).toEqual(["music", "voice"]);
  });
});

describe("production instructions", () => {
  it("fits YuE2's 1,000-character style budget on a word boundary", () => {
    const long = fitStyleLine("word ".repeat(400));
    expect(long.length).toBeLessThanOrEqual(1000);
    expect(long.endsWith("word")).toBe(true);
  });

  it("builds a style line from the persona and the brief", () => {
    const line = personaStyleLine(persona(), "a song about losing someone", { language: "English" });
    expect(line).toContain("R&B / Hip-Hop");
    expect(line).toContain("88–108 BPM");
    expect(line).toContain("a song about losing someone");
  });

  it("turns the persona instrumental when asked", () => {
    expect(personaStyleLine(persona(), "", { instrumental: true })).toContain("instrumental, no lead vocal");
  });

  it("never puts a section tag in the ad-lib script", () => {
    const script = adlibScript(persona(), "[Chorus]\nHold on, hold on\n[Verse]\nAnother line");
    expect(script).toContain("Konvict!");
    expect(script).not.toContain("[Chorus]");
    expect(script.length).toBeLessThan(400);
  });
});

describe("song plans", () => {
  const input = { mode: "lyrics" as const, brief: "a late-night drive", lyrics: "[Verse]\nMy own line here\n[Chorus]\nAnd another one" };

  it("keeps the user's words in lyrics mode", () => {
    const plan = sanitizeSongPlan({ title: "Drive", style: "English, R&B, 96 BPM", lyrics: "ignored" }, persona(), input);
    expect(plan.lyrics).toBe(input.lyrics);
    expect(plan.title).toBe("Drive");
  });

  it("writes no lyrics for an instrumental", () => {
    const plan = sanitizeSongPlan({ title: "Bed", style: "English, R&B", lyrics: "should be dropped" }, persona(), {
      mode: "instrumental",
      brief: "",
    });
    expect(plan.lyrics).toBe("");
    expect(plan.style).toContain("instrumental");
  });

  it("strips production notes from generated lyrics", () => {
    expect(tidySongLyrics("[Verse]\nHold on\n(production: big drums)\nAnother line")).toBe("[Verse]\nHold on\nAnother line");
  });

  it("offline lyrics mode is complete enough to render", () => {
    const plan = offlineSongPlan(persona(), input);
    expect(plan.lyrics).toBe(input.lyrics);
    expect(plan.style).toContain("R&B");
    expect(plan.notes).toMatch(/local plan/i);
  });
});

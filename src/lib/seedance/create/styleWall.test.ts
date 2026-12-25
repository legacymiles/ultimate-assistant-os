import { describe, expect, it } from "vitest";
import { BUILT_IN_PRESETS } from "../presets/library";
import { DIRECTOR_STYLES } from "../presets/directors";
import { cameraOf, energyOf, audioIntensity, fitFor, flowOf, hasSteadyBeat, matches, rankForSong, songFeel, tagsOf, worldOf } from "./styleWall";

const byId = (id: string) => BUILT_IN_PRESETS.find((p) => p.id === id)!;

describe("the director library the wall shows", () => {
  it("has at least 25 new director styles on top of the first eight", () => {
    expect(DIRECTOR_STYLES.length).toBeGreaterThanOrEqual(25);
    expect(BUILT_IN_PRESETS.length).toBe(8 + DIRECTOR_STYLES.length);
  });

  it("covers every kind the owner asked for: wild camera, smooth morphs, heavy VFX, painted looks", () => {
    const tags = BUILT_IN_PRESETS.map(tagsOf);
    expect(tags.filter((t) => t.camera === "dynamic").length).toBeGreaterThanOrEqual(4);
    expect(tags.filter((t) => t.camera === "chaotic").length).toBeGreaterThanOrEqual(3);
    expect(tags.filter((t) => t.flow === "morph").length).toBeGreaterThanOrEqual(5);
    expect(tags.filter((t) => t.world === "painted").length).toBeGreaterThanOrEqual(3);
    expect(tags.filter((t) => t.world === "animated").length).toBeGreaterThanOrEqual(5);
    // "all are great at vfx": every new style has a signature it is known for.
    for (const p of DIRECTOR_STYLES) expect(tagsOf(p).signature.length, p.id).toBeGreaterThanOrEqual(2);
  });

  it("reads the tags from the preset itself, not from a label beside it", () => {
    expect(worldOf(byId("starry-night-motion"))).toBe("painted");
    expect(flowOf(byId("starry-night-motion"))).toBe("morph");
    expect(flowOf(byId("liquid-morph"))).toBe("morph");
    expect(cameraOf(byId("orbit-drop"))).toBe("dynamic");
    expect(cameraOf(byId("handheld-riot"))).toBe("chaotic");
    expect(cameraOf(byId("spotlight-noir"))).toBe("smooth");
    expect(flowOf(byId("glitch-prophet"))).toBe("glitch");
    expect(energyOf(byId("handheld-riot"))).toBe(5);
    expect(energyOf(byId("deadpan-surreal"))).toBe(1);
  });

  it("names the director whose principle each style took", () => {
    expect(tagsOf(byId("night-shift-fisheye")).inspiredBy).toContain("Cole Bennett");
  });
});

describe("filtering", () => {
  it("narrows by camera, flow, world and energy, and searches names, moods and directors", () => {
    expect(BUILT_IN_PRESETS.filter((p) => matches(p, { world: "painted" })).map((p) => p.id)).toContain("starry-night-motion");
    expect(BUILT_IN_PRESETS.filter((p) => matches(p, { energy: "wild" })).every((p) => energyOf(p) >= 4)).toBe(true);
    expect(BUILT_IN_PRESETS.filter((p) => matches(p, { query: "cole bennett" })).length).toBeGreaterThanOrEqual(1);
    expect(BUILT_IN_PRESETS.filter((p) => matches(p, { query: "van gogh nothing-matches-this" }))).toHaveLength(0);
  });
});

describe("fits your song", () => {
  const map = (bpm: number, arousal: number) => ({ bpm, durationSec: 120, sections: [{ startSec: 0, endSec: 120, arousal }] }) as never;

  it("ranks fast, intense styles first for a fast, intense song, and calm ones for a calm song", () => {
    const loud = songFeel(map(150, 0.9));
    const soft = songFeel(map(72, 0.2));
    expect(energyOf(rankForSong(BUILT_IN_PRESETS, loud)[0])).toBeGreaterThanOrEqual(4);
    expect(energyOf(rankForSong(BUILT_IN_PRESETS, soft)[0])).toBeLessThanOrEqual(2);
  });

  it("never hides a style, and keeps the library order with no song", () => {
    expect(rankForSong(BUILT_IN_PRESETS, songFeel(map(120, 0.5)))).toHaveLength(BUILT_IN_PRESETS.length);
    expect(rankForSong(BUILT_IN_PRESETS, null)).toBe(BUILT_IN_PRESETS);
  });

  it("explains itself with this song's numbers", () => {
    const f = fitFor(byId("liquid-morph"), songFeel(map(96, 0.4)));
    expect(f.score).toBeGreaterThanOrEqual(0);
    expect(f.score).toBeLessThanOrEqual(100);
    expect(f.why).toMatch(/96 BPM/);
  });

  it("marks a style down when its hook would flicker at this tempo", () => {
    const fast = songFeel(map(178, 0.95));
    expect(fitFor(byId("handheld-riot"), fast).why).toMatch(/flicker/);
  });

  it("ranks audio with no steady beat by its energy, and never quotes a BPM for it", () => {
    const calm = { bpm: 172, durationSec: 60, sections: [{ startSec: 0, endSec: 60, arousal: 0.15 }] } as never;
    const feel = songFeel(calm, false);
    expect(feel.beat).toBe(false);
    // A guessed 172 BPM must not make quiet wind read as intense.
    expect(feel.intensity).toBeCloseTo(0.15, 2);
    expect(songFeel(calm, true).intensity).toBeGreaterThan(feel.intensity);
    for (const p of BUILT_IN_PRESETS) {
      const f = fitFor(p, feel);
      expect(f.why).not.toMatch(/BPM/);
      expect(f.why).not.toMatch(/flicker/);
    }
    const ranked = rankForSong(BUILT_IN_PRESETS, feel);
    expect(ranked).toHaveLength(BUILT_IN_PRESETS.length);
    expect(energyOf(ranked[0])).toBeLessThanOrEqual(2);
  });

  it("calls a tempo guess a beat only when the tempo finder is sure of it", () => {
    expect(hasSteadyBeat(0.94)).toBe(true); // a mixed song
    expect(hasSteadyBeat(0.15)).toBe(false); // a voice-over
    expect(hasSteadyBeat(0.42)).toBe(false); // a single boom
    expect(hasSteadyBeat(undefined)).toBe(true); // measured before confidence existed
  });

  it("measures audio with no beat on an absolute scale, so one quiet section is not 100%", () => {
    const rate = 8000;
    const tone = (sec: number, amp: number, gapEvery = 0) =>
      Float32Array.from({ length: sec * rate }, (_, i) => (gapEvery && Math.floor(i / (rate * gapEvery)) % 2 ? 0 : amp * Math.sin((i * 2 * Math.PI * 220) / rate)));
    expect(audioIntensity(new Float32Array(rate * 5), rate)).toBe(0); // silence
    const quiet = audioIntensity(tone(5, 0.01), rate);
    const loud = audioIntensity(tone(5, 0.5), rate);
    const chopped = audioIntensity(tone(5, 0.5, 0.25), rate); // hard on/off four times a second
    expect(quiet).toBeLessThan(loud);
    expect(loud).toBeLessThan(0.6); // loud but steady is not wild
    expect(chopped).toBeGreaterThan(loud); // attacks read as intensity
    // The override wins over relative section arousal.
    const one = { bpm: 99, durationSec: 5, sections: [{ startSec: 0, endSec: 5, arousal: 1 }] } as never;
    expect(songFeel(one, false, quiet).intensity).toBeCloseTo(quiet, 2);
  });
});

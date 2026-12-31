import { describe, expect, it } from "vitest";
import { bandEnvelope, bandHits, meterFromKicks, silences, windowTempo } from "./bands";
import { buildMusicMap, hookLines, labelStructure, phrasesFrom, vocalEvents } from "./music-map";
import type { AudioTimeline, Line } from "./timeline";

const RATE = 22050;

/**
 * A synthetic drum loop with exactly one right answer per lane: a 55 Hz kick on
 * the one and three, a noise snare on two and four, closed-hat noise on every
 * eighth. Seeded noise so a failure reproduces.
 */
function drumLoop(opts: { bpm: number; seconds: number; kicksOn?: number[]; gapFrom?: number; gapTo?: number }) {
  const { bpm, seconds } = opts;
  const kicksOn = opts.kicksOn ?? [0, 2];
  const s = new Float32Array(Math.floor(seconds * RATE));
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  const beat = 60 / bpm;
  const add = (t: number, len: number, f: (i: number, n: number) => number) => {
    const from = Math.floor(t * RATE);
    const n = Math.floor(len * RATE);
    for (let i = 0; i < n && from + i < s.length; i++) s[from + i] += f(i, n);
  };
  const kicks: number[] = [];
  const snares: number[] = [];
  for (let b = 0, t = 0; t < seconds; b++, t = b * beat) {
    if (opts.gapFrom !== undefined && t >= opts.gapFrom && t < (opts.gapTo ?? 0)) continue;
    const pos = b % 4;
    if (kicksOn.includes(pos)) {
      kicks.push(t);
      add(t, 0.18, (i, n) => Math.sin((2 * Math.PI * 55 * i) / RATE) * 0.9 * (1 - i / n) ** 2);
    }
    if (pos === 1 || pos === 3) {
      snares.push(t);
      add(t, 0.12, (i, n) => rnd() * 0.5 * (1 - i / n) ** 3);
    }
    for (const half of [0, 0.5]) {
      add(t + half * beat, 0.03, (i, n) => {
        // Crude high-pass: differenced noise.
        return (rnd() - rnd()) * 0.12 * (1 - i / n);
      });
    }
  }
  return { samples: s, kicks, snares };
}

describe("band lanes", () => {
  it("finds the kicks in the kick lane and the snares in the snare lane", () => {
    const { samples, kicks, snares } = drumLoop({ bpm: 100, seconds: 12 });
    const k = bandHits(bandEnvelope(samples, RATE, "kick")).filter((h) => h.strength > 0.3);
    const near = (list: number[], t: number) => list.some((x) => Math.abs(x - t) < 0.05);
    const kickHits = k.filter((h) => near(kicks, h.atSec)).length;
    expect(kickHits / kicks.length).toBeGreaterThan(0.85);
    // Almost nothing in the kick lane on the snare-only beats.
    expect(k.filter((h) => near(snares, h.atSec) && !near(kicks, h.atSec)).length).toBeLessThan(snares.length * 0.25);

    const sn = bandHits(bandEnvelope(samples, RATE, "snare")).filter((h) => h.strength > 0.3);
    expect(sn.filter((h) => near(snares, h.atSec)).length / snares.length).toBeGreaterThan(0.7);
  });

  it("finds a silence that the beat grid cannot see", () => {
    const { samples } = drumLoop({ bpm: 120, seconds: 12, gapFrom: 6, gapTo: 7.5 });
    const quiet = silences(samples, RATE);
    expect(quiet.some((q) => q.startSec > 5.8 && q.startSec < 6.4 && q.endSec > 7.1)).toBe(true);
  });

  it("puts ONE on the kick and reads 4/4", () => {
    const { samples } = drumLoop({ bpm: 96, seconds: 20, kicksOn: [0] });
    const beat = 60 / 96;
    const beats = Array.from({ length: Math.floor(20 / beat) }, (_, i) => i * beat);
    const m = meterFromKicks(beats, bandEnvelope(samples, RATE, "kick"));
    expect(m.beatsPerBar).toBe(4);
    expect(m.phase).toBe(0);
    expect(m.confidence).toBeGreaterThan(0.3);
  });

  it("reads tempo inside a window", () => {
    const { samples } = drumLoop({ bpm: 120, seconds: 16 });
    const env = bandEnvelope(samples, RATE, "snare");
    const bpm = windowTempo(env.flux, env.frameRate, 120);
    expect(Math.abs(bpm - 120)).toBeLessThan(3);
  });
});

const line = (startSec: number, endSec: number, text: string): Line => ({ startSec, endSec, text });

describe("words", () => {
  it("names the repeated line as the hook", () => {
    const hooks = hookLines([line(0, 2, "we run the night"), line(5, 7, "something else here"), line(20, 22, "We run the night!")]);
    expect(hooks.has("we run the night")).toBe(true);
    expect(hooks.size).toBe(1);
  });

  it("marks entrances after a rest and ad-libs between lines", () => {
    const ev = vocalEvents([line(10, 13, "first line of the verse"), line(13.2, 14, "(yeah)"), line(14.5, 17, "second line of the verse"), line(30, 33, "after a long rest")]);
    expect(ev.filter((e) => e.kind === "vocal-in").map((e) => e.atSec)).toEqual([10, 30]);
    expect(ev.filter((e) => e.kind === "adlib").map((e) => e.atSec)).toEqual([13.2]);
  });
});

describe("structure", () => {
  it("calls the jump to the top a drop, even when a chopped voice was heard as words", () => {
    const parts = [raw("a", 0, 7, { energy: 0.62, vocals: 0.3 }), raw("b", 7, 12, { energy: 1, vocals: 0.7 }), raw("c", 12, 17, { energy: 0.69 })];
    expect(labelStructure(parts, 1)[1].label).toBe("drop");
    // A sung verse that is merely a bit louder is still a verse, and a song with a hook keeps its own shape.
    expect(labelStructure([raw("a", 0, 7, { energy: 0.8 }), raw("b", 7, 23, { energy: 0.95, vocals: 0.7 }), raw("c", 23, 30, { energy: 0.5 })], 1)[1].label).toBe("verse");
    expect(labelStructure([raw("a", 0, 7, { energy: 0.5 }), raw("b", 7, 23, { energy: 0.95, vocals: 0.7 }), raw("c", 23, 39, { energy: 1, vocals: 0.7, hook: true }), raw("d", 39, 45, { energy: 0.4 })], 1)[1].label).not.toBe("drop");
  });

  const raw = (id: string, startSec: number, endSec: number, extra: Partial<Parameters<typeof labelStructure>[0][number]> = {}) => ({
    id,
    startSec,
    endSec,
    bars: 8,
    energy: 0.5,
    barEnergies: [0.5, 0.5, 0.5, 0.5],
    vocals: 0,
    hook: false,
    kickDensity: 2,
    snareDensity: 2,
    dropAtStart: false,
    brightness: 0.5,
    ...extra,
  });

  it("labels a pop song the way an editor hears it", () => {
    const labels = labelStructure(
      [
        raw("a", 0, 10, { energy: 0.3, vocals: 0 }),
        raw("b", 10, 30, { energy: 0.55, vocals: 0.7 }),
        raw("c", 30, 37, { energy: 0.6, vocals: 0.6, bars: 4 }),
        raw("d", 37, 57, { energy: 0.95, vocals: 0.8, hook: true }),
        raw("e", 57, 77, { energy: 0.55, vocals: 0.7 }),
        raw("f", 77, 97, { energy: 0.95, vocals: 0.8, hook: true }),
        raw("g", 97, 112, { energy: 0.8, vocals: 0.6 }),
        raw("h", 112, 132, { energy: 1, vocals: 0.8, hook: true }),
        raw("i", 132, 145, { energy: 0.3, vocals: 0 }),
      ],
      1,
    ).map((l) => l.label);
    expect(labels).toEqual(["intro", "verse", "pre-chorus", "chorus", "verse", "chorus", "bridge", "chorus", "outro"]);
  });

  it("labels an EDM track: build, drop, breakdown", () => {
    const labels = labelStructure(
      [
        raw("a", 0, 15, { energy: 0.3 }),
        raw("b", 15, 30, { energy: 0.5, barEnergies: [0.3, 0.45, 0.6, 0.75] }),
        raw("c", 30, 60, { energy: 1, dropAtStart: true }),
        raw("d", 60, 75, { energy: 0.35, kickDensity: 0.2 }),
        raw("e", 75, 90, { energy: 0.55, barEnergies: [0.3, 0.5, 0.7, 0.85] }),
        raw("f", 90, 120, { energy: 1, dropAtStart: true }),
        raw("g", 120, 135, { energy: 0.3 }),
      ],
      1,
    ).map((l) => l.label);
    expect(labels).toEqual(["intro", "build", "drop", "breakdown", "build", "drop", "outro"]);
  });

  it("cuts phrases on 4 bars and marks the 8-bar lines major", () => {
    const bars = Array.from({ length: 16 }, (_, i) => i * 2);
    const p = phrasesFrom(bars, [{ id: "s", startSec: 0, endSec: 32 }], 4);
    expect(p.map((x) => x.startSec)).toEqual([0, 8, 16, 24]);
    expect(p.map((x) => x.major)).toEqual([true, false, true, false]);
  });
});

describe("the whole map", () => {
  it("builds from a timeline and samples without inventing anything", () => {
    const { samples } = drumLoop({ bpm: 120, seconds: 24 });
    const beats = Array.from({ length: 48 }, (_, i) => i * 0.5);
    const timeline: AudioTimeline = {
      name: "loop",
      durationSec: 24,
      bpm: 120,
      bpmConfidence: 0.9,
      key: "A minor",
      keyConfidence: 0.5,
      brightness: "mid",
      percussion: "heavy",
      dynamics: "steady",
      density: "busy",
      analyzer: "dsp",
      grid: { bpm: 120, beats, downbeats: beats.map((_, i) => i).filter((i) => i % 4 === 0), beatsPerBar: 4, period: 0.5, confidence: 0.9 },
      sections: [
        { id: "sec-1", startSec: 0, endSec: 12, energy: 0.5, level: "mid", bars: 6, provisional: "verse", lines: [] },
        { id: "sec-2", startSec: 12, endSec: 24, energy: 0.5, level: "mid", bars: 6, provisional: "verse", lines: [] },
      ],
      hits: [],
      lines: null,
      lyricSource: "none",
    };
    const map = buildMusicMap({ timeline, samples, sampleRate: RATE });
    // Kicks on one AND three with no arrangement change is a genuine tie, so
    // either is a correct ONE — but a bar line must never land on a snare.
    for (const b of map.bars) expect(Math.abs(((b + 0.5) % 1) - 0.5)).toBeLessThan(0.03);
    expect(map.bars.length).toBeGreaterThanOrEqual(11);
    expect(Math.abs(map.bpm - 120)).toBeLessThan(0.5);
    expect(map.sections).toHaveLength(2);
    expect(map.events.some((e) => e.kind === "kick")).toBe(true);
    expect(map.tempo.stable).toBe(true);
    expect(map.phrases.length).toBeGreaterThan(0);
    expect(map.arc).toContain("peak");
  });
});

describe("where the music comes back", () => {
  it("calls the bar after a sudden stop the drop, and the run-up to it the build", () => {
    const base = { bars: 4, vocals: 0, hook: false, kickDensity: 2, snareDensity: 2, dropAtStart: false, brightness: 0.5 };
    const at = (id: string, startSec: number, energy: number, extra = {}) => ({ ...base, id, startSec, endSec: startSec + 8, energy, barEnergies: [energy, energy, energy, energy], ...extra });
    const l = labelStructure([at("a", 0, 0.4), at("b", 8, 0.7), at("c", 16, 0.75, { returns: true }), at("d", 24, 0.72), at("e", 32, 0.3)], 0.8).map((x) => x.label);
    expect(l).toEqual(["intro", "build", "drop", "drop", "outro"]);
  });

  it("puts a drop on the bar line where a loud song returns from silence", () => {
    const bar = (60 / 120) * 4;
    const { samples } = drumLoop({ bpm: 120, seconds: 48, gapFrom: bar * 11, gapTo: bar * 12 });
    const timeline = { name: "t", durationSec: 48, bpm: 120, lines: [], hits: [], sections: [{ id: "s", startSec: 0, endSec: 48, bars: 24, energy: 1 }], grid: { beats: Array.from({ length: 96 }, (_, i) => i * 0.5), downbeats: Array.from({ length: 24 }, (_, i) => i * 4), period: 0.5, confidence: 0.9 } } as unknown as AudioTimeline;
    const map = buildMusicMap({ timeline, samples, sampleRate: RATE });
    const drops = map.events.filter((e) => e.kind === "drop");
    expect(drops).toHaveLength(1);
    expect(Math.abs(drops[0].atSec - bar * 12)).toBeLessThan(0.08);
  });
});

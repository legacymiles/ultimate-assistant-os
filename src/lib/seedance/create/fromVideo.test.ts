import { describe, expect, it } from "vitest";
import { BUILT_IN_PRESETS } from "../presets/library";
import { resolveMix, isMixId } from "./mix";
import { cutsPerMinute } from "./styles";
import {
  averageFrames,
  matchCut,
  matchLook,
  measuredCutsPerMinute,
  medianShotSeconds,
  readStyle,
  type FrameStats,
  type VideoProbe,
} from "./fromVideo";

const frame = (over: Partial<FrameStats> = {}): FrameStats => ({
  t: 0,
  brightness: 0.5,
  saturation: 0.42,
  contrast: 0.5,
  edges: 0.18,
  colourCount: 0.82,
  warmth: 0,
  ...over,
});

/** A probe with `n` evenly spaced cuts across `dur` seconds. */
const probe = (dur: number, n: number, frames: FrameStats[] = [frame()], over: Partial<VideoProbe> = {}): VideoProbe => ({
  durationSec: dur,
  cuts: Array.from({ length: n }, (_, i) => ((i + 1) * dur) / (n + 1)),
  frames,
  letterbox: 0,
  motion: 0.3,
  ...over,
});

describe("the pace is measured, not guessed", () => {
  it("counts cuts against the real duration", () => {
    expect(measuredCutsPerMinute(probe(60, 30))).toBe(30);
    expect(measuredCutsPerMinute(probe(120, 30))).toBe(15);
  });

  it("never divides by a zero duration", () => {
    expect(measuredCutsPerMinute({ ...probe(0, 0), durationSec: 0 })).toBe(0);
  });

  it("reports how long a shot actually holds", () => {
    expect(medianShotSeconds(probe(60, 29))).toBeCloseTo(2, 1);
    // One cut or none: there is no shot length to take a median of, so the
    // honest answer is the whole clip rather than a made-up number.
    expect(medianShotSeconds(probe(12, 0))).toBe(12);
  });
});

describe("matching how it is cut", () => {
  const presets = BUILT_IN_PRESETS;

  it("blends two directors so the mix lands on the video's real rate", () => {
    const rates = presets.map((p) => cutsPerMinute(p, 120)).sort((a, b) => a - b);
    const target = Math.round((rates[0] + rates[rates.length - 1]) / 2);
    const m = matchCut(probe(60, target), presets, 120);
    expect(m.cutsPerMinute).toBe(target);
    if (m.spec.b) {
      const mixed = resolveMix(m.spec, presets)!;
      expect(isMixId(mixed.id)).toBe(true);
      // The whole point: the mix sits on the measured rate, not near a preset.
      expect(Math.abs(cutsPerMinute(mixed, 120) - target)).toBeLessThanOrEqual(2);
    }
  });

  it("brackets the target rather than picking the nearest single style", () => {
    const rated = presets.map((p) => ({ p, rate: cutsPerMinute(p, 120) })).sort((a, b) => a.rate - b.rate);
    const pair = rated.find((_, i) => i < rated.length - 1 && rated[i + 1].rate - rated[i].rate >= 4);
    if (!pair) return;
    const i = rated.indexOf(pair);
    const target = Math.round((rated[i].rate + rated[i + 1].rate) / 2);
    const m = matchCut(probe(60, target), presets, 120);
    expect([m.spec.a, m.spec.b]).toEqual([rated[i].p.id, rated[i + 1].p.id]);
    expect(m.spec.blend).toBeGreaterThan(0);
    expect(m.spec.blend).toBeLessThan(1);
  });

  it("says so plainly instead of faking a mix outside the library's range", () => {
    const slow = matchCut(probe(600, 1), presets, 120);
    expect(slow.spec.b).toBeNull();
    expect(slow.why).toMatch(/slower than any single style/);

    const fast = matchCut(probe(10, 200), presets, 120);
    expect(fast.spec.b).toBeNull();
    expect(fast.why).toMatch(/faster than any single style/);
  });

  it("does not fall over with no styles to match against", () => {
    const m = matchCut(probe(60, 20), [], 120);
    expect(m.spec.b).toBeNull();
    expect(m.why).toMatch(/No editing styles/);
  });

  it("always returns a spec the picker can resolve", () => {
    for (const n of [0, 1, 5, 20, 60, 200]) {
      const m = matchCut(probe(60, n), presets, 120);
      expect(resolveMix(m.spec, presets)).not.toBeNull();
    }
  });
});

describe("matching what the picture is made of", () => {
  it("reads flat ink and few colours as drawn, not filmed", () => {
    const drawn = matchLook(probe(30, 10, [frame({ edges: 0.6, colourCount: 0.18, saturation: 0.76, contrast: 0.46 })]));
    expect(["cartoon", "comic-book", "anime", "pixel-art"]).toContain(drawn.look);
  });

  it("reads full colour and soft edges as filmed", () => {
    const filmed = matchLook(probe(30, 10, [frame({ edges: 0.16, colourCount: 0.8, saturation: 0.4, contrast: 0.52 })]));
    expect(["photoreal", "cinematic-realism"]).toContain(filmed.look);
  });

  it("reads a near-colourless high-contrast line drawing as stick figure", () => {
    const stick = matchLook(probe(30, 4, [frame({ saturation: 0.04, contrast: 0.88, edges: 0.62, colourCount: 0.04 })]));
    expect(stick.look).toBe("stick-figure");
  });

  it("is honest when two looks genuinely overlap", () => {
    // Sitting between photoreal and cinematic-realism must not read as certain.
    const between = matchLook(probe(30, 10, [frame({ saturation: 0.38, contrast: 0.56, edges: 0.165, colourCount: 0.77 })]));
    expect(between.confidence).toBeLessThan(0.5);
    expect(between.why).toMatch(/nearly as close|Worth checking/);
  });

  it("says it is a default, not a reading, when no frames came back", () => {
    const none = matchLook({ durationSec: 30, cuts: [], frames: [], letterbox: 0, motion: 0 });
    expect(none.confidence).toBe(0);
    expect(none.why).toMatch(/default rather than a reading/);
  });

  it("averages every sampled frame rather than trusting one", () => {
    const avg = averageFrames([frame({ saturation: 0.2 }), frame({ saturation: 0.8 })]);
    expect(avg.saturation).toBeCloseTo(0.5, 2);
  });
});

describe("the whole reading", () => {
  const presets = BUILT_IN_PRESETS;

  it("returns both halves of the style and the measured grade", () => {
    const s = readStyle(probe(60, 24, [frame({ warmth: 0.3, saturation: 0.7 })], { letterbox: 0.12 }), presets, 120);
    expect(s.lookMatch.look).toBeTruthy();
    expect(resolveMix(s.cutMatch.spec, presets)).not.toBeNull();
    expect(s.grade.warmth).toBeCloseTo(0.3, 2);
    expect(s.grade.letterbox).toBeCloseTo(0.12, 2);
  });

  it("describes the warmth, the saturation and the letterbox in plain words", () => {
    const warm = readStyle(probe(60, 24, [frame({ warmth: 0.4, saturation: 0.75 })], { letterbox: 0.1 }), presets, 120);
    expect(warm.summary).toContain("warm");
    expect(warm.summary).toContain("heavily saturated");
    expect(warm.summary).toContain("letterboxed");

    const cool = readStyle(probe(60, 24, [frame({ warmth: -0.4, saturation: 0.15 })]), presets, 120);
    expect(cool.summary).toContain("cool");
    expect(cool.summary).toContain("desaturated");
    expect(cool.summary).not.toContain("letterboxed");
  });

  it("always says the footage itself is not copied", () => {
    // The line that keeps this a style feature rather than a copyright problem.
    const s = readStyle(probe(60, 24), presets, 120);
    expect(s.summary).toContain("Only the style is copied");
  });

  it("survives a video with no cuts at all", () => {
    const s = readStyle(probe(8, 0), presets, 120);
    expect(s.cutMatch.cutsPerMinute).toBe(0);
    expect(resolveMix(s.cutMatch.spec, presets)).not.toBeNull();
  });
});

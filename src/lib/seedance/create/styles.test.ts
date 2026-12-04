import { describe, expect, it } from "vitest";
import { BUILT_IN_PRESETS } from "../presets/library";
import { RENDERING_STYLES } from "../taxonomy";
import { LOOKS, barSeconds, cutLine, cutTicks, cutsPerMinute, lookFor, secondsPerCut, shuffleStyles } from "./styles";

const byId = (id: string) => BUILT_IN_PRESETS.find((p) => p.id === id)!;

describe("a bar, in seconds", () => {
  it("is tempo, not a guess", () => {
    expect(barSeconds(100)).toBeCloseTo(2.4, 5);
    expect(barSeconds(120)).toBeCloseTo(2, 5);
    expect(barSeconds(0)).toBeCloseTo(2, 5); // nonsense tempo falls back, never NaN
    expect(barSeconds(140, 3)).toBeCloseTo(1.2857, 3);
  });
});

describe("how long a shot holds", () => {
  it("is the middle of the preset's own range", () => {
    // Larger Than Life: verses 2–4 bars at 100 BPM = 3 bars = 7.2s
    expect(secondsPerCut([2, 4], 100)).toBeCloseTo(7.2, 2);
    expect(secondsPerCut([0.5, 2], 100)).toBeCloseTo(3, 2);
    expect(secondsPerCut(undefined, 100)).toBeNull();
  });
});

describe("the sentence a first-time user reads", () => {
  it("gives both numbers when the hook is faster", () => {
    expect(cutLine(byId("larger-than-life"), 100)).toBe("Holds a shot about 7s, then the hook cuts every 3s.");
    expect(cutLine(byId("live-wire"), 100)).toBe("Holds a shot about 3.5s, then the hook cuts every 1.8s.");
  });

  it("tells the truth about a director that only eases off a little", () => {
    // Worth pinning: the mockup's copy claimed Cinematic Story was "one shot
    // every 5s all the way through". Its own data says verses hold 2–4 bars
    // (7.2s) and the chorus a flat 2 (4.8s), so the page must not say "even".
    expect(cutLine(byId("cinematic-story"), 100)).toBe("Holds a shot about 7s, then the hook cuts every 5s.");
  });

  it("says so only when the pace really never changes", () => {
    const even = { ...byId("cinematic-story"), editing: { ...byId("cinematic-story").editing, pacing: { verse: { barsPerCut: [2, 2] as [number, number], hold: 0 }, chorus: { barsPerCut: [2, 2] as [number, number], hold: 0 } } } };
    expect(cutLine(even, 100)).toBe("Even and unhurried — about one shot every 5s, all the way through.");
  });

  it("moves with the song, because it is measured not written", () => {
    const slow = cutLine(byId("larger-than-life"), 70);
    const fast = cutLine(byId("larger-than-life"), 160);
    expect(slow).not.toBe(fast);
    expect(slow).toContain("10"); // 3 bars at 70 BPM ≈ 10.3s
  });

  it("never says NaN or undefined, for any preset at any tempo", () => {
    for (const p of BUILT_IN_PRESETS) {
      for (const bpm of [0, 60, 100, 174]) {
        const line = cutLine(p, bpm);
        expect(line, `${p.id} @ ${bpm}`).not.toMatch(/NaN|undefined|Infinity/);
        expect(line.length).toBeGreaterThan(10);
      }
    }
  });
});

describe("the rhythm strip", () => {
  it("shows more cuts for a faster director", () => {
    const fast = cutTicks(byId("live-wire"), 100).filter(Boolean).length;
    const slow = cutTicks(byId("velvet-noir"), 100).filter(Boolean).length;
    expect(fast).toBeGreaterThan(slow);
  });

  it("always marks at least the first cut, and stays the asked-for length", () => {
    for (const p of BUILT_IN_PRESETS) {
      const t = cutTicks(p, 100, "chorus", 12);
      expect(t).toHaveLength(12);
      expect(t.filter(Boolean).length).toBeGreaterThan(0);
    }
  });
});

describe("cuts a minute", () => {
  it("is a real number for every preset", () => {
    for (const p of BUILT_IN_PRESETS) {
      const n = cutsPerMinute(p, 100);
      expect(n, p.id).toBeGreaterThan(2);
      expect(n, p.id).toBeLessThan(120);
    }
  });
});

describe("the looks", () => {
  it("covers every rendering style the engine knows, in plain words", () => {
    expect(LOOKS).toHaveLength(RENDERING_STYLES.length);
    for (const l of LOOKS) {
      expect(l.plain.length, l.id).toBeGreaterThan(20);
      // plain means plain: no generator vocabulary
      expect(l.plain.toLowerCase(), l.id).not.toMatch(/render|prompt|shader|subsurface|cel shading/);
      expect(l.image).toBe(`/seedance/looks/${l.id}.webp`);
    }
  });

  it("falls back to the director's own first look until the user picks one", () => {
    expect(lookFor("auto", byId("larger-than-life"))).toBe("cinematic-realism");
    expect(lookFor("anime", byId("larger-than-life"))).toBe("anime");
  });
});

describe("surprise me", () => {
  const current = { presetId: "larger-than-life", look: "cinematic-realism" as const };

  it("never hands back what is already set — that would read as a dead button", () => {
    // Every position of the random dial, not one sample: a surprise that
    // repeats the current choice is the one bug this function exists to avoid.
    for (let i = 0; i < 100; i++) {
      const r = shuffleStyles(BUILT_IN_PRESETS, current, () => i / 100);
      expect(r.presetId).not.toBe(current.presetId);
      expect(r.look).not.toBe(current.look);
    }
  });

  it("only ever returns real ids", () => {
    for (let i = 0; i < 100; i++) {
      const r = shuffleStyles(BUILT_IN_PRESETS, current, () => i / 100);
      expect(BUILT_IN_PRESETS.some((p) => p.id === r.presetId)).toBe(true);
      expect(RENDERING_STYLES.some((s) => s.id === r.look)).toBe(true);
    }
  });

  it("survives a rand that returns exactly 1, which would otherwise index past the end", () => {
    const r = shuffleStyles(BUILT_IN_PRESETS, current, () => 1);
    expect(r.presetId).toBeTruthy();
    expect(BUILT_IN_PRESETS.some((p) => p.id === r.presetId)).toBe(true);
    expect(RENDERING_STYLES.some((s) => s.id === r.look)).toBe(true);
  });

  it("keeps the only cut there is rather than returning nothing", () => {
    const one = [{ id: "larger-than-life" }];
    expect(shuffleStyles(one, current, () => 0).presetId).toBe("larger-than-life");
  });

  it("reaches every other cut and every other look across the dial", () => {
    const cuts = new Set<string>();
    const looks = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const r = shuffleStyles(BUILT_IN_PRESETS, current, () => i / 200);
      cuts.add(r.presetId);
      looks.add(r.look);
    }
    expect(cuts.size).toBe(BUILT_IN_PRESETS.length - 1);
    expect(looks.size).toBe(LOOKS.length - 1);
  });
});

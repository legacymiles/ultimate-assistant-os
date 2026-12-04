import { describe, expect, it } from "vitest";
import { BUILT_IN_PRESETS } from "../presets/library";
import { buildPreview, busiestSecond, FLASH_CAP_PER_SECOND, previewFilter } from "./preview";
import { mixPresets } from "./mix";

const presets = BUILT_IN_PRESETS;
const fast = () => [...presets].sort((a, b) => (a.editing.pacing.chorus?.barsPerCut[0] ?? 9) - (b.editing.pacing.chorus?.barsPerCut[0] ?? 9))[0];

describe("the 5-second preview", () => {
  it("is 5 seconds by default and never runs over", () => {
    for (const p of presets) {
      const pv = buildPreview(p, 120);
      expect(pv.seconds).toBe(5);
      const last = pv.cuts[pv.cuts.length - 1];
      expect(last.at + last.dur).toBeLessThanOrEqual(5.001);
    }
  });

  it("always shows at least one shot, however slow the style", () => {
    // A style that holds a shot for a minute still has to show something.
    const slow = { ...presets[0], id: "slow-test", editing: { ...presets[0].editing, pacing: { chorus: { barsPerCut: [40, 60] as [number, number], hold: 0.9 } } } };
    const pv = buildPreview(slow, 120);
    expect(pv.cuts.length).toBeGreaterThanOrEqual(1);
    expect(pv.cuts[0].dur).toBeGreaterThan(0);
  });

  it("never emits a zero-length shot", () => {
    for (const p of presets) for (const c of buildPreview(p, 120).cuts) expect(c.dur).toBeGreaterThan(0);
  });

  it("leaves no gap and no overlap between shots", () => {
    for (const p of presets) {
      const cuts = buildPreview(p, 120).cuts;
      for (let i = 1; i < cuts.length; i += 1) {
        expect(cuts[i].at).toBeCloseTo(cuts[i - 1].at + cuts[i - 1].dur, 2);
      }
    }
  });

  it("shows a faster style as more shots than a slower one", () => {
    const rates = presets.map((p) => ({ p, n: buildPreview(p, 120).cuts.length }));
    const quickest = rates.reduce((a, b) => (b.n > a.n ? b : a));
    const slowest = rates.reduce((a, b) => (b.n < a.n ? b : a));
    expect(quickest.n).toBeGreaterThan(slowest.n);
  });

  it("is the same preview every time, so two attempts can be compared", () => {
    // The whole "go back and keep trying" flow depends on this.
    const p = fast();
    expect(buildPreview(p, 120)).toEqual(buildPreview(p, 120));
  });

  it("differs between two blends of the same pair", () => {
    const [a, b] = presets;
    const low = buildPreview(mixPresets(a, b, 0.25), 120);
    const high = buildPreview(mixPresets(a, b, 0.75), 120);
    expect(low).not.toEqual(high);
  });

  it("previews a mix without being told it is one", () => {
    const [a, b] = presets;
    const pv = buildPreview(mixPresets(a, b, 0.5), 120);
    expect(pv.cuts.length).toBeGreaterThan(0);
    expect(pv.caption).toMatch(/shots? in 5s/);
  });

  it("stays flash-safe, which the app already promises about rendered film", () => {
    for (const p of presets) {
      expect(busiestSecond(buildPreview(p, 120))).toBeLessThanOrEqual(FLASH_CAP_PER_SECOND);
    }
    // And for every blend of every pair, since a mix can raise vfx intensity.
    for (const a of presets) for (const b of presets) {
      if (a.id === b.id) continue;
      for (const t of [0.25, 0.5, 0.75]) {
        expect(busiestSecond(buildPreview(mixPresets(a, b, t), 120))).toBeLessThanOrEqual(FLASH_CAP_PER_SECOND);
      }
    }
  });

  it("cycles frames rather than asking for ones the caller does not have", () => {
    const pv = buildPreview(fast(), 160, { frames: 3 });
    for (const c of pv.cuts) {
      expect(c.frame).toBeGreaterThanOrEqual(0);
      expect(c.frame).toBeLessThan(3);
    }
  });

  it("moves with the song's tempo instead of being fixed", () => {
    const p = fast();
    const slowSong = buildPreview(p, 70).cuts.length;
    const fastSong = buildPreview(p, 170).cuts.length;
    expect(fastSong).toBeGreaterThan(slowSong);
  });

  it("says in plain words how many shots and at what pace", () => {
    expect(buildPreview(fast(), 120).caption).toMatch(/\d+ shots in 5s — the hook's pace, about \d+ cuts a minute\./);
  });
});

describe("the grade, as a CSS filter", () => {
  it("is a usable filter string or the word none, never empty", () => {
    for (const p of presets) {
      const f = previewFilter(p);
      expect(f.length).toBeGreaterThan(0);
      expect(f === "none" || /\w+\([\d.]+\)/.test(f)).toBe(true);
    }
  });

  it("leaves out a grade technique it cannot honestly show", () => {
    const odd = { ...presets[0], grade: { stack: [{ id: "some-technique-css-cannot-do", intensity: 1 }], shifts: {} } };
    expect(previewFilter(odd)).toBe("none");
  });

  it("ignores a zero-intensity grade", () => {
    const off = { ...presets[0], grade: { stack: [{ id: "monochrome", intensity: 0 }], shifts: {} } };
    expect(previewFilter(off)).toBe("none");
  });
});

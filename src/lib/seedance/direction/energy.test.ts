import { describe, expect, it } from "vitest";
import { BUILT_IN_PRESETS } from "../presets/library";
import { direct } from "./director";
import { EDM, POP } from "./director.test.helpers";
import { describeRecipe, momentsOf, recipeFor } from "./energy";
import { validateEdl } from "./edl";
import { maxFlashesPerSecond } from "./qc";

const run = (presetId: string, song = EDM, energy = true) => {
  const preset = BUILT_IN_PRESETS.find((p) => p.id === presetId)!;
  return direct({ map: song.map, preset, title: "t", aspectRatio: "16:9", lines: song === POP ? song.lines : null, energy });
};

const cutsIn = (d: ReturnType<typeof run>, from: number, to: number) => d.edl.events.filter((e) => e.atSec > from + 0.001 && e.atSec < to - 0.001).length;

describe("the moments of a song", () => {
  it("finds the intro, both drops with a build before each, the breakdown and the outro", () => {
    const m = momentsOf(EDM.map);
    const drops = EDM.map.sections.filter((s) => s.label === "drop").map((s) => s.startSec);
    expect(m.intro?.from).toBe(0);
    expect(m.drops.map((d) => d.at)).toEqual(drops);
    for (const d of m.drops) expect(d.build.to - d.build.from).toBeGreaterThan(0);
    expect(m.breakdowns.length).toBe(1);
    expect(m.outro?.to).toBeCloseTo(EDM.map.durationSec, 3);
  });

  it("finds a lift in a song with no drop labels: the first chorus after the pre-chorus", () => {
    const m = momentsOf(POP.map);
    const chorus = POP.map.sections.find((s) => s.label === "chorus")!;
    expect(m.drops[0].at).toBeCloseTo(chorus.startSec, 2);
  });
});

describe("the energy pass", () => {
  it("cuts faster in the build-up than the same style does without it", () => {
    const m = momentsOf(EDM.map);
    const d = m.drops[0];
    const on = run("raw-kinetic");
    const off = run("raw-kinetic", EDM, false);
    expect(cutsIn(on, d.build.from, d.build.to)).toBeGreaterThan(cutsIn(off, d.build.from, d.build.to));
  });

  it("the cuts accelerate: the last beat before the drop is cut shorter than the first", () => {
    const d = momentsOf(EDM.map).drops[0];
    const ev = run("raw-kinetic").edl.events.filter((e) => e.atSec >= d.build.from - 0.001 && e.atSec < d.at - 0.001);
    expect(ev.length).toBeGreaterThan(3);
    expect(ev[ev.length - 1].durSec).toBeLessThan(ev[0].durSec);
  });

  it("puts the style's drop hit on the downbeat, with a transition into it", () => {
    for (const id of ["raw-kinetic", "liquid-morph", "elemental-fury", "velvet-noir"]) {
      const preset = BUILT_IN_PRESETS.find((p) => p.id === id);
      if (!preset) continue;
      const r = recipeFor(preset);
      const at = momentsOf(EDM.map).drops[0].at;
      const landing = run(id).edl.events.find((e) => Math.abs(e.atSec - at) < 0.01);
      expect(landing, id).toBeDefined();
      // Flash ids may be thinned by the safety budget; everything else must be there.
      const flashy = new Set(["strobe", "flash-frame", "invert-flash", "light-burst"]);
      for (const fx of r.drop.fx.filter((x) => !flashy.has(x))) expect(landing!.fx.map((f) => f.id), `${id} ${fx}`).toContain(fx);
      if (r.drop.transition) expect(landing!.transitionIn, `${id} lands on a transition`).toBeDefined();
    }
  });

  it("holds the intro back and lets it go at the drop: grade + bars in, fade from and to black", () => {
    const d = run("velvet-noir");
    const ids = d.edl.overlays.map((o) => o.id);
    expect(ids).toContain("fade-in");
    expect(ids).toContain("fade-out");
    const fadeOut = d.edl.overlays.find((o) => o.id === "fade-out")!;
    expect(fadeOut.toSec).toBeCloseTo(EDM.map.durationSec, 2);
  });

  it("slows the breakdown down", () => {
    const b = momentsOf(EDM.map).breakdowns[0];
    const slowed = run("raw-kinetic").edl.events.filter((e) => e.atSec >= b.from && e.atSec < b.to && e.speed?.kind === "constant" && e.speed.rate < 1);
    expect(slowed.length).toBeGreaterThan(0);
  });

  it("every style does something different at the drop", () => {
    const seen = new Set(BUILT_IN_PRESETS.map((p) => JSON.stringify([recipeFor(p).drop.fx, recipeFor(p).drop.transition, recipeFor(p).breakdown.fx])));
    expect(seen.size).toBeGreaterThanOrEqual(15);
  });

  it("never breaks the cut or the flash ceiling, for every style on both songs", () => {
    for (const p of BUILT_IN_PRESETS) {
      for (const song of [EDM, POP]) {
        const d = direct({ map: song.map, preset: p, title: "t", aspectRatio: "16:9", lines: song === POP ? song.lines : null });
        const errors = validateEdl(d.edl, d.slots).filter((x) => x.kind === "error");
        expect(errors, `${p.id}: ${errors.map((e) => e.text).join("; ")}`).toEqual([]);
        expect(maxFlashesPerSecond(d.edl), p.id).toBeLessThanOrEqual(3);
      }
    }
  });

  it("is off when asked, and the same input gives the same film", () => {
    const off = run("raw-kinetic", EDM, false);
    expect(off.edl.overlays.some((o) => o.id === "fade-in")).toBe(false);
    expect(JSON.stringify(run("raw-kinetic").edl)).toBe(JSON.stringify(run("raw-kinetic").edl));
  });
});

describe("the card's words", () => {
  it("describes all five moments, in words, for every style", () => {
    for (const p of BUILT_IN_PRESETS) {
      const lines = describeRecipe(p);
      expect(lines.map((l) => l.moment)).toEqual(["Intro", "Build-up", "Drop", "Breakdown", "Outro"]);
      for (const l of lines) {
        expect(l.text.length, `${p.id} ${l.moment}`).toBeGreaterThan(8);
        expect(l.text).not.toMatch(/undefined|null|[a-z]+-[a-z]+-[a-z]+/);
      }
    }
  });
});

import { describe, expect, it } from "vitest";
import { BUILT_IN_PRESETS } from "../presets/library";
import { DEFAULT_COVERAGE, autoCoverage, normalize, rebalance, type CoverageMix } from "./coverage";
import { cleanPassages, offlinePassages } from "./lyrics";
import { direct } from "./director";
import { offlineInterpretation } from "./lyrics";
import { qualityCheck } from "./qc";
import { EDM, POP } from "./director.test.helpers";

const sum = (m: CoverageMix) => Object.values(m).reduce((a, b) => a + b, 0);

describe("coverage mix", () => {
  it("starts at 25/25/25/20/5", () => {
    expect(DEFAULT_COVERAGE).toEqual({ lyrical: 25, emotional: 25, broll: 25, performance: 20, detail: 5 });
    expect(sum(DEFAULT_COVERAGE)).toBe(100);
  });

  it("normalises anything to whole numbers that sum to exactly 100", () => {
    const n = normalize({ lyrical: 1, emotional: 1, broll: 1, performance: 0, detail: 0 });
    expect(sum(n)).toBe(100);
    expect(n.lyrical + n.emotional + n.broll).toBe(100);
  });

  it("raising one slider lowers the others in proportion, and the total stays 100", () => {
    const next = rebalance(DEFAULT_COVERAGE, "broll", 45);
    expect(next.broll).toBe(45);
    expect(sum(next)).toBe(100);
    // lyrical and emotional were equal, so they give up the same amount.
    expect(next.lyrical).toBe(next.emotional);
    expect(next.lyrical).toBeLessThan(25);
    // a small slice gives up less than a big one
    expect(25 - next.lyrical).toBeGreaterThan(5 - next.detail);
  });

  it("lowering one gives the room back to the others", () => {
    const next = rebalance(DEFAULT_COVERAGE, "performance", 0);
    expect(next.performance).toBe(0);
    expect(sum(next)).toBe(100);
    expect(next.broll).toBeGreaterThan(25);
  });

  it("holds locked sliders still", () => {
    const next = rebalance(DEFAULT_COVERAGE, "broll", 60, ["performance"]);
    expect(next.performance).toBe(20);
    expect(next.broll).toBe(60);
    expect(sum(next)).toBe(100);
    // cannot exceed what the locks leave
    expect(rebalance(DEFAULT_COVERAGE, "broll", 99, ["performance"]).broll).toBe(80);
  });

  it("auto adapts to the song and says why", () => {
    const preset = BUILT_IN_PRESETS[0];
    const sung = autoCoverage(POP.map, preset, POP.lines);
    const instrumental = autoCoverage(EDM.map, preset, null);
    expect(sum(sung.mix)).toBe(100);
    expect(sum(instrumental.mix)).toBe(100);
    expect(instrumental.mix.lyrical).toBeLessThan(sung.mix.lyrical);
    expect(instrumental.mix.broll).toBeGreaterThan(sung.mix.broll);
    expect(instrumental.why.length).toBeGreaterThan(0);
  });
});

describe("lyric passages", () => {
  it("groups consecutive lines and starts a new scene after a rest", () => {
    const p = offlinePassages(POP.lines);
    expect(p.length).toBeGreaterThan(1);
    expect(p.length).toBeLessThan(POP.lines.length);
    expect(p[0].newScene).toBe(true);
    // Never literal without a model reading it.
    expect(p.some((x) => x.category === "literal")).toBe(false);
    expect(p.some((x) => x.category === "performance")).toBe(true);
  });

  it("caps a model that calls everything literal", () => {
    const raw = Array.from({ length: 10 }, (_, i) => ({ start_sec: i * 10, end_sec: i * 10 + 9, category: "literal", idea: "x", new_scene: true }));
    const p = cleanPassages(raw, POP.lines);
    expect(p.filter((x) => x.category === "literal").length).toBeLessThanOrEqual(2);
  });
});

describe("the director's coverage", () => {
  for (const preset of BUILT_IN_PRESETS) {
    for (const [name, s] of [["pop", POP], ["edm", EDM]] as const) {
      it(`${preset.id} × ${name}: hits its coverage, spreads B-roll, surprises`, () => {
        const d = direct({ map: s.map, preset, title: "Test Song", aspectRatio: "16:9", lines: s.lines, interpretation: offlineInterpretation(s.lines) });
        // within 15 points of every target
        for (const [k, want] of Object.entries(d.coverage.target)) {
          expect(Math.abs(d.coverage.actual[k as keyof CoverageMix] - want), `${k}: ${JSON.stringify(d.coverage)}`).toBeLessThanOrEqual(15);
        }
        // B-roll present through the film, not one clump
        const world = d.slots.filter((x) => x.kind === "broll" || x.kind === "detail");
        expect(world.length).toBeGreaterThanOrEqual(2);
        expect(world[world.length - 1].startSec - world[0].startSec).toBeGreaterThan(s.map.durationSec * 0.4);
        for (const w of world.filter((x) => x.broll)) expect(w.action).not.toMatch(/"/); // never a lyric quote
        // surprises: at least one, never on a lip-synced slot
        const surprises = d.slots.filter((x) => x.surprise);
        expect(surprises.length).toBeGreaterThanOrEqual(1);
        for (const x of surprises) expect(x.sings).toBe(false);
        const qc = qualityCheck({ edl: d.edl, map: s.map, preset, slots: d.slots, lines: s.lines, coverage: d.coverage });
        expect(qc.score, JSON.stringify(qc.notes.slice(0, 5))).toBeGreaterThanOrEqual(8.5);
      });
    }
  }

  it("follows a hand-set mix", () => {
    const d = direct({ map: POP.map, preset: BUILT_IN_PRESETS[2], title: "T", aspectRatio: "16:9", lines: POP.lines, coverage: { lyrical: 10, emotional: 10, broll: 50, performance: 25, detail: 5 } });
    expect(d.coverage.auto).toBe(false);
    expect(d.coverage.actual.broll).toBeGreaterThanOrEqual(38);
  });

  it("turns surprise off at 0", () => {
    const d = direct({ map: POP.map, preset: BUILT_IN_PRESETS[0], title: "T", aspectRatio: "16:9", lines: POP.lines, surprise: 0 });
    expect(d.slots.some((x) => x.surprise)).toBe(false);
  });

  it("lets a continuing passage play as one continuous scene", () => {
    const lines = POP.lines.map((l) => ({ ...l }));
    const interp = { ...offlineInterpretation(lines), understood: true, passages: [
      { startSec: 10, endSec: 49, lines: [], category: "narrative" as const, idea: "she walks home through the market", newScene: true },
      { startSec: 49.1, endSec: 59, lines: [], category: "narrative" as const, idea: "she reaches the door", newScene: false },
    ] };
    const d = direct({ map: POP.map, preset: BUILT_IN_PRESETS[5], title: "T", aspectRatio: "16:9", lines, interpretation: interp });
    expect(d.slots.some((x) => x.continuous)).toBe(true);
  });
});

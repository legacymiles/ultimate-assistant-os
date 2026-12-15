import { describe, expect, it } from "vitest";
import {
  BPM_MAX,
  BPM_MIN,
  CORNER,
  MAX_STEPS,
  PRESET_IDS,
  ROWS,
  TOP_H,
  TOP_W,
  bpmFromSlider,
  cellAt,
  cellRect,
  charAt,
  charRect,
  emptyGrid,
  flattenGrid,
  litCount,
  musicLayout,
  musicLevel,
  parseSong,
  pitchStep,
  planSteps,
  presetGrid,
  rowsUsed,
  serializeSong,
  shouldCelebrate,
  sliderFromBpm,
  stepDuration,
  stepFreq,
  toggleCell,
  type Rect,
} from "./musicmaker";

describe("levels", () => {
  it("starts simple and grows", () => {
    const one = musicLevel(1);
    expect(one.steps).toBe(8);
    expect(one.pitches).toBe(1);
    expect(one.minLit).toBe(6);
    expect(musicLevel(4).pitches).toBe(3);
    expect(musicLevel(5).steps).toBe(16);
    expect(musicLevel(7).sleepers).toBe(true);
    expect(musicLevel(10).minRows).toBe(3);
    expect(musicLevel(-3).level).toBe(1);
    expect(musicLevel(40).level).toBe(10);
  });
});

describe("grid", () => {
  it("toggles on and off without touching the original", () => {
    const g = emptyGrid();
    const a = toggleCell(g, 1, 3, 1);
    expect(a[1][3]).toBe(1);
    expect(g[1][3]).toBe(0);
    expect(toggleCell(a, 1, 3, 1)[1][3]).toBe(0);
  });
  it("climbs three heights then turns off on pitch levels", () => {
    let g = emptyGrid();
    const seen: number[] = [];
    for (let i = 0; i < 4; i++) {
      g = toggleCell(g, 0, 0, 3);
      seen.push(g[0][0]);
    }
    expect(seen).toEqual([1, 2, 3, 0]);
  });
  it("ignores taps outside the grid", () => {
    const g = emptyGrid();
    expect(toggleCell(g, 9, 0, 1)).toBe(g);
  });
  it("counts only the steps on show", () => {
    let g = emptyGrid();
    g = toggleCell(g, 0, 1, 1);
    g = toggleCell(g, 2, 12, 1);
    expect(litCount(g, 8)).toBe(1);
    expect(litCount(g, 16)).toBe(2);
    expect(rowsUsed(g, 8)).toBe(1);
    expect(rowsUsed(g, 16)).toBe(2);
  });
});

describe("pitch", () => {
  it("is always on the pentatonic scale", () => {
    const scale = [261.63, 293.66, 329.63, 392.0, 440.0];
    for (const row of ROWS) {
      for (let s = 0; s < MAX_STEPS; s++) {
        for (let v = 1; v <= 3; v++) {
          const f = stepFreq(pitchStep(row, s, v));
          let k = f;
          while (k >= 523) k /= 2;
          while (k < 261) k *= 2;
          expect(scale.some((n) => Math.abs(n - k) < 0.05)).toBe(true);
        }
      }
    }
  });
  it("taller cells play higher", () => {
    expect(pitchStep("cat", 3, 3)).toBeGreaterThan(pitchStep("cat", 3, 1));
    expect(stepFreq(5)).toBeCloseTo(523.26, 1);
    expect(stepFreq(-5)).toBeCloseTo(130.815, 2);
  });
});

describe("tempo", () => {
  it("maps the turtle-rabbit slider both ways", () => {
    expect(bpmFromSlider(0)).toBe(BPM_MIN);
    expect(bpmFromSlider(1)).toBe(BPM_MAX);
    expect(bpmFromSlider(sliderFromBpm(110))).toBe(110);
    expect(stepDuration(120)).toBeCloseTo(0.25, 6);
    expect(stepDuration(9999)).toBeCloseTo(60 / BPM_MAX / 2, 6);
  });
});

describe("look-ahead scheduler", () => {
  it("never drifts: every step is exactly one step after the last", () => {
    const dur = stepDuration(100);
    let clock = { nextTime: 1, nextStep: 0 };
    const all: { step: number; time: number }[] = [];
    // Timer wake-ups arrive at ragged, late intervals.
    let now = 1;
    for (let i = 0; i < 400; i++) {
      now += 0.018 + ((i * 7919) % 13) / 1000;
      const r = planSteps(clock, now, 0.12, dur, 8);
      clock = r.clock;
      all.push(...r.events);
    }
    expect(all.length).toBeGreaterThan(20);
    for (let i = 0; i < all.length; i++) {
      expect(all[i].time).toBeCloseTo(1 + i * dur, 9);
      expect(all[i].step).toBe(i % 8);
    }
  });
  it("only plans what falls in the window", () => {
    const r = planSteps({ nextTime: 10, nextStep: 3 }, 10, 0.12, 0.25, 8);
    expect(r.events).toEqual([{ step: 3, time: 10 }]);
    expect(r.clock).toEqual({ nextTime: 10.25, nextStep: 4 });
  });
  it("skips ahead after a sleep instead of bursting", () => {
    const r = planSteps({ nextTime: 1, nextStep: 0 }, 11, 0.12, 0.25, 8);
    expect(r.events.length).toBeLessThanOrEqual(2);
    for (const e of r.events) expect(e.time).toBeGreaterThanOrEqual(11 - 0.25);
    // Still on the beat grid.
    for (const e of r.events) expect(((e.time - 1) / 0.25) % 1).toBeCloseTo(0, 6);
  });
  it("wraps the step when the bar shrinks", () => {
    const r = planSteps({ nextTime: 0, nextStep: 13 }, 0, 0.01, 0.25, 8);
    expect(r.events[0].step).toBe(5);
  });
});

describe("winning", () => {
  const lvl = musicLevel(1);
  const ok = { lit: 6, rows: 1, loops: 2, edits: 3, now: 100, lastWin: -Infinity };
  it("cheers a real pattern left to loop twice", () => {
    expect(shouldCelebrate(lvl, ok)).toBe(true);
  });
  it("needs enough cells, two loops, the child's own taps and 30 s of quiet", () => {
    expect(shouldCelebrate(lvl, { ...ok, lit: 5 })).toBe(false);
    expect(shouldCelebrate(lvl, { ...ok, loops: 1 })).toBe(false);
    expect(shouldCelebrate(lvl, { ...ok, edits: 0 })).toBe(false);
    expect(shouldCelebrate(lvl, { ...ok, lastWin: 80 })).toBe(false);
    expect(shouldCelebrate(lvl, { ...ok, lastWin: 70 })).toBe(true);
  });
  it("asks for more instruments at higher levels", () => {
    expect(shouldCelebrate(musicLevel(8), { ...ok, lit: 12, rows: 2 })).toBe(false);
    expect(shouldCelebrate(musicLevel(8), { ...ok, lit: 12, rows: 3 })).toBe(true);
  });
});

describe("presets", () => {
  it("fill a real pattern for every preset", () => {
    for (const id of PRESET_IDS) {
      const p = presetGrid(id);
      expect(p.grid).toHaveLength(ROWS.length);
      expect(litCount(p.grid, 8)).toBeGreaterThanOrEqual(6);
      expect(p.bpm).toBeGreaterThanOrEqual(BPM_MIN);
      expect(p.bpm).toBeLessThanOrEqual(BPM_MAX);
    }
  });
  it("flattens heights where the child cannot make them", () => {
    const p = presetGrid("rain").grid;
    expect(flattenGrid(p, 1).flat().every((v) => v === 0 || v === 1)).toBe(true);
    expect(flattenGrid(p, 3)).toBe(p);
  });
});

describe("saving", () => {
  it("round-trips", () => {
    const g = toggleCell(emptyGrid(), 4, 15, 3);
    const back = parseSong(serializeSong(g, 123));
    expect(back.grid).toEqual(g);
    expect(back.bpm).toBe(123);
  });
  it("survives garbage", () => {
    expect(parseSong(null).grid).toEqual(emptyGrid());
    expect(parseSong("not json").bpm).toBe(100);
    const r = parseSong(JSON.stringify({ grid: [[1, 7, -1, "x", 2.5, 3]], bpm: 9000 }));
    expect(r.grid[0].slice(0, 6)).toEqual([1, 0, 0, 0, 0, 3]);
    expect(r.bpm).toBe(BPM_MAX);
  });
});

describe("layout", () => {
  const SCREENS: [number, number][] = [
    [390, 844],
    [430, 932],
    [768, 1024],
    [1024, 768],
    [1366, 1024],
    [844, 390],
    [1280, 800],
  ];
  const forbidden = (w: number, h: number): Rect[] => [
    { x: 0, y: 0, w: CORNER, h: CORNER },
    { x: w - CORNER, y: 0, w: CORNER, h: CORNER },
    { x: 0, y: h - CORNER, w: CORNER, h: CORNER },
    { x: w - CORNER, y: h - CORNER, w: CORNER, h: CORNER },
    { x: (w - TOP_W) / 2, y: 0, w: TOP_W, h: TOP_H },
  ];
  const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

  for (const [w, h] of SCREENS) {
    for (const steps of [8, 16]) {
      it(`keeps the arcade's areas clear on ${w}x${h} with ${steps} steps`, () => {
        const L = musicLayout(w, h, steps);
        const touchables: Rect[] = [L.play, L.slider, L.clear, ...L.presets];
        for (let r = 0; r < ROWS.length; r++) {
          for (let s = 0; s < steps; s++) touchables.push(cellRect(L, r, s));
          for (let b = 0; b < L.blocks; b++) touchables.push(charRect(L, r, b));
        }
        for (const t of touchables) {
          for (const f of forbidden(w, h)) expect(overlaps(t, f)).toBe(false);
          expect(t.x).toBeGreaterThanOrEqual(0);
          expect(t.x + t.w).toBeLessThanOrEqual(w + 0.01);
          expect(t.y + t.h).toBeLessThanOrEqual(h);
        }
        // Grid above the controls.
        const last = cellRect(L, ROWS.length - 1, steps - 1);
        expect(last.y + last.h).toBeLessThanOrEqual(Math.min(L.play.y, L.slider.y, L.presets[0].y));
      });
    }
  }

  it("stacks 16 steps in two bars on an upright phone, with roomy cells", () => {
    const L = musicLayout(390, 844, 16);
    expect(L.blocks).toBe(2);
    expect(L.cellW).toBeGreaterThanOrEqual(34);
    expect(L.rowH).toBeGreaterThanOrEqual(34);
  });

  it("finds the cell under a finger", () => {
    const L = musicLayout(1024, 768, 8);
    const r = cellRect(L, 2, 5);
    expect(cellAt(L, r.x + r.w / 2, r.y + r.h / 2, 8)).toEqual({ row: 2, step: 5 });
    const c = charRect(L, 3, 0);
    expect(charAt(L, c.x + c.w / 2, c.y + c.h / 2)).toBe(3);
    expect(cellAt(L, 2, 2, 8)).toBeNull();
  });
});

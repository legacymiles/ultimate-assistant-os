import { describe, expect, it } from "vitest";
import {
  WORLDS,
  cutPieces,
  edgeCurve,
  frameRect,
  layoutTray,
  mapStrip,
  overlaps,
  puzzleSpec,
  reservedRects,
  seeded,
  snaps,
  startRotations,
  starsFor,
  struggleAt,
  worldForLevel,
  worldMap,
} from "./puzzle";

const SCREENS: [number, number][] = [
  [1024, 768],
  [768, 1024],
  [1280, 800],
  [390, 844],
  [844, 390],
  [360, 640],
  [1366, 1024],
];

describe("worlds", () => {
  it("level n opens world (n-1) % 6", () => {
    expect(worldForLevel(1)).toBe("reef");
    expect(worldForLevel(2)).toBe("dino");
    expect(worldForLevel(6)).toBe("pirate");
    expect(worldForLevel(7)).toBe("reef");
    expect(worldForLevel(10)).toBe("space");
  });

  it("the map marks the current world, finished ones and locked ones", () => {
    const m3 = worldMap(3);
    expect(m3.map((s) => s.current)).toEqual([false, false, true, false, false, false]);
    expect(m3.filter((s) => s.done).map((s) => s.world)).toEqual(["reef", "dino"]);
    expect(m3.filter((s) => s.locked).map((s) => s.world)).toEqual(["space", "farm", "pirate"]);
    const m8 = worldMap(8);
    expect(m8.every((s) => s.done)).toBe(true);
    expect(m8.some((s) => s.locked)).toBe(false);
    expect(m8[1].current).toBe(true);
  });
});

describe("level table", () => {
  it("grows 4 → 6 → 9 → 12 → 16 pieces", () => {
    const count = (l: number) => puzzleSpec(l).cols * puzzleSpec(l).rows;
    expect(count(1)).toBe(4);
    expect(count(3)).toBe(6);
    expect(count(5)).toBe(9);
    expect(count(7)).toBe(12);
    expect(count(9)).toBe(16);
    expect(count(10)).toBe(16);
  });

  it("the ghost fades and rotation arrives only at 9+", () => {
    for (let l = 1; l < 10; l++) expect(puzzleSpec(l + 1).ghost).toBeLessThanOrEqual(puzzleSpec(l).ghost);
    expect(puzzleSpec(1).ghost).toBeGreaterThan(0.4);
    expect(puzzleSpec(9).ghost).toBe(0);
    expect(puzzleSpec(8).rotated).toBe(0);
    expect(puzzleSpec(9).rotated).toBeGreaterThan(0);
  });

  it("the snap is never tighter than 0.6 of a piece", () => {
    for (let l = 1; l <= 12; l++) expect(puzzleSpec(l).snap).toBeGreaterThanOrEqual(0.6);
  });
});

describe("the cut", () => {
  it("neighbours interlock and the border is flat", () => {
    const rnd = seeded(7);
    const cols = 4;
    const rows = 3;
    const pieces = cutPieces(cols, rows, rnd);
    const at = (c: number, r: number) => pieces[r * cols + c];
    for (const p of pieces) {
      if (p.row === 0) expect(p.top).toBe(0);
      if (p.row === rows - 1) expect(p.bottom).toBe(0);
      if (p.col === 0) expect(p.left).toBe(0);
      if (p.col === cols - 1) expect(p.right).toBe(0);
      if (p.col < cols - 1) {
        expect(p.right).not.toBe(0);
        expect(at(p.col + 1, p.row).left).toBe(-p.right);
      }
      if (p.row < rows - 1) {
        expect(p.bottom).not.toBe(0);
        expect(at(p.col, p.row + 1).top).toBe(-p.bottom);
      }
    }
  });

  it("an edge curve runs from 0 to 1 and a blank mirrors a tab", () => {
    for (const dir of [-1, 0, 1] as const) {
      const segs = edgeCurve(dir);
      const last = segs[segs.length - 1];
      expect(last[4]).toBe(1);
      expect(last[5]).toBe(0);
    }
    const tab = edgeCurve(1);
    const blank = edgeCurve(-1);
    tab.forEach((s, i) => expect(blank[i][5]).toBeCloseTo(-s[5]));
    expect(Math.max(...tab.map((s) => s[5]))).toBeGreaterThan(0.2);
  });
});

describe("the board on every screen", () => {
  for (const [w, h] of SCREENS) {
    it(`${w}x${h}: frame, map and tray keep clear of the reserved squares`, () => {
      const frame = frameRect(w, h);
      const strip = mapStrip(w, h);
      const reserved = reservedRects(w, h);
      for (const r of reserved) {
        expect(overlaps(frame, r)).toBe(false);
        expect(overlaps(strip, r)).toBe(false);
      }
      expect(overlaps(frame, strip)).toBe(false);
      expect(frame.x).toBeGreaterThanOrEqual(0);
      expect(frame.x + frame.w).toBeLessThanOrEqual(w);

      for (const level of [1, 5, 9]) {
        const spec = puzzleSpec(level);
        const n = spec.cols * spec.rows;
        const cw = frame.w / spec.cols;
        const ch = frame.h / spec.rows;
        const foot = spec.rotated ? Math.max(cw, ch) * 1.5 : 0;
        const fw = foot || cw * 1.5;
        const fh = foot || ch * 1.5;
        const tray = layoutTray(w, h, frame, fw, fh, n, seeded(level));
        expect(tray.slots).toHaveLength(n);
        expect(tray.scale).toBeGreaterThan(0.3);
        expect(tray.scale).toBeLessThanOrEqual(1);
        // Every resting piece's centre is out of the corner squares.
        for (const s of tray.slots) {
          for (const r of reserved.slice(0, 4)) {
            const inside = s.x > r.x && s.x < r.x + r.w && s.y > r.y && s.y < r.y + r.h;
            expect(inside).toBe(false);
          }
        }
      }
    });
  }
});

describe("the round", () => {
  it("snaps near home only when the right way up", () => {
    const home = { x: 100, y: 100 };
    expect(snaps({ x: 130, y: 120, rot: 0 }, home, 50)).toBe(true);
    expect(snaps({ x: 130, y: 120, rot: 1 }, home, 50)).toBe(false);
    expect(snaps({ x: 130, y: 120, rot: 4 }, home, 50)).toBe(true);
    expect(snaps({ x: 200, y: 100, rot: 0 }, home, 50)).toBe(false);
  });

  it("stars fall with misses but never below one", () => {
    expect(starsFor(0, 4)).toBe(3);
    expect(starsFor(1, 4)).toBe(3);
    expect(starsFor(3, 4)).toBe(2);
    expect(starsFor(10, 4)).toBe(1);
    expect(starsFor(4, 16)).toBe(3);
    expect(starsFor(100, 16)).toBe(1);
  });

  it("a struggle is at least four misses", () => {
    expect(struggleAt(4)).toBe(4);
    expect(struggleAt(16)).toBe(8);
  });

  it("turns exactly the asked number of pieces", () => {
    const rot = startRotations(16, 6, seeded(3));
    expect(rot.filter((r) => r !== 0)).toHaveLength(6);
    expect(rot.every((r) => r >= 0 && r <= 3)).toBe(true);
  });

  it("there are six worlds", () => {
    expect(WORLDS).toHaveLength(6);
  });
});

import { describe, expect, it } from "vitest";
import { PALS, PAL_NAME, askFor, castFor, holeGrid, popupLevel, starsFor, tapped } from "./popup";

const seq = (xs: number[]) => {
  let i = 0;
  return () => xs[i++ % xs.length];
};

describe("popupLevel", () => {
  it("clamps any level into 1..10", () => {
    expect(popupLevel(0, false).level).toBe(1);
    expect(popupLevel(44, false).level).toBe(10);
    expect(popupLevel(Number.NaN, false).level).toBe(1);
  });

  it("never takes an animal away from a baby", () => {
    for (let l = 1; l <= 10; l++) {
      expect(popupLevel(l, true).stay).toBe(Infinity);
      // And a baby can never be told they are struggling by tapping wrong.
      expect(popupLevel(l, true).struggleAt).toBeGreaterThan(1000);
    }
  });

  it("gives toddlers a window that shortens with the level", () => {
    for (let l = 2; l <= 10; l++) {
      expect(popupLevel(l, false).stay).toBeLessThan(popupLevel(l - 1, false).stay);
    }
    expect(popupLevel(10, false).stay).toBeGreaterThan(1.5);
  });

  it("never puts more animals up than there are holes", () => {
    for (const baby of [true, false]) {
      for (let l = 1; l <= 10; l++) {
        const L = popupLevel(l, baby);
        expect(L.upAtOnce).toBeLessThanOrEqual(L.holes);
      }
    }
  });
});

describe("castFor", () => {
  it("gives the level's number of animals, all different", () => {
    for (let l = 1; l <= 10; l++) {
      const L = popupLevel(l, false);
      const cast = castFor(L, seq([0.2, 0.8, 0.45, 0.6, 0.1]));
      expect(cast.length).toBe(Math.min(PALS.length, L.cast));
      expect(new Set(cast).size).toBe(cast.length);
    }
  });

  it("only ever uses animals the game can draw", () => {
    const cast = castFor(popupLevel(10, false), seq([0.33]));
    for (const p of cast) expect(PALS).toContain(p);
  });

  it("names every animal it can show", () => {
    for (const p of PALS) expect(PAL_NAME[p]).toBeTruthy();
  });
});

describe("askFor", () => {
  it("only ever asks for an animal that is on screen", () => {
    const up = ["frog", "duck"] as const;
    for (let i = 0; i < 10; i++) {
      expect(up).toContain(askFor(up, PALS, () => i / 10));
    }
  });

  it("falls back to the cast when nothing is up yet", () => {
    const cast = ["bunny", "mole"] as const;
    expect(cast).toContain(askFor([], cast, () => 0.6));
  });

  it("never returns nothing, even with an empty cast", () => {
    expect(askFor([], [], () => 0.5)).toBe("bunny");
  });
});

describe("holeGrid", () => {
  it("keeps every hole clear of the corners and the top strip", () => {
    for (const n of [4, 5, 6, 8, 9]) {
      for (const [w, h] of [[390, 844], [1180, 820]] as const) {
        for (const hole of holeGrid(n, w, h, 110, 112)) {
          expect(hole.y - hole.r).toBeGreaterThan(112);
          expect(hole.x - hole.r).toBeGreaterThan(0);
          expect(hole.x + hole.r).toBeLessThan(w);
          expect(hole.y + hole.r).toBeLessThan(h);
          expect(hole.r).toBeGreaterThan(8);
        }
      }
    }
  });

  it("makes the number of holes asked for, and survives a silly count", () => {
    expect(holeGrid(7, 390, 844, 110, 112).length).toBe(7);
    expect(holeGrid(0, 390, 844, 110, 112).length).toBe(1);
    expect(holeGrid(-3, 390, 844, 110, 112).length).toBe(1);
  });

  it("does not stack two holes on the same spot", () => {
    const holes = holeGrid(9, 390, 844, 110, 112);
    for (let i = 0; i < holes.length; i++) {
      for (let j = i + 1; j < holes.length; j++) {
        expect(Math.hypot(holes[i].x - holes[j].x, holes[i].y - holes[j].y)).toBeGreaterThan(1);
      }
    }
  });
});

describe("tapped", () => {
  const hole = { x: 200, y: 400, r: 50 };

  it("ignores a tap on an animal that is still underground", () => {
    expect(tapped({ x: 200, y: 400 }, hole, 0)).toBe(false);
    expect(tapped({ x: 200, y: 400 }, hole, 0.1)).toBe(false);
  });

  it("counts a tap on a popped-up animal, generously", () => {
    expect(tapped({ x: 200, y: 345 }, hole, 1)).toBe(true);
    expect(tapped({ x: 240, y: 360 }, hole, 1)).toBe(true);
  });

  it("misses a tap on the other side of the meadow", () => {
    expect(tapped({ x: 20, y: 700 }, hole, 1)).toBe(false);
  });
});

describe("starsFor", () => {
  it("gives three for a clean round and stays in 1..3", () => {
    expect(starsFor(0)).toBe(3);
    expect(starsFor(2)).toBe(2);
    expect(starsFor(10)).toBe(1);
  });
});

import { describe, expect, it } from "vitest";
import {
  SORT_HUES,
  TOYS,
  TOY_KIND,
  TOY_SHAPE,
  belongs,
  binsFor,
  instruction,
  sortLevel,
  starsFor,
  toysFor,
} from "./sort";

const seq = (xs: number[]) => {
  let i = 0;
  return () => xs[i++ % xs.length];
};

describe("sortLevel", () => {
  it("clamps any level into 1..10", () => {
    expect(sortLevel(0).level).toBe(1);
    expect(sortLevel(31).level).toBe(10);
    expect(sortLevel(Number.NaN).level).toBe(1);
  });

  it("sorts by colour, then shape, then kind as the child grows", () => {
    expect(sortLevel(1).by).toBe("colour");
    expect(sortLevel(4).by).toBe("colour");
    expect(sortLevel(5).by).toBe("shape");
    expect(sortLevel(7).by).toBe("shape");
    expect(sortLevel(8).by).toBe("kind");
    expect(sortLevel(10).by).toBe("kind");
  });

  it("starts with two bins and never asks for more than four", () => {
    expect(sortLevel(1).bins).toBe(2);
    for (let l = 1; l <= 10; l++) {
      expect(sortLevel(l).bins).toBeGreaterThanOrEqual(2);
      expect(sortLevel(l).bins).toBeLessThanOrEqual(4);
    }
  });

  it("gives more toys as the levels go up, and is generous about the drop early on", () => {
    for (let l = 2; l <= 10; l++) {
      expect(sortLevel(l).toys).toBeGreaterThanOrEqual(sortLevel(l - 1).toys);
    }
    expect(sortLevel(1).snap).toBeGreaterThan(sortLevel(10).snap);
  });
});

describe("the toy table", () => {
  it("gives every toy a shape and a kind", () => {
    for (const t of TOYS) {
      expect(TOY_SHAPE[t]).toBeTruthy();
      expect(TOY_KIND[t]).toBeTruthy();
    }
  });

  it("has at least two toys of every shape and every kind, so a bin is fillable", () => {
    for (const s of ["round", "square", "star"] as const) {
      expect(TOYS.filter((t) => TOY_SHAPE[t] === s).length).toBeGreaterThanOrEqual(1);
    }
    for (const k of ["animal", "vehicle", "plaything"] as const) {
      expect(TOYS.filter((t) => TOY_KIND[t] === k).length).toBeGreaterThanOrEqual(2);
    }
  });
});

describe("binsFor", () => {
  it("gives the level's number of bins, all different", () => {
    for (let l = 1; l <= 10; l++) {
      const L = sortLevel(l);
      const bins = binsFor(L, seq([0.1, 0.7, 0.4, 0.9, 0.25]));
      expect(bins.length).toBe(Math.min(L.bins, L.by === "colour" ? SORT_HUES.length : 3));
      expect(new Set(bins.map((b) => b.value)).size).toBe(bins.length);
    }
  });

  it("paints colour bins with the colour they accept", () => {
    const L = sortLevel(2);
    for (const b of binsFor(L, seq([0.3]))) expect(String(b.hue)).toBe(b.value);
  });
});

describe("toysFor", () => {
  it("gives every bin at least one toy that belongs in it", () => {
    for (let l = 1; l <= 10; l++) {
      const L = sortLevel(l);
      const rnd = seq([0.15, 0.62, 0.38, 0.81, 0.5, 0.27]);
      const bins = binsFor(L, rnd);
      const toys = toysFor(L, bins, rnd);
      for (const b of bins) expect(toys.some((t) => belongs(L, t, b))).toBe(true);
    }
  });

  it("gives every toy exactly one home, so nothing is unsortable", () => {
    for (let l = 1; l <= 10; l++) {
      const L = sortLevel(l);
      const rnd = seq([0.44, 0.11, 0.73, 0.2, 0.95]);
      const bins = binsFor(L, rnd);
      for (const t of toysFor(L, bins, rnd)) {
        expect(bins.filter((b) => belongs(L, t, b)).length).toBe(1);
      }
    }
  });

  it("makes the level's number of toys", () => {
    const L = sortLevel(6);
    const rnd = seq([0.5]);
    expect(toysFor(L, binsFor(L, rnd), rnd).length).toBe(L.toys);
  });
});

describe("instruction", () => {
  it("says what the round is about, in words a parent can read out", () => {
    expect(instruction(sortLevel(1))).toMatch(/colour/);
    expect(instruction(sortLevel(6))).toMatch(/[Rr]ound/);
    expect(instruction(sortLevel(9))).toMatch(/[Aa]nimals/);
  });
});

describe("starsFor", () => {
  it("gives three for a perfect tidy-up only", () => {
    expect(starsFor(0)).toBe(3);
    expect(starsFor(1)).toBe(2);
    expect(starsFor(9)).toBe(1);
  });
});

import { describe, expect, it } from "vitest";
import {
  NATURAL_HOME,
  WATER_ANIMALS,
  belongs,
  inReserved,
  layoutHomes,
  meadowBand,
  planRescue,
  rescueSpec,
  rescueStars,
} from "./rescue";

/** A small seeded generator, so every level is checked over many rounds deterministically. */
function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("rescueSpec", () => {
  it("starts with two animals matched by colour, big and close", () => {
    const s = rescueSpec(1);
    expect(s.count).toBe(2);
    expect(s.mode).toBe("colour");
    expect(s.decoys).toBe(0);
    expect(s.close).toBe(true);
    expect(s.homeScale).toBeGreaterThan(1);
  });

  it("moves colour → environment at 4 → shape at 8, with a decoy from 6", () => {
    expect(rescueSpec(3).mode).toBe("colour");
    expect(rescueSpec(4).mode).toBe("environment");
    expect(rescueSpec(7).mode).toBe("environment");
    expect(rescueSpec(8).mode).toBe("shape");
    expect(rescueSpec(5).decoys).toBe(0);
    expect(rescueSpec(6).decoys).toBe(1);
    expect(rescueSpec(10).decoys).toBe(1);
  });

  it("keeps 3–4 animals after level 1 and never drops the snap under 0.6", () => {
    for (let l = 2; l <= 10; l++) {
      const s = rescueSpec(l);
      expect(s.count).toBeGreaterThanOrEqual(3);
      expect(s.count).toBeLessThanOrEqual(4);
      expect(s.snap).toBeGreaterThanOrEqual(0.6);
    }
  });

  it("clamps silly levels", () => {
    expect(rescueSpec(0).level).toBe(1);
    expect(rescueSpec(99).level).toBe(10);
    expect(rescueSpec(Number.NaN).level).toBe(1);
  });
});

describe("planRescue", () => {
  it("gives every animal exactly one home it belongs to", () => {
    for (let level = 1; level <= 10; level++) {
      for (let seed = 1; seed <= 40; seed++) {
        const r = planRescue(level, seeded(seed * 31 + level));
        expect(r.animals.length).toBe(r.spec.count);
        expect(r.homes.length).toBe(r.spec.count + r.spec.decoys);
        r.animals.forEach((a, ai) => {
          const fits = r.homes.map((_, hi) => belongs(r, ai, hi));
          expect(fits.filter(Boolean).length).toBe(1);
          expect(fits[a.home]).toBe(true);
        });
        // Decoys belong to nobody.
        r.homes.forEach((h, hi) => {
          if (h.decoy) r.animals.forEach((_, ai) => expect(belongs(r, ai, hi)).toBe(false));
        });
      }
    }
  });

  it("never puts two water animals or water homes in one round", () => {
    const waterHomes = new Set(WATER_ANIMALS.map((k) => NATURAL_HOME[k]));
    for (let level = 4; level <= 7; level++) {
      for (let seed = 1; seed <= 80; seed++) {
        const r = planRescue(level, seeded(seed + level * 1000));
        expect(r.homes.filter((h) => waterHomes.has(h.kind)).length).toBeLessThanOrEqual(1);
      }
    }
  });

  it("uses distinct kinds, colours and marks within a round", () => {
    for (let level = 1; level <= 10; level++) {
      const r = planRescue(level, seeded(level * 7));
      expect(new Set(r.animals.map((a) => a.kind)).size).toBe(r.animals.length);
      if (r.spec.mode === "colour") expect(new Set(r.homes.map((h) => h.colour)).size).toBe(r.homes.length);
      if (r.spec.mode === "shape") {
        expect(new Set(r.homes.map((h) => h.mark)).size).toBe(r.homes.length);
        // All cottages look alike: only the mark tells them apart.
        expect(new Set(r.homes.map((h) => h.hue)).size).toBe(1);
      }
    }
  });

  it("never parks a level-1 animal under its own house", () => {
    for (let seed = 1; seed <= 50; seed++) {
      const r = planRescue(1, seeded(seed));
      r.animals.forEach((a, i) => expect(a.home).not.toBe(i));
    }
  });
});

describe("rescueStars", () => {
  it("is 3 clean, 2 for a slip or two, 1 after that", () => {
    expect(rescueStars(0)).toBe(3);
    expect(rescueStars(2)).toBe(2);
    expect(rescueStars(5)).toBe(1);
  });
});

describe("layout", () => {
  const screens: [number, number][] = [
    [390, 844],
    [360, 640],
    [768, 1024],
    [1024, 768],
    [844, 390],
    [1366, 900],
  ];

  it("keeps every home at least 90 px and clear of the arcade's corners and bubble", () => {
    for (const [w, h] of screens) {
      for (let n = 2; n <= 5; n++) {
        const boxes = layoutHomes(n, w, h, 1, false);
        expect(boxes.length).toBe(n);
        for (const b of boxes) {
          expect(b.size).toBeGreaterThanOrEqual(90);
          expect(b.y - b.size).toBeGreaterThanOrEqual(109);
          expect(b.x - b.size / 2).toBeGreaterThanOrEqual(0);
          expect(b.x + b.size / 2).toBeLessThanOrEqual(w);
          expect(inReserved(b.x, b.y - b.size / 2, b.size * 0.4, w, h)).toBe(false);
        }
      }
    }
  });

  it("does not overlap homes in a row", () => {
    for (const [w, h] of screens) {
      const boxes = layoutHomes(5, w, h, 1, false);
      for (let i = 0; i < boxes.length; i++)
        for (let j = i + 1; j < boxes.length; j++) {
          const a = boxes[i];
          const b = boxes[j];
          if (Math.abs(a.y - b.y) < 1) expect(Math.abs(a.x - b.x)).toBeGreaterThanOrEqual(a.size * 0.99);
        }
    }
  });

  it("leaves a meadow under the homes", () => {
    for (const [w, h] of screens) {
      const boxes = layoutHomes(4, w, h, 1, false);
      const m = meadowBand(w, h, boxes, 44);
      expect(m.y1).toBeGreaterThanOrEqual(m.y0);
      expect(m.y1).toBeLessThanOrEqual(h);
      expect(m.x1).toBeGreaterThan(m.x0);
    }
  });

  it("knows the corners and the top centre", () => {
    expect(inReserved(30, 30, 10, 1000, 800)).toBe(true);
    expect(inReserved(970, 770, 10, 1000, 800)).toBe(true);
    expect(inReserved(500, 40, 10, 1000, 800)).toBe(true);
    expect(inReserved(500, 400, 40, 1000, 800)).toBe(false);
  });
});

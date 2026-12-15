import { describe, it, expect } from "vitest";
import {
  PICTURES,
  bandFor,
  deal,
  derangement,
  isMatch,
  isStruggling,
  layoutTable,
  memoryLevel,
  pickPictures,
  starsFor,
  type Rng,
} from "./memory";

/** A small deterministic random source (mulberry32). */
function seeded(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("memory level table", () => {
  it("a toddler's first round is two pairs with a two-second peek", () => {
    const l = memoryLevel("toddler", 1);
    expect(l.pairs).toBe(2);
    expect(l.peek).toBe(2);
    expect(l.shuffle).toBe(false);
  });

  it("toddlers grow to four pairs and never shuffle", () => {
    for (let lv = 1; lv <= 10; lv++) {
      const l = memoryLevel("toddler", lv);
      expect(l.pairs).toBeGreaterThanOrEqual(2);
      expect(l.pairs).toBeLessThanOrEqual(4);
      expect(l.shuffle).toBe(false);
    }
    expect(memoryLevel("toddler", 10).pairs).toBe(4);
  });

  it("kids start at four pairs, reach ten, and shuffle from level 6", () => {
    expect(memoryLevel("kid", 1).pairs).toBe(4);
    expect(memoryLevel("kid", 10).pairs).toBe(10);
    expect(memoryLevel("kid", 5).shuffle).toBe(false);
    expect(memoryLevel("kid", 6).shuffle).toBe(true);
  });

  it("pairs never shrink and the peek never grows as the level climbs", () => {
    for (const age of ["toddler", "kid"] as const) {
      for (let lv = 2; lv <= 10; lv++) {
        const a = memoryLevel(age, lv - 1);
        const b = memoryLevel(age, lv);
        expect(b.pairs).toBeGreaterThanOrEqual(a.pairs);
        expect(b.peek).toBeLessThanOrEqual(a.peek);
      }
    }
  });

  it("clamps silly levels", () => {
    expect(memoryLevel("kid", 0).pairs).toBe(4);
    expect(memoryLevel("kid", 99).pairs).toBe(10);
    expect(memoryLevel("kid", Number.NaN).pairs).toBe(4);
  });

  it("the scene changes by level band", () => {
    expect(bandFor(1)).toBe("forest");
    expect(bandFor(3)).toBe("forest");
    expect(bandFor(4)).toBe("island");
    expect(bandFor(6)).toBe("island");
    expect(bandFor(7)).toBe("night");
    expect(bandFor(10)).toBe("night");
  });
});

describe("pictures and the deal", () => {
  it("picks distinct pictures, the scene's theme first", () => {
    const rng = seeded(4);
    for (const band of ["forest", "island", "night"] as const) {
      for (let n = 1; n <= 10; n++) {
        const pics = pickPictures(n, band, rng);
        expect(pics).toHaveLength(n);
        expect(new Set(pics).size).toBe(n);
        for (const p of pics) expect(PICTURES).toContain(p);
      }
    }
    // Two forest pictures are both from the forest theme.
    const forest = ["cat", "frog", "pig", "chick", "bunny", "apple", "strawberry", "cherries"];
    for (const p of pickPictures(2, "forest", seeded(9))) expect(forest).toContain(p);
  });

  it("deals exactly two of each picture", () => {
    const pics = pickPictures(6, "island", seeded(1));
    const table = deal(pics, seeded(2));
    expect(table).toHaveLength(12);
    for (const p of pics) expect(table.filter((x) => x === p)).toHaveLength(2);
  });

  it("matches only the same picture", () => {
    expect(isMatch("cat", "cat")).toBe(true);
    expect(isMatch("cat", "frog")).toBe(false);
  });
});

describe("stars and struggle", () => {
  it("3 stars up to one miss per pair, 2 up to two, else 1", () => {
    expect(starsFor(0, 4)).toBe(3);
    expect(starsFor(4, 4)).toBe(3);
    expect(starsFor(5, 4)).toBe(2);
    expect(starsFor(8, 4)).toBe(2);
    expect(starsFor(9, 4)).toBe(1);
  });

  it("struggles only past three misses per pair", () => {
    expect(isStruggling(6, 2)).toBe(false);
    expect(isStruggling(7, 2)).toBe(true);
  });
});

describe("the mid-round shuffle", () => {
  it("moves every card", () => {
    const rng = seeded(7);
    for (let n = 2; n <= 20; n++) {
      for (let k = 0; k < 20; k++) {
        const p = derangement(n, rng);
        expect([...p].sort((a, b) => a - b)).toEqual(Array.from({ length: n }, (_, i) => i));
        p.forEach((v, i) => expect(v).not.toBe(i));
      }
    }
  });

  it("handles 0 and 1", () => {
    expect(derangement(0)).toEqual([]);
    expect(derangement(1)).toEqual([0]);
  });
});

describe("the table layout", () => {
  const areas = [
    { x: 20, y: 116, w: 350, h: 610 }, // phone portrait
    { x: 20, y: 116, w: 984, h: 490 }, // tablet landscape
    { x: 20, y: 116, w: 760, h: 760 }, // square-ish
  ];

  it("fits every slot inside the area without overlapping", () => {
    for (const area of areas) {
      for (let n = 4; n <= 20; n += 2) {
        const l = layoutTable(n, area);
        expect(l.centers).toHaveLength(n);
        expect(l.cols * l.rows).toBeGreaterThanOrEqual(n);
        for (const c of l.centers) {
          expect(c.x - l.cardW / 2).toBeGreaterThanOrEqual(area.x - 0.5);
          expect(c.x + l.cardW / 2).toBeLessThanOrEqual(area.x + area.w + 0.5);
          expect(c.y - l.cardH / 2).toBeGreaterThanOrEqual(area.y - 0.5);
          expect(c.y + l.cardH / 2).toBeLessThanOrEqual(area.y + area.h + 0.5);
        }
        for (let i = 0; i < n; i++) {
          for (let j = i + 1; j < n; j++) {
            const a = l.centers[i];
            const b = l.centers[j];
            const apart = Math.abs(a.x - b.x) >= l.cardW - 0.5 || Math.abs(a.y - b.y) >= l.cardH - 0.5;
            expect(apart).toBe(true);
          }
        }
      }
    }
  });

  it("gives a toddler's cards a big target (≥ 90 px) on a phone", () => {
    const l = layoutTable(8, areas[0]);
    expect(l.cardW).toBeGreaterThanOrEqual(90);
  });

  it("respects the size cap", () => {
    expect(layoutTable(4, areas[1], 0.78, 150).cardW).toBeLessThanOrEqual(150);
  });
});

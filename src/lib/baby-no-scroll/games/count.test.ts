import { describe, it, expect } from "vitest";
import {
  askLine,
  countLevel,
  countStars,
  dotLayout,
  feed,
  isStruggling,
  numberWord,
  planRound,
  snackName,
  type Belly,
  type Rng,
} from "./count";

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

describe("hungry monster level table", () => {
  it("level 1 asks for one or two of one kind, with dots", () => {
    const L = countLevel(1);
    expect(L.min).toBe(1);
    expect(L.max).toBe(2);
    expect(L.askKind).toBe(false);
    expect(L.dots).toBe(true);
    const rng = seeded(1);
    for (let i = 0; i < 50; i++) {
      const r = planRound(1, rng);
      expect(r.target).toBeGreaterThanOrEqual(1);
      expect(r.target).toBeLessThanOrEqual(2);
      expect(r.ask).toBeNull();
      expect(new Set(r.tray).size).toBe(1);
    }
  });

  it("goes up to five from level 3 and never past it before level 8", () => {
    // Level 5 eases the number back to four while the new "which kind" idea lands.
    for (let lv = 3; lv <= 7; lv++) {
      expect(countLevel(lv).max).toBeLessThanOrEqual(5);
      expect(countLevel(lv).max).toBeGreaterThanOrEqual(4);
    }
    expect(countLevel(3).max).toBe(5);
    expect(countLevel(2).max).toBeLessThan(5);
  });

  it("asks for a kind from level 5, with two kinds on the tray", () => {
    expect(countLevel(4).askKind).toBe(false);
    const rng = seeded(5);
    for (let lv = 5; lv <= 10; lv++) {
      const r = planRound(lv, rng);
      expect(r.ask).not.toBeNull();
      expect(new Set(r.tray).size).toBe(2);
      expect(r.tray).toContain(r.ask);
      expect(r.tray[0]).toBe(r.ask);
    }
  });

  it("reaches ten from level 8 and the sign drops its dots", () => {
    expect(countLevel(7).dots).toBe(true);
    for (let lv = 8; lv <= 10; lv++) expect(countLevel(lv).dots).toBe(false);
    expect(countLevel(10).max).toBe(10);
    const rng = seeded(10);
    const seen = new Set<number>();
    for (let i = 0; i < 300; i++) seen.add(planRound(10, rng).target);
    expect(Math.max(...seen)).toBe(10);
  });

  it("clamps silly levels", () => {
    expect(countLevel(0)).toEqual(countLevel(1));
    expect(countLevel(42)).toEqual(countLevel(10));
    expect(countLevel(Number.NaN)).toEqual(countLevel(1));
  });
});

describe("feeding", () => {
  it("counts up to the target and says when it is full", () => {
    let b: Belly = { target: 3, ask: null, eaten: 0 };
    const results = [];
    for (let i = 0; i < 3; i++) {
      const r = feed(b, "cookie");
      b = r.belly;
      results.push(r.result);
    }
    expect(results).toEqual([
      { type: "count", n: 1, full: false },
      { type: "count", n: 2, full: false },
      { type: "count", n: 3, full: true },
    ]);
  });

  it("one too many is burped back and does not change the belly", () => {
    const b: Belly = { target: 2, ask: null, eaten: 2 };
    const r = feed(b, "apple");
    expect(r.result).toEqual({ type: "tooMany" });
    expect(r.belly).toBe(b);
  });

  it("only the asked kind counts", () => {
    const b: Belly = { target: 3, ask: "apple", eaten: 1 };
    expect(feed(b, "cookie").result).toEqual({ type: "wrongKind" });
    expect(feed(b, "cookie").belly.eaten).toBe(1);
    expect(feed(b, "apple").result).toEqual({ type: "count", n: 2, full: false });
  });
});

describe("stars and struggle", () => {
  it("rewards a clean feed", () => {
    expect(countStars(0)).toBe(3);
    expect(countStars(1)).toBe(2);
    expect(countStars(2)).toBe(2);
    expect(countStars(3)).toBe(1);
  });
  it("struggles at four burps", () => {
    expect(isStruggling(3)).toBe(false);
    expect(isStruggling(4)).toBe(true);
  });
});

describe("words", () => {
  it("speaks numbers and snacks", () => {
    expect(numberWord(1)).toBe("one");
    expect(numberWord(10)).toBe("ten");
    expect(snackName("strawberry", 1)).toBe("strawberry");
    expect(snackName("strawberry", 3)).toBe("strawberries");
    expect(askLine(3, "apple")).toBe("Feed me three apples!");
    expect(askLine(1, "cookie")).toBe("Feed me one cookie!");
    expect(askLine(2, null)).toBe("Feed me two!");
  });
});

describe("dots on the sign", () => {
  it("has exactly n distinct dots inside the box", () => {
    for (let n = 0; n <= 10; n++) {
      const pts = dotLayout(n);
      expect(pts).toHaveLength(n);
      const keys = new Set(pts.map((p) => `${p.x},${p.y}`));
      expect(keys.size).toBe(n);
      for (const p of pts) {
        expect(Math.abs(p.x)).toBeLessThanOrEqual(1);
        expect(Math.abs(p.y)).toBeLessThanOrEqual(1);
      }
    }
  });
  it("uses a ten-frame above six", () => {
    const pts = dotLayout(10);
    expect(pts.filter((p) => p.y < 0)).toHaveLength(5);
    expect(pts.filter((p) => p.y > 0)).toHaveLength(5);
  });
});

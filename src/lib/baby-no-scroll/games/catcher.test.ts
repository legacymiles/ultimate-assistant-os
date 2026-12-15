import { describe, it, expect } from "vitest";
import { GUST_LENGTH, GUST_PERIOD, catcherLevel, caught, gust, isStar, nextKind, slotLayout, starsFor, worth } from "./catcher";

describe("catcherLevel", () => {
  it("clamps any level into 1..10", () => {
    expect(catcherLevel(-3).level).toBe(1);
    expect(catcherLevel(42).level).toBe(10);
    expect(catcherLevel(Number.NaN).level).toBe(1);
  });

  it("level 1 is slow, big, wide and short", () => {
    const one = catcherLevel(1);
    expect(one.goal).toBe(5);
    expect(one.itemScale).toBe(1);
    expect(one.basketWidth).toBeCloseTo(1.5);
    expect(one.fallSpeed).toBeLessThan(0.2);
    expect(one.clouds).toBe(0);
    expect(one.wind).toBe(0);
    expect(one.assist).toBe(1);
  });

  it("gets faster, smaller and longer with every level", () => {
    for (let l = 2; l <= 10; l++) {
      const a = catcherLevel(l - 1);
      const b = catcherLevel(l);
      expect(b.fallSpeed).toBeGreaterThan(a.fallSpeed);
      expect(b.itemScale).toBeLessThan(a.itemScale);
      expect(b.basketWidth).toBeLessThan(a.basketWidth);
      expect(b.spawnEvery).toBeLessThan(a.spawnEvery);
      expect(b.goal).toBeGreaterThanOrEqual(a.goal);
      expect(b.night).toBeGreaterThan(a.night);
    }
  });

  it("adds a new idea at the right levels", () => {
    expect(catcherLevel(2).magnet).toBe(false);
    expect(catcherLevel(3).magnet).toBe(true);
    expect(catcherLevel(3).clouds).toBe(1);
    expect(catcherLevel(3).wind).toBe(0);
    expect(catcherLevel(4).wind).toBeGreaterThan(0);
    expect(catcherLevel(5).rainbowShare).toBe(0);
    expect(catcherLevel(6).rainbowShare).toBeGreaterThan(0);
    expect(catcherLevel(10).goal).toBe(12);
  });
});

describe("what falls", () => {
  it("counts gold as one, rainbow as two, the rest as nothing", () => {
    expect(worth("gold")).toBe(1);
    expect(worth("rainbow")).toBe(2);
    expect(worth("fruit")).toBe(0);
    expect(worth("gift")).toBe(0);
    expect(worth("magnet")).toBe(0);
    expect(isStar("rainbow")).toBe(true);
    expect(isStar("gift")).toBe(false);
  });

  it("never lets three drops in a row go by without a star", () => {
    const cfg = catcherLevel(10);
    for (let i = 0; i < 100; i++) expect(isStar(nextKind(i / 100, cfg, 2))).toBe(true);
  });

  it("never drops a rainbow star before level 6", () => {
    const cfg = catcherLevel(5);
    for (let i = 0; i < 100; i++) expect(nextKind(i / 100, cfg, i % 3)).not.toBe("rainbow");
  });

  it("drops gold most of the time on level 1", () => {
    const cfg = catcherLevel(1);
    let gold = 0;
    for (let i = 0; i < 100; i++) if (nextKind(i / 100, cfg, 0) === "gold") gold++;
    expect(gold).toBeGreaterThanOrEqual(55);
  });

  it("mixes fruit and presents in", () => {
    const cfg = catcherLevel(5);
    const kinds = new Set(Array.from({ length: 100 }, (_, i) => nextKind(i / 100, cfg, 0)));
    expect(kinds.has("fruit")).toBe(true);
    expect(kinds.has("gift")).toBe(true);
  });
});

describe("caught", () => {
  it("catches a drop crossing the rim inside the mouth", () => {
    expect(caught(100, 190, 205, 20, 110, 200, 60)).toBe(true);
  });
  it("is forgiving at the edge of the mouth", () => {
    expect(caught(170, 190, 205, 20, 100, 200, 60)).toBe(true);
    expect(caught(200, 190, 205, 20, 100, 200, 60)).toBe(false);
  });
  it("does not catch a drop that is still above or already below", () => {
    expect(caught(100, 100, 120, 20, 100, 200, 60)).toBe(false);
    expect(caught(100, 260, 280, 20, 100, 200, 60)).toBe(false);
  });
});

describe("gust", () => {
  it("is calm with no wind, before a gust and at the start", () => {
    expect(gust(1, 0)).toBe(0);
    expect(gust(0, 0.1)).toBe(0);
    expect(gust(GUST_PERIOD - GUST_LENGTH - 0.1, 0.1)).toBe(0);
  });
  it("swells to full strength mid-gust and alternates direction", () => {
    const mid = GUST_PERIOD - GUST_LENGTH / 2;
    expect(gust(mid, 0.1)).toBeCloseTo(0.1);
    expect(gust(mid + GUST_PERIOD, 0.1)).toBeCloseTo(-0.1);
  });
});

describe("starsFor", () => {
  it("gives three with few misses, fewer with many, never zero", () => {
    expect(starsFor(0, 5)).toBe(3);
    expect(starsFor(1, 5)).toBe(3);
    expect(starsFor(3, 5)).toBe(2);
    expect(starsFor(30, 5)).toBe(1);
    expect(starsFor(2, 12)).toBe(3);
    expect(starsFor(8, 12)).toBe(2);
  });
});

describe("slotLayout", () => {
  it("wraps the counter after six", () => {
    expect(slotLayout(5)).toEqual({ rows: 1, cols: 5 });
    expect(slotLayout(12)).toEqual({ rows: 2, cols: 6 });
    expect(slotLayout(7)).toEqual({ rows: 2, cols: 6 });
  });
});

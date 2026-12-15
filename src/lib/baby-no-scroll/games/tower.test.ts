import { describe, expect, it } from "vitest";
import { craneX, land, rescueWidth, starsFor, towerLevel } from "./tower";

describe("towerLevel", () => {
  it("clamps any level into 1..10", () => {
    expect(towerLevel(0).level).toBe(1);
    expect(towerLevel(88).level).toBe(10);
    expect(towerLevel(Number.NaN).level).toBe(1);
  });

  it("level 1 is a wide block on a slow crane with plenty of forgiveness", () => {
    const one = towerLevel(1);
    expect(one.goal).toBe(5);
    expect(one.startWidth).toBeCloseTo(0.52);
    expect(one.tricky).toBe(false);
    expect(one.forgive).toBeCloseTo(0.16);
  });

  it("gets narrower, faster and stricter every level", () => {
    for (let l = 2; l <= 10; l++) {
      const a = towerLevel(l - 1);
      const b = towerLevel(l);
      expect(b.startWidth).toBeLessThan(a.startWidth);
      expect(b.swing).toBeGreaterThan(a.swing);
      expect(b.forgive).toBeLessThan(a.forgive);
      expect(b.goal).toBeGreaterThanOrEqual(a.goal);
    }
  });

  it("always leaves some forgiveness, even at level 10", () => {
    expect(towerLevel(10).forgive).toBeGreaterThan(0.03);
  });
});

describe("land", () => {
  const L = towerLevel(5);
  const base = { x: 200, w: 100 };

  it("snaps a near-perfect drop and keeps the full width", () => {
    const r = land({ x: 203, w: 100 }, base, L);
    expect(r.kind).toBe("perfect");
    expect(r.block).toEqual({ x: 200, w: 100 });
    expect(r.offcut).toBeNull();
  });

  it("trims the overhang and hands back an offcut", () => {
    const r = land({ x: 240, w: 100 }, base, L);
    expect(r.kind).not.toBe("perfect");
    expect(r.block.w).toBeCloseTo(60);
    expect(r.offcut).not.toBeNull();
    expect(r.offcut?.w).toBeCloseTo(40);
  });

  it("keeps the kept piece over the block below", () => {
    for (const off of [-45, -20, 18, 38]) {
      const r = land({ x: base.x + off, w: 100 }, base, L);
      // Both edges of what is kept lie within the block underneath.
      expect(r.block.x - r.block.w / 2).toBeGreaterThanOrEqual(base.x - base.w / 2 - 0.001);
      expect(r.block.x + r.block.w / 2).toBeLessThanOrEqual(base.x + base.w / 2 + 0.001);
    }
  });

  it("never loses a block dropped clean off the side", () => {
    const r = land({ x: 600, w: 100 }, base, L);
    expect(r.block.w).toBeGreaterThan(0);
    expect(r.kind).toBe("sliver");
    expect(r.block.x).toBeGreaterThan(base.x);
  });

  it("conserves width: kept plus cut is what fell", () => {
    const r = land({ x: 235, w: 100 }, base, L);
    expect(r.block.w + (r.offcut?.w ?? 0)).toBeCloseTo(100);
  });

  it("is kinder at level 1 than at level 10 about the same wobble", () => {
    const wobble = { x: 212, w: 100 };
    expect(land(wobble, base, towerLevel(1)).kind).toBe("perfect");
    expect(land(wobble, base, towerLevel(10)).kind).not.toBe("perfect");
  });
});

describe("craneX", () => {
  const L = towerLevel(4);

  it("keeps the block on the screen at all times", () => {
    for (let i = 0; i < 400; i++) {
      const x = craneX(i * 0.05, 390, 120, L);
      expect(x).toBeGreaterThanOrEqual(60 - 0.001);
      expect(x).toBeLessThanOrEqual(330 + 0.001);
    }
  });

  it("goes across and comes back", () => {
    const xs = Array.from({ length: 60 }, (_, i) => craneX(i * 0.12, 390, 120, L));
    expect(Math.max(...xs)).toBeGreaterThan(Math.min(...xs) + 60);
  });

  it("handles negative time without jumping off the rails", () => {
    expect(craneX(-3.4, 390, 120, L)).toBeGreaterThanOrEqual(60 - 0.001);
    expect(craneX(-3.4, 390, 120, L)).toBeLessThanOrEqual(330 + 0.001);
  });

  it("stays inside even on a screen barely wider than the block", () => {
    const x = craneX(2, 130, 120, L);
    expect(x).toBeGreaterThanOrEqual(60 - 0.001);
    expect(x).toBeLessThanOrEqual(70 + 0.001);
  });
});

describe("rescueWidth", () => {
  const L = towerLevel(6);
  it("widens a tower that has got too thin", () => {
    expect(rescueWidth(10, 200, L)).toBeGreaterThan(10);
  });
  it("leaves a healthy tower alone", () => {
    expect(rescueWidth(150, 200, L)).toBe(150);
  });
  it("never gives back more than the starting width", () => {
    expect(rescueWidth(30, 50, L)).toBeLessThanOrEqual(50);
  });
});

describe("starsFor", () => {
  it("rewards perfect landings and never leaves 1..3", () => {
    expect(starsFor(8, 10)).toBe(3);
    expect(starsFor(3, 10)).toBe(2);
    expect(starsFor(0, 10)).toBe(1);
    expect(starsFor(-2, 0)).toBe(1);
  });
});

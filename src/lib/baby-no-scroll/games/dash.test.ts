import { describe, expect, it } from "vitest";
import { CLEAR_AT, clears, coinPlan, dashLevel, hurdlePlan, jumpArc, starsFor } from "./dash";

const seq = (xs: number[]) => {
  let i = 0;
  return () => xs[i++ % xs.length];
};

describe("dashLevel", () => {
  it("clamps any level into 1..10", () => {
    expect(dashLevel(0).level).toBe(1);
    expect(dashLevel(50).level).toBe(10);
    expect(dashLevel(Number.NaN).level).toBe(1);
  });

  it("level 1 is short, slow and has nothing tricky in it", () => {
    const one = dashLevel(1);
    expect(one.hurdles).toBe(4);
    expect(one.doubles).toBe(false);
    expect(one.arcs).toBe(false);
    expect(one.jumpTime).toBeCloseTo(0.95);
  });

  it("gets longer, faster and busier every level", () => {
    for (let l = 2; l <= 10; l++) {
      const a = dashLevel(l - 1);
      const b = dashLevel(l);
      expect(b.distance).toBeGreaterThan(a.distance);
      expect(b.speed).toBeGreaterThan(a.speed);
      expect(b.hurdles).toBeGreaterThanOrEqual(a.hurdles);
      expect(b.jumpTime).toBeLessThan(a.jumpTime);
    }
  });

  it("never makes a jump too short to clear an obstacle at that speed", () => {
    for (let l = 1; l <= 10; l++) {
      const L = dashLevel(l);
      // Time spent above the clearing height, times the speed, must cover more
      // than the obstacle is wide (about a tenth of a screen).
      let above = 0;
      for (let i = 0; i < 200; i++) if (jumpArc((i / 200) * L.jumpTime, L.jumpTime) >= CLEAR_AT) above += L.jumpTime / 200;
      expect(above * L.speed).toBeGreaterThan(0.1);
    }
  });
});

describe("jumpArc", () => {
  it("starts and ends on the ground", () => {
    expect(jumpArc(0, 1)).toBe(0);
    expect(jumpArc(1, 1)).toBe(0);
    expect(jumpArc(-1, 1)).toBe(0);
    expect(jumpArc(2, 1)).toBe(0);
  });

  it("reaches the top and comes back, never above 1 or below 0", () => {
    let peak = 0;
    for (let i = 0; i <= 100; i++) {
      const v = jumpArc(i / 100, 1);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1.0001);
      peak = Math.max(peak, v);
    }
    expect(peak).toBeGreaterThan(0.99);
  });

  it("rises faster than it falls, so there is time at the top", () => {
    expect(jumpArc(0.2, 1)).toBeGreaterThan(jumpArc(0.8, 1));
  });

  it("clears only once high enough", () => {
    expect(clears(0)).toBe(false);
    expect(clears(CLEAR_AT)).toBe(true);
    expect(clears(1)).toBe(true);
  });
});

describe("hurdlePlan", () => {
  it("never puts two obstacles closer than one jump's travel", () => {
    for (let l = 1; l <= 10; l++) {
      const L = dashLevel(l);
      const plan = hurdlePlan(L, seq([0.1, 0.9, 0.5, 0.3, 0.7]));
      const minGap = L.jumpTime * L.speed * 1.35;
      for (let i = 1; i < plan.length; i++) {
        expect(plan[i].at - plan[i - 1].at).toBeGreaterThanOrEqual(minGap - 1e-9);
      }
    }
  });

  it("leaves a run-up before the first obstacle and room after the last", () => {
    const L = dashLevel(6);
    const plan = hurdlePlan(L, seq([0.5]));
    expect(plan[0].at).toBeGreaterThan(1);
    expect(plan[plan.length - 1].at).toBeLessThan(L.distance - 0.4);
  });

  it("has no twins before level 5", () => {
    const plan = hurdlePlan(dashLevel(4), seq([0.01]));
    expect(plan.every((p) => !p.twin)).toBe(true);
  });

  it("is in order", () => {
    const plan = hurdlePlan(dashLevel(9), seq([0.2, 0.8, 0.44, 0.61]));
    for (let i = 1; i < plan.length; i++) expect(plan[i].at).toBeGreaterThan(plan[i - 1].at);
  });
});

describe("coinPlan", () => {
  it("lays coins in order along the run", () => {
    const L = dashLevel(7);
    const hurdles = hurdlePlan(L, seq([0.5]));
    const coins = coinPlan(L, hurdles, seq([0.3, 0.8, 0.5]));
    for (let i = 1; i < coins.length; i++) expect(coins[i].at).toBeGreaterThanOrEqual(coins[i - 1].at);
  });

  it("has no arcs before level 3", () => {
    const L = dashLevel(2);
    const coins = coinPlan(L, hurdlePlan(L, seq([0.5])), seq([0.1]));
    expect(coins.every((c) => c.lift === 0)).toBe(true);
  });

  it("puts a lifted coin over an obstacle once arcs are on", () => {
    const L = dashLevel(8);
    const coins = coinPlan(L, hurdlePlan(L, seq([0.5])), seq([0.1]));
    expect(coins.some((c) => c.lift > 0)).toBe(true);
  });
});

describe("starsFor", () => {
  it("gives three only for a clean run with most of the coins", () => {
    expect(starsFor(0, 9, 10)).toBe(3);
    expect(starsFor(0, 2, 10)).toBe(2);
    expect(starsFor(1, 10, 10)).toBe(2);
    expect(starsFor(5, 10, 10)).toBe(1);
  });

  it("always lands in 1..3", () => {
    for (const [s, c, t] of [[-1, -1, 0], [0, 0, 0], [99, 99, 1]] as const) {
      const v = starsFor(s, c, t);
      expect(v).toBeGreaterThanOrEqual(1);
      expect(v).toBeLessThanOrEqual(3);
    }
  });
});

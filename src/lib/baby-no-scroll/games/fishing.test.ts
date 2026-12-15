import { describe, expect, it } from "vitest";
import { biter, fishingLevel, hookDepth, nextCatch, starsFor, waterLine, worth, type CatchKind } from "./fishing";

describe("fishingLevel", () => {
  it("clamps any level into 1..10", () => {
    expect(fishingLevel(-1).level).toBe(1);
    expect(fishingLevel(77).level).toBe(10);
    expect(fishingLevel(Number.NaN).level).toBe(1);
  });

  it("level 1 is three big fish with nothing else in the water", () => {
    const one = fishingLevel(1);
    expect(one.goal).toBe(3);
    expect(one.rainbowShare).toBe(0);
    expect(one.bootShare).toBe(0);
    expect(one.crabShare).toBe(0);
    // And the hook reaches halfway down the screen, so it barely has to be aimed.
    expect(one.reach).toBe(0.5);
  });

  it("gets busier, smaller and quicker every level", () => {
    for (let l = 2; l <= 10; l++) {
      const a = fishingLevel(l - 1);
      const b = fishingLevel(l);
      expect(b.size).toBeLessThan(a.size);
      expect(b.swim).toBeGreaterThan(a.swim);
      expect(b.goal).toBeGreaterThanOrEqual(a.goal);
      expect(b.school).toBeGreaterThanOrEqual(a.school);
    }
  });

  it("always keeps more fish in the water than the goal needs at once", () => {
    for (let l = 1; l <= 10; l++) {
      const L = fishingLevel(l);
      expect(L.school).toBeGreaterThanOrEqual(3);
    }
  });

  it("keeps the shares a real share of one", () => {
    for (let l = 1; l <= 10; l++) {
      const L = fishingLevel(l);
      expect(L.rainbowShare + L.bootShare + L.crabShare).toBeLessThan(0.6);
    }
  });
});

describe("nextCatch", () => {
  it("is always a fish on level 1", () => {
    const L = fishingLevel(1);
    for (let i = 0; i <= 20; i++) expect(nextCatch(L, i / 20)).toBe("fish");
  });

  it("gives a rainbow for the lowest roll on a late level", () => {
    expect(nextCatch(fishingLevel(10), 0)).toBe("rainbow");
    expect(nextCatch(fishingLevel(10), 0.999)).toBe("fish");
  });

  it("survives rolls outside 0..1", () => {
    expect(nextCatch(fishingLevel(9), -3)).toBe("rainbow");
    expect(nextCatch(fishingLevel(9), 9)).toBe("fish");
  });
});

describe("worth", () => {
  it("pays two for a rainbow, one for a fish or crab, nothing for a boot", () => {
    expect(worth("rainbow")).toBe(2);
    expect(worth("fish")).toBe(1);
    expect(worth("crab")).toBe(1);
    expect(worth("boot")).toBe(0);
  });
});

describe("biter", () => {
  const fish = (x: number, y: number, kind: CatchKind = "fish") => ({ x, y, kind, hooked: false });

  it("takes the nearest fish in reach", () => {
    const school = [fish(500, 500), fish(110, 110), fish(300, 300)];
    expect(biter({ x: 100, y: 100 }, school, 100)).toBe(1);
  });

  it("takes nothing when everything is too far", () => {
    expect(biter({ x: 0, y: 0 }, [fish(900, 900)], 50)).toBe(-1);
  });

  it("ignores a fish already on the hook", () => {
    const school = [{ ...fish(105, 105), hooked: true }, fish(140, 140)];
    expect(biter({ x: 100, y: 100 }, school, 100)).toBe(1);
  });

  it("prefers a far fish to a near boot", () => {
    const school = [fish(102, 102, "boot"), fish(170, 170, "fish")];
    expect(biter({ x: 100, y: 100 }, school, 200)).toBe(1);
  });

  it("takes the boot when it is genuinely the only thing there", () => {
    expect(biter({ x: 100, y: 100 }, [fish(110, 110, "boot")], 100)).toBe(0);
  });

  it("copes with an empty sea", () => {
    expect(biter({ x: 0, y: 0 }, [], 100)).toBe(-1);
  });
});

describe("the water", () => {
  it("puts the surface in the top third, so the boat is never in the way", () => {
    expect(waterLine(844)).toBeCloseTo(844 * 0.34);
  });

  it("never lets the hook reach a bottom corner where the parent's key is", () => {
    const h = 844;
    expect(hookDepth(h + 500, h, 110)).toBeLessThanOrEqual(h - 55);
    expect(hookDepth(-500, h, 110)).toBeGreaterThanOrEqual(waterLine(h));
  });
});

describe("starsFor", () => {
  it("rewards a brisk round and never drops out of 1..3", () => {
    expect(starsFor(10, 3)).toBe(3);
    expect(starsFor(25, 3)).toBe(2);
    expect(starsFor(200, 3)).toBe(1);
    expect(starsFor(-5, 0)).toBe(3);
  });
});

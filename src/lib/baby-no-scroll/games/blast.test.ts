import { describe, expect, it } from "vitest";
import {
  blastLevel,
  hits,
  hitsNeeded,
  nextBubble,
  radiusOf,
  rocketX,
  slotLayout,
  splitOffsets,
  starsFor,
  worth,
} from "./blast";

describe("blastLevel", () => {
  it("clamps any level into 1..10", () => {
    expect(blastLevel(-5).level).toBe(1);
    expect(blastLevel(99).level).toBe(10);
    expect(blastLevel(Number.NaN).level).toBe(1);
  });

  it("level 1 is big, slow, few and has nothing tricky in it", () => {
    const one = blastLevel(1);
    expect(one.goal).toBe(6);
    expect(one.drift).toBe(0);
    expect(one.starShare).toBe(0);
    expect(one.bigShare).toBe(0);
    expect(one.toughShare).toBe(0);
    expect(one.fallSpeed).toBeLessThan(0.1);
  });

  it("gets faster, smaller and longer every level", () => {
    for (let l = 2; l <= 10; l++) {
      const a = blastLevel(l - 1);
      const b = blastLevel(l);
      expect(b.fallSpeed).toBeGreaterThan(a.fallSpeed);
      expect(b.size).toBeLessThan(a.size);
      expect(b.spawnEvery).toBeLessThan(a.spawnEvery);
      expect(b.fireEvery).toBeLessThanOrEqual(a.fireEvery);
      expect(b.goal).toBeGreaterThanOrEqual(a.goal);
      expect(b.maxOnScreen).toBeGreaterThanOrEqual(a.maxOnScreen);
    }
  });

  it("never fires so slowly that a bubble can cross unchallenged", () => {
    // Every level must get at least a few bolts out while one bubble falls.
    for (let l = 1; l <= 10; l++) {
      const L = blastLevel(l);
      const secondsToCross = 1 / L.fallSpeed;
      expect(secondsToCross / L.fireEvery).toBeGreaterThan(8);
    }
  });

  it("keeps the shares a real share of one", () => {
    for (let l = 1; l <= 10; l++) {
      const L = blastLevel(l);
      expect(L.starShare + L.toughShare + L.bigShare).toBeLessThan(0.8);
    }
  });
});

describe("nextBubble", () => {
  it("is always plain on level 1, whatever the roll", () => {
    const L = blastLevel(1);
    for (let i = 0; i <= 20; i++) expect(nextBubble(L, i / 20)).toBe("plain");
  });

  it("gives a star for the lowest rolls and plain for the highest", () => {
    const L = blastLevel(10);
    expect(nextBubble(L, 0)).toBe("star");
    expect(nextBubble(L, 0.999)).toBe("plain");
  });

  it("survives rolls outside 0..1", () => {
    const L = blastLevel(8);
    expect(nextBubble(L, -2)).toBe("star");
    expect(nextBubble(L, 5)).toBe("plain");
  });

  it("produces every kind somewhere on a late level", () => {
    const L = blastLevel(10);
    const seen = new Set<string>();
    for (let i = 0; i < 400; i++) seen.add(nextBubble(L, i / 400));
    expect(seen).toEqual(new Set(["star", "tough", "big", "plain"]));
  });
});

describe("worth and toughness", () => {
  it("pays three for a star and one for everything else", () => {
    expect(worth("star")).toBe(3);
    expect(worth("plain")).toBe(1);
    expect(worth("big")).toBe(1);
    expect(worth("tough")).toBe(1);
  });

  it("only a tough bubble takes more than one bolt", () => {
    const L = blastLevel(6);
    expect(hitsNeeded("plain", L)).toBe(1);
    expect(hitsNeeded("star", L)).toBe(1);
    expect(hitsNeeded("big", L)).toBe(1);
    expect(hitsNeeded("tough", L)).toBe(2);
    expect(hitsNeeded("tough", blastLevel(9))).toBe(3);
  });
});

describe("radiusOf", () => {
  it("makes a big bubble biggest and a star smallest", () => {
    const L = blastLevel(5);
    const big = radiusOf("big", L, 390, 844);
    const plain = radiusOf("plain", L, 390, 844);
    const star = radiusOf("star", L, 390, 844);
    expect(big).toBeGreaterThan(plain);
    expect(star).toBeLessThan(plain);
  });

  it("scales with the screen's short side, so a tablet is not a wall of bubbles", () => {
    const L = blastLevel(1);
    expect(radiusOf("plain", L, 390, 844)).toBeCloseTo(390 * L.size);
    expect(radiusOf("plain", L, 1180, 820)).toBeCloseTo(820 * L.size);
  });
});

describe("hits", () => {
  const bubble = { x: 100, y: 100, r: 30 };
  it("counts a bolt inside the bubble", () => {
    expect(hits({ x: 100, y: 100 }, bubble, 4)).toBe(true);
    expect(hits({ x: 120, y: 100 }, bubble, 4)).toBe(true);
  });

  it("is generous at the rim but not absurd", () => {
    // Just outside the circle still counts; a whole bubble away does not.
    expect(hits({ x: 100 + 33, y: 100 }, bubble, 4)).toBe(true);
    expect(hits({ x: 100 + 70, y: 100 }, bubble, 4)).toBe(false);
  });

  it("misses cleanly on the other side of the screen", () => {
    expect(hits({ x: 10, y: 600 }, bubble, 4)).toBe(false);
  });
});

describe("rocketX", () => {
  it("follows the finger in the middle of the screen", () => {
    expect(rocketX(200, 390, 80, 110)).toBe(200);
  });

  it("never lets the rocket under a corner where the parent's key lives", () => {
    expect(rocketX(0, 390, 80, 110)).toBe(110);
    expect(rocketX(390, 390, 80, 110)).toBe(280);
  });

  it("centres rather than breaking when the screen is too narrow for the rule", () => {
    expect(rocketX(10, 150, 80, 110)).toBe(75);
  });
});

describe("slotLayout", () => {
  it("fits every slot between the two top corners", () => {
    const L = blastLevel(10);
    const { x0, step, r } = slotLayout(L.goal, 390, 110);
    expect(x0 - r).toBeGreaterThanOrEqual(110 - step / 2);
    const last = x0 + step * (L.goal - 1);
    expect(last + r).toBeLessThanOrEqual(390 - 110 + step / 2 + 0.001);
  });

  it("never divides by zero on a silly goal", () => {
    expect(slotLayout(0, 390, 110).step).toBeGreaterThan(0);
    expect(slotLayout(-4, 390, 110).step).toBeGreaterThan(0);
  });
});

describe("starsFor", () => {
  it("gives three for a clean round and one for a messy one", () => {
    expect(starsFor(0, 10)).toBe(3);
    expect(starsFor(2, 10)).toBe(3);
    expect(starsFor(5, 10)).toBe(2);
    expect(starsFor(20, 10)).toBe(1);
  });

  it("always lands in 1..3, whatever it is given", () => {
    for (const [m, g] of [[-5, 0], [0, 0], [1e6, 1]] as const) {
      const s = starsFor(m, g);
      expect(s).toBeGreaterThanOrEqual(1);
      expect(s).toBeLessThanOrEqual(3);
    }
  });
});

describe("splitOffsets", () => {
  it("sends the two halves opposite ways, balanced", () => {
    const [a, b] = splitOffsets(40);
    expect(a.dx).toBeLessThan(0);
    expect(b.dx).toBeGreaterThan(0);
    expect(a.dx + b.dx).toBeCloseTo(0);
    expect(a.vx + b.vx).toBeCloseTo(0);
  });
});

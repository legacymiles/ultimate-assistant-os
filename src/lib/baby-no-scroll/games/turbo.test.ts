import { describe, it, expect } from "vitest";
import {
  CLEAR_START,
  LANES,
  ROAD_RANGE,
  SPLIT_GAP,
  TAIL,
  buildTrack,
  gapHalf,
  inGap,
  isObstacle,
  pickCar,
  pickTrack,
  starsFor,
  turboLevel,
  xRange,
} from "./turbo";

describe("turboLevel", () => {
  it("clamps any level into 1..10", () => {
    expect(turboLevel(0).level).toBe(1);
    expect(turboLevel(99).level).toBe(10);
    expect(turboLevel(Number.NaN).level).toBe(1);
  });

  it("gets longer, faster and curvier as levels go up", () => {
    for (let l = 2; l <= 10; l++) {
      const a = turboLevel(l - 1);
      const b = turboLevel(l);
      expect(b.length).toBeGreaterThan(a.length);
      expect(b.speed).toBeGreaterThan(a.speed);
      expect(b.maxCurve).toBeGreaterThan(a.maxCurve);
      expect(b.obstacleDensity).toBeGreaterThanOrEqual(a.obstacleDensity);
    }
  });

  it("adds a new idea at the right levels", () => {
    expect(turboLevel(1).obstacleKinds).toEqual(["cone"]);
    expect(turboLevel(2).obstacleKinds).toContain("puddle");
    expect(turboLevel(3).obstacleKinds).toContain("turtle");
    expect(turboLevel(3).rival).toBe(false);
    expect(turboLevel(4).rival).toBe(true);
    expect(turboLevel(6).splits).toBe(0);
    expect(turboLevel(7).splits).toBe(1);
    expect(turboLevel(10).splits).toBe(2);
  });

  it("is kindest at level 1: no drift, wide pickups, a helping hand", () => {
    const one = turboLevel(1);
    expect(one.drift).toBe(0);
    expect(one.assist).toBe(1);
    expect(one.pickupTol).toBeGreaterThan(turboLevel(10).pickupTol);
    expect(one.hitTol).toBeLessThan(turboLevel(10).hitTol);
  });

  it("keeps the rival beatable", () => {
    for (let l = 4; l <= 10; l++) expect(turboLevel(l).rivalSpeed).toBeLessThan(0.95);
  });
});

describe("buildTrack", () => {
  it("is deterministic for a seed", () => {
    const cfg = turboLevel(5);
    expect(buildTrack(cfg, 42)).toEqual(buildTrack(cfg, 42));
  });

  it("has a flag, a tail and arrays the right size", () => {
    const cfg = turboLevel(3);
    const t = buildTrack(cfg, 1);
    expect(t.finish).toBe(cfg.length);
    expect(t.total).toBe(cfg.length + TAIL);
    expect(t.curve).toHaveLength(t.total);
    expect(t.split).toHaveLength(t.total);
  });

  it("keeps the start clear and every item before the flag", () => {
    for (let seed = 1; seed < 30; seed++) {
      for (const l of [1, 5, 10]) {
        const t = buildTrack(turboLevel(l), seed);
        for (const it of t.items) {
          expect(it.seg).toBeGreaterThanOrEqual(CLEAR_START);
          expect(it.seg).toBeLessThan(t.finish);
        }
        for (let z = 0; z < CLEAR_START; z++) expect(t.curve[z]).toBe(0);
      }
    }
  });

  it("puts stars on every track and only allowed obstacles", () => {
    for (let seed = 1; seed < 20; seed++) {
      for (let l = 1; l <= 10; l++) {
        const cfg = turboLevel(l);
        const t = buildTrack(cfg, seed);
        expect(t.items.filter((i) => i.kind === "star").length).toBeGreaterThanOrEqual(6);
        for (const it of t.items) if (isObstacle(it.kind)) expect(cfg.obstacleKinds).toContain(it.kind);
      }
    }
  });

  it("level 1 is gentle: few obstacles, soft curves", () => {
    const cfg = turboLevel(1);
    const t = buildTrack(cfg, 7);
    const obstacles = t.items.filter((i) => isObstacle(i.kind));
    expect(obstacles.length).toBeGreaterThanOrEqual(2);
    expect(obstacles.length).toBeLessThanOrEqual(5);
    expect(Math.max(...t.curve.map(Math.abs))).toBeLessThanOrEqual(cfg.maxCurve + 1e-9);
  });

  it("never puts two obstacles on the same stretch, so a lane is always open", () => {
    for (let seed = 1; seed < 30; seed++) {
      const t = buildTrack(turboLevel(10), seed);
      const obs = t.items.filter((i) => isObstacle(i.kind));
      for (let i = 1; i < obs.length; i++) expect(obs[i].seg - obs[i - 1].seg).toBeGreaterThanOrEqual(9);
    }
  });

  it("never puts an obstacle on a pickup", () => {
    for (let seed = 1; seed < 30; seed++) {
      const t = buildTrack(turboLevel(8), seed);
      const obs = t.items.filter((i) => isObstacle(i.kind));
      const picks = t.items.filter((i) => !isObstacle(i.kind));
      for (const o of obs) {
        for (const p of picks) {
          const clash = Math.abs(o.seg - p.seg) <= 4 && Math.abs(o.x - p.x) < 0.3;
          expect(clash).toBe(false);
        }
      }
    }
  });

  it("plain-road items sit in lanes; fork items sit on a fork, never on the grass", () => {
    for (let seed = 1; seed < 15; seed++) {
      const t = buildTrack(turboLevel(9), seed);
      for (const it of t.items) {
        const s = t.split[it.seg];
        if (s === 0) {
          if (it.kind !== "turtle") expect(LANES as readonly number[]).toContain(it.x);
        } else {
          expect(inGap(it.x, s)).toBe(false);
          expect(Math.abs(it.x)).toBeLessThanOrEqual(xRange(s));
        }
      }
    }
  });

  it("has no curve inside a fork and the forks open fully", () => {
    const t = buildTrack(turboLevel(10), 3);
    expect(Math.max(...t.split)).toBe(1);
    for (let z = 0; z < t.total; z++) if (t.split[z] > 0) expect(t.curve[z]).toBe(0);
  });

  it("keeps scenery off the road", () => {
    const t = buildTrack(turboLevel(9), 11);
    for (const d of t.decor) {
      const s = t.split[d.seg];
      const edge = s > 0 ? SPLIT_GAP * s + 0.9 : 1;
      expect(Math.abs(d.x)).toBeGreaterThan(edge);
    }
  });
});

describe("driving rules", () => {
  it("widens the range on a fork and opens a gap in the middle", () => {
    expect(xRange(0)).toBe(ROAD_RANGE);
    expect(xRange(1)).toBeCloseTo(SPLIT_GAP + ROAD_RANGE);
    expect(gapHalf(0.3)).toBe(0);
    expect(gapHalf(1)).toBeCloseTo(SPLIT_GAP - 0.9);
    expect(inGap(0, 1)).toBe(true);
    expect(inGap(SPLIT_GAP, 1)).toBe(false);
    expect(inGap(0, 0)).toBe(false);
  });
});

describe("starsFor", () => {
  it("scores by stars collected", () => {
    expect(starsFor(10, 10)).toBe(3);
    expect(starsFor(7, 10)).toBe(3);
    expect(starsFor(5, 10)).toBe(2);
    expect(starsFor(1, 10)).toBe(1);
    expect(starsFor(0, 0)).toBe(3);
  });

  it("a lost race caps at two and never takes away the last star", () => {
    expect(starsFor(10, 10, "lost")).toBe(2);
    expect(starsFor(0, 10, "lost")).toBe(1);
    expect(starsFor(10, 10, "won")).toBe(3);
  });
});

describe("picking the car and the world", () => {
  it("drives the best unlocked car", () => {
    expect(pickCar(0)).toBe("bubble-car");
    expect(pickCar(3)).toBe("fire-truck");
    expect(pickCar(1000)).toBe("rocket");
  });

  it("opens on the newest world and walks through the rest", () => {
    expect(pickTrack(0, 1)).toBe("beach");
    expect(pickTrack(0, 2)).toBe("meadow");
    expect(pickTrack(1000, 1)).toBe("space");
    const seen = new Set(Array.from({ length: 6 }, (_, i) => pickTrack(1000, i + 1)));
    expect(seen.size).toBe(6);
  });
});

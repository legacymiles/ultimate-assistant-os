import { describe, expect, it } from "vitest";
import { at, buildTrack, placeAlong, project, raceLevel, raceStars, steer } from "./race";

describe("raceLevel", () => {
  it("starts gentle and gets harder", () => {
    const one = raceLevel(1);
    const ten = raceLevel(10);
    expect(one.tapAssist).toBe(true);
    expect(one.pickups).toBe(0);
    expect(one.cow).toBe(false);
    expect(ten.waves).toBeGreaterThan(one.waves);
    expect(ten.tolerance).toBeLessThan(one.tolerance);
    expect(ten.cow).toBe(true);
    // Kids start further along than toddlers.
    expect(raceLevel(1, "kid").waves).toBeGreaterThan(one.waves);
  });
});

describe("buildTrack", () => {
  for (const [w, h] of [
    [390, 844],
    [1280, 800],
  ] as const) {
    it(`stays on screen and out of the corners at ${w}×${h}`, () => {
      for (let lv = 1; lv <= 10; lv++) {
        const t = buildTrack(w, h, raceLevel(lv), lv);
        for (const p of t.pts) {
          expect(p.x).toBeGreaterThanOrEqual(0);
          expect(p.x).toBeLessThanOrEqual(w);
          expect(p.y).toBeGreaterThanOrEqual(0);
          expect(p.y).toBeLessThanOrEqual(h);
          const inCorner = (p.x < 110 || p.x > w - 110) && (p.y < 110 || p.y > h - 110);
          expect(inCorner).toBe(false);
        }
        expect(t.total).toBeGreaterThan(Math.max(w, h) * 0.5);
      }
    });
  }

  it("runs bottom to top on a portrait phone", () => {
    const t = buildTrack(390, 844, raceLevel(1));
    expect(t.pts[0].y).toBeGreaterThan(t.pts[t.pts.length - 1].y);
  });
});

describe("steering", () => {
  const t = buildTrack(390, 844, raceLevel(4), 3);
  it("slides the car along the road under a finger that is merely near it", () => {
    const target = at(t, 300).p;
    const s = steer(t, 250, { x: target.x + 40, y: target.y }, 100);
    expect(s).not.toBeNull();
    expect(Math.abs((s as number) - 300)).toBeLessThan(45);
  });

  it("ignores a finger far from the road", () => {
    const p = at(t, 300).p;
    expect(steer(t, 250, { x: p.x + 400, y: p.y }, 100)).toBeNull();
  });

  it("never jumps far ahead past the window", () => {
    const end = at(t, t.total).p;
    const s = steer(t, 0, end, 10_000);
    expect(s as number).toBeLessThanOrEqual(Math.max(160, t.total * 0.22) + 1);
  });

  it("project reports the distance to the road", () => {
    const p = at(t, 200).p;
    expect(project(t, p, 0, t.total).off).toBeLessThan(1);
  });
});

describe("placeAlong and stars", () => {
  it("spaces pickups between start and finish", () => {
    const xs = placeAlong(1000, 4);
    expect(xs).toHaveLength(4);
    expect(xs[0]).toBeGreaterThan(180);
    expect(xs[3]).toBeLessThan(860);
  });
  it("gives 3 stars to a clean drive and never fewer than 1", () => {
    expect(raceStars(0, 0, 0)).toBe(3);
    expect(raceStars(6, 0, 0)).toBe(2);
    expect(raceStars(50, 0, 0)).toBe(1);
    expect(raceStars(6, 3, 3)).toBe(3);
  });
});

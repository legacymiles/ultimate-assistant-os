import { describe, expect, it } from "vitest";
import {
  PICTURES,
  ROTS,
  extent,
  fits,
  fitsTurned,
  lookalikes,
  packTray,
  planShapes,
  shapeSpec,
  shapeStars,
  turn,
  type ShapeGeom,
} from "./shapes";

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

const g = (kind: ShapeGeom["kind"], w: number, h: number, rot: ShapeGeom["rot"] = 0, mirror = false): ShapeGeom => ({ kind, w, h, rot, mirror });

describe("fits", () => {
  it("a square fits at every quarter turn", () => {
    for (const r of ROTS) expect(fits(g("rect", 2, 2, r), g("rect", 2, 2), true)).toBe(true);
  });

  it("a long rectangle fits at 0 and 180 only", () => {
    expect(fits(g("rect", 3, 1, 180), g("rect", 3, 1), true)).toBe(true);
    expect(fits(g("rect", 3, 1, 90), g("rect", 3, 1), true)).toBe(false);
    // …but a turned one fits a slot that is turned too.
    expect(fits(g("rect", 3, 1, 90), g("rect", 1, 3), true)).toBe(true);
  });

  it("a circle fits any turn, an oval is not a circle", () => {
    for (const r of ROTS) expect(fits(g("ellipse", 2, 2, r), g("ellipse", 2, 2), true)).toBe(true);
    expect(fits(g("ellipse", 2.8, 1.6), g("ellipse", 2, 2), true)).toBe(false);
  });

  it("a triangle only fits pointing the right way", () => {
    expect(fits(g("triangle", 2, 2, 0), g("triangle", 2, 2), true)).toBe(true);
    expect(fits(g("triangle", 2, 2, 180), g("triangle", 2, 2), true)).toBe(false);
    expect(fitsTurned(g("triangle", 2, 2, 180), g("triangle", 2, 2), true)).toBe(true);
  });

  it("a right triangle never fits its own mirror image when mirrors matter", () => {
    const slot = g("rtri", 1.3, 2.0, 0, true);
    for (const r of ROTS) expect(fits(g("rtri", 1.3, 2.0, r, false), slot, true)).toBe(false);
    // Before level 8 the mirror is forgiven.
    expect(fits(g("rtri", 1.3, 2.0, 0, false), slot, false)).toBe(true);
  });

  it("different kinds never fit", () => {
    expect(fits(g("rect", 2, 2), g("ellipse", 2, 2), false)).toBe(false);
    expect(fits(g("triangle", 2, 2), g("rtri", 2, 2), false)).toBe(false);
  });

  it("turn wraps", () => {
    expect(turn(270)).toBe(0);
    expect(turn(0)).toBe(90);
  });
});

describe("pictures", () => {
  it("keep every slot inside the picture box", () => {
    for (const p of PICTURES) {
      for (const s of p.slots) {
        const e = extent(s);
        expect(s.x - e.w / 2).toBeGreaterThanOrEqual(-0.01);
        expect(s.x + e.w / 2).toBeLessThanOrEqual(p.W + 0.01);
        expect(s.y - e.h / 2).toBeGreaterThanOrEqual(-0.01);
        expect(s.y + e.h / 2).toBeLessThanOrEqual(p.H + 0.01);
      }
      expect(p.min).toBeLessThanOrEqual(p.slots.length);
    }
  });

  it("can build a picture for every level and age", () => {
    for (let level = 1; level <= 10; level++) {
      for (const age of ["toddler", "kid"] as const) {
        const spec = shapeSpec(level, age);
        expect(PICTURES.some((p) => p.min <= spec.pieces[1] && p.slots.length >= spec.pieces[0])).toBe(true);
      }
    }
  });
});

describe("shapeSpec", () => {
  it("level 1 is two tinted, unturned pieces with a huge snap", () => {
    const s = shapeSpec(1);
    expect(s.pieces).toEqual([2, 2]);
    expect(s.distractors).toBe(0);
    expect(s.turned).toBe(0);
    expect(s.canTurn).toBe(false);
    expect(s.tinted).toBe(true);
    expect(s.snap).toBeGreaterThanOrEqual(0.95);
  });

  it("turning arrives at 5, mirrors at 8, 7 pieces at 10", () => {
    expect(shapeSpec(4).canTurn).toBe(false);
    expect(shapeSpec(5).canTurn).toBe(true);
    expect(shapeSpec(7).strictMirror).toBe(false);
    expect(shapeSpec(8).strictMirror).toBe(true);
    expect(shapeSpec(10).pieces).toEqual([7, 7]);
    for (let l = 1; l <= 10; l++) expect(shapeSpec(l).snap).toBeGreaterThanOrEqual(0.6);
  });

  it("a kid starts two levels in", () => {
    expect(shapeSpec(1, "kid").level).toBe(3);
    expect(shapeSpec(9, "kid").level).toBe(10);
  });
});

describe("planShapes", () => {
  it("every real piece fits its slot once turned, and every slot has a piece", () => {
    for (let level = 1; level <= 10; level++) {
      for (let seed = 1; seed <= 30; seed++) {
        const r = planShapes(level, "toddler", seeded(seed * 13 + level));
        const k = r.slots.length;
        expect(k).toBeGreaterThanOrEqual(r.spec.pieces[0]);
        expect(k).toBeLessThanOrEqual(r.spec.pieces[1]);
        const real = r.pieces.filter((p) => p.slot !== null);
        expect(real.length).toBe(k);
        for (const p of real) {
          const slot = r.slots[p.slot ?? -1];
          expect(fitsTurned(p, slot, r.spec.strictMirror)).toBe(true);
          // Without the turn mechanic, pieces arrive ready to drop.
          if (!r.spec.canTurn) expect(fits(p, slot, r.spec.strictMirror)).toBe(true);
        }
      }
    }
  });

  it("starts the right number of pieces turned (when the picture allows)", () => {
    for (let level = 5; level <= 10; level++) {
      const r = planShapes(level, "toddler", seeded(level * 99));
      const turned = r.pieces.filter((p) => p.slot !== null && !fits(p, r.slots[p.slot], r.spec.strictMirror));
      expect(turned.length).toBeGreaterThan(0);
      expect(turned.length).toBeLessThanOrEqual(r.spec.turned);
    }
  });

  it("distractors never fit any slot, whatever their turn", () => {
    for (let level = 1; level <= 10; level++) {
      for (let seed = 1; seed <= 30; seed++) {
        const r = planShapes(level, "toddler", seeded(seed * 7 + level * 3));
        const extras = r.pieces.filter((p) => p.slot === null);
        expect(extras.length).toBeLessThanOrEqual(r.spec.distractors);
        if (r.spec.distractors > 0) expect(extras.length).toBeGreaterThan(0);
        for (const d of extras) for (const s of r.slots) expect(fitsTurned(d, s, r.spec.strictMirror)).toBe(false);
      }
    }
  });

  it("uses mirror-image distractors at mirror levels when the picture has a lone right triangle", () => {
    let sawMirror = false;
    for (let seed = 1; seed <= 200 && !sawMirror; seed++) {
      const r = planShapes(9, "toddler", seeded(seed));
      if (r.picture.id !== "boat") continue;
      sawMirror = r.pieces.some((p) => p.slot === null && p.kind === "rtri" && r.slots.some((s) => s.kind === "rtri" && s.w === p.w && s.h === p.h && s.mirror !== p.mirror));
    }
    expect(sawMirror).toBe(true);
  });

  it("avoids the picture it was asked to avoid", () => {
    for (let seed = 1; seed <= 30; seed++) expect(planShapes(1, "toddler", seeded(seed), "house").picture.id).not.toBe("house");
  });

  it("lookalikes are not the shape itself", () => {
    for (const p of PICTURES)
      for (const s of p.slots) for (const l of lookalikes(s, true)) expect(fits(l, s, true)).toBe(false);
  });
});

describe("shapeStars", () => {
  it("rewards a clean build", () => {
    expect(shapeStars(0)).toBe(3);
    expect(shapeStars(1)).toBe(2);
    expect(shapeStars(4)).toBe(1);
  });
});

describe("packTray", () => {
  it("fits boxes inside the rect without overlap", () => {
    const sizes = [
      { w: 100, h: 80 },
      { w: 60, h: 120 },
      { w: 90, h: 90 },
      { w: 40, h: 40 },
    ];
    const rect = { x: 10, y: 20, w: 260, h: 260 };
    const pts = packTray(sizes, rect, 10);
    expect(pts).not.toBeNull();
    if (!pts) return;
    pts.forEach((p, i) => {
      expect(p.x - sizes[i].w / 2).toBeGreaterThanOrEqual(rect.x - 0.01);
      expect(p.x + sizes[i].w / 2).toBeLessThanOrEqual(rect.x + rect.w + 0.01);
      expect(p.y - sizes[i].h / 2).toBeGreaterThanOrEqual(rect.y - 0.01);
      expect(p.y + sizes[i].h / 2).toBeLessThanOrEqual(rect.y + rect.h + 0.01);
    });
    for (let i = 0; i < pts.length; i++)
      for (let j = i + 1; j < pts.length; j++) {
        const ox = Math.abs(pts[i].x - pts[j].x) < (sizes[i].w + sizes[j].w) / 2;
        const oy = Math.abs(pts[i].y - pts[j].y) < (sizes[i].h + sizes[j].h) / 2;
        expect(ox && oy).toBe(false);
      }
  });

  it("says no when it cannot fit", () => {
    expect(packTray([{ w: 300, h: 50 }], { x: 0, y: 0, w: 200, h: 200 }, 4)).toBeNull();
    expect(packTray([{ w: 150, h: 150 }, { w: 150, h: 150 }], { x: 0, y: 0, w: 200, h: 200 }, 4)).toBeNull();
  });
});

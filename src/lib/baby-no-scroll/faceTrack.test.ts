import { describe, expect, it } from "vitest";
import { FaceTracks, OneEuro, coverMap, faceAt, poseFromLandmarks, type Landmark, type RawPose } from "./faceTrack";

const pose = (cx: number, cy: number, size = 200): RawPose => ({
  cx,
  cy,
  size,
  roll: 0,
  yaw: 0,
  mouth: 0,
  geo: { eyeL: { x: -0.2, y: 0 }, eyeR: { x: 0.2, y: 0 }, nose: { x: 0, y: 0.1 }, mouth: { x: 0, y: 0.3 } },
});

describe("coverMap", () => {
  it("centres and mirrors a 4:3 video covering a portrait phone", () => {
    const c = coverMap(0.5, 0.5, 640, 480, 390, 844, true);
    expect(c.x).toBeCloseTo(195);
    expect(c.y).toBeCloseTo(422);
    // A point on the video's left lands on the screen's right when mirrored.
    expect(coverMap(0.4, 0.5, 640, 480, 390, 844, true).x).toBeGreaterThan(195);
    expect(coverMap(0.4, 0.5, 640, 480, 390, 844, false).x).toBeLessThan(195);
  });
});

describe("poseFromLandmarks", () => {
  it("reads centre, size, roll and an open mouth", () => {
    const lm: Landmark[] = Array.from({ length: 478 }, () => ({ x: 0.5, y: 0.5 }));
    lm[10] = { x: 0.5, y: 0.3 };
    lm[152] = { x: 0.5, y: 0.7 };
    lm[33] = { x: 0.42, y: 0.45 };
    lm[263] = { x: 0.58, y: 0.45 };
    lm[1] = { x: 0.5, y: 0.52 };
    lm[13] = { x: 0.5, y: 0.6 };
    lm[14] = { x: 0.5, y: 0.66 };
    const p = poseFromLandmarks(lm, 640, 640, 600, 600, true)!;
    expect(p.cx).toBeCloseTo(300);
    expect(p.cy).toBeCloseTo(300);
    expect(p.size).toBeCloseTo(240 * 1.12);
    expect(Math.abs(p.roll)).toBeLessThan(1e-6);
    expect(p.mouth).toBeGreaterThan(0.5);
    expect(p.geo.eyeL.x).toBeLessThan(0);
    expect(p.geo.eyeR.x).toBeGreaterThan(0);
  });

  it("returns null for an incomplete mesh", () => {
    expect(poseFromLandmarks([{ x: 0, y: 0 }], 1, 1, 1, 1)).toBeNull();
  });
});

describe("OneEuro", () => {
  it("passes a big fast move almost straight through but calms a jitter", () => {
    const f = new OneEuro(1.4, 0.012);
    f.filter(0, 1 / 30);
    const moved = f.filter(300, 1 / 30);
    expect(moved).toBeGreaterThan(200);
    const g = new OneEuro(1.4, 0.012);
    g.filter(100, 1 / 30);
    const jit = g.filter(102, 1 / 30);
    expect(Math.abs(jit - 100)).toBeLessThan(1);
  });
});

describe("FaceTracks", () => {
  it("keeps each face's identity and slot when detections come back in a different order", () => {
    const ft = new FaceTracks();
    const a = ft.update([pose(100, 300), pose(500, 300)], 0);
    const byX = (ts: typeof a) => [...ts].sort((p, q) => p.pose.cx - q.pose.cx);
    const [left, right] = byX(a);
    const b = ft.update([pose(505, 302), pose(98, 299)], 33);
    const [left2, right2] = byX(b);
    expect(left2.id).toBe(left.id);
    expect(right2.id).toBe(right.id);
    expect(left2.slot).toBe(left.slot);
    expect(right2.slot).toBe(right.slot);
  });

  it("one face leaving never changes the other's track or lens", () => {
    const ft = new FaceTracks({ grace: 300 });
    const first = ft.update([pose(100, 300), pose(500, 300)], 0);
    const stay = first.find((t) => t.pose.cx > 300)!;
    let now = 0;
    let list = first;
    for (let i = 0; i < 20; i++) {
      now += 33;
      list = ft.update([pose(500, 300)], now);
    }
    expect(list).toHaveLength(1);
    expect(list[0].id).toBe(stay.id);
    expect(list[0].slot).toBe(stay.slot);
    expect(list[0].seen).toBe(1);
  });

  it("a newcomer takes the lowest free slot and does not disturb anyone", () => {
    const ft = new FaceTracks();
    const one = ft.update([pose(300, 300)], 0);
    const two = ft.update([pose(300, 300), pose(700, 300)], 33);
    const old = two.find((t) => t.id === one[0].id)!;
    expect(old.slot).toBe(one[0].slot);
    expect(two.find((t) => t.id !== one[0].id)!.slot).not.toBe(old.slot);
  });

  it("holds a briefly occluded face through the grace period", () => {
    const ft = new FaceTracks({ grace: 500 });
    const a = ft.update([pose(300, 300)], 0);
    ft.update([], 200);
    const back = ft.update([pose(310, 300)], 300);
    expect(back[0].id).toBe(a[0].id);
  });

  it("attaches within a few frames", () => {
    const ft = new FaceTracks();
    let list = ft.update([pose(300, 300)], 0);
    list = ft.update([pose(300, 300)], 33);
    list = ft.update([pose(300, 300)], 66);
    list = ft.update([pose(300, 300)], 99);
    expect(list[0].seen).toBe(1);
  });

  it("faceAt finds the tapped face", () => {
    const ft = new FaceTracks();
    let list = ft.update([pose(100, 300), pose(500, 300)], 0);
    for (let i = 1; i < 5; i++) list = ft.update([pose(100, 300), pose(500, 300)], i * 33);
    expect(faceAt(list, 510, 290)?.pose.cx).toBeGreaterThan(400);
    expect(faceAt(list, 300, 700)).toBeNull();
  });
});

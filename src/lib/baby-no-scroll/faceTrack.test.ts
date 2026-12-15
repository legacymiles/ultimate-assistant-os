import { describe, expect, it } from "vitest";
import {
  FaceTracks,
  LEAP_CAP,
  OneEuro,
  PREDICT_CAP,
  PREDICT_LEAD,
  coverMap,
  faceAt,
  poseFromLandmarks,
  predictPose,
  type Landmark,
  type RawPose,
} from "./faceTrack";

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

// ---------------------------------------------------------------------------
// Prediction — "the magnet". A pose is always a frame or two old by the time
// it is drawn; these tests pin down that it is carried forward, and that it
// can never be carried somewhere silly.
// ---------------------------------------------------------------------------

describe("OneEuro velocity", () => {
  it("reports roughly the speed it is being fed", () => {
    const f = new OneEuro(2.2, 0.02);
    let x = 0;
    f.filter(x, 1 / 30);
    for (let i = 0; i < 40; i++) {
      x += 10; // 10 px per frame at 30 fps = 300 px/s
      f.filter(x, 1 / 30);
    }
    expect(f.velocity()).toBeGreaterThan(150);
    expect(f.velocity()).toBeLessThan(450);
  });

  it("is zero for a value that never moves", () => {
    const f = new OneEuro();
    for (let i = 0; i < 20; i++) f.filter(7, 1 / 30);
    expect(Math.abs(f.velocity())).toBeLessThan(1e-6);
  });

  it("is reset along with the filter", () => {
    const f = new OneEuro();
    f.filter(0, 1 / 30);
    f.filter(100, 1 / 30);
    expect(f.velocity()).not.toBe(0);
    f.reset();
    expect(f.velocity()).toBe(0);
  });
});

describe("predictPose", () => {
  const still = { pose: pose(100, 100), vel: { cx: 0, cy: 0, size: 0, roll: 0 }, at: 1000 };

  it("leaves a still face exactly where it is", () => {
    const p = predictPose(still, 1050);
    expect(p.cx).toBeCloseTo(100);
    expect(p.cy).toBeCloseTo(100);
    expect(p.size).toBeCloseTo(still.pose.size);
  });

  it("carries a moving face forward by velocity x time", () => {
    const tr = { pose: pose(100, 100), vel: { cx: 200, cy: 0, size: 0, roll: 0 }, at: 1000 };
    // 40 ms old + the 35 ms lead = 75 ms of 200 px/s = 15 px.
    const p = predictPose(tr, 1040);
    expect(p.cx).toBeCloseTo(100 + 200 * (0.04 + PREDICT_LEAD), 4);
    expect(p.cy).toBeCloseTo(100);
  });

  it("predicts further the staler the pose is", () => {
    const tr = { pose: pose(100, 100), vel: { cx: 200, cy: 0, size: 0, roll: 0 }, at: 1000 };
    expect(predictPose(tr, 1030).cx).toBeGreaterThan(predictPose(tr, 1010).cx);
  });

  it("stops predicting past the cap, however stale the pose", () => {
    const tr = { pose: pose(100, 100), vel: { cx: 200, cy: 0, size: 0, roll: 0 }, at: 1000 };
    const far = predictPose(tr, 9000);
    expect(far.cx).toBeCloseTo(100 + 200 * PREDICT_CAP, 4);
  });

  it("never moves a lens more than a third of a face, however wild the reading", () => {
    const tr = { pose: pose(100, 100, 200), vel: { cx: 99999, cy: 99999, size: 0, roll: 0 }, at: 1000 };
    const p = predictPose(tr, 1030);
    expect(Math.hypot(p.cx - 100, p.cy - 100)).toBeCloseTo(200 * LEAP_CAP, 4);
  });

  it("keeps the face a sane size and holds everything it does not predict", () => {
    const tr = {
      pose: { ...pose(100, 100, 200), mouth: 0.42, yaw: 0.3 },
      vel: { cx: 0, cy: 0, size: -99999, roll: 99 },
      at: 1000,
    };
    const p = predictPose(tr, 1030);
    expect(p.size).toBeGreaterThan(0);
    expect(p.size).toBeCloseTo(200 * 0.8, 4); // clamped to a 20% shrink
    expect(Math.abs(p.roll - 100)).toBeGreaterThan(0); // roll clamped, not raw
    expect(Math.abs(p.roll)).toBeLessThanOrEqual(0.35 + 1e-9);
    expect(p.mouth).toBe(0.42);
    expect(p.yaw).toBe(0.3);
    expect(p.geo).toBe(tr.pose.geo);
  });

  it("never predicts backwards for a pose from the future", () => {
    const tr = { pose: pose(100, 100), vel: { cx: 200, cy: 0, size: 0, roll: 0 }, at: 2000 };
    expect(predictPose(tr, 1000).cx).toBeGreaterThanOrEqual(100);
  });
});

describe("FaceTracks with a fast-moving face", () => {
  const far = (p: RawPose, dx: number): RawPose => ({ ...p, cx: p.cx + dx });

  it("keeps one child's lens when their head crosses the screen quickly", () => {
    const tracks = new FaceTracks();
    let x = 200;
    let now = 0;
    const first = tracks.update([pose(x, 300)], now)[0];
    // 150 px per camera frame — a real toddler lunge at a 200 px face.
    for (let i = 0; i < 6; i++) {
      now += 33;
      x += 150;
      const list = tracks.update([pose(x, 300)], now);
      expect(list).toHaveLength(1);
      expect(list[0].id).toBe(first.id);
      expect(list[0].slot).toBe(first.slot);
    }
  });

  it("records the velocity it is seeing, and the time the pose belongs to", () => {
    const tracks = new FaceTracks();
    let now = 0;
    let x = 100;
    let list = tracks.update([pose(x, 300)], now);
    expect(list[0].at).toBe(0);
    for (let i = 0; i < 20; i++) {
      now += 33;
      x += 10;
      list = tracks.update([pose(x, 300)], now);
    }
    expect(list[0].at).toBe(now);
    expect(list[0].vel.cx).toBeGreaterThan(50);
    expect(Math.abs(list[0].vel.cy)).toBeLessThan(5);
  });

  it("parks a lost face instead of letting it sail on", () => {
    const tracks = new FaceTracks();
    let now = 0;
    let x = 100;
    tracks.update([pose(x, 300)], now);
    for (let i = 0; i < 10; i++) {
      now += 33;
      x += 60;
      tracks.update([pose(x, 300)], now);
    }
    now += 33;
    const list = tracks.update([], now);
    expect(list[0].missing).toBe(true);
    expect(list[0].vel).toEqual({ cx: 0, cy: 0, size: 0, roll: 0 });
    expect(predictPose(list[0], now + 500).cx).toBeCloseTo(list[0].pose.cx);
  });

  it("puts a lens most of the way on the instant a face arrives", () => {
    const tracks = new FaceTracks();
    const list = tracks.update([pose(100, 100)], 0);
    expect(list[0].seen).toBeGreaterThan(0.6);
    // ...and all the way on within two camera frames.
    tracks.update([pose(100, 100)], 33);
    expect(tracks.update([pose(100, 100)], 66)[0].seen).toBe(1);
  });

  it("still tells two faces apart when both are moving", () => {
    const tracks = new FaceTracks();
    let now = 0;
    const a = pose(200, 300);
    const b = pose(900, 300);
    const start = tracks.update([a, b], now);
    expect(start).toHaveLength(2);
    const ids = start.map((t) => t.id).sort();
    for (let i = 1; i <= 5; i++) {
      now += 33;
      // They move toward each other, each about half a face per frame.
      const list = tracks.update([far(a, i * 90), far(b, -i * 90)], now);
      expect(list).toHaveLength(2);
      expect(list.map((t) => t.id).sort()).toEqual(ids);
    }
  });
});

describe("faceAt with a clock", () => {
  it("finds a moving face where it is drawn, not where it was measured", () => {
    const tr = {
      id: 1,
      slot: 0,
      pose: pose(100, 100, 200),
      vel: { cx: 600, cy: 0, size: 0, roll: 0 },
      at: 1000,
      seen: 1,
      lastSeen: 1000,
      born: 0,
      missing: false,
    };
    const drawn = predictPose(tr, 1040);
    expect(faceAt([tr], drawn.cx, drawn.cy, 1040)?.id).toBe(1);
    // Without the clock the same tap lands on the stale centre.
    expect(faceAt([tr], 100, 100)?.id).toBe(1);
  });
});

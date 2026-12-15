// ---------------------------------------------------------------------------
// Silly faces v2 — the multi-face tracking maths, kept apart from the camera.
//
// WHY THIS EXISTS (the audit, Dec 2026). The first version used jeeliz
// FaceFilter with `maxFacesDetected: 1` and a slow exponential smoother:
//
//   1. One face, ever. With two people in view the single tracker hopped
//      between them or lost both, so a filter "disappeared or behaved
//      incorrectly" the moment a second face appeared — by configuration.
//   2. jeeliz's detector sweeps the frame over several frames before it
//      locks, and it locks best on a centred, frontal face: "stay centred for
//      too long". Its 3.7 MB network was also fetched and compiled on every
//      game open.
//   3. The smoother moved stickers ~6% of the way to the face per frame at
//      60 fps (a ~180 ms half-life), so a moving head left its lens behind —
//      it looked loose, not attached.
//
// v2 uses MediaPipe FaceLandmarker (478 landmarks, up to 4 faces, a detector
// plus a per-face tracker that follows a face between frames instead of
// searching for it again), created ONCE per page and reused, and this file:
//
//   - poseFromLandmarks: landmarks → a face pose in screen pixels, through the
//     same object-fit: cover crop the <video> is shown with, mirrored.
//   - OneEuro: the standard low-latency filter — nearly no lag when a head
//     moves fast, no shiver when it is still. This is "magnetic".
//   - FaceTracks: gives every face its own identity across frames by nearest
//     match, so each person keeps their own lens, and a face that leaves only
//     ends ITS track. Nobody else's filter is touched.
//
// Pure and tested: no DOM, no camera, no WebGL.
// ---------------------------------------------------------------------------

export interface Pt {
  x: number;
  y: number;
}

/** Normalised landmark as MediaPipe gives it (0..1 of the video frame). */
export interface Landmark {
  x: number;
  y: number;
  z?: number;
}

/** Feature positions in FACE UNITS: origin at the face centre, 1 = face size, un-rotated. */
export interface FaceGeo {
  eyeL: Pt;
  eyeR: Pt;
  nose: Pt;
  mouth: Pt;
}

export interface RawPose {
  cx: number;
  cy: number;
  /** Face size in px (forehead to chin, a little padded) — the lens unit. */
  size: number;
  /** Clockwise screen radians. */
  roll: number;
  /** -1..1, + = turned to the viewer's right. */
  yaw: number;
  /** 0..1 how open the mouth is. */
  mouth: number;
  geo: FaceGeo;
}

/** The geometry a drawn buddy (or a missing landmark set) uses. Matches the old jeeliz layout. */
export const DEFAULT_GEO: FaceGeo = {
  eyeL: { x: -0.17, y: -0.08 },
  eyeR: { x: 0.17, y: -0.08 },
  nose: { x: 0, y: 0.07 },
  mouth: { x: 0, y: 0.25 },
};

/**
 * Where a point of the video lands on screen when the video is shown with
 * object-fit: cover in a w × h box, optionally mirrored like a selfie.
 */
export function coverMap(nx: number, ny: number, vw: number, vh: number, w: number, h: number, mirrored = true): Pt {
  const scale = Math.max(w / vw, h / vh);
  const dw = vw * scale;
  const dh = vh * scale;
  const x = nx * dw + (w - dw) / 2;
  const y = ny * dh + (h - dh) / 2;
  return { x: mirrored ? w - x : x, y };
}

// MediaPipe face mesh landmark indices.
const TOP = 10; // forehead
const CHIN = 152;
const EYE_A = 33; // one eye's outer corner (subject's right)
const EYE_B = 263; // the other's
const NOSE = 1;
const LIP_TOP = 13;
const LIP_BOTTOM = 14;

export function poseFromLandmarks(
  lm: readonly Landmark[],
  vw: number,
  vh: number,
  w: number,
  h: number,
  mirrored = true,
): RawPose | null {
  if (lm.length < 300) return null;
  const m = (i: number) => coverMap(lm[i].x, lm[i].y, vw, vh, w, h, mirrored);
  const top = m(TOP);
  const chin = m(CHIN);
  const a = m(EYE_A);
  const b = m(EYE_B);
  const nose = m(NOSE);
  const lipT = m(LIP_TOP);
  const lipB = m(LIP_BOTTOM);
  const faceH = Math.hypot(chin.x - top.x, chin.y - top.y);
  if (!(faceH > 4)) return null;
  // Eyes in screen order, so the angle between them is the head's roll
  // whether or not the picture is mirrored.
  const [left, right] = a.x <= b.x ? [a, b] : [b, a];
  const roll = Math.atan2(right.y - left.y, right.x - left.x);
  const cx = (top.x + chin.x) / 2;
  const cy = (top.y + chin.y) / 2;
  const size = faceH * 1.12;
  const cos = Math.cos(-roll);
  const sin = Math.sin(-roll);
  const unit = (p: Pt): Pt => {
    const dx = p.x - cx;
    const dy = p.y - cy;
    return { x: (dx * cos - dy * sin) / size, y: (dx * sin + dy * cos) / size };
  };
  const eyeMidX = (left.x + right.x) / 2;
  const eyeSpan = Math.max(1, Math.hypot(right.x - left.x, right.y - left.y));
  const gap = Math.hypot(lipB.x - lipT.x, lipB.y - lipT.y) / faceH;
  return {
    cx,
    cy,
    size,
    roll,
    yaw: Math.max(-1, Math.min(1, ((nose.x - eyeMidX) / eyeSpan) * 2.2)),
    mouth: Math.max(0, Math.min(1, (gap - 0.025) / 0.11)),
    geo: {
      eyeL: unit(left),
      eyeR: unit(right),
      nose: unit(nose),
      mouth: unit({ x: (lipT.x + lipB.x) / 2, y: (lipT.y + lipB.y) / 2 }),
    },
  };
}

/**
 * One Euro filter (Casiez et al. 2012): an adaptive low-pass whose cutoff
 * rises with speed. Still → heavy smoothing, no jitter. Moving → almost raw,
 * no lag. Exactly the trade a sticker on a moving face needs.
 */
export class OneEuro {
  private x: number | null = null;
  private dx = 0;
  constructor(
    private minCutoff = 1.5,
    private beta = 0.01,
    private dCutoff = 1,
  ) {}

  private static alpha(cutoff: number, dt: number) {
    const tau = 1 / (2 * Math.PI * cutoff);
    return 1 / (1 + tau / dt);
  }

  filter(value: number, dt: number): number {
    if (this.x === null || !(dt > 0)) {
      this.x = value;
      this.dx = 0;
      return value;
    }
    const d = (value - this.x) / dt;
    const ad = OneEuro.alpha(this.dCutoff, dt);
    this.dx = this.dx + ad * (d - this.dx);
    const cutoff = this.minCutoff + this.beta * Math.abs(this.dx);
    const a = OneEuro.alpha(cutoff, dt);
    this.x = this.x + a * (value - this.x);
    return this.x;
  }

  /**
   * The filter's own smoothed rate of change, in units per second. The filter
   * already needs this to decide its cutoff, so prediction is free — and it is
   * smoothed, which a raw frame-to-frame difference is not.
   */
  velocity(): number {
    return this.dx;
  }

  reset() {
    this.x = null;
    this.dx = 0;
  }
}

/** Angle filter: unwraps so a head rolling through ±π never spins the sticker the long way. */
class AngleEuro {
  private f = new OneEuro(1.6, 0.35);
  private last: number | null = null;
  filter(a: number, dt: number) {
    if (this.last !== null) {
      while (a - this.last > Math.PI) a -= 2 * Math.PI;
      while (a - this.last < -Math.PI) a += 2 * Math.PI;
    }
    this.last = a;
    return this.f.filter(a, dt);
  }
  velocity() {
    return this.f.velocity();
  }
}

/** How the face is moving, in px (or radians) per second — for prediction. */
export interface PoseVel {
  cx: number;
  cy: number;
  size: number;
  roll: number;
}

export interface Track {
  id: number;
  /** This face's own lens slot, fixed for the life of the track. */
  slot: number;
  pose: RawPose;
  /** Smoothed velocity of that pose. */
  vel: PoseVel;
  /** ms timestamp the pose belongs to — prediction measures its age from here. */
  at: number;
  /** 0..1, fades in on arrival and out after the face is lost. */
  seen: number;
  /** ms timestamp of the last frame this face was matched. */
  lastSeen: number;
  /** ms timestamp the track was born — for the pop-in. */
  born: number;
  missing: boolean;
}

interface TrackState extends Track {
  fx: OneEuro;
  fy: OneEuro;
  fs: OneEuro;
  fr: AngleEuro;
  fyaw: OneEuro;
  fm: OneEuro;
}

// --- prediction: what makes a lens feel magnetic rather than dragged --------
//
// Detections arrive once per CAMERA frame (~30/s) and the model's own
// inference takes a few ms more, while the game draws at 60/s. So the newest
// pose a frame can draw is already 15-45 ms old, and at that age a head turned
// at speed leaves its lens trailing behind the ear — exactly the "it isn't
// stuck on" complaint. Every pose is therefore carried forward to the moment
// it is actually drawn, using the velocity the One Euro filter already keeps.
//
// Two guards stop prediction becoming its own bug:
//   - the look-ahead is capped (PREDICT_CAP), so a long stall cannot send a
//     lens flying off into the corner of the screen;
//   - the whole displacement is capped at a fraction of the face (LEAP_CAP),
//     so one bad velocity reading can move a lens across an eyebrow, never
//     across the room.

/** Extra look-ahead, in seconds, covering the model's own inference latency. */
export const PREDICT_LEAD = 0.035;
/** Never predict further ahead than this, however stale the pose is. */
export const PREDICT_CAP = 0.1;
/** Prediction may never move a lens more than this many face widths. */
export const LEAP_CAP = 0.3;

/**
 * The pose to DRAW at `now`: the last measured pose carried forward along its
 * own velocity. With a still head this returns the pose unchanged.
 */
export function predictPose(tr: Pick<Track, "pose" | "vel" | "at">, now: number, lead = PREDICT_LEAD): RawPose {
  const age = Math.max(0, (now - tr.at) / 1000);
  const ahead = Math.min(PREDICT_CAP, age + Math.max(0, lead));
  if (!(ahead > 0)) return tr.pose;
  const p = tr.pose;
  let dx = tr.vel.cx * ahead;
  let dy = tr.vel.cy * ahead;
  const leap = Math.hypot(dx, dy);
  const max = p.size * LEAP_CAP;
  if (leap > max && leap > 0) {
    const k = max / leap;
    dx *= k;
    dy *= k;
  }
  const ds = Math.max(-p.size * 0.2, Math.min(p.size * 0.2, tr.vel.size * ahead));
  const dr = Math.max(-0.35, Math.min(0.35, tr.vel.roll * ahead));
  return {
    ...p,
    cx: p.cx + dx,
    cy: p.cy + dy,
    size: Math.max(4, p.size + ds),
    roll: p.roll + dr,
  };
}

export interface FaceTracksOptions {
  /** How long a lost face keeps its place (ms) — a blink of occlusion must not reset it. */
  grace?: number;
  /** Max centre distance, in face sizes, for a detection to count as the same face. */
  matchRadius?: number;
}

/**
 * Identity across frames. Detections come back in arbitrary order each
 * frame; tracks are matched greedily by distance (normalised by face size),
 * the cheapest pair first. With ≤ 4 faces greedy is the same as optimal in
 * every case that matters and it is a few dozen operations.
 */
export class FaceTracks {
  private tracks: TrackState[] = [];
  private nextId = 1;
  private lastTime: number | null = null;
  private grace: number;
  private matchRadius: number;

  constructor(opts: FaceTracksOptions = {}) {
    this.grace = opts.grace ?? 550;
    this.matchRadius = opts.matchRadius ?? 1.1;
  }

  update(detections: readonly RawPose[], now: number): Track[] {
    const dt = this.lastTime === null ? 1 / 30 : Math.max(1 / 240, Math.min(0.25, (now - this.lastTime) / 1000));
    this.lastTime = now;

    // Match against where each face is predicted to be NOW, not where it was
    // last seen. A toddler's head moves far between two camera frames, and a
    // match measured from the stale position misses — which used to start a
    // NEW track, with a new lens slot, so the filter changed by itself.
    const pairs: { t: number; d: number; cost: number }[] = [];
    this.tracks.forEach((tr, ti) => {
      const at = predictPose(tr, now, 0);
      detections.forEach((det, di) => {
        const cost = Math.hypot(det.cx - at.cx, det.cy - at.cy) / Math.max(1, Math.max(at.size, det.size));
        if (cost <= this.matchRadius) pairs.push({ t: ti, d: di, cost });
      });
    });
    pairs.sort((a, b) => a.cost - b.cost);
    const usedT = new Set<number>();
    const usedD = new Set<number>();
    for (const p of pairs) {
      if (usedT.has(p.t) || usedD.has(p.d)) continue;
      usedT.add(p.t);
      usedD.add(p.d);
      this.apply(this.tracks[p.t], detections[p.d], dt, now);
    }

    // Unmatched tracks fade, then end — only themselves.
    this.tracks = this.tracks.filter((tr, ti) => {
      if (usedT.has(ti)) return true;
      tr.missing = true;
      // Stop predicting the moment a face is lost: a guess is only worth
      // making while there is something to correct it. Parked and fading
      // beats sailing off toward where the head was going.
      tr.vel = { cx: 0, cy: 0, size: 0, roll: 0 };
      tr.seen = Math.max(0, tr.seen - dt * 3.5);
      return now - tr.lastSeen < this.grace;
    });

    // New faces get a new track and the lowest free lens slot.
    detections.forEach((det, di) => {
      if (usedD.has(di)) return;
      const taken = new Set(this.tracks.map((t) => t.slot));
      let slot = 0;
      while (taken.has(slot)) slot++;
      const tr: TrackState = {
        id: this.nextId++,
        slot,
        pose: det,
        vel: { cx: 0, cy: 0, size: 0, roll: 0 },
        at: now,
        // A face that has just arrived is ALREADY most of the way visible:
        // the lens lands on it, it does not fade up onto it.
        seen: 0.7,
        lastSeen: now,
        born: now,
        missing: false,
        // Higher cutoffs than v2 shipped with: with the pose predicted forward
        // the filters no longer have to trade lag for steadiness, so they can
        // follow more closely without the sticker shivering when a head rests.
        fx: new OneEuro(2.2, 0.02),
        fy: new OneEuro(2.2, 0.02),
        fs: new OneEuro(1.4, 0.01),
        fr: new AngleEuro(),
        fyaw: new OneEuro(1.2, 0.2),
        fm: new OneEuro(3, 0.5),
      };
      this.apply(tr, det, dt, now);
      this.tracks.push(tr);
    });

    return this.list();
  }

  private apply(tr: TrackState, det: RawPose, dt: number, now: number) {
    tr.pose = {
      cx: tr.fx.filter(det.cx, dt),
      cy: tr.fy.filter(det.cy, dt),
      size: tr.fs.filter(det.size, dt),
      roll: tr.fr.filter(det.roll, dt),
      yaw: tr.fyaw.filter(det.yaw, dt),
      mouth: Math.max(0, Math.min(1, tr.fm.filter(det.mouth, dt))),
      geo: det.geo,
    };
    tr.vel = { cx: tr.fx.velocity(), cy: tr.fy.velocity(), size: tr.fs.velocity(), roll: tr.fr.velocity() };
    tr.at = now;
    tr.missing = false;
    tr.lastSeen = now;
    // Snap in: a lens is fully on a face within about two camera frames of it
    // arriving, not a quarter of a second later.
    tr.seen = Math.min(1, tr.seen + dt * 16);
  }

  list(): Track[] {
    return this.tracks.map(({ id, slot, pose, vel, at, seen, lastSeen, born, missing }) => ({
      id,
      slot,
      pose,
      vel,
      at,
      seen,
      lastSeen,
      born,
      missing,
    }));
  }

  /** Change one face's own lens (tap on a face). */
  bump(id: number, by: number) {
    const tr = this.tracks.find((t) => t.id === id);
    if (tr) tr.slot += by;
  }

  clear() {
    this.tracks = [];
    this.lastTime = null;
  }
}

/** The face under a point, if any — for "tap your own face to change your filter". */
export function faceAt(tracks: readonly Track[], x: number, y: number, now?: number): Track | null {
  let best: Track | null = null;
  let bestD = Infinity;
  for (const t of tracks) {
    if (t.seen < 0.3) continue;
    // Hit-test the face where it is DRAWN, or a tap on a moving child's own
    // lens would land behind it and change nobody's filter.
    const p = now === undefined ? t.pose : predictPose(t, now);
    const d = Math.hypot(x - p.cx, y - p.cy) / p.size;
    if (d < 0.7 && d < bestD) {
      best = t;
      bestD = d;
    }
  }
  return best;
}

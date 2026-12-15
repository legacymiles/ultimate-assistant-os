// ---------------------------------------------------------------------------
// Race to the Finish — the track, as maths.
//
// A toddler drags a car along a road to a finish line. Everything that makes
// that forgiving lives here, pure and tested:
//
//   - The road is a smooth curve fitted to the screen's LONG axis (bottom to
//     top on a phone held upright, left to right on a tablet on its side),
//     kept out of the four corners where the parent's lock lives.
//   - The finger never has to be ON the road. It is projected onto the road
//     near where the car already is (a window ahead of and a little behind the
//     car), so the car slides along the road under a finger that is merely
//     close — and can never jump across a bend to a later part of the road.
//   - Levels add bends, length, things to collect, puddles that slow the car,
//     and (level 7+) a sleepy cow on the road that moves when tapped: the
//     first "solve a little problem" step.
// ---------------------------------------------------------------------------

export interface P {
  x: number;
  y: number;
}

export interface RaceLevel {
  /** Number of half-waves across the road's length. */
  waves: number;
  /** Bend size as a fraction of the screen's short side. */
  amp: number;
  /** How far the finger may be from the road and still steer, as a fraction of the short side. */
  tolerance: number;
  /** Tap the road ahead and the car drives there (the youngest levels). */
  tapAssist: boolean;
  pickups: number;
  puddles: number;
  /** A cow on the road that moves when tapped. */
  cow: boolean;
}

export function raceLevel(level: number, age: "baby" | "toddler" | "kid" = "toddler"): RaceLevel {
  const n = Math.max(1, Math.min(10, Math.round(level) + (age === "kid" ? 2 : 0)));
  const waves = [0, 1, 1.5, 2, 2, 2.5, 2.5, 3, 3, 3.5, 4][Math.min(10, n)];
  return {
    waves,
    amp: Math.min(0.4, 0.13 + n * 0.028),
    tolerance: Math.max(0.12, 0.26 - n * 0.014),
    tapAssist: n <= 2,
    pickups: n < 3 ? 0 : Math.min(7, n),
    puddles: n < 5 ? 0 : n < 8 ? 1 : 2,
    cow: n >= 7,
  };
}

/** A tiny seeded random, so a level's road is the same shape for the whole round. */
export function seeded(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export interface Track {
  /** Dense polyline along the road. */
  pts: P[];
  /** Cumulative length at each point. */
  len: number[];
  total: number;
  /** Road half-width in px (for drawing). */
  half: number;
}

/**
 * The road for a w × h screen. Corner squares of `corner` px are kept clear,
 * the start sits near one end of the long axis and the finish near the other.
 */
export function buildTrack(w: number, h: number, lvl: RaceLevel, seed = 1, corner = 110): Track {
  const rnd = seeded(seed);
  const portrait = h >= w;
  const long = portrait ? h : w;
  const short = portrait ? w : h;
  // Along the long axis: start and finish clear of the corner squares.
  const a0 = Math.min(long * 0.16, corner + 40);
  const a1 = long - Math.max(long * 0.16, corner + 50);
  const mid = short / 2;
  const amp = Math.min(short * lvl.amp, short / 2 - Math.max(70, short * 0.14));
  const phase = rnd() < 0.5 ? 0 : Math.PI;
  const ctrl: P[] = [];
  const steps = 64;
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const along = a0 + (a1 - a0) * u;
    // Ease the bends in and out so the start and the finish are straight-ish.
    const env = Math.sin(Math.PI * u);
    const wobble = lvl.waves > 0 ? Math.sin(u * Math.PI * lvl.waves + phase) * amp * (0.55 + 0.45 * env) : 0;
    const across = mid + wobble;
    // Portrait: start at the bottom, finish at the top.
    ctrl.push(portrait ? { x: across, y: h - along } : { x: along, y: across });
  }
  const len: number[] = [0];
  for (let i = 1; i < ctrl.length; i++) {
    len.push(len[i - 1] + Math.hypot(ctrl[i].x - ctrl[i - 1].x, ctrl[i].y - ctrl[i - 1].y));
  }
  return { pts: ctrl, len, total: len[len.length - 1], half: Math.max(30, Math.min(64, short * 0.085)) };
}

/** The point and heading at distance s along the road. */
export function at(track: Track, s: number): { p: P; angle: number } {
  const { pts, len } = track;
  const d = Math.max(0, Math.min(track.total, s));
  let lo = 0;
  let hi = len.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (len[m] <= d) lo = m;
    else hi = m;
  }
  const seg = len[hi] - len[lo] || 1;
  const k = (d - len[lo]) / seg;
  const a = pts[lo];
  const b = pts[hi];
  return { p: { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }, angle: Math.atan2(b.y - a.y, b.x - a.x) };
}

export interface Projection {
  s: number;
  /** Distance from the finger to the road, px. */
  off: number;
}

/**
 * Project a finger onto the road, searching only from `sMin` to `sMax`
 * (a window around the car). Returns the closest point's distance along the
 * road and how far the finger is from it.
 */
export function project(track: Track, q: P, sMin: number, sMax: number): Projection {
  const { pts, len } = track;
  let best: Projection = { s: Math.max(0, sMin), off: Infinity };
  for (let i = 1; i < pts.length; i++) {
    if (len[i] < sMin || len[i - 1] > sMax) continue;
    const a = pts[i - 1];
    const b = pts[i];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const l2 = dx * dx + dy * dy || 1;
    let k = ((q.x - a.x) * dx + (q.y - a.y) * dy) / l2;
    k = Math.max(0, Math.min(1, k));
    const px = a.x + dx * k;
    const py = a.y + dy * k;
    const off = Math.hypot(q.x - px, q.y - py);
    const s = Math.max(sMin, Math.min(sMax, len[i - 1] + (len[i] - len[i - 1]) * k));
    if (off < best.off) best = { s, off };
  }
  return best;
}

/**
 * Where the car should go for a finger at q. The window lets the car be
 * pulled a long way forward in one drag but only a little backward, which is
 * what stops a finger cutting a bend from teleporting the car.
 */
export function steer(track: Track, carS: number, q: P, tolerancePx: number): number | null {
  const ahead = Math.max(160, track.total * 0.22);
  const behind = 80;
  const pr = project(track, q, carS - behind, carS + ahead);
  if (pr.off > tolerancePx) return null;
  return pr.s;
}

/** Things along the road, evenly spaced and never on the start or the finish. */
export function placeAlong(total: number, count: number, from = 0.18, to = 0.86): number[] {
  if (count <= 0) return [];
  const out: number[] = [];
  for (let i = 0; i < count; i++) out.push(total * (from + ((to - from) * (i + 0.5)) / count));
  return out;
}

/** 3 stars for a clean drive, fewer only when the finger kept losing the road. */
export function raceStars(slips: number, pickups: number, collected: number): number {
  let stars = 3;
  if (slips > 4) stars -= 1;
  if (slips > 10) stars -= 1;
  if (pickups > 0 && collected === pickups) stars = Math.min(3, stars + 1);
  return Math.max(1, stars);
}

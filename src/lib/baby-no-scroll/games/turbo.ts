// ---------------------------------------------------------------------------
// Turbo Track — the pure half: level table, track builder and scoring.
//
// The racer is a classic pseudo-3D road (a list of short segments, each with
// a curve, projected toward the viewer). Everything that decides how a round
// plays lives here so it can be tested without a canvas:
//
//   - A level is a LENGTH (seconds of driving), a SPEED, how sharp the curves
//     get, how many obstacles there are and which new idea joins in: puddles
//     at 2, sleepy turtles at 3, a friendly rival car at 4, a fork in the road
//     at 7. Level 1 is a short, gentle, almost straight road with three cones.
//   - Pickups come in TRAILS (a line of three to five stars down one lane),
//     because a child steers toward a path far more easily than a dot.
//   - An obstacle never sits on top of a pickup and never shares a stretch of
//     road with another obstacle, so there is always an open lane. Hitting one
//     is a gentle spin, never a crash — the game has no way to lose.
//   - A fork (level 7+) is a real choice: the left road carries a trail of
//     stars, the right road a boost pad and coins. Both lead to the flag.
//
// Units: x is in "road units" — the normal road is -1..1 from edge to edge.
// z is a segment index. The component turns both into pixels.
// ---------------------------------------------------------------------------

import { CARS, TRACKS, isOpen, type CarId, type TrackId } from "../cosmetics";

/** World units per segment, shared with the renderer. */
export const SEG_LEN = 200;
/** Where the car may go on a plain road: the road is -1..1, the car is ~0.4 wide. */
export const ROAD_RANGE = 0.8;
/** The three lanes pickups and obstacles sit in on a plain road. */
export const LANES = [-0.55, 0, 0.55] as const;
/** On a fully split road the two forks are centred this far out. */
export const SPLIT_GAP = 1.6;
/** Half width of each fork. */
export const FORK_HALF = 0.9;
/** Segments of straight road with nothing on it at the start. */
export const CLEAR_START = 36;
/** Segments of road drawn after the flag, for coasting and the view ahead. */
export const TAIL = 180;

export type ItemKind = "star" | "coin" | "boost" | "cone" | "puddle" | "turtle";
export type ObstacleKind = "cone" | "puddle" | "turtle";

export const OBSTACLES: readonly ObstacleKind[] = ["cone", "puddle", "turtle"];

export function isObstacle(k: ItemKind): k is ObstacleKind {
  return k === "cone" || k === "puddle" || k === "turtle";
}

export interface TurboLevel {
  level: number;
  /** Segments from start to flag. */
  length: number;
  /** Top cruising speed in segments per second. */
  speed: number;
  /** The sharpest curve on the track (world units / segment²). */
  maxCurve: number;
  /** Lines of stars. */
  starTrails: number;
  coinTrails: number;
  boosts: number;
  /** Obstacles per 100 segments. */
  obstacleDensity: number;
  obstacleKinds: readonly ObstacleKind[];
  rival: boolean;
  /** Rival's cruising speed as a fraction of the player's. */
  rivalSpeed: number;
  /** Segments the rival starts ahead. */
  rivalLead: number;
  /** How many forks in the road. */
  splits: number;
  /** Curves push the car outward by this much (road units / s per unit curve). */
  drift: number;
  /** How near (road units) a pickup counts as caught. */
  pickupTol: number;
  /** How near an obstacle has to be to cause a spin. Smaller = kinder. */
  hitTol: number;
  /** 0..1: pickups drift toward the car when it is close (the first-ever race). */
  assist: number;
}

const clampLevel = (n: number) => Math.max(1, Math.min(10, Math.round(Number.isFinite(n) ? n : 1)));

export function turboLevel(level: number): TurboLevel {
  const l = clampLevel(level);
  const k = (l - 1) / 9;
  const speed = 20 + 8 * k;
  const seconds = 32 + 38 * k;
  const length = Math.round(seconds * speed);
  return {
    level: l,
    length,
    speed,
    maxCurve: 0.45 + 1.85 * k,
    starTrails: Math.round(length / 95),
    coinTrails: Math.round(length / 140),
    boosts: 2 + Math.round(3 * k),
    obstacleDensity: l === 1 ? 0.45 : 0.6 + 3.4 * k,
    obstacleKinds: l >= 3 ? OBSTACLES : l >= 2 ? ["cone", "puddle"] : ["cone"],
    rival: l >= 4,
    rivalSpeed: l >= 4 ? 0.85 + 0.08 * ((l - 4) / 6) : 0,
    rivalLead: l >= 4 ? 34 : 0,
    splits: l >= 9 ? 2 : l >= 7 ? 1 : 0,
    drift: Math.max(0, l - 2) * 0.045,
    pickupTol: 0.52 - 0.2 * k,
    hitTol: 0.2 + 0.1 * k,
    assist: l === 1 ? 1 : l === 2 ? 0.5 : 0,
  };
}

// --- the track ------------------------------------------------------------------

export interface TrackItem {
  seg: number;
  /** Road units from the road's centre line. */
  x: number;
  kind: ItemKind;
}

export interface Decor {
  seg: number;
  /** Road units, signed: negative = left of the road. */
  x: number;
  /** 0..3 — the component maps it to a tree, house, etc. of the world. */
  variant: number;
  /** 0.7..1.4 size jitter. */
  scale: number;
}

export interface Track {
  /** Segment index of the finish flag. */
  finish: number;
  /** Total segments, finish + TAIL. */
  total: number;
  curve: number[];
  /** 0..1 per segment: how far the road has split into two forks. */
  split: number[];
  items: TrackItem[];
  decor: Decor[];
}

/** Small, fast, seedable — the same seed builds the same track. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

/** Fully-split stretch of a fork, by segment. */
interface ForkSpan {
  open: number;
  from: number;
  to: number;
  close: number;
}

export function buildTrack(cfg: TurboLevel, seed: number): Track {
  const rnd = mulberry32(seed);
  const r = (a: number, b: number) => a + rnd() * (b - a);
  const ri = (a: number, b: number) => Math.floor(r(a, b + 1));
  const finish = cfg.length;
  const total = finish + TAIL;
  const curve = new Array<number>(total).fill(0);
  const split = new Array<number>(total).fill(0);

  // --- forks first: they need straight road -------------------------------
  const forks: ForkSpan[] = [];
  for (let i = 0; i < cfg.splits; i++) {
    const centre = Math.round(finish * (cfg.splits === 1 ? 0.55 : i === 0 ? 0.36 : 0.72));
    const ramp = 22;
    const hold = 70;
    const open = centre - Math.round(hold / 2) - ramp;
    const from = open + ramp;
    const to = from + hold;
    const close = to + ramp;
    forks.push({ open, from, to, close });
    for (let z = open; z < close && z < total; z++) {
      if (z < from) split[z] = easeInOut((z - open) / ramp);
      else if (z < to) split[z] = 1;
      else split[z] = easeInOut(1 - (z - to) / ramp);
    }
  }
  const inFork = (z: number, pad = 0) => forks.some((f) => z >= f.open - pad && z < f.close + pad);

  // --- curves: enter, hold, leave; never inside a fork ----------------------
  let z = CLEAR_START;
  while (z < finish - 20) {
    if (inFork(z, 6)) {
      z++;
      continue;
    }
    if (rnd() < 0.32) {
      z += ri(14, 34); // a straight
      continue;
    }
    const enter = ri(10, 22);
    const hold = ri(14, 40);
    const leave = ri(10, 22);
    const amount = (rnd() < 0.5 ? -1 : 1) * cfg.maxCurve * r(0.45, 1);
    const len = enter + hold + leave;
    // Do not run a curve into a fork.
    let clash = false;
    for (let q = z; q < z + len; q++) if (inFork(q, 6)) clash = true;
    if (clash) {
      z += 8;
      continue;
    }
    for (let q = 0; q < len && z + q < finish; q++) {
      const e = q < enter ? easeInOut(q / enter) : q < enter + hold ? 1 : easeInOut(1 - (q - enter - hold) / leave);
      curve[z + q] = amount * e;
    }
    z += len;
  }

  // --- pickups and obstacles ---------------------------------------------------
  const items: TrackItem[] = [];
  const laneX = (lane: number) => LANES[lane];
  const free = (seg: number, x: number, gap: number) =>
    !items.some((it) => Math.abs(it.seg - seg) <= gap && Math.abs(it.x - x) < 0.3);

  const span = finish - CLEAR_START - 30;
  const trail = (start: number, kind: "star" | "coin", count: number) => {
    let lane = ri(0, 2);
    for (let i = 0; i < count; i++) {
      const seg = start + i * 5;
      if (seg >= finish - 8 || inFork(seg, 2)) break;
      // From level 5 a trail can wander one lane over: a gentle S to follow.
      if (cfg.level >= 5 && i > 0 && rnd() < 0.3) lane = Math.max(0, Math.min(2, lane + (rnd() < 0.5 ? -1 : 1)));
      if (free(seg, laneX(lane), 2)) items.push({ seg, x: laneX(lane), kind });
    }
  };
  for (let i = 0; i < cfg.starTrails; i++) {
    const at = CLEAR_START + 6 + Math.round(((i + r(0.1, 0.6)) / cfg.starTrails) * span);
    trail(at, "star", ri(3, 5));
  }
  for (let i = 0; i < cfg.coinTrails; i++) {
    const at = CLEAR_START + 26 + Math.round(((i + r(0.2, 0.8)) / cfg.coinTrails) * span);
    trail(at, "coin", ri(3, 4));
  }
  for (let i = 0; i < cfg.boosts; i++) {
    const at = CLEAR_START + 20 + Math.round(((i + r(0.3, 0.7)) / cfg.boosts) * span);
    if (inFork(at, 2)) continue;
    const lane = ri(0, 2);
    if (free(at, laneX(lane), 4)) items.push({ seg: at, x: laneX(lane), kind: "boost" });
  }

  // Inside each fork: stars to the left, a boost and coins to the right.
  for (const f of forks) {
    for (let i = 0; i < 5; i++) items.push({ seg: f.from + 10 + i * 9, x: -SPLIT_GAP + (i % 2 ? 0.2 : -0.2), kind: "star" });
    items.push({ seg: f.from + 14, x: SPLIT_GAP, kind: "boost" });
    for (let i = 0; i < 4; i++) items.push({ seg: f.from + 30 + i * 7, x: SPLIT_GAP, kind: "coin" });
  }

  // Obstacles: spaced out, one lane at a time, never on a pickup, never in a fork.
  const want = Math.max(cfg.level === 1 ? 3 : 2, Math.round((span / 100) * cfg.obstacleDensity));
  const minGap = Math.max(9, Math.floor(span / (want * 1.6)));
  let placed = 0;
  for (let tries = 0; tries < want * 30 && placed < want; tries++) {
    const seg = CLEAR_START + 10 + ri(0, span);
    if (inFork(seg, 4) || seg >= finish - 12) continue;
    if (items.some((it) => isObstacle(it.kind) && Math.abs(it.seg - seg) < minGap)) continue;
    const kind = cfg.obstacleKinds[ri(0, cfg.obstacleKinds.length - 1)];
    // Turtles wander across the road, so they start in the middle lane.
    const x = kind === "turtle" ? 0 : laneX(ri(0, 2));
    if (!free(seg, x, 4)) continue;
    items.push({ seg, x, kind });
    placed++;
  }
  items.sort((a, b) => a.seg - b.seg);

  // --- roadside scenery -------------------------------------------------------
  const decor: Decor[] = [];
  for (let s = 4; s < total; s += ri(2, 4)) {
    const edge = split[s] > 0 ? SPLIT_GAP * split[s] + FORK_HALF : 1;
    const sides = rnd() < 0.35 ? [-1, 1] : [rnd() < 0.5 ? -1 : 1];
    for (const side of sides) {
      const near = rnd() < 0.55;
      decor.push({
        seg: s,
        x: side * (edge + (near ? r(0.55, 1.4) : r(1.6, 4.2))),
        variant: ri(0, 3),
        scale: r(0.75, 1.35),
      });
    }
  }

  return { finish, total, curve, split, items, decor };
}

// --- driving rules ------------------------------------------------------------------

/** How far left/right the car may go at a point of the road (road units). */
export function xRange(split: number): number {
  return split > 0 ? SPLIT_GAP * split + ROAD_RANGE : ROAD_RANGE;
}

/** Half width of the grass island between two forks (0 while they still overlap). */
export function gapHalf(split: number): number {
  return Math.max(0, SPLIT_GAP * split - FORK_HALF);
}

/** Is x on grass between the forks? The car is nudged out of there, never stopped. */
export function inGap(x: number, split: number): boolean {
  const g = gapHalf(split);
  return g > 0 && Math.abs(x) < g + 0.18;
}

export function touches(itemX: number, carX: number, tol: number): boolean {
  return Math.abs(itemX - carX) <= tol;
}

export type RivalResult = "none" | "won" | "lost";

/**
 * Stars for a finished race. Mostly about the stars collected — the game's
 * whole point — and a friendly race lost only caps it at two, never one.
 */
export function starsFor(collected: number, total: number, rival: RivalResult = "none"): number {
  const frac = total > 0 ? collected / total : 1;
  let s = frac >= 0.7 ? 3 : frac >= 0.4 ? 2 : 1;
  if (rival === "lost") s = Math.min(s, 2);
  return s;
}

/** The car to drive: the best one unlocked so far (no car is ever taken away). */
export function pickCar(stars: number): CarId {
  let best: CarId = CARS[0].id;
  let need = -1;
  for (const c of CARS) {
    if (isOpen(c, stars) && c.stars >= need) {
      best = c.id;
      need = c.stars;
    }
  }
  return best;
}

/**
 * The world to race through. The very first race of a level-up is the newest
 * world unlocked; later levels walk back through the others so a child who has
 * unlocked several sees them all.
 */
export function pickTrack(stars: number, level: number): TrackId {
  const open = TRACKS.filter((t) => isOpen(t, stars)).sort((a, b) => a.stars - b.stars);
  if (!open.length) return TRACKS[0].id;
  const i = (clampLevel(level) - 1) % open.length;
  return open[open.length - 1 - i].id;
}

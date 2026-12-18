// ---------------------------------------------------------------------------
// The launch solver — why the ball always lands on the beat.
//
// The naive way to build one of these videos is to drop a ball into a physics
// engine and hope. It never works. Elasticity, air drag and a floor at a
// slightly wrong height each cost a few milliseconds per bounce, the error
// compounds, and by bar eight the impacts are visibly late. Tuning does not
// fix it, because the error is cumulative and the music is not forgiving.
//
// So this module inverts the problem. The impact TIMES come from the music and
// are treated as fixed. Given where the ball is now, where it must be at the
// next impact, and when — there is EXACTLY ONE parabola through those two
// points under constant gravity, and its launch velocity has a closed form:
//
//     dt   = t1 - t0
//     v.x  = (p1.x - p0.x) / dt
//     v.z  = (p1.z - p0.z) / dt
//     v.y  = (p1.y - p0.y) / dt + ½·g·dt
//
// No integration, no solver loop, no tolerance. The ball is at p1 at exactly
// t1, to floating-point precision, and `accuracy.ts` can prove it. Seeking is
// free too: position at any t is an algebraic expression, so scrubbing the
// timeline and encoding frame 4,312 cost the same as playing.
//
// The second half of the module is the other direction: given a launch and a
// bounce, where does the ball WANT to go? A real bounce off a surface with
// restitution e has a known apex and a known flight time. `naturalGap` and
// `reachFor` use that to choose the distance to the next target, so the arcs
// look like physics even though their timing is dictated. That is the whole
// trick: physics decides the SHAPE, the music decides the CLOCK.
//
// Pure, synchronous, no THREE. Everything here is tested on known parabolas.
// ---------------------------------------------------------------------------

import type { Arc, ArcHit, Vec3 } from "./types";

export const v3 = (x = 0, y = 0, z = 0): Vec3 => ({ x, y, z });

export const add = (a: Vec3, b: Vec3): Vec3 => v3(a.x + b.x, a.y + b.y, a.z + b.z);
export const sub = (a: Vec3, b: Vec3): Vec3 => v3(a.x - b.x, a.y - b.y, a.z - b.z);
export const scale = (a: Vec3, k: number): Vec3 => v3(a.x * k, a.y * k, a.z * k);
export const len = (a: Vec3): number => Math.hypot(a.x, a.y, a.z);
export const lenXZ = (a: Vec3): number => Math.hypot(a.x, a.z);

export function lerp3(a: Vec3, b: Vec3, t: number): Vec3 {
  return v3(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t);
}

/** The one gravity the whole film agrees on unless a scene overrides it. */
export const G = 24;

/**
 * The launch velocity that puts a body at `p1` at `t1`, starting from `p0` at
 * `t0`, under constant downward gravity `g`.
 *
 * Closed form, no iteration. A non-positive `dt` is a bug upstream (two
 * impacts planned on the same frame), and returning a zero velocity rather
 * than dividing by zero keeps one bad event from producing NaN geometry for
 * the rest of the film.
 */
export function solveLaunch(p0: Vec3, p1: Vec3, t0: number, t1: number, g = G): Vec3 {
  const dt = t1 - t0;
  if (!(dt > 1e-6)) return v3();
  return v3((p1.x - p0.x) / dt, (p1.y - p0.y) / dt + 0.5 * g * dt, (p1.z - p0.z) / dt);
}

/** Build the one arc from p0@t0 to p1@t1. The hit is what it lands ON. */
export function arcTo(p0: Vec3, p1: Vec3, t0: number, t1: number, hit?: ArcHit, g = G): Arc {
  return { t0, t1, p0, p1, v: solveLaunch(p0, p1, t0, t1, g), g, hit };
}

/**
 * Where the body is at time `t` on this arc.
 *
 * Clamped to the arc's own window so a caller that asks slightly outside gets
 * the endpoint rather than a wild extrapolation — a frame rounded past t1 by
 * half a millisecond should draw the impact, not the ball twelve metres away.
 */
export function arcAt(a: Arc, t: number): Vec3 {
  const dt = Math.max(0, Math.min(a.t1 - a.t0, t - a.t0));
  return v3(
    a.p0.x + a.v.x * dt,
    a.p0.y + a.v.y * dt - 0.5 * a.g * dt * dt,
    a.p0.z + a.v.z * dt,
  );
}

/** Velocity at time `t` on this arc. Used for spin, squash and trail length. */
export function arcVelAt(a: Arc, t: number): Vec3 {
  const dt = Math.max(0, Math.min(a.t1 - a.t0, t - a.t0));
  return v3(a.v.x, a.v.y - a.g * dt, a.v.z);
}

/** The highest point this arc reaches, in world y. */
export function apexOf(a: Arc): number {
  if (a.v.y <= 0) return a.p0.y;
  const tUp = a.v.y / a.g;
  if (tUp >= a.t1 - a.t0) return arcAt(a, a.t1).y;
  return a.p0.y + (a.v.y * a.v.y) / (2 * a.g);
}

/** Position on a whole flight of arcs. Outside the flight, the nearest end. */
export function flightAt(arcs: Arc[], t: number): Vec3 {
  if (!arcs.length) return v3();
  if (t <= arcs[0].t0) return arcs[0].p0;
  for (let i = 0; i < arcs.length; i += 1) {
    if (t <= arcs[i].t1) return arcAt(arcs[i], t);
  }
  return arcs[arcs.length - 1].p1;
}

/** Velocity on a whole flight. */
export function flightVelAt(arcs: Arc[], t: number): Vec3 {
  if (!arcs.length) return v3();
  for (let i = 0; i < arcs.length; i += 1) {
    if (t <= arcs[i].t1) return arcVelAt(arcs[i], Math.max(t, arcs[i].t0));
  }
  return v3();
}

/** The index of the arc covering `t`, or -1. */
export function arcIndexAt(arcs: Arc[], t: number): number {
  for (let i = 0; i < arcs.length; i += 1) if (t >= arcs[i].t0 && t <= arcs[i].t1) return i;
  return -1;
}

// ---------------------------------------------------------------------------
// Making the dictated timing LOOK like physics
// ---------------------------------------------------------------------------

/**
 * How high a free bounce of duration `dt` naturally rises.
 *
 * A ball that leaves a surface and returns to the same height after `dt`
 * seconds reached ½·g·(dt/2)² — that is just the parabola. The choreographer
 * uses this to size the architecture: if the gap to the next note is 0.5 s,
 * the arc is going to be 0.75 m tall at g=24, and a step placed four metres up
 * would make the solver fire the ball like a cannon. Reading the natural apex
 * first and placing geometry around it is what keeps the motion believable.
 */
export function naturalApex(dt: number, g = G): number {
  const half = dt / 2;
  return 0.5 * g * half * half;
}

/**
 * A horizontal distance that makes an arc of duration `dt` look right.
 *
 * Derived from the apex: an arc as wide as it is tall reads as a lazy lob, and
 * one four times as wide reads as a fast skim. `aspect` is that ratio, and the
 * presets set it — Minimal Luxury floats (1.2), Explosive Energy skims (3.4).
 */
export function naturalGap(dt: number, aspect = 2.2, g = G): number {
  return naturalApex(dt, g) * 2 * aspect;
}

/**
 * The launch speed a given arc needs, as a multiple of a free bounce.
 *
 * 1 means the solver asked for exactly what gravity would have done anyway.
 * Far from 1 means the arc will look driven — fine for a drop, wrong for a
 * quiet verse. The choreographer uses it to reject a placement and try a
 * closer target instead of shipping a ball that teleports.
 */
export function effortOf(a: Arc): number {
  const dt = a.t1 - a.t0;
  if (dt <= 1e-6) return 999;
  const natural = Math.hypot(naturalGap(dt, 2.2, a.g) / dt, 0.5 * a.g * dt);
  const got = Math.hypot(a.v.x, a.v.y, a.v.z);
  return natural > 1e-6 ? got / natural : 999;
}

/**
 * A target point `gap` away from `from`, heading `yaw`, `rise` higher.
 *
 * The only place the path's SHAPE is decided. `yaw` comes from the scene's
 * path generator (a spiral turns a constant amount each step, a staircase
 * holds one heading, a zigzag alternates), so this stays dumb on purpose.
 */
export function reachFor(from: Vec3, yaw: number, gap: number, rise: number): Vec3 {
  return v3(from.x + Math.cos(yaw) * gap, from.y + rise, from.z + Math.sin(yaw) * gap);
}

/**
 * Chain arcs through a list of timed impact points.
 *
 * The one function the choreographer actually calls. Every consecutive pair of
 * points becomes one solved arc, and each arc carries the hit it lands on, so
 * the resulting flight is self-describing: you can read the music out of it.
 */
export function chain(
  start: Vec3,
  startSec: number,
  points: { atSec: number; p: Vec3; hit?: ArcHit }[],
  g = G,
): Arc[] {
  const arcs: Arc[] = [];
  let p = start;
  let t = startSec;
  for (const next of points) {
    if (next.atSec <= t + 1e-4) continue;
    arcs.push(arcTo(p, next.p, t, next.atSec, next.hit, g));
    p = next.p;
    t = next.atSec;
  }
  return arcs;
}

// ---------------------------------------------------------------------------
// Determinism
// ---------------------------------------------------------------------------

/**
 * Mulberry32 — a small, fast, seeded PRNG.
 *
 * Every random choice in this app goes through one of these. `Math.random()`
 * would mean the preview and the export disagree, and a reroll would be
 * unrepeatable, which breaks both "same plan, same frames" and the seed field
 * the owner asked for.
 */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A whole-number seed from any string, so a title or an id can seed a scene. */
export function seedFrom(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** A random pick that is reproducible. */
export function pick<T>(r: () => number, xs: readonly T[]): T {
  return xs[Math.min(xs.length - 1, Math.floor(r() * xs.length))];
}

/** A reproducible number in [lo, hi). */
export function between(r: () => number, lo: number, hi: number): number {
  return lo + r() * (hi - lo);
}

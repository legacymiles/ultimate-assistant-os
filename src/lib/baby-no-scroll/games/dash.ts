// ---------------------------------------------------------------------------
// Dino Dash — the pure half: the level table, the run, the jump and the score.
//
// The child's own character runs along a jungle path on a dinosaur's back and
// jumps whatever is in the way. One control: TAP ANYWHERE to jump. There is no
// steering, no second button and no way to go backwards, which is the only
// shape of running game a two-year-old can actually play.
//
// Kindness rules:
//   - Hitting a log does not end anything. The runner stumbles, slows for a
//     moment and carries on. A round always finishes at the flag.
//   - The jump is forgiving in both directions: a tap slightly before an
//     obstacle still clears it (coyote time at the front), and a tap slightly
//     late still counts (a grace window after leaving the ground).
//   - Level 1 has four obstacles over a short run, spaced so far apart that a
//     child who taps at random clears them.
//
// Pure: no DOM, no clock, no randomness that is not handed in. Tested.
// ---------------------------------------------------------------------------

export type Hurdle = "log" | "rock" | "puddle";

export interface DashLevel {
  level: number;
  /** How far the run is, in "screens". */
  distance: number;
  /** Screens per second the world scrolls past. */
  speed: number;
  /** Obstacles over the whole run. */
  hurdles: number;
  /** Coins over the whole run. */
  coins: number;
  /** Seconds the runner is in the air for one jump. */
  jumpTime: number;
  /** Jump height as a fraction of the screen height. */
  jumpHeight: number;
  /** Two obstacles in a row, from this level up. */
  doubles: boolean;
  /** Coins arranged in an arc that has to be jumped through, from here up. */
  arcs: boolean;
  /** Stumbles in one run that count as a struggle. */
  struggleAt: number;
}

const clampLevel = (n: number) => Math.max(1, Math.min(10, Math.round(Number.isFinite(n) ? n : 1)));

export function dashLevel(level: number): DashLevel {
  const l = clampLevel(level);
  const k = (l - 1) / 9;
  return {
    level: l,
    distance: 4 + 7 * k,
    speed: 0.3 + 0.35 * k,
    hurdles: 4 + Math.round(12 * k),
    coins: 8 + Math.round(22 * k),
    jumpTime: 0.95 - 0.19 * k,
    jumpHeight: 0.22 + 0.06 * k,
    doubles: l >= 5,
    arcs: l >= 3,
    struggleAt: 4 + Math.round(3 * k),
  };
}

/**
 * Where each obstacle sits along the run, in screens from the start.
 *
 * Evenly spread and then nudged by the seed, so every run of a level is a
 * little different but never has two obstacles on top of each other: the gap
 * is at least a jump's worth of travel, which is what makes the level fair.
 */
export function hurdlePlan(L: DashLevel, rnd: () => number): { at: number; kind: Hurdle; twin: boolean }[] {
  const out: { at: number; kind: Hurdle; twin: boolean }[] = [];
  const runway = 1.1;
  const span = Math.max(0.5, L.distance - runway - 0.6);
  const step = span / L.hurdles;
  const minGap = L.jumpTime * L.speed * 1.35;
  let last = -99;
  for (let i = 0; i < L.hurdles; i++) {
    const jitter = (rnd() - 0.5) * step * 0.45;
    const at = runway + step * (i + 0.5) + jitter;
    if (at - last < minGap) continue;
    last = at;
    const r = rnd();
    out.push({
      kind: r < 0.5 ? "log" : r < 0.8 ? "rock" : "puddle",
      at,
      twin: L.doubles && rnd() < 0.3,
    });
  }
  return out;
}

/** Where the coins sit: singles on the ground, or an arc over an obstacle. */
export function coinPlan(
  L: DashLevel,
  hurdles: readonly { at: number }[],
  rnd: () => number,
): { at: number; lift: number }[] {
  const out: { at: number; lift: number }[] = [];
  if (L.arcs) {
    for (const hdl of hurdles) {
      if (rnd() > 0.55) continue;
      for (let i = -1; i <= 1; i++) out.push({ at: hdl.at + i * 0.1, lift: i === 0 ? 1 : 0.65 });
    }
  }
  const left = Math.max(0, L.coins - out.length);
  const span = Math.max(0.5, L.distance - 1.6);
  for (let i = 0; i < left; i++) {
    out.push({ at: 1.1 + (span * (i + 0.5)) / left + (rnd() - 0.5) * 0.12, lift: 0 });
  }
  return out.sort((a, b) => a.at - b.at);
}

/**
 * The runner's height above the ground, 0..1, at `t` seconds into a jump.
 *
 * A fast rise and a slower fall, because that is what reads as a leap rather
 * than a bounce, and it gives the child longer at the top — the part of the
 * arc that actually clears the log.
 */
export function jumpArc(t: number, jumpTime: number): number {
  if (t <= 0 || t >= jumpTime) return 0;
  const k = t / jumpTime;
  return k < 0.42 ? Math.sin((k / 0.42) * (Math.PI / 2)) : Math.cos(((k - 0.42) / 0.58) * (Math.PI / 2));
}

/** Grace after leaving the ground in which a late tap still jumps. */
export const COYOTE = 0.14;

/** A tap this long before landing is remembered and jumps on touchdown. */
export const JUMP_BUFFER = 0.18;

/** How high off the ground clears an obstacle. */
export const CLEAR_AT = 0.4;

/** Is the runner high enough to pass over this obstacle right now? */
export function clears(height: number): boolean {
  return height >= CLEAR_AT;
}

/** Seconds the runner is slowed for after a stumble, and by how much. */
export const STUMBLE_TIME = 0.75;
export const STUMBLE_SPEED = 0.45;

/** 3 stars for a clean run, 2 for a stumble or two, 1 for finishing anyway. */
export function starsFor(stumbles: number, coins: number, total: number): 1 | 2 | 3 {
  const share = Math.max(0, coins) / Math.max(1, total);
  if (stumbles === 0 && share >= 0.6) return 3;
  if (stumbles <= 2) return 2;
  return 1;
}

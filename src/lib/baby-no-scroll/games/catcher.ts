// ---------------------------------------------------------------------------
// Star Catcher — the pure half: level table, what falls next, the catch test,
// the wind and the score.
//
// The child's character holds a big basket over their head and runs along
// the ground; golden stars, fruit and presents fall from a twilight sky. The
// goal is a number of golden stars, shown as empty slots that fill up.
//
// The rules that keep it kind:
//   - Nothing hurts. Fruit and presents are a bonus, never a trap. Grumpy
//     clouds rain on the character, which only makes them shiver for a moment.
//   - A golden star is never more than two drops away, so the goal is always
//     in sight even when the sky is busy.
//   - A star that lands on the grass is a "miss" only for the score: it never
//     takes a caught star away, and the round always ends in a win.
//   - Level 1 is slow, the stars are big, the basket is wide and the stars even
//     drift toward it as they fall. Later levels speed up and shrink things,
//     then add wind gusts (4+), a magnet (3+) and rainbow stars worth two (6+).
// ---------------------------------------------------------------------------

export type FallKind = "gold" | "rainbow" | "fruit" | "gift" | "magnet";

export interface CatcherLevel {
  level: number;
  /** Golden stars to catch. */
  goal: number;
  /** Fraction of the fall height covered per second. */
  fallSpeed: number;
  /** Size of the falling things, 1 = the level-1 size. */
  itemScale: number;
  /** Basket mouth width as a multiple of the character's height. */
  basketWidth: number;
  /** Seconds between drops. */
  spawnEvery: number;
  /** Share of drops that are golden stars (before the never-two-without rule). */
  goldShare: number;
  /** Grumpy clouds in the sky. */
  clouds: number;
  /** Strongest wind gust, in screen widths per second; 0 = calm. */
  wind: number;
  /** Share of drops that are rainbow stars (worth two). */
  rainbowShare: number;
  /** A magnet sometimes falls; catching it pulls the stars to the basket. */
  magnet: boolean;
  /** 0..1: stars lean toward the basket as they fall (first rounds). */
  assist: number;
  /** 0 = warm twilight, 1 = deep night. */
  night: number;
  /** Missed stars in one round that count as a struggle. */
  struggleAt: number;
}

const clampLevel = (n: number) => Math.max(1, Math.min(10, Math.round(Number.isFinite(n) ? n : 1)));

export function catcherLevel(level: number): CatcherLevel {
  const l = clampLevel(level);
  const k = (l - 1) / 9;
  return {
    level: l,
    goal: 5 + Math.round(7 * k),
    fallSpeed: 0.15 + 0.23 * k,
    itemScale: 1 - 0.38 * k,
    basketWidth: 1.5 - 0.55 * k,
    spawnEvery: 1.25 - 0.62 * k,
    goldShare: 0.6 - 0.22 * k,
    clouds: l >= 3 ? 1 + Math.floor((l - 3) / 3) : 0,
    wind: l >= 4 ? 0.07 + 0.1 * ((l - 4) / 6) : 0,
    rainbowShare: l >= 6 ? 0.12 : 0,
    magnet: l >= 3,
    assist: l === 1 ? 1 : l === 2 ? 0.5 : l === 3 ? 0.2 : 0,
    night: k,
    struggleAt: 5,
  };
}

/** How many goal stars a caught thing is worth. */
export function worth(kind: FallKind): number {
  return kind === "gold" ? 1 : kind === "rainbow" ? 2 : 0;
}

export function isStar(kind: FallKind): boolean {
  return kind === "gold" || kind === "rainbow";
}

/**
 * What falls next. `sinceStar` = drops since the last star; after two
 * non-stars the next one is always a star.
 */
export function nextKind(roll: number, cfg: CatcherLevel, sinceStar: number): FallKind {
  if (sinceStar >= 2) return cfg.rainbowShare > 0 && roll < cfg.rainbowShare ? "rainbow" : "gold";
  if (roll < cfg.rainbowShare) return "rainbow";
  if (roll < cfg.rainbowShare + cfg.goldShare) return "gold";
  const rest = (roll - cfg.rainbowShare - cfg.goldShare) / Math.max(1e-6, 1 - cfg.rainbowShare - cfg.goldShare);
  return rest < 0.6 ? "fruit" : "gift";
}

/**
 * Did a falling thing go into the basket this frame? It has to cross the rim
 * line from above, inside the mouth plus a forgiving margin of its own radius.
 */
export function caught(x: number, prevY: number, y: number, r: number, rimX: number, rimY: number, rimHalf: number): boolean {
  if (!(prevY <= rimY + r * 0.3 && y >= rimY - r * 0.3)) return false;
  return Math.abs(x - rimX) <= rimHalf + r * 0.6;
}

/**
 * The wind, as a function of time: calm, then a gust that swells and fades,
 * alternating direction. Returns screen widths per second (signed).
 * Calm 4 s, gust 3 s, so a child sees each one coming and going.
 */
export const GUST_PERIOD = 7;
export const GUST_LENGTH = 3;

export function gust(t: number, strength: number): number {
  if (strength <= 0 || t < 0) return 0;
  const cycle = Math.floor(t / GUST_PERIOD);
  const into = t - cycle * GUST_PERIOD - (GUST_PERIOD - GUST_LENGTH);
  if (into < 0) return 0;
  const dir = cycle % 2 === 0 ? 1 : -1;
  return dir * strength * Math.sin((into / GUST_LENGTH) * Math.PI);
}

/** Three stars with only a miss or two; two with a few more; one otherwise. */
export function starsFor(misses: number, goal: number): number {
  if (misses <= Math.max(1, Math.round(goal * 0.2))) return 3;
  if (misses <= Math.round(goal * 0.7)) return 2;
  return 1;
}

/** Slots in the counter: how many fill per row before wrapping. */
export function slotLayout(goal: number, perRow = 6): { rows: number; cols: number } {
  const cols = Math.min(perRow, Math.max(1, goal));
  return { rows: Math.ceil(goal / cols), cols };
}

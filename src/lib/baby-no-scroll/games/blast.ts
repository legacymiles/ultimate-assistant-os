// ---------------------------------------------------------------------------
// Space Blasters — the pure half: the level table, what floats down next, the
// hit test and the score.
//
// This is the "shooting game" the owner asked for for 3–6 year olds, built so
// that nothing in it is violent and nothing can be lost:
//
//   - The targets are BUBBLES with happy faces, not creatures and not enemies.
//     A hit pops one into confetti and a giggle. They never shoot back, there
//     is no damage, no health bar, no game over.
//   - The rocket fires BY ITSELF. A three-year-old cannot steer and fire at
//     once, so steering is the whole interface: the rocket goes where the
//     finger is and the bolts keep coming.
//   - A bubble that drifts off the bottom is simply gone. It costs nothing but
//     a slower fill of the goal row.
//   - Level 1 is six big slow bubbles straight down the middle. By level 10
//     they are small, quick, drift sideways, and the big ones split in two.
//
// Pure: no DOM, no randomness that is not handed in. Tested.
// ---------------------------------------------------------------------------

/** What is floating down. Every one of them is a friendly bubble. */
export type BubbleKind = "plain" | "star" | "big" | "tough";

export interface BlastLevel {
  level: number;
  /** Bubbles to pop to finish the round. */
  goal: number;
  /** Fraction of the screen height a bubble covers per second. */
  fallSpeed: number;
  /** Bubble radius as a fraction of the screen's short side. */
  size: number;
  /** Seconds between one bubble appearing and the next. */
  spawnEvery: number;
  /** Sideways drift, in screen widths per second. 0 = straight down. */
  drift: number;
  /** Seconds between bolts leaving the rocket. */
  fireEvery: number;
  /** Bolts needed to pop a "tough" bubble. */
  toughHits: number;
  /** Share of bubbles that are golden stars (worth three). */
  starShare: number;
  /** Share that are big ones, which split into two small ones when popped. */
  bigShare: number;
  /** Share that are tough ones (a shell that cracks first). */
  toughShare: number;
  /** How many bubbles may be on screen at once. */
  maxOnScreen: number;
  /** Bubbles missed in one round that count as a struggle. */
  struggleAt: number;
}

const clampLevel = (n: number) => Math.max(1, Math.min(10, Math.round(Number.isFinite(n) ? n : 1)));

export function blastLevel(level: number): BlastLevel {
  const l = clampLevel(level);
  const k = (l - 1) / 9;
  return {
    level: l,
    goal: 6 + Math.round(12 * k),
    fallSpeed: 0.06 + 0.1 * k,
    size: 0.115 - 0.045 * k,
    spawnEvery: 1.5 - 0.95 * k,
    drift: l >= 3 ? 0.03 + 0.07 * ((l - 3) / 7) : 0,
    fireEvery: 0.34 - 0.13 * k,
    toughHits: l >= 8 ? 3 : 2,
    starShare: l >= 2 ? 0.1 + 0.08 * k : 0,
    bigShare: l >= 4 ? 0.12 + 0.12 * ((l - 4) / 6) : 0,
    toughShare: l >= 6 ? 0.12 + 0.1 * ((l - 6) / 4) : 0,
    maxOnScreen: 4 + Math.round(7 * k),
    struggleAt: 8 + Math.round(6 * k),
  };
}

/**
 * The kind of the next bubble, from one 0..1 roll.
 *
 * Order matters: stars first so the treat never gets squeezed out by the
 * harder kinds, then tough, then big, then plain.
 */
export function nextBubble(L: BlastLevel, roll: number): BubbleKind {
  const r = Math.min(0.999999, Math.max(0, roll));
  if (r < L.starShare) return "star";
  if (r < L.starShare + L.toughShare) return "tough";
  if (r < L.starShare + L.toughShare + L.bigShare) return "big";
  return "plain";
}

/** How many pops a bubble is worth toward the goal. */
export function worth(kind: BubbleKind): number {
  return kind === "star" ? 3 : 1;
}

/** Hits a bubble takes before it pops. */
export function hitsNeeded(kind: BubbleKind, L: BlastLevel): number {
  return kind === "tough" ? L.toughHits : 1;
}

/** Radius of a bubble in px, for a given screen. */
export function radiusOf(kind: BubbleKind, L: BlastLevel, w: number, h: number): number {
  const base = Math.min(w, h) * L.size;
  return kind === "big" ? base * 1.55 : kind === "star" ? base * 0.9 : base;
}

/**
 * Did this bolt hit this bubble? A generous circle: the bolt's own half-width
 * plus a sixth of the bubble, because a small hand aiming a rocket at a moving
 * target deserves the benefit of the doubt.
 */
export function hits(
  bolt: { x: number; y: number },
  bubble: { x: number; y: number; r: number },
  boltR: number,
): boolean {
  const dx = bolt.x - bubble.x;
  const dy = bolt.y - bubble.y;
  const reach = bubble.r * 1.16 + boltR;
  return dx * dx + dy * dy <= reach * reach;
}

/**
 * Where the rocket should be, given where the finger is. It follows the
 * finger's x and is kept a rocket-width clear of both edges, so it can never
 * be driven off the screen or under the parent's lock in a bottom corner.
 */
export function rocketX(fingerX: number, w: number, rocketW: number, cornerPad: number): number {
  const half = rocketW / 2;
  const lo = Math.max(half, cornerPad);
  const hi = Math.min(w - half, w - cornerPad);
  if (hi <= lo) return w / 2;
  return Math.max(lo, Math.min(hi, fingerX));
}

/**
 * The goal row at the top of the screen: one slot per pop needed, laid out
 * between the two top corners so the parent's key is never underneath.
 */
export function slotLayout(goal: number, w: number, cornerPad: number): { x0: number; step: number; r: number } {
  const n = Math.max(1, Math.floor(goal));
  const span = Math.max(40, w - cornerPad * 2);
  const step = span / n;
  const r = Math.min(step * 0.42, Math.min(w, 900) * 0.035 + 7);
  return { x0: cornerPad + step / 2, step, r };
}

/** 3 stars for a clean round, 2 for a few misses, 1 for getting there anyway. */
export function starsFor(missed: number, goal: number): 1 | 2 | 3 {
  const per = Math.max(0, missed) / Math.max(1, goal);
  return per <= 0.2 ? 3 : per <= 0.6 ? 2 : 1;
}

/** The two small bubbles a big one leaves behind, as offsets from its centre. */
export function splitOffsets(r: number): readonly { dx: number; dy: number; vx: number }[] {
  return [
    { dx: -r * 0.55, dy: -r * 0.1, vx: -0.5 },
    { dx: r * 0.55, dy: -r * 0.1, vx: 0.5 },
  ];
}

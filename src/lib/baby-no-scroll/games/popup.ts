// ---------------------------------------------------------------------------
// Pop-Up Pals — the pure half: the burrows, who pops out of them and when.
//
// Animals pop out of holes in a meadow and duck back down. Tap one and it
// giggles, waves and hands over a flower.
//
// It is two games, chosen by age:
//   babies   every tap is right. Anything popped up counts, and an animal that
//            is up STAYS up until it is tapped, so a baby who takes eight
//            seconds to land a finger still lands it.
//   toddlers a friend asks for one animal by name ("find the bunny!"), and
//            tapping the right one is the win. Tapping a wrong one is only a
//            "not that one" — it waves and ducks, nothing is lost.
//
// Pure: no DOM, no randomness that is not handed in. Tested.
// ---------------------------------------------------------------------------

export const PALS = ["bunny", "mole", "frog", "chick", "kitten", "puppy", "hedgehog", "duck"] as const;
export type PalId = (typeof PALS)[number];

export const PAL_NAME: Record<PalId, string> = {
  bunny: "bunny", mole: "mole", frog: "frog", chick: "chick",
  kitten: "kitten", puppy: "puppy", hedgehog: "hedgehog", duck: "duck",
};

export interface PopupLevel {
  level: number;
  /** Holes in the meadow. */
  holes: number;
  /** How many are up at once. */
  upAtOnce: number;
  /** Seconds an animal stays up before ducking (babies: Infinity). */
  stay: number;
  /** Seconds a hole rests before the next animal. */
  rest: number;
  /** Taps / correct finds to finish the round. */
  goal: number;
  /** How many different animals appear. */
  cast: number;
  /** Wrong taps in one round that count as a struggle. */
  struggleAt: number;
}

const clampLevel = (n: number) => Math.max(1, Math.min(10, Math.round(Number.isFinite(n) ? n : 1)));

export function popupLevel(level: number, baby: boolean): PopupLevel {
  const l = clampLevel(level);
  const k = (l - 1) / 9;
  if (baby) {
    return {
      level: l,
      holes: 4 + Math.min(2, Math.floor(k * 3)),
      upAtOnce: 2 + Math.round(k * 2),
      // A baby's animal never ducks away from them.
      stay: Infinity,
      rest: 0.6,
      goal: 10,
      cast: 4 + Math.round(k * 4),
      struggleAt: 1e9,
    };
  }
  return {
    level: l,
    holes: 5 + Math.round(4 * k),
    upAtOnce: 3 + Math.round(2 * k),
    stay: 4.2 - 1.8 * k,
    rest: 0.9 - 0.4 * k,
    goal: 5 + Math.round(5 * k),
    cast: 4 + Math.round(4 * k),
    struggleAt: 6,
  };
}

/** The animals in play this round. */
export function castFor(L: PopupLevel, rnd: () => number): PalId[] {
  const pool = PALS.slice();
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }
  return pool.slice(0, Math.max(2, Math.min(PALS.length, L.cast)));
}

/**
 * Who to ask for next: one of the animals that is actually up right now, so
 * the answer is always on screen. Falls back to any of the cast when nothing
 * is up yet.
 */
export function askFor(up: readonly PalId[], cast: readonly PalId[], rnd: () => number): PalId {
  const from = up.length ? up : cast;
  return from[Math.floor(rnd() * from.length)] ?? cast[0] ?? "bunny";
}

/**
 * Hole positions on a grid that leaves every corner and the top strip free, as
 * fractions of the screen. Laid out in rows that stagger, like a real meadow.
 */
export function holeGrid(count: number, w: number, h: number, cornerPad: number, topSafe: number): { x: number; y: number; r: number }[] {
  const n = Math.max(1, Math.floor(count));
  const cols = n <= 4 ? 2 : n <= 6 ? 3 : 3;
  const rows = Math.ceil(n / cols);
  const top = topSafe + 20;
  const bottom = h - cornerPad * 0.6;
  const left = cornerPad * 0.35;
  const right = w - cornerPad * 0.35;
  const cw = (right - left) / cols;
  const chh = (bottom - top) / rows;
  const r = Math.min(cw, chh) * 0.34;
  const out: { x: number; y: number; r: number }[] = [];
  for (let i = 0; i < n; i++) {
    const c = i % cols;
    const row = Math.floor(i / cols);
    const stagger = row % 2 === 1 ? cw * 0.22 : -cw * 0.1;
    out.push({
      x: Math.max(left + r, Math.min(right - r, left + cw * (c + 0.5) + stagger)),
      y: top + chh * (row + 0.55),
      r,
    });
  }
  return out;
}

/** Was this tap on this animal? Generous: the whole mound, plus a margin. */
export function tapped(p: { x: number; y: number }, hole: { x: number; y: number; r: number }, popped: number): boolean {
  if (popped < 0.3) return false;
  const dx = p.x - hole.x;
  const dy = p.y - (hole.y - hole.r * popped * 1.1);
  return dx * dx + dy * dy <= Math.pow(hole.r * 1.5, 2);
}

/** 3 stars for finding them without a wrong tap, 2 for a few, 1 for getting there. */
export function starsFor(wrong: number): 1 | 2 | 3 {
  return wrong === 0 ? 3 : wrong <= 3 ? 2 : 1;
}

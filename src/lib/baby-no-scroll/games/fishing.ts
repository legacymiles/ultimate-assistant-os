// ---------------------------------------------------------------------------
// Fishing Friends — the pure half: the level table, the fish, the bite and the
// catch.
//
// A boat sits on the water with the child's character in it. Drag anywhere and
// the hook goes down on a line; the fish nearest the hook swims over, takes it,
// and lifting the finger reels it into the boat with a cheer.
//
// Kindness rules:
//   - There is no aiming and no timing. A fish comes TO the hook, and it comes
//     slowly enough to watch. The only question a child answers is "down, then
//     up".
//   - Nothing is hurt: every fish is kissed, counted and put back, which the
//     game shows by splashing it home out of the boat.
//   - A fish never gets away. Once it is on the hook it stays there.
//   - Babies get three enormous fish that swim at the hook from the moment it
//     touches the water; by level 10 there are small quick ones, a boot that
//     is a joke rather than a punishment, and a rainbow fish worth two.
//
// Pure: no DOM, no randomness that is not handed in. Tested.
// ---------------------------------------------------------------------------

export type CatchKind = "fish" | "rainbow" | "boot" | "crab";

export interface FishingLevel {
  level: number;
  /** Fish to land to finish the round. */
  goal: number;
  /** Fish swimming about at once. */
  school: number;
  /** Fish size as a fraction of the screen's short side. */
  size: number;
  /** Screen widths per second a fish cruises at. */
  swim: number;
  /** Screen widths per second a fish approaches the hook at. */
  bite: number;
  /** How close the hook has to be, as a fraction of the screen height. */
  reach: number;
  /** Share of the school that is a rainbow fish (worth two). */
  rainbowShare: number;
  /** Share that is an old boot — a laugh, never a loss. */
  bootShare: number;
  /** Share that is a crab, which walks the sea floor and tickles. */
  crabShare: number;
  /** Seconds with nothing landed that counts toward a struggle. */
  struggleAfter: number;
}

const clampLevel = (n: number) => Math.max(1, Math.min(10, Math.round(Number.isFinite(n) ? n : 1)));

export function fishingLevel(level: number): FishingLevel {
  const l = clampLevel(level);
  const k = (l - 1) / 9;
  return {
    level: l,
    goal: 3 + Math.round(7 * k),
    school: 3 + Math.round(5 * k),
    size: 0.16 - 0.07 * k,
    swim: 0.05 + 0.09 * k,
    bite: 0.5 + 0.35 * k,
    reach: l === 1 ? 0.5 : 0.36 - 0.16 * k,
    rainbowShare: l >= 4 ? 0.12 + 0.08 * ((l - 4) / 6) : 0,
    bootShare: l >= 6 ? 0.12 : 0,
    crabShare: l >= 3 ? 0.14 : 0,
    struggleAfter: 16,
  };
}

/** What the next thing in the water is, from one 0..1 roll. */
export function nextCatch(L: FishingLevel, roll: number): CatchKind {
  const r = Math.min(0.999999, Math.max(0, roll));
  if (r < L.rainbowShare) return "rainbow";
  if (r < L.rainbowShare + L.bootShare) return "boot";
  if (r < L.rainbowShare + L.bootShare + L.crabShare) return "crab";
  return "fish";
}

/** How much landing this counts toward the goal. A boot counts for nothing but a giggle. */
export function worth(kind: CatchKind): number {
  return kind === "rainbow" ? 2 : kind === "boot" ? 0 : 1;
}

/**
 * Which fish takes the hook: the nearest one within reach, measured in px.
 * Returns the index, or -1 when nothing is close enough. A boot is only ever
 * taken when nothing else is in reach, so a child chasing fish gets fish.
 */
export function biter(
  hook: { x: number; y: number },
  school: readonly { x: number; y: number; kind: CatchKind; hooked: boolean }[],
  reachPx: number,
): number {
  let best = -1;
  let bestD = Infinity;
  let bootIdx = -1;
  let bootD = Infinity;
  for (let i = 0; i < school.length; i++) {
    const f = school[i];
    if (f.hooked) continue;
    const d = Math.hypot(f.x - hook.x, f.y - hook.y);
    if (d > reachPx) continue;
    if (f.kind === "boot") {
      if (d < bootD) {
        bootD = d;
        bootIdx = i;
      }
    } else if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best >= 0 ? best : bootIdx;
}

/**
 * Where the water starts, as a y in px. The boat floats on it and the hook
 * only fishes below it.
 */
export function waterLine(h: number): number {
  return h * 0.34;
}

/**
 * How far down the hook may go: never into the bottom corners where the
 * parent's lock lives, so a child reeling in never catches the key.
 */
export function hookDepth(y: number, h: number, cornerPad: number): number {
  return Math.max(waterLine(h) + 10, Math.min(h - cornerPad * 0.5, y));
}

/** 3 stars for a quick round, 2 for a steady one, 1 for getting there. */
export function starsFor(seconds: number, goal: number): 1 | 2 | 3 {
  const per = Math.max(0, seconds) / Math.max(1, goal);
  return per <= 5 ? 3 : per <= 10 ? 2 : 1;
}

// ---------------------------------------------------------------------------
// Block Tower — the pure half: the swing, the drop, the overlap and the score.
//
// A block swings across the top of the screen on a crane. Tap anywhere and it
// drops onto the tower below. Whatever hangs over the edge is trimmed off, so
// a sloppy stack gets narrower and a careful one stays wide. Reach the cloud
// line and the round is won.
//
// Kindness rules:
//   - A block can never miss. Dropped right off the side it still lands,
//     trimmed to a sliver, and the tower goes on.
//   - The trim is forgiving: an overhang under a tenth of the block is treated
//     as a perfect landing, which is what makes a toddler feel accurate.
//   - A perfect landing gives the block its full width BACK, so a child who is
//     getting good actually undoes earlier wobbles.
//   - There is no timer and no fall. Nothing collapses.
//
// Pure: no DOM, no clock. Tested.
// ---------------------------------------------------------------------------

export interface TowerLevel {
  level: number;
  /** Blocks to stack to reach the clouds. */
  goal: number;
  /** The first block's width as a fraction of the screen width. */
  startWidth: number;
  /** Screen widths per second the crane swings at. */
  swing: number;
  /** Seconds a block takes to fall one screen height. */
  fallTime: number;
  /** An overhang under this fraction of the block counts as perfect. */
  forgive: number;
  /** The crane changes direction partway across, from this level up. */
  tricky: boolean;
  /** Narrower than this fraction of the start and the game helps out. */
  rescueAt: number;
  /** Bad landings in one round that count as a struggle. */
  struggleAt: number;
}

const clampLevel = (n: number) => Math.max(1, Math.min(10, Math.round(Number.isFinite(n) ? n : 1)));

export function towerLevel(level: number): TowerLevel {
  const l = clampLevel(level);
  const k = (l - 1) / 9;
  return {
    level: l,
    goal: 5 + Math.round(10 * k),
    startWidth: 0.52 - 0.17 * k,
    swing: 0.22 + 0.4 * k,
    fallTime: 0.52 - 0.14 * k,
    forgive: 0.16 - 0.1 * k,
    tricky: l >= 7,
    rescueAt: 0.22,
    struggleAt: 4,
  };
}

export interface Block {
  /** Centre x, in px. */
  x: number;
  /** Width, in px. */
  w: number;
}

export type Landing = "perfect" | "good" | "sliver";

export interface LandResult {
  /** The block as it ends up, trimmed. */
  block: Block;
  /** The piece that fell away, or null when the landing was perfect. */
  offcut: Block | null;
  kind: Landing;
}

/**
 * Drop `falling` onto `onto`.
 *
 * A perfect landing (within the level's forgiveness) snaps to the block below
 * and KEEPS ITS WIDTH — that is the reward, and it is what stops a long game
 * from being a slow slide into a sliver. Otherwise the overhang is trimmed off
 * and becomes an offcut that tumbles away.
 */
export function land(falling: Block, onto: Block, L: TowerLevel): LandResult {
  const off = falling.x - onto.x;
  const overhang = Math.abs(off);
  if (overhang <= falling.w * L.forgive) {
    return { block: { x: onto.x, w: falling.w }, offcut: null, kind: "perfect" };
  }
  const keep = Math.max(0, Math.min(falling.w, onto.w) - (overhang - 0));
  if (keep <= 2) {
    // Dropped clean off the side: the game catches it rather than losing it.
    const w = Math.max(falling.w * 0.18, 10);
    return { block: { x: onto.x + Math.sign(off) * (onto.w / 2 - w / 2), w }, offcut: null, kind: "sliver" };
  }
  const centre = off > 0 ? falling.x - (falling.w - keep) / 2 : falling.x + (falling.w - keep) / 2;
  const cutW = falling.w - keep;
  const cutX = off > 0 ? falling.x + keep / 2 : falling.x - keep / 2;
  return {
    block: { x: centre, w: keep },
    offcut: { x: cutX, w: cutW },
    kind: keep < falling.w * 0.55 ? "sliver" : "good",
  };
}

/** The crane's x at time t, bouncing between the two edges. */
export function craneX(t: number, w: number, blockW: number, L: TowerLevel): number {
  const half = blockW / 2;
  const span = Math.max(1, w - blockW);
  const speed = L.swing * w;
  // A triangle wave: across, back, across.
  const period = (span * 2) / speed;
  const phase = ((t % period) + period) % period;
  const k = phase < period / 2 ? phase / (period / 2) : 2 - phase / (period / 2);
  const extra = L.tricky ? Math.sin(t * 3.1) * span * 0.06 : 0;
  return Math.max(half, Math.min(w - half, half + span * k + extra));
}

/** When the tower gets too thin, the next block comes down a bit wider. */
export function rescueWidth(current: number, startPx: number, L: TowerLevel): number {
  return current < startPx * L.rescueAt ? Math.min(startPx, current * 1.8) : current;
}

/** 3 stars for mostly perfect, 2 for a steady tower, 1 for finishing it. */
export function starsFor(perfects: number, goal: number): 1 | 2 | 3 {
  const share = Math.max(0, perfects) / Math.max(1, goal);
  return share >= 0.6 ? 3 : share >= 0.25 ? 2 : 1;
}

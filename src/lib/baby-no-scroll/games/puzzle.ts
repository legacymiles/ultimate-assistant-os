// ---------------------------------------------------------------------------
// Puzzle Adventure — the rules, with no canvas in sight.
//
// Everything the game decides lives here so it can be tested: which world a
// level opens, how many pieces it is cut into, how strong the ghost picture
// is, which edges get a tab and which a blank, where the loose pieces lie on a
// screen of any shape, and how many stars a round earns.
//
// The design decisions, in plain words:
//   - A level is a world. Level n is world (n-1) % 6, so every puzzle the
//     child finishes opens the next world on the little map.
//   - Pieces grow slowly: 4 → 6 → 9 → 12 → 16. The ghost picture in the frame
//     fades as they grow, and only the last band (9+) turns some pieces round,
//     because rotation is a second idea a four-year-old should meet once the
//     first one is easy.
//   - The snap is generous and shrinks with level, but never below 0.6 of a
//     piece — a child who gets close has got it right.
//   - Loose pieces are laid out on a grid that skips the frame, the four
//     corner squares (the parent's lock lives in one), the top-centre home
//     bubble and the world map. When the screen is too small for them all at
//     full size they shrink in the tray and grow back to size when lifted.
// ---------------------------------------------------------------------------

export const WORLDS = ["reef", "dino", "castle", "space", "farm", "pirate"] as const;
export type WorldId = (typeof WORLDS)[number];

/** The picture is always 4:3, so the frame and every cell keep one shape. */
export const PICTURE_ASPECT = 4 / 3;

export function worldIndexForLevel(level: number): number {
  const n = Math.max(1, Math.floor(level));
  return (n - 1) % WORLDS.length;
}

export function worldForLevel(level: number): WorldId {
  return WORLDS[worldIndexForLevel(level)];
}

export interface PuzzleSpec {
  cols: number;
  rows: number;
  /** 0..1 opacity of the faint picture in the frame. */
  ghost: number;
  /** Draw the faint cut lines inside the frame (the youngest levels). */
  cutLines: boolean;
  /** How many pieces start turned a quarter, half or three-quarters round. */
  rotated: number;
  /** Snap radius as a fraction of the larger cell side. Never below 0.6. */
  snap: number;
}

export function puzzleSpec(level: number): PuzzleSpec {
  const n = Math.max(1, Math.min(10, Math.floor(level)));
  if (n <= 2) return { cols: 2, rows: 2, ghost: n === 1 ? 0.55 : 0.45, cutLines: true, rotated: 0, snap: 1.0 };
  if (n <= 4) return { cols: 3, rows: 2, ghost: n === 3 ? 0.38 : 0.3, cutLines: n === 3, rotated: 0, snap: 0.9 };
  if (n <= 6) return { cols: 3, rows: 3, ghost: n === 5 ? 0.18 : 0.14, cutLines: false, rotated: 0, snap: 0.8 };
  if (n <= 8) return { cols: 4, rows: 3, ghost: n === 7 ? 0.1 : 0.07, cutLines: false, rotated: 0, snap: 0.72 };
  return { cols: 4, rows: 4, ghost: 0, cutLines: false, rotated: n === 9 ? 4 : 6, snap: 0.65 };
}

// --- seeded randomness -------------------------------------------------------

/** mulberry32: small, fast, good enough to lay out a puzzle the same way twice. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// --- the cut -----------------------------------------------------------------

/** +1 = a tab sticking out, -1 = a blank cut in, 0 = a flat border edge. */
export type Edge = -1 | 0 | 1;

export interface PieceCut {
  col: number;
  row: number;
  top: Edge;
  right: Edge;
  bottom: Edge;
  left: Edge;
}

/**
 * Every piece's four edges. A shared edge is a tab on one side and the
 * matching blank on the other; the outside of the picture is flat.
 */
export function cutPieces(cols: number, rows: number, rnd: () => number): PieceCut[] {
  // vertical[r][c] is the edge between (c, r) and (c + 1, r), from the left piece's view.
  const vertical: Edge[][] = [];
  const horizontal: Edge[][] = [];
  for (let r = 0; r < rows; r++) {
    vertical.push([]);
    for (let c = 0; c < cols - 1; c++) vertical[r].push(rnd() < 0.5 ? 1 : -1);
  }
  // horizontal[r][c] is the edge between (c, r) and (c, r + 1), from the upper piece's view.
  for (let r = 0; r < rows - 1; r++) {
    horizontal.push([]);
    for (let c = 0; c < cols; c++) horizontal[r].push(rnd() < 0.5 ? 1 : -1);
  }
  const out: PieceCut[] = [];
  const flip = (e: Edge): Edge => (e === 1 ? -1 : e === -1 ? 1 : 0);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      out.push({
        col: c,
        row: r,
        top: r === 0 ? 0 : flip(horizontal[r - 1][c]),
        bottom: r === rows - 1 ? 0 : horizontal[r][c],
        left: c === 0 ? 0 : flip(vertical[r][c - 1]),
        right: c === cols - 1 ? 0 : vertical[r][c],
      });
    }
  }
  return out;
}

/**
 * One jigsaw edge as cubic segments in edge space: u runs 0→1 along the edge,
 * v is outward, in units of the cell's SHORTER side (so a knob stays round on
 * a wide cell). Each segment is [c1u, c1v, c2u, c2v, u, v]. A blank is the
 * same curve with v flipped; flat is one straight segment.
 */
export type EdgeSegment = readonly [number, number, number, number, number, number];

const TAB: readonly EdgeSegment[] = [
  [0.22, 0, 0.42, -0.03, 0.39, 0.07],
  [0.36, 0.15, 0.25, 0.29, 0.5, 0.29],
  [0.75, 0.29, 0.64, 0.15, 0.61, 0.07],
  [0.58, -0.03, 0.78, 0, 1, 0],
];

/** How far a tab reaches out of its cell, in units of the shorter cell side. */
export const TAB_REACH = 0.3;

export function edgeCurve(dir: Edge): EdgeSegment[] {
  if (dir === 0) return [[1 / 3, 0, 2 / 3, 0, 1, 0]];
  // "+ 0" turns a -0 into 0, so a flat end stays exactly flat.
  return TAB.map(([a, b, c, d, e, f]) => [a, b * dir + 0, c, d * dir + 0, e, f * dir + 0] as const);
}

// --- the board ---------------------------------------------------------------

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The arcade's reserved squares: four corners and the top-centre home bubble. */
export const CORNER = 110;
export const TOP_BUBBLE = { w: 180, h: 96 };

export function reservedRects(w: number, h: number): Rect[] {
  return [
    { x: 0, y: 0, w: CORNER, h: CORNER },
    { x: w - CORNER, y: 0, w: CORNER, h: CORNER },
    { x: 0, y: h - CORNER, w: CORNER, h: CORNER },
    { x: w - CORNER, y: h - CORNER, w: CORNER, h: CORNER },
    { x: w / 2 - TOP_BUBBLE.w / 2, y: 0, w: TOP_BUBBLE.w, h: TOP_BUBBLE.h },
  ];
}

export function overlaps(a: Rect, b: Rect, pad = 0): boolean {
  return a.x < b.x + b.w + pad && a.x + a.w > b.x - pad && a.y < b.y + b.h + pad && a.y + a.h > b.y - pad;
}

/**
 * The world-map strip: bottom centre, between the bottom corner squares. On a
 * screen too narrow for it to sit there at a readable size it rises to sit
 * just above them instead.
 */
export function mapStrip(w: number, h: number): Rect {
  const between = w - 2 * (CORNER + 8);
  const ideal = Math.min(360, w - 40);
  if (between >= 260) {
    const sw = Math.min(ideal, between);
    return { x: (w - sw) / 2, y: h - 70, w: sw, h: 60 };
  }
  const sw = Math.max(120, ideal);
  return { x: (w - sw) / 2, y: h - CORNER - 66, w: sw, h: 58 };
}

/** The frame the picture is built in: centred, as big as the tray around it allows. */
export function frameRect(w: number, h: number): Rect {
  const strip = mapStrip(w, h);
  const top = 100;
  const bottom = strip.y - 10;
  const landscape = w > h * 1.15;
  let fw: number;
  if (landscape) {
    fw = Math.min(w * 0.52, (bottom - top) * 0.86 * PICTURE_ASPECT);
  } else {
    fw = Math.min(w * 0.86, (bottom - top) * 0.46 * PICTURE_ASPECT);
  }
  fw = Math.max(120, fw);
  const fh = fw / PICTURE_ASPECT;
  const cy = landscape ? (top + bottom) / 2 : top + (bottom - top) * 0.5;
  return { x: (w - fw) / 2, y: cy - fh / 2, w: fw, h: fh };
}

export interface Tray {
  /** Scale a loose piece is drawn at while it rests (1 = its size in the frame). */
  scale: number;
  /** Centres for each loose piece, n of them. */
  slots: { x: number; y: number }[];
}

/**
 * Where the loose pieces rest. Tries full size first and shrinks until n
 * pieces fit around the frame without touching anything reserved; on a tiny
 * screen the last few share slots, slightly offset, like a real pile.
 */
export function layoutTray(
  w: number,
  h: number,
  frame: Rect,
  footW: number,
  footH: number,
  n: number,
  rnd: () => number,
): Tray {
  const blocked = [...reservedRects(w, h), mapStrip(w, h)];
  const frameZone: Rect = { x: frame.x - 14, y: frame.y - 14, w: frame.w + 28, h: frame.h + 28 };
  const margin = 6;
  let best: { scale: number; cands: { x: number; y: number }[] } = { scale: 0.4, cands: [] };
  for (let s = 1; s >= 0.399; s -= 0.05) {
    const fw = footW * s;
    const fh = footH * s;
    const stepX = fw * 1.04;
    const stepY = fh * 1.04;
    const cands: { x: number; y: number }[] = [];
    const cols = Math.floor((w - margin * 2) / stepX);
    const rows = Math.floor((h - margin * 2) / stepY);
    const offX = (w - cols * stepX) / 2;
    const offY = (h - rows * stepY) / 2;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cx = offX + stepX * (c + 0.5);
        const cy = offY + stepY * (r + 0.5);
        const box: Rect = { x: cx - fw / 2, y: cy - fh / 2, w: fw, h: fh };
        if (overlaps(box, frameZone)) continue;
        if (blocked.some((b) => overlaps(box, b, 4))) continue;
        cands.push({ x: cx, y: cy });
      }
    }
    if (cands.length > best.cands.length || s === 1) best = { scale: s, cands };
    if (cands.length >= n) {
      best = { scale: s, cands };
      break;
    }
  }
  const cands = best.cands.slice();
  // Shuffle so the pile is scattered, not sorted.
  for (let i = cands.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [cands[i], cands[j]] = [cands[j], cands[i]];
  }
  const slots: { x: number; y: number }[] = [];
  if (cands.length === 0) {
    // Nowhere free at all (a screen smaller than any phone): stack under the frame.
    for (let i = 0; i < n; i++) slots.push({ x: w / 2 + (i - n / 2) * 6, y: Math.min(h - 40, frame.y + frame.h + 30) });
    return { scale: best.scale, slots };
  }
  for (let i = 0; i < n; i++) {
    const c = cands[i % cands.length];
    const lap = Math.floor(i / cands.length);
    slots.push({ x: c.x + lap * 10, y: c.y + lap * 8 });
  }
  return { scale: best.scale, slots };
}

// --- the round ---------------------------------------------------------------

/** Within reach of home, and the right way up. */
export function snaps(
  piece: { x: number; y: number; rot: number },
  home: { x: number; y: number },
  radius: number,
): boolean {
  if (((piece.rot % 4) + 4) % 4 !== 0) return false;
  const dx = piece.x - home.x;
  const dy = piece.y - home.y;
  return dx * dx + dy * dy <= radius * radius;
}

/** Stars by misses (a drop in the frame that was not home). */
export function starsFor(misses: number, pieces: number): number {
  if (misses <= Math.max(1, Math.floor(pieces / 4))) return 3;
  if (misses <= Math.ceil(pieces * 0.75)) return 2;
  return 1;
}

/** When a child is clearly floundering: four misses, more on big puzzles. */
export function struggleAt(pieces: number): number {
  return Math.max(4, Math.round(pieces * 0.5));
}

/** Which pieces start turned, and by how many quarter turns (1..3). */
export function startRotations(n: number, count: number, rnd: () => number): number[] {
  const rot = new Array<number>(n).fill(0);
  const idx = Array.from({ length: n }, (_, i) => i);
  for (let i = idx.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [idx[i], idx[j]] = [idx[j], idx[i]];
  }
  for (let k = 0; k < Math.min(count, n); k++) rot[idx[k]] = 1 + Math.floor(rnd() * 3);
  return rot;
}

export interface MapStop {
  world: WorldId;
  current: boolean;
  /** Finished at least once. */
  done: boolean;
  /** Not reached yet on the first lap. */
  locked: boolean;
}

/** The six stops on the world map for a level. */
export function worldMap(level: number): MapStop[] {
  const n = Math.max(1, Math.floor(level));
  const cur = worldIndexForLevel(n);
  return WORLDS.map((world, i) => ({
    world,
    current: i === cur,
    done: n - 1 > i,
    locked: i > n - 1,
  }));
}

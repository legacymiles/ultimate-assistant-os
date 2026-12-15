// ---------------------------------------------------------------------------
// Build a City — the rules, with no canvas in them.
//
// Everything a test can pin down lives here so the game file only draws:
//
//   - the level table: a bigger island and more kinds of piece as the level
//     climbs (six kinds at level 1, all ten by level 5), and the "wish
//     bubbles" mechanic from level 4 (a townsperson asks for a park, and
//     building one anywhere grants it)
//   - road autotiling. There is ONE road piece in the tray. A road tile looks
//     at its four neighbours and becomes a dot, a dead end, a straight, a
//     corner, a T or a crossing by itself — a five-year-old lays a line of
//     tiles and gets a street, never a puzzle about which road piece to pick
//   - the road graph the little cars drive along: at every tile a car picks a
//     road it did not just come from, and only turns back at a dead end
//   - loop detection (union-find: an edge that joins two tiles already joined
//     closes a loop), building counts and the milestone queue that spaces the
//     cheers at least ~20 s apart so a busy builder is not drowned in them
//   - the isometric projection both ways, where a dropped piece lands (the
//     nearest free tile within a generous radius, so a sloppy drop still
//     snaps), and the save format, parsed defensively because localStorage is
//     whatever an old version or a curious parent left there
// ---------------------------------------------------------------------------

export type PieceKind =
  | "road"
  | "house"
  | "tree"
  | "park"
  | "shop"
  | "pond"
  | "school"
  | "fire"
  | "windmill"
  | "rocket";

/** Tray order, which is also unlock order. */
export const PIECE_ORDER: readonly PieceKind[] = [
  "road",
  "house",
  "tree",
  "park",
  "shop",
  "pond",
  "school",
  "fire",
  "windmill",
  "rocket",
];

/** What counts towards "5 buildings": things people live and work in, not scenery. */
export const BUILDING_KINDS: readonly PieceKind[] = ["house", "shop", "school", "fire", "windmill", "rocket"];

export function isPieceKind(v: unknown): v is PieceKind {
  return typeof v === "string" && (PIECE_ORDER as readonly string[]).includes(v);
}

export const STORAGE_KEY = "baby-no-scroll:city:v1";

// --- levels -------------------------------------------------------------------

export interface CityLevel {
  level: number;
  /** Island is size x size tiles. */
  size: number;
  kinds: PieceKind[];
  /** Townspeople ask for things in thought bubbles. */
  wishes: boolean;
  /** Seconds between wishes. */
  wishEvery: number;
}

const SIZES = [5, 5, 6, 6, 7, 7, 8, 8, 9, 9];

export function cityLevel(level: number): CityLevel {
  const l = Math.max(1, Math.min(10, Math.round(Number.isFinite(level) ? level : 1)));
  return {
    level: l,
    size: SIZES[l - 1],
    kinds: PIECE_ORDER.slice(0, Math.min(PIECE_ORDER.length, 5 + l)),
    wishes: l >= 4,
    wishEvery: l >= 8 ? 14 : 20,
  };
}

// --- cells ---------------------------------------------------------------------

export type Cells = Map<string, PieceKind>;
export type ReadCells = ReadonlyMap<string, PieceKind>;

export const cellKey = (x: number, y: number) => `${x},${y}`;

export function parseKey(k: string): { x: number; y: number } {
  const [a, b] = k.split(",");
  return { x: Number(a), y: Number(b) };
}

export const inBounds = (size: number, x: number, y: number) => x >= 0 && y >= 0 && x < size && y < size;

export function countBuildings(cells: ReadCells): number {
  let n = 0;
  for (const k of cells.values()) if ((BUILDING_KINDS as readonly string[]).includes(k)) n++;
  return n;
}

// --- roads ---------------------------------------------------------------------

export const N = 1;
export const E = 2;
export const S = 4;
export const W = 8;

/** Grid directions. +x runs down-right on screen, +y down-left. */
export const DIRS = [
  { bit: N, dx: 0, dy: -1 },
  { bit: E, dx: 1, dy: 0 },
  { bit: S, dx: 0, dy: 1 },
  { bit: W, dx: -1, dy: 0 },
] as const;

const isRoad = (cells: ReadCells, x: number, y: number) => cells.get(cellKey(x, y)) === "road";

/** Which neighbours of (x, y) are road, as N|E|S|W bits. */
export function roadMask(cells: ReadCells, x: number, y: number): number {
  let m = 0;
  for (const d of DIRS) if (isRoad(cells, x + d.dx, y + d.dy)) m |= d.bit;
  return m;
}

export type RoadShape = "dot" | "end" | "straight" | "corner" | "tee" | "cross";

export function roadShape(mask: number): RoadShape {
  const bits = ((mask & N) ? 1 : 0) + ((mask & E) ? 1 : 0) + ((mask & S) ? 1 : 0) + ((mask & W) ? 1 : 0);
  if (bits === 0) return "dot";
  if (bits === 1) return "end";
  if (bits === 2) return mask === (N | S) || mask === (E | W) ? "straight" : "corner";
  if (bits === 3) return "tee";
  return "cross";
}

export interface Tile {
  x: number;
  y: number;
}

/**
 * Where a car on `at`, having come from `from`, drives next. It never turns
 * back unless it must (a dead end), and r (0..1) picks among the choices so
 * a crossing sends cars every which way. null: this tile has no road around it.
 */
export function nextRoadStep(cells: ReadCells, at: Tile, from: Tile | null, r: number): Tile | null {
  const options: Tile[] = [];
  for (const d of DIRS) {
    const x = at.x + d.dx;
    const y = at.y + d.dy;
    if (isRoad(cells, x, y)) options.push({ x, y });
  }
  if (options.length === 0) return null;
  const forward = from ? options.filter((o) => o.x !== from.x || o.y !== from.y) : options;
  const list = forward.length ? forward : options;
  const i = Math.min(list.length - 1, Math.max(0, Math.floor(r * list.length)));
  return list[i];
}

/** Does the road network contain a loop a car could drive round forever? */
export function hasRoadLoop(cells: ReadCells): boolean {
  const parent = new Map<string, string>();
  const find = (k: string): string => {
    let p = parent.get(k) ?? k;
    while (p !== (parent.get(p) ?? p)) p = parent.get(p) ?? p;
    parent.set(k, p);
    return p;
  };
  for (const [k, kind] of cells) {
    if (kind !== "road") continue;
    const { x, y } = parseKey(k);
    // Each undirected edge once: only look east and south.
    for (const [dx, dy] of [
      [1, 0],
      [0, 1],
    ] as const) {
      const n = cellKey(x + dx, y + dy);
      if (cells.get(n) !== "road") continue;
      const a = find(k);
      const b = find(n);
      if (a === b) return true;
      parent.set(a, b);
    }
  }
  return false;
}

/** Tiles in the biggest connected stretch of road. */
export function largestRoad(cells: ReadCells): number {
  const seen = new Set<string>();
  let best = 0;
  for (const [k, kind] of cells) {
    if (kind !== "road" || seen.has(k)) continue;
    let n = 0;
    const stack = [k];
    seen.add(k);
    while (stack.length) {
      const cur = stack.pop() as string;
      n++;
      const { x, y } = parseKey(cur);
      for (const d of DIRS) {
        const nk = cellKey(x + d.dx, y + d.dy);
        if (cells.get(nk) === "road" && !seen.has(nk)) {
          seen.add(nk);
          stack.push(nk);
        }
      }
    }
    best = Math.max(best, n);
  }
  return best;
}

/** Is (x, y) next to a tile of this kind? (A car passing a school.) */
export function besideKind(cells: ReadCells, x: number, y: number, kind: PieceKind): boolean {
  for (const d of DIRS) if (cells.get(cellKey(x + d.dx, y + d.dy)) === kind) return true;
  return false;
}

/** First road tile next to (x, y), for the fire truck to drive out onto. */
export function roadBeside(cells: ReadCells, x: number, y: number): Tile | null {
  for (const d of DIRS) if (isRoad(cells, x + d.dx, y + d.dy)) return { x: x + d.dx, y: y + d.dy };
  return null;
}

// --- milestones -------------------------------------------------------------------

/**
 * Milestones that follow from the city as it stands. Building counts go on
 * forever in fives past ten, so an older child always has the next one coming.
 */
export function structuralMilestones(cells: ReadCells): string[] {
  const out: string[] = [];
  if (largestRoad(cells) >= 3) out.push("road");
  if (hasRoadLoop(cells)) out.push("loop");
  const b = countBuildings(cells);
  if (b >= 5) out.push("b5");
  for (let n = 10; n <= b; n += 5) out.push(`b${n}`);
  const kinds = new Set(cells.values());
  if (kinds.size >= 5) out.push("variety");
  return out;
}

/** Event milestones ("e:…") belong to one play session; the rest are kept with the city. */
export const isEventMilestone = (id: string) => id.startsWith("e:");

export interface MilestoneQueue {
  done: string[];
  pending: string[];
  /** Seconds (game clock) of the last cheer; -Infinity before the first. */
  lastWin: number;
}

export const MILESTONE_SPACING = 20;
/** Stale news is not news: a child who earned four things at once gets two cheers. */
const PENDING_CAP = 2;

export function newQueue(done: readonly string[] = []): MilestoneQueue {
  return { done: [...done], pending: [], lastWin: -Infinity };
}

/** Record milestones. New ones queue for a cheer unless `silent` (a city loaded from storage). */
export function noteMilestones(q: MilestoneQueue, ids: readonly string[], silent = false): MilestoneQueue {
  const fresh = ids.filter((id) => !q.done.includes(id));
  if (!fresh.length) return q;
  const done = [...q.done, ...fresh];
  if (silent) return { ...q, done };
  const pending = [...q.pending, ...fresh].slice(-PENDING_CAP);
  return { ...q, done, pending };
}

/** Is it time for the next cheer? Returns the milestone to celebrate, if any. */
export function pumpMilestones(
  q: MilestoneQueue,
  now: number,
  spacing = MILESTONE_SPACING,
): { q: MilestoneQueue; fire: string | null } {
  if (!q.pending.length || now - q.lastWin < spacing) return { q, fire: null };
  const [fire, ...rest] = q.pending;
  return { q: { ...q, pending: rest, lastWin: now }, fire };
}

// --- wishes (level 4+) -------------------------------------------------------------

/** What a townsperson wishes for: something unlocked and not a road, rarest in town first. */
export function pickWish(kinds: readonly PieceKind[], cells: ReadCells, r: number): PieceKind | null {
  const options = kinds.filter((k) => k !== "road");
  if (!options.length) return null;
  const count = (k: PieceKind) => {
    let n = 0;
    for (const v of cells.values()) if (v === k) n++;
    return n;
  };
  const least = Math.min(...options.map(count));
  const rare = options.filter((k) => count(k) === least);
  return rare[Math.min(rare.length - 1, Math.floor(Math.max(0, r) * rare.length))];
}

// --- isometric projection ------------------------------------------------------------

export interface IsoLayout {
  /** Screen position of grid corner (0, 0) — the island's top vertex. */
  ox: number;
  oy: number;
  /** Tile width and height on screen (th = tw / 2). */
  tw: number;
  th: number;
  size: number;
}

/** Room the layout must leave: the top-centre home bubble, and the tray along the bottom. */
export const TOP_CLEAR = 104;

/**
 * Fit a size x size diamond into the space between the top clearance and the
 * tray, leaving headroom above for buildings and a margin for the cliff.
 */
export function isoLayout(w: number, h: number, size: number, trayTop: number): IsoLayout {
  const top = TOP_CLEAR + Math.min(60, h * 0.06);
  const cliff = 0.35; // cliff depth below the diamond, in tile heights
  const availH = Math.max(80, trayTop - 14 - top);
  const availW = Math.max(120, w - 24);
  const thFromH = availH / (size + cliff * 2);
  const thFromW = availW / (size * 2);
  const th = Math.max(10, Math.min(thFromH, thFromW, 70));
  const tw = th * 2;
  const used = th * size;
  const oy = top + Math.max(0, (availH - used - th * cliff) / 2);
  return { ox: w / 2, oy, tw, th, size };
}

/** Grid point (fractional) to screen. Tile (i, j) has its centre at (i + .5, j + .5). */
export function toScreen(L: IsoLayout, gx: number, gy: number): { x: number; y: number } {
  return { x: L.ox + (gx - gy) * (L.tw / 2), y: L.oy + (gx + gy) * (L.th / 2) };
}

export function toGrid(L: IsoLayout, px: number, py: number): { gx: number; gy: number } {
  const a = (px - L.ox) / (L.tw / 2);
  const b = (py - L.oy) / (L.th / 2);
  return { gx: (a + b) / 2, gy: (b - a) / 2 };
}

// --- dropping ---------------------------------------------------------------------------

export type DropResult = { kind: "cell"; x: number; y: number } | { kind: "off" } | { kind: "bounce" };

/**
 * Where a piece released at grid point (gx, gy) goes. Over the island (or just
 * past its edge) it snaps to the nearest free tile within 1.6 tiles — a sloppy
 * drop still lands. Well past the edge is "off" (a placed piece dropped there
 * is removed; a new one floats home). Nowhere free nearby: "bounce".
 * `ignore` is the tile the piece is being moved from, which counts as free.
 */
export function dropTarget(cells: ReadCells, size: number, gx: number, gy: number, ignore?: string): DropResult {
  const out = Math.max(0 - gx, gx - size, 0 - gy, gy - size, 0);
  if (out > 0.7) return { kind: "off" };
  let best: { x: number; y: number } | null = null;
  let bestD = 1.6;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const k = cellKey(x, y);
      if (cells.has(k) && k !== ignore) continue;
      const d = Math.hypot(x + 0.5 - gx, y + 0.5 - gy);
      if (d < bestD) {
        bestD = d;
        best = { x, y };
      }
    }
  }
  return best ? { kind: "cell", ...best } : { kind: "bounce" };
}

/**
 * Where the hint hand suggests dropping a piece: for a road, the free tile
 * that extends the longest road; otherwise the free tile nearest the middle.
 */
export function suggestCell(cells: ReadCells, size: number, kind: PieceKind): Tile | null {
  let best: Tile | null = null;
  let bestScore = -Infinity;
  const mid = (size - 1) / 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (cells.has(cellKey(x, y))) continue;
      let score = -Math.hypot(x - mid, y - mid);
      if (kind === "road" && roadMask(cells, x, y)) score += 10;
      if (kind !== "road" && roadMask(cells, x, y)) score += 3; // buildings like a street out front
      if (score > bestScore) {
        bestScore = score;
        best = { x, y };
      }
    }
  }
  return best;
}

// --- saving ---------------------------------------------------------------------------------

export interface CitySave {
  v: 1;
  cells: [number, number, PieceKind][];
  done: string[];
}

export function serializeCity(cells: ReadCells, done: readonly string[]): string {
  const list: [number, number, PieceKind][] = [];
  for (const [k, kind] of cells) {
    const { x, y } = parseKey(k);
    list.push([x, y, kind]);
  }
  const save: CitySave = { v: 1, cells: list, done: done.filter((d) => !isEventMilestone(d)) };
  return JSON.stringify(save);
}

/**
 * Read a saved city. Anything malformed is dropped piece by piece rather than
 * losing the whole town. Tiles outside today's island are kept (a level eased
 * down shows a smaller island; the far tiles come back when it grows again).
 */
export function parseCity(raw: string | null): { cells: Cells; done: string[] } {
  const cells: Cells = new Map();
  const done: string[] = [];
  if (!raw) return { cells, done };
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { cells, done };
  }
  if (!data || typeof data !== "object") return { cells, done };
  const obj = data as { cells?: unknown; done?: unknown };
  if (Array.isArray(obj.cells)) {
    for (const c of obj.cells) {
      if (!Array.isArray(c) || c.length < 3) continue;
      const [x, y, kind] = c as unknown[];
      if (typeof x !== "number" || typeof y !== "number" || !Number.isInteger(x) || !Number.isInteger(y)) continue;
      if (x < 0 || y < 0 || x > 40 || y > 40 || !isPieceKind(kind)) continue;
      cells.set(cellKey(x, y), kind);
    }
  }
  if (Array.isArray(obj.done)) for (const d of obj.done) if (typeof d === "string" && !isEventMilestone(d)) done.push(d);
  return { cells, done };
}

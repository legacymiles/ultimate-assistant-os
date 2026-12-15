// ---------------------------------------------------------------------------
// God's Army — the maps.
//
// A map is pure data: a box of cover, two sets of spawn pads, a palette, and
// one gimmick that only happens here. The renderer and the sim read the same
// numbers, so what you shoot is exactly what you see.
// ---------------------------------------------------------------------------

export interface Block {
  x: number;
  z: number;
  /** Full width on x. */
  w: number;
  /** Full depth on z. */
  d: number;
  /** Top of the block above the ground. */
  h: number;
  /**
   * Bottom of the block above the ground (default 0, standing on the floor).
   * Above 0 it is a slab you can walk under and stand on: a catwalk, an upper
   * floor, a tunnel's roof, a sniper deck.
   */
  y?: number;
  /** Lets the renderer vary materials without the sim caring. */
  kind?: "wall" | "crate" | "shelf" | "rock" | "tree" | "glass" | "pillar" | "barrier" | "metal" | "concrete" | "stairs" | "deck";
}

/** Bottom of a block above the ground. */
export function baseOf(b: Block): number {
  return b.y ?? 0;
}

export interface Zone {
  name: string;
  x: number;
  z: number;
  w: number;
  d: number;
}

export interface MapPalette {
  sky: string;
  fog: string;
  fogNear: number;
  fogFar: number;
  floor: string;
  wall: string;
  accent: string;
  /** Hemisphere light ground tint. */
  ground: string;
  /** 0 = pitch dark, 1 = noon. */
  light: number;
}

export type GimmickId =
  | "aisles"
  | "cages"
  | "bloom"
  | "fog"
  | "pumpkins"
  | "flicker"
  | "searchlights";

export interface GameMap {
  id: string;
  name: string;
  tagline: string;
  time: "day" | "night" | "dim";
  size: number;
  palette: MapPalette;
  blocks: Block[];
  spawns: [{ x: number; z: number }[], { x: number; z: number }[]];
  gimmick: GimmickId;
  /** Named areas. MegaMart uses these for the intercom. */
  zones?: Zone[];
  /** Shown on the deploy screen. */
  gimmickLine: string;
  /**
   * Ways up, for the bots: walk the path from its first point to its last,
   * arriving at height `y`. A bot whose target is up there (or who wants down) uses them.
   */
  stairs?: Stair[];
}

export interface Stair {
  /** Waypoints from the bottom to the top. */
  path: { x: number; z: number }[];
  /** Height arrived at. */
  y: number;
}

/** Walls around a square arena. */
function arenaWalls(size: number, h = 6): Block[] {
  const r = size / 2;
  const t = 2;
  return [
    { x: 0, z: -r, w: size + t * 2, d: t, h, kind: "wall" },
    { x: 0, z: r, w: size + t * 2, d: t, h, kind: "wall" },
    { x: -r, z: 0, w: t, d: size + t * 2, h, kind: "wall" },
    { x: r, z: 0, w: t, d: size + t * 2, h, kind: "wall" },
  ];
}

/**
 * Waist-high cover you can vault: low enough to clear with a jump (the sim
 * lets feet over it once they are 0.65 m up), high enough to crouch behind.
 * Every map gets these in mirrored pairs so neither side owns the good ones.
 * Before them nearly every block was 2.4 m or taller, so jumping had nothing
 * to jump over and the fights were flat.
 */
export const BARRIER_H = 1.1;
function barriers(...spots: [number, number, number, number][]): Block[] {
  const out: Block[] = [];
  for (const [x, z, w, d] of spots) {
    out.push({ x, z, w, d, h: BARRIER_H, kind: "barrier" });
    out.push({ x: -x, z: -z, w, d, h: BARRIER_H, kind: "barrier" });
  }
  return out;
}

// ---- buildings --------------------------------------------------------------
//
// Multi-level pieces. Every step rises 0.4 m or less, which a fighter walks up
// without jumping (STEP_UP is 0.45), and every ceiling clears the tallest
// fighter (bigfoot stands 3.36 m).

/** The same blocks turned half round the centre: (x, z) to (-x, -z). Fair halves. */
function pointMirror(blocks: Block[]): Block[] {
  return [...blocks, ...blocks.map((b) => ({ ...b, x: -b.x, z: -b.z }))];
}

/** A flight of steps from (x0, z0), low, to (x1, z1), at height `top`. Axis-aligned. */
function flight(x0: number, z0: number, x1: number, z1: number, top: number, width: number): Block[] {
  const n = Math.ceil(top / 0.4);
  const rise = top / n;
  const alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0);
  const len = (alongX ? Math.abs(x1 - x0) : Math.abs(z1 - z0)) / n;
  const out: Block[] = [];
  for (let i = 0; i < n; i += 1) {
    const f = (i + 0.5) / n;
    out.push({
      x: x0 + (x1 - x0) * f,
      z: z0 + (z1 - z0) * f,
      w: alongX ? len : width,
      d: alongX ? width : len,
      h: Math.round(rise * (i + 1) * 100) / 100,
      kind: "stairs",
    });
  }
  return out;
}

/** A slab you can walk under and stand on, from x0..x1, z0..z1. */
function deck(x0: number, x1: number, z0: number, z1: number, base: number, top: number, kind: Block["kind"] = "deck"): Block {
  return { x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: Math.abs(x1 - x0), d: Math.abs(z1 - z0), h: top, y: base, kind };
}

/**
 * Four walls of thickness `t` round x0..x1, z0..z1, from `base` to `top`,
 * with a gap `gap` wide in the middle of each side named in `doors`
 * (n = +z, s = -z, e = +x, w = -x).
 */
function walls(
  x0: number,
  x1: number,
  z0: number,
  z1: number,
  base: number,
  top: number,
  t: number,
  doors: string,
  gap = 3.2,
  kind: Block["kind"] = "concrete",
): Block[] {
  const out: Block[] = [];
  const run = (ax: number, bx: number, az: number, bz: number, door: boolean) => {
    const alongX = Math.abs(bx - ax) > Math.abs(bz - az);
    const lo = alongX ? Math.min(ax, bx) : Math.min(az, bz);
    const hi = alongX ? Math.max(ax, bx) : Math.max(az, bz);
    const mid = (lo + hi) / 2;
    const parts: [number, number][] = door ? [[lo, mid - gap / 2], [mid + gap / 2, hi]] : [[lo, hi]];
    for (const [a, b] of parts) {
      if (b - a < 0.05) continue;
      out.push(
        alongX
          ? { x: (a + b) / 2, z: az, w: b - a, d: t, h: top, y: base || undefined, kind }
          : { x: ax, z: (a + b) / 2, w: t, d: b - a, h: top, y: base || undefined, kind },
      );
    }
  };
  const h = t / 2;
  run(x0, x1, z1 - h, z1 - h, doors.includes("n"));
  run(x0, x1, z0 + h, z0 + h, doors.includes("s"));
  run(x1 - h, x1 - h, z0 + t, z1 - t, doors.includes("e"));
  run(x0 + h, x0 + h, z0 + t, z1 - t, doors.includes("w"));
  return out;
}

/** Fort Zion's headquarters: two floors, two stairwells, an open gallery on top. */
function headquarters(): Block[] {
  // Footprint x -10..10, z -6..6. Ground floor 3.6 m to the slab; the upper
  // floor stands at 4.0 with waist-high walls and pillars holding the roof,
  // so it sees the whole yard through wide windows.
  const out: Block[] = [
    ...walls(-10, 10, -6, 6, 0, 4.0, 0.6, "nsew", 3.4),
    // Upper floor, cut round the two stairwells (x 3 to the wall, z -5.4..-2.6,
    // and its mirror): open right to the wall, or a tall fighter's head meets
    // the slab on the bottom steps.
    deck(-10, 10, -2.6, 2.6, 3.6, 4.0),
    deck(-10, 3, -6, -2.6, 3.6, 4.0),
    deck(3, 8.6, -6, -5.4, 3.6, 4.0),
    deck(-3, 10, 2.6, 6, 3.6, 4.0),
    deck(-8.6, -3, 5.4, 6, 3.6, 4.0),
    // Stairs: up toward the middle of the building.
    ...flight(8.6, -4, 3, -4, 4.0, 2.8),
    ...flight(-8.6, 4, -3, 4, 4.0, 2.8),
    // Gallery walls (waist-high) and the pillars that carry the roof.
    ...walls(-10, 10, -6, 6, 4.0, 5.1, 0.6, ""),
    ...[-10, 0, 10].flatMap((x) =>
      [-6, 6].map((z): Block => ({ x: x - Math.sign(x) * 0.6, z: z - Math.sign(z) * 0.6, w: 1.2, d: 1.2, h: 7.6, y: 4.0, kind: "pillar" })),
    ),
    // Roof.
    deck(-10.3, 10.3, -6.3, 6.3, 7.6, 8.1, "concrete"),
    // Cover on the gallery.
    { x: -5, z: 0, w: 3, d: 1, h: 5.1, y: 4.0, kind: "crate" },
    { x: 5, z: 0, w: 3, d: 1, h: 5.1, y: 4.0, kind: "crate" },
  ];
  return out;
}

/** One half of the fort's side buildings; pointMirror makes the other. */
function fortHalf(): Block[] {
  return [
    // Barracks: one room, a roof you can stand on, stairs up its north face.
    ...walls(-31, -17, -29.5, -22.5, 0, 3.9, 0.5, "e"),
    deck(-31, -17, -29.5, -22.5, 3.9, 4.3, "concrete"),
    ...walls(-31, -17, -29.5, -22.5, 4.3, 5.0, 0.4, "ne", 14),
    ...flight(-17.2, -21.5, -24, -21.5, 4.3, 2),
    // Catwalk from the barracks roof to a perch over the south lane.
    deck(-17, -12.9, -27.1, -24.9, 3.9, 4.3),
    deck(-15.1, -12.9, -24.9, -13, 3.9, 4.3),
    deck(-16.5, -11.5, -13, -9, 3.9, 4.3),
    ...walls(-16.5, -11.5, -13, -9, 4.3, 5.2, 0.25, "s", 2.2, "metal"),
    ...[-24.4, -20.4, -16.4].map((z): Block => ({ x: -14, z, w: 0.5, d: 0.5, h: 3.9, kind: "pillar" })),
    { x: -15.2, z: -26, w: 0.5, d: 0.5, h: 3.9, kind: "pillar" },
    // Tunnel: an underpass down the flank, a roof you can see from the towers.
    { x: -24.6, z: 0, w: 0.8, d: 28, h: 4.6, kind: "concrete" },
    { x: -19.4, z: 0, w: 0.8, d: 28, h: 4.6, kind: "concrete" },
    deck(-25, -19, -14, 14, 3.8, 4.6, "concrete"),
    // Sniper tower: legs, a deck at 7 m, a rail with a gap at the stairs.
    ...[[-38.3, -2.3], [-33.7, -2.3], [-38.3, 2.3], [-33.7, 2.3]].map(([x, z]): Block => ({ x, z, w: 0.6, d: 0.6, h: 6.6, kind: "pillar" })),
    deck(-38.6, -33.4, -2.6, 2.6, 6.6, 7.0, "metal"),
    { x: -36, z: 2.45, w: 5.2, d: 0.3, h: 8.1, y: 7.0, kind: "metal" },
    { x: -38.45, z: 0, w: 0.3, d: 5.2, h: 8.1, y: 7.0, kind: "metal" },
    { x: -33.55, z: 0, w: 0.3, d: 5.2, h: 8.1, y: 7.0, kind: "metal" },
    { x: -37.9, z: -2.45, w: 1.3, d: 0.3, h: 8.1, y: 7.0, kind: "metal" },
    { x: -34.1, z: -2.45, w: 1.3, d: 0.3, h: 8.1, y: 7.0, kind: "metal" },
    ...flight(-36, -13, -36, -2.6, 7.0, 2),
    // Container yard: one stack you can climb by the crate beside it.
    { x: 8, z: -20, w: 6.2, d: 2.6, h: 2.7, kind: "metal" },
    { x: 8, z: -20, w: 6.2, d: 2.6, h: 5.4, y: 2.7, kind: "metal" },
    { x: 11.9, z: -20, w: 1.4, d: 1.4, h: 1.3, kind: "crate" },
    { x: 29, z: -22, w: 2.6, d: 6.2, h: 2.7, kind: "metal" },
    { x: 24, z: -31, w: 6.2, d: 2.6, h: 2.7, kind: "metal" },
    { x: 36, z: -16, w: 2.6, d: 6.2, h: 2.7, kind: "metal" },
    { x: -4, z: -30, w: 6.2, d: 2.6, h: 2.7, kind: "metal" },
    // Spawn cover.
    { x: -10, z: -36, w: 5, d: 1, h: 2.2, kind: "concrete" },
    { x: 10, z: -36, w: 5, d: 1, h: 2.2, kind: "concrete" },
    { x: 0, z: -14, w: 2, d: 2, h: 1.6, kind: "crate" },
    { x: 20, z: -12, w: 1.6, d: 1.6, h: 1.6, kind: "crate" },
  ];
}

/** A run of shelving down the z axis. */
function shelf(x: number, z: number, d: number): Block {
  return { x, z, w: 2.2, d, h: 3.4, kind: "shelf" };
}

export const MAPS: GameMap[] = [
  {
    id: "megamart",
    name: "MegaMart",
    tagline: "Closed for the night. Somebody left the intercom on.",
    time: "dim",
    size: 64,
    palette: {
      sky: "#070a10",
      fog: "#0a1018",
      fogNear: 18,
      fogFar: 76,
      floor: "#1a1f27",
      wall: "#232a34",
      accent: "#4fd3ff",
      ground: "#10141b",
      light: 0.34,
    },
    blocks: [
      ...arenaWalls(64, 7),
      ...barriers([-16.5, 0, 4, 1.2], [-5.5, 20, 3.6, 1.2], [-16.5, -8, 3.6, 1.2]),
      // Every run is cut in two: cross-aisles at z = 0 and +-14 give the two
      // sides three long lanes to fight down (before, a shelf stood between
      // the teams everywhere but the middle and a measured match landed 0
      // rounds), with low endcap displays in them to fight from.
      ...[-22, -11, 0, 11, 22].flatMap((x) => [shelf(x, -20.35, 9.3), shelf(x, -7.65, 9.3), shelf(x, 7.65, 9.3), shelf(x, 20.35, 9.3)]),
      ...[[-14, -14], [8, -14], [-8, 14], [14, 14]].map(([x, z]): Block => ({ x, z, w: 2.2, d: 1.4, h: BARRIER_H, kind: "crate" })),
      { x: -27, z: 0, w: 6, d: 8, h: 2.6, kind: "crate" },
      { x: 27, z: 0, w: 6, d: 8, h: 2.6, kind: "crate" },
      { x: 0, z: -29, w: 16, d: 3, h: 3.2, kind: "glass" },
      { x: 0, z: 29, w: 16, d: 3, h: 3.2, kind: "glass" },
    ],
    spawns: [
      [
        { x: -28, z: -27 },
        { x: -22, z: -29 },
        { x: -28, z: 27 },
        { x: -16, z: -28 },
      ],
      [
        { x: 28, z: 27 },
        { x: 22, z: 29 },
        { x: 28, z: -27 },
        { x: 16, z: 28 },
      ],
    ],
    gimmick: "aisles",
    gimmickLine: "Die in an aisle and the whole store hears about it.",
    zones: [
      { name: "1", x: -27.5, z: 0, w: 11, d: 64 },
      { name: "3", x: -16.5, z: 0, w: 11, d: 64 },
      { name: "5", x: -5.5, z: 0, w: 11, d: 64 },
      { name: "7", x: 5.5, z: 0, w: 11, d: 64 },
      { name: "9", x: 16.5, z: 0, w: 11, d: 64 },
      { name: "12", x: 27.5, z: 0, w: 11, d: 64 },
    ],
  },
  {
    id: "zoo",
    name: "The Zoo",
    tagline: "Everything got out. Nothing went back in.",
    time: "day",
    size: 62,
    palette: {
      sky: "#8fb8d8",
      fog: "#a9c6de",
      fogNear: 26,
      fogFar: 110,
      floor: "#48603c",
      wall: "#6e6256",
      accent: "#ffcf5e",
      ground: "#3c4f33",
      light: 0.95,
    },
    blocks: [
      ...arenaWalls(62, 6),
      ...barriers([-8, 12, 4, 1.2], [12, 4, 1.2, 4], [-4, -10, 4, 1.2]),
      { x: -16, z: -16, w: 14, d: 2, h: 4.2, kind: "wall" },
      { x: -16, z: -9, w: 2, d: 16, h: 4.2, kind: "wall" },
      { x: 16, z: 16, w: 14, d: 2, h: 4.2, kind: "wall" },
      { x: 16, z: 9, w: 2, d: 16, h: 4.2, kind: "wall" },
      { x: 0, z: 0, w: 10, d: 10, h: 2.4, kind: "rock" },
      { x: 0, z: 0, w: 5, d: 5, h: 5.2, kind: "rock" },
      { x: -24, z: 10, w: 4, d: 4, h: 3.6, kind: "crate" },
      { x: 24, z: -10, w: 4, d: 4, h: 3.6, kind: "crate" },
      { x: -8, z: 22, w: 12, d: 2, h: 3, kind: "wall" },
      { x: 8, z: -22, w: 12, d: 2, h: 3, kind: "wall" },
      { x: 22, z: 22, w: 3, d: 3, h: 6, kind: "tree" },
      { x: -22, z: -22, w: 3, d: 3, h: 6, kind: "tree" },
    ],
    spawns: [
      [
        { x: -26, z: -26 },
        { x: -26, z: -20 },
        { x: -20, z: -26 },
        { x: -26, z: 26 },
      ],
      [
        { x: 26, z: 26 },
        { x: 26, z: 20 },
        { x: 20, z: 26 },
        { x: 26, z: -26 },
      ],
    ],
    gimmick: "cages",
    gimmickLine: "Open enclosures, long sightlines, nowhere truly safe.",
  },
  {
    id: "paradise",
    name: "Paradise",
    tagline: "Where it all started, and where it keeps ending.",
    time: "day",
    size: 60,
    palette: {
      sky: "#ffd9a8",
      fog: "#ffe3c0",
      fogNear: 30,
      fogFar: 120,
      floor: "#5c7a48",
      wall: "#e8dcc4",
      accent: "#ffe08a",
      ground: "#4a6a3c",
      light: 1.1,
    },
    blocks: [
      ...arenaWalls(60, 5),
      ...barriers([-10, 12, 4, 1.2], [-12, -8, 1.2, 4], [10, 24, 4, 1.2]),
      { x: 0, z: 0, w: 14, d: 14, h: 1.2, kind: "rock" },
      { x: -5, z: -5, w: 2, d: 2, h: 5.5, kind: "pillar" },
      { x: 5, z: -5, w: 2, d: 2, h: 5.5, kind: "pillar" },
      { x: -5, z: 5, w: 2, d: 2, h: 5.5, kind: "pillar" },
      { x: 5, z: 5, w: 2, d: 2, h: 5.5, kind: "pillar" },
      { x: -18, z: 0, w: 3, d: 18, h: 3.4, kind: "wall" },
      { x: 18, z: 0, w: 3, d: 18, h: 3.4, kind: "wall" },
      { x: 0, z: -18, w: 18, d: 3, h: 3.4, kind: "wall" },
      { x: 0, z: 18, w: 18, d: 3, h: 3.4, kind: "wall" },
      { x: -24, z: -14, w: 3, d: 3, h: 6.5, kind: "tree" },
      { x: 24, z: 14, w: 3, d: 3, h: 6.5, kind: "tree" },
      { x: 24, z: -14, w: 3, d: 3, h: 6.5, kind: "tree" },
      { x: -24, z: 14, w: 3, d: 3, h: 6.5, kind: "tree" },
    ],
    spawns: [
      [
        { x: -25, z: -25 },
        { x: -25, z: -19 },
        { x: -19, z: -25 },
        { x: -25, z: 25 },
      ],
      [
        { x: 25, z: 25 },
        { x: 25, z: 19 },
        { x: 19, z: 25 },
        { x: 25, z: -25 },
      ],
    ],
    gimmick: "bloom",
    gimmickLine: "Wide and bright. Nothing to hide behind in the middle.",
  },
  {
    id: "woods",
    name: "The Woods",
    tagline: "Night only. It is never anything else here.",
    time: "night",
    size: 64,
    palette: {
      sky: "#05070d",
      fog: "#070b14",
      fogNear: 10,
      fogFar: 46,
      floor: "#1c2418",
      wall: "#2a241c",
      accent: "#7dff9e",
      ground: "#121a10",
      light: 0.22,
    },
    blocks: [
      ...arenaWalls(64, 8),
      ...barriers([-16, 8, 4, 1.2], [-10, 0, 1.2, 4], [-20, -16, 4, 1.2]),
      ...Array.from({ length: 26 }, (_, i) => {
        const a = (i / 26) * Math.PI * 2 * 3.1;
        const r = 7 + ((i * 7.3) % 22);
        return {
          x: Math.cos(a) * r,
          z: Math.sin(a) * r,
          w: 2.2,
          d: 2.2,
          h: 7 + ((i * 3) % 4),
          kind: "tree" as const,
        };
      }),
      { x: 0, z: 0, w: 7, d: 7, h: 3, kind: "rock" },
    ],
    spawns: [
      [
        { x: -27, z: -27 },
        { x: -27, z: -21 },
        { x: -21, z: -27 },
        { x: -27, z: 27 },
      ],
      [
        { x: 27, z: 27 },
        { x: 27, z: 21 },
        { x: 21, z: 27 },
        { x: 27, z: -27 },
      ],
    ],
    gimmick: "fog",
    gimmickLine: "You will hear them before you see them.",
  },
  {
    id: "halloween",
    name: "Halloween Park",
    tagline: "The rides still run. Nobody is operating them.",
    time: "night",
    size: 62,
    palette: {
      sky: "#140a1c",
      fog: "#1a0e24",
      fogNear: 16,
      fogFar: 70,
      floor: "#241634",
      wall: "#3a2050",
      accent: "#ff8a1f",
      ground: "#180e22",
      light: 0.42,
    },
    blocks: [
      ...arenaWalls(62, 7),
      ...barriers([0, 12, 4, 1.2], [-9, 0, 1.2, 4], [-8, -24, 4, 1.2]),
      { x: 0, z: 0, w: 8, d: 8, h: 9, kind: "pillar" },
      { x: -14, z: -14, w: 10, d: 2.4, h: 4, kind: "wall" },
      { x: 14, z: 14, w: 10, d: 2.4, h: 4, kind: "wall" },
      { x: -14, z: 14, w: 2.4, d: 10, h: 4, kind: "wall" },
      { x: 14, z: -14, w: 2.4, d: 10, h: 4, kind: "wall" },
      { x: -22, z: 4, w: 5, d: 5, h: 3.2, kind: "crate" },
      { x: 22, z: -4, w: 5, d: 5, h: 3.2, kind: "crate" },
      { x: 4, z: -22, w: 5, d: 5, h: 3.2, kind: "crate" },
      { x: -4, z: 22, w: 5, d: 5, h: 3.2, kind: "crate" },
      { x: -24, z: -24, w: 3, d: 3, h: 7, kind: "pillar" },
      { x: 24, z: 24, w: 3, d: 3, h: 7, kind: "pillar" },
    ],
    spawns: [
      [
        { x: -26, z: -8 },
        { x: -26, z: 0 },
        { x: -26, z: 8 },
        { x: -20, z: 0 },
      ],
      [
        { x: 26, z: 8 },
        { x: 26, z: 0 },
        { x: 26, z: -8 },
        { x: 20, z: 0 },
      ],
    ],
    gimmick: "pumpkins",
    gimmickLine: "Orange light, long shadows, and a carousel that will not stop.",
  },
  {
    id: "alley",
    name: "The Alley",
    tagline: "Night only. Tight, loud and nowhere to run.",
    time: "night",
    size: 48,
    palette: {
      sky: "#060910",
      fog: "#0a0e17",
      fogNear: 10,
      fogFar: 50,
      floor: "#191c22",
      wall: "#2b2118",
      accent: "#ff4d6d",
      ground: "#101319",
      light: 0.3,
    },
    blocks: [
      ...arenaWalls(48, 12),
      ...barriers([-18, -8, 4, 1.2], [0, 8, 1.2, 4], [-19, 14, 1.2, 4]),
      { x: -10, z: -16, w: 10, d: 10, h: 12, kind: "wall" },
      { x: 10, z: 16, w: 10, d: 10, h: 12, kind: "wall" },
      { x: -10, z: 10, w: 10, d: 8, h: 12, kind: "wall" },
      { x: 10, z: -10, w: 10, d: 8, h: 12, kind: "wall" },
      { x: 0, z: 0, w: 4, d: 4, h: 2.2, kind: "crate" },
      { x: -18, z: 2, w: 3, d: 3, h: 2.4, kind: "crate" },
      { x: 18, z: -2, w: 3, d: 3, h: 2.4, kind: "crate" },
      { x: 2, z: -20, w: 3, d: 3, h: 2.4, kind: "crate" },
      { x: -2, z: 20, w: 3, d: 3, h: 2.4, kind: "crate" },
    ],
    spawns: [
      [
        { x: -20, z: -20 },
        { x: -21, z: -2 },
        { x: -2, z: -21 },
        { x: -20, z: 20 },
      ],
      [
        { x: 20, z: 20 },
        { x: 21, z: 2 },
        { x: 2, z: 21 },
        { x: 20, z: -20 },
      ],
    ],
    gimmick: "flicker",
    gimmickLine: "One broken streetlight and a lot of corners.",
  },
  {
    id: "fort",
    name: "Fort Zion",
    tagline: "A forward base at last light. Two floors, two towers, one way through.",
    time: "dim",
    size: 88,
    palette: {
      sky: "#2a1e22",
      fog: "#4a3a3a",
      fogNear: 30,
      fogFar: 130,
      floor: "#3b3a36",
      wall: "#7a7b78",
      accent: "#ffb547",
      ground: "#2b2a27",
      light: 0.55,
    },
    blocks: [
      ...arenaWalls(88, 6.5),
      ...headquarters(),
      ...pointMirror(fortHalf()),
      ...barriers([-6, -10, 4, 1.2], [14, -6, 1.2, 4], [-30, -14, 4, 1.2], [30, -36, 4, 1.2], [-20, -36, 4, 1.2]),
    ],
    spawns: [
      [
        { x: -6, z: -39 },
        { x: 0, z: -39 },
        { x: 6, z: -39 },
        { x: 15, z: -38 },
      ],
      [
        { x: 6, z: 39 },
        { x: 0, z: 39 },
        { x: -6, z: 39 },
        { x: -15, z: 38 },
      ],
    ],
    stairs: [
      { path: [{ x: 8.3, z: -1.6 }, { x: 8.3, z: -4 }, { x: 2.4, z: -4 }, { x: 0, z: -1 }], y: 4.0 },
      { path: [{ x: -8.3, z: 1.6 }, { x: -8.3, z: 4 }, { x: -2.4, z: 4 }, { x: 0, z: 1 }], y: 4.0 },
      { path: [{ x: -15.8, z: -21.5 }, { x: -24.5, z: -21.5 }, { x: -24.5, z: -25 }], y: 4.3 },
      { path: [{ x: 15.8, z: 21.5 }, { x: 24.5, z: 21.5 }, { x: 24.5, z: 25 }], y: 4.3 },
      { path: [{ x: -36, z: -14.2 }, { x: -36, z: -2 }, { x: -36, z: 0 }], y: 7.0 },
      { path: [{ x: 36, z: 14.2 }, { x: 36, z: 2 }, { x: 36, z: 0 }], y: 7.0 },
    ],
    gimmick: "searchlights",
    gimmickLine: "Searchlights sweep the yard from both towers. The HQ gallery sees everything; the tunnels see nothing.",
  },
];

export const MAPS_BY_ID: Record<string, GameMap> = Object.fromEntries(
  MAPS.map((m) => [m.id, m]),
);

export function gameMap(id: string): GameMap {
  return MAPS_BY_ID[id] ?? MAPS[0];
}

/** Which named area a point sits in — MegaMart's intercom reads this. */
export function zoneAt(map: GameMap, x: number, z: number): string | null {
  if (!map.zones) return null;
  for (const zone of map.zones) {
    if (
      Math.abs(x - zone.x) <= zone.w / 2 &&
      Math.abs(z - zone.z) <= zone.d / 2
    ) {
      return zone.name;
    }
  }
  return null;
}

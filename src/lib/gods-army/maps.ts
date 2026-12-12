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
  h: number;
  /** Lets the renderer vary materials without the sim caring. */
  kind?: "wall" | "crate" | "shelf" | "rock" | "tree" | "glass" | "pillar" | "barrier";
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
  | "flicker";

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
      shelf(-22, -14, 22),
      shelf(-22, 14, 22),
      shelf(-11, -14, 22),
      shelf(-11, 14, 22),
      shelf(0, -14, 22),
      shelf(0, 14, 22),
      shelf(11, -14, 22),
      shelf(11, 14, 22),
      shelf(22, -14, 22),
      shelf(22, 14, 22),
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

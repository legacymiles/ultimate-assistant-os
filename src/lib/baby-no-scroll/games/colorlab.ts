// ---------------------------------------------------------------------------
// Color Lab — the rules: how paint mixes, what each colour is called, the
// mixing challenges, the line-art pictures and where everything sits.
//
// The design decisions, in plain words:
//   - Paint is not light. Red and yellow light make yellow; red and yellow
//     PAINT make orange, and a child who has ever had a paint box knows it. So
//     drops are mixed in a red-yellow-blue cube (trilinear interpolation
//     between eight painted corners: red, yellow, blue, orange, purple, green,
//     brown) and white only ever lightens. The cube is normalised by the
//     strongest paint, so two reds and two yellows is the same orange as one
//     of each — proportion is what matters, like real paint.
//   - Names follow the mix a child would say out loud: "orange", "green",
//     "purple", "brown", then "red orange" / "blue green" when one paint is
//     twice the other, and "pink" / "light blue" once white is in.
//   - A challenge is a target recipe. The flask matches when it holds the
//     same paints and every proportion is within a tolerance that tightens
//     with level, so 3 red + 2 yellow still counts as orange at level 1.
//   - Pictures are lists of regions written as SVG path strings in a 200 x 200
//     box. The game turns them into Path2D once; nothing is pixel flood-fill,
//     so a tap is a point-in-path test and a fill is always clean.
// ---------------------------------------------------------------------------

import type { AgeGroup } from "../ages";

export type Paint = "red" | "yellow" | "blue" | "white";
export const PAINTS: readonly Paint[] = ["red", "yellow", "blue", "white"];

export type Mix = Record<Paint, number>;
export type RGB = readonly [number, number, number];

export const EMPTY_MIX: Mix = { red: 0, yellow: 0, blue: 0, white: 0 };

/** The bottle colours (0..255). */
export const PAINT_RGB: Record<Paint, RGB> = {
  red: [228, 34, 40],
  yellow: [255, 214, 32],
  blue: [32, 96, 222],
  white: [250, 250, 248],
};

export function mixOf(partial: Partial<Mix>): Mix {
  return { ...EMPTY_MIX, ...partial };
}

export function addDrop(m: Mix, p: Paint, n = 1): Mix {
  return { ...m, [p]: m[p] + n };
}

export function totalDrops(m: Mix): number {
  return m.red + m.yellow + m.blue + m.white;
}

// --- mixing --------------------------------------------------------------------

// The RYB cube's corners as paint (0..1).
const C_RED: RGB = [0.89, 0.13, 0.15];
const C_YELLOW: RGB = [1.0, 0.85, 0.12];
const C_BLUE: RGB = [0.13, 0.38, 0.86];
const C_ORANGE: RGB = [1.0, 0.52, 0.07];
const C_PURPLE: RGB = [0.52, 0.18, 0.66];
const C_GREEN: RGB = [0.16, 0.66, 0.24];
const C_BROWN: RGB = [0.42, 0.26, 0.14];
const C_NONE: RGB = [1, 1, 1];

/**
 * The colour of a mix, 0..255, or null for an empty flask. Perceptual paint
 * mixing: RYB trilinear between painted corners, then white lightens.
 */
export function mixColor(m: Mix): RGB | null {
  const total = totalDrops(m);
  if (total <= 0) return null;
  const strongest = Math.max(m.red, m.yellow, m.blue);
  let base: [number, number, number];
  if (strongest <= 0) {
    base = [PAINT_RGB.white[0] / 255, PAINT_RGB.white[1] / 255, PAINT_RGB.white[2] / 255];
  } else {
    const r = m.red / strongest;
    const y = m.yellow / strongest;
    const b = m.blue / strongest;
    base = [0, 0, 0];
    for (let i = 0; i < 3; i++) {
      // Trilinear: weights for each corner of the unit cube.
      const c000 = C_NONE[i] * (1 - r) * (1 - y) * (1 - b);
      const c100 = C_RED[i] * r * (1 - y) * (1 - b);
      const c010 = C_YELLOW[i] * (1 - r) * y * (1 - b);
      const c001 = C_BLUE[i] * (1 - r) * (1 - y) * b;
      const c110 = C_ORANGE[i] * r * y * (1 - b);
      const c101 = C_PURPLE[i] * r * (1 - y) * b;
      const c011 = C_GREEN[i] * (1 - r) * y * b;
      const c111 = C_BROWN[i] * r * y * b;
      base[i] = c000 + c100 + c010 + c001 + c110 + c101 + c011 + c111;
    }
    const wf = m.white / total;
    // White lightens toward paper, never all the way (a drop of red stays pink).
    const k = wf * 0.88;
    for (let i = 0; i < 3; i++) base[i] = base[i] + (0.99 - base[i]) * k;
  }
  return [Math.round(base[0] * 255), Math.round(base[1] * 255), Math.round(base[2] * 255)];
}

export function rgbCss(c: RGB, a = 1): string {
  return `rgba(${c[0]},${c[1]},${c[2]},${a})`;
}

/** Simple lightness, 0..1, for choosing ink colours over a fill. */
export function lightness(c: RGB): number {
  return (Math.max(c[0], c[1], c[2]) + Math.min(c[0], c[1], c[2])) / 510;
}

// --- names ---------------------------------------------------------------------

/** What a child would call the mix. "" for an empty flask. */
export function colorName(m: Mix): string {
  if (totalDrops(m) === 0) return "";
  const { red: r, yellow: y, blue: b, white: wt } = m;
  const light = wt > 0;
  const present = (r > 0 ? 1 : 0) + (y > 0 ? 1 : 0) + (b > 0 ? 1 : 0);
  if (present === 0) return "white";
  if (present === 3) return light ? "light brown" : "brown";
  if (present === 1) {
    if (r > 0) return light ? "pink" : "red";
    if (y > 0) return light ? "light yellow" : "yellow";
    return light ? "light blue" : "blue";
  }
  const pair = (a: number, c: number, an: string, cn: string, mid: string) => {
    if (light) return `light ${mid}`;
    if (a >= c * 2) return `${an} ${mid}`;
    if (c >= a * 2) return `${cn} ${mid}`;
    return mid;
  };
  if (b === 0) return pair(r, y, "red", "yellow", "orange");
  if (y === 0) return pair(r, b, "red", "blue", "purple");
  return pair(y, b, "yellow", "blue", "green");
}

// --- challenges -----------------------------------------------------------------

export interface Challenge {
  name: string;
  recipe: Mix;
}

const ch = (partial: Partial<Mix>): Challenge => {
  const recipe = mixOf(partial);
  return { name: colorName(recipe), recipe };
};

/** Two paints, one drop each: the secondary colours. */
export const TIER_TWO: readonly Challenge[] = [ch({ red: 1, yellow: 1 }), ch({ yellow: 1, blue: 1 }), ch({ red: 1, blue: 1 })];

/** Three drops: the in-between colours and brown. */
export const TIER_THREE: readonly Challenge[] = [
  ch({ red: 2, yellow: 1 }),
  ch({ red: 1, yellow: 2 }),
  ch({ yellow: 2, blue: 1 }),
  ch({ yellow: 1, blue: 2 }),
  ch({ red: 2, blue: 1 }),
  ch({ red: 1, blue: 2 }),
  ch({ red: 1, yellow: 1, blue: 1 }),
];

/** Shades: white makes them light. */
export const TIER_SHADES: readonly Challenge[] = [
  ch({ red: 1, white: 1 }),
  ch({ blue: 1, white: 1 }),
  ch({ yellow: 1, blue: 1, white: 1 }),
  ch({ red: 1, blue: 1, white: 1 }),
  ch({ red: 1, yellow: 1, white: 1 }),
];

/** The hardest shades: more white, uneven paint. */
export const TIER_PALE: readonly Challenge[] = [
  ch({ red: 1, white: 2 }),
  ch({ blue: 1, white: 2 }),
  ch({ yellow: 2, blue: 1, white: 1 }),
  ch({ red: 2, blue: 1, white: 1 }),
  ch({ red: 1, yellow: 2, white: 1 }),
];

export function challengePool(level: number): readonly Challenge[] {
  if (level <= 2) return TIER_TWO;
  if (level <= 5) return TIER_THREE;
  if (level <= 7) return TIER_SHADES;
  return [...TIER_SHADES, ...TIER_PALE];
}

export function challengeFor(level: number, rnd: () => number): Challenge {
  const pool = challengePool(level);
  return pool[Math.floor(rnd() * pool.length) % pool.length];
}

/** How close each proportion must be: generous at first, tight at the top. */
export function tolerance(level: number): number {
  if (level <= 2) return 0.15;
  if (level <= 5) return 0.12;
  if (level <= 7) return 0.1;
  return 0.08;
}

function proportions(m: Mix): Mix {
  const t = totalDrops(m) || 1;
  return { red: m.red / t, yellow: m.yellow / t, blue: m.blue / t, white: m.white / t };
}

/** Sum of proportion differences, 0 (same) .. 2 (nothing shared). An empty flask is 2. */
export function mixDistance(m: Mix, target: Mix): number {
  if (totalDrops(m) === 0) return 2;
  const a = proportions(m);
  const b = proportions(target);
  return PAINTS.reduce((s, p) => s + Math.abs(a[p] - b[p]), 0);
}

export function hasStray(m: Mix, target: Mix): boolean {
  return PAINTS.some((p) => m[p] > 0 && target[p] === 0);
}

export function matches(m: Mix, target: Mix, tol: number): boolean {
  if (totalDrops(m) === 0 || hasStray(m, target)) return false;
  if (PAINTS.some((p) => target[p] > 0 && m[p] === 0)) return false;
  const a = proportions(m);
  const b = proportions(target);
  return PAINTS.every((p) => Math.abs(a[p] - b[p]) <= tol + 1e-9);
}

/** The best next move toward the target: a paint to add, or "drain" when the flask cannot get there. */
export function nextNeeded(m: Mix, target: Mix): Paint | "drain" {
  if (hasStray(m, target)) return "drain";
  const now = mixDistance(m, target);
  let best: Paint | null = null;
  let bestD = Infinity;
  for (const p of PAINTS) {
    if (target[p] === 0) continue;
    const d = mixDistance(addDrop(m, p), target);
    if (d < bestD - 1e-9) {
      bestD = d;
      best = p;
    }
  }
  if (!best || bestD >= now - 1e-9) return "drain";
  return best;
}

/** A drop that made things worse: a stray paint, or further from the target. */
export function isMissDrop(before: Mix, after: Mix, target: Mix): boolean {
  if (hasStray(after, target) && !hasStray(before, target)) return true;
  return mixDistance(after, target) > mixDistance(before, target) + 1e-9;
}

export function optimalDrops(target: Mix): number {
  return totalDrops(target);
}

/** Stars by drops used (drained ones count too). */
export function starsForDrops(used: number, target: Mix): number {
  const best = optimalDrops(target);
  if (used <= best) return 3;
  if (used <= best + 2) return 2;
  return 1;
}

/** Which bottles stand on the shelf. White arrives at kid level 3 and toddler level 4. */
export function bottlesFor(age: AgeGroup, level: number): Paint[] {
  const white = age === "kid" ? level >= 3 : level >= 4;
  return white ? ["red", "yellow", "blue", "white"] : ["red", "yellow", "blue"];
}

/** Drops the flask holds. */
export function capacity(age: AgeGroup): number {
  return age === "kid" ? 8 : 6;
}

// --- pictures --------------------------------------------------------------------

export interface Region {
  id: string;
  /** SVG path in a 200 x 200 box. */
  d: string;
  /** The colour it wears when pre-painted (kid challenges paint one region). */
  color: RGB;
  /** The background: always paintable, never a challenge target. */
  bg?: boolean;
}

export interface Detail {
  d: string;
  /** Filled with this colour; otherwise stroked in ink. */
  fill?: string;
  /** Stroke width in picture units (default 3). */
  width?: number;
}

export interface Picture {
  id: "fish" | "car" | "butterfly" | "house";
  /** Back to front: later regions sit on top and are tested first. */
  regions: Region[];
  details: Detail[];
}

const CARD = "M0 0H200V200H0Z";
const circ = (x: number, y: number, r: number) => `M${x - r} ${y} A${r} ${r} 0 1 0 ${x + r} ${y} A${r} ${r} 0 1 0 ${x - r} ${y} Z`;

export const PICTURES: readonly Picture[] = [
  {
    id: "fish",
    regions: [
      { id: "sea", d: CARD, color: [127, 211, 247], bg: true },
      { id: "tail", d: "M48 100 L10 60 Q22 100 10 140 Z", color: [255, 138, 30] },
      { id: "top-fin", d: "M78 64 Q96 20 142 40 Q130 54 128 66 Z", color: [255, 176, 32] },
      { id: "bottom-fin", d: "M92 136 Q98 172 128 170 Q118 154 120 138 Z", color: [255, 176, 32] },
      { id: "body", d: "M42 100 A62 44 0 1 0 166 100 A62 44 0 1 0 42 100 Z", color: [255, 106, 26] },
      { id: "stripe-1", d: "M92 59 Q82 100 92 141 L108 143 Q98 100 108 57 Z", color: [255, 255, 255] },
      { id: "stripe-2", d: "M126 62 Q118 100 126 138 L138 134 Q131 100 138 66 Z", color: [255, 255, 255] },
    ],
    details: [
      { d: circ(146, 90, 9), fill: "#ffffff" },
      { d: circ(148, 90, 4.5), fill: "#1a1030" },
      { d: "M154 112 Q160 116 166 110" },
      { d: circ(176, 44, 6), width: 2.5 },
      { d: circ(186, 24, 4), width: 2 },
      { d: circ(166, 22, 3), width: 2 },
    ],
  },
  {
    id: "car",
    regions: [
      { id: "sky", d: CARD, color: [191, 232, 255], bg: true },
      { id: "sun", d: circ(170, 32, 16), color: [255, 210, 60] },
      { id: "road", d: "M0 160H200V200H0Z", color: [107, 114, 128] },
      {
        id: "body",
        d: "M16 132 Q16 110 38 106 L60 103 L78 72 Q84 64 96 64 L136 64 Q146 64 152 72 L170 103 Q186 106 186 124 L186 138 Q186 146 178 146 L24 146 Q16 146 16 138 Z",
        color: [255, 59, 74],
      },
      { id: "window-1", d: "M84 100 L95 76 Q97 72 103 72 L114 72 L114 100 Z", color: [159, 227, 255] },
      { id: "window-2", d: "M122 100 L122 72 L133 72 Q139 72 142 77 L155 100 Z", color: [159, 227, 255] },
      { id: "wheel-1", d: circ(54, 148, 21), color: [42, 42, 58] },
      { id: "wheel-2", d: circ(149, 148, 21), color: [42, 42, 58] },
    ],
    details: [
      { d: circ(54, 148, 8), fill: "#d8dde8" },
      { d: circ(149, 148, 8), fill: "#d8dde8" },
      { d: "M118 104 V140" },
      { d: "M126 114 H136", width: 3 },
      { d: "M176 112 Q184 114 184 120 L176 120 Z", fill: "#fff6a8" },
      { d: "M20 178H50V184H20Z M84 178H114V184H84Z M148 178H178V184H148Z", fill: "#ffffff" },
    ],
  },
  {
    id: "butterfly",
    regions: [
      { id: "garden", d: CARD, color: [217, 247, 201], bg: true },
      { id: "wing-top-left", d: "M98 96 C70 34 18 30 22 70 C26 102 62 108 98 106 Z", color: [255, 95, 168] },
      { id: "wing-top-right", d: "M102 96 C130 34 182 30 178 70 C174 102 138 108 102 106 Z", color: [255, 95, 168] },
      { id: "wing-low-left", d: "M98 110 C70 110 38 128 50 158 C62 182 92 152 98 118 Z", color: [138, 92, 255] },
      { id: "wing-low-right", d: "M102 110 C130 110 162 128 150 158 C138 182 108 152 102 118 Z", color: [138, 92, 255] },
      { id: "spot-left", d: circ(55, 70, 13), color: [255, 210, 60] },
      { id: "spot-right", d: circ(145, 70, 13), color: [255, 210, 60] },
      { id: "body", d: "M92 112 A8 42 0 1 0 108 112 A8 42 0 1 0 92 112 Z", color: [90, 58, 42] },
      { id: "head", d: circ(100, 66, 10), color: [90, 58, 42] },
    ],
    details: [
      { d: "M96 58 Q88 36 78 30" },
      { d: "M104 58 Q112 36 122 30" },
      { d: circ(78, 30, 3.5), fill: "#1a1030" },
      { d: circ(122, 30, 3.5), fill: "#1a1030" },
      { d: circ(96, 64, 2.2), fill: "#ffffff" },
      { d: circ(104, 64, 2.2), fill: "#ffffff" },
    ],
  },
  {
    id: "house",
    regions: [
      { id: "sky", d: CARD, color: [191, 232, 255], bg: true },
      { id: "sun", d: circ(36, 34, 18), color: [255, 210, 60] },
      { id: "grass", d: "M0 160 Q100 148 200 160 V200 H0 Z", color: [92, 201, 74] },
      { id: "chimney", d: "M134 40 H152 V90 H134 Z", color: [176, 80, 58] },
      { id: "wall", d: "M40 98 H160 V172 H40 Z", color: [255, 213, 154] },
      { id: "roof", d: "M26 102 L100 40 L174 102 Z", color: [224, 71, 90] },
      { id: "door", d: "M88 172 V134 A12 12 0 0 1 112 134 V172 Z", color: [138, 90, 42] },
      { id: "window-left", d: "M52 112 H78 V138 H52 Z", color: [159, 227, 255] },
      { id: "window-right", d: "M122 112 H148 V138 H122 Z", color: [159, 227, 255] },
    ],
    details: [
      { d: "M65 112 V138 M52 125 H78", width: 2.5 },
      { d: "M135 112 V138 M122 125 H148", width: 2.5 },
      { d: circ(106, 154, 2.4), fill: "#1a1030" },
      { d: "M146 44 q6 -6 12 0 q6 -6 12 0", width: 2.5 },
    ],
  },
];

/** A toddler's first picture: the simpler two at first, the busier two from level 4. */
export function toddlerPicture(level: number): number {
  return level <= 3 ? (level - 1) % 2 : 2 + ((level - 1) % 2);
}

export function kidPicture(level: number): number {
  return (Math.max(1, level) - 1) % PICTURES.length;
}

/** The regions a challenge may ask the child to paint. */
export function targetRegions(pic: Picture): Region[] {
  return pic.regions.filter((r) => !r.bg);
}

// --- layout ------------------------------------------------------------------------

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Circle {
  x: number;
  y: number;
  r: number;
}

export interface LabLayout {
  bottles: Box[];
  /** The flask's round bulb; the neck rises 1.75 r above its centre. */
  flask: Circle;
  drain: Circle;
  swatch: Circle;
  card: Box;
}

const CORNER = 110;
const BUBBLE_W = 180;
const BUBBLE_H = 96;

export function reserved(w: number, h: number): Box[] {
  return [
    { x: 0, y: 0, w: CORNER, h: CORNER },
    { x: w - CORNER, y: 0, w: CORNER, h: CORNER },
    { x: 0, y: h - CORNER, w: CORNER, h: CORNER },
    { x: w - CORNER, y: h - CORNER, w: CORNER, h: CORNER },
    { x: w / 2 - BUBBLE_W / 2, y: 0, w: BUBBLE_W, h: BUBBLE_H },
  ];
}

export function boxesOverlap(a: Box, b: Box): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

export const circleBox = (c: Circle): Box => ({ x: c.x - c.r, y: c.y - c.r, w: c.r * 2, h: c.r * 2 });

/** Where the lab stands on a screen of any shape, clear of the arcade's corners and home bubble. */
export function labLayout(w: number, h: number, bottleCount: number): LabLayout {
  const landscape = w >= h;
  const k = Math.max(1, bottleCount);
  if (landscape) {
    const panelR = w * 0.48;
    // The card: either clear of the corners vertically, or clear of them sideways.
    const sA = Math.min(w - panelR - 30, h - 2 * (CORNER + 6));
    const leftB = Math.max(panelR + 10, w / 2 + BUBBLE_W / 2 + 8);
    const sB = Math.min(w - CORNER - 8 - leftB, h - 28);
    let card: Box;
    if (sA >= sB) {
      card = { x: panelR + (w - panelR - sA) / 2, y: (h - sA) / 2, w: sA, h: sA };
    } else {
      card = { x: leftB + (w - CORNER - 8 - leftB - sB) / 2, y: (h - sB) / 2, w: sB, h: sB };
    }
    // Bottles: below the corner squares when the screen is tall enough.
    const tall = h >= 560;
    const y0 = tall ? CORNER + 4 : 14;
    const xa = tall ? 16 : CORNER + 8;
    const xb = tall ? panelR - 10 : Math.min(panelR - 10, w / 2 - BUBBLE_W / 2 - 8);
    const spacing = (xb - xa) / k;
    const bh = Math.max(60, Math.min((spacing / 0.62) * 0.8, h * 0.24, 170));
    const bw = bh * 0.62;
    const bottles = Array.from({ length: k }, (_, i) => ({ x: xa + spacing * (i + 0.5) - bw / 2, y: y0, w: bw, h: bh }));
    // The flask fills what is left of the panel.
    const top = y0 + bh + 18;
    const avail = h - 16 - top;
    const r = Math.max(36, Math.min(panelR * 0.24, avail / 2.9));
    const fx = panelR / 2 + 10;
    const fy = top + 1.75 * r + Math.max(0, (avail - 2.75 * r) / 2);
    const dr = Math.max(44, r * 0.36);
    const drain = { x: Math.min(panelR - dr - 4, fx + r * 1.35 + dr * 0.4), y: fy + r * 0.45, r: dr };
    const swatch = { x: fx - r * 1.3, y: fy - r * 1.2, r: Math.max(30, r * 0.4) };
    return { bottles, flask: { x: fx, y: fy, r }, drain, swatch, card };
  }
  // Portrait: bottles across the top, the flask in the middle, the picture below.
  const y0 = CORNER + 4;
  const xa = 16;
  const xb = w - 16;
  const spacing = (xb - xa) / k;
  const bh = Math.max(60, Math.min((spacing / 0.62) * 0.8, h * 0.14, 150));
  const bw = bh * 0.62;
  const bottles = Array.from({ length: k }, (_, i) => ({ x: xa + spacing * (i + 0.5) - bw / 2, y: y0, w: bw, h: bh }));
  const top = y0 + bh + 14;
  const remainA = h - (CORNER + 6) - top;
  const remainB = h - 16 - top;
  const r = Math.max(40, Math.min(w * 0.2, remainA * 0.14));
  const flaskH = 2.75 * r + 28;
  const sA = Math.min(w - 32, remainA - flaskH);
  const sB = Math.min(w - 2 * (CORNER + 6), remainB - flaskH);
  const s = Math.max(sA, sB);
  const bottom = sA >= sB ? h - (CORNER + 6) : h - 16;
  const card = { x: (w - s) / 2, y: bottom - s, w: s, h: s };
  const fy = top + 1.75 * r + Math.max(0, (card.y - 14 - top - 2.75 * r) / 2);
  const fx = w / 2;
  const dr = Math.max(44, r * 0.4);
  const drain = { x: Math.min(w - dr - 8, fx + r * 1.4 + dr * 0.5), y: fy + r * 0.3, r: dr };
  const swatch = { x: Math.max(r * 0.45 + 8, fx - r * 1.4 - r * 0.2), y: fy - r * 0.2, r: Math.max(30, r * 0.45) };
  return { bottles, flask: { x: fx, y: fy, r }, drain, swatch, card };
}

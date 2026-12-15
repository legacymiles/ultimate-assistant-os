// ---------------------------------------------------------------------------
// Memory Adventure — the rules, the level table and the painted pictures.
//
// Everything here is pure: no DOM, no React, no clock. The level table, the
// deal, the grid, the mid-round shuffle and the star maths are plain functions
// over numbers (and an injectable random source, so the tests can pin them).
// The painters at the bottom only take a 2D context, which is why the game
// and its arcade poster draw the very same cat, rocket and treasure chest.
//
// The decisions that matter:
//   - A toddler's first round is TWO pairs, face up for two seconds first.
//     A child who has never played wins it by tapping what they just saw.
//   - Toddlers top out at four pairs: past that a two-year-old is guessing,
//     not remembering, and guessing is not fun. Kids start at four and climb
//     to ten.
//   - The peek shrinks as the level climbs — that is the real difficulty dial,
//     far more than the card count.
//   - From level 6 a kid's cards shuffle once mid-round. The shuffle is a slow
//     visible swirl, never a trick: the point is to watch where they go.
//   - Stars are forgiving: as many misses as pairs is still three stars,
//     because a miss is how memory games are played.
//   - The pictures in a round come from the scene's theme first (animals in
//     the forest, boats and fruit on the island, planets at night), then from
//     the others, so a round reads as one little world.
// ---------------------------------------------------------------------------

import type { AgeGroup } from "../ages";

export type Rng = () => number;

export type Band = "forest" | "island" | "night";

export interface MemoryLevel {
  /** Pairs on the table. */
  pairs: number;
  /** Seconds every card is shown face up before the round starts. */
  peek: number;
  /** Shuffle the face-down cards once, mid-round (kids, level 6+). */
  shuffle: boolean;
  /** The adventure scene, by level band. */
  band: Band;
  /** Radians of random lean on each card: tidy at first, scattered later. */
  scatter: number;
}

const TODDLER_PAIRS = [2, 2, 3, 3, 3, 4, 4, 4, 4, 4] as const;
const TODDLER_PEEK = [2, 2, 2, 1.8, 1.7, 1.7, 1.5, 1.4, 1.3, 1.2] as const;
const KID_PAIRS = [4, 4, 5, 5, 6, 6, 7, 8, 9, 10] as const;
const KID_PEEK = [3, 2.6, 2.4, 2.2, 2, 1.8, 1.6, 1.4, 1.2, 1] as const;

export function clampLevel(level: number): number {
  if (!Number.isFinite(level)) return 1;
  return Math.max(1, Math.min(10, Math.round(level)));
}

export function bandFor(level: number): Band {
  const l = clampLevel(level);
  return l <= 3 ? "forest" : l <= 6 ? "island" : "night";
}

export function memoryLevel(age: AgeGroup, level: number): MemoryLevel {
  const l = clampLevel(level);
  const i = l - 1;
  const kid = age === "kid";
  return {
    pairs: kid ? KID_PAIRS[i] : TODDLER_PAIRS[i],
    peek: kid ? KID_PEEK[i] : TODDLER_PEEK[i],
    shuffle: kid && l >= 6,
    band: bandFor(l),
    scatter: 0.03 + (l - 1) * 0.008,
  };
}

// --- pictures -------------------------------------------------------------------

export const PICTURES = [
  "cat", "frog", "pig", "chick", "fish", "bunny",
  "apple", "banana", "strawberry", "orange", "cherries",
  "car", "boat", "rocket",
  "sun", "saturn", "moon", "earth",
] as const;

export type Picture = (typeof PICTURES)[number];

/** What a toddler hears when a pair is found. */
export const PICTURE_WORD: Record<Picture, string> = {
  cat: "Cat!", frog: "Frog!", pig: "Pig!", chick: "Chick!", fish: "Fish!", bunny: "Bunny!",
  apple: "Apple!", banana: "Banana!", strawberry: "Strawberry!", orange: "Orange!", cherries: "Cherries!",
  car: "Car!", boat: "Boat!", rocket: "Rocket!",
  sun: "Sun!", saturn: "Saturn!", moon: "Moon!", earth: "Earth!",
};

/** The card face's background tint, chosen to contrast with the picture. */
export const PICTURE_HUE: Record<Picture, number> = {
  cat: 200, frog: 48, pig: 170, chick: 210, fish: 40, bunny: 330,
  apple: 140, banana: 230, strawberry: 160, orange: 205, cherries: 120,
  car: 195, boat: 30, rocket: 260,
  sun: 220, saturn: 250, moon: 245, earth: 45,
};

const THEMES: Record<Band, readonly Picture[]> = {
  forest: ["cat", "frog", "pig", "chick", "bunny", "apple", "strawberry", "cherries"],
  island: ["fish", "boat", "banana", "orange", "apple", "sun", "frog", "car"],
  night: ["moon", "saturn", "earth", "rocket", "sun", "cat", "fish", "car"],
};

export function shuffled<T>(xs: readonly T[], rng: Rng = Math.random): T[] {
  const out = xs.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

/** `pairs` different pictures, the scene's own first. */
export function pickPictures(pairs: number, band: Band, rng: Rng = Math.random): Picture[] {
  const n = Math.max(1, Math.min(PICTURES.length, Math.floor(pairs)));
  const theme = shuffled(THEMES[band], rng);
  const rest = shuffled(
    PICTURES.filter((p) => !theme.includes(p)),
    rng,
  );
  return [...theme, ...rest].slice(0, n);
}

/** Two of each picture, shuffled into table order. */
export function deal(pictures: readonly Picture[], rng: Rng = Math.random): Picture[] {
  return shuffled([...pictures, ...pictures], rng);
}

export function isMatch(a: Picture, b: Picture): boolean {
  return a === b;
}

/** 3 stars when misses ≤ pairs, 2 when ≤ 2×pairs, else 1. */
export function starsFor(misses: number, pairs: number): 1 | 2 | 3 {
  if (misses <= pairs) return 3;
  if (misses <= pairs * 2) return 2;
  return 1;
}

/** The round is clearly hard going: more than three misses per pair. */
export function isStruggling(misses: number, pairs: number): boolean {
  return misses > pairs * 3;
}

/**
 * A permutation in which nothing stays put (for n ≥ 2), so the mid-round
 * shuffle visibly moves every card. Sattolo's algorithm: one random cycle.
 */
export function derangement(n: number, rng: Rng = Math.random): number[] {
  const p = Array.from({ length: Math.max(0, n) }, (_, i) => i);
  for (let i = p.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * i);
    const tmp = p[i];
    p[i] = p[j];
    p[j] = tmp;
  }
  return p;
}

// --- the table layout -------------------------------------------------------------

export interface Area {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface TableLayout {
  cols: number;
  rows: number;
  cardW: number;
  cardH: number;
  centers: { x: number; y: number }[];
}

/**
 * The biggest cards that fit `n` slots in the area, with a gap between them,
 * at a card aspect of w/h. Ties go to the layout with fewer empty slots, and
 * an incomplete last row is centred so the table never looks lopsided.
 */
export function layoutTable(n: number, area: Area, aspect = 0.78, maxW = Infinity): TableLayout {
  const count = Math.max(1, Math.floor(n));
  let best = { cols: 1, rows: count, cardW: 0, empty: Infinity };
  for (let cols = 1; cols <= count; cols++) {
    const rows = Math.ceil(count / cols);
    const cellW = area.w / cols;
    const cellH = area.h / rows;
    const cardW = Math.min(cellW * 0.86, cellH * 0.86 * aspect, maxW);
    const empty = cols * rows - count;
    if (cardW > best.cardW + 0.5 || (Math.abs(cardW - best.cardW) <= 0.5 && empty < best.empty)) {
      best = { cols, rows, cardW, empty };
    }
  }
  const { cols, rows, cardW } = best;
  const cardH = cardW / aspect;
  const cellW = area.w / cols;
  const cellH = area.h / rows;
  // Pull the grid together: cells no more than 1.25x the card, centred.
  const stepX = Math.min(cellW, cardW * 1.25);
  const stepY = Math.min(cellH, cardH * 1.18);
  const top = area.y + (area.h - stepY * rows) / 2 + stepY / 2;
  const centers: { x: number; y: number }[] = [];
  for (let i = 0; i < count; i++) {
    const row = Math.floor(i / cols);
    const inRow = row === rows - 1 ? count - row * cols : cols;
    const col = i - row * cols;
    const left = area.x + area.w / 2 - (stepX * inRow) / 2 + stepX / 2;
    centers.push({ x: left + col * stepX, y: top + row * stepY });
  }
  return { cols, rows, cardW, cardH, centers };
}

// ===================================================================================
// The painters. Every picture is drawn centred on (0, 0) inside a circle of
// radius s, with chunky rounded shapes, a darker outline and a gloss spot.
// ===================================================================================

const TAU = Math.PI * 2;
const OUTLINE = "rgba(60,30,40,0.55)";

function circle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string | CanvasGradient): void {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
}

function oval(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, fill: string | CanvasGradient, rot = 0): void {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rot, 0, TAU);
  ctx.fill();
}

function shine(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, rot = -0.6): void {
  oval(ctx, x, y, rx, ry, "rgba(255,255,255,0.75)", rot);
}

function ball(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, light: string, mid: string, dark: string): void {
  const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.08, x, y, r * 1.05);
  g.addColorStop(0, light);
  g.addColorStop(0.55, mid);
  g.addColorStop(1, dark);
  circle(ctx, x, y, r, g);
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = Math.max(1.5, r * 0.06);
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.stroke();
}

function eyes(ctx: CanvasRenderingContext2D, dx: number, y: number, r: number): void {
  for (const sx of [-1, 1]) {
    oval(ctx, sx * dx, y, r * 0.8, r, "#2a1a22");
    circle(ctx, sx * dx - r * 0.25, y - r * 0.35, r * 0.32, "#fff");
  }
}

function smile(ctx: CanvasRenderingContext2D, y: number, w: number, lw: number): void {
  ctx.strokeStyle = "#3a1a28";
  ctx.lineWidth = lw;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(0, y - w * 0.6, w, Math.PI * 0.25, Math.PI * 0.75);
  ctx.stroke();
}

function cheeks(ctx: CanvasRenderingContext2D, dx: number, y: number, r: number): void {
  oval(ctx, -dx, y, r, r * 0.65, "rgba(255,110,140,0.45)");
  oval(ctx, dx, y, r, r * 0.65, "rgba(255,110,140,0.45)");
}

function leaf(ctx: CanvasRenderingContext2D, x: number, y: number, len: number, rot: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  const g = ctx.createLinearGradient(0, -len * 0.3, 0, len * 0.3);
  g.addColorStop(0, "#8be05a");
  g.addColorStop(1, "#2f9a3a");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(len * 0.5, -len * 0.45, len, 0);
  ctx.quadraticCurveTo(len * 0.5, len * 0.45, 0, 0);
  ctx.fill();
  ctx.strokeStyle = "rgba(20,80,30,0.6)";
  ctx.lineWidth = Math.max(1, len * 0.06);
  ctx.beginPath();
  ctx.moveTo(len * 0.1, 0);
  ctx.lineTo(len * 0.85, 0);
  ctx.stroke();
  ctx.restore();
}

function tri(ctx: CanvasRenderingContext2D, ax: number, ay: number, bx: number, by: number, cx: number, cy: number, fill: string): void {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(ax, ay);
  ctx.lineTo(bx, by);
  ctx.lineTo(cx, cy);
  ctx.closePath();
  ctx.fill();
}

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const k = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + k, y);
  ctx.arcTo(x + w, y, x + w, y + h, k);
  ctx.arcTo(x + w, y + h, x, y + h, k);
  ctx.arcTo(x, y + h, x, y, k);
  ctx.arcTo(x, y, x + w, y, k);
  ctx.closePath();
}

/** One picture, centred on (0, 0), fitting a circle of radius s. */
export function drawPicture(ctx: CanvasRenderingContext2D, pic: Picture, s: number): void {
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  switch (pic) {
    case "cat": {
      for (const sx of [-1, 1]) {
        tri(ctx, sx * s * 0.62, -s * 0.05, sx * s * 0.58, -s * 0.85, sx * s * 0.12, -s * 0.42, "#e57a22");
        tri(ctx, sx * s * 0.5, -s * 0.2, sx * s * 0.5, -s * 0.66, sx * s * 0.25, -s * 0.38, "#ffb3c1");
      }
      ball(ctx, 0, s * 0.1, s * 0.66, "#ffd08a", "#f39a3a", "#c4621a");
      // stripes
      ctx.strokeStyle = "rgba(170,70,10,0.55)";
      ctx.lineWidth = s * 0.07;
      for (const dx of [-0.16, 0, 0.16]) {
        ctx.beginPath();
        ctx.moveTo(dx * s, -s * 0.54);
        ctx.lineTo(dx * s * 0.8, -s * 0.36);
        ctx.stroke();
      }
      oval(ctx, 0, s * 0.36, s * 0.36, s * 0.25, "#fff1dc");
      eyes(ctx, s * 0.24, s * 0.02, s * 0.1);
      tri(ctx, -s * 0.08, s * 0.2, s * 0.08, s * 0.2, 0, s * 0.3, "#ff6b8a");
      ctx.strokeStyle = "#5a2a1a";
      ctx.lineWidth = s * 0.035;
      for (const sx of [-1, 1]) {
        for (const dy of [0.26, 0.38]) {
          ctx.beginPath();
          ctx.moveTo(sx * s * 0.3, s * dy);
          ctx.lineTo(sx * s * 0.68, s * (dy + (dy - 0.32) * 0.8));
          ctx.stroke();
        }
      }
      smile(ctx, s * 0.36, s * 0.1, s * 0.04);
      shine(ctx, -s * 0.3, -s * 0.22, s * 0.12, s * 0.07);
      break;
    }
    case "frog": {
      for (const sx of [-1, 1]) {
        ball(ctx, sx * s * 0.34, -s * 0.3, s * 0.26, "#b8f27a", "#5ccb3c", "#2c8a2a");
        circle(ctx, sx * s * 0.34, -s * 0.32, s * 0.17, "#fff");
        circle(ctx, sx * s * 0.34, -s * 0.3, s * 0.09, "#1d1a20");
        circle(ctx, sx * s * 0.31, -s * 0.35, s * 0.035, "#fff");
      }
      const g = ctx.createRadialGradient(-s * 0.2, 0, s * 0.05, 0, s * 0.15, s * 0.8);
      g.addColorStop(0, "#b8f27a");
      g.addColorStop(0.6, "#5ccb3c");
      g.addColorStop(1, "#2c8a2a");
      oval(ctx, 0, s * 0.2, s * 0.72, s * 0.5, g);
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = s * 0.04;
      ctx.beginPath();
      ctx.ellipse(0, s * 0.2, s * 0.72, s * 0.5, 0, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = "#1f5a1e";
      ctx.lineWidth = s * 0.06;
      ctx.beginPath();
      ctx.arc(0, -s * 0.05, s * 0.48, Math.PI * 0.2, Math.PI * 0.8);
      ctx.stroke();
      cheeks(ctx, s * 0.48, s * 0.28, s * 0.1);
      shine(ctx, -s * 0.34, s * 0.02, s * 0.14, s * 0.06, -0.3);
      break;
    }
    case "pig": {
      for (const sx of [-1, 1]) tri(ctx, sx * s * 0.6, -s * 0.15, sx * s * 0.62, -s * 0.72, sx * s * 0.18, -s * 0.5, "#f27aa0");
      ball(ctx, 0, s * 0.08, s * 0.66, "#ffd4e2", "#ff9fbf", "#d9658f");
      eyes(ctx, s * 0.24, -s * 0.1, s * 0.09);
      oval(ctx, 0, s * 0.24, s * 0.28, s * 0.2, "#f2759c");
      oval(ctx, -s * 0.1, s * 0.24, s * 0.05, s * 0.08, "#9a2c54");
      oval(ctx, s * 0.1, s * 0.24, s * 0.05, s * 0.08, "#9a2c54");
      shine(ctx, -s * 0.06, s * 0.15, s * 0.08, s * 0.04, 0);
      cheeks(ctx, s * 0.42, s * 0.18, s * 0.1);
      smile(ctx, s * 0.52, s * 0.1, s * 0.04);
      shine(ctx, -s * 0.3, -s * 0.3, s * 0.12, s * 0.07);
      break;
    }
    case "chick": {
      tri(ctx, -s * 0.05, -s * 0.5, s * 0.05, -s * 0.85, s * 0.12, -s * 0.48, "#f5b70f");
      tri(ctx, -s * 0.14, -s * 0.5, -s * 0.2, -s * 0.78, s * 0.02, -s * 0.5, "#f5b70f");
      ball(ctx, 0, s * 0.1, s * 0.64, "#fff6a8", "#ffd93a", "#e0a40c");
      oval(ctx, s * 0.5, s * 0.2, s * 0.16, s * 0.26, "#f5c21c", -0.5);
      eyes(ctx, s * 0.2, -s * 0.05, s * 0.09);
      tri(ctx, -s * 0.13, s * 0.12, s * 0.13, s * 0.12, 0, s * 0.32, "#ff7a1a");
      cheeks(ctx, s * 0.36, s * 0.12, s * 0.09);
      tri(ctx, -s * 0.25, s * 0.72, -s * 0.12, s * 0.72, -s * 0.18, s * 0.86, "#ff7a1a");
      tri(ctx, s * 0.12, s * 0.72, s * 0.25, s * 0.72, s * 0.18, s * 0.86, "#ff7a1a");
      shine(ctx, -s * 0.3, -s * 0.25, s * 0.13, s * 0.07);
      break;
    }
    case "fish": {
      ctx.fillStyle = "#ff7d2a";
      ctx.beginPath();
      ctx.moveTo(s * 0.45, 0);
      ctx.lineTo(s * 0.92, -s * 0.42);
      ctx.quadraticCurveTo(s * 0.78, 0, s * 0.92, s * 0.42);
      ctx.closePath();
      ctx.fill();
      tri(ctx, -s * 0.1, -s * 0.36, s * 0.25, -s * 0.36, s * 0.1, -s * 0.68, "#ff9a3c");
      const g = ctx.createRadialGradient(-s * 0.25, -s * 0.15, s * 0.05, 0, 0, s * 0.7);
      g.addColorStop(0, "#ffd27a");
      g.addColorStop(0.55, "#ff9a2c");
      g.addColorStop(1, "#d95f10");
      oval(ctx, -s * 0.05, 0, s * 0.6, s * 0.42, g);
      ctx.strokeStyle = "rgba(255,255,255,0.8)";
      ctx.lineWidth = s * 0.08;
      for (const dx of [-0.05, 0.18]) {
        ctx.beginPath();
        ctx.ellipse(dx * s, 0, s * 0.08, s * 0.36, 0, -Math.PI / 2, Math.PI / 2);
        ctx.stroke();
      }
      circle(ctx, -s * 0.38, -s * 0.06, s * 0.12, "#fff");
      circle(ctx, -s * 0.4, -s * 0.06, s * 0.07, "#1d1a20");
      circle(ctx, -s * 0.42, -s * 0.09, s * 0.025, "#fff");
      ctx.strokeStyle = "#8a2a0a";
      ctx.lineWidth = s * 0.035;
      ctx.beginPath();
      ctx.arc(-s * 0.56, s * 0.12, s * 0.07, -0.3, 1.6);
      ctx.stroke();
      ctx.strokeStyle = "rgba(170,225,255,0.9)";
      ctx.lineWidth = s * 0.035;
      for (const [bx, by, br] of [[-s * 0.72, -s * 0.45, s * 0.07], [-s * 0.58, -s * 0.66, s * 0.05]] as const) {
        ctx.beginPath();
        ctx.arc(bx, by, br, 0, TAU);
        ctx.stroke();
      }
      shine(ctx, -s * 0.2, -s * 0.24, s * 0.14, s * 0.05, -0.2);
      break;
    }
    case "bunny": {
      for (const sx of [-1, 1]) {
        oval(ctx, sx * s * 0.22, -s * 0.5, s * 0.15, s * 0.42, "#efe6ff", sx * 0.15);
        oval(ctx, sx * s * 0.22, -s * 0.48, s * 0.07, s * 0.3, "#ffadc8", sx * 0.15);
      }
      ball(ctx, 0, s * 0.28, s * 0.52, "#ffffff", "#efe6ff", "#bfaee0");
      eyes(ctx, s * 0.2, s * 0.16, s * 0.08);
      tri(ctx, -s * 0.07, s * 0.32, s * 0.07, s * 0.32, 0, s * 0.4, "#ff7aa0");
      ctx.fillStyle = "#fff";
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = s * 0.025;
      ctx.fillRect(-s * 0.07, s * 0.46, s * 0.14, s * 0.12);
      ctx.strokeRect(-s * 0.07, s * 0.46, s * 0.14, s * 0.12);
      cheeks(ctx, s * 0.32, s * 0.38, s * 0.08);
      shine(ctx, -s * 0.24, 0, s * 0.11, s * 0.06);
      break;
    }
    case "apple": {
      ctx.strokeStyle = "#6a3a18";
      ctx.lineWidth = s * 0.09;
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.42);
      ctx.quadraticCurveTo(s * 0.04, -s * 0.66, s * 0.14, -s * 0.78);
      ctx.stroke();
      leaf(ctx, s * 0.06, -s * 0.6, s * 0.42, -0.5);
      const g = ctx.createRadialGradient(-s * 0.25, -s * 0.15, s * 0.05, 0, s * 0.05, s * 0.75);
      g.addColorStop(0, "#ff9a8a");
      g.addColorStop(0.5, "#ee2a2a");
      g.addColorStop(1, "#9c0f1c");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.38);
      ctx.bezierCurveTo(s * 0.5, -s * 0.72, s * 0.95, -s * 0.1, s * 0.52, s * 0.5);
      ctx.bezierCurveTo(s * 0.3, s * 0.78, s * 0.08, s * 0.66, 0, s * 0.62);
      ctx.bezierCurveTo(-s * 0.08, s * 0.66, -s * 0.3, s * 0.78, -s * 0.52, s * 0.5);
      ctx.bezierCurveTo(-s * 0.95, -s * 0.1, -s * 0.5, -s * 0.72, 0, -s * 0.38);
      ctx.fill();
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = s * 0.04;
      ctx.stroke();
      shine(ctx, -s * 0.34, -s * 0.18, s * 0.14, s * 0.08);
      break;
    }
    case "banana": {
      const g = ctx.createLinearGradient(-s * 0.6, -s * 0.4, s * 0.6, s * 0.6);
      g.addColorStop(0, "#fff38a");
      g.addColorStop(0.5, "#ffd52a");
      g.addColorStop(1, "#e0a80c");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(-s * 0.62, -s * 0.5);
      ctx.bezierCurveTo(-s * 0.55, s * 0.35, s * 0.25, s * 0.75, s * 0.78, s * 0.2);
      ctx.bezierCurveTo(s * 0.4, s * 0.38, -s * 0.25, s * 0.25, -s * 0.42, -s * 0.52);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = s * 0.04;
      ctx.stroke();
      ctx.strokeStyle = "rgba(200,140,10,0.6)";
      ctx.lineWidth = s * 0.03;
      ctx.beginPath();
      ctx.moveTo(-s * 0.5, -s * 0.38);
      ctx.bezierCurveTo(-s * 0.42, s * 0.25, s * 0.2, s * 0.58, s * 0.66, s * 0.28);
      ctx.stroke();
      circle(ctx, -s * 0.53, -s * 0.54, s * 0.07, "#6a4a1a");
      circle(ctx, s * 0.79, s * 0.2, s * 0.05, "#6a4a1a");
      shine(ctx, -s * 0.42, -s * 0.05, s * 0.05, s * 0.2, 0.2);
      break;
    }
    case "strawberry": {
      const g = ctx.createRadialGradient(-s * 0.2, -s * 0.1, s * 0.05, 0, s * 0.1, s * 0.8);
      g.addColorStop(0, "#ff8a9a");
      g.addColorStop(0.5, "#f2233f");
      g.addColorStop(1, "#a80c26");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.42);
      ctx.bezierCurveTo(s * 0.7, -s * 0.55, s * 0.78, s * 0.05, s * 0.3, s * 0.55);
      ctx.quadraticCurveTo(0, s * 0.85, -s * 0.3, s * 0.55);
      ctx.bezierCurveTo(-s * 0.78, s * 0.05, -s * 0.7, -s * 0.55, 0, -s * 0.42);
      ctx.fill();
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = s * 0.04;
      ctx.stroke();
      ctx.fillStyle = "#ffe98a";
      for (let r = 0; r < 4; r++) {
        const y = -s * 0.15 + r * s * 0.2;
        const cnt = 4 - Math.floor(r / 2);
        for (let i = 0; i < cnt; i++) {
          const x = (i - (cnt - 1) / 2) * s * 0.22 * (1 - r * 0.15);
          oval(ctx, x, y, s * 0.03, s * 0.05, "#ffe98a");
        }
      }
      for (let i = 0; i < 5; i++) leaf(ctx, 0, -s * 0.42, s * 0.32, -Math.PI / 2 + (i - 2) * 0.62);
      shine(ctx, -s * 0.3, -s * 0.12, s * 0.1, s * 0.06);
      break;
    }
    case "orange": {
      leaf(ctx, s * 0.05, -s * 0.58, s * 0.38, -0.4);
      ball(ctx, 0, s * 0.08, s * 0.64, "#ffd59a", "#ff9a1a", "#d2620a");
      ctx.fillStyle = "rgba(190,80,0,0.35)";
      for (let i = 0; i < 14; i++) {
        const a = i * 2.39;
        const r = s * 0.15 + ((i * 37) % 10) * s * 0.04;
        circle(ctx, Math.cos(a) * r, s * 0.08 + Math.sin(a) * r, s * 0.025, "rgba(190,80,0,0.35)");
      }
      circle(ctx, 0, -s * 0.5, s * 0.05, "#7a4a1a");
      shine(ctx, -s * 0.3, -s * 0.18, s * 0.14, s * 0.08);
      break;
    }
    case "cherries": {
      ctx.strokeStyle = "#3f8a2a";
      ctx.lineWidth = s * 0.06;
      ctx.beginPath();
      ctx.moveTo(-s * 0.36, s * 0.2);
      ctx.quadraticCurveTo(-s * 0.2, -s * 0.4, s * 0.1, -s * 0.68);
      ctx.moveTo(s * 0.36, s * 0.3);
      ctx.quadraticCurveTo(s * 0.3, -s * 0.3, s * 0.1, -s * 0.68);
      ctx.stroke();
      leaf(ctx, s * 0.1, -s * 0.68, s * 0.42, -0.2);
      ball(ctx, -s * 0.36, s * 0.38, s * 0.32, "#ff8a9a", "#e0102e", "#8a0618");
      ball(ctx, s * 0.36, s * 0.46, s * 0.32, "#ff8a9a", "#e0102e", "#8a0618");
      shine(ctx, -s * 0.46, s * 0.28, s * 0.08, s * 0.05);
      shine(ctx, s * 0.26, s * 0.36, s * 0.08, s * 0.05);
      break;
    }
    case "car": {
      oval(ctx, 0, s * 0.5, s * 0.8, s * 0.08, "rgba(0,0,0,0.18)");
      const g = ctx.createLinearGradient(0, -s * 0.4, 0, s * 0.4);
      g.addColorStop(0, "#ff7a6a");
      g.addColorStop(0.5, "#e8262a");
      g.addColorStop(1, "#9a0f14");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(-s * 0.4, -s * 0.05);
      ctx.quadraticCurveTo(-s * 0.3, -s * 0.48, 0, -s * 0.48);
      ctx.lineTo(s * 0.12, -s * 0.48);
      ctx.quadraticCurveTo(s * 0.4, -s * 0.48, s * 0.48, -s * 0.05);
      ctx.closePath();
      ctx.fill();
      roundRect(ctx, -s * 0.82, -s * 0.1, s * 1.64, s * 0.5, s * 0.2);
      ctx.fill();
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = s * 0.04;
      ctx.stroke();
      ctx.fillStyle = "#9fe3ff";
      roundRect(ctx, -s * 0.3, -s * 0.38, s * 0.26, s * 0.26, s * 0.06);
      ctx.fill();
      roundRect(ctx, s * 0.02, -s * 0.38, s * 0.3, s * 0.26, s * 0.06);
      ctx.fill();
      circle(ctx, s * 0.7, s * 0.08, s * 0.07, "#fff3a8");
      for (const wx of [-0.45, 0.45]) {
        circle(ctx, wx * s, s * 0.4, s * 0.2, "#2a2530");
        circle(ctx, wx * s, s * 0.4, s * 0.09, "#c9c9d6");
      }
      shine(ctx, -s * 0.5, s * 0.02, s * 0.16, s * 0.04, 0);
      break;
    }
    case "boat": {
      ctx.strokeStyle = "#6a4020";
      ctx.lineWidth = s * 0.07;
      ctx.beginPath();
      ctx.moveTo(0, s * 0.15);
      ctx.lineTo(0, -s * 0.78);
      ctx.stroke();
      tri(ctx, s * 0.06, -s * 0.74, s * 0.06, s * 0.05, s * 0.62, s * 0.05, "#fffaf0");
      tri(ctx, -s * 0.06, -s * 0.6, -s * 0.06, s * 0.05, -s * 0.48, s * 0.05, "#ffe07a");
      ctx.fillStyle = "#ff5a5a";
      ctx.fillRect(s * 0.06, -s * 0.3, s * 0.32, s * 0.09);
      tri(ctx, 0, -s * 0.78, 0, -s * 0.62, s * 0.22, -s * 0.7, "#ff5a5a");
      const g = ctx.createLinearGradient(0, s * 0.1, 0, s * 0.45);
      g.addColorStop(0, "#3a8cff");
      g.addColorStop(1, "#1a4aa8");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(-s * 0.78, s * 0.12);
      ctx.lineTo(s * 0.78, s * 0.12);
      ctx.quadraticCurveTo(s * 0.6, s * 0.48, s * 0.4, s * 0.48);
      ctx.lineTo(-s * 0.4, s * 0.48);
      ctx.quadraticCurveTo(-s * 0.6, s * 0.48, -s * 0.78, s * 0.12);
      ctx.fill();
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = s * 0.04;
      ctx.stroke();
      for (const px of [-0.35, 0, 0.35]) circle(ctx, px * s, s * 0.28, s * 0.06, "#fff");
      ctx.strokeStyle = "#5ac8ff";
      ctx.lineWidth = s * 0.07;
      ctx.beginPath();
      for (let i = 0; i <= 4; i++) {
        const x = -s * 0.9 + i * s * 0.45;
        ctx.moveTo(x, s * 0.62);
        ctx.quadraticCurveTo(x + s * 0.11, s * 0.52, x + s * 0.22, s * 0.62);
      }
      ctx.stroke();
      break;
    }
    case "rocket": {
      ctx.save();
      ctx.rotate(0.35);
      const flame = ctx.createRadialGradient(0, s * 0.55, s * 0.02, 0, s * 0.6, s * 0.35);
      flame.addColorStop(0, "#fff7b0");
      flame.addColorStop(0.5, "#ffb020");
      flame.addColorStop(1, "rgba(255,80,20,0)");
      oval(ctx, 0, s * 0.62, s * 0.2, s * 0.34, flame);
      for (const sx of [-1, 1]) {
        ctx.fillStyle = "#e8262a";
        ctx.beginPath();
        ctx.moveTo(sx * s * 0.2, s * 0.05);
        ctx.lineTo(sx * s * 0.46, s * 0.5);
        ctx.lineTo(sx * s * 0.18, s * 0.42);
        ctx.closePath();
        ctx.fill();
      }
      const g = ctx.createLinearGradient(-s * 0.25, 0, s * 0.25, 0);
      g.addColorStop(0, "#c9cfe0");
      g.addColorStop(0.4, "#ffffff");
      g.addColorStop(1, "#9aa2bb");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.85);
      ctx.bezierCurveTo(s * 0.38, -s * 0.5, s * 0.3, s * 0.2, s * 0.2, s * 0.45);
      ctx.lineTo(-s * 0.2, s * 0.45);
      ctx.bezierCurveTo(-s * 0.3, s * 0.2, -s * 0.38, -s * 0.5, 0, -s * 0.85);
      ctx.fill();
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = s * 0.04;
      ctx.stroke();
      ctx.fillStyle = "#e8262a";
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.85);
      ctx.bezierCurveTo(s * 0.2, -s * 0.68, s * 0.26, -s * 0.58, s * 0.27, -s * 0.5);
      ctx.lineTo(-s * 0.27, -s * 0.5);
      ctx.bezierCurveTo(-s * 0.26, -s * 0.58, -s * 0.2, -s * 0.68, 0, -s * 0.85);
      ctx.fill();
      circle(ctx, 0, -s * 0.16, s * 0.15, "#3a5ad8");
      circle(ctx, 0, -s * 0.16, s * 0.1, "#8fe0ff");
      shine(ctx, -s * 0.04, -s * 0.2, s * 0.04, s * 0.03);
      ctx.restore();
      break;
    }
    case "sun": {
      ctx.fillStyle = "#ffb51a";
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU;
        ctx.save();
        ctx.rotate(a);
        tri(ctx, -s * 0.12, -s * 0.56, s * 0.12, -s * 0.56, 0, -s * 0.9, i % 2 ? "#ffd23a" : "#ff9a1a");
        ctx.restore();
      }
      ball(ctx, 0, 0, s * 0.55, "#fff6b0", "#ffd21a", "#f0900a");
      eyes(ctx, s * 0.18, -s * 0.08, s * 0.07);
      cheeks(ctx, s * 0.3, s * 0.1, s * 0.08);
      smile(ctx, s * 0.24, s * 0.16, s * 0.045);
      shine(ctx, -s * 0.26, -s * 0.26, s * 0.1, s * 0.06);
      break;
    }
    case "saturn": {
      ctx.save();
      ctx.rotate(-0.35);
      ctx.strokeStyle = "#e6b37a";
      ctx.lineWidth = s * 0.12;
      ctx.beginPath();
      ctx.ellipse(0, 0, s * 0.9, s * 0.26, 0, Math.PI, TAU);
      ctx.stroke();
      ctx.restore();
      ball(ctx, 0, 0, s * 0.5, "#ffe3b0", "#f0a95a", "#b8662a");
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.5, 0, TAU);
      ctx.clip();
      ctx.fillStyle = "rgba(170,80,30,0.35)";
      ctx.fillRect(-s * 0.6, -s * 0.2, s * 1.2, s * 0.1);
      ctx.fillRect(-s * 0.6, s * 0.08, s * 1.2, s * 0.08);
      ctx.restore();
      ctx.save();
      ctx.rotate(-0.35);
      ctx.strokeStyle = "#ffd7a0";
      ctx.lineWidth = s * 0.12;
      ctx.beginPath();
      ctx.ellipse(0, 0, s * 0.9, s * 0.26, 0, 0, Math.PI);
      ctx.stroke();
      ctx.restore();
      shine(ctx, -s * 0.2, -s * 0.26, s * 0.1, s * 0.06);
      break;
    }
    case "moon": {
      const g = ctx.createRadialGradient(-s * 0.2, -s * 0.2, s * 0.05, 0, 0, s * 0.8);
      g.addColorStop(0, "#fffbe0");
      g.addColorStop(0.6, "#ffe98a");
      g.addColorStop(1, "#d9b23a");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.7, Math.PI * 0.35, Math.PI * 1.65);
      ctx.bezierCurveTo(-s * 0.05, -s * 0.5, -s * 0.05, s * 0.5, s * 0.31, s * 0.63);
      ctx.fill();
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = s * 0.04;
      ctx.stroke();
      circle(ctx, -s * 0.42, -s * 0.25, s * 0.08, "rgba(200,160,40,0.45)");
      circle(ctx, -s * 0.3, s * 0.35, s * 0.06, "rgba(200,160,40,0.45)");
      ctx.strokeStyle = "#5a3a1a";
      ctx.lineWidth = s * 0.045;
      ctx.beginPath();
      ctx.arc(-s * 0.32, -s * 0.02, s * 0.08, 0.2, Math.PI - 0.2);
      ctx.stroke();
      circle(ctx, -s * 0.45, s * 0.14, s * 0.06, "rgba(255,110,140,0.5)");
      ctx.fillStyle = "#fff6b0";
      for (const [x, y, r] of [[s * 0.42, -s * 0.5, s * 0.1], [s * 0.6, s * 0.1, s * 0.07]] as const) {
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const rr = i % 2 ? r * 0.4 : r;
          const a = (i / 8) * TAU;
          if (i === 0) ctx.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
          else ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
        }
        ctx.closePath();
        ctx.fill();
      }
      break;
    }
    case "earth": {
      ball(ctx, 0, 0, s * 0.66, "#9fe0ff", "#2f8ae8", "#14408f");
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.64, 0, TAU);
      ctx.clip();
      ctx.fillStyle = "#4fcf5a";
      ctx.beginPath();
      ctx.ellipse(-s * 0.25, -s * 0.2, s * 0.3, s * 0.2, 0.6, 0, TAU);
      ctx.ellipse(-s * 0.05, s * 0.2, s * 0.18, s * 0.28, -0.3, 0, TAU);
      ctx.ellipse(s * 0.38, -s * 0.05, s * 0.2, s * 0.32, 0.2, 0, TAU);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.85)";
      ctx.beginPath();
      ctx.ellipse(s * 0.05, -s * 0.45, s * 0.3, s * 0.06, 0, 0, TAU);
      ctx.ellipse(-s * 0.3, s * 0.45, s * 0.25, s * 0.05, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
      shine(ctx, -s * 0.3, -s * 0.3, s * 0.12, s * 0.07);
      break;
    }
  }
  ctx.restore();
}

/** The card's face: cream paper, a tinted glow behind the picture, a gold rim. */
export function drawCardFace(ctx: CanvasRenderingContext2D, pic: Picture, w: number, h: number): void {
  const r = Math.min(w, h) * 0.14;
  roundRect(ctx, -w / 2, -h / 2, w, h, r);
  const paper = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
  paper.addColorStop(0, "#fffdf6");
  paper.addColorStop(1, "#f3e6cf");
  ctx.fillStyle = paper;
  ctx.fill();
  ctx.lineWidth = Math.max(2, w * 0.045);
  ctx.strokeStyle = "#e8b53a";
  ctx.stroke();
  const hue = PICTURE_HUE[pic];
  const inner = Math.min(w, h) * 0.42;
  const g = ctx.createRadialGradient(0, -h * 0.04, inner * 0.1, 0, 0, inner * 1.25);
  g.addColorStop(0, `hsl(${hue} 90% 88%)`);
  g.addColorStop(1, `hsl(${hue} 70% 72% / 0.9)`);
  roundRect(ctx, -w / 2 + w * 0.09, -h / 2 + w * 0.09, w - w * 0.18, h - w * 0.18, r * 0.7);
  ctx.fillStyle = g;
  ctx.fill();
  drawPicture(ctx, pic, Math.min(w * 0.4, h * 0.36));
  // A sheen across the top: the card is glossy, not paper.
  ctx.save();
  roundRect(ctx, -w / 2, -h / 2, w, h, r);
  ctx.clip();
  ctx.fillStyle = "rgba(255,255,255,0.22)";
  ctx.beginPath();
  ctx.moveTo(-w / 2, -h / 2);
  ctx.lineTo(w * 0.2, -h / 2);
  ctx.lineTo(-w / 2, h * 0.05);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

const BACK_HUES: Record<Band, [number, number]> = {
  forest: [150, 175],
  island: [190, 215],
  night: [262, 290],
};

/** The card's back: a glossy enamel tile with a golden compass star. */
export function drawCardBack(ctx: CanvasRenderingContext2D, band: Band, w: number, h: number): void {
  const [h1, h2] = BACK_HUES[band];
  const r = Math.min(w, h) * 0.14;
  roundRect(ctx, -w / 2, -h / 2, w, h, r);
  const g = ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
  g.addColorStop(0, `hsl(${h1} 75% 52%)`);
  g.addColorStop(1, `hsl(${h2} 80% 30%)`);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = Math.max(2, w * 0.05);
  ctx.strokeStyle = "#f2c64a";
  ctx.stroke();
  // inner frame
  roundRect(ctx, -w / 2 + w * 0.1, -h / 2 + w * 0.1, w - w * 0.2, h - w * 0.2, r * 0.6);
  ctx.lineWidth = Math.max(1, w * 0.02);
  ctx.strokeStyle = "rgba(255,220,130,0.55)";
  ctx.stroke();
  // dotted pattern
  ctx.fillStyle = "rgba(255,255,255,0.12)";
  const step = w * 0.16;
  for (let y = -h / 2 + step; y < h / 2; y += step) {
    for (let x = -w / 2 + step * ((Math.round(y / step) & 1) ? 1 : 0.5); x < w / 2; x += step) {
      ctx.beginPath();
      ctx.arc(x, y, w * 0.022, 0, TAU);
      ctx.fill();
    }
  }
  // compass star
  const s = Math.min(w, h) * 0.3;
  const star = ctx.createRadialGradient(-s * 0.2, -s * 0.2, s * 0.05, 0, 0, s);
  star.addColorStop(0, "#fff6c0");
  star.addColorStop(0.5, "#ffcf3a");
  star.addColorStop(1, "#c98a10");
  ctx.fillStyle = star;
  ctx.beginPath();
  for (let i = 0; i < 16; i++) {
    const rr = i % 4 === 0 ? s : i % 2 === 0 ? s * 0.55 : s * 0.22;
    const a = (i / 16) * TAU - Math.PI / 2;
    if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
    else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fill();
  circle(ctx, 0, 0, s * 0.14, `hsl(${h2} 80% 30%)`);
  // gloss
  ctx.save();
  roundRect(ctx, -w / 2, -h / 2, w, h, r);
  ctx.clip();
  ctx.fillStyle = "rgba(255,255,255,0.18)";
  ctx.beginPath();
  ctx.ellipse(-w * 0.2, -h * 0.42, w * 0.6, h * 0.22, -0.4, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/**
 * The treasure chest, front view, centred on its base (x, y) with half-width s.
 * lid: 0 shut … 1 thrown open. glow: 0…1, how much treasure is inside.
 */
export function drawChest(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, lid: number, glowAmt: number, t: number): void {
  const bodyH = s * 0.78;
  const top = y - bodyH;
  ctx.save();
  // ground shadow
  oval(ctx, x, y + s * 0.04, s * 1.15, s * 0.16, "rgba(0,0,0,0.3)");

  // light pouring out of the open lid
  const open = Math.max(0, Math.min(1, lid));
  if (open > 0.05) {
    const beam = ctx.createLinearGradient(x, top, x, top - s * 2.2);
    beam.addColorStop(0, `rgba(255,225,120,${0.55 * open * (0.6 + glowAmt * 0.4)})`);
    beam.addColorStop(1, "rgba(255,225,120,0)");
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(x - s * 0.85, top);
    ctx.lineTo(x - s * 1.4, top - s * 2.2);
    ctx.lineTo(x + s * 1.4, top - s * 2.2);
    ctx.lineTo(x + s * 0.85, top);
    ctx.closePath();
    ctx.fill();
    // the inside: dark wood and a heap of gold
    oval(ctx, x, top, s * 0.92, s * 0.22 * open + s * 0.04, "#3a1a0a");
    const gold = ctx.createRadialGradient(x, top, 0, x, top, s * 0.9);
    gold.addColorStop(0, "#fff3a0");
    gold.addColorStop(0.6, "#ffc21a");
    gold.addColorStop(1, "#b8780a");
    oval(ctx, x, top + s * 0.02, s * 0.8 * (0.5 + glowAmt * 0.5), s * 0.16 * open + s * 0.03, gold);
  }

  // body
  const wood = ctx.createLinearGradient(x, top, x, y);
  wood.addColorStop(0, "#b8642a");
  wood.addColorStop(1, "#6a3212");
  roundRect(ctx, x - s, top, s * 2, bodyH, s * 0.12);
  ctx.fillStyle = wood;
  ctx.fill();
  ctx.strokeStyle = "rgba(60,20,5,0.7)";
  ctx.lineWidth = Math.max(2, s * 0.04);
  ctx.stroke();
  ctx.strokeStyle = "rgba(60,20,5,0.35)";
  ctx.lineWidth = Math.max(1, s * 0.02);
  for (let i = 1; i < 3; i++) {
    ctx.beginPath();
    ctx.moveTo(x - s * 0.95, top + (bodyH * i) / 3);
    ctx.lineTo(x + s * 0.95, top + (bodyH * i) / 3);
    ctx.stroke();
  }
  // gold bands
  const band = ctx.createLinearGradient(x, top, x, y);
  band.addColorStop(0, "#ffe27a");
  band.addColorStop(1, "#c98a10");
  ctx.fillStyle = band;
  for (const bx of [-0.72, 0.58]) ctx.fillRect(x + bx * s, top, s * 0.14, bodyH);
  // lock plate
  roundRect(ctx, x - s * 0.18, top + s * 0.02, s * 0.36, s * 0.38, s * 0.06);
  ctx.fill();
  circle(ctx, x, top + s * 0.18, s * 0.06, "#4a2a0a");
  ctx.fillStyle = "#4a2a0a";
  ctx.fillRect(x - s * 0.025, top + s * 0.18, s * 0.05, s * 0.12);

  // lid: hinged at the back, so opening lifts it and shows its underside
  const lift = open * s * 0.75;
  const lidH = s * 0.55 * (1 - open * 0.55);
  const ly = top - lift;
  ctx.save();
  ctx.translate(x, ly);
  ctx.rotate(-open * 0.12);
  const lidG = ctx.createLinearGradient(0, -lidH, 0, 0);
  lidG.addColorStop(0, open > 0.5 ? "#6a3212" : "#d07a38");
  lidG.addColorStop(1, open > 0.5 ? "#3a1a08" : "#8a4218");
  ctx.fillStyle = lidG;
  ctx.beginPath();
  ctx.moveTo(-s * 1.02, 0);
  ctx.bezierCurveTo(-s * 1.02, -lidH * 1.3, s * 1.02, -lidH * 1.3, s * 1.02, 0);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "rgba(60,20,5,0.7)";
  ctx.lineWidth = Math.max(2, s * 0.04);
  ctx.stroke();
  ctx.fillStyle = band;
  for (const bx of [-0.72, 0.58]) {
    ctx.beginPath();
    ctx.moveTo(bx * s, 0);
    ctx.lineTo(bx * s, -lidH * 0.92);
    ctx.lineTo((bx + 0.14) * s, -lidH * 0.92);
    ctx.lineTo((bx + 0.14) * s, 0);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // twinkles over the gold
  if (glowAmt > 0) {
    for (let i = 0; i < 3; i++) {
      const a = t * 1.7 + i * 2.1;
      const px = x + Math.sin(a * 1.3 + i) * s * 0.7;
      const py = top - s * 0.25 - Math.abs(Math.sin(a)) * s * 0.4;
      const k = (0.5 + 0.5 * Math.sin(a * 3)) * glowAmt;
      ctx.fillStyle = `rgba(255,245,190,${k})`;
      ctx.beginPath();
      ctx.moveTo(px, py - s * 0.12);
      ctx.lineTo(px + s * 0.03, py - s * 0.03);
      ctx.lineTo(px + s * 0.12, py);
      ctx.lineTo(px + s * 0.03, py + s * 0.03);
      ctx.lineTo(px, py + s * 0.12);
      ctx.lineTo(px - s * 0.03, py + s * 0.03);
      ctx.lineTo(px - s * 0.12, py);
      ctx.lineTo(px - s * 0.03, py - s * 0.03);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.restore();
}

/** Where a card flies to: the mouth of the chest, a little above its rim. */
export function chestMouth(x: number, y: number, s: number): { x: number; y: number } {
  return { x, y: y - s * 0.78 - s * 0.1 };
}

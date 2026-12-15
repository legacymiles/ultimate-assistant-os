// ---------------------------------------------------------------------------
// Poster: Balloon Pop.
//
// The game's own dusk sky (indigo to plum to a coral horizon) with one huge
// glossy balloon right up against the glass, tipped as if it is rising past the
// camera. Behind it a gold star balloon and a crowd of smaller balloons at three
// depths, so the sky reads as "full of things to pop". Confetti and twinkles
// say party; warm rays from the horizon give the picture a light source.
//
// Everything is placed from w and h (the hero sits in the upper two thirds and
// shifts right on a wide card), and every "random" position comes from a fixed
// hash so t = 0 always paints the same, finished picture. t only bobs, sways
// and drifts — nothing appears or disappears.
// ---------------------------------------------------------------------------

import type { PosterPainter } from "./types";

const TAU = Math.PI * 2;
/** Deterministic noise in [0, 1): the same picture every time. */
const rnd = (i: number): number => {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
const hsl = (h: number, s: number, l: number, a = 1) => `hsl(${h} ${s}% ${l}% / ${a})`;

const HUES = [350, 12, 38, 52, 140, 175, 200, 228, 270, 305];

function glow(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, colour: string, alpha: number) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, colour.replace("ALPHA", String(alpha)));
  g.addColorStop(1, colour.replace("ALPHA", "0"));
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

function sparkle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, colour: string) {
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.quadraticCurveTo(x, y, x, y + r);
  ctx.quadraticCurveTo(x, y, x - r, y);
  ctx.quadraticCurveTo(x, y, x, y - r);
  ctx.fill();
}

function star5(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.45 : r;
    if (i === 0) ctx.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    else ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath();
}

function balloon(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  hue: number,
  tilt: number,
  kind: "plain" | "gold",
  alpha = 1,
) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.rotate(tilt);
  const rx = r * 0.86;
  const ry = r;
  // String first, so the knot sits over it.
  ctx.strokeStyle = "rgba(255,236,248,0.6)";
  ctx.lineWidth = Math.max(1, r * 0.028);
  ctx.beginPath();
  ctx.moveTo(0, ry * 1.06);
  ctx.bezierCurveTo(r * 0.3, ry * 1.5, -r * 0.3, ry * 1.95, r * 0.08, ry * 2.6);
  ctx.stroke();

  let fill: CanvasGradient;
  let knot: string;
  if (kind === "gold") {
    fill = ctx.createRadialGradient(-rx * 0.35, -ry * 0.45, r * 0.05, 0, 0, ry * 1.1);
    fill.addColorStop(0, "#fff6c8");
    fill.addColorStop(0.35, "#ffd34d");
    fill.addColorStop(0.8, "#e09a12");
    fill.addColorStop(1, "#a8650a");
    knot = "#a8650a";
  } else {
    fill = ctx.createRadialGradient(-rx * 0.35, -ry * 0.45, r * 0.05, 0, 0, ry * 1.1);
    fill.addColorStop(0, hsl(hue, 100, 84));
    fill.addColorStop(0.45, hsl(hue, 92, 60));
    fill.addColorStop(1, hsl(hue, 85, 30));
    knot = hsl(hue, 80, 34);
  }
  // The body is a little fuller at the top than the bottom, like real rubber.
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(0, -ry);
  ctx.bezierCurveTo(rx * 1.3, -ry, rx * 1.15, ry * 0.75, 0, ry * 1.02);
  ctx.bezierCurveTo(-rx * 1.15, ry * 0.75, -rx * 1.3, -ry, 0, -ry);
  ctx.fill();

  ctx.fillStyle = knot;
  ctx.beginPath();
  ctx.moveTo(-r * 0.1, ry * 1.12);
  ctx.lineTo(r * 0.1, ry * 1.12);
  ctx.lineTo(0, ry * 0.98);
  ctx.closePath();
  ctx.fill();

  if (kind === "gold") {
    ctx.fillStyle = "rgba(255,250,220,0.85)";
    star5(ctx, 0, -ry * 0.05, r * 0.42);
    ctx.fill();
  }

  // Rim light on the shadow side, from the coral horizon.
  ctx.strokeStyle = "rgba(255,190,160,0.35)";
  ctx.lineWidth = r * 0.06;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.9, 0.1, 1.3);
  ctx.stroke();

  // Specular: a sharp window and a soft streak.
  ctx.fillStyle = "rgba(255,255,255,0.85)";
  ctx.beginPath();
  ctx.ellipse(-rx * 0.42, -ry * 0.5, r * 0.15, r * 0.26, -0.55, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.35)";
  ctx.beginPath();
  ctx.ellipse(-rx * 0.66, -ry * 0.02, r * 0.06, r * 0.18, -0.25, 0, TAU);
  ctx.fill();
  ctx.restore();
}

export const paint: PosterPainter = (ctx, w, h, t) => {
  const land = w > h * 1.15;
  const cx = land ? w * 0.6 : w * 0.5;
  const cy = h * (land ? 0.4 : 0.36);
  const R = Math.min(land ? w * 0.3 : w * 0.4, h * 0.29);
  const big = Math.max(w, h);

  // --- sky -----------------------------------------------------------------
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, "#1d1450");
  sky.addColorStop(0.45, "#4a1f6e");
  sky.addColorStop(0.78, "#b23f7a");
  sky.addColorStop(1, "#ff8a6b");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Stars in the high, dark part of the sky.
  for (let i = 0; i < 34; i++) {
    const x = rnd(i * 3.1) * w;
    const y = rnd(i * 5.7) * h * 0.5;
    const a = 0.35 + 0.45 * (0.5 + 0.5 * Math.sin(t * 2 + i * 1.7));
    ctx.fillStyle = `rgba(255,240,255,${a})`;
    ctx.fillRect(x, y, 1.6, 1.6);
  }

  glow(ctx, w * 0.5, h * 0.95, big * 0.7, "rgba(255,180,120,ALPHA)", 0.55);

  // Light rays fanning up from the horizon behind the hero.
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const rayLen = big * 1.1;
  const rg = ctx.createRadialGradient(cx, h * 0.9, 0, cx, h * 0.9, rayLen);
  rg.addColorStop(0, "rgba(255,200,170,0.26)");
  rg.addColorStop(1, "rgba(255,200,170,0)");
  ctx.fillStyle = rg;
  for (let i = 0; i < 7; i++) {
    const a = -Math.PI / 2 + (i / 6 - 0.5) * 1.9 + Math.sin(t * 0.4 + i) * 0.02;
    const half = 0.05 + rnd(i + 40) * 0.05;
    ctx.beginPath();
    ctx.moveTo(cx, h * 0.9);
    ctx.arc(cx, h * 0.9, rayLen, a - half, a + half);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Soft clouds drifting across, two depths.
  for (let i = 0; i < 5; i++) {
    const s = R * (0.5 + rnd(i + 7) * 0.6);
    const x = ((rnd(i + 11) * (w + s * 4) + t * (6 + i * 3)) % (w + s * 4)) - s * 2;
    const y = h * (0.12 + rnd(i + 13) * 0.55);
    ctx.fillStyle = `rgba(255,210,235,${i % 2 ? 0.14 : 0.08})`;
    ctx.beginPath();
    ctx.ellipse(x, y, s, s * 0.32, 0, 0, TAU);
    ctx.ellipse(x - s * 0.4, y - s * 0.18, s * 0.45, s * 0.32, 0, 0, TAU);
    ctx.ellipse(x + s * 0.35, y - s * 0.22, s * 0.5, s * 0.38, 0, 0, TAU);
    ctx.fill();
  }

  // --- the crowd of balloons, far to near ------------------------------------
  const far = land ? 11 : 9;
  for (let i = 0; i < far; i++) {
    const depth = i % 3; // 0 far, 2 nearer
    const r = R * (0.14 + depth * 0.08 + rnd(i + 21) * 0.05);
    const rise = (t * (18 + depth * 14)) % (h + r * 6);
    const x = rnd(i * 2.3 + 1) * w;
    let y = h * (0.1 + rnd(i * 1.9 + 3) * 0.75) - rise;
    if (y < -r * 3) y += h + r * 6;
    const hue = HUES[(i * 3) % HUES.length];
    balloon(ctx, x, y, r, hue, Math.sin(t * 1.2 + i) * 0.12, "plain", 0.55 + depth * 0.18);
  }

  // Gold star balloon, behind and to the side of the hero.
  balloon(
    ctx,
    cx + R * (land ? 1.15 : 0.82),
    cy - R * 0.55 + Math.sin(t * 1.4 + 1) * R * 0.04,
    R * 0.42,
    0,
    0.22 + Math.sin(t * 0.9) * 0.05,
    "gold",
  );
  // A blue friend tucked under the hero's shoulder.
  balloon(ctx, cx - R * (land ? 1.0 : 0.78), cy + R * 0.42 + Math.sin(t * 1.1 + 2) * R * 0.04, R * 0.46, 200, -0.25, "plain");

  // --- the hero ------------------------------------------------------------
  glow(ctx, cx, cy, R * 1.5, "rgba(255,120,170,ALPHA)", 0.35);
  balloon(ctx, cx + R * 0.05, cy + Math.sin(t * 1.3) * R * 0.04, R * 0.82, 348, -0.2 + Math.sin(t * 0.8) * 0.04, "plain");

  // --- confetti and twinkles ---------------------------------------------
  for (let i = 0; i < 26; i++) {
    const x = rnd(i * 4.4 + 9) * w + Math.sin(t * 1.5 + i) * 6;
    const y = ((rnd(i * 6.1 + 2) * h * 0.7 + t * (20 + (i % 4) * 8)) % (h * 0.72)) + h * 0.02;
    const rot = rnd(i + 70) * TAU + t * (1 + (i % 3));
    const s = R * (0.05 + rnd(i + 90) * 0.04);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.fillStyle = hsl(HUES[i % HUES.length], 95, 66);
    ctx.fillRect(-s, -s * 0.4, s * 2, s * 0.8);
    ctx.restore();
  }
  for (let i = 0; i < 8; i++) {
    const x = rnd(i * 7.3 + 4) * w;
    const y = rnd(i * 3.9 + 8) * h * 0.62;
    const s = R * (0.05 + rnd(i + 30) * 0.06) * (0.7 + 0.3 * Math.sin(t * 3 + i));
    sparkle(ctx, x, y, s, "rgba(255,248,230,0.9)");
  }

  // --- the calm bottom for the title, and a soft vignette ------------------
  const shade = ctx.createLinearGradient(0, h * 0.56, 0, h);
  shade.addColorStop(0, "rgba(40,10,50,0)");
  shade.addColorStop(0.45, "rgba(40,10,50,0.55)");
  shade.addColorStop(1, "rgba(24,6,34,0.9)");
  ctx.fillStyle = shade;
  ctx.fillRect(0, h * 0.56, w, h * 0.44);
  const v = ctx.createRadialGradient(cx, cy, Math.min(w, h) * 0.35, cx, cy, big * 0.85);
  v.addColorStop(0, "rgba(10,0,30,0)");
  v.addColorStop(1, "rgba(10,0,30,0.45)");
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, w, h);
};

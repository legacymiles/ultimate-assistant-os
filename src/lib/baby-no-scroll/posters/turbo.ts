// ---------------------------------------------------------------------------
// Turbo Track — the arcade poster, and the car painter the game shares with it.
//
// The car lives here (not in the game component) so the poster and the race
// draw exactly the same eight cars: one painter, seen from behind, with the
// driver's head peeking over the rear deck. The deck is painted AFTER the head
// so it hides the chin — the child sits IN the car rather than on top of it.
//
// The poster is the moment a child wants to be in: their car huge and leaning
// into a bend, a sunset road curling away to the mountains, stars and coins
// floating down the lane, light rays behind. The bottom third is the road
// running under a dark wash, calm enough for the title to sit on.
// ---------------------------------------------------------------------------

import type { PosterPainter } from "./types";
import type { CarId } from "../cosmetics";
import { TAU, clamp, glow, hsl, star } from "../fx";
import { drawCharacter } from "../character";
import { DEFAULT_LOOK } from "../kid";

export interface CarPaint {
  kind: CarId;
  /** Centre of the car, at the ground. */
  x: number;
  y: number;
  /** Body width in px. */
  width: number;
  t: number;
  /** Override the catalogue colour (the rival car). */
  hue?: number;
  /** Radians, a lean into the steering. */
  tilt?: number;
  /** Radians of a whole spin (a bump). */
  spin?: number;
  /** 0..1 squash on a landing or bump. */
  squash?: number;
  /** Boost flame / glow 0..1. */
  boost?: number;
  /** Paints the driver's head centred at (hx, hy) with radius r (px). */
  head?: (ctx: CanvasRenderingContext2D, hx: number, hy: number, r: number) => void;
}

const HUES: Record<CarId, number> = {
  "red-racer": 2,
  "bubble-car": 195,
  "fire-truck": 8,
  taxi: 48,
  police: 220,
  "ice-cream": 320,
  monster: 110,
  rocket: 270,
};

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2));
}

/** A rear wheel, seen from behind: a fat rounded tyre with a hub glint. */
function tyre(ctx: CanvasRenderingContext2D, cx: number, top: number, w: number, h: number, t: number, tread: boolean) {
  const g = ctx.createLinearGradient(cx - w / 2, 0, cx + w / 2, 0);
  g.addColorStop(0, "#15151c");
  g.addColorStop(0.5, "#3a3a46");
  g.addColorStop(1, "#15151c");
  ctx.fillStyle = g;
  rr(ctx, cx - w / 2, top, w, h, w * 0.32);
  ctx.fill();
  if (tread) {
    ctx.strokeStyle = "rgba(255,255,255,0.12)";
    ctx.lineWidth = h * 0.04;
    const off = ((t * 6) % 1) * (h / 5);
    for (let i = 0; i < 6; i++) {
      const y = top + off + (i * h) / 5;
      if (y > top + h - 1) continue;
      ctx.beginPath();
      ctx.moveTo(cx - w * 0.42, y);
      ctx.lineTo(cx + w * 0.42, y);
      ctx.stroke();
    }
  }
}

/** Glossy body fill for a colour: light on top, deep underneath. */
function bodyFill(ctx: CanvasRenderingContext2D, top: number, bottom: number, hue: number, sat = 88, light = 55) {
  const g = ctx.createLinearGradient(0, top, 0, bottom);
  g.addColorStop(0, hsl(hue, sat, Math.min(92, light + 24)));
  g.addColorStop(0.45, hsl(hue, sat, light));
  g.addColorStop(1, hsl(hue, sat, Math.max(14, light - 26)));
  return g;
}

/**
 * The car, from behind. Units below are fractions of the body width; y up is
 * negative, the ground is 0.
 */
export function drawRearCar(ctx: CanvasRenderingContext2D, o: CarPaint): void {
  const W = o.width;
  const hue = o.hue ?? HUES[o.kind];
  const t = o.t;
  const k = o.kind;
  const monster = k === "monster";
  const tall = k === "fire-truck" || k === "ice-cream";
  const lift = monster ? 0.2 : 0;
  const squash = o.squash ?? 0;

  ctx.save();
  ctx.translate(o.x, o.y);

  // Shadow on the road (does not spin with the car).
  ctx.fillStyle = "rgba(0,0,0,0.28)";
  ctx.beginPath();
  ctx.ellipse(0, 0, W * 0.62, W * 0.085, 0, 0, TAU);
  ctx.fill();

  ctx.translate(0, -W * 0.35);
  ctx.rotate((o.tilt ?? 0) + (o.spin ?? 0));
  ctx.scale(1 + squash * 0.12, 1 - squash * 0.12);
  ctx.translate(0, W * 0.35);
  ctx.scale(W, W);
  ctx.lineJoin = "round";

  // --- wheels ---
  const tw = monster ? 0.3 : 0.2;
  const th = monster ? 0.46 : 0.27;
  const tx = monster ? 0.44 : 0.37;
  tyre(ctx, -tx, -th, tw, th, t, monster);
  tyre(ctx, tx, -th, tw, th, t, monster);
  if (monster) {
    // Springs between the axle and the raised body.
    ctx.strokeStyle = "#c9ced8";
    ctx.lineWidth = 0.025;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      for (let i = 0; i <= 6; i++) {
        const y = -0.24 - i * 0.03;
        ctx.lineTo(s * 0.22 + (i % 2 ? 0.035 : -0.035), y);
      }
      ctx.stroke();
    }
  }

  const bodyTop = -0.6 - lift - (tall ? 0.08 : 0);
  const bodyBot = -0.1 - lift;
  const deckY = bodyTop;

  // --- what sits behind the head: seat back / cabin pillars ---
  ctx.fillStyle = hsl(hue, 40, 22);
  rr(ctx, -0.3, deckY - 0.16, 0.6, 0.2, 0.08);
  ctx.fill();

  // --- the driver ---
  const headR = 0.21;
  const hy = deckY - 0.13;
  if (o.head) {
    ctx.save();
    // Back to pixels so the head painter works in screen units.
    ctx.scale(1 / W, 1 / W);
    o.head(ctx, 0, hy * W, headR * W);
    ctx.restore();
  }

  // --- the bubble car's glass dome over the head ---
  if (k === "bubble-car") {
    const g = ctx.createRadialGradient(-0.08, hy - 0.12, 0.02, 0, hy, 0.34);
    g.addColorStop(0, "rgba(255,255,255,0.35)");
    g.addColorStop(0.7, "rgba(190,240,255,0.14)");
    g.addColorStop(1, "rgba(190,240,255,0.32)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(0, deckY + 0.02, 0.33, 0.36, 0, Math.PI, TAU);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.55)";
    ctx.lineWidth = 0.018;
    ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,0.7)";
    ctx.beginPath();
    ctx.ellipse(-0.17, hy - 0.12, 0.035, 0.09, 0.5, 0, TAU);
    ctx.fill();
  }

  // --- body ---
  ctx.fillStyle = bodyFill(ctx, deckY, bodyBot, hue, k === "police" ? 75 : 88, k === "taxi" ? 58 : k === "ice-cream" ? 72 : 52);
  ctx.beginPath();
  if (k === "bubble-car") {
    ctx.ellipse(0, (deckY + bodyBot) / 2 + 0.03, 0.52, (bodyBot - deckY) / 2 + 0.06, 0, 0, TAU);
  } else {
    const top = deckY;
    ctx.moveTo(-0.4, top);
    ctx.lineTo(0.4, top);
    ctx.quadraticCurveTo(0.5, top, 0.52, top + 0.1);
    ctx.lineTo(0.54, bodyBot - 0.04);
    ctx.quadraticCurveTo(0.54, bodyBot, 0.48, bodyBot);
    ctx.lineTo(-0.48, bodyBot);
    ctx.quadraticCurveTo(-0.54, bodyBot, -0.54, bodyBot - 0.04);
    ctx.lineTo(-0.52, top + 0.1);
    ctx.quadraticCurveTo(-0.5, top, -0.4, top);
    ctx.closePath();
  }
  ctx.fill();

  // Police: white lower half.
  if (k === "police") {
    ctx.save();
    ctx.clip();
    ctx.fillStyle = "#f4f7fb";
    ctx.fillRect(-0.6, (deckY + bodyBot) / 2, 1.2, 0.6);
    ctx.restore();
  }
  // Taxi: checker band.
  if (k === "taxi") {
    const y = (deckY + bodyBot) / 2 - 0.02;
    for (let i = 0; i < 10; i++) {
      for (let j = 0; j < 2; j++) {
        ctx.fillStyle = (i + j) % 2 ? "#1d1d24" : "#fafafa";
        ctx.fillRect(-0.5 + i * 0.1, y + j * 0.045, 0.1, 0.045);
      }
    }
  }
  // Ice cream van: a drippy cream trim.
  if (k === "ice-cream") {
    ctx.fillStyle = "#fff7ef";
    ctx.beginPath();
    ctx.moveTo(-0.52, deckY + 0.02);
    ctx.lineTo(0.52, deckY + 0.02);
    for (let i = 0; i <= 8; i++) {
      const x = 0.52 - i * 0.13;
      ctx.quadraticCurveTo(x + 0.065, deckY + 0.16 + (i % 2) * 0.05, x - 0.0, deckY + 0.1);
    }
    ctx.closePath();
    ctx.fill();
  }
  // Racer: a white stripe.
  if (k === "red-racer") {
    ctx.fillStyle = "rgba(255,255,255,0.92)";
    ctx.fillRect(-0.06, deckY + 0.01, 0.12, bodyBot - deckY - 0.02);
  }
  // Rocket: fins.
  if (k === "rocket") {
    ctx.fillStyle = hsl(hue + 30, 90, 62);
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(s * 0.5, deckY + 0.08);
      ctx.lineTo(s * 0.68, deckY - 0.18);
      ctx.lineTo(s * 0.62, bodyBot - 0.06);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Gloss along the deck.
  ctx.fillStyle = "rgba(255,255,255,0.35)";
  rr(ctx, -0.44, deckY + 0.025, 0.88, 0.04, 0.02);
  ctx.fill();

  // Tail lights.
  for (const s of [-1, 1]) {
    ctx.fillStyle = "#ff2a3d";
    rr(ctx, s * 0.36 - 0.075, deckY + 0.1, 0.15, 0.07, 0.03);
    ctx.fill();
    glow(ctx, s * 0.36, deckY + 0.135, 0.14, "rgba(255,60,80,0.55)", 0.8);
  }
  // Number plate with a star on it (no letters).
  ctx.fillStyle = "#fff6d8";
  rr(ctx, -0.12, bodyBot - 0.15, 0.24, 0.09, 0.02);
  ctx.fill();
  ctx.fillStyle = "#ffb400";
  star(ctx, 0, bodyBot - 0.105, 0.035, 0.016, 5);
  ctx.fill();
  // Bumper.
  ctx.fillStyle = "rgba(20,20,28,0.55)";
  rr(ctx, -0.5, bodyBot - 0.035, 1, 0.05, 0.025);
  ctx.fill();

  // --- extras on top ---
  if (k === "red-racer") {
    // Rear wing at deck height, so it never hides the driver's face.
    ctx.fillStyle = "#1b1b22";
    ctx.fillRect(-0.3, deckY - 0.01, 0.03, 0.06);
    ctx.fillRect(0.27, deckY - 0.01, 0.03, 0.06);
    ctx.fillStyle = bodyFill(ctx, deckY - 0.04, deckY + 0.02, hue);
    rr(ctx, -0.58, deckY - 0.04, 1.16, 0.06, 0.03);
    ctx.fill();
    ctx.fillStyle = "#1b1b22";
    rr(ctx, -0.6, deckY - 0.09, 0.06, 0.14, 0.02);
    ctx.fill();
    rr(ctx, 0.54, deckY - 0.09, 0.06, 0.14, 0.02);
    ctx.fill();
    // Exhausts.
    for (const s of [-1, 1]) {
      ctx.fillStyle = "#9aa0aa";
      ctx.beginPath();
      ctx.ellipse(s * 0.2, bodyBot - 0.02, 0.045, 0.03, 0, 0, TAU);
      ctx.fill();
    }
  }
  if (k === "fire-truck") {
    // Ladder lying on the roof, poking up on the right.
    ctx.strokeStyle = "#d9dee6";
    ctx.lineWidth = 0.025;
    ctx.beginPath();
    ctx.moveTo(0.3, deckY);
    ctx.lineTo(0.42, deckY - 0.42);
    ctx.moveTo(0.44, deckY);
    ctx.lineTo(0.54, deckY - 0.4);
    ctx.stroke();
    for (let i = 1; i < 5; i++) {
      const f = i / 5;
      ctx.beginPath();
      ctx.moveTo(0.3 + 0.12 * f, deckY - 0.42 * f);
      ctx.lineTo(0.44 + 0.1 * f, deckY - 0.4 * f);
      ctx.stroke();
    }
    const on = Math.sin(t * 9) > 0;
    ctx.fillStyle = on ? "#ff3030" : "#992020";
    rr(ctx, -0.42, deckY - 0.1, 0.12, 0.08, 0.03);
    ctx.fill();
    if (on) glow(ctx, -0.36, deckY - 0.06, 0.2, "rgba(255,60,60,0.7)");
  }
  if (k === "police") {
    const a = Math.sin(t * 10) > 0;
    ctx.fillStyle = a ? "#ff2a3d" : "#6b1a22";
    rr(ctx, -0.42, deckY - 0.1, 0.13, 0.08, 0.03);
    ctx.fill();
    ctx.fillStyle = !a ? "#2f7bff" : "#1a2f6b";
    rr(ctx, 0.29, deckY - 0.1, 0.13, 0.08, 0.03);
    ctx.fill();
    glow(ctx, a ? -0.36 : 0.36, deckY - 0.06, 0.24, a ? "rgba(255,50,70,0.7)" : "rgba(60,120,255,0.7)");
  }
  if (k === "taxi") {
    ctx.fillStyle = "#ffe14d";
    rr(ctx, 0.27, deckY - 0.12, 0.17, 0.1, 0.03);
    ctx.fill();
    glow(ctx, 0.355, deckY - 0.07, 0.15, "rgba(255,230,120,0.6)");
  }
  if (k === "ice-cream") {
    // The giant cone on the roof.
    const cx = 0.38;
    const by = deckY;
    ctx.fillStyle = "#e7a65a";
    ctx.beginPath();
    ctx.moveTo(cx - 0.08, by - 0.18);
    ctx.lineTo(cx + 0.08, by - 0.18);
    ctx.lineTo(cx, by);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(150,90,30,0.6)";
    ctx.lineWidth = 0.01;
    ctx.beginPath();
    ctx.moveTo(cx - 0.05, by - 0.14);
    ctx.lineTo(cx + 0.03, by - 0.05);
    ctx.moveTo(cx + 0.05, by - 0.14);
    ctx.lineTo(cx - 0.03, by - 0.05);
    ctx.stroke();
    const scoops: [number, number][] = [[330, 0], [55, 1], [150, 2]];
    for (const [h, i] of scoops) {
      ctx.fillStyle = hsl(h, 80, 78);
      ctx.beginPath();
      ctx.arc(cx + (i === 1 ? 0.03 : 0), by - 0.22 - i * 0.08, 0.085, 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = "#ff3b5c";
    ctx.beginPath();
    ctx.arc(cx, by - 0.44, 0.03, 0, TAU);
    ctx.fill();
  }
  if (k === "monster") {
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(s * 0.3, deckY - 0.03, 0.05, 0, TAU);
      ctx.fill();
    }
  }
  // Rocket flame and boost flames for everyone.
  const flame = Math.max(k === "rocket" ? 0.55 : 0, o.boost ?? 0);
  if (flame > 0) {
    const fl = 0.1 + flame * 0.12 + Math.sin(t * 40) * 0.02;
    const places = k === "rocket" ? [0] : [-0.2, 0.2];
    ctx.globalCompositeOperation = "lighter";
    for (const px of places) {
      const g = ctx.createRadialGradient(px, bodyBot, 0, px, bodyBot, fl);
      g.addColorStop(0, "rgba(255,255,230,0.95)");
      g.addColorStop(0.35, "rgba(255,190,60,0.8)");
      g.addColorStop(1, "rgba(255,60,20,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(px, bodyBot + fl * 0.35, fl * 0.5, fl * 0.8, 0, 0, TAU);
      ctx.fill();
    }
    ctx.globalCompositeOperation = "source-over";
  }
  ctx.restore();
}

// --- poster ------------------------------------------------------------------------

export const paint: PosterPainter = (ctx, w, h, t) => {
  const hz = h * 0.44;

  // Sky: dusk purple into a hot horizon.
  const sky = ctx.createLinearGradient(0, 0, 0, hz);
  sky.addColorStop(0, "#2a1c6e");
  sky.addColorStop(0.55, "#8a3b9c");
  sky.addColorStop(1, "#ff9a5a");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, hz + 2);

  // Sun and turning rays.
  const sx = w * 0.62;
  const sy = hz - h * 0.04;
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(t * 0.15);
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < 12; i++) {
    ctx.rotate(TAU / 12);
    ctx.fillStyle = "rgba(255,210,140,0.09)";
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-w * 0.06, -Math.max(w, h));
    ctx.lineTo(w * 0.06, -Math.max(w, h));
    ctx.closePath();
    ctx.fill();
  }
  ctx.globalCompositeOperation = "source-over";
  ctx.restore();
  glow(ctx, sx, sy, h * 0.3, "rgba(255,200,120,0.75)");
  ctx.fillStyle = "#ffe3a0";
  ctx.beginPath();
  ctx.arc(sx, sy, h * 0.085, 0, TAU);
  ctx.fill();

  // Mountains, two layers.
  const ridge = (base: number, amp: number, n: number, color: string, phase: number) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, hz + 2);
    for (let i = 0; i <= n; i++) {
      const x = (i / n) * w;
      const y = base - amp * (0.5 + 0.5 * Math.sin(i * 1.7 + phase)) * (i % 2 ? 0.6 : 1);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(w, hz + 2);
    ctx.closePath();
    ctx.fill();
  };
  ridge(hz, h * 0.13, 9, "#6a3a8f", 0.4);
  ridge(hz, h * 0.07, 14, "#47306e", 2.1);

  // Ground.
  const ground = ctx.createLinearGradient(0, hz, 0, h);
  ground.addColorStop(0, "#3f9a4a");
  ground.addColorStop(1, "#1d5a2c");
  ctx.fillStyle = ground;
  ctx.fillRect(0, hz, w, h - hz);

  // The road: a bend to the right, drawn as strips from the horizon down.
  const rows = 40;
  for (let i = rows; i >= 0; i--) {
    const f0 = i / rows;
    const f1 = (i + 1) / rows;
    const y0 = hz + (h - hz) * Math.pow(f0, 1.8);
    const y1 = hz + (h - hz) * Math.pow(f1, 1.8);
    // f1 runs to just past 1 on the nearest strip, and Math.pow of a negative
    // base with a fractional exponent is NaN — which silently dropped the
    // biggest strip of road, the one closest to the camera. Clamp first.
    const k = (f: number) => Math.min(1, Math.max(0, f));
    const bend = (f: number) => w * 0.5 + w * 0.32 * Math.pow(1 - k(f), 2.2) - w * 0.04 * k(f);
    const half = (f: number) => w * 0.04 + w * 0.62 * Math.pow(k(f), 1.2);
    const stripe = Math.floor(i * 1.3 + t * 8) % 2 === 0;
    ctx.fillStyle = stripe ? "#ff4a4a" : "#ffffff";
    ctx.beginPath();
    ctx.moveTo(bend(f0) - half(f0) * 1.12, y0);
    ctx.lineTo(bend(f0) + half(f0) * 1.12, y0);
    ctx.lineTo(bend(f1) + half(f1) * 1.12, y1);
    ctx.lineTo(bend(f1) - half(f1) * 1.12, y1);
    ctx.fill();
    ctx.fillStyle = stripe ? "#5d5f73" : "#55576a";
    ctx.beginPath();
    ctx.moveTo(bend(f0) - half(f0), y0);
    ctx.lineTo(bend(f0) + half(f0), y0);
    ctx.lineTo(bend(f1) + half(f1), y1);
    ctx.lineTo(bend(f1) - half(f1), y1);
    ctx.fill();
    if (stripe) {
      ctx.fillStyle = "rgba(255,255,255,0.85)";
      const lw = half(f0) * 0.05;
      ctx.fillRect(bend(f0) - lw / 2, y0, lw, Math.max(1, y1 - y0));
    }
  }

  // Trees on the bend.
  const tree = (x: number, y: number, s: number) => {
    ctx.fillStyle = "rgba(0,0,0,0.25)";
    ctx.beginPath();
    ctx.ellipse(x, y, s * 0.5, s * 0.12, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#6b4325";
    ctx.fillRect(x - s * 0.08, y - s * 0.7, s * 0.16, s * 0.7);
    const g = ctx.createRadialGradient(x - s * 0.2, y - s * 1.25, s * 0.1, x, y - s, s * 0.7);
    g.addColorStop(0, "#9be36a");
    g.addColorStop(1, "#2f8a3a");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y - s * 1.05, s * 0.55, 0, TAU);
    ctx.fill();
  };
  tree(w * 0.1, h * 0.62, h * 0.16);
  tree(w * 0.92, h * 0.56, h * 0.11);
  tree(w * 0.74, h * 0.49, h * 0.06);
  tree(w * 0.28, h * 0.5, h * 0.05);

  // Floating stars and coins down the road.
  const items: [number, number, number, boolean][] = [
    [0.66, 0.5, 0.02, true],
    [0.6, 0.53, 0.028, false],
    [0.54, 0.57, 0.036, true],
    [0.8, 0.46, 0.016, false],
  ];
  for (const [fx, fy, fr, isStar] of items) {
    const x = w * fx;
    const y = h * fy + Math.sin(t * 2 + fx * 9) * h * 0.008;
    const r = h * fr;
    glow(ctx, x, y, r * 3, isStar ? "rgba(255,230,120,0.7)" : "rgba(255,200,80,0.5)");
    if (isStar) {
      ctx.fillStyle = "#ffd84a";
      star(ctx, x, y, r * 1.3, r * 0.6, 5);
      ctx.fill();
    } else {
      ctx.fillStyle = "#ffbf2a";
      ctx.beginPath();
      ctx.ellipse(x, y, r * Math.abs(Math.cos(t * 3 + fx * 5)) + r * 0.15, r, 0, 0, TAU);
      ctx.fill();
    }
  }

  // Speed lines.
  ctx.strokeStyle = "rgba(255,255,255,0.35)";
  ctx.lineCap = "round";
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI + Math.PI * 0.05;
    const phase = (t * 1.5 + i * 0.37) % 1;
    const r0 = h * (0.25 + phase * 0.5);
    const cx = w * 0.62;
    const cy = hz;
    ctx.lineWidth = 2 + phase * 3;
    ctx.globalAlpha = 1 - phase;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    ctx.lineTo(cx + Math.cos(a) * (r0 + h * 0.08), cy + Math.sin(a) * (r0 + h * 0.08));
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // The calm, dark bottom band for the title.
  const shade = ctx.createLinearGradient(0, h * 0.6, 0, h);
  shade.addColorStop(0, "rgba(12,8,30,0)");
  shade.addColorStop(0.3, "rgba(12,8,30,0.6)");
  shade.addColorStop(1, "rgba(12,8,30,0.9)");
  ctx.fillStyle = shade;
  ctx.fillRect(0, h * 0.6, w, h * 0.4);

  // The hero car, big and leaning into the bend.
  const carW = clamp(Math.min(w * 0.46, h * 0.48), 60, 900);
  drawRearCar(ctx, {
    kind: "red-racer",
    x: w * 0.42,
    y: h * 0.66,
    width: carW,
    t,
    tilt: -0.07 + Math.sin(t * 1.3) * 0.02,
    boost: 0.35,
    head: (c, hx, hy, r) =>
      drawCharacter(c, { x: hx, y: hy, size: r / 0.25, t, look: { ...DEFAULT_LOOK, hat: "helmet" }, headOnly: true, expression: "laugh" }),
  });

  // Sparkles.
  for (let i = 0; i < 6; i++) {
    const x = w * (0.15 + ((i * 0.17 + t * 0.03) % 0.8));
    const y = h * (0.12 + ((i * 0.23) % 0.4));
    const s = h * 0.012 * (0.6 + 0.4 * Math.sin(t * 3 + i));
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    star(ctx, x, y, s * 2, s * 0.5, 4);
    ctx.fill();
  }
};

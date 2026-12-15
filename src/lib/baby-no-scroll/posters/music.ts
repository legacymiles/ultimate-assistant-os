// ---------------------------------------------------------------------------
// Poster: Musical Playroom.
//
// The playroom's purple velvet stage and warm wood, with one toy instrument as
// the star: a rainbow xylophone thrown at a steep three-quarter angle, a mallet
// caught mid-strike with a ring of light coming off the bar it hit, and music
// notes floating up out of it. A red drum and a gold bell wait behind, so the
// card says "a room of instruments", not "a xylophone".
//
// The notes are drawn shapes, not text. Positions come from a fixed hash so
// t = 0 is a finished picture; t only floats the notes and swings the mallet.
// ---------------------------------------------------------------------------

import type { PosterPainter } from "./types";

const TAU = Math.PI * 2;
const rnd = (i: number): number => {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
const hsl = (h: number, s: number, l: number, a = 1) => `hsl(${h} ${s}% ${l}% / ${a})`;

const BAR_HUES = [350, 22, 46, 135, 195, 230, 280];

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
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

/** An eighth note (or a pair of beamed ones): a glossy head, a stem and a flag. */
function musicNote(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, hue: number, pair: boolean, rot: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.fillStyle = hsl(hue, 95, 64);
  ctx.strokeStyle = hsl(hue, 95, 64);
  ctx.lineWidth = s * 0.14;
  ctx.lineCap = "round";
  const heads = pair ? [0, s * 1.1] : [0];
  ctx.beginPath();
  for (const hx of heads) ctx.ellipse(hx, 0, s * 0.42, s * 0.3, -0.4, 0, TAU);
  ctx.fill();
  ctx.beginPath();
  for (const hx of heads) {
    ctx.moveTo(hx + s * 0.36, -s * 0.05);
    ctx.lineTo(hx + s * 0.36, -s * 1.5);
  }
  if (pair) {
    ctx.moveTo(s * 0.36, -s * 1.5);
    ctx.lineTo(s * 1.46, -s * 1.5);
  } else {
    ctx.moveTo(s * 0.36, -s * 1.5);
    ctx.quadraticCurveTo(s * 1.0, -s * 1.1, s * 0.8, -s * 0.6);
  }
  ctx.stroke();
  ctx.fillStyle = "rgba(255,255,255,0.7)";
  ctx.beginPath();
  ctx.ellipse(-s * 0.12, -s * 0.1, s * 0.12, s * 0.07, -0.4, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function mallet(ctx: CanvasRenderingContext2D, x: number, y: number, len: number, ang: number, hue: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  const wood = ctx.createLinearGradient(0, -len * 0.03, 0, len * 0.03);
  wood.addColorStop(0, "hsl(34 70% 70%)");
  wood.addColorStop(1, "hsl(26 60% 40%)");
  ctx.fillStyle = wood;
  roundRect(ctx, 0, -len * 0.028, len, len * 0.056, len * 0.028);
  ctx.fill();
  const r = len * 0.15;
  const ball = ctx.createRadialGradient(-r * 0.35, -r * 0.35, r * 0.1, 0, 0, r);
  ball.addColorStop(0, hsl(hue, 100, 84));
  ball.addColorStop(0.5, hsl(hue, 92, 58));
  ball.addColorStop(1, hsl(hue, 85, 34));
  ctx.fillStyle = ball;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.75)";
  ctx.beginPath();
  ctx.ellipse(-r * 0.35, -r * 0.4, r * 0.28, r * 0.18, -0.6, 0, TAU);
  ctx.fill();
  ctx.restore();
}

export const paint: PosterPainter = (ctx, w, h, t) => {
  const land = w > h * 1.15;
  const cx = land ? w * 0.6 : w * 0.5;
  const cy = h * (land ? 0.42 : 0.38);
  const R = Math.min(land ? w * 0.3 : w * 0.4, h * 0.29);
  const big = Math.max(w, h);
  const floorY = h * 0.62;

  // --- room: purple velvet wall, wood floor ---------------------------------
  const wall = ctx.createLinearGradient(0, 0, 0, floorY);
  wall.addColorStop(0, "#1c0b3a");
  wall.addColorStop(0.55, "#3b1a72");
  wall.addColorStop(1, "#5a2a92");
  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, w, floorY);
  // Velvet curtain folds: soft vertical bands.
  for (let i = 0; i < 9; i++) {
    const x = (i / 8) * w;
    const g = ctx.createLinearGradient(x - w * 0.06, 0, x + w * 0.06, 0);
    g.addColorStop(0, "rgba(255,255,255,0)");
    g.addColorStop(0.5, "rgba(200,150,255,0.07)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - w * 0.06, 0, w * 0.12, floorY);
  }
  const floor = ctx.createLinearGradient(0, floorY, 0, h);
  floor.addColorStop(0, "hsl(28 62% 46%)");
  floor.addColorStop(0.4, "hsl(26 58% 34%)");
  floor.addColorStop(1, "hsl(22 60% 18%)");
  ctx.fillStyle = floor;
  ctx.fillRect(0, floorY, w, h - floorY);
  // Floor boards converge toward the stage centre.
  ctx.strokeStyle = "rgba(60,25,10,0.35)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let i = -6; i <= 6; i++) {
    ctx.moveTo(cx + i * w * 0.04, floorY);
    ctx.lineTo(cx + i * w * 0.22, h);
  }
  ctx.stroke();
  ctx.fillStyle = "rgba(255,210,150,0.35)";
  ctx.fillRect(0, floorY - 1, w, 2);

  // --- spotlight cone and bokeh --------------------------------------------
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const spot = ctx.createRadialGradient(cx, -h * 0.1, 0, cx, -h * 0.1, h * 1.05);
  spot.addColorStop(0, "rgba(255,225,170,0.4)");
  spot.addColorStop(1, "rgba(255,225,170,0)");
  ctx.fillStyle = spot;
  ctx.beginPath();
  ctx.moveTo(cx - R * 0.3, -h * 0.1);
  ctx.lineTo(cx + R * 0.3, -h * 0.1);
  ctx.lineTo(cx + R * 2.1, floorY + R * 0.3);
  ctx.lineTo(cx - R * 2.1, floorY + R * 0.3);
  ctx.closePath();
  ctx.fill();
  const pool = ctx.createRadialGradient(cx, floorY + R * 0.2, 0, cx, floorY + R * 0.2, R * 2);
  pool.addColorStop(0, "rgba(255,215,160,0.35)");
  pool.addColorStop(1, "rgba(255,215,160,0)");
  ctx.fillStyle = pool;
  ctx.beginPath();
  ctx.ellipse(cx, floorY + R * 0.2, R * 2, R * 0.45, 0, 0, TAU);
  ctx.fill();
  for (let i = 0; i < 16; i++) {
    const x = rnd(i * 2.7 + 1) * w;
    const y = rnd(i * 3.3 + 2) * floorY * 0.95;
    const r = R * (0.06 + rnd(i + 50) * 0.14);
    ctx.fillStyle = hsl(BAR_HUES[i % BAR_HUES.length], 90, 70, 0.08 + 0.06 * (0.5 + 0.5 * Math.sin(t * 1.5 + i)));
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
  }
  ctx.restore();

  // --- the drum (back left) and the bell (back right) -----------------------
  {
    const dx = cx - R * (land ? 1.45 : 1.05);
    const dr = R * 0.5;
    const top = floorY - dr * 1.25;
    ctx.fillStyle = "rgba(20,5,10,0.35)";
    ctx.beginPath();
    ctx.ellipse(dx, floorY + dr * 0.05, dr * 1.15, dr * 0.25, 0, 0, TAU);
    ctx.fill();
    const body = ctx.createLinearGradient(dx - dr, 0, dx + dr, 0);
    body.addColorStop(0, "hsl(350 80% 30%)");
    body.addColorStop(0.35, "hsl(350 92% 58%)");
    body.addColorStop(1, "hsl(350 85% 26%)");
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(dx - dr, top);
    ctx.lineTo(dx - dr, floorY - dr * 0.05);
    ctx.ellipse(dx, floorY - dr * 0.05, dr, dr * 0.3, 0, Math.PI, 0, true);
    ctx.lineTo(dx + dr, top);
    ctx.closePath();
    ctx.fill();
    // Gold cord zigzag.
    ctx.strokeStyle = "hsl(46 95% 68%)";
    ctx.lineWidth = dr * 0.06;
    ctx.beginPath();
    for (let i = 0; i <= 8; i++) {
      const x = dx - dr + (i / 8) * dr * 2;
      const y = i % 2 ? floorY - dr * 0.2 : top + dr * 0.2;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.fillStyle = "#fff3e2";
    ctx.beginPath();
    ctx.ellipse(dx, top, dr, dr * 0.3, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = "hsl(46 90% 55%)";
    ctx.lineWidth = dr * 0.07;
    ctx.stroke();
  }
  {
    const bx = cx + R * (land ? 1.5 : 1.08);
    const br = R * 0.42;
    const by = floorY - br * 1.6 + Math.sin(t * 2.2) * br * 0.04;
    const bell = ctx.createRadialGradient(bx - br * 0.4, by - br * 0.3, br * 0.1, bx, by, br * 1.3);
    bell.addColorStop(0, "hsl(50 100% 86%)");
    bell.addColorStop(0.45, "hsl(44 95% 58%)");
    bell.addColorStop(1, "hsl(34 85% 32%)");
    ctx.fillStyle = bell;
    ctx.beginPath();
    ctx.moveTo(bx - br, by + br * 0.8);
    ctx.quadraticCurveTo(bx - br * 0.85, by - br * 1.0, bx, by - br * 1.05);
    ctx.quadraticCurveTo(bx + br * 0.85, by - br * 1.0, bx + br, by + br * 0.8);
    ctx.quadraticCurveTo(bx, by + br * 1.05, bx - br, by + br * 0.8);
    ctx.fill();
    ctx.fillStyle = "hsl(34 80% 30%)";
    ctx.beginPath();
    ctx.arc(bx, by + br * 0.98, br * 0.2, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.6)";
    ctx.beginPath();
    ctx.ellipse(bx - br * 0.45, by - br * 0.3, br * 0.12, br * 0.4, 0.3, 0, TAU);
    ctx.fill();
  }

  // --- the xylophone ------------------------------------------------------
  const swing = Math.sin(t * 3.2);
  ctx.save();
  ctx.translate(cx, cy + R * 0.2);
  ctx.rotate(-0.2);
  const span = R * 2.05;
  const bw = span / BAR_HUES.length;
  // Shadow on the floor under it.
  ctx.fillStyle = "rgba(20,6,20,0.35)";
  ctx.beginPath();
  ctx.ellipse(0, R * 0.78, span * 0.55, R * 0.16, 0, 0, TAU);
  ctx.fill();
  // Wooden frame rails, angled like a trapezium (long bars left, short right).
  const railGrad = ctx.createLinearGradient(0, -R, 0, R);
  railGrad.addColorStop(0, "hsl(28 62% 50%)");
  railGrad.addColorStop(1, "hsl(22 60% 26%)");
  ctx.fillStyle = railGrad;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(-span / 2 - bw * 0.2, side * R * 0.5 - R * 0.06);
    ctx.lineTo(span / 2 + bw * 0.2, side * R * 0.3 - R * 0.06);
    ctx.lineTo(span / 2 + bw * 0.2, side * R * 0.3 + R * 0.06);
    ctx.lineTo(-span / 2 - bw * 0.2, side * R * 0.5 + R * 0.06);
    ctx.closePath();
    ctx.fill();
  }
  // Little wheels on the toy frame.
  for (const [x, y] of [
    [-span / 2, R * 0.62],
    [span / 2, R * 0.42],
  ]) {
    ctx.fillStyle = "hsl(350 85% 50%)";
    ctx.beginPath();
    ctx.arc(x, y, R * 0.11, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "hsl(46 95% 70%)";
    ctx.beginPath();
    ctx.arc(x, y, R * 0.04, 0, TAU);
    ctx.fill();
  }
  const hit = 3; // the bar under the mallet
  for (let i = 0; i < BAR_HUES.length; i++) {
    const x = -span / 2 + i * bw + bw * 0.08;
    const len = R * (1.28 - i * 0.07);
    const bh = bw * 0.84;
    const lift = i === hit ? -R * 0.03 * (0.5 + 0.5 * swing) : 0;
    const hue = BAR_HUES[i];
    const g = ctx.createLinearGradient(x, 0, x + bh, 0);
    g.addColorStop(0, hsl(hue, 80, 36));
    g.addColorStop(0.25, hsl(hue, 95, 62));
    g.addColorStop(0.45, hsl(hue, 100, 80));
    g.addColorStop(0.7, hsl(hue, 92, 58));
    g.addColorStop(1, hsl(hue, 80, 34));
    ctx.fillStyle = g;
    roundRect(ctx, x, -len / 2 + lift, bh, len, bh * 0.3);
    ctx.fill();
    // Two silver pins hold each bar.
    ctx.fillStyle = "#f3f0ff";
    ctx.beginPath();
    ctx.arc(x + bh / 2, -len * 0.36 + lift, bh * 0.11, 0, TAU);
    ctx.arc(x + bh / 2, len * 0.36 + lift, bh * 0.11, 0, TAU);
    ctx.fill();
  }
  // Ring of light off the struck bar.
  const hx = -span / 2 + hit * bw + bw * 0.5;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (let k = 0; k < 2; k++) {
    const p = (((t * 0.9 + k * 0.5) % 1) + 1) % 1;
    ctx.strokeStyle = hsl(BAR_HUES[hit], 100, 75, 0.55 * (1 - p));
    ctx.lineWidth = R * 0.04;
    ctx.beginPath();
    ctx.ellipse(hx, -R * 0.2, R * (0.25 + p * 0.6), R * (0.12 + p * 0.3), 0, 0, TAU);
    ctx.stroke();
  }
  ctx.restore();
  // The two mallets: one just struck, one raised.
  // Handles reach toward the viewer's hands, off the bottom corners.
  mallet(ctx, hx + R * 0.02, -R * 0.22 - R * 0.06 * (0.5 - 0.5 * swing), R * 1.1, 0.75 + swing * 0.08, 350);
  mallet(ctx, -span / 2 + bw * 1.4, -R * 0.82 - R * 0.05 * (0.5 + 0.5 * swing), R * 1.0, Math.PI - 0.95 - swing * 0.08, 46);
  ctx.restore();

  // --- music notes rising --------------------------------------------------
  for (let i = 0; i < 7; i++) {
    const p = (((rnd(i + 3) + t * 0.12) % 1) + 1) % 1;
    const x = cx + (rnd(i * 2.1) - 0.5) * R * 3.2 + Math.sin(t * 1.4 + i) * R * 0.08;
    const y = cy - R * 0.35 - p * h * 0.32;
    const s = R * (0.14 + rnd(i + 9) * 0.08);
    musicNote(ctx, x, y, s, BAR_HUES[(i * 2) % BAR_HUES.length], i % 3 === 0, Math.sin(t + i) * 0.2 - 0.1);
  }
  for (let i = 0; i < 9; i++) {
    const x = rnd(i * 5.3 + 7) * w;
    const y = rnd(i * 4.1 + 3) * h * 0.58;
    sparkle(ctx, x, y, R * (0.04 + rnd(i + 60) * 0.05) * (0.7 + 0.3 * Math.sin(t * 3 + i)), "rgba(255,240,200,0.9)");
  }

  // --- calm bottom, vignette -------------------------------------------------
  const shade = ctx.createLinearGradient(0, h * 0.58, 0, h);
  shade.addColorStop(0, "rgba(22,8,34,0)");
  shade.addColorStop(0.45, "rgba(22,8,34,0.55)");
  shade.addColorStop(1, "rgba(14,4,24,0.92)");
  ctx.fillStyle = shade;
  ctx.fillRect(0, h * 0.58, w, h * 0.42);
  const v = ctx.createRadialGradient(cx, cy, Math.min(w, h) * 0.35, cx, cy, big * 0.85);
  v.addColorStop(0, "rgba(8,0,20,0)");
  v.addColorStop(1, "rgba(8,0,20,0.5)");
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, w, h);
};

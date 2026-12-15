// ---------------------------------------------------------------------------
// Space Blasters — the arcade poster.
//
// A rocket climbing out of a planet's glow with a bright bolt leaving its nose,
// a sky of smiling bubbles tumbling down out of a pink and blue nebula, and one
// bubble caught mid-pop in a ring of confetti. The bottom runs deep and quiet
// for the title.
// ---------------------------------------------------------------------------

import type { PosterPainter } from "./types";
import { TAU, glow, hsl, star } from "../fx";

function happyBubble(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, hue: number, face: number) {
  glow(ctx, x, y, r * 2, hsl(hue, 95, 65, 0.4));
  const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.42, r * 0.05, x, y, r * 1.08);
  g.addColorStop(0, hsl(hue, 100, 90, 0.95));
  g.addColorStop(0.5, hsl(hue, 92, 64, 0.85));
  g.addColorStop(1, hsl(hue, 85, 42, 0.9));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = hsl(hue + 25, 100, 84, 0.55);
  ctx.lineWidth = Math.max(1.2, r * 0.05);
  ctx.stroke();

  // Face.
  ctx.fillStyle = "rgba(40,16,60,0.78)";
  ctx.beginPath();
  ctx.ellipse(x - r * 0.26, y - r * 0.1, r * 0.12, r * 0.12, 0, 0, TAU);
  ctx.ellipse(x + r * 0.26, y - r * 0.1, r * 0.12, r * 0.12, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = "rgba(40,16,60,0.72)";
  ctx.lineWidth = Math.max(1.4, r * 0.07);
  ctx.lineCap = "round";
  ctx.beginPath();
  if (face === 0) ctx.arc(x, y + r * 0.08, r * 0.3, 0.25, Math.PI - 0.25);
  else if (face === 1) ctx.arc(x, y + r * 0.2, r * 0.2, 0, TAU);
  else ctx.arc(x, y + r * 0.1, r * 0.26, 0.5, Math.PI - 0.5);
  ctx.stroke();

  ctx.fillStyle = "rgba(255,255,255,0.8)";
  ctx.beginPath();
  ctx.ellipse(x - r * 0.4, y - r * 0.46, r * 0.16, r * 0.24, -0.5, 0, TAU);
  ctx.fill();
}

export const paint: PosterPainter = (ctx, w, h, t) => {
  // Deep space.
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, "#05061d");
  sky.addColorStop(0.45, "#1a1050");
  sky.addColorStop(0.8, "#3a1465");
  sky.addColorStop(1, "#5b1a52");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Nebula.
  glow(ctx, w * 0.28, h * 0.3, Math.max(w, h) * 0.45, "rgba(90,180,255,0.18)");
  glow(ctx, w * 0.74, h * 0.52, Math.max(w, h) * 0.4, "rgba(255,110,190,0.16)");

  // Stars.
  for (let i = 0; i < 80; i++) {
    const x = (i * 101.7) % w;
    const y = (i * 61.3) % (h * 0.88);
    ctx.globalAlpha = 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(t * 2.2 + i));
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(x, y, 0.7 + (i % 3) * 0.5, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // A ringed planet low on the left.
  const pr = Math.min(w, h) * 0.16;
  const px = w * 0.16;
  const py = h * 0.62;
  glow(ctx, px, py, pr * 2.4, "rgba(255,170,220,0.3)");
  const pg = ctx.createRadialGradient(px - pr * 0.35, py - pr * 0.35, pr * 0.1, px, py, pr);
  pg.addColorStop(0, "#ffd0a8");
  pg.addColorStop(0.6, "#e0699a");
  pg.addColorStop(1, "#7a2f6a");
  ctx.fillStyle = pg;
  ctx.beginPath();
  ctx.arc(px, py, pr, 0, TAU);
  ctx.fill();
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(-0.4);
  ctx.strokeStyle = "rgba(255,225,180,0.65)";
  ctx.lineWidth = Math.max(2, pr * 0.1);
  ctx.beginPath();
  ctx.ellipse(0, 0, pr * 1.6, pr * 0.34, 0, 0, TAU);
  ctx.stroke();
  ctx.restore();

  // The tumbling bubbles.
  const drops: [number, number, number, number, number][] = [
    [0.52, 0.14, 0.072, 330, 0],
    [0.8, 0.26, 0.055, 200, 1],
    [0.3, 0.2, 0.048, 142, 2],
    [0.68, 0.45, 0.04, 268, 0],
    [0.93, 0.55, 0.034, 12, 1],
  ];
  for (const [fx, fy, fr, hue, face] of drops) {
    happyBubble(ctx, w * fx, h * fy + Math.sin(t * 1.6 + fx * 9) * h * 0.012, Math.min(w, h) * fr, hue, face);
  }

  // One bubble caught mid-pop: a ring and confetti.
  const bx = w * 0.42;
  const by = h * 0.36;
  const br = Math.min(w, h) * 0.07;
  ctx.strokeStyle = "rgba(255,245,200,0.9)";
  ctx.lineWidth = Math.max(2.5, br * 0.16);
  ctx.beginPath();
  ctx.arc(bx, by, br * (1.1 + 0.12 * Math.sin(t * 5)), 0, TAU);
  ctx.stroke();
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU + t;
    const d = br * (1.4 + 0.25 * Math.sin(t * 3 + i));
    ctx.save();
    ctx.translate(bx + Math.cos(a) * d, by + Math.sin(a) * d);
    ctx.rotate(a * 2);
    ctx.fillStyle = hsl([52, 330, 200, 142][i % 4], 95, 68);
    ctx.fillRect(-br * 0.09, -br * 0.05, br * 0.18, br * 0.1);
    ctx.restore();
  }

  // The bolt, climbing.
  const rw = Math.min(w, h) * 0.3;
  const rxp = w * 0.56;
  const ryp = h * 0.78;
  const bolty = ryp - rw * 0.62 - rw * (0.5 + 0.1 * Math.sin(t * 4));
  glow(ctx, rxp, bolty, rw * 0.24, "rgba(150,230,255,0.85)");
  const bg = ctx.createLinearGradient(0, bolty - rw * 0.16, 0, bolty + rw * 0.07);
  bg.addColorStop(0, "rgba(255,255,255,0)");
  bg.addColorStop(0.55, "#8fe6ff");
  bg.addColorStop(1, "#ffffff");
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.ellipse(rxp, bolty, rw * 0.035, rw * 0.12, 0, 0, TAU);
  ctx.fill();

  // The rocket.
  ctx.save();
  ctx.translate(rxp, ryp);
  ctx.rotate(-0.1);

  const fl = rw * (0.5 + 0.1 * Math.sin(t * 22));
  const fg = ctx.createLinearGradient(0, rw * 0.3, 0, rw * 0.3 + fl);
  fg.addColorStop(0, "rgba(255,255,255,0.95)");
  fg.addColorStop(0.3, "rgba(255,200,60,0.9)");
  fg.addColorStop(1, "rgba(255,70,40,0)");
  ctx.fillStyle = fg;
  ctx.beginPath();
  ctx.moveTo(-rw * 0.17, rw * 0.3);
  ctx.quadraticCurveTo(0, rw * 0.3 + fl * 1.1, rw * 0.17, rw * 0.3);
  ctx.closePath();
  ctx.fill();
  glow(ctx, 0, rw * 0.45, rw * 0.6, "rgba(255,170,60,0.55)");

  ctx.fillStyle = "#ff4d6d";
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * rw * 0.2, rw * 0.02);
    ctx.quadraticCurveTo(side * rw * 0.52, rw * 0.2, side * rw * 0.3, rw * 0.32);
    ctx.lineTo(side * rw * 0.18, rw * 0.28);
    ctx.closePath();
    ctx.fill();
  }

  const body = ctx.createLinearGradient(-rw * 0.28, 0, rw * 0.28, 0);
  body.addColorStop(0, "#9fb2d8");
  body.addColorStop(0.35, "#ffffff");
  body.addColorStop(1, "#8294bd");
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(0, -rw * 0.62);
  ctx.quadraticCurveTo(rw * 0.3, -rw * 0.2, rw * 0.26, rw * 0.3);
  ctx.lineTo(-rw * 0.26, rw * 0.3);
  ctx.quadraticCurveTo(-rw * 0.3, -rw * 0.2, 0, -rw * 0.62);
  ctx.closePath();
  ctx.fill();

  // Window with a smile in it (the game puts the child's real face here).
  const wy = -rw * 0.11;
  const wr = rw * 0.19;
  ctx.fillStyle = "#0a1030";
  ctx.beginPath();
  ctx.arc(0, wy, wr, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "#ffd7a8";
  ctx.beginPath();
  ctx.arc(0, wy + wr * 0.08, wr * 0.68, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "#3a2010";
  ctx.beginPath();
  ctx.arc(-wr * 0.24, wy, wr * 0.09, 0, TAU);
  ctx.arc(wr * 0.24, wy, wr * 0.09, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = "#3a2010";
  ctx.lineWidth = Math.max(1.4, wr * 0.1);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(0, wy + wr * 0.14, wr * 0.3, 0.3, Math.PI - 0.3);
  ctx.stroke();
  ctx.strokeStyle = "#cfe4ff";
  ctx.lineWidth = Math.max(2, rw * 0.045);
  ctx.beginPath();
  ctx.arc(0, wy, wr, 0, TAU);
  ctx.stroke();

  ctx.fillStyle = "#ff4d6d";
  ctx.beginPath();
  ctx.moveTo(0, -rw * 0.63);
  ctx.quadraticCurveTo(rw * 0.17, -rw * 0.4, rw * 0.1, -rw * 0.33);
  ctx.lineTo(-rw * 0.1, -rw * 0.33);
  ctx.quadraticCurveTo(-rw * 0.17, -rw * 0.4, 0, -rw * 0.63);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // A row of won bubbles along the top, like the game's goal row.
  for (let i = 0; i < 5; i++) {
    const x = w * (0.2 + i * 0.15);
    const y = h * 0.055;
    const r = Math.min(w, h) * 0.018;
    glow(ctx, x, y, r * 2.6, "rgba(255,220,120,0.6)");
    ctx.fillStyle = "#ffd84a";
    star(ctx, x, y, r * 1.4, r * 0.6, 5);
    ctx.fill();
  }

  // Quiet the bottom third for the title.
  const shade = ctx.createLinearGradient(0, h * 0.66, 0, h);
  shade.addColorStop(0, "rgba(5,4,24,0)");
  shade.addColorStop(0.35, "rgba(5,4,24,0.55)");
  shade.addColorStop(1, "rgba(5,4,24,0.9)");
  ctx.fillStyle = shade;
  ctx.fillRect(0, h * 0.66, w, h * 0.34);
};

// ---------------------------------------------------------------------------
// Color Lab — the arcade poster.
//
// One picture that says the whole game before a child can read: three paint
// bottles tipped over a big glass flask, red, yellow and blue ribbons pouring
// in, and the liquid inside swirling into orange, green and purple. Light
// rays from behind, sparkles where the paint lands, a mad-scientist room in
// the dark around it. The flask leans a little for energy; the bottom third
// is left dark and quiet for the title.
// ---------------------------------------------------------------------------

import type { PosterPainter } from "./types";
import { TAU, glow, star } from "../fx";

type Ctx = CanvasRenderingContext2D;

const RED = "#e42228";
const YELLOW = "#ffd620";
const BLUE = "#2060de";

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function bottle(ctx: Ctx, x: number, y: number, s: number, angle: number, color: string) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  const bw = 62 * s;
  const bh = 100 * s;
  const g = ctx.createLinearGradient(-bw / 2, 0, bw / 2, 0);
  g.addColorStop(0, "rgba(0,0,0,0.35)");
  g.addColorStop(0.35, "rgba(255,255,255,0.35)");
  g.addColorStop(1, "rgba(0,0,0,0.4)");
  ctx.fillStyle = color;
  roundRect(ctx, -bw / 2, -bh / 2, bw, bh, bw * 0.26);
  ctx.fill();
  ctx.fillStyle = g;
  ctx.fill();
  ctx.fillStyle = color;
  roundRect(ctx, -bw * 0.3, -bh / 2 - bh * 0.14, bw * 0.6, bh * 0.16, bw * 0.08);
  ctx.fill();
  ctx.fillStyle = "#f4f4f8";
  roundRect(ctx, -bw * 0.12, -bh / 2 - bh * 0.3, bw * 0.24, bh * 0.18, bw * 0.06);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.85)";
  roundRect(ctx, -bw * 0.38, -bh * 0.12, bw * 0.76, bh * 0.22, bw * 0.08);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(0, -bh * 0.01, bw * 0.08, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.45)";
  roundRect(ctx, -bw * 0.38, -bh * 0.44, bw * 0.12, bh * 0.8, bw * 0.06);
  ctx.fill();
  ctx.restore();
}

/** A ribbon of paint pouring from (x0, y0) to (x1, y1), wobbling with t. */
function pour(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, width: number, color: string, t: number, phase: number) {
  ctx.strokeStyle = color;
  ctx.lineCap = "round";
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  const mx = (x0 + x1) / 2 + Math.sin(t * 3 + phase) * width * 0.8;
  const my = Math.min(y0, y1) + Math.abs(y1 - y0) * 0.2;
  ctx.quadraticCurveTo(mx, my, x1, y1);
  ctx.stroke();
  ctx.strokeStyle = "rgba(255,255,255,0.4)";
  ctx.lineWidth = width * 0.25;
  ctx.beginPath();
  ctx.moveTo(x0 - width * 0.2, y0);
  ctx.quadraticCurveTo(mx - width * 0.2, my, x1 - width * 0.2, y1);
  ctx.stroke();
}

export const paint: PosterPainter = (ctx, w, h, t) => {
  const s = Math.min(w, h) / 300;
  // The lab.
  const wall = ctx.createLinearGradient(0, 0, 0, h);
  wall.addColorStop(0, "#2a1450");
  wall.addColorStop(0.55, "#4a1f72");
  wall.addColorStop(1, "#140a2a");
  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = "rgba(255,255,255,0.05)";
  ctx.lineWidth = 2;
  const tile = 34 * s;
  for (let x = 0; x < w; x += tile) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let y = 0; y < h; y += tile) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
  // Back shelf of glowing jars.
  const shelfY = h * 0.3;
  ctx.fillStyle = "rgba(10,5,25,0.5)";
  ctx.fillRect(0, shelfY, w, 6 * s);
  for (let i = 0; i < 9; i++) {
    const x = (i / 9) * w + 8 * s;
    const jh = (22 + ((i * 13) % 20)) * s;
    const hue = (i * 47) % 360;
    glow(ctx, x + 9 * s, shelfY - jh / 2, jh, `hsl(${hue} 90% 60% / 0.35)`, 0.6 + 0.3 * Math.sin(t * 2 + i));
    ctx.fillStyle = `hsl(${hue} 70% 55% / 0.35)`;
    roundRect(ctx, x, shelfY - jh, 18 * s, jh, 5 * s);
    ctx.fill();
  }

  const cx = w * 0.5;
  const cy = h * 0.46;
  const r = Math.min(w * 0.2, h * 0.13);

  // Light rays from behind the flask.
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.translate(cx, cy);
  ctx.rotate(t * 0.08);
  for (let i = 0; i < 12; i++) {
    ctx.rotate(TAU / 12);
    ctx.fillStyle = i % 2 ? "rgba(255,180,240,0.07)" : "rgba(160,220,255,0.07)";
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-r * 0.4, -Math.max(w, h));
    ctx.lineTo(r * 0.4, -Math.max(w, h));
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  glow(ctx, cx, cy, r * 2.4, "rgba(255,160,90,0.55)");

  // The bottles, tipped and pouring.
  const mouth = { x: cx + r * 0.08, y: cy - r * 1.7 };
  // [x, y, angle, colour]; a bottle is 1.25 r tall and its nozzle 0.89 r from its middle.
  const bottles: [number, number, number, string][] = [
    [cx - r * 1.55, mouth.y - r * 0.25, 2.3, RED],
    [cx + r * 0.2, mouth.y - r * 1.0, 2.95, YELLOW],
    [cx + r * 1.6, mouth.y - r * 0.2, -2.3, BLUE],
  ];
  const nozzle = r * 0.89;
  bottles.forEach(([bx, by, a, col], i) => {
    pour(ctx, bx + Math.sin(a) * nozzle, by - Math.cos(a) * nozzle, mouth.x + (i - 1) * r * 0.08, mouth.y + r * 0.3, Math.max(4, r * 0.14), col, t, i * 2);
  });
  bottles.forEach(([bx, by, a, col], i) => bottle(ctx, bx, by + Math.sin(t * 1.5 + i) * 0.04 * r, r / 80, a + Math.sin(t + i) * 0.04, col));

  // The heater plate it stands on, glowing with the mix.
  glow(ctx, cx, cy + r * 1.05, r * 1.6, "rgba(255,120,200,0.45)");
  ctx.fillStyle = "rgba(0,0,0,0.4)";
  ctx.beginPath();
  ctx.ellipse(cx, cy + r * 1.12, r * 1.2, r * 0.18, 0, 0, TAU);
  ctx.fill();
  const plate = ctx.createLinearGradient(0, cy + r * 0.95, 0, cy + r * 1.12);
  plate.addColorStop(0, "#b8c0e0");
  plate.addColorStop(1, "#4a5274");
  ctx.fillStyle = plate;
  roundRect(ctx, cx - r * 0.95, cy + r * 0.95, r * 1.9, r * 0.16, r * 0.08);
  ctx.fill();

  // The flask, leaning a little.
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(0.08);
  const nw = r * 0.55;
  const th = Math.asin(nw / 2 / r);
  const top = -r * 1.75;
  const flask = new Path2D();
  flask.moveTo(-nw / 2, top);
  flask.lineTo(-nw / 2, r * Math.sin(-Math.PI / 2 - th));
  flask.arc(0, 0, r, -Math.PI / 2 - th, -Math.PI / 2 + th, true);
  flask.lineTo(nw / 2, top);
  flask.closePath();
  ctx.fillStyle = "rgba(200,230,255,0.12)";
  ctx.fill(flask);
  ctx.save();
  ctx.clip(flask);
  // Liquid: three colours swirling together.
  const surf = -r * 0.35;
  ctx.beginPath();
  ctx.moveTo(-r * 1.2, r * 1.2);
  for (let x = -1.2; x <= 1.21; x += 0.1) ctx.lineTo(x * r, surf + Math.sin(x * 4 + t * 3) * r * 0.05);
  ctx.lineTo(r * 1.2, r * 1.2);
  ctx.closePath();
  const liquid = ctx.createLinearGradient(-r, surf, r, r);
  liquid.addColorStop(0, "#ff8a12");
  liquid.addColorStop(0.5, "#b02ec0");
  liquid.addColorStop(1, "#22a84a");
  ctx.fillStyle = liquid;
  ctx.fill();
  ctx.save();
  ctx.clip();
  const swirlCols = ["rgba(255,214,32,0.8)", "rgba(228,34,40,0.7)", "rgba(32,96,222,0.7)", "rgba(255,255,255,0.45)"];
  swirlCols.forEach((col, k) => {
    ctx.strokeStyle = col;
    ctx.lineWidth = r * 0.1;
    ctx.lineCap = "round";
    ctx.beginPath();
    for (let i = 0; i <= 28; i++) {
      const u = i / 28;
      const a = t * 1.2 + k * 1.6 + u * 5.5;
      const rr = r * (0.1 + 0.62 * u);
      const x = Math.cos(a) * rr;
      const y = r * 0.25 + Math.sin(a) * rr * 0.6;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  });
  for (let i = 0; i < 7; i++) {
    const bx = Math.sin(i * 2.1 + t) * r * 0.55;
    const by = r - ((i * 31 + t * 50 * s) % (r * 1.3));
    ctx.fillStyle = "rgba(255,255,255,0.55)";
    ctx.beginPath();
    ctx.arc(bx, by, (2 + (i % 3)) * s, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
  ctx.restore();
  // Glass front.
  ctx.strokeStyle = "rgba(230,245,255,0.85)";
  ctx.lineWidth = Math.max(3, r * 0.04);
  ctx.stroke(flask);
  ctx.strokeStyle = "rgba(255,255,255,0.65)";
  ctx.lineWidth = r * 0.08;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.8, Math.PI * 1.05, Math.PI * 1.35);
  ctx.stroke();
  ctx.fillStyle = "rgba(230,245,255,0.85)";
  roundRect(ctx, -nw * 0.65, top - 6 * s, nw * 1.3, 9 * s, 4 * s);
  ctx.fill();
  ctx.restore();

  // Splash and sparkles at the mouth.
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const cols = ["#ffd620", "#ff5a5a", "#5aa0ff", "#ffffff", "#b46aff", "#5aff8a"];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i - 4.5) * 0.28;
    const k = (t * 0.9 + i * 0.13) % 1;
    const d = r * (0.25 + k * 0.9);
    ctx.globalAlpha = 1 - k;
    ctx.fillStyle = cols[i % cols.length];
    ctx.beginPath();
    ctx.arc(mouth.x + Math.cos(a) * d, mouth.y + Math.sin(a) * d * 0.6 + k * k * r * 0.4, (5 - k * 3) * s, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (let i = 0; i < 6; i++) {
    const a = t * 0.7 + (i / 6) * TAU;
    const sx = cx + Math.cos(a) * r * 1.6;
    const sy = cy + Math.sin(a) * r * 0.9;
    const sz = (6 + 3 * Math.sin(t * 3 + i)) * s;
    ctx.fillStyle = "rgba(255,250,210,0.9)";
    star(ctx, sx, sy, sz, sz * 0.35, 4);
    ctx.fill();
  }
  ctx.restore();

  // Calm, darker bottom for the title.
  const fade = ctx.createLinearGradient(0, h * 0.62, 0, h);
  fade.addColorStop(0, "rgba(14,6,30,0)");
  fade.addColorStop(0.4, "rgba(14,6,30,0.8)");
  fade.addColorStop(1, "rgba(14,6,30,0.97)");
  ctx.fillStyle = fade;
  ctx.fillRect(0, h * 0.62, w, h * 0.38);
};

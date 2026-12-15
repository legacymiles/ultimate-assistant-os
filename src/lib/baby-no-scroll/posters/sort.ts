// ---------------------------------------------------------------------------
// Tidy Time — the arcade poster.
//
// A bright bedroom with dotted wallpaper, three big colour bins along the
// bottom, toys scattered over the floor, and one toy caught mid-air on its way
// into the blue bin with a burst of confetti. The bottom third runs dark for
// the title.
// ---------------------------------------------------------------------------

import type { PosterPainter } from "./types";
import { TAU, glow, hsl, star } from "../fx";

function tinyToy(ctx: CanvasRenderingContext2D, kind: number, x: number, y: number, r: number, hue: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.lineJoin = "round";
  if (kind === 0) {
    // Ball.
    const g = ctx.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.08, 0, 0, r);
    g.addColorStop(0, hsl(hue, 100, 86));
    g.addColorStop(1, hsl(hue, 86, 46));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.85)";
    ctx.lineWidth = Math.max(1.6, r * 0.12);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.55, 0.4, 2.6);
    ctx.stroke();
  } else if (kind === 1) {
    // Block.
    ctx.fillStyle = hsl(hue, 88, 58);
    ctx.beginPath();
    ctx.roundRect(-r * 0.82, -r * 0.82, r * 1.64, r * 1.64, r * 0.2);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.8)";
    for (const [dx, dy] of [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]] as const) {
      ctx.beginPath();
      ctx.arc(dx * r, dy * r, r * 0.13, 0, TAU);
      ctx.fill();
    }
  } else if (kind === 2) {
    // Star.
    ctx.fillStyle = hsl(hue, 90, 62);
    star(ctx, 0, 0, r, r * 0.48, 5);
    ctx.fill();
  } else if (kind === 3) {
    // Little car.
    ctx.fillStyle = hsl(hue, 88, 56);
    ctx.beginPath();
    ctx.roundRect(-r * 0.8, -r * 0.42, r * 1.6, r * 0.78, r * 0.2);
    ctx.roundRect(-r * 0.4, -r * 0.78, r * 0.86, r * 0.42, r * 0.14);
    ctx.fill();
    ctx.fillStyle = "#cfe9ff";
    ctx.beginPath();
    ctx.roundRect(-r * 0.3, -r * 0.7, r * 0.64, r * 0.3, r * 0.08);
    ctx.fill();
    ctx.fillStyle = "#2a2a36";
    for (const dx of [-r * 0.44, r * 0.44]) {
      ctx.beginPath();
      ctx.arc(dx, r * 0.36, r * 0.2, 0, TAU);
      ctx.fill();
    }
  } else if (kind === 4) {
    // Rubber duck.
    ctx.fillStyle = "#ffd23a";
    ctx.beginPath();
    ctx.ellipse(0, r * 0.15, r * 0.8, r * 0.55, 0, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(r * 0.42, -r * 0.4, r * 0.38, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#ff9a3a";
    ctx.beginPath();
    ctx.ellipse(r * 0.82, -r * 0.34, r * 0.22, r * 0.12, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#2a1a10";
    ctx.beginPath();
    ctx.arc(r * 0.5, -r * 0.48, r * 0.07, 0, TAU);
    ctx.fill();
  } else {
    // Teddy.
    ctx.fillStyle = "#c58a52";
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(side * r * 0.52, -r * 0.5, r * 0.26, 0, TAU);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(0, -r * 0.06, r * 0.62, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.beginPath();
    ctx.ellipse(0, r * 0.16, r * 0.3, r * 0.22, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#2a1a10";
    ctx.beginPath();
    ctx.arc(-r * 0.22, -r * 0.12, r * 0.08, 0, TAU);
    ctx.arc(r * 0.22, -r * 0.12, r * 0.08, 0, TAU);
    ctx.arc(0, r * 0.08, r * 0.09, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

export const paint: PosterPainter = (ctx, w, h, t) => {
  const S = Math.min(w, h);

  // The room.
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, "#ffe6c7");
  g.addColorStop(0.45, "#ffd0b0");
  g.addColorStop(1, "#d79a7c");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  // Wallpaper dots.
  ctx.fillStyle = "rgba(255,255,255,0.38)";
  const step = S * 0.1;
  for (let y = step * 0.4; y < h * 0.6; y += step) {
    const off = (Math.round(y / step) % 2) * step * 0.5;
    for (let x = -step; x < w + step; x += step) {
      ctx.beginPath();
      ctx.arc(x + off, y, S * 0.009, 0, TAU);
      ctx.fill();
    }
  }

  // Floorboards.
  const floorY = h * 0.54;
  ctx.fillStyle = "#c08a5c";
  ctx.fillRect(0, floorY, w, h - floorY);
  ctx.strokeStyle = "rgba(120,78,44,0.5)";
  ctx.lineWidth = Math.max(2, S * 0.008);
  for (let i = 1; i < 6; i++) {
    ctx.beginPath();
    ctx.moveTo((w / 6) * i, floorY);
    ctx.lineTo((w / 6) * i + (i % 2 ? S * 0.06 : -S * 0.06), h);
    ctx.stroke();
  }
  ctx.fillStyle = "rgba(255,255,255,0.4)";
  ctx.fillRect(0, floorY, w, Math.max(2, S * 0.008));

  // Three bins along the bottom.
  const hues = [2, 200, 128];
  const binW = w * 0.25;
  const binH = h * 0.27;
  const binY = h * 0.66;
  const gap = (w - binW * 3) / 4;
  hues.forEach((hue, i) => {
    const cx = gap + binW / 2 + i * (binW + gap);
    glow(ctx, cx, binY + binH * 0.3, binW * 0.8, hsl(hue, 95, 62, 0.18));
    const bg = ctx.createLinearGradient(0, binY, 0, binY + binH);
    bg.addColorStop(0, hsl(hue, 92, 62));
    bg.addColorStop(1, hsl(hue, 85, 36));
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.moveTo(cx - binW / 2, binY);
    ctx.lineTo(cx + binW / 2, binY);
    ctx.lineTo(cx + binW * 0.38, binY + binH);
    ctx.lineTo(cx - binW * 0.38, binY + binH);
    ctx.closePath();
    ctx.fill();
    // Rim.
    ctx.fillStyle = hsl(hue, 95, 76);
    ctx.beginPath();
    ctx.roundRect(cx - binW / 2 - S * 0.012, binY - S * 0.028, binW + S * 0.024, S * 0.05, S * 0.025);
    ctx.fill();
    // The dark inside.
    ctx.fillStyle = "rgba(20,10,30,0.4)";
    ctx.beginPath();
    ctx.ellipse(cx, binY + S * 0.005, binW * 0.46, S * 0.021, 0, 0, TAU);
    ctx.fill();
    // One toy peeking out of each bin, so they read as already filling up.
    tinyToy(ctx, i, cx + binW * (i === 1 ? 0.1 : -0.1), binY - S * 0.012, S * 0.036, hue);
  });

  // Toys on the floor.
  const floorToys: [number, number, number, number][] = [
    [0, 0.14, 0.59, 38],
    [3, 0.33, 0.62, 275],
    [4, 0.52, 0.58, 52],
    [2, 0.7, 0.62, 320],
    [5, 0.86, 0.58, 28],
    [1, 0.24, 0.5, 128],
  ];
  for (const [kind, fx, fy, hue] of floorToys) {
    tinyToy(ctx, kind, w * fx, h * fy, S * 0.052, hue);
  }

  // One toy in the air, on its way into the blue bin.
  const ax = gap + binW * 1.5 + gap;
  const ay = binY - S * 0.22 - Math.abs(Math.sin(t * 1.4)) * S * 0.02;
  ctx.save();
  ctx.translate(ax, ay);
  ctx.rotate(t * 0.8);
  ctx.translate(-ax, -ay);
  tinyToy(ctx, 1, ax, ay, S * 0.062, 200);
  ctx.restore();
  // The drop arc it is following.
  ctx.save();
  ctx.setLineDash([S * 0.02, S * 0.018]);
  ctx.strokeStyle = "rgba(255,255,255,0.55)";
  ctx.lineWidth = Math.max(2, S * 0.008);
  ctx.beginPath();
  ctx.moveTo(w * 0.22, h * 0.46);
  ctx.quadraticCurveTo(w * 0.36, h * 0.4, ax, ay - S * 0.06);
  ctx.stroke();
  ctx.restore();
  // Confetti around it.
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU + t * 0.7;
    const d = S * (0.08 + (i % 3) * 0.018);
    ctx.fillStyle = hsl([200, 52, 320][i % 3], 92, 66, 0.85);
    ctx.save();
    ctx.translate(ax + Math.cos(a) * d, ay + Math.sin(a) * d * 0.7);
    ctx.rotate(a);
    ctx.fillRect(-S * 0.008, -S * 0.004, S * 0.016, S * 0.008);
    ctx.restore();
  }

  // The dark band the title sits on.
  const fade = ctx.createLinearGradient(0, h * 0.64, 0, h);
  fade.addColorStop(0, "rgba(40,18,10,0)");
  fade.addColorStop(0.55, "rgba(32,14,8,0.6)");
  fade.addColorStop(1, "rgba(22,9,5,0.92)");
  ctx.fillStyle = fade;
  ctx.fillRect(0, h * 0.64, w, h * 0.36);
};

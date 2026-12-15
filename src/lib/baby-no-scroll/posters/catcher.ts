// ---------------------------------------------------------------------------
// Star Catcher — the arcade poster.
//
// The picture a child should want to jump into: a kid mid-leap on a hilltop
// at dusk, a woven basket held high, a huge smiling golden star dropping
// straight into it, and a whole shower of stars, a present and an apple
// tumbling down a sky that runs from sunset gold to deep violet. Moonlight
// rays fan out behind. The hill below runs dark and quiet for the title.
// ---------------------------------------------------------------------------

import type { PosterPainter } from "./types";
import { TAU, glow, hsl, star } from "../fx";
import { drawCharacter } from "../character";
import { DEFAULT_LOOK } from "../kid";

function smilingStar(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rot: number) {
  glow(ctx, x, y, r * 2.4, "rgba(255,220,110,0.6)");
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  const g = ctx.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.1, 0, 0, r * 1.1);
  g.addColorStop(0, "#fffbe0");
  g.addColorStop(0.4, "#ffd84a");
  g.addColorStop(1, "#e89a12");
  ctx.fillStyle = g;
  ctx.lineJoin = "round";
  star(ctx, 0, 0, r, r * 0.52, 5);
  ctx.fill();
  ctx.strokeStyle = "#fff1a8";
  ctx.lineWidth = Math.max(1.5, r * 0.08);
  ctx.stroke();
  ctx.fillStyle = "#5a3a10";
  ctx.beginPath();
  ctx.arc(-r * 0.17, -r * 0.02, r * 0.07, 0, TAU);
  ctx.arc(r * 0.17, -r * 0.02, r * 0.07, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = "#5a3a10";
  ctx.lineWidth = Math.max(1.2, r * 0.06);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(0, r * 0.08, r * 0.16, 0.2, Math.PI - 0.2);
  ctx.stroke();
  ctx.restore();
}

export const paint: PosterPainter = (ctx, w, h, t) => {
  const ground = h * 0.68;

  // Sky: sunset gold at the horizon into violet night.
  const sky = ctx.createLinearGradient(0, 0, 0, ground);
  sky.addColorStop(0, "#141046");
  sky.addColorStop(0.5, "#4a2c8a");
  sky.addColorStop(0.85, "#b75a9a");
  sky.addColorStop(1, "#ffab78");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Tiny stars.
  for (let i = 0; i < 70; i++) {
    const x = (i * 97.3) % w;
    const y = ((i * 53.7) % (ground * 0.75)) + 2;
    ctx.globalAlpha = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * 2 + i));
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(x, y, 0.8 + (i % 3) * 0.5, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Moon with turning rays.
  const mx = w * 0.8;
  const my = h * 0.17;
  const mr = Math.min(w, h) * 0.07;
  ctx.save();
  ctx.translate(mx, my);
  ctx.rotate(t * 0.12);
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < 10; i++) {
    ctx.rotate(TAU / 10);
    ctx.fillStyle = "rgba(200,190,255,0.07)";
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-w * 0.05, -Math.max(w, h));
    ctx.lineTo(w * 0.05, -Math.max(w, h));
    ctx.closePath();
    ctx.fill();
  }
  ctx.globalCompositeOperation = "source-over";
  ctx.restore();
  glow(ctx, mx, my, mr * 4, "rgba(220,225,255,0.5)");
  ctx.fillStyle = "#fff6d8";
  ctx.beginPath();
  ctx.arc(mx, my, mr, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "rgba(210,190,140,0.35)";
  ctx.beginPath();
  ctx.arc(mx - mr * 0.3, my - mr * 0.15, mr * 0.2, 0, TAU);
  ctx.arc(mx + mr * 0.25, my + mr * 0.3, mr * 0.12, 0, TAU);
  ctx.fill();

  // Far hills with lit windows.
  ctx.fillStyle = "#3a2a6e";
  ctx.beginPath();
  ctx.moveTo(0, ground);
  for (let x = 0; x <= w; x += 8) ctx.lineTo(x, ground - h * 0.08 - Math.sin(x * 0.012) * h * 0.04 - Math.sin(x * 0.03) * h * 0.015);
  ctx.lineTo(w, ground);
  ctx.closePath();
  ctx.fill();
  for (let i = 0; i < 4; i++) {
    const x = w * (0.12 + i * 0.25);
    const y = ground - h * 0.09 - Math.sin(x * 0.012) * h * 0.04;
    const s = h * 0.025;
    ctx.fillStyle = "#2a1d55";
    ctx.fillRect(x - s, y - s * 1.2, s * 2, s * 1.4);
    ctx.fillStyle = "rgba(255,210,120,0.9)";
    ctx.fillRect(x - s * 0.5, y - s * 0.8, s * 0.4, s * 0.4);
    ctx.fillRect(x + s * 0.15, y - s * 0.8, s * 0.4, s * 0.4);
  }

  // The hill the kid runs on, dark and calm below.
  const hill = ctx.createLinearGradient(0, ground - h * 0.04, 0, h);
  hill.addColorStop(0, "#3f9a5e");
  hill.addColorStop(0.25, "#1f4a44");
  hill.addColorStop(1, "#0b1424");
  ctx.fillStyle = hill;
  ctx.beginPath();
  ctx.moveTo(0, ground + h * 0.03);
  ctx.quadraticCurveTo(w * 0.45, ground - h * 0.05, w, ground + h * 0.04);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();
  // Fireflies on the hill.
  for (let i = 0; i < 7; i++) {
    const x = w * ((i * 0.37 + 0.05) % 1);
    const y = ground + h * (0.02 + ((i * 0.13) % 0.12)) + Math.sin(t * 2 + i) * 4;
    glow(ctx, x, y, h * 0.02, "rgba(220,255,140,0.7)");
  }

  // The shower: stars, a present, an apple.
  const falling: [number, number, number, number][] = [
    [0.18, 0.18, 0.045, 0],
    [0.33, 0.06, 0.03, 1],
    [0.62, 0.32, 0.038, 2],
    [0.88, 0.4, 0.028, 3],
    [0.1, 0.42, 0.026, 4],
  ];
  for (const [fx, fy, fr, i] of falling) {
    const x = w * fx;
    const y = h * fy + Math.sin(t * 1.5 + i) * h * 0.01;
    const r = h * fr;
    if (i === 2) {
      // A present.
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(0.3 + Math.sin(t + i) * 0.1);
      ctx.fillStyle = hsl(200, 85, 58);
      ctx.beginPath();
      ctx.roundRect(-r, -r * 0.8, r * 2, r * 1.8, r * 0.2);
      ctx.fill();
      ctx.fillStyle = hsl(330, 95, 64);
      ctx.fillRect(-r * 0.18, -r * 0.8, r * 0.36, r * 1.8);
      ctx.fillRect(-r, -r * 0.05, r * 2, r * 0.3);
      ctx.beginPath();
      ctx.ellipse(-r * 0.38, -r * 0.95, r * 0.38, r * 0.22, -0.5, 0, TAU);
      ctx.ellipse(r * 0.38, -r * 0.95, r * 0.38, r * 0.22, 0.5, 0, TAU);
      ctx.fill();
      ctx.restore();
    } else if (i === 4) {
      // An apple.
      const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r);
      g.addColorStop(0, "#ff9a8a");
      g.addColorStop(1, "#c41a1a");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.fill();
      ctx.fillStyle = "#4cb84a";
      ctx.beginPath();
      ctx.ellipse(x + r * 0.3, y - r * 1.05, r * 0.3, r * 0.13, -0.5, 0, TAU);
      ctx.fill();
    } else {
      smilingStar(ctx, x, y, r, Math.sin(t + i) * 0.3);
    }
  }

  // The kid, mid-leap, basket high.
  const S = Math.min(h * 0.36, w * 0.42);
  const kx = w * 0.42;
  const jump = Math.abs(Math.sin(t * 2.2)) * S * 0.06;
  const feet = ground - jump;
  const rimHalf = S * 0.58;
  const basketH = S * 0.3;
  const rimY = feet - S * 1.38;
  ctx.save();
  ctx.translate(kx, ground);
  ctx.rotate(-0.08);
  ctx.translate(-kx, -ground);

  ctx.fillStyle = "rgba(0,0,0,0.3)";
  ctx.beginPath();
  ctx.ellipse(kx, ground + 2, S * 0.22, S * 0.04, 0, 0, TAU);
  ctx.fill();

  ctx.fillStyle = "#5a3418";
  ctx.beginPath();
  ctx.ellipse(kx, rimY, rimHalf, basketH * 0.28, 0, 0, TAU);
  ctx.fill();
  drawCharacter(ctx, { x: kx, y: feet, size: S, t, look: DEFAULT_LOOK, expression: "laugh", dance: 0.04 });

  // The big star dropping into the basket.
  smilingStar(ctx, kx + S * 0.05, rimY - S * 0.28 - Math.sin(t * 2) * S * 0.03, S * 0.26, -0.15);

  const bottom = rimY + basketH;
  const bg = ctx.createLinearGradient(0, rimY, 0, bottom);
  bg.addColorStop(0, "#e0a35a");
  bg.addColorStop(1, "#8f5527");
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.moveTo(kx - rimHalf, rimY);
  ctx.quadraticCurveTo(kx - rimHalf * 0.98, bottom, kx - rimHalf * 0.45, bottom);
  ctx.lineTo(kx + rimHalf * 0.45, bottom);
  ctx.quadraticCurveTo(kx + rimHalf * 0.98, bottom, kx + rimHalf, rimY);
  ctx.ellipse(kx, rimY, rimHalf, basketH * 0.28, 0, 0, Math.PI);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "rgba(90,50,20,0.45)";
  ctx.lineWidth = Math.max(1.5, S * 0.012);
  for (let i = 1; i < 4; i++) {
    const yy = rimY + basketH * 0.25 * i;
    const inset = rimHalf * (0.08 + i * 0.1);
    ctx.beginPath();
    ctx.moveTo(kx - rimHalf + inset, yy);
    ctx.quadraticCurveTo(kx, yy + basketH * 0.18, kx + rimHalf - inset, yy);
    ctx.stroke();
  }
  ctx.strokeStyle = "#f3c27a";
  ctx.lineWidth = Math.max(4, S * 0.045);
  ctx.beginPath();
  ctx.ellipse(kx, rimY, rimHalf, basketH * 0.28, 0, 0, Math.PI);
  ctx.stroke();
  // Arms up to the basket.
  ctx.strokeStyle = "#f1c09a";
  ctx.lineCap = "round";
  ctx.lineWidth = S * 0.07;
  for (const side of [-1, 1]) {
    const hx = kx + side * S * 0.35;
    const hy = feet - S * 0.5;
    const gx = kx + side * rimHalf * 0.93;
    const gy = rimY + basketH * 0.55;
    ctx.beginPath();
    ctx.moveTo(hx, hy);
    ctx.quadraticCurveTo(hx + side * S * 0.06, (hy + gy) / 2, gx, gy);
    ctx.stroke();
    ctx.fillStyle = "#f1c09a";
    ctx.beginPath();
    ctx.arc(gx, gy, S * 0.05, 0, TAU);
    ctx.fill();
  }
  ctx.restore();

  // Sparkles around the catch.
  for (let i = 0; i < 8; i++) {
    const a = t * 1.5 + (i / 8) * TAU;
    const x = kx + Math.cos(a) * S * 0.7;
    const y = rimY - S * 0.2 + Math.sin(a) * S * 0.3;
    const s = S * 0.018 * (0.6 + 0.4 * Math.sin(t * 4 + i));
    ctx.fillStyle = "rgba(255,255,255,0.9)";
    star(ctx, x, y, s * 2.2, s * 0.5, 4);
    ctx.fill();
  }

  // Quiet the bottom third for the title.
  const shade = ctx.createLinearGradient(0, h * 0.66, 0, h);
  shade.addColorStop(0, "rgba(8,10,30,0)");
  shade.addColorStop(0.35, "rgba(8,10,30,0.55)");
  shade.addColorStop(1, "rgba(8,10,30,0.88)");
  ctx.fillStyle = shade;
  ctx.fillRect(0, h * 0.66, w, h * 0.34);
};

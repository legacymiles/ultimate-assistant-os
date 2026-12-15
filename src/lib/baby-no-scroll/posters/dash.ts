// ---------------------------------------------------------------------------
// Dino Dash — the arcade poster.
//
// A green dinosaur mid-leap over a log, with a child on its back, a trail of
// gold coins arcing over the jump, jungle hills behind and a chequered flag at
// the right edge. The bottom third runs dark for the title.
// ---------------------------------------------------------------------------

import type { PosterPainter } from "./types";
import { TAU, glow, hsl, star } from "../fx";

export const paint: PosterPainter = (ctx, w, h, t) => {
  const S = Math.min(w, h);
  const ground = h * 0.74;

  // Sky.
  const sky = ctx.createLinearGradient(0, 0, 0, ground);
  sky.addColorStop(0, "#1b5a6e");
  sky.addColorStop(0.5, "#2f8f86");
  sky.addColorStop(1, "#8fd07a");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, ground);
  glow(ctx, w * 0.8, h * 0.17, S * 0.46, "rgba(255,240,170,0.55)");

  // Three bands of jungle hills.
  const bands: [string, number, number][] = [
    ["#1f6b63", 0.15, 0.013],
    ["#1a5a50", 0.1, 0.019],
    ["#12463f", 0.06, 0.027],
  ];
  for (const [col, size, freq] of bands) {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(0, ground);
    for (let x = 0; x <= w; x += w * 0.06) {
      ctx.lineTo(x, ground - h * size * (0.6 + 0.4 * Math.sin(x * freq + size * 40)));
    }
    ctx.lineTo(w, ground);
    ctx.closePath();
    ctx.fill();
  }

  // Leaves drifting in the air.
  for (let i = 0; i < 8; i++) {
    const x = ((i * 137 + t * 24) % (w + 70)) - 35;
    const y = h * (0.1 + ((i * 0.11) % 0.42)) + Math.sin(t * 1.3 + i) * S * 0.02;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(t * 0.9 + i);
    ctx.fillStyle = hsl(95 + i * 9, 72, 60, 0.5);
    ctx.beginPath();
    ctx.ellipse(0, 0, S * 0.032, S * 0.014, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  // The path.
  const path = ctx.createLinearGradient(0, ground, 0, h);
  path.addColorStop(0, "#caa06a");
  path.addColorStop(0.35, "#a87e4c");
  path.addColorStop(1, "#5c3f22");
  ctx.fillStyle = path;
  ctx.fillRect(0, ground, w, h - ground);
  ctx.fillStyle = "rgba(255,255,255,0.3)";
  ctx.fillRect(0, ground, w, Math.max(2, S * 0.008));
  ctx.fillStyle = "rgba(60,38,18,0.3)";
  for (let i = 0; i < 16; i++) {
    const x = ((i * 101.3 - t * 60) % (w + 60) + w + 60) % (w + 60) - 30;
    ctx.beginPath();
    ctx.ellipse(x, ground + S * 0.03 + ((i * 29) % Math.max(10, h - ground - S * 0.05)), S * 0.018, S * 0.008, 0, 0, TAU);
    ctx.fill();
  }

  // The chequered flag at the far right.
  const fx = w * 0.9;
  ctx.strokeStyle = "#f6f1e0";
  ctx.lineWidth = Math.max(3, S * 0.012);
  ctx.beginPath();
  ctx.moveTo(fx, ground);
  ctx.lineTo(fx, ground - S * 0.28);
  ctx.stroke();
  const cell = S * 0.035;
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      ctx.fillStyle = (r + c) % 2 ? "#ffffff" : "#1a1a24";
      ctx.fillRect(fx, ground - S * 0.28 + r * cell, cell, cell);
    }
  }

  // The log being jumped.
  const lx = w * 0.56;
  const ls = S * 0.085;
  ctx.save();
  ctx.translate(lx, ground - ls * 0.34);
  const lg = ctx.createLinearGradient(0, -ls * 0.34, 0, ls * 0.34);
  lg.addColorStop(0, "#b4793f");
  lg.addColorStop(1, "#6d4420");
  ctx.fillStyle = lg;
  ctx.beginPath();
  ctx.roundRect(-ls * 0.78, -ls * 0.34, ls * 1.56, ls * 0.68, ls * 0.3);
  ctx.fill();
  ctx.fillStyle = "#d9a86a";
  ctx.beginPath();
  ctx.ellipse(ls * 0.78, 0, ls * 0.16, ls * 0.34, 0, 0, TAU);
  ctx.fill();
  ctx.restore();

  // Coins arcing over the jump.
  for (let i = 0; i < 5; i++) {
    const k = i / 4;
    const cx = w * 0.34 + (w * 0.34) * k;
    const cy = ground - S * 0.2 - Math.sin(k * Math.PI) * S * 0.2;
    const cr = S * 0.028;
    glow(ctx, cx, cy, cr * 2.4, "rgba(255,220,110,0.55)");
    const g = ctx.createRadialGradient(cx - cr * 0.3, cy - cr * 0.3, cr * 0.1, cx, cy, cr);
    g.addColorStop(0, "#fffbe0");
    g.addColorStop(0.5, "#ffd84a");
    g.addColorStop(1, "#d98c0e");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, cr, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.8)";
    star(ctx, cx, cy, cr * 0.42, cr * 0.18, 5);
    ctx.fill();
  }

  // The dinosaur, mid-leap, with a rider.
  const dx = w * 0.4;
  const dy = ground - S * 0.2;
  const D = S * 0.3;
  ctx.save();
  ctx.translate(dx, dy);
  ctx.rotate(-0.14);

  // Shadow on the path below.
  ctx.restore();
  ctx.fillStyle = "rgba(0,0,0,0.2)";
  ctx.beginPath();
  ctx.ellipse(dx, ground + S * 0.012, D * 0.24, D * 0.045, 0, 0, TAU);
  ctx.fill();
  ctx.save();
  ctx.translate(dx, dy);
  ctx.rotate(-0.14);

  // Tail.
  ctx.fillStyle = "#4bbf6a";
  ctx.beginPath();
  ctx.moveTo(-D * 0.26, -D * 0.3);
  ctx.quadraticCurveTo(-D * 0.78, -D * 0.34, -D * 0.82, -D * 0.06);
  ctx.quadraticCurveTo(-D * 0.6, -D * 0.2, -D * 0.26, -D * 0.16);
  ctx.closePath();
  ctx.fill();

  // Legs tucked for the leap.
  ctx.strokeStyle = "#3aa85a";
  ctx.lineCap = "round";
  ctx.lineWidth = D * 0.1;
  ctx.beginPath();
  ctx.moveTo(-D * 0.02, -D * 0.2);
  ctx.lineTo(D * 0.12, -D * 0.02);
  ctx.moveTo(D * 0.14, -D * 0.22);
  ctx.lineTo(D * 0.3, -D * 0.1);
  ctx.stroke();

  // Body.
  const bg = ctx.createLinearGradient(0, -D * 0.6, 0, 0);
  bg.addColorStop(0, "#6fe08c");
  bg.addColorStop(1, "#2f9b52");
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.ellipse(0, -D * 0.3, D * 0.35, D * 0.24, 0, 0, TAU);
  ctx.fill();

  // Back plates.
  ctx.fillStyle = "#ffd23a";
  for (let i = 0; i < 4; i++) {
    const px = -D * 0.2 + i * D * 0.14;
    ctx.beginPath();
    ctx.moveTo(px - D * 0.05, -D * 0.47);
    ctx.lineTo(px, -D * 0.62);
    ctx.lineTo(px + D * 0.05, -D * 0.47);
    ctx.closePath();
    ctx.fill();
  }

  // Neck and head.
  ctx.strokeStyle = "#4bbf6a";
  ctx.lineWidth = D * 0.17;
  ctx.beginPath();
  ctx.moveTo(D * 0.18, -D * 0.36);
  ctx.quadraticCurveTo(D * 0.38, -D * 0.52, D * 0.42, -D * 0.63);
  ctx.stroke();
  ctx.fillStyle = "#5fd47c";
  ctx.beginPath();
  ctx.ellipse(D * 0.48, -D * 0.67, D * 0.16, D * 0.12, 0.2, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "#1d3b24";
  ctx.beginPath();
  ctx.arc(D * 0.52, -D * 0.71, D * 0.025, 0, TAU);
  ctx.fill();
  // A happy open mouth.
  ctx.strokeStyle = "#1d3b24";
  ctx.lineWidth = Math.max(1.5, D * 0.018);
  ctx.beginPath();
  ctx.arc(D * 0.56, -D * 0.62, D * 0.05, -0.6, 0.9);
  ctx.stroke();

  // The rider: a simple cheering figure, arms up.
  const rx = -D * 0.02;
  const ry = -D * 0.46;
  ctx.fillStyle = "#ffd9b8";
  ctx.beginPath();
  ctx.arc(rx, ry - D * 0.16, D * 0.11, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "#3a2a1e";
  ctx.beginPath();
  ctx.arc(rx, ry - D * 0.21, D * 0.115, Math.PI, TAU);
  ctx.fill();
  ctx.fillStyle = "#231726";
  ctx.beginPath();
  ctx.arc(rx - D * 0.04, ry - D * 0.17, D * 0.015, 0, TAU);
  ctx.arc(rx + D * 0.04, ry - D * 0.17, D * 0.015, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = "#231726";
  ctx.lineWidth = Math.max(1.2, D * 0.014);
  ctx.beginPath();
  ctx.arc(rx, ry - D * 0.13, D * 0.04, 0.3, Math.PI - 0.3);
  ctx.stroke();
  ctx.fillStyle = "#ff6b9a";
  ctx.beginPath();
  ctx.roundRect(rx - D * 0.08, ry - D * 0.06, D * 0.16, D * 0.14, D * 0.04);
  ctx.fill();
  ctx.strokeStyle = "#ffd9b8";
  ctx.lineWidth = D * 0.045;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(rx - D * 0.07, ry - D * 0.03);
  ctx.lineTo(rx - D * 0.17, ry - D * 0.17);
  ctx.moveTo(rx + D * 0.07, ry - D * 0.03);
  ctx.lineTo(rx + D * 0.17, ry - D * 0.17);
  ctx.stroke();
  ctx.restore();

  // Speed lines behind the leap.
  ctx.strokeStyle = "rgba(255,255,255,0.4)";
  ctx.lineWidth = Math.max(2, S * 0.008);
  ctx.lineCap = "round";
  for (let i = 0; i < 4; i++) {
    const y = ground - S * (0.16 + i * 0.05);
    ctx.beginPath();
    ctx.moveTo(w * 0.06, y);
    ctx.lineTo(w * (0.16 + i * 0.03), y);
    ctx.stroke();
  }

  // The dark band the title sits on.
  const fade = ctx.createLinearGradient(0, h * 0.62, 0, h);
  fade.addColorStop(0, "rgba(10,24,20,0)");
  fade.addColorStop(0.55, "rgba(8,20,18,0.6)");
  fade.addColorStop(1, "rgba(5,14,13,0.9)");
  ctx.fillStyle = fade;
  ctx.fillRect(0, h * 0.62, w, h * 0.38);
};

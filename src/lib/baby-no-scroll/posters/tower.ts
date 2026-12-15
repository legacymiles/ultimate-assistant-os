// ---------------------------------------------------------------------------
// Block Tower — the arcade poster.
//
// A tower of bright blocks climbing into a blue sky full of clouds, a crane
// rail across the top with one block hanging from it, and a tiny figure
// cheering from the very top with a star above them. The bottom third runs
// dark for the title.
// ---------------------------------------------------------------------------

import type { PosterPainter } from "./types";
import { TAU, glow, hsl, star } from "../fx";

function block(ctx: CanvasRenderingContext2D, x: number, y: number, bw: number, bh: number, hue: number, perfect: boolean) {
  const g = ctx.createLinearGradient(0, y - bh, 0, y);
  g.addColorStop(0, hsl(hue, 92, 70));
  g.addColorStop(1, hsl(hue, 85, 46));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.roundRect(x - bw / 2, y - bh, bw, bh, Math.min(bh * 0.28, bw * 0.3));
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.45)";
  ctx.beginPath();
  ctx.roundRect(x - bw / 2 + bw * 0.04, y - bh + bh * 0.08, Math.max(2, bw * 0.92), Math.max(2, bh * 0.2), bh * 0.1);
  ctx.fill();
  if (perfect) {
    ctx.fillStyle = "rgba(255,255,255,0.9)";
    star(ctx, x, y - bh / 2, bh * 0.22, bh * 0.1, 5);
    ctx.fill();
  }
}

export const paint: PosterPainter = (ctx, w, h, t) => {
  const S = Math.min(w, h);

  // Sky.
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, "#5fc5ff");
  g.addColorStop(0.55, "#a5e4ff");
  g.addColorStop(1, "#ffe9b8");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  glow(ctx, w * 0.84, h * 0.13, S * 0.4, "rgba(255,245,180,0.7)");

  // Clouds.
  ctx.fillStyle = "rgba(255,255,255,0.8)";
  const clouds: [number, number, number][] = [
    [0.16, 0.2, 0.062],
    [0.78, 0.3, 0.05],
    [0.28, 0.44, 0.042],
    [0.84, 0.54, 0.055],
  ];
  for (const [cx, cy, cs] of clouds) {
    const x = w * cx + Math.sin(t * 0.25 + cx * 9) * S * 0.012;
    const y = h * cy;
    const s = S * cs;
    ctx.beginPath();
    ctx.arc(x, y, s, 0, TAU);
    ctx.arc(x + s * 0.9, y + s * 0.12, s * 0.74, 0, TAU);
    ctx.arc(x - s * 0.84, y + s * 0.16, s * 0.64, 0, TAU);
    ctx.fill();
  }

  // Ground.
  const groundY = h * 0.9;
  ctx.fillStyle = "#6fc46a";
  ctx.fillRect(0, groundY, w, h - groundY);
  ctx.fillStyle = "rgba(255,255,255,0.35)";
  ctx.fillRect(0, groundY, w, Math.max(2, S * 0.007));

  // The tower: narrowing a touch as it climbs, as a real game's tower does.
  const bh = S * 0.075;
  const cx = w * 0.46;
  const hues = [200, 330, 42, 140, 265, 12, 190, 300];
  const widths = [0.5, 0.48, 0.47, 0.44, 0.44, 0.4, 0.37, 0.35];
  let y = groundY;
  for (let i = 0; i < widths.length; i++) {
    const bw = w * widths[i];
    const drift = Math.sin(i * 1.7) * w * 0.018;
    block(ctx, cx + drift, y, bw, bh, hues[i % hues.length], i % 3 === 1);
    y -= bh;
  }
  const topX = cx + Math.sin((widths.length - 1) * 1.7) * w * 0.018;
  const topY = y;

  // The crane rail and the block hanging from it.
  const railY = h * 0.1;
  ctx.strokeStyle = "rgba(60,40,20,0.5)";
  ctx.lineWidth = Math.max(4, S * 0.014);
  ctx.beginPath();
  ctx.moveTo(0, railY);
  ctx.lineTo(w, railY);
  ctx.stroke();
  const hangX = w * 0.68 + Math.sin(t * 0.8) * w * 0.08;
  ctx.strokeStyle = "#5b4028";
  ctx.lineWidth = Math.max(2.5, S * 0.009);
  ctx.beginPath();
  ctx.moveTo(hangX, railY);
  ctx.lineTo(hangX, railY + S * 0.09);
  ctx.stroke();
  ctx.save();
  ctx.translate(hangX, railY + S * 0.09 + bh);
  ctx.rotate(Math.sin(t * 1.6) * 0.05);
  ctx.translate(-hangX, -(railY + S * 0.09 + bh));
  block(ctx, hangX, railY + S * 0.09 + bh, w * 0.33, bh, 52, false);
  ctx.restore();
  glow(ctx, hangX, railY + S * 0.09 + bh * 0.5, S * 0.14, "rgba(255,214,58,0.3)");

  // The guide line it would fall along.
  ctx.save();
  ctx.setLineDash([S * 0.016, S * 0.02]);
  ctx.strokeStyle = "rgba(255,255,255,0.45)";
  ctx.lineWidth = Math.max(2, S * 0.007);
  ctx.beginPath();
  ctx.moveTo(hangX, railY + S * 0.1 + bh);
  ctx.lineTo(hangX, topY - bh * 0.2);
  ctx.stroke();
  ctx.restore();

  // The climber on the very top.
  const C = S * 0.1;
  ctx.fillStyle = "#ffd9b8";
  ctx.beginPath();
  ctx.arc(topX, topY - C * 0.72, C * 0.3, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "#3a2a1e";
  ctx.beginPath();
  ctx.arc(topX, topY - C * 0.86, C * 0.31, Math.PI, TAU);
  ctx.fill();
  ctx.fillStyle = "#231726";
  ctx.beginPath();
  ctx.arc(topX - C * 0.11, topY - C * 0.75, C * 0.042, 0, TAU);
  ctx.arc(topX + C * 0.11, topY - C * 0.75, C * 0.042, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = "#231726";
  ctx.lineWidth = Math.max(1.2, C * 0.04);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(topX, topY - C * 0.64, C * 0.12, 0.3, Math.PI - 0.3);
  ctx.stroke();
  ctx.fillStyle = "#ff6b9a";
  ctx.beginPath();
  ctx.roundRect(topX - C * 0.22, topY - C * 0.44, C * 0.44, C * 0.4, C * 0.12);
  ctx.fill();
  ctx.strokeStyle = "#ffd9b8";
  ctx.lineWidth = C * 0.13;
  ctx.beginPath();
  ctx.moveTo(topX - C * 0.19, topY - C * 0.34);
  ctx.lineTo(topX - C * 0.48, topY - C * 0.72);
  ctx.moveTo(topX + C * 0.19, topY - C * 0.34);
  ctx.lineTo(topX + C * 0.48, topY - C * 0.72);
  ctx.stroke();

  // A star overhead, the thing the tower is reaching for.
  const sy = topY - C * 1.7 - Math.abs(Math.sin(t * 1.2)) * S * 0.014;
  glow(ctx, topX, sy, S * 0.09, "rgba(255,220,110,0.65)");
  ctx.fillStyle = "#ffd23a";
  star(ctx, topX, sy, S * 0.045, S * 0.02, 5);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.8)";
  ctx.lineWidth = Math.max(1.6, S * 0.005);
  star(ctx, topX, sy, S * 0.045, S * 0.02, 5);
  ctx.stroke();

  // The dark band the title sits on.
  const fade = ctx.createLinearGradient(0, h * 0.66, 0, h);
  fade.addColorStop(0, "rgba(10,30,44,0)");
  fade.addColorStop(0.55, "rgba(8,24,38,0.6)");
  fade.addColorStop(1, "rgba(5,16,28,0.92)");
  ctx.fillStyle = fade;
  ctx.fillRect(0, h * 0.66, w, h * 0.34);
};

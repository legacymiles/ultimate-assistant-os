// ---------------------------------------------------------------------------
// Fishing Friends — the arcade poster.
//
// A little red boat on a bright sea at sunset, a line going down into blue
// water, and a shoal of smiling fish — one rainbow one glowing — rising toward
// the hook. The bottom third runs deep blue for the title.
// ---------------------------------------------------------------------------

import type { PosterPainter } from "./types";
import { TAU, glow, hsl } from "../fx";

function smileyFish(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, hue: number, rainbow: boolean, t: number) {
  ctx.save();
  ctx.translate(x, y);
  // Tail.
  ctx.fillStyle = rainbow ? hsl((t * 50) % 360, 90, 62) : hsl(hue, 90, 52);
  ctx.beginPath();
  ctx.moveTo(-r * 0.6, 0);
  ctx.lineTo(-r * 1.25, -r * 0.5);
  ctx.lineTo(-r * 1.25, r * 0.5);
  ctx.closePath();
  ctx.fill();
  // Body.
  let body: CanvasGradient;
  if (rainbow) {
    body = ctx.createLinearGradient(-r, 0, r, 0);
    for (let i = 0; i <= 5; i++) body.addColorStop(i / 5, hsl((i * 60 + t * 40) % 360, 92, 62));
    glow(ctx, 0, 0, r * 2.2, "rgba(255,255,255,0.4)");
  } else {
    body = ctx.createRadialGradient(-r * 0.2, -r * 0.3, r * 0.08, 0, 0, r);
    body.addColorStop(0, hsl(hue, 100, 84));
    body.addColorStop(1, hsl(hue, 88, 46));
  }
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.ellipse(0, 0, r, r * 0.68, 0, 0, TAU);
  ctx.fill();
  // Fin.
  ctx.fillStyle = hsl(hue, 90, 74, 0.9);
  ctx.beginPath();
  ctx.moveTo(-r * 0.1, -r * 0.6);
  ctx.quadraticCurveTo(r * 0.1, -r * 1.05, r * 0.35, -r * 0.52);
  ctx.closePath();
  ctx.fill();
  // Eye and smile.
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(r * 0.42, -r * 0.16, r * 0.2, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "#20101a";
  ctx.beginPath();
  ctx.arc(r * 0.47, -r * 0.16, r * 0.1, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = "rgba(30,16,26,0.7)";
  ctx.lineWidth = Math.max(1.4, r * 0.06);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(r * 0.55, r * 0.1, r * 0.2, -0.5, 0.9);
  ctx.stroke();
  ctx.restore();
}

export const paint: PosterPainter = (ctx, w, h, t) => {
  const S = Math.min(w, h);
  const wl = h * 0.36;

  // Sunset sky.
  const sky = ctx.createLinearGradient(0, 0, 0, wl);
  sky.addColorStop(0, "#9ae0ff");
  sky.addColorStop(0.55, "#ffd9a8");
  sky.addColorStop(1, "#ff9f78");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, wl);
  glow(ctx, w * 0.2, wl * 0.44, S * 0.34, "rgba(255,240,180,0.7)");

  // Clouds.
  ctx.fillStyle = "rgba(255,255,255,0.72)";
  for (let i = 0; i < 3; i++) {
    const cx = w * (0.24 + i * 0.3) + Math.sin(t * 0.3 + i) * S * 0.015;
    const cy = wl * (0.22 + i * 0.16);
    const s = S * (0.05 + i * 0.012);
    ctx.beginPath();
    ctx.arc(cx, cy, s, 0, TAU);
    ctx.arc(cx + s * 0.9, cy + s * 0.1, s * 0.74, 0, TAU);
    ctx.arc(cx - s * 0.84, cy + s * 0.15, s * 0.64, 0, TAU);
    ctx.fill();
  }

  // Sea.
  const sea = ctx.createLinearGradient(0, wl, 0, h);
  sea.addColorStop(0, "#2aa6cf");
  sea.addColorStop(0.45, "#0f6fa8");
  sea.addColorStop(1, "#06385f");
  ctx.fillStyle = sea;
  ctx.fillRect(0, wl, w, h - wl);

  // Sun rays under the water.
  for (let i = 0; i < 4; i++) {
    const x = w * (0.16 + i * 0.22);
    ctx.fillStyle = "rgba(190,240,255,0.07)";
    ctx.beginPath();
    ctx.moveTo(x - w * 0.025, wl);
    ctx.lineTo(x + w * 0.025, wl);
    ctx.lineTo(x + w * 0.09, h);
    ctx.lineTo(x - w * 0.09, h);
    ctx.closePath();
    ctx.fill();
  }

  // Bubbles rising.
  for (let i = 0; i < 12; i++) {
    const bx = w * (0.08 + ((i * 0.13) % 0.88));
    const by = h - ((i * 73 + t * 40) % (h - wl));
    const br = S * (0.006 + (i % 3) * 0.004);
    ctx.strokeStyle = "rgba(255,255,255,0.4)";
    ctx.lineWidth = Math.max(1, br * 0.4);
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, TAU);
    ctx.stroke();
  }

  // The surface line.
  ctx.strokeStyle = "rgba(255,255,255,0.8)";
  ctx.lineWidth = Math.max(2.5, S * 0.009);
  ctx.beginPath();
  for (let x = 0; x <= w; x += w * 0.03) {
    const y = wl + Math.sin(x * 0.025 + t * 1.8) * S * 0.008;
    if (x === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  // The fish, rising toward the hook.
  const hx = w * 0.56;
  smileyFish(ctx, w * 0.26, h * 0.55, S * 0.072, 12, false, t);
  smileyFish(ctx, w * 0.74, h * 0.49, S * 0.062, 200, false, t);
  smileyFish(ctx, w * 0.42, h * 0.68, S * 0.056, 330, false, t);
  smileyFish(ctx, hx - S * 0.02, h * 0.49, S * 0.085, 280, true, t);

  // The line and hook, from the boat down to the rainbow fish.
  ctx.strokeStyle = "rgba(255,255,255,0.85)";
  ctx.lineWidth = Math.max(1.6, S * 0.006);
  ctx.beginPath();
  ctx.moveTo(hx, wl - S * 0.06);
  ctx.quadraticCurveTo(hx + S * 0.02, h * 0.42, hx, h * 0.455);
  ctx.stroke();
  ctx.strokeStyle = "#e8eef6";
  ctx.lineWidth = Math.max(2.4, S * 0.011);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(hx, h * 0.455, S * 0.022, -Math.PI * 0.5, Math.PI * 0.75);
  ctx.stroke();
  glow(ctx, hx, h * 0.455, S * 0.05, "rgba(255,255,255,0.45)");
  ctx.fillStyle = "#ff4d6d";
  ctx.beginPath();
  ctx.arc(hx, h * 0.455 - S * 0.027, S * 0.011, 0, TAU);
  ctx.fill();

  // The boat.
  const bx = w * 0.46;
  const B = S * 0.34;
  ctx.save();
  ctx.translate(bx, wl + Math.sin(t * 1.2) * S * 0.008);
  ctx.rotate(Math.sin(t * 0.9) * 0.03);
  const hull = ctx.createLinearGradient(0, -B * 0.08, 0, B * 0.2);
  hull.addColorStop(0, "#ff8f6b");
  hull.addColorStop(1, "#c14a30");
  ctx.fillStyle = hull;
  ctx.beginPath();
  ctx.moveTo(-B * 0.5, -B * 0.08);
  ctx.quadraticCurveTo(-B * 0.42, B * 0.2, 0, B * 0.2);
  ctx.quadraticCurveTo(B * 0.42, B * 0.2, B * 0.5, -B * 0.08);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.55)";
  ctx.fillRect(-B * 0.46, -B * 0.08, B * 0.92, B * 0.045);
  // Mast and flag.
  ctx.strokeStyle = "#8a5a2a";
  ctx.lineWidth = Math.max(2.4, B * 0.03);
  ctx.beginPath();
  ctx.moveTo(B * 0.2, -B * 0.08);
  ctx.lineTo(B * 0.2, -B * 0.44);
  ctx.stroke();
  ctx.fillStyle = "#ffd23a";
  ctx.beginPath();
  ctx.moveTo(B * 0.2, -B * 0.44);
  ctx.lineTo(B * 0.4, -B * 0.36);
  ctx.lineTo(B * 0.2, -B * 0.28);
  ctx.closePath();
  ctx.fill();
  // A small angler, rod in hand.
  ctx.fillStyle = "#ffd9b8";
  ctx.beginPath();
  ctx.arc(-B * 0.12, -B * 0.26, B * 0.1, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "#3a2a1e";
  ctx.beginPath();
  ctx.arc(-B * 0.12, -B * 0.3, B * 0.105, Math.PI, TAU);
  ctx.fill();
  ctx.fillStyle = "#231726";
  ctx.beginPath();
  ctx.arc(-B * 0.155, -B * 0.27, B * 0.014, 0, TAU);
  ctx.arc(-B * 0.085, -B * 0.27, B * 0.014, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = "#231726";
  ctx.lineWidth = Math.max(1.1, B * 0.013);
  ctx.beginPath();
  ctx.arc(-B * 0.12, -B * 0.23, B * 0.037, 0.3, Math.PI - 0.3);
  ctx.stroke();
  ctx.fillStyle = "#4bbfe0";
  ctx.beginPath();
  ctx.roundRect(-B * 0.2, -B * 0.17, B * 0.16, B * 0.13, B * 0.04);
  ctx.fill();
  // The rod.
  ctx.strokeStyle = "#6b4a28";
  ctx.lineWidth = Math.max(2, B * 0.022);
  ctx.beginPath();
  ctx.moveTo(-B * 0.05, -B * 0.1);
  ctx.lineTo(B * 0.3, -B * 0.3);
  ctx.stroke();
  ctx.restore();

  // The dark band the title sits on.
  const fade = ctx.createLinearGradient(0, h * 0.64, 0, h);
  fade.addColorStop(0, "rgba(4,24,42,0)");
  fade.addColorStop(0.55, "rgba(3,20,36,0.62)");
  fade.addColorStop(1, "rgba(2,13,26,0.92)");
  ctx.fillStyle = fade;
  ctx.fillRect(0, h * 0.64, w, h * 0.36);
};

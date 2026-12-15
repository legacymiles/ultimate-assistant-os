// ---------------------------------------------------------------------------
// Poster: Zoom Zoom.
//
// The game's toy town on a bright morning — blue sky fading to warm cream,
// fluffy clouds, rolling green hills with little red-roofed houses and round
// trees — and the road through it. Barrelling along the road toward the
// camera: the big yellow bus, nose down and bouncing, wheels spinning, speed
// lines and exhaust puffs streaming behind, smiling passengers at the windows.
// A little red fire truck follows further back so the card says "vehicles",
// not just "a bus".
//
// Everything sits in the upper two thirds; the road edge and the grass below it
// are the calm part for the title. t spins the wheels, bounces the bus and
// drifts the clouds; t = 0 is mid-bounce already.
// ---------------------------------------------------------------------------

import type { PosterPainter } from "./types";

const TAU = Math.PI * 2;
const rnd = (i: number): number => {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
const hsl = (h: number, s: number, l: number, a = 1) => `hsl(${h} ${s}% ${l}% / ${a})`;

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

function cloud(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
  ctx.fillStyle = "rgba(255,255,255,0.95)";
  ctx.beginPath();
  ctx.arc(x, y, s * 0.5, 0, TAU);
  ctx.arc(x + s * 0.55, y + s * 0.1, s * 0.38, 0, TAU);
  ctx.arc(x - s * 0.55, y + s * 0.12, s * 0.34, 0, TAU);
  ctx.arc(x + s * 0.2, y - s * 0.25, s * 0.4, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "rgba(170,210,245,0.45)";
  ctx.beginPath();
  ctx.ellipse(x, y + s * 0.38, s * 0.85, s * 0.12, 0, 0, TAU);
  ctx.fill();
}

function wheel(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, spin: number) {
  ctx.fillStyle = "#2c2c3a";
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "#e9eef7";
  ctx.beginPath();
  ctx.arc(x, y, r * 0.55, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = "#9aa3b5";
  ctx.lineWidth = r * 0.12;
  ctx.beginPath();
  for (let i = 0; i < 3; i++) {
    const a = spin + (i / 3) * Math.PI;
    ctx.moveTo(x + Math.cos(a) * r * 0.5, y + Math.sin(a) * r * 0.5);
    ctx.lineTo(x - Math.cos(a) * r * 0.5, y - Math.sin(a) * r * 0.5);
  }
  ctx.stroke();
  ctx.fillStyle = "#ffd54a";
  ctx.beginPath();
  ctx.arc(x, y, r * 0.16, 0, TAU);
  ctx.fill();
}

/** The bus, facing right, wheels resting on y = 0, length L. */
function bus(ctx: CanvasRenderingContext2D, L: number, t: number) {
  const H = L * 0.48;
  const wr = L * 0.11;
  const body = ctx.createLinearGradient(0, -H - wr, 0, -wr * 0.3);
  body.addColorStop(0, hsl(48, 100, 66));
  body.addColorStop(0.5, hsl(45, 98, 56));
  body.addColorStop(1, hsl(38, 95, 44));
  ctx.fillStyle = body;
  ctx.beginPath();
  // Rounded body with a sloped, friendly nose.
  const x0 = -L / 2;
  const x1 = L / 2;
  const top = -H - wr * 0.6;
  const bot = -wr * 0.45;
  ctx.moveTo(x0 + L * 0.06, top);
  ctx.lineTo(x1 - L * 0.12, top);
  ctx.quadraticCurveTo(x1 - L * 0.02, top, x1, top + H * 0.35);
  ctx.lineTo(x1 + L * 0.01, bot - H * 0.1);
  ctx.quadraticCurveTo(x1 + L * 0.01, bot, x1 - L * 0.04, bot);
  ctx.lineTo(x0 + L * 0.04, bot);
  ctx.quadraticCurveTo(x0, bot, x0, bot - H * 0.12);
  ctx.lineTo(x0, top + H * 0.12);
  ctx.quadraticCurveTo(x0, top, x0 + L * 0.06, top);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = hsl(32, 80, 32, 0.6);
  ctx.lineWidth = L * 0.008;
  ctx.stroke();

  // Red stripe and the bumper.
  ctx.fillStyle = "#ff4d5e";
  ctx.fillRect(x0, bot - H * 0.32, L * 1.005, H * 0.08);
  ctx.fillStyle = "#e9eef7";
  roundRect(ctx, x1 - L * 0.06, bot - H * 0.12, L * 0.09, H * 0.12, H * 0.05);
  ctx.fill();
  roundRect(ctx, x0 - L * 0.02, bot - H * 0.12, L * 0.06, H * 0.12, H * 0.05);
  ctx.fill();

  // Windows with passengers.
  const winTop = top + H * 0.14;
  const winH = H * 0.36;
  const glass = ctx.createLinearGradient(0, winTop, 0, winTop + winH);
  glass.addColorStop(0, "#e6fbff");
  glass.addColorStop(1, "#7cc8f0");
  const heads = [18, 350, 135, 265];
  for (let i = 0; i < 4; i++) {
    const wx = x0 + L * 0.06 + i * L * 0.17;
    ctx.fillStyle = glass;
    roundRect(ctx, wx, winTop, L * 0.14, winH, H * 0.06);
    ctx.fill();
    // A round passenger, bobbing.
    const bob = Math.sin(t * 6 + i * 1.3) * H * 0.02;
    ctx.save();
    roundRect(ctx, wx, winTop, L * 0.14, winH, H * 0.06);
    ctx.clip();
    ctx.fillStyle = hsl(heads[i], 85, 62);
    ctx.beginPath();
    ctx.arc(wx + L * 0.07, winTop + winH * 0.85 + bob, L * 0.05, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#24163a";
    ctx.beginPath();
    ctx.arc(wx + L * 0.085, winTop + winH * 0.78 + bob, L * 0.009, 0, TAU);
    ctx.arc(wx + L * 0.105, winTop + winH * 0.78 + bob, L * 0.009, 0, TAU);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = "rgba(255,255,255,0.7)";
    ctx.beginPath();
    ctx.moveTo(wx + L * 0.02, winTop + winH * 0.85);
    ctx.lineTo(wx + L * 0.06, winTop + winH * 0.1);
    ctx.lineTo(wx + L * 0.085, winTop + winH * 0.1);
    ctx.lineTo(wx + L * 0.045, winTop + winH * 0.85);
    ctx.fill();
  }
  // Driver's windscreen, slanted.
  ctx.fillStyle = glass;
  ctx.beginPath();
  ctx.moveTo(x1 - L * 0.14, winTop);
  ctx.lineTo(x1 - L * 0.06, winTop);
  ctx.quadraticCurveTo(x1 - L * 0.015, winTop + winH * 0.2, x1 - L * 0.01, winTop + winH);
  ctx.lineTo(x1 - L * 0.14, winTop + winH);
  ctx.closePath();
  ctx.fill();
  // Door.
  ctx.strokeStyle = hsl(32, 80, 32, 0.55);
  ctx.lineWidth = L * 0.008;
  roundRect(ctx, x1 - L * 0.13, winTop + winH + H * 0.06, L * 0.08, H * 0.38, H * 0.03);
  ctx.stroke();
  // Headlight with a glow.
  const hx = x1 - L * 0.005;
  const hy = bot - H * 0.45;
  const hg = ctx.createRadialGradient(hx, hy, 0, hx, hy, L * 0.16);
  hg.addColorStop(0, "rgba(255,250,200,0.9)");
  hg.addColorStop(1, "rgba(255,250,200,0)");
  ctx.fillStyle = hg;
  ctx.fillRect(hx - L * 0.16, hy - L * 0.16, L * 0.32, L * 0.32);
  ctx.fillStyle = "#fff3a0";
  ctx.beginPath();
  ctx.arc(hx - L * 0.012, hy, L * 0.025, 0, TAU);
  ctx.fill();
  // Gloss across the roof.
  ctx.fillStyle = "rgba(255,255,255,0.45)";
  roundRect(ctx, x0 + L * 0.08, top + H * 0.03, L * 0.7, H * 0.05, H * 0.025);
  ctx.fill();

  const spin = t * 9;
  wheel(ctx, x0 + L * 0.2, -wr * 0.05, wr, spin);
  wheel(ctx, x1 - L * 0.22, -wr * 0.05, wr, spin + 1);
}

function fireTruck(ctx: CanvasRenderingContext2D, L: number, t: number) {
  const H = L * 0.42;
  const wr = L * 0.11;
  const body = ctx.createLinearGradient(0, -H - wr, 0, 0);
  body.addColorStop(0, hsl(2, 90, 62));
  body.addColorStop(1, hsl(358, 85, 40));
  ctx.fillStyle = body;
  roundRect(ctx, -L / 2, -H - wr * 0.4, L * 0.7, H, H * 0.12);
  ctx.fill();
  roundRect(ctx, L * 0.15, -H * 1.2 - wr * 0.4, L * 0.35, H * 1.2, H * 0.18);
  ctx.fill();
  ctx.fillStyle = "#e6fbff";
  roundRect(ctx, L * 0.25, -H * 1.05 - wr * 0.4, L * 0.2, H * 0.42, H * 0.08);
  ctx.fill();
  // Ladder.
  ctx.strokeStyle = "#e9eef7";
  ctx.lineWidth = L * 0.02;
  ctx.beginPath();
  ctx.moveTo(-L * 0.48, -H - wr * 0.55);
  ctx.lineTo(L * 0.12, -H - wr * 0.55);
  for (let i = 0; i < 6; i++) {
    const x = -L * 0.45 + i * L * 0.1;
    ctx.moveTo(x, -H - wr * 0.55);
    ctx.lineTo(x, -H - wr * 0.85);
  }
  ctx.moveTo(-L * 0.48, -H - wr * 0.85);
  ctx.lineTo(L * 0.12, -H - wr * 0.85);
  ctx.stroke();
  // Flashing light.
  const on = Math.sin(t * 8) > 0;
  ctx.fillStyle = on ? "#5ec2ff" : "#ff3355";
  ctx.beginPath();
  ctx.arc(L * 0.3, -H * 1.2 - wr * 0.5, L * 0.04, 0, TAU);
  ctx.fill();
  wheel(ctx, -L * 0.3, -wr * 0.05, wr, t * 9);
  wheel(ctx, L * 0.32, -wr * 0.05, wr, t * 9 + 1);
}

export const paint: PosterPainter = (ctx, w, h, t) => {
  const land = w > h * 1.15;
  const cx = land ? w * 0.58 : w * 0.5;
  const R = Math.min(land ? w * 0.3 : w * 0.4, h * 0.29);
  const big = Math.max(w, h);
  const horizon = h * 0.42;
  const roadY = h * 0.64; // where the bus's wheels touch

  // --- sky ---------------------------------------------------------------------
  const sky = ctx.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, "#3fa9f5");
  sky.addColorStop(0.6, "#aee6ff");
  sky.addColorStop(1, "#fff2cf");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, horizon + 2);
  // Sun with soft rays.
  const sunX = land ? w * 0.86 : w * 0.82;
  const sunY = h * 0.1;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const rg = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, big * 0.7);
  rg.addColorStop(0, "rgba(255,245,200,0.35)");
  rg.addColorStop(1, "rgba(255,245,200,0)");
  ctx.fillStyle = rg;
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU + t * 0.05;
    ctx.beginPath();
    ctx.moveTo(sunX, sunY);
    ctx.arc(sunX, sunY, big * 0.7, a - 0.07, a + 0.07);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  const sg = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, R * 0.42);
  sg.addColorStop(0, "#fffbe0");
  sg.addColorStop(0.55, "#ffe36e");
  sg.addColorStop(1, "rgba(255,210,80,0)");
  ctx.fillStyle = sg;
  ctx.beginPath();
  ctx.arc(sunX, sunY, R * 0.42, 0, TAU);
  ctx.fill();

  for (let i = 0; i < 4; i++) {
    const s = R * (0.35 + rnd(i + 3) * 0.3);
    const span = w + s * 4;
    const x = (((rnd(i * 2.1) * span + t * (8 + i * 4)) % span) + span) % span - s * 2;
    cloud(ctx, x, h * (0.08 + rnd(i * 1.7 + 4) * 0.2), s);
  }

  // --- hills, houses, trees ---------------------------------------------------
  ctx.fillStyle = "#c4efa6";
  ctx.beginPath();
  ctx.moveTo(0, roadY);
  ctx.lineTo(0, horizon);
  ctx.quadraticCurveTo(w * 0.2, horizon - h * 0.08, w * 0.42, horizon - h * 0.01);
  ctx.quadraticCurveTo(w * 0.7, horizon - h * 0.1, w, horizon - h * 0.02);
  ctx.lineTo(w, roadY);
  ctx.closePath();
  ctx.fill();
  // Houses along the far hill.
  const unit = R * 0.22;
  for (let i = 0; i < 5; i++) {
    const x = w * (0.08 + i * 0.21) + rnd(i + 30) * w * 0.05;
    const y = horizon - h * 0.02 + rnd(i + 31) * h * 0.02;
    const hw = unit * (0.9 + rnd(i + 32) * 0.4);
    ctx.fillStyle = i % 2 ? "#fff6e2" : "#ffe7c2";
    ctx.fillRect(x - hw / 2, y - hw * 0.8, hw, hw * 0.8);
    ctx.fillStyle = i % 3 === 1 ? "#5a8bff" : "#ff5a5a";
    ctx.beginPath();
    ctx.moveTo(x - hw * 0.62, y - hw * 0.78);
    ctx.lineTo(x, y - hw * 1.35);
    ctx.lineTo(x + hw * 0.62, y - hw * 0.78);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#7cc8f0";
    ctx.fillRect(x - hw * 0.15, y - hw * 0.6, hw * 0.3, hw * 0.25);
  }
  const ng = ctx.createLinearGradient(0, horizon, 0, roadY);
  ng.addColorStop(0, "#86da68");
  ng.addColorStop(1, "#4fae3d");
  ctx.fillStyle = ng;
  ctx.beginPath();
  ctx.moveTo(0, roadY);
  ctx.lineTo(0, horizon + h * 0.06);
  ctx.quadraticCurveTo(w * 0.35, horizon - h * 0.02, w * 0.6, horizon + h * 0.05);
  ctx.quadraticCurveTo(w * 0.85, horizon + h * 0.1, w, horizon + h * 0.03);
  ctx.lineTo(w, roadY);
  ctx.closePath();
  ctx.fill();
  // Round lollipop trees.
  for (let i = 0; i < 5; i++) {
    const x = w * (0.04 + i * 0.23) + rnd(i + 50) * w * 0.06;
    const y = horizon + h * (0.07 + rnd(i + 51) * 0.04);
    const s = R * (0.12 + rnd(i + 52) * 0.06);
    ctx.fillStyle = "#8a5a3c";
    ctx.fillRect(x - s * 0.12, y - s * 0.2, s * 0.24, s * 0.9);
    const tg = ctx.createRadialGradient(x - s * 0.3, y - s * 0.9, s * 0.1, x, y - s * 0.6, s);
    tg.addColorStop(0, "#b6f590");
    tg.addColorStop(1, "#3f9e3a");
    ctx.fillStyle = tg;
    ctx.beginPath();
    ctx.arc(x, y - s * 0.6, s * 0.75, 0, TAU);
    ctx.fill();
  }

  // --- the road ------------------------------------------------------------
  const roadTop = roadY - R * 0.42;
  const rgd = ctx.createLinearGradient(0, roadTop, 0, roadY + R * 0.3);
  rgd.addColorStop(0, "#7a8296");
  rgd.addColorStop(1, "#4f5668");
  ctx.fillStyle = "#dcc9a6";
  ctx.fillRect(0, roadTop - R * 0.05, w, R * 0.05);
  ctx.fillStyle = rgd;
  ctx.fillRect(0, roadTop, w, roadY + R * 0.3 - roadTop);
  // Dashes rushing past.
  ctx.fillStyle = "#fff6c8";
  const dash = R * 0.36;
  const off = ((t * R * 3) % (dash * 2) + dash * 2) % (dash * 2);
  for (let x = -dash * 2 + -off; x < w + dash; x += dash * 2) {
    ctx.fillRect(x, roadY - R * 0.08, dash, R * 0.05);
  }
  ctx.fillStyle = "#6fcf55";
  ctx.fillRect(0, roadY + R * 0.3, w, h - roadY - R * 0.3);

  // --- the fire truck, further back ------------------------------------------
  // Only on a wide card: on a tall one the bus fills the road on its own.
  const truckX = cx - R * 1.75;
  if (land) {
    ctx.save();
    ctx.translate(truckX, roadY - R * 0.28 + Math.abs(Math.sin(t * 7 + 1)) * -R * 0.015);
    ctx.fillStyle = "rgba(30,30,50,0.25)";
    ctx.beginPath();
    ctx.ellipse(0, 0, R * 0.42, R * 0.05, 0, 0, TAU);
    ctx.fill();
    fireTruck(ctx, R * 0.78, t);
    ctx.restore();
  }

  // --- the bus ---------------------------------------------------------------
  const L = R * 2.15;
  const bx = cx + R * (land ? 0.2 : 0.15);
  // Speed lines and puffs behind it.
  ctx.strokeStyle = "rgba(255,255,255,0.85)";
  ctx.lineCap = "round";
  ctx.lineWidth = Math.max(2, R * 0.03);
  ctx.beginPath();
  for (let i = 0; i < 5; i++) {
    const y = roadY - L * 0.1 - i * L * 0.09;
    const x = bx - L * 0.56 - rnd(i + 60) * R * 0.2;
    const len = R * (0.3 + rnd(i + 61) * 0.35) * (0.85 + 0.15 * Math.sin(t * 8 + i));
    ctx.moveTo(x, y);
    ctx.lineTo(x - len, y);
  }
  ctx.stroke();
  for (let i = 0; i < 4; i++) {
    const p = (((t * 1.4 + i / 4) % 1) + 1) % 1;
    const r = R * (0.06 + p * 0.12);
    ctx.fillStyle = `rgba(255,255,255,${0.75 * (1 - p)})`;
    ctx.beginPath();
    ctx.arc(bx - L * 0.52 - p * R * 0.7, roadY - R * 0.1 - p * R * 0.25, r, 0, TAU);
    ctx.fill();
  }
  ctx.fillStyle = "rgba(30,30,50,0.3)";
  ctx.beginPath();
  ctx.ellipse(bx, roadY + R * 0.02, L * 0.52, R * 0.07, 0, 0, TAU);
  ctx.fill();
  ctx.save();
  const bounce = Math.abs(Math.sin(t * 5)) * R * 0.03;
  ctx.translate(bx, roadY - bounce);
  ctx.rotate(-0.04 + Math.sin(t * 5) * 0.012);
  bus(ctx, L, t);
  ctx.restore();

  // A "beep beep" pair of rings off the nose.
  ctx.strokeStyle = "rgba(255,255,255,0.9)";
  ctx.lineWidth = Math.max(2, R * 0.03);
  for (let k = 0; k < 2; k++) {
    const r = R * (0.16 + k * 0.12);
    ctx.beginPath();
    ctx.arc(bx + L * 0.52, roadY - L * 0.32, r, -0.7, 0.4);
    ctx.stroke();
  }

  // --- calm bottom, vignette -----------------------------------------------
  const shade = ctx.createLinearGradient(0, h * 0.6, 0, h);
  shade.addColorStop(0, "rgba(10,40,20,0)");
  shade.addColorStop(0.45, "rgba(10,40,20,0.55)");
  shade.addColorStop(1, "rgba(6,26,14,0.9)");
  ctx.fillStyle = shade;
  ctx.fillRect(0, h * 0.6, w, h * 0.4);
  const v = ctx.createRadialGradient(cx, h * 0.42, Math.min(w, h) * 0.4, cx, h * 0.42, big * 0.85);
  v.addColorStop(0, "rgba(0,30,60,0)");
  v.addColorStop(1, "rgba(0,30,60,0.3)");
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, w, h);
};

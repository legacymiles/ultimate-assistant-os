// ---------------------------------------------------------------------------
// Poster: Message Friends.
//
// A big glossy toy phone tipped towards the viewer on a bright aqua sky, its
// screen full of candy chat bubbles — a heart, a star, typing dots — and Bear
// leaning in from the right with a wave, as if the message just arrived.
// Hearts float up out of the screen; light rays fan from the top corner.
//
// Nothing here is text: the bubbles hold pictures and dots, because the poster
// must read to a child who cannot read. Bear is drawn locally (not imported
// from the game) so the arcade shelf never pulls the whole game in just to
// paint its card. Positions come from a fixed hash: t = 0 is a finished
// picture, t only bobs, waves and floats. The bottom 34% darkens for the title.
// ---------------------------------------------------------------------------

import type { PosterPainter } from "./types";

const TAU = Math.PI * 2;
const rnd = (i: number): number => {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const k = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + k, y);
  ctx.arcTo(x + w, y, x + w, y + h, k);
  ctx.arcTo(x + w, y + h, x, y + h, k);
  ctx.arcTo(x, y + h, x, y, k);
  ctx.arcTo(x, y, x + w, y, k);
  ctx.closePath();
}

function circle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string | CanvasGradient): void {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
}

function heartPath(ctx: CanvasRenderingContext2D, x: number, y: number, s: number): void {
  const k = s / 2;
  ctx.beginPath();
  ctx.moveTo(x, y + k * 0.9);
  ctx.bezierCurveTo(x - k * 1.6, y - k * 0.2, x - k * 0.7, y - k * 1.4, x, y - k * 0.5);
  ctx.bezierCurveTo(x + k * 0.7, y - k * 1.4, x + k * 1.6, y - k * 0.2, x, y + k * 0.9);
  ctx.closePath();
}

function starPath(ctx: CanvasRenderingContext2D, x: number, y: number, outer: number, inner: number): void {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? inner : outer;
    const a = (i / 10) * TAU - Math.PI / 2;
    if (i === 0) ctx.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
    else ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
  }
  ctx.closePath();
}

function sparkle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, alpha: number): void {
  ctx.fillStyle = `rgba(255,255,255,${alpha})`;
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.quadraticCurveTo(x, y, x, y + r);
  ctx.quadraticCurveTo(x, y, x - r, y);
  ctx.quadraticCurveTo(x, y, x, y - r);
  ctx.fill();
}

/** A chat bubble with a glossy top and a messenger tail. */
function bubble(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, mine: boolean): void {
  const top = mine ? "hsl(200 95% 64%)" : "#ffffff";
  const bottom = mine ? "hsl(232 88% 54%)" : "hsl(28 80% 88%)";
  ctx.fillStyle = "rgba(10,10,50,0.25)";
  rr(ctx, x, y + h * 0.08, w, h, h * 0.45);
  ctx.fill();
  circle(ctx, mine ? x + w - 4 : x + 4, y + h - 6, h * 0.16, bottom);
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, top);
  g.addColorStop(1, bottom);
  ctx.fillStyle = g;
  rr(ctx, x, y, w, h, h * 0.45);
  ctx.fill();
  ctx.fillStyle = mine ? "rgba(255,255,255,0.28)" : "rgba(255,255,255,0.7)";
  rr(ctx, x + 5, y + 3, w - 10, h * 0.4, h * 0.3);
  ctx.fill();
}

function bear(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, t: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(r / 50, r / 50);
  ctx.fillStyle = "rgba(10,10,50,0.3)";
  ctx.beginPath();
  ctx.ellipse(4, 46, 40, 8, 0, 0, TAU);
  ctx.fill();
  for (const sx of [-1, 1]) {
    circle(ctx, sx * 30, -30, 15, "#8a5228");
    circle(ctx, sx * 30, -30, 8, "#e8b07a");
  }
  const head = ctx.createRadialGradient(-14, -14, 4, 0, 2, 42);
  head.addColorStop(0, "#d6a066");
  head.addColorStop(1, "#7a4520");
  circle(ctx, 0, 2, 40, head);
  ctx.fillStyle = "#f3d2a6";
  ctx.beginPath();
  ctx.ellipse(0, 17, 20, 15, 0, 0, TAU);
  ctx.fill();
  const blink = (t % 3.7) < 0.13 ? 0.15 : 1;
  for (const ex of [-15, 15]) {
    ctx.save();
    ctx.translate(ex, -8);
    ctx.scale(1, blink);
    circle(ctx, 0, 0, 5.5, "#1d1530");
    circle(ctx, -1.6, -2, 2, "#ffffff");
    ctx.restore();
  }
  ctx.fillStyle = "#3a2010";
  ctx.beginPath();
  ctx.ellipse(0, 9, 8.5, 6, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "#7a1f2a";
  ctx.beginPath();
  ctx.ellipse(0, 24, 7, 6, 0, 0, TAU);
  ctx.fill();
  circle(ctx, 0, 27, 4, "#ff7b93");
  circle(ctx, -26, 10, 6, "rgba(255,110,150,0.45)");
  circle(ctx, 26, 10, 6, "rgba(255,110,150,0.45)");
  ctx.fillStyle = "rgba(255,255,255,0.55)";
  ctx.beginPath();
  ctx.ellipse(-16, -22, 10, 5, -0.5, 0, TAU);
  ctx.fill();
  // A waving paw.
  ctx.save();
  ctx.translate(46, 22);
  ctx.rotate(-0.5 + Math.sin(t * 5) * 0.35);
  ctx.fillStyle = "#9a5c2c";
  rr(ctx, -10, -40, 20, 44, 10);
  ctx.fill();
  circle(ctx, 0, -40, 13, "#a8662f");
  circle(ctx, 0, -38, 6, "#f3d2a6");
  ctx.restore();
  ctx.restore();
}

export const paint: PosterPainter = (ctx, w, h, t) => {
  const m = Math.min(w, h);

  // Sky: bright aqua at the top, deep blue-violet below.
  const sky = ctx.createLinearGradient(0, 0, w * 0.3, h);
  sky.addColorStop(0, "hsl(185 85% 62%)");
  sky.addColorStop(0.5, "hsl(200 80% 42%)");
  sky.addColorStop(1, "hsl(240 60% 18%)");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Light rays fanning from the top-left corner.
  ctx.save();
  ctx.translate(w * 0.05, -h * 0.05);
  ctx.rotate(Math.sin(t * 0.3) * 0.04);
  for (let i = 0; i < 7; i++) {
    const a = 0.25 + i * 0.2;
    ctx.fillStyle = `rgba(255,255,240,${0.05 + (i % 2) * 0.04})`;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a - 0.05) * w * 1.6, Math.sin(a - 0.05) * w * 1.6);
    ctx.lineTo(Math.cos(a + 0.05) * w * 1.6, Math.sin(a + 0.05) * w * 1.6);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Soft bokeh.
  for (let i = 0; i < 9; i++) {
    const x = rnd(i) * w;
    const y = rnd(i + 20) * h * 0.7;
    const r = m * (0.05 + rnd(i + 40) * 0.08);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, "rgba(255,255,255,0.22)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
  }

  // The phone, tipped and bobbing.
  const pw = m * 0.48;
  const ph = pw * 1.75;
  const px = w * 0.38;
  const py = h * 0.44 + Math.sin(t * 1.6) * m * 0.01;
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(-0.16);
  ctx.fillStyle = "rgba(5,5,40,0.35)";
  rr(ctx, -pw / 2 + pw * 0.05, -ph / 2 + pw * 0.08, pw, ph, pw * 0.16);
  ctx.fill();
  const body = ctx.createLinearGradient(-pw / 2, -ph / 2, pw / 2, ph / 2);
  body.addColorStop(0, "hsl(330 90% 72%)");
  body.addColorStop(1, "hsl(285 75% 45%)");
  ctx.fillStyle = body;
  rr(ctx, -pw / 2, -ph / 2, pw, ph, pw * 0.16);
  ctx.fill();
  const sw = pw * 0.86;
  const sh = ph * 0.86;
  const screen = ctx.createLinearGradient(0, -sh / 2, 0, sh / 2);
  screen.addColorStop(0, "hsl(28 70% 42%)");
  screen.addColorStop(1, "hsl(10 70% 24%)");
  ctx.fillStyle = screen;
  rr(ctx, -sw / 2, -sh / 2, sw, sh, pw * 0.1);
  ctx.fill();
  // Bubbles on the screen: a heart sticker, a picture bubble, typing dots.
  const bh = sh * 0.13;
  bubble(ctx, -sw * 0.42, -sh * 0.4, sw * 0.6, bh, false);
  for (let i = 0; i < 3; i++) circle(ctx, -sw * 0.28 + i * bh * 0.55, -sh * 0.4 + bh / 2 - Math.abs(Math.sin(t * 6 - i * 0.7)) * bh * 0.12, bh * 0.14, "hsl(28 70% 50%)");
  bubble(ctx, -sw * 0.1, -sh * 0.2, sw * 0.52, bh * 1.1, true);
  ctx.fillStyle = "#fff6a0";
  starPath(ctx, -sw * 0.1 + bh * 0.62, -sh * 0.2 + bh * 0.55, bh * 0.4, bh * 0.18);
  ctx.fill();
  for (let i = 0; i < 3; i++) circle(ctx, sw * 0.07 + i * bh * 0.42, -sh * 0.2 + bh * 0.55, bh * 0.12, "rgba(255,255,255,0.85)");
  const hb = 1 + Math.sin(t * 5) * 0.06;
  ctx.save();
  ctx.translate(-sw * 0.18, sh * 0.12);
  ctx.scale(hb, hb);
  const hg = ctx.createRadialGradient(-bh * 0.3, -bh * 0.3, 2, 0, 0, bh * 1.4);
  hg.addColorStop(0, "#ffa3b8");
  hg.addColorStop(1, "#d9113d");
  ctx.fillStyle = hg;
  heartPath(ctx, 0, 0, bh * 2.4);
  ctx.fill();
  ctx.restore();
  bubble(ctx, -sw * 0.05, sh * 0.27, sw * 0.47, bh, true);
  for (let i = 0; i < 3; i++) circle(ctx, sw * 0.07 + i * bh * 0.45, sh * 0.27 + bh / 2, bh * 0.13, "rgba(255,255,255,0.9)");
  // Glass sheen across the phone.
  ctx.fillStyle = "rgba(255,255,255,0.12)";
  ctx.beginPath();
  ctx.moveTo(-pw / 2, -ph * 0.2);
  ctx.lineTo(pw / 2, -ph * 0.45);
  ctx.lineTo(pw / 2, -ph * 0.3);
  ctx.lineTo(-pw / 2, -ph * 0.05);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Bear leans in from the right, waving.
  bear(ctx, w * 0.74, h * 0.38 + Math.sin(t * 2) * m * 0.012, m * 0.2, t);

  // Hearts floating up out of the screen.
  for (let i = 0; i < 7; i++) {
    const k = (rnd(i + 60) + t * 0.12) % 1;
    const x = px + (rnd(i + 70) - 0.3) * m * 0.6 + Math.sin(t * 2 + i) * m * 0.02;
    const y = py - k * h * 0.5;
    const s = m * (0.03 + rnd(i + 80) * 0.035);
    ctx.globalAlpha = Math.min(1, (1 - k) * 1.6);
    ctx.fillStyle = i % 2 ? "#ff6f91" : "#ffd23a";
    if (i % 3 === 0) starPath(ctx, x, y, s * 0.6, s * 0.26);
    else heartPath(ctx, x, y, s);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  for (let i = 0; i < 10; i++) {
    const a = 0.4 + 0.6 * Math.abs(Math.sin(t * 2 + i));
    sparkle(ctx, rnd(i + 90) * w, rnd(i + 100) * h * 0.62, m * (0.01 + rnd(i + 110) * 0.016), a);
  }

  // Calm, darker bottom 34% for the title.
  const fade = ctx.createLinearGradient(0, h * 0.62, 0, h);
  fade.addColorStop(0, "rgba(10,8,40,0)");
  fade.addColorStop(0.3, "rgba(10,8,40,0.55)");
  fade.addColorStop(1, "rgba(8,6,30,0.9)");
  ctx.fillStyle = fade;
  ctx.fillRect(0, h * 0.62, w, h * 0.38);
};

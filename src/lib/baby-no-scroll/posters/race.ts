// ---------------------------------------------------------------------------
// Poster: Race to the Finish.
//
// A sunny meadow seen from low down: a winding road starts wide at the bottom
// of the card and snakes away to a chequered finish arch on the horizon, with
// a giant golden crown floating over the arch in a halo of light. Zooming up
// the road, big and close, a chunky cute red cartoon car — round cab, huge
// wheels, a helmeted little driver, speed lines and dust puffs behind it — and
// confetti already in the air, because the finish is right there.
//
// The road is one sampled curve (a cubic from the near corner to the arch)
// whose width shrinks with distance, filled as a polygon: it reads as depth
// for a few dozen points. The car sits ON that curve at a fixed spot, tilted to
// its slope. t bounces the car, spins the wheels, bobs the crown and drifts
// the confetti; t = 0 is mid-zoom.
// ---------------------------------------------------------------------------

import type { PosterPainter } from "./types";

const TAU = Math.PI * 2;
const rnd = (i: number): number => {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
const hsl = (h: number, s: number, l: number, a = 1) => `hsl(${h} ${s}% ${l}% / ${a})`;
const CONFETTI = [350, 18, 46, 135, 195, 265, 300];

type Pt = [number, number];

function bez(p0: Pt, p1: Pt, p2: Pt, p3: Pt, u: number): Pt {
  const v = 1 - u;
  const a = v * v * v;
  const b = 3 * v * v * u;
  const c = 3 * v * u * u;
  const d = u * u * u;
  return [a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]];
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

function crown(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, rot: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  const g = ctx.createLinearGradient(0, -s, 0, s * 0.45);
  g.addColorStop(0, "#fff6c0");
  g.addColorStop(0.45, "#ffcc33");
  g.addColorStop(1, "#c97c06");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(-s, s * 0.45);
  ctx.lineTo(-s * 1.1, -s * 0.6);
  ctx.lineTo(-s * 0.52, -s * 0.08);
  ctx.lineTo(0, -s * 0.95);
  ctx.lineTo(s * 0.52, -s * 0.08);
  ctx.lineTo(s * 1.1, -s * 0.6);
  ctx.lineTo(s, s * 0.45);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "#9c5a05";
  ctx.lineWidth = s * 0.05;
  ctx.lineJoin = "round";
  ctx.stroke();
  // Band.
  const band = ctx.createLinearGradient(0, s * 0.15, 0, s * 0.45);
  band.addColorStop(0, "#ffe27a");
  band.addColorStop(1, "#d48a0a");
  ctx.fillStyle = band;
  ctx.fillRect(-s, s * 0.17, s * 2, s * 0.28);
  // Jewels.
  ctx.fillStyle = "#ff3d6e";
  ctx.beginPath();
  ctx.arc(0, s * 0.31, s * 0.11, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "#3dc6ff";
  ctx.beginPath();
  ctx.arc(-s * 0.55, s * 0.31, s * 0.08, 0, TAU);
  ctx.arc(s * 0.55, s * 0.31, s * 0.08, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "#fff8d8";
  ctx.beginPath();
  for (const [px, py] of [
    [-1.1, -0.6],
    [0, -0.95],
    [1.1, -0.6],
  ]) {
    ctx.moveTo(px * s + s * 0.11, py * s);
    ctx.arc(px * s, py * s, s * 0.11, 0, TAU);
  }
  ctx.fill();
  // Shine.
  ctx.fillStyle = "rgba(255,255,255,0.6)";
  ctx.beginPath();
  ctx.moveTo(-s * 0.75, s * 0.1);
  ctx.lineTo(-s * 0.82, -s * 0.3);
  ctx.lineTo(-s * 0.62, -s * 0.05);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** The red car, side view facing right, wheels resting on y = 0, length L. */
function car(ctx: CanvasRenderingContext2D, L: number, t: number) {
  const wr = L * 0.17;
  // Body: a chunky rounded tub.
  const body = ctx.createLinearGradient(0, -L * 0.5, 0, 0);
  body.addColorStop(0, hsl(4, 100, 66));
  body.addColorStop(0.55, hsl(358, 90, 52));
  body.addColorStop(1, hsl(352, 85, 34));
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(-L * 0.5, -wr * 0.6);
  ctx.quadraticCurveTo(-L * 0.54, -L * 0.3, -L * 0.36, -L * 0.33);
  ctx.lineTo(L * 0.26, -L * 0.31);
  ctx.quadraticCurveTo(L * 0.52, -L * 0.28, L * 0.52, -wr * 0.75);
  ctx.quadraticCurveTo(L * 0.52, -wr * 0.2, L * 0.4, -wr * 0.2);
  ctx.lineTo(-L * 0.42, -wr * 0.2);
  ctx.quadraticCurveTo(-L * 0.5, -wr * 0.2, -L * 0.5, -wr * 0.6);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = hsl(350, 80, 28, 0.6);
  ctx.lineWidth = L * 0.012;
  ctx.stroke();
  // Spoiler.
  ctx.fillStyle = hsl(352, 85, 40);
  ctx.beginPath();
  ctx.moveTo(-L * 0.46, -L * 0.32);
  ctx.lineTo(-L * 0.5, -L * 0.46);
  ctx.lineTo(-L * 0.3, -L * 0.46);
  ctx.lineTo(-L * 0.36, -L * 0.32);
  ctx.closePath();
  ctx.fill();
  // White racing stripe and a number disc (a shape, not text).
  ctx.fillStyle = "rgba(255,255,255,0.9)";
  ctx.fillRect(-L * 0.46, -L * 0.2, L * 0.94, L * 0.035);
  ctx.beginPath();
  ctx.arc(-L * 0.12, -L * 0.17, L * 0.085, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "#ffcc33";
  sparkle(ctx, -L * 0.12, -L * 0.17, L * 0.06, "#ffcc33");

  // The bubble cab with a helmeted driver.
  const cab = ctx.createLinearGradient(0, -L * 0.62, 0, -L * 0.3);
  cab.addColorStop(0, "rgba(230,250,255,0.95)");
  cab.addColorStop(1, "rgba(120,200,240,0.9)");
  ctx.fillStyle = cab;
  ctx.beginPath();
  ctx.moveTo(-L * 0.2, -L * 0.31);
  ctx.quadraticCurveTo(-L * 0.18, -L * 0.64, L * 0.08, -L * 0.62);
  ctx.quadraticCurveTo(L * 0.26, -L * 0.6, L * 0.3, -L * 0.31);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = hsl(352, 85, 36);
  ctx.lineWidth = L * 0.022;
  ctx.stroke();
  // Driver: a round helmet and a happy face looking ahead.
  const hx = L * 0.04;
  const hy = -L * 0.43;
  const hr = L * 0.1;
  ctx.fillStyle = "#ffd2a8";
  ctx.beginPath();
  ctx.arc(hx + hr * 0.15, hy + hr * 0.15, hr * 0.85, 0, TAU);
  ctx.fill();
  const helm = ctx.createRadialGradient(hx - hr * 0.3, hy - hr * 0.5, hr * 0.1, hx, hy, hr * 1.2);
  helm.addColorStop(0, "#fff8c0");
  helm.addColorStop(1, "#ffb300");
  ctx.fillStyle = helm;
  ctx.beginPath();
  ctx.arc(hx, hy - hr * 0.1, hr * 1.05, Math.PI * 0.95, Math.PI * 0.05 + TAU, false);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#24163a";
  ctx.beginPath();
  ctx.arc(hx + hr * 0.45, hy + hr * 0.1, hr * 0.12, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = "#24163a";
  ctx.lineWidth = hr * 0.12;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(hx + hr * 0.35, hy + hr * 0.4, hr * 0.25, 0.2, 1.6);
  ctx.stroke();
  // Cab glare.
  ctx.fillStyle = "rgba(255,255,255,0.7)";
  ctx.beginPath();
  ctx.ellipse(L * 0.2, -L * 0.5, L * 0.025, L * 0.08, 0.6, 0, TAU);
  ctx.fill();

  // Headlight and body gloss.
  const hg = ctx.createRadialGradient(L * 0.5, -L * 0.2, 0, L * 0.5, -L * 0.2, L * 0.2);
  hg.addColorStop(0, "rgba(255,250,200,0.9)");
  hg.addColorStop(1, "rgba(255,250,200,0)");
  ctx.fillStyle = hg;
  ctx.fillRect(L * 0.3, -L * 0.4, L * 0.4, L * 0.4);
  ctx.fillStyle = "#fff6b0";
  ctx.beginPath();
  ctx.ellipse(L * 0.49, -L * 0.2, L * 0.03, L * 0.045, 0, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.55)";
  ctx.beginPath();
  ctx.ellipse(L * 0.32, -L * 0.27, L * 0.12, L * 0.022, -0.05, 0, TAU);
  ctx.ellipse(-L * 0.34, -L * 0.28, L * 0.08, L * 0.02, 0.1, 0, TAU);
  ctx.fill();

  // Big chunky wheels.
  const spin = t * 12;
  for (const x of [-L * 0.3, L * 0.3]) {
    ctx.fillStyle = "#26232f";
    ctx.beginPath();
    ctx.arc(x, -wr, wr, 0, TAU);
    ctx.fill();
    const rim = ctx.createRadialGradient(x - wr * 0.2, -wr * 1.2, wr * 0.05, x, -wr, wr * 0.6);
    rim.addColorStop(0, "#ffffff");
    rim.addColorStop(1, "#b9c2d6");
    ctx.fillStyle = rim;
    ctx.beginPath();
    ctx.arc(x, -wr, wr * 0.56, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = "#8a93a8";
    ctx.lineWidth = wr * 0.12;
    ctx.beginPath();
    for (let i = 0; i < 3; i++) {
      const a = spin + (i / 3) * Math.PI;
      ctx.moveTo(x + Math.cos(a) * wr * 0.5, -wr + Math.sin(a) * wr * 0.5);
      ctx.lineTo(x - Math.cos(a) * wr * 0.5, -wr - Math.sin(a) * wr * 0.5);
    }
    ctx.stroke();
    ctx.fillStyle = "#ff3d4e";
    ctx.beginPath();
    ctx.arc(x, -wr, wr * 0.17, 0, TAU);
    ctx.fill();
  }
}

export const paint: PosterPainter = (ctx, w, h, t) => {
  const land = w > h * 1.15;
  const R = Math.min(land ? w * 0.3 : w * 0.4, h * 0.29);
  const big = Math.max(w, h);
  const horizon = h * (land ? 0.42 : 0.36);

  // --- sky ---------------------------------------------------------------------
  const sky = ctx.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, "#3aa8ff");
  sky.addColorStop(0.65, "#a8e2ff");
  sky.addColorStop(1, "#fff1c4");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, horizon + 4);

  // The finish and crown: placed first because the light comes from them.
  const ax = land ? w * 0.8 : w * 0.72;
  const ay = horizon + h * 0.015;
  const aw = R * 0.62;
  const ah = aw * 0.78;
  const crownY = ay - ah - aw * 0.62 + Math.sin(t * 1.6) * R * 0.04;
  const crownS = aw * 0.55;

  // Crown halo rays.
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const len = big * 1.0;
  const rg = ctx.createRadialGradient(ax, crownY, 0, ax, crownY, len);
  rg.addColorStop(0, "rgba(255,240,170,0.5)");
  rg.addColorStop(0.5, "rgba(255,240,170,0.08)");
  rg.addColorStop(1, "rgba(255,240,170,0)");
  ctx.fillStyle = rg;
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * TAU + t * 0.1;
    ctx.beginPath();
    ctx.moveTo(ax, crownY);
    ctx.arc(ax, crownY, len, a - 0.07, a + 0.07);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Clouds.
  for (let i = 0; i < 3; i++) {
    const s = R * (0.3 + rnd(i + 5) * 0.2);
    const span = w + s * 4;
    const x = (((rnd(i * 2.9 + 1) * span + t * (7 + i * 3)) % span) + span) % span - s * 2;
    const y = h * (0.06 + rnd(i * 1.3 + 2) * 0.16);
    ctx.fillStyle = "rgba(255,255,255,0.92)";
    ctx.beginPath();
    ctx.arc(x, y, s * 0.45, 0, TAU);
    ctx.arc(x + s * 0.5, y + s * 0.1, s * 0.34, 0, TAU);
    ctx.arc(x - s * 0.5, y + s * 0.12, s * 0.3, 0, TAU);
    ctx.fill();
  }

  // --- meadow ------------------------------------------------------------------
  ctx.fillStyle = "#a8e07c";
  ctx.beginPath();
  ctx.moveTo(0, h);
  ctx.lineTo(0, horizon - h * 0.01);
  ctx.quadraticCurveTo(w * 0.25, horizon - h * 0.07, w * 0.5, horizon - h * 0.01);
  ctx.quadraticCurveTo(w * 0.75, horizon - h * 0.06, w, horizon);
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fill();
  const mg = ctx.createLinearGradient(0, horizon, 0, h);
  mg.addColorStop(0, "#7fd05a");
  mg.addColorStop(1, "#3e8e2c");
  ctx.fillStyle = mg;
  ctx.beginPath();
  ctx.moveTo(0, h);
  ctx.lineTo(0, horizon + h * 0.04);
  ctx.quadraticCurveTo(w * 0.4, horizon + h * 0.0, w * 0.7, horizon + h * 0.05);
  ctx.quadraticCurveTo(w * 0.9, horizon + h * 0.08, w, horizon + h * 0.04);
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fill();
  // Flowers dotted across the grass, smaller with distance.
  ctx.beginPath();
  for (let i = 0; i < 26; i++) {
    const d = rnd(i * 1.7 + 3);
    const x = rnd(i * 3.1 + 1) * w;
    const y = horizon + h * 0.05 + d * d * h * 0.5;
    const r = R * (0.015 + d * 0.035);
    ctx.moveTo(x + r, y);
    ctx.arc(x, y, r, 0, TAU);
  }
  ctx.fillStyle = "#fff4f8";
  ctx.fill();
  ctx.beginPath();
  for (let i = 0; i < 14; i++) {
    const d = rnd(i * 2.3 + 9);
    const x = rnd(i * 4.1 + 6) * w;
    const y = horizon + h * 0.05 + d * d * h * 0.5;
    const r = R * (0.015 + d * 0.035);
    ctx.moveTo(x + r, y);
    ctx.arc(x, y, r, 0, TAU);
  }
  ctx.fillStyle = "#ffd23f";
  ctx.fill();

  // --- the winding road ----------------------------------------------------
  const p0: Pt = [land ? w * 0.2 : w * 0.3, h * 1.04];
  const p1: Pt = [land ? w * 0.75 : w * 0.95, h * 0.72];
  const p2: Pt = [land ? w * 0.3 : w * 0.1, horizon + h * 0.12];
  const p3: Pt = [ax, ay];
  const N = 28;
  const wNear = land ? w * 0.36 : w * 0.62;
  const wFar = aw * 0.8;
  const left: Pt[] = [];
  const right: Pt[] = [];
  const mid: Pt[] = [];
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const [x, y] = bez(p0, p1, p2, p3, u);
    const [x2, y2] = bez(p0, p1, p2, p3, Math.min(1, u + 0.01));
    const [x1, y1] = bez(p0, p1, p2, p3, Math.max(0, u - 0.01));
    const dx = x2 - x1;
    const dy = y2 - y1;
    const l = Math.hypot(dx, dy) || 1;
    // Perspective: width eases from near to far, and the road is seen from low
    // so its sideways extent is mostly horizontal.
    const half = (wNear + (wFar - wNear) * Math.pow(u, 0.6)) / 2;
    const nx = -dy / l;
    const ny = (dx / l) * 0.35;
    left.push([x + nx * half, y + ny * half]);
    right.push([x - nx * half, y - ny * half]);
    mid.push([x, y]);
  }
  // Verge, then asphalt.
  const path = (grow: number) => {
    ctx.beginPath();
    ctx.moveTo(left[0][0] + (left[0][0] - mid[0][0]) * grow, left[0][1]);
    for (let i = 1; i <= N; i++) ctx.lineTo(left[i][0] + (left[i][0] - mid[i][0]) * grow, left[i][1] + (left[i][1] - mid[i][1]) * grow);
    for (let i = N; i >= 0; i--) ctx.lineTo(right[i][0] + (right[i][0] - mid[i][0]) * grow, right[i][1] + (right[i][1] - mid[i][1]) * grow);
    ctx.closePath();
  };
  ctx.fillStyle = "#f5f1e6";
  path(0.12);
  ctx.fill();
  const asphalt = ctx.createLinearGradient(0, horizon, 0, h);
  asphalt.addColorStop(0, "#8d8fae");
  asphalt.addColorStop(1, "#555874");
  ctx.fillStyle = asphalt;
  path(0);
  ctx.fill();
  // Red-and-white kerb blocks along the near edges.
  for (let i = 0; i < N; i += 1) {
    if (i % 2) continue;
    ctx.fillStyle = "#ff4d5e";
    for (const edge of [left, right]) {
      const a = edge[i];
      const b = edge[i + 1];
      const m0 = mid[i];
      const m1 = mid[i + 1];
      const k = 0.12;
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.lineTo(b[0] + (b[0] - m1[0]) * k, b[1] + (b[1] - m1[1]) * k);
      ctx.lineTo(a[0] + (a[0] - m0[0]) * k, a[1] + (a[1] - m0[1]) * k);
      ctx.closePath();
      ctx.fill();
    }
  }
  // Dashed centre line, thinner far away.
  ctx.strokeStyle = "#fff3a6";
  ctx.lineCap = "round";
  for (let i = 0; i < N; i += 2) {
    const u = i / N;
    ctx.lineWidth = Math.max(1, R * 0.07 * (1 - Math.pow(u, 0.6)) + 1);
    ctx.beginPath();
    ctx.moveTo(mid[i][0], mid[i][1]);
    ctx.lineTo(mid[i + 1][0], mid[i + 1][1]);
    ctx.stroke();
  }

  // --- finish arch and crown -----------------------------------------------
  {
    const postW = aw * 0.1;
    const top = ay - ah;
    ctx.fillStyle = "#e9eef7";
    ctx.fillRect(ax - aw / 2 - postW / 2, top, postW, ah);
    ctx.fillRect(ax + aw / 2 - postW / 2, top, postW, ah);
    // The chequered banner.
    const cols = 8;
    const rows = 2;
    const bw = aw * 1.1;
    const bh = aw * 0.26;
    const bx = ax - bw / 2;
    const by = top - bh * 0.6;
    const sw = bw / cols;
    const shh = bh / rows;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(bx, by, bw, bh);
    ctx.fillStyle = "#1d1a2b";
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if ((r + c) % 2) continue;
        const wave = Math.sin(t * 3 + c * 0.8) * bh * 0.04;
        ctx.fillRect(bx + c * sw, by + r * shh + wave, sw, shh);
      }
    }
    ctx.strokeStyle = "#ff4d5e";
    ctx.lineWidth = Math.max(1.5, aw * 0.03);
    ctx.strokeRect(bx, by, bw, bh);
    // Little pennant flags on top of the posts.
    for (const s of [-1, 1]) {
      const fx = ax + (s * aw) / 2;
      ctx.fillStyle = s < 0 ? "#3dc6ff" : "#ffcc33";
      ctx.beginPath();
      ctx.moveTo(fx, by - aw * 0.02);
      ctx.lineTo(fx, by - aw * 0.25);
      ctx.lineTo(fx + aw * 0.18, by - aw * 0.18 + Math.sin(t * 4 + s) * aw * 0.02);
      ctx.closePath();
      ctx.fill();
    }
  }
  const cg = ctx.createRadialGradient(ax, crownY, 0, ax, crownY, crownS * 2);
  cg.addColorStop(0, "rgba(255,245,190,0.9)");
  cg.addColorStop(1, "rgba(255,245,190,0)");
  ctx.fillStyle = cg;
  ctx.fillRect(ax - crownS * 2, crownY - crownS * 2, crownS * 4, crownS * 4);
  crown(ctx, ax, crownY, crownS, Math.sin(t * 1.1) * 0.08);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU + t * 0.5;
    sparkle(
      ctx,
      ax + Math.cos(a) * crownS * 1.6,
      crownY + Math.sin(a) * crownS * 1.1,
      crownS * (0.14 + 0.06 * Math.sin(t * 4 + i)),
      "rgba(255,255,240,0.95)",
    );
  }

  // --- the car, on the road ---------------------------------------------------
  const uc = land ? 0.3 : 0.3;
  const [carX, carY] = bez(p0, p1, p2, p3, uc);
  const [nx2, ny2] = bez(p0, p1, p2, p3, uc + 0.02);
  // The car faces right and climbs toward the arch: tilt it nose-up a little.
  const slope = Math.atan2(ny2 - carY, Math.abs(nx2 - carX) + 1e-3);
  const tiltA = Math.max(-0.35, Math.min(0.05, slope * 0.5)) - 0.08;
  const L = R * (land ? 2.05 : 1.45);
  const bounce = Math.abs(Math.sin(t * 6)) * R * 0.03;
  const baseY = Math.min(carY, h * 0.62);
  // Speed lines and dust behind.
  ctx.strokeStyle = "rgba(255,255,255,0.9)";
  ctx.lineWidth = Math.max(2, R * 0.035);
  ctx.lineCap = "round";
  ctx.beginPath();
  for (let i = 0; i < 5; i++) {
    const y = baseY - L * (0.12 + i * 0.1);
    const x = carX - L * 0.58 - rnd(i + 3) * R * 0.15;
    const l = R * (0.3 + rnd(i + 4) * 0.35) * (0.85 + 0.15 * Math.sin(t * 9 + i));
    ctx.moveTo(x, y);
    ctx.lineTo(x - l, y + l * 0.15);
  }
  ctx.stroke();
  for (let i = 0; i < 4; i++) {
    const p = (((t * 1.6 + i / 4) % 1) + 1) % 1;
    const r = R * (0.08 + p * 0.14);
    ctx.fillStyle = `rgba(255,248,235,${0.8 * (1 - p)})`;
    ctx.beginPath();
    ctx.arc(carX - L * 0.48 - p * R * 0.8, baseY - R * 0.06 - p * R * 0.2, r, 0, TAU);
    ctx.fill();
  }
  ctx.fillStyle = "rgba(20,20,40,0.35)";
  ctx.beginPath();
  ctx.ellipse(carX, baseY + R * 0.02, L * 0.52, R * 0.08, tiltA, 0, TAU);
  ctx.fill();
  ctx.save();
  ctx.translate(carX, baseY - bounce);
  ctx.rotate(tiltA + Math.sin(t * 6) * 0.015);
  car(ctx, L, t);
  ctx.restore();

  // --- confetti --------------------------------------------------------------
  for (let i = 0; i < 30; i++) {
    const x = rnd(i * 3.7 + 2) * w + Math.sin(t * 1.6 + i) * R * 0.08;
    const y = ((rnd(i * 2.1 + 5) * h * 0.62 + t * (24 + (i % 5) * 7)) % (h * 0.64)) + h * 0.01;
    const s = R * (0.035 + rnd(i + 90) * 0.035);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rnd(i + 70) * TAU + t * (1.5 + (i % 3)));
    ctx.fillStyle = hsl(CONFETTI[i % CONFETTI.length], 95, 62);
    if (i % 3 === 0) {
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.6, 0, TAU);
      ctx.fill();
    } else {
      ctx.fillRect(-s, -s * 0.4, s * 2, s * 0.8);
    }
    ctx.restore();
  }

  // --- calm bottom, vignette -------------------------------------------------
  const shade = ctx.createLinearGradient(0, h * 0.6, 0, h);
  shade.addColorStop(0, "rgba(10,30,20,0)");
  shade.addColorStop(0.45, "rgba(10,30,20,0.55)");
  shade.addColorStop(1, "rgba(6,18,12,0.9)");
  ctx.fillStyle = shade;
  ctx.fillRect(0, h * 0.6, w, h * 0.4);
  const v = ctx.createRadialGradient(w * 0.55, h * 0.4, Math.min(w, h) * 0.4, w * 0.55, h * 0.4, big * 0.85);
  v.addColorStop(0, "rgba(0,20,40,0)");
  v.addColorStop(1, "rgba(0,20,40,0.32)");
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, w, h);
};

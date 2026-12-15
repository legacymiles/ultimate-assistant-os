// ---------------------------------------------------------------------------
// Poster: Build a City.
//
// The card has to say "a whole little town, and it's yours" in one glance, so
// the hero is a chunky isometric island seen close and low: a red-roofed
// house, a shop with a striped awning, a road with a little car on it, a
// tree — and a rocket blasting off the corner of the island on a fat flame,
// which is the thing a five-year-old points at. Warm morning sky, light rays
// behind the island, sparkles in the air. The bottom third fades into deep
// calm sea for the title.
// ---------------------------------------------------------------------------

import type { PosterPainter } from "./types";

const TAU = Math.PI * 2;

export const paint: PosterPainter = (ctx, w, h, t) => {
  // --- sky -------------------------------------------------------------------
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, "#3f8fff");
  sky.addColorStop(0.45, "#8fd3ff");
  sky.addColorStop(0.62, "#ffd9a0");
  sky.addColorStop(1, "#ffb37a");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // light rays from behind the island
  const cx = w * 0.5;
  const cy = h * 0.42;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(t * 0.05);
  for (let i = 0; i < 12; i++) {
    ctx.rotate(TAU / 12);
    ctx.fillStyle = "rgba(255,250,210,0.13)";
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.max(w, h), -Math.max(w, h) * 0.09);
    ctx.lineTo(Math.max(w, h), Math.max(w, h) * 0.09);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  const sun = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.min(w, h) * 0.5);
  sun.addColorStop(0, "rgba(255,245,200,0.8)");
  sun.addColorStop(1, "rgba(255,245,200,0)");
  ctx.fillStyle = sun;
  ctx.fillRect(0, 0, w, h);

  // clouds
  const cloud = (x: number, y: number, s: number) => {
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.beginPath();
    ctx.arc(x, y, 16 * s, 0, TAU);
    ctx.arc(x + 20 * s, y - 9 * s, 21 * s, 0, TAU);
    ctx.arc(x + 42 * s, y, 15 * s, 0, TAU);
    ctx.fill();
  };
  const drift = (t * 6) % (w + 200);
  cloud(((w * 0.08 + drift) % (w + 160)) - 80, h * 0.12, w / 420);
  cloud(((w * 0.68 + drift * 0.6) % (w + 160)) - 80, h * 0.2, w / 520);

  // sea
  const seaTop = h * 0.5;
  const sea = ctx.createLinearGradient(0, seaTop, 0, h);
  sea.addColorStop(0, "#38b6d8");
  sea.addColorStop(0.4, "#1a7fae");
  sea.addColorStop(1, "#0b2f52");
  ctx.fillStyle = sea;
  ctx.fillRect(0, seaTop, w, h - seaTop);

  // --- the island -------------------------------------------------------------
  const tw = Math.min(w * 0.22, h * 0.26);
  const th = tw / 2;
  const ox = w * 0.5;
  const oy = h * 0.26;
  const N = 3;
  const P = (gx: number, gy: number, z = 0): [number, number] => [ox + (gx - gy) * (tw / 2), oy + (gx + gy) * (th / 2) - z];
  const poly = (pts: [number, number][], fill: string) => {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  };
  const depth = th * 0.9;
  // surf
  ctx.strokeStyle = "rgba(255,255,255,0.55)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  const surf = [P(-0.4, -0.4), P(N + 0.4, -0.4), P(N + 0.4, N + 0.4), P(-0.4, N + 0.4)];
  ctx.moveTo(surf[0][0], surf[0][1] + depth * 0.6);
  for (const pt of surf.slice(1)) ctx.lineTo(pt[0], pt[1] + depth * 0.6);
  ctx.closePath();
  ctx.stroke();
  // cliffs
  const [lx, ly] = P(0, N);
  const [bx, by] = P(N, N);
  const [rx, ry] = P(N, 0);
  poly([[lx, ly], [bx, by], [bx, by + depth], [lx, ly + depth]], "#9a6a3e");
  poly([[bx, by], [rx, ry], [rx, ry + depth], [bx, by + depth]], "#7a5030");
  poly([P(0, 0), P(N, 0), P(N, N), P(0, N)], "#7ccf4a");
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) if ((x + y) % 2 === 0) poly([P(x, y), P(x + 1, y), P(x + 1, y + 1), P(x, y + 1)], "#8edb58");

  // road along x = 2 column (y from 0..3)
  poly([P(1.25, 0), P(1.75, 0), P(1.75, N), P(1.25, N)], "#4a5468");
  ctx.strokeStyle = "#ffe066";
  ctx.lineWidth = 3;
  ctx.setLineDash([8, 8]);
  ctx.beginPath();
  ctx.moveTo(...P(1.5, 0));
  ctx.lineTo(...P(1.5, N));
  ctx.stroke();
  ctx.setLineDash([]);

  // box helper in world coordinates
  const box = (gx: number, gy: number, hx: number, hy: number, z0: number, H: number, top: string, left: string, right: string) => {
    poly([P(gx - hx, gy + hy, z0), P(gx + hx, gy + hy, z0), P(gx + hx, gy + hy, z0 + H), P(gx - hx, gy + hy, z0 + H)], left);
    poly([P(gx + hx, gy + hy, z0), P(gx + hx, gy - hy, z0), P(gx + hx, gy - hy, z0 + H), P(gx + hx, gy + hy, z0 + H)], right);
    poly([P(gx - hx, gy - hy, z0 + H), P(gx + hx, gy - hy, z0 + H), P(gx + hx, gy + hy, z0 + H), P(gx - hx, gy + hy, z0 + H)], top);
  };
  const win = (gx: number, gy: number, x0: number, x1: number, z0: number, z1: number) =>
    poly([P(gx + x0, gy, z0), P(gx + x1, gy, z0), P(gx + x1, gy, z1), P(gx + x0, gy, z1)], "#3d6ea8");

  // house at (0.5, 1.5)
  const u = tw / 100;
  box(0.5, 1.5, 0.3, 0.27, 0, 34 * u, "#fff3e0", "#ffe2bf", "#f2c99a");
  win(0.5, 1.77, -0.24, -0.1, 12 * u, 24 * u);
  win(0.5, 1.77, 0.1, 0.24, 12 * u, 24 * u);
  poly([P(0.45, 1.77, 0), P(0.58, 1.77, 0), P(0.58, 1.77, 20 * u), P(0.45, 1.77, 20 * u)], "#b04a3a");
  poly([P(0.15, 1.18, 34 * u), P(0.85, 1.18, 34 * u), P(0.85, 1.5, 60 * u), P(0.15, 1.5, 60 * u)], "#e2523c");
  poly([P(0.8, 1.23, 34 * u), P(0.8, 1.77, 34 * u), P(0.8, 1.5, 60 * u)], "#ffd6a8");
  poly([P(0.15, 1.5, 60 * u), P(0.85, 1.5, 60 * u), P(0.85, 1.82, 32 * u), P(0.15, 1.82, 32 * u)], "#c63c2a");

  // tree at (0.5, 0.5)
  const [tx, ty] = P(0.5, 0.5);
  ctx.fillStyle = "#6b4226";
  ctx.fillRect(tx - 3 * u, ty - 20 * u, 6 * u, 20 * u);
  for (const [dx, dy, r, c] of [
    [0, -38, 22, "#2f9e44"],
    [-12, -30, 15, "#2f9e44"],
    [13, -29, 15, "#2f9e44"],
    [-4, -44, 12, "#51cf66"],
  ] as const) {
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.arc(tx + dx * u, ty + dy * u, r * u, 0, TAU);
    ctx.fill();
  }

  // shop at (2.5, 2.5)
  box(2.5, 2.5, 0.34, 0.3, 0, 30 * u, "#ffd1e8", "#ffb3d9", "#e890bd");
  win(2.5, 2.8, -0.28, 0.05, 3 * u, 15 * u);
  for (let i = 0; i < 6; i++) {
    const x0 = 2.16 + (i / 6) * 0.68;
    const x1 = 2.16 + ((i + 1) / 6) * 0.68;
    poly([P(x0, 2.8, 23 * u), P(x1, 2.8, 23 * u), P(x1, 2.92, 16 * u), P(x0, 2.92, 16 * u)], i % 2 ? "#ffffff" : "#ff4f9a");
  }

  // car on the road
  const carY = ((t * 0.35) % 1.4) * N - 0.2;
  if (carY > 0 && carY < N) {
    box(1.62, carY, 0.08, 0.15, 2 * u, 9 * u, "#ffe066", "#fcc419", "#e8a400");
    box(1.62, carY, 0.06, 0.08, 11 * u, 6 * u, "#e7f5ff", "#c5e4f7", "#a8d0ea");
  }

  // --- rocket blasting off the back corner ------------------------------------
  const [px, py] = P(2.5, 0.5);
  box(2.5, 0.5, 0.36, 0.36, 0, 5 * u, "#ced4da", "#adb5bd", "#868e96");
  const lift = ((t * 0.4) % 1) * h * 0.06 + h * 0.08;
  const rx2 = px;
  const ry2 = py - lift - 5 * u;
  const s = u * 1.5;
  // smoke trail
  for (let i = 0; i < 9; i++) {
    const k = i / 8;
    ctx.fillStyle = `rgba(255,255,255,${0.8 - k * 0.5})`;
    ctx.beginPath();
    ctx.arc(rx2 + Math.sin(i * 1.7) * 8 * s * k, ry2 + 14 * s + k * lift * 1.1, (8 + k * 14) * s, 0, TAU);
    ctx.fill();
  }
  // flame
  const fl = 1 + 0.12 * Math.sin(t * 30);
  ctx.fillStyle = "rgba(255,150,50,0.95)";
  ctx.beginPath();
  ctx.moveTo(rx2 - 8 * s, ry2);
  ctx.quadraticCurveTo(rx2, ry2 + 42 * s * fl, rx2 + 8 * s, ry2);
  ctx.fill();
  ctx.fillStyle = "#fff3bf";
  ctx.beginPath();
  ctx.moveTo(rx2 - 4 * s, ry2);
  ctx.quadraticCurveTo(rx2, ry2 + 22 * s * fl, rx2 + 4 * s, ry2);
  ctx.fill();
  // fins, body, nose, porthole
  ctx.fillStyle = "#e03131";
  ctx.beginPath();
  ctx.moveTo(rx2 - 8 * s, ry2 - 16 * s);
  ctx.lineTo(rx2 - 16 * s, ry2 + 2 * s);
  ctx.lineTo(rx2 - 8 * s, ry2);
  ctx.moveTo(rx2 + 8 * s, ry2 - 16 * s);
  ctx.lineTo(rx2 + 16 * s, ry2 + 2 * s);
  ctx.lineTo(rx2 + 8 * s, ry2);
  ctx.fill();
  const body = ctx.createLinearGradient(rx2 - 8 * s, 0, rx2 + 8 * s, 0);
  body.addColorStop(0, "#ffffff");
  body.addColorStop(0.6, "#e9ecef");
  body.addColorStop(1, "#adb5bd");
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(rx2 - 8 * s, ry2);
  ctx.lineTo(rx2 - 8 * s, ry2 - 48 * s);
  ctx.quadraticCurveTo(rx2, ry2 - 76 * s, rx2 + 8 * s, ry2 - 48 * s);
  ctx.lineTo(rx2 + 8 * s, ry2);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#e03131";
  ctx.beginPath();
  ctx.moveTo(rx2 - 8 * s, ry2 - 48 * s);
  ctx.quadraticCurveTo(rx2, ry2 - 76 * s, rx2 + 8 * s, ry2 - 48 * s);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#4dabf7";
  ctx.strokeStyle = "#ffd43b";
  ctx.lineWidth = 2 * s;
  ctx.beginPath();
  ctx.arc(rx2, ry2 - 32 * s, 5 * s, 0, TAU);
  ctx.fill();
  ctx.stroke();

  // sparkles
  for (let i = 0; i < 10; i++) {
    const a = i * 2.39996;
    const x = cx + Math.cos(a) * w * (0.2 + (i % 3) * 0.1);
    const y = h * 0.3 + Math.sin(a) * h * 0.18;
    const k = 0.5 + 0.5 * Math.sin(t * 3 + i);
    const r = (3 + (i % 3) * 2) * k * (w / 400);
    ctx.fillStyle = `rgba(255,255,230,${0.6 + 0.4 * k})`;
    ctx.beginPath();
    for (let j = 0; j < 8; j++) {
      const rr = j % 2 ? r * 0.35 : r * 1.8;
      const aa = (j / 8) * TAU;
      if (j === 0) ctx.moveTo(x + Math.cos(aa) * rr, y + Math.sin(aa) * rr);
      else ctx.lineTo(x + Math.cos(aa) * rr, y + Math.sin(aa) * rr);
    }
    ctx.closePath();
    ctx.fill();
  }

  // --- calm, darker bottom for the title ----------------------------------------
  const fade = ctx.createLinearGradient(0, h * 0.62, 0, h);
  fade.addColorStop(0, "rgba(8,30,60,0)");
  fade.addColorStop(0.35, "rgba(8,30,60,0.55)");
  fade.addColorStop(1, "rgba(6,20,44,0.92)");
  ctx.fillStyle = fade;
  ctx.fillRect(0, h * 0.62, w, h * 0.38);
};

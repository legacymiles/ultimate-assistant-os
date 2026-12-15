// ---------------------------------------------------------------------------
// Poster: Music Maker.
//
// The promise is "you make the music, the animals play it". So the hero is
// the drum frog, big and mid-bounce, drumsticks up, on a stage washed with
// three sweeping spotlights; behind it a glowing step grid tilts away in
// perspective with a bright playhead crossing it, and music notes spray out
// of the drum. The bottom third settles into a dark stage floor for the title.
// ---------------------------------------------------------------------------

import type { PosterPainter } from "./types";

const TAU = Math.PI * 2;
const hsl = (h: number, s: number, l: number, a = 1) => `hsl(${h} ${s}% ${l}% / ${a})`;

export const paint: PosterPainter = (ctx, w, h, t) => {
  // --- backdrop --------------------------------------------------------------
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, "#22104a");
  bg.addColorStop(0.55, "#4c1d7a");
  bg.addColorStop(1, "#140a2a");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // light rays fanning out from behind the frog
  const fx = w * 0.5;
  const fy = h * 0.42;
  ctx.save();
  ctx.translate(fx, fy);
  ctx.rotate(t * 0.06);
  const R = Math.max(w, h) * 1.2;
  for (let i = 0; i < 14; i++) {
    ctx.rotate(TAU / 14);
    ctx.fillStyle = i % 2 ? "rgba(255,220,255,0.07)" : "rgba(180,220,255,0.05)";
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(R, -R * 0.1);
    ctx.lineTo(R, R * 0.1);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // spotlights
  ctx.globalCompositeOperation = "lighter";
  const beams = [
    [0.12, 320],
    [0.88, 190],
    [0.5, 50],
  ] as const;
  beams.forEach(([bx, hue], i) => {
    const a = Math.sin(t * 0.5 + i * 2) * 0.3 + (bx - 0.5) * -0.6;
    const x = w * bx;
    const g = ctx.createLinearGradient(x, 0, x + Math.sin(a) * h, h);
    g.addColorStop(0, hsl(hue, 100, 70, 0.32));
    g.addColorStop(1, hsl(hue, 100, 70, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x, -5);
    ctx.lineTo(x + Math.sin(a - 0.18) * h * 1.2, Math.cos(a - 0.18) * h * 1.2);
    ctx.lineTo(x + Math.sin(a + 0.18) * h * 1.2, Math.cos(a + 0.18) * h * 1.2);
    ctx.closePath();
    ctx.fill();
  });
  ctx.globalCompositeOperation = "source-over";

  // --- the step grid, tilted away ------------------------------------------------
  const cols = 8;
  const rows = 5;
  const hues = [128, 48, 24, 300, 196];
  const lit = [
    [1, 0, 0, 0, 1, 0, 0, 0],
    [0, 0, 1, 0, 0, 1, 0, 1],
    [1, 0, 0, 1, 0, 0, 1, 0],
    [0, 1, 0, 0, 1, 0, 1, 0],
    [1, 1, 1, 1, 1, 1, 1, 1],
  ];
  const gTop = h * 0.08;
  const gBot = h * 0.5;
  const head = Math.floor((t * 3) % cols);
  for (let r = 0; r < rows; r++) {
    const v0 = r / rows;
    const v1 = (r + 1) / rows;
    const y0 = gTop + (gBot - gTop) * v0;
    const y1 = gTop + (gBot - gTop) * v1;
    const half0 = w * (0.3 + 0.16 * v0);
    const half1 = w * (0.3 + 0.16 * v1);
    for (let c = 0; c < cols; c++) {
      const u0 = c / cols;
      const u1 = (c + 1) / cols;
      const inset = 0.12;
      const ua = u0 + (u1 - u0) * inset;
      const ub = u1 - (u1 - u0) * inset;
      const ya = y0 + (y1 - y0) * inset;
      const yb = y1 - (y1 - y0) * inset;
      const ha = half0 + (half1 - half0) * inset;
      const hb = half1 - (half1 - half0) * inset;
      const on = lit[r][c] === 1;
      const now = c === head;
      ctx.beginPath();
      ctx.moveTo(fx - ha + ua * 2 * ha, ya);
      ctx.lineTo(fx - ha + ub * 2 * ha, ya);
      ctx.lineTo(fx - hb + ub * 2 * hb, yb);
      ctx.lineTo(fx - hb + ua * 2 * hb, yb);
      ctx.closePath();
      if (on) {
        ctx.fillStyle = hsl(hues[r], 95, now ? 72 : 58);
        ctx.shadowColor = hsl(hues[r], 100, 65);
        ctx.shadowBlur = now ? 22 : 10;
      } else {
        ctx.fillStyle = hsl(hues[r], 60, 70, 0.12);
        ctx.shadowBlur = 0;
      }
      ctx.fill();
      ctx.shadowBlur = 0;
    }
  }
  // playhead
  const px0 = fx - w * 0.3 + ((head + 0.5) / cols) * w * 0.6;
  const px1 = fx - w * 0.46 + ((head + 0.5) / cols) * w * 0.92;
  ctx.strokeStyle = "rgba(255,250,220,0.9)";
  ctx.lineWidth = Math.max(3, w * 0.008);
  ctx.beginPath();
  ctx.moveTo(px0, gTop - 6);
  ctx.lineTo(px1, gBot + 6);
  ctx.stroke();

  // --- the drum frog, mid-bounce ---------------------------------------------------
  const s = Math.min(w * 0.3, h * 0.36);
  const bounce = Math.abs(Math.sin(t * 3)) * s * 0.06;
  const cx = fx;
  const cy = h * 0.5 - bounce;
  // shadow
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  ctx.beginPath();
  ctx.ellipse(cx, h * 0.64, s * 0.55, s * 0.08, 0, 0, TAU);
  ctx.fill();
  const ball = (x: number, y: number, rx: number, ry: number, hue: number, l: number) => {
    const g = ctx.createRadialGradient(x - rx * 0.35, y - ry * 0.45, rx * 0.08, x, y, Math.max(rx, ry));
    g.addColorStop(0, hsl(hue, 70, l + 22));
    g.addColorStop(0.6, hsl(hue, 70, l));
    g.addColorStop(1, hsl(hue, 70, l - 18));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
    ctx.fill();
  };
  ball(cx, cy, s * 0.48, s * 0.4, 120, 46);
  ball(cx - s * 0.24, cy - s * 0.32, s * 0.17, s * 0.17, 120, 50);
  ball(cx + s * 0.24, cy - s * 0.32, s * 0.17, s * 0.17, 120, 50);
  for (const sg of [-1, 1]) {
    const ex = cx + sg * s * 0.24;
    const ey = cy - s * 0.33;
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(ex, ey, s * 0.11, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#24123d";
    ctx.beginPath();
    ctx.arc(ex + s * 0.02, ey + s * 0.01, s * 0.06, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(ex + s * 0.04, ey - s * 0.02, s * 0.022, 0, TAU);
    ctx.fill();
  }
  // big open smile
  ctx.fillStyle = "#c2255c";
  ctx.beginPath();
  ctx.ellipse(cx, cy + s * 0.02, s * 0.2, s * 0.1, 0, 0, Math.PI);
  ctx.fill();
  ctx.fillStyle = "rgba(255,140,170,0.55)";
  ctx.beginPath();
  ctx.arc(cx - s * 0.3, cy - s * 0.04, s * 0.06, 0, TAU);
  ctx.arc(cx + s * 0.3, cy - s * 0.04, s * 0.06, 0, TAU);
  ctx.fill();
  // drum in front
  const dy = cy + s * 0.32;
  ctx.fillStyle = "#c92a2a";
  ctx.fillRect(cx - s * 0.36, dy, s * 0.72, s * 0.12);
  ctx.beginPath();
  ctx.ellipse(cx, dy + s * 0.12, s * 0.36, s * 0.12, 0, 0, Math.PI);
  ctx.fill();
  ctx.strokeStyle = "#ffd43b";
  ctx.lineWidth = s * 0.02;
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const x = cx - s * 0.33 + i * s * 0.132;
    ctx.moveTo(x, dy + s * 0.01);
    ctx.lineTo(x + s * 0.066, dy + s * 0.18);
  }
  ctx.stroke();
  ctx.fillStyle = "#fff4e6";
  ctx.beginPath();
  ctx.ellipse(cx, dy, s * 0.36, s * 0.12, 0, 0, TAU);
  ctx.fill();
  // drumsticks up
  const swing = Math.sin(t * 6) * 0.25;
  for (const sg of [-1, 1]) {
    ctx.save();
    ctx.translate(cx + sg * s * 0.4, cy + s * 0.12);
    ctx.rotate(sg * (0.6 + swing * sg));
    ctx.fillStyle = "#e8b77a";
    ctx.fillRect(-s * 0.018, -s * 0.36, s * 0.036, s * 0.36);
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(0, -s * 0.37, s * 0.04, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
  // impact ring on the drum skin
  const ring = (t * 2) % 1;
  ctx.strokeStyle = `rgba(255,255,255,${0.7 * (1 - ring)})`;
  ctx.lineWidth = s * 0.015;
  ctx.beginPath();
  ctx.ellipse(cx, dy, s * (0.1 + ring * 0.45), s * (0.035 + ring * 0.15), 0, 0, TAU);
  ctx.stroke();

  // notes spraying out
  for (let i = 0; i < 7; i++) {
    const k = (t * 0.4 + i / 7) % 1;
    const side = i % 2 ? 1 : -1;
    const nx = cx + side * (s * 0.4 + k * w * 0.32);
    const ny = dy - k * h * 0.42 + Math.sin(k * 6 + i) * 10;
    const ns = s * 0.07 * (1 - k * 0.3);
    ctx.globalAlpha = 1 - k * 0.8;
    ctx.fillStyle = hsl(hues[i % 5], 95, 68);
    ctx.strokeStyle = hsl(hues[i % 5], 95, 68);
    ctx.lineWidth = ns * 0.3;
    ctx.beginPath();
    ctx.ellipse(nx, ny, ns, ns * 0.72, -0.4, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(nx + ns * 0.85, ny - ns * 0.2);
    ctx.lineTo(nx + ns * 0.85, ny - ns * 3);
    ctx.quadraticCurveTo(nx + ns * 2, ny - ns * 2.3, nx + ns * 1.8, ny - ns * 1.3);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // --- calm, darker floor for the title ---------------------------------------------
  const floor = ctx.createLinearGradient(0, h * 0.62, 0, h);
  floor.addColorStop(0, "rgba(12,6,28,0)");
  floor.addColorStop(0.3, "rgba(12,6,28,0.6)");
  floor.addColorStop(1, "rgba(8,4,20,0.95)");
  ctx.fillStyle = floor;
  ctx.fillRect(0, h * 0.62, w, h * 0.38);
};

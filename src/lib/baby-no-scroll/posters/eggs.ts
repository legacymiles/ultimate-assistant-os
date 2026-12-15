// ---------------------------------------------------------------------------
// Poster: Hide and Seek (the eggs).
//
// A golden-hour meadow in the game's warm amber, a straw nest on the grass,
// and in it the game's pastel speckled eggs. The hero egg has just cracked:
// its top half is flying off at an angle, the bottom half sits in the nest,
// and the gold prize star is bursting out of it on a fan of light with
// sparkles everywhere — the "loud" egg the game hides among the quiet ones.
// One of the other eggs is wobbling, about to go next.
//
// The egg silhouette is the game's own (fatter at the bottom, never a plain
// ellipse). The crack is a zigzag used as a clip, so the two halves are the
// same drawn egg split along one edge. t floats the shell and the star and
// wobbles the waiting egg; t = 0 is the burst.
// ---------------------------------------------------------------------------

import type { PosterPainter } from "./types";

const TAU = Math.PI * 2;
const rnd = (i: number): number => {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
const hsl = (h: number, s: number, l: number, a = 1) => `hsl(${h} ${s}% ${l}% / ${a})`;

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

/** The game's egg outline, centred, `s` tall (it was a 76 x 100 SVG path). */
function eggPath(ctx: CanvasRenderingContext2D, s: number) {
  const k = s / 100;
  ctx.beginPath();
  ctx.moveTo(0, -48 * k);
  ctx.bezierCurveTo(15 * k, -48 * k, 32 * k, -20 * k, 32 * k, 10 * k);
  ctx.bezierCurveTo(32 * k, 32 * k, 18 * k, 48 * k, 0, 48 * k);
  ctx.bezierCurveTo(-18 * k, 48 * k, -32 * k, 32 * k, -32 * k, 10 * k);
  ctx.bezierCurveTo(-32 * k, -20 * k, -15 * k, -48 * k, 0, -48 * k);
  ctx.closePath();
}

function egg(ctx: CanvasRenderingContext2D, s: number, hue: number) {
  const g = ctx.createLinearGradient(-s * 0.32, -s * 0.48, s * 0.32, s * 0.48);
  g.addColorStop(0, hsl(hue, 75, 90));
  g.addColorStop(1, hsl(hue, 55, 60));
  ctx.fillStyle = g;
  eggPath(ctx, s);
  ctx.fill();
  // Speckles and a sheen.
  ctx.fillStyle = hsl(hue, 60, 45, 0.35);
  ctx.beginPath();
  for (const [x, y, r] of [
    [-0.12, 0.12, 0.05],
    [0.12, 0.24, 0.045],
    [0.0, 0.36, 0.04],
    [0.15, -0.05, 0.035],
    [-0.18, 0.3, 0.03],
  ] as const) {
    ctx.moveTo(x * s + r * s, y * s);
    ctx.arc(x * s, y * s, r * s, 0, TAU);
  }
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.5)";
  ctx.beginPath();
  ctx.ellipse(-s * 0.11, -s * 0.16, s * 0.08, s * 0.12, -0.2, 0, TAU);
  ctx.fill();
}

/** The zigzag crack across an egg of height s, as a list of points left to right. */
function crack(s: number): [number, number][] {
  const pts: [number, number][] = [];
  const n = 7;
  for (let i = 0; i <= n; i++) {
    const x = -s * 0.36 + (i / n) * s * 0.72;
    const y = -s * 0.02 + (i % 2 ? -s * 0.07 : s * 0.05);
    pts.push([x, y]);
  }
  return pts;
}

function star5(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rot: number) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + rot + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.48 : r;
    if (i === 0) ctx.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    else ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath();
}

export const paint: PosterPainter = (ctx, w, h, t) => {
  const land = w > h * 1.15;
  const cx = land ? w * 0.6 : w * 0.5;
  const R = Math.min(land ? w * 0.3 : w * 0.4, h * 0.29);
  const big = Math.max(w, h);
  const ground = h * 0.56;
  const nestY = h * 0.6;

  // --- golden-hour sky --------------------------------------------------------
  const sky = ctx.createLinearGradient(0, 0, 0, ground);
  sky.addColorStop(0, "#ff9f5a");
  sky.addColorStop(0.5, "#ffc46b");
  sky.addColorStop(1, "#ffe7a3");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, ground + 4);

  // The prize's own light: a fan of rays from the cracked egg.
  const sx = cx;
  const sy = nestY - R * 0.55;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const len = big * 1.1;
  const rg = ctx.createRadialGradient(sx, sy, 0, sx, sy, len);
  rg.addColorStop(0, "rgba(255,250,200,0.5)");
  rg.addColorStop(0.6, "rgba(255,240,180,0.08)");
  rg.addColorStop(1, "rgba(255,240,180,0)");
  ctx.fillStyle = rg;
  for (let i = 0; i < 11; i++) {
    const a = -Math.PI / 2 + (i / 10 - 0.5) * 2.8 + t * 0.06;
    const half = 0.05 + rnd(i + 3) * 0.05;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.arc(sx, sy, len, a - half, a + half);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Soft bokeh in the warm air.
  for (let i = 0; i < 10; i++) {
    const x = rnd(i * 3.1 + 2) * w;
    const y = rnd(i * 2.3 + 5) * ground;
    const r = R * (0.1 + rnd(i + 40) * 0.25);
    ctx.fillStyle = `rgba(255,250,220,${0.12 + 0.06 * Math.sin(t * 1.4 + i)})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
  }

  // --- meadow -----------------------------------------------------------------
  const far = ctx.createLinearGradient(0, ground - h * 0.06, 0, h);
  far.addColorStop(0, "#c9de6a");
  far.addColorStop(1, "#7fae3a");
  ctx.fillStyle = far;
  ctx.beginPath();
  ctx.moveTo(0, h);
  ctx.lineTo(0, ground);
  ctx.quadraticCurveTo(w * 0.3, ground - h * 0.07, w * 0.55, ground - h * 0.01);
  ctx.quadraticCurveTo(w * 0.8, ground + h * 0.04, w, ground - h * 0.04);
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fill();
  const near = ctx.createLinearGradient(0, nestY, 0, h);
  near.addColorStop(0, "#8cc63f");
  near.addColorStop(1, "#4b7f22");
  ctx.fillStyle = near;
  ctx.beginPath();
  ctx.moveTo(0, h);
  ctx.lineTo(0, nestY + h * 0.03);
  ctx.quadraticCurveTo(w * 0.5, nestY - h * 0.03, w, nestY + h * 0.04);
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fill();
  // Grass blades along the crest.
  ctx.strokeStyle = "#a6d957";
  ctx.lineWidth = Math.max(1.5, R * 0.02);
  ctx.lineCap = "round";
  ctx.beginPath();
  for (let i = 0; i < 26; i++) {
    const x = rnd(i * 1.9 + 3) * w;
    const y = nestY + h * 0.02 + rnd(i + 8) * h * 0.08;
    const l = R * (0.08 + rnd(i + 18) * 0.1);
    const lean = Math.sin(t * 1.5 + i) * l * 0.2;
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + lean * 0.5, y - l * 0.6, x + lean + l * 0.2, y - l);
  }
  ctx.stroke();

  // --- the nest ----------------------------------------------------------------
  const nw = R * (land ? 1.9 : 1.55);
  const nx = cx;
  ctx.fillStyle = "rgba(60,40,0,0.3)";
  ctx.beginPath();
  ctx.ellipse(nx, nestY + R * 0.28, nw * 1.05, R * 0.14, 0, 0, TAU);
  ctx.fill();
  // Back rim.
  ctx.fillStyle = "#8a5a2b";
  ctx.beginPath();
  ctx.ellipse(nx, nestY - R * 0.05, nw, R * 0.28, 0, Math.PI, TAU);
  ctx.fill();

  // Eggs in the nest, back row.
  const side = land ? 1.25 : 0.95;
  const wobble = Math.sin(t * 7) * 0.12 * Math.max(0, Math.sin(t * 1.1 + 1));
  ctx.save();
  ctx.translate(nx - R * side, nestY - R * 0.18);
  ctx.rotate(-0.25 + wobble);
  egg(ctx, R * 0.86, 330);
  ctx.restore();
  ctx.save();
  ctx.translate(nx + R * side, nestY - R * 0.16);
  ctx.rotate(0.22);
  egg(ctx, R * 0.8, 270);
  ctx.restore();
  if (land) {
    ctx.save();
    ctx.translate(nx + R * 0.62, nestY - R * 0.02);
    ctx.rotate(0.35);
    egg(ctx, R * 0.5, 165);
    ctx.restore();
  }

  // --- the hero egg, cracked open --------------------------------------------
  const S = R * 1.55;
  const ex = nx - R * 0.05;
  const ey = nestY - S * 0.3;
  const hue = 190;
  const pts = crack(S);
  // Bottom half (clipped below the zigzag).
  ctx.save();
  ctx.translate(ex, ey);
  ctx.rotate(0.06);
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(-S, S);
  ctx.lineTo(-S, pts[0][1]);
  for (const [x, y] of pts) ctx.lineTo(x, y);
  ctx.lineTo(S, pts[pts.length - 1][1]);
  ctx.lineTo(S, S);
  ctx.closePath();
  ctx.clip();
  egg(ctx, S, hue);
  ctx.restore();
  // The inside rim of the shell.
  ctx.fillStyle = hsl(hue, 60, 96);
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (const [x, y] of pts) ctx.lineTo(x, y);
  ctx.lineTo(pts[pts.length - 1][0] - S * 0.02, pts[pts.length - 1][1] + S * 0.06);
  ctx.quadraticCurveTo(0, S * 0.12, pts[0][0] + S * 0.02, pts[0][1] + S * 0.06);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // The prize star bursting up out of it.
  const lift = Math.sin(t * 1.8) * R * 0.04;
  const stx = ex + R * 0.02;
  const sty = ey - S * 0.42 - lift;
  const sr = R * 0.42;
  const sglow = ctx.createRadialGradient(stx, sty, 0, stx, sty, sr * 2.2);
  sglow.addColorStop(0, "rgba(255,240,160,0.85)");
  sglow.addColorStop(1, "rgba(255,240,160,0)");
  ctx.fillStyle = sglow;
  ctx.fillRect(stx - sr * 2.2, sty - sr * 2.2, sr * 4.4, sr * 4.4);
  const sg = ctx.createRadialGradient(stx - sr * 0.3, sty - sr * 0.35, sr * 0.1, stx, sty, sr);
  sg.addColorStop(0, "#fff6c8");
  sg.addColorStop(0.45, hsl(45, 95, 62));
  sg.addColorStop(1, "#d88a0c");
  ctx.fillStyle = sg;
  star5(ctx, stx, sty, sr, Math.sin(t * 1.2) * 0.12);
  ctx.fill();
  ctx.strokeStyle = "#b86e08";
  ctx.lineWidth = R * 0.025;
  ctx.lineJoin = "round";
  ctx.stroke();
  // A happy face on the star.
  ctx.fillStyle = "#5a3200";
  ctx.beginPath();
  ctx.ellipse(stx - sr * 0.17, sty - sr * 0.02, sr * 0.06, sr * 0.09, 0, 0, TAU);
  ctx.ellipse(stx + sr * 0.17, sty - sr * 0.02, sr * 0.06, sr * 0.09, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = "#5a3200";
  ctx.lineWidth = sr * 0.06;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(stx, sty + sr * 0.1, sr * 0.14, 0.3, Math.PI - 0.3);
  ctx.stroke();

  // The top half of the shell, flying off up and to the side.
  ctx.save();
  const fly = Math.sin(t * 1.3) * R * 0.04;
  ctx.translate(ex - S * (land ? 0.62 : 0.46), ey - S * 0.55 - fly);
  ctx.rotate(-0.75 + Math.sin(t * 1.1) * 0.06);
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(-S, -S);
  ctx.lineTo(-S, pts[0][1]);
  for (const [x, y] of pts) ctx.lineTo(x, y);
  ctx.lineTo(S, pts[pts.length - 1][1]);
  ctx.lineTo(S, -S);
  ctx.closePath();
  ctx.clip();
  ctx.translate(0, S * 0.14);
  egg(ctx, S, hue);
  ctx.restore();
  ctx.restore();

  // Shell crumbs.
  for (let i = 0; i < 6; i++) {
    const a = -Math.PI / 2 + (i / 5 - 0.5) * 2.4;
    const d = R * (0.75 + rnd(i + 60) * 0.35) + Math.sin(t * 1.5 + i) * R * 0.03;
    ctx.save();
    ctx.translate(ex + Math.cos(a) * d, ey - S * 0.1 + Math.sin(a) * d * 0.8);
    ctx.rotate(rnd(i + 70) * TAU + t * 0.6);
    ctx.fillStyle = hsl(hue, 70, 85);
    ctx.beginPath();
    ctx.moveTo(-R * 0.05, -R * 0.03);
    ctx.lineTo(R * 0.06, -R * 0.04);
    ctx.lineTo(R * 0.01, R * 0.05);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Front rim of the nest: woven straw over the eggs' bottoms.
  const ng = ctx.createLinearGradient(0, nestY - R * 0.1, 0, nestY + R * 0.35);
  ng.addColorStop(0, "#d9a256");
  ng.addColorStop(1, "#8a5a2b");
  ctx.fillStyle = ng;
  ctx.beginPath();
  ctx.ellipse(nx, nestY + R * 0.06, nw, R * 0.3, 0, 0, Math.PI);
  ctx.ellipse(nx, nestY + R * 0.06, nw * 0.98, R * 0.12, 0, Math.PI, 0, true);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,225,150,0.75)";
  ctx.lineWidth = Math.max(1.2, R * 0.018);
  ctx.beginPath();
  for (let i = 0; i < 18; i++) {
    const u = rnd(i + 100) * 2 - 1;
    const x = nx + u * nw * 0.9;
    const y = nestY + R * (0.08 + rnd(i + 110) * 0.18) * Math.sqrt(1 - u * u * 0.8);
    const l = R * (0.18 + rnd(i + 120) * 0.15);
    const a = (rnd(i + 130) - 0.5) * 0.8;
    ctx.moveTo(x - Math.cos(a) * l, y - Math.sin(a) * l);
    ctx.quadraticCurveTo(x, y + R * 0.04, x + Math.cos(a) * l, y + Math.sin(a) * l);
  }
  ctx.stroke();

  // Sparkles around the prize.
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU + t * 0.3;
    const d = R * (0.7 + rnd(i + 80) * 0.7);
    sparkle(
      ctx,
      stx + Math.cos(a) * d,
      sty + Math.sin(a) * d * 0.8,
      R * (0.04 + rnd(i + 90) * 0.05) * (0.6 + 0.4 * Math.sin(t * 4 + i)),
      "rgba(255,255,240,0.95)",
    );
  }

  // --- calm bottom, vignette -----------------------------------------------
  const shade = ctx.createLinearGradient(0, h * 0.6, 0, h);
  shade.addColorStop(0, "rgba(40,30,5,0)");
  shade.addColorStop(0.45, "rgba(40,30,5,0.55)");
  shade.addColorStop(1, "rgba(26,18,2,0.9)");
  ctx.fillStyle = shade;
  ctx.fillRect(0, h * 0.6, w, h * 0.4);
  const v = ctx.createRadialGradient(cx, h * 0.4, Math.min(w, h) * 0.4, cx, h * 0.4, big * 0.85);
  v.addColorStop(0, "rgba(60,20,0,0)");
  v.addColorStop(1, "rgba(60,20,0,0.35)");
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, w, h);
};

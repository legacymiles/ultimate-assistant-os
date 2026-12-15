// ---------------------------------------------------------------------------
// Poster: Jelly Friends.
//
// The game's sunny candy shop — pink to lilac to sky-blue air, big soft window
// lights, floating sprinkles — and its strawberry-cream table with the icing
// drip along the edge. On the table, one big glossy jelly friend squashed mid
// boing, leaning toward the camera with a delighted face, and two smaller
// friends (sunny yellow and blue) peeking in from the sides.
//
// The blobs are drawn the way the game builds them: a ring of points round a
// centre, joined with smooth curves, so they read as soft bodies and not as
// circles. t wobbles the ring and the squash; t = 0 is already a juicy squash.
// ---------------------------------------------------------------------------

import type { PosterPainter } from "./types";

const TAU = Math.PI * 2;
const rnd = (i: number): number => {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
const CANDY = [350, 18, 42, 52, 135, 168, 195, 220, 265, 300];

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

const PTS = 16;

/**
 * A jelly friend sitting on the floor at (x, floorY). `squash` > 0 is wider and
 * flatter; `wob` ripples the outline; `lean` tips the face toward the camera.
 */
function jelly(
  ctx: CanvasRenderingContext2D,
  x: number,
  floorY: number,
  R: number,
  hue: number,
  squash: number,
  wob: number,
  lean: number,
  mood: "joy" | "o",
) {
  const sx = 1 + squash;
  const sy = 1 - squash * 0.85;
  const cy = floorY - R * sy * 0.92;

  // Contact shadow first.
  ctx.fillStyle = `hsl(${hue} 70% 30% / 0.3)`;
  ctx.beginPath();
  ctx.ellipse(x, floorY + R * 0.04, R * sx * 1.02, R * 0.16, 0, 0, TAU);
  ctx.fill();

  ctx.save();
  ctx.translate(x, cy);
  ctx.rotate(lean);
  // The outline: a soft ring, flattened where it sits on the table.
  const px: number[] = [];
  const py: number[] = [];
  for (let i = 0; i < PTS; i++) {
    const a = (i / PTS) * TAU;
    const rr = R * (1 + Math.sin(a * 3 + wob) * 0.035 + Math.sin(a * 2 - wob * 0.7) * 0.025);
    let yy = Math.sin(a) * rr * sy;
    const floor = R * sy * 0.92;
    if (yy > floor * 0.86) yy = floor * 0.86 + (yy - floor * 0.86) * 0.25;
    px.push(Math.cos(a) * rr * sx);
    py.push(yy);
  }
  const body = ctx.createRadialGradient(-R * 0.32, -R * 0.42, R * 0.05, 0, 0, R * 1.2);
  body.addColorStop(0, `hsl(${hue} 100% 86%)`);
  body.addColorStop(0.35, `hsl(${hue} 95% 67%)`);
  body.addColorStop(0.85, `hsl(${hue} 85% 50%)`);
  body.addColorStop(1, `hsl(${hue} 80% 38%)`);
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo((px[PTS - 1] + px[0]) / 2, (py[PTS - 1] + py[0]) / 2);
  for (let i = 0; i < PTS; i++) {
    const n = (i + 1) % PTS;
    ctx.quadraticCurveTo(px[i], py[i], (px[i] + px[n]) / 2, (py[i] + py[n]) / 2);
  }
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = `hsl(${hue} 80% 30% / 0.35)`;
  ctx.lineWidth = R * 0.03;
  ctx.stroke();

  // Inner glow, the light passing through jelly.
  const inner = ctx.createRadialGradient(R * 0.15, R * 0.3, 0, R * 0.15, R * 0.3, R * 0.7);
  inner.addColorStop(0, `hsl(${hue + 25} 100% 80% / 0.6)`);
  inner.addColorStop(1, `hsl(${hue + 25} 100% 80% / 0)`);
  ctx.fillStyle = inner;
  ctx.beginPath();
  ctx.arc(R * 0.15, R * 0.3, R * 0.7, 0, TAU);
  ctx.fill();

  // Highlights: a big window and a little dot, up-left.
  ctx.fillStyle = "rgba(255,255,255,0.82)";
  ctx.beginPath();
  ctx.ellipse(-R * 0.48 * sx, -R * 0.5 * sy, R * 0.2, R * 0.11, -0.7, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.65)";
  ctx.beginPath();
  ctx.arc(-R * 0.18 * sx, -R * 0.7 * sy, R * 0.055, 0, TAU);
  ctx.fill();

  // The face.
  const ink = `hsl(${hue} 55% 16%)`;
  const ey = -R * 0.08;
  const ex = R * 0.3 * sx;
  for (const s of [-1, 1]) {
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.ellipse(s * ex, ey, R * 0.17, R * 0.2, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.ellipse(s * ex + R * 0.03, ey + R * 0.03, R * 0.11, R * 0.13, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(s * ex - R * 0.01, ey - R * 0.03, R * 0.045, 0, TAU);
    ctx.arc(s * ex + R * 0.07, ey + R * 0.08, R * 0.02, 0, TAU);
    ctx.fill();
    // Rosy cheeks.
    ctx.fillStyle = "hsl(345 100% 72% / 0.55)";
    ctx.beginPath();
    ctx.ellipse(s * (ex + R * 0.12), ey + R * 0.26, R * 0.11, R * 0.065, 0, 0, TAU);
    ctx.fill();
  }
  ctx.fillStyle = ink;
  ctx.beginPath();
  if (mood === "joy") {
    // A wide open laugh with a tongue.
    ctx.moveTo(-R * 0.2, ey + R * 0.24);
    ctx.quadraticCurveTo(0, ey + R * 0.62, R * 0.2, ey + R * 0.24);
    ctx.quadraticCurveTo(0, ey + R * 0.32, -R * 0.2, ey + R * 0.24);
    ctx.fill();
    ctx.fillStyle = "hsl(350 90% 66%)";
    ctx.beginPath();
    ctx.ellipse(0, ey + R * 0.43, R * 0.09, R * 0.055, 0, 0, TAU);
    ctx.fill();
  } else {
    ctx.ellipse(0, ey + R * 0.3, R * 0.08, R * 0.1, 0, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

export const paint: PosterPainter = (ctx, w, h, t) => {
  const land = w > h * 1.15;
  const cx = land ? w * 0.6 : w * 0.5;
  const R = Math.min(land ? w * 0.3 : w * 0.4, h * 0.29);
  const big = Math.max(w, h);
  const floorY = h * 0.64;

  // --- candy-shop air ---------------------------------------------------------
  const sky = ctx.createLinearGradient(0, 0, 0, floorY);
  sky.addColorStop(0, "#ffc4e2");
  sky.addColorStop(0.55, "#e3cfff");
  sky.addColorStop(1, "#bfe0ff");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, floorY);

  // Window light falling in from the top left, in soft slanted panes.
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < 4; i++) {
    const x0 = w * (0.05 + i * 0.16) + Math.sin(t * 0.4 + i) * R * 0.03;
    const g = ctx.createLinearGradient(0, 0, 0, floorY);
    g.addColorStop(0, "rgba(255,255,255,0.22)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x0, 0);
    ctx.lineTo(x0 + w * 0.08, 0);
    ctx.lineTo(x0 + w * 0.08 + w * 0.32, floorY);
    ctx.lineTo(x0 + w * 0.32, floorY);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Big soft lights in the air (bokeh), and floating sprinkles.
  for (let i = 0; i < 9; i++) {
    const x = rnd(i * 2.3 + 1) * w;
    const y = rnd(i * 4.1 + 2) * floorY;
    const r = R * (0.3 + rnd(i + 30) * 0.6);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, "rgba(255,255,255,0.4)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  ctx.lineCap = "round";
  ctx.lineWidth = Math.max(3, R * 0.045);
  for (let i = 0; i < 22; i++) {
    const x = rnd(i * 3.7 + 5) * w;
    const y = rnd(i * 1.9 + 9) * (floorY - R * 0.2) + Math.sin(t * 1.2 + i) * R * 0.03;
    const a = rnd(i + 70) * Math.PI + t * 0.3;
    const l = R * 0.07;
    ctx.strokeStyle = `hsl(${CANDY[i % CANDY.length]} 90% 66% / 0.75)`;
    ctx.beginPath();
    ctx.moveTo(x - Math.cos(a) * l, y - Math.sin(a) * l);
    ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    ctx.stroke();
  }

  // --- the strawberry-cream table with an icing edge -------------------------
  const fl = ctx.createLinearGradient(0, floorY, 0, h);
  fl.addColorStop(0, "#ff9fcb");
  fl.addColorStop(1, "#c94586");
  ctx.fillStyle = fl;
  ctx.fillRect(0, floorY, w, h - floorY);
  const s = Math.max(10, Math.min(22, w / 30));
  ctx.fillStyle = "#fff3f8";
  ctx.fillRect(0, floorY - 3, w, s * 0.55);
  ctx.beginPath();
  for (let x = s * 0.6, i = 0; x < w + s; x += s * 1.6, i++) {
    ctx.moveTo(x + s * 0.6, floorY + s * 0.5);
    ctx.arc(x, floorY + s * 0.5, s * 0.6, 0, Math.PI);
    if (rnd(i + 3) < 0.35) {
      const d = s * (0.8 + rnd(i + 8) * 1.4);
      ctx.moveTo(x + s * 0.28, floorY + s * 0.6);
      ctx.lineTo(x + s * 0.28, floorY + s * 0.6 + d);
      ctx.arc(x, floorY + s * 0.6 + d, s * 0.28, 0, Math.PI);
      ctx.lineTo(x - s * 0.28, floorY + s * 0.6);
    }
  }
  ctx.fill();

  // --- the jelly friends ---------------------------------------------------
  const wob = t * 3.2;
  const squash = 0.16 + Math.sin(t * 2.6 + 0.9) * 0.07;
  const side = land ? 1.55 : 1.02;
  jelly(ctx, cx - R * side, floorY, R * 0.5, 42, 0.08 + Math.sin(t * 2 + 2) * 0.04, wob + 2, 0.12, "o");
  jelly(ctx, cx + R * side, floorY, R * 0.56, 195, 0.06 + Math.sin(t * 2.2 + 4) * 0.04, wob + 4, -0.14, "joy");
  // Motion marks: the boing that just happened.
  ctx.strokeStyle = "rgba(255,255,255,0.85)";
  ctx.lineWidth = Math.max(2, R * 0.035);
  ctx.lineCap = "round";
  ctx.beginPath();
  for (const sgn of [-1, 1]) {
    for (let k = 0; k < 3; k++) {
      const a = -Math.PI / 2 + sgn * (0.55 + k * 0.28);
      const r0 = R * 1.12;
      const r1 = R * 1.3;
      const oy = floorY - R * 0.9;
      ctx.moveTo(cx + Math.cos(a) * r0, oy + Math.sin(a) * r0);
      ctx.lineTo(cx + Math.cos(a) * r1, oy + Math.sin(a) * r1);
    }
  }
  ctx.stroke();
  jelly(ctx, cx, floorY, R * (land ? 0.95 : 0.84), 330, squash, wob, -0.05 + Math.sin(t * 1.3) * 0.03, "joy");

  for (let i = 0; i < 8; i++) {
    const x = rnd(i * 5.9 + 4) * w;
    const y = rnd(i * 2.7 + 1) * floorY * 0.8;
    sparkle(ctx, x, y, R * (0.05 + rnd(i + 50) * 0.05) * (0.7 + 0.3 * Math.sin(t * 3 + i)), "rgba(255,255,255,0.95)");
  }

  // --- calm bottom, vignette -------------------------------------------------
  const shade = ctx.createLinearGradient(0, h * 0.6, 0, h);
  shade.addColorStop(0, "rgba(70,10,50,0)");
  shade.addColorStop(0.45, "rgba(70,10,50,0.5)");
  shade.addColorStop(1, "rgba(44,6,34,0.88)");
  ctx.fillStyle = shade;
  ctx.fillRect(0, h * 0.6, w, h * 0.4);
  const v = ctx.createRadialGradient(cx, h * 0.4, Math.min(w, h) * 0.4, cx, h * 0.4, big * 0.85);
  v.addColorStop(0, "rgba(60,0,50,0)");
  v.addColorStop(1, "rgba(60,0,50,0.3)");
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, w, h);
};

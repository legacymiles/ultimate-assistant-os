// ---------------------------------------------------------------------------
// Poster: Bubbles.
//
// The game's bright sky of water (pale aqua at the top, deep blue below) with
// sunlight pouring down through it, and one enormous soap bubble right at the
// lens: a clear body, a rainbow film swirling round its rim and the sharp
// window reflection that makes a bubble look real. A stream of smaller bubbles
// drifts up around it and a few droplets sparkle — the moment just before a
// "bloop".
//
// The film is one stroked circle with a rainbow gradient (rotated with t, which
// is what makes the colours swirl), not a per-pixel effect, so the painter is
// cheap enough to run every frame. Positions come from a fixed hash: t = 0 is
// a finished picture, t only drifts and swirls.
// ---------------------------------------------------------------------------

import type { PosterPainter } from "./types";

const TAU = Math.PI * 2;
const rnd = (i: number): number => {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

const FILM = [300, 210, 170, 90, 45, 15, 330, 300];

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

/** A soap bubble. `detail` adds the tint, the swirl bands and the curved window. */
function bubble(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, spin: number, detail: boolean, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  if (detail) {
    // A faint deep-water halo just outside the rim, so the bubble lifts off the light.
    ctx.strokeStyle = "rgba(10,40,130,0.22)";
    ctx.lineWidth = r * 0.08;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.04, 0, TAU);
    ctx.stroke();
  }

  const body = ctx.createRadialGradient(-r * 0.2, -r * 0.25, r * 0.1, 0, 0, r);
  body.addColorStop(0, "rgba(255,255,255,0.04)");
  body.addColorStop(0.65, "rgba(210,240,255,0.08)");
  body.addColorStop(0.9, "rgba(255,255,255,0.2)");
  body.addColorStop(1, "rgba(255,255,255,0.45)");
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.fill();
  if (detail) {
    // The film's tint: cyan where the light is, magenta where it is not.
    const tint = ctx.createLinearGradient(-r, -r, r, r);
    tint.addColorStop(0, "rgba(140,255,240,0.22)");
    tint.addColorStop(0.5, "rgba(255,255,255,0.02)");
    tint.addColorStop(1, "rgba(255,110,220,0.28)");
    ctx.fillStyle = tint;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.fill();
  }

  // Rainbow film round the rim, turned with t.
  ctx.rotate(spin);
  const film = ctx.createLinearGradient(-r, -r, r, r);
  FILM.forEach((hue, i) => film.addColorStop(i / (FILM.length - 1), `hsl(${hue} 100% 68% / 0.8)`));
  ctx.strokeStyle = film;
  ctx.lineWidth = r * (detail ? 0.12 : 0.1);
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.95, 0, TAU);
  ctx.stroke();
  if (detail) {
    // Drifting bands of colour inside the film, the way a real film drains.
    ctx.lineWidth = r * 0.05;
    ctx.globalAlpha = alpha * 0.55;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.84, 0.3, 1.9);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.78, 3.4, 4.6);
    ctx.stroke();
    ctx.globalAlpha = alpha;
  }
  ctx.rotate(-spin);
  ctx.strokeStyle = "rgba(255,255,255,0.75)";
  ctx.lineWidth = Math.max(1, r * 0.018);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.stroke();

  // Reflections: the window (never rotates: the light stays put) and a crescent.
  ctx.fillStyle = "rgba(255,255,255,0.82)";
  if (detail) {
    // A curved window pane bent round the sphere: the light source, reflected.
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.86, Math.PI * 1.02, Math.PI * 1.48);
    ctx.arc(0, 0, r * 0.5, Math.PI * 1.44, Math.PI * 1.06, true);
    ctx.closePath();
    const pane = ctx.createLinearGradient(-r * 0.8, -r * 0.8, -r * 0.3, -r * 0.3);
    pane.addColorStop(0, "rgba(255,255,255,0.95)");
    pane.addColorStop(1, "rgba(255,255,255,0.35)");
    ctx.fillStyle = pane;
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = "rgba(255,255,255,0.9)";
    ctx.beginPath();
    ctx.ellipse(r * 0.42, r * 0.5, r * 0.09, r * 0.05, -0.8, 0, TAU);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.ellipse(-r * 0.45, -r * 0.48, r * 0.2, r * 0.12, -0.7, 0, TAU);
    ctx.fill();
  }
  ctx.strokeStyle = "rgba(255,255,255,0.55)";
  ctx.lineWidth = r * 0.05;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.8, 0.35, 1.15);
  ctx.stroke();
  ctx.restore();
}

export const paint: PosterPainter = (ctx, w, h, t) => {
  const land = w > h * 1.15;
  const cx = land ? w * 0.6 : w * 0.5;
  const cy = h * (land ? 0.4 : 0.37);
  const R = Math.min(land ? w * 0.3 : w * 0.4, h * 0.29);
  const big = Math.max(w, h);

  // --- water sky -------------------------------------------------------------
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, "#b4f2ff");
  sky.addColorStop(0.3, "#5cc0f0");
  sky.addColorStop(0.7, "#2f7fd6");
  sky.addColorStop(1, "#1d3f9c");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);
  const sun = ctx.createRadialGradient(w * 0.1, -h * 0.08, 0, w * 0.1, -h * 0.08, big * 0.75);
  sun.addColorStop(0, "rgba(255,255,235,0.7)");
  sun.addColorStop(1, "rgba(255,255,235,0)");
  ctx.fillStyle = sun;
  ctx.fillRect(0, 0, w, h);
  const haze = ctx.createRadialGradient(w * 0.12, h * 0.9, 0, w * 0.12, h * 0.9, big * 0.6);
  haze.addColorStop(0, "rgba(255,150,220,0.35)");
  haze.addColorStop(1, "rgba(255,150,220,0)");
  ctx.fillStyle = haze;
  ctx.fillRect(0, 0, w, h);

  // Shafts of sunlight slanting down through the water.
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const sx = w * 0.1;
  const sy = -h * 0.1;
  const len = big * 1.3;
  const rays = ctx.createRadialGradient(sx, sy, 0, sx, sy, len);
  rays.addColorStop(0, "rgba(255,255,240,0.2)");
  rays.addColorStop(0.7, "rgba(255,255,240,0.05)");
  rays.addColorStop(1, "rgba(255,255,240,0)");
  ctx.fillStyle = rays;
  for (let i = 0; i < 7; i++) {
    const a = Math.PI * 0.36 + (i / 6 - 0.5) * 1.1 + Math.sin(t * 0.5 + i * 2) * 0.025;
    const half = 0.025 + rnd(i + 5) * 0.04;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.arc(sx, sy, len, a - half, a + half);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Ripple lines of light, like the surface seen from below.
  ctx.strokeStyle = "rgba(255,255,255,0.18)";
  ctx.lineWidth = Math.max(1, R * 0.02);
  ctx.beginPath();
  for (let k = 0; k < 3; k++) {
    const y = h * (0.05 + k * 0.06);
    for (let x = 0; x <= w; x += w / 12) {
      const yy = y + Math.sin(x * 0.03 + t * 1.2 + k) * R * 0.04;
      if (x === 0) ctx.moveTo(x, yy);
      else ctx.lineTo(x, yy);
    }
  }
  ctx.stroke();

  // Out-of-focus bubbles right at the lens: big soft discs of colour.
  for (let i = 0; i < 6; i++) {
    const r = R * (0.25 + rnd(i + 61) * 0.3);
    const x = rnd(i * 4.3 + 6) * w;
    const y = h * (0.08 + rnd(i * 3.1 + 2) * 0.6) + Math.sin(t * 0.7 + i) * r * 0.1;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `hsl(${FILM[i % FILM.length]} 100% 80% / 0.14)`);
    g.addColorStop(0.8, `hsl(${FILM[i % FILM.length]} 100% 80% / 0.1)`);
    g.addColorStop(1, `hsl(${FILM[i % FILM.length]} 100% 80% / 0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
  }

  // --- bubbles, far to near ----------------------------------------------
  const n = land ? 18 : 15;
  for (let i = 0; i < n; i++) {
    const depth = i % 3;
    const r = R * (0.07 + depth * 0.07 + rnd(i + 31) * 0.08);
    const travel = h + r * 4;
    const x = rnd(i * 2.9 + 1) * w + Math.sin(t * 1.1 + i) * r * 0.4;
    let y = h * (0.05 + rnd(i * 1.7 + 2) * 0.9) - ((t * (14 + depth * 12)) % travel);
    if (y < -r * 2) y += travel;
    bubble(ctx, x, y, r, t * 0.6 + i, false, 0.6 + depth * 0.18);
  }

  // --- the hero bubble -----------------------------------------------------
  const bob = Math.sin(t * 1.2) * R * 0.04;
  const glow = ctx.createRadialGradient(cx, cy + bob, R * 0.6, cx, cy + bob, R * 1.35);
  glow.addColorStop(0, "rgba(255,255,255,0.25)");
  glow.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(cx - R * 1.4, cy + bob - R * 1.4, R * 2.8, R * 2.8);
  bubble(ctx, cx, cy + bob, R * 0.92, 0.6 + t * 0.35, true);
  // Two baby bubbles still stuck to its side.
  bubble(ctx, cx + R * 0.86, cy + bob + R * 0.52, R * 0.26, 2 + t * 0.5, false);
  bubble(ctx, cx + R * 1.08, cy + bob + R * 0.2, R * 0.13, 4 + t * 0.5, false);

  // Droplets and twinkles.
  for (let i = 0; i < 10; i++) {
    const x = rnd(i * 6.1 + 3) * w;
    const y = rnd(i * 2.3 + 7) * h * 0.62;
    const s = R * (0.04 + rnd(i + 80) * 0.05) * (0.65 + 0.35 * Math.sin(t * 2.6 + i));
    sparkle(ctx, x, y, s, "rgba(255,255,255,0.9)");
  }
  sparkle(ctx, cx - R * 0.62, cy + bob - R * 0.72, R * 0.14, "rgba(255,255,255,0.95)");

  // --- calm bottom, vignette ---------------------------------------------
  const shade = ctx.createLinearGradient(0, h * 0.56, 0, h);
  shade.addColorStop(0, "rgba(8,24,80,0)");
  shade.addColorStop(0.45, "rgba(8,24,80,0.5)");
  shade.addColorStop(1, "rgba(5,14,54,0.9)");
  ctx.fillStyle = shade;
  ctx.fillRect(0, h * 0.56, w, h * 0.44);
  const v = ctx.createRadialGradient(cx, cy, Math.min(w, h) * 0.4, cx, cy, big * 0.85);
  v.addColorStop(0, "rgba(0,20,60,0)");
  v.addColorStop(1, "rgba(0,20,60,0.4)");
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, w, h);
};

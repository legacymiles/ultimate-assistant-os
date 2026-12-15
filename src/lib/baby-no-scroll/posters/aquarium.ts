// ---------------------------------------------------------------------------
// Poster: Aquarium.
//
// The game's tank: bright aqua at the surface going down to deep blue, god
// rays slanting through the water, far dunes, warm sand, seaweed swaying at
// the sides and a purple rock. Swimming right at the glass, one big friendly
// orange fish with white stripes turns toward you mid-swim; behind it the
// tank's other residents — the yellow puffer, the green turtle and a pink
// jellyfish — and a pinch of food flakes sinking, which is what the game is
// about: feed the fish and they all come to you.
//
// t sways the weed and fins, bobs the fish and lifts the bubbles; positions
// come from a fixed hash so t = 0 is a finished picture.
// ---------------------------------------------------------------------------

import type { PosterPainter } from "./types";

const TAU = Math.PI * 2;
const rnd = (i: number): number => {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
const hsl = (h: number, s: number, l: number, a = 1) => `hsl(${h} ${s}% ${l}% / ${a})`;

/** The hero fish, facing right, body length 2*L, centred on the origin. */
function bigFish(ctx: CanvasRenderingContext2D, L: number, hue: number, t: number) {
  const wag = Math.sin(t * 5) * 0.22;
  // Tail fin, wagging from the body's back.
  ctx.save();
  ctx.translate(-L * 0.82, 0);
  ctx.rotate(wag);
  const tail = ctx.createLinearGradient(0, 0, -L * 0.7, 0);
  tail.addColorStop(0, hsl(hue, 92, 55));
  tail.addColorStop(1, hsl(hue + 10, 100, 70));
  ctx.fillStyle = tail;
  ctx.beginPath();
  ctx.moveTo(L * 0.1, 0);
  ctx.quadraticCurveTo(-L * 0.4, -L * 0.2, -L * 0.62, -L * 0.62);
  ctx.quadraticCurveTo(-L * 0.42, 0, -L * 0.62, L * 0.62);
  ctx.quadraticCurveTo(-L * 0.4, L * 0.2, L * 0.1, 0);
  ctx.fill();
  ctx.strokeStyle = "rgba(40,10,0,0.6)";
  ctx.lineWidth = L * 0.035;
  ctx.stroke();
  ctx.restore();

  // Dorsal and belly fins.
  ctx.fillStyle = hsl(hue, 92, 55);
  ctx.strokeStyle = "rgba(40,10,0,0.6)";
  ctx.lineWidth = L * 0.035;
  ctx.beginPath();
  ctx.moveTo(-L * 0.45, -L * 0.5);
  ctx.quadraticCurveTo(-L * 0.05, -L * (1.05 + Math.sin(t * 3) * 0.04), L * 0.35, -L * 0.55);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-L * 0.3, L * 0.5);
  ctx.quadraticCurveTo(-L * 0.1, L * 0.85, L * 0.15, L * 0.52);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Body: a plump teardrop, nose to the right.
  const body = ctx.createRadialGradient(L * 0.2, -L * 0.3, L * 0.05, 0, 0, L * 1.05);
  body.addColorStop(0, hsl(hue + 12, 100, 80));
  body.addColorStop(0.55, hsl(hue, 92, 58));
  body.addColorStop(1, hsl(hue - 6, 85, 38));
  const bodyPath = () => {
    ctx.beginPath();
    ctx.moveTo(L * 0.98, L * 0.05);
    ctx.bezierCurveTo(L * 0.95, -L * 0.6, L * 0.1, -L * 0.72, -L * 0.45, -L * 0.48);
    ctx.bezierCurveTo(-L * 0.8, -L * 0.32, -L * 0.95, -L * 0.1, -L * 0.88, 0);
    ctx.bezierCurveTo(-L * 0.95, L * 0.1, -L * 0.8, L * 0.32, -L * 0.45, L * 0.48);
    ctx.bezierCurveTo(L * 0.1, L * 0.72, L * 0.95, L * 0.6, L * 0.98, L * 0.05);
    ctx.closePath();
  };
  ctx.fillStyle = body;
  bodyPath();
  ctx.save();
  ctx.fill();
  ctx.clip();
  // White stripes with a dark edge, clipped to the body.
  for (const sx of [0.42, -0.12, -0.6]) {
    ctx.fillStyle = "rgba(40,10,0,0.55)";
    ctx.beginPath();
    ctx.ellipse(L * sx, 0, L * 0.15, L * 0.9, 0.12, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#fffaf2";
    ctx.beginPath();
    ctx.ellipse(L * sx, 0, L * 0.1, L * 0.9, 0.12, 0, TAU);
    ctx.fill();
  }
  // Belly light.
  const belly = ctx.createLinearGradient(0, L * 0.1, 0, L * 0.7);
  belly.addColorStop(0, "rgba(255,240,200,0)");
  belly.addColorStop(1, "rgba(255,240,200,0.35)");
  ctx.fillStyle = belly;
  ctx.fillRect(-L, L * 0.1, L * 2, L * 0.7);
  ctx.restore();
  ctx.strokeStyle = "rgba(40,10,0,0.55)";
  ctx.lineWidth = L * 0.035;
  bodyPath();
  ctx.stroke();

  // Pectoral fin, waving.
  ctx.save();
  ctx.translate(L * 0.18, L * 0.18);
  ctx.rotate(0.5 + Math.sin(t * 4) * 0.25);
  ctx.fillStyle = hsl(hue + 8, 100, 66);
  ctx.beginPath();
  ctx.ellipse(-L * 0.14, 0, L * 0.2, L * 0.1, 0, 0, TAU);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Big friendly eye and smile.
  ctx.fillStyle = "#fff";
  ctx.beginPath();
  ctx.arc(L * 0.58, -L * 0.14, L * 0.2, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "#1a1030";
  ctx.beginPath();
  ctx.arc(L * 0.63, -L * 0.12, L * 0.12, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "#fff";
  ctx.beginPath();
  ctx.arc(L * 0.59, -L * 0.17, L * 0.05, 0, TAU);
  ctx.arc(L * 0.67, -L * 0.07, L * 0.022, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = "#5a1a10";
  ctx.lineWidth = L * 0.04;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(L * 0.78, L * 0.16, L * 0.12, 0.2, 1.6);
  ctx.stroke();
  ctx.fillStyle = "hsl(350 100% 74% / 0.6)";
  ctx.beginPath();
  ctx.ellipse(L * 0.5, L * 0.14, L * 0.09, L * 0.055, 0, 0, TAU);
  ctx.fill();
  // Gloss along the back.
  ctx.strokeStyle = "rgba(255,255,255,0.6)";
  ctx.lineWidth = L * 0.05;
  ctx.beginPath();
  ctx.moveTo(L * 0.6, -L * 0.48);
  ctx.quadraticCurveTo(L * 0.2, -L * 0.62, -L * 0.2, -L * 0.52);
  ctx.stroke();
}

function puffer(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, t: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(-1, 1);
  ctx.fillStyle = hsl(40, 90, 48);
  ctx.beginPath();
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * TAU;
    ctx.moveTo(Math.cos(a - 0.12) * r * 0.95, Math.sin(a - 0.12) * r * 0.95);
    ctx.lineTo(Math.cos(a) * r * 1.22, Math.sin(a) * r * 1.22);
    ctx.lineTo(Math.cos(a + 0.12) * r * 0.95, Math.sin(a + 0.12) * r * 0.95);
  }
  ctx.fill();
  ctx.fillStyle = hsl(48, 95, 60);
  ctx.beginPath();
  ctx.moveTo(-r * 0.9, 0);
  ctx.lineTo(-r * 1.4, -r * 0.4 + Math.sin(t * 6) * r * 0.1);
  ctx.lineTo(-r * 1.4, r * 0.4 + Math.sin(t * 6) * r * 0.1);
  ctx.fill();
  const g = ctx.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.1, 0, 0, r);
  g.addColorStop(0, hsl(52, 100, 84));
  g.addColorStop(0.6, hsl(46, 95, 60));
  g.addColorStop(1, hsl(36, 90, 42));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "#fff";
  ctx.beginPath();
  ctx.arc(r * 0.45, -r * 0.2, r * 0.24, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "#1a1030";
  ctx.beginPath();
  ctx.arc(r * 0.5, -r * 0.18, r * 0.13, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "#c2410c";
  ctx.beginPath();
  ctx.ellipse(r * 0.82, r * 0.25, r * 0.1, r * 0.13, 0, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function turtle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, t: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.15);
  const flap = Math.sin(t * 2) * 0.3;
  ctx.fillStyle = hsl(120, 45, 55);
  for (const [fx, fy, a] of [
    [r * 0.5, -r * 0.5, -0.6 + flap],
    [r * 0.5, r * 0.45, 0.6 - flap],
    [-r * 0.6, r * 0.4, 0.4],
  ] as const) {
    ctx.save();
    ctx.translate(fx, fy);
    ctx.rotate(a);
    ctx.beginPath();
    ctx.ellipse(r * 0.2, 0, r * 0.38, r * 0.14, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
  ctx.beginPath();
  ctx.ellipse(r * 1.05, -r * 0.05, r * 0.3, r * 0.24, 0, 0, TAU);
  ctx.fill();
  const shell = ctx.createRadialGradient(-r * 0.2, -r * 0.3, r * 0.1, 0, 0, r);
  shell.addColorStop(0, hsl(95, 60, 62));
  shell.addColorStop(1, hsl(145, 55, 28));
  ctx.fillStyle = shell;
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 0.85, r * 0.62, 0, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = hsl(80, 60, 75, 0.7);
  ctx.lineWidth = r * 0.05;
  ctx.beginPath();
  ctx.moveTo(-r * 0.3, -r * 0.55);
  ctx.lineTo(-r * 0.25, 0);
  ctx.lineTo(-r * 0.3, r * 0.55);
  ctx.moveTo(r * 0.3, -r * 0.55);
  ctx.lineTo(r * 0.25, 0);
  ctx.lineTo(r * 0.3, r * 0.55);
  ctx.moveTo(-r * 0.85, 0);
  ctx.lineTo(r * 0.85, 0);
  ctx.stroke();
  ctx.fillStyle = "#1a1030";
  ctx.beginPath();
  ctx.arc(r * 1.15, -r * 0.1, r * 0.06, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function jellyfish(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, t: number) {
  const pulse = 1 + Math.sin(t * 2.4) * 0.06;
  ctx.strokeStyle = hsl(320, 90, 78, 0.6);
  ctx.lineWidth = r * 0.08;
  ctx.lineCap = "round";
  ctx.beginPath();
  for (let i = 0; i < 4; i++) {
    const x0 = x + (i - 1.5) * r * 0.4;
    ctx.moveTo(x0, y + r * 0.2);
    ctx.bezierCurveTo(
      x0 + Math.sin(t * 2 + i) * r * 0.3,
      y + r * 0.8,
      x0 - Math.sin(t * 2 + i) * r * 0.3,
      y + r * 1.2,
      x0 + Math.sin(t * 2.4 + i) * r * 0.2,
      y + r * 1.7,
    );
  }
  ctx.stroke();
  const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.4, r * 0.1, x, y, r * 1.1);
  g.addColorStop(0, hsl(320, 100, 90, 0.95));
  g.addColorStop(1, hsl(300, 90, 62, 0.8));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(x, y + r * 0.2, r * pulse, r * 0.2, 0, 0, Math.PI);
  ctx.ellipse(x, y + r * 0.2, r * pulse, r * 1.0 / pulse, 0, 0, Math.PI, true);
  ctx.fill();
  ctx.fillStyle = "#3a1040";
  ctx.beginPath();
  ctx.arc(x - r * 0.3, y - r * 0.05, r * 0.09, 0, TAU);
  ctx.arc(x + r * 0.3, y - r * 0.05, r * 0.09, 0, TAU);
  ctx.fill();
}

export const paint: PosterPainter = (ctx, w, h, t) => {
  const land = w > h * 1.15;
  const cx = land ? w * 0.6 : w * 0.5;
  const cy = h * (land ? 0.42 : 0.38);
  const R = Math.min(land ? w * 0.3 : w * 0.4, h * 0.29);
  const big = Math.max(w, h);

  // --- water --------------------------------------------------------------------
  const water = ctx.createLinearGradient(0, 0, 0, h);
  water.addColorStop(0, "#8ff0f7");
  water.addColorStop(0.12, "#3fcbe9");
  water.addColorStop(0.45, "#1a8bd2");
  water.addColorStop(0.8, "#105ca8");
  water.addColorStop(1, "#0a3f82");
  ctx.fillStyle = water;
  ctx.fillRect(0, 0, w, h);
  const sun = ctx.createRadialGradient(w * 0.35, -h * 0.05, 0, w * 0.35, -h * 0.05, big * 0.6);
  sun.addColorStop(0, "rgba(255,255,225,0.5)");
  sun.addColorStop(1, "rgba(255,255,225,0)");
  ctx.fillStyle = sun;
  ctx.fillRect(0, 0, w, h);
  // Surface shimmer.
  ctx.strokeStyle = "rgba(255,255,255,0.35)";
  ctx.lineWidth = Math.max(1.5, R * 0.025);
  ctx.beginPath();
  for (let x = 0; x <= w + 10; x += w / 14) {
    const y = h * 0.03 + Math.sin(x * 0.04 + t * 1.5) * R * 0.03;
    if (x === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  // God rays.
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const sx = w * 0.35;
  const sy = -h * 0.15;
  const len = big * 1.2;
  const rg = ctx.createRadialGradient(sx, sy, 0, sx, sy, len);
  rg.addColorStop(0, "rgba(255,255,230,0.28)");
  rg.addColorStop(0.75, "rgba(255,255,230,0.04)");
  rg.addColorStop(1, "rgba(255,255,230,0)");
  ctx.fillStyle = rg;
  for (let i = 0; i < 6; i++) {
    const a = Math.PI * 0.42 + (i / 5 - 0.5) * 1.0 + Math.sin(t * 0.6 + i * 1.7) * 0.03;
    const half = 0.025 + rnd(i + 12) * 0.03;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.arc(sx, sy, len, a - half, a + half);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // --- far dunes, rock, sand ---------------------------------------------------
  const dunesY = h * 0.66;
  const dg = ctx.createLinearGradient(0, dunesY - h * 0.08, 0, h);
  dg.addColorStop(0, "#5aa6c9");
  dg.addColorStop(1, "#3a82ad");
  ctx.fillStyle = dg;
  ctx.beginPath();
  ctx.moveTo(0, h);
  ctx.lineTo(0, dunesY);
  ctx.quadraticCurveTo(w * 0.25, dunesY - h * 0.09, w * 0.5, dunesY - h * 0.02);
  ctx.quadraticCurveTo(w * 0.78, dunesY - h * 0.1, w, dunesY - h * 0.03);
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fill();
  // Purple rock with a crack of light.
  {
    const rx = land ? w * 0.18 : w * 0.82;
    const ry = h * 0.72;
    const rr = R * 0.55;
    const g = ctx.createRadialGradient(rx - rr * 0.3, ry - rr * 0.4, rr * 0.1, rx, ry, rr * 1.2);
    g.addColorStop(0, "#b7a9d6");
    g.addColorStop(1, "#5f4f8c");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(rx - rr * 1.2, ry + rr * 0.3);
    ctx.quadraticCurveTo(rx - rr * 1.1, ry - rr * 0.9, rx - rr * 0.1, ry - rr * 0.8);
    ctx.quadraticCurveTo(rx + rr * 1.1, ry - rr * 0.7, rx + rr * 1.2, ry + rr * 0.3);
    ctx.closePath();
    ctx.fill();
  }
  const sandY = h * 0.75;
  const sg = ctx.createLinearGradient(0, sandY, 0, h);
  sg.addColorStop(0, "#ffe6b0");
  sg.addColorStop(0.4, "#f3c77f");
  sg.addColorStop(1, "#d39a58");
  ctx.fillStyle = sg;
  ctx.beginPath();
  ctx.moveTo(0, h);
  ctx.lineTo(0, sandY + h * 0.02);
  ctx.quadraticCurveTo(w * 0.3, sandY - h * 0.04, w * 0.6, sandY + h * 0.01);
  ctx.quadraticCurveTo(w * 0.85, sandY + h * 0.04, w, sandY - h * 0.01);
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fill();

  // Seaweed at both sides, swaying.
  ctx.lineCap = "round";
  for (let i = 0; i < 7; i++) {
    const left = i < 4;
    const x = left ? w * (0.02 + i * 0.05) : w * (0.82 + (i - 4) * 0.06);
    const base = h * (0.8 + rnd(i + 4) * 0.08);
    const tall = h * (0.28 + rnd(i + 14) * 0.2);
    const sway = Math.sin(t * 1.2 + i) * R * 0.15;
    ctx.strokeStyle = hsl(130 + (i % 3) * 18, 60, 34 + (i % 2) * 10);
    ctx.lineWidth = R * (0.08 + rnd(i + 24) * 0.05);
    ctx.beginPath();
    ctx.moveTo(x, base);
    ctx.bezierCurveTo(x + R * 0.2, base - tall * 0.35, x - R * 0.2 + sway, base - tall * 0.65, x + sway * 1.4, base - tall);
    ctx.stroke();
  }

  // --- the residents, back to front -------------------------------------------
  const side = land ? 1.6 : 1.0;
  turtle(ctx, cx - R * side * 0.95, cy - R * 0.72 + Math.sin(t * 0.9) * R * 0.05, R * 0.32, t);
  jellyfish(ctx, cx + R * side * 0.9, cy - R * 0.95 + Math.sin(t * 1.2) * R * 0.08, R * 0.2, t);
  puffer(ctx, cx - R * side * 0.88, cy + R * 0.6 + Math.sin(t * 1.5 + 1) * R * 0.05, R * 0.27, t);

  // Food flakes drifting down from the top, where a finger tapped.
  for (let i = 0; i < 9; i++) {
    const p = (((rnd(i + 2) + t * 0.08) % 1) + 1) % 1;
    const x = cx + R * 0.9 + (rnd(i * 3.1) - 0.5) * R * 0.9 + Math.sin(t * 2 + i) * R * 0.05;
    const y = h * 0.05 + p * h * 0.4;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(t * 2 + i);
    ctx.fillStyle = hsl(i % 2 ? 30 : 12, 90, 62);
    ctx.fillRect(-R * 0.03, -R * 0.02, R * 0.06, R * 0.04);
    ctx.restore();
  }

  // The hero fish, nosing up-right toward the food.
  ctx.save();
  ctx.translate(cx + Math.sin(t * 0.8) * R * 0.05, cy + Math.sin(t * 1.3) * R * 0.05);
  ctx.rotate(-0.22 + Math.sin(t * 1.1) * 0.04);
  bigFish(ctx, R * 0.95, 20, t);
  ctx.restore();

  // Bubbles: a string from the fish's mouth, others rising.
  ctx.lineWidth = Math.max(1, R * 0.02);
  for (let i = 0; i < 14; i++) {
    const r = R * (0.03 + rnd(i + 40) * 0.05);
    const p = (((rnd(i + 7) + t * 0.1 * (1 + (i % 3) * 0.3)) % 1) + 1) % 1;
    const x = i < 5 ? cx + R * 1.05 + Math.sin(t * 3 + i) * r : rnd(i * 2.9) * w;
    const y = i < 5 ? cy - R * 0.3 - p * h * 0.32 : h * 0.8 - p * h * 0.75;
    ctx.strokeStyle = "rgba(255,255,255,0.7)";
    ctx.fillStyle = "rgba(220,250,255,0.18)";
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
    ctx.stroke();
  }

  // --- calm bottom, vignette ---------------------------------------------------
  const shade = ctx.createLinearGradient(0, h * 0.58, 0, h);
  shade.addColorStop(0, "rgba(4,30,70,0)");
  shade.addColorStop(0.45, "rgba(4,30,70,0.55)");
  shade.addColorStop(1, "rgba(2,18,48,0.9)");
  ctx.fillStyle = shade;
  ctx.fillRect(0, h * 0.58, w, h * 0.42);
  const v = ctx.createRadialGradient(cx, cy, Math.min(w, h) * 0.4, cx, cy, big * 0.85);
  v.addColorStop(0, "rgba(0,25,70,0)");
  v.addColorStop(1, "rgba(0,25,70,0.45)");
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, w, h);
};

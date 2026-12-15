// ---------------------------------------------------------------------------
// Poster: Peekaboo.
//
// The game's meadow on a perfect day: sky-blue fading to pale, a warm sun with
// slow rays, puffy clouds, layered green hills dotted with flowers. In front,
// one big round bush — and a white bunny bursting up out of it with ears high,
// paws on the leaves and a huge "boo!" grin, little pop lines round its head.
// A yellow duckling peeks over a log at the side, because the game is "who is
// hiding?" and the answer is never just one friend.
//
// The bunny is drawn between the bush's back leaves and its front leaves, the
// same trick the game uses, so it really rises from inside. t lifts the bunny
// and rustles the bush; t = 0 is the moment of the pop.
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

function flower(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, hue: number) {
  ctx.fillStyle = hsl(hue, 95, 72);
  ctx.beginPath();
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU;
    ctx.moveTo(x + Math.cos(a) * r * 0.55 + r * 0.45, y + Math.sin(a) * r * 0.55);
    ctx.arc(x + Math.cos(a) * r * 0.55, y + Math.sin(a) * r * 0.55, r * 0.45, 0, TAU);
  }
  ctx.fill();
  ctx.fillStyle = "#ffd54a";
  ctx.beginPath();
  ctx.arc(x, y, r * 0.35, 0, TAU);
  ctx.fill();
}

/** A cluster of leafy balls: the bush. `front` draws only the lower, nearer row. */
function bush(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rustle: number, front: boolean) {
  const balls: [number, number, number][] = front
    ? [
        [-0.75, 0.25, 0.48],
        [-0.25, 0.38, 0.52],
        [0.28, 0.38, 0.52],
        [0.78, 0.25, 0.46],
      ]
    : [
        [-0.85, -0.05, 0.5],
        [-0.42, -0.35, 0.58],
        [0.1, -0.45, 0.6],
        [0.6, -0.3, 0.55],
        [0.95, 0.0, 0.45],
      ];
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rustle);
  for (const [bx, by, br] of balls) {
    const g = ctx.createRadialGradient(bx * r - br * r * 0.35, by * r - br * r * 0.45, br * r * 0.1, bx * r, by * r, br * r);
    g.addColorStop(0, front ? "#a7ef7c" : "#8fdc6a");
    g.addColorStop(0.6, front ? "#5cc244" : "#45a83a");
    g.addColorStop(1, front ? "#2f8a2e" : "#256f2a");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(bx * r, by * r, br * r, 0, TAU);
    ctx.fill();
  }
  // Leaf glints.
  ctx.fillStyle = "rgba(230,255,200,0.55)";
  ctx.beginPath();
  for (const [bx, by, br] of balls) {
    ctx.moveTo(bx * r - br * r * 0.3, by * r - br * r * 0.45);
    ctx.ellipse(bx * r - br * r * 0.42, by * r - br * r * 0.45, br * r * 0.14, br * r * 0.08, -0.6, 0, TAU);
  }
  ctx.fill();
  if (front) {
    // Berries.
    ctx.fillStyle = "#ff4d6d";
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const bx = (rnd(i + 5) - 0.5) * r * 1.6;
      const by = r * (0.2 + rnd(i + 9) * 0.35);
      ctx.moveTo(bx + r * 0.05, by);
      ctx.arc(bx, by, r * 0.05, 0, TAU);
    }
    ctx.fill();
  }
  ctx.restore();
}

function bunny(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, t: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.08 + Math.sin(t * 2) * 0.04);
  const fur = ctx.createRadialGradient(-r * 0.3, -r * 0.4, r * 0.1, 0, 0, r * 1.1);
  fur.addColorStop(0, "#ffffff");
  fur.addColorStop(0.7, "#fff4f0");
  fur.addColorStop(1, "#e8d6dc");
  // Ears, one flopping a bit.
  for (const [s, tilt] of [
    [-1, -0.22 + Math.sin(t * 3) * 0.05],
    [1, 0.35 + Math.sin(t * 3 + 1) * 0.08],
  ] as const) {
    ctx.save();
    ctx.translate(s * r * 0.38, -r * 0.7);
    ctx.rotate(tilt);
    ctx.fillStyle = fur;
    ctx.beginPath();
    ctx.ellipse(0, -r * 0.6, r * 0.24, r * 0.68, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#ffb3c8";
    ctx.beginPath();
    ctx.ellipse(0, -r * 0.55, r * 0.12, r * 0.5, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
  // Body under the head.
  ctx.fillStyle = fur;
  ctx.beginPath();
  ctx.ellipse(0, r * 0.95, r * 0.8, r * 0.7, 0, 0, TAU);
  ctx.fill();
  // Head.
  ctx.beginPath();
  ctx.ellipse(0, 0, r, r * 0.9, 0, 0, TAU);
  ctx.fill();
  // Face: happy closed-arc eyes would hide the surprise, so big open eyes.
  for (const s of [-1, 1]) {
    ctx.fillStyle = "#24163a";
    ctx.beginPath();
    ctx.ellipse(s * r * 0.36, -r * 0.08, r * 0.13, r * 0.17, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(s * r * 0.36 - r * 0.04, -r * 0.14, r * 0.05, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "rgba(255,130,160,0.5)";
    ctx.beginPath();
    ctx.ellipse(s * r * 0.58, r * 0.2, r * 0.15, r * 0.09, 0, 0, TAU);
    ctx.fill();
  }
  ctx.fillStyle = "#ff8fab";
  ctx.beginPath();
  ctx.ellipse(0, r * 0.12, r * 0.1, r * 0.07, 0, 0, TAU);
  ctx.fill();
  // "Boo!" mouth: open wide, with two buck teeth.
  ctx.fillStyle = "#7a1f3d";
  ctx.beginPath();
  ctx.moveTo(-r * 0.26, r * 0.26);
  ctx.quadraticCurveTo(0, r * 0.75, r * 0.26, r * 0.26);
  ctx.quadraticCurveTo(0, r * 0.34, -r * 0.26, r * 0.26);
  ctx.fill();
  ctx.fillStyle = "#fff";
  ctx.fillRect(-r * 0.09, r * 0.28, r * 0.08, r * 0.1);
  ctx.fillRect(r * 0.01, r * 0.28, r * 0.08, r * 0.1);
  ctx.restore();
}

function paws(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.fillStyle = "#fff8f6";
  ctx.strokeStyle = "rgba(180,140,160,0.5)";
  ctx.lineWidth = r * 0.03;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(x + s * r * 0.55, y, r * 0.24, r * 0.17, s * 0.3, 0, TAU);
    ctx.fill();
    ctx.stroke();
  }
}

function duck(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, t: number) {
  ctx.save();
  ctx.translate(x, y + Math.sin(t * 2.5 + 1) * r * 0.06);
  ctx.rotate(0.15);
  const g = ctx.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.1, 0, 0, r);
  g.addColorStop(0, "#fff7b0");
  g.addColorStop(1, "#f5b800");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "#ff8a1f";
  ctx.beginPath();
  ctx.ellipse(r * 0.55, r * 0.2, r * 0.38, r * 0.16, 0.1, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "#24163a";
  ctx.beginPath();
  ctx.arc(r * 0.25, -r * 0.2, r * 0.13, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "#fff";
  ctx.beginPath();
  ctx.arc(r * 0.21, -r * 0.25, r * 0.05, 0, TAU);
  ctx.fill();
  // Tuft.
  ctx.strokeStyle = "#f5b800";
  ctx.lineWidth = r * 0.1;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-r * 0.1, -r * 0.9);
  ctx.quadraticCurveTo(0, -r * 1.3, r * 0.2, -r * 1.15);
  ctx.stroke();
  ctx.restore();
}

export const paint: PosterPainter = (ctx, w, h, t) => {
  const land = w > h * 1.15;
  const cx = land ? w * 0.6 : w * 0.5;
  const R = Math.min(land ? w * 0.3 : w * 0.4, h * 0.29);
  const big = Math.max(w, h);
  const horizon = h * 0.46;
  const bushY = h * 0.56;

  // --- sky ---------------------------------------------------------------------
  const sky = ctx.createLinearGradient(0, 0, 0, horizon);
  sky.addColorStop(0, "#5cc3ff");
  sky.addColorStop(0.7, "#bdeeff");
  sky.addColorStop(1, "#effbe8");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, horizon + 4);

  // Sun and rays, high on the side away from the duck.
  const sunX = land ? w * 0.9 : w * 0.85;
  const sunY = h * 0.08;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const rg = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, big * 0.8);
  rg.addColorStop(0, "rgba(255,250,200,0.35)");
  rg.addColorStop(1, "rgba(255,250,200,0)");
  ctx.fillStyle = rg;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU + t * 0.04;
    ctx.beginPath();
    ctx.moveTo(sunX, sunY);
    ctx.arc(sunX, sunY, big * 0.8, a - 0.06, a + 0.06);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  const sg = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, R * 0.4);
  sg.addColorStop(0, "#fffbe0");
  sg.addColorStop(0.6, "#ffe066");
  sg.addColorStop(1, "rgba(255,220,90,0)");
  ctx.fillStyle = sg;
  ctx.beginPath();
  ctx.arc(sunX, sunY, R * 0.4, 0, TAU);
  ctx.fill();

  // Clouds.
  for (let i = 0; i < 3; i++) {
    const s = R * (0.3 + rnd(i + 2) * 0.25);
    const span = w + s * 4;
    const x = (((rnd(i * 3.3) * span + t * (6 + i * 3)) % span) + span) % span - s * 2;
    const y = h * (0.07 + rnd(i * 2.2 + 1) * 0.16);
    ctx.fillStyle = "rgba(255,255,255,0.92)";
    ctx.beginPath();
    ctx.arc(x, y, s * 0.45, 0, TAU);
    ctx.arc(x + s * 0.5, y + s * 0.1, s * 0.34, 0, TAU);
    ctx.arc(x - s * 0.5, y + s * 0.12, s * 0.3, 0, TAU);
    ctx.fill();
  }

  // --- hills, far to near --------------------------------------------------
  const hills: [string, string, number, number][] = [
    ["#b8ec9a", "#8fd677", horizon - h * 0.04, 0.9],
    ["#86d76a", "#5ebd4a", horizon + h * 0.04, 1.6],
    ["#6cc955", "#3f9e3a", horizon + h * 0.12, 2.3],
  ];
  hills.forEach(([c0, c1, y, f], k) => {
    const g = ctx.createLinearGradient(0, y - h * 0.06, 0, h);
    g.addColorStop(0, c0);
    g.addColorStop(1, c1);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(0, y);
    for (let i = 1; i <= 4; i++) {
      const x = (i / 4) * w;
      ctx.quadraticCurveTo(x - w / 8, y - h * (0.05 + rnd(k * 7 + i) * 0.06) / f * 1.6, x, y + (i % 2 ? h * 0.01 : -h * 0.01));
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();
  });
  // Flowers scattered on the nearer hills.
  for (let i = 0; i < 16; i++) {
    const x = rnd(i * 2.9 + 4) * w;
    const y = horizon + h * (0.06 + rnd(i * 1.3 + 7) * 0.2);
    flower(ctx, x, y, R * (0.04 + rnd(i + 3) * 0.03) * (0.6 + (y - horizon) / (h * 0.3)), [350, 52, 300, 18, 200][i % 5]);
  }

  // --- the duck behind its log ---------------------------------------------
  {
    const lx = land ? cx - R * 1.7 : cx - R * 1.0;
    const ly = bushY + R * 0.18;
    duck(ctx, lx + R * 0.05, ly - R * 0.3, R * 0.26, t);
    const lg = ctx.createLinearGradient(0, ly - R * 0.18, 0, ly + R * 0.18);
    lg.addColorStop(0, "#c08552");
    lg.addColorStop(1, "#7a4a2c");
    ctx.fillStyle = lg;
    ctx.beginPath();
    ctx.ellipse(lx, ly, R * 0.5, R * 0.18, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#f2c27f";
    ctx.beginPath();
    ctx.ellipse(lx + R * 0.47, ly, R * 0.07, R * 0.17, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = "#a9744a";
    ctx.lineWidth = R * 0.02;
    ctx.beginPath();
    ctx.ellipse(lx + R * 0.47, ly, R * 0.035, R * 0.09, 0, 0, TAU);
    ctx.stroke();
  }

  // --- the bush and the bunny ------------------------------------------------
  const rustle = Math.sin(t * 9) * 0.015 * (0.5 + 0.5 * Math.sin(t * 1.3));
  const br = R * 0.95;
  const bx = cx + R * (land ? 0.1 : 0.12);
  ctx.fillStyle = "rgba(20,70,20,0.3)";
  ctx.beginPath();
  ctx.ellipse(bx, bushY + br * 0.78, br * 1.4, br * 0.18, 0, 0, TAU);
  ctx.fill();
  bush(ctx, bx, bushY, br, rustle, false);
  const rise = (0.5 + 0.5 * Math.sin(t * 1.6)) * R * 0.06;
  const headY = bushY - br * 0.6 - rise;
  // Pop lines around the head.
  ctx.strokeStyle = "rgba(255,255,255,0.95)";
  ctx.lineWidth = Math.max(2, R * 0.035);
  ctx.lineCap = "round";
  ctx.beginPath();
  for (let k = 0; k < 7; k++) {
    const a = -Math.PI / 2 + (k / 6 - 0.5) * 2.6;
    const r0 = R * 0.95;
    const r1 = R * (1.15 + 0.05 * Math.sin(t * 6 + k));
    ctx.moveTo(bx + Math.cos(a) * r0, headY - R * 0.15 + Math.sin(a) * r0);
    ctx.lineTo(bx + Math.cos(a) * r1, headY - R * 0.15 + Math.sin(a) * r1);
  }
  ctx.stroke();
  bunny(ctx, bx, headY, R * 0.5, t);
  bush(ctx, bx, bushY + br * 0.18, br, -rustle, true);
  paws(ctx, bx, bushY - br * 0.08 - rise * 0.6, R * 0.5);

  // Butterflies and sparkles.
  for (let i = 0; i < 2; i++) {
    const x = bx + (i ? 1 : -1) * R * (land ? 1.3 : 0.95) + Math.sin(t * 1.2 + i * 3) * R * 0.1;
    const y = headY - R * (0.6 + i * 0.25) + Math.cos(t * 1.5 + i) * R * 0.08;
    const flap = 0.55 + 0.45 * Math.abs(Math.sin(t * 7 + i));
    const s = R * 0.13;
    ctx.fillStyle = hsl(i ? 300 : 195, 95, 68);
    ctx.beginPath();
    ctx.ellipse(x - s * 0.55 * flap, y - s * 0.2, s * 0.6 * flap, s * 0.5, -0.4, 0, TAU);
    ctx.ellipse(x + s * 0.55 * flap, y - s * 0.2, s * 0.6 * flap, s * 0.5, 0.4, 0, TAU);
    ctx.fill();
    ctx.fillStyle = hsl(i ? 330 : 220, 90, 62);
    ctx.beginPath();
    ctx.ellipse(x - s * 0.4 * flap, y + s * 0.35, s * 0.4 * flap, s * 0.32, 0.4, 0, TAU);
    ctx.ellipse(x + s * 0.4 * flap, y + s * 0.35, s * 0.4 * flap, s * 0.32, -0.4, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#24163a";
    ctx.fillRect(x - s * 0.06, y - s * 0.5, s * 0.12, s * 1.1);
  }
  for (let i = 0; i < 7; i++) {
    const x = rnd(i * 4.9 + 2) * w;
    const y = rnd(i * 3.1 + 6) * h * 0.5;
    sparkle(ctx, x, y, R * (0.04 + rnd(i + 20) * 0.05) * (0.7 + 0.3 * Math.sin(t * 3 + i)), "rgba(255,255,255,0.95)");
  }

  // --- calm bottom, vignette -----------------------------------------------
  const shade = ctx.createLinearGradient(0, h * 0.6, 0, h);
  shade.addColorStop(0, "rgba(10,50,20,0)");
  shade.addColorStop(0.45, "rgba(10,50,20,0.55)");
  shade.addColorStop(1, "rgba(6,32,14,0.9)");
  ctx.fillStyle = shade;
  ctx.fillRect(0, h * 0.6, w, h * 0.4);
  const v = ctx.createRadialGradient(cx, h * 0.4, Math.min(w, h) * 0.4, cx, h * 0.4, big * 0.85);
  v.addColorStop(0, "rgba(0,40,30,0)");
  v.addColorStop(1, "rgba(0,40,30,0.3)");
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, w, h);
};

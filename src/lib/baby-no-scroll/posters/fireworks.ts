// ---------------------------------------------------------------------------
// Poster: Fireworks.
//
// The game's night: deep navy sky, a cream moon, and a sleeping town whose
// rooftops and lit windows sit along the bottom (which is also where the title
// goes, so the town is kept dark and quiet). Above it, the show: one huge gold
// chrysanthemum bursting right in the middle with pink tips, a heart-shaped
// burst and a blue ring to the sides, a rocket still climbing, and the whole
// sky lit warm by the blast — the "big" feeling the game is built around.
//
// Sparks are added with 'lighter' so where they cross they bloom white, like
// the game. Spark positions are pure maths on the burst, so t = 0 is a full
// burst and t only breathes it, twinkles the tips and lifts the rocket.
// ---------------------------------------------------------------------------

import type { PosterPainter } from "./types";

const TAU = Math.PI * 2;
const rnd = (i: number): number => {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

function dot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.moveTo(x + r, y);
  ctx.arc(x, y, r, 0, TAU);
}

/** A round burst: streaks from the centre, a glowing head on each. */
function burst(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  count: number,
  core: string,
  tip: string,
  t: number,
  seed: number,
) {
  const breathe = 1 + Math.sin(t * 1.6 + seed) * 0.03;
  ctx.lineCap = "round";
  // Wide faint pass then a thin bright pass: the streak's glow and its core.
  for (const [width, colour] of [
    [r * 0.045, core.replace("A", "0.22")],
    [r * 0.014, core.replace("A", "0.95")],
  ] as const) {
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    ctx.beginPath();
    for (let i = 0; i < count; i++) {
      const a = (i / count) * TAU + seed;
      const len = r * (0.82 + rnd(i + seed * 10) * 0.18) * breathe;
      // Streaks droop a little at the end: gravity has started.
      ctx.moveTo(x + Math.cos(a) * r * 0.18, y + Math.sin(a) * r * 0.18);
      ctx.quadraticCurveTo(
        x + Math.cos(a) * len * 0.7,
        y + Math.sin(a) * len * 0.7,
        x + Math.cos(a) * len,
        y + Math.sin(a) * len + r * 0.06,
      );
    }
    ctx.stroke();
  }
  ctx.fillStyle = tip;
  ctx.beginPath();
  for (let i = 0; i < count; i++) {
    const a = (i / count) * TAU + seed;
    const len = r * (0.82 + rnd(i + seed * 10) * 0.18) * breathe;
    const tw = 0.6 + 0.4 * Math.sin(t * 6 + i * 2.3);
    dot(ctx, x + Math.cos(a) * len, y + Math.sin(a) * len + r * 0.06, r * 0.035 * tw + 0.8);
  }
  ctx.fill();
  // Hot core.
  const g = ctx.createRadialGradient(x, y, 0, x, y, r * 0.35);
  g.addColorStop(0, "rgba(255,255,240,0.9)");
  g.addColorStop(1, "rgba(255,255,240,0)");
  ctx.fillStyle = g;
  ctx.fillRect(x - r * 0.35, y - r * 0.35, r * 0.7, r * 0.7);
}

export const paint: PosterPainter = (ctx, w, h, t) => {
  const land = w > h * 1.15;
  const cx = land ? w * 0.6 : w * 0.5;
  const cy = h * (land ? 0.38 : 0.34);
  const R = Math.min(land ? w * 0.3 : w * 0.4, h * 0.29);
  const big = Math.max(w, h);

  // --- night sky -------------------------------------------------------------
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, "#03051a");
  sky.addColorStop(0.5, "#0f1546");
  sky.addColorStop(0.78, "#2c2366");
  sky.addColorStop(1, "#4a2c6e");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = "rgba(255,255,255,0.8)";
  ctx.beginPath();
  for (let i = 0; i < 46; i++) {
    const a = 0.5 + 0.5 * Math.sin(t * 2.2 + i * 1.3);
    dot(ctx, rnd(i * 2.2) * w, rnd(i * 3.7 + 1) * h * 0.62, 0.5 + rnd(i + 9) * 1.1 * a);
  }
  ctx.fill();

  // Moon, top corner opposite the hero's lean.
  const mx = land ? w * 0.14 : w * 0.16;
  const my = h * 0.12;
  const mr = R * 0.22;
  const mg = ctx.createRadialGradient(mx, my, mr, mx, my, mr * 4);
  mg.addColorStop(0, "rgba(255,245,210,0.25)");
  mg.addColorStop(1, "rgba(255,245,210,0)");
  ctx.fillStyle = mg;
  ctx.fillRect(mx - mr * 4, my - mr * 4, mr * 8, mr * 8);
  const disc = ctx.createRadialGradient(mx - mr * 0.3, my - mr * 0.3, mr * 0.1, mx, my, mr);
  disc.addColorStop(0, "#fffbe8");
  disc.addColorStop(0.7, "#f6e9b8");
  disc.addColorStop(1, "#e2cf8e");
  ctx.fillStyle = disc;
  ctx.beginPath();
  ctx.arc(mx, my, mr, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "rgba(200,180,120,0.35)";
  ctx.beginPath();
  dot(ctx, mx + mr * 0.3, my + mr * 0.2, mr * 0.18);
  dot(ctx, mx - mr * 0.25, my + mr * 0.4, mr * 0.11);
  ctx.fill();

  // The blast lights the whole sky.
  const flash = ctx.createRadialGradient(cx, cy, 0, cx, cy, big * 0.75);
  flash.addColorStop(0, `rgba(255,170,90,${0.32 + Math.sin(t * 1.6) * 0.04})`);
  flash.addColorStop(0.5, "rgba(200,80,160,0.12)");
  flash.addColorStop(1, "rgba(200,80,160,0)");
  ctx.fillStyle = flash;
  ctx.fillRect(0, 0, w, h);

  // --- the show ------------------------------------------------------------
  ctx.save();
  ctx.globalCompositeOperation = "lighter";

  // Rocket climbing from the town toward its own burst-to-be.
  const rp = ((t * 0.35) % 1 + 1) % 1;
  const rx = cx + R * (land ? -1.55 : 1.0);
  const ry0 = h * 0.7;
  const ry = ry0 - (h * 0.3) * (0.55 + rp * 0.45);
  const trail = ctx.createLinearGradient(rx, ry0, rx, ry);
  trail.addColorStop(0, "rgba(255,200,120,0)");
  trail.addColorStop(1, "rgba(255,220,150,0.9)");
  ctx.strokeStyle = trail;
  ctx.lineWidth = R * 0.025;
  ctx.beginPath();
  ctx.moveTo(rx - R * 0.08, ry0);
  ctx.quadraticCurveTo(rx - R * 0.02, (ry0 + ry) / 2, rx, ry);
  ctx.stroke();
  ctx.fillStyle = "rgba(255,250,220,1)";
  ctx.beginPath();
  dot(ctx, rx, ry, R * 0.035);
  ctx.fill();

  // Side bursts first, so the hero sits on top.
  const side = land ? 1.55 : 1.0;
  // A blue-violet ring, upper left.
  {
    // On a tall card the moon has the top left, so the ring takes the top right.
    const bx = land ? cx - R * side * 0.95 : cx + R * 0.88;
    const by = cy - R * (land ? 0.62 : 0.78);
    const br = R * 0.48;
    ctx.fillStyle = "rgba(140,190,255,0.95)";
    ctx.beginPath();
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * TAU;
      dot(ctx, bx + Math.cos(a) * br, by + Math.sin(a) * br * 0.9, br * 0.05 * (0.7 + 0.3 * Math.sin(t * 5 + i)));
    }
    ctx.fill();
    ctx.strokeStyle = "rgba(160,120,255,0.3)";
    ctx.lineWidth = br * 0.1;
    ctx.beginPath();
    ctx.ellipse(bx, by, br, br * 0.9, 0, 0, TAU);
    ctx.stroke();
  }
  // A pink heart, right.
  {
    const bx = land ? cx + R * side * 0.98 : cx - R * 0.92;
    const by = cy + R * (land ? -0.35 : 0.62);
    const s = R * 0.024 * (1 + Math.sin(t * 1.6 + 1) * 0.04);
    ctx.fillStyle = "rgba(255,120,190,0.95)";
    ctx.beginPath();
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * TAU;
      const hx = 16 * Math.pow(Math.sin(a), 3);
      const hy = -(13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a));
      dot(ctx, bx + hx * s, by + hy * s, R * 0.03 * (0.7 + 0.3 * Math.sin(t * 5 + i * 1.7)));
    }
    ctx.fill();
    const hg = ctx.createRadialGradient(bx, by, 0, bx, by, s * 20);
    hg.addColorStop(0, "rgba(255,120,190,0.3)");
    hg.addColorStop(1, "rgba(255,120,190,0)");
    ctx.fillStyle = hg;
    ctx.fillRect(bx - s * 20, by - s * 20, s * 40, s * 40);
  }
  // Gold willow trails behind the hero, drooping.
  ctx.strokeStyle = "rgba(255,190,90,0.35)";
  ctx.lineWidth = R * 0.012;
  ctx.beginPath();
  for (let i = 0; i < 14; i++) {
    const a = Math.PI + (i / 13) * Math.PI;
    const ex = cx + Math.cos(a) * R * 1.2;
    const ey = cy + Math.sin(a) * R * 0.9;
    ctx.moveTo(cx, cy);
    ctx.quadraticCurveTo(ex, ey - R * 0.1, ex + Math.cos(a) * R * 0.1, ey + R * 0.55);
  }
  ctx.stroke();

  // The hero: a gold chrysanthemum with pink tips, and a smaller white peony inside it.
  burst(ctx, cx, cy, R * 1.05, 36, "rgba(255,200,90,A)", "rgba(255,150,200,1)", t, 0.1);
  burst(ctx, cx, cy, R * 0.5, 18, "rgba(255,250,230,A)", "rgba(255,240,150,1)", t, 0.35);

  // Falling glitter under the burst.
  ctx.fillStyle = "rgba(255,230,160,0.9)";
  ctx.beginPath();
  for (let i = 0; i < 24; i++) {
    const fall = ((t * 0.25 + rnd(i + 3)) % 1 + 1) % 1;
    const x = cx + (rnd(i * 3.3) - 0.5) * R * 2.4;
    const y = cy + R * 0.4 + fall * h * 0.28;
    dot(ctx, x, y, (0.6 + 0.4 * Math.sin(t * 9 + i)) * R * 0.012 + 0.5);
  }
  ctx.fill();
  ctx.restore();

  // --- the sleeping town (kept dark: the title sits here) -------------------
  const base = h * 0.74;
  ctx.fillStyle = "#1c1640";
  ctx.beginPath();
  ctx.moveTo(0, h);
  ctx.lineTo(0, base - h * 0.02);
  for (let i = 0; i <= 8; i++) {
    const x = (i / 8) * w;
    ctx.quadraticCurveTo(x - w / 16, base - h * 0.06 - rnd(i + 1) * h * 0.04, x, base - h * 0.02);
  }
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fill();
  // Rooftops: a row of little houses with pointed roofs and a church spire.
  ctx.fillStyle = "#0a0822";
  ctx.beginPath();
  ctx.moveTo(0, h);
  let x = 0;
  let k = 0;
  const unit = Math.max(18, R * 0.32);
  while (x < w + unit) {
    const hw = unit * (0.8 + rnd(k + 20) * 0.6);
    const hh = unit * (0.6 + rnd(k + 40) * 0.6);
    const top = base + h * 0.04 - hh;
    ctx.lineTo(x, top);
    if (k === 3) {
      ctx.lineTo(x + hw * 0.5, top - unit * 1.2);
    } else {
      ctx.lineTo(x + hw * 0.5, top - hw * 0.4);
    }
    ctx.lineTo(x + hw, top);
    x += hw;
    k++;
  }
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fill();
  // Warm windows, a few lit by the show.
  ctx.fillStyle = "rgba(255,200,110,0.55)";
  for (let i = 0; i < 14; i++) {
    const wx = rnd(i * 4.7 + 2) * w;
    const wy = base + h * 0.02 + rnd(i * 2.9 + 5) * h * 0.08;
    ctx.fillRect(wx, wy, unit * 0.13, unit * 0.16);
  }

  // --- calm bottom, vignette ---------------------------------------------
  const shade = ctx.createLinearGradient(0, h * 0.6, 0, h);
  shade.addColorStop(0, "rgba(4,4,20,0)");
  shade.addColorStop(0.5, "rgba(4,4,20,0.5)");
  shade.addColorStop(1, "rgba(2,2,14,0.85)");
  ctx.fillStyle = shade;
  ctx.fillRect(0, h * 0.6, w, h * 0.4);
  const v = ctx.createRadialGradient(cx, cy, Math.min(w, h) * 0.4, cx, cy, big * 0.85);
  v.addColorStop(0, "rgba(0,0,10,0)");
  v.addColorStop(1, "rgba(0,0,10,0.45)");
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, w, h);
};

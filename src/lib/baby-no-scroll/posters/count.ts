// ---------------------------------------------------------------------------
// Poster: Hungry Monster.
//
// The game's sunny meadow, seen from low down so the monster towers: a big
// fuzzy green monster, mouth thrown wide open, eyes locked on a shiny red
// apple sailing into its mouth along a sparkly arc. A cookie and a strawberry
// wait their turn on a gingham picnic blanket. Sun rays fan out from behind
// the monster's head, so the eye goes straight to the open mouth.
//
// The monster and the snacks are the game's own painters (the belly sign shows
// its dots but not the numeral: posters carry no text). Every position comes
// from w and h, so t = 0 is the finished picture; t only bobs the apple along
// its arc, sways the fur and twinkles the sparkles. The bottom third is the
// shady grass in front of the blanket, darkened for the title.
// ---------------------------------------------------------------------------

import type { PosterPainter } from "./types";
import { drawMonster, drawSnack, monsterMouth, type MonsterPose } from "../games/count";

const TAU = Math.PI * 2;
const rnd = (i: number): number => {
  const s = Math.sin(i * 91.7 + 47.3) * 43758.5453;
  return s - Math.floor(s);
};

export const paint: PosterPainter = (ctx, w, h, t) => {
  const land = w > h * 1.15;
  const m = Math.min(w, h);
  const big = Math.max(w, h);

  // --- sky and hills ---------------------------------------------------------------
  const sky = ctx.createLinearGradient(0, 0, 0, h * 0.6);
  sky.addColorStop(0, "#2fa6ff");
  sky.addColorStop(0.7, "#9fe0ff");
  sky.addColorStop(1, "#fff0b8");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  const mx = land ? w * 0.62 : w * 0.56;
  const r = Math.min(land ? h * 0.3 : w * 0.34, h * 0.24);
  const feet = h * 0.7;
  const headY = feet - r * 1.9;

  // sun rays from behind the head
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const rayLen = big;
  const rg = ctx.createRadialGradient(mx, headY, 0, mx, headY, rayLen);
  rg.addColorStop(0, "rgba(255,250,200,0.5)");
  rg.addColorStop(1, "rgba(255,250,200,0)");
  ctx.fillStyle = rg;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU + t * 0.05;
    ctx.beginPath();
    ctx.moveTo(mx, headY);
    ctx.arc(mx, headY, rayLen, a - 0.09, a + 0.09);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // clouds
  for (let i = 0; i < 3; i++) {
    const s = m * (0.06 + rnd(i) * 0.04);
    const x = ((rnd(i + 5) * w + t * (8 + i * 4)) % (w + s * 6)) - s * 3;
    const y = h * (0.08 + i * 0.1);
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.beginPath();
    ctx.arc(x, y, s, 0, TAU);
    ctx.arc(x + s * 0.95, y + s * 0.2, s * 0.75, 0, TAU);
    ctx.arc(x - s * 0.95, y + s * 0.25, s * 0.65, 0, TAU);
    ctx.fill();
  }

  const hillsLayer = (base: number, amp: number, freq: number, fill: string, ph: number) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let i = 0; i <= 24; i++) {
      const x = (i / 24) * w;
      ctx.lineTo(x, h * base - Math.sin((i / 24) * freq * TAU + ph) * h * amp);
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();
  };
  hillsLayer(0.5, 0.05, 1.2, "#9ad8a4", 0.3);
  hillsLayer(0.58, 0.04, 2.0, "#6cc65e", 1.4);
  const ground = ctx.createLinearGradient(0, h * 0.6, 0, h);
  ground.addColorStop(0, "#58b84c");
  ground.addColorStop(1, "#1f5a2a");
  ctx.fillStyle = ground;
  ctx.fillRect(0, h * 0.64, w, h * 0.36);

  // flowers in the near grass
  for (let i = 0; i < 18; i++) {
    const x = rnd(i * 3 + 1) * w;
    const y = h * (0.62 + rnd(i * 5 + 2) * 0.12);
    const fr = m * (0.008 + rnd(i) * 0.006);
    const hue = [350, 45, 290, 200, 20][i % 5];
    ctx.fillStyle = `hsl(${hue} 90% 74%)`;
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * TAU;
      ctx.beginPath();
      ctx.arc(x + Math.cos(a) * fr, y + Math.sin(a) * fr, fr * 0.75, 0, TAU);
      ctx.fill();
    }
  }

  // --- the picnic blanket with snacks waiting ----------------------------------------
  const bx = land ? w * 0.08 : w * 0.04;
  const by = h * 0.6;
  const bw = land ? w * 0.32 : w * 0.38;
  const bh = h * 0.12;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(bx + bw * 0.12, by);
  ctx.lineTo(bx + bw * 0.88, by);
  ctx.lineTo(bx + bw, by + bh);
  ctx.lineTo(bx, by + bh);
  ctx.closePath();
  ctx.fillStyle = "#fff6ec";
  ctx.fill();
  ctx.clip();
  ctx.fillStyle = "rgba(235,60,70,0.5)";
  const cell = Math.max(8, bw / 12);
  for (let x = bx; x < bx + bw; x += cell * 2) ctx.fillRect(x, by, cell, bh);
  for (let y = by; y < by + bh; y += cell * 1.2) ctx.fillRect(bx, y, bw, cell * 0.6);
  ctx.restore();
  const sr = m * 0.07;
  drawSnack(ctx, "cookie", bx + bw * 0.32, by + bh * 0.3, sr);
  drawSnack(ctx, "strawberry", bx + bw * 0.68, by + bh * 0.25 + Math.sin(t * 2) * 2, sr * 0.95);

  // --- the monster ---------------------------------------------------------------------
  const pose: MonsterPose = {
    x: mx,
    y: feet,
    r,
    t,
    mouth: 1,
    chew: 0,
    lookX: -0.55,
    lookY: -0.05,
    blink: 0,
    dance: 0,
    shake: 0,
    puff: 0,
    hue: 95,
  };
  drawMonster(ctx, pose, { n: 3, lit: 2, dots: true, kind: "apple", glow: 0.6 + 0.3 * Math.sin(t * 3), numeral: false });

  // --- the apple, sailing in on a sparkly arc --------------------------------------------
  const mouth = monsterMouth(pose);
  const sx = land ? w * 0.16 : w * 0.1;
  const sy = h * 0.42;
  const cx = (sx + mouth.x) / 2;
  const cy = Math.min(sy, mouth.y) - r * 0.9;
  const at = 0.68 + Math.sin(t * 1.4) * 0.03;
  const point = (u: number) => {
    const a = 1 - u;
    return { x: a * a * sx + 2 * a * u * cx + u * u * mouth.x, y: a * a * sy + 2 * a * u * cy + u * u * mouth.y };
  };
  for (let i = 0; i < 14; i++) {
    const u = (i / 14) * at;
    const p = point(u);
    const a = 0.15 + 0.6 * (u / at);
    ctx.fillStyle = `rgba(255,248,200,${a})`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, m * 0.006 + (u / at) * m * 0.01, 0, TAU);
    ctx.fill();
  }
  const ap = point(at);
  const glowR = m * 0.12;
  const ag = ctx.createRadialGradient(ap.x, ap.y, 0, ap.x, ap.y, glowR);
  ag.addColorStop(0, "rgba(255,240,180,0.7)");
  ag.addColorStop(1, "rgba(255,240,180,0)");
  ctx.fillStyle = ag;
  ctx.beginPath();
  ctx.arc(ap.x, ap.y, glowR, 0, TAU);
  ctx.fill();
  ctx.save();
  ctx.translate(ap.x, ap.y);
  ctx.rotate(0.3 + Math.sin(t * 2) * 0.1);
  drawSnack(ctx, "apple", 0, 0, m * 0.075);
  ctx.restore();

  // --- sparkles ------------------------------------------------------------------------
  for (let i = 0; i < 14; i++) {
    const x = rnd(i * 2.3 + 7) * w;
    const y = rnd(i * 1.9 + 3) * h * 0.6;
    const a = 0.25 + 0.6 * (0.5 + 0.5 * Math.sin(t * 2.6 + i * 1.3));
    const s = m * (0.01 + rnd(i + 20) * 0.016);
    ctx.fillStyle = `rgba(255,255,230,${a})`;
    ctx.beginPath();
    ctx.moveTo(x, y - s);
    ctx.lineTo(x + s * 0.22, y - s * 0.22);
    ctx.lineTo(x + s, y);
    ctx.lineTo(x + s * 0.22, y + s * 0.22);
    ctx.lineTo(x, y + s);
    ctx.lineTo(x - s * 0.22, y + s * 0.22);
    ctx.lineTo(x - s, y);
    ctx.lineTo(x - s * 0.22, y - s * 0.22);
    ctx.closePath();
    ctx.fill();
  }

  // --- the calm band for the title -------------------------------------------------------
  const fade = ctx.createLinearGradient(0, h * 0.64, 0, h);
  fade.addColorStop(0, "rgba(8,24,12,0)");
  fade.addColorStop(1, "rgba(8,24,12,0.75)");
  ctx.fillStyle = fade;
  ctx.fillRect(0, h * 0.64, w, h * 0.36);
};

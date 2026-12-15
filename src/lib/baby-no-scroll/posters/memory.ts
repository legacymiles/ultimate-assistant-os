// ---------------------------------------------------------------------------
// Poster: Memory Adventure.
//
// A treasure island at golden hour. An open treasure chest throws a fan of
// gold light up the sky, and three big glossy cards tumble out of it toward
// the viewer: a cat face up and tipped right at the camera, a rocket face up
// behind it, and a third card caught mid-flip — its narrowed back says "turn
// me over" without a word. Gold coins and sparkles hang in the beams.
//
// The cards, the chest and the pictures are the game's own painters, so the
// poster is a promise the game keeps. Positions come from w and h only, so
// t = 0 always paints the same finished picture; t just bobs the cards, turns
// the flipping card and twinkles the sparkles. The bottom third is the dark
// sand in front of the chest, calm for the title.
// ---------------------------------------------------------------------------

import type { PosterPainter } from "./types";
import { drawCardBack, drawCardFace, drawChest, type Picture } from "../games/memory";

const TAU = Math.PI * 2;
const rnd = (i: number): number => {
  const s = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

function sparkle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, a: number) {
  ctx.fillStyle = `rgba(255,246,200,${a})`;
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.lineTo(x + r * 0.22, y - r * 0.22);
  ctx.lineTo(x + r, y);
  ctx.lineTo(x + r * 0.22, y + r * 0.22);
  ctx.lineTo(x, y + r);
  ctx.lineTo(x - r * 0.22, y + r * 0.22);
  ctx.lineTo(x - r, y);
  ctx.lineTo(x - r * 0.22, y - r * 0.22);
  ctx.closePath();
  ctx.fill();
}

function card(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  cw: number,
  rot: number,
  turn: number,
  pic: Picture | null,
) {
  const ch = cw / 0.78;
  const sx = Math.max(0.04, Math.abs(Math.cos(turn)));
  // shadow cast on the light behind
  ctx.save();
  ctx.translate(x + cw * 0.08, y + ch * 0.1);
  ctx.rotate(rot);
  ctx.scale(sx, 1);
  ctx.fillStyle = "rgba(40,10,40,0.3)";
  ctx.beginPath();
  ctx.ellipse(0, 0, cw * 0.5, ch * 0.5, 0, 0, TAU);
  ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(sx, 1);
  if (pic) drawCardFace(ctx, pic, cw, ch);
  else drawCardBack(ctx, "island", cw, ch);
  if (sx < 0.95) {
    ctx.fillStyle = `rgba(30,10,40,${(1 - sx) * 0.35})`;
    ctx.fillRect(-cw / 2, -ch / 2, cw, ch);
  }
  ctx.restore();
}

export const paint: PosterPainter = (ctx, w, h, t) => {
  const land = w > h * 1.15;
  const m = Math.min(w, h);
  const big = Math.max(w, h);

  // --- sky: golden hour over the sea -------------------------------------------
  const sky = ctx.createLinearGradient(0, 0, 0, h * 0.62);
  sky.addColorStop(0, "#3a1a6e");
  sky.addColorStop(0.45, "#b2408a");
  sky.addColorStop(1, "#ffb36a");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // a low sun on the horizon
  const sunX = land ? w * 0.22 : w * 0.24;
  const sunY = h * 0.56;
  const sg = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, big * 0.4);
  sg.addColorStop(0, "rgba(255,236,170,0.9)");
  sg.addColorStop(1, "rgba(255,236,170,0)");
  ctx.fillStyle = sg;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "#fff1b8";
  ctx.beginPath();
  ctx.arc(sunX, sunY, m * 0.07, 0, TAU);
  ctx.fill();

  // sea
  const sea = ctx.createLinearGradient(0, h * 0.56, 0, h);
  sea.addColorStop(0, "#e07a8a");
  sea.addColorStop(0.3, "#5a3a8a");
  sea.addColorStop(1, "#1c1240");
  ctx.fillStyle = sea;
  ctx.fillRect(0, h * 0.56, w, h * 0.44);
  ctx.fillStyle = "rgba(255,230,180,0.5)";
  for (let i = 0; i < 8; i++) {
    const y = h * (0.575 + i * 0.012);
    const half = m * (0.03 + i * 0.012) * (0.75 + 0.25 * Math.sin(t * 2 + i));
    ctx.fillRect(sunX - half, y, half * 2, 2);
  }

  // palm silhouettes on the far sides
  const palm = (x: number, base: number, s: number, dir: number) => {
    ctx.strokeStyle = "#2a1440";
    ctx.lineWidth = s * 0.1;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x, base);
    ctx.quadraticCurveTo(x + dir * s * 0.1, base - s * 0.8, x + dir * s * 0.45, base - s * 1.5);
    ctx.stroke();
    ctx.fillStyle = "#2a1440";
    for (let i = 0; i < 6; i++) {
      const a = -Math.PI / 2 + (i - 2.5) * 0.62 + Math.sin(t * 0.8 + i) * 0.03;
      ctx.save();
      ctx.translate(x + dir * s * 0.45, base - s * 1.5);
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(s * 0.45, -s * 0.22, s * 0.85, s * 0.12);
      ctx.quadraticCurveTo(s * 0.45, s * 0.02, 0, 0);
      ctx.fill();
      ctx.restore();
    }
  };
  palm(w * 0.04, h * 0.72, m * 0.32, 1);
  palm(w * 0.97, h * 0.7, m * 0.26, -1);

  // the island's sand, darkening toward the viewer (the calm title band)
  const sand = ctx.createLinearGradient(0, h * 0.6, 0, h);
  sand.addColorStop(0, "#c98a5a");
  sand.addColorStop(0.3, "#7a4a5a");
  sand.addColorStop(1, "#22122e");
  ctx.fillStyle = sand;
  ctx.beginPath();
  ctx.ellipse(w / 2, h * 1.12, w * 0.85, h * 0.48, 0, 0, TAU);
  ctx.fill();

  // --- the chest and its fan of light -------------------------------------------
  const chestX = land ? w * 0.6 : w * 0.5;
  const chestY = h * 0.64;
  const chestS = m * 0.15;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const rayLen = big * 1.0;
  const rg = ctx.createRadialGradient(chestX, chestY - chestS, 0, chestX, chestY - chestS, rayLen);
  rg.addColorStop(0, "rgba(255,220,130,0.38)");
  rg.addColorStop(1, "rgba(255,220,130,0)");
  ctx.fillStyle = rg;
  for (let i = 0; i < 9; i++) {
    const a = -Math.PI / 2 + (i / 8 - 0.5) * 2.0 + Math.sin(t * 0.4 + i) * 0.02;
    const half = 0.04 + rnd(i + 40) * 0.05;
    ctx.beginPath();
    ctx.moveTo(chestX, chestY - chestS);
    ctx.arc(chestX, chestY - chestS, rayLen, a - half, a + half);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  drawChest(ctx, chestX, chestY, chestS, 1, 1, t);

  // --- coins in the air ------------------------------------------------------------
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (rnd(i + 3) - 0.5) * 2.2;
    const d = chestS * (1.2 + rnd(i + 9) * 2.6);
    const x = chestX + Math.cos(a) * d;
    const y = chestY - chestS + Math.sin(a) * d * 0.9 + Math.sin(t * 1.5 + i) * 3;
    const r = m * (0.012 + rnd(i + 5) * 0.01);
    const spin = Math.abs(Math.cos(t * 2 + i));
    const cg = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, 0, x, y, r);
    cg.addColorStop(0, "#fff3a0");
    cg.addColorStop(1, "#d08a10");
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.ellipse(x, y, r * Math.max(0.2, spin), r, 0, 0, TAU);
    ctx.fill();
  }

  // --- the cards, far to near --------------------------------------------------------
  const cw = Math.min(land ? w * 0.17 : w * 0.3, h * 0.27);
  const bob = (i: number) => Math.sin(t * 1.3 + i * 1.7) * cw * 0.03;
  // rocket, behind and high on the far side
  card(ctx, chestX + cw * (land ? 1.25 : 0.95), h * 0.3 + bob(1), cw * 0.82, 0.28, 0, "rocket");
  // the mid-flip card: its back, narrowed by the turn
  card(ctx, chestX - cw * (land ? 1.35 : 1.0), h * 0.36 + bob(2), cw * 0.9, -0.22, 0.95 + Math.sin(t * 1.1) * 0.25, null);
  // the hero: a cat, tipped toward the camera
  card(ctx, chestX - cw * 0.08, h * 0.25 + bob(0), cw * 1.15, -0.08, 0, "cat");

  // --- sparkles ------------------------------------------------------------------------
  for (let i = 0; i < 16; i++) {
    const x = rnd(i * 2.3 + 1) * w;
    const y = rnd(i * 1.7 + 4) * h * 0.62;
    const a = 0.25 + 0.6 * (0.5 + 0.5 * Math.sin(t * 2.4 + i * 1.3));
    sparkle(ctx, x, y, m * (0.012 + rnd(i + 30) * 0.018), a);
  }

  // --- the calm band: a soft darkening for the title -----------------------------------
  const fade = ctx.createLinearGradient(0, h * 0.62, 0, h);
  fade.addColorStop(0, "rgba(16,6,28,0)");
  fade.addColorStop(1, "rgba(16,6,28,0.72)");
  ctx.fillStyle = fade;
  ctx.fillRect(0, h * 0.62, w, h * 0.38);
};

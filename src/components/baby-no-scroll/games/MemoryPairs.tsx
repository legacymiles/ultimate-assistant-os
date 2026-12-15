"use client";

// ---------------------------------------------------------------------------
// Memory Adventure — find the matching pairs, fill the treasure chest.
//
// Big glossy cards lie on the ground of a little adventure world: a forest
// clearing (levels 1–3), a treasure island (4–6), a moonlit cove (7–10). The
// chest sits at the bottom of the screen and every pair found jumps up and
// flies into it, so progress is something a toddler can SEE filling up.
//
// How a round goes:
//   - The cards are dealt out of the chest, then every card turns face up for
//     a "peek" (two seconds for a toddler's first round) and turns back over.
//   - A tap flips a card with a real 3D turn (the card narrows, lifts and
//     shades as it rotates). Two the same: a happy arpeggio, the picture's
//     name spoken, both jump and fly into the chest. Two different: they
//     wobble, then turn back after 0.9 s with a soft two-note "hmm" — never
//     a buzzer. A third tap during that 0.9 s does not wait for it.
//   - Kids from level 6: once half the pairs are found, the face-down cards
//     shiver and swirl into new places, slowly enough to follow.
//   - Nothing fails. Six seconds without a match lights a hint: the partner
//     of the card you are holding open, or a card worth trying.
//
// Performance: every card face and the card back are painted ONCE into an
// offscreen sprite per layout, and the scenery into another, so a frame is a
// background blit plus one drawImage per card. The props reach the canvas
// world through a ref because GameCanvas creates the world exactly once.
// ---------------------------------------------------------------------------

import { useEffect, useRef } from "react";
import { GameCanvas, type CanvasGame, type GameEnv, type GamePointer } from "./GameCanvas";
import type { ArcadeGameProps } from "../arcade/types";
import { Particles, TAU, clamp, easeOutBack, glow, lerp, rand, makeTwinkles, drawTwinkles, type Twinkle } from "@/lib/baby-no-scroll/fx";
import { noise, note, say, tone } from "@/lib/baby-no-scroll/audio";
import { drawCharacter } from "@/lib/baby-no-scroll/character";
import { getKid, getPhoto } from "@/lib/baby-no-scroll/kidStore";
import {
  PICTURE_WORD,
  chestMouth,
  deal,
  derangement,
  drawCardBack,
  drawCardFace,
  drawChest,
  isMatch,
  isStruggling,
  layoutTable,
  memoryLevel,
  pickPictures,
  roundRect,
  starsFor,
  type Area,
  type Band,
  type Picture,
  type TableLayout,
} from "@/lib/baby-no-scroll/games/memory";

interface Live {
  current: ArcadeGameProps;
}

type Anim = "deal" | "table" | "jump" | "fly" | "gone" | "swirl";
type Phase = "deal" | "peek" | "play" | "shuffle" | "won";

interface Card {
  pic: Picture;
  slot: number;
  /** The slot it is swirling to during a shuffle. */
  next: number;
  x: number;
  y: number;
  /** Start of the current flight. */
  sx: number;
  sy: number;
  anim: Anim;
  /** Seconds into the current anim (negative = waiting to start). */
  t: number;
  /** 0 = back showing, 1 = face showing. Moves toward `up`. */
  flip: number;
  up: boolean;
  matched: boolean;
  /** Resting lean, radians. */
  lean: number;
  /** Seconds of mismatch wobble left. */
  wob: number;
  /** Touch squash, 1 → 0. */
  pop: number;
  hop: number;
  scale: number;
  spin: number;
}

interface Mote {
  x: number;
  y: number;
  r: number;
  ph: number;
  sp: number;
}

const FLIP = 0.32;
const MISS_HOLD = 0.9;
const JUMP = 0.45;
const FLY = 0.72;
const SHIVER = 0.5;
const SWIRL = 1.5;
const HINT_AFTER = 6;

const easeInOut = (x: number) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2);

// --- sound ------------------------------------------------------------------------

function flipSound(i: number) {
  noise(0.05, 2600, 0.14, "highpass");
  tone(480 + (i % 5) * 60, { type: "sine", duration: 0.14, gain: 0.12, reverb: 0.1 });
}

function matchSound() {
  [0, 2, 4, 7].forEach((s, i) => note(s + 3, { type: "triangle", duration: 0.7, gain: 0.2, reverb: 0.45, delay: 0.28 + i * 0.08 }));
}

function missSound() {
  // "Hmm-mm": two soft falling notes. A shrug, not a buzzer.
  tone(392, { type: "sine", duration: 0.28, gain: 0.13, delay: FLIP, reverb: 0.2 });
  tone(330, { type: "sine", duration: 0.34, gain: 0.12, delay: FLIP + 0.16, reverb: 0.2 });
}

function coinSound() {
  tone(1318.5, { type: "sine", duration: 0.25, gain: 0.11, reverb: 0.3 });
  tone(1760, { type: "sine", duration: 0.4, gain: 0.1, delay: 0.07, reverb: 0.4 });
  noise(0.05, 6000, 0.08, "highpass");
}

function whoosh() {
  noise(0.9, 900, 0.12, "bandpass");
  for (let i = 0; i < 6; i++) note(i, { type: "sine", duration: 0.3, gain: 0.08, delay: 0.5 + i * 0.12 });
}

function softTick() {
  tone(rand(600, 760), { type: "sine", duration: 0.12, gain: 0.08 });
}

function fanfare() {
  [0, 2, 4, 7, 9].forEach((s, i) => note(s + 2, { type: "triangle", duration: 1, gain: 0.2, reverb: 0.5, delay: i * 0.1 }));
  noise(0.6, 7000, 0.08, "highpass");
}

// --- scenery ------------------------------------------------------------------------

/** A stable pseudo-random in [0,1) from an integer, so the scenery repaints identically. */
const hash = (i: number) => {
  const s = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

function hills(ctx: CanvasRenderingContext2D, w: number, base: number, amp: number, freq: number, phase: number, fill: string | CanvasGradient, h: number) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(0, h);
  ctx.lineTo(0, base);
  const steps = 24;
  for (let i = 0; i <= steps; i++) {
    const x = (i / steps) * w;
    const y = base - Math.sin((i / steps) * freq * TAU + phase) * amp - Math.sin((i / steps) * freq * 2.3 * TAU + phase * 2) * amp * 0.35;
    ctx.lineTo(x, y);
  }
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fill();
}

function tree(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, hue: number) {
  ctx.fillStyle = "#6a3e1e";
  roundRect(ctx, x - s * 0.12, y - s * 0.9, s * 0.24, s * 0.95, s * 0.08);
  ctx.fill();
  const puffs: [number, number, number][] = [[0, -1.3, 0.62], [-0.45, -1.0, 0.45], [0.45, -1.0, 0.45], [0, -1.75, 0.42]];
  for (const [dx, dy, r] of puffs) {
    const g = ctx.createRadialGradient(x + dx * s - r * s * 0.3, y + dy * s - r * s * 0.4, r * s * 0.1, x + dx * s, y + dy * s, r * s);
    g.addColorStop(0, `hsl(${hue} 70% 58%)`);
    g.addColorStop(1, `hsl(${hue} 65% 28%)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x + dx * s, y + dy * s, r * s, 0, TAU);
    ctx.fill();
  }
}

function palm(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, dir: number, dark: boolean) {
  ctx.strokeStyle = dark ? "#241a40" : "#8a5a2a";
  ctx.lineWidth = s * 0.12;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo(x + dir * s * 0.1, y - s * 0.8, x + dir * s * 0.45, y - s * 1.5);
  ctx.stroke();
  const tx = x + dir * s * 0.45;
  const ty = y - s * 1.5;
  ctx.fillStyle = dark ? "#1c1636" : "#2fa84a";
  for (let i = 0; i < 6; i++) {
    const a = -Math.PI / 2 + (i - 2.5) * 0.62;
    ctx.save();
    ctx.translate(tx, ty);
    ctx.rotate(a);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(s * 0.45, -s * 0.22, s * 0.85, s * 0.12);
    ctx.quadraticCurveTo(s * 0.45, s * 0.02, 0, 0);
    ctx.fill();
    ctx.restore();
  }
  if (!dark) {
    for (const [dx, dy] of [[-0.06, 0.08], [0.08, 0.1]] as const) {
      ctx.fillStyle = "#6a3e1e";
      ctx.beginPath();
      ctx.arc(tx + dx * s, ty + dy * s, s * 0.08, 0, TAU);
      ctx.fill();
    }
  }
}

function paintScene(ctx: CanvasRenderingContext2D, w: number, h: number, band: Band) {
  const m = Math.min(w, h);
  if (band === "forest") {
    const sky = ctx.createLinearGradient(0, 0, 0, h * 0.4);
    sky.addColorStop(0, "#5cc6ff");
    sky.addColorStop(1, "#d6f6ff");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);
    glow(ctx, w * 0.18, h * 0.08, m * 0.45, "rgba(255,240,170,0.7)");
    hills(ctx, w, h * 0.3, h * 0.05, 1.3, 0.4, "#8fcfa8", h);
    hills(ctx, w, h * 0.36, h * 0.04, 2.1, 1.7, "#5fb86a", h);
    const ground = ctx.createLinearGradient(0, h * 0.36, 0, h);
    ground.addColorStop(0, "#6cc94e");
    ground.addColorStop(1, "#2f7f2e");
    ctx.fillStyle = ground;
    ctx.fillRect(0, h * 0.4, w, h * 0.6);
    // the clearing, where the cards lie
    const clear = ctx.createRadialGradient(w / 2, h * 0.62, m * 0.05, w / 2, h * 0.62, Math.max(w, h) * 0.55);
    clear.addColorStop(0, "rgba(220,240,150,0.75)");
    clear.addColorStop(1, "rgba(220,240,150,0)");
    ctx.fillStyle = clear;
    ctx.fillRect(0, h * 0.3, w, h * 0.7);
    for (let i = 0; i < 6; i++) {
      const side = i % 2 ? 1 : -1;
      const x = side > 0 ? w - hash(i) * w * 0.12 : hash(i) * w * 0.12;
      tree(ctx, x, h * (0.42 + hash(i + 9) * 0.08), m * (0.14 + hash(i + 3) * 0.06), 115 + hash(i + 5) * 30);
    }
    // flowers and mushrooms round the edges
    for (let i = 0; i < 26; i++) {
      const x = hash(i + 40) * w;
      const y = h * 0.45 + hash(i + 80) * h * 0.55;
      if (Math.abs(x - w / 2) < w * 0.3 && y < h * 0.85) continue;
      const r = m * 0.012 + hash(i + 7) * m * 0.008;
      const hue = [350, 45, 290, 200, 20][i % 5];
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * TAU;
        ctx.fillStyle = `hsl(${hue} 90% 72%)`;
        ctx.beginPath();
        ctx.arc(x + Math.cos(a) * r, y + Math.sin(a) * r, r * 0.75, 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = "#ffe27a";
      ctx.beginPath();
      ctx.arc(x, y, r * 0.6, 0, TAU);
      ctx.fill();
    }
    for (const [fx, fy] of [[0.07, 0.88], [0.9, 0.8], [0.15, 0.62]] as const) {
      const x = fx * w;
      const y = fy * h;
      const s = m * 0.035;
      ctx.fillStyle = "#fff4e0";
      roundRect(ctx, x - s * 0.3, y - s * 0.7, s * 0.6, s * 0.8, s * 0.2);
      ctx.fill();
      ctx.fillStyle = "#e8323a";
      ctx.beginPath();
      ctx.ellipse(x, y - s * 0.7, s, s * 0.65, 0, Math.PI, TAU);
      ctx.fill();
      ctx.fillStyle = "#fff";
      for (const d of [-0.5, 0.1, 0.55]) {
        ctx.beginPath();
        ctx.arc(x + d * s, y - s * 0.95 + Math.abs(d) * s * 0.3, s * 0.14, 0, TAU);
        ctx.fill();
      }
    }
  } else if (band === "island") {
    const sky = ctx.createLinearGradient(0, 0, 0, h * 0.36);
    sky.addColorStop(0, "#2fa8ff");
    sky.addColorStop(1, "#bff0ff");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);
    glow(ctx, w * 0.82, h * 0.1, m * 0.4, "rgba(255,245,180,0.85)");
    ctx.fillStyle = "#fff6c8";
    ctx.beginPath();
    ctx.arc(w * 0.82, h * 0.1, m * 0.06, 0, TAU);
    ctx.fill();
    const sea = ctx.createLinearGradient(0, h * 0.32, 0, h * 0.6);
    sea.addColorStop(0, "#1fc8d8");
    sea.addColorStop(1, "#0a8aa8");
    ctx.fillStyle = sea;
    ctx.fillRect(0, h * 0.32, w, h * 0.68);
    // the island: a big sandy dome
    const sand = ctx.createLinearGradient(0, h * 0.4, 0, h);
    sand.addColorStop(0, "#fff0b8");
    sand.addColorStop(1, "#e8b866");
    ctx.fillStyle = "rgba(255,255,255,0.6)";
    ctx.beginPath();
    ctx.ellipse(w / 2, h * 1.02, w * 0.78, h * 0.62, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = sand;
    ctx.beginPath();
    ctx.ellipse(w / 2, h * 1.04, w * 0.74, h * 0.6, 0, 0, TAU);
    ctx.fill();
    palm(ctx, w * 0.06, h * 0.62, m * 0.26, 1, false);
    palm(ctx, w * 0.95, h * 0.58, m * 0.3, -1, false);
    // starfish and shells
    for (let i = 0; i < 7; i++) {
      const x = (i % 2 ? 0.85 + hash(i) * 0.12 : 0.03 + hash(i) * 0.12) * w;
      const y = h * (0.6 + hash(i + 20) * 0.35);
      const r = m * 0.02;
      ctx.fillStyle = i % 3 ? "#ff8a5a" : "#ffb3c8";
      ctx.beginPath();
      for (let k = 0; k < 10; k++) {
        const rr = k % 2 ? r * 0.45 : r;
        const a = (k / 10) * TAU - Math.PI / 2;
        if (k === 0) ctx.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
        else ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
      }
      ctx.closePath();
      ctx.fill();
    }
  } else {
    const sky = ctx.createLinearGradient(0, 0, 0, h * 0.4);
    sky.addColorStop(0, "#080d33");
    sky.addColorStop(1, "#3a2a7a");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);
    glow(ctx, w * 0.8, h * 0.13, m * 0.38, "rgba(200,210,255,0.5)");
    const moon = ctx.createRadialGradient(w * 0.79, h * 0.12, 0, w * 0.8, h * 0.13, m * 0.07);
    moon.addColorStop(0, "#ffffff");
    moon.addColorStop(1, "#dfe2ff");
    ctx.fillStyle = moon;
    ctx.beginPath();
    ctx.arc(w * 0.8, h * 0.13, m * 0.07, 0, TAU);
    ctx.fill();
    const sea = ctx.createLinearGradient(0, h * 0.34, 0, h * 0.7);
    sea.addColorStop(0, "#26307a");
    sea.addColorStop(1, "#0d1240");
    ctx.fillStyle = sea;
    ctx.fillRect(0, h * 0.34, w, h * 0.66);
    const sand = ctx.createLinearGradient(0, h * 0.4, 0, h);
    sand.addColorStop(0, "#8a7ac8");
    sand.addColorStop(1, "#3a2f6a");
    ctx.fillStyle = sand;
    ctx.beginPath();
    ctx.ellipse(w / 2, h * 1.04, w * 0.76, h * 0.6, 0, 0, TAU);
    ctx.fill();
    palm(ctx, w * 0.05, h * 0.6, m * 0.28, 1, true);
    palm(ctx, w * 0.96, h * 0.56, m * 0.24, -1, true);
  }
}

// --- the game ------------------------------------------------------------------------

function createMemory(env: GameEnv, live: Live): CanvasGame {
  const { age, level } = live.current;
  const L = memoryLevel(age, level);
  const toddler = age !== "kid";
  const table = deal(pickPictures(L.pairs, L.band));
  const cards: Card[] = table.map((pic, i): Card => ({
    pic,
    slot: i,
    next: i,
    x: 0,
    y: 0,
    sx: 0,
    sy: 0,
    anim: "deal",
    t: -i * 0.07,
    flip: 0,
    up: false,
    matched: false,
    lean: rand(-L.scatter, L.scatter),
    wob: 0,
    pop: 0,
    hop: 0,
    scale: 0.3,
    spin: 0,
  }));

  let w = 0;
  let h = 0;
  let lay: TableLayout = { cols: 1, rows: 1, cardW: 100, cardH: 128, centers: [] };
  let area: Area = { x: 0, y: 0, w: 0, h: 0 };
  let chest = { x: 0, y: 0, s: 60 };

  let phase: Phase = "deal";
  let phaseT = 0;
  let first: Card | null = null;
  let pending: { a: Card; b: Card; t: number; wobbled: boolean } | null = null;
  let misses = 0;
  let found = 0;
  let struggled = false;
  let reported = false;
  let winT = 0;
  let idle = 0;
  let hint: Card | null = null;
  let hintPinged = false;
  let shuffled = false;
  let shuffleIn = -1;
  let lid = 0;
  let lidV = 0;
  let lidKick = 0;
  let treasure = 0;
  let fountain = 0;

  const parts = new Particles(260);
  let motes: Mote[] = [];
  let twinkles: Twinkle[] = [];

  let bg: HTMLCanvasElement | null = null;
  let bgKey = "";
  const faces = new Map<Picture, HTMLCanvasElement>();
  let back: HTMLCanvasElement | null = null;
  let spriteKey = "";
  const PAD = 4;

  function layout() {
    const m = Math.min(w, h);
    const s = clamp(m * 0.12, 54, 100);
    chest = { x: w / 2, y: h - 12, s };
    const bottom = Math.min(h - 116, chest.y - s * 1.4 - 10);
    area = { x: 16, y: 116, w: Math.max(100, w - 32), h: Math.max(120, bottom - 116) };
    const cap = toddler ? m * 0.36 : m * 0.3;
    lay = layoutTable(cards.length, area, 0.78, cap);
  }

  const home = (slot: number) => lay.centers[slot] ?? { x: w / 2, y: h / 2 };

  function sprite(dpr: number, paint: (g: CanvasRenderingContext2D) => void): HTMLCanvasElement {
    const c = document.createElement("canvas");
    const cw = lay.cardW + PAD * 2;
    const ch = lay.cardH + PAD * 2;
    c.width = Math.ceil(cw * dpr);
    c.height = Math.ceil(ch * dpr);
    const g = c.getContext("2d");
    if (g) {
      g.setTransform(dpr, 0, 0, dpr, (cw / 2) * dpr, (ch / 2) * dpr);
      paint(g);
    }
    return c;
  }

  function ensureArt(ctx: CanvasRenderingContext2D) {
    const dpr = Math.max(1, ctx.getTransform().a || 1);
    const bk = `${w}x${h}@${dpr}`;
    if (bk !== bgKey) {
      bgKey = bk;
      bg = document.createElement("canvas");
      bg.width = Math.ceil(w * dpr);
      bg.height = Math.ceil(h * dpr);
      const g = bg.getContext("2d");
      if (g) {
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        paintScene(g, w, h, L.band);
      }
    }
    const sk = `${Math.round(lay.cardW)}x${Math.round(lay.cardH)}@${dpr}`;
    if (sk !== spriteKey) {
      spriteKey = sk;
      faces.clear();
      for (const c of cards) {
        if (!faces.has(c.pic)) faces.set(c.pic, sprite(dpr, (g) => drawCardFace(g, c.pic, lay.cardW, lay.cardH)));
      }
      back = sprite(dpr, (g) => {
        drawCardBack(g, L.band, lay.cardW, lay.cardH);
        drawMeOnBack(g, lay.cardW, lay.cardH);
      });
    }
  }

  /**
   * The child's own face on the BACK of every card (owner, Dec 2026: the games
   * must show the photo they uploaded). Face down, the whole table is them;
   * every card they turn over is their own face flipping into a picture. The
   * back is painted once into a sprite, so this costs nothing per frame.
   */
  function drawMeOnBack(g: CanvasRenderingContext2D, cw: number, ch: number): void {
    const kid = getKid();
    const photo = getPhoto();
    const r = Math.min(cw, ch) * 0.3;
    const cx = cw / 2;
    const cy = ch / 2;
    g.save();
    // A white medallion, so the face reads on any card back.
    g.beginPath();
    g.arc(cx, cy, r * 1.12, 0, TAU);
    g.fillStyle = "rgba(255,255,255,0.94)";
    g.fill();
    g.lineWidth = Math.max(2, r * 0.1);
    g.strokeStyle = "rgba(255,255,255,0.7)";
    g.stroke();
    g.beginPath();
    g.arc(cx, cy, r * 1.04, 0, TAU);
    g.clip();
    drawCharacter(g, {
      x: cx,
      y: cy,
      // drawCharacter's head is 0.25 of the height it is given.
      size: r * 4.1,
      t: 0,
      look: { ...kid.look, hat: "none" },
      photo,
      expression: "happy",
      headOnly: true,
    });
    g.restore();
  }

  function makeAmbient() {
    const count = env.reduced ? 0 : 16;
    motes = Array.from({ length: count }, (_, i) => ({
      x: hash(i + 1) * w,
      y: hash(i + 50) * h,
      r: 1.5 + hash(i + 9) * 3,
      ph: hash(i + 3) * TAU,
      sp: 10 + hash(i + 7) * 22,
    }));
    twinkles = L.band === "night" ? makeTwinkles(w, h * 0.34, 0.00022) : [];
  }

  // --- rules ---------------------------------------------------------------

  function partnerOf(c: Card): Card | null {
    for (const o of cards) if (o !== c && !o.matched && o.pic === c.pic) return o;
    return null;
  }

  function cardAt(x: number, y: number): Card | null {
    const slop = 10;
    for (let i = cards.length - 1; i >= 0; i--) {
      const c = cards[i];
      if (c.anim !== "table" && c.anim !== "deal" && c.anim !== "swirl") continue;
      if (c.matched) continue;
      if (Math.abs(x - c.x) < lay.cardW / 2 + slop && Math.abs(y - c.y) < lay.cardH / 2 + slop) return c;
    }
    return null;
  }

  function startShuffle() {
    if (pending) {
      pending.a.up = false;
      pending.b.up = false;
      pending = null;
    }
    if (first) {
      first.up = false;
      first = null;
    }
    const rest = cards.filter((c) => !c.matched);
    if (rest.length < 3) return;
    const slots = rest.map((c) => c.slot);
    const perm = derangement(rest.length);
    rest.forEach((c, k) => {
      c.next = slots[perm[k]];
      c.anim = "swirl";
      c.up = false;
    });
    phase = "shuffle";
    phaseT = 0;
    hint = null;
    whoosh();
  }

  function finishShuffle() {
    for (const c of cards) {
      if (c.anim !== "swirl") continue;
      c.slot = c.next;
      c.anim = "table";
      c.spin = 0;
    }
    phase = "play";
    phaseT = 0;
    idle = 0;
    shuffled = true;
    tone(520, { type: "sine", duration: 0.2, gain: 0.1 });
  }

  function onMatched(a: Card, b: Card) {
    a.matched = true;
    b.matched = true;
    found++;
    idle = 0;
    hint = null;
    hintPinged = false;
    a.anim = "jump";
    a.t = -FLIP;
    b.anim = "jump";
    b.t = -FLIP - 0.1;
    matchSound();
    window.setTimeout(() => say(PICTURE_WORD[a.pic]), 380);
    if (L.shuffle && !shuffled && found === Math.floor(L.pairs / 2) && L.pairs - found >= 2) shuffleIn = 1.6;
  }

  function landInChest(c: Card) {
    c.anim = "gone";
    lidKick = 0.55;
    treasure++;
    coinSound();
    const m = chestMouth(chest.x, chest.y, chest.s);
    parts.burst(m.x, m.y, {
      count: env.reduced ? 10 : 18,
      speed: [120, 360],
      size: [3, 7],
      life: [0.5, 1],
      hues: [45, 50, 38, 300],
      shapes: ["star", "dot"],
      gravity: 500,
      up: 260,
    });
    if (found === L.pairs && cards.every((x) => x.anim === "gone")) {
      phase = "won";
      winT = 0;
      fanfare();
    }
  }

  // --- drawing -------------------------------------------------------------

  function drawCard(ctx: CanvasRenderingContext2D, c: Card, t: number) {
    if (c.anim === "gone") return;
    const cw = lay.cardW;
    const ch = lay.cardH;
    const ang = easeInOut(clamp(c.flip, 0, 1)) * Math.PI;
    const sx = Math.max(0.03, Math.abs(Math.cos(ang)));
    const lift = Math.sin(ang);
    const squash = 1 - c.pop * 0.08;
    const s = c.scale * (1 + lift * 0.1) * (1 + c.pop * 0.05);
    let rot = c.lean + c.spin;
    if (c.wob > 0) rot += Math.sin(c.wob * 34) * 0.13 * (c.wob / 0.55);
    if (phase === "shuffle" && c.anim === "swirl" && phaseT < SHIVER) rot += Math.sin(t * 50 + c.slot) * 0.05;

    const isHint = hint === c && phase === "play";
    const bob = isHint && toddler ? Math.abs(Math.sin(t * 5)) * ch * 0.06 : 0;
    const y = c.y - c.hop - bob - lift * ch * 0.04;

    // shadow on the ground, shrinking as the card rises
    const shadowK = clamp(1 - (c.hop + bob) / (ch * 0.9), 0.3, 1);
    ctx.save();
    ctx.translate(c.x + cw * 0.04, c.y + ch * 0.07);
    ctx.rotate(rot);
    ctx.scale(sx * s * shadowK, s * shadowK);
    ctx.fillStyle = `rgba(20,10,30,${0.26 * shadowK})`;
    roundRect(ctx, -cw / 2, -ch / 2, cw, ch, cw * 0.14);
    ctx.fill();
    ctx.restore();

    if (isHint) {
      const k = 0.55 + 0.45 * Math.sin(t * 4.5);
      glow(ctx, c.x, y, Math.max(cw, ch) * 0.85, "rgba(255,226,110,0.95)", k);
    }
    if (phase === "peek") glow(ctx, c.x, y, Math.max(cw, ch) * 0.7, "rgba(255,240,180,0.6)", 0.35 + 0.25 * Math.sin(t * 6));

    ctx.save();
    ctx.translate(c.x, y);
    ctx.rotate(rot);
    ctx.scale(sx * s / squash, s * squash);
    const img = ang > Math.PI / 2 ? faces.get(c.pic) : back;
    if (img) ctx.drawImage(img, -cw / 2 - PAD, -ch / 2 - PAD, cw + PAD * 2, ch + PAD * 2);
    // turning shade: the side of a card facing away from the light darkens
    const shade = (1 - sx) * 0.4;
    if (shade > 0.01) {
      ctx.fillStyle = `rgba(30,10,40,${shade})`;
      roundRect(ctx, -cw / 2, -ch / 2, cw, ch, cw * 0.14);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawAmbient(ctx: CanvasRenderingContext2D, t: number) {
    if (L.band === "forest") {
      if (!env.reduced) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        for (let i = 0; i < 4; i++) {
          const a = 0.5 + i * 0.16 + Math.sin(t * 0.3 + i) * 0.03;
          ctx.fillStyle = "rgba(255,245,200,0.05)";
          ctx.beginPath();
          ctx.moveTo(w * 0.1, -10);
          ctx.lineTo(w * 0.1 + Math.cos(a) * h * 1.6 - 40, Math.sin(a) * h * 1.6);
          ctx.lineTo(w * 0.1 + Math.cos(a + 0.06) * h * 1.6 + 40, Math.sin(a + 0.06) * h * 1.6);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }
      ctx.fillStyle = "rgba(255,255,220,0.8)";
      for (const m of motes) {
        ctx.globalAlpha = 0.4 + 0.4 * Math.sin(t * 2 + m.ph);
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r, 0, TAU);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    } else if (L.band === "island") {
      // glints on the sea
      ctx.strokeStyle = "rgba(255,255,255,0.55)";
      ctx.lineWidth = 2;
      ctx.lineCap = "round";
      for (let i = 0; i < 9; i++) {
        const x = (hash(i + 70) * w + t * (8 + i * 2) * (env.reduced ? 0 : 1)) % (w + 60) - 30;
        const y = h * (0.35 + hash(i + 90) * 0.1);
        const len = 10 + hash(i) * 22;
        ctx.globalAlpha = 0.3 + 0.5 * Math.abs(Math.sin(t * 1.4 + i));
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + len, y);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      // drifting clouds
      for (let i = 0; i < 2; i++) {
        const x = ((hash(i + 3) * w + t * (12 + i * 6) * (env.reduced ? 0 : 1)) % (w + 240)) - 120;
        const y = h * (0.07 + i * 0.09);
        const s = Math.min(w, h) * (0.06 + i * 0.02);
        ctx.fillStyle = "rgba(255,255,255,0.85)";
        ctx.beginPath();
        ctx.arc(x, y, s, 0, TAU);
        ctx.arc(x + s * 0.9, y + s * 0.2, s * 0.75, 0, TAU);
        ctx.arc(x - s * 0.9, y + s * 0.25, s * 0.65, 0, TAU);
        ctx.fill();
      }
    } else {
      drawTwinkles(ctx, twinkles, t, 0.9);
      // moonlight on the water
      ctx.fillStyle = "rgba(220,225,255,0.5)";
      for (let i = 0; i < 7; i++) {
        const y = h * (0.36 + i * 0.02);
        const half = (14 + i * 6) * (0.7 + 0.3 * Math.sin(t * 2 + i));
        ctx.globalAlpha = 0.5 - i * 0.05;
        ctx.fillRect(w * 0.8 - half, y, half * 2, 2);
      }
      ctx.globalAlpha = 1;
      for (const m of motes) glow(ctx, m.x, m.y, m.r * 5, "rgba(200,255,140,0.9)", 0.4 + 0.5 * Math.sin(t * 3 + m.ph));
    }
  }

  // --- the world -------------------------------------------------------------

  return {
    resize(nw, nh) {
      const firstSize = w === 0;
      w = nw;
      h = nh;
      layout();
      makeAmbient();
      if (firstSize) {
        const m = chestMouth(chest.x, chest.y, chest.s);
        for (const c of cards) {
          c.x = m.x;
          c.y = m.y;
          c.sx = m.x;
          c.sy = m.y;
        }
        for (let i = 0; i < cards.length; i++) {
          tone(640 + (i % 6) * 40, { type: "sine", duration: 0.07, gain: 0.06, delay: 0.1 + i * 0.07 });
        }
      }
    },

    frame(ctx, dt, t) {
      const paused = live.current.paused;
      const g = paused ? 0 : dt;
      phaseT += g;
      ensureArt(ctx);

      // --- phases ---
      if (phase === "deal") {
        if (cards.every((c) => c.anim !== "deal")) {
          phase = "peek";
          phaseT = 0;
          for (const c of cards) c.up = true;
          noise(0.25, 2200, 0.12, "highpass");
        }
      } else if (phase === "peek") {
        if (phaseT >= L.peek + FLIP) {
          phase = "play";
          phaseT = 0;
          idle = 0;
          for (const c of cards) c.up = false;
          noise(0.25, 2200, 0.12, "highpass");
        }
      } else if (phase === "play") {
        idle += g;
        if (pending) {
          pending.t += g;
          if (pending.t >= FLIP && !pending.wobbled) {
            pending.wobbled = true;
            pending.a.wob = 0.55;
            pending.b.wob = 0.55;
          }
          if (pending.t >= MISS_HOLD) {
            pending.a.up = false;
            pending.b.up = false;
            pending = null;
          }
        }
        if (shuffleIn > 0) {
          shuffleIn -= g;
          if (shuffleIn <= 0) startShuffle();
        }
        if (idle > HINT_AFTER && !pending && phase === "play") {
          if (!hint || hint.matched) {
            hint = first ? partnerOf(first) : null;
            if (!hint) {
              const options = cards.filter((c) => !c.matched && !c.up);
              hint = options.length ? options[Math.floor(Math.random() * options.length)] : null;
            }
          }
          if (hint && !hintPinged) {
            hintPinged = true;
            note(7, { type: "sine", duration: 0.6, gain: 0.1, reverb: 0.6 });
          }
        }
      } else if (phase === "shuffle") {
        if (phaseT >= SHIVER + SWIRL) finishShuffle();
      } else if (phase === "won") {
        winT += g;
        fountain -= g;
        if (fountain <= 0 && winT < 1.1) {
          fountain = 0.16;
          const m = chestMouth(chest.x, chest.y, chest.s);
          parts.burst(m.x, m.y, {
            count: env.reduced ? 8 : 16,
            speed: [220, 520],
            size: [3, 8],
            life: [0.7, 1.3],
            hues: [45, 50, 38, 300, 190],
            shapes: ["star", "dot", "confetti"],
            gravity: 600,
            up: 380,
          });
        }
        if (!reported && winT >= 1.2) {
          reported = true;
          live.current.onWin(starsFor(misses, L.pairs));
        }
      }

      // --- cards ---
      const mouth = chestMouth(chest.x, chest.y, chest.s);
      const follow = Math.min(1, g * 12);
      let flying = false;
      for (const c of cards) {
        c.flip = clamp(c.flip + ((c.up ? 1 : -1) * g) / FLIP, 0, 1);
        c.pop = Math.max(0, c.pop - g * 5);
        if (c.wob > 0) c.wob = Math.max(0, c.wob - g);
        const hm = home(c.slot);
        switch (c.anim) {
          case "deal": {
            c.t += g;
            const p = clamp(c.t / 0.55, 0, 1);
            if (p <= 0) break;
            const e = easeOutBack(p, 1.2);
            c.x = lerp(c.sx, hm.x, e);
            c.y = lerp(c.sy, hm.y, e) - Math.sin(Math.PI * p) * h * 0.12;
            c.scale = lerp(0.3, 1, Math.min(1, e));
            c.spin = (1 - p) * 2.4;
            if (p >= 1) {
              c.anim = "table";
              c.scale = 1;
              c.spin = 0;
            }
            break;
          }
          case "table":
            c.x += (hm.x - c.x) * follow;
            c.y += (hm.y - c.y) * follow;
            break;
          case "jump": {
            c.t += g;
            if (c.t < 0) break;
            const p = clamp(c.t / JUMP, 0, 1);
            c.hop = Math.sin(Math.PI * p) * lay.cardH * 0.45;
            c.scale = 1 + Math.sin(Math.PI * p) * 0.15;
            if (c.t - g < 0) {
              parts.burst(c.x, c.y, { count: env.reduced ? 8 : 16, speed: [100, 300], size: [3, 6], life: [0.5, 0.9], shapes: ["star", "heart"], gravity: 200 });
            }
            if (p >= 1) {
              c.anim = "fly";
              c.t = 0;
              c.sx = c.x;
              c.sy = c.y - c.hop;
              c.hop = 0;
            }
            break;
          }
          case "fly": {
            flying = true;
            c.t += g;
            const p = clamp(c.t / FLY, 0, 1);
            const e = easeInOut(p);
            const cx = (c.sx + mouth.x) / 2;
            const cy = Math.min(c.sy, mouth.y) - h * 0.22;
            const u = 1 - e;
            c.x = u * u * c.sx + 2 * u * e * cx + e * e * mouth.x;
            c.y = u * u * c.sy + 2 * u * e * cy + e * e * mouth.y;
            c.scale = lerp(1.1, 0.22, e);
            c.spin += g * 7;
            if (p >= 1) landInChest(c);
            break;
          }
          case "swirl": {
            if (phaseT < SHIVER) {
              c.x += (hm.x - c.x) * follow;
              c.y += (hm.y - c.y) * follow;
              c.hop = Math.sin(Math.PI * (phaseT / SHIVER)) * 6;
              break;
            }
            const s = clamp((phaseT - SHIVER) / SWIRL, 0, 1);
            const e = easeInOut(s);
            const to = home(c.next);
            const px = lerp(hm.x, to.x, e);
            const py = lerp(hm.y, to.y, e);
            const ccx = area.x + area.w / 2;
            const ccy = area.y + area.h / 2;
            const turn = (env.reduced ? 0 : TAU) * e;
            const shrink = 1 - 0.35 * Math.sin(Math.PI * s);
            const dx = (px - ccx) * shrink;
            const dy = (py - ccy) * shrink;
            c.x = ccx + dx * Math.cos(turn) - dy * Math.sin(turn);
            c.y = ccy + dx * Math.sin(turn) + dy * Math.cos(turn);
            c.hop = Math.sin(Math.PI * s) * lay.cardH * 0.12;
            c.spin = Math.sin(Math.PI * s) * 0.5;
            if (!env.reduced && Math.random() < 0.15) {
              parts.burst(c.x, c.y, { count: 1, speed: [10, 40], size: [2, 4], life: [0.4, 0.7], hues: [50, 300, 195], shapes: ["star"], gravity: 0 });
            }
            break;
          }
          case "gone":
            break;
        }
      }

      // --- chest ---
      lidKick = Math.max(0, lidKick - g);
      const lidTarget = phase === "won" ? 1 : lidKick > 0 || flying ? 0.9 : 0.1 + (treasure > 0 ? 0.08 : 0);
      [lid, lidV] = springStep(lid, lidV, lidTarget, g);

      // --- ambient ---
      if (!env.reduced) {
        for (const m of motes) {
          m.y -= m.sp * dt * (L.band === "night" ? 0.4 : 1);
          m.x += Math.sin(t * 0.8 + m.ph) * 14 * dt;
          if (m.y < h * 0.05) {
            m.y = h * (0.6 + Math.random() * 0.4);
            m.x = Math.random() * w;
          }
        }
      }
      parts.update(g);

      // --- draw ---
      if (bg) ctx.drawImage(bg, 0, 0, w, h);
      drawAmbient(ctx, t);
      // cards on the table first, then anything in the air on top
      for (const c of cards) if (c.anim !== "fly" && c.anim !== "jump") drawCard(ctx, c, t);
      drawChest(ctx, chest.x, chest.y, chest.s, lid, Math.min(1, treasure / Math.max(1, L.pairs * 2)), t);
      for (const c of cards) if (c.anim === "jump") drawCard(ctx, c, t);
      for (const c of cards) if (c.anim === "fly") drawCard(ctx, c, t);
      ctx.globalCompositeOperation = "lighter";
      parts.draw(ctx);
      ctx.globalCompositeOperation = "source-over";
    },

    down(p: GamePointer) {
      if (live.current.paused || phase === "won") return;
      const c = cardAt(p.x, p.y);
      if (!c) {
        parts.burst(p.x, p.y, { count: 5, speed: [40, 120], size: [2, 4], life: [0.3, 0.6], shapes: ["star"], gravity: 0 });
        note(Math.floor(rand(0, 8)), { type: "sine", duration: 0.3, gain: 0.07 });
        return;
      }
      c.pop = 1;
      if (phase !== "play" || c.anim !== "table") {
        softTick();
        return;
      }
      if (hint) {
        hint = null;
        hintPinged = false;
        idle = Math.min(idle, HINT_AFTER - 2);
      }
      if (pending) {
        const { a, b } = pending;
        a.up = false;
        b.up = false;
        a.wob = 0;
        b.wob = 0;
        pending = null;
        if (c === a || c === b) {
          flipSound(c.slot);
          return;
        }
      }
      if (c.up) {
        softTick();
        return;
      }
      c.up = true;
      flipSound(c.slot);
      if (!first) {
        first = c;
        return;
      }
      const a = first;
      first = null;
      if (isMatch(a.pic, c.pic)) {
        onMatched(a, c);
      } else {
        misses++;
        pending = { a, b: c, t: 0, wobbled: false };
        missSound();
        if (!struggled && isStruggling(misses, L.pairs)) {
          struggled = true;
          live.current.onStruggle();
        }
      }
    },
  };
}

function springStep(v: number, vel: number, target: number, dt: number): [number, number] {
  const a = (target - v) * 160 - vel * 14;
  const nv = vel + a * dt;
  return [v + nv * dt, nv];
}

export function MemoryPairs(props: ArcadeGameProps) {
  const live = useRef<ArcadeGameProps>(props);
  useEffect(() => {
    live.current = props;
  });
  return (
    <div className="bns-game">
      <GameCanvas create={(env) => createMemory(env, live)} />
    </div>
  );
}

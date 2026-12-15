"use client";

// ---------------------------------------------------------------------------
// Star Catcher — the child's own character runs along a hilltop at dusk with
// a big woven basket held over their head, catching what falls from the sky.
//
// Decisions:
//   - Steering is "the basket goes where your finger is": drag anywhere on the
//     screen, left or right, and the character runs there on a soft spring.
//     The finger never has to touch the character, so a small hand never hides
//     the very thing it is aiming.
//   - The goal is a row of empty star slots at the top left. Every golden star
//     caught flies up out of the basket into the next slot — the child watches
//     the row fill, and hears it counted out loud ("one, two, three…").
//   - Nothing is harmful. Fruit and presents are bonus treats with their own
//     sounds. Grumpy clouds rain on the basket, which makes the character
//     shiver for a moment and run a little slower — and that is all. A star
//     that hits the grass is only a "miss" for the score.
//   - A golden star is never more than two drops away, and on level 1 the
//     first star falls straight into the basket, so a child who has never seen
//     the game wins the first catch without knowing how.
//   - Help arrives on its own: before the first touch a hand shows the drag;
//     after six seconds without a catch the next star gets a glowing landing
//     spot on the grass and a ghost hand slides toward it.
//
// Levels (catcher.ts): the sky gets darker and starrier, things fall faster
// and smaller, the basket narrows, the goal grows from 5 to 12; grumpy clouds
// from 3, a magnet that pulls stars in from 3, wind gusts that blow
// everything sideways from 4, rainbow stars worth two from 6.
// ---------------------------------------------------------------------------

import { useEffect, useRef } from "react";
import type { ArcadeGameProps } from "../arcade/types";
import { GameCanvas, type CanvasGame, type GameEnv, type GamePointer } from "./GameCanvas";
import { Particles, TAU, clamp, drawTwinkles, glow, hsl, makeTwinkles, rand, spring, star, type Twinkle } from "@/lib/baby-no-scroll/fx";
import { audio, noise, note, pop, say, tone } from "@/lib/baby-no-scroll/audio";
import { drawCharacter } from "@/lib/baby-no-scroll/character";
import { getKid, getPhoto } from "@/lib/baby-no-scroll/kidStore";
import { SKINS } from "@/lib/baby-no-scroll/kid";
import {
  catcherLevel,
  caught,
  gust,
  isStar,
  nextKind,
  slotLayout,
  starsFor,
  worth,
  type FallKind,
} from "@/lib/baby-no-scroll/games/catcher";

type LiveProps = { current: ArcadeGameProps };

interface Drop {
  kind: FallKind;
  x: number;
  y: number;
  prevY: number;
  vx: number;
  r: number;
  rot: number;
  vr: number;
  phase: number;
  /** Fruit variant / gift colour. */
  variant: number;
  state: "fall" | "ground" | "in";
  /** Seconds in the current state. */
  t: number;
  /** Where an "in" drop started its slide into the basket. */
  fx: number;
  fy: number;
}

interface Cloud {
  x: number;
  y: number;
  s: number;
  vx: number;
  phase: number;
  /** Seconds until it changes between raining and resting. */
  timer: number;
  raining: boolean;
  drip: number;
}

interface Rain {
  x: number;
  y: number;
  prevY: number;
  vy: number;
}

interface Flyer {
  sx: number;
  sy: number;
  t: number;
  delay: number;
  slot: number;
  rainbow: boolean;
}

interface Firefly {
  x: number;
  y: number;
  phase: number;
  speed: number;
}

// --- colour mixing for the sky that darkens with the level ----------------------

function rgbOf(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mix(a: string, b: string, k: number): string {
  const x = rgbOf(a);
  const y = rgbOf(b);
  const c = (i: number) => Math.round(x[i] + (y[i] - x[i]) * k);
  return `rgb(${c(0)},${c(1)},${c(2)})`;
}

// --- sound ---------------------------------------------------------------------

function sweep(from: number, to: number, dur: number, gain: number, type: OscillatorType = "sine", delay = 0) {
  const a = audio();
  if (!a) return;
  const t = a.ctx.currentTime + delay;
  const o = a.ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(to, t + dur);
  const g = a.ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(gain, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.out);
  o.start(t);
  o.stop(t + dur + 0.05);
}

const sfx = {
  gold(n: number) {
    note(3 + (n % 8), { type: "triangle", duration: 0.6, gain: 0.26, reverb: 0.45 });
    tone(2093, { type: "sine", duration: 0.3, gain: 0.05, delay: 0.05 });
  },
  rainbow() {
    [0, 2, 4, 7].forEach((s, i) => note(5 + s, { type: "triangle", duration: 0.6, gain: 0.2, reverb: 0.5, delay: i * 0.06 }));
  },
  fruit() {
    pop(1.3);
    tone(520, { type: "sine", duration: 0.15, gain: 0.1, delay: 0.05 });
  },
  gift() {
    tone(1568, { type: "sine", duration: 0.5, gain: 0.09, reverb: 0.5 });
    tone(2093, { type: "sine", duration: 0.6, gain: 0.08, reverb: 0.5, delay: 0.09 });
  },
  magnet() {
    sweep(200, 900, 0.5, 0.14, "triangle");
    sweep(300, 1300, 0.6, 0.06, "sine", 0.15);
  },
  aww() {
    tone(392, { type: "sine", duration: 0.25, gain: 0.08 });
    tone(330, { type: "sine", duration: 0.4, gain: 0.07, delay: 0.18 });
  },
  thud() {
    noise(0.07, 500, 0.12);
  },
  shiver() {
    for (let i = 0; i < 5; i++) tone(170 + (i % 2) * 18, { type: "triangle", duration: 0.07, gain: 0.08, delay: i * 0.06 });
  },
  plip() {
    sweep(1400, 700, 0.08, 0.04, "sine");
  },
  wind() {
    noise(2.2, 700, 0.13, "bandpass");
  },
  slot(i: number) {
    note(8 + (i % 6), { type: "sine", duration: 0.45, gain: 0.16, reverb: 0.4 });
  },
};

const NUMBERS = ["One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve"];

// --- painters --------------------------------------------------------------------

const FRUIT_HUES = [2, 30, 345, 55];
const GIFT_HUES = [200, 320, 140, 265, 15];

function paintGold(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rot: number, t: number, rainbow: boolean) {
  glow(ctx, x, y, r * 2.2, rainbow ? "rgba(255,180,255,0.55)" : "rgba(255,220,110,0.6)");
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  let fill: CanvasGradient;
  if (rainbow) {
    fill = ctx.createLinearGradient(-r, -r, r, r);
    for (let i = 0; i < 6; i++) fill.addColorStop(i / 5, hsl((i * 60 + t * 120) % 360, 95, 64));
  } else {
    fill = ctx.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.1, 0, 0, r * 1.1);
    fill.addColorStop(0, "#fffbe0");
    fill.addColorStop(0.4, "#ffd84a");
    fill.addColorStop(1, "#e89a12");
  }
  ctx.fillStyle = fill;
  ctx.lineJoin = "round";
  star(ctx, 0, 0, r, r * 0.52, 5);
  ctx.fill();
  ctx.strokeStyle = rainbow ? "rgba(255,255,255,0.9)" : "#fff1a8";
  ctx.lineWidth = Math.max(1.5, r * 0.08);
  ctx.stroke();
  // A happy little face.
  ctx.fillStyle = "#5a3a10";
  ctx.beginPath();
  ctx.arc(-r * 0.17, -r * 0.02, r * 0.07, 0, TAU);
  ctx.arc(r * 0.17, -r * 0.02, r * 0.07, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = "#5a3a10";
  ctx.lineWidth = Math.max(1.2, r * 0.06);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(0, r * 0.08, r * 0.16, 0.2, Math.PI - 0.2);
  ctx.stroke();
  ctx.fillStyle = "rgba(255,120,120,0.45)";
  ctx.beginPath();
  ctx.arc(-r * 0.3, r * 0.1, r * 0.07, 0, TAU);
  ctx.arc(r * 0.3, r * 0.1, r * 0.07, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function paintFruit(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rot: number, v: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot * 0.3);
  const hue = FRUIT_HUES[v % FRUIT_HUES.length];
  const body = (bx: number, by: number, br: number) => {
    const g = ctx.createRadialGradient(bx - br * 0.35, by - br * 0.35, br * 0.1, bx, by, br);
    g.addColorStop(0, hsl(hue, 100, 78));
    g.addColorStop(0.6, hsl(hue, 90, 55));
    g.addColorStop(1, hsl(hue, 85, 35));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.75)";
    ctx.beginPath();
    ctx.ellipse(bx - br * 0.38, by - br * 0.4, br * 0.18, br * 0.1, -0.6, 0, TAU);
    ctx.fill();
  };
  if (v % 4 === 2) {
    // Cherries: two on one stem.
    ctx.strokeStyle = "#3f7a2a";
    ctx.lineWidth = Math.max(1.5, r * 0.08);
    ctx.beginPath();
    ctx.moveTo(-r * 0.4, r * 0.1);
    ctx.quadraticCurveTo(-r * 0.2, -r * 0.8, r * 0.05, -r * 0.95);
    ctx.moveTo(r * 0.4, r * 0.15);
    ctx.quadraticCurveTo(r * 0.3, -r * 0.6, r * 0.05, -r * 0.95);
    ctx.stroke();
    body(-r * 0.4, r * 0.25, r * 0.5);
    body(r * 0.4, r * 0.3, r * 0.5);
  } else if (v % 4 === 3) {
    // A lemon.
    ctx.fillStyle = hsl(52, 95, 60);
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.95, r * 0.7, 0.3, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.6)";
    ctx.beginPath();
    ctx.ellipse(-r * 0.35, -r * 0.25, r * 0.22, r * 0.1, -0.3, 0, TAU);
    ctx.fill();
  } else {
    body(0, 0, r * 0.85);
    if (v % 4 === 1) {
      // Orange dimples.
      ctx.fillStyle = "rgba(160,70,0,0.25)";
      for (let i = 0; i < 5; i++) {
        ctx.beginPath();
        ctx.arc(Math.cos(i * 1.3) * r * 0.45, Math.sin(i * 2.1) * r * 0.4, r * 0.04, 0, TAU);
        ctx.fill();
      }
    }
    ctx.strokeStyle = "#6b4325";
    ctx.lineWidth = Math.max(1.5, r * 0.09);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.75);
    ctx.lineTo(r * 0.06, -r * 1.05);
    ctx.stroke();
    ctx.fillStyle = "#4cb84a";
    ctx.beginPath();
    ctx.ellipse(r * 0.28, -r * 0.92, r * 0.25, r * 0.11, -0.5, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

function paintGift(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rot: number, v: number) {
  const hue = GIFT_HUES[v % GIFT_HUES.length];
  const ribbon = GIFT_HUES[(v + 2) % GIFT_HUES.length];
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot * 0.4);
  const s = r * 0.85;
  const g = ctx.createLinearGradient(0, -s, 0, s);
  g.addColorStop(0, hsl(hue, 90, 66));
  g.addColorStop(1, hsl(hue, 85, 42));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.roundRect(-s, -s * 0.8, s * 2, s * 1.8, s * 0.2);
  ctx.fill();
  ctx.fillStyle = hsl(ribbon, 95, 62);
  ctx.fillRect(-s * 0.18, -s * 0.8, s * 0.36, s * 1.8);
  ctx.fillRect(-s, -s * 0.05, s * 2, s * 0.3);
  // The bow.
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(side * s * 0.38, -s * 0.95, s * 0.38, s * 0.22, side * 0.5, 0, TAU);
    ctx.fill();
  }
  ctx.fillStyle = "rgba(255,255,255,0.35)";
  ctx.fillRect(-s * 0.85, -s * 0.7, s * 0.4, s * 0.12);
  ctx.restore();
}

function paintMagnet(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rot: number, t: number) {
  glow(ctx, x, y, r * 2.4, `rgba(120,220,255,${0.4 + 0.2 * Math.sin(t * 8)})`);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot * 0.5);
  ctx.lineCap = "butt";
  ctx.strokeStyle = "#ff3b4a";
  ctx.lineWidth = r * 0.45;
  ctx.beginPath();
  ctx.arc(0, -r * 0.1, r * 0.6, Math.PI, 0, true);
  ctx.stroke();
  ctx.strokeStyle = "#ff3b4a";
  ctx.beginPath();
  ctx.moveTo(-r * 0.6, -r * 0.1);
  ctx.lineTo(-r * 0.6, -r * 0.55);
  ctx.moveTo(r * 0.6, -r * 0.1);
  ctx.lineTo(r * 0.6, -r * 0.55);
  ctx.stroke();
  ctx.strokeStyle = "#e9eef5";
  ctx.beginPath();
  ctx.moveTo(-r * 0.6, -r * 0.55);
  ctx.lineTo(-r * 0.6, -r * 0.85);
  ctx.moveTo(r * 0.6, -r * 0.55);
  ctx.lineTo(r * 0.6, -r * 0.85);
  ctx.stroke();
  ctx.restore();
}

function paintCloud(ctx: CanvasRenderingContext2D, c: Cloud, t: number, night: number) {
  const s = c.s;
  const bob = Math.sin(t * 1.3 + c.phase) * s * 0.05;
  const x = c.x;
  const y = c.y + bob;
  const tone2 = c.raining ? 0.35 : 0;
  ctx.fillStyle = mix("#c9c3e6", "#6d6a8c", Math.min(1, night * 0.6 + tone2));
  ctx.beginPath();
  ctx.arc(x - s * 0.55, y + s * 0.1, s * 0.38, 0, TAU);
  ctx.arc(x, y - s * 0.12, s * 0.5, 0, TAU);
  ctx.arc(x + s * 0.55, y + s * 0.08, s * 0.4, 0, TAU);
  ctx.arc(x, y + s * 0.2, s * 0.42, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.18)";
  ctx.beginPath();
  ctx.arc(x - s * 0.15, y - s * 0.3, s * 0.25, 0, TAU);
  ctx.fill();
  // The grumpy face: low brows, a pouty frown. Funny, not scary.
  ctx.strokeStyle = "#3a3458";
  ctx.lineWidth = Math.max(2, s * 0.05);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(x - s * 0.32, y - s * 0.12);
  ctx.lineTo(x - s * 0.12, y - s * 0.04);
  ctx.moveTo(x + s * 0.32, y - s * 0.12);
  ctx.lineTo(x + s * 0.12, y - s * 0.04);
  ctx.stroke();
  ctx.fillStyle = "#3a3458";
  ctx.beginPath();
  ctx.arc(x - s * 0.2, y + s * 0.04, s * 0.05, 0, TAU);
  ctx.arc(x + s * 0.2, y + s * 0.04, s * 0.05, 0, TAU);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x, y + s * 0.3, s * 0.12, Math.PI + 0.4, TAU - 0.4);
  ctx.stroke();
}

// --- the game ------------------------------------------------------------------------

function createCatcher(env: GameEnv, live: LiveProps): CanvasGame {
  const cfg = catcherLevel(live.current.level);
  const slots = slotLayout(cfg.goal);
  const motion = env.reduced ? 0.4 : 1;
  const night = cfg.night;

  let w = 0;
  let h = 0;
  let groundY = 0;
  let S = 0;
  let rimHalf = 0;
  let rimY = 0;
  let basketH = 0;
  let twinkles: Twinkle[] = [];
  let farHills: HTMLCanvasElement | null = null;
  let nearHills: HTMLCanvasElement | null = null;
  let fireflies: Firefly[] = [];

  let clock = 0;
  let charX = -1;
  let charV = 0;
  let fingerX: number | null = null;
  let touched = false;
  let facing = 1;
  let shiver = 0;
  let shiverCool = 0;
  let magnetT = 0;
  let magnetCool = 8;
  let caughtCount = 0;
  let filled = 0;
  const slotKind: boolean[] = new Array<boolean>(cfg.goal).fill(false);
  const slotPop: number[] = new Array<number>(cfg.goal).fill(0);
  let misses = 0;
  let struggled = false;
  let lastCatch = 0;
  let spawnT = 0.7;
  let first = true;
  let sinceStar = 0;
  let wind = 0;
  let windWas = 0;
  let winAt = -1;
  let won = false;
  let saidHello = false;
  let peek = 0;
  let shoot = { x: 0, y: 0, t: -1 };
  let nextShoot = rand(4, 9);

  const drops: Drop[] = [];
  const rain: Rain[] = [];
  const flyers: Flyer[] = [];
  const clouds: Cloud[] = [];
  const parts = new Particles(env.reduced ? 120 : 240);

  const itemR = () => S * 0.2 * cfg.itemScale;
  const fallH = () => rimY + itemR();
  const slotSize = 34;
  const slotGap = 7;
  const slotX0 = 22;
  const slotY0 = 126;
  const slotPos = (i: number): [number, number] => {
    const row = Math.floor(i / slots.cols);
    const col = i % slots.cols;
    return [slotX0 + slotSize / 2 + col * (slotSize + slotGap), slotY0 + slotSize / 2 + row * (slotSize + slotGap)];
  };

  function struggle() {
    if (struggled) return;
    struggled = true;
    live.current.onStruggle();
  }

  function spawn(kind: FallKind, x?: number) {
    const r = itemR() * (kind === "magnet" ? 0.9 : kind === "fruit" || kind === "gift" ? 0.85 : 1);
    const margin = Math.max(rimHalf * 0.5, r) + 10;
    drops.push({
      kind,
      x: clamp(x ?? rand(margin, w - margin), margin, w - margin),
      y: -r * 1.5,
      prevY: -r * 1.5,
      vx: 0,
      r,
      rot: rand(-0.3, 0.3),
      vr: rand(-0.8, 0.8),
      phase: rand(0, TAU),
      variant: Math.floor(rand(0, 20)),
      state: "fall",
      t: 0,
      fx: 0,
      fy: 0,
    });
  }

  function onCatch(d: Drop) {
    d.state = "in";
    d.t = 0;
    d.fx = d.x;
    d.fy = d.y;
    const by = rimY + basketH * 0.2;
    lastCatch = clock;
    if (isStar(d.kind)) {
      const value = worth(d.kind);
      const before = caughtCount;
      caughtCount = Math.min(cfg.goal, caughtCount + value);
      for (let i = before; i < caughtCount; i++) {
        flyers.push({ sx: charX, sy: by, t: 0, delay: (i - before) * 0.18, slot: i, rainbow: d.kind === "rainbow" });
      }
      peek = Math.min(5, peek + 1);
      if (d.kind === "rainbow") sfx.rainbow();
      else sfx.gold(caughtCount);
      parts.burst(charX, rimY, { count: env.reduced ? 10 : 24, speed: [120, 380], size: [3, 7], life: [0.5, 1], hues: d.kind === "rainbow" ? [0, 60, 120, 200, 280] : [48, 52, 40], shapes: ["star", "dot"], gravity: 320, up: 200 });
      if (caughtCount >= cfg.goal) spawnT = 999;
    } else if (d.kind === "magnet") {
      magnetT = 6;
      sfx.magnet();
      parts.burst(charX, rimY, { count: 20, speed: [100, 300], size: [3, 6], life: [0.5, 0.9], hues: [190, 200, 0], shapes: ["ring", "dot"], gravity: 0 });
    } else {
      if (d.kind === "gift") sfx.gift();
      else sfx.fruit();
      parts.burst(charX, rimY, { count: env.reduced ? 6 : 14, speed: [80, 260], size: [3, 6], life: [0.4, 0.8], hues: d.kind === "gift" ? [320, 200, 50] : [FRUIT_HUES[d.variant % 4], 120], shapes: d.kind === "gift" ? ["confetti", "heart"] : ["dot"], gravity: 420, up: 160 });
    }
  }

  function update(dt: number) {
    clock += dt;
    if (dt <= 0) return;

    if (!saidHello && clock > 0.4) {
      saidHello = true;
      say("Catch the stars!");
    }

    // --- the character ---
    const lo = Math.max(rimHalf * 0.55, 30);
    const hi = w - lo;
    const target = clamp(fingerX ?? charX, lo, hi);
    const k = shiver > 0 ? 35 : 95;
    [charX, charV] = spring(charX, charV, target, dt, k, 14);
    charX = clamp(charX, lo - 10, hi + 10);
    if (Math.abs(charV) > 40) facing = charV > 0 ? 1 : -1;
    if (!env.reduced && Math.abs(charV) > 260 && Math.random() < dt * 14) {
      parts.burst(charX - Math.sign(charV) * S * 0.12, groundY - 3, { count: 2, speed: [20, 70], size: [3, 6], life: [0.3, 0.6], hues: [30, 40], shapes: ["dot"], gravity: -40, drag: 0.2 });
    }
    shiver = Math.max(0, shiver - dt);
    shiverCool = Math.max(0, shiverCool - dt);
    magnetT = Math.max(0, magnetT - dt);
    magnetCool = Math.max(0, magnetCool - dt);
    for (let i = 0; i < slotPop.length; i++) slotPop[i] = Math.max(0, slotPop[i] - dt * 3);

    // --- wind ---
    wind = gust(clock, cfg.wind) * w;
    if (cfg.wind > 0 && windWas === 0 && wind !== 0) sfx.wind();
    windWas = wind;

    // --- spawning ---
    spawnT -= dt;
    if (spawnT <= 0 && caughtCount < cfg.goal) {
      spawnT = cfg.spawnEvery * rand(0.8, 1.2);
      if (first) {
        // The very first drop: a star right above the basket.
        first = false;
        spawn("gold", charX + (cfg.level === 1 ? 0 : rand(-1, 1) * rimHalf * 2));
        sinceStar = 0;
      } else if (cfg.magnet && magnetCool <= 0 && magnetT <= 0 && Math.random() < 0.25) {
        magnetCool = rand(14, 20);
        spawn("magnet");
      } else {
        const kind = nextKind(Math.random(), cfg, sinceStar);
        sinceStar = isStar(kind) ? 0 : sinceStar + 1;
        spawn(kind);
      }
    }

    // --- falling things ---
    const vyBase = cfg.fallSpeed * fallH();
    for (const d of drops) {
      d.t += dt;
      if (d.state === "fall") {
        d.prevY = d.y;
        const pull = magnetT > 0 && isStar(d.kind);
        d.y += vyBase * (d.kind === "gold" || d.kind === "rainbow" ? 1 : 1.08) * (pull ? 1.25 : 1) * dt;
        const sway = Math.cos(clock * 1.6 + d.phase) * d.r * 0.7 * motion;
        d.x += (d.vx + wind * 0.85 + sway) * dt;
        if (isStar(d.kind) && d.y > fallH() * 0.25) {
          const help = pull ? 3.5 : cfg.assist * 1.1;
          if (help > 0) d.x += (charX - d.x) * Math.min(1, dt * help);
        }
        d.x = clamp(d.x, d.r, w - d.r);
        d.rot += d.vr * dt;
        if (caught(d.x, d.prevY, d.y, d.r, charX, rimY, rimHalf)) {
          onCatch(d);
        } else if (d.y >= groundY - d.r * 0.7) {
          d.state = "ground";
          d.t = 0;
          d.y = groundY - d.r * 0.7;
          if (isStar(d.kind)) {
            misses++;
            sfx.aww();
            parts.burst(d.x, d.y, { count: 8, speed: [40, 140], size: [2, 4], life: [0.4, 0.8], hues: [48], shapes: ["star"], gravity: 200, up: 80 });
            if (misses >= cfg.struggleAt) struggle();
          } else {
            sfx.thud();
          }
        }
      }
    }
    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i];
      if ((d.state === "in" && d.t > 0.28) || (d.state === "ground" && d.t > 1.3)) drops.splice(i, 1);
    }

    // --- clouds and rain ---
    for (const c of clouds) {
      c.x += c.vx * dt * motion + wind * 0.25 * dt;
      if (c.x < -c.s * 1.2) c.x = w + c.s;
      if (c.x > w + c.s * 1.2) c.x = -c.s;
      c.timer -= dt;
      if (c.timer <= 0) {
        c.raining = !c.raining;
        c.timer = c.raining ? rand(2.2, 3.2) : rand(3, 5.5);
      }
      if (c.raining) {
        c.drip -= dt;
        if (c.drip <= 0 && rain.length < 60) {
          c.drip = 0.09;
          const y0 = c.y + c.s * 0.45;
          rain.push({ x: c.x + rand(-c.s * 0.6, c.s * 0.6), y: y0, prevY: y0, vy: h * 0.75 });
        }
      }
    }
    for (const r of rain) {
      r.prevY = r.y;
      r.y += r.vy * dt;
      r.x += wind * dt;
    }
    for (let i = rain.length - 1; i >= 0; i--) {
      const r = rain[i];
      if (r.prevY <= rimY && r.y >= rimY && Math.abs(r.x - charX) < rimHalf + 4) {
        // Rain on the basket: drips on the character, who shivers. That is all.
        rain.splice(i, 1);
        sfx.plip();
        if (shiverCool <= 0) {
          shiver = 0.9;
          shiverCool = 1.4;
          sfx.shiver();
        }
        parts.burst(r.x, rimY, { count: 3, speed: [40, 120], size: [2, 3], life: [0.2, 0.4], hues: [200], shapes: ["dot"], gravity: 600, up: 80 });
      } else if (r.y > groundY) {
        rain.splice(i, 1);
        if (!env.reduced && Math.random() < 0.4) parts.burst(r.x, groundY, { count: 2, speed: [30, 80], size: [1.5, 2.5], life: [0.2, 0.35], hues: [200], shapes: ["dot"], gravity: 500, up: 60 });
      }
    }

    // --- stars flying up into the counter ---
    for (const f of flyers) {
      if (f.delay > 0) {
        f.delay -= dt;
        continue;
      }
      f.t += dt * 1.7;
      if (f.t >= 1 && f.slot >= filled) {
        // Arrive in order, never skipping a slot.
        filled = f.slot + 1;
        slotKind[f.slot] = f.rainbow;
        slotPop[f.slot] = 1;
        sfx.slot(f.slot);
        const [sx, sy] = slotPos(f.slot);
        parts.burst(sx, sy, { count: env.reduced ? 6 : 14, speed: [60, 200], size: [2, 5], life: [0.4, 0.8], hues: [48, 52], shapes: ["star", "dot"], gravity: 120 });
        if (cfg.goal <= 12) say(NUMBERS[f.slot] ?? String(f.slot + 1), { rate: 1.05 });
      }
    }
    for (let i = flyers.length - 1; i >= 0; i--) if (flyers[i].t >= 1) flyers.splice(i, 1);

    // --- the goal ---
    if (filled >= cfg.goal && winAt < 0) winAt = clock + 0.45;
    if (winAt >= 0 && !won && clock >= winAt) {
      won = true;
      live.current.onWin(starsFor(misses, cfg.goal));
    }

    // Ambient.
    for (const ff of fireflies) {
      ff.x += Math.cos(clock * ff.speed + ff.phase) * 14 * dt * motion;
      ff.y += Math.sin(clock * ff.speed * 1.3 + ff.phase) * 10 * dt * motion;
    }
    if (!env.reduced) {
      nextShoot -= dt;
      if (nextShoot <= 0) {
        nextShoot = rand(6, 12);
        shoot = { x: rand(w * 0.2, w * 0.9), y: rand(h * 0.05, h * 0.25), t: 0 };
      }
      if (shoot.t >= 0) {
        shoot.t += dt;
        if (shoot.t > 0.9) shoot.t = -1;
      }
    }
    parts.update(dt);
  }

  // --- drawing ---------------------------------------------------------------------

  function makeHills(depth: number): HTMLCanvasElement {
    const lw = Math.round(w * 1.3);
    const lh = Math.round(h * (depth === 0 ? 0.36 : 0.26));
    const c = document.createElement("canvas");
    c.width = Math.max(2, lw);
    c.height = Math.max(2, lh);
    const g = c.getContext("2d");
    if (!g) return c;
    const col = depth === 0 ? mix("#7a5aa8", "#241a4a", night) : mix("#4f7a5a", "#16213a", night);
    g.fillStyle = col;
    g.beginPath();
    g.moveTo(0, lh);
    const pts: [number, number][] = [];
    for (let x = 0; x <= lw; x += 6) {
      const y =
        lh * (depth === 0 ? 0.45 : 0.4) -
        Math.sin(x * 0.004 + depth * 2) * lh * 0.18 -
        Math.sin(x * 0.011 + depth) * lh * 0.08;
      pts.push([x, y]);
      g.lineTo(x, y);
    }
    g.lineTo(lw, lh);
    g.closePath();
    g.fill();
    // Little houses with lit windows on the far hills; trees on the near ones.
    const n = depth === 0 ? 7 : 9;
    for (let i = 0; i < n; i++) {
      const p = pts[Math.floor(((i + 0.5) / n) * (pts.length - 1))];
      if (!p) continue;
      const [x, y] = p;
      if (depth === 0) {
        const s = lh * 0.09;
        g.fillStyle = mix("#5a4088", "#1a1238", night);
        g.fillRect(x - s * 0.6, y - s * 0.9, s * 1.2, s);
        g.beginPath();
        g.moveTo(x - s * 0.8, y - s * 0.9);
        g.lineTo(x, y - s * 1.6);
        g.lineTo(x + s * 0.8, y - s * 0.9);
        g.fill();
        g.fillStyle = `rgba(255,214,120,${0.35 + night * 0.65})`;
        g.fillRect(x - s * 0.25, y - s * 0.6, s * 0.22, s * 0.22);
        g.fillRect(x + s * 0.08, y - s * 0.6, s * 0.22, s * 0.22);
      } else {
        const s = lh * 0.16;
        g.fillStyle = mix("#3a6a48", "#0f1a2e", night);
        g.beginPath();
        g.moveTo(x - s * 0.45, y + 2);
        g.lineTo(x, y - s * 1.4);
        g.lineTo(x + s * 0.45, y + 2);
        g.fill();
      }
    }
    return c;
  }

  function drawBackground(ctx: CanvasRenderingContext2D, t: number) {
    const g = ctx.createLinearGradient(0, 0, 0, groundY);
    g.addColorStop(0, mix("#3b3a96", "#05061c", night));
    g.addColorStop(0.55, mix("#9a5aa6", "#1d1a52", night));
    g.addColorStop(1, mix("#ffb07a", "#4a3a7a", night));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, groundY + 2);
    drawTwinkles(ctx, twinkles, t, 0.35 + night * 0.65);
    // The setting sun fades as the level's night deepens; the moon rises.
    if (night < 0.7) glow(ctx, w * 0.3, groundY - S * 0.4, Math.max(w, h) * 0.45, `rgba(255,170,110,${0.55 * (1 - night)})`);
    const moonA = clamp((night - 0.15) / 0.4, 0, 1);
    if (moonA > 0) {
      const mx = w * 0.8;
      const my = h * 0.2;
      const mr = Math.max(22, Math.min(w, h) * 0.05);
      glow(ctx, mx, my, mr * 4, `rgba(220,230,255,${0.35 * moonA})`);
      ctx.globalAlpha = moonA;
      ctx.fillStyle = "#fff7da";
      ctx.beginPath();
      ctx.arc(mx, my, mr, 0, TAU);
      ctx.fill();
      ctx.fillStyle = "rgba(220,200,150,0.35)";
      ctx.beginPath();
      ctx.arc(mx - mr * 0.3, my - mr * 0.1, mr * 0.2, 0, TAU);
      ctx.arc(mx + mr * 0.25, my + mr * 0.3, mr * 0.13, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    if (shoot.t >= 0) {
      const k = shoot.t / 0.9;
      const x = shoot.x - k * w * 0.25;
      const y = shoot.y + k * h * 0.1;
      const grad = ctx.createLinearGradient(x, y, x + 90, y - 36);
      grad.addColorStop(0, `rgba(255,255,255,${1 - k})`);
      grad.addColorStop(1, "rgba(255,255,255,0)");
      ctx.strokeStyle = grad;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 90, y - 36);
      ctx.stroke();
    }
    // Hills shift a touch against the runner: depth without a camera.
    const par = (charX - w / 2) / Math.max(1, w);
    if (farHills) ctx.drawImage(farHills, -w * 0.15 - par * w * 0.04, groundY - farHills.height + h * 0.02);
    if (nearHills) ctx.drawImage(nearHills, -w * 0.15 - par * w * 0.09, groundY - nearHills.height + h * 0.03);
    // The grass the character runs on.
    const gg = ctx.createLinearGradient(0, groundY - S * 0.06, 0, h);
    gg.addColorStop(0, mix("#5cc46a", "#2a5a52", night));
    gg.addColorStop(1, mix("#2f7a44", "#0e2430", night));
    ctx.fillStyle = gg;
    ctx.beginPath();
    ctx.moveTo(0, groundY - S * 0.04);
    for (let x = 0; x <= w; x += 24) ctx.lineTo(x, groundY - S * 0.04 - Math.sin(x * 0.02) * 3);
    ctx.lineTo(w + 2, groundY - S * 0.04 - Math.sin(w * 0.02) * 3);
    ctx.lineTo(w + 2, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();
    // Flowers along the ridge.
    for (let i = 0; i < 18; i++) {
      const x = ((i * 137.5) % w) + 6;
      const y = groundY + 6 + ((i * 53) % Math.max(1, h - groundY - 12));
      ctx.fillStyle = hsl([330, 50, 200, 280][i % 4], 90, 70 - night * 25);
      ctx.beginPath();
      ctx.arc(x, y, 3.5, 0, TAU);
      ctx.fill();
    }
    // Fireflies, more of them the darker it gets.
    if (!env.reduced) {
      const n = Math.round(fireflies.length * (0.3 + night * 0.7));
      for (let i = 0; i < n; i++) {
        const f = fireflies[i];
        const a = 0.4 + 0.6 * (0.5 + 0.5 * Math.sin(t * 3 + f.phase));
        glow(ctx, f.x, f.y, 10, `rgba(220,255,140,${a * 0.8})`);
      }
    }
  }

  function drawDrop(ctx: CanvasRenderingContext2D, d: Drop, t: number, x: number, y: number, scale: number, alpha: number) {
    ctx.globalAlpha = alpha;
    const r = d.r * scale;
    switch (d.kind) {
      case "gold":
        paintGold(ctx, x, y, r, d.rot, t, false);
        break;
      case "rainbow":
        paintGold(ctx, x, y, r * 1.08, d.rot, t, true);
        break;
      case "fruit":
        paintFruit(ctx, x, y, r, d.rot, d.variant);
        break;
      case "gift":
        paintGift(ctx, x, y, r, d.rot, d.variant);
        break;
      case "magnet":
        paintMagnet(ctx, x, y, r, d.rot, t);
        break;
    }
    ctx.globalAlpha = 1;
  }

  function drawCatcher(ctx: CanvasRenderingContext2D, t: number) {
    const kid = getKid();
    const speedK = Math.min(1, Math.abs(charV) / 320);
    const bob = env.reduced ? 0 : Math.abs(Math.sin(clock * 14)) * S * 0.035 * speedK;
    const jitter = shiver > 0 ? Math.sin(clock * 70) * S * 0.018 * shiver : 0;
    const lean = clamp(charV * 0.00035, -0.12, 0.12);
    const x = charX + jitter;
    const feet = groundY - bob;
    const bottomHalf = rimHalf * 0.74;
    const rimTop = rimY - bob;
    const basketBottom = rimTop + basketH;

    ctx.save();
    ctx.translate(x, groundY);
    ctx.rotate(lean);
    ctx.translate(-x, -groundY);

    // Magnet aura.
    if (magnetT > 0) {
      const a = Math.min(1, magnetT) * (0.5 + 0.3 * Math.sin(t * 10));
      glow(ctx, x, rimTop, rimHalf * 1.8, `rgba(120,220,255,${a})`);
    }

    // Back of the basket (the dark inside of the mouth).
    ctx.fillStyle = "#5a3418";
    ctx.beginPath();
    ctx.ellipse(x, rimTop, rimHalf, basketH * 0.28, 0, 0, TAU);
    ctx.fill();

    // The character, arms raised.
    drawCharacter(ctx, {
      x,
      y: feet,
      size: S,
      t: clock,
      look: kid.look,
      photo: getPhoto(),
      expression: shiver > 0 ? "wow" : clock - lastCatch < 0.8 && lastCatch > 0 ? "laugh" : "happy",
      dance: 0.04,
      flip: facing < 0,
    });

    // Stars already caught peek out of the basket.
    for (let i = 0; i < peek; i++) {
      const px = x + (i - (peek - 1) / 2) * rimHalf * 0.32;
      const py = rimTop - S * 0.02 - Math.sin(t * 3 + i) * S * 0.01;
      ctx.fillStyle = "#ffd84a";
      star(ctx, px, py, S * 0.07, S * 0.034, 5);
      ctx.fill();
    }
    // Things sliding into the basket right now.
    for (const d of drops) {
      if (d.state !== "in") continue;
      const k = Math.min(1, d.t / 0.28);
      drawDrop(ctx, d, t, d.fx + (x - d.fx) * k, d.fy + (rimTop + basketH * 0.15 - d.fy) * k, 1 - k * 0.55, 1);
    }

    // Front of the basket: a woven bowl.
    const bg = ctx.createLinearGradient(0, rimTop, 0, basketBottom);
    bg.addColorStop(0, "#e0a35a");
    bg.addColorStop(1, "#8f5527");
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.moveTo(x - rimHalf, rimTop);
    ctx.quadraticCurveTo(x - rimHalf * 0.98, basketBottom, x - bottomHalf * 0.6, basketBottom);
    ctx.lineTo(x + bottomHalf * 0.6, basketBottom);
    ctx.quadraticCurveTo(x + rimHalf * 0.98, basketBottom, x + rimHalf, rimTop);
    ctx.ellipse(x, rimTop, rimHalf, basketH * 0.28, 0, 0, Math.PI);
    ctx.closePath();
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.strokeStyle = "rgba(90,50,20,0.45)";
    ctx.lineWidth = Math.max(1.5, S * 0.012);
    for (let i = 1; i < 4; i++) {
      const yy = rimTop + basketH * 0.25 * i;
      ctx.beginPath();
      ctx.moveTo(x - rimHalf, yy);
      ctx.quadraticCurveTo(x, yy + basketH * 0.18, x + rimHalf, yy);
      ctx.stroke();
    }
    for (let i = -4; i <= 4; i++) {
      ctx.beginPath();
      ctx.moveTo(x + i * rimHalf * 0.22, rimTop);
      ctx.lineTo(x + i * bottomHalf * 0.15, basketBottom);
      ctx.stroke();
    }
    ctx.restore();
    // The rim.
    ctx.strokeStyle = "#f3c27a";
    ctx.lineWidth = Math.max(4, S * 0.045);
    ctx.beginPath();
    ctx.ellipse(x, rimTop, rimHalf, basketH * 0.28, 0, 0, Math.PI);
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,240,200,0.55)";
    ctx.lineWidth = Math.max(2, S * 0.015);
    ctx.beginPath();
    ctx.ellipse(x, rimTop - 2, rimHalf * 0.96, basketH * 0.24, 0, 0.15, Math.PI - 0.15);
    ctx.stroke();

    // Forearms reaching up to grip the basket by its sides (over the basket).
    const skin = kid.look.base === "me" ? SKINS[kid.look.skin] ?? SKINS[1] : "#f0d2b0";
    ctx.strokeStyle = skin;
    ctx.lineCap = "round";
    ctx.lineWidth = S * 0.07;
    for (const side of [-1, 1]) {
      const hx = x + side * S * 0.35;
      const hy = feet - S * 0.5;
      const gx = x + side * rimHalf * 0.93;
      const gy = rimTop + basketH * 0.55;
      ctx.beginPath();
      ctx.moveTo(hx, hy);
      ctx.quadraticCurveTo(hx + side * S * 0.06, (hy + gy) / 2, gx, gy);
      ctx.stroke();
      ctx.fillStyle = skin;
      ctx.beginPath();
      ctx.arc(gx, gy, S * 0.05, 0, TAU);
      ctx.fill();
    }

    // A shiver: little drops jump off.
    if (shiver > 0) {
      ctx.fillStyle = "rgba(140,200,255,0.9)";
      for (let i = 0; i < 4; i++) {
        const a = clock * 8 + i * 1.6;
        ctx.beginPath();
        ctx.arc(x + Math.cos(a) * S * 0.32, feet - S * 0.75 + Math.sin(a) * S * 0.12, S * 0.02, 0, TAU);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawWind(ctx: CanvasRenderingContext2D, t: number) {
    if (!wind || env.reduced) return;
    const a = Math.min(1, Math.abs(wind) / (cfg.wind * w));
    ctx.strokeStyle = `rgba(255,255,255,${0.35 * a})`;
    ctx.lineCap = "round";
    ctx.lineWidth = 3;
    const dir = Math.sign(wind);
    for (let i = 0; i < 9; i++) {
      const y = h * (0.15 + ((i * 0.13) % 0.6));
      const k = ((t * 0.9 + i * 0.29) % 1);
      const x = dir > 0 ? -100 + k * (w + 200) : w + 100 - k * (w + 200);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.bezierCurveTo(x - dir * 40, y - 8, x - dir * 80, y + 8, x - dir * 140, y);
      ctx.stroke();
      // A leaf tumbling along.
      if (i % 3 === 0) {
        ctx.save();
        ctx.translate(x, y + 14);
        ctx.rotate(t * 6 + i);
        ctx.fillStyle = `rgba(255,170,70,${0.8 * a})`;
        ctx.beginPath();
        ctx.ellipse(0, 0, 8, 4, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  function drawHand(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
    ctx.fillStyle = "rgba(255,255,255,0.92)";
    ctx.strokeStyle = "rgba(40,40,80,0.5)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(x - s * 0.1, y - s * 0.6, s * 0.2, s * 0.6, s * 0.1);
    ctx.roundRect(x - s * 0.3, y - s * 0.1, s * 0.6, s * 0.5, s * 0.2);
    ctx.fill();
    ctx.stroke();
  }

  function drawHints(ctx: CanvasRenderingContext2D, t: number) {
    if (filled >= cfg.goal) return;
    const hy = groundY + Math.min(60, (h - groundY) * 0.45);
    const hs = Math.max(56, S * 0.38);
    if (!touched && clock > 1.2) {
      const x = w / 2 + Math.sin(t * 2.2) * Math.min(w * 0.3, 220);
      ctx.globalAlpha = 0.85;
      drawHand(ctx, x, hy, hs);
      ctx.globalAlpha = 1;
      return;
    }
    if (clock - lastCatch < 6) return;
    let next: Drop | null = null;
    for (const d of drops) if (d.state === "fall" && isStar(d.kind) && (!next || d.y > next.y)) next = d;
    if (!next) return;
    const pulse = 0.5 + 0.5 * Math.sin(t * 6);
    glow(ctx, next.x, groundY - 4, S * 0.6, `rgba(255,230,120,${0.35 + pulse * 0.35})`);
    ctx.strokeStyle = `rgba(255,240,160,${0.5 + pulse * 0.5})`;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(next.x, groundY - 4, S * 0.35, S * 0.08, 0, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([6, 10]);
    ctx.strokeStyle = "rgba(255,240,160,0.5)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(next.x, next.y + next.r);
    ctx.lineTo(next.x, groundY - 10);
    ctx.stroke();
    ctx.setLineDash([]);
    const k = (t * 0.8) % 1;
    ctx.globalAlpha = 0.85 * (1 - k * 0.4);
    drawHand(ctx, charX + (next.x - charX) * k, hy, hs);
    ctx.globalAlpha = 1;
  }

  function drawSlots(ctx: CanvasRenderingContext2D, t: number) {
    const totalW = slots.cols * slotSize + (slots.cols - 1) * slotGap;
    const totalH = slots.rows * slotSize + (slots.rows - 1) * slotGap;
    ctx.fillStyle = "rgba(10,8,40,0.42)";
    ctx.beginPath();
    ctx.roundRect(slotX0 - 9, slotY0 - 9, totalW + 18, totalH + 18, 22);
    ctx.fill();
    for (let i = 0; i < cfg.goal; i++) {
      const [x, y] = slotPos(i);
      const r = slotSize * 0.46 * (1 + slotPop[i] * 0.45);
      if (i < filled) {
        glow(ctx, x, y, r * 1.8, slotKind[i] ? "rgba(255,170,255,0.45)" : "rgba(255,220,110,0.5)");
        if (slotKind[i]) {
          const g = ctx.createLinearGradient(x - r, y - r, x + r, y + r);
          for (let j = 0; j < 5; j++) g.addColorStop(j / 4, hsl((j * 72 + t * 90) % 360, 95, 65));
          ctx.fillStyle = g;
        } else {
          ctx.fillStyle = "#ffd23f";
        }
        star(ctx, x, y, r, r * 0.5, 5);
        ctx.fill();
        ctx.strokeStyle = "#fff3b0";
        ctx.lineWidth = 2;
        ctx.stroke();
      } else {
        ctx.strokeStyle = "rgba(255,255,255,0.55)";
        ctx.lineWidth = 2.5;
        ctx.setLineDash([4, 4]);
        star(ctx, x, y, r * 0.92, r * 0.46, 5);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
    // Stars on their way up.
    for (const f of flyers) {
      if (f.delay > 0) continue;
      const [tx, ty] = slotPos(f.slot);
      const k = Math.min(1, f.t);
      const e = 1 - Math.pow(1 - k, 2);
      const x = f.sx + (tx - f.sx) * e;
      const y = f.sy + (ty - f.sy) * e - Math.sin(k * Math.PI) * h * 0.12;
      paintGold(ctx, x, y, slotSize * (0.7 - 0.25 * k), t * 4, t, f.rainbow);
    }
  }

  return {
    resize(nw, nh) {
      w = nw;
      h = nh;
      groundY = h * 0.87;
      S = clamp(Math.min(h * 0.21, w * 0.3), 96, 220);
      rimHalf = cfg.basketWidth * S * 0.5;
      basketH = S * 0.36;
      rimY = groundY - S * 1.38;
      if (charX < 0) charX = w / 2;
      charX = clamp(charX, 0, w);
      twinkles = makeTwinkles(w, groundY * 0.8, 0.00012 + night * 0.00028);
      farHills = makeHills(0);
      nearHills = makeHills(1);
      fireflies = Array.from({ length: 12 }, () => ({ x: rand(0, w), y: rand(groundY - S * 0.9, groundY - 10), phase: rand(0, TAU), speed: rand(0.6, 1.4) }));
      if (!clouds.length) {
        for (let i = 0; i < cfg.clouds; i++) {
          const s = Math.max(60, S * 0.55);
          clouds.push({
            x: rand(0, w),
            // Below the star counter, above the basket.
            y: rand(Math.max(h * 0.28, 250), Math.max(h * 0.3, 262, rimY - S * 0.8)),
            s,
            vx: (i % 2 ? -1 : 1) * rand(18, 36),
            phase: rand(0, TAU),
            timer: rand(2, 4),
            raining: false,
            drip: 0,
          });
        }
      }
    },

    frame(ctx, dt, t) {
      const paused = live.current.paused;
      update(paused ? 0 : dt);

      drawBackground(ctx, t);
      for (const c of clouds) paintCloud(ctx, c, t, night);
      ctx.strokeStyle = "rgba(150,200,255,0.8)";
      ctx.lineWidth = 2;
      ctx.lineCap = "round";
      ctx.beginPath();
      for (const r of rain) {
        ctx.moveTo(r.x, r.y);
        ctx.lineTo(r.x - wind * 0.02, r.y - 12);
      }
      ctx.stroke();
      drawWind(ctx, t);
      for (const d of drops) {
        if (d.state === "fall") drawDrop(ctx, d, t, d.x, d.y, 1, 1);
        else if (d.state === "ground") drawDrop(ctx, d, t, d.x, d.y - Math.abs(Math.sin(d.t * 8)) * d.r * 0.4 * Math.max(0, 1 - d.t * 2), 1, Math.max(0, 1 - d.t / 1.3));
      }
      drawCatcher(ctx, t);
      ctx.globalCompositeOperation = "lighter";
      parts.draw(ctx);
      ctx.globalCompositeOperation = "source-over";
      drawSlots(ctx, t);
      drawHints(ctx, t);
    },

    down(p: GamePointer) {
      if (live.current.paused) return;
      touched = true;
      fingerX = p.x;
      tone(520 + (p.x / Math.max(1, w)) * 300, { type: "sine", duration: 0.12, gain: 0.07 });
    },

    move(p: GamePointer) {
      if (live.current.paused) return;
      fingerX = p.x;
    },
  };
}

export function StarCatcher(props: ArcadeGameProps) {
  const live = useRef<ArcadeGameProps>(props);
  useEffect(() => {
    live.current = props;
  });
  return (
    <div className="bns-game">
      <GameCanvas create={(env) => createCatcher(env, live)} />
    </div>
  );
}

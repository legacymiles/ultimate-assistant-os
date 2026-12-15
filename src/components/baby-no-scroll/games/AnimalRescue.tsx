"use client";

// ---------------------------------------------------------------------------
// Animal Rescue — toddlers drag each little animal home.
//
// The design, in plain words:
//
//   - The animals are ALIVE before anyone touches them: they amble about the
//     meadow, stop, blink, look around. A toddler reaches for something that
//     moves, so the first touch happens on its own.
//   - Picking one up is a moment: it squeaks its own voice (woof, mew, quack,
//     ribbit, oink, blub, tweet), swells a little and lifts off the grass with
//     a shadow left behind. It follows the finger on a soft spring, so it
//     feels held rather than glued.
//   - Homes catch from far away (the drop radius is most of a home), and the
//     home under the animal glows, so "let go here" is visible before letting
//     go.
//   - A wrong home is never a buzzer: the animal shakes its head, says a soft
//     two-note "uh-uh" and hops back to the grass. Nothing is lost.
//   - A right home is the reward: a cheer, the animal goes in (or settles into
//     its pond, nest or basket) and the window or lantern lights up warm. When
//     every light is on, the round is won.
//   - Stuck for a few seconds? A ghost hand drags the next animal to its home,
//     along a dotted path, and the home pulses. On level 1 it comes sooner,
//     because that child has never seen the game.
//
// The rules (what matches what, per level) are pure and tested in
// src/lib/baby-no-scroll/games/rescue.ts; this file only plays and paints.
// ---------------------------------------------------------------------------

import { useEffect, useRef } from "react";
import { GameCanvas, type CanvasGame, type GameEnv, type GamePointer } from "./GameCanvas";
import type { ArcadeGameProps } from "../arcade/types";
import { Particles, TAU, clamp, easeOutCubic, glow, heart, hsl, lerp, rand, spring, star } from "@/lib/baby-no-scroll/fx";
import { audio, cheer, noise, note, say, tone } from "@/lib/baby-no-scroll/audio";
import {
  STRUGGLE_AFTER,
  belongs,
  inReserved,
  layoutHomes,
  meadowBand,
  planRescue,
  rescueStars,
  type AnimalKind,
  type AnimalPlan,
  type HomeBox,
  type HomeKind,
  type HomePlan,
  type Mark,
} from "@/lib/baby-no-scroll/games/rescue";

// --- sound ---------------------------------------------------------------------

/** One pitch glide — the building block of every animal's voice. */
function glide(f0: number, f1: number, dur: number, type: OscillatorType, gain: number, delay = 0): void {
  const a = audio();
  if (!a) return;
  const t = a.ctx.currentTime + delay;
  const o = a.ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = a.ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(gain, t + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.out);
  const send = a.ctx.createGain();
  send.gain.value = 0.18;
  g.connect(send).connect(a.room);
  o.start(t);
  o.stop(t + dur + 0.05);
}

/** Each animal's own little voice. `p` shifts the pitch (lower = sad). */
function voice(kind: AnimalKind, p = 1): void {
  switch (kind) {
    case "puppy":
      glide(520 * p, 260 * p, 0.12, "triangle", 0.3);
      glide(560 * p, 280 * p, 0.14, "triangle", 0.28, 0.16);
      break;
    case "kitten":
      glide(620 * p, 980 * p, 0.16, "sine", 0.26);
      glide(980 * p, 640 * p, 0.22, "sine", 0.22, 0.15);
      break;
    case "duck":
      glide(460 * p, 380 * p, 0.12, "sawtooth", 0.09);
      glide(470 * p, 370 * p, 0.12, "sawtooth", 0.09, 0.16);
      break;
    case "frog":
      glide(240 * p, 170 * p, 0.09, "square", 0.1);
      glide(280 * p, 180 * p, 0.12, "square", 0.1, 0.11);
      break;
    case "bunny":
      glide(1300 * p, 1700 * p, 0.08, "sine", 0.2);
      glide(1500 * p, 1900 * p, 0.08, "sine", 0.18, 0.1);
      break;
    case "piglet":
      glide(300 * p, 190 * p, 0.18, "sawtooth", 0.1);
      noise(0.12, 700, 0.15);
      break;
    case "fish":
      glide(300 * p, 900 * p, 0.1, "sine", 0.24);
      glide(400 * p, 1100 * p, 0.1, "sine", 0.2, 0.12);
      break;
    case "bird":
      for (let i = 0; i < 3; i++) glide(1900 * p, 2700 * p, 0.07, "sine", 0.16, i * 0.09);
      break;
  }
}

/** A wrong home: soft, two notes down, never a buzzer. */
function uhUh(kind: AnimalKind): void {
  tone(440, { type: "sine", duration: 0.22, gain: 0.22 });
  tone(349, { type: "sine", duration: 0.3, gain: 0.22, delay: 0.2 });
  window.setTimeout(() => voice(kind, 0.75), 380);
}

function knock(): void {
  noise(0.05, 650, 0.5);
  window.setTimeout(() => noise(0.05, 650, 0.45), 120);
}

function lightOn(): void {
  note(10, { type: "sine", duration: 0.9, gain: 0.2, reverb: 0.5 });
  note(12, { type: "sine", duration: 1.1, gain: 0.16, reverb: 0.5, delay: 0.1 });
}

// --- the world -------------------------------------------------------------------

type AnimalState = "wander" | "drag" | "return" | "enter" | "home";

interface Animal {
  plan: AnimalPlan;
  x: number;
  y: number;
  vx: number;
  vy: number;
  tx: number;
  ty: number;
  state: AnimalState;
  facing: number;
  walk: number;
  pause: number;
  lift: number;
  squash: number;
  shake: number;
  cheer: number;
  blinkAt: number;
  pointer: number | null;
  offX: number;
  offY: number;
  /** Arc for hopping back, or walking in. */
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  p: number;
  spoken: boolean;
  misses: number;
  phase: number;
}

interface Home {
  plan: HomePlan;
  box: HomeBox;
  light: number;
  lit: boolean;
  bump: number;
  hover: number;
  /** Animal index living here, once rescued. */
  resident: number;
}

interface Cloud {
  x: number;
  y: number;
  s: number;
  speed: number;
}

interface Flower {
  x: number;
  y: number;
  r: number;
  hue: number;
  phase: number;
}

interface Butterfly {
  x: number;
  y: number;
  phase: number;
  hue: number;
  speed: number;
}

interface Live {
  current: ArcadeGameProps;
}

/** Homes an animal can be seen in after it settles (the rest it goes inside). */
const VISIBLE_HOME: ReadonlySet<HomeKind> = new Set<HomeKind>(["basket", "pond", "water", "lilypad", "mud", "nest"]);

/** Where an animal goes in, relative to the home's ground centre, in home sizes. */
function doorOffset(kind: HomeKind): [number, number] {
  switch (kind) {
    case "nest":
      return [0.2, -0.56];
    case "basket":
      return [0, -0.26];
    case "pond":
    case "water":
    case "mud":
      return [-0.06, -0.16];
    case "lilypad":
      return [-0.02, -0.2];
    case "burrow":
      return [0, -0.14];
    default:
      return [0, -0.16];
  }
}

/** Where the light that turns on sits. */
function lightOffsets(kind: HomeKind, shapeMode: boolean): [number, number][] {
  switch (kind) {
    case "house":
      return shapeMode ? [[-0.27, -0.38], [0.27, -0.38]] : [[-0.25, -0.36], [0.25, -0.36]];
    case "doghouse":
      return [[0, -0.64]];
    case "burrow":
      return [[0.26, -0.36]];
    case "water":
      return [[0.2, -0.3]];
    case "lilypad":
      return [[0.3, -0.22]];
    case "nest":
      return [[-0.3, -0.42]];
    default:
      return [[0.42, -0.66]];
  }
}

function createRescue(env: GameEnv, live: Live): CanvasGame {
  const level = live.current.level;
  const round = planRescue(level);
  const spec = round.spec;
  const shapeMode = spec.mode === "shape";
  const motion = env.reduced ? 0.4 : 1;
  const hintDelay = spec.level === 1 ? 3.5 : 6;

  let w = 0;
  let h = 0;
  let s = 50;
  let meadow = { x0: 0, x1: 0, y0: 0, y1: 0 };
  let horizon = 0;
  const homes: Home[] = round.homes.map((plan) => ({ plan, box: { x: 0, y: 0, size: 100 }, light: 0, lit: false, bump: 0, hover: 0, resident: -1 }));
  const animals: Animal[] = round.animals.map((plan, i) => ({
    plan,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    tx: 0,
    ty: 0,
    state: "wander",
    facing: i % 2 ? -1 : 1,
    walk: rand(0, TAU),
    pause: rand(0.3, 1.5),
    lift: 0,
    squash: 0,
    shake: 0,
    cheer: 0,
    blinkAt: rand(1, 4),
    pointer: null,
    offX: 0,
    offY: 0,
    fromX: 0,
    fromY: 0,
    toX: 0,
    toY: 0,
    p: 0,
    spoken: false,
    misses: 0,
    phase: rand(0, TAU),
  }));
  const parts = new Particles(env.reduced ? 120 : 260);
  let clouds: Cloud[] = [];
  let flowers: Flower[] = [];
  let butterflies: Butterfly[] = [];
  let bg: HTMLCanvasElement | null = null;
  let cloudSprite: HTMLCanvasElement | null = null;
  let placed = false;

  let play = 0; // seconds of unpaused play
  let lastProgress = 0;
  let mistakes = 0;
  let struggled = false;
  let winAt = -1;
  let won = false;

  // --- geometry ------------------------------------------------------------------

  const dropCentre = (hm: Home) => ({ x: hm.box.x, y: hm.box.y - hm.box.size * 0.45 });
  const door = (hm: Home) => {
    const [dx, dy] = doorOffset(hm.plan.kind);
    return { x: hm.box.x + dx * hm.box.size, y: hm.box.y + dy * hm.box.size };
  };

  function meadowSpot(near?: { x: number; y: number }): { x: number; y: number } {
    for (let i = 0; i < 16; i++) {
      const x = near ? clamp(near.x + rand(-s * 3, s * 3), meadow.x0, meadow.x1) : rand(meadow.x0, meadow.x1);
      const y = rand(meadow.y0, meadow.y1);
      if (!inReserved(x, y, s * 0.9, w, h)) return { x, y };
    }
    return { x: w / 2, y: (meadow.y0 + meadow.y1) / 2 };
  }

  function layout() {
    s = clamp(Math.min(w, h) * 0.08, 46, 68);
    const boxes = layoutHomes(homes.length, w, h, spec.homeScale, spec.close);
    homes.forEach((hm, i) => (hm.box = boxes[i]));
    meadow = meadowBand(w, h, boxes, s);
    const top = boxes.reduce((m, b) => Math.min(m, b.y), h);
    horizon = top - boxes[0].size * 0.32;
  }

  function placeAnimals() {
    const n = animals.length;
    animals.forEach((a, i) => {
      let x = lerp(meadow.x0, meadow.x1, (i + 0.5) / n) + rand(-s * 0.3, s * 0.3);
      let y = lerp(meadow.y0, meadow.y1, rand(0.25, 0.75));
      if (inReserved(x, y, s * 0.9, w, h)) {
        const spot = meadowSpot({ x, y });
        x = spot.x;
        y = spot.y;
      }
      a.x = a.tx = x;
      a.y = a.ty = y;
    });
  }

  // --- painting the meadow once per size --------------------------------------------

  function hillPath(g: CanvasRenderingContext2D, base: number, amp: number, freq: number, phase: number) {
    g.beginPath();
    g.moveTo(0, h);
    for (let x = 0; x <= w + 20; x += 20) {
      const y = base - amp * (0.55 + 0.45 * Math.sin(x * freq + phase)) - amp * 0.25 * Math.sin(x * freq * 2.3 + phase * 2);
      g.lineTo(x, y);
    }
    g.lineTo(w, h);
    g.closePath();
  }

  function paintBackground() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const c = bg ?? document.createElement("canvas");
    c.width = Math.max(1, Math.round(w * dpr));
    c.height = Math.max(1, Math.round(h * dpr));
    const g = c.getContext("2d");
    if (!g) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);

    const sky = g.createLinearGradient(0, 0, 0, horizon + 40);
    sky.addColorStop(0, "#4fb6ff");
    sky.addColorStop(0.55, "#9fdcff");
    sky.addColorStop(1, "#ffe7b8");
    g.fillStyle = sky;
    g.fillRect(0, 0, w, h);

    // Far hills: hazy blue-green, then nearer greens, so the meadow has depth.
    hillPath(g, horizon + 6, h * 0.09, 0.006, 1.2);
    g.fillStyle = "#9ed6b4";
    g.fill();
    hillPath(g, horizon + 22, h * 0.07, 0.009, 3.1);
    g.fillStyle = "#7cc98a";
    g.fill();

    const ground = g.createLinearGradient(0, horizon + 10, 0, h);
    ground.addColorStop(0, "#8fdc62");
    ground.addColorStop(0.5, "#62c04c");
    ground.addColorStop(1, "#3e9a3e");
    hillPath(g, horizon + 34, h * 0.03, 0.004, 0.4);
    g.fillStyle = ground;
    g.fill();

    // Soft mown stripes and grass tufts, painted once.
    g.globalAlpha = 0.08;
    g.fillStyle = "#ffffff";
    for (let i = 0; i < 6; i++) {
      g.beginPath();
      g.ellipse(w * (i / 5), h * 0.92, w * 0.22, h * 0.25, 0, 0, TAU);
      g.fill();
    }
    g.globalAlpha = 1;
    g.strokeStyle = "rgba(40,110,40,0.55)";
    g.lineWidth = 2;
    g.lineCap = "round";
    const tufts = Math.round((w * (h - horizon)) / 2600);
    for (let i = 0; i < tufts; i++) {
      const x = Math.random() * w;
      const y = horizon + 40 + Math.random() * (h - horizon - 40);
      const k = 0.5 + (y - horizon) / (h - horizon);
      g.beginPath();
      g.moveTo(x - 4 * k, y);
      g.lineTo(x - 6 * k, y - 8 * k);
      g.moveTo(x, y);
      g.lineTo(x, y - 11 * k);
      g.moveTo(x + 4 * k, y);
      g.lineTo(x + 7 * k, y - 8 * k);
      g.stroke();
    }
    bg = c;
  }

  function makeCloudSprite(): HTMLCanvasElement {
    const c = document.createElement("canvas");
    c.width = 240;
    c.height = 110;
    const g = c.getContext("2d");
    if (g) {
      const puffs: [number, number, number][] = [[60, 72, 34], [100, 52, 44], [148, 58, 38], [186, 76, 28], [122, 80, 36]];
      for (const [x, y, r] of puffs) {
        const grd = g.createRadialGradient(x, y - r * 0.3, r * 0.1, x, y, r);
        grd.addColorStop(0, "rgba(255,255,255,1)");
        grd.addColorStop(0.75, "rgba(255,255,255,0.85)");
        grd.addColorStop(1, "rgba(255,255,255,0)");
        g.fillStyle = grd;
        g.beginPath();
        g.arc(x, y, r, 0, TAU);
        g.fill();
      }
    }
    return c;
  }

  // --- drawing helpers ----------------------------------------------------------------

  function rr(ctx: CanvasRenderingContext2D, x: number, y: number, ww: number, hh: number, r: number) {
    const k = Math.min(r, ww / 2, hh / 2);
    ctx.beginPath();
    ctx.moveTo(x + k, y);
    ctx.arcTo(x + ww, y, x + ww, y + hh, k);
    ctx.arcTo(x + ww, y + hh, x, y + hh, k);
    ctx.arcTo(x, y + hh, x, y, k);
    ctx.arcTo(x, y, x + ww, y, k);
    ctx.closePath();
  }

  function markPath(ctx: CanvasRenderingContext2D, mark: Mark, x: number, y: number, r: number) {
    switch (mark) {
      case "circle":
        ctx.beginPath();
        ctx.arc(x, y, r * 0.85, 0, TAU);
        break;
      case "square":
        rr(ctx, x - r * 0.78, y - r * 0.78, r * 1.56, r * 1.56, r * 0.18);
        break;
      case "triangle":
        ctx.beginPath();
        ctx.moveTo(x, y - r);
        ctx.lineTo(x + r * 0.95, y + r * 0.7);
        ctx.lineTo(x - r * 0.95, y + r * 0.7);
        ctx.closePath();
        break;
      case "star":
        star(ctx, x, y + r * 0.08, r * 1.05, r * 0.45, 5);
        break;
      case "heart":
        heart(ctx, x, y + r * 0.1, r * 1.9);
        break;
      case "diamond":
        ctx.beginPath();
        ctx.moveTo(x, y - r);
        ctx.lineTo(x + r * 0.72, y);
        ctx.lineTo(x, y + r);
        ctx.lineTo(x - r * 0.72, y);
        ctx.closePath();
        break;
    }
  }

  function blob(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, light: string, mid: string, dark: string) {
    const g = ctx.createRadialGradient(x - rx * 0.35, y - ry * 0.4, Math.min(rx, ry) * 0.1, x, y, Math.max(rx, ry) * 1.1);
    g.addColorStop(0, light);
    g.addColorStop(0.55, mid);
    g.addColorStop(1, dark);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
    ctx.fill();
  }

  function shine(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, a = 0.55) {
    ctx.fillStyle = `rgba(255,255,255,${a})`;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, -0.6, 0, TAU);
    ctx.fill();
  }

  function eye(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, mode: "open" | "closed" | "squint") {
    if (mode === "open") {
      ctx.fillStyle = "#2a1b38";
      ctx.beginPath();
      ctx.ellipse(x, y, r, r * 1.12, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(x - r * 0.32, y - r * 0.38, r * 0.36, 0, TAU);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x + r * 0.35, y + r * 0.35, r * 0.16, 0, TAU);
      ctx.fill();
    } else {
      ctx.strokeStyle = "#2a1b38";
      ctx.lineWidth = Math.max(2, r * 0.42);
      ctx.lineCap = "round";
      ctx.beginPath();
      if (mode === "closed") {
        ctx.arc(x, y + r * 0.3, r * 0.85, Math.PI * 1.15, Math.PI * 1.85);
      } else {
        ctx.moveTo(x - r * 0.8, y - r * 0.5);
        ctx.lineTo(x + r * 0.4, y);
        ctx.lineTo(x - r * 0.8, y + r * 0.5);
      }
      ctx.stroke();
    }
  }

  function cheeks(ctx: CanvasRenderingContext2D, x: number, y: number, gap: number, r: number) {
    ctx.fillStyle = "rgba(255,105,140,0.45)";
    ctx.beginPath();
    ctx.ellipse(x - gap, y, r, r * 0.62, 0, 0, TAU);
    ctx.ellipse(x + gap, y, r, r * 0.62, 0, 0, TAU);
    ctx.fill();
  }

  function mouth(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, open: boolean) {
    if (open) {
      ctx.fillStyle = "#5a1830";
      ctx.beginPath();
      ctx.ellipse(x, y, r * 0.75, r * 0.6, 0, 0, Math.PI);
      ctx.fill();
      ctx.fillStyle = "#ff7d9a";
      ctx.beginPath();
      ctx.ellipse(x, y + r * 0.35, r * 0.4, r * 0.22, 0, 0, TAU);
      ctx.fill();
    } else {
      ctx.strokeStyle = "#3a2030";
      ctx.lineWidth = Math.max(1.8, r * 0.22);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(x - r * 0.35, y - r * 0.1, r * 0.35, 0.2, Math.PI - 0.4);
      ctx.arc(x + r * 0.35, y - r * 0.1, r * 0.35, 0.4, Math.PI - 0.2);
      ctx.stroke();
    }
  }

  interface Coat {
    light: string;
    mid: string;
    dark: string;
    belly: string;
  }

  function coat(kind: AnimalKind, hue: number): Coat {
    if (spec.mode === "colour") {
      return { light: hsl(hue, 95, 76), mid: hsl(hue, 88, 58), dark: hsl(hue, 80, 38), belly: hsl(hue, 90, 86) };
    }
    switch (kind) {
      case "puppy":
        return { light: hsl(36, 70, 80), mid: hsl(32, 55, 62), dark: hsl(25, 45, 40), belly: hsl(40, 70, 88) };
      case "kitten":
        return { light: hsl(32, 100, 78), mid: hsl(26, 90, 60), dark: hsl(18, 80, 42), belly: hsl(38, 95, 88) };
      case "duck":
        return { light: hsl(55, 100, 82), mid: hsl(50, 100, 60), dark: hsl(42, 95, 45), belly: hsl(56, 100, 86) };
      case "frog":
        return { light: hsl(95, 70, 70), mid: hsl(105, 62, 48), dark: hsl(115, 60, 30), belly: hsl(80, 70, 80) };
      case "bunny":
        return { light: "#ffffff", mid: hsl(30, 25, 92), dark: hsl(25, 15, 70), belly: "#ffffff" };
      case "piglet":
        return { light: hsl(350, 100, 90), mid: hsl(345, 85, 78), dark: hsl(345, 60, 58), belly: hsl(350, 100, 92) };
      case "fish":
        return { light: hsl(40, 100, 78), mid: hsl(22, 100, 57), dark: hsl(12, 90, 40), belly: hsl(42, 100, 84) };
      case "bird":
        return { light: hsl(195, 95, 82), mid: hsl(205, 85, 58), dark: hsl(218, 75, 38), belly: hsl(48, 100, 84) };
    }
  }

  interface Pose {
    facing: number;
    walk: number;
    lift: number;
    t: number;
    eyes: "open" | "closed" | "squint";
    open: boolean;
    bubble: boolean;
  }

  /** One animal at the origin, body centre, unit `r`. */
  function drawAnimal(ctx: CanvasRenderingContext2D, plan: AnimalPlan, r: number, pose: Pose) {
    const c = coat(plan.kind, plan.hue);
    const f = pose.facing;
    const legs = (spread: number, y: number, rr0: number) => {
      for (let i = 0; i < 4; i++) {
        const side = i < 2 ? -1 : 1;
        const x = side * (i % 2 ? spread : spread * 0.45) * r;
        const up = Math.max(0, Math.sin(pose.walk + i * Math.PI * 0.5 + (i % 2) * Math.PI)) * r * 0.12;
        const dangle = pose.lift * r * 0.1;
        blob(ctx, x, y * r - up + dangle, rr0 * r, rr0 * r * 0.75, c.light, c.mid, c.dark);
      }
    };

    switch (plan.kind) {
      case "puppy":
      case "kitten":
      case "bunny":
      case "piglet": {
        // Tail first, behind the body.
        const wag = Math.sin(pose.t * (pose.open ? 18 : 6)) * 0.5;
        ctx.save();
        ctx.translate(-f * r * 0.5, r * 0.2);
        ctx.rotate(-f * (0.6 + wag * 0.6));
        if (plan.kind === "bunny") {
          blob(ctx, 0, 0, r * 0.2, r * 0.2, "#fff", "#fff", c.dark);
        } else if (plan.kind === "piglet") {
          ctx.strokeStyle = c.dark;
          ctx.lineWidth = r * 0.08;
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.arc(-r * 0.1, 0, r * 0.11, 0, TAU * 0.85);
          ctx.stroke();
        } else {
          ctx.strokeStyle = c.mid;
          ctx.lineWidth = r * (plan.kind === "kitten" ? 0.15 : 0.17);
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.quadraticCurveTo(-r * 0.15, -r * 0.35, plan.kind === "kitten" ? r * 0.12 : -r * 0.05, -r * 0.55);
          ctx.stroke();
        }
        ctx.restore();

        legs(0.42, 0.68, 0.15);
        blob(ctx, 0, r * 0.3, r * 0.58, r * 0.44, c.light, c.mid, c.dark);
        blob(ctx, 0, r * 0.4, r * 0.3, r * 0.24, c.belly, c.belly, c.light);

        const hx = f * r * 0.06;
        const hy = -r * 0.3;
        // Ears behind the head.
        if (plan.kind === "bunny") {
          const sway = Math.sin(pose.t * 2 + 1) * 0.08;
          for (const side of [-1, 1]) {
            ctx.save();
            ctx.translate(hx + side * r * 0.22, hy - r * 0.42);
            ctx.rotate(side * (0.18 + sway));
            blob(ctx, 0, -r * 0.32, r * 0.15, r * 0.42, c.light, c.mid, c.dark);
            ctx.fillStyle = "rgba(255,140,170,0.8)";
            ctx.beginPath();
            ctx.ellipse(0, -r * 0.3, r * 0.07, r * 0.3, 0, 0, TAU);
            ctx.fill();
            ctx.restore();
          }
        } else if (plan.kind === "kitten" || plan.kind === "piglet") {
          for (const side of [-1, 1]) {
            ctx.fillStyle = c.mid;
            ctx.beginPath();
            ctx.moveTo(hx + side * r * 0.5, hy - r * 0.1);
            ctx.lineTo(hx + side * r * 0.44, hy - r * 0.68);
            ctx.lineTo(hx + side * r * 0.08, hy - r * 0.45);
            ctx.closePath();
            ctx.fill();
            ctx.fillStyle = "rgba(255,150,175,0.85)";
            ctx.beginPath();
            ctx.moveTo(hx + side * r * 0.42, hy - r * 0.2);
            ctx.lineTo(hx + side * r * 0.4, hy - r * 0.55);
            ctx.lineTo(hx + side * r * 0.17, hy - r * 0.42);
            ctx.closePath();
            ctx.fill();
          }
        }
        blob(ctx, hx, hy, r * 0.56, r * 0.52, c.light, c.mid, c.dark);
        shine(ctx, hx - r * 0.22, hy - r * 0.28, r * 0.14, r * 0.08);
        if (plan.kind === "puppy") {
          // Floppy ears hang over the sides of the head.
          const flop = Math.sin(pose.walk) * 0.08 + pose.lift * 0.25;
          for (const side of [-1, 1]) {
            ctx.save();
            ctx.translate(hx + side * r * 0.45, hy - r * 0.25);
            ctx.rotate(side * (0.35 + flop));
            blob(ctx, 0, r * 0.22, r * 0.16, r * 0.3, c.dark, c.dark, hsl(25, 40, 28));
            ctx.restore();
          }
        }
        const ey = hy - r * 0.06;
        eye(ctx, hx - r * 0.2, ey, r * 0.085, pose.eyes);
        eye(ctx, hx + r * 0.2, ey, r * 0.085, pose.eyes);
        cheeks(ctx, hx, ey + r * 0.16, r * 0.33, r * 0.09);
        if (plan.kind === "piglet") {
          blob(ctx, hx, hy + r * 0.16, r * 0.2, r * 0.14, c.light, hsl(348, 80, 72), c.dark);
          ctx.fillStyle = hsl(345, 55, 45);
          ctx.beginPath();
          ctx.ellipse(hx - r * 0.07, hy + r * 0.16, r * 0.035, r * 0.055, 0, 0, TAU);
          ctx.ellipse(hx + r * 0.07, hy + r * 0.16, r * 0.035, r * 0.055, 0, 0, TAU);
          ctx.fill();
          mouth(ctx, hx, hy + r * 0.34, r * 0.13, pose.open);
        } else {
          if (plan.kind === "puppy") blob(ctx, hx, hy + r * 0.2, r * 0.22, r * 0.16, c.belly, c.belly, c.light);
          ctx.fillStyle = plan.kind === "puppy" ? "#2a1b20" : "#ff7d9a";
          ctx.beginPath();
          ctx.ellipse(hx, hy + r * 0.12, r * (plan.kind === "puppy" ? 0.08 : 0.05), r * 0.045, 0, 0, TAU);
          ctx.fill();
          mouth(ctx, hx, hy + r * 0.22, r * 0.12, pose.open);
          if (plan.kind === "kitten") {
            ctx.strokeStyle = "rgba(60,40,40,0.55)";
            ctx.lineWidth = 1.5;
            for (const side of [-1, 1]) {
              for (const k of [-0.05, 0.05]) {
                ctx.beginPath();
                ctx.moveTo(hx + side * r * 0.18, hy + r * (0.16 + k));
                ctx.lineTo(hx + side * r * 0.5, hy + r * (0.12 + k * 2.4));
                ctx.stroke();
              }
            }
          }
          if (plan.kind === "bunny" && !pose.open) {
            ctx.fillStyle = "#fff";
            ctx.strokeStyle = "rgba(80,60,60,0.4)";
            ctx.lineWidth = 1;
            rr(ctx, hx - r * 0.06, hy + r * 0.25, r * 0.12, r * 0.1, r * 0.02);
            ctx.fill();
            ctx.stroke();
          }
        }
        break;
      }
      case "duck": {
        legs(0.3, 0.66, 0.12);
        // Tail tip.
        ctx.fillStyle = c.mid;
        ctx.beginPath();
        ctx.moveTo(-f * r * 0.45, r * 0.05);
        ctx.lineTo(-f * r * 0.78, -r * 0.1);
        ctx.lineTo(-f * r * 0.55, r * 0.35);
        ctx.closePath();
        ctx.fill();
        blob(ctx, 0, r * 0.26, r * 0.62, r * 0.42, c.light, c.mid, c.dark);
        ctx.save();
        ctx.translate(-f * r * 0.08, r * 0.2);
        ctx.rotate(-f * (0.2 + Math.sin(pose.t * (pose.open ? 22 : 3)) * (pose.open ? 0.4 : 0.06)));
        blob(ctx, -f * r * 0.12, 0, r * 0.3, r * 0.18, c.light, c.mid, c.dark);
        ctx.restore();
        const hx = f * r * 0.2;
        const hy = -r * 0.3;
        blob(ctx, hx, hy, r * 0.42, r * 0.4, c.light, c.mid, c.dark);
        shine(ctx, hx - r * 0.16, hy - r * 0.2, r * 0.11, r * 0.06);
        // Beak.
        blob(ctx, hx + f * r * 0.3, hy + r * 0.1, r * 0.22, r * 0.1, hsl(32, 100, 70), hsl(28, 100, 55), hsl(20, 90, 40));
        if (pose.open) {
          ctx.fillStyle = "#5a1830";
          ctx.beginPath();
          ctx.ellipse(hx + f * r * 0.34, hy + r * 0.14, r * 0.12, r * 0.04, 0, 0, TAU);
          ctx.fill();
        }
        eye(ctx, hx - r * 0.08, hy - r * 0.08, r * 0.075, pose.eyes);
        eye(ctx, hx + f * r * 0.14, hy - r * 0.08, r * 0.075, pose.eyes);
        cheeks(ctx, hx + f * r * 0.03, hy + r * 0.06, r * 0.22, r * 0.07);
        break;
      }
      case "frog": {
        // Folded back legs at the sides, then the body and the wide head.
        for (const side of [-1, 1]) blob(ctx, side * r * 0.52, r * 0.52, r * 0.24, r * 0.16, c.light, c.mid, c.dark);
        legs(0.3, 0.7, 0.12);
        blob(ctx, 0, r * 0.32, r * 0.56, r * 0.4, c.light, c.mid, c.dark);
        blob(ctx, 0, r * 0.4, r * 0.32, r * 0.24, c.belly, c.belly, c.light);
        const hy = -r * 0.16;
        for (const side of [-1, 1]) blob(ctx, side * r * 0.3, hy - r * 0.34, r * 0.21, r * 0.2, c.light, c.mid, c.dark);
        blob(ctx, 0, hy, r * 0.64, r * 0.4, c.light, c.mid, c.dark);
        shine(ctx, -r * 0.3, hy - r * 0.18, r * 0.14, r * 0.06);
        for (const side of [-1, 1]) {
          ctx.fillStyle = "#fff";
          ctx.beginPath();
          ctx.arc(side * r * 0.3, hy - r * 0.36, r * 0.14, 0, TAU);
          ctx.fill();
          eye(ctx, side * r * 0.3 + f * r * 0.02, hy - r * 0.35, r * 0.085, pose.eyes);
        }
        cheeks(ctx, 0, hy + r * 0.05, r * 0.42, r * 0.09);
        if (pose.open) mouth(ctx, 0, hy + r * 0.12, r * 0.2, true);
        else {
          ctx.strokeStyle = c.dark;
          ctx.lineWidth = Math.max(2, r * 0.05);
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.arc(0, hy - r * 0.08, r * 0.3, 0.45, Math.PI - 0.45);
          ctx.stroke();
        }
        break;
      }
      case "fish": {
        if (pose.bubble) {
          const g = ctx.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.1, 0, 0, r * 0.95);
          g.addColorStop(0, "rgba(220,245,255,0.55)");
          g.addColorStop(0.7, "rgba(110,190,255,0.35)");
          g.addColorStop(1, "rgba(60,140,230,0.55)");
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(0, 0, r * 0.92, 0, TAU);
          ctx.fill();
          ctx.strokeStyle = "rgba(255,255,255,0.7)";
          ctx.lineWidth = Math.max(2, r * 0.04);
          ctx.stroke();
          // Water line inside the bubble, sloshing.
          ctx.fillStyle = "rgba(70,160,255,0.35)";
          ctx.beginPath();
          ctx.moveTo(-r * 0.9, r * 0.1);
          ctx.quadraticCurveTo(0, r * 0.1 + Math.sin(pose.t * 3) * r * 0.08, r * 0.9, r * 0.1);
          ctx.arc(0, 0, r * 0.92, 0.11, Math.PI - 0.11);
          ctx.closePath();
          ctx.fill();
        }
        const sw = Math.sin(pose.t * 5) * 0.25;
        ctx.save();
        ctx.scale(f, 1);
        // Tail.
        ctx.save();
        ctx.translate(-r * 0.42, 0);
        ctx.rotate(sw);
        ctx.fillStyle = c.dark;
        ctx.beginPath();
        ctx.moveTo(r * 0.05, 0);
        ctx.quadraticCurveTo(-r * 0.25, -r * 0.4, -r * 0.3, -r * 0.3);
        ctx.quadraticCurveTo(-r * 0.18, 0, -r * 0.3, r * 0.3);
        ctx.quadraticCurveTo(-r * 0.25, r * 0.4, r * 0.05, 0);
        ctx.fill();
        ctx.restore();
        ctx.fillStyle = c.dark;
        ctx.beginPath();
        ctx.moveTo(-r * 0.2, -r * 0.28);
        ctx.quadraticCurveTo(0, -r * 0.6, r * 0.18, -r * 0.3);
        ctx.fill();
        blob(ctx, 0, 0, r * 0.5, r * 0.36, c.light, c.mid, c.dark);
        ctx.fillStyle = "rgba(255,255,255,0.5)";
        for (const x of [-0.12, 0.05]) {
          ctx.beginPath();
          ctx.arc(x * r, 0, r * 0.22, -0.9, 0.9);
          ctx.lineWidth = 2;
          ctx.strokeStyle = "rgba(255,255,255,0.35)";
          ctx.stroke();
        }
        shine(ctx, -r * 0.05, -r * 0.18, r * 0.16, r * 0.06);
        ctx.fillStyle = "#fff";
        ctx.beginPath();
        ctx.arc(r * 0.24, -r * 0.06, r * 0.12, 0, TAU);
        ctx.fill();
        eye(ctx, r * 0.26, -r * 0.05, r * 0.075, pose.eyes);
        ctx.fillStyle = "rgba(255,105,140,0.5)";
        ctx.beginPath();
        ctx.ellipse(r * 0.22, r * 0.12, r * 0.07, r * 0.04, 0, 0, TAU);
        ctx.fill();
        if (pose.open) {
          ctx.fillStyle = "#5a1830";
          ctx.beginPath();
          ctx.arc(r * 0.44, r * 0.06, r * 0.06, 0, TAU);
          ctx.fill();
        }
        ctx.restore();
        if (pose.bubble) shine(ctx, -r * 0.42, -r * 0.48, r * 0.2, r * 0.09, 0.8);
        break;
      }
      case "bird": {
        // Little feet.
        ctx.strokeStyle = hsl(28, 95, 50);
        ctx.lineWidth = Math.max(2, r * 0.06);
        ctx.lineCap = "round";
        for (const side of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(side * r * 0.16, r * 0.5);
          ctx.lineTo(side * r * 0.18, r * 0.7 + pose.lift * r * 0.08);
          ctx.stroke();
        }
        const flap = Math.sin(pose.t * (pose.lift > 0.3 || pose.open ? 26 : 4)) * (pose.lift > 0.3 || pose.open ? 0.7 : 0.12);
        for (const side of [-1, 1]) {
          ctx.save();
          ctx.translate(side * r * 0.5, r * 0.05);
          ctx.rotate(side * (0.4 + flap));
          blob(ctx, side * r * 0.12, 0, r * 0.26, r * 0.16, c.light, c.mid, c.dark);
          ctx.restore();
        }
        blob(ctx, 0, 0, r * 0.62, r * 0.58, c.light, c.mid, c.dark);
        blob(ctx, 0, r * 0.2, r * 0.36, r * 0.3, c.belly, c.belly, hsl(40, 90, 72));
        shine(ctx, -r * 0.26, -r * 0.3, r * 0.16, r * 0.08);
        // Tuft.
        ctx.fillStyle = c.mid;
        for (const k of [-1, 0, 1]) {
          ctx.beginPath();
          ctx.ellipse(k * r * 0.08, -r * 0.62, r * 0.05, r * 0.14, k * 0.4, 0, TAU);
          ctx.fill();
        }
        const ey = -r * 0.14;
        eye(ctx, -r * 0.2 + f * r * 0.04, ey, r * 0.08, pose.eyes);
        eye(ctx, r * 0.2 + f * r * 0.04, ey, r * 0.08, pose.eyes);
        cheeks(ctx, f * r * 0.04, ey + r * 0.15, r * 0.3, r * 0.08);
        ctx.fillStyle = hsl(36, 100, 55);
        ctx.beginPath();
        ctx.moveTo(f * r * 0.04 - r * 0.09, ey + r * 0.08);
        ctx.lineTo(f * r * 0.04 + r * 0.09, ey + r * 0.08);
        ctx.lineTo(f * r * 0.04, ey + r * (pose.open ? 0.3 : 0.22));
        ctx.closePath();
        ctx.fill();
        break;
      }
    }

    // Collar and tag at shape levels: the thing that matches the door.
    if (plan.mark) {
      const tagY = plan.kind === "fish" ? r * 0.98 : plan.kind === "bird" ? r * 0.3 : plan.kind === "frog" ? r * 0.18 : r * 0.12;
      const tagX = plan.kind === "duck" ? f * r * 0.16 : plan.kind === "puppy" || plan.kind === "kitten" || plan.kind === "bunny" || plan.kind === "piglet" ? f * r * 0.06 : 0;
      if (plan.kind !== "fish" && plan.kind !== "bird") {
        ctx.strokeStyle = hsl(354, 85, 52);
        ctx.lineWidth = r * 0.1;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.ellipse(tagX, tagY - r * 0.16, r * 0.3, r * 0.08, 0, 0.15, Math.PI - 0.15);
        ctx.stroke();
      }
      const tr = r * 0.34;
      const g = ctx.createRadialGradient(tagX - tr * 0.4, tagY - tr * 0.4, tr * 0.1, tagX, tagY, tr);
      g.addColorStop(0, "#fff8d0");
      g.addColorStop(0.6, "#ffd24a");
      g.addColorStop(1, "#c98a10");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(tagX, tagY, tr, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = "rgba(120,70,0,0.5)";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = "#3b2366";
      markPath(ctx, plan.mark, tagX, tagY, tr * 0.68);
      ctx.fill();
    }
  }

  function lantern(ctx: CanvasRenderingContext2D, x: number, gy: number, top: number, S: number, light: number, t: number) {
    ctx.strokeStyle = "#6b4a2b";
    ctx.lineWidth = Math.max(3, S * 0.03);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x, gy);
    ctx.lineTo(x, top);
    ctx.stroke();
    const lr = S * 0.065;
    if (light > 0.01) glow(ctx, x, top + lr * 1.4, S * 0.32 * (0.9 + 0.1 * Math.sin(t * 5)), "rgba(255,210,110,0.9)", light);
    ctx.fillStyle = "#3d2a40";
    rr(ctx, x - lr, top + lr * 0.3, lr * 2, lr * 2.2, lr * 0.4);
    ctx.fill();
    ctx.fillStyle = light > 0.01 ? `hsl(45 100% ${lerp(30, 78, light)}%)` : "#2b3350";
    rr(ctx, x - lr * 0.65, top + lr * 0.65, lr * 1.3, lr * 1.5, lr * 0.3);
    ctx.fill();
  }

  function windowLight(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, light: number, t: number) {
    if (light > 0.01) glow(ctx, x, y, r * 4 * (0.92 + 0.08 * Math.sin(t * 4)), "rgba(255,214,120,0.85)", light);
    ctx.fillStyle = "#fff6e0";
    ctx.beginPath();
    ctx.arc(x, y, r * 1.25, 0, TAU);
    ctx.fill();
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, light > 0.01 ? `hsl(48 100% ${lerp(28, 85, light)}%)` : "#2c3a66");
    g.addColorStop(1, light > 0.01 ? `hsl(36 100% ${lerp(22, 62, light)}%)` : "#1b2448");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.65)";
    ctx.lineWidth = Math.max(1.5, r * 0.18);
    ctx.beginPath();
    ctx.moveTo(x - r, y);
    ctx.lineTo(x + r, y);
    ctx.moveTo(x, y - r);
    ctx.lineTo(x, y + r);
    ctx.stroke();
  }

  function water(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, t: number) {
    ctx.fillStyle = "rgba(60,110,60,0.35)";
    ctx.beginPath();
    ctx.ellipse(x, y + ry * 0.2, rx * 1.08, ry * 1.2, 0, 0, TAU);
    ctx.fill();
    const g = ctx.createLinearGradient(0, y - ry, 0, y + ry);
    g.addColorStop(0, "#7fe0ff");
    g.addColorStop(1, "#2a7fd6");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.55)";
    ctx.lineWidth = 2;
    for (let i = 0; i < 2; i++) {
      const k = ((t * 0.35 * motion + i * 0.5) % 1);
      ctx.globalAlpha = 1 - k;
      ctx.beginPath();
      ctx.ellipse(x + rx * 0.1, y, rx * 0.2 + rx * 0.5 * k, ry * 0.2 + ry * 0.5 * k, 0, 0, TAU);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    shine(ctx, x - rx * 0.45, y - ry * 0.35, rx * 0.22, ry * 0.18, 0.45);
  }

  function drawHome(ctx: CanvasRenderingContext2D, hm: Home, t: number) {
    const { x, y, size: S } = hm.box;
    const plan = hm.plan;
    ctx.save();
    ctx.translate(x, y);
    const bump = hm.bump > 0 ? Math.sin(hm.bump * 18) * hm.bump * 0.08 : 0;
    ctx.scale(1 + bump, 1 - bump);

    if (hm.hover > 0.01) glow(ctx, 0, -S * 0.45, S * 0.85, "rgba(255,255,255,0.75)", hm.hover * 0.8);

    // Contact shadow.
    ctx.fillStyle = "rgba(20,70,20,0.28)";
    ctx.beginPath();
    ctx.ellipse(0, 0, S * 0.5, S * 0.08, 0, 0, TAU);
    ctx.fill();

    const lights = lightOffsets(plan.kind, shapeMode);
    switch (plan.kind) {
      case "house": {
        const bodyH = shapeMode ? 0.56 : 0.54;
        const bodyMid = shapeMode ? hsl(40, 75, 86) : hsl(plan.hue, 85, 60);
        const bodyDark = shapeMode ? hsl(36, 50, 72) : hsl(plan.hue, 80, 46);
        const roofMid = shapeMode ? hsl(plan.hue, 72, 50) : hsl(plan.hue, 78, 40);
        // Chimney behind the roof.
        ctx.fillStyle = shapeMode ? hsl(10, 45, 45) : hsl(plan.hue, 60, 30);
        rr(ctx, S * 0.18, -S * 0.95, S * 0.11, S * 0.25, S * 0.02);
        ctx.fill();
        const bg2 = ctx.createLinearGradient(0, -S * bodyH, 0, 0);
        bg2.addColorStop(0, bodyMid);
        bg2.addColorStop(1, bodyDark);
        ctx.fillStyle = bg2;
        rr(ctx, -S * 0.4, -S * bodyH, S * 0.8, S * bodyH, S * 0.06);
        ctx.fill();
        // Roof with rounded eaves.
        ctx.fillStyle = roofMid;
        ctx.strokeStyle = roofMid;
        ctx.lineWidth = S * 0.06;
        ctx.lineJoin = "round";
        ctx.beginPath();
        ctx.moveTo(-S * 0.47, -S * (bodyH - 0.02));
        ctx.lineTo(0, -S * 0.94);
        ctx.lineTo(S * 0.47, -S * (bodyH - 0.02));
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "rgba(255,255,255,0.25)";
        ctx.beginPath();
        ctx.moveTo(-S * 0.38, -S * (bodyH + 0.02));
        ctx.lineTo(0, -S * 0.88);
        ctx.lineTo(-S * 0.02, -S * 0.8);
        ctx.closePath();
        ctx.fill();
        // Door.
        const dw = shapeMode ? 0.36 : 0.26;
        const dh = shapeMode ? 0.45 : 0.33;
        ctx.fillStyle = shapeMode ? hsl(plan.hue, 55, 34) : hsl(plan.hue, 70, 30);
        ctx.beginPath();
        ctx.moveTo(-S * dw / 2, 0);
        ctx.lineTo(-S * dw / 2, -S * (dh - dw / 2));
        ctx.arc(0, -S * (dh - dw / 2), S * dw / 2, Math.PI, 0);
        ctx.lineTo(S * dw / 2, 0);
        ctx.closePath();
        ctx.fill();
        if (plan.mark) {
          ctx.fillStyle = "#fff";
          markPath(ctx, plan.mark, 0, -S * (dh * 0.5), S * 0.125);
          ctx.fill();
        } else {
          ctx.fillStyle = "#ffd75a";
          ctx.beginPath();
          ctx.arc(S * 0.07, -S * 0.15, S * 0.022, 0, TAU);
          ctx.fill();
        }
        for (const [lx, ly] of lights) windowLight(ctx, lx * S, ly * S, S * (shapeMode ? 0.06 : 0.07), hm.light, t);
        break;
      }
      case "doghouse": {
        const wood = ctx.createLinearGradient(0, -S * 0.75, 0, 0);
        wood.addColorStop(0, hsl(8, 70, 56));
        wood.addColorStop(1, hsl(8, 65, 40));
        ctx.fillStyle = wood;
        ctx.beginPath();
        ctx.moveTo(-S * 0.4, 0);
        ctx.lineTo(-S * 0.4, -S * 0.5);
        ctx.lineTo(0, -S * 0.82);
        ctx.lineTo(S * 0.4, -S * 0.5);
        ctx.lineTo(S * 0.4, 0);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = "rgba(90,20,10,0.35)";
        ctx.lineWidth = 2;
        for (let i = 1; i < 5; i++) {
          ctx.beginPath();
          ctx.moveTo(-S * 0.4, -S * 0.1 * i);
          ctx.lineTo(S * 0.4, -S * 0.1 * i);
          ctx.stroke();
        }
        ctx.strokeStyle = "#fff5e6";
        ctx.lineWidth = S * 0.07;
        ctx.lineJoin = "round";
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(-S * 0.5, -S * 0.44);
        ctx.lineTo(0, -S * 0.88);
        ctx.lineTo(S * 0.5, -S * 0.44);
        ctx.stroke();
        ctx.fillStyle = "#2a1620";
        ctx.beginPath();
        ctx.moveTo(-S * 0.17, 0);
        ctx.lineTo(-S * 0.17, -S * 0.2);
        ctx.arc(0, -S * 0.2, S * 0.17, Math.PI, 0);
        ctx.lineTo(S * 0.17, 0);
        ctx.closePath();
        ctx.fill();
        // A bone over the door.
        ctx.fillStyle = "#fff5e6";
        rr(ctx, -S * 0.09, -S * 0.46, S * 0.18, S * 0.04, S * 0.02);
        ctx.fill();
        for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
          ctx.beginPath();
          ctx.arc(sx * S * 0.09, -S * 0.44 + sy * S * 0.018, S * 0.025, 0, TAU);
          ctx.fill();
        }
        for (const [lx, ly] of lights) windowLight(ctx, lx * S, ly * S, S * 0.055, hm.light, t);
        break;
      }
      case "basket": {
        const [lx, ly] = lights[0];
        lantern(ctx, lx * S, 0, ly * S, S, hm.light, t);
        ctx.fillStyle = hsl(30, 55, 32);
        ctx.beginPath();
        ctx.ellipse(0, -S * 0.3, S * 0.4, S * 0.1, 0, 0, TAU);
        ctx.fill();
        blob(ctx, 0, -S * 0.3, S * 0.32, S * 0.08, hsl(320, 80, 85), hsl(320, 70, 72), hsl(320, 60, 55));
        const bk = ctx.createLinearGradient(0, -S * 0.3, 0, 0);
        bk.addColorStop(0, hsl(36, 70, 62));
        bk.addColorStop(1, hsl(28, 60, 38));
        ctx.fillStyle = bk;
        ctx.beginPath();
        ctx.moveTo(-S * 0.42, -S * 0.3);
        ctx.quadraticCurveTo(-S * 0.4, 0, 0, 0);
        ctx.quadraticCurveTo(S * 0.4, 0, S * 0.42, -S * 0.3);
        ctx.quadraticCurveTo(0, -S * 0.2, -S * 0.42, -S * 0.3);
        ctx.fill();
        ctx.strokeStyle = "rgba(90,50,10,0.45)";
        ctx.lineWidth = 2;
        for (let i = -3; i <= 3; i++) {
          ctx.beginPath();
          ctx.moveTo(i * S * 0.1, -S * 0.25);
          ctx.quadraticCurveTo(i * S * 0.09, -S * 0.08, i * S * 0.07, -S * 0.02);
          ctx.stroke();
        }
        // Ball of yarn.
        blob(ctx, -S * 0.42, -S * 0.08, S * 0.09, S * 0.09, hsl(200, 90, 80), hsl(200, 80, 60), hsl(210, 70, 40));
        ctx.strokeStyle = "rgba(255,255,255,0.6)";
        ctx.beginPath();
        ctx.arc(-S * 0.42, -S * 0.08, S * 0.06, 0.4, 2.6);
        ctx.stroke();
        break;
      }
      case "pond":
      case "water":
      case "lilypad":
      case "mud": {
        if (plan.kind === "mud") {
          // Fence posts behind.
          ctx.fillStyle = hsl(30, 45, 45);
          for (let i = 0; i < 4; i++) {
            rr(ctx, -S * 0.46 + i * S * 0.1, -S * 0.42, S * 0.05, S * 0.32, S * 0.02);
            ctx.fill();
          }
          ctx.fillRect(-S * 0.48, -S * 0.36, S * 0.36, S * 0.04);
          const [lx, ly] = lights[0];
          lantern(ctx, lx * S, -S * 0.05, ly * S, S, hm.light, t);
          const g = ctx.createRadialGradient(-S * 0.1, -S * 0.15, S * 0.02, 0, -S * 0.1, S * 0.46);
          g.addColorStop(0, hsl(28, 55, 48));
          g.addColorStop(1, hsl(24, 60, 26));
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.ellipse(0, -S * 0.1, S * 0.46, S * 0.15, 0, 0, TAU);
          ctx.fill();
          shine(ctx, -S * 0.18, -S * 0.15, S * 0.1, S * 0.03, 0.35);
          for (let i = 0; i < 3; i++) {
            const k = (t * 0.5 * motion + i / 3) % 1;
            ctx.strokeStyle = `rgba(255,230,200,${0.6 * (1 - k)})`;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(-S * 0.2 + i * S * 0.18, -S * 0.1, S * 0.02 + k * S * 0.03, Math.PI, 0);
            ctx.stroke();
          }
        } else {
          // Reeds on the left.
          ctx.strokeStyle = hsl(110, 50, 32);
          ctx.lineWidth = Math.max(2, S * 0.02);
          for (let i = 0; i < 3; i++) {
            const bx = -S * 0.42 + i * S * 0.05;
            const sway = Math.sin(t * 1.5 + i) * S * 0.02 * motion;
            ctx.beginPath();
            ctx.moveTo(bx, -S * 0.1);
            ctx.quadraticCurveTo(bx, -S * 0.4, bx + sway, -S * (0.6 + i * 0.05));
            ctx.stroke();
            ctx.fillStyle = hsl(25, 55, 30);
            ctx.beginPath();
            ctx.ellipse(bx + sway, -S * (0.6 + i * 0.05), S * 0.02, S * 0.06, 0, 0, TAU);
            ctx.fill();
          }
          water(ctx, 0, -S * 0.12, S * 0.47, S * 0.16, t);
          if (plan.kind === "pond") {
            const [lx, ly] = lights[0];
            for (const [rx, ry, rs] of [[-0.42, -0.05, 0.07], [0.4, -0.04, 0.08], [0.3, -0.2, 0.05]] as const) {
              blob(ctx, rx * S, ry * S, rs * S, rs * S * 0.7, "#e6e6ee", "#a9a9b8", "#6c6c80");
            }
            lantern(ctx, lx * S, -S * 0.08, ly * S, S, hm.light, t);
            // Bubbles from below.
            for (let i = 0; i < 2; i++) {
              const k = (t * 0.6 * motion + i * 0.5) % 1;
              ctx.strokeStyle = `rgba(255,255,255,${0.8 * (1 - k)})`;
              ctx.lineWidth = 1.5;
              ctx.beginPath();
              ctx.arc(S * (0.05 + i * 0.12), -S * (0.12 + k * 0.05), S * 0.015, 0, TAU);
              ctx.stroke();
            }
          } else if (plan.kind === "water") {
            // A little floating duck hut on a raft, bobbing.
            const bob = Math.sin(t * 2) * S * 0.01 * motion;
            ctx.save();
            ctx.translate(S * 0.2, -S * 0.12 + bob);
            ctx.fillStyle = hsl(30, 55, 42);
            rr(ctx, -S * 0.16, -S * 0.03, S * 0.32, S * 0.06, S * 0.02);
            ctx.fill();
            ctx.fillStyle = hsl(40, 70, 70);
            rr(ctx, -S * 0.11, -S * 0.26, S * 0.22, S * 0.23, S * 0.03);
            ctx.fill();
            ctx.fillStyle = hsl(200, 60, 45);
            ctx.beginPath();
            ctx.moveTo(-S * 0.15, -S * 0.24);
            ctx.lineTo(0, -S * 0.38);
            ctx.lineTo(S * 0.15, -S * 0.24);
            ctx.closePath();
            ctx.fill();
            ctx.restore();
            const [lx, ly] = lights[0];
            windowLight(ctx, lx * S, ly * S + bob, S * 0.045, hm.light, t);
          } else {
            // Lily pad with a lotus that lights up.
            ctx.fillStyle = hsl(118, 55, 40);
            ctx.beginPath();
            ctx.ellipse(0, -S * 0.14, S * 0.28, S * 0.09, 0, 0.35, TAU - 0.35);
            ctx.lineTo(0, -S * 0.14);
            ctx.closePath();
            ctx.fill();
            ctx.fillStyle = hsl(110, 60, 55);
            ctx.beginPath();
            ctx.ellipse(-S * 0.02, -S * 0.16, S * 0.22, S * 0.06, 0, 0.4, TAU - 0.4);
            ctx.lineTo(-S * 0.02, -S * 0.16);
            ctx.closePath();
            ctx.fill();
            ctx.fillStyle = hsl(120, 50, 45);
            ctx.beginPath();
            ctx.ellipse(-S * 0.3, -S * 0.08, S * 0.09, S * 0.03, 0, 0, TAU);
            ctx.fill();
            const [lx, ly] = lights[0];
            if (hm.light > 0.01) glow(ctx, lx * S, ly * S, S * 0.3, "rgba(255,190,230,0.9)", hm.light);
            for (let i = 0; i < 5; i++) {
              const a = -Math.PI / 2 + (i - 2) * 0.45;
              ctx.fillStyle = hsl(330, 90, lerp(70, 82, hm.light));
              ctx.beginPath();
              ctx.ellipse(lx * S + Math.cos(a) * S * 0.04, ly * S + Math.sin(a) * S * 0.04, S * 0.025, S * 0.06, a + Math.PI / 2, 0, TAU);
              ctx.fill();
            }
            ctx.fillStyle = hsl(48, 100, lerp(55, 80, hm.light));
            ctx.beginPath();
            ctx.arc(lx * S, ly * S + S * 0.01, S * 0.025, 0, TAU);
            ctx.fill();
          }
        }
        break;
      }
      case "burrow": {
        const g = ctx.createLinearGradient(0, -S * 0.55, 0, 0);
        g.addColorStop(0, "#9be36a");
        g.addColorStop(1, "#4fa54a");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(-S * 0.5, 0);
        ctx.bezierCurveTo(-S * 0.45, -S * 0.62, S * 0.45, -S * 0.62, S * 0.5, 0);
        ctx.closePath();
        ctx.fill();
        shine(ctx, -S * 0.2, -S * 0.38, S * 0.14, S * 0.04, 0.3);
        ctx.fillStyle = hsl(28, 45, 38);
        ctx.beginPath();
        ctx.ellipse(0, -S * 0.13, S * 0.19, S * 0.15, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = "#24140f";
        ctx.beginPath();
        ctx.ellipse(0, -S * 0.12, S * 0.15, S * 0.12, 0, 0, TAU);
        ctx.fill();
        // Carrots planted by the door.
        for (const cx of [-0.36, -0.28]) {
          ctx.fillStyle = hsl(26, 100, 55);
          ctx.beginPath();
          ctx.moveTo(cx * S - S * 0.025, -S * 0.02);
          ctx.lineTo(cx * S + S * 0.025, -S * 0.02);
          ctx.lineTo(cx * S, S * 0.03);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = hsl(120, 60, 35);
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(cx * S, -S * 0.02);
          ctx.lineTo(cx * S - S * 0.03, -S * 0.1);
          ctx.moveTo(cx * S, -S * 0.02);
          ctx.lineTo(cx * S + S * 0.03, -S * 0.1);
          ctx.stroke();
        }
        for (const [lx, ly] of lights) windowLight(ctx, lx * S, ly * S, S * 0.055, hm.light, t);
        break;
      }
      case "nest": {
        const sway = Math.sin(t * 1.2) * 0.015 * motion;
        ctx.fillStyle = hsl(28, 45, 36);
        rr(ctx, -S * 0.08, -S * 0.66, S * 0.14, S * 0.66, S * 0.04);
        ctx.fill();
        ctx.strokeStyle = hsl(28, 45, 36);
        ctx.lineWidth = S * 0.05;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(0, -S * 0.42);
        ctx.lineTo(S * 0.28, -S * 0.5);
        ctx.moveTo(-S * 0.02, -S * 0.36);
        ctx.lineTo(-S * 0.3, -S * 0.42);
        ctx.stroke();
        ctx.save();
        ctx.rotate(sway);
        const leaves: [number, number, number, number][] = [
          [-0.22, -0.74, 0.2, 115],
          [0.2, -0.74, 0.2, 110],
          [0, -0.82, 0.22, 120],
          [-0.1, -0.66, 0.17, 105],
          [0.12, -0.66, 0.17, 112],
        ];
        for (const [lx, ly, lr, hue] of leaves) blob(ctx, lx * S, ly * S, lr * S, lr * S * 0.9, hsl(hue - 20, 70, 62), hsl(hue, 58, 42), hsl(hue + 10, 55, 28));
        ctx.restore();
        // The nest on its branch.
        ctx.fillStyle = hsl(32, 55, 40);
        ctx.beginPath();
        ctx.ellipse(S * 0.2, -S * 0.52, S * 0.17, S * 0.07, 0, 0, Math.PI);
        ctx.fill();
        ctx.strokeStyle = hsl(36, 60, 58);
        ctx.lineWidth = 2;
        for (let i = 0; i < 4; i++) {
          ctx.beginPath();
          ctx.moveTo(S * (0.06 + i * 0.07), -S * 0.53);
          ctx.lineTo(S * (0.1 + i * 0.07), -S * 0.47);
          ctx.stroke();
        }
        const [lx, ly] = lights[0];
        ctx.strokeStyle = "#6b4a2b";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(lx * S, ly * S);
        ctx.lineTo(lx * S, ly * S + S * 0.06);
        ctx.stroke();
        lantern(ctx, lx * S, ly * S + S * 0.06, ly * S + S * 0.06, S * 0.8, hm.light, t);
        break;
      }
    }
    ctx.restore();
  }

  function drawResident(ctx: CanvasRenderingContext2D, hm: Home, t: number) {
    if (hm.resident < 0 || !VISIBLE_HOME.has(hm.plan.kind)) return;
    const a = animals[hm.resident];
    if (a.state !== "home") return;
    const d = door(hm);
    const r = s * 0.6;
    const bob = Math.sin(t * 2.2 + a.phase) * r * 0.06;
    // The fish jumps out of its pond now and then, which is the joke.
    let jump = 0;
    if (a.plan.kind === "fish") {
      const k = (t * 0.4 + a.phase) % 1;
      jump = k < 0.25 ? Math.sin((k / 0.25) * Math.PI) * hm.box.size * 0.25 : 0;
    }
    ctx.save();
    ctx.translate(d.x, d.y - r * 0.35 + bob - jump);
    drawAnimal(ctx, a.plan, r, { facing: 1, walk: 0, lift: 0, t, eyes: "closed", open: false, bubble: false });
    ctx.restore();
  }

  function drawShadow(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, lift: number) {
    ctx.fillStyle = `rgba(20,60,20,${0.28 - lift * 0.12})`;
    ctx.beginPath();
    ctx.ellipse(x, y, r * (0.6 + lift * 0.15), r * 0.15, 0, 0, TAU);
    ctx.fill();
  }

  function drawHand(ctx: CanvasRenderingContext2D, x: number, y: number, press: number) {
    const k = s * 0.5;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-0.35);
    ctx.globalAlpha = 0.92;
    ctx.fillStyle = "rgba(0,0,0,0.18)";
    ctx.beginPath();
    ctx.ellipse(k * 0.15, k * 1.25, k * 0.55, k * 0.2, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.strokeStyle = "rgba(60,40,90,0.45)";
    ctx.lineWidth = 3;
    rr(ctx, -k * 0.18, -k * (0.05 + press * 0.1), k * 0.36, k * 0.75, k * 0.18);
    ctx.fill();
    ctx.stroke();
    rr(ctx, -k * 0.42, k * 0.45, k * 0.95, k * 0.7, k * 0.3);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  // --- actions ------------------------------------------------------------------

  function remaining() {
    return animals.filter((a) => a.state !== "home" && a.state !== "enter");
  }

  function homeFor(a: Animal) {
    return homes[a.plan.home];
  }

  function nearestHome(x: number, y: number): Home | null {
    let best: Home | null = null;
    let bestD = Infinity;
    for (const hm of homes) {
      const c = dropCentre(hm);
      const d = Math.hypot(x - c.x, y - c.y);
      const radius = Math.max(hm.box.size * spec.snap, s * 1.4);
      if (d < radius && d < bestD) {
        best = hm;
        bestD = d;
      }
    }
    return best;
  }

  function hopBack(a: Animal) {
    const spot = meadowSpot({ x: a.x, y: meadow.y0 });
    a.state = "return";
    a.fromX = a.x;
    a.fromY = a.y;
    a.toX = spot.x;
    a.toY = spot.y;
    a.p = 0;
    a.pointer = null;
  }

  function release(a: Animal) {
    const hm = nearestHome(a.x, a.y + s * 0.2);
    homes.forEach((x) => (x.hover = 0));
    if (hm) {
      const hi = homes.indexOf(hm);
      const ai = animals.indexOf(a);
      if (belongs(round, ai, hi) && hm.resident < 0) {
        a.state = "enter";
        a.fromX = a.x;
        a.fromY = a.y;
        const d = door(hm);
        a.toX = d.x;
        a.toY = d.y - s * (VISIBLE_HOME.has(hm.plan.kind) ? 0.2 : 0);
        a.p = 0;
        a.cheer = 1.2;
        a.pointer = null;
        hm.resident = ai;
        lastProgress = play;
        cheer(spec.level % 3);
        voice(a.plan.kind, 1.15);
        parts.burst(a.x, a.y, { count: env.reduced ? 10 : 22, speed: [120, 360], size: [3, 7], life: [0.6, 1.1], shapes: ["star", "heart", "dot"], gravity: 300 });
        return;
      }
      // Wrong home: shake, "uh-uh", hop back. Gentle.
      mistakes++;
      a.misses++;
      a.shake = 0.8;
      hm.bump = 0.6;
      uhUh(a.plan.kind);
      hopBack(a);
      if (mistakes >= STRUGGLE_AFTER && !struggled) {
        struggled = true;
        live.current.onStruggle();
      }
      return;
    }
    // Let go over the grass: it lands where it is. In the sky: it hops down.
    a.pointer = null;
    if (a.y < meadow.y0 - s * 0.5 || a.y > meadow.y1 + s || inReserved(a.x, a.y, s * 0.9, w, h)) {
      hopBack(a);
    } else {
      a.state = "wander";
      a.tx = a.x;
      a.ty = a.y;
      a.pause = rand(0.8, 1.6);
      a.squash = 0.6;
      noise(0.06, 500, 0.25);
    }
  }

  // --- the loop ------------------------------------------------------------------

  return {
    resize(nw, nh) {
      w = nw;
      h = nh;
      layout();
      if (!placed) {
        placeAnimals();
        placed = true;
      } else {
        for (const a of animals) {
          if (a.state === "wander" || a.state === "return") {
            a.x = clamp(a.x, meadow.x0, meadow.x1);
            a.y = clamp(a.y, meadow.y0, meadow.y1);
            a.tx = a.x;
            a.ty = a.y;
            a.state = "wander";
          }
        }
      }
      paintBackground();
      if (!cloudSprite) cloudSprite = makeCloudSprite();
      clouds = Array.from({ length: 4 }, (_, i) => ({
        x: rand(-100, w),
        y: rand(h * 0.03, Math.max(h * 0.05, horizon - 90)),
        s: rand(0.6, 1.2),
        speed: rand(6, 16) * (i % 2 ? 1 : 0.6),
      }));
      const nFlowers = clamp(Math.round((w * (h - horizon)) / 16000), 10, 36);
      flowers = Array.from({ length: nFlowers }, () => ({
        x: rand(0, w),
        y: rand(horizon + 40, h - 6),
        r: rand(4, 8),
        hue: [350, 48, 300, 200, 20][Math.floor(Math.random() * 5)],
        phase: rand(0, TAU),
      }));
      butterflies = env.reduced
        ? []
        : Array.from({ length: 2 }, (_, i) => ({ x: rand(0, w), y: rand(horizon, h * 0.8), phase: rand(0, TAU), hue: i ? 300 : 40, speed: rand(30, 50) }));
    },

    frame(ctx, dt, t) {
      const props = live.current;
      if (!props.paused) play += dt;

      // A celebration starting mid-drag drops the animal gently.
      if (props.paused) {
        for (const a of animals) if (a.state === "drag") hopBack(a);
      }

      // --- update ---
      for (const c of clouds) {
        c.x += c.speed * dt * motion;
        if (c.x > w + 40) c.x = -240 * c.s - rand(0, 120);
      }
      for (const b of butterflies) {
        b.phase += dt;
        b.x += Math.cos(b.phase * 0.4) * b.speed * dt;
        b.y += Math.sin(b.phase * 0.9) * b.speed * 0.6 * dt;
        if (b.x < -20) b.x = w + 10;
        if (b.x > w + 20) b.x = -10;
        b.y = clamp(b.y, horizon - 40, h - 30);
      }

      for (const hm of homes) {
        hm.light += ((hm.lit ? 1 : 0) - hm.light) * Math.min(1, dt * 3);
        hm.bump = Math.max(0, hm.bump - dt);
      }

      for (const a of animals) {
        a.squash = Math.max(0, a.squash - dt * 2.5);
        a.shake = Math.max(0, a.shake - dt);
        a.cheer = Math.max(0, a.cheer - dt);
        a.blinkAt -= dt;
        if (a.blinkAt < -0.12) a.blinkAt = rand(2, 5);
        switch (a.state) {
          case "wander": {
            a.lift = Math.max(0, a.lift - dt * 4);
            if (a.pause > 0) {
              a.pause -= dt;
              break;
            }
            const dx = a.tx - a.x;
            const dy = a.ty - a.y;
            const d = Math.hypot(dx, dy);
            const speed = s * 0.9 * spec.wander * motion;
            if (d < 3) {
              const spot = meadowSpot(a);
              a.tx = spot.x;
              a.ty = spot.y;
              a.pause = rand(0.8, 2.6);
            } else {
              a.x += (dx / d) * Math.min(d, speed * dt);
              a.y += (dy / d) * Math.min(d, speed * dt);
              a.walk += dt * 9;
              if (Math.abs(dx) > 2) a.facing = dx > 0 ? 1 : -1;
            }
            break;
          }
          case "drag": {
            a.lift = Math.min(1, a.lift + dt * 6);
            [a.x, a.vx] = spring(a.x, a.vx, a.tx, dt, 260, 24);
            [a.y, a.vy] = spring(a.y, a.vy, a.ty, dt, 260, 24);
            a.walk += dt * 16;
            if (Math.abs(a.vx) > 30) a.facing = a.vx > 0 ? 1 : -1;
            const hm = nearestHome(a.x, a.y + s * 0.2);
            for (const x of homes) x.hover += ((x === hm ? 1 : 0) - x.hover) * Math.min(1, dt * 10);
            break;
          }
          case "return": {
            a.p = Math.min(1, a.p + dt / 0.6);
            const k = easeOutCubic(a.p);
            a.x = lerp(a.fromX, a.toX, k);
            a.y = lerp(a.fromY, a.toY, k) - Math.sin(a.p * Math.PI) * s * 1.1;
            a.lift = Math.sin(a.p * Math.PI);
            if (a.toX !== a.fromX) a.facing = a.toX > a.fromX ? 1 : -1;
            if (a.p >= 1) {
              a.state = "wander";
              a.tx = a.x;
              a.ty = a.y;
              a.pause = 0.9;
              a.squash = 0.8;
              noise(0.05, 500, 0.22);
            }
            break;
          }
          case "enter": {
            a.p = Math.min(1, a.p + dt / 0.75);
            const k = easeOutCubic(a.p);
            a.x = lerp(a.fromX, a.toX, k);
            a.y = lerp(a.fromY, a.toY, k) - Math.sin(a.p * Math.PI) * s * 0.7;
            if (a.p >= 1) {
              a.state = "home";
              const hm = homeFor(a);
              hm.lit = true;
              hm.bump = 0.5;
              lightOn();
              for (const [lx, ly] of lightOffsets(hm.plan.kind, shapeMode)) {
                parts.burst(hm.box.x + lx * hm.box.size, hm.box.y + ly * hm.box.size, {
                  count: env.reduced ? 6 : 14,
                  speed: [60, 200],
                  size: [2, 5],
                  life: [0.6, 1.2],
                  hues: [45, 50, 38],
                  shapes: ["star", "dot"],
                  gravity: 60,
                });
              }
              if (remaining().length === 0 && animals.every((x) => x.state === "home")) {
                winAt = play + 1.4;
                [0, 2, 4, 7].forEach((st, i) => note(st + 5, { type: "triangle", duration: 0.9, gain: 0.2, reverb: 0.5, delay: 0.3 + i * 0.1 }));
              }
            }
            break;
          }
          case "home":
            break;
        }
      }

      if (winAt >= 0 && !won && play >= winAt) {
        won = true;
        props.onWin(rescueStars(mistakes));
      }

      parts.update(dt);

      // --- draw ---
      if (bg) ctx.drawImage(bg, 0, 0, w, h);
      // Sun with slowly turning rays.
      const sunX = w * 0.84;
      const sunY = Math.min(h * 0.14, horizon * 0.45);
      const sunR = Math.min(w, h) * 0.06;
      glow(ctx, sunX, sunY, sunR * 4, "rgba(255,240,170,0.75)");
      ctx.save();
      ctx.translate(sunX, sunY);
      ctx.rotate(t * 0.08 * motion);
      ctx.fillStyle = "rgba(255,236,150,0.35)";
      for (let i = 0; i < 10; i++) {
        ctx.rotate(TAU / 10);
        ctx.beginPath();
        ctx.moveTo(sunR * 1.2, -sunR * 0.18);
        ctx.lineTo(sunR * 2.6, 0);
        ctx.lineTo(sunR * 1.2, sunR * 0.18);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
      blob(ctx, sunX, sunY, sunR, sunR, "#fffbe0", "#ffe066", "#ffb830");
      if (cloudSprite) {
        ctx.globalAlpha = 0.9;
        for (const c of clouds) ctx.drawImage(cloudSprite, c.x, c.y, 240 * c.s, 110 * c.s);
        ctx.globalAlpha = 1;
      }

      // Flowers sway in the meadow.
      for (const f of flowers) {
        const sway = Math.sin(t * 1.6 + f.phase) * 2.5 * motion;
        ctx.strokeStyle = "rgba(40,120,40,0.8)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(f.x, f.y);
        ctx.lineTo(f.x + sway, f.y - f.r * 2);
        ctx.stroke();
        ctx.fillStyle = hsl(f.hue, 90, 70);
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * TAU;
          ctx.beginPath();
          ctx.arc(f.x + sway + Math.cos(a) * f.r * 0.6, f.y - f.r * 2 + Math.sin(a) * f.r * 0.6, f.r * 0.5, 0, TAU);
          ctx.fill();
        }
        ctx.fillStyle = "#ffe14d";
        ctx.beginPath();
        ctx.arc(f.x + sway, f.y - f.r * 2, f.r * 0.38, 0, TAU);
        ctx.fill();
      }

      // Hint: who is next, where it goes, and a ghost hand doing it.
      const dragging = animals.some((a) => a.state === "drag");
      const idle = play - lastProgress;
      const anyMisses = animals.some((a) => a.misses >= 2 && a.state !== "home" && a.state !== "enter");
      const showHint = !props.paused && !dragging && winAt < 0 && (idle > hintDelay || anyMisses);
      let hintAnimal: Animal | null = null;
      if (showHint) {
        const left = remaining().filter((a) => a.state === "wander");
        hintAnimal = left.sort((p, q) => q.misses - p.misses)[0] ?? null;
      }
      if (hintAnimal) {
        const hm = homeFor(hintAnimal);
        const c = dropCentre(hm);
        glow(ctx, c.x, c.y, hm.box.size * (0.75 + 0.12 * Math.sin(t * 5)), "rgba(255,250,200,0.9)", 0.75);
      }

      const sorted = homes.slice().sort((p, q) => p.box.y - q.box.y);
      for (const hm of sorted) {
        drawHome(ctx, hm, t);
        drawResident(ctx, hm, t);
      }

      if (hintAnimal) {
        const hm = homeFor(hintAnimal);
        const c = dropCentre(hm);
        ctx.strokeStyle = "rgba(255,255,255,0.85)";
        ctx.lineWidth = 5;
        ctx.setLineDash([2, 14]);
        ctx.lineCap = "round";
        ctx.lineDashOffset = -t * 40;
        const mx = (hintAnimal.x + c.x) / 2;
        const my = Math.min(hintAnimal.y, c.y) - s * 1.2;
        ctx.beginPath();
        ctx.moveTo(hintAnimal.x, hintAnimal.y);
        ctx.quadraticCurveTo(mx, my, c.x, c.y);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Animals, back to front, the held one on top.
      const order = animals
        .filter((a) => a.state !== "home")
        .sort((p, q) => (p.state === "drag" ? 1 : 0) - (q.state === "drag" ? 1 : 0) || p.y - q.y);
      for (const a of order) {
        const enterK = a.state === "enter" ? a.p : 0;
        const inside = a.state === "enter" && !VISIBLE_HOME.has(homeFor(a).plan.kind);
        const scale = a.state === "enter" ? lerp(1, inside ? 0.35 : 0.6, easeOutCubic(enterK)) : 1 + a.lift * 0.1;
        const alpha = inside ? clamp((1 - enterK) * 2.5, 0, 1) : 1;
        if (a.state !== "enter") {
          const groundY = a.state === "drag" ? a.y + s * (0.9 + a.lift * 0.5) : a.state === "return" ? lerp(a.fromY, a.toY, easeOutCubic(a.p)) + s * 0.85 : a.y + s * 0.85;
          drawShadow(ctx, a.x, groundY, s, a.lift);
        }
        const hop = a.state === "wander" && a.pause <= 0 ? Math.abs(Math.sin(a.walk * 0.5)) * s * 0.08 : 0;
        const cheerHop = a.cheer > 0 ? Math.abs(Math.sin(a.cheer * 12)) * s * 0.2 : 0;
        const squash = a.squash > 0 ? Math.sin(a.squash * Math.PI) * 0.18 : 0;
        const breath = Math.sin(t * 2.4 + a.phase) * 0.02;
        const shake = a.shake > 0 ? Math.sin(a.shake * 40) * 0.2 * Math.min(1, a.shake * 2) : 0;
        const bob = a.plan.kind === "bird" || a.plan.kind === "fish" ? Math.sin(t * 3 + a.phase) * s * 0.08 : 0;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(a.x, a.y - hop - cheerHop + bob);
        ctx.rotate(shake + (a.state === "drag" ? clamp(a.vx / 1500, -0.3, 0.3) : 0));
        ctx.scale(scale * (1 + squash + breath), scale * (1 - squash - breath));
        const blink = a.blinkAt < 0;
        drawAnimal(ctx, a.plan, s, {
          facing: a.facing,
          walk: a.walk,
          lift: a.lift,
          t: t + a.phase,
          eyes: a.shake > 0 ? "squint" : a.cheer > 0 || blink ? "closed" : "open",
          open: a.cheer > 0 || a.state === "drag",
          bubble: true,
        });
        ctx.restore();
      }
      ctx.globalAlpha = 1;

      for (const b of butterflies) {
        const flap = Math.abs(Math.sin(b.phase * 14));
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.fillStyle = hsl(b.hue, 95, 68);
        for (const side of [-1, 1]) {
          ctx.beginPath();
          ctx.ellipse(side * 6 * flap, -3, 7 * flap + 1, 9, side * 0.4, 0, TAU);
          ctx.fill();
        }
        ctx.fillStyle = "#3a2a3a";
        ctx.fillRect(-1, -7, 2, 12);
        ctx.restore();
      }

      ctx.globalCompositeOperation = "lighter";
      parts.draw(ctx);
      ctx.globalCompositeOperation = "source-over";

      if (hintAnimal) {
        const hm = homeFor(hintAnimal);
        const c = dropCentre(hm);
        const cyc = (play % 2.4) / 2.4;
        const k = clamp((cyc - 0.15) / 0.65, 0, 1);
        const e = easeOutCubic(k);
        const mx = (hintAnimal.x + c.x) / 2;
        const my = Math.min(hintAnimal.y, c.y) - s * 1.2;
        const qx = (1 - e) * (1 - e) * hintAnimal.x + 2 * (1 - e) * e * mx + e * e * c.x;
        const qy = (1 - e) * (1 - e) * hintAnimal.y + 2 * (1 - e) * e * my + e * e * c.y;
        drawHand(ctx, qx + s * 0.2, qy + s * 0.3, cyc < 0.15 || cyc > 0.8 ? 1 : 0);
      }
    },

    down(p: GamePointer) {
      if (live.current.paused || won) return;
      // Topmost animal whose (generous) circle holds the finger.
      let best: Animal | null = null;
      let bestD = Infinity;
      for (const a of animals) {
        if (a.state !== "wander" && a.state !== "return") continue;
        const d = Math.hypot(p.x - a.x, p.y - a.y);
        if (d < s * 1.4 && d < bestD) {
          best = a;
          bestD = d;
        }
      }
      if (best) {
        const a = best;
        a.state = "drag";
        a.pointer = p.id;
        a.vx = 0;
        a.vy = 0;
        a.offX = (a.x - p.x) * 0.5;
        a.offY = (a.y - p.y) * 0.5 - s * 0.25;
        a.tx = p.x + a.offX;
        a.ty = p.y + a.offY;
        a.squash = 1;
        a.pause = 0;
        voice(a.plan.kind);
        if (a.plan.colour && !a.spoken) {
          a.spoken = true;
          window.setTimeout(() => say(a.plan.colour ?? ""), 350);
        }
        parts.burst(a.x, a.y, { count: env.reduced ? 5 : 10, speed: [60, 180], size: [2, 5], life: [0.4, 0.8], shapes: ["star", "dot"], gravity: 100 });
        return;
      }
      // A tap on a home: knock knock, it wobbles.
      for (const hm of homes) {
        const c = dropCentre(hm);
        if (Math.hypot(p.x - c.x, p.y - c.y) < hm.box.size * 0.5) {
          hm.bump = 0.6;
          knock();
          return;
        }
      }
      // The grass answers too: a sparkle and a soft note.
      note(Math.floor((p.x / Math.max(1, w)) * 8), { type: "sine", duration: 0.5, gain: 0.18 });
      parts.burst(p.x, p.y, { count: env.reduced ? 5 : 9, speed: [50, 160], size: [2, 5], life: [0.4, 0.8], hues: [50, 330, 190], shapes: ["star", "heart", "dot"], gravity: 120 });
    },

    move(p: GamePointer) {
      for (const a of animals) {
        if (a.state === "drag" && a.pointer === p.id) {
          a.tx = p.x + a.offX;
          a.ty = p.y + a.offY;
        }
      }
    },

    up(p: GamePointer) {
      for (const a of animals) {
        if (a.state === "drag" && a.pointer === p.id) release(a);
      }
    },
  };
}

export function AnimalRescue(props: ArcadeGameProps) {
  const live = useRef<ArcadeGameProps>(props);
  useEffect(() => {
    live.current = props;
  });
  return (
    <div className="bns-game">
      <GameCanvas create={(env) => createRescue(env, live)} />
    </div>
  );
}

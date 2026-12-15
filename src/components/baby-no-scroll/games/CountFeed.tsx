"use client";

// ---------------------------------------------------------------------------
// Hungry Monster — count the snacks, feed the monster.
//
// A big fuzzy monster stands in a sunny meadow with a glowing sign on its
// belly: the number it wants, and (early on) that many dots. It says it out
// loud — "Feed me three!" — and a picnic blanket beside it holds snacks.
//
// Feeding: drag a snack into its mouth, or just tap the snack and it hops in
// by itself (a one-year-old's drag is often a tap). The mouth opens wider the
// closer a snack gets and the eyes follow it, so the monster visibly WANTS
// it. The drop zone is the whole face, not the mouth's pixels. Every snack
// eaten is counted out loud with a big number popping over its head and one
// dot on the sign lighting up — counting you can see, hear and touch.
//
// Exactly N and the monster chews, then dances; the arcade takes it from
// there. Feed it while it dances ("one too many") and it puffs its cheeks
// and burps the snack back onto the blanket with a little "oops" — a giggle,
// never a penalty. From level 5 the sign also shows WHICH snack; the other
// kind is shaken off and burped back the same gentle way (that one counts as
// a miss for the stars, and four of them tell the arcade it is a hard round).
//
// The blanket never empties: an eaten snack is replaced a moment later, so
// there is no way to get stuck. Six seconds without a bite draws a ghost path
// from a right snack to the mouth and repeats the request.
// ---------------------------------------------------------------------------

import { useEffect, useRef } from "react";
import { GameCanvas, type CanvasGame, type GameEnv, type GamePointer } from "./GameCanvas";
import type { ArcadeGameProps } from "../arcade/types";
import { Particles, TAU, clamp, easeOutBack, glow, lerp, rand, spring } from "@/lib/baby-no-scroll/fx";
import { noise, note, say, tone } from "@/lib/baby-no-scroll/audio";
import {
  askLine,
  countLevel,
  countStars,
  drawMonster,
  drawSnack,
  feed,
  isStruggling,
  monsterMouth,
  numberWord,
  planRound,
  type Belly,
  type MonsterPose,
  type SnackKind,
} from "@/lib/baby-no-scroll/games/count";

interface Live {
  current: ArcadeGameProps;
}

type SnackState = "spawn" | "tray" | "drag" | "fly" | "held" | "burp" | "eaten";

interface Snack {
  kind: SnackKind;
  slot: number;
  state: SnackState;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Where the finger wants it (drag). */
  tx: number;
  ty: number;
  /** Start of a flight. */
  fx: number;
  fy: number;
  t: number;
  pid: number;
  downX: number;
  downY: number;
  lift: number;
  scale: number;
  spin: number;
}

interface Pop {
  n: number;
  t: number;
}

interface Tuft {
  x: number;
  y: number;
  s: number;
  ph: number;
}

const HINT_AFTER = 6;
const FLY_TIME = 0.42;
const BURP_TIME = 0.7;

// --- sound -------------------------------------------------------------------------

function pickupSound() {
  tone(820, { type: "sine", duration: 0.1, gain: 0.1 });
  tone(1100, { type: "sine", duration: 0.08, gain: 0.06, delay: 0.04 });
}

function munchSound(n: number) {
  noise(0.07, 1800, 0.32);
  window.setTimeout(() => noise(0.07, 1500, 0.28), 110);
  window.setTimeout(() => noise(0.06, 1300, 0.22), 220);
  note(n + 1, { type: "triangle", duration: 0.5, gain: 0.18, reverb: 0.35, delay: 0.05 });
}

function burpSound() {
  noise(0.32, 260, 0.45);
  tone(118, { type: "sawtooth", duration: 0.3, gain: 0.1 });
  tone(96, { type: "sine", duration: 0.36, gain: 0.18, delay: 0.05 });
  // "oops": two bright notes falling
  tone(659, { type: "sine", duration: 0.18, gain: 0.1, delay: 0.32 });
  tone(523, { type: "sine", duration: 0.26, gain: 0.1, delay: 0.46 });
}

function nopeSound() {
  tone(440, { type: "triangle", duration: 0.12, gain: 0.1 });
  tone(392, { type: "triangle", duration: 0.16, gain: 0.1, delay: 0.13 });
}

function boingSound() {
  tone(300, { type: "sine", duration: 0.18, gain: 0.1 });
  tone(450, { type: "sine", duration: 0.14, gain: 0.07, delay: 0.06 });
}

function giggleSound() {
  [9, 8, 9, 7].forEach((n, i) => note(n, { type: "sine", duration: 0.12, gain: 0.08, delay: i * 0.07 }));
}

function tummySound() {
  tone(70, { type: "sine", duration: 0.5, gain: 0.25 });
  tone(84, { type: "sine", duration: 0.4, gain: 0.18, delay: 0.25 });
}

function danceSong() {
  [0, 2, 4, 2, 4, 7, 4, 9].forEach((n, i) => note(n + 2, { type: "triangle", duration: 0.35, gain: 0.18, reverb: 0.4, delay: i * 0.14 }));
}

// --- scenery ------------------------------------------------------------------------

const hash = (i: number) => {
  const s = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

function paintMeadow(ctx: CanvasRenderingContext2D, w: number, h: number, blanket: { x: number; y: number; w: number; h: number }) {
  const m = Math.min(w, h);
  const sky = ctx.createLinearGradient(0, 0, 0, h * 0.5);
  sky.addColorStop(0, "#58c4ff");
  sky.addColorStop(1, "#fff0c4");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);
  glow(ctx, w * 0.2, h * 0.1, m * 0.5, "rgba(255,236,150,0.75)");
  ctx.fillStyle = "#fff4b0";
  ctx.beginPath();
  ctx.arc(w * 0.2, h * 0.1, m * 0.065, 0, TAU);
  ctx.fill();

  const layers: [number, number, number, string][] = [
    [0.4, 0.05, 1.2, "#a8dcb0"],
    [0.46, 0.045, 1.9, "#7ccc6e"],
    [0.52, 0.035, 2.6, "#5cb850"],
  ];
  layers.forEach(([base, amp, freq, fill], li) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let i = 0; i <= 28; i++) {
      const x = (i / 28) * w;
      const y = h * base - Math.sin((i / 28) * freq * TAU + li * 1.7) * h * amp - Math.sin((i / 28) * freq * 2.7 * TAU + li) * h * amp * 0.3;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();
  });
  const ground = ctx.createLinearGradient(0, h * 0.55, 0, h);
  ground.addColorStop(0, "#5cb850");
  ground.addColorStop(1, "#2e8a3a");
  ctx.fillStyle = ground;
  ctx.fillRect(0, h * 0.58, w, h * 0.42);

  // flowers
  for (let i = 0; i < 30; i++) {
    const x = hash(i + 11) * w;
    const y = h * 0.6 + hash(i + 33) * h * 0.4;
    const r = m * 0.01 + hash(i + 5) * m * 0.008;
    const hue = [350, 45, 290, 200, 20, 0][i % 6];
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * TAU;
      ctx.fillStyle = `hsl(${hue} 90% 74%)`;
      ctx.beginPath();
      ctx.arc(x + Math.cos(a) * r, y + Math.sin(a) * r, r * 0.75, 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = "#ffe27a";
    ctx.beginPath();
    ctx.arc(x, y, r * 0.55, 0, TAU);
    ctx.fill();
  }

  // the picnic blanket: gingham with a soft shadow and a scalloped hem
  const { x, y, w: bw, h: bh } = blanket;
  ctx.fillStyle = "rgba(20,60,20,0.25)";
  roundRectPath(ctx, x + 6, y + 10, bw, bh, 22);
  ctx.fill();
  ctx.save();
  roundRectPath(ctx, x, y, bw, bh, 22);
  ctx.clip();
  ctx.fillStyle = "#fff6ec";
  ctx.fillRect(x, y, bw, bh);
  const cell = Math.max(18, m * 0.04);
  ctx.fillStyle = "rgba(235,60,70,0.45)";
  for (let cx = x; cx < x + bw; cx += cell * 2) ctx.fillRect(cx, y, cell, bh);
  for (let cy = y; cy < y + bh; cy += cell * 2) ctx.fillRect(x, cy, bw, cell);
  const shade = ctx.createLinearGradient(0, y, 0, y + bh);
  shade.addColorStop(0, "rgba(255,255,255,0.25)");
  shade.addColorStop(1, "rgba(120,40,40,0.18)");
  ctx.fillStyle = shade;
  ctx.fillRect(x, y, bw, bh);
  ctx.restore();
  ctx.strokeStyle = "rgba(200,40,50,0.8)";
  ctx.lineWidth = 4;
  roundRectPath(ctx, x, y, bw, bh, 22);
  ctx.stroke();
}

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const k = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + k, y);
  ctx.arcTo(x + w, y, x + w, y + h, k);
  ctx.arcTo(x + w, y + h, x, y + h, k);
  ctx.arcTo(x, y + h, x, y, k);
  ctx.arcTo(x, y, x + w, y, k);
  ctx.closePath();
}

// --- the game ------------------------------------------------------------------------

function createCount(env: GameEnv, live: Live): CanvasGame {
  const L = countLevel(live.current.level);
  const round = planRound(live.current.level);
  let belly: Belly = { target: round.target, ask: round.ask, eaten: 0 };

  let w = 0;
  let h = 0;
  let snackR = 50;
  let slots: { x: number; y: number }[] = [];
  let blanket = { x: 0, y: 0, w: 0, h: 0 };
  const pose: MonsterPose = {
    x: 0,
    y: 0,
    r: 100,
    t: 0,
    mouth: 0,
    chew: 0,
    lookX: 0,
    lookY: 0.2,
    blink: 0,
    dance: 0,
    shake: 0,
    puff: 0,
    hue: 95,
  };

  let snacks: Snack[] = [];
  const refill: { slot: number; t: number }[] = [];
  const pops: Pop[] = [];
  const parts = new Particles(220);
  let tufts: Tuft[] = [];
  let bg: HTMLCanvasElement | null = null;
  let bgKey = "";

  let clock = 0;
  let asked = false;
  let idle = 0;
  let lastAsk = 0;
  let hintOn = false;
  let misses = 0;
  let struggled = false;
  let full = false;
  let fullT = 0;
  let reported = false;
  let shakeT = 0;
  let puffT = 0;
  let chewT = 0;
  let blinkIn = rand(2, 4);
  let blinkT = 0;
  let tickle = 0;
  let confettiIn = 0;
  let mouthV = 0;
  let signGlow = 0;

  function makeSnack(slot: number, spawn: boolean): Snack {
    const p = slots[slot] ?? { x: w / 2, y: h * 0.8 };
    return {
      kind: round.tray[slot],
      slot,
      state: spawn ? "spawn" : "tray",
      x: p.x,
      y: p.y,
      vx: 0,
      vy: 0,
      tx: p.x,
      ty: p.y,
      fx: p.x,
      fy: p.y,
      t: 0,
      pid: -1,
      downX: 0,
      downY: 0,
      lift: 0,
      scale: spawn ? 0 : 1,
      spin: 0,
    };
  }

  function layout() {
    const m = Math.min(w, h);
    snackR = clamp(m * 0.07, 46, 62);
    const n = round.tray.length;
    const land = w > h * 1.05;
    let area: { x: number; y: number; w: number; h: number };
    if (land) {
      pose.r = Math.min(h * 0.24, w * 0.16);
      pose.x = w * 0.7;
      pose.y = h * 0.88;
      area = { x: Math.max(40, w * 0.05), y: h * 0.3, w: w * 0.42, h: h * 0.7 - 120 };
    } else {
      pose.r = Math.min(w * 0.3, h * 0.17);
      pose.x = w / 2;
      pose.y = h * 0.6;
      area = { x: 20, y: h * 0.63, w: w - 40, h: h - 120 - h * 0.63 + snackR };
    }
    // As many columns as fit with a finger's gap between snacks; rows never
    // overlap, even if that means spilling a little past the area.
    const cols = clamp(Math.floor(area.w / (snackR * 2.15)), 1, n);
    const rows = Math.ceil(n / cols);
    const gap = Math.min(area.w / cols, snackR * 2.6);
    const stepY = clamp(area.h / rows, snackR * 2.05, snackR * 2.5);
    const top = area.y + (area.h - stepY * rows) / 2 + stepY / 2;
    slots = [];
    for (let i = 0; i < n; i++) {
      const row = Math.floor(i / cols);
      const inRow = row === rows - 1 ? n - row * cols : cols;
      const col = i - row * cols;
      const left = area.x + area.w / 2 - (gap * inRow) / 2 + gap / 2;
      slots.push({ x: left + col * gap, y: top + row * stepY });
    }
    // A target in a bottom corner would sit under the parent's lock: lift the row.
    for (const s of slots) {
      const inCorner = (s.x < 110 + snackR * 0.5 || s.x > w - 110 - snackR * 0.5) && s.y > h - 110 - snackR * 0.6;
      if (inCorner) s.y = h - 110 - snackR * 0.6;
    }
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const s of slots) {
      minX = Math.min(minX, s.x);
      minY = Math.min(minY, s.y);
      maxX = Math.max(maxX, s.x);
      maxY = Math.max(maxY, s.y);
    }
    const pad = snackR * 1.15;
    blanket = { x: minX - pad, y: minY - pad, w: maxX - minX + pad * 2, h: maxY - minY + pad * 2 };
    tufts = env.reduced
      ? []
      : Array.from({ length: 14 }, (_, i) => ({ x: hash(i + 300) * w, y: h * (0.66 + hash(i + 400) * 0.34), s: m * (0.025 + hash(i) * 0.02), ph: hash(i + 7) * TAU }));
  }

  function ensureBg(ctx: CanvasRenderingContext2D) {
    const dpr = Math.max(1, ctx.getTransform().a || 1);
    const key = `${w}x${h}@${dpr}`;
    if (key === bgKey) return;
    bgKey = key;
    bg = document.createElement("canvas");
    bg.width = Math.ceil(w * dpr);
    bg.height = Math.ceil(h * dpr);
    const g = bg.getContext("2d");
    if (g) {
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      paintMeadow(g, w, h, blanket);
    }
  }

  // --- rules -------------------------------------------------------------------

  function mouth() {
    return monsterMouth(pose);
  }

  function snapRadius() {
    return Math.max(pose.r * 1.0, snackR * 2);
  }

  function sendToMouth(s: Snack) {
    s.state = "fly";
    s.t = 0;
    s.fx = s.x;
    s.fy = s.y;
    s.pid = -1;
  }

  function burpBack(s: Snack) {
    s.state = "burp";
    s.t = 0;
    const m = mouth();
    s.fx = m.x;
    s.fy = m.y;
    s.x = m.x;
    s.y = m.y;
    s.scale = 0.6;
    burpSound();
    pose.puff = 0;
    parts.burst(m.x, m.y, { count: env.reduced ? 5 : 10, speed: [60, 160], size: [6, 12], life: [0.5, 0.9], hues: [95, 110, 80], shapes: ["dot"], gravity: -60, drag: 0.1 });
  }

  function eat(s: Snack) {
    const { belly: next, result } = feed(belly, s.kind);
    if (result.type === "count") {
      belly = next;
      s.state = "eaten";
      refill.push({ slot: s.slot, t: 0.55 });
      chewT = 0.7;
      idle = 0;
      hintOn = false;
      signGlow = 1;
      munchSound(result.n);
      say(`${numberWord(result.n)}!`, { rate: 1, pitch: 1.3 });
      pops.push({ n: result.n, t: 0 });
      const m = mouth();
      parts.burst(m.x, m.y, {
        count: env.reduced ? 6 : 12,
        speed: [80, 220],
        size: [2.5, 5],
        life: [0.4, 0.8],
        hues: s.kind === "cookie" ? [32, 28, 40] : s.kind === "apple" ? [0, 10, 50] : [350, 340, 120],
        shapes: ["dot", "confetti"],
        gravity: 600,
      });
      if (result.full) {
        full = true;
        fullT = 0;
      }
      return;
    }
    // Not this one: hold it in the cheeks a moment, then burp it back out.
    s.state = "held";
    s.t = 0;
    puffT = 0.35;
    if (result.type === "wrongKind") {
      misses++;
      shakeT = 0.5;
      nopeSound();
      if (!struggled && isStruggling(misses)) {
        struggled = true;
        live.current.onStruggle();
      }
    }
  }

  function snackAt(x: number, y: number): Snack | null {
    let best: Snack | null = null;
    let bestD = (snackR * 1.3) ** 2;
    for (const s of snacks) {
      if (s.state !== "tray" && s.state !== "spawn") continue;
      const d = (s.x - x) ** 2 + (s.y - y) ** 2;
      if (d < bestD) {
        bestD = d;
        best = s;
      }
    }
    return best;
  }

  function onMonster(x: number, y: number): boolean {
    const cx = pose.x;
    const cy = pose.y - pose.r * 1.15;
    return ((x - cx) / pose.r) ** 2 + ((y - cy) / (pose.r * 1.2)) ** 2 < 1;
  }

  /** The snack the hint points at: one the monster wants, sitting on the blanket. */
  function hintSnack(): Snack | null {
    for (const s of snacks) if (s.state === "tray" && (!belly.ask || s.kind === belly.ask)) return s;
    return null;
  }

  // --- drawing ---------------------------------------------------------------------

  function drawSnackSprite(ctx: CanvasRenderingContext2D, s: Snack, t: number) {
    if (s.state === "eaten" || s.state === "held") return;
    const bob = s.state === "tray" ? Math.sin(t * 2.2 + s.slot) * 3 : 0;
    const r = snackR * s.scale * (1 + s.lift * 0.14);
    // shadow on the blanket
    if (s.state !== "fly" && s.state !== "burp") {
      ctx.fillStyle = `rgba(60,20,20,${0.22 - s.lift * 0.08})`;
      ctx.beginPath();
      ctx.ellipse(s.x + s.lift * 10, s.y + snackR * 0.82 + s.lift * 18, r * 0.8, r * 0.22, 0, 0, TAU);
      ctx.fill();
    }
    ctx.save();
    ctx.translate(s.x, s.y + bob - s.lift * 10);
    ctx.rotate(s.spin + (s.state === "drag" ? clamp(s.vx / 2000, -0.35, 0.35) : 0));
    drawSnack(ctx, s.kind, 0, 0, r);
    ctx.restore();
  }

  function drawHint(ctx: CanvasRenderingContext2D, t: number) {
    const s = hintSnack();
    if (!s) return;
    const m = mouth();
    const k = (t * 0.7) % 1;
    const e = k < 0.75 ? k / 0.75 : 1;
    const cx = (s.x + m.x) / 2;
    const cy = Math.min(s.y, m.y) - pose.r * 0.8;
    // dotted path
    ctx.fillStyle = "rgba(255,255,255,0.75)";
    for (let i = 1; i < 12; i++) {
      const u = i / 12;
      const a = 1 - u;
      const x = a * a * s.x + 2 * a * u * cx + u * u * m.x;
      const y = a * a * s.y + 2 * a * u * cy + u * u * m.y;
      ctx.globalAlpha = 0.35 + 0.4 * Math.max(0, Math.sin(t * 6 - i * 0.6));
      ctx.beginPath();
      ctx.arc(x, y, 5, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    glow(ctx, s.x, s.y, snackR * 1.8, "rgba(255,236,120,0.9)", 0.5 + 0.4 * Math.sin(t * 5));
    // the ghost snack and a fingertip riding it
    const a = 1 - e;
    const gx = a * a * s.x + 2 * a * e * cx + e * e * m.x;
    const gy = a * a * s.y + 2 * a * e * cy + e * e * m.y;
    ctx.globalAlpha = k < 0.75 ? 0.55 : 0.55 * (1 - (k - 0.75) / 0.25);
    drawSnack(ctx, s.kind, gx, gy, snackR * 0.8);
    ctx.fillStyle = "rgba(255,255,255,0.9)";
    ctx.beginPath();
    ctx.arc(gx + snackR * 0.35, gy + snackR * 0.45, snackR * 0.28, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = "rgba(120,80,160,0.6)";
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  function drawPops(ctx: CanvasRenderingContext2D) {
    for (const p of pops) {
      const k = clamp(p.t / 0.9, 0, 1);
      const s = easeOutBack(clamp(p.t / 0.35, 0, 1));
      const size = pose.r * 0.95 * s;
      const x = pose.x + (w > h * 1.05 ? -pose.r * 1.55 : pose.r * 1.25);
      const y = pose.y - pose.r * 2.1 - k * pose.r * 0.4;
      ctx.save();
      ctx.globalAlpha = 1 - Math.max(0, (k - 0.6) / 0.4);
      glow(ctx, x, y, size * 0.9, "rgba(255,220,90,0.8)");
      ctx.font = `900 ${Math.max(10, size)}px ui-rounded, "Nunito", "Arial Rounded MT Bold", system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineWidth = size * 0.12;
      ctx.strokeStyle = "#b8560a";
      ctx.strokeText(String(p.n), x, y);
      ctx.fillStyle = "#fff4a8";
      ctx.fillText(String(p.n), x, y);
      ctx.restore();
    }
  }

  // --- the world ---------------------------------------------------------------------

  return {
    resize(nw, nh) {
      const first = w === 0;
      w = nw;
      h = nh;
      layout();
      if (first) snacks = round.tray.map((_, i) => makeSnack(i, true));
      for (const s of snacks) {
        if (s.state === "tray" || s.state === "spawn") {
          const p = slots[s.slot];
          if (p) {
            s.x = p.x;
            s.y = p.y;
          }
        }
      }
    },

    frame(ctx, dt, t) {
      const paused = live.current.paused;
      const g = paused ? 0 : dt;
      clock += g;
      pose.t = t;
      ensureBg(ctx);

      // --- the request ---
      if (!asked && clock > 0.6) {
        asked = true;
        lastAsk = clock;
        tummySound();
        window.setTimeout(() => say(askLine(belly.target, belly.ask)), 350);
      }
      if (!full) idle += g;
      if (!full && idle > HINT_AFTER) {
        hintOn = true;
        // Say the request again, but never nag: at most every twelve seconds.
        if (clock - lastAsk > 12) {
          lastAsk = clock;
          say(askLine(belly.target, belly.ask));
        }
      }

      // --- the win ---
      if (full) {
        fullT += g;
        if (fullT > 0.55 && fullT - g <= 0.55) danceSong();
        if (fullT > 0.55) {
          confettiIn -= g;
          if (confettiIn <= 0) {
            confettiIn = 0.25;
            parts.burst(pose.x + rand(-pose.r, pose.r), pose.y - pose.r * 2.4, {
              count: env.reduced ? 6 : 14,
              speed: [120, 320],
              size: [4, 8],
              life: [0.8, 1.4],
              shapes: ["confetti", "star", "heart"],
              gravity: 420,
              up: 200,
            });
          }
        }
        if (!reported && fullT > 2.1) {
          reported = true;
          live.current.onWin(countStars(misses));
        }
      }

      // --- refills ---
      for (let i = refill.length - 1; i >= 0; i--) {
        refill[i].t -= g;
        if (refill[i].t <= 0) {
          const slot = refill[i].slot;
          refill.splice(i, 1);
          snacks = snacks.filter((s) => !(s.slot === slot && s.state === "eaten"));
          snacks.push(makeSnack(slot, true));
          tone(rand(900, 1100), { type: "sine", duration: 0.08, gain: 0.05 });
        }
      }

      // --- snacks ---
      const m = mouth();
      let nearest = Infinity;
      let lookAtX = blanket.x + blanket.w / 2;
      let lookAtY = blanket.y + blanket.h / 2;
      let anyFlying = false;
      for (const s of snacks) {
        const home = slots[s.slot] ?? { x: s.x, y: s.y };
        switch (s.state) {
          case "spawn":
            s.t += g;
            s.scale = easeOutBack(clamp(s.t / 0.4, 0, 1));
            s.x = home.x;
            s.y = home.y;
            if (s.t >= 0.4) {
              s.state = "tray";
              s.scale = 1;
            }
            break;
          case "tray": {
            [s.x, s.vx] = spring(s.x, s.vx, home.x, g, 160, 14);
            [s.y, s.vy] = spring(s.y, s.vy, home.y, g, 160, 14);
            s.lift = Math.max(0, s.lift - g * 4);
            s.spin *= Math.pow(0.02, g);
            break;
          }
          case "drag": {
            // A slight lag: the snack is carried, not glued.
            [s.x, s.vx] = spring(s.x, s.vx, s.tx, g, 260, 20);
            [s.y, s.vy] = spring(s.y, s.vy, s.ty, g, 260, 20);
            s.lift = Math.min(1, s.lift + g * 6);
            const d = Math.hypot(s.x - m.x, s.y - m.y);
            if (d < nearest) {
              nearest = d;
              lookAtX = s.x;
              lookAtY = s.y;
            }
            break;
          }
          case "fly": {
            anyFlying = true;
            s.t += g;
            const p = clamp(s.t / FLY_TIME, 0, 1);
            const cx = (s.fx + m.x) / 2;
            const cy = Math.min(s.fy, m.y) - pose.r * 0.7;
            const a = 1 - p;
            s.x = a * a * s.fx + 2 * a * p * cx + p * p * m.x;
            s.y = a * a * s.fy + 2 * a * p * cy + p * p * m.y;
            s.scale = lerp(1.1, 0.55, p);
            s.spin += g * 6;
            lookAtX = s.x;
            lookAtY = s.y;
            nearest = 0;
            if (p >= 1) eat(s);
            break;
          }
          case "held":
            s.t += g;
            if (s.t >= 0.38) burpBack(s);
            break;
          case "burp": {
            s.t += g;
            const p = clamp(s.t / BURP_TIME, 0, 1);
            const cx = (s.fx + home.x) / 2 + (home.x < s.fx ? -pose.r * 0.4 : pose.r * 0.4);
            const cy = Math.min(s.fy, home.y) - pose.r * 1.1;
            const a = 1 - p;
            s.x = a * a * s.fx + 2 * a * p * cx + p * p * home.x;
            s.y = a * a * s.fy + 2 * a * p * cy + p * p * home.y;
            s.scale = lerp(0.6, 1, p);
            s.spin += g * 10 * (1 - p);
            if (p >= 1) {
              s.state = "tray";
              s.vx = 0;
              s.vy = 0;
              tone(520, { type: "sine", duration: 0.14, gain: 0.08 });
            }
            break;
          }
          case "eaten":
            break;
        }
      }

      // --- the monster ---
      chewT = Math.max(0, chewT - g);
      shakeT = Math.max(0, shakeT - g);
      puffT = Math.max(0, puffT - g);
      tickle = Math.max(0, tickle - g * 2);
      signGlow = Math.max(0, signGlow - g * 1.5);
      let mouthTarget = 0;
      if (anyFlying) mouthTarget = 1;
      else if (nearest < Infinity) mouthTarget = clamp(1.15 - nearest / (pose.r * 3.2), 0.2, 1);
      if (chewT > 0 || puffT > 0 || (full && fullT > 0.4)) mouthTarget = 0;
      [pose.mouth, mouthV] = spring(pose.mouth, mouthV, mouthTarget, g, 220, 16);
      pose.mouth = clamp(pose.mouth, 0, 1.1);
      pose.chew = full && fullT < 0.55 ? 1 : chewT > 0 ? Math.min(1, chewT / 0.3) : 0;
      pose.puff = puffT > 0 ? 1 : Math.max(0, pose.puff - g * 4);
      pose.shake = shakeT > 0 ? Math.min(1, shakeT / 0.2) : 0;
      pose.dance = full ? clamp((fullT - 0.5) / 0.3, 0, 1) : tickle * 0.4;
      // eyes follow the snack, or wander over the blanket
      const bx = pose.x;
      const by = pose.y - pose.r * 1.8;
      const lx = clamp((lookAtX - bx) / (pose.r * 2.5), -1, 1);
      const ly = clamp((lookAtY - by) / (pose.r * 2.5), -1, 1);
      pose.lookX += (lx - pose.lookX) * Math.min(1, dt * 10);
      pose.lookY += (ly - pose.lookY) * Math.min(1, dt * 10);
      blinkIn -= dt;
      if (blinkIn <= 0) {
        blinkT = 0.16;
        blinkIn = rand(2.2, 5);
      }
      blinkT = Math.max(0, blinkT - dt);
      pose.blink = blinkT > 0 ? Math.sin((blinkT / 0.16) * Math.PI) : 0;

      for (const p of pops) p.t += g;
      while (pops.length && pops[0].t > 0.9) pops.shift();
      parts.update(g);

      // --- draw ---
      if (bg) ctx.drawImage(bg, 0, 0, w, h);
      // swaying grass in front of the hills
      if (tufts.length) {
        ctx.strokeStyle = "rgba(40,120,40,0.85)";
        ctx.lineWidth = 3;
        ctx.lineCap = "round";
        ctx.beginPath();
        for (const tf of tufts) {
          const sway = Math.sin(t * 1.6 + tf.ph) * tf.s * 0.3;
          for (let k = -1; k <= 1; k++) {
            ctx.moveTo(tf.x + k * tf.s * 0.3, tf.y);
            ctx.quadraticCurveTo(tf.x + k * tf.s * 0.35, tf.y - tf.s * 0.6, tf.x + k * tf.s * 0.5 + sway, tf.y - tf.s * (1 - Math.abs(k) * 0.25));
          }
        }
        ctx.stroke();
      }
      drawMonster(ctx, pose, {
        n: belly.target,
        lit: belly.eaten,
        dots: L.dots,
        kind: belly.ask,
        glow: Math.max(signGlow, hintOn ? 0.5 + 0.5 * Math.sin(t * 4) : 0),
      });
      if (hintOn && !full && !snacks.some((s) => s.state === "drag" || s.state === "fly")) drawHint(ctx, t);
      for (const s of snacks) if (s.state !== "drag" && s.state !== "fly") drawSnackSprite(ctx, s, t);
      for (const s of snacks) if (s.state === "drag" || s.state === "fly") drawSnackSprite(ctx, s, t);
      drawPops(ctx);
      ctx.globalCompositeOperation = "lighter";
      parts.draw(ctx);
      ctx.globalCompositeOperation = "source-over";
    },

    down(p: GamePointer) {
      if (live.current.paused) return;
      const s = snackAt(p.x, p.y);
      if (s) {
        if (s.state === "spawn") {
          s.state = "tray";
          s.scale = 1;
        }
        s.state = "drag";
        s.pid = p.id;
        s.downX = p.x;
        s.downY = p.y;
        s.tx = p.x;
        s.ty = p.y - snackR * 0.25;
        pickupSound();
        parts.burst(s.x, s.y, { count: 6, speed: [40, 120], size: [2, 4], life: [0.3, 0.5], shapes: ["star"], gravity: 0 });
        return;
      }
      if (onMonster(p.x, p.y)) {
        tickle = 1;
        giggleSound();
        parts.burst(p.x, p.y, { count: 6, speed: [60, 160], size: [3, 6], life: [0.4, 0.8], shapes: ["heart"], hues: [340, 350, 10], gravity: -40 });
        return;
      }
      parts.burst(p.x, p.y, { count: 5, speed: [40, 120], size: [2, 4], life: [0.3, 0.6], shapes: ["star"], gravity: 0 });
      note(Math.floor(rand(0, 8)), { type: "sine", duration: 0.25, gain: 0.06 });
    },

    move(p: GamePointer) {
      for (const s of snacks) {
        if (s.state === "drag" && s.pid === p.id) {
          s.tx = p.x;
          s.ty = p.y - snackR * 0.25;
        }
      }
    },

    up(p: GamePointer) {
      for (const s of snacks) {
        if (s.state !== "drag" || s.pid !== p.id) continue;
        s.pid = -1;
        if (live.current.paused) {
          s.state = "tray";
          continue;
        }
        const m = mouth();
        const moved = Math.hypot(p.x - s.downX, p.y - s.downY);
        const tap = moved < 16 && p.held < 0.5;
        if (tap || Math.hypot(s.x - m.x, s.y - m.y) < snapRadius() || Math.hypot(p.x - m.x, p.y - m.y) < snapRadius()) {
          sendToMouth(s);
          tone(660, { type: "sine", duration: 0.2, gain: 0.08 });
        } else {
          s.state = "tray";
          boingSound();
        }
      }
    },
  };
}

export function CountFeed(props: ArcadeGameProps) {
  const live = useRef<ArcadeGameProps>(props);
  useEffect(() => {
    live.current = props;
  });
  return (
    <div className="bns-game">
      <GameCanvas create={(env) => createCount(env, live)} />
    </div>
  );
}

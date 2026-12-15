"use client";

// ---------------------------------------------------------------------------
// Turbo Track — a real-feeling racer for 3–6 year olds.
//
// The road is the classic arcade pseudo-3D: a long list of short segments,
// each projected toward the viewer, so the road rushes at you, bends left and
// right, and the scenery flies past at the sides. It is drawn far-to-near in
// one pass (the road is flat, so nothing has to be clipped) with the roadside
// sprites painted into the same pass, which keeps it at 60 fps on a cheap
// tablet without WebGL.
//
// Decisions that make it work for a small child:
//   - The car drives itself. The only skill is steering, and steering is
//     "put your finger where you want the car" — the car springs to under the
//     finger, from anywhere on the screen, so a child never has to find a
//     button or hold the car itself.
//   - Nothing can be lost. A cone, a puddle or a sleepy turtle makes the car
//     spin round once and slow down for a moment, with a boing and dizzy stars
//     — funny, never a crash, no lives, no timer. The flag always arrives.
//   - Stars come in trails down one lane, because following a path is far
//     easier at four than hitting a dot. On the very first race the stars even
//     lean toward the car.
//   - A start gantry counts in with lights (red, red, red, GREEN) instead of
//     numbers — the child reads the lights, not the digits.
//   - The child is IN the car: their own face (or their drawn character) peeks
//     over the rear deck, and it laughs on a boost and goes "wow" on a spin.
//
// Levels (from turbo.ts): longer, faster, curvier tracks with more in the
// way; puddles at 2, turtles crossing at 3, a friendly teddy in a rival car
// at 4 (beat it to the flag for the full three stars), a fork in the road at 7
// (stars down the left, a boost down the right). The world is the newest
// track unlocked (meadow, beach, candy, snow, jungle, space), the car the best
// car unlocked.
// ---------------------------------------------------------------------------

import { useEffect, useRef } from "react";
import type { ArcadeGameProps } from "../arcade/types";
import { GameCanvas, type CanvasGame, type GameEnv, type GamePointer } from "./GameCanvas";
import { Particles, TAU, clamp, drawTwinkles, glow, hsl, makeTwinkles, rand, spring, star, type Twinkle } from "@/lib/baby-no-scroll/fx";
import { audio, cheer, noise, note, say, tone } from "@/lib/baby-no-scroll/audio";
import { drawCharacter } from "@/lib/baby-no-scroll/character";
import { getKid, getPhoto, getProgress } from "@/lib/baby-no-scroll/kidStore";
import type { CarId, TrackId } from "@/lib/baby-no-scroll/cosmetics";
import type { Look } from "@/lib/baby-no-scroll/kid";
import { drawRearCar } from "@/lib/baby-no-scroll/posters/turbo";
import {
  FORK_HALF,
  SEG_LEN,
  SPLIT_GAP,
  buildTrack,
  gapHalf,
  inGap,
  isObstacle,
  pickCar,
  pickTrack,
  starsFor,
  touches,
  turboLevel,
  xRange,
  type ItemKind,
  type RivalResult,
} from "@/lib/baby-no-scroll/games/turbo";

// --- the worlds -------------------------------------------------------------------

type DecorKind =
  | "tree" | "pine" | "house" | "bush"
  | "palm" | "hut" | "umbrella"
  | "lollipop" | "cane" | "cupcake" | "gumdrop"
  | "snowpine" | "snowman" | "snowhouse"
  | "jungletree" | "fern" | "junglehut" | "banana"
  | "crystal" | "mushroom" | "rocket" | "beacon";

type FarKind = "mountains" | "sea" | "candy" | "snow" | "jungle" | "space";

interface World {
  sky: readonly [string, string, string];
  fog: string;
  night: boolean;
  sun: string;
  far: string;
  farKind: FarKind;
  mid: string;
  grass: readonly [string, string];
  rumble: readonly [string, string];
  road: readonly [string, string];
  lane: string;
  /** Neon edge lines (space). */
  neon: boolean;
  decor: readonly [DecorKind, DecorKind, DecorKind, DecorKind];
}

const WORLDS: Record<TrackId, World> = {
  meadow: {
    sky: ["#2f7dff", "#8cc8ff", "#e4f6ff"], fog: "#d4edff", night: false, sun: "#fff3a6",
    far: "#8aa3dc", farKind: "mountains", mid: "#5cb85a",
    grass: ["#64c556", "#58b84b"], rumble: ["#ff4d4d", "#ffffff"], road: ["#6d6f80", "#67697a"], lane: "#ffffff",
    neon: false, decor: ["tree", "house", "bush", "pine"],
  },
  beach: {
    sky: ["#1f95ff", "#7fd4ff", "#fff1c9"], fog: "#fbe9c6", night: false, sun: "#fff6c2",
    far: "#1ea6d6", farKind: "sea", mid: "#f1d28a",
    grass: ["#f6dc9b", "#eed08a"], rumble: ["#ff7a3d", "#ffffff"], road: ["#787a8c", "#717386"], lane: "#ffffff",
    neon: false, decor: ["palm", "hut", "umbrella", "palm"],
  },
  candy: {
    sky: ["#ff7fc8", "#ffc0e4", "#fff2f9"], fog: "#ffe2f2", night: false, sun: "#fff7d6",
    far: "#e78ad2", farKind: "candy", mid: "#ffaed6",
    grass: ["#a9f0c9", "#98e6bc"], rumble: ["#ff4fa3", "#ffffff"], road: ["#8a5a44", "#80523e"], lane: "#ffe9f5",
    neon: false, decor: ["lollipop", "cane", "cupcake", "gumdrop"],
  },
  snow: {
    sky: ["#5d9de6", "#b6dafe", "#eff8ff"], fog: "#e8f3ff", night: false, sun: "#fffbe6",
    far: "#93acd2", farKind: "snow", mid: "#e4eefb",
    grass: ["#f6faff", "#e7f0fb"], rumble: ["#3d8bff", "#ffffff"], road: ["#6a7488", "#636d80"], lane: "#ffffff",
    neon: false, decor: ["snowpine", "snowman", "snowhouse", "snowpine"],
  },
  jungle: {
    sky: ["#2fae9c", "#97dfb0", "#f1ffd2"], fog: "#d6f3c6", night: false, sun: "#fff2a0",
    far: "#2e7656", farKind: "jungle", mid: "#3c9848",
    grass: ["#41af4b", "#37a242"], rumble: ["#ffb800", "#2c2c2c"], road: ["#8a6a4a", "#80603f"], lane: "#f7e2b8",
    neon: false, decor: ["jungletree", "fern", "junglehut", "banana"],
  },
  space: {
    sky: ["#070420", "#24105a", "#5a2a8a"], fog: "#3b1d6c", night: true, sun: "#d9c8ff",
    far: "#47287e", farKind: "space", mid: "#2a1955",
    grass: ["#1c1339", "#22184b"], rumble: ["#00e5ff", "#ff3df0"], road: ["#2a2550", "#25204a"], lane: "#7af7ff",
    neon: true, decor: ["crystal", "mushroom", "rocket", "beacon"],
  },
};

// --- tuning -------------------------------------------------------------------------

/** Segments drawn ahead. */
const DRAW = 118;
/** The car sits this many world units in front of the camera. */
const PLAYER_Z = SEG_LEN * 3.5;
/** Road units of sideways shift per segment² of curve — how hard bends look. */
const CURVE_K = 0.004;
/** Seconds of start lights before the car rolls. */
const START_DELAY = 1.6;
const BOOST_TIME = 1.7;

interface LiveItem {
  seg: number;
  x: number;
  baseX: number;
  kind: ItemKind;
  gone: boolean;
  hit: boolean;
  phase: number;
  /** Screen position from the last draw, for the hint. */
  sx: number;
  sy: number;
  sr: number;
}

interface Flyer {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vr: number;
  life: number;
  size: number;
}

const RIVAL_LOOK: Look = { base: "bear", outfit: "racer", hat: "cap", accessory: "none", skin: 1 };

type LiveProps = { current: ArcadeGameProps };

// --- sound ----------------------------------------------------------------------------

function sweep(from: number, to: number, dur: number, gain: number, type: OscillatorType = "sine") {
  const a = audio();
  if (!a) return;
  const t = a.ctx.currentTime;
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
  star(combo: number) {
    note(5 + (combo % 7), { type: "triangle", duration: 0.55, gain: 0.24, reverb: 0.45 });
    tone(1760 + (combo % 7) * 120, { type: "sine", duration: 0.25, gain: 0.06, delay: 0.04 });
  },
  coin() {
    tone(988, { type: "square", duration: 0.09, gain: 0.06, reverb: 0.1 });
    tone(1319, { type: "square", duration: 0.28, gain: 0.06, reverb: 0.2, delay: 0.07 });
  },
  boost() {
    noise(0.8, 2400, 0.22, "bandpass");
    sweep(180, 1100, 0.7, 0.14, "sawtooth");
    sweep(360, 1600, 0.6, 0.06, "sine");
  },
  bump() {
    sweep(520, 140, 0.45, 0.22, "sine");
    noise(0.08, 900, 0.18);
    tone(330, { type: "triangle", duration: 0.3, gain: 0.08, delay: 0.25 });
  },
  splash() {
    noise(0.4, 1600, 0.3);
    sweep(900, 260, 0.25, 0.07, "sine");
  },
  horn() {
    tone(523.25, { type: "square", duration: 0.12, gain: 0.07, reverb: 0.1 });
    tone(659.25, { type: "square", duration: 0.16, gain: 0.07, reverb: 0.1, delay: 0.16 });
  },
  light(go: boolean) {
    tone(go ? 880 : 440, { type: "sine", duration: go ? 0.6 : 0.25, gain: 0.22, reverb: 0.2 });
  },
  rumble() {
    noise(0.06, 260, 0.14);
  },
  finish() {
    cheer(5);
    [0, 2, 4, 7, 9].forEach((s, i) => note(s + 3, { type: "triangle", duration: 0.8, gain: 0.18, reverb: 0.5, delay: 0.1 + i * 0.1 }));
  },
};

/** A soft engine hum that follows the speed. Made on the first touch (audio needs a gesture). */
class Engine {
  private osc: OscillatorNode | null = null;
  private sub: OscillatorNode | null = null;
  private gain: GainNode | null = null;
  start() {
    if (this.osc) return;
    const a = audio();
    if (!a) return;
    const t = a.ctx.currentTime;
    this.osc = a.ctx.createOscillator();
    this.osc.type = "sawtooth";
    this.osc.frequency.value = 60;
    this.sub = a.ctx.createOscillator();
    this.sub.type = "triangle";
    this.sub.frequency.value = 30;
    const lp = a.ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 420;
    this.gain = a.ctx.createGain();
    this.gain.gain.setValueAtTime(0.0001, t);
    this.gain.gain.linearRampToValueAtTime(0.05, t + 0.6);
    this.osc.connect(lp);
    this.sub.connect(lp);
    lp.connect(this.gain).connect(a.out);
    this.osc.start(t);
    this.sub.start(t);
  }
  set(speedFrac: number, boost: number, on: boolean) {
    const a = audio();
    if (!a || !this.osc || !this.sub || !this.gain) return;
    const t = a.ctx.currentTime;
    const f = 52 + 80 * speedFrac + boost * 40;
    this.osc.frequency.setTargetAtTime(f, t, 0.12);
    this.sub.frequency.setTargetAtTime(f / 2, t, 0.12);
    this.gain.gain.setTargetAtTime(on ? 0.035 + 0.03 * speedFrac : 0.0001, t, 0.15);
  }
  stop() {
    const a = audio();
    if (a && this.gain) this.gain.gain.setTargetAtTime(0.0001, a.ctx.currentTime, 0.05);
    const o = this.osc;
    const s = this.sub;
    window.setTimeout(() => {
      try {
        o?.stop();
        s?.stop();
      } catch {}
    }, 300);
    this.osc = null;
    this.sub = null;
  }
}

// --- scenery painters (x, y = ground point, s = px per road unit) ---------------------

function shadow(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number) {
  ctx.fillStyle = "rgba(0,0,0,0.18)";
  ctx.beginPath();
  ctx.ellipse(x, y, rx, rx * 0.22, 0, 0, TAU);
  ctx.fill();
}

function blob(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, c: string) {
  ctx.fillStyle = c;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
}

function paintDecor(ctx: CanvasRenderingContext2D, kind: DecorKind, x: number, y: number, s: number, t: number, v: number) {
  switch (kind) {
    case "tree": {
      shadow(ctx, x, y, s * 0.7);
      ctx.fillStyle = "#7a4a28";
      ctx.fillRect(x - s * 0.1, y - s * 1.1, s * 0.2, s * 1.1);
      blob(ctx, x, y - s * 1.55, s * 0.75, "#2f8a3a");
      blob(ctx, x - s * 0.45, y - s * 1.25, s * 0.5, "#3a9a40");
      blob(ctx, x + s * 0.45, y - s * 1.3, s * 0.52, "#3a9a40");
      blob(ctx, x - s * 0.2, y - s * 1.8, s * 0.42, "#6cc552");
      blob(ctx, x - s * 0.3, y - s * 1.9, s * 0.16, "rgba(255,255,255,0.25)");
      if (v % 2 === 0) {
        blob(ctx, x + s * 0.3, y - s * 1.4, s * 0.09, "#ff4a4a");
        blob(ctx, x - s * 0.4, y - s * 1.2, s * 0.09, "#ff4a4a");
      }
      break;
    }
    case "pine":
    case "snowpine": {
      shadow(ctx, x, y, s * 0.6);
      ctx.fillStyle = "#6b4325";
      ctx.fillRect(x - s * 0.09, y - s * 0.45, s * 0.18, s * 0.45);
      const snow = kind === "snowpine";
      for (let i = 0; i < 3; i++) {
        const by = y - s * (0.35 + i * 0.6);
        const bw = s * (0.85 - i * 0.2);
        ctx.fillStyle = i % 2 ? "#2f7a44" : "#2a6e3d";
        ctx.beginPath();
        ctx.moveTo(x - bw, by);
        ctx.lineTo(x + bw, by);
        ctx.lineTo(x, by - s * 0.95);
        ctx.closePath();
        ctx.fill();
        if (snow) {
          ctx.fillStyle = "#ffffff";
          ctx.beginPath();
          ctx.moveTo(x - bw * 0.45, by - s * 0.5);
          ctx.quadraticCurveTo(x, by - s * 0.35, x + bw * 0.45, by - s * 0.5);
          ctx.lineTo(x, by - s * 0.95);
          ctx.closePath();
          ctx.fill();
        }
      }
      break;
    }
    case "house":
    case "snowhouse":
    case "hut":
    case "junglehut": {
      const wide = s * 1.5;
      const tall = s * 0.95;
      shadow(ctx, x, y, wide * 0.65);
      const wall = kind === "hut" ? hsl(190 + v * 40, 70, 70) : kind === "junglehut" ? "#c98d4e" : kind === "snowhouse" ? "#e5a37a" : hsl(20 + v * 25, 75, 72);
      ctx.fillStyle = wall;
      ctx.fillRect(x - wide / 2, y - tall, wide, tall);
      if (kind === "hut") {
        ctx.fillStyle = "rgba(255,255,255,0.6)";
        for (let i = 0; i < 4; i++) ctx.fillRect(x - wide / 2 + (i * 2 + 0.5) * (wide / 8), y - tall, wide / 8, tall);
      }
      const roof = kind === "junglehut" ? "#e6c36a" : kind === "hut" ? "#ff6b5a" : hsl(355 - v * 12, 70, 48);
      ctx.fillStyle = roof;
      ctx.beginPath();
      ctx.moveTo(x - wide * 0.62, y - tall);
      ctx.lineTo(x + wide * 0.62, y - tall);
      ctx.lineTo(x, y - tall - s * 0.75);
      ctx.closePath();
      ctx.fill();
      if (kind === "snowhouse") {
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.moveTo(x - wide * 0.64, y - tall + s * 0.02);
        ctx.quadraticCurveTo(x, y - tall - s * 0.25, x + wide * 0.64, y - tall + s * 0.02);
        ctx.lineTo(x, y - tall - s * 0.78);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = "#5a3a22";
      ctx.fillRect(x - s * 0.15, y - s * 0.5, s * 0.3, s * 0.5);
      ctx.fillStyle = "#ffe28a";
      ctx.fillRect(x + wide * 0.18, y - tall * 0.75, s * 0.26, s * 0.24);
      ctx.fillRect(x - wide * 0.18 - s * 0.26, y - tall * 0.75, s * 0.26, s * 0.24);
      break;
    }
    case "bush":
    case "fern": {
      shadow(ctx, x, y, s * 0.6);
      if (kind === "fern") {
        ctx.fillStyle = "#2f9a3e";
        for (let i = 0; i < 7; i++) {
          const a = -Math.PI / 2 + (i - 3) * 0.32 + Math.sin(t * 1.5 + i) * 0.04;
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(a + Math.PI / 2);
          ctx.beginPath();
          ctx.ellipse(0, -s * 0.55, s * 0.13, s * 0.6, 0, 0, TAU);
          ctx.fill();
          ctx.restore();
        }
      } else {
        blob(ctx, x - s * 0.35, y - s * 0.3, s * 0.35, "#3d9e42");
        blob(ctx, x + s * 0.35, y - s * 0.3, s * 0.35, "#3d9e42");
        blob(ctx, x, y - s * 0.5, s * 0.42, "#4fb24e");
        const hue = [330, 48, 280, 10][v % 4];
        for (let i = 0; i < 5; i++) blob(ctx, x + Math.cos(i * 2.4) * s * 0.4, y - s * 0.45 + Math.sin(i * 2.4) * s * 0.22, s * 0.08, hsl(hue, 95, 70));
      }
      break;
    }
    case "palm":
    case "banana": {
      shadow(ctx, x, y, s * 0.6);
      const lean = (v % 2 ? 1 : -1) * s * 0.35;
      ctx.strokeStyle = "#a4733f";
      ctx.lineWidth = s * 0.18;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + lean * 0.2, y - s * 1.2, x + lean, y - s * 2.2);
      ctx.stroke();
      const tx = x + lean;
      const ty = y - s * 2.2;
      ctx.fillStyle = kind === "banana" ? "#3fae4a" : "#2f9a4a";
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU + Math.sin(t * 1.2 + i) * 0.05;
        ctx.save();
        ctx.translate(tx, ty);
        ctx.rotate(a);
        ctx.beginPath();
        ctx.ellipse(s * 0.5, s * 0.08, s * 0.55, s * 0.13, 0.35, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
      if (kind === "banana") {
        for (let i = 0; i < 3; i++) blob(ctx, tx + (i - 1) * s * 0.12, ty + s * 0.2, s * 0.1, "#ffd93a");
      } else {
        blob(ctx, tx - s * 0.08, ty + s * 0.1, s * 0.09, "#6b4325");
        blob(ctx, tx + s * 0.1, ty + s * 0.12, s * 0.09, "#6b4325");
      }
      break;
    }
    case "umbrella": {
      shadow(ctx, x, y, s * 0.7);
      ctx.fillStyle = hsl(10 + v * 50, 90, 62);
      ctx.fillRect(x - s * 0.5, y - s * 0.12, s * 1.0, s * 0.12);
      ctx.fillStyle = "#e9e2d2";
      ctx.fillRect(x - s * 0.04, y - s * 1.4, s * 0.08, s * 1.4);
      for (let i = 0; i < 6; i++) {
        ctx.fillStyle = i % 2 ? "#ffffff" : hsl(350 + v * 40, 90, 58);
        ctx.beginPath();
        ctx.moveTo(x, y - s * 1.55);
        const a0 = Math.PI + (i / 6) * Math.PI;
        const a1 = Math.PI + ((i + 1) / 6) * Math.PI;
        ctx.lineTo(x + Math.cos(a0) * s * 0.9, y - s * 1.3 + Math.sin(a0) * s * 0.05);
        ctx.lineTo(x + Math.cos(a1) * s * 0.9, y - s * 1.3 + Math.sin(a1) * s * 0.05);
        ctx.closePath();
        ctx.fill();
      }
      break;
    }
    case "lollipop": {
      shadow(ctx, x, y, s * 0.4);
      ctx.fillStyle = "#fff6ee";
      ctx.fillRect(x - s * 0.05, y - s * 1.6, s * 0.1, s * 1.6);
      const r = s * 0.55;
      const cy = y - s * 1.9;
      blob(ctx, x, cy, r, hsl(320 + v * 30, 90, 66));
      ctx.strokeStyle = "rgba(255,255,255,0.85)";
      ctx.lineWidth = r * 0.16;
      ctx.beginPath();
      for (let a = 0; a < TAU * 2.2; a += 0.3) {
        const rr = (a / (TAU * 2.2)) * r * 0.85;
        const px = x + Math.cos(a + t) * rr;
        const py = cy + Math.sin(a + t) * rr;
        if (a === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      break;
    }
    case "cane": {
      shadow(ctx, x, y, s * 0.35);
      ctx.lineCap = "round";
      ctx.lineWidth = s * 0.22;
      ctx.strokeStyle = "#ffffff";
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y - s * 1.8);
      ctx.arc(x + s * 0.35, y - s * 1.8, s * 0.35, Math.PI, 0);
      ctx.stroke();
      ctx.strokeStyle = "#ff3b5c";
      ctx.lineWidth = s * 0.08;
      for (let i = 0; i < 6; i++) {
        const yy = y - s * (0.15 + i * 0.3);
        ctx.beginPath();
        ctx.moveTo(x - s * 0.1, yy + s * 0.06);
        ctx.lineTo(x + s * 0.1, yy - s * 0.06);
        ctx.stroke();
      }
      break;
    }
    case "cupcake": {
      const wide = s * 1.4;
      shadow(ctx, x, y, wide * 0.6);
      ctx.fillStyle = hsl(195 + v * 30, 75, 70);
      ctx.beginPath();
      ctx.moveTo(x - wide * 0.42, y);
      ctx.lineTo(x + wide * 0.42, y);
      ctx.lineTo(x + wide * 0.52, y - s * 0.8);
      ctx.lineTo(x - wide * 0.52, y - s * 0.8);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.35)";
      for (let i = -2; i <= 2; i++) ctx.fillRect(x + i * wide * 0.17 - s * 0.03, y - s * 0.8, s * 0.06, s * 0.8);
      blob(ctx, x - wide * 0.3, y - s * 0.95, s * 0.38, "#fff0f6");
      blob(ctx, x + wide * 0.3, y - s * 0.95, s * 0.38, "#fff0f6");
      blob(ctx, x, y - s * 1.2, s * 0.5, "#ffd6ea");
      blob(ctx, x, y - s * 1.75, s * 0.15, "#ff2a4a");
      ctx.fillStyle = "#7a4a2a";
      ctx.fillRect(x - s * 0.14, y - s * 0.45, s * 0.28, s * 0.45);
      break;
    }
    case "gumdrop": {
      shadow(ctx, x, y, s * 0.55);
      ctx.fillStyle = hsl([140, 48, 280, 10][v % 4], 85, 62);
      ctx.beginPath();
      ctx.moveTo(x - s * 0.55, y);
      ctx.quadraticCurveTo(x - s * 0.55, y - s * 1.0, x, y - s * 1.0);
      ctx.quadraticCurveTo(x + s * 0.55, y - s * 1.0, x + s * 0.55, y);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.7)";
      for (let i = 0; i < 6; i++) blob(ctx, x + Math.cos(i * 1.9) * s * 0.3, y - s * 0.45 + Math.sin(i * 2.7) * s * 0.25, s * 0.04, "rgba(255,255,255,0.7)");
      blob(ctx, x - s * 0.2, y - s * 0.75, s * 0.1, "rgba(255,255,255,0.55)");
      break;
    }
    case "snowman": {
      shadow(ctx, x, y, s * 0.5);
      blob(ctx, x, y - s * 0.4, s * 0.45, "#ffffff");
      blob(ctx, x, y - s * 1.05, s * 0.34, "#f7fbff");
      blob(ctx, x, y - s * 1.55, s * 0.26, "#ffffff");
      blob(ctx, x - s * 0.09, y - s * 1.6, s * 0.04, "#1d1d24");
      blob(ctx, x + s * 0.09, y - s * 1.6, s * 0.04, "#1d1d24");
      ctx.fillStyle = "#ff8a1f";
      ctx.beginPath();
      ctx.moveTo(x, y - s * 1.55);
      ctx.lineTo(x + s * 0.3, y - s * 1.5);
      ctx.lineTo(x, y - s * 1.48);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = hsl(v * 90, 80, 55);
      ctx.fillRect(x - s * 0.3, y - s * 1.33, s * 0.6, s * 0.1);
      break;
    }
    case "jungletree": {
      shadow(ctx, x, y, s * 0.8);
      ctx.fillStyle = "#6a4a2a";
      ctx.fillRect(x - s * 0.13, y - s * 2.4, s * 0.26, s * 2.4);
      ctx.fillStyle = "#1f7a3a";
      for (let i = 0; i < 7; i++) {
        const a = -Math.PI / 2 + (i - 3) * 0.45;
        ctx.save();
        ctx.translate(x, y - s * 2.4);
        ctx.rotate(a + Math.PI / 2 + Math.sin(t + i) * 0.04);
        ctx.beginPath();
        ctx.ellipse(0, -s * 0.7, s * 0.28, s * 0.8, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
      blob(ctx, x, y - s * 2.5, s * 0.45, "#2f9a4a");
      if (v % 2) blob(ctx, x + s * 0.2, y - s * 1.6, s * 0.12, "#ff5aa0");
      break;
    }
    case "crystal": {
      const hue = [190, 300, 160, 260][v % 4];
      glow(ctx, x, y - s * 0.7, s * 1.3, hsl(hue, 100, 60, 0.45));
      for (let i = -1; i <= 1; i++) {
        const hh = s * (1.5 - Math.abs(i) * 0.5);
        ctx.fillStyle = hsl(hue, 90, 60 + i * 8);
        ctx.beginPath();
        ctx.moveTo(x + i * s * 0.3 - s * 0.16, y);
        ctx.lineTo(x + i * s * 0.42, y - hh);
        ctx.lineTo(x + i * s * 0.3 + s * 0.16, y);
        ctx.closePath();
        ctx.fill();
      }
      break;
    }
    case "mushroom": {
      const hue = [300, 180, 120, 40][v % 4];
      glow(ctx, x, y - s * 1.1, s * 1.1, hsl(hue, 100, 60, 0.4));
      ctx.fillStyle = "#e9dcff";
      ctx.fillRect(x - s * 0.12, y - s * 1.0, s * 0.24, s * 1.0);
      ctx.fillStyle = hsl(hue, 90, 58);
      ctx.beginPath();
      ctx.ellipse(x, y - s * 1.0, s * 0.7, s * 0.42, 0, Math.PI, TAU);
      ctx.fill();
      for (let i = 0; i < 3; i++) blob(ctx, x + (i - 1) * s * 0.3, y - s * 1.2, s * 0.08, "rgba(255,255,255,0.85)");
      break;
    }
    case "rocket": {
      shadow(ctx, x, y, s * 0.5);
      ctx.fillStyle = "#eef2ff";
      ctx.beginPath();
      ctx.moveTo(x - s * 0.25, y - s * 0.3);
      ctx.lineTo(x + s * 0.25, y - s * 0.3);
      ctx.lineTo(x + s * 0.25, y - s * 1.4);
      ctx.quadraticCurveTo(x, y - s * 2.1, x - s * 0.25, y - s * 1.4);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#ff3d6a";
      ctx.beginPath();
      ctx.moveTo(x - s * 0.25, y - s * 0.3);
      ctx.lineTo(x - s * 0.5, y);
      ctx.lineTo(x - s * 0.25, y - s * 0.75);
      ctx.moveTo(x + s * 0.25, y - s * 0.3);
      ctx.lineTo(x + s * 0.5, y);
      ctx.lineTo(x + s * 0.25, y - s * 0.75);
      ctx.fill();
      blob(ctx, x, y - s * 1.2, s * 0.13, "#58d6ff");
      break;
    }
    case "beacon": {
      ctx.fillStyle = "#8f86c9";
      ctx.fillRect(x - s * 0.05, y - s * 1.6, s * 0.1, s * 1.6);
      const on = 0.5 + 0.5 * Math.sin(t * 3 + v);
      glow(ctx, x, y - s * 1.7, s * 0.9, hsl(180 + v * 40, 100, 65, 0.5 + on * 0.4));
      blob(ctx, x, y - s * 1.7, s * 0.2, hsl(180 + v * 40, 100, 80));
      break;
    }
  }
}

// --- background layers (pre-rendered once per size; tile seamlessly) ---------------

function makeLayer(width: number, height: number, paint: (g: CanvasRenderingContext2D, w: number, h: number) => void): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = Math.max(2, Math.round(width));
  c.height = Math.max(2, Math.round(height));
  const g = c.getContext("2d");
  if (g) paint(g, c.width, c.height);
  return c;
}

/** A periodic ridge: integer harmonics so the left edge meets the right edge. */
function ridgePath(g: CanvasRenderingContext2D, w: number, h: number, amps: readonly number[], phase: number, base: number) {
  g.beginPath();
  g.moveTo(0, h);
  for (let x = 0; x <= w; x += 4) {
    let y = 0;
    amps.forEach((a, i) => {
      y += a * Math.sin(((x / w) * (i + 1) * 2 + phase * (i + 1)) * Math.PI);
    });
    g.lineTo(x, base - y * h);
  }
  g.lineTo(w, h);
  g.closePath();
}

function paintFar(world: World, g: CanvasRenderingContext2D, w: number, h: number) {
  const k = world.farKind;
  if (k === "sea") {
    // A distant island, then the sea to the horizon.
    ridgePath(g, w, h, [0, 0, 0.18, 0.08], 0.3, h * 0.78);
    g.fillStyle = "#58b98a";
    g.fill();
    const sea = g.createLinearGradient(0, h * 0.7, 0, h);
    sea.addColorStop(0, "#36b8e8");
    sea.addColorStop(1, "#1680b8");
    g.fillStyle = sea;
    g.fillRect(0, h * 0.78, w, h * 0.22);
    g.fillStyle = "rgba(255,255,255,0.7)";
    for (let i = 0; i < 40; i++) g.fillRect(((i * 97) % w) | 0, h * (0.82 + ((i * 37) % 17) / 100), 10 + (i % 4) * 6, 2);
    return;
  }
  if (k === "space") {
    ridgePath(g, w, h, [0.12, 0.06, 0.08, 0.03], 0.2, h * 0.72);
    g.fillStyle = world.far;
    g.fill();
    g.fillStyle = "rgba(160,120,255,0.35)";
    for (let i = 0; i < 9; i++) {
      g.beginPath();
      g.ellipse(((i * 211) % w) | 0, h * 0.85, 18 + (i % 3) * 10, 5, 0, 0, TAU);
      g.fill();
    }
    return;
  }
  const amps = k === "candy" ? [0.14, 0.0, 0.1, 0.05] : k === "jungle" ? [0.08, 0.05, 0.06, 0.07] : [0.18, 0.1, 0.12, 0.05];
  ridgePath(g, w, h, amps, 0.15, h * 0.55);
  g.fillStyle = world.far;
  g.fill();
  if (k === "snow" || k === "mountains" || k === "candy") {
    // Snow (or cream) caps: the same ridge, clipped to its top band.
    g.save();
    ridgePath(g, w, h, amps, 0.15, h * 0.55);
    g.clip();
    g.fillStyle = k === "candy" ? "#fff3fa" : "#ffffff";
    g.globalAlpha = k === "mountains" ? 0.75 : 0.95;
    g.fillRect(0, 0, w, h * 0.32);
    g.restore();
    g.globalAlpha = 1;
  }
  // A darker second ridge in front.
  ridgePath(g, w, h, amps.map((a) => a * 0.6), 0.65, h * 0.8);
  g.fillStyle = "rgba(0,0,30,0.16)";
  g.fill();
}

function paintMid(world: World, g: CanvasRenderingContext2D, w: number, h: number) {
  ridgePath(g, w, h, [0.1, 0.12, 0.04], 0.4, h * 0.6);
  g.fillStyle = world.mid;
  g.fill();
  ridgePath(g, w, h, [0.06, 0.08, 0.05], 0.9, h * 0.8);
  g.fillStyle = "rgba(0,0,0,0.08)";
  g.fill();
  if (world.farKind === "candy") {
    g.fillStyle = "rgba(255,255,255,0.6)";
    for (let i = 0; i < 30; i++) {
      g.beginPath();
      g.arc((i * 131) % w, h * (0.75 + ((i * 7) % 20) / 100), 3, 0, TAU);
      g.fill();
    }
  }
}

// --- the game ----------------------------------------------------------------------------

function createTurbo(env: GameEnv, live: LiveProps): CanvasGame {
  const startProps = live.current;
  const cfg = turboLevel(startProps.level);
  const stars0 = getProgress().stars;
  const trackId = pickTrack(stars0, cfg.level);
  const world = WORLDS[trackId];
  const carId: CarId = pickCar(stars0);
  const rivalKind: CarId = carId === "red-racer" ? "bubble-car" : "red-racer";
  const track = buildTrack(cfg, Math.floor(Math.random() * 1e9));
  const motion = env.reduced ? 0.5 : 1;

  // Items, with per-segment lookups so the draw pass does not search.
  const items: LiveItem[] = track.items.map((it) => ({
    ...it,
    baseX: it.x,
    gone: false,
    hit: false,
    phase: rand(0, TAU),
    sx: 0,
    sy: 0,
    sr: 0,
  }));
  const itemsAt: number[][] = Array.from({ length: track.total }, () => []);
  items.forEach((it, i) => itemsAt[it.seg]?.push(i));
  const decorAt: number[][] = Array.from({ length: track.total }, () => []);
  track.decor.forEach((d, i) => decorAt[d.seg]?.push(i));
  // Stars inside a fork are a bonus: the score counts the ones on the main road.
  const scoringStars = items.filter((it) => it.kind === "star" && track.split[it.seg] === 0).length;

  let w = 0;
  let h = 0;
  let hz = 0;
  let carY = 0;
  let halfRoad = 0;
  let steerSpan = 0;
  let carW = 0;
  let farLayer: HTMLCanvasElement | null = null;
  let midLayer: HTMLCanvasElement | null = null;
  let twinkles: Twinkle[] = [];
  const clouds = Array.from({ length: 5 }, (_, i) => ({ x: Math.random(), y: rand(0.05, 0.6), s: rand(0.6, 1.3), v: rand(0.004, 0.012) * (i % 2 ? 1 : 0.6) }));

  // Projection scratch (no per-frame allocation).
  const PX = new Float32Array(DRAW + 2);
  const PY = new Float32Array(DRAW + 2);
  const PS = new Float32Array(DRAW + 2);
  const PFOG = new Float32Array(DRAW + 2);

  // --- state ---
  let clock = 0;
  let pos = 0;
  let speed = 0;
  const maxSpeed = cfg.speed * SEG_LEN;
  let playerX = 0;
  let playerV = 0;
  let fingerF = 0;
  let touched = false;
  let boost = 0;
  let spin = 0;
  let dizzy = 0;
  let squash = 0;
  let shake = 0;
  let bgFar = 0;
  let bgMid = 0;
  let collected = 0;
  let combo = 0;
  let lastPick = -10;
  let lastProgress = START_DELAY;
  let missStreak = 0;
  let hits = 0;
  let struggled = false;
  let finished = false;
  let winAt = -1;
  let won = false;
  let lightsShown = 0;
  let saidGo = false;
  let edgeTick = 0;
  let counterPulse = 0;
  let cursor = 0;
  let prevCarSeg = 0;
  let hintX = -1;
  let hintY = -1;
  let hintR = 0;
  let rivalResult: RivalResult = "none";
  const rival = cfg.rival
    ? { z: PLAYER_Z + cfg.rivalLead * SEG_LEN, x: 0.45, target: 0.45, v: 0, speed: 0, ahead: true, bumpCool: 0, finished: false, laneT: 2 }
    : null;
  const parts = new Particles(env.reduced ? 140 : 260);
  const flyers: Flyer[] = [];
  const engine = new Engine();
  let engineOn = false;

  const carSegOf = (z: number) => Math.floor(z / SEG_LEN);

  function struggle() {
    if (struggled) return;
    struggled = true;
    live.current.onStruggle();
  }

  // --- simulation ------------------------------------------------------------------

  function collect(it: LiveItem, carScreenX: number) {
    it.gone = true;
    const y = carY - carW * 0.75;
    if (it.kind === "star") {
      collected++;
      combo = clock - lastPick < 1.6 ? combo + 1 : 0;
      lastPick = clock;
      lastProgress = clock;
      missStreak = 0;
      counterPulse = 1;
      sfx.star(combo);
      parts.burst(carScreenX, y, { count: env.reduced ? 10 : 22, speed: [120, 420], size: [3, 7], life: [0.5, 1], hues: [48, 52, 40, 30], shapes: ["star", "dot"], gravity: 300 });
    } else if (it.kind === "coin") {
      lastProgress = clock;
      sfx.coin();
      parts.burst(carScreenX, y, { count: env.reduced ? 6 : 12, speed: [100, 300], size: [2, 5], life: [0.4, 0.8], hues: [42, 48], shapes: ["dot", "ring"], gravity: 380 });
    }
  }

  function bump(it: LiveItem, carScreenX: number) {
    it.hit = true;
    hits++;
    spin = 1;
    dizzy = 1.6;
    squash = 1;
    shake = 1;
    speed *= 0.38;
    lastProgress = clock;
    if (it.kind === "puddle") {
      sfx.splash();
      parts.burst(carScreenX, carY - 10, { count: env.reduced ? 10 : 24, speed: [120, 360], size: [3, 7], life: [0.4, 0.8], hues: [195, 205, 210], shapes: ["dot"], gravity: 900, up: 260 });
    } else {
      sfx.bump();
      if (it.kind === "cone") {
        it.gone = true;
        flyers.push({ x: carScreenX + rand(-20, 20), y: carY - carW * 0.3, vx: rand(-1, 1) * 380, vy: -620, rot: 0, vr: rand(-9, 9), life: 1.4, size: carW * 0.35 });
      }
      parts.burst(carScreenX, carY - carW * 0.4, { count: env.reduced ? 8 : 16, speed: [80, 260], size: [3, 6], life: [0.5, 0.9], hues: [48, 200, 320], shapes: ["star"], gravity: 200 });
    }
    if (hits >= 4) struggle();
  }

  function update(dt: number) {
    clock += dt;
    if (dt <= 0) return;

    // Start lights.
    const lights = clock < START_DELAY ? Math.min(3, Math.floor((clock / START_DELAY) * 3.6) + 1) : 4;
    if (lights !== lightsShown) {
      lightsShown = lights;
      sfx.light(lights === 4);
      if (lights === 4 && !saidGo) {
        saidGo = true;
        say("Go!", { rate: 1.05, pitch: 1.4 });
      }
    }

    // Speed: auto-accelerate, boost, recover from a spin, ease off after the flag.
    boost = Math.max(0, boost - dt);
    const top = clock < START_DELAY ? 0 : maxSpeed * (boost > 0 ? 1.55 : 1) * (finished ? 0.3 : 1);
    const rate = speed < top ? (boost > 0 ? 3.5 : 0.75) : 2.2;
    speed += (top - speed) * Math.min(1, dt * rate);
    const limit = (track.total - DRAW - 4) * SEG_LEN - PLAYER_Z;
    pos = Math.min(limit, pos + speed * dt);
    if (pos >= limit) speed = 0;
    const speedFrac = clamp(speed / maxSpeed, 0, 1.6);

    spin = Math.max(0, spin - dt / 0.95);
    dizzy = Math.max(0, dizzy - dt);
    squash = Math.max(0, squash - dt * 3);
    shake = Math.max(0, shake - dt * 3);
    counterPulse = Math.max(0, counterPulse - dt * 2.5);

    const carZ = pos + PLAYER_Z;
    const carSeg = carSegOf(carZ);
    const split = track.split[carSeg] ?? 0;
    const curve = track.curve[carSeg] ?? 0;
    const R = xRange(split);

    // Parallax: the far hills slide against the bend.
    bgFar += curve * speedFrac * dt * 0.012 * motion;
    bgMid += curve * speedFrac * dt * 0.03 * motion;

    // Steering: the car springs to where the finger points.
    let target = fingerF * R;
    if (inGap(target, split)) target = Math.sign(target || playerX || 1) * (gapHalf(split) + 0.35);
    const steerK = spin > 0 ? 25 : 70;
    [playerX, playerV] = spring(playerX, playerV, target, dt, steerK, 13);
    // Bends push gently outward (level 3+).
    playerX -= curve * speedFrac * cfg.drift * dt;
    if (inGap(playerX, split)) playerX += Math.sign(playerX || target || 1) * dt * 2.6;
    if (Math.abs(playerX) > R) {
      playerX = clamp(playerX, -R, R);
      playerV *= -0.2;
      edgeTick -= dt;
      if (edgeTick <= 0 && speed > 0) {
        edgeTick = 0.28;
        sfx.rumble();
      }
    }

    const carScreenX = w / 2 + (playerX / R) * steerSpan;

    // Turtles wander across their stretch of road.
    for (let s = carSeg; s < Math.min(track.total, carSeg + DRAW); s++) {
      for (const i of itemsAt[s]) {
        const it = items[i];
        if (it.kind === "turtle" && !it.hit) it.x = Math.sin(clock * 0.55 + it.phase) * 0.78;
      }
    }

    // First-race help: stars and coins close ahead lean toward the car.
    if (cfg.assist > 0) {
      for (let s = carSeg + 1; s < Math.min(track.total, carSeg + 16); s++) {
        for (const i of itemsAt[s]) {
          const it = items[i];
          if ((it.kind === "star" || it.kind === "coin") && !it.gone && Math.abs(it.x - playerX) < 0.95 && split === 0) {
            it.x += (playerX - it.x) * Math.min(1, dt * cfg.assist * 1.6);
          }
        }
      }
    }

    // Items the car reached this frame.
    while (cursor < items.length && items[cursor].seg <= carSeg) {
      const it = items[cursor++];
      if (it.gone || it.seg < prevCarSeg - 1) continue;
      if (it.kind === "star" || it.kind === "coin") {
        if (touches(it.x, playerX, cfg.pickupTol)) collect(it, carScreenX);
        else if (it.kind === "star" && track.split[it.seg] === 0) {
          missStreak++;
          if (missStreak >= 6) struggle();
        }
      } else if (it.kind === "boost") {
        if (touches(it.x, playerX, 0.45)) {
          boost = BOOST_TIME;
          lastProgress = clock;
          sfx.boost();
          parts.burst(carScreenX, carY - carW * 0.2, { count: env.reduced ? 8 : 18, speed: [150, 380], size: [3, 6], life: [0.4, 0.8], hues: [190, 300, 50], shapes: ["star", "dot"], gravity: 0 });
        }
      } else if (isObstacle(it.kind) && !it.hit && spin <= 0 && boost <= 0) {
        if (touches(it.x, playerX, cfg.hitTol)) bump(it, carScreenX);
      } else if (isObstacle(it.kind) && boost > 0 && touches(it.x, playerX, cfg.hitTol)) {
        // On a boost the car bursts straight through, which is the fun of boosting.
        it.hit = true;
        if (it.kind === "cone") {
          it.gone = true;
          flyers.push({ x: carScreenX, y: carY - carW * 0.3, vx: rand(-1, 1) * 420, vy: -700, rot: 0, vr: rand(-10, 10), life: 1.4, size: carW * 0.35 });
        }
        noise(0.1, 1200, 0.15);
      }
    }
    prevCarSeg = carSeg;

    // The rival: cruises, picks a lane clear of obstacles, takes the right fork.
    if (rival) {
      const rSeg = carSegOf(rival.z);
      const rSplit = track.split[rSeg] ?? 0;
      const rTop = clock < START_DELAY ? 0 : maxSpeed * cfg.rivalSpeed * (rival.finished ? 0.3 : 1);
      rival.speed += (rTop - rival.speed) * Math.min(1, dt * 0.7);
      rival.z = Math.min(limit + PLAYER_Z, rival.z + rival.speed * dt);
      rival.laneT -= dt;
      if (rSplit > 0) rival.target = SPLIT_GAP * rSplit;
      else {
        let blocked = false;
        for (let s = rSeg + 1; s < Math.min(track.total, rSeg + 14); s++) {
          for (const i of itemsAt[s]) {
            const it = items[i];
            if (isObstacle(it.kind) && !it.gone && Math.abs(it.x - rival.target) < 0.4) blocked = true;
          }
        }
        if (blocked || rival.laneT <= 0) {
          rival.laneT = rand(2.5, 5);
          const lanes = [-0.55, 0, 0.55].filter((lx) => {
            for (let s = rSeg + 1; s < Math.min(track.total, rSeg + 14); s++) {
              for (const i of itemsAt[s]) {
                const it = items[i];
                if (isObstacle(it.kind) && !it.gone && Math.abs(it.x - lx) < 0.4) return false;
              }
            }
            return true;
          });
          if (lanes.length) rival.target = lanes[Math.floor(Math.random() * lanes.length)];
        }
      }
      [rival.x, rival.v] = spring(rival.x, rival.v, rival.target, dt, 30, 10);
      if (!rival.finished && rSeg >= track.finish) {
        rival.finished = true;
        if (!finished) rivalResult = "lost";
      }
      // Side by side: a soft nudge apart, never a crash.
      rival.bumpCool = Math.max(0, rival.bumpCool - dt);
      const dz = rival.z - carZ;
      if (Math.abs(dz) < SEG_LEN * 1.4 && Math.abs(rival.x - playerX) < 0.5) {
        const side = Math.sign(playerX - rival.x) || 1;
        playerV += side * 6 * dt * 60 * 0.05;
        playerX += side * dt * 1.2;
        if (rival.bumpCool <= 0) {
          rival.bumpCool = 0.8;
          tone(220, { type: "sine", duration: 0.15, gain: 0.12 });
        }
      }
      const ahead = rival.z > carZ;
      if (rival.ahead && !ahead && !finished) {
        sfx.horn();
        parts.burst(carScreenX, carY - carW, { count: env.reduced ? 8 : 16, speed: [100, 300], size: [3, 6], life: [0.5, 0.9], hues: [120, 160, 48], shapes: ["star", "heart"], gravity: 200 });
      }
      rival.ahead = ahead;
    }

    // The flag.
    if (!finished && carSeg >= track.finish) {
      finished = true;
      if (rival && rivalResult === "none") rivalResult = rival.finished ? "lost" : "won";
      sfx.finish();
      winAt = clock + 1.2;
      for (let i = 0; i < 5; i++) {
        parts.burst(rand(w * 0.1, w * 0.9), rand(h * 0.15, h * 0.45), { count: env.reduced ? 12 : 30, speed: [160, 460], size: [3, 7], life: [0.8, 1.6], shapes: ["confetti", "star"], gravity: 380 });
      }
    }
    if (finished && !won && clock >= winAt) {
      won = true;
      live.current.onWin(starsFor(collected, scoringStars, rivalResult));
    }

    // Exhaust puffs.
    if (!env.reduced && speed > 0 && Math.random() < dt * (boost > 0 ? 30 : 8)) {
      parts.burst(carScreenX + rand(-carW * 0.2, carW * 0.2), carY - carW * 0.08, { count: 1, speed: [10, 40], size: [4, 9], life: [0.4, 0.7], hues: boost > 0 ? [30, 45] : [220], shapes: ["dot"], gravity: -60, drag: 0.3 });
    }

    for (const f of flyers) {
      f.life -= dt;
      f.vy += 1500 * dt;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.rot += f.vr * dt;
    }
    for (let i = flyers.length - 1; i >= 0; i--) if (flyers[i].life <= 0) flyers.splice(i, 1);
    parts.update(dt);

    if (engineOn) engine.set(clamp(speedFrac, 0, 1), boost > 0 ? 1 : 0, true);
  }

  // --- drawing ----------------------------------------------------------------------

  function drawSky(ctx: CanvasRenderingContext2D, t: number) {
    const g = ctx.createLinearGradient(0, 0, 0, hz);
    g.addColorStop(0, world.sky[0]);
    g.addColorStop(0.6, world.sky[1]);
    g.addColorStop(1, world.sky[2]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, hz + 1);
    if (world.night) {
      drawTwinkles(ctx, twinkles, t, 0.9);
      // Two planets hang in the sky.
      glow(ctx, w * 0.78, hz * 0.32, hz * 0.3, "rgba(180,120,255,0.45)");
      ctx.fillStyle = "#ff9bd2";
      ctx.beginPath();
      ctx.arc(w * 0.78, hz * 0.32, hz * 0.11, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = "rgba(255,230,180,0.75)";
      ctx.lineWidth = Math.max(2, hz * 0.015);
      ctx.beginPath();
      ctx.ellipse(w * 0.78, hz * 0.32, hz * 0.2, hz * 0.05, -0.3, 0, TAU);
      ctx.stroke();
      ctx.fillStyle = "#7de3ff";
      ctx.beginPath();
      ctx.arc(w * 0.2, hz * 0.55, hz * 0.05, 0, TAU);
      ctx.fill();
    } else {
      const sx = w * 0.72 - ((bgFar * 0.5) % 1) * w * 0.2;
      glow(ctx, sx, hz * 0.35, hz * 0.6, "rgba(255,250,210,0.55)");
      ctx.fillStyle = world.sun;
      ctx.beginPath();
      ctx.arc(sx, hz * 0.35, Math.max(14, hz * 0.1), 0, TAU);
      ctx.fill();
      // Clouds drift.
      for (const c of clouds) {
        const x = ((((c.x + t * c.v * motion - bgFar * 0.6) % 1) + 1) % 1) * (w + 240) - 120;
        const y = hz * c.y;
        const s = Math.max(20, hz * 0.07) * c.s;
        ctx.fillStyle = "rgba(255,255,255,0.85)";
        ctx.beginPath();
        ctx.arc(x, y, s, 0, TAU);
        ctx.arc(x + s * 1.1, y + s * 0.2, s * 0.8, 0, TAU);
        ctx.arc(x - s * 1.0, y + s * 0.25, s * 0.7, 0, TAU);
        ctx.arc(x + s * 0.3, y - s * 0.5, s * 0.75, 0, TAU);
        ctx.fill();
      }
    }
  }

  function drawLayer(ctx: CanvasRenderingContext2D, layer: HTMLCanvasElement | null, offset: number) {
    if (!layer) return;
    const lw = layer.width / 2;
    const lh = layer.height / 2;
    let x = -((((offset % 1) + 1) % 1) * lw);
    while (x < w) {
      ctx.drawImage(layer, x, hz - lh + 1, lw, lh);
      x += lw;
    }
  }

  function quad(ctx: CanvasRenderingContext2D, x1: number, y1: number, w1: number, x2: number, y2: number, w2: number, c: string) {
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.moveTo(x1 - w1, y1);
    ctx.lineTo(x1 + w1, y1);
    ctx.lineTo(x2 + w2, y2);
    ctx.lineTo(x2 - w2, y2);
    ctx.closePath();
    ctx.fill();
  }

  /** One strip of road between projected points n (near) and n+1 (far), centred at offset c road units. */
  function roadStrip(ctx: CanvasRenderingContext2D, n: number, c: number, half: number, seg: number, lanes: boolean) {
    const x1 = PX[n] + c * PS[n];
    const x2 = PX[n + 1] + c * PS[n + 1];
    const y1 = PY[n];
    const y2 = PY[n + 1];
    const w1 = PS[n] * half;
    const w2 = PS[n + 1] * half;
    const alt = Math.floor(seg / 3) % 2;
    quad(ctx, x1, y1, w1 * 1.14, x2, y2, w2 * 1.14, world.rumble[alt]);
    quad(ctx, x1, y1, w1, x2, y2, w2, world.road[alt]);
    if (seg === track.finish || seg === track.finish + 1) {
      // Chequered line across the road.
      const cols = 8;
      for (let i = 0; i < cols; i++) {
        const f0 = -1 + (2 * i) / cols;
        const f1 = -1 + (2 * (i + 1)) / cols;
        ctx.fillStyle = (i + seg) % 2 ? "#1d1d24" : "#ffffff";
        ctx.beginPath();
        ctx.moveTo(x1 + f0 * w1, y1);
        ctx.lineTo(x1 + f1 * w1, y1);
        ctx.lineTo(x2 + f1 * w2, y2);
        ctx.lineTo(x2 + f0 * w2, y2);
        ctx.closePath();
        ctx.fill();
      }
      return;
    }
    if (lanes && alt === 0) {
      const lw1 = w1 * 0.035;
      const lw2 = w2 * 0.035;
      for (const f of [-0.33, 0.33]) quad(ctx, x1 + f * w1, y1, lw1, x2 + f * w2, y2, lw2, world.lane);
    }
    if (world.neon) {
      ctx.strokeStyle = alt ? "rgba(0,229,255,0.9)" : "rgba(255,61,240,0.9)";
      ctx.lineWidth = Math.max(1, w1 * 0.03);
      ctx.beginPath();
      ctx.moveTo(x1 - w1 * 1.14, y1);
      ctx.lineTo(x2 - w2 * 1.14, y2);
      ctx.moveTo(x1 + w1 * 1.14, y1);
      ctx.lineTo(x2 + w2 * 1.14, y2);
      ctx.stroke();
    }
  }

  function drawItem(ctx: CanvasRenderingContext2D, it: LiveItem, x: number, y: number, s: number, t: number) {
    const bob = Math.sin(t * 3 + it.phase) * s * 0.06;
    switch (it.kind) {
      case "star": {
        const r = s * 0.3;
        const cy = y - s * 0.5 + bob;
        glow(ctx, x, cy, r * 2.4, "rgba(255,225,110,0.6)");
        ctx.save();
        ctx.translate(x, cy);
        ctx.scale(0.45 + 0.55 * Math.abs(Math.cos(t * 2.5 + it.phase)), 1);
        ctx.fillStyle = "#ffcf2e";
        star(ctx, 0, 0, r, r * 0.48, 5);
        ctx.fill();
        ctx.strokeStyle = "#fff3b0";
        ctx.lineWidth = Math.max(1, r * 0.1);
        ctx.stroke();
        ctx.restore();
        it.sx = x;
        it.sy = cy;
        it.sr = r;
        break;
      }
      case "coin": {
        const r = s * 0.2;
        const cy = y - s * 0.42 + bob;
        const sx = Math.abs(Math.cos(t * 4 + it.phase));
        ctx.fillStyle = "#e0951a";
        ctx.beginPath();
        ctx.ellipse(x, cy, r * sx + r * 0.12, r, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = "#ffd34a";
        ctx.beginPath();
        ctx.ellipse(x, cy, r * sx * 0.78 + 0.5, r * 0.8, 0, 0, TAU);
        ctx.fill();
        break;
      }
      case "boost": {
        // Glowing chevrons painted on the road.
        const pw = s * 0.42;
        const ph = s * 0.09;
        for (let i = 0; i < 3; i++) {
          const k = (t * 2 + i / 3) % 1;
          ctx.fillStyle = hsl(i % 2 ? 190 : 300, 100, 60 + k * 20, 0.95);
          const cy = y - i * ph * 1.6;
          ctx.beginPath();
          ctx.moveTo(x - pw, cy);
          ctx.lineTo(x, cy - ph * 1.4);
          ctx.lineTo(x + pw, cy);
          ctx.lineTo(x + pw * 0.75, cy + ph * 0.5);
          ctx.lineTo(x, cy - ph * 0.6);
          ctx.lineTo(x - pw * 0.75, cy + ph * 0.5);
          ctx.closePath();
          ctx.fill();
        }
        glow(ctx, x, y - ph * 2, pw * 1.3, "rgba(120,240,255,0.35)");
        break;
      }
      case "cone": {
        const ch = s * 0.5;
        shadow(ctx, x, y, s * 0.2);
        ctx.fillStyle = "#ff7a1a";
        ctx.beginPath();
        ctx.moveTo(x - s * 0.18, y);
        ctx.lineTo(x + s * 0.18, y);
        ctx.lineTo(x + s * 0.04, y - ch);
        ctx.lineTo(x - s * 0.04, y - ch);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(x - s * 0.12, y - ch * 0.55, s * 0.24, ch * 0.14);
        ctx.fillStyle = "#e85a0a";
        ctx.fillRect(x - s * 0.24, y - s * 0.04, s * 0.48, s * 0.05);
        break;
      }
      case "puddle": {
        ctx.fillStyle = "rgba(60,150,255,0.75)";
        ctx.beginPath();
        ctx.ellipse(x, y, s * 0.42, s * 0.1, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = "rgba(220,245,255,0.7)";
        ctx.beginPath();
        ctx.ellipse(x - s * 0.12, y - s * 0.02, s * 0.12, s * 0.025, 0, 0, TAU);
        ctx.fill();
        break;
      }
      case "turtle": {
        const sw = s * 0.32;
        shadow(ctx, x, y, sw);
        const hidden = it.hit;
        if (!hidden) {
          const dir = Math.cos(clock * 0.55 + it.phase) >= 0 ? 1 : -1;
          ctx.fillStyle = "#7fd36a";
          ctx.beginPath();
          ctx.ellipse(x + dir * sw * 1.05, y - sw * 0.35, sw * 0.32, sw * 0.26, 0, 0, TAU);
          ctx.fill();
          // Sleepy closed eye.
          ctx.strokeStyle = "#1d3a1d";
          ctx.lineWidth = Math.max(1, sw * 0.06);
          ctx.beginPath();
          ctx.arc(x + dir * sw * 1.12, y - sw * 0.4, sw * 0.08, 0.2, Math.PI - 0.2);
          ctx.stroke();
          for (const fx of [-0.6, 0.6]) {
            ctx.fillStyle = "#6cc25a";
            ctx.beginPath();
            ctx.ellipse(x + fx * sw, y - sw * 0.05, sw * 0.2, sw * 0.12, 0, 0, TAU);
            ctx.fill();
          }
          // A little sleep bubble.
          const bb = (t * 0.8 + it.phase) % 1;
          ctx.strokeStyle = `rgba(255,255,255,${0.8 - bb * 0.6})`;
          ctx.lineWidth = Math.max(1, sw * 0.05);
          ctx.beginPath();
          ctx.arc(x + dir * sw * 1.4, y - sw * (0.7 + bb * 0.6), sw * (0.08 + bb * 0.12), 0, TAU);
          ctx.stroke();
        }
        ctx.fillStyle = "#2f8a4a";
        ctx.beginPath();
        ctx.ellipse(x, y - sw * 0.3, sw, sw * 0.62, 0, Math.PI, TAU);
        ctx.fill();
        ctx.fillStyle = "#58b864";
        for (let i = -1; i <= 1; i++) {
          ctx.beginPath();
          ctx.arc(x + i * sw * 0.45, y - sw * 0.55, sw * 0.18, 0, TAU);
          ctx.fill();
        }
        ctx.fillStyle = "rgba(255,255,255,0.3)";
        ctx.beginPath();
        ctx.ellipse(x - sw * 0.3, y - sw * 0.75, sw * 0.22, sw * 0.08, -0.3, 0, TAU);
        ctx.fill();
        break;
      }
    }
  }

  function drawGantry(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, kind: "start" | "finish") {
    const half = s * 1.2;
    const top = y - s * 1.7;
    ctx.fillStyle = "#e9edf5";
    ctx.fillRect(x - half - s * 0.06, top, s * 0.12, s * 1.7);
    ctx.fillRect(x + half - s * 0.06, top, s * 0.12, s * 1.7);
    const bh = kind === "finish" ? s * 0.32 : s * 0.5;
    if (kind === "finish") {
      const cols = 12;
      for (let i = 0; i < cols; i++) {
        for (let j = 0; j < 2; j++) {
          ctx.fillStyle = (i + j) % 2 ? "#1d1d24" : "#ffffff";
          ctx.fillRect(x - half + (i * 2 * half) / cols, top + (j * bh) / 2, (2 * half) / cols + 0.5, bh / 2 + 0.5);
        }
      }
      // Flags waving on the posts.
      for (const side of [-1, 1]) {
        const fx = x + side * half;
        ctx.fillStyle = side < 0 ? "#ff3b5c" : "#ffcf2e";
        ctx.beginPath();
        ctx.moveTo(fx, top - s * 0.4);
        ctx.quadraticCurveTo(fx + side * s * 0.25, top - s * 0.32 + Math.sin(clock * 6) * s * 0.05, fx + side * s * 0.45, top - s * 0.3);
        ctx.lineTo(fx, top - s * 0.15);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#e9edf5";
        ctx.fillRect(fx - s * 0.03, top - s * 0.42, s * 0.06, s * 0.42);
      }
    } else {
      ctx.fillStyle = "#2b2d3a";
      ctx.fillRect(x - half, top, half * 2, bh);
      const lit = clock < START_DELAY ? lightsShown : 4;
      for (let i = 0; i < 3; i++) {
        const lx = x - half * 0.5 + i * half * 0.5;
        const ly = top + bh / 2;
        const on = lit === 4 || i < lit;
        const col = lit === 4 ? "#3dff6e" : "#ff3030";
        if (on) glow(ctx, lx, ly, bh * 1.2, lit === 4 ? "rgba(80,255,120,0.6)" : "rgba(255,60,60,0.6)");
        ctx.fillStyle = on ? col : "#4a4c5a";
        ctx.beginPath();
        ctx.arc(lx, ly, bh * 0.38, 0, TAU);
        ctx.fill();
      }
    }
  }

  function kidHead(ctx: CanvasRenderingContext2D, hx: number, hy: number, r: number) {
    const kid = getKid();
    drawCharacter(ctx, {
      x: hx,
      y: hy,
      size: r / 0.25,
      t: clock,
      look: kid.look,
      photo: getPhoto(),
      headOnly: true,
      expression: spin > 0 ? "wow" : boost > 0 || finished ? "laugh" : "happy",
    });
  }

  function rivalHead(ctx: CanvasRenderingContext2D, hx: number, hy: number, r: number) {
    drawCharacter(ctx, { x: hx, y: hy, size: r / 0.25, t: clock, look: RIVAL_LOOK, headOnly: true, expression: "happy" });
  }

  function render(ctx: CanvasRenderingContext2D, t: number) {
    const carZ = pos + PLAYER_Z;
    const carSeg = carSegOf(carZ);
    const split = track.split[carSeg] ?? 0;
    const R = xRange(split);
    const f = playerX / R;
    // Camera so that the car sits at w/2 + f * steerSpan on screen.
    const camX = playerX - (f * steerSpan) / halfRoad;
    const sh = shake > 0 && !env.reduced ? Math.sin(t * 60) * shake * 6 : 0;

    ctx.save();
    ctx.translate(sh, 0);

    drawSky(ctx, t);
    drawLayer(ctx, farLayer, bgFar);
    drawLayer(ctx, midLayer, bgMid);
    ctx.fillStyle = world.fog;
    ctx.fillRect(-10, hz, w + 20, h - hz);

    // --- project the road, near to far ---
    const base = Math.floor(pos / SEG_LEN);
    const basePct = (pos % SEG_LEN) / SEG_LEN;
    let xo = 0;
    let dx = -((track.curve[base] ?? 0) * basePct) * CURVE_K;
    const span = carY - hz;
    for (let n = 0; n <= DRAW + 1; n++) {
      const seg = base + n;
      const dz = Math.max(40, seg * SEG_LEN - pos);
      const s = PLAYER_Z / dz;
      PX[n] = w / 2 + (xo - camX) * s * halfRoad;
      PY[n] = hz + s * span;
      PS[n] = s * halfRoad;
      const far = n / DRAW;
      PFOG[n] = far < 0.5 ? 0 : Math.min(0.85, ((far - 0.5) / 0.5) * 0.85);
      xo += dx;
      dx += (track.curve[seg] ?? 0) * CURVE_K;
    }

    hintX = -1;
    let hintSeg = -1;
    if (!finished && clock > START_DELAY + 2 && clock - lastProgress > 6) {
      for (let s = carSeg + 3; s < Math.min(track.total, carSeg + 70) && hintSeg < 0; s++) {
        for (const i of itemsAt[s]) if (items[i].kind === "star" && !items[i].gone) hintSeg = i;
      }
    }

    // --- draw far to near: road strip, then what stands on it ---
    for (let n = DRAW; n >= 0; n--) {
      const seg = base + n;
      if (seg >= track.total) continue;
      const y1 = PY[n];
      const y2 = PY[n + 1];
      if (y2 > h + 2) continue;
      const alpha = 1 - PFOG[n];
      ctx.globalAlpha = alpha;
      const alt = Math.floor(seg / 3) % 2;
      if (y1 - y2 >= 0.3) {
        ctx.fillStyle = world.grass[alt];
        ctx.fillRect(-10, y2, w + 20, y1 - y2 + 1);
        const sp = track.split[seg] ?? 0;
        if (sp > 0) {
          const off = SPLIT_GAP * sp;
          roadStrip(ctx, n, -off, FORK_HALF, seg, sp > 0.7);
          roadStrip(ctx, n, off, FORK_HALF, seg, sp > 0.7);
        } else {
          roadStrip(ctx, n, 0, 1, seg, true);
        }
      }

      // Scenery and items on this segment.
      const s = PS[n];
      if (s < 0.6) continue;
      const gx = PX[n];
      const gy = PY[n];
      for (const di of decorAt[seg]) {
        const d = track.decor[di];
        const x = gx + d.x * s;
        const ds = s * d.scale;
        if (x < -ds * 3 || x > w + ds * 3) continue;
        paintDecor(ctx, world.decor[d.variant], x, gy, ds, t, d.variant + (di % 3));
      }
      if (seg === 7) drawGantry(ctx, gx, gy, s, "start");
      if (seg === track.finish) drawGantry(ctx, gx, gy, s, "finish");
      if (n > 1) {
        for (const ii of itemsAt[seg]) {
          const it = items[ii];
          if (it.gone) continue;
          drawItem(ctx, it, gx + it.x * s, gy, s, t);
          if (ii === hintSeg) {
            hintX = it.sx;
            hintY = it.sy;
            hintR = it.sr;
          }
        }
      }
      // The rival car, if it is on this segment.
      if (rival && carSegOf(rival.z) === seg && rival.z > pos + SEG_LEN * 1.2) {
        const frac = (rival.z % SEG_LEN) / SEG_LEN;
        const rs = PS[n] + (PS[n + 1] - PS[n]) * frac;
        const rx = PX[n] + (PX[n + 1] - PX[n]) * frac + rival.x * rs;
        const ry = PY[n] + (PY[n + 1] - PY[n]) * frac;
        drawRearCar(ctx, { kind: rivalKind, hue: 150, x: rx, y: ry, width: (carW * rs) / halfRoad, t: clock, tilt: clamp(rival.v * 0.05, -0.2, 0.2), head: rivalHead });
      }
    }
    ctx.globalAlpha = 1;

    // Boost: streaks rushing out of the vanishing point.
    if (boost > 0 && !env.reduced) {
      const vx = PX[DRAW];
      const vy = hz;
      ctx.strokeStyle = "rgba(255,255,255,0.55)";
      ctx.lineCap = "round";
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * TAU + 0.2;
        const k = (t * 2.4 + i * 0.37) % 1;
        const r0 = Math.max(w, h) * (0.15 + k * 0.7);
        ctx.lineWidth = 2 + k * 4;
        ctx.globalAlpha = Math.min(1, boost) * (1 - k);
        ctx.beginPath();
        ctx.moveTo(vx + Math.cos(a) * r0, vy + Math.sin(a) * r0 * 0.7);
        ctx.lineTo(vx + Math.cos(a) * (r0 + 90), vy + Math.sin(a) * (r0 + 90) * 0.7);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    // --- the player's car ---
    const carScreenX = w / 2 + f * steerSpan;
    const spinAngle = spin > 0 ? (1 - Math.pow(spin, 1.6)) * TAU : 0;
    drawRearCar(ctx, {
      kind: carId,
      x: carScreenX,
      y: carY,
      width: carW,
      t: clock,
      tilt: clamp(playerV * 0.045, -0.22, 0.22),
      spin: spinAngle,
      squash,
      boost: boost > 0 ? Math.min(1, boost) : 0,
      head: kidHead,
    });
    if (dizzy > 0) {
      for (let i = 0; i < 3; i++) {
        const a = clock * 6 + (i / 3) * TAU;
        ctx.globalAlpha = Math.min(1, dizzy);
        ctx.fillStyle = "#ffe14d";
        star(ctx, carScreenX + Math.cos(a) * carW * 0.3, carY - carW * 1.02 + Math.sin(a) * carW * 0.08, carW * 0.06, carW * 0.028, 5);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    for (const fl of flyers) {
      ctx.save();
      ctx.translate(fl.x, fl.y);
      ctx.rotate(fl.rot);
      ctx.globalAlpha = Math.min(1, fl.life);
      ctx.fillStyle = "#ff7a1a";
      ctx.beginPath();
      ctx.moveTo(-fl.size * 0.36, fl.size * 0.5);
      ctx.lineTo(fl.size * 0.36, fl.size * 0.5);
      ctx.lineTo(fl.size * 0.08, -fl.size * 0.5);
      ctx.lineTo(-fl.size * 0.08, -fl.size * 0.5);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.fillRect(-fl.size * 0.24, -fl.size * 0.05, fl.size * 0.48, fl.size * 0.14);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "lighter";
    parts.draw(ctx);
    ctx.globalCompositeOperation = "source-over";
    ctx.restore();

    drawHint(ctx, t, carScreenX);
    drawHud(ctx, t, carSeg);
  }

  function drawHand(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = "rgba(255,255,255,0.92)";
    ctx.strokeStyle = "rgba(40,40,80,0.5)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-s * 0.1, -s * 0.6, s * 0.2, s * 0.6, s * 0.1);
    ctx.roundRect(-s * 0.3, -s * 0.1, s * 0.6, s * 0.5, s * 0.2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function drawHint(ctx: CanvasRenderingContext2D, t: number, carScreenX: number) {
    if (finished) return;
    const handY = carY - carW * 0.25;
    const hs = Math.max(56, carW * 0.5);
    // Before the first touch: a hand swipes left and right to teach steering.
    if (!touched && clock > START_DELAY + 0.5) {
      const x = w / 2 + Math.sin(t * 2.2) * steerSpan * 0.8;
      ctx.globalAlpha = 0.85;
      ctx.strokeStyle = "rgba(255,255,255,0.4)";
      ctx.lineWidth = 6;
      ctx.setLineDash([10, 12]);
      ctx.beginPath();
      ctx.moveTo(w / 2 - steerSpan * 0.8, handY + hs * 0.35);
      ctx.lineTo(w / 2 + steerSpan * 0.8, handY + hs * 0.35);
      ctx.stroke();
      ctx.setLineDash([]);
      drawHand(ctx, x, handY + hs * 0.2, hs);
      ctx.globalAlpha = 1;
      return;
    }
    if (hintX < 0) return;
    // After a while with nothing caught: the next star glows and a ghost hand shows where to steer.
    const pulse = 0.5 + 0.5 * Math.sin(t * 6);
    ctx.strokeStyle = `rgba(255,240,150,${0.5 + pulse * 0.5})`;
    ctx.lineWidth = 3 + pulse * 3;
    ctx.beginPath();
    ctx.arc(hintX, hintY, hintR * (1.8 + pulse * 0.6) + 6, 0, TAU);
    ctx.stroke();
    const tx = clamp(hintX, w * 0.1, w * 0.9);
    const k = (t * 0.9) % 1;
    const hx = carScreenX + (tx - carScreenX) * k;
    ctx.globalAlpha = 0.8 * (1 - k * 0.5);
    drawHand(ctx, hx, handY + hs * 0.2, hs);
    ctx.globalAlpha = 1;
  }

  function drawHud(ctx: CanvasRenderingContext2D, t: number, carSeg: number) {
    // The lap bar lives between the top-left lock corner and the centre bubble
    // on a wide screen, and just below both on a narrow one.
    let x0 = 126;
    let x1 = w / 2 - 104;
    let y = 46;
    if (x1 - x0 < 150) {
      x0 = 24;
      x1 = Math.min(w - 24, x0 + Math.max(220, w * 0.6));
      y = 128;
    }
    const bh = 16;
    const prog = clamp(carSeg / track.finish, 0, 1);
    ctx.fillStyle = "rgba(10,10,40,0.45)";
    ctx.beginPath();
    ctx.roundRect(x0 - 6, y - bh / 2 - 6, x1 - x0 + 12, bh + 12, bh);
    ctx.fill();
    const g = ctx.createLinearGradient(x0, 0, x1, 0);
    g.addColorStop(0, "#56e0ff");
    g.addColorStop(1, "#7dff8a");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.roundRect(x0, y - bh / 2, Math.max(bh, (x1 - x0) * prog), bh, bh / 2);
    ctx.fill();
    // Chequered flag at the end.
    const fx = x1 + 2;
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 2; j++) {
        ctx.fillStyle = (i + j) % 2 ? "#1d1d24" : "#ffffff";
        ctx.fillRect(fx - 9 + i * 6, y - 20 + j * 6, 6, 6);
      }
    }
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(fx - 10, y - 20, 2.5, 30);
    // Rival marker, then ours on top.
    if (rival) {
      const rp = clamp(carSegOf(rival.z) / track.finish, 0, 1);
      ctx.fillStyle = hsl(150, 80, 50);
      ctx.beginPath();
      ctx.arc(x0 + (x1 - x0) * rp, y, 8, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    const px = x0 + (x1 - x0) * prog;
    ctx.fillStyle = hsl(carId === "red-racer" ? 2 : 200, 90, 58);
    ctx.beginPath();
    ctx.arc(px, y, 11, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 3;
    ctx.stroke();

    // Stars caught: a big star and the number.
    const sy = y + 36;
    const pr = 1 + counterPulse * 0.35;
    glow(ctx, x0 + 14, sy, 26 * pr, "rgba(255,220,100,0.5)");
    ctx.fillStyle = "#ffcf2e";
    star(ctx, x0 + 14, sy, 15 * pr, 7 * pr, 5);
    ctx.fill();
    ctx.font = `800 ${Math.round(26 * pr)}px ui-rounded, system-ui, sans-serif`;
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = "rgba(20,20,60,0.6)";
    ctx.lineWidth = 4;
    ctx.strokeText(String(collected), x0 + 36, sy + 1);
    ctx.fillText(String(collected), x0 + 36, sy + 1);
    void t;
  }

  // --- the CanvasGame -------------------------------------------------------------------

  return {
    resize(nw, nh) {
      w = nw;
      h = nh;
      hz = h * (w > h ? 0.42 : 0.37);
      carY = h - Math.max(26, h * 0.06);
      halfRoad = Math.min(w * 0.46, (carY - hz) * 1.25);
      steerSpan = Math.min(w * 0.3, halfRoad * 0.8);
      carW = clamp(halfRoad * 0.62, 104, 280);
      const tile = Math.max(w, 600) * 1.5;
      farLayer = makeLayer(tile * 2, Math.max(60, h * 0.2) * 2, (g, lw, lh) => paintFar(world, g, lw, lh));
      midLayer = makeLayer(tile * 2, Math.max(40, h * 0.1) * 2, (g, lw, lh) => paintMid(world, g, lw, lh));
      twinkles = world.night ? makeTwinkles(w, hz, 0.0004) : [];
    },

    frame(ctx, dt, t) {
      const paused = live.current.paused;
      update(paused ? 0 : dt);
      if (paused && engineOn) engine.set(0, 0, false);
      render(ctx, t);
    },

    down(p: GamePointer) {
      if (live.current.paused) return;
      touched = true;
      fingerF = clamp((p.x - w / 2) / steerSpan, -1, 1);
      if (!engineOn) {
        engine.start();
        engineOn = true;
      }
      tone(660, { type: "sine", duration: 0.12, gain: 0.06 });
    },

    move(p: GamePointer) {
      if (live.current.paused) return;
      fingerF = clamp((p.x - w / 2) / steerSpan, -1, 1);
    },

    dispose() {
      engine.stop();
    },
  };
}

export function TurboTrack(props: ArcadeGameProps) {
  const live = useRef<ArcadeGameProps>(props);
  useEffect(() => {
    live.current = props;
  });
  return (
    <div className="bns-game">
      <GameCanvas create={(env) => createTurbo(env, live)} />
    </div>
  );
}

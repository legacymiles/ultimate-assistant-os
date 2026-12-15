"use client";

// ---------------------------------------------------------------------------
// Color Lab — a mad-scientist paint lab for toddlers and kids.
//
// The whole game is one idea a child can feel in their hands: paint drops go
// into a glass flask, swirl, and become a NEW colour — red and yellow really
// do turn orange, because the mixing is done in a red-yellow-blue paint cube
// (lib/baby-no-scroll/games/colorlab.ts), not in light. The name is spoken.
//
//   - Bottles stand on a shelf. Drag a drop from one, or just tap it and the
//     bottle squirts a drop into the flask on its own — the youngest players
//     get there either way. The liquid swirls with the new paint's colour and
//     slowly settles into the mix.
//   - A brush stands in the flask. Tap part of the picture and it flies over
//     and paints it with a round wipe; toddlers can also pull the brush out
//     and drag it across the picture. Regions are Path2D shapes, never pixel
//     flood-fill, so every fill is clean and every tap is a point-in-path.
//   - Toddlers (sandbox): every mix is cheered and named, every painted part
//     sparkles. A fully painted picture is a milestone — onWin(1, keepPlaying)
//     no more than every 20 seconds — and a big glowing arrow offers the next
//     picture. White joins the shelf at level 4 with the busier pictures.
//   - Kids (challenges): one part of the picture is left blank and glows, a
//     swatch shows the colour it wants, and a voice says "Make purple!". Match
//     it and the brush paints it by itself, then onWin with stars for how few
//     drops it took. A wrong drop is never punished — a full flask just will
//     not take more, and the drain button empties it.
//   - Stuck for six seconds: a ghost finger shows the next move (the bottle
//     the flask needs, or the drain).
//
// The arcade remounts the component for the next level; nothing here resets
// itself except the toddler's own "next picture".
// ---------------------------------------------------------------------------

import { useEffect, useRef, useState } from "react";
import type { ArcadeGameProps } from "../arcade/types";
import type { AgeGroup } from "@/lib/baby-no-scroll/ages";
import { GameCanvas, type CanvasGame, type GameEnv, type GamePointer } from "./GameCanvas";
import { Particles, TAU, clamp, easeOutBack, glow, lerp, spring, star } from "@/lib/baby-no-scroll/fx";
import { audio, cheer, noise, note, say, tone } from "@/lib/baby-no-scroll/audio";
import {
  EMPTY_MIX,
  PAINT_RGB,
  PICTURES,
  addDrop,
  bottlesFor,
  capacity,
  challengeFor,
  colorName,
  hasStray,
  isMissDrop,
  kidPicture,
  labLayout,
  matches,
  mixColor,
  mixDistance,
  nextNeeded,
  rgbCss,
  starsForDrops,
  targetRegions,
  toddlerPicture,
  tolerance,
  totalDrops,
  type Box,
  type Challenge,
  type LabLayout,
  type Mix,
  type Paint,
  type RGB,
} from "@/lib/baby-no-scroll/games/colorlab";

interface Live {
  onWin: ArcadeGameProps["onWin"];
  onStruggle: ArcadeGameProps["onStruggle"];
  paused: boolean;
}

interface Drop {
  paint: Paint;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Pointer holding it, or null once let go. */
  pointer: number | null;
  /** Flying into the flask: 0..1 along an arc. */
  fly: number;
  fx: number;
  fy: number;
  /** Fading splat after a drop on the floor. */
  splat: number;
  downAt: number;
  moved: number;
  bottle: number;
}

interface Swirl {
  rgb: RGB;
  life: number;
  phase: number;
}

interface RegionState {
  color: RGB | null;
  prev: RGB | null;
  anim: number;
  ox: number;
  oy: number;
}

interface BrushJob {
  region: number;
  lx: number;
  ly: number;
  color: RGB;
  /** 0..1 out, 1..2 dabbing, 2..3 back. */
  t: number;
  painted: boolean;
  fromX: number;
  fromY: number;
}

const INK = "#2a1f3d";
const PAPER: RGB = [255, 253, 246];

// --- sounds ------------------------------------------------------------------------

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
  g.gain.linearRampToValueAtTime(gain, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.out);
  o.start(t);
  o.stop(t + dur + 0.05);
}

const PAINT_PITCH: Record<Paint, number> = { red: 0, yellow: 2, blue: 4, white: 7 };

const sfx = {
  squeeze(p: Paint) {
    glide(260 + PAINT_PITCH[p] * 30, 520 + PAINT_PITCH[p] * 40, 0.14, "triangle", 0.16);
  },
  plip(p: Paint) {
    glide(1100 + PAINT_PITCH[p] * 40, 280, 0.16, "sine", 0.24);
    noise(0.08, 1800, 0.12);
    note(PAINT_PITCH[p] + 3, { type: "sine", duration: 0.45, gain: 0.12, delay: 0.08, reverb: 0.4 });
  },
  splat() {
    noise(0.12, 700, 0.3);
  },
  stir() {
    noise(0.35, 1400, 0.16, "bandpass");
    glide(300, 450, 0.3, "sine", 0.08);
  },
  dab(i: number) {
    noise(0.09, 3200, 0.18, "highpass");
    note(i, { type: "triangle", duration: 0.6, gain: 0.2, reverb: 0.35 });
  },
  drain() {
    glide(420, 110, 0.6, "sine", 0.18);
    for (let i = 0; i < 4; i++) glide(300 + i * 60, 160, 0.08, "sine", 0.1, 0.1 + i * 0.11);
  },
  full() {
    glide(330, 220, 0.22, "sine", 0.14);
  },
  touch() {
    tone(520, { type: "sine", duration: 0.15, gain: 0.1 });
  },
};

// --- shapes ----------------------------------------------------------------------

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/** A teardrop of paint whose round belly is centred on (x, y). */
function drawDrop(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, c: RGB, stretch = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1 / Math.sqrt(stretch), stretch);
  const g = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r * 1.2);
  g.addColorStop(0, rgbCss([Math.min(255, c[0] + 70), Math.min(255, c[1] + 70), Math.min(255, c[2] + 70)]));
  g.addColorStop(0.6, rgbCss(c));
  g.addColorStop(1, rgbCss([c[0] * 0.6, c[1] * 0.6, c[2] * 0.6]));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(0, -r * 1.7);
  ctx.bezierCurveTo(r * 0.5, -r * 0.9, r, -r * 0.4, r, 0);
  ctx.arc(0, 0, r, 0, Math.PI);
  ctx.bezierCurveTo(-r, -r * 0.4, -r * 0.5, -r * 0.9, 0, -r * 1.7);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.75)";
  ctx.beginPath();
  ctx.ellipse(-r * 0.35, -r * 0.3, r * 0.22, r * 0.34, -0.4, 0, TAU);
  ctx.fill();
  ctx.restore();
}

// --- the game ----------------------------------------------------------------------

function createColorLab(env: GameEnv, age: AgeGroup, level: number, live: { current: Live }): CanvasGame {
  const kid = age === "kid";
  const reduced = env.reduced;
  const bottles = bottlesFor(age, level);
  const cap = capacity(age);
  const challenge: Challenge | null = kid ? challengeFor(level, Math.random) : null;
  const tol = tolerance(level);

  let w = 0;
  let h = 0;
  let L: LabLayout = labLayout(1000, 700, bottles.length);
  let room: HTMLCanvasElement | null = null;
  let flaskPath: Path2D | null = null;
  const dpr = typeof window === "undefined" ? 1 : Math.min(2, window.devicePixelRatio || 1);

  // The picture.
  let picIdx = kid ? kidPicture(level) : toddlerPicture(level);
  let regionPaths: Path2D[] = [];
  let detailPaths: Path2D[] = [];
  let regionCenter: { x: number; y: number }[] = [];
  let fills: RegionState[] = [];
  let target = -1;
  let picFade = 1;
  const hitCtx = typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");

  function loadPicture(i: number) {
    picIdx = ((i % PICTURES.length) + PICTURES.length) % PICTURES.length;
    const pic = PICTURES[picIdx];
    regionPaths = pic.regions.map((r) => new Path2D(r.d));
    detailPaths = pic.details.map((d) => new Path2D(d.d));
    // A point well inside each region's visible part, for the brush and the
    // hints: sample the picture once, file each sample under its topmost
    // region, and take the inside sample nearest the average.
    const samples: { x: number; y: number }[][] = regionPaths.map(() => []);
    for (let y = 2; y < 200; y += 5) {
      for (let x = 2; x < 200; x += 5) {
        const ri = hitPiece(x, y);
        if (ri >= 0) samples[ri].push({ x, y });
      }
    }
    regionCenter = samples.map((list) => {
      if (list.length === 0) return { x: 100, y: 100 };
      let cx = 0;
      let cy = 0;
      for (const q of list) {
        cx += q.x;
        cy += q.y;
      }
      cx /= list.length;
      cy /= list.length;
      let best = list[0];
      let bd = Infinity;
      for (const q of list) {
        const d = (q.x - cx) ** 2 + (q.y - cy) ** 2;
        if (d < bd) {
          bd = d;
          best = q;
        }
      }
      return best;
    });
    fills = pic.regions.map(() => ({ color: null, prev: null, anim: 1, ox: 100, oy: 100 }));
    target = -1;
    if (kid && challenge) {
      const candidates = targetRegions(pic);
      const choice = candidates[Math.floor(Math.random() * candidates.length)];
      target = pic.regions.indexOf(choice);
      pic.regions.forEach((r, ri) => {
        if (ri !== target) fills[ri] = { color: r.color, prev: r.color, anim: 1, ox: 100, oy: 100 };
      });
    }
    picFade = 0;
  }

  /** The topmost region under a point in picture units, or -1. */
  function hitPiece(lx: number, ly: number): number {
    if (!hitCtx) return -1;
    for (let i = regionPaths.length - 1; i >= 0; i--) if (hitCtx.isPointInPath(regionPaths[i], lx, ly)) return i;
    return -1;
  }

  // The flask.
  let mix: Mix = EMPTY_MIX;
  let shown: [number, number, number] = [PAPER[0], PAPER[1], PAPER[2]];
  let fillLevel = 0;
  let wobble = 0;
  let wobbleV = 0;
  const swirls: Swirl[] = [];
  const drops: Drop[] = [];
  const squish = bottles.map(() => 0);
  const squishV = bottles.map(() => 0);
  let drainPress = 0;

  // The brush.
  let brushX = 0;
  let brushY = 0;
  let brushA = -Math.PI / 2 + 0.22;
  let brushDrag: number | null = null;
  let brushColor: RGB | null = null;
  let job: BrushJob | null = null;
  let brushWiggle = 0;
  let lastDragRegion = -1;

  const parts = new Particles(320);
  let clock = 0;
  let lastProgress = 0;
  let misses = 0;
  let used = 0;
  let struggled = false;
  let emptyTaps = 0;
  let phase: "play" | "painting" | "done" = "play";
  let doneAt = 0;
  let won = false;
  let complete = false;
  let lastMilestone = -100;
  let sayAt = -1;
  let sayText = "";
  let introDone = false;

  // --- geometry helpers ---------------------------------------------------------

  const neckW = () => L.flask.r * 0.55;
  const neckTop = () => L.flask.y - L.flask.r * 1.75;
  const restTip = () => ({ x: L.flask.x + L.flask.r * 0.06, y: L.flask.y - L.flask.r * 0.05 });
  const cardScale = () => L.card.w / 200;
  const toLocal = (x: number, y: number) => ({ x: (x - L.card.x) / cardScale(), y: (y - L.card.y) / cardScale() });
  const toScreen = (lx: number, ly: number) => ({ x: L.card.x + lx * cardScale(), y: L.card.y + ly * cardScale() });
  const inCard = (x: number, y: number) => x >= L.card.x && x <= L.card.x + L.card.w && y >= L.card.y && y <= L.card.y + L.card.h;
  const nextButton = () => ({ x: L.card.x + L.card.w / 2, y: L.card.y + L.card.h - Math.max(56, L.card.w * 0.16), r: Math.max(46, L.card.w * 0.12) });

  function bottleHit(x: number, y: number): number {
    for (let i = 0; i < L.bottles.length; i++) {
      const b = L.bottles[i];
      const padX = Math.max(10, (92 - b.w) / 2);
      const padY = Math.max(10, (92 - b.h) / 2);
      if (x > b.x - padX && x < b.x + b.w + padX && y > b.y - padY && y < b.y + b.h + padY) return i;
    }
    return -1;
  }

  function overFlask(x: number, y: number): boolean {
    const f = L.flask;
    if (Math.hypot(x - f.x, y - f.y) < f.r * 1.55) return true;
    // The air above the neck catches drops too.
    return Math.abs(x - f.x) < f.r * 1.1 && y > neckTop() - f.r * 1.2 && y < f.y;
  }

  function onDrain(x: number, y: number): boolean {
    return Math.hypot(x - L.drain.x, y - L.drain.y) < L.drain.r + 8;
  }

  function onBrush(x: number, y: number): boolean {
    const tip = restTip();
    const len = L.flask.r * 2.5;
    const hx = tip.x + Math.cos(brushA) * len;
    const hy = tip.y + Math.sin(brushA) * len;
    return Math.hypot(x - hx, y - hy) < 56 || Math.hypot(x - L.flask.x, y - L.flask.y) < L.flask.r * 1.05;
  }

  // --- build ----------------------------------------------------------------------

  function build() {
    L = labLayout(w, h, bottles.length);
    const f = L.flask;
    const nw = neckW();
    const top = neckTop();
    const th = Math.asin(nw / 2 / f.r);
    const aL = -Math.PI / 2 - th;
    const aR = -Math.PI / 2 + th;
    flaskPath = new Path2D();
    flaskPath.moveTo(f.x - nw / 2, top);
    flaskPath.lineTo(f.x - nw / 2, f.y + f.r * Math.sin(aL));
    flaskPath.arc(f.x, f.y, f.r, aL, aR, true);
    flaskPath.lineTo(f.x + nw / 2, top);
    flaskPath.closePath();
    const tip = restTip();
    if (job === null && brushDrag === null) {
      brushX = tip.x;
      brushY = tip.y;
    }
    room = paintRoom();
  }

  /** The lab behind everything, painted once per size. */
  function paintRoom(): HTMLCanvasElement | null {
    if (typeof document === "undefined") return null;
    const c = document.createElement("canvas");
    c.width = Math.ceil(w * dpr);
    c.height = Math.ceil(h * dpr);
    const g = c.getContext("2d");
    if (!g) return null;
    g.scale(dpr, dpr);
    const wall = g.createLinearGradient(0, 0, 0, h);
    wall.addColorStop(0, "#241446");
    wall.addColorStop(0.6, "#3a1f62");
    wall.addColorStop(1, "#1a1032");
    g.fillStyle = wall;
    g.fillRect(0, 0, w, h);
    // Tiles.
    const tile = Math.max(36, Math.min(w, h) * 0.07);
    g.strokeStyle = "rgba(255,255,255,0.05)";
    g.lineWidth = 2;
    for (let x = 0; x < w; x += tile) {
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x, h);
      g.stroke();
    }
    for (let y = 0; y < h; y += tile) {
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(w, y);
      g.stroke();
    }
    // Back shelves of silhouette jars, glowing faintly.
    const shelves = [h * 0.3, h * 0.62];
    shelves.forEach((sy, si) => {
      g.fillStyle = "rgba(10,5,25,0.45)";
      g.fillRect(0, sy, w, 8);
      for (let x = 20 + si * 40; x < w; x += 70 + ((x * 7) % 40)) {
        const jh = 26 + ((x * 13) % 30);
        const jw = 18 + ((x * 3) % 16);
        const hue = (x * 37) % 360;
        g.fillStyle = `hsl(${hue} 60% 55% / 0.16)`;
        roundRect(g, x, sy - jh, jw, jh, 6);
        g.fill();
        g.fillStyle = "rgba(255,255,255,0.05)";
        g.fillRect(x + 3, sy - jh + 4, 3, jh - 8);
      }
    });
    // The bottle shelf.
    const b0 = L.bottles[0];
    const bl = L.bottles[L.bottles.length - 1];
    const sy = b0.y + b0.h + 2;
    const sx0 = b0.x - 20;
    const sx1 = bl.x + bl.w + 20;
    g.fillStyle = "rgba(0,0,0,0.35)";
    roundRect(g, sx0 + 4, sy + 6, sx1 - sx0, 14, 6);
    g.fill();
    const plank = g.createLinearGradient(0, sy, 0, sy + 14);
    plank.addColorStop(0, "#e8b06a");
    plank.addColorStop(1, "#9a6228");
    g.fillStyle = plank;
    roundRect(g, sx0, sy, sx1 - sx0, 14, 6);
    g.fill();
    // The stand under the flask: a glowing heater plate.
    const f = L.flask;
    const py = f.y + f.r + 4;
    g.fillStyle = "rgba(0,0,0,0.35)";
    g.beginPath();
    g.ellipse(f.x, py + 10, f.r * 1.15, f.r * 0.2, 0, 0, TAU);
    g.fill();
    const plate = g.createLinearGradient(0, py, 0, py + 16);
    plate.addColorStop(0, "#9aa4c8");
    plate.addColorStop(1, "#4a5274");
    g.fillStyle = plate;
    roundRect(g, f.x - f.r * 0.9, py, f.r * 1.8, 14, 7);
    g.fill();
    return c;
  }

  // --- moments --------------------------------------------------------------------

  function speak(text: string, delay = 0.55) {
    sayText = text;
    sayAt = clock + delay;
  }

  function landDrop(p: Paint) {
    // A drop still in the air when the challenge was met just melts in.
    if (phase !== "play") return;
    const before = mix;
    if (totalDrops(mix) >= cap) {
      if (kid) {
        // Full: the flask will not take more. Never a buzzer.
        sfx.full();
        wobbleV += 6;
        misses++;
        checkStruggle();
        return;
      }
      // A toddler's flask starts fresh.
      mix = EMPTY_MIX;
      fillLevel = 0;
      sfx.drain();
    }
    mix = addDrop(mix, p);
    used++;
    emptyTaps = 0;
    sfx.plip(p);
    wobbleV += 9;
    swirls.push({ rgb: PAINT_RGB[p], life: 1, phase: Math.random() * TAU });
    if (swirls.length > 6) swirls.shift();
    const f = L.flask;
    const c = mixColor(mix) ?? PAPER;
    parts.burst(f.x, neckTop(), {
      count: reduced ? 6 : 14,
      speed: [80, 220],
      size: [3, 6],
      life: [0.5, 0.9],
      hues: [hueOf(c), hueOf(c) + 20],
      shapes: ["dot", "star"],
      gravity: 300,
      up: 140,
    });
    const name = colorName(mix);
    if (kid && challenge) {
      if (isMissDrop(before, mix, challenge.recipe)) {
        misses++;
        checkStruggle();
      } else {
        lastProgress = clock;
      }
      if (matches(mix, challenge.recipe, tol)) {
        startPaintingTarget();
        return;
      }
      if (name !== colorName(before)) speak(name);
    } else {
      lastProgress = clock;
      if (name !== colorName(before)) speak(name);
    }
  }

  function checkStruggle() {
    if (!struggled && misses >= 4) {
      struggled = true;
      live.current.onStruggle();
    }
  }

  function drain() {
    if (totalDrops(mix) === 0) {
      sfx.touch();
      drainPress = 1;
      return;
    }
    if (kid && challenge && hasStray(mix, challenge.recipe)) lastProgress = clock;
    mix = EMPTY_MIX;
    drainPress = 1;
    sfx.drain();
    swirls.length = 0;
    wobbleV -= 6;
  }

  function startBrush(region: number, lx: number, ly: number, color: RGB) {
    if (job && !job.painted) paintRegion(job.region, job.lx, job.ly, job.color);
    job = { region, lx, ly, color, t: 0, painted: false, fromX: brushX, fromY: brushY };
  }

  function paintRegion(i: number, lx: number, ly: number, c: RGB) {
    const st = fills[i];
    fills[i] = { color: c, prev: st.color, anim: 0, ox: lx, oy: ly };
    sfx.dab(i);
    const s = toScreen(lx, ly);
    parts.burst(s.x, s.y, {
      count: reduced ? 8 : 18,
      speed: [100, 300],
      size: [3, 7],
      life: [0.5, 1],
      hues: [hueOf(c), hueOf(c) + 30, 50],
      shapes: ["star", "dot", "heart"],
      gravity: 240,
    });
    if (!kid) {
      lastProgress = clock;
      if (!complete && fills.every((f) => f.color !== null)) {
        complete = true;
        cheer(3);
        speak("Beautiful!", 0.4);
        const cs = toScreen(100, 100);
        for (let k = 0; k < 3; k++) {
          parts.burst(cs.x + (k - 1) * L.card.w * 0.3, cs.y - L.card.h * 0.2, {
            count: reduced ? 10 : 26,
            speed: [140, 420],
            size: [3, 8],
            life: [0.8, 1.5],
            shapes: ["star", "confetti", "heart"],
            gravity: 260,
          });
        }
        if (clock - lastMilestone >= 20) {
          lastMilestone = clock;
          live.current.onWin(1, { keepPlaying: true });
        }
      }
    }
  }

  function startPaintingTarget() {
    if (!challenge || target < 0) return;
    phase = "painting";
    const c = regionCenter[target];
    startBrush(target, c.x, c.y, mixColor(mix) ?? PAPER);
    const name = challenge.name;
    speak(`${name[0].toUpperCase()}${name.slice(1)}! You did it!`, 0.2);
  }

  function hueOf(c: RGB): number {
    const r = c[0] / 255;
    const g = c[1] / 255;
    const b = c[2] / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    if (max === min) return 50;
    let hh: number;
    if (max === r) hh = ((g - b) / (max - min)) % 6;
    else if (max === g) hh = (b - r) / (max - min) + 2;
    else hh = (r - g) / (max - min) + 4;
    return (hh * 60 + 360) % 360;
  }

  // --- drawing --------------------------------------------------------------------

  function drawAmbient(ctx: CanvasRenderingContext2D, t: number) {
    if (room) ctx.drawImage(room, 0, 0, w, h);
    const at = reduced ? 0 : t;
    // Bubbles rising from the back shelves.
    for (let i = 0; i < 12; i++) {
      const x = ((i * 89 + 30) % Math.max(1, w)) + Math.sin(at * 0.8 + i) * 8;
      const y = h - (((i * 71 + at * (18 + (i % 4) * 7)) % (h + 30)) - 10);
      ctx.strokeStyle = `hsl(${(i * 47) % 360} 90% 75% / 0.25)`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(x, y, 3 + (i % 3) * 2.5, 0, TAU);
      ctx.stroke();
    }
    glow(ctx, L.flask.x, L.flask.y, L.flask.r * 3, `rgba(${Math.round(shown[0])},${Math.round(shown[1])},${Math.round(shown[2])},0.22)`, totalDrops(mix) > 0 ? 1 : 0.3);
  }

  function drawBottle(ctx: CanvasRenderingContext2D, i: number, b: Box, t: number, hint: boolean) {
    const p = bottles[i];
    const c = PAINT_RGB[p];
    const s = 1 - squish[i] * 0.12;
    const bounce = hint ? Math.abs(Math.sin(t * 6)) * 10 : 0;
    ctx.save();
    ctx.translate(b.x + b.w / 2, b.y + b.h - bounce);
    ctx.scale(1 + squish[i] * 0.1, s);
    const bw = b.w;
    const bh = b.h;
    // shadow
    ctx.fillStyle = "rgba(0,0,0,0.25)";
    ctx.beginPath();
    ctx.ellipse(0, 0, bw * 0.48, bw * 0.1, 0, 0, TAU);
    ctx.fill();
    // nozzle + cap
    ctx.fillStyle = "#f4f4f8";
    roundRect(ctx, -bw * 0.12, -bh * 1.0, bw * 0.24, bh * 0.18, bw * 0.06);
    ctx.fill();
    ctx.fillStyle = rgbCss(c);
    roundRect(ctx, -bw * 0.28, -bh * 0.86, bw * 0.56, bh * 0.14, bw * 0.08);
    ctx.fill();
    // body
    const g = ctx.createLinearGradient(-bw / 2, 0, bw / 2, 0);
    g.addColorStop(0, rgbCss([c[0] * 0.7, c[1] * 0.7, c[2] * 0.7]));
    g.addColorStop(0.35, rgbCss([Math.min(255, c[0] + 40), Math.min(255, c[1] + 40), Math.min(255, c[2] + 40)]));
    g.addColorStop(1, rgbCss([c[0] * 0.55, c[1] * 0.55, c[2] * 0.55]));
    ctx.fillStyle = g;
    roundRect(ctx, -bw / 2, -bh * 0.74, bw, bh * 0.74, bw * 0.24);
    ctx.fill();
    // label band (blank, glossy)
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    roundRect(ctx, -bw * 0.38, -bh * 0.46, bw * 0.76, bh * 0.2, bw * 0.08);
    ctx.fill();
    drawDrop(ctx, 0, -bh * 0.34, bw * 0.09, c);
    // highlight
    ctx.fillStyle = "rgba(255,255,255,0.45)";
    roundRect(ctx, -bw * 0.38, -bh * 0.7, bw * 0.12, bh * 0.56, bw * 0.06);
    ctx.fill();
    // a drip on the nozzle
    drawDrop(ctx, bw * 0.02, -bh * 1.0 + Math.sin(t * 2 + i) * 1.5, bw * 0.05, c);
    ctx.restore();
  }

  function drawFlask(ctx: CanvasRenderingContext2D, t: number) {
    if (!flaskPath) return;
    const f = L.flask;
    const at = reduced ? 0 : t;
    // glass back
    ctx.fillStyle = "rgba(200,230,255,0.12)";
    ctx.fill(flaskPath);
    // liquid
    if (fillLevel > 0.005) {
      ctx.save();
      ctx.clip(flaskPath);
      const depth = f.r * 2 * 0.94;
      const surf = f.y + f.r - fillLevel * depth;
      const amp = 2 + Math.abs(wobble) * 0.6 + (swirls.length ? 2 : 0);
      const col = shown;
      const g = ctx.createLinearGradient(0, surf, 0, f.y + f.r);
      g.addColorStop(0, `rgb(${Math.min(255, col[0] + 50)},${Math.min(255, col[1] + 50)},${Math.min(255, col[2] + 50)})`);
      g.addColorStop(0.4, `rgb(${col[0]},${col[1]},${col[2]})`);
      g.addColorStop(1, `rgb(${col[0] * 0.62},${col[1] * 0.62},${col[2] * 0.62})`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(f.x - f.r * 1.2, f.y + f.r + 4);
      for (let x = -1.2; x <= 1.21; x += 0.1) {
        ctx.lineTo(f.x + x * f.r, surf + Math.sin(x * 4 + at * 4) * amp + x * wobble * 2);
      }
      ctx.lineTo(f.x + f.r * 1.2, f.y + f.r + 4);
      ctx.closePath();
      ctx.fill();
      // The fluid: soft blobs circling inside, and fresh paint spiralling in.
      ctx.save();
      ctx.clip();
      for (let i = 0; i < 3; i++) {
        const a = at * (0.7 + i * 0.25) + i * 2.1;
        const bx = f.x + Math.cos(a) * f.r * 0.45;
        const by = f.y + f.r * 0.2 + Math.sin(a) * f.r * 0.35;
        glow(ctx, bx, by, f.r * 0.7, i === 1 ? "rgba(255,255,255,0.22)" : `rgba(${col[0] * 0.5},${col[1] * 0.5},${col[2] * 0.5},0.3)`);
      }
      for (const s of swirls) {
        ctx.strokeStyle = rgbCss(s.rgb, s.life * 0.85);
        ctx.lineWidth = f.r * 0.12 * s.life + 2;
        ctx.lineCap = "round";
        ctx.beginPath();
        const spin = (1 - s.life) * 7 + s.phase;
        for (let k = 0; k <= 24; k++) {
          const u = k / 24;
          const rr = f.r * (0.15 + 0.6 * u) * (0.6 + 0.4 * s.life);
          const a = spin + u * 5;
          const x = f.x + Math.cos(a) * rr;
          const y = f.y + f.r * 0.15 + Math.sin(a) * rr * 0.7;
          if (k === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      // bubbles
      for (let i = 0; i < 6; i++) {
        const bx = f.x + Math.sin(i * 2.3 + at) * f.r * 0.5;
        const by = f.y + f.r - ((i * 37 + at * 40) % (f.r * 2 * fillLevel + 1));
        ctx.fillStyle = "rgba(255,255,255,0.45)";
        ctx.beginPath();
        ctx.arc(bx, by, 2 + (i % 3), 0, TAU);
        ctx.fill();
      }
      ctx.restore();
      ctx.restore();
    }
  }

  function drawFlaskFront(ctx: CanvasRenderingContext2D) {
    if (!flaskPath) return;
    const f = L.flask;
    const nw = neckW();
    const top = neckTop();
    ctx.strokeStyle = "rgba(230,245,255,0.75)";
    ctx.lineWidth = Math.max(3, f.r * 0.035);
    ctx.stroke(flaskPath);
    // rim
    ctx.fillStyle = "rgba(230,245,255,0.8)";
    roundRect(ctx, f.x - nw * 0.65, top - 6, nw * 1.3, 10, 5);
    ctx.fill();
    // shine
    ctx.strokeStyle = "rgba(255,255,255,0.6)";
    ctx.lineWidth = Math.max(3, f.r * 0.07);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(f.x, f.y, f.r * 0.8, Math.PI * 1.05, Math.PI * 1.35);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(f.x - nw * 0.25, top + 8);
    ctx.lineTo(f.x - nw * 0.25, top + f.r * 0.55);
    ctx.stroke();
    // measuring marks
    ctx.strokeStyle = "rgba(255,255,255,0.35)";
    ctx.lineWidth = 2;
    for (let i = 1; i <= 3; i++) {
      const y = f.y + f.r - (i / 4) * f.r * 1.8;
      ctx.beginPath();
      ctx.moveTo(f.x + f.r * 0.55, y);
      ctx.lineTo(f.x + f.r * 0.72, y);
      ctx.stroke();
    }
  }

  function drawBrush(ctx: CanvasRenderingContext2D, x: number, y: number, a: number, color: RGB | null) {
    const len = L.flask.r * 2.5;
    const wd = Math.max(8, L.flask.r * 0.11);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a + Math.PI / 2);
    // bristles (tip at 0,0)
    ctx.fillStyle = color ? rgbCss(color) : "#f2e2c4";
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(-wd * 1.1, -len * 0.08, -wd * 0.7, -len * 0.18);
    ctx.lineTo(wd * 0.7, -len * 0.18);
    ctx.quadraticCurveTo(wd * 1.1, -len * 0.08, 0, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.35)";
    ctx.fillRect(-wd * 0.3, -len * 0.16, wd * 0.18, len * 0.12);
    // ferrule
    const fg = ctx.createLinearGradient(-wd, 0, wd, 0);
    fg.addColorStop(0, "#8a92b0");
    fg.addColorStop(0.4, "#f4f6ff");
    fg.addColorStop(1, "#6a7290");
    ctx.fillStyle = fg;
    roundRect(ctx, -wd * 0.75, -len * 0.3, wd * 1.5, len * 0.12, 3);
    ctx.fill();
    // handle
    const hg = ctx.createLinearGradient(-wd, 0, wd, 0);
    hg.addColorStop(0, "#c2410c");
    hg.addColorStop(0.4, "#fb923c");
    hg.addColorStop(1, "#9a3412");
    ctx.fillStyle = hg;
    roundRect(ctx, -wd * 0.5, -len, wd, len * 0.71, wd * 0.5);
    ctx.fill();
    ctx.restore();
  }

  function drawCard(ctx: CanvasRenderingContext2D, t: number) {
    const c = L.card;
    const s = cardScale();
    const pic = PICTURES[picIdx];
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    roundRect(ctx, c.x + 6, c.y + 12, c.w, c.h, 22);
    ctx.fill();
    ctx.save();
    roundRect(ctx, c.x, c.y, c.w, c.h, 22);
    ctx.clip();
    ctx.globalAlpha = clamp(picFade, 0, 1);
    ctx.translate(c.x, c.y);
    ctx.scale(s, s);
    // fills
    pic.regions.forEach((_, i) => {
      const st = fills[i];
      const path = regionPaths[i];
      ctx.fillStyle = rgbCss(st.prev ?? PAPER);
      if (st.anim < 1) {
        ctx.fill(path);
        ctx.save();
        ctx.clip(path);
        ctx.fillStyle = rgbCss(st.color ?? PAPER);
        ctx.beginPath();
        ctx.arc(st.ox, st.oy, easeOut(st.anim) * 300, 0, TAU);
        ctx.fill();
        ctx.restore();
      } else {
        ctx.fillStyle = rgbCss(st.color ?? PAPER);
        ctx.fill(path);
      }
      if (i === target && phase === "play" && challenge) {
        // The blank part glows with the colour it wants.
        const pulse = 0.5 + 0.5 * Math.sin(t * 4);
        ctx.save();
        ctx.clip(path);
        ctx.strokeStyle = rgbCss(mixColor(challenge.recipe) ?? PAPER, 0.25 + 0.2 * pulse);
        ctx.lineWidth = 3;
        for (let k = -200; k < 200; k += 10) {
          ctx.beginPath();
          ctx.moveTo(k, 0);
          ctx.lineTo(k + 200, 200);
          ctx.stroke();
        }
        ctx.restore();
      }
    });
    // ink
    ctx.strokeStyle = INK;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    pic.regions.forEach((r, i) => {
      if (r.bg) return;
      ctx.lineWidth = 3.2;
      ctx.stroke(regionPaths[i]);
    });
    pic.details.forEach((d, i) => {
      if (d.fill) {
        ctx.fillStyle = d.fill;
        ctx.fill(detailPaths[i]);
        ctx.lineWidth = 1.6;
        ctx.stroke(detailPaths[i]);
      } else {
        ctx.lineWidth = d.width ?? 3;
        ctx.stroke(detailPaths[i]);
      }
    });
    if (target >= 0 && phase === "play" && challenge) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 4);
      ctx.strokeStyle = `rgba(255,255,255,${0.5 + 0.5 * pulse})`;
      ctx.lineWidth = 2.5;
      ctx.setLineDash([6, 6]);
      ctx.lineDashOffset = -t * 20;
      ctx.stroke(regionPaths[target]);
      ctx.setLineDash([]);
    }
    ctx.restore();
    ctx.globalAlpha = 1;
    // paper gloss + frame
    const gl = ctx.createLinearGradient(c.x, c.y, c.x + c.w, c.y + c.h);
    gl.addColorStop(0, "rgba(255,255,255,0.18)");
    gl.addColorStop(0.4, "rgba(255,255,255,0)");
    ctx.fillStyle = gl;
    roundRect(ctx, c.x, c.y, c.w, c.h, 22);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.85)";
    ctx.lineWidth = 5;
    ctx.stroke();
  }

  function easeOut(x: number) {
    return 1 - Math.pow(1 - clamp(x, 0, 1), 3);
  }

  function drawDrain(ctx: CanvasRenderingContext2D, t: number, hint: boolean) {
    const d = L.drain;
    const press = drainPress;
    const pulse = hint ? 0.5 + 0.5 * Math.sin(t * 6) : 0;
    const full = kid && totalDrops(mix) >= cap;
    if (hint || full) glow(ctx, d.x, d.y, d.r * 1.9, "rgba(120,220,255,0.9)", 0.4 + 0.4 * pulse);
    const r = d.r * (1 - press * 0.1);
    // pipe from the flask
    ctx.strokeStyle = "#7a84a8";
    ctx.lineWidth = Math.max(8, L.flask.r * 0.12);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(L.flask.x + L.flask.r * 0.7, L.flask.y + L.flask.r * 0.6);
    ctx.quadraticCurveTo(d.x - d.r, d.y + d.r * 0.6, d.x, d.y);
    ctx.stroke();
    const g = ctx.createRadialGradient(d.x - r * 0.3, d.y - r * 0.4, r * 0.1, d.x, d.y, r);
    g.addColorStop(0, "#b8f0ff");
    g.addColorStop(0.55, "#3aa8e0");
    g.addColorStop(1, "#1a5a98");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(d.x, d.y, r, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.7)";
    ctx.lineWidth = 3;
    ctx.stroke();
    // a down-swirl: the water going away
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = Math.max(4, r * 0.12);
    ctx.beginPath();
    for (let k = 0; k <= 30; k++) {
      const u = k / 30;
      const a = u * TAU * 1.6 + (reduced ? 0 : t * 2) * press;
      const rr = r * 0.55 * (1 - u * 0.8);
      const x = d.x + Math.cos(a) * rr;
      const y = d.y + Math.sin(a) * rr * 0.8;
      if (k === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,0.5)";
    ctx.beginPath();
    ctx.ellipse(d.x - r * 0.35, d.y - r * 0.45, r * 0.3, r * 0.15, -0.5, 0, TAU);
    ctx.fill();
  }

  function drawSwatch(ctx: CanvasRenderingContext2D, t: number) {
    if (!challenge) return;
    const s = L.swatch;
    const c = mixColor(challenge.recipe) ?? PAPER;
    const close = totalDrops(mix) === 0 ? 0 : clamp(1 - mixDistance(mix, challenge.recipe) / 1.2, 0, 1);
    glow(ctx, s.x, s.y, s.r * 2.2, rgbCss(c, 0.8), 0.35 + 0.45 * close);
    // a splat shape
    ctx.fillStyle = rgbCss(c);
    ctx.beginPath();
    for (let i = 0; i <= 16; i++) {
      const a = (i / 16) * TAU;
      const rr = s.r * (1 + 0.12 * Math.sin(a * 5 + 1));
      const x = s.x + Math.cos(a) * rr;
      const y = s.y + Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.9)";
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,0.55)";
    ctx.beginPath();
    ctx.ellipse(s.x - s.r * 0.35, s.y - s.r * 0.4, s.r * 0.3, s.r * 0.16, -0.6, 0, TAU);
    ctx.fill();
    // sparkles that grow as the flask gets close
    for (let i = 0; i < 3; i++) {
      const a = t * 1.5 + (i / 3) * TAU;
      const sz = s.r * 0.22 * (0.4 + close);
      ctx.fillStyle = "rgba(255,250,200,0.9)";
      star(ctx, s.x + Math.cos(a) * s.r * 1.35, s.y + Math.sin(a) * s.r * 1.35, sz, sz * 0.4, 4);
      ctx.fill();
    }
  }

  function drawFinger(ctx: CanvasRenderingContext2D, fromX: number, fromY: number, toX: number, toY: number, tt: number, t: number) {
    const cycle = (tt % 2) / 1.5;
    const u = clamp(cycle, 0, 1);
    const e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
    const arc = Math.hypot(toX - fromX, toY - fromY) * 0.2;
    for (let i = 1; i <= 4; i++) {
      const eb = Math.max(0, e - i * 0.06);
      glow(ctx, lerp(fromX, toX, eb), lerp(fromY, toY, eb) - Math.sin(eb * Math.PI) * arc, 10, "rgba(255,255,255,0.8)", 0.5 - i * 0.1);
    }
    const x = lerp(fromX, toX, e);
    const y = lerp(fromY, toY, e) - Math.sin(e * Math.PI) * arc;
    ctx.fillStyle = "rgba(255,255,255,0.88)";
    ctx.beginPath();
    ctx.arc(x, y, 16, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = "#ff5fd2";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(x, y, 22 + Math.sin(t * 8) * 2, 0, TAU);
    ctx.stroke();
  }

  function drawTapHint(ctx: CanvasRenderingContext2D, x: number, y: number, t: number) {
    const k = (t * 1.2) % 1;
    ctx.strokeStyle = `rgba(255,255,255,${1 - k})`;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(x, y, 14 + k * 30, 0, TAU);
    ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.beginPath();
    ctx.arc(x, y, 14, 0, TAU);
    ctx.fill();
  }

  function drawNext(ctx: CanvasRenderingContext2D, t: number) {
    const b = nextButton();
    const pop = easeOutBack(clamp(picFade, 0, 1));
    const r = b.r * (0.95 + 0.05 * Math.sin(t * 4)) * pop;
    glow(ctx, b.x, b.y, r * 2, "rgba(255,220,120,0.9)", 0.6);
    const g = ctx.createRadialGradient(b.x - r * 0.3, b.y - r * 0.4, r * 0.1, b.x, b.y, r);
    g.addColorStop(0, "#fff3b0");
    g.addColorStop(0.5, "#ffb020");
    g.addColorStop(1, "#d86a00");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(b.x, b.y, r, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.moveTo(b.x - r * 0.3, b.y - r * 0.42);
    ctx.lineTo(b.x + r * 0.42, b.y);
    ctx.lineTo(b.x - r * 0.3, b.y + r * 0.42);
    ctx.closePath();
    ctx.fill();
  }

  // --- the canvas game -------------------------------------------------------------

  loadPicture(picIdx);
  picFade = 1;

  return {
    resize(nw, nh) {
      w = nw;
      h = nh;
      build();
    },

    frame(ctx, dt, t) {
      const paused = live.current.paused;
      if (!paused) clock += dt;

      if (!introDone && clock > 0.6) {
        introDone = true;
        if (challenge) say(`Make ${challenge.name}!`);
      }
      if (sayAt >= 0 && clock >= sayAt) {
        say(sayText);
        sayAt = -1;
      }

      // --- update: the flask ---
      const want = mixColor(mix);
      const tgt = want ?? shown;
      const k = 1 - Math.exp(-dt * 2.6);
      shown = [lerp(shown[0], tgt[0], k), lerp(shown[1], tgt[1], k), lerp(shown[2], tgt[2], k)];
      const lvl = totalDrops(mix) === 0 ? 0 : 0.16 + 0.74 * Math.min(1, totalDrops(mix) / cap);
      fillLevel += (lvl - fillLevel) * (1 - Math.exp(-dt * 5));
      [wobble, wobbleV] = spring(wobble, wobbleV, 0, dt, 60, 4);
      for (const s of swirls) s.life -= dt * 0.45;
      while (swirls.length && swirls[0].life <= 0) swirls.shift();
      for (let i = 0; i < squish.length; i++) [squish[i], squishV[i]] = spring(squish[i], squishV[i], 0, dt, 220, 10);
      drainPress = Math.max(0, drainPress - dt * 2.5);
      picFade = Math.min(1, picFade + dt * 2.5);
      for (const f of fills) if (f.anim < 1) f.anim = Math.min(1, f.anim + dt * 2.4);
      brushWiggle = Math.max(0, brushWiggle - dt * 2.5);

      // --- update: drops ---
      const nt = { x: L.flask.x, y: neckTop() };
      for (let i = drops.length - 1; i >= 0; i--) {
        const d = drops[i];
        if (d.splat > 0) {
          d.splat -= dt * 1.6;
          if (d.splat <= 0) drops.splice(i, 1);
          continue;
        }
        if (d.pointer !== null) continue;
        if (d.fly >= 0) {
          d.fly += dt / 0.42;
          if (d.fly >= 1) {
            drops.splice(i, 1);
            landDrop(d.paint);
          }
        }
      }

      // --- update: the brush ---
      const tip = restTip();
      if (job) {
        job.t += dt / 0.32;
        const target2 = toScreen(job.lx, job.ly);
        if (job.t < 1) {
          const e = easeOut(job.t);
          brushX = lerp(job.fromX, target2.x, e);
          brushY = lerp(job.fromY, target2.y, e) - Math.sin(e * Math.PI) * 60;
          brushA = lerp(-Math.PI / 2 + 0.22, -Math.PI / 2 - 0.5, e);
        } else if (job.t < 2) {
          if (!job.painted) {
            job.painted = true;
            paintRegion(job.region, job.lx, job.ly, job.color);
          }
          const dab = Math.sin((job.t - 1) * Math.PI * 3) * 8;
          brushX = target2.x + dab;
          brushY = target2.y - Math.abs(dab) * 0.5;
        } else if (job.t < 3) {
          const e = easeOut(job.t - 2);
          brushX = lerp(target2.x, tip.x, e);
          brushY = lerp(target2.y, tip.y, e) - Math.sin(e * Math.PI) * 60;
          brushA = lerp(-Math.PI / 2 - 0.5, -Math.PI / 2 + 0.22, e);
        } else {
          const finishedRegion = job.region;
          job = null;
          brushX = tip.x;
          brushY = tip.y;
          if (phase === "painting" && finishedRegion === target) {
            phase = "done";
            doneAt = clock;
            cheer(4);
          }
        }
      } else if (brushDrag === null) {
        brushX += (tip.x - brushX) * (1 - Math.exp(-dt * 10));
        brushY += (tip.y - brushY) * (1 - Math.exp(-dt * 10));
        brushA += (-Math.PI / 2 + 0.22 - brushA) * (1 - Math.exp(-dt * 10));
      }
      brushColor = mixColor(mix) ?? (job ? job.color : null);

      if (phase === "done" && !won && !paused && clock - doneAt > 1.3 && challenge) {
        won = true;
        live.current.onWin(starsForDrops(used, challenge.recipe));
      }
      parts.update(dt);

      // --- hint ---
      const idle = clock - lastProgress;
      let hintBottle = -1;
      let hintDrain = false;
      let hintFrom: { x: number; y: number } | null = null;
      let hintTo: { x: number; y: number } | null = null;
      let hintTap: { x: number; y: number } | null = null;
      if (idle > 6 && phase === "play" && !paused && drops.every((d) => d.pointer === null) && brushDrag === null && !job) {
        if (challenge) {
          const nx = nextNeeded(mix, challenge.recipe);
          if (nx === "drain") hintDrain = true;
          else hintBottle = bottles.indexOf(nx);
        } else if (totalDrops(mix) === 0) {
          hintBottle = Math.floor(idle / 4) % bottles.length;
        } else if (!complete) {
          const blank = fills.findIndex((f) => f.color === null);
          if (blank >= 0) hintTap = toScreen(regionCenter[blank].x, regionCenter[blank].y);
        }
        if (hintBottle >= 0) {
          const b = L.bottles[hintBottle];
          hintFrom = { x: b.x + b.w / 2, y: b.y + b.h * 0.2 };
          hintTo = nt;
        }
      }

      // --- draw ---
      drawAmbient(ctx, t);
      L.bottles.forEach((b, i) => drawBottle(ctx, i, b, t, i === hintBottle));
      drawCard(ctx, t);
      if (!kid && complete && phase === "play") drawNext(ctx, t);
      if (challenge && phase === "play") drawSwatch(ctx, t);
      drawDrain(ctx, t, hintDrain);
      drawFlask(ctx, t);
      const brushOut = job !== null || brushDrag !== null;
      if (!brushOut) drawBrush(ctx, brushX, brushY, brushA + Math.sin(brushWiggle * 20) * brushWiggle * 0.3, brushColor);
      drawFlaskFront(ctx);
      if (brushOut) drawBrush(ctx, brushX, brushY, brushA, brushColor);
      for (const d of drops) {
        if (d.splat > 0) {
          ctx.globalAlpha = d.splat;
          const c = PAINT_RGB[d.paint];
          ctx.fillStyle = rgbCss(c);
          ctx.beginPath();
          ctx.ellipse(d.x, d.y, 18 * (1.4 - d.splat * 0.4), 8 * (1.4 - d.splat * 0.4), 0, 0, TAU);
          ctx.fill();
          ctx.globalAlpha = 1;
          continue;
        }
        let x = d.x;
        let y = d.y;
        let stretch = 1;
        if (d.pointer === null && d.fly >= 0) {
          const e = clamp(d.fly, 0, 1);
          x = lerp(d.fx, nt.x, e);
          y = lerp(d.fy, nt.y, e) - Math.sin(e * Math.PI) * Math.max(40, Math.abs(nt.x - d.fx) * 0.35);
          stretch = 1 + e * 0.4;
        }
        // shadow while carried
        if (d.pointer !== null) {
          ctx.fillStyle = "rgba(0,0,0,0.25)";
          ctx.beginPath();
          ctx.ellipse(x + 6, y + 26, 14, 5, 0, 0, TAU);
          ctx.fill();
        }
        drawDrop(ctx, x, y, d.pointer !== null ? 18 : 14, PAINT_RGB[d.paint], stretch);
      }
      ctx.globalCompositeOperation = "lighter";
      parts.draw(ctx);
      ctx.globalCompositeOperation = "source-over";
      if (hintFrom && hintTo) drawFinger(ctx, hintFrom.x, hintFrom.y, hintTo.x, hintTo.y, idle - 6, t);
      if (hintDrain) drawTapHint(ctx, L.drain.x, L.drain.y, t);
      if (hintTap) drawTapHint(ctx, hintTap.x, hintTap.y, t);
    },

    down(p: GamePointer) {
      if (live.current.paused || phase !== "play") return;
      // The toddler's next picture.
      if (!kid && complete) {
        const b = nextButton();
        if (Math.hypot(p.x - b.x, p.y - b.y) < b.r + 14) {
          loadPicture(picIdx + 1);
          complete = false;
          lastProgress = clock;
          cheer(1);
          return;
        }
      }
      const bi = bottleHit(p.x, p.y);
      if (bi >= 0) {
        const b = L.bottles[bi];
        squishV[bi] += 8;
        sfx.squeeze(bottles[bi]);
        drops.push({
          paint: bottles[bi],
          x: b.x + b.w / 2,
          y: b.y,
          vx: 0,
          vy: 0,
          pointer: p.id,
          fly: -1,
          fx: 0,
          fy: 0,
          splat: 0,
          downAt: clock,
          moved: 0,
          bottle: bi,
        });
        return;
      }
      if (onDrain(p.x, p.y)) {
        drain();
        return;
      }
      if (inCard(p.x, p.y)) {
        const lp = toLocal(p.x, p.y);
        const ri = hitPiece(lp.x, lp.y);
        if (ri < 0) return;
        if (kid) {
          // The picture is the reward in a challenge; touching it just sparkles.
          sfx.touch();
          parts.burst(p.x, p.y, { count: 6, speed: [40, 120], size: [2, 4], life: [0.3, 0.6], shapes: ["star"], gravity: 0 });
          if (ri === target) brushWiggle = 1;
          return;
        }
        const c = mixColor(mix);
        if (!c) {
          brushWiggle = 1;
          wobbleV += 5;
          sfx.touch();
          emptyTaps++;
          if (emptyTaps >= 4 && !struggled) {
            struggled = true;
            live.current.onStruggle();
          }
          return;
        }
        startBrush(ri, lp.x, lp.y, c);
        return;
      }
      if (onBrush(p.x, p.y)) {
        if (kid) {
          sfx.stir();
          swirls.push({ rgb: [255, 255, 255], life: 0.6, phase: Math.random() * TAU });
          if (totalDrops(mix) > 0) speak(colorName(mix), 0.1);
          return;
        }
        if (totalDrops(mix) === 0) {
          brushWiggle = 1;
          sfx.touch();
          return;
        }
        if (job) {
          if (!job.painted) paintRegion(job.region, job.lx, job.ly, job.color);
          job = null;
        }
        brushDrag = p.id;
        lastDragRegion = -1;
        brushX = p.x;
        brushY = p.y;
        brushA = -Math.PI / 2 - 0.4;
        sfx.stir();
        return;
      }
      // Anywhere else: a little sparkle.
      sfx.touch();
      parts.burst(p.x, p.y, { count: 6, speed: [40, 120], size: [2, 4], life: [0.3, 0.6], shapes: ["star", "dot"], gravity: 0 });
    },

    move(p: GamePointer) {
      if (brushDrag === p.id) {
        brushX = p.x;
        brushY = p.y;
        if (live.current.paused) return;
        if (inCard(p.x, p.y)) {
          const lp = toLocal(p.x, p.y);
          const ri = hitPiece(lp.x, lp.y);
          const c = mixColor(mix);
          if (ri >= 0 && c && ri !== lastDragRegion) {
            lastDragRegion = ri;
            const cur = fills[ri].color;
            if (!cur || cur[0] !== c[0] || cur[1] !== c[1] || cur[2] !== c[2]) paintRegion(ri, lp.x, lp.y, c);
          }
        } else {
          lastDragRegion = -1;
        }
        return;
      }
      const d = drops.find((q) => q.pointer === p.id);
      if (!d) return;
      d.moved += Math.hypot(p.x - d.x, p.y - d.y);
      // A slight lag spring: the drop trails the finger.
      d.x += (p.x - d.x) * 0.6;
      d.y += (p.y - 10 - d.y) * 0.6;
    },

    up(p: GamePointer) {
      if (brushDrag === p.id) {
        brushDrag = null;
        return;
      }
      const d = drops.find((q) => q.pointer === p.id);
      if (!d) return;
      d.pointer = null;
      if (live.current.paused || phase !== "play") {
        d.splat = 1;
        return;
      }
      const tap = d.moved < 14 && clock - d.downAt < 0.45;
      if (tap || overFlask(p.x, p.y)) {
        // A tap squirts it in by itself; a drop over the flask falls in.
        if (tap) {
          const b = L.bottles[d.bottle];
          d.x = b.x + b.w / 2;
          d.y = b.y;
          squishV[d.bottle] += 10;
        }
        d.fx = d.x;
        d.fy = d.y;
        d.fly = 0;
        return;
      }
      d.splat = 1;
      sfx.splat();
    },
  };
}

export function ColorLab({ age, level, onWin, onStruggle, paused }: ArcadeGameProps) {
  // The canvas game is made once per mount; callbacks and the pause flag
  // reach it through this ref so a parent re-render never resets the lab.
  const live = useRef<Live>({ onWin, onStruggle, paused });
  useEffect(() => {
    live.current = { onWin, onStruggle, paused };
  }, [onWin, onStruggle, paused]);
  const [create] = useState(() => (env: GameEnv) => createColorLab(env, age === "baby" ? "toddler" : age, level, live));
  return (
    <div className="bns-game">
      <GameCanvas create={create} />
    </div>
  );
}

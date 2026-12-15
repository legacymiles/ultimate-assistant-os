"use client";

// ---------------------------------------------------------------------------
// Music Maker — a step sequencer for 3-to-6-year-olds.
//
// Five animal musicians sit down the left side of a little stage: the drum
// frog, the bell bird, the bass bear, the piano cat and the shaker monkey.
// Each has a row of glass cells. Tap a cell and it lights; a glowing playhead
// sweeps across and loops, and every lit cell makes its animal bounce and
// play as the playhead passes.
//
// Design decisions, in plain words:
//
//   - Nothing can sound bad. Every pitched note is pentatonic and follows a
//     gentle melody contour across the bar (musicmaker.ts), so random taps are
//     a tune. From level 4 tapping a lit cell again makes it taller and
//     higher (three heights, then off).
//   - Timing is on the AudioContext clock, not on timers. A look-ahead
//     scheduler (woken every 25 ms and every frame, it does not matter which)
//     books each step exactly one step after the last, ~120 ms ahead. The
//     playhead you see is driven by the same clock, so the bounce lands on
//     the beat. Everything plays into this game's own gain node, which is cut
//     and disconnected on Stop and on unmount — no note outlives the game.
//   - Tapping a cell starts the music by itself the first time (a child who
//     has not found Play still hears their song); the big Play/Stop button and
//     a turtle↔rabbit tempo slider sit along the bottom, with three pictured
//     presets (rain, party, lullaby) and a clear button that needs two taps so
//     a song is never wiped by accident.
//   - Swiping across cells paints them, because that is what small hands do.
//   - The cheer: a pattern with enough lit cells (6 / 8 / 10 by level, and
//     from level 6 more than one animal) that the child changed themselves,
//     left to loop twice → onWin(1, { keepPlaying: true }), at most every 30 s.
//   - Levels: 8 steps, then pitch heights (4+), 16 steps (5+), sleepy
//     animals you can tap to hush a row (7+), and bigger songs to earn a cheer.
//   - The song and tempo are saved to localStorage and come back.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useRef } from "react";
import { GameCanvas, type CanvasGame, type GameEnv, type GamePointer } from "./GameCanvas";
import type { ArcadeGameProps } from "../arcade/types";
import { Particles, TAU, clamp, glow, hsl, rand, spring, star } from "@/lib/baby-no-scroll/fx";
import { audio } from "@/lib/baby-no-scroll/audio";
import {
  PRESET_IDS,
  ROWS,
  ROW_HUE,
  STORAGE_KEY,
  bpmFromSlider,
  cellAt,
  cellRect,
  charAt,
  charRect,
  emptyGrid,
  flattenGrid,
  inRect,
  litCount,
  musicLayout,
  musicLevel,
  parseSong,
  pitchStep,
  planSteps,
  presetGrid,
  rowsUsed,
  serializeSong,
  shouldCelebrate,
  sliderFromBpm,
  stepDuration,
  stepFreq,
  toggleCell,
  type Clock,
  type Grid,
  type MusicLayout,
  type Planned,
  type PresetId,
  type Rect,
  type Row,
} from "@/lib/baby-no-scroll/games/musicmaker";

// --- this game's own sound bus ------------------------------------------------------

interface Bus {
  ctx: AudioContext;
  out: GainNode;
  room: GainNode;
  noise: AudioBuffer;
}

function openBus(): Bus | null {
  const a = audio();
  if (!a) return null;
  const out = a.ctx.createGain();
  out.gain.value = 0.9;
  out.connect(a.out);
  const room = a.ctx.createGain();
  room.gain.value = 1;
  room.connect(a.room);
  const len = Math.floor(a.ctx.sampleRate * 1);
  const noise = a.ctx.createBuffer(1, len, a.ctx.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  return { ctx: a.ctx, out, room, noise };
}

/** Fade this bus to silence and unplug it: every note already booked on it goes quiet. */
function closeBus(b: Bus) {
  const t = b.ctx.currentTime;
  for (const g of [b.out.gain, b.room.gain]) {
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(0, t + 0.04);
  }
  window.setTimeout(() => {
    try {
      b.out.disconnect();
      b.room.disconnect();
    } catch {}
  }, 150);
}

function env(b: Bus, t: number, peak: number, attack: number, decay: number): GainNode {
  const g = b.ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  return g;
}

function osc(b: Bus, type: OscillatorType, f: number, t: number, dur: number, dest: AudioNode) {
  const o = b.ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  o.connect(dest);
  o.start(t);
  o.stop(t + dur + 0.05);
  return o;
}

function noiseHit(b: Bus, t: number, dur: number, type: BiquadFilterType, cutoff: number, peak: number, dest: AudioNode) {
  const src = b.ctx.createBufferSource();
  src.buffer = b.noise;
  const f = b.ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = cutoff;
  const g = env(b, t, peak, 0.003, dur);
  src.connect(f).connect(g).connect(dest);
  src.start(t, Math.random() * 0.4);
  src.stop(t + dur + 0.05);
}

/** One instrument note at AudioContext time t. */
function voice(b: Bus, row: Row, step: number, value: number, t: number, gain = 1) {
  const p = pitchStep(row, step, value);
  switch (row) {
    case "frog": {
      // A round tom-kick: a sine dropping fast, plus a little stick click.
      const top = 150 * Math.pow(2, p / 5);
      const g = env(b, t, 0.75 * gain, 0.004, 0.32);
      g.connect(b.out);
      const o = osc(b, "sine", top, t, 0.34, g);
      o.frequency.exponentialRampToValueAtTime(top * 0.35, t + 0.14);
      noiseHit(b, t, 0.03, "lowpass", 2500, 0.25 * gain, b.out);
      break;
    }
    case "bird": {
      // A bell: inharmonic partials with a tiny chirp into the note.
      const f = stepFreq(p);
      const g = env(b, t, 0.22 * gain, 0.004, 1.1);
      g.connect(b.out);
      const send = b.ctx.createGain();
      send.gain.value = 0.5;
      g.connect(send).connect(b.room);
      const o = osc(b, "sine", f * 1.05, t, 1.15, g);
      o.frequency.exponentialRampToValueAtTime(f, t + 0.03);
      const g2 = env(b, t, 0.07 * gain, 0.002, 0.45);
      g2.connect(b.out);
      osc(b, "sine", f * 2.76, t, 0.5, g2);
      break;
    }
    case "bear": {
      // Warm bass: triangle plus a sub, softened.
      const f = stepFreq(p);
      const lp = b.ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 900;
      const g = env(b, t, 0.5 * gain, 0.01, 0.42);
      lp.connect(g).connect(b.out);
      osc(b, "triangle", f, t, 0.45, lp);
      osc(b, "sine", f / 2, t, 0.45, lp);
      break;
    }
    case "cat": {
      // A toy piano: triangle body, an octave sparkle, a hammer tick.
      const f = stepFreq(p);
      const g = env(b, t, 0.28 * gain, 0.005, 0.8);
      g.connect(b.out);
      const send = b.ctx.createGain();
      send.gain.value = 0.3;
      g.connect(send).connect(b.room);
      osc(b, "triangle", f, t, 0.85, g);
      const g2 = env(b, t, 0.06 * gain, 0.003, 0.3);
      g2.connect(b.out);
      osc(b, "sine", f * 2, t, 0.32, g2);
      noiseHit(b, t, 0.015, "bandpass", 3000, 0.08 * gain, b.out);
      break;
    }
    case "monkey": {
      // Shaker: two quick bursts of bright noise.
      const len = 0.06 + p * 0.012;
      noiseHit(b, t, len, "highpass", 6000 + p * 500, 0.35 * gain, b.out);
      noiseHit(b, t + 0.035, len * 0.8, "highpass", 7000 + p * 500, 0.22 * gain, b.out);
      break;
    }
  }
}

// --- the critters ---------------------------------------------------------------------

function eyes(ctx: CanvasRenderingContext2D, x: number, y: number, gap: number, r: number, asleep: boolean, t: number) {
  for (const s of [-1, 1]) {
    const ex = x + s * gap;
    if (asleep) {
      ctx.strokeStyle = "#2a1b3d";
      ctx.lineWidth = r * 0.45;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(ex, y, r * 0.8, 0.2, Math.PI - 0.2);
      ctx.stroke();
      continue;
    }
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(ex, y, r, 0, TAU);
    ctx.fill();
    const blink = Math.sin(t * 0.7 + x) > 0.985;
    ctx.fillStyle = "#2a1b3d";
    ctx.beginPath();
    if (blink) ctx.ellipse(ex, y + r * 0.1, r * 0.6, r * 0.12, 0, 0, TAU);
    else ctx.arc(ex + r * 0.15, y + r * 0.1, r * 0.55, 0, TAU);
    ctx.fill();
    if (!blink) {
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(ex + r * 0.3, y - r * 0.15, r * 0.2, 0, TAU);
      ctx.fill();
    }
  }
}

function smile(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, open: number) {
  ctx.strokeStyle = "#2a1b3d";
  ctx.lineWidth = Math.max(1.5, r * 0.18);
  ctx.lineCap = "round";
  if (open > 0.2) {
    ctx.fillStyle = "#c2255c";
    ctx.beginPath();
    ctx.ellipse(x, y + r * 0.25, r * 0.55, r * 0.5 * open, 0, 0, TAU);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.arc(x, y, r * 0.6, 0.25, Math.PI - 0.25);
    ctx.stroke();
  }
}

function blob(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, hue: number, s: number, l: number) {
  const g = ctx.createRadialGradient(x - rx * 0.35, y - ry * 0.45, rx * 0.1, x, y, Math.max(rx, ry) * 1.05);
  g.addColorStop(0, hsl(hue, s, Math.min(92, l + 22)));
  g.addColorStop(0.6, hsl(hue, s, l));
  g.addColorStop(1, hsl(hue, s, l - 16));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
  ctx.fill();
}

/** One musician, centred at (x, y), about `s` px across. */
function drawCritter(
  ctx: CanvasRenderingContext2D,
  row: Row,
  x: number,
  y: number,
  s: number,
  t: number,
  hit: number,
  asleep: boolean,
) {
  const r = s * 0.42;
  const sq = 1 + hit * 0.18;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1 / Math.sqrt(sq), sq);
  ctx.translate(-x, -y);
  ctx.fillStyle = "rgba(0,0,0,0.22)";
  ctx.beginPath();
  ctx.ellipse(x, y + r * 0.95, r * 0.8, r * 0.18, 0, 0, TAU);
  ctx.fill();
  switch (row) {
    case "frog": {
      blob(ctx, x, y + r * 0.1, r * 1.05, r * 0.85, 120, 65, 48);
      blob(ctx, x - r * 0.48, y - r * 0.6, r * 0.36, r * 0.36, 120, 65, 52);
      blob(ctx, x + r * 0.48, y - r * 0.6, r * 0.36, r * 0.36, 120, 65, 52);
      eyes(ctx, x, y - r * 0.62, r * 0.48, r * 0.24, asleep, t);
      ctx.fillStyle = "rgba(255,150,170,0.5)";
      ctx.beginPath();
      ctx.arc(x - r * 0.62, y + r * 0.05, r * 0.14, 0, TAU);
      ctx.arc(x + r * 0.62, y + r * 0.05, r * 0.14, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = "#1f5130";
      ctx.lineWidth = Math.max(1.5, r * 0.09);
      ctx.beginPath();
      ctx.arc(x, y - r * 0.05, r * 0.55, 0.2, Math.PI - 0.2);
      ctx.stroke();
      // little drum
      ctx.fillStyle = "#e8590c";
      ctx.beginPath();
      ctx.ellipse(x, y + r * 0.78, r * 0.5, r * 0.2, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = "#fff4e6";
      ctx.beginPath();
      ctx.ellipse(x, y + r * 0.7, r * 0.5, r * 0.15, 0, 0, TAU);
      ctx.fill();
      break;
    }
    case "bird": {
      blob(ctx, x, y + r * 0.1, r * 0.9, r * 0.9, 48, 95, 58);
      // tuft
      ctx.fillStyle = hsl(30, 95, 55);
      ctx.beginPath();
      ctx.ellipse(x - r * 0.1, y - r * 0.85, r * 0.12, r * 0.28, -0.4, 0, TAU);
      ctx.ellipse(x + r * 0.12, y - r * 0.88, r * 0.1, r * 0.24, 0.4, 0, TAU);
      ctx.fill();
      // wing flaps on a hit
      ctx.fillStyle = hsl(40, 95, 48);
      ctx.save();
      ctx.translate(x + r * 0.7, y + r * 0.15);
      ctx.rotate(-0.4 - hit * 0.9);
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.38, r * 0.2, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
      eyes(ctx, x, y - r * 0.2, r * 0.32, r * 0.2, asleep, t);
      ctx.fillStyle = hsl(22, 95, 55);
      ctx.beginPath();
      const open = hit * r * 0.12;
      ctx.moveTo(x - r * 0.16, y + r * 0.08);
      ctx.lineTo(x, y + r * 0.08 - r * 0.08 - open);
      ctx.lineTo(x + r * 0.16, y + r * 0.08);
      ctx.lineTo(x, y + r * 0.3 + open);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case "bear": {
      blob(ctx, x - r * 0.62, y - r * 0.62, r * 0.3, r * 0.3, 26, 55, 42);
      blob(ctx, x + r * 0.62, y - r * 0.62, r * 0.3, r * 0.3, 26, 55, 42);
      blob(ctx, x, y + r * 0.05, r * 0.95, r * 0.88, 26, 55, 46);
      ctx.fillStyle = hsl(30, 60, 75);
      ctx.beginPath();
      ctx.ellipse(x, y + r * 0.3, r * 0.42, r * 0.32, 0, 0, TAU);
      ctx.fill();
      eyes(ctx, x, y - r * 0.18, r * 0.36, r * 0.17, asleep, t);
      ctx.fillStyle = "#2a1b3d";
      ctx.beginPath();
      ctx.ellipse(x, y + r * 0.16, r * 0.14, r * 0.09, 0, 0, TAU);
      ctx.fill();
      smile(ctx, x, y + r * 0.28, r * 0.35, hit);
      break;
    }
    case "cat": {
      ctx.fillStyle = hsl(290, 45, 55);
      for (const sgn of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(x + sgn * r * 0.85, y - r * 0.25);
        ctx.lineTo(x + sgn * r * 0.7, y - r * 1.05);
        ctx.lineTo(x + sgn * r * 0.2, y - r * 0.65);
        ctx.closePath();
        ctx.fill();
      }
      blob(ctx, x, y + r * 0.05, r * 0.95, r * 0.82, 290, 45, 60);
      ctx.fillStyle = hsl(330, 80, 78);
      for (const sgn of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(x + sgn * r * 0.72, y - r * 0.45);
        ctx.lineTo(x + sgn * r * 0.66, y - r * 0.85);
        ctx.lineTo(x + sgn * r * 0.38, y - r * 0.62);
        ctx.closePath();
        ctx.fill();
      }
      eyes(ctx, x, y - r * 0.15, r * 0.36, r * 0.2, asleep, t);
      ctx.fillStyle = hsl(340, 80, 65);
      ctx.beginPath();
      ctx.moveTo(x - r * 0.1, y + r * 0.12);
      ctx.lineTo(x + r * 0.1, y + r * 0.12);
      ctx.lineTo(x, y + r * 0.24);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.8)";
      ctx.lineWidth = Math.max(1, r * 0.05);
      ctx.beginPath();
      for (const sgn of [-1, 1]) {
        ctx.moveTo(x + sgn * r * 0.25, y + r * 0.22);
        ctx.lineTo(x + sgn * r * 0.85, y + r * 0.12);
        ctx.moveTo(x + sgn * r * 0.25, y + r * 0.28);
        ctx.lineTo(x + sgn * r * 0.85, y + r * 0.34);
      }
      ctx.stroke();
      smile(ctx, x, y + r * 0.3, r * 0.3, hit);
      break;
    }
    case "monkey": {
      blob(ctx, x - r * 0.88, y - r * 0.1, r * 0.3, r * 0.3, 25, 45, 38);
      blob(ctx, x + r * 0.88, y - r * 0.1, r * 0.3, r * 0.3, 25, 45, 38);
      blob(ctx, x, y, r * 0.9, r * 0.88, 25, 45, 36);
      ctx.fillStyle = hsl(32, 60, 76);
      ctx.beginPath();
      ctx.ellipse(x, y + r * 0.18, r * 0.6, r * 0.5, 0, 0, TAU);
      ctx.ellipse(x - r * 0.24, y - r * 0.25, r * 0.28, r * 0.3, 0, 0, TAU);
      ctx.ellipse(x + r * 0.24, y - r * 0.25, r * 0.28, r * 0.3, 0, 0, TAU);
      ctx.fill();
      eyes(ctx, x, y - r * 0.22, r * 0.24, r * 0.17, asleep, t);
      smile(ctx, x, y + r * 0.25, r * 0.35, hit);
      // shaker, waggling on a hit
      ctx.save();
      ctx.translate(x + r * 0.85, y + r * 0.55);
      ctx.rotate(-0.5 + Math.sin(t * 30) * hit * 0.6);
      ctx.fillStyle = hsl(196, 85, 55);
      ctx.beginPath();
      ctx.ellipse(0, -r * 0.3, r * 0.2, r * 0.28, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = "#8d5a2b";
      ctx.fillRect(-r * 0.05, -r * 0.05, r * 0.1, r * 0.35);
      ctx.restore();
      break;
    }
  }
  if (asleep) {
    // Zz, drawn as zig-zags floating up.
    ctx.strokeStyle = "rgba(255,255,255,0.85)";
    ctx.lineWidth = Math.max(1.5, r * 0.08);
    for (let i = 0; i < 2; i++) {
      const k = (t * 0.5 + i * 0.5) % 1;
      const zx = x + r * (0.7 + k * 0.4);
      const zy = y - r * (0.6 + k * 0.8);
      const zs = r * (0.18 + i * 0.06);
      ctx.globalAlpha = 1 - k;
      ctx.beginPath();
      ctx.moveTo(zx - zs, zy - zs);
      ctx.lineTo(zx + zs, zy - zs);
      ctx.lineTo(zx - zs, zy + zs);
      ctx.lineTo(zx + zs, zy + zs);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}

// --- small pictures for the buttons ----------------------------------------------------------

function rrect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const k = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + k, y);
  ctx.arcTo(x + w, y, x + w, y + h, k);
  ctx.arcTo(x + w, y + h, x, y + h, k);
  ctx.arcTo(x, y + h, x, y, k);
  ctx.arcTo(x, y, x + w, y, k);
  ctx.closePath();
}

function drawTurtle(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
  ctx.fillStyle = hsl(140, 55, 55);
  for (const [dx, dy] of [
    [-0.5, 0.3],
    [0.35, 0.3],
  ] as const) {
    ctx.beginPath();
    ctx.ellipse(x + dx * s, y + dy * s, s * 0.14, s * 0.12, 0, 0, TAU);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(x + s * 0.62, y - s * 0.05, s * 0.18, 0, TAU);
  ctx.fill();
  ctx.fillStyle = hsl(30, 70, 45);
  ctx.beginPath();
  ctx.ellipse(x, y, s * 0.55, s * 0.4, 0, Math.PI, TAU);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = hsl(30, 60, 30);
  ctx.lineWidth = Math.max(1.5, s * 0.06);
  ctx.beginPath();
  ctx.moveTo(x - s * 0.2, y);
  ctx.lineTo(x - s * 0.1, y - s * 0.3);
  ctx.moveTo(x + s * 0.2, y);
  ctx.lineTo(x + s * 0.1, y - s * 0.3);
  ctx.stroke();
  ctx.fillStyle = "#2a1b3d";
  ctx.beginPath();
  ctx.arc(x + s * 0.67, y - s * 0.09, s * 0.04, 0, TAU);
  ctx.fill();
}

function drawRabbit(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
  ctx.fillStyle = "#f8f0fb";
  ctx.beginPath();
  ctx.ellipse(x - s * 0.15, y - s * 0.62, s * 0.09, s * 0.3, -0.25, 0, TAU);
  ctx.ellipse(x + s * 0.08, y - s * 0.64, s * 0.09, s * 0.3, 0.15, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "#ffc9de";
  ctx.beginPath();
  ctx.ellipse(x - s * 0.15, y - s * 0.6, s * 0.04, s * 0.2, -0.25, 0, TAU);
  ctx.ellipse(x + s * 0.08, y - s * 0.62, s * 0.04, s * 0.2, 0.15, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "#f8f0fb";
  ctx.beginPath();
  ctx.ellipse(x - s * 0.1, y + s * 0.15, s * 0.42, s * 0.3, 0, 0, TAU);
  ctx.arc(x, y - s * 0.22, s * 0.24, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "#2a1b3d";
  ctx.beginPath();
  ctx.arc(x + s * 0.08, y - s * 0.26, s * 0.04, 0, TAU);
  ctx.fill();
  ctx.fillStyle = "#ff8fab";
  ctx.beginPath();
  ctx.arc(x + s * 0.2, y - s * 0.18, s * 0.04, 0, TAU);
  ctx.fill();
}

function drawPresetPicture(ctx: CanvasRenderingContext2D, id: PresetId, x: number, y: number, s: number, t: number) {
  if (id === "rain") {
    ctx.fillStyle = "#4dabf7";
    for (let i = 0; i < 3; i++) {
      const k = (t * 1.2 + i * 0.33) % 1;
      const dx = x + (i - 1) * s * 0.22;
      const dy = y + s * 0.05 + k * s * 0.3;
      ctx.globalAlpha = 1 - k * 0.6;
      ctx.beginPath();
      ctx.moveTo(dx, dy - s * 0.07);
      ctx.quadraticCurveTo(dx + s * 0.06, dy + s * 0.02, dx, dy + s * 0.05);
      ctx.quadraticCurveTo(dx - s * 0.06, dy + s * 0.02, dx, dy - s * 0.07);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#e7f5ff";
    ctx.beginPath();
    ctx.arc(x - s * 0.18, y - s * 0.1, s * 0.15, 0, TAU);
    ctx.arc(x + s * 0.02, y - s * 0.2, s * 0.2, 0, TAU);
    ctx.arc(x + s * 0.22, y - s * 0.08, s * 0.14, 0, TAU);
    ctx.rect(x - s * 0.18, y - s * 0.1, s * 0.4, s * 0.14);
    ctx.fill();
  } else if (id === "party") {
    // a balloon and confetti
    ctx.strokeStyle = "rgba(255,255,255,0.8)";
    ctx.lineWidth = Math.max(1, s * 0.03);
    ctx.beginPath();
    ctx.moveTo(x, y + s * 0.08);
    ctx.quadraticCurveTo(x - s * 0.08, y + s * 0.22, x + s * 0.02, y + s * 0.34);
    ctx.stroke();
    const g = ctx.createRadialGradient(x - s * 0.08, y - s * 0.16, 1, x, y - s * 0.08, s * 0.24);
    g.addColorStop(0, "#ffd6e7");
    g.addColorStop(1, "#e64980");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(x, y - s * 0.1, s * 0.18, s * 0.22, 0, 0, TAU);
    ctx.fill();
    const hues = [48, 196, 130, 280];
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = hsl(hues[i], 95, 60);
      const a = t * 2 + i * 1.6;
      ctx.save();
      ctx.translate(x + Math.cos(i * 1.7) * s * 0.3, y + Math.sin(i * 2.3) * s * 0.22);
      ctx.rotate(a);
      ctx.fillRect(-s * 0.05, -s * 0.02, s * 0.1, s * 0.04);
      ctx.restore();
    }
  } else {
    // lullaby: a sleepy moon and a star
    ctx.fillStyle = "#fff3bf";
    ctx.beginPath();
    ctx.arc(x - s * 0.04, y, s * 0.26, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#5f3dc4";
    ctx.beginPath();
    ctx.arc(x + s * 0.08, y - s * 0.08, s * 0.22, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#ffe066";
    star(ctx, x + s * 0.26, y - s * 0.22, s * 0.1, s * 0.045, 5);
    ctx.fill();
  }
}

function drawEraser(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.5);
  ctx.fillStyle = "#ff8fab";
  rrect(ctx, -s * 0.3, -s * 0.14, s * 0.36, s * 0.28, s * 0.06);
  ctx.fill();
  ctx.fillStyle = "#74c0fc";
  rrect(ctx, s * 0.04, -s * 0.14, s * 0.26, s * 0.28, s * 0.06);
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = "rgba(255,255,255,0.7)";
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.arc(x - s * 0.3 + i * s * 0.12, y + s * 0.3, s * 0.035, 0, TAU);
    ctx.fill();
  }
}

// --- the game ------------------------------------------------------------------------------------

interface Note {
  x: number;
  y: number;
  vy: number;
  hue: number;
  life: number;
  sway: number;
}

function createMusic(envi: GameEnv, get: () => ArcadeGameProps): CanvasGame {
  const lvl = musicLevel(get().level);
  const steps = lvl.steps;
  const pitches = lvl.pitches;
  const nRows = ROWS.length;

  let grid: Grid = emptyGrid();
  let bpm = 100;
  try {
    const s = parseSong(window.localStorage.getItem(STORAGE_KEY));
    grid = s.grid;
    bpm = s.bpm;
  } catch {}

  const save = () => {
    try {
      window.localStorage.setItem(STORAGE_KEY, serializeSong(grid, bpm));
    } catch {}
  };

  let w = 0;
  let h = 0;
  let L: MusicLayout = musicLayout(1024, 768, steps);

  // sound + timing
  let bus: Bus | null = null;
  let playing = false;
  let autoStart = true;
  let clock: Clock = { nextTime: 0, nextStep: 0 };
  const booked: Planned[] = [];
  let curStep = -1;
  let curTime = 0;
  let heard = 0;

  // play state
  let edits = 0;
  let lastWin = -Infinity;
  let gt = 0;
  let lastAction = 0;
  let deadTaps = 0;
  let struggled = false;
  const asleep = ROWS.map(() => false);
  const bounce = ROWS.map(() => 0);
  const bounceV = ROWS.map(() => 0);
  const hit = ROWS.map(() => 0);
  const pulse: number[][] = ROWS.map(() => new Array<number>(16).fill(0));
  let playPress = 0;
  const presetPress = [0, 0, 0];
  let clearArmed = -1;
  let clearPress = 0;
  let sliderId: number | null = null;
  let paint: { id: number; value: number; last: number } | null = null;
  let winGlow = 0;

  const fx = new Particles(240);
  const notes: Note[] = [];
  const twinkles = Array.from({ length: 60 }, () => ({ x: Math.random(), y: Math.random(), p: rand(0, TAU), r: rand(0.6, 1.8) }));
  const motion = envi.reduced ? 0.35 : 1;

  function ensureBus(): Bus | null {
    if (!bus) bus = openBus();
    return bus;
  }

  function start() {
    const b = ensureBus();
    if (!b) return;
    playing = true;
    booked.length = 0;
    clock = { nextTime: b.ctx.currentTime + 0.08, nextStep: 0 };
    heard = 0;
    curStep = -1;
    schedule();
  }

  function stop() {
    playing = false;
    booked.length = 0;
    curStep = -1;
    if (bus) closeBus(bus);
    bus = null;
  }

  function schedule() {
    if (!playing || !bus || get().paused) return;
    const now = bus.ctx.currentTime;
    const r = planSteps(clock, now, 0.12, stepDuration(bpm), steps);
    clock = r.clock;
    for (const e of r.events) {
      for (let row = 0; row < nRows; row++) {
        const v = grid[row][e.step];
        if (v && !asleep[row]) voice(bus, ROWS[row], e.step, v, e.time);
      }
      booked.push(e);
    }
    if (booked.length > 64) booked.splice(0, booked.length - 64);
  }
  const timer = window.setInterval(schedule, 25);

  function preview(row: number, step: number, value: number) {
    const b = ensureBus();
    if (!b) return;
    voice(b, ROWS[row], step, value || 1, b.ctx.currentTime + 0.005, value ? 1 : 0.5);
  }

  function softOff() {
    const b = ensureBus();
    if (!b) return;
    const t = b.ctx.currentTime;
    const g = env(b, t, 0.12, 0.005, 0.12);
    g.connect(b.out);
    const o = osc(b, "sine", 520, t, 0.14, g);
    o.frequency.exponentialRampToValueAtTime(300, t + 0.12);
  }

  function click(f = 880) {
    const b = ensureBus();
    if (!b) return;
    const t = b.ctx.currentTime;
    const g = env(b, t, 0.18, 0.004, 0.18);
    g.connect(b.out);
    osc(b, "triangle", f, t, 0.2, g);
  }

  function changed() {
    heard = 0;
    save();
  }

  function setCell(row: number, step: number, value: number, own: boolean) {
    if (grid[row][step] === value) return;
    const next = grid.map((r) => r.slice());
    next[row][step] = value;
    grid = next;
    if (own) {
      edits++;
      deadTaps = 0;
    }
    pulse[row][step] = 1;
    if (value) {
      preview(row, step, value);
      const c = cellRect(L, row, step);
      fx.burst(c.x + c.w / 2, c.y + c.h / 2, {
        count: 8,
        speed: [60, 180],
        size: [3, 6],
        life: [0.4, 0.8],
        hues: [ROW_HUE[ROWS[row]], ROW_HUE[ROWS[row]] + 30],
        shapes: ["star", "dot"],
        gravity: 80,
      });
      kick(row, 0.6);
    } else softOff();
    changed();
  }

  function kick(row: number, k = 1) {
    bounceV[row] -= 260 * k;
    hit[row] = Math.max(hit[row], k);
  }

  function applyPreset(i: number) {
    const id = PRESET_IDS[i];
    const p = presetGrid(id);
    grid = flattenGrid(p.grid, pitches);
    bpm = p.bpm;
    presetPress[i] = 1;
    for (let r = 0; r < nRows; r++) for (let s = 0; s < steps; s++) if (grid[r][s]) pulse[r][s] = 1;
    // A rising sparkle answers the press.
    const b = ensureBus();
    if (b) {
      const t = b.ctx.currentTime;
      for (let k = 0; k < 4; k++) voice(b, "bird", k, 1 + (k >> 1), t + k * 0.07, 0.5);
    }
    for (let r = 0; r < nRows; r++) kick(r, 0.8);
    changed();
    if (!playing) start();
    else heard = 0;
  }

  function clearAll() {
    grid = emptyGrid();
    for (let r = 0; r < nRows; r++) for (let s = 0; s < 16; s++) pulse[r][s] = 0;
    const b = ensureBus();
    if (b) {
      noiseHit(b, b.ctx.currentTime, 0.4, "bandpass", 1500, 0.3, b.out);
    }
    for (let r = 0; r < nRows; r++) {
      const c = charRect(L, r, 0);
      fx.burst(L.gridX + (L.cellW * L.perBlock) / 2, c.y + c.h / 2, { count: 10, speed: [200, 500], size: [3, 6], life: [0.3, 0.6], shapes: ["dot"], gravity: 0 });
    }
    changed();
  }

  // --- drawing -----------------------------------------------------------------------------------

  function drawStage(ctx: CanvasRenderingContext2D, t: number) {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "#1b0f3b");
    g.addColorStop(0.55, "#3b1d6e");
    g.addColorStop(1, "#6a2c7a");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#fff";
    for (const s of twinkles) {
      ctx.globalAlpha = 0.25 + 0.5 * (0.5 + 0.5 * Math.sin(t * 1.5 + s.p));
      ctx.beginPath();
      ctx.arc(s.x * w, s.y * h * 0.7, s.r, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    // spotlights sweeping from the top
    ctx.globalCompositeOperation = "lighter";
    const beams = [
      { x: w * 0.15, hue: 320, ph: 0 },
      { x: w * 0.85, hue: 190, ph: 2 },
      { x: w * 0.5, hue: 50, ph: 4 },
    ];
    for (const b of beams) {
      const a = Math.sin(t * 0.35 * motion + b.ph) * 0.35;
      const len = h * 1.1;
      const spread = 0.16;
      const ex = b.x + Math.sin(a) * len;
      const ey = Math.cos(a) * len;
      const grad = ctx.createLinearGradient(b.x, 0, ex, ey);
      grad.addColorStop(0, hsl(b.hue, 100, 70, 0.22 + winGlow * 0.2));
      grad.addColorStop(1, hsl(b.hue, 100, 70, 0));
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(b.x, -10);
      ctx.lineTo(b.x + Math.sin(a - spread) * len, Math.cos(a - spread) * len);
      ctx.lineTo(b.x + Math.sin(a + spread) * len, Math.cos(a + spread) * len);
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalCompositeOperation = "source-over";
    // rolling hills along the bottom
    ctx.fillStyle = "#2b1450";
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w + 30; x += 30) ctx.lineTo(x, h * 0.9 - 16 * Math.sin(x * 0.01) - 10 * Math.sin(x * 0.027 + 1));
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();
  }

  function drawFloatingNotes(ctx: CanvasRenderingContext2D, dt: number) {
    for (let i = notes.length - 1; i >= 0; i--) {
      const n = notes[i];
      n.life -= dt;
      if (n.life <= 0) {
        notes.splice(i, 1);
        continue;
      }
      n.y += n.vy * dt;
      const x = n.x + Math.sin(n.life * 3 + n.sway) * 10;
      ctx.globalAlpha = Math.min(1, n.life) * 0.8;
      ctx.fillStyle = hsl(n.hue, 95, 70);
      ctx.strokeStyle = hsl(n.hue, 95, 70);
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(x, n.y, 7, 5, -0.4, 0, TAU);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(x + 6, n.y - 2);
      ctx.lineTo(x + 6, n.y - 24);
      ctx.quadraticCurveTo(x + 14, n.y - 18, x + 13, n.y - 10);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  function drawGrid(ctx: CanvasRenderingContext2D, t: number, now: number) {
    const totalW = L.cellW * L.perBlock;
    for (let b = 0; b < L.blocks; b++) {
      const y0 = L.top + b * (L.blockH + L.blockGap);
      // glass panel
      ctx.fillStyle = "rgba(255,255,255,0.07)";
      rrect(ctx, L.charX - L.charW / 2 - 4, y0 - 6, L.gridX + totalW - (L.charX - L.charW / 2) + 8, L.blockH + 12, 18);
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.18)";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      // beat groups of four
      for (let g = 0; g < L.perBlock; g += 4) {
        if ((g / 4) % 2 === 1) {
          ctx.fillStyle = "rgba(255,255,255,0.04)";
          ctx.fillRect(L.gridX + g * L.cellW, y0, L.cellW * 4, L.blockH);
        }
      }
    }
    // playhead
    if (playing && curStep >= 0) {
      const dur = stepDuration(bpm);
      const frac = clamp((now - curTime) / dur, 0, 1);
      const b = Math.floor(curStep / L.perBlock);
      const c = curStep % L.perBlock;
      const x = L.gridX + (c + frac) * L.cellW;
      const y0 = L.top + b * (L.blockH + L.blockGap);
      const grad = ctx.createLinearGradient(x - L.cellW * 1.2, 0, x, 0);
      grad.addColorStop(0, "rgba(255,240,180,0)");
      grad.addColorStop(1, "rgba(255,240,180,0.28)");
      ctx.fillStyle = grad;
      ctx.fillRect(x - L.cellW * 1.2, y0 - 4, L.cellW * 1.2, L.blockH + 8);
      ctx.fillStyle = "rgba(255,250,220,0.95)";
      rrect(ctx, x - 2.5, y0 - 6, 5, L.blockH + 12, 2.5);
      ctx.fill();
      glow(ctx, x, y0 - 6, 16, "rgba(255,240,180,0.9)");
      glow(ctx, x, y0 + L.blockH + 6, 16, "rgba(255,240,180,0.9)");
    }
    // cells
    for (let r = 0; r < nRows; r++) {
      const hue = ROW_HUE[ROWS[r]];
      const sleepy = asleep[r];
      for (let s = 0; s < steps; s++) {
        const rc = cellRect(L, r, s);
        const v = grid[r][s];
        const p = pulse[r][s];
        const pad = Math.max(3, Math.min(rc.w, rc.h) * 0.1);
        const cx = rc.x + rc.w / 2;
        const cy = rc.y + rc.h / 2;
        const bw = rc.w - pad * 2;
        const bh = rc.h - pad * 2;
        if (!v) {
          ctx.fillStyle = hsl(hue, 60, 70, 0.1);
          rrect(ctx, rc.x + pad, rc.y + pad, bw, bh, Math.min(bw, bh) * 0.3);
          ctx.fill();
          ctx.strokeStyle = hsl(hue, 70, 70, 0.3 + p * 0.5);
          ctx.lineWidth = 1.5;
          ctx.stroke();
          continue;
        }
        const k = (pitches === 3 ? 0.78 + 0.11 * (v - 1) : 1) * (1 + p * 0.14);
        const gw = bw * k;
        const gh = bh * k;
        if (p > 0.05) glow(ctx, cx, cy, Math.max(gw, gh) * 0.95, hsl(hue, 100, 70, 0.8), p);
        const grad = ctx.createLinearGradient(cx, cy - gh / 2, cx, cy + gh / 2);
        const l = sleepy ? 40 : 60 + (v - 1) * 5;
        grad.addColorStop(0, hsl(hue, sleepy ? 30 : 95, l + 18));
        grad.addColorStop(1, hsl(hue, sleepy ? 30 : 90, l - 12));
        ctx.fillStyle = grad;
        rrect(ctx, cx - gw / 2, cy - gh / 2, gw, gh, Math.min(gw, gh) * 0.32);
        ctx.fill();
        ctx.fillStyle = "rgba(255,255,255,0.55)";
        rrect(ctx, cx - gw * 0.36, cy - gh * 0.4, gw * 0.72, gh * 0.22, gh * 0.11);
        ctx.fill();
        if (pitches === 3) {
          // Height dots: one, two or three.
          ctx.fillStyle = "rgba(255,255,255,0.9)";
          const dr = Math.max(2, Math.min(gw, gh) * 0.07);
          for (let i = 0; i < v; i++) {
            ctx.beginPath();
            ctx.arc(cx + (i - (v - 1) / 2) * dr * 2.8, cy + gh * 0.22, dr, 0, TAU);
            ctx.fill();
          }
        }
      }
    }
    // characters
    for (let b = 0; b < L.blocks; b++) {
      for (let r = 0; r < nRows; r++) {
        const c = charRect(L, r, b);
        const size = Math.min(c.w, c.h) * 0.95;
        drawCritter(ctx, ROWS[r], c.x + c.w / 2, c.y + c.h / 2 + bounce[r] * (size / 90), size, t, hit[r], asleep[r]);
      }
    }
  }

  function glassButton(ctx: CanvasRenderingContext2D, r: Rect, hue: number, press: number, lit = 0) {
    const s = 1 - press * 0.08;
    const cx = r.x + r.w / 2;
    const cy = r.y + r.h / 2;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(s, s);
    ctx.translate(-cx, -cy);
    if (lit > 0) glow(ctx, cx, cy, r.w * 0.8, hsl(hue, 100, 70, 0.7), lit);
    ctx.shadowColor = "rgba(0,0,0,0.35)";
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 4;
    const g = ctx.createLinearGradient(0, r.y, 0, r.y + r.h);
    g.addColorStop(0, hsl(hue, 70, 62, 0.55));
    g.addColorStop(1, hsl(hue, 70, 38, 0.55));
    ctx.fillStyle = g;
    rrect(ctx, r.x, r.y, r.w, r.h, Math.min(r.w, r.h) * 0.28);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.strokeStyle = "rgba(255,255,255,0.5)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }

  function drawControls(ctx: CanvasRenderingContext2D, t: number) {
    // play / stop
    const P = L.play;
    const pcx = P.x + P.w / 2;
    const pcy = P.y + P.h / 2;
    const pr = P.w / 2;
    const ps = 1 - playPress * 0.1 + (playing ? 0 : Math.sin(t * 4) * 0.03);
    if (playing) {
      const beat = curStep >= 0 && curStep % 2 === 0 ? 1 : 0.6;
      ctx.strokeStyle = `rgba(255,200,120,${0.35 * beat})`;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(pcx, pcy, pr * (1.08 + 0.05 * Math.sin(t * 8)), 0, TAU);
      ctx.stroke();
    }
    ctx.save();
    ctx.translate(pcx, pcy);
    ctx.scale(ps, ps);
    ctx.shadowColor = "rgba(0,0,0,0.4)";
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 5;
    const hue = playing ? 14 : 140;
    const g = ctx.createRadialGradient(-pr * 0.35, -pr * 0.4, pr * 0.1, 0, 0, pr);
    g.addColorStop(0, hsl(hue, 100, 75));
    g.addColorStop(0.6, hsl(hue, 85, 52));
    g.addColorStop(1, hsl(hue, 85, 34));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, pr, 0, TAU);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.fillStyle = "#fff";
    if (playing) {
      rrect(ctx, -pr * 0.32, -pr * 0.32, pr * 0.64, pr * 0.64, pr * 0.12);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.moveTo(-pr * 0.25, -pr * 0.4);
      ctx.lineTo(pr * 0.45, 0);
      ctx.lineTo(-pr * 0.25, pr * 0.4);
      ctx.closePath();
      ctx.lineJoin = "round";
      ctx.lineWidth = pr * 0.12;
      ctx.strokeStyle = "#fff";
      ctx.stroke();
      ctx.fill();
    }
    ctx.fillStyle = "rgba(255,255,255,0.45)";
    ctx.beginPath();
    ctx.ellipse(-pr * 0.35, -pr * 0.45, pr * 0.28, pr * 0.14, -0.6, 0, TAU);
    ctx.fill();
    ctx.restore();

    // tempo: turtle ←→ rabbit
    const S = L.slider;
    glassButton(ctx, S, 260, 0);
    const icon = S.h * 0.8;
    const tx0 = S.x + S.h * 0.95;
    const tx1 = S.x + S.w - S.h * 0.95;
    const ty = S.y + S.h / 2;
    drawTurtle(ctx, S.x + S.h * 0.5, ty + icon * 0.12, icon * 0.75);
    drawRabbit(ctx, S.x + S.w - S.h * 0.5, ty + icon * 0.18, icon * 0.7);
    const tg = ctx.createLinearGradient(tx0, 0, tx1, 0);
    tg.addColorStop(0, "#69db7c");
    tg.addColorStop(1, "#ffa94d");
    ctx.fillStyle = tg;
    rrect(ctx, tx0, ty - 6, tx1 - tx0, 12, 6);
    ctx.fill();
    const u = sliderFromBpm(bpm);
    const kx = tx0 + (tx1 - tx0) * u;
    const kr = S.h * 0.3 * (sliderId !== null ? 1.15 : 1);
    ctx.shadowColor = "rgba(0,0,0,0.35)";
    ctx.shadowBlur = 8;
    const kg = ctx.createRadialGradient(kx - kr * 0.3, ty - kr * 0.35, 1, kx, ty, kr);
    kg.addColorStop(0, "#ffffff");
    kg.addColorStop(1, "#ced4da");
    ctx.fillStyle = kg;
    ctx.beginPath();
    ctx.arc(kx, ty, kr, 0, TAU);
    ctx.fill();
    ctx.shadowBlur = 0;
    // a heartbeat in the knob, on the beat
    const beat = playing && curStep >= 0 ? 1 - clamp(((bus?.ctx.currentTime ?? 0) - curTime) / stepDuration(bpm), 0, 1) : 0;
    ctx.fillStyle = hsl(330, 90, 60, 0.4 + beat * 0.6);
    ctx.beginPath();
    ctx.arc(kx, ty, kr * (0.3 + beat * 0.15), 0, TAU);
    ctx.fill();

    // presets
    const presetHues = [205, 330, 265];
    for (let i = 0; i < 3; i++) {
      const r = L.presets[i];
      glassButton(ctx, r, presetHues[i], presetPress[i]);
      drawPresetPicture(ctx, PRESET_IDS[i], r.x + r.w / 2, r.y + r.h / 2, r.w * 0.9, t);
    }
    // clear (two taps)
    const C = L.clear;
    const armed = clearArmed >= 0 && gt - clearArmed < 2.5;
    glassButton(ctx, C, 0, clearPress, armed ? 0.6 + 0.4 * Math.sin(t * 10) : 0);
    const wob = armed ? Math.sin(t * 22) * 0.12 : 0;
    ctx.save();
    ctx.translate(C.x + C.w / 2, C.y + C.h / 2);
    ctx.rotate(wob);
    drawEraser(ctx, 0, 0, C.w * 0.9);
    ctx.restore();
  }

  function drawHand(ctx: CanvasRenderingContext2D, x: number, y: number, t: number) {
    const b = Math.abs(Math.sin(t * 4)) * 14;
    ctx.save();
    ctx.translate(x, y + b);
    ctx.shadowColor = "rgba(0,0,0,0.3)";
    ctx.shadowBlur = 10;
    ctx.fillStyle = "rgba(255,255,255,0.95)";
    rrect(ctx, -7, 0, 14, 32, 7);
    ctx.fill();
    rrect(ctx, -16, 22, 34, 32, 14);
    ctx.fill();
    ctx.restore();
    glow(ctx, x, y, 24, "rgba(255,255,255,0.8)", 0.6 + 0.4 * Math.sin(t * 4));
  }

  function drawHint(ctx: CanvasRenderingContext2D, t: number) {
    if (gt - lastAction < 6) return;
    const lit = litCount(grid, steps);
    if (lit > 0 && !playing) {
      drawHand(ctx, L.play.x + L.play.w / 2, L.play.y + L.play.h * 0.55, t);
      return;
    }
    if (lit >= lvl.minLit && rowsUsed(grid, steps) >= lvl.minRows) return;
    // Suggest the next empty cell on a beat, in the row that needs it.
    const row = rowsUsed(grid, steps) < lvl.minRows ? grid.findIndex((r) => !r.slice(0, steps).some(Boolean)) : 0;
    const rr = row < 0 ? 0 : row;
    for (let s = 0; s < steps; s += 2) {
      if (!grid[rr][s]) {
        const c = cellRect(L, rr, s);
        drawHand(ctx, c.x + c.w / 2, c.y + c.h * 0.55, t);
        return;
      }
    }
  }

  function onStep(e: Planned) {
    curStep = e.step;
    curTime = e.time;
    heard++;
    let any = false;
    for (let r = 0; r < nRows; r++) {
      const v = grid[r][e.step];
      if (!v || asleep[r]) continue;
      any = true;
      kick(r, 0.7);
      pulse[r][e.step] = 1;
    }
    if (any && notes.length < (envi.reduced ? 4 : 14)) {
      const c = cellRect(L, 0, e.step);
      notes.push({ x: c.x + c.w / 2, y: L.top, vy: -rand(30, 60), hue: rand(0, 360), life: rand(1.5, 2.5), sway: rand(0, TAU) });
    }
  }

  /** The tempo knob follows the finger; it ticks as it passes each notch. */
  function setTempo(x: number) {
    const S = L.slider;
    const tx0 = S.x + S.h * 0.95;
    const tx1 = S.x + S.w - S.h * 0.95;
    const next = bpmFromSlider((x - tx0) / Math.max(1, tx1 - tx0));
    if (next !== bpm) {
      const before = Math.round(sliderFromBpm(bpm) * 8);
      bpm = next;
      const after = Math.round(sliderFromBpm(bpm) * 8);
      if (before !== after) click(440 + after * 60);
    }
  }

  // --- the game object -------------------------------------------------------------------------
  return {
    resize(nw, nh) {
      w = nw;
      h = nh;
      L = musicLayout(w, h, steps);
    },

    frame(ctx, dt, t) {
      const props = get();
      const paused = props.paused;
      if (!paused) gt += dt;
      schedule();
      const now = bus ? bus.ctx.currentTime : 0;
      while (booked.length && booked[0].time <= now) {
        const e = booked.shift();
        if (e) onStep(e);
      }

      for (let r = 0; r < nRows; r++) {
        [bounce[r], bounceV[r]] = spring(bounce[r], bounceV[r], 0, dt, 300, 14);
        hit[r] = Math.max(0, hit[r] - dt * 4);
        const pr = pulse[r];
        for (let s = 0; s < 16; s++) if (pr[s] > 0) pr[s] = Math.max(0, pr[s] - dt * 3.5);
      }
      playPress = Math.max(0, playPress - dt * 5);
      clearPress = Math.max(0, clearPress - dt * 5);
      for (let i = 0; i < 3; i++) presetPress[i] = Math.max(0, presetPress[i] - dt * 4);
      winGlow = Math.max(0, winGlow - dt * 0.5);
      fx.update(dt);

      if (!paused && playing) {
        const ok = shouldCelebrate(lvl, {
          lit: litCount(grid, steps),
          rows: rowsUsed(grid, steps),
          loops: Math.floor(heard / steps),
          edits,
          now: gt,
          lastWin,
        });
        if (ok) {
          lastWin = gt;
          edits = 0;
          winGlow = 1;
          for (let r = 0; r < nRows; r++) kick(r, 1);
          fx.burst(w / 2, L.top + L.blockH / 2, { count: 40, speed: [150, 420], size: [4, 8], life: [0.8, 1.5], shapes: ["star", "confetti", "heart"], gravity: 200 });
          props.onWin(1, { keepPlaying: true });
        }
      }

      drawStage(ctx, t);
      drawFloatingNotes(ctx, dt);
      drawGrid(ctx, t, now);
      drawControls(ctx, t);
      ctx.globalCompositeOperation = "lighter";
      fx.draw(ctx);
      ctx.globalCompositeOperation = "source-over";
      if (!paused) drawHint(ctx, t);
    },

    down(p: GamePointer) {
      if (get().paused) return;
      lastAction = gt;
      if (inRect(L.play, p.x, p.y, 12)) {
        playPress = 1;
        if (playing) {
          autoStart = false;
          stop();
          click(440);
        } else {
          click(660);
          start();
        }
        return;
      }
      if (inRect(L.slider, p.x, p.y, 14)) {
        sliderId = p.id;
        setTempo(p.x);
        return;
      }
      for (let i = 0; i < 3; i++) {
        if (inRect(L.presets[i], p.x, p.y, 8)) {
          applyPreset(i);
          return;
        }
      }
      if (inRect(L.clear, p.x, p.y, 8)) {
        clearPress = 1;
        if (clearArmed >= 0 && gt - clearArmed < 2.5) {
          clearArmed = -1;
          clearAll();
        } else {
          clearArmed = gt;
          click(330);
        }
        return;
      }
      const cell = cellAt(L, p.x, p.y, steps);
      if (cell) {
        const next = toggleCell(grid, cell.row, cell.step, pitches)[cell.row][cell.step];
        setCell(cell.row, cell.step, next, true);
        paint = { id: p.id, value: next, last: cell.row * 100 + cell.step };
        if (!playing && autoStart) start();
        return;
      }
      const ch = charAt(L, p.x, p.y);
      if (ch >= 0) {
        if (lvl.sleepers) {
          asleep[ch] = !asleep[ch];
          if (asleep[ch]) softOff();
          else preview(ch, 0, 1);
        } else preview(ch, curStep >= 0 ? curStep : 0, 1);
        kick(ch, 1);
        return;
      }
      // Nothing there: a soft twinkle, and a note of it.
      click(1320);
      fx.burst(p.x, p.y, { count: 5, speed: [40, 100], size: [2, 4], life: [0.3, 0.6], shapes: ["star"], gravity: 0 });
      deadTaps++;
      if (deadTaps >= 6 && !struggled) {
        struggled = true;
        get().onStruggle();
      }
    },

    move(p: GamePointer) {
      if (get().paused) return;
      if (sliderId === p.id) {
        setTempo(p.x);
        return;
      }
      if (paint && paint.id === p.id) {
        const cell = cellAt(L, p.x, p.y, steps);
        if (!cell) return;
        const key = cell.row * 100 + cell.step;
        if (key === paint.last) return;
        paint.last = key;
        lastAction = gt;
        setCell(cell.row, cell.step, paint.value, true);
      }
    },

    up(p: GamePointer) {
      if (sliderId === p.id) {
        sliderId = null;
        save();
      }
      if (paint && paint.id === p.id) paint = null;
    },

    dispose() {
      window.clearInterval(timer);
      playing = false;
      if (bus) closeBus(bus);
      bus = null;
      save();
    },
  };
}

export function MusicMaker(props: ArcadeGameProps) {
  const live = useRef(props);
  useEffect(() => {
    live.current = props;
  });
  const create = useCallback((e: GameEnv) => createMusic(e, () => live.current), []);
  return (
    <div className="bns-game">
      <GameCanvas create={create} />
    </div>
  );
}

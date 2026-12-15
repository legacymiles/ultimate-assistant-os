"use client";

// ---------------------------------------------------------------------------
// Silly faces — the front camera as a magic mirror.
//
// Babies are fascinated by faces, their own most of all; a mirror is the oldest
// baby toy there is. This one puts puppy ears, a crown or a lion's mane on the
// face it sees, and the stickers follow the head: tilt it and the crown tilts,
// open your mouth and the puppy sticks its tongue out.
//
//   swipe left / right   next / previous lens, Snapchat-style carousel
//   tap                  a burst of the lens's own sparkles and a giggle
//   open your mouth      the lens's party trick (tongue, rainbow, hearts…)
//
//   tap a face           THAT person's lens changes — nobody else's
//
// It talks. Every lens that lands is named out loud ("Puppy ears!"), which is
// how a child who cannot read the carousel learns the word, and pulling a face
// earns praise by name ("Wow, Mia!") — at most once every 9 seconds, because
// praise on tap stops meaning anything.
//
// Up to four faces at once, each with its own lens that stays on it as
// people move, arrive and leave (lib/baby-no-scroll/faceTrack.ts explains
// why v1 could not, and how v2 does). Two layers:
//
//   1. A mirrored <video> of the front camera (object-fit: cover), tracked by
//      MediaPipe FaceLandmarker — built once per page (faceEngine.ts) and run
//      once per new camera frame.
//   2. A transparent GameCanvas above it draws every face's lens through the
//      same cover crop, from 478 landmarks, so glasses sit on the real eyes.
//
// The picture never leaves the device: nothing is recorded, saved or sent.
//
// No camera — blocked, missing, or a browser without WebGL — is not a dead
// end: the child's OWN bobblehead wears the lenses instead (their photo, or the
// character they dressed up), and every gesture still works.
// ---------------------------------------------------------------------------

import { useEffect, useRef } from "react";
import { GameCanvas, type CanvasGame, type GameEnv } from "./GameCanvas";
import { LENSES, LENS_NAME, gestureOf, praiseLine, stepLens, type LensId } from "@/lib/baby-no-scroll/faceLenses";
import { drawCharacter } from "@/lib/baby-no-scroll/character";
import { getKid, getPhoto } from "@/lib/baby-no-scroll/kidStore";
import {
  DEFAULT_GEO,
  FaceTracks,
  faceAt,
  poseFromLandmarks,
  predictPose,
  type FaceGeo,
  type RawPose,
  type Track,
} from "@/lib/baby-no-scroll/faceTrack";
import { faceEngine } from "@/lib/baby-no-scroll/faceEngine";
import { Particles, TAU, easeOutBack, heart, hsl, rand, spring, star, type ParticleShape } from "@/lib/baby-no-scroll/fx";
import { audio, noise, note, say, tone } from "@/lib/baby-no-scroll/audio";

type CameraMode = "starting" | "on" | "off";

interface Shared {
  mode: CameraMode;
  /** Every face in view, each with its own identity and lens slot. */
  tracks: Track[];
  /** The canvas size in CSS px, so landmarks map onto the same box. */
  view: { w: number; h: number };
  /** Move one face to its next lens. */
  bump: (id: number) => void;
}

const LENS_KEY = "baby-no-scroll:lens";

// --- sound ---------------------------------------------------------------------

function voice(id: LensId) {
  const a = audio();
  if (!a) return;
  const t = a.ctx.currentTime;
  const sweep = (type: OscillatorType, f0: number, f1: number, dur: number, gain: number, delay = 0) => {
    const o = a.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t + delay);
    o.frequency.exponentialRampToValueAtTime(f1, t + delay + dur);
    const g = a.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t + delay);
    g.gain.linearRampToValueAtTime(gain, t + delay + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + delay + dur);
    o.connect(g).connect(a.out);
    o.start(t + delay);
    o.stop(t + delay + dur + 0.05);
  };
  switch (id) {
    case "puppy":
      sweep("sawtooth", 520, 300, 0.12, 0.12);
      sweep("sawtooth", 560, 320, 0.12, 0.1, 0.18);
      break;
    case "bunny":
      sweep("sine", 300, 900, 0.18, 0.2);
      sweep("sine", 900, 400, 0.2, 0.12, 0.16);
      break;
    case "kitty":
      sweep("triangle", 600, 950, 0.18, 0.14);
      sweep("triangle", 950, 520, 0.32, 0.12, 0.16);
      break;
    case "bear":
      sweep("triangle", 160, 110, 0.4, 0.22);
      break;
    case "lion":
      noise(0.45, 700, 0.25);
      sweep("sawtooth", 140, 90, 0.45, 0.1);
      break;
    case "alien":
      for (let i = 0; i < 6; i++) sweep("sine", 700 + i * 90, 500 + i * 140, 0.09, 0.1, i * 0.07);
      break;
    case "crown":
      [0, 2, 4, 7].forEach((s, i) => note(s + 5, { type: "triangle", duration: 0.7, gain: 0.18, reverb: 0.5, delay: i * 0.09 }));
      break;
    case "hearts":
      tone(1046, { type: "sine", duration: 0.15, gain: 0.15 });
      tone(1318, { type: "sine", duration: 0.3, gain: 0.15, delay: 0.12 });
      break;
    case "flowers":
      [0, 4, 7].forEach((s, i) => note(s + 3, { type: "sine", duration: 1, gain: 0.15, reverb: 0.6, delay: i * 0.12 }));
      break;
    case "rainbow":
      for (let i = 0; i < 8; i++) note(i, { type: "triangle", duration: 0.5, gain: 0.12, reverb: 0.5, delay: i * 0.05 });
      break;
    case "googly":
      sweep("sine", 200, 800, 0.12, 0.16);
      sweep("sine", 800, 300, 0.18, 0.12, 0.12);
      break;
    case "hero":
      [0, 4, 7, 12].forEach((s, i) => note(s, { type: "sawtooth", duration: 0.35, gain: 0.08, reverb: 0.4, delay: i * 0.1 }));
      break;
    case "disguise":
      sweep("triangle", 220, 160, 0.3, 0.18);
      sweep("triangle", 180, 240, 0.25, 0.14, 0.3);
      break;
    case "pirate":
      sweep("sawtooth", 180, 120, 0.5, 0.12);
      noise(0.3, 500, 0.12);
      break;
    case "unicorn":
      for (let i = 0; i < 10; i++) note(i + 3, { type: "sine", duration: 0.4, gain: 0.08, reverb: 0.7, delay: i * 0.04 });
      break;
    case "party":
      sweep("square", 440, 520, 0.25, 0.06);
      sweep("square", 520, 440, 0.25, 0.06, 0.25);
      break;
    case "wizard":
      for (let i = 0; i < 6; i++) sweep("sine", 1200 - i * 80, 1600 - i * 60, 0.12, 0.06, i * 0.06);
      break;
    case "dragon":
      sweep("sawtooth", 180, 70, 0.4, 0.1);
      noise(0.45, 900, 0.1);
      break;
    case "robot":
      for (let i = 0; i < 4; i++) sweep("square", 300 + i * 220, 320 + i * 220, 0.07, 0.05, i * 0.07);
      break;
    case "astronaut":
      sweep("sine", 300, 900, 0.5, 0.07);
      for (let i = 0; i < 5; i++) note(i * 2 + 4, { type: "sine", duration: 0.5, gain: 0.05, reverb: 0.9, delay: i * 0.07 });
      break;
    case "shark":
      sweep("sine", 150, 60, 0.35, 0.1);
      noise(0.2, 400, 0.08);
      break;
    case "butterfly":
      for (let i = 0; i < 7; i++) note(i + 7, { type: "triangle", duration: 0.3, gain: 0.05, reverb: 0.5, delay: i * 0.05 });
      break;
    case "dino":
      sweep("sawtooth", 260, 90, 0.45, 0.11);
      sweep("square", 120, 60, 0.4, 0.06, 0.08);
      break;
  }
}

function whoosh() {
  noise(0.22, 2400, 0.12, "bandpass");
}

function giggle() {
  for (let i = 0; i < 4; i++) tone(900 + rand(0, 400), { type: "sine", duration: 0.08, gain: 0.08, delay: i * 0.07 });
}

// --- painting ------------------------------------------------------------------

const PEACH = "#f6c7a1";

/** Every lens is drawn in face units: 1 = the tracker's face square, origin at its centre. */
function drawLens(ctx: CanvasRenderingContext2D, id: LensId, t: number, mouth: number, pop: number, geo: FaceGeo = DEFAULT_GEO) {
  ctx.save();
  const { eyeL, eyeR, nose: noseAt, mouth: mouthAt } = geo;
  const s = 0.9 + 0.1 * pop;
  ctx.scale(s, s);
  switch (id) {
    case "puppy": {
      for (const side of [-1, 1]) {
        ctx.save();
        ctx.translate(side * 0.4, -0.42);
        ctx.rotate(side * (0.35 + Math.sin(t * 3 + side) * 0.06));
        ctx.fillStyle = "#8a5a35";
        ctx.beginPath();
        ctx.ellipse(side * 0.06, 0.2, 0.13, 0.27, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = "#c98b5e";
        ctx.beginPath();
        ctx.ellipse(side * 0.06, 0.24, 0.07, 0.19, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
      // nose
      ctx.fillStyle = "#2a1a14";
      ctx.beginPath();
      ctx.ellipse(noseAt.x, noseAt.y, 0.085, 0.06, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.7)";
      ctx.beginPath();
      ctx.ellipse(noseAt.x - 0.03, noseAt.y - 0.02, 0.025, 0.014, -0.4, 0, TAU);
      ctx.fill();
      // tongue
      const tl = 0.06 + mouth * 0.26;
      if (mouth > 0.15) {
        ctx.save();
        ctx.translate(mouthAt.x, mouthAt.y + 0.02);
        ctx.rotate(Math.sin(t * 9) * 0.15 * mouth);
        ctx.fillStyle = "#ff6f8e";
        ctx.beginPath();
        ctx.moveTo(-0.07, 0);
        ctx.lineTo(0.07, 0);
        ctx.quadraticCurveTo(0.08, tl, 0, tl + 0.02);
        ctx.quadraticCurveTo(-0.08, tl, -0.07, 0);
        ctx.fill();
        ctx.strokeStyle = "#e24d70";
        ctx.lineWidth = 0.008;
        ctx.beginPath();
        ctx.moveTo(0, 0.01);
        ctx.lineTo(0, tl * 0.8);
        ctx.stroke();
        ctx.restore();
      }
      break;
    }
    case "bunny": {
      for (const side of [-1, 1]) {
        ctx.save();
        ctx.translate(side * 0.17, -0.5);
        ctx.rotate(side * 0.18 + Math.sin(t * 2.4 + side) * 0.05);
        ctx.fillStyle = "#fbf7f4";
        ctx.beginPath();
        ctx.ellipse(0, -0.3, 0.1, 0.34, 0, 0, TAU);
        ctx.fill();
        ctx.fillStyle = "#ffb3c8";
        ctx.beginPath();
        ctx.ellipse(0, -0.28, 0.05, 0.26, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
      ctx.fillStyle = "#ff8fb0";
      ctx.beginPath();
      ctx.moveTo(-0.045, 0.04);
      ctx.lineTo(0.045, 0.04);
      ctx.lineTo(0, 0.09);
      ctx.closePath();
      ctx.fill();
      whiskers(ctx, "#ffffff");
      // teeth
      ctx.fillStyle = "#fff";
      ctx.strokeStyle = "#d9d0c7";
      ctx.lineWidth = 0.006;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.roundRect(side === -1 ? -0.042 : 0.002, 0.2 + mouth * 0.05, 0.04, 0.06, 0.01);
        ctx.fill();
        ctx.stroke();
      }
      break;
    }
    case "kitty": {
      for (const side of [-1, 1]) {
        ctx.save();
        ctx.translate(side * 0.3, -0.5);
        ctx.rotate(side * 0.25 + Math.sin(t * 4 + side) * 0.03);
        ctx.fillStyle = "#b47ae0";
        ctx.beginPath();
        ctx.moveTo(-0.13, 0.08);
        ctx.lineTo(0, -0.2);
        ctx.lineTo(0.13, 0.08);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#ffb3d9";
        ctx.beginPath();
        ctx.moveTo(-0.07, 0.05);
        ctx.lineTo(0, -0.11);
        ctx.lineTo(0.07, 0.05);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      ctx.fillStyle = "#ff7fb6";
      ctx.beginPath();
      ctx.moveTo(-0.04, 0.04);
      ctx.lineTo(0.04, 0.04);
      ctx.lineTo(0, 0.085);
      ctx.closePath();
      ctx.fill();
      whiskers(ctx, "#3b2a4a");
      blush(ctx, "rgba(255,120,170,0.35)");
      break;
    }
    case "bear": {
      for (const side of [-1, 1]) {
        ctx.fillStyle = "#7a4b2a";
        ctx.beginPath();
        ctx.arc(side * 0.36, -0.46, 0.13, 0, TAU);
        ctx.fill();
        ctx.fillStyle = "#c48a5c";
        ctx.beginPath();
        ctx.arc(side * 0.36, -0.46, 0.07, 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = "rgba(214,164,118,0.85)";
      ctx.beginPath();
      ctx.ellipse(0, 0.12, 0.17, 0.13, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = "#3a2516";
      ctx.beginPath();
      ctx.ellipse(0, 0.06, 0.07, 0.045, 0, 0, TAU);
      ctx.fill();
      break;
    }
    case "lion": {
      const spikes = 22;
      for (let i = 0; i < spikes; i++) {
        const a = (i / spikes) * TAU + Math.sin(t * 1.5 + i) * 0.02;
        const r0 = 0.5;
        const r1 = 0.78 + (i % 2) * 0.08;
        ctx.fillStyle = i % 2 ? "#e8892a" : "#c8641c";
        ctx.beginPath();
        ctx.moveTo(Math.cos(a - 0.16) * r0, Math.sin(a - 0.16) * r0 * 1.15);
        ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1 * 1.15);
        ctx.lineTo(Math.cos(a + 0.16) * r0, Math.sin(a + 0.16) * r0 * 1.15);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = "#5a3215";
      ctx.beginPath();
      ctx.moveTo(-0.06, 0.03);
      ctx.lineTo(0.06, 0.03);
      ctx.lineTo(0, 0.1);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case "crown": {
      ctx.save();
      ctx.translate(0, -0.62);
      const g = ctx.createLinearGradient(0, -0.2, 0, 0.1);
      g.addColorStop(0, "#fff1a8");
      g.addColorStop(0.5, "#ffcc33");
      g.addColorStop(1, "#c98a0b");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(-0.36, 0.1);
      ctx.lineTo(-0.38, -0.12);
      ctx.lineTo(-0.2, 0);
      ctx.lineTo(0, -0.22);
      ctx.lineTo(0.2, 0);
      ctx.lineTo(0.38, -0.12);
      ctx.lineTo(0.36, 0.1);
      ctx.closePath();
      ctx.fill();
      const gems = [
        [-0.2, 0.05, 330],
        [0, 0.05, 200],
        [0.2, 0.05, 140],
      ] as const;
      for (const [x, y, h] of gems) {
        ctx.fillStyle = hsl(h, 90, 55);
        ctx.beginPath();
        ctx.arc(x, y, 0.035, 0, TAU);
        ctx.fill();
        ctx.fillStyle = "rgba(255,255,255,0.8)";
        ctx.beginPath();
        ctx.arc(x - 0.01, y - 0.012, 0.01, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
      for (let i = 0; i < 4; i++) {
        const a = t * 1.6 + (i / 4) * TAU;
        ctx.fillStyle = `rgba(255,236,150,${0.6 + 0.4 * Math.sin(t * 5 + i)})`;
        star(ctx, Math.cos(a) * 0.55, -0.62 + Math.sin(a) * 0.14, 0.045, 0.018, 4);
        ctx.fill();
      }
      break;
    }
    case "hearts": {
      for (const e of [eyeL, eyeR]) {
        ctx.fillStyle = "rgba(230,30,80,0.85)";
        heart(ctx, e.x, e.y - 0.02, 0.24);
        ctx.fill();
        ctx.fillStyle = "rgba(255,255,255,0.55)";
        ctx.beginPath();
        ctx.ellipse(e.x - 0.05, e.y - 0.07, 0.03, 0.015, -0.6, 0, TAU);
        ctx.fill();
      }
      ctx.strokeStyle = "#c0154a";
      ctx.lineWidth = 0.02;
      ctx.beginPath();
      ctx.moveTo(eyeL.x + 0.1, eyeL.y - 0.04);
      ctx.quadraticCurveTo((eyeL.x + eyeR.x) / 2, eyeL.y - 0.08, eyeR.x - 0.1, eyeR.y - 0.04);
      ctx.stroke();
      for (let i = 0; i < 5; i++) {
        const k = (t * 0.35 + i / 5) % 1;
        ctx.globalAlpha = Math.sin(k * Math.PI);
        ctx.fillStyle = hsl(340 + i * 6, 90, 65);
        heart(ctx, Math.sin(i * 2.1 + t) * 0.45, -0.5 - k * 0.5, 0.1);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      break;
    }
    case "flowers": {
      const n = 7;
      for (let i = 0; i < n; i++) {
        const a = Math.PI + 0.35 + (i / (n - 1)) * (Math.PI - 0.7);
        const x = Math.cos(a) * 0.46;
        const y = -0.12 + Math.sin(a) * 0.5;
        flower(ctx, x, y, 0.075, [330, 52, 200, 280, 15, 170, 300][i], t + i);
      }
      for (let i = 0; i < 2; i++) {
        const a = t * (0.9 + i * 0.3) + i * 3;
        butterfly(ctx, Math.cos(a) * 0.62, -0.4 + Math.sin(a * 1.3) * 0.25, 0.08, t * 14 + i, i ? 200 : 300);
      }
      break;
    }
    case "alien": {
      for (const side of [-1, 1]) {
        const bob = Math.sin(t * 4 + side) * 0.04;
        const tipX = side * 0.28 + bob;
        const tipY = -0.95;
        ctx.strokeStyle = "#5bd66a";
        ctx.lineWidth = 0.025;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(side * 0.12, -0.45);
        ctx.quadraticCurveTo(side * 0.3, -0.7, tipX, tipY);
        ctx.stroke();
        const g = ctx.createRadialGradient(tipX, tipY, 0, tipX, tipY, 0.11);
        g.addColorStop(0, "#f4ffb0");
        g.addColorStop(0.4, "#9dff6a");
        g.addColorStop(1, "rgba(120,255,90,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(tipX, tipY, 0.11, 0, TAU);
        ctx.fill();
      }
      blush(ctx, "rgba(120,255,120,0.25)");
      break;
    }
    case "googly": {
      for (const [i, e] of [eyeL, eyeR].entries()) {
        const r = 0.12;
        ctx.fillStyle = "#fff";
        ctx.strokeStyle = "#1a1a1a";
        ctx.lineWidth = 0.012;
        ctx.beginPath();
        ctx.arc(e.x, e.y, r, 0, TAU);
        ctx.fill();
        ctx.stroke();
        // Pupils roll around inside like real googly eyes.
        const a = t * (3.1 + i * 0.7) + Math.sin(t * 5 + i) * 2;
        const k = 0.45 + 0.25 * Math.sin(t * 2.3 + i);
        ctx.fillStyle = "#111";
        ctx.beginPath();
        ctx.arc(e.x + Math.cos(a) * r * k, e.y + Math.abs(Math.sin(a)) * r * k, r * 0.45, 0, TAU);
        ctx.fill();
        ctx.fillStyle = "rgba(255,255,255,0.85)";
        ctx.beginPath();
        ctx.arc(e.x - r * 0.35, e.y - r * 0.4, r * 0.18, 0, TAU);
        ctx.fill();
      }
      break;
    }
    case "hero": {
      const mid = (eyeL.y + eyeR.y) / 2;
      ctx.fillStyle = "#2f5bff";
      ctx.beginPath();
      ctx.moveTo(eyeL.x - 0.24, mid - 0.06);
      ctx.quadraticCurveTo(0, mid - 0.16, eyeR.x + 0.24, mid - 0.06);
      ctx.lineTo(eyeR.x + 0.2, mid + 0.1);
      ctx.quadraticCurveTo(0, mid + 0.04, eyeL.x - 0.2, mid + 0.1);
      ctx.closePath();
      ctx.fill();
      // eye holes
      ctx.globalCompositeOperation = "destination-out";
      for (const e of [eyeL, eyeR]) {
        ctx.beginPath();
        ctx.ellipse(e.x, e.y, 0.075, 0.05, 0, 0, TAU);
        ctx.fill();
      }
      ctx.globalCompositeOperation = "source-over";
      // the tails of the mask, flapping
      ctx.fillStyle = "#2448d8";
      ctx.beginPath();
      ctx.moveTo(eyeR.x + 0.22, mid - 0.02);
      ctx.quadraticCurveTo(eyeR.x + 0.42, mid + Math.sin(t * 6) * 0.06, eyeR.x + 0.5, mid + 0.12);
      ctx.lineTo(eyeR.x + 0.2, mid + 0.06);
      ctx.fill();
      // forehead emblem
      ctx.fillStyle = "#ffd23a";
      star(ctx, 0, -0.38, 0.1, 0.045, 5);
      ctx.fill();
      ctx.fillStyle = "#ff3b30";
      star(ctx, 0, -0.38, 0.05, 0.022, 5);
      ctx.fill();
      break;
    }
    case "disguise": {
      // big nose
      ctx.fillStyle = "#f2a08a";
      ctx.beginPath();
      ctx.ellipse(noseAt.x, noseAt.y, 0.09, 0.11, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.5)";
      ctx.beginPath();
      ctx.ellipse(noseAt.x - 0.03, noseAt.y - 0.04, 0.025, 0.035, -0.3, 0, TAU);
      ctx.fill();
      // mustache, wiggling
      ctx.fillStyle = "#2a1a12";
      for (const side of [-1, 1]) {
        ctx.save();
        ctx.translate(noseAt.x, (noseAt.y + mouthAt.y) / 2 + 0.03);
        ctx.rotate(side * (0.08 + Math.sin(t * 7) * 0.06));
        ctx.beginPath();
        ctx.ellipse(side * 0.1, 0, 0.11, 0.045, side * 0.25, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
      // thick glasses + brows
      ctx.strokeStyle = "#141414";
      ctx.lineWidth = 0.03;
      for (const e of [eyeL, eyeR]) {
        ctx.beginPath();
        ctx.arc(e.x, e.y, 0.1, 0, TAU);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(e.x - 0.11, e.y - 0.15 - Math.abs(Math.sin(t * 3)) * 0.03);
        ctx.lineTo(e.x + 0.11, e.y - 0.17 - Math.abs(Math.sin(t * 3)) * 0.03);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(eyeL.x + 0.1, eyeL.y);
      ctx.lineTo(eyeR.x - 0.1, eyeR.y);
      ctx.stroke();
      break;
    }
    case "pirate": {
      ctx.save();
      ctx.translate(0, -0.6);
      ctx.fillStyle = "#1d1d26";
      ctx.beginPath();
      ctx.moveTo(-0.55, 0.12);
      ctx.quadraticCurveTo(-0.3, -0.3, 0, -0.28);
      ctx.quadraticCurveTo(0.3, -0.3, 0.55, 0.12);
      ctx.quadraticCurveTo(0, -0.02, -0.55, 0.12);
      ctx.fill();
      ctx.fillStyle = "#f4f1e8";
      ctx.beginPath();
      ctx.arc(0, -0.1, 0.07, 0, TAU);
      ctx.fill();
      ctx.fillStyle = "#1d1d26";
      ctx.fillRect(-0.035, -0.08, 0.025, 0.02);
      ctx.fillRect(0.01, -0.08, 0.025, 0.02);
      ctx.restore();
      // eye patch on one eye
      ctx.strokeStyle = "#111";
      ctx.lineWidth = 0.018;
      ctx.beginPath();
      ctx.moveTo(-0.45, -0.32);
      ctx.lineTo(eyeR.x, eyeR.y);
      ctx.lineTo(0.48, -0.05);
      ctx.stroke();
      ctx.fillStyle = "#111";
      ctx.beginPath();
      ctx.ellipse(eyeR.x, eyeR.y, 0.1, 0.085, 0, 0, TAU);
      ctx.fill();
      break;
    }
    case "unicorn": {
      for (let i = 0; i < 7; i++) {
        ctx.fillStyle = hsl(300 + i * 25, 85, 70);
        ctx.beginPath();
        ctx.arc(-0.48 + Math.sin(t * 2 + i) * 0.015, -0.42 + i * 0.12, 0.09, 0, TAU);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(0.48 - Math.sin(t * 2 + i) * 0.015, -0.42 + i * 0.12, 0.09, 0, TAU);
        ctx.fill();
      }
      const g = ctx.createLinearGradient(0, -0.95, 0, -0.5);
      g.addColorStop(0, "#fff7c2");
      g.addColorStop(1, "#ffb84a");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(-0.08, -0.5);
      ctx.lineTo(0, -1.0);
      ctx.lineTo(0.08, -0.5);
      ctx.closePath();
      ctx.fill();
      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = `rgba(255,255,255,${0.5 + 0.5 * Math.sin(t * 5 + i)})`;
        star(ctx, Math.sin(t + i * 2) * 0.35, -0.8 + i * 0.08, 0.04, 0.016, 4);
        ctx.fill();
      }
      blush(ctx, "rgba(255,140,200,0.4)");
      break;
    }
    case "party": {
      ctx.save();
      ctx.translate(0.12, -0.58);
      ctx.rotate(0.25);
      ctx.fillStyle = "#ff4fa3";
      ctx.beginPath();
      ctx.moveTo(-0.17, 0.05);
      ctx.lineTo(0, -0.42);
      ctx.lineTo(0.17, 0.05);
      ctx.fill();
      ctx.fillStyle = "#ffe14a";
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.arc(-0.05 + i * 0.04, -0.03 - i * 0.12, 0.025, 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = hsl((t * 120) % 360, 90, 65);
      ctx.beginPath();
      ctx.arc(0, -0.44, 0.05, 0, TAU);
      ctx.fill();
      ctx.restore();
      // party blower from the mouth unrolls as the mouth opens
      const len = 0.08 + mouth * 0.5;
      ctx.save();
      ctx.translate(mouthAt.x, mouthAt.y);
      ctx.fillStyle = "#2fb7ff";
      ctx.fillRect(0, -0.025, len, 0.05);
      ctx.fillStyle = "#ffe14a";
      for (let x = 0.05; x < len; x += 0.08) ctx.fillRect(x, -0.025, 0.03, 0.05);
      ctx.restore();
      break;
    }
    case "wizard": {
      ctx.save();
      ctx.translate(0, -0.55);
      ctx.fillStyle = "#5b3fd1";
      ctx.beginPath();
      ctx.moveTo(-0.42, 0.06);
      ctx.quadraticCurveTo(0, -0.2, 0.12, -0.7 + Math.sin(t * 2) * 0.03);
      ctx.quadraticCurveTo(0.2, -0.2, 0.42, 0.06);
      ctx.fill();
      ctx.fillStyle = "#3a27a0";
      ctx.beginPath();
      ctx.ellipse(0, 0.06, 0.55, 0.08, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = "#ffe066";
      star(ctx, 0.02, -0.25, 0.07, 0.03, 5);
      ctx.fill();
      ctx.restore();
      // beard hanging from the mouth
      ctx.fillStyle = "rgba(250,250,255,0.95)";
      ctx.beginPath();
      ctx.moveTo(mouthAt.x - 0.28, mouthAt.y - 0.06);
      ctx.quadraticCurveTo(mouthAt.x, mouthAt.y + 0.1, mouthAt.x + 0.28, mouthAt.y - 0.06);
      ctx.quadraticCurveTo(mouthAt.x + 0.2, mouthAt.y + 0.4, mouthAt.x + Math.sin(t * 2) * 0.03, mouthAt.y + 0.55);
      ctx.quadraticCurveTo(mouthAt.x - 0.2, mouthAt.y + 0.4, mouthAt.x - 0.28, mouthAt.y - 0.06);
      ctx.fill();
      ctx.fillStyle = "rgba(60,40,60,0.5)";
      ctx.beginPath();
      ctx.ellipse(mouthAt.x, mouthAt.y + 0.02, 0.07, 0.02 + mouth * 0.07, 0, 0, TAU);
      ctx.fill();
      break;
    }
    case "rainbow": {
      const bands = [0, 30, 55, 120, 200, 260];
      for (let i = 0; i < bands.length; i++) {
        ctx.strokeStyle = hsl(bands[i], 90, 62, 0.9);
        ctx.lineWidth = 0.05;
        ctx.beginPath();
        ctx.arc(0, -0.25, 0.72 - i * 0.05, Math.PI * 1.08, Math.PI * 1.92);
        ctx.stroke();
      }
      blush(ctx, "rgba(255,150,200,0.35)");
      if (mouth > 0.2) {
        for (let i = 0; i < bands.length; i++) {
          ctx.strokeStyle = hsl(bands[i], 90, 62, 0.9);
          ctx.lineWidth = 0.035 * mouth;
          ctx.beginPath();
          const x = (i - 2.5) * 0.03 * mouth;
          ctx.moveTo(x, 0.28);
          ctx.quadraticCurveTo(x + Math.sin(t * 6) * 0.06, 0.6, x * 2, 0.6 + mouth * 0.6);
          ctx.stroke();
        }
      }
      break;
    }
    // --- Added Dec 2026: the "cooler filters" the owner asked for. Each one
    // --- answers an open mouth, so pulling a face is the whole game.
    case "dragon": {
      // Horns, a scaly brow, and real fire when the mouth opens.
      for (const side of [-1, 1]) {
        ctx.save();
        ctx.translate(side * 0.3, -0.42);
        ctx.rotate(side * 0.5);
        const horn = ctx.createLinearGradient(0, 0.1, 0, -0.34);
        horn.addColorStop(0, "#f7d9a0");
        horn.addColorStop(1, "#b8853f");
        ctx.fillStyle = horn;
        ctx.beginPath();
        ctx.moveTo(-0.075, 0.1);
        ctx.quadraticCurveTo(-0.055, -0.2, 0.02, -0.34);
        ctx.quadraticCurveTo(0.055, -0.14, 0.075, 0.1);
        ctx.fill();
        ctx.strokeStyle = "rgba(120,80,30,0.45)";
        ctx.lineWidth = 0.012;
        for (let i = 0; i < 3; i++) {
          ctx.beginPath();
          ctx.moveTo(-0.06 + i * 0.004, 0.05 - i * 0.09);
          ctx.lineTo(0.06 - i * 0.012, 0.03 - i * 0.09);
          ctx.stroke();
        }
        ctx.restore();
      }
      // A ridge of scales over the brow.
      ctx.fillStyle = "#3f8c57";
      ctx.beginPath();
      ctx.moveTo(-0.44, -0.2);
      ctx.quadraticCurveTo(0, -0.46, 0.44, -0.2);
      ctx.quadraticCurveTo(0, -0.3, -0.44, -0.2);
      ctx.fill();
      for (let i = -2; i <= 2; i++) {
        ctx.fillStyle = i % 2 === 0 ? "#57b474" : "#2f7046";
        ctx.beginPath();
        ctx.arc(i * 0.13, -0.26 + Math.abs(i) * 0.035, 0.055, 0, TAU);
        ctx.fill();
      }
      // Snout scales on the nose.
      ctx.fillStyle = "#57b474";
      ctx.beginPath();
      ctx.ellipse(noseAt.x, noseAt.y + 0.01, 0.12, 0.08, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = "#1d4430";
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.ellipse(noseAt.x + side * 0.045, noseAt.y, 0.022, 0.03, side * 0.3, 0, TAU);
        ctx.fill();
      }
      if (mouth > 0.12) {
        const reach = 0.3 + mouth * 0.95;
        for (let i = 0; i < 9; i++) {
          const f = i / 8;
          const flick = Math.sin(t * 22 + i * 1.3) * 0.05 * (0.3 + f);
          const hue = 50 - f * 42;
          ctx.fillStyle = hsl(hue, 100, 62 - f * 14, (1 - f * 0.65) * mouth);
          ctx.beginPath();
          ctx.ellipse(
            mouthAt.x + flick,
            mouthAt.y + 0.07 + f * reach,
            (0.12 - f * 0.085) * (0.6 + mouth * 0.7),
            (0.14 - f * 0.09) * (0.6 + mouth * 0.9),
            flick,
            0,
            TAU,
          );
          ctx.fill();
        }
        ctx.fillStyle = hsl(55, 100, 85, mouth * 0.8);
        ctx.beginPath();
        ctx.ellipse(mouthAt.x, mouthAt.y + 0.1, 0.07 * mouth, 0.09 * mouth, 0, 0, TAU);
        ctx.fill();
      }
      break;
    }
    case "robot": {
      // A visor with a light that scans across it, an antenna, and bolts.
      ctx.save();
      ctx.translate(0, (eyeL.y + eyeR.y) / 2);
      const metal = ctx.createLinearGradient(0, -0.16, 0, 0.16);
      metal.addColorStop(0, "#d9e4ee");
      metal.addColorStop(0.5, "#93a6ba");
      metal.addColorStop(1, "#63768b");
      ctx.fillStyle = metal;
      ctx.beginPath();
      ctx.roundRect(-0.42, -0.17, 0.84, 0.34, 0.11);
      ctx.fill();
      ctx.fillStyle = "#101a26";
      ctx.beginPath();
      ctx.roundRect(-0.35, -0.11, 0.7, 0.22, 0.08);
      ctx.fill();
      // The scan line: the thing that makes it read as switched on.
      const scan = Math.sin(t * 2.2) * 0.26;
      const glow = ctx.createRadialGradient(scan, 0, 0.005, scan, 0, 0.17);
      glow.addColorStop(0, "rgba(120,255,235,0.95)");
      glow.addColorStop(1, "rgba(120,255,235,0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.roundRect(-0.35, -0.11, 0.7, 0.22, 0.08);
      ctx.fill();
      ctx.strokeStyle = "rgba(120,255,235,0.5)";
      ctx.lineWidth = 0.006;
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath();
        ctx.moveTo(-0.33, i * 0.045);
        ctx.lineTo(0.33, i * 0.045);
        ctx.stroke();
      }
      ctx.fillStyle = "#4f6070";
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(side * 0.37, 0, 0.035, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
      // Antenna with a blinking bulb.
      ctx.strokeStyle = "#8ea2b6";
      ctx.lineWidth = 0.022;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(0.05, -0.4);
      ctx.quadraticCurveTo(0.12, -0.6, 0.06, -0.72);
      ctx.stroke();
      const blink = 0.55 + 0.45 * Math.sin(t * 7);
      ctx.fillStyle = hsl(0, 90, 45 + blink * 30);
      ctx.beginPath();
      ctx.arc(0.06, -0.74, 0.055, 0, TAU);
      ctx.fill();
      ctx.fillStyle = `rgba(255,120,120,${blink * 0.35})`;
      ctx.beginPath();
      ctx.arc(0.06, -0.74, 0.1, 0, TAU);
      ctx.fill();
      // A speaker grille that opens into a mouth.
      ctx.fillStyle = "#63768b";
      ctx.beginPath();
      ctx.roundRect(mouthAt.x - 0.17, mouthAt.y - 0.06, 0.34, 0.12 + mouth * 0.24, 0.05);
      ctx.fill();
      ctx.fillStyle = "#1a2531";
      const rows = 3;
      for (let r = 0; r < rows; r++) {
        for (let c = -2; c <= 2; c++) {
          ctx.beginPath();
          ctx.arc(mouthAt.x + c * 0.06, mouthAt.y - 0.01 + r * (0.045 + mouth * 0.07), 0.016, 0, TAU);
          ctx.fill();
        }
      }
      break;
    }
    case "astronaut": {
      // A glass dome: the face stays visible, the reflection sells the glass.
      // The helmet is a RING, drawn as one path with the inside cut out by the
      // even-odd rule. Erasing the middle instead would take the child's face
      // with it — it did, the first time.
      ctx.fillStyle = "#cfd7e2";
      ctx.beginPath();
      ctx.ellipse(0, -0.02, 0.78, 0.8, 0, 0, TAU);
      ctx.ellipse(0, 0, 0.62, 0.66, 0, 0, TAU);
      ctx.fill("evenodd");
      const rim = ctx.createLinearGradient(0, -0.8, 0, 0.8);
      rim.addColorStop(0, "rgba(255,255,255,0.85)");
      rim.addColorStop(1, "rgba(120,140,170,0.5)");
      ctx.strokeStyle = rim;
      ctx.lineWidth = 0.03;
      ctx.beginPath();
      ctx.ellipse(0, 0, 0.63, 0.67, 0, 0, TAU);
      ctx.stroke();
      // Glass: one long highlight, one short one, and tiny stars in it.
      ctx.fillStyle = "rgba(190,225,255,0.17)";
      ctx.beginPath();
      ctx.ellipse(0, 0, 0.62, 0.66, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.42)";
      ctx.beginPath();
      ctx.ellipse(-0.3, -0.26, 0.1, 0.3, 0.5, 0, TAU);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(-0.14, -0.4, 0.05, 0.13, 0.5, 0, TAU);
      ctx.fill();
      for (let i = 0; i < 7; i++) {
        const a = i * 1.7 + t * 0.4;
        const rr = 0.3 + ((i * 37) % 23) / 90;
        ctx.fillStyle = `rgba(255,255,255,${0.35 + 0.45 * Math.abs(Math.sin(t * 2 + i))})`;
        star(ctx, Math.cos(a) * rr * 0.9, Math.sin(a) * rr * 0.75 - 0.05, 0.022, 4);
      }
      // Oxygen hose along one side.
      ctx.strokeStyle = "#b9c4d1";
      ctx.lineWidth = 0.05;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(-0.6, 0.3);
      ctx.quadraticCurveTo(-0.84, 0.52, -0.62, 0.72);
      ctx.stroke();
      if (mouth > 0.2) {
        // Fog on the glass when they breathe out.
        ctx.fillStyle = `rgba(255,255,255,${mouth * 0.3})`;
        ctx.beginPath();
        ctx.ellipse(mouthAt.x, mouthAt.y + 0.04, 0.26 * mouth + 0.1, 0.18 * mouth + 0.07, 0, 0, TAU);
        ctx.fill();
      }
      break;
    }
    case "shark": {
      // A fin on top and a jaw that really opens with the mouth.
      ctx.fillStyle = "#56708a";
      ctx.beginPath();
      ctx.moveTo(-0.2, -0.46);
      ctx.quadraticCurveTo(0.02, -0.95, 0.26, -0.44);
      ctx.quadraticCurveTo(0.02, -0.56, -0.2, -0.46);
      ctx.fill();
      ctx.fillStyle = "#89a3bc";
      ctx.beginPath();
      ctx.moveTo(-0.12, -0.47);
      ctx.quadraticCurveTo(0.01, -0.78, 0.14, -0.48);
      ctx.quadraticCurveTo(0.01, -0.55, -0.12, -0.47);
      ctx.fill();
      // Gills.
      ctx.strokeStyle = "rgba(40,70,100,0.55)";
      ctx.lineWidth = 0.014;
      ctx.lineCap = "round";
      for (const side of [-1, 1]) {
        for (let i = 0; i < 3; i++) {
          ctx.beginPath();
          ctx.moveTo(side * (0.4 + i * 0.05), 0.02);
          ctx.quadraticCurveTo(side * (0.45 + i * 0.05), 0.12, side * (0.4 + i * 0.05), 0.22);
          ctx.stroke();
        }
      }
      // The jaw. The teeth are blunt triangles — this is a toy shark.
      const open = 0.1 + mouth * 0.42;
      ctx.save();
      ctx.translate(mouthAt.x, mouthAt.y - 0.02);
      ctx.fillStyle = "#6b86a1";
      ctx.beginPath();
      ctx.moveTo(-0.42, -0.06);
      ctx.quadraticCurveTo(0, -0.2, 0.42, -0.06);
      ctx.quadraticCurveTo(0.34, open + 0.16, 0, open + 0.22);
      ctx.quadraticCurveTo(-0.34, open + 0.16, -0.42, -0.06);
      ctx.fill();
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(-0.42, -0.06);
      ctx.quadraticCurveTo(0, -0.2, 0.42, -0.06);
      ctx.quadraticCurveTo(0.34, open + 0.16, 0, open + 0.22);
      ctx.quadraticCurveTo(-0.34, open + 0.16, -0.42, -0.06);
      ctx.clip();
      ctx.fillStyle = "#3a1d28";
      ctx.beginPath();
      ctx.ellipse(0, open * 0.5 + 0.02, 0.34, open * 0.55 + 0.04, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = "#fdfdfb";
      for (let i = -4; i <= 4; i++) {
        const x = i * 0.085;
        ctx.beginPath();
        ctx.moveTo(x - 0.038, -0.07);
        ctx.lineTo(x + 0.038, -0.07);
        ctx.lineTo(x, 0.05);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(x - 0.036, open + 0.19);
        ctx.lineTo(x + 0.036, open + 0.19);
        ctx.lineTo(x, open + 0.08);
        ctx.fill();
      }
      ctx.restore();
      ctx.restore();
      break;
    }
    case "butterfly": {
      // Wings that spread out past the head and flap on their own.
      const flap = 0.78 + Math.sin(t * 4.5) * 0.22;
      for (const side of [-1, 1]) {
        ctx.save();
        ctx.translate(side * 0.3, -0.12);
        ctx.scale(side * flap, 1);
        for (const [rx, ry, oy, hue, al] of [
          [0.52, 0.42, -0.2, 288, 0.9],
          [0.36, 0.3, 0.26, 318, 0.85],
        ] as const) {
          const g = ctx.createRadialGradient(0.1, oy, 0.02, 0.2, oy, rx);
          g.addColorStop(0, hsl(hue + 25, 95, 78, al));
          g.addColorStop(1, hsl(hue, 85, 52, al));
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.ellipse(rx * 0.55, oy, rx, ry, -0.25 * (oy < 0 ? 1 : -1), 0, TAU);
          ctx.fill();
          ctx.strokeStyle = "rgba(40,10,50,0.4)";
          ctx.lineWidth = 0.012;
          ctx.stroke();
          ctx.fillStyle = "rgba(255,255,255,0.6)";
          ctx.beginPath();
          ctx.ellipse(rx * 0.75, oy - ry * 0.12, rx * 0.16, ry * 0.18, 0, 0, TAU);
          ctx.fill();
          ctx.fillStyle = hsl(50, 100, 65, 0.85);
          ctx.beginPath();
          ctx.ellipse(rx * 0.42, oy + ry * 0.3, rx * 0.1, ry * 0.11, 0, 0, TAU);
          ctx.fill();
        }
        ctx.restore();
      }
      // Antennae.
      ctx.strokeStyle = "#3a2440";
      ctx.lineWidth = 0.014;
      ctx.lineCap = "round";
      for (const side of [-1, 1]) {
        const sway = Math.sin(t * 3 + side) * 0.05;
        ctx.beginPath();
        ctx.moveTo(side * 0.09, -0.4);
        ctx.quadraticCurveTo(side * (0.24 + sway), -0.62, side * (0.3 + sway), -0.78);
        ctx.stroke();
        ctx.fillStyle = hsl(318, 85, 62);
        ctx.beginPath();
        ctx.arc(side * (0.3 + sway), -0.79, 0.04, 0, TAU);
        ctx.fill();
      }
      if (mouth > 0.2) {
        for (let i = 0; i < 5; i++) {
          const a = t * 1.6 + i * 1.26;
          butterfly(
            ctx,
            Math.cos(a) * (0.5 + i * 0.07),
            0.35 + Math.sin(a * 1.3) * 0.2 + i * 0.07,
            0.07 * mouth,
            Math.sin(t * 9 + i),
            280 + i * 16,
          );
        }
      }
      break;
    }
    case "dino": {
      // A frill of plates round the head and spikes down the brow.
      ctx.fillStyle = "#4e9a52";
      ctx.beginPath();
      ctx.ellipse(0, -0.12, 0.66, 0.6, 0, Math.PI * 1.03, Math.PI * 1.97);
      ctx.fill();
      for (let i = -3; i <= 3; i++) {
        const a = Math.PI * 1.5 + i * 0.3;
        const px = Math.cos(a) * 0.63;
        const py = Math.sin(a) * 0.58 - 0.12;
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(a + Math.PI / 2 + Math.sin(t * 2 + i) * 0.04);
        const g = ctx.createLinearGradient(0, 0.06, 0, -0.22);
        g.addColorStop(0, "#2f6b3a");
        g.addColorStop(1, "#9ede86");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(-0.09, 0.06);
        ctx.quadraticCurveTo(0, -0.26, 0.09, 0.06);
        ctx.fill();
        ctx.restore();
      }
      // Scaly brow.
      ctx.fillStyle = "#6bbf6f";
      ctx.beginPath();
      ctx.moveTo(-0.46, -0.16);
      ctx.quadraticCurveTo(0, -0.38, 0.46, -0.16);
      ctx.quadraticCurveTo(0, -0.22, -0.46, -0.16);
      ctx.fill();
      ctx.fillStyle = "rgba(30,80,40,0.35)";
      for (let i = -3; i <= 3; i++) {
        ctx.beginPath();
        ctx.arc(i * 0.12, -0.2 + Math.abs(i) * 0.02, 0.035, 0, TAU);
        ctx.fill();
      }
      // Snout over the nose, nostrils and all.
      ctx.fillStyle = "#6bbf6f";
      ctx.beginPath();
      ctx.ellipse(noseAt.x, noseAt.y + 0.02, 0.15, 0.1, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = "#24502c";
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.ellipse(noseAt.x + side * 0.055, noseAt.y, 0.022, 0.028, 0, 0, TAU);
        ctx.fill();
      }
      // A roar: the jaw drops and little rocks jump.
      if (mouth > 0.15) {
        const open = mouth * 0.4;
        ctx.fillStyle = "#3f8c57";
        ctx.beginPath();
        ctx.moveTo(mouthAt.x - 0.3, mouthAt.y);
        ctx.quadraticCurveTo(mouthAt.x, mouthAt.y + open + 0.34, mouthAt.x + 0.3, mouthAt.y);
        ctx.quadraticCurveTo(mouthAt.x, mouthAt.y + 0.08, mouthAt.x - 0.3, mouthAt.y);
        ctx.fill();
        ctx.fillStyle = "#fdfaf2";
        for (let i = -2; i <= 2; i++) {
          const x = mouthAt.x + i * 0.1;
          ctx.beginPath();
          ctx.moveTo(x - 0.03, mouthAt.y + 0.01);
          ctx.lineTo(x + 0.03, mouthAt.y + 0.01);
          ctx.lineTo(x, mouthAt.y + 0.09);
          ctx.fill();
        }
        for (let i = 0; i < 4; i++) {
          const a = t * 3 + i * 1.57;
          ctx.fillStyle = `rgba(150,170,140,${mouth * 0.6})`;
          ctx.beginPath();
          ctx.arc(mouthAt.x + Math.cos(a) * 0.4, mouthAt.y + 0.3 + Math.sin(a * 2) * 0.14, 0.03, 0, TAU);
          ctx.fill();
        }
      }
      break;
    }
  }
  ctx.restore();
}

function whiskers(ctx: CanvasRenderingContext2D, color: string) {
  ctx.strokeStyle = color;
  ctx.lineWidth = 0.008;
  ctx.lineCap = "round";
  for (const side of [-1, 1]) {
    for (let i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.moveTo(side * 0.07, 0.1 + i * 0.025);
      ctx.lineTo(side * 0.3, 0.07 + i * 0.06);
      ctx.stroke();
    }
  }
}

function blush(ctx: CanvasRenderingContext2D, color: string) {
  ctx.fillStyle = color;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(side * 0.25, 0.1, 0.07, 0.045, 0, 0, TAU);
    ctx.fill();
  }
}

function flower(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, hue: number, t: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.sin(t * 1.3) * 0.15);
  ctx.fillStyle = hsl(hue, 90, 70);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU;
    ctx.beginPath();
    ctx.ellipse(Math.cos(a) * r * 0.6, Math.sin(a) * r * 0.6, r * 0.5, r * 0.32, a, 0, TAU);
    ctx.fill();
  }
  ctx.fillStyle = "#ffd84a";
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.32, 0, TAU);
  ctx.fill();
  ctx.restore();
}

function butterfly(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, flap: number, hue: number) {
  ctx.save();
  ctx.translate(x, y);
  const k = 0.4 + 0.6 * Math.abs(Math.sin(flap));
  ctx.fillStyle = hsl(hue, 85, 65);
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(side * r * 0.5 * k, -r * 0.2, r * 0.55 * k, r * 0.45, 0, 0, TAU);
    ctx.ellipse(side * r * 0.4 * k, r * 0.3, r * 0.4 * k, r * 0.3, 0, 0, TAU);
    ctx.fill();
  }
  ctx.fillStyle = "#3a2a3a";
  ctx.fillRect(-r * 0.05, -r * 0.45, r * 0.1, r * 0.9);
  ctx.restore();
}

/**
 * Who wears the lenses when there is no camera: the child's OWN bobblehead —
 * their photo if they added one, otherwise the character they dressed up, with
 * the same squash-and-stretch every other game gives it.
 *
 * Their hat and glasses come off for this, because the lens brings its own: two
 * crowns on one head is a mess, and the lens is the thing being chosen.
 *
 * Drawn in the same unit box as a tracked face (a head of radius 0.5 at the
 * origin), so the lens painter does not know the difference.
 */
function drawStandIn(ctx: CanvasRenderingContext2D, t: number, mouth: number) {
  const kid = getKid();
  drawCharacter(ctx, {
    x: 0,
    y: 0,
    // drawCharacter's head is radius 0.25 of its height; 2 makes it 0.5 here.
    size: 2,
    t,
    look: { ...kid.look, hat: "none", accessory: "none" },
    photo: getPhoto(),
    expression: mouth > 0.1 ? "laugh" : "happy",
    headOnly: true,
  });
}

// --- the game ----------------------------------------------------------------------

function createFaceFun(env: GameEnv, shared: Shared): CanvasGame {
  let w = 0;
  let h = 0;
  let lens = 0;
  try {
    const saved = Number(localStorage.getItem(LENS_KEY));
    if (Number.isInteger(saved) && saved >= 0 && saved < LENSES.length) lens = saved;
  } catch {}
  let pop = 1; // 0→1 entrance of a freshly picked lens (all faces)
  let carousel = lens;
  let carouselV = 0;
  let dragDx = 0;
  let flash = 0;
  let buddyMouth = 0;
  const lastMouthBurst = new Map<number, number>();
  const facePop = new Map<number, number>();
  const parts = new Particles(500);
  const starts = new Map<number, { x: number; y: number }>();
  let clock = 0;

  let greeted = false;
  let spokeAt = -9; // seconds of the last spoken line, so lines never pile up
  let praisedAt = -9;
  let praises = 0;

  const short = () => Math.min(w, h);
  const iconR = () => Math.max(26, Math.min(36, short() * 0.065));
  const lensOf = (slot: number) => stepLens(lens + slot, 0);

  function speak(text: string, pitch = 1.3) {
    say(text, { pitch, rate: 0.95 });
    spokeAt = clock;
  }

  /** Name the lens that just landed — this is how the words get learned. */
  function announce(li: number) {
    speak(`${LENS_NAME[LENSES[li].id]}!`);
  }

  /**
   * Praise, at most once every 9 s and never on top of another line. Constant
   * praise stops meaning anything, and a toddler talks over it anyway.
   */
  function praise() {
    if (clock - spokeAt < 1.6 || clock - praisedAt < 9) return;
    praisedAt = clock;
    speak(praiseLine(praises++, getKid().name), 1.25);
  }

  function pick(by: number) {
    lens = stepLens(lens, by);
    pop = 0;
    flash = 1;
    whoosh();
    voice(LENSES[lens].id);
    announce(lens);
    try {
      localStorage.setItem(LENS_KEY, String(lens));
    } catch {}
  }

  function sparkleAt(x: number, y: number, li: number, count = 18) {
    const hue = LENSES[li].hue;
    const id = LENSES[li].id;
    const shapes: ParticleShape[] = id === "hearts" ? ["heart"] : id === "flowers" ? ["dot", "heart"] : ["star", "dot"];
    parts.burst(x, y, {
      count: env.reduced ? Math.ceil(count / 2) : count,
      speed: [80, 360],
      size: [3, 8],
      life: [0.6, 1.3],
      hues: [hue, (hue + 40) % 360, 52],
      shapes,
      gravity: 120,
    });
  }

  /**
   * Where the lens strip sits. The four corners belong to the parent's lock,
   * so on a wide screen the strip runs along the bottom BETWEEN the corners;
   * on a phone it lifts just above the corner band and uses the whole width.
   */
  function strip() {
    const r = iconR();
    const gap = r * 2.5;
    const between = w / 2 - 150 - r;
    if (between >= gap * 2) return { r, gap, half: between, cy: h - r - Math.max(28, h * 0.05) };
    return { r, gap, half: w / 2 - 16 - r, cy: h - 150 - r };
  }

  function drawCarousel(ctx: CanvasRenderingContext2D) {
    const { r, gap, half, cy } = strip();
    const visible = Math.max(1, Math.floor(half / gap));
    const offset = carousel - dragDx / gap;
    for (let k = -visible - 1; k <= visible + 1; k++) {
      const i = Math.round(offset) + k;
      const d = i - offset;
      if (Math.abs(d) * gap > half + 1) continue;
      const li = stepLens(i, 0);
      const x = w / 2 + d * gap;
      const near = Math.max(0, 1 - Math.abs(d));
      const rr = r * (0.8 + 0.45 * near);
      const fade = Math.max(0, 1 - (Math.abs(d) * gap) / (half + gap * 0.5));
      ctx.globalAlpha = 0.35 + 0.65 * fade;
      const g = ctx.createRadialGradient(x - rr * 0.3, cy - rr * 0.4, rr * 0.1, x, cy, rr);
      g.addColorStop(0, hsl(LENSES[li].hue, 90, 80));
      g.addColorStop(1, hsl(LENSES[li].hue, 75, 45));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, cy, rr, 0, TAU);
      ctx.fill();
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, cy, rr, 0, TAU);
      ctx.clip();
      ctx.translate(x, cy + rr * 0.15);
      ctx.scale(rr * 1.1, rr * 1.1);
      ctx.fillStyle = PEACH;
      ctx.beginPath();
      ctx.ellipse(0, 0, 0.42, 0.46, 0, 0, TAU);
      ctx.fill();
      ctx.scale(0.8, 0.8);
      drawLens(ctx, LENSES[li].id, clock, 0, 1);
      ctx.restore();
      if (near > 0.6) {
        ctx.strokeStyle = "rgba(255,255,255,0.95)";
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(x, cy, rr + 4, 0, TAU);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  return {
    resize(nw, nh) {
      w = nw;
      h = nh;
      shared.view = { w, h };
    },

    frame(ctx, dt, t) {
      clock = t;
      ctx.clearRect(0, 0, w, h);

      if (shared.mode !== "on") {
        const bg = ctx.createLinearGradient(0, 0, 0, h);
        bg.addColorStop(0, hsl(LENSES[lens].hue, 60, 30));
        bg.addColorStop(1, hsl((LENSES[lens].hue + 50) % 360, 55, 16));
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);
        buddyMouth = Math.max(0, buddyMouth - dt * 1.6);
      }

      if (!greeted && clock > 1) {
        greeted = true;
        announce(lens); // name the lens already on screen, so arriving teaches a word
      }

      pop = Math.min(1, pop + dt * 3);
      [carousel, carouselV] = spring(carousel, carouselV, lens, dt, 160, 18);
      if (Math.abs(carousel - lens) > LENSES.length / 2) carousel += Math.sign(lens - carousel) * LENSES.length;

      if (shared.mode === "on") {
        // --- every face wears its own lens ---
        const nowMs = performance.now();
        for (const tr of shared.tracks) {
          if (tr.seen <= 0.01) continue;
          const li = lensOf(tr.slot);
          // Draw where the face IS at this instant, not where the last camera
          // frame found it — the difference is what makes a lens look stuck on
          // rather than dragged along behind.
          const p = predictPose(tr, nowMs);
          const fp = Math.min(1, (facePop.get(tr.id) ?? 0) + dt * 10);
          facePop.set(tr.id, fp);
          if (p.mouth > 0.55 && t - (lastMouthBurst.get(tr.id) ?? -9) > 0.6) {
            lastMouthBurst.set(tr.id, t);
            sparkleAt(p.cx, p.cy + p.size * 0.3, li, 10);
            praise(); // they pulled a face on purpose — that earns a word
          }
          ctx.save();
          ctx.globalAlpha = tr.seen;
          ctx.translate(p.cx + p.yaw * p.size * 0.04, p.cy);
          ctx.rotate(p.roll);
          ctx.scale(p.size, p.size);
          const ent = easeOutBack(Math.min(fp, pop));
          ctx.scale(ent, ent);
          drawLens(ctx, LENSES[li].id, t, p.mouth, Math.min(fp, pop), p.geo);
          ctx.restore();
        }
        // Clean up per-face state for faces that have gone.
        if (facePop.size > shared.tracks.length + 4) {
          const live = new Set(shared.tracks.map((x) => x.id));
          for (const id of facePop.keys()) if (!live.has(id)) facePop.delete(id);
        }
        // --- nobody in view yet: a soft ring that says "faces go here" ---
        if (!shared.tracks.some((x) => x.seen > 0.5)) {
          const r = short() * 0.28 * (1 + Math.sin(t * 2.4) * 0.03);
          ctx.strokeStyle = "rgba(255,255,255,0.35)";
          ctx.setLineDash([10, 12]);
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.ellipse(w / 2, h * 0.44, r * 0.82, r, 0, 0, TAU);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      } else {
        // --- no camera: the buddy wears the lens ---
        const size = short() * 0.5;
        ctx.save();
        ctx.translate(w / 2, h * 0.44 + Math.sin(clock * 1.6) * size * 0.03);
        ctx.rotate(Math.sin(clock * 0.9) * 0.08);
        ctx.scale(size, size);
        drawStandIn(ctx, t, buddyMouth);
        const ent = easeOutBack(pop);
        ctx.scale(ent, ent);
        drawLens(ctx, LENSES[lens].id, t, buddyMouth, pop);
        ctx.restore();
      }

      parts.update(dt);
      ctx.globalCompositeOperation = "lighter";
      parts.draw(ctx);
      ctx.globalCompositeOperation = "source-over";

      if (flash > 0) {
        ctx.fillStyle = `rgba(255,255,255,${flash * 0.35})`;
        ctx.fillRect(0, 0, w, h);
        flash = Math.max(0, flash - dt * 4);
      }

      drawCarousel(ctx);
    },

    down(p) {
      starts.set(p.id, { x: p.x, y: p.y });
    },

    move(p) {
      const s = starts.get(p.id);
      if (!s) return;
      dragDx = Math.max(-iconR() * 4, Math.min(iconR() * 4, p.x - s.x));
    },

    up(p) {
      const s = starts.get(p.id);
      starts.delete(p.id);
      dragDx = 0;
      if (!s) return;
      const g = gestureOf(p.x - s.x, p.y - s.y, p.held, short());
      if (g === "next") pick(1);
      else if (g === "prev") pick(-1);
      else if (g === "tap") {
        const { r, gap, cy } = strip();
        if (Math.abs(p.y - cy) < r * 1.4 && Math.abs(p.x - w / 2) > r * 1.4) {
          pick(Math.round((p.x - w / 2) / gap));
          return;
        }
        // Tap a face: THAT person's lens changes, nobody else's.
        const hit = shared.mode === "on" ? faceAt(shared.tracks, p.x, p.y, performance.now()) : null;
        if (hit) {
          shared.bump(hit.id);
          facePop.set(hit.id, 0);
          const li = lensOf(hit.slot + 1);
          whoosh();
          voice(LENSES[li].id);
          announce(li);
          sparkleAt(p.x, p.y, li, 22);
          return;
        }
        sparkleAt(p.x, p.y, lens);
        giggle();
        praise();
        pop = Math.min(pop, 0.55);
        if (shared.mode !== "on") buddyMouth = 1;
      }
    },
  };
}

// --- the camera layer ---------------------------------------------------------------

export function FaceFun() {
  const shared = useRef<Shared>({ mode: "starting", tracks: [], view: { w: 0, h: 0 }, bump: () => {} });
  const video = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const el = video.current;
    if (!el) return;
    let cancelled = false;
    let stream: MediaStream | null = null;
    let raf = 0;
    let vfc = 0;
    const state = shared.current;
    const tracks = new FaceTracks();
    state.bump = (id) => tracks.bump(id, 1);

    const start = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        state.mode = "off";
        return;
      }
      try {
        // Camera and tracker start TOGETHER, so neither waits for the other.
        // 640×480 is plenty for faces at arm's length and twice as fast to
        // track as 720p on a phone.
        const [s, landmarker] = await Promise.all([
          navigator.mediaDevices.getUserMedia({
            video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } },
            audio: false,
          }),
          faceEngine(),
        ]);
        if (cancelled) {
          s.getTracks().forEach((x) => x.stop());
          return;
        }
        stream = s;
        el.srcObject = s;
        el.muted = true;
        el.playsInline = true;
        await el.play().catch(() => {});
        state.mode = "on";
        el.dataset.on = "1";

        let lastVideoTime = -1;
        const step = () => {
          if (cancelled) return;
          const vw = el.videoWidth;
          const vh = el.videoHeight;
          if (vw && vh && el.currentTime !== lastVideoTime) {
            lastVideoTime = el.currentTime;
            const now = performance.now();
            try {
              const res = landmarker.detectForVideo(el, now);
              const { w, h } = state.view;
              const poses: RawPose[] = [];
              for (const lm of res.faceLandmarks ?? []) {
                const p = poseFromLandmarks(lm, vw, vh, w || el.clientWidth, h || el.clientHeight, true);
                if (p) poses.push(p);
              }
              state.tracks = tracks.update(poses, now);
            } catch (err) {
              console.warn("[baby-no-scroll] face tracking frame", err);
            }
          }
          schedule();
        };
        // Run once per NEW camera frame where the browser can tell us; that
        // is the lowest-latency moment and never repeats work on a stale frame.
        const rvfc = (el as HTMLVideoElement & { requestVideoFrameCallback?: (cb: () => void) => number })
          .requestVideoFrameCallback;
        const schedule = () => {
          if (rvfc) vfc = rvfc.call(el, step);
          else raf = requestAnimationFrame(step);
        };
        schedule();
      } catch (err) {
        console.warn("[baby-no-scroll] face filter unavailable", err);
        if (!cancelled) state.mode = "off";
      }
    };

    void start();
    return () => {
      cancelled = true;
      state.mode = "off";
      cancelAnimationFrame(raf);
      const cancelVfc = (el as HTMLVideoElement & { cancelVideoFrameCallback?: (h: number) => void })
        .cancelVideoFrameCallback;
      if (vfc && cancelVfc) cancelVfc.call(el, vfc);
      // Turn the camera light off. The tracker itself stays warm for next time.
      stream?.getTracks().forEach((x) => x.stop());
      el.srcObject = null;
      tracks.clear();
    };
  }, []);

  return (
    <div className="bns-game">
      <video ref={video} className="bns-face-cam" aria-hidden muted playsInline style={{ objectFit: "cover" }} />
      <GameCanvas create={(env) => createFaceFun(env, shared.current)} />
    </div>
  );
}

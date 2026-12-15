"use client";

// ---------------------------------------------------------------------------
// Shape Builder — drag chunky glossy shapes into outlines until a picture
// stands up and comes alive.
//
// The design, in plain words:
//
//   - The picture is the promise. Its outline is on the board from the first
//     frame (a house, a rocket, a robot…), so the child can see what they are
//     making before they know what a triangle is. The finished picture does
//     something: the rocket launches, the car drives off, the robot dances,
//     the boat sails away, the castle sets off fireworks, the house lights up
//     and puffs smoke. That ending is the reason to finish.
//   - Pieces are toys, not icons: fat glossy shapes with a rim, a sheen and a
//     shadow that grows when they lift. They sit a bit smaller on the shelf
//     when space is tight and swell to their true size in the hand, so the
//     comparison with the outline is always honest.
//   - Outlines catch from far away (level 1: a whole piece-length), and an
//     outline that would take the held piece glows before you let go.
//   - A wrong drop is gentle: the piece wobbles back to the shelf with a soft
//     two-note "boop". Right shape but turned wrong? The piece shows a little
//     turning arrow — from level 5 a tap turns it a quarter turn.
//   - Stuck for a few seconds? A ghost of the next piece glides to its outline
//     with a hand on it, or a hand taps a piece that needs turning first.
//
// What fits where, the pictures and the level curve are pure and tested in
// src/lib/baby-no-scroll/games/shapes.ts.
// ---------------------------------------------------------------------------

import { useEffect, useRef } from "react";
import { GameCanvas, type CanvasGame, type GameEnv, type GamePointer } from "./GameCanvas";
import type { ArcadeGameProps } from "../arcade/types";
import { Particles, TAU, clamp, easeOutCubic, glow, hsl, lerp, rand, spring } from "@/lib/baby-no-scroll/fx";
import { audio, noise, note, tone } from "@/lib/baby-no-scroll/audio";
import {
  STRUGGLE_AFTER,
  extent,
  fits,
  fitsTurned,
  outline,
  packTray,
  planShapes,
  type Pt,
  shapeStars,
  turn,
  type Rect,
  type Rot,
  type ShapeGeom,
  type SlotDef,
  type TrayPiece,
} from "@/lib/baby-no-scroll/games/shapes";

/** The last picture built, so a remount at the next level shows something new. */
let lastPicture: string | undefined;

// --- sound ---------------------------------------------------------------------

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
  o.start(t);
  o.stop(t + dur + 0.05);
}

const pickSound = () => glide(380, 620, 0.1, "sine", 0.22);
const turnSound = () => {
  noise(0.03, 3000, 0.25, "highpass");
  glide(500, 760, 0.12, "triangle", 0.18);
};
const boop = () => {
  tone(392, { type: "sine", duration: 0.2, gain: 0.2 });
  tone(330, { type: "sine", duration: 0.28, gain: 0.2, delay: 0.16 });
};
function clack(step: number) {
  noise(0.04, 1800, 0.45);
  tone(140, { type: "sine", duration: 0.12, gain: 0.3 });
  note(step + 2, { type: "triangle", duration: 0.7, gain: 0.24, reverb: 0.4, delay: 0.03 });
}

// --- runtime types ---------------------------------------------------------------

type PieceState = "tray" | "drag" | "back" | "snap" | "placed";

interface Piece {
  def: TrayPiece;
  rot: Rot;
  mirror: boolean;
  /** Visual angle (radians), springs toward rot. */
  angle: number;
  angleV: number;
  /** Visual left-right flip, springs toward ±1. */
  flip: number;
  homeX: number;
  homeY: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  tx: number;
  ty: number;
  scale: number;
  state: PieceState;
  pointer: number | null;
  offX: number;
  offY: number;
  downX: number;
  downY: number;
  downAt: number;
  moved: boolean;
  slot: number;
  wiggle: number;
  squash: number;
  /** Seconds left of the "turn me" badge. */
  turnHint: number;
  phase: number;
}

interface Slot {
  def: SlotDef;
  x: number;
  y: number;
  filled: number;
  flash: number;
  hover: number;
}

interface Orb {
  x: number;
  y: number;
  r: number;
  hue: number;
  speed: number;
  phase: number;
}

interface Live {
  current: ArcadeGameProps;
}

function createShapes(env: GameEnv, live: Live): CanvasGame {
  const props0 = live.current;
  const round = planShapes(props0.level, props0.age, Math.random, lastPicture);
  lastPicture = round.picture.id;
  const spec = round.spec;
  const pic = round.picture;
  const motion = env.reduced ? 0.4 : 1;
  const hintDelay = spec.level === 1 ? 3.5 : 6;

  let w = 0;
  let h = 0;
  let u = 40;
  let ts = 1;
  let ox = 0;
  let oy = 0;
  let build: Rect = { x: 0, y: 0, w: 0, h: 0 };
  let tray: Rect = { x: 0, y: 0, w: 0, h: 0 };
  let bg: HTMLCanvasElement | null = null;
  let orbs: Orb[] = [];
  let placedOnce = false;

  const slots: Slot[] = round.slots.map((def) => ({ def, x: 0, y: 0, filled: -1, flash: 0, hover: 0 }));
  const pieces: Piece[] = round.pieces.map((def) => ({
    def,
    rot: def.rot,
    mirror: def.mirror,
    angle: (def.rot * Math.PI) / 180,
    angleV: 0,
    flip: def.mirror ? -1 : 1,
    homeX: 0,
    homeY: 0,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    tx: 0,
    ty: 0,
    scale: 1,
    state: "tray",
    pointer: null,
    offX: 0,
    offY: 0,
    downX: 0,
    downY: 0,
    downAt: 0,
    moved: false,
    slot: -1,
    wiggle: 0,
    squash: 0,
    turnHint: 0,
    phase: rand(0, TAU),
  }));
  const parts = new Particles(env.reduced ? 140 : 320);

  let play = 0;
  let lastProgress = 0;
  let mistakes = 0;
  let struggled = false;
  let placedCount = 0;
  /**
   * Seconds since the picture came alive. It starts a beat below zero when the
   * last piece is dropped, so that piece lands before the picture moves.
   */
  let alive = -1;
  let done = false;
  let won = false;

  const geom = (p: Piece): ShapeGeom => ({ kind: p.def.kind, w: p.def.w, h: p.def.h, mirror: p.mirror, rot: p.rot });

  // --- layout -----------------------------------------------------------------------

  function layout() {
    const landscape = w >= h * 1.05;
    if (landscape) {
      build = { x: 110, y: 100, w: Math.max(120, w * 0.58 - 110), h: Math.max(120, h - 120) };
      tray = { x: w * 0.6, y: 110, w: Math.max(100, w - 16 - w * 0.6), h: Math.max(100, h - 220) };
    } else {
      build = { x: 16, y: 110, w: w - 32, h: Math.max(120, h * 0.5 - 110) };
      tray = { x: 16, y: h * 0.53, w: w - 32, h: Math.max(100, h - 110 - h * 0.53) };
    }
    u = Math.min(build.w / pic.W, build.h / pic.H) * 0.92;
    ox = build.x + (build.w - pic.W * u) / 2;
    oy = build.y + (build.h - pic.H * u) / 2;
    for (const s of slots) {
      s.x = ox + s.def.x * u;
      s.y = oy + s.def.y * u;
    }
    // Shelf: true size if it fits, otherwise shrink until it does.
    const pad = 0.5;
    let pts: Pt[] | null = null;
    ts = 1;
    for (let i = 0; i < 14 && !pts; i++) {
      const sizes = pieces.map((p) => {
        // Reserve the longest side both ways, so a turned piece never collides.
        const m = Math.max(p.def.w, p.def.h);
        const e = extent(geom(p));
        return { w: (Math.max(e.w, m * 0.7) + pad) * u * ts, h: (Math.max(e.h, m * 0.7) + pad) * u * ts };
      });
      pts = packTray(sizes, tray, u * 0.2 * ts);
      if (!pts) ts *= 0.9;
    }
    pieces.forEach((p, i) => {
      const at = pts ? pts[i] : { x: tray.x + ((i + 0.5) / pieces.length) * tray.w, y: tray.y + tray.h / 2 };
      p.homeX = at.x;
      p.homeY = at.y;
      if (p.state === "placed" || p.state === "snap") {
        const s = slots[p.slot];
        p.x = p.tx = s.x;
        p.y = p.ty = s.y;
      } else if (!placedOnce || p.state === "tray") {
        p.x = p.tx = p.homeX;
        p.y = p.ty = p.homeY;
        p.scale = ts;
      }
    });
    placedOnce = true;
  }

  // --- background ---------------------------------------------------------------------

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

  function paintBackground() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const c = bg ?? document.createElement("canvas");
    c.width = Math.max(1, Math.round(w * dpr));
    c.height = Math.max(1, Math.round(h * dpr));
    const g = c.getContext("2d");
    if (!g) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);

    const sky = g.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, "#22114f");
    sky.addColorStop(0.45, "#5a2a9a");
    sky.addColorStop(0.8, "#b64fa8");
    sky.addColorStop(1, "#ff9d7a");
    g.fillStyle = sky;
    g.fillRect(0, 0, w, h);
    // Little stars.
    g.fillStyle = "#fff";
    const n = Math.round((w * h) / 9000);
    for (let i = 0; i < n; i++) {
      g.globalAlpha = rand(0.2, 0.8);
      g.beginPath();
      g.arc(Math.random() * w, Math.random() * h * 0.55, rand(0.6, 1.8), 0, TAU);
      g.fill();
    }
    g.globalAlpha = 1;
    // Far hills in the dusk.
    for (const [base, amp, col, ph] of [[0.86, 0.06, "#7a3a9c", 1.1], [0.93, 0.05, "#5b2a85", 2.7]] as const) {
      g.beginPath();
      g.moveTo(0, h);
      for (let x = 0; x <= w + 20; x += 20) g.lineTo(x, h * base - h * amp * (0.5 + 0.5 * Math.sin(x * 0.006 + ph)));
      g.lineTo(w, h);
      g.closePath();
      g.fillStyle = col;
      g.fill();
    }
    // The build board: a soft glass panel behind the picture.
    const bx = build.x - 10;
    const by = build.y - 6;
    g.fillStyle = "rgba(255,255,255,0.07)";
    rr(g, bx, by, build.w + 20, build.h + 12, 28);
    g.fill();
    g.strokeStyle = "rgba(255,255,255,0.16)";
    g.lineWidth = 2;
    g.stroke();
    // The shelf the pieces wait on.
    const sg = g.createLinearGradient(0, tray.y, 0, tray.y + tray.h);
    sg.addColorStop(0, "rgba(255,255,255,0.12)");
    sg.addColorStop(1, "rgba(255,255,255,0.04)");
    g.fillStyle = sg;
    rr(g, tray.x - 6, tray.y - 6, tray.w + 12, tray.h + 12, 26);
    g.fill();
    g.strokeStyle = "rgba(255,220,255,0.22)";
    g.stroke();
    bg = c;
  }

  // --- drawing pieces ------------------------------------------------------------------

  /** The shape's path in local px, centred, unrotated, unmirrored. */
  function shapePath(ctx: CanvasRenderingContext2D, kind: ShapeGeom["kind"], pw: number, ph: number) {
    if (kind === "ellipse") {
      ctx.beginPath();
      ctx.ellipse(0, 0, pw / 2, ph / 2, 0, 0, TAU);
      return;
    }
    if (kind === "semi") {
      ctx.beginPath();
      ctx.ellipse(0, ph / 2, pw / 2, ph, 0, Math.PI, TAU);
      ctx.closePath();
      return;
    }
    const pts = outline(kind, pw, ph);
    const r = Math.min(pw, ph) * (kind === "star" ? 0.04 : 0.12);
    ctx.beginPath();
    const n = pts.length;
    const mid = (a: { x: number; y: number }, b: { x: number; y: number }) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    const start = mid(pts[n - 1], pts[0]);
    ctx.moveTo(start.x, start.y);
    for (let i = 0; i < n; i++) {
      const p = pts[i];
      const q = pts[(i + 1) % n];
      const m = mid(p, q);
      ctx.arcTo(p.x, p.y, m.x, m.y, r);
    }
    ctx.closePath();
  }

  function drawGloss(ctx: CanvasRenderingContext2D, kind: ShapeGeom["kind"], pw: number, ph: number, hue: number, alpha = 1) {
    ctx.globalAlpha = alpha;
    shapePath(ctx, kind, pw, ph);
    const g = ctx.createLinearGradient(-pw / 2, -ph / 2, pw / 2, ph / 2);
    g.addColorStop(0, hsl(hue, 100, 74));
    g.addColorStop(0.5, hsl(hue, 90, 58));
    g.addColorStop(1, hsl(hue, 85, 40));
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineJoin = "round";
    ctx.strokeStyle = hsl(hue, 80, 30, 0.9);
    ctx.lineWidth = Math.max(2.5, Math.min(pw, ph) * 0.06);
    ctx.stroke();
    // Sheen: a soft light from the top-left, clipped to the piece.
    ctx.save();
    ctx.clip();
    const s = ctx.createRadialGradient(-pw * 0.3, -ph * 0.35, 0, -pw * 0.3, -ph * 0.35, Math.max(pw, ph) * 0.7);
    s.addColorStop(0, "rgba(255,255,255,0.55)");
    s.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = s;
    ctx.fillRect(-pw / 2, -ph / 2, pw, ph);
    ctx.strokeStyle = "rgba(255,255,255,0.35)";
    ctx.lineWidth = Math.max(2, Math.min(pw, ph) * 0.05);
    ctx.translate(Math.min(pw, ph) * 0.04, Math.min(pw, ph) * 0.04);
    shapePath(ctx, kind, pw, ph);
    ctx.stroke();
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  /** Little faces and details that make a placed piece belong to its picture. */
  function decorate(ctx: CanvasRenderingContext2D, s: Slot, pw: number, ph: number, t: number, aliveK: number) {
    const role = s.def.role;
    const m = Math.min(pw, ph);
    switch (role) {
      case "wheel": {
        const spin = pic.alive === "drive" && alive >= 0 ? alive * 14 : 0;
        ctx.save();
        ctx.rotate(spin);
        ctx.fillStyle = "#e8e8f2";
        ctx.beginPath();
        ctx.arc(0, 0, m * 0.22, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = "rgba(255,255,255,0.7)";
        ctx.lineWidth = m * 0.06;
        for (let i = 0; i < 3; i++) {
          const a = (i / 3) * TAU;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * m * 0.22, Math.sin(a) * m * 0.22);
          ctx.lineTo(Math.cos(a) * m * 0.4, Math.sin(a) * m * 0.4);
          ctx.stroke();
        }
        ctx.restore();
        break;
      }
      case "head": {
        const blink = Math.sin(t * 1.3) > 0.97;
        for (const side of [-1, 1]) {
          const ex = side * pw * 0.2;
          const ey = -ph * 0.08;
          if (aliveK > 0) glow(ctx, ex, ey, m * 0.25, "rgba(150,255,255,0.9)", aliveK);
          ctx.fillStyle = "#fff";
          ctx.beginPath();
          ctx.arc(ex, ey, m * 0.13, 0, TAU);
          ctx.fill();
          ctx.fillStyle = "#24163d";
          ctx.beginPath();
          ctx.ellipse(ex, ey, m * 0.07, blink ? m * 0.01 : m * 0.08, 0, 0, TAU);
          ctx.fill();
        }
        ctx.strokeStyle = "#24163d";
        ctx.lineWidth = m * 0.06;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.arc(0, ph * 0.12, m * 0.16, 0.3, Math.PI - 0.3);
        ctx.stroke();
        break;
      }
      case "window":
      case "porthole": {
        if (s.def.kind === "ellipse") {
          const lit = pic.alive === "house" ? aliveK : 0;
          if (lit > 0) glow(ctx, 0, 0, m, "rgba(255,220,120,0.9)", lit);
          ctx.fillStyle = lit > 0 ? `hsl(48 100% ${lerp(40, 80, lit)}%)` : "rgba(20,30,70,0.35)";
          ctx.beginPath();
          ctx.arc(0, 0, m * 0.34, 0, TAU);
          ctx.fill();
          ctx.strokeStyle = "rgba(255,255,255,0.8)";
          ctx.lineWidth = m * 0.07;
          ctx.beginPath();
          ctx.arc(0, 0, m * 0.36, 0, TAU);
          if (role === "window") {
            ctx.moveTo(-m * 0.36, 0);
            ctx.lineTo(m * 0.36, 0);
            ctx.moveTo(0, -m * 0.36);
            ctx.lineTo(0, m * 0.36);
          }
          ctx.stroke();
        }
        break;
      }
      case "door": {
        if (s.def.kind === "rect") {
          ctx.fillStyle = "#ffd75a";
          ctx.beginPath();
          ctx.arc(pw * 0.25, ph * 0.05, m * 0.09, 0, TAU);
          ctx.fill();
        } else {
          ctx.strokeStyle = "rgba(60,30,10,0.45)";
          ctx.lineWidth = Math.max(2, m * 0.06);
          ctx.beginPath();
          ctx.moveTo(0, ph * 0.5);
          ctx.lineTo(0, -ph * 0.35);
          ctx.stroke();
        }
        break;
      }
      case "star":
      case "flag": {
        const k = 0.5 + 0.5 * Math.sin(t * 4);
        glow(ctx, 0, 0, m * (0.7 + 0.2 * k), "rgba(255,240,160,0.9)", 0.35 + aliveK * 0.6);
        break;
      }
      case "sun": {
        ctx.save();
        ctx.rotate(t * 0.4 * motion);
        ctx.strokeStyle = "rgba(255,230,120,0.7)";
        ctx.lineWidth = m * 0.07;
        ctx.lineCap = "round";
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * TAU;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * m * 0.6, Math.sin(a) * m * 0.6);
          ctx.lineTo(Math.cos(a) * m * 0.78, Math.sin(a) * m * 0.78);
          ctx.stroke();
        }
        ctx.restore();
        break;
      }
      case "flame": {
        const f = 0.75 + 0.25 * Math.sin(t * 30);
        ctx.fillStyle = `rgba(255,250,200,${0.55 + aliveK * 0.4})`;
        ctx.beginPath();
        ctx.ellipse(0, -ph * 0.08, pw * 0.18 * f, ph * 0.3 * f, 0, 0, TAU);
        ctx.fill();
        break;
      }
      default:
        break;
    }
  }

  /**
   * True while a shelf piece is turned wrong on an early turning level: it
   * rocks gently, which says "I move" without a word. Later levels stay still.
   */
  function rocks(p: Piece): boolean {
    return spec.canTurn && spec.level <= 6 && p.state === "tray" && p.def.slot !== null && !fits(geom(p), slots[p.def.slot].def, spec.strictMirror);
  }

  function drawPieceAt(ctx: CanvasRenderingContext2D, p: Piece, x: number, y: number, scale: number, t: number, alpha = 1) {
    const pw = p.def.w * u;
    const ph = p.def.h * u;
    ctx.save();
    ctx.translate(x, y);
    const sq = p.squash > 0 ? Math.sin(p.squash * Math.PI) * 0.12 : 0;
    const wig = p.wiggle > 0 ? Math.sin(p.wiggle * 30) * 0.12 * p.wiggle : 0;
    const rock = alpha === 1 && rocks(p) ? Math.sin(t * 2.4 + p.phase) * 0.12 * motion : 0;
    ctx.rotate(p.angle + wig + rock);
    ctx.scale(scale * (1 + sq) * p.flip, scale * (1 - sq));
    drawGloss(ctx, p.def.kind, pw, ph, p.def.hue, alpha);
    ctx.restore();
  }

  function drawTurnBadge(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, t: number) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(t * 3);
    ctx.strokeStyle = "rgba(255,255,255,0.95)";
    ctx.lineWidth = Math.max(3, r * 0.18);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(0, 0, r, 0.2, Math.PI * 1.5);
    ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,0.95)";
    ctx.beginPath();
    const ax = Math.cos(Math.PI * 1.5) * r;
    const ay = Math.sin(Math.PI * 1.5) * r;
    ctx.moveTo(ax + r * 0.45, ay);
    ctx.lineTo(ax - r * 0.1, ay - r * 0.4);
    ctx.lineTo(ax - r * 0.1, ay + r * 0.4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawHand(ctx: CanvasRenderingContext2D, x: number, y: number, press: number) {
    const k = Math.max(26, u * 0.8);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-0.35);
    ctx.fillStyle = "rgba(0,0,0,0.2)";
    ctx.beginPath();
    ctx.ellipse(k * 0.15, k * 1.25, k * 0.55, k * 0.2, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.strokeStyle = "rgba(60,40,90,0.5)";
    ctx.lineWidth = 3;
    rr(ctx, -k * 0.18, -k * (0.05 + press * 0.1), k * 0.36, k * 0.75, k * 0.18);
    ctx.fill();
    ctx.stroke();
    rr(ctx, -k * 0.42, k * 0.45, k * 0.95, k * 0.7, k * 0.3);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // --- logic ----------------------------------------------------------------------------

  const snapRadius = (s: Slot) => Math.max(spec.snap * Math.max(s.def.w, s.def.h) * u, 48);
  const hitRadius = (p: Piece) => Math.max((Math.max(p.def.w, p.def.h) * u * p.scale) / 2 * 0.85 + 14, 48);

  function candidateSlots(p: Piece) {
    return slots
      .map((s, i) => ({ s, i, d: Math.hypot(p.x - s.x, p.y - s.y) }))
      .filter((c) => c.s.filled < 0 && c.d <= snapRadius(c.s))
      .sort((a, b) => a.d - b.d);
  }

  function fitting(p: Piece) {
    const g = geom(p);
    return candidateSlots(p).find((c) => fits(g, c.s.def, spec.strictMirror)) ?? null;
  }

  function sendBack(p: Piece) {
    p.state = "back";
    p.tx = p.homeX;
    p.ty = p.homeY;
    p.pointer = null;
  }

  function release(p: Piece) {
    for (const s of slots) s.hover = 0;
    const hit = fitting(p);
    if (hit) {
      const s = hit.s;
      p.state = "snap";
      p.slot = hit.i;
      p.pointer = null;
      p.tx = s.x;
      p.ty = s.y;
      s.filled = pieces.indexOf(p);
      s.flash = 1;
      // Below level 8 a mirror image is forgiven: the piece flips to fit.
      if (p.mirror !== s.def.mirror) p.mirror = s.def.mirror;
      // Settle on the slot's own turn (a square may have come in at 90°).
      p.rot = s.def.rot;
      placedCount++;
      lastProgress = play;
      clack(placedCount);
      p.squash = 1;
      parts.burst(s.x, s.y, {
        count: env.reduced ? 10 : 24,
        speed: [120, 380],
        size: [3, 7],
        life: [0.5, 1],
        hues: [p.def.hue, p.def.hue + 30, 52],
        shapes: ["star", "dot", "confetti"],
        gravity: 260,
      });
      if (placedCount === slots.length) {
        done = true;
        alive = -0.35;
        window.setTimeout(aliveSound, 300);
      }
      return;
    }
    const near = candidateSlots(p);
    if (near.length === 0) {
      // Dropped on open space: it simply floats home. Not a mistake.
      sendBack(p);
      glide(500, 360, 0.15, "sine", 0.12);
      return;
    }
    // Over an outline it does not fit.
    mistakes++;
    p.wiggle = 0.7;
    boop();
    const turnable = spec.canTurn && near.some((c) => fitsTurned(geom(p), c.s.def, spec.strictMirror));
    if (turnable) p.turnHint = 4;
    sendBack(p);
    if (mistakes >= STRUGGLE_AFTER && !struggled) {
      struggled = true;
      live.current.onStruggle();
    }
  }

  function turnPiece(p: Piece) {
    p.rot = turn(p.rot);
    p.turnHint = 0;
    turnSound();
    p.squash = 0.6;
    parts.burst(p.x, p.y, { count: env.reduced ? 4 : 8, speed: [60, 160], size: [2, 4], life: [0.3, 0.6], shapes: ["star"], gravity: 0 });
  }

  function aliveSound() {
    switch (pic.alive) {
      case "launch":
        noise(1.4, 400, 0.4);
        glide(80, 600, 1.6, "sawtooth", 0.08, 0.5);
        break;
      case "drive":
        for (let i = 0; i < 6; i++) glide(110, 90, 0.08, "sawtooth", 0.12, i * 0.12);
        tone(440, { type: "square", duration: 0.18, gain: 0.08, delay: 0.8 });
        tone(554, { type: "square", duration: 0.25, gain: 0.08, delay: 1.0 });
        break;
      case "dance":
        [0, 2, 4, 2, 5, 4, 2, 0].forEach((n, i) => note(n + 2, { type: "square", duration: 0.2, gain: 0.08, delay: 0.1 + i * 0.18 }));
        break;
      case "sail":
        tone(196, { type: "triangle", duration: 0.9, gain: 0.25 });
        noise(0.8, 900, 0.18);
        break;
      case "castle":
        [0, 4, 7, 9].forEach((n, i) => note(n, { type: "triangle", duration: 0.8, gain: 0.2, reverb: 0.5, delay: i * 0.12 }));
        break;
      case "house":
        tone(659, { type: "sine", duration: 0.8, gain: 0.25, reverb: 0.5 });
        tone(523, { type: "sine", duration: 1.0, gain: 0.25, reverb: 0.5, delay: 0.35 });
        break;
    }
  }

  /** Group motion of the finished picture: translate, rotate and scale about its centre. */
  function aliveTransform(a: number): { dx: number; dy: number; rot: number; sx: number; sy: number } {
    const k = a;
    switch (pic.alive) {
      case "launch": {
        const shake = k < 0.9 ? Math.sin(k * 80) * u * 0.06 * motion : 0;
        const fly = k > 0.9 ? Math.pow(k - 0.9, 2) * h * 0.9 : 0;
        return { dx: shake, dy: -fly, rot: 0, sx: 1, sy: 1 };
      }
      case "drive": {
        const bob = Math.abs(Math.sin(k * 14)) * u * 0.06;
        const go = k > 0.8 ? Math.pow(k - 0.8, 2) * w * 0.8 : 0;
        return { dx: go, dy: -bob, rot: k > 0.8 ? -0.03 : 0, sx: 1, sy: 1 };
      }
      case "dance":
        return { dx: Math.sin(k * 6) * u * 0.25, dy: -Math.abs(Math.sin(k * 6)) * u * 0.3, rot: Math.sin(k * 6) * 0.12 * motion, sx: 1, sy: 1 };
      case "sail": {
        const go = k > 1 ? Math.pow(k - 1, 2) * w * 0.6 : 0;
        return { dx: go, dy: Math.sin(k * 3) * u * 0.12, rot: Math.sin(k * 3) * 0.06, sx: 1, sy: 1 };
      }
      case "castle":
      case "house": {
        const hop = k < 1.6 ? Math.abs(Math.sin(k * 6)) * u * 0.25 : 0;
        const squ = k < 1.6 ? Math.sin(k * 12) * 0.03 : 0;
        return { dx: 0, dy: -hop, rot: 0, sx: 1 + squ, sy: 1 - squ };
      }
    }
  }

  /** How long each ending plays before the round is won. */
  const ALIVE_FOR: Record<typeof pic.alive, number> = { launch: 3, drive: 2.8, dance: 3.2, sail: 3, castle: 3.2, house: 3 };

  // --- the loop -------------------------------------------------------------------------

  return {
    resize(nw, nh) {
      w = nw;
      h = nh;
      layout();
      paintBackground();
      const n = env.reduced ? 6 : 14;
      orbs = Array.from({ length: n }, () => ({
        x: rand(0, w),
        y: rand(0, h),
        r: rand(20, 70),
        hue: [300, 265, 200, 330][Math.floor(Math.random() * 4)],
        speed: rand(6, 18),
        phase: rand(0, TAU),
      }));
    },

    frame(ctx, dt, t) {
      const props = live.current;
      if (!props.paused) play += dt;
      if (props.paused) for (const p of pieces) if (p.state === "drag") sendBack(p);

      // --- update ---
      for (const o of orbs) {
        o.y -= o.speed * dt * motion;
        o.x += Math.sin(t * 0.3 + o.phase) * 6 * dt * motion;
        if (o.y < -o.r) {
          o.y = h + o.r;
          o.x = rand(0, w);
        }
      }
      for (const s of slots) s.flash = Math.max(0, s.flash - dt * 1.6);

      for (const p of pieces) {
        p.wiggle = Math.max(0, p.wiggle - dt);
        p.squash = Math.max(0, p.squash - dt * 3);
        p.turnHint = Math.max(0, p.turnHint - dt);
        // The visual turn springs toward the logical one, the short way round.
        const target = (p.rot * Math.PI) / 180;
        let diff = target - p.angle;
        diff = ((((diff + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
        [p.angle, p.angleV] = spring(p.angle, p.angleV, p.angle + diff, dt, 220, 18);
        const flipTo = p.mirror ? -1 : 1;
        p.flip += (flipTo - p.flip) * Math.min(1, dt * 10);
        switch (p.state) {
          case "tray": {
            p.x = p.homeX;
            p.y = p.homeY + Math.sin(t * 1.6 + p.phase) * 2.5 * motion;
            p.scale += (ts - p.scale) * Math.min(1, dt * 8);
            break;
          }
          case "drag": {
            [p.x, p.vx] = spring(p.x, p.vx, p.tx, dt, 280, 24);
            [p.y, p.vy] = spring(p.y, p.vy, p.ty, dt, 280, 24);
            p.scale += (1.06 - p.scale) * Math.min(1, dt * 10);
            const fit = fitting(p);
            for (const s of slots) s.hover += ((fit && fit.s === s ? 1 : 0) - s.hover) * Math.min(1, dt * 12);
            break;
          }
          case "back": {
            [p.x, p.vx] = spring(p.x, p.vx, p.homeX, dt, 120, 14);
            [p.y, p.vy] = spring(p.y, p.vy, p.homeY, dt, 120, 14);
            p.scale += (ts - p.scale) * Math.min(1, dt * 6);
            if (Math.hypot(p.x - p.homeX, p.y - p.homeY) < 2 && Math.hypot(p.vx, p.vy) < 20) p.state = "tray";
            break;
          }
          case "snap": {
            [p.x, p.vx] = spring(p.x, p.vx, p.tx, dt, 320, 22);
            [p.y, p.vy] = spring(p.y, p.vy, p.ty, dt, 320, 22);
            p.scale += (1 - p.scale) * Math.min(1, dt * 12);
            if (Math.hypot(p.x - p.tx, p.y - p.ty) < 0.8 && Math.abs(p.scale - 1) < 0.01) {
              p.x = p.tx;
              p.y = p.ty;
              p.scale = 1;
              p.state = "placed";
            }
            break;
          }
          case "placed":
            break;
        }
      }

      if (done && !props.paused) alive += dt;
      if (done && alive >= 0) {
        const k = alive;
        // Ending particles.
        const pcx = ox + (pic.W * u) / 2;
        const pcy = oy + (pic.H * u) / 2;
        const tr = aliveTransform(k);
        if (!env.reduced || Math.random() < 0.3) {
          if (pic.alive === "launch" && Math.random() < 0.8) {
            const flame = slots.find((s) => s.def.role === "flame") ?? slots[0];
            const fy = flame.def.role === "flame" ? flame.y + flame.def.h * u * 0.4 : oy + pic.H * u;
            parts.burst(pcx + tr.dx, fy + tr.dy, { count: 3, speed: [60, 200], size: [4, 10], life: [0.4, 0.8], hues: [30, 45, 15], shapes: ["dot"], gravity: 500 });
          } else if (pic.alive === "drive" && Math.random() < 0.25) {
            parts.burst(ox + tr.dx, oy + pic.H * u * 0.7, { count: 2, speed: [20, 60], size: [6, 12], life: [0.6, 1], hues: [260, 280], shapes: ["dot"], gravity: -40 });
          } else if (pic.alive === "castle" && Math.random() < 0.06) {
            parts.burst(rand(ox, ox + pic.W * u), oy - rand(10, 60), { count: 30, speed: [120, 320], size: [2.5, 5], life: [0.8, 1.4], shapes: ["star", "dot"], gravity: 120, drag: 0.3 });
          } else if (pic.alive === "house" && Math.random() < 0.12) {
            const ch = slots.find((s) => s.def.role === "chimney");
            const sx = ch ? ch.x : pcx;
            const sy = ch ? ch.y - ch.def.h * u * 0.5 : oy;
            parts.burst(sx, sy + tr.dy, { count: 1, speed: [10, 40], size: [8, 14], life: [1, 1.6], hues: [270, 290], shapes: ["dot"], gravity: -60 });
            if (Math.random() < 0.4) parts.burst(pcx, pcy, { count: 2, speed: [60, 140], size: [5, 8], life: [0.8, 1.2], hues: [340, 350], shapes: ["heart"], gravity: -80 });
          } else if (pic.alive === "dance" && Math.random() < 0.1) {
            parts.burst(pcx + rand(-u * 3, u * 3), pcy - u * 3, { count: 3, speed: [40, 120], size: [4, 7], life: [0.6, 1.1], shapes: ["star", "heart"], gravity: 60 });
          }
        }
        if (k >= ALIVE_FOR[pic.alive] && !won) {
          won = true;
          props.onWin(shapeStars(mistakes));
        }
      }
      parts.update(dt);

      // --- draw ---
      if (bg) ctx.drawImage(bg, 0, 0, w, h);
      for (const o of orbs) glow(ctx, o.x, o.y, o.r, hsl(o.hue, 90, 70, 0.22));

      // Waves under the boat when it sets sail.
      if (pic.alive === "sail" && alive >= 0) {
        const k = clamp(alive / 0.6, 0, 1);
        const wy = oy + pic.H * u * 0.86;
        ctx.fillStyle = `rgba(90,180,255,${0.7 * k})`;
        ctx.beginPath();
        ctx.moveTo(0, h);
        for (let x = 0; x <= w + 10; x += 10) ctx.lineTo(x, wy + Math.sin(x * 0.03 + alive * 4) * 8);
        ctx.lineTo(w, h);
        ctx.closePath();
        ctx.fill();
      }

      const aliveK = alive >= 0 ? clamp(alive / 0.5, 0, 1) : 0;
      const tr = alive >= 0 ? aliveTransform(alive) : null;
      const pcx = ox + (pic.W * u) / 2;
      const pcy = oy + (pic.H * u) / 2;

      // Hint target.
      const dragging = pieces.some((p) => p.state === "drag");
      const idle = play - lastProgress;
      let hintPiece: Piece | null = null;
      let hintSlot: Slot | null = null;
      if (!props.paused && !dragging && !done && idle > hintDelay) {
        for (const s of slots) {
          if (s.filled >= 0) continue;
          const p = pieces.find((q) => (q.state === "tray" || q.state === "back") && fitsTurned(geom(q), s.def, spec.strictMirror));
          if (p) {
            hintPiece = p;
            hintSlot = s;
            break;
          }
        }
      }

      // Picture: outlines and placed pieces, in z order, moving together when alive.
      ctx.save();
      if (tr) {
        ctx.translate(pcx + tr.dx, pcy + tr.dy);
        ctx.rotate(tr.rot);
        ctx.scale(tr.sx, tr.sy);
        ctx.translate(-pcx, -pcy);
      }
      const order = slots.map((_, i) => i).sort((a, b) => slots[a].def.z - slots[b].def.z);
      for (const i of order) {
        const s = slots[i];
        const pw = s.def.w * u;
        const ph = s.def.h * u;
        const placed = s.filled >= 0 && pieces[s.filled].state === "placed";
        ctx.save();
        // Robot arms swing from the shoulder; legs step.
        let ly = 0;
        let lr = 0;
        if (alive >= 0 && pic.alive === "dance") {
          const side = s.def.x < pic.W / 2 ? -1 : 1;
          if (s.def.role === "arm") lr = side * (0.4 + Math.sin(alive * 8 + side) * 0.5) * motion;
          if (s.def.role === "leg") ly = -Math.max(0, Math.sin(alive * 8 + (side > 0 ? Math.PI : 0))) * u * 0.25;
          if (s.def.role === "head") lr = Math.sin(alive * 6) * 0.15;
        }
        if (lr !== 0) {
          ctx.translate(s.x, s.y - ph / 2);
          ctx.rotate(lr);
          ctx.translate(-s.x, -(s.y - ph / 2));
        }
        ctx.translate(s.x, s.y + ly);
        ctx.rotate((s.def.rot * Math.PI) / 180);
        if (placed) {
          const p = pieces[s.filled];
          ctx.save();
          const sq = p.squash > 0 ? Math.sin(p.squash * Math.PI) * 0.12 : 0;
          ctx.scale(p.flip * (1 + sq), 1 - sq);
          if (s.flash > 0) glow(ctx, 0, 0, Math.max(pw, ph) * 0.8, hsl(p.def.hue, 100, 80, 0.9), s.flash);
          drawGloss(ctx, p.def.kind, pw, ph, p.def.hue);
          ctx.restore();
          ctx.save();
          if (s.def.mirror) ctx.scale(-1, 1);
          decorate(ctx, s, pw, ph, t, aliveK);
          ctx.restore();
        } else if (s.filled < 0) {
          const pulse = hintSlot === s ? 0.5 + 0.5 * Math.sin(t * 6) : 0;
          if (s.hover > 0.02 || pulse > 0) glow(ctx, 0, 0, Math.max(pw, ph) * 0.85, "rgba(255,255,230,0.9)", Math.max(s.hover, pulse * 0.7));
          ctx.save();
          if (s.def.mirror) ctx.scale(-1, 1);
          shapePath(ctx, s.def.kind, pw, ph);
          ctx.fillStyle = spec.tinted ? hsl(s.def.hue, 90, 65, 0.28) : "rgba(255,255,255,0.1)";
          ctx.fill();
          ctx.setLineDash([Math.max(6, u * 0.22), Math.max(6, u * 0.16)]);
          ctx.lineDashOffset = -t * 18;
          ctx.strokeStyle = spec.tinted ? hsl(s.def.hue, 100, 85, 0.95) : "rgba(255,255,255,0.85)";
          ctx.lineWidth = Math.max(3, u * 0.08) * (1 + s.hover * 0.6);
          ctx.lineJoin = "round";
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.restore();
        }
        ctx.restore();
      }
      ctx.restore();

      // Pieces off the board: shelf first, then the one in flight, then the held one.
      const loose = pieces.filter((p) => p.state !== "placed");
      loose.sort((a, b) => (a.state === "drag" ? 1 : 0) - (b.state === "drag" ? 1 : 0) || (a.state === "tray" ? 0 : 1) - (b.state === "tray" ? 0 : 1));
      for (const p of loose) {
        const lifted = p.state === "drag" ? 1 : p.state === "snap" ? 0.3 : 0;
        const pw = p.def.w * u * p.scale;
        const ph = p.def.h * u * p.scale;
        // Shadow: grows and softens when lifted.
        ctx.fillStyle = `rgba(20,0,40,${0.28 - lifted * 0.1})`;
        ctx.beginPath();
        ctx.ellipse(p.x + lifted * 10, p.y + Math.max(pw, ph) * 0.35 + 6 + lifted * 18, Math.max(pw, ph) * (0.42 + lifted * 0.1), Math.max(10, Math.min(pw, ph) * 0.14), 0, 0, TAU);
        ctx.fill();
        drawPieceAt(ctx, p, p.x, p.y - lifted * 8, p.scale, t);
        if (p.turnHint > 0 && spec.canTurn && p.state === "tray") {
          drawTurnBadge(ctx, p.x, p.y, Math.max(pw, ph) * 0.62, t);
        }
      }

      ctx.globalCompositeOperation = "lighter";
      parts.draw(ctx);
      ctx.globalCompositeOperation = "source-over";

      // The hint: a piece that needs turning first gets a tapping hand;
      // otherwise a ghost of it glides to its outline with a hand on it.
      if (hintPiece && hintSlot) {
        const p = hintPiece;
        const needsTurn = spec.canTurn && !fits(geom(p), hintSlot.def, spec.strictMirror);
        const cyc = (play % 2.4) / 2.4;
        if (needsTurn) {
          drawTurnBadge(ctx, p.x, p.y, Math.max(p.def.w, p.def.h) * u * p.scale * 0.62, t);
          drawHand(ctx, p.x + u * 0.3, p.y + u * 0.4, cyc % 0.5 < 0.2 ? 1 : 0);
        } else {
          const k = easeOutCubic(clamp((cyc - 0.15) / 0.6, 0, 1));
          const mx = (p.x + hintSlot.x) / 2;
          const my = Math.min(p.y, hintSlot.y) - u * 1.5;
          const gx = (1 - k) * (1 - k) * p.x + 2 * (1 - k) * k * mx + k * k * hintSlot.x;
          const gy = (1 - k) * (1 - k) * p.y + 2 * (1 - k) * k * my + k * k * hintSlot.y;
          drawPieceAt(ctx, p, gx, gy, lerp(p.scale, 1, k), t, 0.45);
          drawHand(ctx, gx + u * 0.2, gy + u * 0.3, cyc < 0.15 || cyc > 0.75 ? 1 : 0);
        }
      }
    },

    down(p: GamePointer) {
      if (live.current.paused || done) return;
      let best: Piece | null = null;
      let bestD = Infinity;
      for (const q of pieces) {
        if (q.state !== "tray" && q.state !== "back") continue;
        const d = Math.hypot(p.x - q.x, p.y - q.y);
        if (d < hitRadius(q) && d < bestD) {
          best = q;
          bestD = d;
        }
      }
      if (best) {
        const q = best;
        q.state = "drag";
        q.pointer = p.id;
        q.vx = 0;
        q.vy = 0;
        q.offX = (q.x - p.x) * 0.4;
        q.offY = (q.y - p.y) * 0.4 - 10;
        q.tx = p.x + q.offX;
        q.ty = p.y + q.offY;
        q.downX = p.x;
        q.downY = p.y;
        q.downAt = play;
        q.moved = false;
        q.squash = 0.8;
        pickSound();
        return;
      }
      // A placed piece answers a tap with a little note and a sparkle.
      for (const s of slots) {
        if (s.filled < 0) continue;
        if (Math.hypot(p.x - s.x, p.y - s.y) < Math.max(s.def.w, s.def.h) * u * 0.5) {
          const q = pieces[s.filled];
          q.squash = 0.7;
          note(slots.indexOf(s) + 3, { type: "triangle", duration: 0.5, gain: 0.2 });
          parts.burst(p.x, p.y, { count: env.reduced ? 4 : 8, speed: [50, 150], size: [2, 5], life: [0.4, 0.8], hues: [q.def.hue, 52], shapes: ["star", "dot"], gravity: 100 });
          return;
        }
      }
      note(Math.floor((p.x / Math.max(1, w)) * 8), { type: "sine", duration: 0.45, gain: 0.16 });
      parts.burst(p.x, p.y, { count: env.reduced ? 4 : 8, speed: [40, 140], size: [2, 4], life: [0.4, 0.7], hues: [300, 200, 52], shapes: ["star", "dot"], gravity: 60 });
    },

    move(p: GamePointer) {
      for (const q of pieces) {
        if (q.state !== "drag" || q.pointer !== p.id) continue;
        q.tx = p.x + q.offX;
        q.ty = p.y + q.offY;
        if (Math.hypot(p.x - q.downX, p.y - q.downY) > 14) q.moved = true;
      }
    },

    up(p: GamePointer) {
      for (const q of pieces) {
        if (q.state !== "drag" || q.pointer !== p.id) continue;
        if (!q.moved && play - q.downAt < 0.4) {
          // A tap, not a drag.
          q.state = "back";
          q.pointer = null;
          for (const s of slots) s.hover = 0;
          if (spec.canTurn) turnPiece(q);
          else {
            q.wiggle = 0.5;
            note(4, { type: "sine", duration: 0.3, gain: 0.16 });
          }
          continue;
        }
        release(q);
      }
    },
  };
}

export function ShapeBuilder(props: ArcadeGameProps) {
  const live = useRef<ArcadeGameProps>(props);
  useEffect(() => {
    live.current = props;
  });
  return (
    <div className="bns-game">
      <GameCanvas create={(env) => createShapes(env, live)} />
    </div>
  );
}

"use client";

// ---------------------------------------------------------------------------
// Puzzle Adventure — real jigsaws of six painted worlds, for 3 to 6.
//
// What makes it feel like a toy and not a worksheet:
//   - The child stands in every picture, with their own photo for a face, so
//     the puzzle they finish is a picture of them somewhere wonderful.
//   - The pictures are rich scenes (a reef, a dinosaur valley, a castle at
//     sunset, a space station, a farm, a pirate cove), painted once into an
//     offscreen canvas and cut with real tab-and-blank jigsaw edges. Each
//     piece is its own pre-rendered sprite with a bevel and a soft shadow, so
//     sixteen pieces cost sixteen drawImage calls a frame and nothing more.
//   - A lifted piece grows to its true size under the finger, follows with a
//     slight spring lag and casts a bigger shadow; near home it snaps with a
//     click, a rising note and a burst of stars. A wrong drop just floats back
//     with a soft boing — there is no wrong sound, no timer, no lives.
//   - The ghost of the picture sits in the frame at the youngest levels, with
//     faint cut lines, and fades away as the pieces multiply (see
//     lib/baby-no-scroll/games/puzzle.ts for the table). From level 9 some
//     pieces start turned round: a tap spins them a quarter turn.
//   - Finishing wakes the picture up — the fish swim off, the dinosaur roars,
//     fireworks burst over the castle — and the next world on the little map
//     at the bottom unlocks. Then onWin, once.
//   - Stuck for six seconds: a ghost finger slides a piece to its home, which
//     glows (or a spinning arrow circles a piece that needs turning).
//
// The arcade remounts this component for the next level, so nothing here
// ever resets itself.
// ---------------------------------------------------------------------------

import { useEffect, useRef, useState } from "react";
import type { ArcadeGameProps } from "../arcade/types";
import { GameCanvas, type CanvasGame, type GameEnv, type GamePointer } from "./GameCanvas";
import { Particles, TAU, clamp, easeOutBack, glow, hsl, lerp, spring, star } from "@/lib/baby-no-scroll/fx";
import { audio, cheer, noise, note, say, tone } from "@/lib/baby-no-scroll/audio";
import {
  TAB_REACH,
  cutPieces,
  frameRect,
  layoutTray,
  mapStrip,
  overlaps,
  puzzleSpec,
  reservedRects,
  seeded,
  snaps,
  startRotations,
  starsFor,
  struggleAt,
  worldIndexForLevel,
  worldMap,
  type PieceCut,
  type Rect,
  type WorldId,
} from "@/lib/baby-no-scroll/games/puzzle";
import { WORLD_HUE, drawWorldIcon, paintWorld, tracePiece } from "@/lib/baby-no-scroll/posters/puzzle";
import { drawCharacter } from "@/lib/baby-no-scroll/character";
import { getKid, getPhoto } from "@/lib/baby-no-scroll/kidStore";

interface Live {
  onWin: ArcadeGameProps["onWin"];
  onStruggle: ArcadeGameProps["onStruggle"];
  paused: boolean;
}

interface Piece {
  cut: PieceCut;
  homeX: number;
  homeY: number;
  restX: number;
  restY: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  scale: number;
  /** Quarter turns, 0..3. 0 is the right way up. */
  rot: number;
  /** Drawn angle, springing toward its quarter turn. */
  angle: number;
  angleTarget: number;
  placed: boolean;
  dragged: boolean;
  /** The finger holding it, while dragged. */
  hold: Drag | null;
  lift: number;
  flash: number;
  wiggle: number;
  /** Seconds left of the "turn me" arrow after a right-place-wrong-way drop. */
  turnHint: number;
  sprite: HTMLCanvasElement | null;
  shadow: HTMLCanvasElement | null;
  /** Its outline at home, for the hint glow. */
  homePath: Path2D | null;
}

interface Drag {
  piece: Piece;
  px: number;
  py: number;
  gx: number;
  gy: number;
  downAt: number;
  moved: number;
}

interface Ring {
  x: number;
  y: number;
  r: number;
  life: number;
}

/** The shadow is drawn this far off-canvas and thrown back by shadowOffset, so only the blur lands. */
const SHADOW_OFF = 4000;

// --- sounds ------------------------------------------------------------------------

function glide(f0: number, f1: number, dur: number, type: OscillatorType, gain: number, cutoff = 0, delay = 0): void {
  const a = audio();
  if (!a) return;
  const t = a.ctx.currentTime + delay;
  const o = a.ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = a.ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(gain, t + 0.03);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  if (cutoff > 0) {
    const f = a.ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = cutoff;
    o.connect(f).connect(g).connect(a.out);
  } else {
    o.connect(g).connect(a.out);
  }
  o.start(t);
  o.stop(t + dur + 0.05);
}

const sfx = {
  lift() {
    glide(380, 620, 0.12, "sine", 0.14);
  },
  snap(i: number) {
    noise(0.03, 4200, 0.45, "highpass");
    tone(1046, { type: "triangle", duration: 0.12, gain: 0.18 });
    note(i + 2, { type: "sine", duration: 0.7, gain: 0.22, reverb: 0.4, delay: 0.04 });
  },
  boing() {
    glide(320, 170, 0.28, "sine", 0.16);
  },
  turn() {
    noise(0.14, 2600, 0.18, "bandpass");
    tone(660, { type: "triangle", duration: 0.16, gain: 0.14 });
  },
  touch() {
    tone(520, { type: "sine", duration: 0.16, gain: 0.1 });
  },
  unlock() {
    [0, 2, 4, 7].forEach((s, i) => note(s + 4, { type: "triangle", duration: 0.8, gain: 0.16, reverb: 0.5, delay: i * 0.08 }));
  },
  world(world: WorldId) {
    switch (world) {
      case "reef":
        for (let i = 0; i < 6; i++) glide(500 + i * 90, 1200 + i * 120, 0.12, "sine", 0.12, 0, 0.3 + i * 0.13);
        break;
      case "dino":
        glide(110, 55, 1.1, "sawtooth", 0.3, 520, 0.25);
        glide(165, 80, 1.0, "square", 0.12, 400, 0.27);
        window.setTimeout(() => noise(0.8, 500, 0.35), 250);
        break;
      case "castle":
        for (let i = 0; i < 5; i++) {
          window.setTimeout(() => {
            noise(0.35, 6000, 0.3, "highpass");
            noise(0.25, 300, 0.35);
          }, 400 + i * 420);
        }
        break;
      case "space":
        glide(200, 1600, 1.2, "sine", 0.16, 0, 0.25);
        for (let i = 0; i < 4; i++) tone(1318, { type: "square", duration: 0.07, gain: 0.06, delay: 1.5 + i * 0.16 });
        break;
      case "farm":
        glide(190, 130, 0.9, "sawtooth", 0.2, 700, 0.3);
        for (let i = 0; i < 3; i++) glide(900, 600, 0.07, "square", 0.06, 2000, 1.4 + i * 0.12);
        break;
      case "pirate":
        tone(196, { type: "triangle", duration: 1, gain: 0.2, delay: 0.3 });
        tone(247, { type: "triangle", duration: 1, gain: 0.16, delay: 0.3 });
        tone(294, { type: "triangle", duration: 0.9, gain: 0.12, delay: 0.75 });
        window.setTimeout(() => noise(0.6, 1200, 0.25), 300);
        break;
    }
  },
};

// --- the game ----------------------------------------------------------------------

function createPuzzle(env: GameEnv, level: number, live: { current: Live }): CanvasGame {
  const spec = puzzleSpec(level);
  const worldIdx = worldIndexForLevel(level);
  const stops = worldMap(level);
  const world = stops[worldIdx].world;
  const hue = WORLD_HUE[world];
  const n = spec.cols * spec.rows;
  const rnd = seeded(Math.floor(Math.random() * 1e9));
  const cuts = cutPieces(spec.cols, spec.rows, rnd);
  const startRot = startRotations(n, spec.rotated, rnd);
  const trayOrder = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [trayOrder[i], trayOrder[j]] = [trayOrder[j], trayOrder[i]];
  }
  const traySeed = Math.floor(rnd() * 1e9);
  const dpr = typeof window === "undefined" ? 1 : Math.min(2, window.devicePixelRatio || 1);
  const reduced = env.reduced;

  let w = 0;
  let h = 0;
  let frame: Rect = { x: 0, y: 0, w: 1, h: 1 };
  let cw = 1;
  let ch = 1;
  let pad = 1;
  let restScale = 1;
  let strip: Rect = { x: 0, y: 0, w: 1, h: 1 };
  let cutLines: Path2D | null = null;
  let scene: HTMLCanvasElement | null = null;
  let bgGrad: CanvasGradient | string = "#123";
  let woodGrad: CanvasGradient | string = "#c80";

  const pieces: Piece[] = cuts.map((cut, i) => ({
    cut,
    homeX: 0,
    homeY: 0,
    restX: 0,
    restY: 0,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    scale: 1,
    rot: startRot[i],
    angle: (startRot[i] * Math.PI) / 2,
    angleTarget: (startRot[i] * Math.PI) / 2,
    placed: false,
    dragged: false,
    hold: null,
    lift: 0,
    flash: 0,
    wiggle: 0,
    turnHint: 0,
    sprite: null,
    shadow: null,
    homePath: null,
  }));
  /** Draw order for loose pieces: the last one is on top. */
  let order: Piece[] = pieces.slice();
  const drags = new Map<number, Drag>();
  const parts = new Particles(260);
  const rings: Ring[] = [];

  let clock = 0;
  let lastProgress = 0;
  let misses = 0;
  let struggled = false;
  let phase: "play" | "alive" | "done" = "play";
  let aliveT = 0;
  let said = false;
  let unlocked = false;
  let won = false;
  let lastBurst = 0;
  let placedCount = 0;

  // --- building the board -------------------------------------------------------

  function makeCanvas(cssW: number, cssH: number): HTMLCanvasElement {
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.ceil(cssW * dpr));
    c.height = Math.max(1, Math.ceil(cssH * dpr));
    return c;
  }

  function build() {
    frame = frameRect(w, h);
    strip = mapStrip(w, h);
    cw = frame.w / spec.cols;
    ch = frame.h / spec.rows;
    const m = Math.min(cw, ch);
    pad = Math.ceil(m * TAB_REACH + 12);

    // The picture, once.
    const picture = makeCanvas(frame.w, frame.h);
    scene = picture;
    const sg = picture.getContext("2d");
    if (sg) {
      sg.scale((dpr * frame.w) / 400, (dpr * frame.h) / 300);
      paintWorld(sg, world, 0, 0);
      // The child is IN the picture they are building (owner, Dec 2026): they
      // stand in the reef, the dino valley, the castle — so the last piece
      // that clicks in is usually their own face. paintWorld draws into a
      // 400x300 space, so this is placed in those units.
      const kid = getKid();
      drawCharacter(sg, {
        x: 312,
        y: 272,
        size: 132,
        t: 0,
        look: kid.look,
        photo: getPhoto(),
        expression: "laugh",
        dance: 0,
      });
    }

    cutLines = new Path2D();
    for (const c of cuts) tracePiece(cutLines, frame.x + c.col * cw, frame.y + c.row * ch, cw, ch, c);

    // Every piece's sprite and shadow, once per size.
    for (const p of pieces) {
      const c = p.cut;
      const sw = cw + pad * 2;
      const sh = ch + pad * 2;
      const path = new Path2D();
      tracePiece(path, c.col * cw, c.row * ch, cw, ch, c);

      const sprite = makeCanvas(sw, sh);
      const g = sprite.getContext("2d");
      if (g) {
        g.scale(dpr, dpr);
        g.translate(pad - c.col * cw, pad - c.row * ch);
        g.save();
        g.clip(path);
        g.drawImage(picture, 0, 0, frame.w, frame.h);
        // Bevel: a light edge top-left and a shade bottom-right, inside the cut.
        const bw = Math.max(2, m * 0.035);
        g.lineWidth = bw * 2;
        g.save();
        g.translate(bw, bw);
        g.strokeStyle = "rgba(0,0,0,0.28)";
        g.stroke(path);
        g.restore();
        g.save();
        g.translate(-bw * 0.5, -bw * 0.5);
        g.strokeStyle = "rgba(255,255,255,0.55)";
        g.stroke(path);
        g.restore();
        g.restore();
        g.lineWidth = 1.2;
        g.strokeStyle = "rgba(20,10,40,0.45)";
        g.stroke(path);
      }
      p.sprite = sprite;

      const shadow = makeCanvas(sw, sh);
      const s = shadow.getContext("2d");
      if (s) {
        s.scale(dpr, dpr);
        s.translate(pad - c.col * cw - SHADOW_OFF, pad - c.row * ch);
        s.shadowColor = "rgba(10,5,30,0.55)";
        s.shadowBlur = 7 * dpr;
        s.shadowOffsetX = SHADOW_OFF * dpr;
        s.fillStyle = "#000";
        s.fill(path);
      }
      p.shadow = shadow;

      p.homeX = frame.x + (c.col + 0.5) * cw;
      p.homeY = frame.y + (c.row + 0.5) * ch;
      p.homePath = new Path2D();
      tracePiece(p.homePath, frame.x + c.col * cw, frame.y + c.row * ch, cw, ch, c);
    }

    // Where the loose pieces rest.
    const reach = 2 * TAB_REACH * m;
    const square = spec.rotated > 0 ? Math.max(cw, ch) + reach : 0;
    const tray = layoutTray(w, h, frame, square || cw + reach, square || ch + reach, n, seeded(traySeed));
    restScale = tray.scale;
    trayOrder.forEach((pi, k) => {
      const p = pieces[pi];
      p.restX = tray.slots[k].x;
      p.restY = tray.slots[k].y;
    });
    for (const p of pieces) {
      if (p.dragged) continue;
      if (p.placed) {
        p.x = p.homeX;
        p.y = p.homeY;
        p.scale = 1;
      } else {
        p.x = p.restX;
        p.y = p.restY;
        p.scale = restScale;
      }
      p.vx = 0;
      p.vy = 0;
    }

    const bg = document.createElement("canvas").getContext("2d");
    if (bg) {
      const grad = bg.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, hsl(hue, 55, 16));
      grad.addColorStop(0.55, hsl(hue + 15, 50, 30));
      grad.addColorStop(1, hsl(hue + 30, 55, 22));
      bgGrad = grad;
      const wood = bg.createLinearGradient(0, frame.y - 20, 0, frame.y + frame.h + 20);
      wood.addColorStop(0, "#ffe7a0");
      wood.addColorStop(0.35, "#f2b54a");
      wood.addColorStop(1, "#a8621c");
      woodGrad = wood;
    }
  }

  // --- moments --------------------------------------------------------------------

  function place(p: Piece) {
    p.placed = true;
    p.dragged = false;
    p.flash = 1;
    p.turnHint = 0;
    placedCount++;
    lastProgress = clock;
    sfx.snap(placedCount);
    parts.burst(p.homeX, p.homeY, {
      count: reduced ? 10 : 22,
      speed: [120, 380],
      size: [3, 7],
      life: [0.5, 1.1],
      hues: [hue, 50, 45, hue + 40],
      shapes: ["star", "dot"],
      gravity: 260,
    });
    rings.push({ x: p.homeX, y: p.homeY, r: Math.min(cw, ch) * 0.3, life: 1 });
    order = order.filter((q) => q !== p);
    order.unshift(p);
    if (pieces.every((q) => q.placed)) {
      phase = "alive";
      aliveT = 0;
      cheer(2);
      sfx.world(world);
    }
  }

  function miss(p: Piece, nearHome: boolean) {
    misses++;
    sfx.boing();
    if (nearHome && p.rot !== 0) p.turnHint = 3;
    if (!struggled && misses >= struggleAt(n)) {
      struggled = true;
      live.current.onStruggle();
    }
  }

  function restBoxOk(x: number, y: number): boolean {
    const m = Math.min(cw, ch);
    const half = ((Math.max(cw, ch) + 2 * TAB_REACH * m) * restScale) / 2;
    const box: Rect = { x: x - half, y: y - half, w: half * 2, h: half * 2 };
    if (box.x < 4 || box.y < 4 || box.x + box.w > w - 4 || box.y + box.h > h - 4) return false;
    const fz: Rect = { x: frame.x - 10, y: frame.y - 10, w: frame.w + 20, h: frame.h + 20 };
    if (overlaps(box, fz)) return false;
    if (overlaps(box, strip)) return false;
    return !reservedRects(w, h).some((r) => overlaps(box, r));
  }

  function hitPiece(x: number, y: number): Piece | null {
    const m = Math.min(cw, ch);
    for (let i = order.length - 1; i >= 0; i--) {
      const p = order[i];
      if (p.placed || p.dragged) continue;
      const odd = p.rot % 2 === 1;
      const ex = ((odd ? ch : cw) / 2 + TAB_REACH * m * 0.6) * p.scale;
      const ey = ((odd ? cw : ch) / 2 + TAB_REACH * m * 0.6) * p.scale;
      const slopX = Math.max(16, 46 - ex);
      const slopY = Math.max(16, 46 - ey);
      if (Math.abs(x - p.x) < ex + slopX && Math.abs(y - p.y) < ey + slopY) return p;
    }
    return null;
  }

  function hintPiece(): Piece | null {
    const loose = pieces.filter((p) => !p.placed && !p.dragged);
    if (loose.length === 0) return null;
    return loose.find((p) => p.rot === 0) ?? loose[0];
  }

  function releaseAll() {
    for (const d of drags.values()) {
      d.piece.dragged = false;
      d.piece.hold = null;
    }
    drags.clear();
  }

  // --- drawing --------------------------------------------------------------------

  function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, rw: number, rh: number, r: number) {
    const rr = Math.min(r, rw / 2, rh / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + rw, y, x + rw, y + rh, rr);
    ctx.arcTo(x + rw, y + rh, x, y + rh, rr);
    ctx.arcTo(x, y + rh, x, y, rr);
    ctx.arcTo(x, y, x + rw, y, rr);
    ctx.closePath();
  }

  function drawRoom(ctx: CanvasRenderingContext2D, t: number) {
    const at = reduced ? 0 : t;
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);
    glow(ctx, frame.x + frame.w / 2, frame.y + frame.h / 2, Math.max(frame.w, frame.h) * 0.95, hsl(hue + 20, 90, 60, 0.35));
    // Two parallax hill layers, drifting.
    const layer = (base: number, amp: number, freq: number, speed: number, color: string) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let x = 0; x <= w + 20; x += 20) {
        ctx.lineTo(x, base + Math.sin(x * freq + at * speed) * amp + Math.sin(x * freq * 2.3 + 1) * amp * 0.4);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fill();
    };
    layer(h * 0.72, h * 0.04, 0.006, 0.15, hsl(hue + 10, 45, 24, 0.85));
    layer(h * 0.84, h * 0.03, 0.009, 0.25, hsl(hue + 25, 50, 16, 0.9));
    // Floating motes.
    for (let i = 0; i < 14; i++) {
      const x = ((i * 97) % w) + Math.sin(at * 0.5 + i) * 20;
      const y = h - (((i * 53 + at * (14 + (i % 4) * 6)) % (h + 40)) - 20);
      glow(ctx, x, y, 5 + (i % 3) * 3, hsl(hue + 40, 100, 80, 0.8), 0.35 + 0.25 * Math.sin(at * 2 + i));
    }
  }

  function drawBoard(ctx: CanvasRenderingContext2D) {
    const b = Math.max(12, Math.min(frame.w, frame.h) * 0.04);
    // Shadow under the frame.
    ctx.fillStyle = "rgba(0,0,0,0.3)";
    roundRect(ctx, frame.x - b + 4, frame.y - b + 10, frame.w + b * 2, frame.h + b * 2, b * 1.4);
    ctx.fill();
    ctx.fillStyle = woodGrad;
    roundRect(ctx, frame.x - b, frame.y - b, frame.w + b * 2, frame.h + b * 2, b * 1.4);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.45)";
    ctx.lineWidth = 2;
    ctx.stroke();
    // Studs in the frame corners.
    for (const [sx, sy] of [[frame.x - b / 2, frame.y - b / 2], [frame.x + frame.w + b / 2, frame.y - b / 2], [frame.x - b / 2, frame.y + frame.h + b / 2], [frame.x + frame.w + b / 2, frame.y + frame.h + b / 2]] as const) {
      ctx.fillStyle = "#fff3c4";
      star(ctx, sx, sy, b * 0.32, b * 0.14, 4);
      ctx.fill();
    }
    // The recess the picture is built in.
    ctx.fillStyle = hsl(hue, 45, 14);
    roundRect(ctx, frame.x, frame.y, frame.w, frame.h, 6);
    ctx.fill();
  }

  function drawGhost(ctx: CanvasRenderingContext2D) {
    if (spec.ghost > 0 && scene) {
      // The whole picture, faint, under the pieces (placed ones cover it).
      ctx.globalAlpha = spec.ghost;
      ctx.drawImage(scene, frame.x, frame.y, frame.w, frame.h);
      ctx.globalAlpha = 1;
    }
    if (spec.cutLines && cutLines) {
      ctx.strokeStyle = "rgba(255,255,255,0.4)";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 6]);
      ctx.stroke(cutLines);
      ctx.setLineDash([]);
    }
  }

  function drawPiece(ctx: CanvasRenderingContext2D, p: Piece, t: number) {
    if (!p.sprite || !p.shadow) return;
    const sw = cw + pad * 2;
    const sh = ch + pad * 2;
    const wig = p.wiggle > 0 ? Math.sin(p.wiggle * 30) * p.wiggle * 0.12 : 0;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle + wig);
    ctx.scale(p.scale, p.scale);
    if (!p.placed) {
      const off = 3 + p.lift * 12;
      ctx.globalAlpha = 0.55 + p.lift * 0.25;
      ctx.drawImage(p.shadow, -sw / 2 + off * 0.4, -sh / 2 + off, sw, sh);
      ctx.globalAlpha = 1;
    }
    ctx.drawImage(p.sprite, -sw / 2, -sh / 2, sw, sh);
    if (p.flash > 0) {
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = p.flash * 0.6;
      ctx.drawImage(p.sprite, -sw / 2, -sh / 2, sw, sh);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
    }
    ctx.restore();
    if (p.turnHint > 0 && !p.placed) drawTurnArrow(ctx, p.x, p.y, Math.max(cw, ch) * p.scale * 0.75, t, Math.min(1, p.turnHint));
  }

  function drawTurnArrow(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, t: number, a: number) {
    const spin = reduced ? 0 : t * 2.4;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(spin);
    ctx.strokeStyle = `rgba(255,255,255,${0.85 * a})`;
    ctx.lineWidth = 5;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(0, 0, r, 0.2, Math.PI * 1.45);
    ctx.stroke();
    const ex = Math.cos(Math.PI * 1.45) * r;
    const ey = Math.sin(Math.PI * 1.45) * r;
    ctx.fillStyle = `rgba(255,255,255,${0.9 * a})`;
    ctx.beginPath();
    ctx.moveTo(ex + 12, ey - 2);
    ctx.lineTo(ex - 6, ey - 12);
    ctx.lineTo(ex - 4, ey + 10);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawHint(ctx: CanvasRenderingContext2D, t: number) {
    if (phase !== "play" || drags.size > 0) return;
    const idle = clock - lastProgress;
    if (idle < 6) return;
    const p = hintPiece();
    if (!p) return;
    const k = clamp((idle - 6) * 2, 0, 1);
    if (p.rot !== 0) {
      drawTurnArrow(ctx, p.x, p.y, Math.max(cw, ch) * p.scale * 0.75, t, k);
      return;
    }
    // The home glows...
    const pulse = 0.5 + 0.5 * Math.sin(t * 5);
    if (p.homePath) {
      ctx.strokeStyle = `rgba(255,250,200,${(0.4 + 0.5 * pulse) * k})`;
      ctx.lineWidth = 5;
      ctx.stroke(p.homePath);
    }
    // ...and a ghost finger carries the piece there.
    const cycle = ((idle - 6) % 2.2) / 1.6;
    const u = clamp(cycle, 0, 1);
    const e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
    const fx = lerp(p.x, p.homeX, e);
    const fy = lerp(p.y, p.homeY, e) - Math.sin(e * Math.PI) * 30;
    for (let i = 1; i <= 4; i++) {
      const eb = Math.max(0, e - i * 0.06);
      glow(ctx, lerp(p.x, p.homeX, eb), lerp(p.y, p.homeY, eb) - Math.sin(eb * Math.PI) * 30, 10, "rgba(255,255,255,0.8)", (0.5 - i * 0.1) * k);
    }
    ctx.globalAlpha = 0.85 * k;
    ctx.fillStyle = "rgba(255,255,255,0.9)";
    ctx.beginPath();
    ctx.arc(fx, fy, 16, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = hsl(hue, 90, 60);
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(fx, fy, 22 + Math.sin(t * 8) * 2, 0, TAU);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  function drawMap(ctx: CanvasRenderingContext2D, t: number) {
    const r = Math.min(20, (strip.w / 6) * 0.34, strip.h * 0.36);
    const cy = strip.y + strip.h / 2;
    ctx.fillStyle = "rgba(0,0,0,0.28)";
    roundRect(ctx, strip.x, strip.y + 4, strip.w, strip.h - 8, (strip.h - 8) / 2);
    ctx.fill();
    const step = strip.w / 6;
    const xs = stops.map((_, i) => strip.x + step * (i + 0.5));
    // The path between the worlds.
    ctx.strokeStyle = "rgba(255,255,255,0.35)";
    ctx.lineWidth = 3;
    ctx.setLineDash([4, 6]);
    ctx.beginPath();
    ctx.moveTo(xs[0], cy);
    ctx.lineTo(xs[5], cy);
    ctx.stroke();
    ctx.setLineDash([]);
    const next = (worldIdx + 1) % 6;
    const unlockT = phase === "play" ? -1 : aliveT - 1.6;
    stops.forEach((s, i) => {
      let rr = r;
      let y = cy;
      let dim = s.locked;
      if (s.current) {
        rr = r * 1.3;
        y = cy - (reduced ? 0 : Math.abs(Math.sin(t * 3)) * 4);
        glow(ctx, xs[i], y, rr * 2.2, hsl(WORLD_HUE[s.world], 100, 70, 0.9), 0.6 + 0.3 * Math.sin(t * 4));
      }
      if (i === next && s.locked && unlockT >= 0) {
        dim = false;
        rr = r * (1 + 0.4 * Math.max(0, 1 - unlockT) * (unlockT < 1 ? easeOutBack(unlockT) : 1));
        glow(ctx, xs[i], y, rr * 2.4, "rgba(255,240,170,0.9)", Math.max(0, 1 - unlockT * 0.6));
      }
      drawWorldIcon(ctx, s.world, xs[i], y, rr, dim);
      const finished = s.done || (s.current && phase !== "play");
      if (finished) {
        ctx.fillStyle = "#ffd23c";
        star(ctx, xs[i] + rr * 0.7, y - rr * 0.7, rr * 0.45, rr * 0.2, 5);
        ctx.fill();
        ctx.strokeStyle = "rgba(120,60,0,0.6)";
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      if (dim) {
        // A tiny padlock.
        ctx.fillStyle = "rgba(255,255,255,0.75)";
        ctx.fillRect(xs[i] - rr * 0.28, y - rr * 0.05, rr * 0.56, rr * 0.45);
        ctx.strokeStyle = "rgba(255,255,255,0.75)";
        ctx.lineWidth = Math.max(1.5, rr * 0.1);
        ctx.beginPath();
        ctx.arc(xs[i], y - rr * 0.05, rr * 0.2, Math.PI, 0);
        ctx.stroke();
      }
    });
  }

  function drawAlive(ctx: CanvasRenderingContext2D) {
    const a = clamp(aliveT / 0.6, 0, 1);
    ctx.save();
    roundRect(ctx, frame.x, frame.y, frame.w, frame.h, 6);
    ctx.clip();
    ctx.globalAlpha = a;
    ctx.translate(frame.x, frame.y);
    ctx.scale(frame.w / 400, frame.h / 300);
    paintWorld(ctx, world, reduced ? aliveT * 0.5 : aliveT, Math.min(1, aliveT * 1.5));
    ctx.restore();
    ctx.globalAlpha = 1;
    // A gleam sweeping across the finished picture.
    const g = clamp(aliveT / 1.2, 0, 1);
    if (g < 1) {
      const gx = frame.x + frame.w * (g * 1.4 - 0.2);
      ctx.save();
      roundRect(ctx, frame.x, frame.y, frame.w, frame.h, 6);
      ctx.clip();
      const grad = ctx.createLinearGradient(gx - 60, 0, gx + 60, 0);
      grad.addColorStop(0, "rgba(255,255,255,0)");
      grad.addColorStop(0.5, "rgba(255,255,255,0.45)");
      grad.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = grad;
      ctx.fillRect(frame.x, frame.y, frame.w, frame.h);
      ctx.restore();
    }
  }

  // --- the canvas game -------------------------------------------------------------

  return {
    resize(nw, nh) {
      w = nw;
      h = nh;
      build();
    },

    frame(ctx, dt, t) {
      const paused = live.current.paused;
      if (paused && drags.size > 0) releaseAll();
      if (!paused) clock += dt;

      // --- update ---
      for (const p of pieces) {
        let tx = p.restX;
        let ty = p.restY;
        let ts = restScale;
        if (p.dragged && p.hold) {
          tx = p.hold.px + p.hold.gx * p.scale;
          ty = p.hold.py + p.hold.gy * p.scale - 6;
          ts = 1.05;
        } else if (p.placed) {
          tx = p.homeX;
          ty = p.homeY;
          ts = 1;
        }
        const k = p.dragged ? 420 : 170;
        const damp = p.dragged ? 34 : 17;
        [p.x, p.vx] = spring(p.x, p.vx, tx, dt, k, damp);
        [p.y, p.vy] = spring(p.y, p.vy, ty, dt, k, damp);
        if (p.placed && Math.abs(p.x - tx) < 0.5 && Math.abs(p.y - ty) < 0.5 && Math.abs(p.vx) + Math.abs(p.vy) < 5) {
          p.x = tx;
          p.y = ty;
          p.vx = 0;
          p.vy = 0;
        }
        p.scale += (ts - p.scale) * (1 - Math.exp(-dt * 14));
        p.angle += (p.angleTarget - p.angle) * (1 - Math.exp(-dt * 16));
        p.lift += ((p.dragged ? 1 : 0) - p.lift) * (1 - Math.exp(-dt * 12));
        p.flash = Math.max(0, p.flash - dt * 2.2);
        p.wiggle = Math.max(0, p.wiggle - dt * 2.5);
        if (!paused) p.turnHint = Math.max(0, p.turnHint - dt);
      }
      parts.update(dt);
      for (const r of rings) {
        r.r += dt * 260;
        r.life -= dt * 2.4;
      }
      for (let i = rings.length - 1; i >= 0; i--) if (rings[i].life <= 0) rings.splice(i, 1);

      if (phase !== "play" && !paused) {
        aliveT += dt;
        if (!said && aliveT > 0.5) {
          said = true;
          say("You did it!");
        }
        if (!unlocked && aliveT > 1.6) {
          unlocked = true;
          if (stops[(worldIdx + 1) % 6].locked) sfx.unlock();
        }
        if (aliveT < 2.4 && aliveT - lastBurst > 0.3) {
          lastBurst = aliveT;
          const side = Math.floor(aliveT / 0.3) % 4;
          const bx = side % 2 === 0 ? frame.x + frame.w * Math.random() : side === 1 ? frame.x + frame.w : frame.x;
          const by = side % 2 === 1 ? frame.y + frame.h * Math.random() : side === 0 ? frame.y : frame.y + frame.h;
          parts.burst(bx, by, { count: reduced ? 8 : 18, speed: [100, 340], size: [3, 7], life: [0.6, 1.2], shapes: ["star", "confetti", "dot"], gravity: 300 });
        }
        if (!won && aliveT > 3.4) {
          won = true;
          phase = "done";
          live.current.onWin(starsFor(misses, n));
        }
      }

      // --- draw ---
      drawRoom(ctx, t);
      drawBoard(ctx);
      drawGhost(ctx);
      for (const p of order) if (p.placed) drawPiece(ctx, p, t);
      if (phase !== "play") drawAlive(ctx);
      for (const r of rings) {
        ctx.strokeStyle = `rgba(255,250,210,${r.life * 0.8})`;
        ctx.lineWidth = 5 * r.life;
        ctx.beginPath();
        ctx.arc(r.x, r.y, r.r, 0, TAU);
        ctx.stroke();
      }
      for (const p of order) if (!p.placed && !p.dragged) drawPiece(ctx, p, t);
      for (const p of order) if (!p.placed && p.dragged) drawPiece(ctx, p, t);
      drawHint(ctx, t);
      ctx.globalCompositeOperation = "lighter";
      parts.draw(ctx);
      ctx.globalCompositeOperation = "source-over";
      drawMap(ctx, t);
    },

    down(ptr: GamePointer) {
      if (live.current.paused || phase !== "play") return;
      const p = hitPiece(ptr.x, ptr.y);
      if (!p) {
        sfx.touch();
        parts.burst(ptr.x, ptr.y, { count: 6, speed: [40, 120], size: [2, 4], life: [0.3, 0.6], hues: [hue, 50], shapes: ["star"], gravity: 0 });
        return;
      }
      p.dragged = true;
      p.turnHint = 0;
      const hold: Drag = {
        piece: p,
        px: ptr.x,
        py: ptr.y,
        gx: (p.x - ptr.x) / p.scale,
        gy: (p.y - ptr.y) / p.scale,
        downAt: clock,
        moved: 0,
      };
      p.hold = hold;
      drags.set(ptr.id, hold);
      order = order.filter((q) => q !== p);
      order.push(p);
      sfx.lift();
    },

    move(ptr: GamePointer) {
      const d = drags.get(ptr.id);
      if (!d) return;
      d.moved += Math.hypot(ptr.x - d.px, ptr.y - d.py);
      d.px = ptr.x;
      d.py = ptr.y;
    },

    up(ptr: GamePointer) {
      const d = drags.get(ptr.id);
      if (!d) return;
      drags.delete(ptr.id);
      const p = d.piece;
      p.dragged = false;
      p.hold = null;
      if (live.current.paused || phase !== "play") return;

      // A tap: turn a turned piece, or give a little wiggle.
      if (d.moved < 14 && clock - d.downAt < 0.4) {
        if (spec.rotated > 0) {
          p.rot = (p.rot + 1) % 4;
          p.angleTarget += Math.PI / 2;
          sfx.turn();
          if (p.rot === 0) {
            lastProgress = clock;
            parts.burst(p.x, p.y, { count: 8, speed: [60, 160], size: [2, 5], life: [0.4, 0.7], hues: [hue, 50], shapes: ["star"], gravity: 0 });
          }
        } else {
          p.wiggle = 1;
          sfx.touch();
        }
        return;
      }

      // A drop: aim with where the finger put it, not where the lag has it.
      const ax = ptr.x + d.gx * p.scale;
      const ay = ptr.y + d.gy * p.scale - 6;
      const radius = spec.snap * Math.max(cw, ch);
      if (snaps({ x: ax, y: ay, rot: p.rot }, { x: p.homeX, y: p.homeY }, radius)) {
        place(p);
        return;
      }
      const m = Math.min(cw, ch) * 0.3;
      const inFrame = ax > frame.x - m && ax < frame.x + frame.w + m && ay > frame.y - m && ay < frame.y + frame.h + m;
      if (inFrame) {
        const near = Math.hypot(ax - p.homeX, ay - p.homeY) <= radius;
        miss(p, near);
        return;
      }
      // Put down somewhere else in the room: it stays there, if that is a fair place.
      if (restBoxOk(ax, ay)) {
        p.restX = ax;
        p.restY = ay;
      } else {
        sfx.boing();
      }
    },
  };
}

export function PuzzleAdventure({ level, onWin, onStruggle, paused }: ArcadeGameProps) {
  // The canvas game is made once per mount; the arcade's callbacks and the
  // pause flag reach it through this box, so a parent re-render never
  // rebuilds the puzzle.
  const live = useRef<Live>({ onWin, onStruggle, paused });
  useEffect(() => {
    live.current = { onWin, onStruggle, paused };
  }, [onWin, onStruggle, paused]);
  const [create] = useState(() => (env: GameEnv) => createPuzzle(env, level, live));
  return (
    <div className="bns-game">
      <GameCanvas create={create} />
    </div>
  );
}

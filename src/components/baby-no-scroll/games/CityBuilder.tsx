"use client";

// ---------------------------------------------------------------------------
// Build a City — a sandbox for 3-to-6-year-olds.
//
// A grassy island floats in a bright sea, drawn in 2.5D (isometric) so a
// house looks like a toy house you could pick up, not a square on graph paper.
// A big tray along the bottom holds chunky pieces; the child drags one onto
// the island and it drops in with a bounce and a puff of dust.
//
// Design decisions, in plain words:
//
//   - ONE road piece. Roads join themselves (autotile, in city.ts): lay tiles
//     in a line and it is a street, turn and it is a corner, cross two and it
//     is a crossing. Choosing the right road shape is a puzzle a four-year-old
//     did not ask for.
//   - The town is alive without being asked: little cars drive the roads by
//     themselves (they follow the road graph and only turn back at dead
//     ends), people wave outside their houses, a duck paddles the pond, and a
//     slow day/night cycle lights every window at dusk.
//   - Every piece does its thing when tapped: the fire station rings its bell
//     and the truck drives out onto the road, the windmill whirls, the rocket
//     launches and comes back down, the shop goes ka-ching, the tree shakes.
//   - Nothing is ever wrong. A sloppy drop snaps to the nearest free tile
//     within 1.6 tiles; a drop with no room floats the piece back to the tray
//     with a soft boing. Dragging a placed piece off the island (or back into
//     the tray) takes it away with a splash — that is the only "delete".
//     Tapping a tray piece, for a child who cannot drag yet, flies it to a
//     good spot by itself.
//   - Colours are shaded by the time of day as they are drawn (no darkening
//     overlay), so lit windows at night are genuinely bright and nothing in
//     front of a house is ever lit by its windows.
//   - Milestones (a road, a road loop, 5 / 10 / 15 buildings, a car passing
//     the school, the first rocket launch, a granted wish) queue up and cheer
//     with onWin(1, { keepPlaying: true }) at most every 20 seconds.
//   - Levels: a bigger island and more kinds of piece (6 at level 1, all 10 by
//     level 5); from level 4 townspeople think a wish in a bubble ("a park,
//     please"), and building one anywhere grants it.
//   - The town is saved to localStorage after every change and comes back.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useRef } from "react";
import { GameCanvas, type CanvasGame, type GameEnv, type GamePointer } from "./GameCanvas";
import type { ArcadeGameProps } from "../arcade/types";
import { Particles, TAU, clamp, easeOutBack, glow, lerp, rand } from "@/lib/baby-no-scroll/fx";
import { audio, noise, note, say, tone } from "@/lib/baby-no-scroll/audio";
import {
  BUILDING_KINDS,
  STORAGE_KEY,
  besideKind,
  cellKey,
  cityLevel,
  dropTarget,
  inBounds,
  isoLayout,
  newQueue,
  nextRoadStep,
  noteMilestones,
  parseCity,
  parseKey,
  pickWish,
  pumpMilestones,
  roadBeside,
  roadMask,
  serializeCity,
  structuralMilestones,
  suggestCell,
  toGrid,
  type Cells,
  type IsoLayout,
  type MilestoneQueue,
  type PieceKind,
  type Tile,
} from "@/lib/baby-no-scroll/games/city";

// --- local units ------------------------------------------------------------------
// Every piece is painted in "tile units": a tile is 100 wide and 50 tall on
// screen, its centre at the origin, z up in the same units. The caller scales
// by tw/100, so the same painter draws the island, the tray and the bubbles.

const HW = 50;
const HH = 25;

function mv(ctx: CanvasRenderingContext2D, dx: number, dy: number, z: number) {
  ctx.moveTo((dx - dy) * HW, (dx + dy) * HH - z);
}
function ln(ctx: CanvasRenderingContext2D, dx: number, dy: number, z: number) {
  ctx.lineTo((dx - dy) * HW, (dx + dy) * HH - z);
}
/** A rectangle lying flat at height z. */
function flat(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, z: number) {
  ctx.beginPath();
  mv(ctx, x0, y0, z);
  ln(ctx, x1, y0, z);
  ln(ctx, x1, y1, z);
  ln(ctx, x0, y1, z);
  ctx.closePath();
}
/** A rectangle on the wall plane y = const (the wall facing down-left). */
function faceY(ctx: CanvasRenderingContext2D, y: number, x0: number, x1: number, z0: number, z1: number) {
  ctx.beginPath();
  mv(ctx, x0, y, z0);
  ln(ctx, x1, y, z0);
  ln(ctx, x1, y, z1);
  ln(ctx, x0, y, z1);
  ctx.closePath();
}
/** A rectangle on the wall plane x = const (the wall facing down-right). */
function faceX(ctx: CanvasRenderingContext2D, x: number, y0: number, y1: number, z0: number, z1: number) {
  ctx.beginPath();
  mv(ctx, x, y0, z0);
  ln(ctx, x, y1, z0);
  ln(ctx, x, y1, z1);
  ln(ctx, x, y0, z1);
  ctx.closePath();
}

/** A rounded rectangle added to the current path (ctx.roundRect is too new for older tablets). */
function rrect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const k = Math.min(r, w / 2, h / 2);
  ctx.moveTo(x + k, y);
  ctx.arcTo(x + w, y, x + w, y + h, k);
  ctx.arcTo(x + w, y + h, x, y + h, k);
  ctx.arcTo(x, y + h, x, y, k);
  ctx.arcTo(x, y, x + w, y, k);
  ctx.closePath();
}

interface Shades {
  top: string;
  left: string;
  right: string;
}

/** An axis-aligned box: the two walls the viewer sees, then the lid. */
function box(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  hx: number,
  hy: number,
  z0: number,
  h: number,
  c: Shades,
) {
  const x0 = cx - hx;
  const x1 = cx + hx;
  const y0 = cy - hy;
  const y1 = cy + hy;
  faceY(ctx, y1, x0, x1, z0, z0 + h);
  ctx.fillStyle = c.left;
  ctx.fill();
  faceX(ctx, x1, y0, y1, z0, z0 + h);
  ctx.fillStyle = c.right;
  ctx.fill();
  flat(ctx, x0, y0, x1, y1, z0 + h);
  ctx.fillStyle = c.top;
  ctx.fill();
}

function shadow(ctx: CanvasRenderingContext2D, rx: number, ry: number, a = 0.22) {
  ctx.fillStyle = `rgba(20,40,20,${a})`;
  ctx.beginPath();
  ctx.ellipse(6, 4, rx, ry, 0, 0, TAU);
  ctx.fill();
}

// --- the game ----------------------------------------------------------------------

interface Anim {
  born: number;
  landed: boolean;
  tap: number;
  seed: number;
  spin: number;
  spinV: number;
  /** Rocket launch time, or -1. */
  launch: number;
  /** Bits: 1 = lift-off smoke, 2 = landing smoke. */
  flags: number;
  /** Fire station: door 0 shut .. 1 open; truck out until this time. */
  door: number;
  truckUntil: number;
  /** Fire truck with no road: drives out and back on its own forecourt. */
  apron: number;
}

interface Car {
  at: Tile;
  to: Tile;
  from: Tile | null;
  u: number;
  speed: number;
  hue: number;
  truck: boolean;
  ttl: number;
  home: string | null;
  ox: number;
  oy: number;
  born: number;
  bump: number;
}

interface Drag {
  id: number;
  kind: PieceKind;
  from: string | null;
  fx: number;
  fy: number;
  x: number;
  y: number;
  /** Auto-flight to a target (a tapped tray piece). */
  auto: { tx: number; ty: number; cell: Tile; u: number; sx: number; sy: number } | null;
  wob: number;
}

interface Flyer {
  kind: PieceKind;
  x: number;
  y: number;
  sx: number;
  sy: number;
  tx: number;
  ty: number;
  u: number;
}

interface Puff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  life: number;
  max: number;
  light: number;
}

interface Ring {
  x: number;
  y: number;
  r: number;
  life: number;
}

interface PaintState {
  t: number;
  seed: number;
  tapAge: number;
  spin: number;
  rocketZ: number;
  flame: number;
  shake: number;
  door: number;
  apron: number;
  icon: boolean;
  wave: number;
}

const HOUSE_HUES = [12, 200, 160, 45, 330, 270, 25, 185];
const CAR_HUES = [0, 210, 48, 130, 280, 20, 190];
const SKIN = [28, 22, 32, 18, 35];

function createCity(env: GameEnv, get: () => ArcadeGameProps): CanvasGame {
  const first = get();
  const lvl = cityLevel(first.level);
  const size = lvl.size;
  const kinds = lvl.kinds;

  // --- state --------------------------------------------------------------------
  let cells: Cells = new Map();
  let done: string[] = [];
  try {
    const loaded = parseCity(window.localStorage.getItem(STORAGE_KEY));
    cells = loaded.cells;
    done = loaded.done;
  } catch {
    // Private mode: a town for today only.
  }
  /** Only the tiles on today's island. */
  let vis: Cells = new Map();
  const anim = new Map<string, Anim>();
  let q: MilestoneQueue = newQueue(done);
  const cars: Car[] = [];
  const flyers: Flyer[] = [];
  const puffs: Puff[] = [];
  const rings: Ring[] = [];
  const fx = new Particles(220);
  let drag: Drag | null = null;
  let trayPress: { id: number; x0: number; y0: number; scroll0: number; item: number; mode: "pending" | "scroll" } | null =
    null;
  let press: { id: number; key: string; x0: number; y0: number } | null = null;

  let w = 0;
  let h = 0;
  let L: IsoLayout = isoLayout(800, 600, size, 480);
  let trayTop = 0;
  let trayBottom = 0;
  let trayX0 = 0;
  let trayX1 = 0;
  let item = 96;
  const gap = 14;
  let scroll = 0;
  let scrollV = 0;
  let horizon = 100;

  let clock = 0;
  /** Game time: only runs while not paused (timers hold under the celebration). */
  let gt = 0;
  let night = 0;
  let lastAction = 0;
  let lastPlace = -99;
  let misses = 0;
  let struggled = false;
  let spawnCool = 0;
  let wish: { key: string; kind: PieceKind; born: number } | null = null;
  let nextWish = lvl.wishEvery * 0.6;
  let wishCount = 0;
  const trayPulse: number[] = kinds.map(() => 0);
  const motion = env.reduced ? 0.4 : 1;

  function newAnim(born: number, settled: boolean): Anim {
    return {
      born,
      landed: settled,
      tap: -99,
      seed: Math.floor(Math.random() * 1000),
      spin: Math.random() * TAU,
      spinV: 0,
      launch: -1,
      flags: 0,
      door: 0,
      truckUntil: -1,
      apron: -1,
    };
  }

  function refresh() {
    vis = new Map();
    for (const [k, kind] of cells) {
      const { x, y } = parseKey(k);
      if (inBounds(size, x, y)) vis.set(k, kind);
    }
  }
  refresh();
  for (const k of vis.keys()) anim.set(k, newAnim(-99, true));
  // A loaded town has already earned what it shows: no cheers for old news.
  q = noteMilestones(q, structuralMilestones(vis), true);

  function save() {
    try {
      window.localStorage.setItem(STORAGE_KEY, serializeCity(cells, q.done));
    } catch {}
  }

  // --- colour by time of day ---------------------------------------------------------
  // Night darkens and cools every colour as it is drawn.
  function col(hh: number, s: number, l: number, a = 1): string {
    const n = night;
    const hue = lerp(hh, hh + ((230 - hh + 540) % 360) - 180, n * 0.25);
    return `hsl(${hue.toFixed(1)} ${(s * (1 - 0.3 * n)).toFixed(1)}% ${(l * (1 - 0.58 * n)).toFixed(1)}% / ${a})`;
  }
  function shades(hh: number, s: number, l: number): Shades {
    return { top: col(hh, s, l + 10), left: col(hh, s, l), right: col(hh, s, l - 13) };
  }
  /** A window: blue glass by day, warm and bright by night. */
  function windowFill(ctx: CanvasRenderingContext2D) {
    const n = night;
    if (n > 0.3) ctx.fillStyle = `hsl(44 100% ${(40 + 32 * n).toFixed(1)}%)`;
    else ctx.fillStyle = col(212, 55, 38);
    ctx.fill();
    ctx.strokeStyle = col(0, 0, 96, 0.85);
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }

  // --- layout -----------------------------------------------------------------------
  function relayout() {
    const trayH = clamp(h * 0.15, 100, 128);
    const narrow = w - 236 < 420;
    trayBottom = narrow ? h - 114 : h - 8;
    trayTop = trayBottom - trayH;
    trayX0 = narrow ? 10 : 118;
    trayX1 = narrow ? w - 10 : w - 118;
    item = Math.min(trayH - 18, 104);
    L = isoLayout(w, h, size, trayTop);
    horizon = Math.max(70, L.oy - L.th * 1.2);
    scroll = clamp(scroll, 0, maxScroll());
  }
  const contentW = () => kinds.length * item + (kinds.length - 1) * gap;
  const maxScroll = () => Math.max(0, contentW() + 28 - (trayX1 - trayX0));
  function itemX(i: number): number {
    const cw = contentW();
    const span = trayX1 - trayX0;
    const start = cw + 28 <= span ? trayX0 + (span - cw) / 2 : trayX0 + 14 - scroll;
    return start + i * (item + gap) + item / 2;
  }
  const itemY = () => (trayTop + trayBottom) / 2;
  const inTray = (x: number, y: number) => y >= trayTop && y <= trayBottom && x >= trayX0 && x <= trayX1;
  function itemAt(x: number): number {
    for (let i = 0; i < kinds.length; i++) if (Math.abs(x - itemX(i)) <= (item + gap) / 2) return i;
    return -1;
  }

  const sx = (gx: number, gy: number) => L.ox + (gx - gy) * (L.tw / 2);
  const sy = (gx: number, gy: number) => L.oy + (gx + gy) * (L.th / 2);
  const scaleK = () => L.tw / 100;

  // --- sound -------------------------------------------------------------------------
  function sweep(f0: number, f1: number, dur: number, gain: number, type: OscillatorType = "sine", delay = 0) {
    const a = audio();
    if (!a) return;
    const t = a.ctx.currentTime + delay;
    const o = a.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = a.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(a.out);
    o.start(t);
    o.stop(t + dur + 0.03);
  }
  const KIND_NOTE: Record<PieceKind, number> = {
    road: 0,
    house: 2,
    tree: 4,
    park: 5,
    shop: 3,
    pond: 7,
    school: 6,
    fire: 1,
    windmill: 8,
    rocket: 9,
  };
  function thud(kind: PieceKind) {
    tone(105, { type: "sine", duration: 0.2, gain: 0.45, reverb: 0.1 });
    noise(0.09, 700, 0.3);
    note(KIND_NOTE[kind], { type: "triangle", duration: 0.45, gain: 0.18, delay: 0.03 });
  }
  function softBoing() {
    sweep(420, 260, 0.22, 0.16, "sine");
    sweep(300, 360, 0.18, 0.1, "sine", 0.12);
  }
  function splash() {
    noise(0.35, 1400, 0.3);
    sweep(520, 160, 0.25, 0.18);
  }
  function bell(times: number) {
    for (let i = 0; i < times; i++) {
      tone(988, { type: "sine", duration: 0.9, gain: 0.2, delay: i * 0.22, reverb: 0.4 });
      tone(988 * 2.76, { type: "sine", duration: 0.35, gain: 0.06, delay: i * 0.22 });
    }
  }
  function siren() {
    const a = audio();
    if (!a) return;
    const t = a.ctx.currentTime + 0.5;
    const o = a.ctx.createOscillator();
    o.type = "sawtooth";
    for (let i = 0; i < 7; i++) o.frequency.setValueAtTime(i % 2 ? 587 : 784, t + i * 0.34);
    const f = a.ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = 1500;
    const g = a.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.07, t + 0.08);
    g.gain.setValueAtTime(0.07, t + 2.2);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 2.4);
    o.connect(f).connect(g).connect(a.out);
    o.start(t);
    o.stop(t + 2.45);
  }
  function quack(delay = 0) {
    const a = audio();
    if (!a) return;
    const t = a.ctx.currentTime + delay;
    const o = a.ctx.createOscillator();
    o.type = "sawtooth";
    o.frequency.setValueAtTime(460, t);
    o.frequency.exponentialRampToValueAtTime(300, t + 0.14);
    const f = a.ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = 1100;
    f.Q.value = 3;
    const g = a.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.35, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    o.connect(f).connect(g).connect(a.out);
    o.start(t);
    o.stop(t + 0.18);
  }

  // --- milestones -----------------------------------------------------------------------
  function note_(ids: readonly string[]) {
    q = noteMilestones(q, ids);
  }

  // --- effects ----------------------------------------------------------------------------
  function puff(x: number, y: number, n: number, spread: number, light = 0.85, up = 30) {
    for (let i = 0; i < n; i++) {
      if (puffs.length > 90) puffs.shift();
      const a = rand(0, TAU);
      const s = rand(0.3, 1) * spread;
      const life = rand(0.5, 0.9);
      puffs.push({
        x: x + Math.cos(a) * s * 0.2,
        y: y + Math.sin(a) * s * 0.1,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s * 0.45 - up,
        r: rand(5, 10) * scaleK(),
        life,
        max: life,
        light,
      });
    }
  }

  // --- placing ----------------------------------------------------------------------------
  function place(kind: PieceKind, cell: Tile, moved: boolean) {
    const k = cellKey(cell.x, cell.y);
    cells.set(k, kind);
    const a = newAnim(clock, false);
    if (moved) a.born = clock - 0.08;
    anim.set(k, a);
    refresh();
    lastPlace = gt;
    misses = 0;
    note_(structuralMilestones(vis));
    if (wish && wish.kind === kind && !moved) grantWish();
    save();
  }

  function remove(k: string) {
    cells.delete(k);
    anim.delete(k);
    refresh();
    save();
  }

  function grantWish() {
    if (!wish) return;
    const k = wish.key;
    const { x, y } = parseKey(k);
    const px = sx(x + 0.5, y + 0.5);
    const py = sy(x + 0.5, y + 0.5) - 60 * scaleK();
    fx.burst(px, py, { count: 22, speed: [80, 260], size: [4, 8], life: [0.7, 1.2], hues: [340, 350, 10, 50], shapes: ["heart", "star"], gravity: 120 });
    note(5, { duration: 0.6, gain: 0.25 });
    note(7, { duration: 0.7, gain: 0.22, delay: 0.12 });
    note(9, { duration: 0.9, gain: 0.22, delay: 0.24 });
    say("Thank you!");
    wishCount++;
    note_([`e:wish${wishCount}`]);
    wish = null;
    nextWish = gt + lvl.wishEvery;
  }

  // --- tapping a piece ------------------------------------------------------------------
  function tapPiece(k: string) {
    const kind = vis.get(k);
    const a = anim.get(k);
    if (!kind || !a) return;
    a.tap = clock;
    const { x, y } = parseKey(k);
    const px = sx(x + 0.5, y + 0.5);
    const py = sy(x + 0.5, y + 0.5);
    const s = scaleK();
    switch (kind) {
      case "house":
        note(7, { type: "sine", duration: 0.8, gain: 0.25, reverb: 0.4 });
        note(4, { type: "sine", duration: 1, gain: 0.25, reverb: 0.4, delay: 0.32 });
        fx.burst(px + 20 * s, py - 20 * s, { count: 8, speed: [60, 160], size: [4, 7], life: [0.6, 1], hues: [340, 0], shapes: ["heart"], gravity: -40 });
        break;
      case "shop":
        tone(1568, { type: "square", duration: 0.1, gain: 0.08 });
        tone(2093, { type: "triangle", duration: 0.6, gain: 0.18, delay: 0.08, reverb: 0.4 });
        noise(0.15, 6000, 0.15, "highpass");
        fx.burst(px, py - 40 * s, { count: 14, speed: [120, 280], size: [4, 7], life: [0.6, 1], hues: [48, 52], shapes: ["dot", "star"], gravity: 500, up: 220 });
        break;
      case "school":
        for (let i = 0; i < 8; i++) tone(i % 2 ? 1175 : 1319, { type: "triangle", duration: 0.12, gain: 0.12, delay: i * 0.075 });
        fx.burst(px, py - 70 * s, { count: 14, speed: [80, 220], size: [4, 7], life: [0.6, 1.1], shapes: ["star"], gravity: 100 });
        break;
      case "fire":
        bell(3);
        if (a.truckUntil < clock) {
          const road = roadBeside(vis, x, y);
          const to = road ? nextRoadStep(vis, road, { x, y }, Math.random()) : null;
          siren();
          if (road && to) {
            a.truckUntil = clock + 10;
            cars.push({
              at: road,
              to,
              from: { x, y },
              u: 0,
              speed: 1.5,
              hue: 0,
              truck: true,
              ttl: 10,
              home: k,
              ox: 0,
              oy: 0,
              born: clock,
              bump: 0,
            });
          } else {
            // No street to drive on: out onto the forecourt and back in.
            a.truckUntil = clock + 4.5;
            a.apron = clock;
          }
          note_(["e:truck"]);
        }
        break;
      case "park":
        for (let i = 0; i < 3; i++) sweep(2200 + i * 200, 3200, 0.08, 0.08, "sine", i * 0.11);
        fx.burst(px, py - 10 * s, { count: 16, speed: [60, 200], size: [4, 7], life: [0.6, 1.1], hues: [330, 300, 50, 10], shapes: ["heart", "dot", "star"], gravity: 160, up: 120 });
        break;
      case "tree":
        noise(0.45, 3200, 0.22, "highpass");
        note(4, { type: "sine", duration: 0.3, gain: 0.12 });
        fx.burst(px, py - 40 * s, { count: 12, speed: [40, 140], size: [4, 7], life: [0.8, 1.4], hues: [110, 125, 90], shapes: ["confetti"], gravity: 160 });
        break;
      case "pond":
        quack();
        quack(0.22);
        noise(0.25, 1600, 0.18);
        rings.push({ x: px, y: py, r: 4 * s, life: 1 });
        rings.push({ x: px, y: py, r: -10 * s, life: 1.2 });
        break;
      case "windmill":
        a.spinV += 9;
        noise(0.8, 900, 0.22, "bandpass");
        break;
      case "rocket":
        if (a.launch < 0) {
          a.launch = clock;
          a.flags = 0;
          const r = audio();
          if (r) {
            noise(2.6, 320, 0.5);
            sweep(70, 260, 2.6, 0.18, "sawtooth", 0.6);
          }
          window.setTimeout(() => say("Blast off!"), 700);
          note_(["e:rocket"]);
        } else {
          note(9, { duration: 0.3, gain: 0.15 });
        }
        break;
      case "road": {
        // Beep beep: every car near this tile hops.
        sweep(660, 640, 0.12, 0.14, "square");
        sweep(660, 640, 0.14, 0.14, "square", 0.16);
        for (const c of cars) if (Math.abs(c.at.x - x) + Math.abs(c.at.y - y) <= 2) c.bump = clock;
        break;
      }
    }
  }

  // --- cars --------------------------------------------------------------------------------
  function roadTiles(): Tile[] {
    const out: Tile[] = [];
    for (const [k, kind] of vis) {
      if (kind !== "road") continue;
      const p = parseKey(k);
      if (roadMask(vis, p.x, p.y)) out.push(p);
    }
    return out;
  }

  function updateCars(dt: number) {
    spawnCool -= dt;
    const tiles = roadTiles();
    const plain = cars.filter((c) => !c.truck).length;
    const want = tiles.length >= 2 ? clamp(Math.floor(tiles.length / 3), 1, 8) : 0;
    if (plain < want && spawnCool <= 0 && tiles.length) {
      const at = tiles[Math.floor(Math.random() * tiles.length)];
      const to = nextRoadStep(vis, at, null, Math.random());
      if (to) {
        cars.push({
          at,
          to,
          from: null,
          u: 0,
          speed: rand(0.8, 1.3),
          hue: CAR_HUES[Math.floor(Math.random() * CAR_HUES.length)],
          truck: false,
          ttl: Infinity,
          home: null,
          ox: 0,
          oy: 0,
          born: clock,
          bump: -9,
        });
        spawnCool = 0.8;
      }
    }
    let extra = plain - want;
    for (let i = cars.length - 1; i >= 0; i--) {
      const c = cars[i];
      const gone = vis.get(cellKey(c.at.x, c.at.y)) !== "road" || vis.get(cellKey(c.to.x, c.to.y)) !== "road";
      if (gone || (!c.truck && extra > 0 && c.u < 0.05) || c.ttl <= 0) {
        if (!c.truck) extra--;
        const gx = lerp(c.at.x, c.to.x, c.u) + 0.5;
        const gy = lerp(c.at.y, c.to.y, c.u) + 0.5;
        puff(sx(gx, gy), sy(gx, gy), 6, 50);
        cars.splice(i, 1);
        continue;
      }
      c.ttl -= dt;
      const dx = c.to.x - c.at.x;
      const dy = c.to.y - c.at.y;
      const tox = -dy * 0.14;
      const toy = dx * 0.14;
      const k = Math.min(1, dt * 8);
      c.ox += (tox - c.ox) * k;
      c.oy += (toy - c.oy) * k;
      c.u += c.speed * dt * (dx === 0 && dy === 0 ? 3 : 1);
      if (c.u >= 1) {
        c.u -= 1;
        const prev = c.at;
        c.at = c.to;
        c.from = prev;
        const nx = nextRoadStep(vis, c.at, c.from, Math.random());
        c.to = nx ?? c.at;
        if (!nx) c.ttl = 0;
        if (!c.truck && besideKind(vis, c.at.x, c.at.y, "school")) note_(["e:school"]);
      }
    }
  }

  // --- painters --------------------------------------------------------------------------
  const ps: PaintState = { t: 0, seed: 0, tapAge: 99, spin: 0, rocketZ: 0, flame: 0, shake: 0, door: 0, apron: -1, icon: false, wave: 0 };

  function paintRoad(ctx: CanvasRenderingContext2D, mask: number) {
    const arms: [number, number, number, number][] = [];
    // N, E, S, W arms as rectangles from the centre square to the tile edge.
    const r = 0.34;
    const a = 0.26;
    ctx.fillStyle = col(40, 10, 80);
    flat(ctx, -r, -r, r, r, 0.5);
    ctx.fill();
    if (mask & 1) arms.push([-r, -0.5, r, -r]);
    if (mask & 2) arms.push([r, -r, 0.5, r]);
    if (mask & 4) arms.push([-r, r, r, 0.5]);
    if (mask & 8) arms.push([-0.5, -r, -r, r]);
    for (const [x0, y0, x1, y1] of arms) {
      flat(ctx, x0, y0, x1, y1, 0.5);
      ctx.fill();
    }
    ctx.fillStyle = col(225, 12, 34);
    flat(ctx, -a, -a, a, a, 1);
    ctx.fill();
    if (mask & 1) {
      flat(ctx, -a, -0.5, a, -a, 1);
      ctx.fill();
    }
    if (mask & 2) {
      flat(ctx, a, -a, 0.5, a, 1);
      ctx.fill();
    }
    if (mask & 4) {
      flat(ctx, -a, a, a, 0.5, 1);
      ctx.fill();
    }
    if (mask & 8) {
      flat(ctx, -0.5, -a, -a, a, 1);
      ctx.fill();
    }
    // Lane dashes from the middle out along each arm.
    ctx.strokeStyle = col(50, 100, 72);
    ctx.lineWidth = 2.4;
    ctx.setLineDash([7, 7]);
    ctx.beginPath();
    if (mask & 1) {
      mv(ctx, 0, 0, 1.5);
      ln(ctx, 0, -0.5, 1.5);
    }
    if (mask & 2) {
      mv(ctx, 0, 0, 1.5);
      ln(ctx, 0.5, 0, 1.5);
    }
    if (mask & 4) {
      mv(ctx, 0, 0, 1.5);
      ln(ctx, 0, 0.5, 1.5);
    }
    if (mask & 8) {
      mv(ctx, 0, 0, 1.5);
      ln(ctx, -0.5, 0, 1.5);
    }
    ctx.stroke();
    ctx.setLineDash([]);
    if (mask === 0) {
      // A lone tile is a little roundabout with a flower bed in it.
      ctx.fillStyle = col(120, 55, 45);
      ctx.beginPath();
      ctx.ellipse(0, 0, 12, 6, 0, 0, TAU);
      ctx.fill();
    }
  }

  function person(ctx: CanvasRenderingContext2D, x: number, y: number, seed: number, wave: number, jump: number) {
    const skin = SKIN[seed % SKIN.length];
    const shirt = HOUSE_HUES[(seed + 3) % HOUSE_HUES.length];
    const bx = (x - y) * HW;
    const by = (x + y) * HH - jump;
    ctx.fillStyle = "rgba(20,40,20,0.2)";
    ctx.beginPath();
    ctx.ellipse((x - y) * HW, (x + y) * HH, 6, 3, 0, 0, TAU);
    ctx.fill();
    // legs
    ctx.strokeStyle = col(225, 30, 30);
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(bx - 2, by - 8);
    ctx.lineTo(bx - 2, by - 1);
    ctx.moveTo(bx + 2, by - 8);
    ctx.lineTo(bx + 2, by - 1);
    ctx.stroke();
    // body
    ctx.fillStyle = col(shirt, 80, 55);
    ctx.beginPath();
    ctx.ellipse(bx, by - 13, 5.5, 7, 0, 0, TAU);
    ctx.fill();
    // waving arm
    const ang = -2.2 + Math.sin(wave) * 0.55;
    ctx.strokeStyle = col(skin, 60, 62);
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(bx + 4, by - 16);
    ctx.lineTo(bx + 4 + Math.cos(ang) * -9, by - 16 + Math.sin(ang) * 9);
    ctx.stroke();
    // head
    ctx.fillStyle = col(skin, 60, 66);
    ctx.beginPath();
    ctx.arc(bx, by - 24, 5, 0, TAU);
    ctx.fill();
    ctx.fillStyle = col(25, 40, 22);
    ctx.beginPath();
    ctx.arc(bx, by - 26, 5, Math.PI, TAU);
    ctx.fill();
  }

  function paintHouse(ctx: CanvasRenderingContext2D) {
    const hue = HOUSE_HUES[ps.seed % HOUSE_HUES.length];
    const roofHue = (hue + 170) % 360;
    const hx = 0.3;
    const hy = 0.27;
    const H = 32;
    const rh = 24;
    shadow(ctx, 38, 18);
    box(ctx, 0, 0, hx, hy, 0, H, shades(hue, 60, 78));
    // door + windows on the front wall
    faceY(ctx, hy, -0.05, 0.08, 0, 19);
    ctx.fillStyle = col(roofHue, 55, 40);
    ctx.fill();
    faceY(ctx, hy, -0.24, -0.12, 12, 24);
    windowFill(ctx);
    faceY(ctx, hy, 0.14, 0.25, 12, 24);
    windowFill(ctx);
    faceX(ctx, hx, -0.16, -0.02, 12, 24);
    windowFill(ctx);
    faceX(ctx, hx, 0.06, 0.18, 12, 24);
    windowFill(ctx);
    // gable roof, ridge running along x
    const o = 0.05;
    ctx.beginPath();
    mv(ctx, -hx - o, -hy - o, H);
    ln(ctx, hx + o, -hy - o, H);
    ln(ctx, hx + o, 0, H + rh);
    ln(ctx, -hx - o, 0, H + rh);
    ctx.closePath();
    ctx.fillStyle = col(roofHue, 70, 52);
    ctx.fill();
    // chimney behind the ridge
    box(ctx, -0.14, -0.1, 0.05, 0.05, H + 8, 22, shades(10, 35, 50));
    ctx.beginPath();
    mv(ctx, hx, -hy, H);
    ln(ctx, hx, hy, H);
    ln(ctx, hx, 0, H + rh);
    ctx.closePath();
    ctx.fillStyle = col(hue, 55, 66);
    ctx.fill();
    ctx.beginPath();
    mv(ctx, -hx - o, 0, H + rh);
    ln(ctx, hx + o, 0, H + rh);
    ln(ctx, hx + o, hy + o, H - 2);
    ln(ctx, -hx - o, hy + o, H - 2);
    ctx.closePath();
    ctx.fillStyle = col(roofHue, 70, 44);
    ctx.fill();
    ctx.strokeStyle = col(roofHue, 70, 62);
    ctx.lineWidth = 2;
    ctx.beginPath();
    mv(ctx, -hx - o, 0, H + rh);
    ln(ctx, hx + o, 0, H + rh);
    ctx.stroke();
    // Someone outside, waving. Indoors after dark.
    if (!ps.icon && night < 0.6) {
      const jump = ps.tapAge < 0.6 ? Math.sin((ps.tapAge / 0.6) * Math.PI) * 14 : 0;
      person(ctx, 0.2, 0.46, ps.seed, ps.wave * (ps.tapAge < 1.5 ? 2.2 : 1), jump);
    }
  }

  function paintShop(ctx: CanvasRenderingContext2D) {
    const hue = [330, 185, 280, 20][ps.seed % 4];
    const hx = 0.34;
    const hy = 0.3;
    const H = 30;
    shadow(ctx, 42, 20);
    box(ctx, 0, 0, hx, hy, 0, H, shades(hue, 55, 70));
    // parapet rim
    box(ctx, 0, 0, hx + 0.02, hy + 0.02, H, 3, shades(hue, 45, 55));
    // big shop window + door
    faceY(ctx, hy, -0.28, 0.04, 3, 15);
    windowFill(ctx);
    faceY(ctx, hy, 0.1, 0.24, 0, 17);
    ctx.fillStyle = col(hue, 50, 38);
    ctx.fill();
    faceX(ctx, hx, -0.2, 0.15, 14, 24);
    windowFill(ctx);
    // striped awning
    const n = 6;
    for (let i = 0; i < n; i++) {
      const x0 = -hx + (i / n) * hx * 2;
      const x1 = -hx + ((i + 1) / n) * hx * 2;
      ctx.beginPath();
      mv(ctx, x0, hy, 23);
      ln(ctx, x1, hy, 23);
      ln(ctx, x1, hy + 0.11, 16);
      ln(ctx, x0, hy + 0.11, 16);
      ctx.closePath();
      ctx.fillStyle = i % 2 ? col(0, 0, 97) : col(hue, 85, 55);
      ctx.fill();
    }
    // sign on the roof
    box(ctx, 0, 0.12, 0.22, 0.03, H + 3, 12, shades(48, 95, 58));
    ctx.fillStyle = col(hue, 80, 50);
    ctx.beginPath();
    const cxp = (0 - 0.15) * HW;
    const cyp = (0 + 0.15) * HH - (H + 9);
    ctx.ellipse(cxp, cyp, 5, 4, 0, 0, TAU);
    ctx.fill();
  }

  function paintSchool(ctx: CanvasRenderingContext2D) {
    const hx = 0.42;
    const hy = 0.34;
    const H = 34;
    shadow(ctx, 50, 24);
    box(ctx, 0, 0, hx, hy, 0, H, shades(40, 85, 66));
    for (let i = 0; i < 4; i++) {
      const x0 = -0.36 + i * 0.19;
      if (i === 2) continue;
      faceY(ctx, hy, x0, x0 + 0.11, 14, 26);
      windowFill(ctx);
    }
    // door with steps
    faceY(ctx, hy, 0.03, 0.15, 0, 20);
    ctx.fillStyle = col(8, 65, 42);
    ctx.fill();
    box(ctx, 0.09, hy + 0.03, 0.1, 0.03, 0, 3, shades(30, 10, 78));
    faceX(ctx, hx, -0.26, -0.1, 14, 26);
    windowFill(ctx);
    faceX(ctx, hx, 0.04, 0.2, 14, 26);
    windowFill(ctx);
    // low red roof
    const o = 0.04;
    const rh = 16;
    ctx.beginPath();
    mv(ctx, -hx - o, -hy - o, H);
    ln(ctx, hx + o, -hy - o, H);
    ln(ctx, hx + o, 0, H + rh);
    ln(ctx, -hx - o, 0, H + rh);
    ctx.closePath();
    ctx.fillStyle = col(4, 70, 48);
    ctx.fill();
    ctx.beginPath();
    mv(ctx, hx, -hy, H);
    ln(ctx, hx, hy, H);
    ln(ctx, hx, 0, H + rh);
    ctx.closePath();
    ctx.fillStyle = col(40, 75, 58);
    ctx.fill();
    // bell tower on the ridge
    box(ctx, 0, 0, 0.09, 0.09, H + rh - 6, 24, shades(40, 70, 72));
    const swing = ps.tapAge < 1.6 ? Math.sin(ps.tapAge * 18) * Math.exp(-ps.tapAge * 2.2) * 0.6 : 0;
    const bx = (0 - 0.09) * HW + 4;
    const by = (0 + 0.09) * HH - (H + rh + 12);
    ctx.save();
    ctx.translate(bx + 5, by - 6);
    ctx.rotate(swing);
    ctx.fillStyle = col(46, 95, 55);
    ctx.beginPath();
    ctx.moveTo(-5, 7);
    ctx.quadraticCurveTo(-5, -4, 0, -4);
    ctx.quadraticCurveTo(5, -4, 5, 7);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.beginPath();
    mv(ctx, -0.11, 0.11, H + rh + 18);
    ln(ctx, 0.11, 0.11, H + rh + 18);
    ln(ctx, 0, 0, H + rh + 34);
    ctx.closePath();
    ctx.fillStyle = col(4, 70, 44);
    ctx.fill();
    ctx.beginPath();
    mv(ctx, 0.11, 0.11, H + rh + 18);
    ln(ctx, 0.11, -0.11, H + rh + 18);
    ln(ctx, 0, 0, H + rh + 34);
    ctx.closePath();
    ctx.fillStyle = col(4, 70, 34);
    ctx.fill();
    // flag
    const fxp = (0.36 - -0.28) * HW;
    const fyp = (0.36 + -0.28) * HH;
    ctx.strokeStyle = col(0, 0, 85);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(fxp, fyp - H);
    ctx.lineTo(fxp, fyp - H - 34);
    ctx.stroke();
    const wv = Math.sin(ps.t * 5 + ps.seed) * 3;
    ctx.fillStyle = col(200, 85, 55);
    ctx.beginPath();
    ctx.moveTo(fxp, fyp - H - 34);
    ctx.quadraticCurveTo(fxp + 8, fyp - H - 36 + wv, fxp + 16, fyp - H - 32);
    ctx.lineTo(fxp + 16, fyp - H - 24);
    ctx.quadraticCurveTo(fxp + 8, fyp - H - 28 + wv, fxp, fyp - H - 25);
    ctx.closePath();
    ctx.fill();
  }

  function fireTruck(ctx: CanvasRenderingContext2D, alongX: boolean, flash: number) {
    const hx = alongX ? 0.22 : 0.1;
    const hy = alongX ? 0.1 : 0.22;
    box(ctx, 0, 0, hx, hy, 2, 11, shades(2, 85, 50));
    box(ctx, alongX ? 0.13 : 0, alongX ? 0 : 0.13, alongX ? 0.07 : 0.09, alongX ? 0.09 : 0.07, 13, 7, shades(205, 40, 70));
    // ladder on top
    ctx.strokeStyle = col(0, 0, 88);
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    if (alongX) {
      mv(ctx, -0.2, -0.04, 14);
      ln(ctx, 0.05, -0.04, 14);
      mv(ctx, -0.2, 0.04, 14);
      ln(ctx, 0.05, 0.04, 14);
    } else {
      mv(ctx, -0.04, -0.2, 14);
      ln(ctx, -0.04, 0.05, 14);
      mv(ctx, 0.04, -0.2, 14);
      ln(ctx, 0.04, 0.05, 14);
    }
    ctx.stroke();
    const on = Math.sin(flash * 18) > 0;
    ctx.fillStyle = on ? "#3aa0ff" : "#ff3b3b";
    ctx.beginPath();
    ctx.arc(0, -22, 3.2, 0, TAU);
    ctx.fill();
  }

  function paintFire(ctx: CanvasRenderingContext2D) {
    const hx = 0.38;
    const hy = 0.32;
    const H = 34;
    shadow(ctx, 46, 22);
    box(ctx, 0, 0, hx, hy, 0, H, shades(2, 72, 52));
    // garage: dark inside, a roller door that lifts
    faceY(ctx, hy, -0.26, 0.12, 0, 22);
    ctx.fillStyle = col(220, 25, 18);
    ctx.fill();
    const top = 22;
    const bottom = lerp(0, 21, ps.door);
    faceY(ctx, hy, -0.26, 0.12, bottom, top);
    ctx.fillStyle = col(0, 0, 90);
    ctx.fill();
    ctx.strokeStyle = col(0, 0, 70);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (let z = bottom + 4; z < top; z += 4) {
      mv(ctx, -0.26, hy, z);
      ln(ctx, 0.12, hy, z);
    }
    ctx.stroke();
    faceY(ctx, hy, 0.18, 0.3, 12, 24);
    windowFill(ctx);
    faceX(ctx, hx, -0.2, 0.0, 14, 26);
    windowFill(ctx);
    faceX(ctx, hx, 0.08, 0.24, 14, 26);
    windowFill(ctx);
    // white stripe
    ctx.fillStyle = col(0, 0, 94);
    faceY(ctx, hy, -hx, hx, 26, 29);
    ctx.fill();
    faceX(ctx, hx, -hy, hy, 26, 29);
    ctx.fill();
    // tower with the bell
    box(ctx, 0.2, -0.18, 0.1, 0.1, H, 22, shades(2, 65, 46));
    const swing = ps.tapAge < 2 ? Math.sin(ps.tapAge * 20) * Math.exp(-ps.tapAge * 1.6) * 0.7 : 0;
    const bx = (0.2 - -0.08) * HW;
    const by = (0.2 + -0.08) * HH - (H + 12);
    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(swing);
    ctx.fillStyle = col(46, 95, 55);
    ctx.beginPath();
    ctx.moveTo(-6, 6);
    ctx.quadraticCurveTo(-6, -6, 0, -6);
    ctx.quadraticCurveTo(6, -6, 6, 6);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = col(30, 80, 35);
    ctx.beginPath();
    ctx.arc(0, 7, 2, 0, TAU);
    ctx.fill();
    ctx.restore();
    // the truck on its own forecourt (no road to drive out on)
    if (ps.apron >= 0) {
      const a = ps.apron;
      const out = a < 1.2 ? a / 1.2 : a < 3.2 ? 1 : Math.max(0, 1 - (a - 3.2) / 1.2);
      ctx.save();
      const dy = lerp(0.05, 0.58, easeOutBack(Math.min(1, out), 1.2));
      ctx.translate((-0.07 - dy) * HW, (-0.07 + dy) * HH);
      fireTruck(ctx, false, ps.t);
      ctx.restore();
    }
  }

  function paintPark(ctx: CanvasRenderingContext2D) {
    ctx.fillStyle = col(110, 55, 52);
    flat(ctx, -0.46, -0.46, 0.46, 0.46, 1);
    ctx.fill();
    ctx.fillStyle = col(40, 60, 78);
    flat(ctx, -0.07, -0.46, 0.07, 0.46, 1.5);
    ctx.fill();
    flat(ctx, -0.46, -0.07, 0.46, 0.07, 1.5);
    ctx.fill();
    // bushes at the corners
    const bush = (x: number, y: number, r: number, hue: number) => {
      const bx = (x - y) * HW;
      const by = (x + y) * HH;
      ctx.fillStyle = "rgba(20,40,20,0.2)";
      ctx.beginPath();
      ctx.ellipse(bx + 3, by + 2, r, r * 0.5, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = col(hue, 60, 38);
      ctx.beginPath();
      ctx.arc(bx, by - r * 0.7, r, 0, TAU);
      ctx.fill();
      ctx.fillStyle = col(hue, 65, 52);
      ctx.beginPath();
      ctx.arc(bx - r * 0.3, by - r * 0.95, r * 0.55, 0, TAU);
      ctx.fill();
    };
    bush(-0.3, -0.3, 9, 120);
    bush(0.3, -0.28, 8, 135);
    bush(-0.28, 0.3, 8, 110);
    // flowers
    const fl = [
      [0.25, 0.25, 330],
      [0.33, 0.2, 50],
      [0.2, 0.34, 0],
      [-0.35, 0.18, 280],
      [0.18, -0.35, 50],
    ] as const;
    for (const [x, y, hue] of fl) {
      ctx.fillStyle = col(hue, 90, 62);
      ctx.beginPath();
      ctx.arc((x - y) * HW, (x + y) * HH - 3, 3.2, 0, TAU);
      ctx.fill();
    }
    // fountain
    ctx.fillStyle = col(30, 15, 80);
    ctx.beginPath();
    ctx.ellipse(0, 0, 17, 8.5, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = col(195, 80, 58);
    ctx.beginPath();
    ctx.ellipse(0, -1, 13, 6, 0, 0, TAU);
    ctx.fill();
    const boost = ps.tapAge < 1.5 ? 1 - ps.tapAge / 1.5 : 0;
    const jet = 14 + 3 * Math.sin(ps.t * 6) + boost * 18;
    ctx.strokeStyle = col(195, 90, 80, 0.85);
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = -1; i <= 1; i += 2) {
      ctx.moveTo(0, -2);
      ctx.quadraticCurveTo(i * 4, -jet - 6, i * 10, -2);
    }
    ctx.moveTo(0, -2);
    ctx.lineTo(0, -jet);
    ctx.stroke();
  }

  function paintTree(ctx: CanvasRenderingContext2D) {
    const type = ps.seed % 3;
    shadow(ctx, 22, 11);
    ctx.save();
    const shake = ps.tapAge < 1.2 ? Math.sin(ps.tapAge * 32) * Math.exp(-ps.tapAge * 4) * 0.18 : 0;
    const sway = Math.sin(ps.t * 1.3 + ps.seed) * 0.02 * motion;
    ctx.rotate(shake + sway);
    box(ctx, 0, 0, 0.04, 0.04, 0, 18, shades(25, 50, 34));
    if (type === 1) {
      // pine
      for (let i = 0; i < 3; i++) {
        const y = -18 - i * 13;
        const r = 22 - i * 5;
        ctx.fillStyle = col(150, 55, 30 + i * 6);
        ctx.beginPath();
        ctx.moveTo(-r, y);
        ctx.lineTo(0, y - 24);
        ctx.lineTo(r, y);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = col(150, 50, 42 + i * 6);
        ctx.beginPath();
        ctx.moveTo(-r * 0.2, y);
        ctx.lineTo(0, y - 24);
        ctx.lineTo(-r, y);
        ctx.closePath();
        ctx.fill();
      }
    } else {
      const g = type === 2 ? 100 : 120;
      const blobs = [
        [0, -36, 20],
        [-12, -28, 14],
        [13, -27, 14],
        [0, -50, 13],
      ] as const;
      for (const [x, y, r] of blobs) {
        ctx.fillStyle = col(g, 55, 36);
        ctx.beginPath();
        ctx.arc(x, y, r, 0, TAU);
        ctx.fill();
      }
      for (const [x, y, r] of blobs) {
        ctx.fillStyle = col(g, 60, 48);
        ctx.beginPath();
        ctx.arc(x - r * 0.25, y - r * 0.3, r * 0.62, 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = col(0, 0, 100, 0.35);
      ctx.beginPath();
      ctx.ellipse(-7, -46, 5, 3, -0.6, 0, TAU);
      ctx.fill();
      if (type === 2) {
        ctx.fillStyle = col(2, 85, 52);
        for (const [x, y] of [
          [-8, -30],
          [9, -36],
          [2, -24],
          [-2, -46],
        ] as const) {
          ctx.beginPath();
          ctx.arc(x, y, 3, 0, TAU);
          ctx.fill();
        }
      }
    }
    ctx.restore();
  }

  function paintPond(ctx: CanvasRenderingContext2D) {
    ctx.fillStyle = col(40, 50, 72);
    ctx.beginPath();
    ctx.ellipse(0, 0, 42, 21, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = col(198, 75, 48);
    ctx.beginPath();
    ctx.ellipse(0, 0, 37, 18, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = col(195, 80, 62);
    ctx.beginPath();
    ctx.ellipse(-6, -3, 26, 11, 0, 0, TAU);
    ctx.fill();
    // shimmer
    ctx.strokeStyle = col(0, 0, 100, 0.55);
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    const sh = Math.sin(ps.t * 2 + ps.seed) * 4;
    ctx.moveTo(-18 + sh, -4);
    ctx.lineTo(-8 + sh, -4);
    ctx.moveTo(6 - sh, 5);
    ctx.lineTo(16 - sh, 5);
    ctx.stroke();
    // lily pads
    ctx.fillStyle = col(120, 55, 40);
    ctx.beginPath();
    ctx.arc(20, -2, 5, 0.4, TAU - 0.2);
    ctx.lineTo(20, -2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(-24, 6, 4, 0.9, TAU + 0.3);
    ctx.lineTo(-24, 6);
    ctx.fill();
    // ripples after a tap
    if (ps.tapAge < 1.6) {
      for (let i = 0; i < 3; i++) {
        const a = ps.tapAge - i * 0.25;
        if (a < 0) continue;
        ctx.strokeStyle = col(0, 0, 100, Math.max(0, 0.7 - a * 0.5));
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.ellipse(0, 0, 4 + a * 26, 2 + a * 12, 0, 0, TAU);
        ctx.stroke();
      }
    }
    // the duck
    const ang = ps.t * 0.5 * motion + ps.seed;
    const dx = Math.cos(ang) * 22;
    const dy = Math.sin(ang) * 9;
    const face = Math.cos(ang + Math.PI / 2) >= 0 ? 1 : -1;
    const bob = Math.sin(ps.t * 3) * 1;
    const hop = ps.tapAge < 0.5 ? Math.sin((ps.tapAge / 0.5) * Math.PI) * 6 : 0;
    ctx.save();
    ctx.translate(dx, dy - 3 + bob - hop);
    ctx.scale(face, 1);
    ctx.fillStyle = col(50, 95, 62);
    ctx.beginPath();
    ctx.ellipse(0, 0, 8, 5, 0, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(6, -6, 4, 0, TAU);
    ctx.fill();
    ctx.fillStyle = col(25, 95, 55);
    ctx.beginPath();
    ctx.moveTo(9, -6);
    ctx.lineTo(14, -5);
    ctx.lineTo(9, -4);
    ctx.fill();
    ctx.fillStyle = "#1c1c28";
    ctx.beginPath();
    ctx.arc(7, -7, 1, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function paintWindmill(ctx: CanvasRenderingContext2D) {
    const hx = 0.15;
    const hy = 0.15;
    const H = 56;
    shadow(ctx, 26, 13);
    box(ctx, 0, 0, hx, hy, 0, H, shades(35, 40, 82));
    faceY(ctx, hy, -0.05, 0.05, 0, 14);
    ctx.fillStyle = col(20, 45, 36);
    ctx.fill();
    faceY(ctx, hy, -0.05, 0.05, 26, 34);
    windowFill(ctx);
    // cone roof
    ctx.beginPath();
    mv(ctx, -hx - 0.03, hy + 0.03, H);
    ln(ctx, hx + 0.03, hy + 0.03, H);
    ln(ctx, 0, 0, H + 26);
    ctx.closePath();
    ctx.fillStyle = col(8, 60, 48);
    ctx.fill();
    ctx.beginPath();
    mv(ctx, hx + 0.03, hy + 0.03, H);
    ln(ctx, hx + 0.03, -hy - 0.03, H);
    ln(ctx, 0, 0, H + 26);
    ctx.closePath();
    ctx.fillStyle = col(8, 60, 38);
    ctx.fill();
    // sails, turning in the plane facing the viewer
    const hubX = (0 - (hy + 0.04)) * HW;
    const hubY = (0 + (hy + 0.04)) * HH - (H - 4);
    ctx.save();
    ctx.translate(hubX, hubY);
    ctx.scale(0.8, 1);
    for (let i = 0; i < 4; i++) {
      ctx.save();
      ctx.rotate(ps.spin + (i * Math.PI) / 2);
      ctx.fillStyle = col(30, 30, 90);
      ctx.beginPath();
      rrect(ctx, 4, -5, 40, 10, 3);
      ctx.fill();
      ctx.strokeStyle = col(25, 40, 45);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(44, 0);
      for (let x = 12; x < 44; x += 8) {
        ctx.moveTo(x, -5);
        ctx.lineTo(x, 5);
      }
      ctx.stroke();
      ctx.restore();
    }
    ctx.fillStyle = col(25, 45, 35);
    ctx.beginPath();
    ctx.arc(0, 0, 4.5, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function paintRocket(ctx: CanvasRenderingContext2D) {
    // pad
    box(ctx, 0, 0, 0.38, 0.38, 0, 5, shades(220, 10, 62));
    ctx.strokeStyle = col(48, 95, 55);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(0, -5, 26, 13, 0, 0, TAU);
    ctx.stroke();
    // gantry
    box(ctx, 0.26, -0.26, 0.04, 0.04, 5, 62, shades(2, 60, 46));
    ctx.strokeStyle = col(2, 50, 40);
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let z = 15; z < 64; z += 12) {
      mv(ctx, 0.22, -0.26, z);
      ln(ctx, 0.3, -0.26, z + 8);
    }
    ctx.stroke();
    // the rocket
    const z = 5 + ps.rocketZ;
    const shake = ps.shake;
    ctx.save();
    ctx.translate(shake, -z);
    if (ps.flame > 0) {
      const f = ps.flame * (0.85 + 0.15 * Math.sin(ps.t * 40));
      ctx.fillStyle = "rgba(255,170,60,0.9)";
      ctx.beginPath();
      ctx.moveTo(-7, 0);
      ctx.quadraticCurveTo(0, 30 * f, 7, 0);
      ctx.fill();
      ctx.fillStyle = "rgba(255,240,170,0.95)";
      ctx.beginPath();
      ctx.moveTo(-4, 0);
      ctx.quadraticCurveTo(0, 18 * f, 4, 0);
      ctx.fill();
    }
    // fins
    ctx.fillStyle = col(2, 80, 52);
    ctx.beginPath();
    ctx.moveTo(-8, -16);
    ctx.lineTo(-15, 0);
    ctx.lineTo(-8, -2);
    ctx.closePath();
    ctx.moveTo(8, -16);
    ctx.lineTo(15, 0);
    ctx.lineTo(8, -2);
    ctx.closePath();
    ctx.fill();
    // body
    ctx.fillStyle = col(210, 20, 94);
    ctx.beginPath();
    rrect(ctx, -8, -50, 16, 50, 6);
    ctx.fill();
    ctx.fillStyle = col(210, 20, 80);
    ctx.fillRect(2, -48, 6, 46);
    // nose
    ctx.fillStyle = col(2, 80, 54);
    ctx.beginPath();
    ctx.moveTo(-8, -48);
    ctx.quadraticCurveTo(0, -74, 8, -48);
    ctx.closePath();
    ctx.fill();
    // porthole
    ctx.fillStyle = col(200, 80, 55);
    ctx.beginPath();
    ctx.arc(0, -32, 4.5, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = col(48, 90, 55);
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();
  }

  function paintPiece(ctx: CanvasRenderingContext2D, kind: PieceKind, mask = 2 | 8) {
    switch (kind) {
      case "road":
        paintRoad(ctx, mask);
        break;
      case "house":
        paintHouse(ctx);
        break;
      case "shop":
        paintShop(ctx);
        break;
      case "school":
        paintSchool(ctx);
        break;
      case "fire":
        paintFire(ctx);
        break;
      case "park":
        paintPark(ctx);
        break;
      case "tree":
        paintTree(ctx);
        break;
      case "pond":
        paintPond(ctx);
        break;
      case "windmill":
        paintWindmill(ctx);
        break;
      case "rocket":
        paintRocket(ctx);
        break;
    }
  }

  function resetPaint(seed: number, icon: boolean) {
    ps.t = clock;
    ps.seed = seed;
    ps.tapAge = 99;
    ps.spin = clock * 1.2;
    ps.rocketZ = 0;
    ps.flame = 0;
    ps.shake = 0;
    ps.door = 0;
    ps.apron = -1;
    ps.icon = icon;
    ps.wave = clock * 5 + seed;
  }

  /** A whole piece as an icon (tray, drag, wish bubble), centred on (x, y) at a pixel width. */
  function drawIcon(ctx: CanvasRenderingContext2D, kind: PieceKind, x: number, y: number, width: number, grass = true) {
    resetPaint(kind === "house" ? 0 : 1, true);
    const s = width / 110;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    if (grass) {
      ctx.fillStyle = col(105, 55, 50);
      flat(ctx, -0.5, -0.5, 0.5, 0.5, 0);
      ctx.fill();
      ctx.fillStyle = col(30, 45, 40);
      ctx.beginPath();
      mv(ctx, -0.5, 0.5, 0);
      ln(ctx, 0.5, 0.5, 0);
      ln(ctx, 0.5, 0.5, -8);
      ln(ctx, -0.5, 0.5, -8);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = col(30, 45, 30);
      ctx.beginPath();
      mv(ctx, 0.5, 0.5, 0);
      ln(ctx, 0.5, -0.5, 0);
      ln(ctx, 0.5, -0.5, -8);
      ln(ctx, 0.5, 0.5, -8);
      ctx.closePath();
      ctx.fill();
    }
    paintPiece(ctx, kind);
    ctx.restore();
  }

  // --- drawing the world -----------------------------------------------------------
  const twinkle = Array.from({ length: 40 }, () => ({ x: Math.random(), y: Math.random(), p: rand(0, TAU) }));
  const cloudsBg = Array.from({ length: 5 }, (_, i) => ({ x: Math.random(), y: rand(0.15, 0.85), s: rand(0.7, 1.3), v: rand(0.004, 0.012) * (i % 2 ? 1 : 0.6) }));

  function mixRgb(a: readonly number[], b: readonly number[], k: number): string {
    return `rgb(${Math.round(lerp(a[0], b[0], k))},${Math.round(lerp(a[1], b[1], k))},${Math.round(lerp(a[2], b[2], k))})`;
  }
  const SKY_DAY = [
    [92, 190, 255],
    [190, 236, 255],
  ];
  const SKY_DUSK = [
    [70, 60, 150],
    [255, 170, 120],
  ];
  const SKY_NIGHT = [
    [10, 16, 52],
    [38, 46, 110],
  ];
  function skyAt(i: number): string {
    // Day → dusk → night by the night factor.
    const n = night;
    if (n < 0.5) return mixRgb(SKY_DAY[i], SKY_DUSK[i], n * 2);
    return mixRgb(SKY_DUSK[i], SKY_NIGHT[i], (n - 0.5) * 2);
  }

  function drawBackground(ctx: CanvasRenderingContext2D, t: number) {
    // sky
    const g = ctx.createLinearGradient(0, 0, 0, horizon);
    g.addColorStop(0, skyAt(0));
    g.addColorStop(1, skyAt(1));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, horizon + 2);
    if (night > 0.4) {
      ctx.fillStyle = "#fff";
      for (const s of twinkle) {
        ctx.globalAlpha = (night - 0.4) * 1.6 * (0.4 + 0.6 * (0.5 + 0.5 * Math.sin(t * 2 + s.p)));
        ctx.fillRect(s.x * w, s.y * horizon * 0.95, 2, 2);
      }
      ctx.globalAlpha = 1;
    }
    // sun and moon on opposite sides of the sky
    const ang = (t / 90) * TAU;
    const sunX = w * 0.5 + Math.sin(ang) * w * 0.38;
    const sunY = horizon * (0.95 - 0.7 * Math.cos(ang));
    if (sunY < horizon + 30) {
      glow(ctx, sunX, sunY, 70, "rgba(255,230,150,0.7)");
      ctx.fillStyle = "#fff2b0";
      ctx.beginPath();
      ctx.arc(sunX, sunY, 22, 0, TAU);
      ctx.fill();
    }
    const moonX = w * 0.5 - Math.sin(ang) * w * 0.38;
    const moonY = horizon * (0.95 + 0.7 * Math.cos(ang));
    if (moonY < horizon + 30) {
      glow(ctx, moonX, moonY, 50, "rgba(200,220,255,0.5)");
      ctx.fillStyle = "#eef3ff";
      ctx.beginPath();
      ctx.arc(moonX, moonY, 16, 0, TAU);
      ctx.fill();
      ctx.fillStyle = skyAt(0);
      ctx.beginPath();
      ctx.arc(moonX + 7, moonY - 4, 13, 0, TAU);
      ctx.fill();
    }
    // clouds drift
    for (const c of cloudsBg) {
      const cx = (((c.x + t * c.v * motion) % 1.4) - 0.2) * w;
      const cy = c.y * horizon * 0.8;
      ctx.fillStyle = `rgba(255,255,255,${0.75 - night * 0.55})`;
      ctx.beginPath();
      ctx.arc(cx, cy, 16 * c.s, 0, TAU);
      ctx.arc(cx + 18 * c.s, cy - 8 * c.s, 20 * c.s, 0, TAU);
      ctx.arc(cx + 38 * c.s, cy, 15 * c.s, 0, TAU);
      ctx.fill();
    }
    // distant hills on the horizon
    ctx.fillStyle = col(150, 35, 45);
    ctx.beginPath();
    ctx.moveTo(0, horizon + 2);
    for (let x = 0; x <= w + 40; x += 40) ctx.lineTo(x, horizon - 10 - 12 * Math.sin(x * 0.012) - 6 * Math.sin(x * 0.031 + 1));
    ctx.lineTo(w, horizon + 2);
    ctx.closePath();
    ctx.fill();
    // sea
    const sea = ctx.createLinearGradient(0, horizon, 0, h);
    sea.addColorStop(0, col(195, 75, 60));
    sea.addColorStop(1, col(205, 80, 40));
    ctx.fillStyle = sea;
    ctx.fillRect(0, horizon, w, h - horizon);
    // waves
    ctx.strokeStyle = col(190, 80, 82, 0.35);
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let row = 0; row < 7; row++) {
      const y = horizon + 20 + row * ((h - horizon) / 7);
      const off = (t * 18 * motion * (row % 2 ? 1 : -1)) % 120;
      for (let x = -120 + off; x < w; x += 120) {
        ctx.moveTo(x, y);
        ctx.quadraticCurveTo(x + 15, y - 5, x + 30, y);
      }
    }
    ctx.stroke();
  }

  function diamondPath(ctx: CanvasRenderingContext2D, g0: number, g1: number, dz = 0) {
    ctx.beginPath();
    ctx.moveTo(sx(g0, g0), sy(g0, g0) + dz);
    ctx.lineTo(sx(g1, g0), sy(g1, g0) + dz);
    ctx.lineTo(sx(g1, g1), sy(g1, g1) + dz);
    ctx.lineTo(sx(g0, g1), sy(g0, g1) + dz);
    ctx.closePath();
  }

  function drawIsland(ctx: CanvasRenderingContext2D, t: number) {
    const depth = L.th * 0.8;
    // surf ring
    ctx.strokeStyle = `rgba(255,255,255,${0.35 + 0.12 * Math.sin(t * 1.6)})`;
    ctx.lineWidth = 3;
    diamondPath(ctx, -0.45, size + 0.45, depth * 0.5);
    ctx.stroke();
    // cliffs
    ctx.fillStyle = col(28, 45, 40);
    ctx.beginPath();
    ctx.moveTo(sx(-0.12, size + 0.12), sy(-0.12, size + 0.12));
    ctx.lineTo(sx(size + 0.12, size + 0.12), sy(size + 0.12, size + 0.12));
    ctx.lineTo(sx(size + 0.12, size + 0.12), sy(size + 0.12, size + 0.12) + depth);
    ctx.lineTo(sx(-0.12, size + 0.12), sy(-0.12, size + 0.12) + depth);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = col(28, 45, 30);
    ctx.beginPath();
    ctx.moveTo(sx(size + 0.12, size + 0.12), sy(size + 0.12, size + 0.12));
    ctx.lineTo(sx(size + 0.12, -0.12), sy(size + 0.12, -0.12));
    ctx.lineTo(sx(size + 0.12, -0.12), sy(size + 0.12, -0.12) + depth);
    ctx.lineTo(sx(size + 0.12, size + 0.12), sy(size + 0.12, size + 0.12) + depth);
    ctx.closePath();
    ctx.fill();
    // strata line
    ctx.strokeStyle = col(30, 40, 52, 0.6);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(sx(-0.12, size + 0.12), sy(-0.12, size + 0.12) + depth * 0.5);
    ctx.lineTo(sx(size + 0.12, size + 0.12), sy(size + 0.12, size + 0.12) + depth * 0.5);
    ctx.lineTo(sx(size + 0.12, -0.12), sy(size + 0.12, -0.12) + depth * 0.5);
    ctx.stroke();
    // sand rim, grass
    ctx.fillStyle = col(42, 70, 74);
    diamondPath(ctx, -0.12, size + 0.12);
    ctx.fill();
    ctx.fillStyle = col(104, 55, 50);
    diamondPath(ctx, 0, size);
    ctx.fill();
    // soft checker so a child can see the squares
    ctx.fillStyle = col(100, 60, 56, 0.6);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if ((x + y) % 2) continue;
        ctx.beginPath();
        ctx.moveTo(sx(x, y), sy(x, y));
        ctx.lineTo(sx(x + 1, y), sy(x + 1, y));
        ctx.lineTo(sx(x + 1, y + 1), sy(x + 1, y + 1));
        ctx.lineTo(sx(x, y + 1), sy(x, y + 1));
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  /** Squash and stretch of a piece being dropped in or tapped. */
  function pieceTransform(a: Anim): { lift: number; sxk: number; syk: number } {
    const age = clock - a.born;
    let lift = 0;
    let sxk = 1;
    let syk = 1;
    if (age < 0.2) {
      const u = age / 0.2;
      lift = (1 - u * u) * 70;
      syk = 1.12;
      sxk = 0.92;
    } else if (age < 0.7) {
      const u = (age - 0.2) / 0.5;
      const k = Math.sin(u * Math.PI * 2.5) * (1 - u);
      syk = 1 - 0.22 * k;
      sxk = 1 + 0.16 * k;
    }
    const ta = clock - a.tap;
    if (ta < 0.45) {
      const k = Math.sin((ta / 0.45) * Math.PI * 2) * (1 - ta / 0.45);
      syk *= 1 + 0.14 * k;
      sxk *= 1 - 0.1 * k;
    }
    return { lift, sxk, syk };
  }

  interface Drawable {
    d: number;
    key: string | null;
    car: Car | null;
  }
  const pool: Drawable[] = [];
  let poolN = 0;
  function pushDrawable(d: number, key: string | null, car: Car | null) {
    let o = pool[poolN];
    if (!o) {
      o = { d, key, car };
      pool[poolN] = o;
    } else {
      o.d = d;
      o.key = key;
      o.car = car;
    }
    poolN++;
  }

  function drawCar(ctx: CanvasRenderingContext2D, c: Car) {
    const gx = lerp(c.at.x, c.to.x, c.u) + 0.5 + c.ox;
    const gy = lerp(c.at.y, c.to.y, c.u) + 0.5 + c.oy;
    const dx = c.to.x - c.at.x;
    const alongX = dx !== 0 || c.to.y === c.at.y;
    const k = scaleK();
    const grow = Math.min(1, (clock - c.born) / 0.3);
    const hop = clock - c.bump < 0.4 ? Math.sin(((clock - c.bump) / 0.4) * Math.PI) * 10 : 0;
    ctx.save();
    ctx.translate(sx(gx, gy), sy(gx, gy) - hop * k);
    ctx.scale(k * grow, k * grow);
    ctx.fillStyle = "rgba(0,0,0,0.2)";
    ctx.beginPath();
    ctx.ellipse(2, 2, 13, 7, 0, 0, TAU);
    ctx.fill();
    if (c.truck) {
      fireTruck(ctx, alongX, clock);
    } else {
      const hx = alongX ? 0.15 : 0.08;
      const hy = alongX ? 0.08 : 0.15;
      box(ctx, 0, 0, hx, hy, 2, 8, shades(c.hue, 80, 52));
      box(ctx, 0, 0, hx * 0.55, hy * 0.75, 10, 6, shades(200, 35, 78));
    }
    ctx.restore();
  }

  function drawWorld(ctx: CanvasRenderingContext2D) {
    // ground layer: roads
    const k = scaleK();
    for (const [key, kind] of vis) {
      if (kind !== "road") continue;
      const { x, y } = parseKey(key);
      const a = anim.get(key);
      const tr = a ? pieceTransform(a) : { lift: 0, sxk: 1, syk: 1 };
      ctx.save();
      ctx.translate(sx(x + 0.5, y + 0.5), sy(x + 0.5, y + 0.5) - tr.lift * k);
      ctx.scale(k * tr.sxk, k * tr.syk);
      resetPaint(a?.seed ?? 0, false);
      paintRoad(ctx, roadMask(vis, x, y));
      ctx.restore();
    }
    // objects, back to front
    poolN = 0;
    for (const [key, kind] of vis) {
      if (kind === "road") continue;
      const { x, y } = parseKey(key);
      pushDrawable(x + y + (kind === "park" || kind === "pond" ? -0.4 : 0), key, null);
    }
    for (const c of cars) {
      const gx = lerp(c.at.x, c.to.x, c.u) + c.ox;
      const gy = lerp(c.at.y, c.to.y, c.u) + c.oy;
      pushDrawable(gx + gy + 0.3, null, c);
    }
    const list = pool.slice(0, poolN).sort((a, b) => a.d - b.d);
    for (const it of list) {
      if (it.car) {
        drawCar(ctx, it.car);
        continue;
      }
      if (!it.key) continue;
      const kind = vis.get(it.key);
      const a = anim.get(it.key);
      if (!kind || !a) continue;
      const { x, y } = parseKey(it.key);
      const tr = pieceTransform(a);
      resetPaint(a.seed, false);
      ps.tapAge = clock - a.tap;
      ps.spin = a.spin;
      ps.door = a.door;
      ps.apron = a.apron >= 0 ? clock - a.apron : -1;
      if (a.launch >= 0) rocketState(a, x, y);
      ctx.save();
      ctx.translate(sx(x + 0.5, y + 0.5), sy(x + 0.5, y + 0.5) - tr.lift * k);
      ctx.scale(k * tr.sxk, k * tr.syk);
      paintPiece(ctx, kind);
      ctx.restore();
    }
  }

  /** The rocket's flight: rumble, lift-off, gone, a gentle landing. */
  function rocketState(a: Anim, x: number, y: number) {
    const age = clock - a.launch;
    const px = sx(x + 0.5, y + 0.5);
    const py = sy(x + 0.5, y + 0.5);
    const k = scaleK();
    if (age < 0.9) {
      ps.shake = Math.sin(age * 90) * 1.5;
      ps.flame = age / 0.9 * 0.6;
      if (!(a.flags & 1) && age > 0.3) {
        a.flags |= 1;
        puff(px, py, 14, 90 * k, 0.95, 10);
      }
    } else if (age < 3.2) {
      const u = age - 0.9;
      ps.rocketZ = 0.5 * 600 * u * u;
      ps.flame = 1;
    } else if (age < 5.2) {
      ps.rocketZ = 5000;
    } else if (age < 8.2) {
      const u = (age - 5.2) / 3;
      ps.rocketZ = 1300 * (1 - u) * (1 - u);
      ps.flame = 0.6;
    } else {
      if (!(a.flags & 2)) {
        a.flags |= 2;
        puff(px, py, 12, 70 * k, 0.95, 8);
        thud("rocket");
      }
      if (age > 8.5) a.launch = -1;
    }
  }

  // --- the light pass: glows at night, effects on top ------------------------------
  function drawLights(ctx: CanvasRenderingContext2D) {
    if (night < 0.2) return;
    const k = scaleK();
    ctx.globalCompositeOperation = "lighter";
    const a = (night - 0.2) * 0.5;
    for (const [key, kind] of vis) {
      if (!(BUILDING_KINDS as readonly string[]).includes(kind) || kind === "rocket" || kind === "windmill") continue;
      const { x, y } = parseKey(key);
      glow(ctx, sx(x + 0.5, y + 0.5), sy(x + 0.5, y + 0.5) - 22 * k, 46 * k, "rgba(255,200,110,0.8)", a);
    }
    for (const c of cars) {
      const gx = lerp(c.at.x, c.to.x, c.u) + 0.5 + c.ox;
      const gy = lerp(c.at.y, c.to.y, c.u) + 0.5 + c.oy;
      const dx = c.to.x - c.at.x;
      const dy = c.to.y - c.at.y;
      const fx2 = gx + dx * 0.25;
      const fy2 = gy + dy * 0.25;
      glow(ctx, sx(fx2, fy2), sy(fx2, fy2) - 4 * k, 22 * k, "rgba(255,245,200,0.9)", a * 1.4);
    }
    ctx.globalCompositeOperation = "source-over";
  }

  function drawEffects(ctx: CanvasRenderingContext2D, dt: number) {
    for (let i = puffs.length - 1; i >= 0; i--) {
      const p = puffs[i];
      p.life -= dt;
      if (p.life <= 0) {
        puffs.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.pow(0.1, dt);
      p.vy *= Math.pow(0.3, dt);
      const u = p.life / p.max;
      const l = Math.round(p.light * 255);
      ctx.fillStyle = `rgba(${l},${Math.round(l * 0.95)},${Math.round(l * 0.88)},${0.75 * u})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * (1.6 - u * 0.6), 0, TAU);
      ctx.fill();
    }
    for (let i = rings.length - 1; i >= 0; i--) {
      const r = rings[i];
      r.life -= dt * 0.9;
      r.r += dt * 60 * scaleK();
      if (r.life <= 0) {
        rings.splice(i, 1);
        continue;
      }
      if (r.r <= 0) continue;
      ctx.strokeStyle = `rgba(255,255,255,${r.life * 0.6})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(r.x, r.y, r.r, r.r * 0.5, 0, 0, TAU);
      ctx.stroke();
    }
    ctx.globalCompositeOperation = "lighter";
    fx.draw(ctx);
    ctx.globalCompositeOperation = "source-over";
  }

  function drawWish(ctx: CanvasRenderingContext2D, t: number) {
    if (!wish) return;
    const { x, y } = parseKey(wish.key);
    const k = scaleK();
    const appear = Math.min(1, (gt - wish.born) / 0.5);
    const s = easeOutBack(appear);
    const bx = sx(x + 0.5, y + 0.5) + 30 * k;
    const by = sy(x + 0.5, y + 0.5) - 110 * k + Math.sin(t * 2.2) * 4;
    const r = Math.max(30, 40 * k) * s;
    if (r <= 1) return;
    ctx.fillStyle = "rgba(255,255,255,0.92)";
    ctx.beginPath();
    ctx.arc(bx - r * 0.7, by + r * 1.05, r * 0.14, 0, TAU);
    ctx.arc(bx - r * 0.45, by + r * 0.8, r * 0.2, 0, TAU);
    ctx.fill();
    ctx.shadowColor = "rgba(0,0,0,0.2)";
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.arc(bx, by, r, 0, TAU);
    ctx.fill();
    ctx.shadowBlur = 0;
    drawIcon(ctx, wish.kind, bx, by + r * 0.25, r * 1.4, false);
  }

  function drawTray(ctx: CanvasRenderingContext2D, t: number) {
    const x0 = trayX0;
    const x1 = trayX1;
    const r = 26;
    // glass slab
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.3)";
    ctx.shadowBlur = 18;
    ctx.fillStyle = "rgba(255,255,255,0.28)";
    ctx.beginPath();
    rrect(ctx, x0, trayTop, x1 - x0, trayBottom - trayTop, r);
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = "rgba(255,255,255,0.6)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    rrect(ctx, x0, trayTop, x1 - x0, trayBottom - trayTop, r);
    ctx.stroke();

    ctx.save();
    ctx.beginPath();
    rrect(ctx, x0 + 2, trayTop + 2, x1 - x0 - 4, trayBottom - trayTop - 4, r - 2);
    ctx.clip();
    const cy = itemY();
    for (let i = 0; i < kinds.length; i++) {
      const cx = itemX(i);
      if (cx < x0 - item || cx > x1 + item) continue;
      const kind = kinds[i];
      const pulse = trayPulse[i];
      const wished = wish?.kind === kind;
      const bob = wished ? Math.sin(t * 6) * 4 : 0;
      const sz = item * (1 + pulse * 0.12);
      ctx.fillStyle = wished ? `rgba(255,236,150,${0.55 + 0.25 * Math.sin(t * 6)})` : "rgba(255,255,255,0.45)";
      ctx.beginPath();
      rrect(ctx, cx - sz / 2, cy - sz / 2 + bob, sz, sz, 20);
      ctx.fill();
      if (drag && !drag.from && drag.kind === kind) ctx.globalAlpha = 0.35;
      drawIcon(ctx, kind, cx, cy + sz * 0.16 + bob, sz * 0.78);
      ctx.globalAlpha = 1;
    }
    ctx.restore();
    // Scroll hint: soft fades at the ends when there is more to see.
    if (maxScroll() > 0) {
      if (scroll > 2) {
        ctx.fillStyle = "rgba(255,255,255,0.85)";
        ctx.beginPath();
        ctx.moveTo(x0 + 12, cy);
        ctx.lineTo(x0 + 24, cy - 12);
        ctx.lineTo(x0 + 24, cy + 12);
        ctx.fill();
      }
      if (scroll < maxScroll() - 2) {
        ctx.fillStyle = "rgba(255,255,255,0.85)";
        ctx.beginPath();
        ctx.moveTo(x1 - 12, cy);
        ctx.lineTo(x1 - 24, cy - 12);
        ctx.lineTo(x1 - 24, cy + 12);
        ctx.fill();
      }
    }
  }

  /** The tile a dragged piece would land on, glowing, so the child sees where it goes. */
  function drawTarget(ctx: CanvasRenderingContext2D, t: number) {
    if (!drag || drag.auto) return;
    if (inTray(drag.fx, drag.fy)) return;
    const g = toGrid(L, drag.fx, drag.fy);
    const r = dropTarget(vis, size, g.gx, g.gy, undefined);
    if (r.kind !== "cell") return;
    ctx.fillStyle = `rgba(255,255,200,${0.35 + 0.15 * Math.sin(t * 8)})`;
    ctx.beginPath();
    ctx.moveTo(sx(r.x, r.y), sy(r.x, r.y));
    ctx.lineTo(sx(r.x + 1, r.y), sy(r.x + 1, r.y));
    ctx.lineTo(sx(r.x + 1, r.y + 1), sy(r.x + 1, r.y + 1));
    ctx.lineTo(sx(r.x, r.y + 1), sy(r.x, r.y + 1));
    ctx.closePath();
    ctx.fill();
  }

  function drawDragged(ctx: CanvasRenderingContext2D) {
    const k = scaleK();
    const iconW = Math.max(item * 0.95, L.tw * 1.1);
    for (const f of flyers) {
      drawIcon(ctx, f.kind, f.x, f.y, iconW * 0.8 * (1 - f.u * 0.3), true);
    }
    if (!drag) return;
    const lift = 34;
    // shadow where it will land
    ctx.fillStyle = "rgba(0,0,0,0.22)";
    ctx.beginPath();
    ctx.ellipse(drag.x, drag.y, iconW * 0.36, iconW * 0.18, 0, 0, TAU);
    ctx.fill();
    ctx.save();
    ctx.translate(drag.x, drag.y - lift);
    ctx.rotate(drag.wob);
    drawIcon(ctx, drag.kind, 0, 0, Math.max(iconW, k * 100) * 1.05, true);
    ctx.restore();
  }

  function drawHand(ctx: CanvasRenderingContext2D, x: number, y: number, press: number) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1 - press * 0.1, 1 - press * 0.1);
    ctx.shadowColor = "rgba(0,0,0,0.3)";
    ctx.shadowBlur = 12;
    ctx.fillStyle = "rgba(255,255,255,0.95)";
    ctx.beginPath();
    rrect(ctx, -7, -4, 14, 34, 7);
    ctx.fill();
    ctx.beginPath();
    rrect(ctx, -16, 18, 34, 34, 14);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = "rgba(90,90,120,0.5)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    rrect(ctx, -7, -4, 14, 34, 7);
    ctx.stroke();
    ctx.restore();
    if (press > 0.5) glow(ctx, x, y - 6, 26, "rgba(255,255,255,0.9)", press);
  }

  function drawHint(ctx: CanvasRenderingContext2D) {
    if (drag || gt - lastAction < 6) return;
    const kind: PieceKind = wish ? wish.kind : largestRoadCount() < 3 ? "road" : vis.size < 4 ? "house" : kinds[1 + (Math.floor(gt / 8) % (kinds.length - 1))];
    const i = kinds.indexOf(kind);
    if (i < 0) return;
    const cell = suggestCell(vis, size, kind);
    if (!cell) return;
    const ax = clamp(itemX(i), trayX0 + item / 2, trayX1 - item / 2);
    const ay = itemY();
    const bx = sx(cell.x + 0.5, cell.y + 0.5);
    const by = sy(cell.x + 0.5, cell.y + 0.5);
    const u = ((gt - lastAction - 6) % 2.4) / 2.4;
    let x = ax;
    let y = ay;
    let press = 0;
    if (u < 0.2) press = u / 0.2;
    else if (u < 0.75) {
      const v = (u - 0.2) / 0.55;
      const e = v * v * (3 - 2 * v);
      x = lerp(ax, bx, e);
      y = lerp(ay, by, e) - Math.sin(v * Math.PI) * 60;
      press = 1;
    } else {
      x = bx;
      y = by;
      press = 1 - (u - 0.75) / 0.25;
    }
    ctx.globalAlpha = 0.55;
    if (u > 0.2 && u < 0.9) drawIcon(ctx, kind, x, y - 30, item * 0.7, true);
    ctx.globalAlpha = 1;
    drawHand(ctx, x + 6, y + 8, press);
  }

  function largestRoadCount(): number {
    let n = 0;
    for (const k of vis.values()) if (k === "road") n++;
    return n;
  }

  // --- input helpers ------------------------------------------------------------------
  function pieceAt(px: number, py: number): string | null {
    for (const lift of [0, 0.7, 1.4, 2.1]) {
      const g = toGrid(L, px, py + lift * L.th);
      const x = Math.floor(g.gx);
      const y = Math.floor(g.gy);
      const k = cellKey(x, y);
      const kind = vis.get(k);
      if (!kind) continue;
      if (lift > 0 && (kind === "road" || kind === "park" || kind === "pond")) continue;
      if (lift > 1.5 && kind !== "windmill" && kind !== "rocket" && kind !== "school") continue;
      return k;
    }
    return null;
  }

  function startDrag(id: number, kind: PieceKind, from: string | null, x: number, y: number) {
    drag = { id, kind, from, fx: x, fy: y, x, y, auto: null, wob: 0 };
    sweep(500, 820, 0.12, 0.12, "sine");
    lastAction = gt;
  }

  function sendHome(kind: PieceKind, x: number, y: number) {
    const i = kinds.indexOf(kind);
    flyers.push({ kind, x, y, sx: x, sy: y, tx: i >= 0 ? clamp(itemX(i), trayX0, trayX1) : w / 2, ty: itemY(), u: 0 });
    if (i >= 0) trayPulse[i] = 1;
  }

  function miss() {
    misses++;
    if (misses >= 4 && !struggled && gt - lastPlace > 8) {
      struggled = true;
      get().onStruggle();
    }
  }

  function finishDrag(d: Drag) {
    const k = scaleK();
    if (d.auto) {
      const c = d.auto.cell;
      if (!vis.has(cellKey(c.x, c.y))) {
        place(d.kind, c, false);
        return;
      }
      const r = dropTarget(vis, size, c.x + 0.5, c.y + 0.5);
      if (r.kind === "cell") place(d.kind, r, false);
      else {
        softBoing();
        sendHome(d.kind, d.x, d.y - 34);
      }
      return;
    }
    if (inTray(d.fx, d.fy)) {
      if (d.from) {
        // Back in the box.
        puff(d.x, d.y, 8, 60);
        softBoing();
      } else softBoing();
      sendHome(d.kind, d.x, d.y - 34);
      return;
    }
    const g = toGrid(L, d.fx, d.fy);
    const r = dropTarget(vis, size, g.gx, g.gy);
    if (r.kind === "cell") {
      place(d.kind, r, d.from !== null);
      return;
    }
    if (r.kind === "off") {
      if (d.from) {
        splash();
        rings.push({ x: d.fx, y: d.fy, r: 4 * k, life: 1 });
        fx.burst(d.fx, d.fy, { count: 14, speed: [80, 220], size: [3, 6], life: [0.5, 0.9], hues: [195, 200, 210], shapes: ["dot"], gravity: 500, up: 200 });
        return;
      }
      softBoing();
      sendHome(d.kind, d.x, d.y - 34);
      miss();
      return;
    }
    // Nowhere free nearby.
    softBoing();
    if (d.from) {
      const { x, y } = parseKey(d.from);
      if (!vis.has(d.from)) place(d.kind, { x, y }, true);
      else sendHome(d.kind, d.x, d.y - 34);
    } else {
      sendHome(d.kind, d.x, d.y - 34);
      miss();
    }
  }

  // --- the game object ---------------------------------------------------------------
  return {
    resize(nw, nh) {
      w = nw;
      h = nh;
      relayout();
    },

    frame(ctx, dt, t) {
      clock = t;
      const props = get();
      const paused = props.paused;
      if (!paused) gt += dt;

      // Day lasts about a minute and a half; starts at mid-morning.
      const c = Math.cos(((t + 10) / 90) * TAU);
      night = clamp((0.15 - c) / 0.75, 0, 1);
      night = night * night * (3 - 2 * night);

      // drag follows the finger with a little lag
      if (drag) {
        if (drag.auto) {
          const a = drag.auto;
          a.u = Math.min(1, a.u + dt * 1.8);
          const e = a.u * a.u * (3 - 2 * a.u);
          drag.x = lerp(a.sx, a.tx, e);
          drag.y = lerp(a.sy, a.ty, e) - Math.sin(a.u * Math.PI) * 90 + 34 * e;
          if (a.u >= 1) {
            const d = drag;
            drag = null;
            finishDrag(d);
          }
        } else {
          const k = Math.min(1, dt * 16);
          const vx = (drag.fx - drag.x) * k;
          drag.x += vx;
          drag.y += (drag.fy - drag.y) * k;
          drag.wob = clamp(vx * 0.02, -0.25, 0.25);
        }
      }
      for (let i = flyers.length - 1; i >= 0; i--) {
        const f = flyers[i];
        f.u = Math.min(1, f.u + dt * 2.4);
        const e = f.u * f.u * (3 - 2 * f.u);
        f.x = lerp(f.sx, f.tx, e);
        f.y = lerp(f.sy, f.ty, e) - Math.sin(f.u * Math.PI) * 40;
        if (f.u >= 1) flyers.splice(i, 1);
      }
      for (let i = 0; i < trayPulse.length; i++) trayPulse[i] = Math.max(0, trayPulse[i] - dt * 3);
      if (!trayPress || trayPress.mode !== "scroll") {
        scroll = clamp(scroll + scrollV * dt, 0, maxScroll());
        scrollV *= Math.pow(0.02, dt);
      }

      // pieces settle, spin, launch
      for (const [key, a] of anim) {
        if (!a.landed && clock - a.born >= 0.2) {
          a.landed = true;
          const kind = vis.get(key);
          if (kind) {
            const { x, y } = parseKey(key);
            puff(sx(x + 0.5, y + 0.5), sy(x + 0.5, y + 0.5), 12, 80 * scaleK(), 0.92, 12);
            thud(kind);
          }
        }
        a.spinV *= Math.pow(0.45, dt);
        a.spin += (1.1 * motion + a.spinV) * dt;
        const truck = a.truckUntil > clock;
        a.door = clamp(a.door + (truck ? dt * 2.5 : -dt * 1.2), 0, 1);
        if (a.apron >= 0 && clock - a.apron > 4.4) a.apron = -1;
      }
      updateCars(dt);
      fx.update(dt);

      if (!paused) {
        // wishes (level 4+)
        if (lvl.wishes && !wish && gt >= nextWish) {
          const houses = [...vis].filter(([, k]) => k === "house").map(([k]) => k);
          if (houses.length) {
            const kind = pickWish(kinds, vis, Math.random());
            if (kind) {
              wish = { key: houses[Math.floor(Math.random() * houses.length)], kind, born: gt };
              sweep(700, 1100, 0.2, 0.1);
            }
          } else nextWish = gt + 4;
        }
        if (wish && !vis.has(wish.key)) wish = null;
        // cheers, spaced out
        const r = pumpMilestones(q, gt);
        q = r.q;
        if (r.fire) {
          fx.burst(w / 2, L.oy + L.th * size * 0.4, { count: 30, speed: [120, 380], size: [4, 8], life: [0.8, 1.4], shapes: ["star", "confetti"], gravity: 220 });
          props.onWin(1, { keepPlaying: true });
        }
      }

      // --- draw ---
      drawBackground(ctx, t);
      drawIsland(ctx, t);
      drawTarget(ctx, t);
      drawWorld(ctx);
      drawLights(ctx);
      drawEffects(ctx, dt);
      drawWish(ctx, t);
      drawTray(ctx, t);
      drawDragged(ctx);
      if (!paused) drawHint(ctx);
    },

    down(p: GamePointer) {
      if (get().paused) return;
      lastAction = gt;
      if (drag) return;
      if (inTray(p.x, p.y)) {
        scrollV = 0;
        trayPress = { id: p.id, x0: p.x, y0: p.y, scroll0: scroll, item: itemAt(p.x), mode: "pending" };
        return;
      }
      const k = pieceAt(p.x, p.y);
      if (k) {
        press = { id: p.id, key: k, x0: p.x, y0: p.y };
        return;
      }
      // empty grass or sea: still answers
      const g = toGrid(L, p.x, p.y);
      if (g.gx >= 0 && g.gy >= 0 && g.gx < size && g.gy < size) {
        note(Math.floor(rand(0, 8)), { type: "sine", duration: 0.35, gain: 0.14 });
        fx.burst(p.x, p.y, { count: 6, speed: [40, 120], size: [3, 5], life: [0.4, 0.7], hues: [100, 60, 330], shapes: ["star", "dot"], gravity: 60 });
      } else if (p.y > horizon) {
        sweep(300, 620, 0.16, 0.16);
        rings.push({ x: p.x, y: p.y, r: 3, life: 1 });
      }
    },

    move(p: GamePointer) {
      if (get().paused) return;
      if (drag && drag.id === p.id && !drag.auto) {
        drag.fx = p.x;
        drag.fy = p.y;
        return;
      }
      if (trayPress && trayPress.id === p.id) {
        const dx = p.x - trayPress.x0;
        const dy = p.y - trayPress.y0;
        if (trayPress.mode === "pending") {
          if (dy < -14 && Math.abs(dy) > Math.abs(dx) * 0.7 && trayPress.item >= 0) {
            const kind = kinds[trayPress.item];
            trayPress = null;
            startDrag(p.id, kind, null, p.x, p.y);
            return;
          }
          if (Math.abs(dx) > 12 && maxScroll() > 0) trayPress.mode = "scroll";
          else if (Math.abs(dx) > 12 && trayPress.item >= 0) {
            // Nothing to scroll: a sideways drag picks the piece up too.
            const kind = kinds[trayPress.item];
            trayPress = null;
            startDrag(p.id, kind, null, p.x, p.y);
            return;
          }
        }
        if (trayPress.mode === "scroll") {
          const next = clamp(trayPress.scroll0 - dx, 0, maxScroll());
          scrollV = (next - scroll) * 30;
          scroll = next;
        }
        return;
      }
      if (press && press.id === p.id) {
        if (Math.hypot(p.x - press.x0, p.y - press.y0) > 12) {
          const kind = vis.get(press.key);
          const key = press.key;
          press = null;
          if (!kind) return;
          remove(key);
          startDrag(p.id, kind, key, p.x, p.y);
        }
      }
    },

    up(p: GamePointer) {
      if (drag && drag.id === p.id && !drag.auto) {
        const d = drag;
        drag = null;
        if (get().paused) {
          if (d.from) {
            const { x, y } = parseKey(d.from);
            place(d.kind, { x, y }, true);
          }
          return;
        }
        finishDrag(d);
        return;
      }
      if (trayPress && trayPress.id === p.id) {
        const tp = trayPress;
        trayPress = null;
        if (tp.mode === "pending" && tp.item >= 0 && !get().paused) {
          // A tap: the piece flies to a good spot by itself.
          const kind = kinds[tp.item];
          trayPulse[tp.item] = 1;
          const cell = suggestCell(vis, size, kind);
          if (!cell) {
            softBoing();
            return;
          }
          const sx0 = itemX(tp.item);
          const sy0 = itemY();
          drag = {
            id: -1,
            kind,
            from: null,
            fx: sx0,
            fy: sy0,
            x: sx0,
            y: sy0,
            auto: { tx: sx(cell.x + 0.5, cell.y + 0.5), ty: sy(cell.x + 0.5, cell.y + 0.5), cell, u: 0, sx: sx0, sy: sy0 },
            wob: 0,
          };
          sweep(500, 820, 0.12, 0.12, "sine");
        }
        return;
      }
      if (press && press.id === p.id) {
        const k = press.key;
        press = null;
        if (!get().paused) tapPiece(k);
      }
    },

    dispose() {
      save();
    },
  };
}

export function CityBuilder(props: ArcadeGameProps) {
  const live = useRef(props);
  useEffect(() => {
    live.current = props;
  });
  const create = useCallback((env: GameEnv) => createCity(env, () => live.current), []);
  return (
    <div className="bns-game">
      <GameCanvas create={create} />
    </div>
  );
}

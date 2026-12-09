// ---------------------------------------------------------------------------
// The kit's software, AI, money and machine models — fifteen giants the agent
// builds, inspects, repairs and operates: a tower assembled from interface
// slabs, a floating UI card, a node graph, a code terminal, a tower crane, a
// neural net, a processor die, an AI core, a candlestick field, a chart
// sculpture, coin stacks, a gear train, a conveyor, a pipe tangle and a
// six-axis robot arm.
//
// Plain three.js, built imperatively at "unit size" (≈1 tall, base on y = 0,
// front facing +z). Every update() is allocation-free: temporaries live at
// module level or are preallocated per object, and pokes store a decaying
// impulse that the next frames spend.
// ---------------------------------------------------------------------------

import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { ActionKind, ActivityState, Behavior, ObjectKind } from "@/lib/new-jarvis/world/types";
import type { Builder, KitContext, KitPalette, Quality } from "./types";
import { beam, canvasTexture, css, damp, glass, glow, kitObject, labelTexture, lacquer, mesh, metal, mixc, rng, rounded, shade, std } from "./materials";

// ---------------------------------------------------------------- helpers --

/** Segment count for round things: full on "high", about half on "mid". */
const seg = (q: Quality, n: number): number => (q === "high" ? n : Math.max(6, Math.round(n / 2)));
/** Cheap deterministic hash in [0, 1). */
const hash = (n: number): number => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (x: number): number => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};
const gauss = (x: number, w: number): number => Math.exp(-(x * x) / w);
const TAU = Math.PI * 2;

/** A one-shot impulse that decays. `hit` from poke(), `step` from update(). */
class Kick {
  v = 0;
  hit(s: number, max = 1.6): void {
    this.v = Math.min(max, this.v + s);
  }
  step(dt: number, rate = 2.5): number {
    this.v *= Math.exp(-rate * dt);
    if (this.v < 1e-4) this.v = 0;
    return this.v;
  }
}

const RED = new THREE.Color(0xff3b5c);
const GOLD = new THREE.Color(0xffcc66);
const WHITE = new THREE.Color(0xffffff);
/** The "down"/"fault" red, nudged toward the scene so it belongs to it. */
const warmRed = (p: KitPalette): THREE.Color => mixc(RED, p.glow, 0.14);
/** Gold, pulled from the palette's accent. */
const goldOf = (p: KitPalette): THREE.Color => mixc(p.accent, GOLD, 0.7);

const NS = { cast: false, receive: false };
const NC = { cast: false };

// Frame temporaries — update() code uses only these (never `new`).
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _d = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0);

const BUSY: Partial<Record<ActivityState, number>> = {
  thinking: 1,
  planning: 0.8,
  researching: 0.8,
  browsing: 0.6,
  coding: 1,
  editing: 0.8,
  creating: 1,
  debugging: 0.9,
  running: 1,
  speaking: 0.5,
  listening: 0.4,
  waiting: 0.2,
};
const busy = (ctx: KitContext): number => BUSY[ctx.activity] ?? 0;

/** Idle life every model shares: float, sway, spin. */
function idle(body: THREE.Object3D, b: Behavior | undefined, ctx: KitContext, amp = 1): void {
  const k = (ctx.reduced ? 0.3 : 1) * amp;
  if (b === "float") body.position.y = Math.sin(ctx.t * 1.1) * 0.025 * k;
  else if (b === "sway") body.rotation.z = Math.sin(ctx.t * 0.8) * 0.03 * k;
  else if (b === "spin" || b === "orbit") body.rotation.y += ctx.dt * 0.3 * k;
}

/** Glow multiplier for pulse / glow / flicker behaviours. */
function glowMul(b: Behavior | undefined, ctx: KitContext): number {
  if (b === "pulse") return 0.8 + 0.3 * Math.sin(ctx.t * (ctx.reduced ? 1.2 : 2.6));
  if (b === "glow") return 1.3;
  if (b === "flicker") return ctx.reduced ? 0.9 : 0.7 + 0.45 * hash(Math.floor(ctx.t * 11));
  return 1;
}

/** 0–1: how hard a broken part is dropping out right now. */
const faultFlick = (t: number, f: number): number => (f <= 0.001 ? 0 : f * (hash(Math.floor(t * 17)) > 0.55 ? 1 : 0.25));

/** Matrix for a unit box/cylinder (along +y) stretched from a to b. Uses _p/_q/_s/_d. */
function segMatrix(out: THREE.Matrix4, a: THREE.Vector3, b: THREE.Vector3, w: number, dep = w): THREE.Matrix4 {
  _d.subVectors(b, a);
  const len = _d.length();
  _p.addVectors(a, b).multiplyScalar(0.5);
  if (len > 1e-7) _q.setFromUnitVectors(UP, _d.multiplyScalar(1 / len));
  else _q.identity();
  _s.set(w, Math.max(len, 1e-5), dep);
  return out.compose(_p, _q, _s);
}

/** A self-lit screen: black body, the texture drives the emission. */
function screenMat(map: THREE.Texture, intensity = 1.2): THREE.MeshStandardMaterial {
  const m = std(0x05060a, { rough: 0.3, metal: 0 });
  m.emissive.set(0xffffff);
  m.emissiveMap = map;
  m.emissiveIntensity = intensity;
  return m;
}

/** Unlit, bloom-able colour (instanceColor multiplies it). */
function hot(color: THREE.ColorRepresentation = 0xffffff, additive = false, opacity = 1): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color,
    toneMapped: false,
    transparent: additive || opacity < 1,
    opacity,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    depthWrite: !additive,
  });
}

function lineMat(color: THREE.Color, opacity: number): THREE.LineBasicMaterial {
  return new THREE.LineBasicMaterial({
    color,
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
}

const v2 = (x: number, y: number): THREE.Vector2 => new THREE.Vector2(x, y);

// ------------------------------------------------------- canvas drawing --

const _rgb = { r: 0, g: 0, b: 0 };
function rgba(c: THREE.Color, a: number): string {
  c.getRGB(_rgb, THREE.SRGBColorSpace);
  return `rgba(${Math.round(_rgb.r * 255)},${Math.round(_rgb.g * 255)},${Math.round(_rgb.b * 255)},${a})`;
}

function rr(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const k = Math.max(0, Math.min(r, w / 2, h / 2));
  g.beginPath();
  g.moveTo(x + k, y);
  g.arcTo(x + w, y, x + w, y + h, k);
  g.arcTo(x + w, y + h, x, y + h, k);
  g.arcTo(x, y + h, x, y, k);
  g.arcTo(x, y, x + w, y, k);
  g.closePath();
}

function text(g: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, color: string, weight = 600, align: CanvasTextAlign = "left", mono = false): void {
  g.font = mono ? `${weight} ${size}px "JetBrains Mono", ui-monospace, Menlo, Consolas, monospace` : `${weight} ${size}px Inter, system-ui, sans-serif`;
  g.fillStyle = color;
  g.textAlign = align;
  g.textBaseline = "middle";
  g.fillText(s, x, y);
}

function avatarDraw(g: CanvasRenderingContext2D, cx: number, cy: number, ar: number, p: KitPalette, hue = 0): void {
  g.save();
  g.beginPath();
  g.arc(cx, cy, ar, 0, TAU);
  g.closePath();
  const grd = g.createLinearGradient(cx - ar, cy - ar, cx + ar, cy + ar);
  grd.addColorStop(0, rgba(mixc(p.accent, p.glow, hue), 1));
  grd.addColorStop(1, rgba(mixc(p.accent, p.base, 0.6), 1));
  g.fillStyle = grd;
  g.fill();
  g.clip();
  g.fillStyle = rgba(mixc(p.dark, p.base, 0.2), 0.85);
  g.beginPath();
  g.arc(cx, cy - ar * 0.2, ar * 0.36, 0, TAU);
  g.fill();
  g.beginPath();
  g.ellipse(cx, cy + ar * 0.8, ar * 0.66, ar * 0.5, 0, 0, TAU);
  g.fill();
  g.restore();
  g.strokeStyle = rgba(p.glow, 0.9);
  g.lineWidth = Math.max(2, ar * 0.08);
  g.beginPath();
  g.arc(cx, cy, ar, 0, TAU);
  g.stroke();
}

function pillDraw(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, fill: string, stroke?: string): void {
  rr(g, x, y, w, h, h / 2);
  g.fillStyle = fill;
  g.fill();
  if (stroke) {
    g.strokeStyle = stroke;
    g.lineWidth = Math.max(1.5, h * 0.06);
    g.stroke();
  }
}

function toggleDraw(g: CanvasRenderingContext2D, x: number, cy: number, h: number, on: boolean, p: KitPalette): number {
  const tw = h * 1.9;
  pillDraw(g, x, cy - h / 2, tw, h, on ? rgba(p.accent, 0.9) : rgba(shade(p.dark, 1.6), 0.95), rgba(p.glow, 0.45));
  g.fillStyle = "#f4f7ff";
  g.beginPath();
  g.arc(on ? x + tw - h / 2 : x + h / 2, cy, h * 0.36, 0, TAU);
  g.fill();
  return x + tw;
}

function sliderDraw(g: CanvasRenderingContext2D, x: number, cy: number, w: number, v: number, p: KitPalette, th: number): number {
  g.lineCap = "round";
  g.lineWidth = th;
  g.strokeStyle = rgba(mixc(p.base, WHITE, 0.5), 0.3);
  g.beginPath();
  g.moveTo(x, cy);
  g.lineTo(x + w, cy);
  g.stroke();
  g.strokeStyle = rgba(p.accent, 0.95);
  g.beginPath();
  g.moveTo(x, cy);
  g.lineTo(x + w * v, cy);
  g.stroke();
  g.fillStyle = "#ffffff";
  g.beginPath();
  g.arc(x + w * v, cy, th * 1.5, 0, TAU);
  g.fill();
  g.strokeStyle = rgba(p.glow, 0.9);
  g.lineWidth = th * 0.5;
  g.stroke();
  return x + w;
}

function buttonDraw(g: CanvasRenderingContext2D, x: number, cy: number, h: number, label: string, p: KitPalette, primary: boolean): number {
  g.font = `700 ${Math.round(h * 0.46)}px Inter, system-ui, sans-serif`;
  const w = g.measureText(label).width + h * 1.1;
  if (primary) {
    const grd = g.createLinearGradient(x, cy - h / 2, x, cy + h / 2);
    grd.addColorStop(0, rgba(mixc(p.accent, WHITE, 0.25), 1));
    grd.addColorStop(1, rgba(p.accent, 1));
    rr(g, x, cy - h / 2, w, h, h * 0.32);
    g.fillStyle = grd;
    g.fill();
    text(g, label, x + w / 2, cy + 1, Math.round(h * 0.46), rgba(p.dark, 0.95), 700, "center");
  } else {
    rr(g, x, cy - h / 2, w, h, h * 0.32);
    g.strokeStyle = rgba(p.glow, 0.7);
    g.lineWidth = Math.max(1.5, h * 0.06);
    g.stroke();
    text(g, label, x + w / 2, cy + 1, Math.round(h * 0.46), rgba(mixc(p.glow, WHITE, 0.4), 0.95), 700, "center");
  }
  return x + w;
}

/** A glowing sparkline with a soft filled area. */
function sparkDraw(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, p: KitPalette, rand: () => number, n = 28): void {
  const ys: number[] = [];
  let v = 0.4 + rand() * 0.2;
  for (let i = 0; i < n; i++) {
    v += (rand() - 0.42) * 0.16;
    v = Math.min(0.95, Math.max(0.08, v));
    ys.push(v);
  }
  const px = (i: number) => x + (i / (n - 1)) * w;
  const py = (i: number) => y + h - ys[i] * h;
  const fill = g.createLinearGradient(0, y, 0, y + h);
  fill.addColorStop(0, rgba(p.glow, 0.42));
  fill.addColorStop(1, rgba(p.glow, 0));
  g.beginPath();
  g.moveTo(px(0), y + h);
  for (let i = 0; i < n; i++) g.lineTo(px(i), py(i));
  g.lineTo(px(n - 1), y + h);
  g.closePath();
  g.fillStyle = fill;
  g.fill();
  g.save();
  g.shadowColor = rgba(p.glow, 1);
  g.shadowBlur = h * 0.12;
  g.strokeStyle = rgba(mixc(p.glow, WHITE, 0.3), 1);
  g.lineWidth = Math.max(2, h * 0.035);
  g.lineJoin = "round";
  g.beginPath();
  for (let i = 0; i < n; i++) (i ? g.lineTo(px(i), py(i)) : g.moveTo(px(i), py(i)));
  g.stroke();
  g.restore();
  g.fillStyle = "#ffffff";
  g.beginPath();
  g.arc(px(n - 1), py(n - 1), Math.max(3, h * 0.045), 0, TAU);
  g.fill();
}

const WORDS = ["Deploy", "Run", "Ship", "Sync", "Build", "Merge", "Plan", "Test", "Save", "Share"];

/** A wide interface strip — the front of one ui-tower floor. */
function drawUiStrip(g: CanvasRenderingContext2D, w: number, h: number, p: KitPalette, rand: () => number): void {
  const bg = g.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, rgba(mixc(p.dark, p.base, 0.4), 1));
  bg.addColorStop(1, rgba(p.dark, 1));
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  g.strokeStyle = rgba(p.glow, 0.6);
  g.lineWidth = 3;
  rr(g, 3, 3, w - 6, h - 6, h * 0.18);
  g.stroke();
  const cy = h / 2;
  let x = h * 0.24;
  const ar = h * 0.3;
  avatarDraw(g, x + ar, cy, ar, p, rand());
  x += ar * 2 + h * 0.22;
  g.fillStyle = rgba(mixc(p.base, WHITE, 0.82), 0.92);
  rr(g, x, cy - h * 0.2, h * (1.1 + rand()), h * 0.13, h * 0.06);
  g.fill();
  g.fillStyle = rgba(mixc(p.base, WHITE, 0.5), 0.55);
  rr(g, x, cy + h * 0.07, h * (0.7 + rand() * 0.8), h * 0.1, h * 0.05);
  g.fill();
  x += h * 2.5;
  let guard = 0;
  while (x < w - h * 2.2 && guard++ < 12) {
    const k = rand();
    if (k < 0.3) x = buttonDraw(g, x, cy, h * 0.42, WORDS[Math.floor(rand() * WORDS.length)], p, rand() < 0.5);
    else if (k < 0.55) x = toggleDraw(g, x, cy, h * 0.34, rand() < 0.6, p);
    else if (k < 0.8) x = sliderDraw(g, x, cy, h * (1.2 + rand()), 0.2 + rand() * 0.7, p, h * 0.06);
    else {
      sparkDraw(g, x, cy - h * 0.28, h * 1.6, h * 0.56, p, rand, 14);
      x += h * 1.6;
    }
    x += h * 0.35;
  }
  // status dots at the far end
  for (let i = 0; i < 3; i++) {
    g.fillStyle = i === 0 ? rgba(p.glow, 1) : rgba(mixc(p.base, WHITE, 0.4), 0.5);
    g.beginPath();
    g.arc(w - h * 0.3 - i * h * 0.22, cy, h * 0.06, 0, TAU);
    g.fill();
  }
}

/** A full interface card: header, profile, chart, stats, a dock for the 3D buttons. */
function drawPanel(g: CanvasRenderingContext2D, w: number, h: number, p: KitPalette, label: string, rand: () => number): void {
  const s = w / 1024;
  const bg = g.createLinearGradient(0, 0, w * 0.3, h);
  bg.addColorStop(0, rgba(mixc(p.dark, p.base, 0.32), 1));
  bg.addColorStop(1, rgba(p.dark, 1));
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  // header
  g.fillStyle = rgba(mixc(p.base, p.dark, 0.35), 0.8);
  g.fillRect(0, 0, w, h * 0.13);
  g.fillStyle = rgba(p.glow, 0.85);
  g.fillRect(0, h * 0.13 - 3 * s, w, 3 * s);
  for (let i = 0; i < 3; i++) {
    g.fillStyle = i === 0 ? rgba(warmRed(p), 0.95) : i === 1 ? rgba(goldOf(p), 0.95) : rgba(p.accent, 0.95);
    g.beginPath();
    g.arc(36 * s + i * 30 * s, h * 0.065, 9 * s, 0, TAU);
    g.fill();
  }
  text(g, label, 140 * s, h * 0.066, Math.round(40 * s), rgba(mixc(p.base, WHITE, 0.9), 1), 700);
  buttonDraw(g, w - 190 * s, h * 0.066, 44 * s, "Live", p, true);
  // profile column
  avatarDraw(g, 120 * s, h * 0.3, 62 * s, p, 0.3);
  g.fillStyle = rgba(mixc(p.base, WHITE, 0.85), 0.95);
  rr(g, 40 * s, h * 0.45, 170 * s, 16 * s, 8 * s);
  g.fill();
  g.fillStyle = rgba(mixc(p.base, WHITE, 0.5), 0.5);
  rr(g, 40 * s, h * 0.45 + 30 * s, 120 * s, 12 * s, 6 * s);
  g.fill();
  for (let i = 0; i < 3; i++) {
    const y = h * 0.58 + i * 44 * s;
    g.fillStyle = rgba(i === 0 ? p.accent : p.glow, 0.85);
    rr(g, 40 * s, y, 26 * s, 26 * s, 7 * s);
    g.fill();
    g.fillStyle = rgba(mixc(p.base, WHITE, 0.6), 0.55);
    rr(g, 80 * s, y + 7 * s, (90 + rand() * 120) * s, 12 * s, 6 * s);
    g.fill();
  }
  // chart well
  const cx = 300 * s;
  const cy = h * 0.19;
  const cw = 680 * s;
  const ch = h * 0.38;
  g.fillStyle = rgba(shade(p.dark, 0.6), 0.6);
  rr(g, cx - 16 * s, cy - 12 * s, cw + 32 * s, ch + 24 * s, 18 * s);
  g.fill();
  g.strokeStyle = rgba(mixc(p.base, WHITE, 0.4), 0.12);
  g.lineWidth = 1.5 * s;
  for (let i = 1; i < 4; i++) {
    g.beginPath();
    g.moveTo(cx, cy + (ch * i) / 4);
    g.lineTo(cx + cw, cy + (ch * i) / 4);
    g.stroke();
  }
  sparkDraw(g, cx, cy, cw, ch, p, rand, 34);
  // stat row
  const stats = ["+12.4%", "98.1", "3.2k"];
  for (let i = 0; i < 3; i++) {
    const x = cx + i * 230 * s;
    text(g, stats[i], x, h * 0.66, Math.round(38 * s), rgba(i === 0 ? p.accent : mixc(p.base, WHITE, 0.9), 1), 700);
    g.fillStyle = rgba(mixc(p.base, WHITE, 0.5), 0.45);
    rr(g, x, h * 0.66 + 26 * s, 110 * s, 9 * s, 4 * s);
    g.fill();
  }
  // the dock the 3D buttons and toggles sit in
  g.fillStyle = rgba(shade(p.dark, 0.7), 0.75);
  rr(g, 30 * s, h * 0.74, w - 60 * s, h * 0.2, 22 * s);
  g.fill();
  g.strokeStyle = rgba(p.glow, 0.25);
  g.lineWidth = 2 * s;
  g.stroke();
}

// ------------------------------------------------------------- ui-tower --

const uiTower: Builder = (o) => {
  const p = o.palette;
  const q = o.quality;
  const rand = rng(o.seed || 0.37);
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  // Foundation: lacquer plinth, metal band, a glowing blueprint grid on top.
  const plinth = mesh(rounded(1.02, 0.06, 0.66, 0.03, 3), lacquer(shade(p.dark, 1.25), 0.4));
  plinth.position.y = 0.03;
  body.add(plinth);
  const band = mesh(rounded(1.05, 0.014, 0.69, 0.007, 2), metal(mixc(p.accent, WHITE, 0.25), 0.25));
  band.position.y = 0.062;
  body.add(band);
  const gridTex = canvasTexture(512, 320, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = rgba(p.glow, 0.5);
    g.lineWidth = 1;
    for (let x = 0; x <= w; x += 32) {
      g.beginPath();
      g.moveTo(x + 0.5, 0);
      g.lineTo(x + 0.5, h);
      g.stroke();
    }
    for (let y = 0; y <= h; y += 32) {
      g.beginPath();
      g.moveTo(0, y + 0.5);
      g.lineTo(w, y + 0.5);
      g.stroke();
    }
    g.strokeStyle = rgba(p.glow, 0.95);
    g.lineWidth = 3;
    rr(g, 8, 8, w - 16, h - 16, 18);
    g.stroke();
  });
  const gridMat = beam(p.glow, 0.5);
  gridMat.map = gridTex;
  const grid = mesh(new THREE.PlaneGeometry(0.96, 0.6), gridMat, NS);
  grid.rotation.x = -Math.PI / 2;
  grid.position.y = 0.0705;
  body.add(grid);
  const footGlow = glow(p.glow, 1.6);
  const foot = mesh(new THREE.BoxGeometry(0.92, 0.008, 0.008), footGlow, NS);
  foot.position.set(0, 0.03, 0.333);
  body.add(foot);

  interface Floor {
    g: THREE.Group;
    ghost: THREE.LineSegments;
    ghostMat: THREE.LineBasicMaterial;
    edge: THREE.MeshStandardMaterial;
    screen: THREE.MeshStandardMaterial;
    baseY: number;
    baseX: number;
    on: boolean;
    drop: number;
    vel: number;
    squash: number;
  }
  const N = 6;
  const y0 = 0.071;
  const pitch = 0.142;
  const floors: Floor[] = [];
  const glowC = p.glow.clone();
  const redC = warmRed(p);
  const knobGeo = new THREE.SphereGeometry(0.012, seg(q, 20), seg(q, 14));
  let topD = 0.4;
  let topW = 0.6;
  let topFloor: THREE.Group | null = null;
  for (let i = 0; i < N; i++) {
    const w = 0.9 - i * 0.048 + (rand() - 0.5) * 0.05;
    const d = 0.56 - i * 0.034 + (rand() - 0.5) * 0.04;
    const g = new THREE.Group();
    const baseY = y0 + i * pitch + 0.004;
    const baseX = (rand() - 0.5) * 0.07;
    g.position.set(baseX, baseY, (rand() - 0.5) * 0.05);
    g.rotation.y = (rand() - 0.5) * 0.26;
    body.add(g);

    const core = mesh(rounded(w * 0.94, 0.088, d * 0.94, 0.022, 2), lacquer(i % 2 ? p.base : mixc(p.base, p.dark, 0.35), 0.32));
    core.position.y = 0.044;
    g.add(core);
    const cap = mesh(rounded(w, 0.024, d, 0.012, 1), glass(mixc(p.glow, WHITE, 0.5), 0.3), NC);
    cap.position.y = 0.102;
    g.add(cap);
    const edge = glow(p.glow, 1.8);
    const fb = new THREE.BoxGeometry(w * 0.98, 0.006, 0.006);
    const sb = new THREE.BoxGeometry(0.006, 0.006, d * 0.98);
    for (const sgn of [-1, 1]) {
      const e1 = mesh(fb, edge, NS);
      e1.position.set(0, 0.0905, sgn * d * 0.49);
      g.add(e1);
      const e2 = mesh(sb, edge, NS);
      e2.position.set(sgn * w * 0.49, 0.0905, 0);
      g.add(e2);
    }
    const tex = canvasTexture(1024, 136, (cg, cw, ch) => drawUiStrip(cg, cw, ch, p, rand));
    const screen = screenMat(tex, 1.1);
    const front = mesh(new THREE.PlaneGeometry(w * 0.86, 0.064), screen, NS);
    front.position.set(0, 0.046, d * 0.47 + 0.0025);
    g.add(front);
    const sideTex = tex.clone();
    sideTex.repeat.set(0.55, 1);
    sideTex.offset.set(0.45, 0);
    sideTex.needsUpdate = true;
    const sideMat = screenMat(sideTex, 1.1);
    const side = mesh(new THREE.PlaneGeometry(d * 0.8, 0.064), sideMat, NS);
    side.rotation.y = Math.PI / 2;
    side.position.set(w * 0.47 + 0.0025, 0.046, 0);
    g.add(side);

    // Small inset controls on the glass deck, near the front where they peek out.
    const topY = 0.114;
    const pick = Math.floor(rand() * 4);
    if (pick === 0 || pick === 2) {
      const track = mesh(rounded(0.07, 0.016, 0.032, 0.008, 1), lacquer(p.dark, 0.3));
      track.position.set(-w * 0.32, topY + 0.008, d * 0.32);
      g.add(track);
      const knob = mesh(knobGeo, glow(p.accent, 1.8), NC);
      knob.position.set(-w * 0.32 + 0.018, topY + 0.016, d * 0.32);
      g.add(knob);
    }
    if (pick === 1 || pick === 2) {
      const btnGeo = rounded(0.05, 0.012, 0.026, 0.006, 1);
      const btnMat = lacquer(p.accent, 0.3);
      for (let b = 0; b < 3; b++) {
        const btn = mesh(btnGeo, btnMat);
        btn.position.set(w * 0.12 + b * 0.062, topY + 0.006, d * 0.36);
        g.add(btn);
      }
    }
    if (pick === 3 || pick === 0) {
      const trk = mesh(new THREE.BoxGeometry(0.16, 0.004, 0.008), glow(p.glow, 1), NS);
      trk.position.set(w * 0.18, topY + 0.002, d * 0.28);
      g.add(trk);
      const sk = mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.014, seg(q, 20)), metal(mixc(p.base, WHITE, 0.6), 0.2));
      sk.position.set(w * 0.18 + (rand() - 0.5) * 0.12, topY + 0.007, d * 0.28);
      g.add(sk);
    }
    if (pick === 1 || pick === 3) {
      const avTex = canvasTexture(128, 128, (cg, cw) => avatarDraw(cg, cw / 2, cw / 2, cw * 0.46, p, rand()));
      const disc = mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.008, seg(q, 28)), [lacquer(p.dark), screenMat(avTex, 0.9), lacquer(p.dark)]);
      disc.position.set(-w * 0.1, topY + 0.004, d * 0.3);
      g.add(disc);
    }

    const ghostGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(w, 0.114, d));
    const ghostMat = lineMat(p.glow, 0.25);
    const ghost = new THREE.LineSegments(ghostGeo, ghostMat);
    ghost.position.set(g.position.x, baseY + 0.057, g.position.z);
    ghost.rotation.y = g.rotation.y;
    body.add(ghost);

    floors.push({ g, ghost, ghostMat, edge, screen, baseY, baseX, on: true, drop: 0, vel: 0, squash: 0 });
    if (i === N - 1) {
      topD = d;
      topW = w;
      topFloor = g;
    }
  }

  // Crown on the top floor: a label sign and an antenna with a beacon.
  const tipMat = glow(p.accent, 2.4);
  if (topFloor) {
    const sign = mesh(rounded(0.4, 0.1, 0.03, 0.014, 2), lacquer(p.dark, 0.3));
    sign.position.set(0, 0.114 + 0.06, topD * 0.12);
    topFloor.add(sign);
    const lt = labelTexture((o.label ?? "JARVIS").toUpperCase(), { fg: css(mixc(p.glow, WHITE, 0.35)), bg: null, w: 512, h: 128, weight: 700 });
    const lbl = mesh(new THREE.PlaneGeometry(0.37, 0.085), hot(0xffffff, false, 1), NS);
    (lbl.material as THREE.MeshBasicMaterial).map = lt;
    (lbl.material as THREE.MeshBasicMaterial).transparent = true;
    lbl.position.set(0, 0.114 + 0.06, topD * 0.12 + 0.0158);
    topFloor.add(lbl);
    const mast = mesh(new THREE.CylinderGeometry(0.005, 0.008, 0.2, seg(q, 12)), metal(mixc(p.base, WHITE, 0.5), 0.25));
    mast.position.set(topW * 0.3, 0.114 + 0.1, -topD * 0.2);
    topFloor.add(mast);
    const tip = mesh(new THREE.SphereGeometry(0.013, seg(q, 16), seg(q, 12)), tipMat, NC);
    tip.position.set(topW * 0.3, 0.114 + 0.205, -topD * 0.2);
    topFloor.add(tip);
  }

  const kick = new Kick();
  let pokeFloors = 0;
  let want = N;
  const faultIdx = Math.floor(N * 0.55);
  return kitObject(root, {
    footprint: 0.58,
    height: 1.12,
    anchors: {
      front: new THREE.Vector3(0, 0, 0.62),
      top: new THREE.Vector3(0, 1.0, 0),
      focus: new THREE.Vector3(0, 0.5, 0.3),
      handle: new THREE.Vector3(0, 0.1, 0.36),
    },
    update(ctx) {
      const dt = Math.min(ctx.dt, 0.05);
      const k = kick.step(dt);
      idle(body, o.behavior, ctx, 0.5);
      const gm = glowMul(o.behavior, ctx);
      const prog = o.behavior === "assemble" || ctx.progress > 0.001 ? clamp01(ctx.progress) : 1;
      want = Math.min(N, Math.max(Math.floor(prog * N + 1e-4), pokeFloors));
      const fIdx = Math.max(0, Math.min(want - 1, faultIdx));
      for (let i = 0; i < N; i++) {
        const fl = floors[i];
        const should = i < want;
        if (should && !fl.on) {
          fl.on = true;
          fl.drop = ctx.reduced ? 0.1 : 0.42;
          fl.vel = 0;
          fl.g.visible = true;
        } else if (!should && fl.on) {
          fl.on = false;
          fl.g.visible = false;
        }
        if (fl.on) {
          if (ctx.reduced) fl.drop = damp(fl.drop, 0, 5, dt);
          else if (fl.drop > 0 || fl.vel !== 0) {
            fl.vel -= 3.6 * dt;
            fl.drop += fl.vel * dt;
            if (fl.drop <= 0) {
              fl.drop = 0;
              fl.squash = Math.min(1, Math.abs(fl.vel) * 0.6);
              fl.vel = Math.abs(fl.vel) > 0.12 ? -fl.vel * 0.32 : 0;
            }
          }
          fl.squash *= Math.exp(-9 * dt);
          fl.g.position.y = fl.baseY + fl.drop;
          fl.g.scale.set(1 + fl.squash * 0.05, 1 - fl.squash * 0.14, 1 + fl.squash * 0.05);
          const landing = fl.drop > 0.002 ? 1.7 : 1;
          let inten = (1.3 + ctx.focus * 1.3 + k * 1.6) * gm * landing;
          let tilt = 0;
          fl.edge.emissive.copy(glowC);
          fl.screen.emissiveIntensity = (0.95 + ctx.focus * 0.5 + ctx.audio * 0.3) * gm;
          if (i === fIdx && ctx.fault > 0.001) {
            const fl2 = faultFlick(ctx.t, ctx.fault);
            tilt = ctx.fault * 0.1 + (ctx.reduced ? 0 : Math.sin(ctx.t * 31) * 0.012 * ctx.fault);
            fl.edge.emissive.lerp(redC, ctx.fault);
            inten *= 1 - fl2 * 0.85;
            fl.screen.emissiveIntensity *= 1 - fl2 * 0.9;
            fl.g.position.x = fl.baseX + ctx.fault * 0.03;
          } else fl.g.position.x = fl.baseX;
          fl.g.rotation.z = tilt;
          fl.edge.emissiveIntensity = inten;
        }
        const gTarget = fl.on ? 0 : 0.2 + 0.08 * Math.sin(ctx.t * 2 + i);
        fl.ghostMat.opacity = damp(fl.ghostMat.opacity, gTarget, 6, dt);
        fl.ghost.visible = fl.ghostMat.opacity > 0.01;
      }
      footGlow.emissiveIntensity = (1.2 + ctx.focus + k) * gm;
      gridMat.opacity = 0.35 + 0.25 * ctx.focus + (want < N ? 0.2 : 0);
      tipMat.emissiveIntensity = (Math.sin(ctx.t * 3) > 0.6 ? 3 : 0.8) + k * 2;
    },
    poke(action: ActionKind, strength: number) {
      kick.hit(0.5 + strength * 0.6);
      if (action === "assemble" || action === "carry" || action === "push") pokeFloors = Math.min(N, want + 1);
    },
  });
};

// ------------------------------------------------------------- ui-panel --

const uiPanel: Builder = (o) => {
  const p = o.palette;
  const q = o.quality;
  const rand = rng(o.seed || 0.21);
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  // Hover base: lathe dish, metal rim, glow ring, emitter and a faint light cone.
  const basePts = [v2(0, 0), v2(0.3, 0), v2(0.312, 0.012), v2(0.3, 0.03), v2(0.25, 0.046), v2(0, 0.046)];
  const base = mesh(new THREE.LatheGeometry(basePts, seg(q, 56)), lacquer(shade(p.dark, 1.3), 0.35));
  body.add(base);
  const rim = mesh(new THREE.TorusGeometry(0.306, 0.007, 8, seg(q, 64)), metal(mixc(p.accent, WHITE, 0.2), 0.22));
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.014;
  body.add(rim);
  const ringMat = glow(p.glow, 2);
  const ring = mesh(new THREE.TorusGeometry(0.21, 0.005, 6, seg(q, 64)), ringMat, NS);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.047;
  body.add(ring);
  const emitMat = beam(p.glow, 0.45);
  const emitter = mesh(new THREE.CircleGeometry(0.16, seg(q, 48)), emitMat, NS);
  emitter.rotation.x = -Math.PI / 2;
  emitter.position.y = 0.0475;
  body.add(emitter);
  const coneMat = beam(p.glow, 0.07);
  const cone = mesh(new THREE.CylinderGeometry(0.4, 0.16, 0.26, seg(q, 48), 1, true), coneMat, NS);
  cone.position.y = 0.047 + 0.13;
  body.add(cone);

  // The card.
  const W = 1.0;
  const H = 0.62;
  const panel = new THREE.Group();
  panel.position.y = 0.64;
  panel.rotation.x = -0.06;
  body.add(panel);
  const housing = mesh(rounded(W + 0.04, H + 0.04, 0.05, 0.045, 3), lacquer(p.dark, 0.3));
  housing.position.z = -0.012;
  panel.add(housing);
  const rimP = mesh(rounded(W + 0.075, H + 0.075, 0.022, 0.055, 3), metal(mixc(p.accent, WHITE, 0.15), 0.22));
  rimP.position.z = -0.03;
  panel.add(rimP);
  const backPlate = mesh(rounded(W * 0.52, H * 0.42, 0.024, 0.02, 2), lacquer(p.base, 0.3));
  backPlate.position.z = -0.048;
  panel.add(backPlate);
  const ventMat = glow(p.glow, 1.2);
  for (let i = 0; i < 5; i++) {
    const vent = mesh(new THREE.BoxGeometry(W * 0.36, 0.006, 0.004), ventMat, NS);
    vent.position.set(0, -0.06 + i * 0.03, -0.061);
    panel.add(vent);
  }
  const tex = canvasTexture(1024, 640, (g, w, h) => drawPanel(g, w, h, p, o.label ?? "Control", rand));
  const scr = screenMat(tex, 1.1);
  const screen = mesh(new THREE.PlaneGeometry(W - 0.02, H - 0.02), scr, NS);
  screen.position.z = 0.0135;
  panel.add(screen);
  const front = mesh(rounded(W, H, 0.012, 0.04, 3), glass(mixc(p.glow, WHITE, 0.6), 0.12), NS);
  front.position.z = 0.022;
  panel.add(front);

  // Physical controls in the dock: four buttons, two toggles, a slider.
  const btnGeo = rounded(0.12, 0.046, 0.022, 0.02, 2);
  const btnMats: THREE.MeshStandardMaterial[] = [];
  for (let i = 0; i < 4; i++) {
    const m = std(mixc(p.accent, p.dark, 0.35), { emissive: p.accent, emissiveIntensity: 0.4, rough: 0.3 });
    btnMats.push(m);
    const b = mesh(btnGeo, m);
    b.position.set(-0.37 + i * 0.145, -0.2, 0.036);
    panel.add(b);
  }
  const knobs: THREE.Mesh[] = [];
  const toggleOn = [true, false];
  const knobGeo = new THREE.SphereGeometry(0.016, seg(q, 24), seg(q, 16));
  const knobMat = glow(p.glow, 2);
  const trackGeo = rounded(0.1, 0.044, 0.02, 0.022, 2);
  const trackMat = lacquer(shade(p.dark, 1.5), 0.3);
  for (let i = 0; i < 2; i++) {
    const tr = mesh(trackGeo, trackMat);
    tr.position.set(0.25 + i * 0.13, -0.2, 0.034);
    panel.add(tr);
    const kn = mesh(knobGeo, knobMat, NC);
    kn.position.set(0.25 + i * 0.13 + (toggleOn[i] ? 0.026 : -0.026), -0.2, 0.05);
    panel.add(kn);
    knobs.push(kn);
  }
  const strk = mesh(new THREE.BoxGeometry(0.3, 0.007, 0.007), glow(p.glow, 1), NS);
  strk.position.set(0.2, -0.09, 0.03);
  panel.add(strk);
  const sKnob = mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.016, seg(q, 24)), metal(mixc(p.base, WHITE, 0.6), 0.2));
  sKnob.rotation.x = Math.PI / 2;
  sKnob.position.set(0.2, -0.09, 0.036);
  panel.add(sKnob);

  const kick = new Kick();
  let age = 99;
  let flip = 0;
  return kitObject(root, {
    footprint: 0.32,
    height: 1.0,
    anchors: {
      front: new THREE.Vector3(0, 0, 0.56),
      top: new THREE.Vector3(0, 0.98, 0),
      focus: new THREE.Vector3(0, 0.64, 0.06),
      handle: new THREE.Vector3(-0.15, 0.44, 0.08),
    },
    update(ctx) {
      const dt = Math.min(ctx.dt, 0.05);
      const k = kick.step(dt, 1.6);
      age += dt;
      const amp = ctx.reduced ? 0.3 : 1;
      idle(body, o.behavior === "float" ? undefined : o.behavior, ctx, 0.6);
      panel.position.y = 0.64 + Math.sin(ctx.t * 0.9) * 0.018 * amp;
      panel.rotation.y = Math.sin(ctx.t * 0.4) * 0.05 * amp;
      const gm = glowMul(o.behavior, ctx);
      const ff = faultFlick(ctx.t, ctx.fault);
      scr.emissiveIntensity = (0.9 + ctx.focus * 0.6 + ctx.audio * 0.4 + k * 0.4) * gm * (1 - ff * 0.75);
      tex.offset.x = ctx.fault > 0.01 && !ctx.reduced ? (hash(Math.floor(ctx.t * 20)) - 0.5) * 0.02 * ctx.fault : 0;
      for (let i = 0; i < 4; i++) {
        const wv = age * 9 - i * 1.3;
        const lit = wv > -1 ? k * gauss(wv, 2) : 0;
        btnMats[i].emissiveIntensity = 0.35 + ctx.focus * 0.45 + 3 * lit + (o.behavior === "pulse" ? 0.2 * Math.sin(ctx.t * 2 + i) : 0);
      }
      for (let i = 0; i < 2; i++) {
        const tx = 0.25 + i * 0.13 + (toggleOn[i] ? 0.026 : -0.026);
        knobs[i].position.x = damp(knobs[i].position.x, tx, 14, dt);
      }
      knobMat.emissiveIntensity = (1.6 + ctx.focus) * gm;
      sKnob.position.x = 0.2 + Math.sin(ctx.t * 0.5 * amp) * 0.09 + ctx.audio * 0.04;
      ringMat.emissiveIntensity = (1.6 + Math.sin(ctx.t * 2) * 0.3 + ctx.focus + k) * gm;
      coneMat.opacity = 0.05 + 0.06 * ctx.focus + 0.05 * k;
      emitMat.opacity = 0.3 + 0.25 * ctx.focus;
    },
    poke(_action: ActionKind, strength: number) {
      kick.hit(0.6 + strength * 0.6);
      age = 0;
      toggleOn[flip % 2] = !toggleOn[flip % 2];
      flip++;
    },
  });
};

// ----------------------------------------------------------- node-graph --

const nodeGraph: Builder = (o) => {
  const p = o.palette;
  const q = o.quality;
  const rand = rng(o.seed || 0.53);
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  // Hexagonal plinth with a metal lip and a faint grid emitter.
  const plinth = mesh(new THREE.CylinderGeometry(0.5, 0.54, 0.05, 6), lacquer(shade(p.dark, 1.2), 0.35));
  plinth.position.y = 0.025;
  body.add(plinth);
  const lip = mesh(new THREE.CylinderGeometry(0.505, 0.505, 0.012, 6), metal(mixc(p.accent, WHITE, 0.2), 0.25));
  lip.position.y = 0.054;
  body.add(lip);
  const padMat = beam(p.glow, 0.16);
  const pad = mesh(new THREE.CircleGeometry(0.44, 6), padMat, NS);
  pad.rotation.x = -Math.PI / 2;
  pad.position.y = 0.0605;
  body.add(pad);

  // Nodes, spread through the volume.
  const n = 8 + Math.floor(rand() * 7);
  const pos: THREE.Vector3[] = [];
  let tries = 0;
  while (pos.length < n && tries++ < 600) {
    const c = new THREE.Vector3((rand() - 0.5) * 0.96, 0.2 + rand() * 0.76, (rand() - 0.5) * 0.62);
    let ok = true;
    for (const e of pos) if (e.distanceTo(c) < (tries < 400 ? 0.21 : 0.15)) ok = false;
    if (ok) pos.push(c);
  }
  const nn = pos.length;
  const coreMats: THREE.MeshStandardMaterial[] = [];
  const rings: THREE.Mesh[] = [];
  const ringSpeed: number[] = [];
  const nodeR: number[] = [];
  const coreGeo = new THREE.SphereGeometry(1, seg(q, 16), seg(q, 12));
  const shellGeo = new THREE.SphereGeometry(1, seg(q, 12), seg(q, 8));
  const ringGeo = new THREE.TorusGeometry(1, 0.06, 6, seg(q, 24));
  const ringMat = metal(mixc(p.accent, WHITE, 0.3), 0.22);
  const shellMat = glass(mixc(p.glow, WHITE, 0.5), 0.2);
  const nodes: THREE.Group[] = [];
  for (let i = 0; i < nn; i++) {
    const g = new THREE.Group();
    g.position.copy(pos[i]);
    body.add(g);
    const r = 0.026 + rand() * 0.024;
    nodeR.push(r);
    const cm = glow(p.glow, 1.6);
    coreMats.push(cm);
    const core = mesh(coreGeo, cm, NC);
    core.scale.setScalar(r);
    g.add(core);
    const shell = mesh(shellGeo, shellMat, NS);
    shell.scale.setScalar(r * 1.55);
    g.add(shell);
    const ring = mesh(ringGeo, ringMat);
    ring.scale.setScalar(r * 2.1);
    ring.rotation.set(rand() * Math.PI, rand() * Math.PI, 0);
    g.add(ring);
    rings.push(ring);
    ringSpeed.push((rand() - 0.5) * 1.6);
    nodes.push(g);
  }

  // Edges: a spanning tree (always lit), then dormant extras the agent lights.
  const ea: number[] = [];
  const eb: number[] = [];
  const has = (a: number, b: number) => {
    for (let i = 0; i < ea.length; i++) if ((ea[i] === a && eb[i] === b) || (ea[i] === b && eb[i] === a)) return true;
    return false;
  };
  const inTree = [true];
  for (let i = 1; i < nn; i++) inTree.push(false);
  for (let added = 1; added < nn; added++) {
    let best = Infinity;
    let ba = 0;
    let bb = 0;
    for (let a = 0; a < nn; a++) {
      if (!inTree[a]) continue;
      for (let b = 0; b < nn; b++) {
        if (inTree[b]) continue;
        const d = pos[a].distanceTo(pos[b]);
        if (d < best) {
          best = d;
          ba = a;
          bb = b;
        }
      }
    }
    inTree[bb] = true;
    ea.push(ba);
    eb.push(bb);
  }
  const treeCount = ea.length;
  for (let a = 0; a < nn && ea.length < treeCount + nn; a++) {
    let best = Infinity;
    let bb = -1;
    for (let b = 0; b < nn; b++) {
      if (b === a || has(a, b)) continue;
      const d = pos[a].distanceTo(pos[b]);
      if (d < best) {
        best = d;
        bb = b;
      }
    }
    if (bb >= 0 && best < 0.6) {
      ea.push(a);
      eb.push(bb);
    }
  }
  const ne = ea.length;
  const dormant = ne - treeCount;
  const adj: number[][] = [];
  for (let i = 0; i < nn; i++) adj.push([]);
  for (let e = 0; e < ne; e++) {
    adj[ea[e]].push(e);
    adj[eb[e]].push(e);
  }

  const cylGeo = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true);
  const ghostEdges = new THREE.InstancedMesh(cylGeo, hot(p.glow, true, 0.14), ne);
  for (let e = 0; e < ne; e++) ghostEdges.setMatrixAt(e, segMatrix(_m, pos[ea[e]], pos[eb[e]], 0.0035));
  ghostEdges.computeBoundingSphere();
  body.add(ghostEdges);
  const litEdges = new THREE.InstancedMesh(cylGeo, hot(0xffffff), ne);
  litEdges.frustumCulled = false;
  body.add(litEdges);
  const grow = new Float32Array(ne);
  for (let e = 0; e < treeCount; e++) grow[e] = 1;
  const edgeC = mixc(p.glow, WHITE, 0.15).multiplyScalar(1.6);
  for (let e = 0; e < ne; e++) litEdges.setColorAt(e, edgeC);

  // Pulses of light running along lit edges.
  const P = q === "high" ? 22 : 14;
  const pulses = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), hot(mixc(p.glow, WHITE, 0.4).multiplyScalar(2.2), true, 1), P);
  pulses.frustumCulled = false;
  body.add(pulses);
  const pe = new Int16Array(P);
  const pu = new Float32Array(P);
  const pdir = new Int8Array(P);
  const pspd = new Float32Array(P);
  for (let i = 0; i < P; i++) {
    pe[i] = Math.floor(rand() * treeCount);
    pu[i] = rand();
    pdir[i] = rand() < 0.5 ? 1 : -1;
    pspd[i] = 0.5 + rand() * 0.6;
  }
  const flash = new Float32Array(nn);
  const faultNode = Math.floor(rand() * nn);
  const glowC = p.glow.clone();
  const redC = warmRed(p);

  const kick = new Kick();
  let pokeEdges = 0;
  let litCount = treeCount;
  let pick = 1;
  return kitObject(root, {
    footprint: 0.54,
    height: 1.02,
    anchors: {
      front: new THREE.Vector3(0, 0, 0.62),
      top: new THREE.Vector3(0, 1.0, 0),
      focus: new THREE.Vector3(0, 0.55, 0),
    },
    update(ctx) {
      const dt = Math.min(ctx.dt, 0.05);
      const k = kick.step(dt, 1.8);
      idle(body, o.behavior, ctx, 0.7);
      const gm = glowMul(o.behavior, ctx);
      const prog = o.behavior === "assemble" || ctx.progress > 0.001 ? clamp01(ctx.progress) : 1;
      litCount = treeCount + Math.min(dormant, Math.max(Math.round(prog * dormant), pokeEdges));
      // edges grow in / fade out
      for (let e = 0; e < ne; e++) {
        const target = e < litCount ? 1 : 0;
        grow[e] = ctx.reduced ? target : damp(grow[e], target, 3.5, dt);
        _a.copy(pos[ea[e]]);
        _b.copy(pos[eb[e]]).sub(_a).multiplyScalar(grow[e]).add(_a);
        segMatrix(_m, _a, _b, grow[e] > 0.002 ? 0.0055 + 0.002 * ctx.focus : 0.00001);
        litEdges.setMatrixAt(e, _m);
      }
      litEdges.instanceMatrix.needsUpdate = true;
      // pulses
      const spd = (0.35 + ctx.focus * 0.7 + busy(ctx) * 0.25 + k) * (ctx.reduced ? 0.35 : 1);
      for (let i = 0; i < P; i++) {
        let e = pe[i];
        if (grow[e] < 0.99) {
          e = Math.floor(hash(i * 7.3 + ctx.t) * litCount);
          pe[i] = e;
          pu[i] = 0;
        }
        const len = pos[ea[e]].distanceTo(pos[eb[e]]);
        pu[i] += (dt * spd * pspd[i]) / Math.max(0.08, len);
        if (pu[i] >= 1) {
          const dest = pdir[i] > 0 ? eb[e] : ea[e];
          flash[dest] = 1;
          const list = adj[dest];
          let next = e;
          for (let t = 0; t < list.length; t++) {
            const cand = list[(pick + t) % list.length];
            if (cand !== e && cand < litCount && grow[cand] > 0.99) {
              next = cand;
              break;
            }
          }
          pick = (pick * 7 + 3) % 97;
          pe[i] = next;
          pdir[i] = ea[next] === dest ? 1 : -1;
          pu[i] = 0;
          e = next;
        }
        const u = pdir[i] > 0 ? pu[i] : 1 - pu[i];
        _a.copy(pos[ea[e]]).lerp(pos[eb[e]], u);
        _s.setScalar(0.012 * (1 + ctx.focus * 0.5 + k * 0.6) * (0.6 + 0.4 * Math.sin(pu[i] * Math.PI)));
        _m.compose(_a, _q.identity(), _s);
        pulses.setMatrixAt(i, _m);
      }
      pulses.instanceMatrix.needsUpdate = true;
      // nodes
      for (let i = 0; i < nn; i++) {
        flash[i] *= Math.exp(-4 * dt);
        const m = coreMats[i];
        rings[i].rotation.z += dt * ringSpeed[i] * (ctx.reduced ? 0.3 : 1) * (1 + ctx.focus);
        if (i === faultNode && ctx.fault > 0.001) {
          const ff = faultFlick(ctx.t, ctx.fault);
          m.emissive.copy(glowC).lerp(redC, Math.min(1, ctx.fault * 1.4));
          m.emissiveIntensity = (2.2 - ff * 2) * gm;
          rings[i].rotation.x += ctx.reduced ? 0 : Math.sin(ctx.t * 40) * 0.02 * ctx.fault;
        } else {
          m.emissive.copy(glowC);
          m.emissiveIntensity = (1.3 + flash[i] * 2.4 + ctx.focus * 0.8 + ctx.audio * 0.6 + k) * gm;
        }
      }
      padMat.opacity = 0.12 + 0.12 * ctx.focus + 0.1 * k;
    },
    poke(action: ActionKind, strength: number) {
      kick.hit(0.5 + strength * 0.6);
      if (action === "assemble" || action === "touch" || action === "repair" || action === "operate") {
        pokeEdges = Math.min(dormant, litCount - treeCount + 1);
      }
      for (let i = 0; i < nn; i++) flash[i] = Math.max(flash[i], 0.5 * strength);
    },
  });
};

// ------------------------------------------------------------- terminal --

type Tok = [string, "k" | "i" | "f" | "s" | "n" | "c" | "p"];
const CODE: Tok[][] = [
  [["// plan the scene, then build it", "c"]],
  [["import", "k"], [" { ", "p"], ["world", "i"], [", ", "p"], ["agent", "i"], [" } ", "p"], ["from", "k"], [' "@jarvis/core"', "s"], [";", "p"]],
  [],
  [["export async function", "k"], [" build", "f"], ["(", "p"], ["plan", "i"], [": ", "p"], ["Plan", "f"], [") {", "p"]],
  [["  const", "k"], [" scene ", "i"], ["= ", "p"], ["await", "k"], [" world", "i"], [".", "p"], ["create", "f"], ["(", "p"], ["plan", "i"], [".", "p"], ["brief", "i"], [");", "p"]],
  [["  for", "k"], [" (", "p"], ["const", "k"], [" step ", "i"], ["of", "k"], [" plan", "i"], [".", "p"], ["steps", "i"], [") {", "p"]],
  [["    if", "k"], [" (", "p"], ["step", "i"], [".", "p"], ["risk ", "i"], ["> ", "p"], ["0.8", "n"], [") ", "p"], ["continue", "k"], [";", "p"]],
  [["    const", "k"], [" out ", "i"], ["= ", "p"], ["await", "k"], [" agent", "i"], [".", "p"], ["run", "f"], ["(", "p"], ["step", "i"], [", { ", "p"], ["retries", "i"], [": ", "p"], ["3", "n"], [" });", "p"]],
  [["    scene", "i"], [".", "p"], ["add", "f"], ["(", "p"], ["out", "i"], [".", "p"], ["mesh", "i"], [");", "p"], ["  // ship it", "c"]],
  [["  }", "p"]],
  [["  return", "k"], [" scene", "i"], [".", "p"], ["render", "f"], ["({ ", "p"], ["fps", "i"], [": ", "p"], ["60", "n"], [", ", "p"], ["hdr", "i"], [": ", "p"], ["true", "k"], [" });", "p"]],
  [["}", "p"]],
  [],
  [["const", "k"], [" memory ", "i"], ["= ", "p"], ["new", "k"], [" Map", "f"], ["<", "p"], ["string", "k"], [", ", "p"], ["Vec", "f"], [">();", "p"]],
  [["agent", "i"], [".", "p"], ["on", "f"], ["(", "p"], ['"done"', "s"], [", (", "p"], ["r", "i"], [") => ", "p"], ["log", "f"], ["(", "p"], ["`ok ${r.id}`", "s"], ["));", "p"]],
  [["await", "k"], [" deploy", "f"], ["(", "p"], ['"edge"', "s"], [", { ", "p"], ["region", "i"], [": ", "p"], ['"auto"', "s"], [" });", "p"]],
];

const terminal: Builder = (o) => {
  const p = o.palette;
  const q = o.quality;
  const rand = rng(o.seed || 0.61);
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const SW = 1.04;
  const SH = 0.62;
  const cy = 0.62;
  // Monitor: lacquer bezel, metal trim, back housing, stand.
  const bezel = mesh(rounded(SW + 0.08, SH + 0.09, 0.06, 0.04, 3), lacquer(p.dark, 0.3));
  bezel.position.set(0, cy, 0);
  body.add(bezel);
  const trim = mesh(rounded(SW + 0.1, SH + 0.11, 0.03, 0.05, 3), metal(mixc(p.accent, WHITE, 0.2), 0.24));
  trim.position.set(0, cy, -0.02);
  body.add(trim);
  const back = mesh(rounded(0.86, 0.46, 0.12, 0.06, 3), lacquer(p.base, 0.35));
  back.position.set(0, cy, -0.08);
  body.add(back);
  const neck = mesh(rounded(0.1, 0.34, 0.05, 0.02, 2), metal(mixc(p.base, WHITE, 0.45), 0.25));
  neck.position.set(0, 0.19, -0.1);
  body.add(neck);
  const footG = mesh(rounded(0.44, 0.024, 0.28, 0.012, 2), metal(mixc(p.base, WHITE, 0.45), 0.25));
  footG.position.set(0, 0.012, -0.08);
  body.add(footG);
  const ledMat = glow(p.glow, 2);
  const led = mesh(rounded(0.24, 0.008, 0.008, 0.004, 1), ledMat, NS);
  led.position.set(0, cy - SH / 2 - 0.032, 0.031);
  body.add(led);

  // Code: one tall canvas, scrolled by texture offset (no per-frame drawing).
  const TW = 1024;
  const TH = 2048;
  const LH = 32;
  const lines = TH / LH;
  const col = {
    k: rgba(mixc(p.accent, WHITE, 0.15), 1),
    i: rgba(mixc(p.base, WHITE, 0.78), 1),
    f: rgba(mixc(p.glow, WHITE, 0.2), 1),
    s: rgba(mixc(p.glow, new THREE.Color(0xb6ff8a), 0.55), 1),
    n: rgba(mixc(p.accent, GOLD, 0.6), 1),
    c: rgba(mixc(p.base, WHITE, 0.45), 0.55),
    p: rgba(mixc(p.base, WHITE, 0.55), 0.85),
  };
  const shift = Math.floor(rand() * CODE.length);
  const codeTex = canvasTexture(TW, TH, (g) => {
    const bg = g.createLinearGradient(0, 0, 0, TH);
    bg.addColorStop(0, rgba(shade(p.dark, 0.7), 1));
    bg.addColorStop(1, rgba(mixc(p.dark, p.base, 0.12), 1));
    g.fillStyle = bg;
    g.fillRect(0, 0, TW, TH);
    g.font = '500 22px "JetBrains Mono", ui-monospace, Menlo, Consolas, monospace';
    g.textBaseline = "middle";
    for (let l = 0; l < lines; l++) {
      const y = l * LH + LH / 2;
      text(g, String(l + 1).padStart(3, " "), 56, y, 20, rgba(mixc(p.base, WHITE, 0.4), 0.35), 500, "right", true);
      let x = 84;
      const toks = CODE[(l + shift) % CODE.length];
      g.font = '500 22px "JetBrains Mono", ui-monospace, Menlo, Consolas, monospace';
      g.textAlign = "left";
      for (const [s, kind] of toks) {
        g.fillStyle = col[kind];
        g.fillText(s, x, y);
        x += g.measureText(s).width;
      }
    }
  });
  codeTex.wrapS = THREE.ClampToEdgeWrapping;
  codeTex.wrapT = THREE.RepeatWrapping;
  const visible = TW / ((SW - 0.02) / (SH - 0.1)) / TH;
  codeTex.repeat.set(1, visible);
  const scr = screenMat(codeTex, 1.1);
  const redC = warmRed(p);
  const screen = mesh(new THREE.PlaneGeometry(SW - 0.02, SH - 0.1), scr, NS);
  screen.position.set(0, cy - 0.04, 0.0305);
  body.add(screen);
  // Header bar that does not scroll.
  const headTex = canvasTexture(1024, 64, (g, w, h) => {
    g.fillStyle = rgba(mixc(p.dark, p.base, 0.3), 1);
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 3; i++) {
      g.fillStyle = i === 0 ? rgba(warmRed(p), 1) : i === 1 ? rgba(goldOf(p), 1) : rgba(p.accent, 1);
      g.beginPath();
      g.arc(28 + i * 26, h / 2, 8, 0, TAU);
      g.fill();
    }
    text(g, `${o.label ?? "agent"} — zsh`, w / 2, h / 2 + 1, 26, rgba(mixc(p.base, WHITE, 0.8), 0.95), 600, "center", true);
    g.fillStyle = rgba(p.glow, 0.9);
    g.fillRect(0, h - 3, w, 3);
  });
  const head = mesh(new THREE.PlaneGeometry(SW - 0.02, 0.08), screenMat(headTex, 1), NS);
  head.position.set(0, cy + SH / 2 - 0.05, 0.0305);
  body.add(head);
  const cursorMat = hot(mixc(p.glow, WHITE, 0.3).multiplyScalar(1.8));
  const cursor = mesh(new THREE.PlaneGeometry(0.014, 0.022), cursorMat, NS);
  cursor.position.set(-SW / 2 + 0.1, cy - SH / 2 + 0.03, 0.032);
  body.add(cursor);
  const errMat = hot(redC, true, 0);
  const errBar = mesh(new THREE.PlaneGeometry(SW - 0.02, 0.05), errMat, NS);
  errBar.position.set(0, cy - 0.05, 0.0318);
  body.add(errBar);
  const glassF = mesh(rounded(SW - 0.01, SH - 0.01, 0.006, 0.02, 2), glass(0xffffff, 0.08), NS);
  glassF.position.set(0, cy, 0.035);
  body.add(glassF);

  // Keyboard slab with instanced keys and their glowing legends.
  const kb = new THREE.Group();
  kb.position.set(0, 0.012, 0.42);
  kb.rotation.x = 0.05;
  body.add(kb);
  const slab = mesh(rounded(0.9, 0.036, 0.3, 0.015, 3), lacquer(p.base, 0.32));
  slab.position.y = 0.02;
  kb.add(slab);
  const kTrim = mesh(rounded(0.91, 0.01, 0.31, 0.005, 1), metal(mixc(p.accent, WHITE, 0.2), 0.25));
  kTrim.position.y = 0.004;
  kb.add(kTrim);
  const ROWS = 4;
  const COLS = 14;
  const nk = ROWS * COLS;
  const keyGeo = rounded(0.05, 0.02, 0.05, 0.009, 1);
  const keys = new THREE.InstancedMesh(keyGeo, lacquer(0xffffff, 0.4), nk);
  keys.castShadow = true;
  keys.receiveShadow = true;
  const legends = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.022, 0.022), hot(0xffffff), nk);
  const keyX = new Float32Array(nk);
  const keyZ = new Float32Array(nk);
  const press = new Float32Array(nk);
  const keyBase = mixc(p.dark, p.base, 0.25);
  const legBase = mixc(p.glow, p.dark, 0.55);
  const legHot = mixc(p.glow, WHITE, 0.3).multiplyScalar(2);
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const i = r * COLS + c;
      keyX[i] = -0.39 + c * 0.06 + (r % 2) * 0.015;
      keyZ[i] = -0.1 + r * 0.06;
      _p.set(keyX[i], 0.048, keyZ[i]);
      keys.setMatrixAt(i, _m.compose(_p, _q.identity(), _s.set(1, 1, 1)));
      keys.setColorAt(i, keyBase);
      legends.setColorAt(i, legBase);
    }
  }
  legends.frustumCulled = false;
  keys.frustumCulled = false;
  kb.add(keys);
  kb.add(legends);
  const space = mesh(rounded(0.34, 0.02, 0.05, 0.009, 1), lacquer(keyBase, 0.4));
  space.position.set(0.02, 0.048, 0.14);
  kb.add(space);
  const legRot = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);

  const kick = new Kick();
  let scroll = rand() * lines;
  let typeAcc = 0;
  let keySeed = 1;
  return kitObject(root, {
    footprint: 0.56,
    height: 1.0,
    anchors: {
      front: new THREE.Vector3(0, 0, 0.74),
      top: new THREE.Vector3(0, 0.98, 0),
      focus: new THREE.Vector3(0, 0.6, 0.04),
      handle: new THREE.Vector3(0, 0.06, 0.42),
    },
    update(ctx) {
      const dt = Math.min(ctx.dt, 0.05);
      const k = kick.step(dt, 1.5);
      idle(body, o.behavior === "spin" ? undefined : o.behavior, ctx, 0.5);
      const gm = glowMul(o.behavior, ctx);
      const ff = faultFlick(ctx.t, ctx.fault);
      const work = Math.max(ctx.focus, busy(ctx) * 0.7);
      // Scroll in line steps with a quick ease, like real output.
      scroll += dt * (0.6 + work * 3.5 + k * 8) * (ctx.reduced ? 0.4 : 1);
      const whole = Math.floor(scroll);
      const frac = smooth((scroll - whole) * 4);
      const shown = (whole + frac) % lines;
      codeTex.offset.y = 1 - visible - shown / lines;
      scr.emissiveIntensity = (0.75 + ctx.focus * 0.9 + ctx.audio * 0.25 + k * 0.4) * gm * (1 - ff * 0.7);
      scr.emissive.copy(WHITE).lerp(redC, ctx.fault * 0.6);
      errMat.opacity = ctx.fault > 0.01 ? (0.25 + 0.35 * ff) * ctx.fault : 0;
      ledMat.emissiveIntensity = (1.4 + ctx.focus * 1.2) * gm;
      ledMat.emissive.copy(p.glow).lerp(redC, ctx.fault);
      // Cursor: types along the bottom line, blinks when idle.
      const typed = (scroll - whole) % 1;
      cursor.position.x = -SW / 2 + 0.1 + typed * 0.55 * Math.min(1, work + 0.2);
      cursorMat.opacity = 1;
      cursor.visible = Math.sin(ctx.t * 6.5) > -0.2 || work > 0.4;
      // Keys: random presses while working.
      typeAcc += dt * (work * 14 + k * 30) * (ctx.reduced ? 0.4 : 1);
      while (typeAcc > 1) {
        typeAcc -= 1;
        keySeed = (keySeed * 48271) % 2147483647;
        press[keySeed % nk] = 1;
      }
      for (let i = 0; i < nk; i++) {
        press[i] *= Math.exp(-10 * dt);
        const pr = press[i];
        _p.set(keyX[i], 0.048 - pr * 0.008, keyZ[i]);
        keys.setMatrixAt(i, _m.compose(_p, _q.identity(), _s.set(1, 1, 1)));
        _p.y += 0.0105;
        legends.setMatrixAt(i, _m.compose(_p, legRot, _s.set(1, 1, 1)));
        _c.copy(legBase).lerp(legHot, Math.min(1, pr + ctx.focus * 0.25));
        legends.setColorAt(i, _c);
      }
      keys.instanceMatrix.needsUpdate = true;
      legends.instanceMatrix.needsUpdate = true;
      if (legends.instanceColor) legends.instanceColor.needsUpdate = true;
    },
    poke(_action: ActionKind, strength: number) {
      kick.hit(0.6 + strength * 0.6);
      scroll += 3;
    },
  });
};

// ---------------------------------------------------------------- crane --

/** Build an InstancedMesh of unit boxes stretched between point pairs. */
function strutMesh(struts: [THREE.Vector3, THREE.Vector3, number][], mat: THREE.Material): THREE.InstancedMesh {
  const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, struts.length);
  for (let i = 0; i < struts.length; i++) im.setMatrixAt(i, segMatrix(_m, struts[i][0], struts[i][1], struts[i][2]));
  im.castShadow = true;
  im.receiveShadow = true;
  im.computeBoundingSphere();
  return im;
}
const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

const crane: Builder = (o) => {
  const p = o.palette;
  const q = o.quality;
  const rand = rng(o.seed || 0.44);
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const paint = lacquer(mixc(p.accent, GOLD, 0.25), 0.38);
  const steel = metal(mixc(p.base, WHITE, 0.4), 0.3);
  const concrete = std(mixc(p.dark, p.base, 0.3), { rough: 0.85 });

  // Foundation, ballast and a little control console at the front.
  const pad = mesh(rounded(0.42, 0.06, 0.42, 0.02, 2), concrete);
  pad.position.y = 0.03;
  body.add(pad);
  const ballastGeo = rounded(0.11, 0.05, 0.11, 0.01, 1);
  for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const b = mesh(ballastGeo, std(mixc(p.dark, p.base, 0.18), { rough: 0.9 }));
    b.position.set(x * 0.135, 0.085, z * 0.135);
    body.add(b);
  }
  const consoleBox = mesh(rounded(0.11, 0.12, 0.05, 0.012, 2), lacquer(p.dark, 0.3));
  consoleBox.position.set(0.13, 0.06, 0.25);
  consoleBox.rotation.x = -0.25;
  body.add(consoleBox);
  const btnMat = glow(p.glow, 1.6);
  for (let i = 0; i < 3; i++) {
    const b = mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.01, seg(q, 16)), i === 2 ? glow(warmRed(p), 1.6) : btnMat, NS);
    b.rotation.x = Math.PI / 2 - 0.25;
    b.position.set(0.1 + i * 0.03, 0.075, 0.278);
    body.add(b);
  }

  // Mast: square lattice of chords, girts and zig-zag diagonals.
  const a = 0.1;
  const y0 = 0.06;
  const y1 = 0.82;
  const S = 8;
  const hs = (y1 - y0) / S;
  const cx = [-a / 2, a / 2, a / 2, -a / 2];
  const cz = [-a / 2, -a / 2, a / 2, a / 2];
  const mast: [THREE.Vector3, THREE.Vector3, number][] = [];
  for (let j = 0; j < 4; j++) mast.push([V(cx[j], y0, cz[j]), V(cx[j], y1, cz[j]), 0.012]);
  for (let s = 0; s <= S; s++) {
    const y = y0 + s * hs;
    for (let j = 0; j < 4; j++) {
      const k = (j + 1) % 4;
      mast.push([V(cx[j], y, cz[j]), V(cx[k], y, cz[k]), 0.006]);
      if (s < S) {
        const up = s % 2 === 0;
        mast.push([V(cx[up ? j : k], y, cz[up ? j : k]), V(cx[up ? k : j], y + hs, cz[up ? k : j]), 0.005]);
      }
    }
  }
  body.add(strutMesh(mast, paint));

  // The slewing top: turntable, cab, cat head, jib, counter-jib.
  const slew = new THREE.Group();
  slew.position.y = y1;
  body.add(slew);
  const turntable = mesh(new THREE.CylinderGeometry(0.075, 0.08, 0.03, seg(q, 32)), steel);
  turntable.position.y = 0.015;
  slew.add(turntable);
  const slewRingMat = glow(p.glow, 1.6);
  const slewRing = mesh(new THREE.TorusGeometry(0.079, 0.003, 6, seg(q, 40)), slewRingMat, NS);
  slewRing.rotation.x = Math.PI / 2;
  slewRing.position.y = 0.03;
  slew.add(slewRing);
  const cab = mesh(rounded(0.085, 0.075, 0.08, 0.014, 2), lacquer(p.base, 0.3));
  cab.position.set(0.04, 0.075, 0.085);
  slew.add(cab);
  const winMat = glow(mixc(p.glow, WHITE, 0.3), 0.9);
  const win1 = mesh(new THREE.PlaneGeometry(0.06, 0.034), winMat, NS);
  win1.position.set(0.04, 0.082, 0.1255);
  slew.add(win1);
  const win2 = mesh(new THREE.PlaneGeometry(0.06, 0.034), winMat, NS);
  win2.rotation.y = Math.PI / 2;
  win2.position.set(0.0832, 0.082, 0.085);
  slew.add(win2);

  const yb = 0.035;
  const yt = 0.1;
  const jz = 0.035;
  const jibEnd = 0.6;
  const top: [THREE.Vector3, THREE.Vector3, number][] = [];
  // cat head
  const apex = V(0, 0.25, 0);
  for (let j = 0; j < 4; j++) top.push([V(cx[j], 0.03, cz[j]), apex, 0.009]);
  top.push([V(-a / 2, 0.14, 0), V(a / 2, 0.14, 0), 0.005]);
  // jib (triangular section)
  top.push([V(-0.04, yb, jz), V(jibEnd, yb, jz), 0.009]);
  top.push([V(-0.04, yb, -jz), V(jibEnd, yb, -jz), 0.009]);
  top.push([V(-0.04, yt, 0), V(jibEnd - 0.02, yt, 0), 0.009]);
  const bays = 10;
  for (let i = 0; i < bays; i++) {
    const x0 = -0.04 + (i * (jibEnd + 0.04)) / bays;
    const x1 = -0.04 + ((i + 1) * (jibEnd + 0.04)) / bays;
    const even = i % 2 === 0;
    for (const zz of [jz, -jz]) top.push([V(even ? x0 : x1, yb, zz), V(even ? x1 : x0, yt, 0), 0.005]);
    top.push([V(x0, yb, -jz), V(x0, yb, jz), 0.005]);
  }
  // counter-jib
  top.push([V(-0.02, yb, 0.04), V(-0.3, yb, 0.04), 0.009]);
  top.push([V(-0.02, yb, -0.04), V(-0.3, yb, -0.04), 0.009]);
  for (let i = 0; i <= 4; i++) {
    const x = -0.02 - i * 0.07;
    top.push([V(x, yb, -0.04), V(x, yb, 0.04), 0.006]);
  }
  // pendant ties
  top.push([apex, V(0.44, yt, 0), 0.0032]);
  top.push([apex, V(-0.3, yb, 0), 0.0032]);
  slew.add(strutMesh(top, paint));
  const cwGeo = rounded(0.05, 0.08, 0.1, 0.008, 1);
  for (let i = 0; i < 2; i++) {
    const cw = mesh(cwGeo, concrete);
    cw.position.set(-0.215 - i * 0.056, -0.005, 0);
    slew.add(cw);
  }
  const lbl = labelTexture((o.label ?? "BUILD").toUpperCase(), { fg: css(mixc(p.glow, WHITE, 0.4)), bg: null, w: 512, h: 128, weight: 800 });
  const lblMat = hot(0xffffff);
  lblMat.map = lbl;
  lblMat.transparent = true;
  for (const sgn of [1, -1]) {
    const pl = mesh(new THREE.PlaneGeometry(0.1, 0.03), lblMat, NS);
    pl.position.set(-0.243, -0.005, sgn * 0.0505);
    if (sgn < 0) pl.rotation.y = Math.PI;
    slew.add(pl);
  }
  const beaconMat = glow(warmRed(p), 2.5);
  const beacon = mesh(new THREE.SphereGeometry(0.012, seg(q, 16), seg(q, 12)), beaconMat, NC);
  beacon.position.set(0, 0.262, 0);
  slew.add(beacon);
  const tipMat = glow(p.glow, 2.2);
  const tipLight = mesh(new THREE.SphereGeometry(0.008, seg(q, 12), seg(q, 8)), tipMat, NC);
  tipLight.position.set(jibEnd, yt + 0.006, 0);
  slew.add(tipLight);

  // Trolley, cable, hook block and a hanging UI module.
  const trolley = new THREE.Group();
  trolley.position.set(0.34, 0.022, 0);
  slew.add(trolley);
  const tBody = mesh(rounded(0.05, 0.02, 0.075, 0.006, 1), metal(mixc(p.dark, p.base, 0.4), 0.35));
  trolley.add(tBody);
  const cable = mesh(new THREE.CylinderGeometry(0.0022, 0.0022, 1, 6), steel, NC);
  trolley.add(cable);
  const hook = new THREE.Group();
  trolley.add(hook);
  const block = mesh(rounded(0.034, 0.042, 0.024, 0.007, 1), paint);
  block.position.y = -0.02;
  hook.add(block);
  const hk = mesh(new THREE.TorusGeometry(0.011, 0.0032, 6, seg(q, 16), Math.PI * 1.4), steel);
  hk.position.y = -0.05;
  hk.rotation.z = Math.PI * 0.8;
  hook.add(hk);
  const load = new THREE.Group();
  load.position.y = -0.06;
  hook.add(load);
  const slingMat = metal(mixc(p.base, WHITE, 0.2), 0.4);
  for (const sgn of [-1, 1]) {
    load.add(strutMesh([[V(0, 0, 0), V(sgn * 0.06, -0.05, 0), 0.0022]], slingMat));
  }
  const blk = mesh(rounded(0.15, 0.09, 0.04, 0.012, 2), lacquer(p.base, 0.3));
  blk.position.y = -0.095;
  load.add(blk);
  const uiTex = canvasTexture(512, 300, (g, w, h) => drawPanel(g, w, h, p, o.label ?? "Module", rand));
  const uiMat = screenMat(uiTex, 1.1);
  for (const sgn of [1, -1]) {
    const face = mesh(new THREE.PlaneGeometry(0.13, 0.072), uiMat, NS);
    face.position.set(0, -0.095, sgn * 0.0205);
    if (sgn < 0) face.rotation.y = Math.PI;
    load.add(face);
  }

  const kick = new Kick();
  const yawBase = (rand() - 0.5) * 1.2;
  let clock = rand() * 20;
  let cableL = 0.3;
  let prevYaw = 0;
  let swing = 0;
  return kitObject(root, {
    footprint: 0.3,
    height: 1.1,
    anchors: {
      front: new THREE.Vector3(0, 0, 0.42),
      top: new THREE.Vector3(0, 1.09, 0),
      handle: new THREE.Vector3(0.13, 0.08, 0.28),
      focus: new THREE.Vector3(0, 0.5, 0),
    },
    update(ctx) {
      const dt = Math.min(ctx.dt, 0.05);
      const k = kick.step(dt, 0.45);
      const amp = ctx.reduced ? 0.35 : 1;
      clock += dt * amp * (1 - 0.85 * ctx.fault) * (1 + ctx.focus * 0.6);
      const jit = ctx.reduced ? 0 : Math.sin(ctx.t * 31) * 0.008 * ctx.fault;
      const yaw = yawBase + Math.sin(clock * 0.13) * 0.85 + jit;
      slew.rotation.y = yaw;
      const yawVel = dt > 0 ? (yaw - prevYaw) / dt : 0;
      prevYaw = yaw;
      trolley.position.x = 0.34 + Math.sin(clock * 0.21 + 1) * 0.12;
      cableL = damp(cableL, 0.3 + k * 0.28 + ctx.focus * 0.04, 2.2, dt);
      cable.scale.y = cableL;
      cable.position.y = -0.01 - cableL / 2;
      hook.position.y = -0.01 - cableL;
      swing = damp(swing, -yawVel * 0.9, 1.5, dt);
      load.rotation.x = swing + Math.sin(clock * 1.9) * 0.03;
      load.rotation.z = Math.sin(clock * 1.3 + 0.5) * 0.025;
      load.rotation.y = Math.sin(clock * 0.4) * 0.3;
      const gm = glowMul(o.behavior, ctx);
      const ff = faultFlick(ctx.t, ctx.fault);
      beaconMat.emissiveIntensity = ctx.fault > 0.05 ? 0.5 + 3 * ff : Math.sin(ctx.t * 4) > 0.5 ? 3 : 0.35;
      tipMat.emissiveIntensity = (1.4 + ctx.focus + k) * gm;
      slewRingMat.emissiveIntensity = (1.2 + ctx.focus * 1.2) * gm;
      uiMat.emissiveIntensity = (1 + ctx.focus * 0.5 + k * 0.6) * gm;
      winMat.emissiveIntensity = 0.7 + ctx.focus * 0.6;
      btnMat.emissiveIntensity = 1.2 + Math.sin(ctx.t * 3) * 0.4 + k;
    },
    poke(_action: ActionKind, strength: number) {
      kick.hit(0.7 + strength * 0.5, 1.2);
    },
  });
};

// ----------------------------------------------------------- neural-net --

const neuralNet: Builder = (o) => {
  const p = o.palette;
  const q = o.quality;
  const rand = rng(o.seed || 0.67);
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const layers = rand() < 0.3 ? (q === "high" ? [7, 9, 9, 4] : [6, 8, 8, 4]) : q === "high" ? [6, 8, 8, 6, 3] : [5, 7, 7, 5, 3];
  const L = layers.length;

  // Dark plinth with metal trim, a glow strip and an engraved label.
  const plinth = mesh(rounded(1.12, 0.07, 0.44, 0.03, 3), lacquer(shade(p.dark, 1.2), 0.35));
  plinth.position.y = 0.035;
  body.add(plinth);
  const trim = mesh(rounded(1.14, 0.012, 0.46, 0.006, 2), metal(mixc(p.accent, WHITE, 0.2), 0.25));
  trim.position.y = 0.072;
  body.add(trim);
  const stripMat = glow(p.glow, 1.6);
  const strip = mesh(new THREE.BoxGeometry(1.0, 0.006, 0.006), stripMat, NS);
  strip.position.set(0, 0.03, 0.221);
  body.add(strip);
  const lblMat = hot(0xffffff);
  lblMat.map = labelTexture((o.label ?? "NEURAL").toUpperCase(), { fg: css(mixc(p.glow, WHITE, 0.4)), bg: null, w: 512, h: 96, weight: 700 });
  lblMat.transparent = true;
  const lbl = mesh(new THREE.PlaneGeometry(0.34, 0.064), lblMat, NS);
  lbl.position.set(0, 0.045, 0.2215);
  body.add(lbl);

  // Neuron layout.
  const xs: number[] = [];
  for (let l = 0; l < L; l++) xs.push(-0.44 + (0.88 * l) / (L - 1));
  const nPos: THREE.Vector3[] = [];
  const nLayer: number[] = [];
  const nW: number[] = [];
  const first: number[] = [];
  for (let l = 0; l < L; l++) {
    first.push(nPos.length);
    const c = layers[l];
    const dy = Math.min(0.105, 0.6 / Math.max(1, c - 1));
    for (let i = 0; i < c; i++) {
      nPos.push(new THREE.Vector3(xs[l], 0.6 + (i - (c - 1) / 2) * dy, 0.07 * Math.sin(i * 1.7 + l * 0.9)));
      nLayer.push(l);
      nW.push(0.45 + rand() * 0.55);
    }
  }
  first.push(nPos.length);
  const NN = nPos.length;
  const nR = (l: number) => (l === L - 1 ? 0.036 : 0.028);

  // Layer slides: glass panes with metal caps.
  const paneGeo = rounded(0.008, 0.74, 0.26, 0.004, 1);
  const paneMat = glass(mixc(p.glow, WHITE, 0.5), 0.1);
  const capGeo = rounded(0.022, 0.014, 0.27, 0.006, 1);
  const capMat = metal(mixc(p.base, WHITE, 0.45), 0.25);
  for (let l = 0; l < L; l++) {
    const pane = mesh(paneGeo, paneMat, NS);
    pane.position.set(xs[l], 0.6, 0);
    body.add(pane);
    for (const y of [0.225, 0.975]) {
      const c = mesh(capGeo, capMat);
      c.position.set(xs[l], y, 0);
      body.add(c);
    }
    const post = mesh(new THREE.CylinderGeometry(0.008, 0.01, 0.15, seg(q, 12)), capMat);
    post.position.set(xs[l], 0.145, 0);
    body.add(post);
  }

  const cores = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, q === "high" ? 2 : 1), hot(0xffffff), NN);
  cores.frustumCulled = false;
  body.add(cores);
  const ringIM = new THREE.InstancedMesh(new THREE.TorusGeometry(1, 0.09, 4, seg(q, 12)), metal(mixc(p.accent, WHITE, 0.25), 0.22), NN);
  const ringRot = new THREE.Quaternion().setFromAxisAngle(UP, Math.PI / 2);
  for (let i = 0; i < NN; i++) {
    const r = nR(nLayer[i]) * 1.75;
    ringIM.setMatrixAt(i, _m.compose(nPos[i], ringRot, _s.set(r, r, r)));
  }
  ringIM.castShadow = true;
  ringIM.computeBoundingSphere();
  body.add(ringIM);

  // Dense connections between neighbouring layers, coloured per vertex.
  let E = 0;
  for (let l = 0; l < L - 1; l++) E += layers[l] * layers[l + 1];
  const cPos = new Float32Array(E * 6);
  const cCol = new Float32Array(E * 6);
  const cL = new Uint8Array(E);
  const cW = new Float32Array(E);
  const cSrc = new Uint16Array(E);
  let e = 0;
  for (let l = 0; l < L - 1; l++) {
    for (let a = first[l]; a < first[l + 1]; a++) {
      for (let b = first[l + 1]; b < first[l + 2]; b++) {
        cPos.set([nPos[a].x, nPos[a].y, nPos[a].z, nPos[b].x, nPos[b].y, nPos[b].z], e * 6);
        cL[e] = l;
        cW[e] = 0.25 + rand() * 0.75;
        cSrc[e] = a;
        e++;
      }
    }
  }
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute("position", new THREE.BufferAttribute(cPos, 3));
  const colAttr = new THREE.BufferAttribute(cCol, 3);
  colAttr.setUsage(THREE.DynamicDrawUsage);
  lineGeo.setAttribute("color", colAttr);
  const lines = new THREE.LineSegments(
    lineGeo,
    new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
  );
  body.add(lines);

  const dimC = mixc(p.glow, p.dark, 0.7);
  const hotC = mixc(p.glow, WHITE, 0.35).multiplyScalar(2.6);
  const redC = warmRed(p).multiplyScalar(2);
  const lineC = p.glow.clone();
  const act = new Float32Array(L);
  const misfire = new Uint8Array(NN);
  for (let i = 0; i < NN; i++) misfire[i] = rand() < 0.15 ? 1 : 0;

  const kick = new Kick();
  let wave = 0;
  let kw = 99;
  return kitObject(root, {
    footprint: 0.6,
    height: 1.0,
    anchors: {
      front: new THREE.Vector3(0, 0, 0.5),
      top: new THREE.Vector3(0, 0.99, 0),
      focus: new THREE.Vector3(0, 0.6, 0.1),
    },
    update(ctx) {
      const dt = Math.min(ctx.dt, 0.05);
      const k = kick.step(dt, 1.2);
      idle(body, o.behavior, ctx, 0.5);
      const gm = glowMul(o.behavior, ctx);
      const speed = (0.55 + ctx.focus * 1.1 + busy(ctx) * 0.4) * (ctx.reduced ? 0.35 : 1) * (1 - 0.6 * ctx.fault);
      wave = (wave + dt * speed) % (L + 1.5);
      const w = wave - 0.5;
      if (kw < L + 2) kw += dt * 2.4;
      for (let l = 0; l < L; l++) act[l] = gauss(w - l, 0.22) + (kw < L + 2 ? k * gauss(kw - l, 0.2) : 0);
      const base = 0.06 + ctx.focus * 0.12 + ctx.audio * 0.25;
      for (let i = 0; i < NN; i++) {
        const l = nLayer[i];
        let a = Math.min(1.6, act[l] * nW[i] + base);
        _c.copy(dimC).lerp(hotC, Math.min(1, a));
        if (a > 1) _c.multiplyScalar(a);
        if (misfire[i] && ctx.fault > 0.01) {
          const ff = hash(i * 3.1 + Math.floor(ctx.t * 9));
          _c.lerp(redC, ctx.fault * (ff > 0.5 ? 1 : 0.4));
          a *= ff;
        }
        _c.multiplyScalar(gm);
        cores.setColorAt(i, _c);
        const r = nR(l) * (1 + 0.4 * Math.min(1, a));
        _m.compose(nPos[i], _q.identity(), _s.set(r, r, r));
        cores.setMatrixAt(i, _m);
      }
      cores.instanceMatrix.needsUpdate = true;
      if (cores.instanceColor) cores.instanceColor.needsUpdate = true;
      for (let j = 0; j < E; j++) {
        const l = cL[j];
        const sig = gauss(w - l - 0.5, 0.12) + (kw < L + 2 ? k * gauss(kw - l - 0.5, 0.1) : 0);
        const ws = cW[j];
        const vs = (0.035 + base * 0.3 + gauss(w - l - 0.3, 0.08) * ws * 0.9 + sig * ws * 0.4) * gm;
        const vd = (0.035 + base * 0.3 + gauss(w - l - 0.7, 0.08) * ws * 0.9 + sig * ws * 0.4) * gm;
        let rr2 = lineC.r;
        let gg = lineC.g;
        let bb = lineC.b;
        if (ctx.fault > 0.01 && misfire[cSrc[j]]) {
          rr2 = rr2 + (redC.r * 0.5 - rr2) * ctx.fault;
          gg = gg + (redC.g * 0.5 - gg) * ctx.fault;
          bb = bb + (redC.b * 0.5 - bb) * ctx.fault;
        }
        const o6 = j * 6;
        cCol[o6] = rr2 * vs;
        cCol[o6 + 1] = gg * vs;
        cCol[o6 + 2] = bb * vs;
        cCol[o6 + 3] = rr2 * vd;
        cCol[o6 + 4] = gg * vd;
        cCol[o6 + 5] = bb * vd;
      }
      colAttr.needsUpdate = true;
      stripMat.emissiveIntensity = (1.2 + ctx.focus + k) * gm;
    },
    poke(_action: ActionKind, strength: number) {
      kick.hit(0.8 + strength * 0.6);
      kw = -0.5;
    },
  });
};

// ----------------------------------------------------------------- chip --

const chip: Builder = (o) => {
  const p = o.palette;
  const q = o.quality;
  const rand = rng(o.seed || 0.29);
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const gold = goldOf(p);

  // Package, with a glowing seam underneath.
  const pkg = mesh(rounded(1.0, 0.1, 1.0, 0.025, 3), lacquer(mixc(p.dark, p.base, 0.3), 0.3));
  pkg.position.y = 0.09;
  body.add(pkg);
  const seamMat = glow(p.glow, 1.5);
  const seam = mesh(rounded(0.95, 0.01, 0.95, 0.005, 1), seamMat, NS);
  seam.position.y = 0.036;
  body.add(seam);

  // Gull-wing pins on all four sides (one instanced mesh of unit boxes).
  const np = q === "high" ? 16 : 12;
  const pinStruts: [THREE.Vector3, THREE.Vector3, number][] = [];
  const sideP = (k: number, radial: number, lat: number, y: number): THREE.Vector3 => {
    const ang = (k * Math.PI) / 2;
    return new THREE.Vector3(Math.sin(ang) * radial + Math.cos(ang) * lat, y, Math.cos(ang) * radial - Math.sin(ang) * lat);
  };
  const lats: number[] = [];
  for (let j = 0; j < np; j++) lats.push(-0.42 + (j * 0.84) / (np - 1));
  for (let k = 0; k < 4; k++) {
    for (const t of lats) {
      pinStruts.push([sideP(k, 0.49, t, 0.1), sideP(k, 0.545, t, 0.1), 0.016]);
      pinStruts.push([sideP(k, 0.545, t, 0.1), sideP(k, 0.545, t, 0.008), 0.014]);
      pinStruts.push([sideP(k, 0.545, t, 0.008), sideP(k, 0.585, t, 0.008), 0.016]);
    }
  }
  body.add(strutMesh(pinStruts, metal(gold, 0.2)));

  // Traces from the die out to every pin; each a 3-segment route.
  const nt = 4 * np * 3;
  const traces = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), hot(0xffffff), nt);
  const vias = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.009, 0.009, 0.004, 6), hot(0xffffff), 4 * np * 2);
  const segD = new Float32Array(nt);
  const segSide = new Uint8Array(nt);
  const viaD = new Float32Array(4 * np * 2);
  const viaSide = new Uint8Array(4 * np * 2);
  let ti = 0;
  let vi = 0;
  const ty = 0.1405;
  for (let k = 0; k < 4; k++) {
    for (const t1 of lats) {
      const t0 = t1 * 0.6;
      const dd = Math.abs(t1 - t0);
      const pts = [sideP(k, 0.255, t0, ty), sideP(k, 0.29, t0, ty), sideP(k, 0.29 + dd, t1, ty), sideP(k, 0.48, t1, ty)];
      let dist = 0;
      for (let s = 0; s < 3; s++) {
        const len = pts[s].distanceTo(pts[s + 1]);
        traces.setMatrixAt(ti, segMatrix(_m, pts[s], pts[s + 1], 0.0065, 0.003));
        segD[ti] = dist + len / 2;
        segSide[ti] = k;
        dist += len;
        ti++;
      }
      for (const [pt, d] of [[pts[0], 0], [pts[3], dist]] as [THREE.Vector3, number][]) {
        vias.setMatrixAt(vi, _m.compose(pt, _q.identity(), _s.set(1, 1, 1)));
        viaD[vi] = d;
        viaSide[vi] = k;
        vi++;
      }
    }
  }
  traces.frustumCulled = false;
  vias.frustumCulled = false;
  body.add(traces);
  body.add(vias);

  // Die: metal frame, dark die, and an intricate circuit texture with its own glow map.
  const frame = mesh(rounded(0.5, 0.03, 0.5, 0.01, 2), metal(mixc(p.base, WHITE, 0.35), 0.22));
  frame.position.y = 0.155;
  body.add(frame);
  const dieB = mesh(rounded(0.42, 0.024, 0.42, 0.006, 1), lacquer(p.dark, 0.2));
  dieB.position.y = 0.176;
  body.add(dieB);
  interface Route {
    pts: number[];
    w: number;
    lit: boolean;
  }
  const G = 48;
  const blocks: number[][] = [];
  for (let i = 0; i < 4; i++) {
    const bx = i % 2 ? 26 : 6;
    const by = i < 2 ? 6 : 26;
    blocks.push([bx, by, 16, 16]);
  }
  for (let i = 0; i < 6; i++) blocks.push([2 + Math.floor(rand() * 40), 2 + Math.floor(rand() * 40), 3 + Math.floor(rand() * 5), 3 + Math.floor(rand() * 5)]);
  const routes: Route[] = [];
  for (let r = 0; r < 150; r++) {
    let x = Math.floor(rand() * G);
    let y = Math.floor(rand() * G);
    const pts = [x, y];
    let horiz = rand() < 0.5;
    const steps = 2 + Math.floor(rand() * 4);
    for (let s = 0; s < steps; s++) {
      const len = (2 + Math.floor(rand() * 8)) * (rand() < 0.5 ? -1 : 1);
      if (horiz) x = Math.max(0, Math.min(G, x + len));
      else y = Math.max(0, Math.min(G, y + len));
      pts.push(x, y);
      horiz = !horiz;
    }
    routes.push({ pts, w: rand() < 0.2 ? 3 : 1.6, lit: rand() < 0.33 });
  }
  const DS = q === "high" ? 1024 : 512;
  const drawDie = (g: CanvasRenderingContext2D, glowPass: boolean) => {
    const c = DS / G;
    g.fillStyle = glowPass ? "#000000" : rgba(mixc(p.dark, p.base, 0.22), 1);
    g.fillRect(0, 0, DS, DS);
    for (const [bx, by, bw, bh] of blocks) {
      if (glowPass) {
        g.strokeStyle = rgba(p.glow, 0.35);
        g.lineWidth = c * 0.2;
        g.strokeRect(bx * c, by * c, bw * c, bh * c);
        continue;
      }
      g.fillStyle = rgba(mixc(p.base, p.dark, 0.45), 1);
      g.fillRect(bx * c, by * c, bw * c, bh * c);
      g.fillStyle = rgba(mixc(p.base, WHITE, 0.4), 0.25);
      for (let yy = by + 0.5; yy < by + bh; yy += 0.75) for (let xx = bx + 0.5; xx < bx + bw; xx += 0.75) g.fillRect(xx * c, yy * c, c * 0.42, c * 0.42);
      g.strokeStyle = rgba(mixc(p.accent, WHITE, 0.3), 0.6);
      g.lineWidth = c * 0.12;
      g.strokeRect(bx * c, by * c, bw * c, bh * c);
    }
    g.lineCap = "square";
    for (const r of routes) {
      if (glowPass && !r.lit) continue;
      g.strokeStyle = glowPass ? rgba(mixc(p.glow, WHITE, 0.2), 1) : rgba(mixc(gold, WHITE, 0.15), 0.55);
      g.lineWidth = (r.w * c) / 6;
      g.beginPath();
      for (let i = 0; i < r.pts.length; i += 2) {
        const X = r.pts[i] * c;
        const Y = r.pts[i + 1] * c;
        if (i) g.lineTo(X, Y);
        else g.moveTo(X, Y);
      }
      g.stroke();
      g.fillStyle = glowPass ? rgba(p.glow, 1) : rgba(gold, 0.8);
      const ex = r.pts[r.pts.length - 2] * c;
      const ey = r.pts[r.pts.length - 1] * c;
      g.beginPath();
      g.arc(ex, ey, c * 0.28, 0, TAU);
      g.fill();
    }
    if (glowPass) {
      const rg = g.createRadialGradient(DS / 2, DS / 2, 0, DS / 2, DS / 2, DS * 0.22);
      rg.addColorStop(0, rgba(mixc(p.glow, WHITE, 0.4), 0.9));
      rg.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = rg;
      g.fillRect(0, 0, DS, DS);
    }
  };
  const dieMap = canvasTexture(DS, DS, (g) => drawDie(g, false));
  const dieGlow = canvasTexture(DS, DS, (g) => drawDie(g, true));
  const dieMat = std(0xffffff, { rough: 0.32, metal: 0.55, map: dieMap });
  dieMat.emissive.set(p.glow);
  dieMat.emissiveMap = dieGlow;
  dieMat.emissiveIntensity = 1.2;
  const die = mesh(new THREE.PlaneGeometry(0.4, 0.4), dieMat, NS);
  die.rotation.x = -Math.PI / 2;
  die.position.y = 0.1885;
  body.add(die);
  const cover = mesh(rounded(0.44, 0.008, 0.44, 0.004, 1), glass(0xffffff, 0.1), NS);
  cover.position.y = 0.193;
  body.add(cover);
  const pin1 = mesh(new THREE.CircleGeometry(0.02, 3), metal(gold, 0.2), NS);
  pin1.rotation.x = -Math.PI / 2;
  pin1.position.set(-0.43, 0.1405, 0.43);
  body.add(pin1);
  const lblMat = hot(0xffffff);
  lblMat.map = labelTexture((o.label ?? "J-CORE 9").toUpperCase(), { fg: css(mixc(p.base, WHITE, 0.7)), bg: null, w: 1024, h: 96, weight: 700 });
  lblMat.transparent = true;
  const lbl = mesh(new THREE.PlaneGeometry(0.7, 0.066), lblMat, NS);
  lbl.position.set(0, 0.09, 0.5012);
  body.add(lbl);

  const kick = new Kick();
  const glowC = mixc(p.glow, WHITE, 0.2);
  const redC = warmRed(p);
  const dimC = mixc(p.glow, p.dark, 0.75);
  const faultSide = Math.floor(rand() * 4);
  let phase = 0;
  return kitObject(root, {
    footprint: 0.62,
    height: 0.2,
    anchors: {
      front: new THREE.Vector3(0, 0, 0.78),
      top: new THREE.Vector3(0, 0.2, 0),
      focus: new THREE.Vector3(0, 0.19, 0),
    },
    update(ctx) {
      const dt = Math.min(ctx.dt, 0.05);
      const k = kick.step(dt, 1.4);
      if (o.behavior === "spin" || o.behavior === "orbit") idle(body, o.behavior, ctx, 0.4);
      const gm = glowMul(o.behavior, ctx);
      const ff = faultFlick(ctx.t, ctx.fault);
      phase += dt * (0.35 + ctx.focus * 0.6 + busy(ctx) * 0.25 + k * 1.2) * (ctx.reduced ? 0.4 : 1);
      const front = (phase % 1) * 0.42;
      const front2 = ((phase + 0.5) % 1) * 0.42;
      const base = 0.15 + ctx.focus * 0.2 + ctx.audio * 0.3;
      for (let i = 0; i < nt; i++) {
        const d = segD[i];
        const b = (base + 1.6 * gauss(d - front, 0.0025) + 0.8 * gauss(d - front2, 0.0025) + k * 0.8) * gm;
        _c.copy(dimC).lerp(glowC, Math.min(1, b)).multiplyScalar(Math.max(1, b * 1.5));
        if (segSide[i] === faultSide && ctx.fault > 0.01) _c.lerp(redC, ctx.fault).multiplyScalar(1 - ff * 0.9);
        traces.setColorAt(i, _c);
      }
      for (let i = 0; i < vias.count; i++) {
        const d = viaD[i];
        const b = (base + 2 * gauss(d - front, 0.004) + k) * gm;
        _c.copy(dimC).lerp(glowC, Math.min(1, b)).multiplyScalar(Math.max(1, b * 1.6));
        if (viaSide[i] === faultSide && ctx.fault > 0.01) _c.lerp(redC, ctx.fault);
        vias.setColorAt(i, _c);
      }
      if (traces.instanceColor) traces.instanceColor.needsUpdate = true;
      if (vias.instanceColor) vias.instanceColor.needsUpdate = true;
      dieMat.emissiveIntensity = (0.9 + ctx.focus * 1.3 + ctx.audio * 0.7 + k * 1.5 + 0.15 * Math.sin(ctx.t * 2)) * gm * (1 - ff * 0.7);
      seamMat.emissiveIntensity = (1.1 + ctx.focus + k) * gm;
      seamMat.emissive.copy(p.glow).lerp(redC, ctx.fault * 0.7);
    },
    poke(_action: ActionKind, strength: number) {
      kick.hit(0.7 + strength * 0.6);
      phase = Math.floor(phase);
    },
  });
};

// ------------------------------------------------------------- orb-core --

/** A flat band ring (rectangular section) in the xz-plane. */
function bandGeo(R: number, halfH: number, th: number, segs: number): THREE.LatheGeometry {
  const a = R - th / 2;
  const b = R + th / 2;
  return new THREE.LatheGeometry([v2(a, halfH), v2(a, -halfH), v2(b, -halfH), v2(b, halfH), v2(a, halfH)], segs);
}

const orbCore: Builder = (o) => {
  const p = o.palette;
  const q = o.quality;
  const rand = rng(o.seed || 0.83);
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  // Pedestal: lathe profile with trim rings and a glowing waist ring.
  const prof = [
    v2(0, 0),
    v2(0.3, 0),
    v2(0.31, 0.015),
    v2(0.295, 0.04),
    v2(0.2, 0.07),
    v2(0.14, 0.1),
    v2(0.11, 0.2),
    v2(0.12, 0.3),
    v2(0.17, 0.36),
    v2(0.18, 0.38),
    v2(0.16, 0.395),
    v2(0, 0.395),
  ];
  body.add(mesh(new THREE.LatheGeometry(prof, seg(q, 64)), lacquer(shade(p.dark, 1.2), 0.32)));
  const trimMat = metal(mixc(p.accent, WHITE, 0.25), 0.22);
  for (const [r, y] of [[0.298, 0.04], [0.178, 0.378]]) {
    const t = mesh(new THREE.TorusGeometry(r, 0.008, 8, seg(q, 64)), trimMat);
    t.rotation.x = Math.PI / 2;
    t.position.y = y;
    body.add(t);
  }
  const waistMat = glow(p.glow, 2);
  const waist = mesh(new THREE.TorusGeometry(0.113, 0.005, 6, seg(q, 48)), waistMat, NS);
  waist.rotation.x = Math.PI / 2;
  waist.position.y = 0.2;
  body.add(waist);

  const C = 0.78;
  // Yoke: a half ring cradling the gimbals, on a collar.
  const yokeR = 0.36;
  const yoke = mesh(new THREE.TorusGeometry(yokeR, 0.014, 10, seg(q, 48), Math.PI), metal(mixc(p.base, WHITE, 0.4), 0.25));
  yoke.rotation.z = Math.PI;
  yoke.position.y = C;
  body.add(yoke);
  const collar = mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.04, seg(q, 24)), trimMat);
  collar.position.y = 0.41;
  body.add(collar);
  const pivotMat = glow(p.glow, 2);
  for (const sx of [-1, 1]) {
    const cap = mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.03, seg(q, 20)), trimMat);
    cap.rotation.z = Math.PI / 2;
    cap.position.set(sx * yokeR, C, 0);
    body.add(cap);
    const dot = mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.032, seg(q, 16)), pivotMat, NS);
    dot.rotation.z = Math.PI / 2;
    dot.position.set(sx * yokeR, C, 0);
    body.add(dot);
  }

  // Three nested gimbal rings: lacquer bands with a glowing groove and pivot pins.
  const radii = [0.325, 0.275, 0.225];
  const gimbals: THREE.Group[] = [];
  const grooveMats: THREE.MeshStandardMaterial[] = [];
  let parent: THREE.Object3D = body;
  const pinGeo = new THREE.CylinderGeometry(0.008, 0.008, 1, seg(q, 12));
  for (let i = 0; i < 3; i++) {
    const g = new THREE.Group();
    if (i === 0) g.position.y = C;
    parent.add(g);
    const R = radii[i];
    const band = mesh(bandGeo(R, 0.017, 0.012, seg(q, 72)), i === 1 ? metal(mixc(p.base, WHITE, 0.4), 0.2) : lacquer(i === 0 ? p.accent : p.base, 0.3));
    band.rotation.x = Math.PI / 2;
    g.add(band);
    const gm = glow(p.glow, 2);
    grooveMats.push(gm);
    const groove = mesh(new THREE.TorusGeometry(R + 0.0065, 0.0025, 4, seg(q, 72)), gm, NS);
    g.add(groove);
    // pins to the outer frame: along x for rings 0 and 2, along y for ring 1
    const outer = i === 0 ? yokeR : radii[i - 1];
    const pinLen = outer - R;
    for (const sgn of [-1, 1]) {
      const pin = mesh(pinGeo, trimMat);
      pin.scale.y = pinLen + 0.01;
      if (i === 1) pin.position.set(0, sgn * (R + pinLen / 2), 0);
      else {
        pin.rotation.z = Math.PI / 2;
        pin.position.set(sgn * (R + pinLen / 2), 0, 0);
      }
      g.add(pin);
    }
    gimbals.push(g);
    parent = g;
  }

  // The core: hot sphere, plasma shell, glass shell, halo, orbiting sparks, a beam below.
  const coreMat = glow(mixc(p.glow, WHITE, 0.25), 3);
  const core = mesh(new THREE.SphereGeometry(0.1, seg(q, 32), seg(q, 24)), coreMat, NC);
  core.position.y = C;
  body.add(core);
  const plasmaMat = beam(p.glow, 0.22);
  const plasma = mesh(new THREE.IcosahedronGeometry(0.135, q === "high" ? 3 : 2), plasmaMat, NS);
  plasma.position.y = C;
  body.add(plasma);
  const wireMat = beam(mixc(p.glow, WHITE, 0.3), 0.18);
  wireMat.wireframe = true;
  const wire = mesh(new THREE.IcosahedronGeometry(0.15, 1), wireMat, NS);
  wire.position.y = C;
  body.add(wire);
  const shell = mesh(new THREE.SphereGeometry(0.168, seg(q, 32), seg(q, 24)), glass(mixc(p.glow, WHITE, 0.6), 0.16), NS);
  shell.position.y = C;
  body.add(shell);
  const haloMat = beam(p.glow, 0.05);
  const halo = mesh(new THREE.SphereGeometry(0.24, seg(q, 24), seg(q, 16)), haloMat, NS);
  halo.position.y = C;
  body.add(halo);
  const beamMat = beam(p.glow, 0.22);
  const shaft = mesh(new THREE.CylinderGeometry(0.02, 0.05, 0.3, seg(q, 24), 1, true), beamMat, NS);
  shaft.position.y = 0.43 + 0.15;
  body.add(shaft);
  const NSP = 6;
  const sparks = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), hot(mixc(p.glow, WHITE, 0.5).multiplyScalar(2.2)), NSP);
  sparks.frustumCulled = false;
  body.add(sparks);
  const spA = new Float32Array(NSP);
  const spT = new Float32Array(NSP);
  for (let i = 0; i < NSP; i++) {
    spA[i] = rand() * TAU;
    spT[i] = (rand() - 0.5) * 1.6;
  }

  const kick = new Kick();
  const glowC = mixc(p.glow, WHITE, 0.25);
  const redC = warmRed(p);
  let th1 = rand() * 3;
  let th2 = rand() * 3;
  let th3 = rand() * 3;
  let spin = 0.4;
  return kitObject(root, {
    footprint: 0.32,
    height: 1.14,
    anchors: {
      front: new THREE.Vector3(0, 0, 0.55),
      top: new THREE.Vector3(0, 1.12, 0),
      focus: new THREE.Vector3(0, C, 0),
      handle: new THREE.Vector3(0, 0.3, 0.16),
    },
    update(ctx) {
      const dt = Math.min(ctx.dt, 0.05);
      const k = kick.step(dt, 1.1);
      if (o.behavior === "float") idle(body, o.behavior, ctx, 0.4);
      const gm = glowMul(o.behavior, ctx);
      const ff = faultFlick(ctx.t, ctx.fault);
      const target = (0.35 + 1.6 * ctx.focus + 0.6 * busy(ctx)) * (ctx.reduced ? 0.3 : 1) * (1 - 0.6 * ctx.fault) + k * 3;
      spin = damp(spin, target, 2, dt);
      th1 += dt * spin * 0.7;
      th2 += dt * spin * 1.05;
      th3 += dt * spin * 1.45;
      const wob = ctx.reduced ? 0 : Math.sin(ctx.t * 37) * 0.035 * ctx.fault;
      gimbals[0].rotation.set(th1, 0, wob);
      gimbals[1].rotation.set(0, th2, 0);
      gimbals[2].rotation.set(th3, 0, -wob);
      const energy = (2.2 + 2.2 * ctx.focus + 1.6 * ctx.audio + 3 * k + busy(ctx) * 0.6) * gm;
      coreMat.emissive.copy(glowC).lerp(redC, Math.min(1, ctx.fault * 1.2));
      coreMat.emissiveIntensity = energy * (1 - ff * 0.8);
      const pulse = 1 + 0.07 * ctx.audio + (ctx.reduced ? 0 : 0.035 * Math.sin(ctx.t * 3.1)) + 0.08 * k;
      core.scale.setScalar(pulse);
      plasma.rotation.y += dt * (0.4 + spin * 0.5);
      plasma.rotation.x += dt * 0.23;
      plasma.scale.setScalar(1 + 0.05 * Math.sin(ctx.t * 2.3) + 0.12 * k);
      wire.rotation.y -= dt * (0.25 + spin * 0.3);
      plasmaMat.opacity = 0.16 + 0.1 * ctx.focus + 0.12 * k;
      haloMat.opacity = (0.04 + 0.05 * ctx.focus + 0.06 * k + 0.03 * ctx.audio) * (1 - ff * 0.8);
      beamMat.opacity = 0.14 + 0.16 * ctx.focus + 0.1 * k;
      for (let i = 0; i < grooveMats.length; i++) {
        const m = grooveMats[i];
        m.emissive.copy(p.glow).lerp(redC, ctx.fault);
        m.emissiveIntensity = (1.3 + ctx.focus * 1.5 + k) * gm * (1 - ff * 0.6);
      }
      waistMat.emissiveIntensity = (1.5 + ctx.focus) * gm;
      pivotMat.emissiveIntensity = (1.5 + ctx.focus + k) * gm;
      for (let i = 0; i < NSP; i++) {
        spA[i] += dt * (0.8 + spin * 0.9) * (i % 2 ? 1 : -1);
        const r = 0.192;
        const tl = spT[i];
        _p.set(Math.cos(spA[i]) * r, C + Math.sin(spA[i]) * r * Math.sin(tl), Math.sin(spA[i]) * r * Math.cos(tl));
        _s.setScalar(0.007 * (1 + ctx.focus * 0.6 + k * 0.6));
        sparks.setMatrixAt(i, _m.compose(_p, _q.identity(), _s));
      }
      sparks.instanceMatrix.needsUpdate = true;
    },
    poke(_action: ActionKind, strength: number) {
      kick.hit(0.7 + strength * 0.7);
    },
  });
};

// -------------------------------------------------------------- candles --

const candles: Builder = (o) => {
  const p = o.palette;
  const q = o.quality;
  const rand = rng(o.seed || 0.19);
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const N = q === "high" ? 34 : 24;
  const M = N + 1;
  const X0 = -0.54;
  const X1 = 0.54;
  const dx = (X1 - X0) / (N - 1);
  const bw = dx * 0.62;
  const zOf = (x: number) => 0.04 - 0.14 * x * x;

  // Plinth, a dark backing and a glowing grid with price ticks.
  const plinth = mesh(rounded(1.26, 0.05, 0.4, 0.02, 3), lacquer(shade(p.dark, 1.2), 0.35));
  plinth.position.y = 0.025;
  body.add(plinth);
  const trim = mesh(rounded(1.28, 0.012, 0.42, 0.006, 2), metal(mixc(p.accent, WHITE, 0.2), 0.25));
  trim.position.y = 0.052;
  body.add(trim);
  const stripMat = glow(p.glow, 1.5);
  const strip = mesh(new THREE.BoxGeometry(1.16, 0.006, 0.006), stripMat, NS);
  strip.position.set(0, 0.025, 0.201);
  body.add(strip);
  const backing = mesh(rounded(1.26, 0.96, 0.02, 0.02, 2), lacquer(p.dark, 0.3));
  backing.position.set(0, 0.54, -0.215);
  body.add(backing);
  const gridTex = canvasTexture(1024, 768, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = rgba(p.glow, 0.35);
    g.lineWidth = 1.5;
    for (let y = 48; y < h; y += 96) {
      g.beginPath();
      g.moveTo(80, y + 0.5);
      g.lineTo(w - 16, y + 0.5);
      g.stroke();
      text(g, (100 + (h - y) * 0.13).toFixed(1), 70, y, 20, rgba(mixc(p.glow, WHITE, 0.4), 0.7), 600, "right", true);
    }
    g.strokeStyle = rgba(p.glow, 0.14);
    for (let x = 96; x < w; x += 64) {
      g.beginPath();
      g.moveTo(x + 0.5, 16);
      g.lineTo(x + 0.5, h - 16);
      g.stroke();
    }
    g.strokeStyle = rgba(p.glow, 0.8);
    g.lineWidth = 3;
    rr(g, 6, 6, w - 12, h - 12, 20);
    g.stroke();
  });
  const gridMat = beam(p.glow, 0.5);
  gridMat.map = gridTex;
  const grid = mesh(new THREE.PlaneGeometry(1.2, 0.9), gridMat, NS);
  grid.position.set(0, 0.54, -0.204);
  body.add(grid);

  // Instanced candles: octagonal lacquer bodies, glowing caps, wicks and holo stems.
  const bodyGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 8);
  bodyGeo.rotateY(Math.PI / 8);
  const bodyMat = lacquer(0xffffff, 0.28);
  bodyMat.flatShading = true;
  const bodies = new THREE.InstancedMesh(bodyGeo, bodyMat, M);
  bodies.castShadow = true;
  bodies.receiveShadow = true;
  const capGeo = new THREE.CylinderGeometry(0.56, 0.56, 1, 8);
  capGeo.rotateY(Math.PI / 8);
  const caps = new THREE.InstancedMesh(capGeo, hot(0xffffff), M * 2);
  const wicks = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 6), hot(0xffffff), M);
  const stems = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 6, 1, true), hot(0xffffff, true, 1), M);
  const ims = [bodies, caps, wicks, stems];
  for (const im of ims) {
    im.frustumCulled = false;
    body.add(im);
  }
  const lineMatP = hot(mixc(p.glow, WHITE, 0.3).multiplyScalar(1.5), true, 0.9);
  const priceLine = mesh(new THREE.BoxGeometry(1.2, 0.003, 0.003), lineMatP, NS);
  priceLine.position.z = -0.12;
  body.add(priceLine);
  const tagMat = hot(0xffffff);
  tagMat.map = labelTexture((o.label ?? "LIVE").toUpperCase(), { fg: css(p.dark), bg: css(mixc(p.glow, WHITE, 0.2)), w: 256, h: 96, weight: 800 });
  const tag = mesh(new THREE.PlaneGeometry(0.1, 0.038), tagMat, NS);
  tag.position.set(0.56, 0, -0.118);
  body.add(tag);

  const op = new Float32Array(M);
  const cl = new Float32Array(M);
  const hi = new Float32Array(M);
  const lo = new Float32Array(M);
  const vol = 0.06;
  let genIdx = 0;
  const ph = rand() * 6;
  let tcl = 0;
  let thi = 0;
  let tlo = 0;
  const gen = (prev: number, bias: number) => {
    const o0 = prev + (rand() - 0.5) * vol * 0.2;
    const drift = 0.028 * Math.sin(genIdx * 0.23 + ph) + bias;
    const c = o0 + drift + (rand() - 0.5) * 2 * vol;
    genIdx++;
    tcl = c;
    thi = Math.max(o0, c) + rand() * vol * 0.7;
    tlo = Math.min(o0, c) - rand() * vol * 0.7;
    return o0;
  };
  let prev = 0;
  for (let i = 0; i < M; i++) {
    op[i] = gen(prev, 0.004);
    cl[i] = tcl;
    hi[i] = thi;
    lo[i] = tlo;
    prev = tcl;
  }
  let vLo = Infinity;
  let vHi = -Infinity;
  for (let i = 0; i < M; i++) {
    vLo = Math.min(vLo, lo[i]);
    vHi = Math.max(vHi, hi[i]);
  }
  const upC = p.accent.clone();
  const downC = warmRed(p);
  const upHot = mixc(upC, WHITE, 0.25).multiplyScalar(2.2);
  const downHot = mixc(downC, WHITE, 0.2).multiplyScalar(2.2);
  const stemC = mixc(p.glow, p.dark, 0.2).multiplyScalar(0.16);

  const kick = new Kick();
  let age = rand() * 2;
  return kitObject(root, {
    footprint: 0.6,
    height: 1.0,
    anchors: {
      front: new THREE.Vector3(0, 0, 0.5),
      top: new THREE.Vector3(0, 1.0, 0),
      focus: new THREE.Vector3(0.45, 0.6, 0.05),
      handle: new THREE.Vector3(0.5, 0.06, 0.2),
    },
    update(ctx) {
      const dt = Math.min(ctx.dt, 0.05);
      const k = kick.step(dt, 1.1);
      idle(body, o.behavior === "spin" || o.behavior === "orbit" ? undefined : o.behavior, ctx, 0.4);
      const gm = glowMul(o.behavior, ctx);
      const period = (2.6 - 1.3 * ctx.focus) * (ctx.reduced ? 2 : 1);
      age += dt;
      const prog = o.behavior === "assemble" || ctx.progress > 0.001 ? clamp01(ctx.progress) : 0.55;
      const bias = (prog - 0.35) * 0.03 - ctx.fault * 0.03;
      if (age >= period) {
        age -= period;
        if (age > period) age = 0;
        op.copyWithin(0, 1);
        cl.copyWithin(0, 1);
        hi.copyWithin(0, 1);
        lo.copyWithin(0, 1);
        hi[M - 2] = Math.max(hi[M - 2], cl[M - 2]);
        lo[M - 2] = Math.min(lo[M - 2], cl[M - 2]);
        op[M - 1] = gen(cl[M - 2], bias);
      }
      // the live candle moves toward its target close, plus the poke surge
      const s = clamp01(age / period);
      const o0 = op[M - 1];
      const range = Math.max(0.05, vHi - vLo);
      const live = o0 + (tcl - o0) * smooth(s) + (ctx.reduced ? 0 : Math.sin(ctx.t * 7) * vol * 0.15) + k * range * 0.3;
      cl[M - 1] = live;
      hi[M - 1] = Math.max(o0, live, o0 + (thi - o0) * s);
      lo[M - 1] = Math.min(o0, live, o0 + (tlo - o0) * s);
      let mn = Infinity;
      let mx = -Infinity;
      for (let i = 0; i < M; i++) {
        if (lo[i] < mn) mn = lo[i];
        if (hi[i] > mx) mx = hi[i];
      }
      vLo = damp(vLo, mn, 2.5, dt);
      vHi = damp(vHi, mx, 2.5, dt);
      const ys = 0.8 / Math.max(0.05, vHi - vLo);
      const capBoost = (1 + ctx.focus * 0.6 + ctx.audio * 0.4) * gm;
      for (let i = 0; i < M; i++) {
        const x = X0 + (i - s) * dx;
        const z = zOf(x);
        const scl = i === 0 ? 1 - s : i === M - 1 ? smooth(s * 2.5) : 1;
        const jit = ctx.fault > 0.01 && !ctx.reduced ? (hash(i * 1.3 + Math.floor(ctx.t * 12)) - 0.5) * 0.02 * ctx.fault : 0;
        const yo = 0.12 + (op[i] - vLo) * ys + jit;
        const yc = 0.12 + (cl[i] - vLo) * ys + jit;
        const yh = 0.12 + (hi[i] - vLo) * ys + jit;
        const yl = 0.12 + (lo[i] - vLo) * ys + jit;
        let up = cl[i] >= op[i];
        if (ctx.fault > 0.01 && hash(i * 7.7 + Math.floor(ctx.t * 6)) < ctx.fault * 0.4) up = false;
        const w = bw * Math.max(0.001, scl);
        const bh = Math.max(0.006, Math.abs(yc - yo));
        const by = (yo + yc) / 2;
        _p.set(x, by, z);
        bodies.setMatrixAt(i, _m.compose(_p, _q.identity(), _s.set(w, bh, w)));
        bodies.setColorAt(i, up ? upC : downC);
        const latest = i === M - 1 ? 1 + k * 2.5 : 1;
        _c.copy(up ? upHot : downHot).multiplyScalar(capBoost * latest);
        _p.set(x, by + bh / 2, z);
        caps.setMatrixAt(i * 2, _m.compose(_p, _q, _s.set(w, 0.004, w)));
        caps.setColorAt(i * 2, _c);
        _p.set(x, by - bh / 2, z);
        caps.setMatrixAt(i * 2 + 1, _m.compose(_p, _q, _s.set(w, 0.004, w)));
        caps.setColorAt(i * 2 + 1, _c);
        _p.set(x, (yh + yl) / 2, z);
        wicks.setMatrixAt(i, _m.compose(_p, _q, _s.set(0.0028 * scl, Math.max(0.002, yh - yl), 0.0028 * scl)));
        _c.copy(up ? upC : downC).multiplyScalar(0.9 * gm);
        wicks.setColorAt(i, _c);
        const stemH = Math.max(0.001, yl - 0.055);
        _p.set(x, 0.055 + stemH / 2, z);
        stems.setMatrixAt(i, _m.compose(_p, _q, _s.set(0.004 * scl, stemH, 0.004 * scl)));
        stems.setColorAt(i, stemC);
      }
      for (let j = 0; j < ims.length; j++) {
        const im = ims[j];
        im.instanceMatrix.needsUpdate = true;
        if (im.instanceColor) im.instanceColor.needsUpdate = true;
      }
      const yl2 = 0.12 + (cl[M - 1] - vLo) * ys;
      priceLine.position.y = yl2;
      tag.position.y = yl2 + 0.03;
      lineMatP.opacity = 0.55 + 0.3 * ctx.focus + 0.3 * k;
      stripMat.emissiveIntensity = (1.1 + ctx.focus + k) * gm;
      gridMat.opacity = 0.35 + 0.2 * ctx.focus;
    },
    poke(_action: ActionKind, strength: number) {
      kick.hit(0.7 + strength * 0.6, 1.3);
    },
  });
};

// ---------------------------------------------------------------- chart --

const chart: Builder = (o) => {
  const p = o.palette;
  const q = o.quality;
  const rand = rng(o.seed || 0.74);
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  // Plinth with trim and a front label.
  const plinth = mesh(rounded(1.24, 0.06, 0.48, 0.022, 3), lacquer(shade(p.dark, 1.2), 0.35));
  plinth.position.y = 0.03;
  body.add(plinth);
  const trim = mesh(rounded(1.26, 0.012, 0.5, 0.006, 2), metal(mixc(p.accent, WHITE, 0.2), 0.25));
  trim.position.y = 0.062;
  body.add(trim);
  const lblMat = hot(0xffffff);
  lblMat.map = labelTexture((o.label ?? "GROWTH").toUpperCase(), { fg: css(mixc(p.glow, WHITE, 0.4)), bg: null, w: 512, h: 96, weight: 700 });
  lblMat.transparent = true;
  const lbl = mesh(new THREE.PlaneGeometry(0.34, 0.064), lblMat, NS);
  lbl.position.set(0, 0.03, 0.2412);
  body.add(lbl);

  // Back plate with gridlines and axis ticks.
  const plate = mesh(rounded(1.18, 0.88, 0.03, 0.02, 2), lacquer(p.dark, 0.3));
  plate.position.set(0, 0.06 + 0.45, -0.2);
  body.add(plate);
  const gridTex = canvasTexture(1024, 768, (g, w, h) => {
    g.fillStyle = rgba(shade(p.dark, 0.8), 1);
    g.fillRect(0, 0, w, h);
    g.strokeStyle = rgba(p.glow, 0.28);
    g.lineWidth = 1.5;
    for (let y = 64; y < h; y += 96) {
      g.beginPath();
      g.moveTo(84, y + 0.5);
      g.lineTo(w - 20, y + 0.5);
      g.stroke();
      text(g, `${Math.round((h - y) / 7.68)}`, 72, y, 22, rgba(mixc(p.glow, WHITE, 0.4), 0.7), 600, "right", true);
    }
    g.strokeStyle = rgba(p.glow, 0.12);
    for (let x = 84; x < w; x += 78) {
      g.beginPath();
      g.moveTo(x + 0.5, 20);
      g.lineTo(x + 0.5, h - 20);
      g.stroke();
    }
    g.strokeStyle = rgba(p.glow, 0.75);
    g.lineWidth = 3;
    rr(g, 6, 6, w - 12, h - 12, 22);
    g.stroke();
  });
  const gridMat = screenMat(gridTex, 0.9);
  const gridPl = mesh(new THREE.PlaneGeometry(1.12, 0.82), gridMat, NS);
  gridPl.position.set(0, 0.06 + 0.45, -0.1845);
  body.add(gridPl);

  // The series: a mountain with an upward trend.
  const n = 56;
  const xs = new Float32Array(n);
  const ys = new Float32Array(n);
  const f1 = 1.5 + rand() * 1.5;
  const f2 = 5 + rand() * 4;
  const ph = rand() * 6;
  let walk = 0;
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1);
    walk += (rand() - 0.47) * 0.04;
    xs[i] = -0.53 + u * 1.06;
    ys[i] = Math.min(0.8, Math.max(0.08, 0.16 + u * 0.42 + 0.08 * Math.sin(u * f1 * TAU + ph) + 0.035 * Math.sin(u * f2 * TAU) + walk));
  }
  const shape = new THREE.Shape();
  shape.moveTo(-0.53, 0);
  for (let i = 0; i < n; i++) shape.lineTo(xs[i], ys[i]);
  shape.lineTo(0.53, 0);
  shape.closePath();
  const depth = 0.16;
  const mtn = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.006,
    bevelSegments: q === "high" ? 3 : 1,
    curveSegments: 1,
    steps: 1,
  });
  mtn.translate(0, 0.068, -depth / 2);
  const gradTex = canvasTexture(8, 256, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, rgba(mixc(p.glow, WHITE, 0.2), 1));
    gr.addColorStop(0.3, rgba(mixc(p.glow, p.base, 0.5), 1));
    gr.addColorStop(1, rgba(shade(p.dark, 1.4), 1));
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
  });
  gradTex.repeat.set(1, 1 / 0.82);
  const capMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, map: gradTex, roughness: 0.3, metalness: 0.15, clearcoat: 1, clearcoatRoughness: 0.1 });
  capMat.emissive.set(0xffffff);
  capMat.emissiveMap = gradTex;
  capMat.emissiveIntensity = 0.35;
  const sideMat = lacquer(mixc(p.base, p.dark, 0.25), 0.3);
  body.add(mesh(mtn, [capMat, sideMat]));

  // Glowing top edge.
  const edgePts: THREE.Vector3[] = [];
  for (let i = 0; i < n; i++) edgePts.push(new THREE.Vector3(xs[i], ys[i] + 0.068 + 0.004, depth / 2 + 0.004));
  const edgeMat = glow(mixc(p.glow, WHITE, 0.2), 2.4);
  const edge = mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(edgePts, false, "centripetal"), q === "high" ? 220 : 110, 0.006, q === "high" ? 8 : 5, false), edgeMat, NS);
  body.add(edge);
  const backPts: THREE.Vector3[] = [];
  for (let i = 0; i < n; i++) backPts.push(new THREE.Vector3(xs[i], ys[i] + 0.068 + 0.004, -depth / 2 - 0.004));
  const backEdge = mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(backPts, false, "centripetal"), q === "high" ? 160 : 80, 0.003, 4, false), edgeMat, NS);
  body.add(backEdge);

  // Price marker riding the line, with a drop line and a level guide.
  const markerMat = glow(mixc(p.glow, WHITE, 0.4), 3);
  const marker = mesh(new THREE.SphereGeometry(0.022, seg(q, 28), seg(q, 20)), markerMat, NC);
  body.add(marker);
  const ringM = mesh(new THREE.TorusGeometry(0.034, 0.004, 6, seg(q, 36)), metal(mixc(p.accent, WHITE, 0.3), 0.2));
  marker.add(ringM);
  const haloMat = beam(p.glow, 0.12);
  const halo = mesh(new THREE.SphereGeometry(0.05, seg(q, 20), seg(q, 14)), haloMat, NS);
  marker.add(halo);
  const dropMat = hot(p.glow, true, 0.6);
  const drop = mesh(new THREE.BoxGeometry(0.003, 1, 0.003), dropMat, NS);
  body.add(drop);
  const level = mesh(new THREE.BoxGeometry(1, 0.0025, 0.0025), dropMat, NS);
  body.add(level);
  const sweepMat = beam(p.glow, 0);
  const sweep = mesh(new THREE.PlaneGeometry(0.035, 0.84), sweepMat, NS);
  sweep.position.set(-0.6, 0.48, 0.1);
  body.add(sweep);

  const kick = new Kick();
  const redC = warmRed(p);
  const edgeC = mixc(p.glow, WHITE, 0.2);
  let clock = rand() * 10;
  let sweepAge = 9;
  return kitObject(root, {
    footprint: 0.62,
    height: 0.96,
    anchors: {
      front: new THREE.Vector3(0, 0, 0.56),
      top: new THREE.Vector3(0, 0.95, -0.2),
      focus: new THREE.Vector3(0.2, 0.5, 0.1),
    },
    update(ctx) {
      const dt = Math.min(ctx.dt, 0.05);
      const k = kick.step(dt, 1.2);
      idle(body, o.behavior === "spin" || o.behavior === "orbit" ? undefined : o.behavior, ctx, 0.4);
      const gm = glowMul(o.behavior, ctx);
      const ff = faultFlick(ctx.t, ctx.fault);
      clock += dt * (0.6 + ctx.focus * 0.8 + k) * (ctx.reduced ? 0.4 : 1) * (1 - 0.7 * ctx.fault);
      const u = (clock * 0.07) % 1;
      const fi = u * (n - 1);
      const i0 = Math.min(n - 2, Math.floor(fi));
      const t = fi - i0;
      const jit = ctx.fault > 0.01 && !ctx.reduced ? (hash(Math.floor(ctx.t * 15)) - 0.5) * 0.03 * ctx.fault : 0;
      const mx = xs[i0] + (xs[i0 + 1] - xs[i0]) * t;
      const my = ys[i0] + (ys[i0 + 1] - ys[i0]) * t + 0.072 + jit;
      marker.position.set(mx, my + 0.02, depth / 2 + 0.01);
      marker.scale.setScalar(1 + 0.15 * Math.sin(ctx.t * 4) * (ctx.reduced ? 0 : 1) + k * 0.5);
      ringM.rotation.y += dt * 2;
      drop.position.set(mx, (my + 0.06) / 2, depth / 2 + 0.01);
      drop.scale.y = Math.max(0.001, my - 0.06);
      level.position.set((mx - 0.56) / 2, my + 0.02, -0.18);
      level.scale.x = Math.max(0.001, mx + 0.56);
      markerMat.emissiveIntensity = (2.4 + ctx.focus * 1.5 + k * 2) * gm;
      edgeMat.emissive.copy(edgeC).lerp(redC, ctx.fault);
      edgeMat.emissiveIntensity = (1.8 + ctx.focus * 1.6 + ctx.audio * 0.8 + k) * gm * (1 - ff * 0.85);
      capMat.emissiveIntensity = (0.28 + ctx.focus * 0.25 + k * 0.3) * gm;
      gridMat.emissiveIntensity = 0.75 + ctx.focus * 0.4;
      haloMat.opacity = 0.08 + ctx.focus * 0.1 + k * 0.1;
      dropMat.opacity = 0.35 + 0.35 * ctx.focus;
      sweepAge += dt;
      if (sweepAge < 1.2) {
        const sx = -0.56 + (sweepAge / 1.2) * 1.12;
        sweep.position.x = sx;
        sweepMat.opacity = 0.35 * Math.sin((sweepAge / 1.2) * Math.PI);
      } else sweepMat.opacity = 0;
    },
    poke(_action: ActionKind, strength: number) {
      kick.hit(0.6 + strength * 0.6);
      sweepAge = 0;
    },
  });
};

// ---------------------------------------------------------------- coins --

/** Turn an open cylinder's wall into a reeded (ridged) coin edge. */
function reed(geo: THREE.CylinderGeometry, radial: number, amount: number): void {
  const pos = geo.getAttribute("position") as THREE.BufferAttribute;
  for (let v = 0; v < pos.count; v++) {
    const x = v % (radial + 1);
    if (x % 2 === 1) {
      pos.setX(v, pos.getX(v) * (1 - amount));
      pos.setZ(v, pos.getZ(v) * (1 - amount));
    }
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
}

const coins: Builder = (o) => {
  const p = o.palette;
  const q = o.quality;
  const rand = rng(o.seed || 0.58);
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const R = 0.1;
  const H = 0.024;
  const gold = goldOf(p);
  const goldMat = metal(gold, 0.2);

  // Tray: a lacquer dish with a felt inlay and a glowing rim.
  const trayProf = [v2(0, 0), v2(0.56, 0), v2(0.585, 0.012), v2(0.58, 0.03), v2(0.562, 0.037), v2(0.545, 0.027), v2(0.53, 0.02), v2(0, 0.02)];
  body.add(mesh(new THREE.LatheGeometry(trayProf, seg(q, 72)), lacquer(shade(p.dark, 1.25), 0.3)));
  const felt = mesh(new THREE.CircleGeometry(0.532, seg(q, 64)), std(mixc(p.dark, p.base, 0.35), { rough: 1 }), { cast: false, receive: true });
  felt.rotation.x = -Math.PI / 2;
  felt.position.y = 0.0205;
  body.add(felt);
  const rimMat = glow(p.glow, 1.4);
  const rim = mesh(new THREE.TorusGeometry(0.566, 0.0035, 6, seg(q, 64)), rimMat, NS);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.037;
  body.add(rim);
  const trayTop = 0.0205;

  // Geometries: a cheap stack coin and a detailed hero coin (lathe relief + reeded edge).
  const edgeSeg = seg(q, 40);
  const edge1 = new THREE.CylinderGeometry(R, R, H, edgeSeg, 1, true);
  reed(edge1, edgeSeg, 0.018);
  const capT = new THREE.CircleGeometry(R * 0.985, seg(q, 28));
  capT.rotateX(-Math.PI / 2);
  capT.translate(0, H / 2, 0);
  const capB = new THREE.CircleGeometry(R * 0.985, seg(q, 28));
  capB.rotateX(Math.PI / 2);
  capB.translate(0, -H / 2, 0);
  const stackGeo = mergeGeometries([edge1, capT, capB]) ?? edge1;
  if (stackGeo !== edge1) {
    edge1.dispose();
    capT.dispose();
    capB.dispose();
  }
  const fh = 0.0095;
  const rimH = H / 2;
  const heroProf = [
    v2(0, -fh + 0.0005),
    v2(0.6 * R, -fh + 0.0005),
    v2(0.62 * R, -fh - 0.0012),
    v2(0.68 * R, -fh - 0.0012),
    v2(0.7 * R, -fh),
    v2(0.86 * R, -fh),
    v2(0.88 * R, -rimH),
    v2(0.98 * R, -rimH),
    v2(0.98 * R, rimH),
    v2(0.88 * R, rimH),
    v2(0.86 * R, fh),
    v2(0.7 * R, fh),
    v2(0.68 * R, fh + 0.0012),
    v2(0.62 * R, fh + 0.0012),
    v2(0.6 * R, fh - 0.0005),
    v2(0, fh - 0.0005),
  ];
  const heroLathe = new THREE.LatheGeometry(heroProf, seg(q, 32));
  const edge2 = new THREE.CylinderGeometry(R, R, H, edgeSeg, 1, true);
  reed(edge2, edgeSeg, 0.02);
  const heroGeo = mergeGeometries([heroLathe, edge2]) ?? heroLathe;
  if (heroGeo !== heroLathe) {
    heroLathe.dispose();
    edge2.dispose();
  }
  const sym = (o.label ?? "J").trim().charAt(0).toUpperCase() || "J";
  const emblemTex = canvasTexture(256, 256, (g, w) => {
    g.fillStyle = "#000000";
    g.fillRect(0, 0, w, w);
    g.fillStyle = "#ffffff";
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * TAU;
      g.beginPath();
      g.arc(w / 2 + Math.cos(a) * w * 0.42, w / 2 + Math.sin(a) * w * 0.42, w * 0.018, 0, TAU);
      g.fill();
    }
    g.strokeStyle = "#bbbbbb";
    g.lineWidth = w * 0.02;
    g.beginPath();
    g.arc(w / 2, w / 2, w * 0.35, 0, TAU);
    g.stroke();
    text(g, sym, w / 2, w / 2 + w * 0.02, Math.round(w * 0.44), "#ffffff", 800, "center");
  });
  const emblemMat = metal(gold, 0.18);
  emblemMat.bumpMap = emblemTex;
  emblemMat.bumpScale = 2;
  const emblemGeo = new THREE.CircleGeometry(0.595 * R, seg(q, 40));
  const addEmblems = (coin: THREE.Object3D, both: boolean) => {
    const top = mesh(emblemGeo, emblemMat, NC);
    top.rotation.x = -Math.PI / 2;
    top.position.y = fh - 0.0001;
    coin.add(top);
    if (both) {
      const bot = mesh(emblemGeo, emblemMat, NC);
      bot.rotation.x = Math.PI / 2;
      bot.position.y = -fh + 0.0001;
      coin.add(bot);
    }
  };

  // Stacks, kept clear of the spinner and the rolling path.
  const spin = new THREE.Vector2(0.12, 0.28);
  const S = 3 + Math.floor(rand() * 4);
  const spots: THREE.Vector2[] = [];
  let tries = 0;
  while (spots.length < S && tries++ < 500) {
    const a = rand() * TAU;
    const r = spots.length === 0 ? 0.05 : 0.1 + rand() * 0.16;
    const c = new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r - 0.04);
    if (c.length() > 0.27 || c.distanceTo(spin) < 0.235) continue;
    let ok = true;
    for (const s of spots) if (s.distanceTo(c) < 0.215) ok = false;
    if (ok) spots.push(c);
  }
  const maxCoins = q === "high" ? 36 : 24;
  const heights: number[] = [];
  let total = 0;
  for (let i = 0; i < spots.length; i++) {
    const hgt = Math.max(2, Math.min(3 + Math.floor(rand() * 10), maxCoins - total - (spots.length - i - 1) * 2));
    heights.push(hgt);
    total += hgt - 1;
  }
  const stackIM = new THREE.InstancedMesh(stackGeo, goldMat, Math.max(1, total));
  stackIM.castShadow = true;
  stackIM.receiveShadow = true;
  const heroes: THREE.Group[] = [];
  const heroBase: number[] = [];
  const stacksG = new THREE.Group();
  body.add(stacksG);
  let ci = 0;
  for (let s = 0; s < spots.length; s++) {
    for (let i = 0; i < heights[s] - 1; i++) {
      _p.set(spots[s].x + (rand() - 0.5) * 0.01, trayTop + H / 2 + i * H, spots[s].y + (rand() - 0.5) * 0.01);
      _q.setFromEuler(new THREE.Euler((rand() - 0.5) * 0.03, rand() * TAU, (rand() - 0.5) * 0.03));
      stackIM.setMatrixAt(ci, _m.compose(_p, _q, _s.set(1, 1, 1)));
      stackIM.setColorAt(ci, _c.setRGB(0.92 + rand() * 0.12, 0.92 + rand() * 0.1, 0.9 + rand() * 0.1));
      ci++;
    }
    const hero = new THREE.Group();
    const y = trayTop + H / 2 + (heights[s] - 1) * H;
    hero.position.set(spots[s].x, y, spots[s].y);
    hero.rotation.y = rand() * TAU;
    const hm = mesh(heroGeo, goldMat);
    hero.add(hm);
    addEmblems(hm, false);
    stacksG.add(hero);
    heroes.push(hero);
    heroBase.push(y);
  }
  stackIM.count = ci;
  stackIM.computeBoundingSphere();
  stacksG.add(stackIM);
  let tallest = 0;
  for (let s = 1; s < heights.length; s++) if (heights[s] > heights[tallest]) tallest = s;

  // A coin rolling around the rim, and one spinning on its edge.
  const rollPivot = new THREE.Group();
  body.add(rollPivot);
  const rollG = new THREE.Group();
  const RP = 0.44;
  rollG.position.set(RP, trayTop + R * 0.99, 0);
  rollG.rotation.z = 0.12;
  rollPivot.add(rollG);
  const rollSpin = new THREE.Group();
  rollG.add(rollSpin);
  const rollCoin = mesh(heroGeo, goldMat);
  rollCoin.rotation.z = Math.PI / 2;
  rollSpin.add(rollCoin);
  addEmblems(rollCoin, true);
  const spinG = new THREE.Group();
  spinG.position.set(spin.x, trayTop, spin.y);
  body.add(spinG);
  const tiltG = new THREE.Group();
  spinG.add(tiltG);
  const spinCoin = mesh(heroGeo, goldMat);
  spinCoin.rotation.x = Math.PI / 2;
  spinCoin.position.y = R;
  tiltG.add(spinCoin);
  addEmblems(spinCoin, true);

  const kick = new Kick();
  let theta = rand() * TAU;
  let psi = 0;
  let spinRate = 6;
  let flipAge = 9;
  let flipH = 0.18;
  return kitObject(root, {
    footprint: 0.58,
    height: 0.28,
    anchors: {
      front: new THREE.Vector3(0, 0, 0.68),
      top: new THREE.Vector3(spots[tallest]?.x ?? 0, heroBase[tallest] ?? 0.2, spots[tallest]?.y ?? 0),
      focus: new THREE.Vector3(spin.x, 0.12, spin.y),
      handle: new THREE.Vector3(spin.x, 0.1, spin.y + 0.1),
    },
    update(ctx) {
      const dt = Math.min(ctx.dt, 0.05);
      const k = kick.step(dt, 1);
      const amp = ctx.reduced ? 0.3 : 1;
      const gm = glowMul(o.behavior, ctx);
      if (o.behavior === "spin" || o.behavior === "orbit") idle(body, o.behavior, ctx, 0.3);
      // rolling coin
      const roll = (0.35 + ctx.focus * 0.4) * amp * (ctx.fault > 0.01 && hash(Math.floor(ctx.t * 5)) > 0.6 ? 0.2 : 1);
      theta += dt * roll;
      rollPivot.rotation.y = theta;
      rollSpin.rotation.x = (-theta * RP) / R;
      // spinning coin
      spinRate = damp(spinRate, (5 + ctx.focus * 6) * amp + k * 14, 1.5, dt);
      psi += dt * spinRate;
      spinG.rotation.y = psi;
      tiltG.rotation.z = (0.07 + 0.04 * Math.sin(psi * 0.35) + ctx.fault * 0.25 * (0.5 + 0.5 * Math.sin(ctx.t * 9))) * amp;
      // flip the tallest stack's top coin
      flipAge += dt;
      const hero = heroes[tallest];
      if (hero) {
        const dur = 0.9;
        if (flipAge < dur) {
          const u = flipAge / dur;
          hero.position.y = heroBase[tallest] + 4 * flipH * u * (1 - u);
          hero.rotation.x = u * TAU * 2;
        } else {
          hero.position.y = heroBase[tallest];
          hero.rotation.x = 0;
        }
      }
      // faults make the stacks shiver
      stacksG.rotation.z = ctx.fault > 0.01 && !ctx.reduced ? Math.sin(ctx.t * 37) * 0.006 * ctx.fault : 0;
      rimMat.emissiveIntensity = (1.1 + ctx.focus * 1.2 + k + ctx.audio * 0.5) * gm;
      goldMat.emissive.copy(gold);
      goldMat.emissiveIntensity = 0.04 + 0.12 * ctx.focus + 0.25 * k;
    },
    poke(_action: ActionKind, strength: number) {
      kick.hit(0.6 + strength * 0.6);
      flipAge = 0;
      flipH = 0.12 + strength * 0.1;
    },
  });
};

// ---------------------------------------------------------------- gears --

/** An involute-ish spur gear with a bore and lightening cut-outs, bevelled. */
function gearGeometry(n: number, m: number, depth: number, holeR: number, spokes: number, q: Quality): THREE.ExtrudeGeometry {
  const R = (m * n) / 2;
  const Ro = R + m;
  const Rr = R - 1.25 * m;
  const P = TAU / n;
  const prof: [number, number][] = [
    [-0.5, Rr],
    [-0.32, Rr],
    [-0.2, R],
    [-0.14, Ro - 0.15 * m],
    [-0.08, Ro],
    [0.08, Ro],
    [0.14, Ro - 0.15 * m],
    [0.2, R],
    [0.32, Rr],
  ];
  const shape = new THREE.Shape();
  for (let k = 0; k < n; k++) {
    for (let j = 0; j < prof.length; j++) {
      const a = (k + prof[j][0]) * P;
      const x = Math.cos(a) * prof[j][1];
      const y = Math.sin(a) * prof[j][1];
      if (k === 0 && j === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }
  }
  shape.closePath();
  const bore = new THREE.Path();
  bore.absarc(0, 0, holeR, 0, TAU, true);
  shape.holes.push(bore);
  const Ri = Rr - Math.max(m * 1.5, R * 0.14);
  const Rh = holeR + Math.max(0.02, R * 0.16);
  if (spokes > 0 && Ri - Rh > 0.035) {
    const span = TAU / spokes;
    const ws = Math.max(0.018, R * 0.14);
    for (let s = 0; s < spokes; s++) {
      const ao1 = s * span + Math.asin(Math.min(0.9, ws / 2 / Ri));
      const ao2 = (s + 1) * span - Math.asin(Math.min(0.9, ws / 2 / Ri));
      const ai1 = s * span + Math.asin(Math.min(0.9, ws / 2 / Rh));
      const ai2 = (s + 1) * span - Math.asin(Math.min(0.9, ws / 2 / Rh));
      if (ai2 - ai1 < 0.12) continue;
      const cut = new THREE.Path();
      cut.moveTo(Math.cos(ao1) * Ri, Math.sin(ao1) * Ri);
      cut.absarc(0, 0, Ri, ao1, ao2, false);
      cut.lineTo(Math.cos(ai2) * Rh, Math.sin(ai2) * Rh);
      cut.absarc(0, 0, Rh, ai2, ai1, true);
      cut.closePath();
      shape.holes.push(cut);
    }
  }
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.004,
    bevelSegments: 1,
    curveSegments: q === "high" ? 7 : 5,
    steps: 1,
  });
  geo.translate(0, 0, -depth / 2);
  return geo;
}

const gears: Builder = (o) => {
  const p = o.palette;
  const q = o.quality;
  const rand = rng(o.seed || 0.31);
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  // Base, back plate with rivets and a glowing frame line.
  const base = mesh(rounded(1.2, 0.08, 0.36, 0.03, 3), lacquer(shade(p.dark, 1.3), 0.35));
  base.position.y = 0.04;
  body.add(base);
  const btrim = mesh(rounded(1.22, 0.012, 0.38, 0.006, 2), metal(mixc(p.accent, WHITE, 0.2), 0.25));
  btrim.position.y = 0.082;
  body.add(btrim);
  const plate = mesh(rounded(1.12, 0.86, 0.04, 0.03, 3), lacquer(p.dark, 0.3));
  plate.position.set(0, 0.53, -0.09);
  body.add(plate);
  const frameMat = glow(p.glow, 1.4);
  for (const [w, h, x, y] of [[1.06, 0.005, 0, 0.955], [1.06, 0.005, 0, 0.105], [0.005, 0.85, -0.53, 0.53], [0.005, 0.85, 0.53, 0.53]]) {
    const fm = mesh(new THREE.BoxGeometry(w, h, 0.004), frameMat, NS);
    fm.position.set(x, y, -0.068);
    body.add(fm);
  }
  const rivetN = 24;
  const rivets = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.008, 0.008, 0.008, 6), metal(mixc(p.base, WHITE, 0.4), 0.25), rivetN);
  const rq = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
  for (let i = 0; i < rivetN; i++) {
    const u = i / rivetN;
    let x: number;
    let y: number;
    if (u < 0.25) {
      x = -0.52 + u * 4 * 1.04;
      y = 0.935;
    } else if (u < 0.5) {
      x = 0.52;
      y = 0.935 - (u - 0.25) * 4 * 0.81;
    } else if (u < 0.75) {
      x = 0.52 - (u - 0.5) * 4 * 1.04;
      y = 0.125;
    } else {
      x = -0.52;
      y = 0.125 + (u - 0.75) * 4 * 0.81;
    }
    rivets.setMatrixAt(i, _m.compose(_p.set(x, y, -0.068), rq, _s.set(1, 1, 1)));
  }
  rivets.computeBoundingSphere();
  body.add(rivets);
  const lblMat = hot(0xffffff);
  lblMat.map = labelTexture((o.label ?? "ENGINE").toUpperCase(), { fg: css(mixc(p.glow, WHITE, 0.4)), bg: null, w: 512, h: 96, weight: 700 });
  lblMat.transparent = true;
  const lbl = mesh(new THREE.PlaneGeometry(0.34, 0.064), lblMat, NS);
  lbl.position.set(0, 0.042, 0.1812);
  body.add(lbl);

  // The train: tooth counts and the angle from each gear to the next.
  const teeth = q === "high" ? [22, 12, 17, 10] : [20, 11, 15, 10];
  const mirror = rand() < 0.5;
  const phis = [0.75, -0.6, 1.2].map((a) => (mirror ? Math.PI - a : a));
  const cu: THREE.Vector2[] = [new THREE.Vector2(0, 0)];
  for (let i = 0; i < teeth.length - 1; i++) {
    const d = (teeth[i] + teeth[i + 1]) / 2;
    cu.push(new THREE.Vector2(cu[i].x + Math.cos(phis[i]) * d, cu[i].y + Math.sin(phis[i]) * d));
  }
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < teeth.length; i++) {
    const ro = teeth[i] / 2 + 1;
    minX = Math.min(minX, cu[i].x - ro);
    maxX = Math.max(maxX, cu[i].x + ro);
    minY = Math.min(minY, cu[i].y - ro);
    maxY = Math.max(maxY, cu[i].y + ro);
  }
  const mod = Math.min(1.0 / (maxX - minX), 0.78 / (maxY - minY));
  const depth = 0.05;
  const gearMats: THREE.Material[] = [
    metal(mixc(p.base, WHITE, 0.45), 0.28),
    lacquer(p.accent, 0.3),
    metal(mixc(goldOf(p), p.base, 0.25), 0.24),
    lacquer(mixc(p.base, p.dark, 0.15), 0.3),
  ];
  const axleMat = metal(mixc(p.base, WHITE, 0.6), 0.2);
  const hubGlows: THREE.MeshStandardMaterial[] = [];
  const groups: THREE.Group[] = [];
  const centers: THREE.Vector3[] = [];
  for (let i = 0; i < teeth.length; i++) {
    const n = teeth[i];
    const Rg = (mod * n) / 2;
    const holeR = Math.max(0.014, Rg * 0.13);
    const c = new THREE.Vector3((cu[i].x - (minX + maxX) / 2) * mod, (cu[i].y - minY) * mod + 0.13, 0);
    centers.push(c);
    const g = new THREE.Group();
    g.position.copy(c);
    body.add(g);
    groups.push(g);
    g.add(mesh(gearGeometry(n, mod, depth, holeR, n >= 15 ? (n >= 20 ? 6 : 5) : 0, q), gearMats[i % gearMats.length]));
    const hub = mesh(new THREE.CylinderGeometry(holeR + 0.014, holeR + 0.014, depth + 0.014, seg(q, 32)), axleMat);
    hub.rotation.x = Math.PI / 2;
    g.add(hub);
    const hg = glow(p.glow, 1.8);
    hubGlows.push(hg);
    const ring = mesh(new THREE.TorusGeometry(holeR + 0.007, 0.0025, 6, seg(q, 32)), hg, NS);
    ring.position.z = depth / 2 + 0.008;
    g.add(ring);
    for (let b = 0; b < 4; b++) {
      const bolt = mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.006, 6), axleMat, NC);
      const a = (b / 4) * TAU + 0.4;
      bolt.rotation.x = Math.PI / 2;
      bolt.position.set(Math.cos(a) * (holeR + 0.009), Math.sin(a) * (holeR + 0.009), depth / 2 + 0.009);
      g.add(bolt);
    }
    const axle = mesh(new THREE.CylinderGeometry(holeR * 0.85, holeR * 0.85, depth + 0.08, seg(q, 24)), axleMat);
    axle.rotation.x = Math.PI / 2;
    axle.position.set(c.x, c.y, -0.03);
    body.add(axle);
  }
  // Crank handle on the big gear.
  const R0 = (mod * teeth[0]) / 2;
  const arm = mesh(rounded(0.03, R0 * 0.78, 0.012, 0.006, 1), lacquer(p.dark, 0.3));
  arm.position.set(0, R0 * 0.39, depth / 2 + 0.014);
  groups[0].add(arm);
  const knob = mesh(new THREE.CylinderGeometry(0.014, 0.016, 0.05, seg(q, 20)), axleMat);
  knob.rotation.x = Math.PI / 2;
  knob.position.set(0, R0 * 0.75, depth / 2 + 0.044);
  groups[0].add(knob);
  const knobCap = mesh(new THREE.CylinderGeometry(0.0145, 0.0145, 0.004, seg(q, 20)), glow(p.accent, 2), NS);
  knobCap.rotation.x = Math.PI / 2;
  knobCap.position.set(0, R0 * 0.75, depth / 2 + 0.07);
  groups[0].add(knobCap);

  const theta = new Float32Array(teeth.length);
  theta[0] = rand() * TAU;
  const kick = new Kick();
  const redC = warmRed(p);
  let omega = 0.5;
  return kitObject(root, {
    footprint: 0.6,
    height: 0.96,
    anchors: {
      front: new THREE.Vector3(0, 0, 0.5),
      top: new THREE.Vector3(0, 0.96, -0.09),
      handle: new THREE.Vector3(centers[0].x, centers[0].y + R0 * 0.75, depth / 2 + 0.07),
      focus: new THREE.Vector3(centers[1].x, centers[1].y, 0.05),
    },
    update(ctx) {
      const dt = Math.min(ctx.dt, 0.05);
      const k = kick.step(dt, 0.9);
      idle(body, o.behavior === "spin" || o.behavior === "orbit" ? undefined : o.behavior, ctx, 0.4);
      const gm = glowMul(o.behavior, ctx);
      const ff = faultFlick(ctx.t, ctx.fault);
      const target = (0.45 + 1.8 * ctx.focus + 0.4 * busy(ctx) + 2.5 * k) * (ctx.reduced ? 0.35 : 1) * (1 - 0.95 * ctx.fault);
      omega = damp(omega, target, 2.5, dt);
      theta[0] += omega * dt;
      if (ctx.fault > 0.01 && !ctx.reduced) theta[0] += Math.sin(ctx.t * 43) * 0.004 * ctx.fault * (hash(Math.floor(ctx.t * 7)) > 0.4 ? 1 : 0.2);
      for (let i = 1; i < teeth.length; i++) {
        const ph = phis[i - 1];
        theta[i] = ph + Math.PI - Math.PI / teeth[i] - (theta[i - 1] - ph) * (teeth[i - 1] / teeth[i]);
      }
      for (let i = 0; i < teeth.length; i++) {
        groups[i].rotation.z = theta[i];
        const shake = ctx.fault > 0.01 && !ctx.reduced && i === 1 ? Math.sin(ctx.t * 51) * 0.003 * ctx.fault : 0;
        groups[i].position.x = centers[i].x + shake;
        const hg = hubGlows[i];
        hg.emissive.copy(p.glow).lerp(redC, ctx.fault);
        hg.emissiveIntensity = (1.4 + ctx.focus * 1.4 + k * 1.5) * gm * (1 - ff * 0.8);
      }
      frameMat.emissiveIntensity = (1 + ctx.focus * 0.8 + k * 0.5) * gm;
    },
    poke(_action: ActionKind, strength: number) {
      kick.hit(0.6 + strength * 0.6);
    },
  });
};

// ------------------------------------------------------------- conveyor --

const conveyor: Builder = (o) => {
  const p = o.palette;
  const q = o.quality;
  const rand = rng(o.seed || 0.47);
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const beltY = 0.46;
  const xA = -0.44;
  const xB = 0.36;
  const beltLen = xB - xA;
  const xm = (xA + xB) / 2;
  const BW = 0.26;
  const paint = lacquer(p.accent, 0.35);
  const steel = metal(mixc(p.base, WHITE, 0.45), 0.3);
  const darkSteel = metal(mixc(p.dark, p.base, 0.35), 0.4);
  const railGlow = glow(p.glow, 1.4);

  // Side rails with glow strips.
  for (const sgn of [-1, 1]) {
    const rail = mesh(rounded(beltLen + 0.12, 0.06, 0.024, 0.01, 2), paint);
    rail.position.set(xm, beltY - 0.02, sgn * (BW / 2 + 0.022));
    body.add(rail);
    const st = mesh(new THREE.BoxGeometry(beltLen + 0.06, 0.005, 0.004), railGlow, NS);
    st.position.set(xm, beltY - 0.02, sgn * (BW / 2 + 0.0355));
    body.add(st);
  }
  // Drums.
  const drumR = 0.034;
  const drumGeo = new THREE.CylinderGeometry(drumR, drumR, BW + 0.012, seg(q, 32));
  const drums: THREE.Mesh[] = [];
  for (const x of [xA, xB]) {
    const d = mesh(drumGeo, steel);
    d.rotation.x = Math.PI / 2;
    d.position.set(x, beltY - drumR - 0.004, 0);
    body.add(d);
    drums.push(d);
  }
  // Belt: textured top, rubber body, return run underneath.
  const beltTex = canvasTexture(256, 128, (g, w, h) => {
    g.fillStyle = rgba(shade(p.dark, 1.1), 1);
    g.fillRect(0, 0, w, h);
    g.strokeStyle = rgba(mixc(p.dark, p.base, 0.35), 1);
    g.lineWidth = 10;
    for (let x = -64; x < w + 64; x += 64) {
      g.beginPath();
      g.moveTo(x, 10);
      g.lineTo(x + 34, h / 2);
      g.lineTo(x, h - 10);
      g.stroke();
    }
    g.fillStyle = rgba(p.glow, 0.95);
    g.fillRect(0, 4, w * 0.4, 5);
    g.fillRect(0, h - 9, w * 0.4, 5);
  });
  beltTex.wrapS = THREE.RepeatWrapping;
  beltTex.repeat.set(beltLen / 0.2, 1);
  const beltMat = std(0xffffff, { rough: 0.75, map: beltTex });
  beltMat.emissive.set(0xffffff);
  beltMat.emissiveMap = beltTex;
  beltMat.emissiveIntensity = 0.25;
  const top = mesh(new THREE.PlaneGeometry(beltLen, BW), beltMat, NC);
  top.rotation.x = -Math.PI / 2;
  top.position.set(xm, beltY, 0);
  body.add(top);
  const rubber = std(p.dark, { rough: 0.85 });
  const beltBody = mesh(new THREE.BoxGeometry(beltLen, 0.005, BW), rubber);
  beltBody.position.set(xm, beltY - 0.003, 0);
  body.add(beltBody);
  const retTex = beltTex.clone();
  retTex.needsUpdate = true;
  const retMat = std(0xffffff, { rough: 0.75, map: retTex });
  const ret = mesh(new THREE.PlaneGeometry(beltLen, BW), retMat, NC);
  ret.rotation.x = Math.PI / 2;
  ret.position.set(xm, beltY - 2 * drumR - 0.008, 0);
  body.add(ret);
  const rollers = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.016, 0.016, BW - 0.01, seg(q, 16)), steel, 7);
  const rq = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
  for (let i = 0; i < 7; i++) rollers.setMatrixAt(i, _m.compose(_p.set(xA + ((i + 1) * beltLen) / 8, beltY - 0.022, 0), rq, _s.set(1, 1, 1)));
  rollers.computeBoundingSphere();
  body.add(rollers);

  // Legs, braces, feet, a motor.
  const legH = beltY - 0.05;
  for (const x of [xA + 0.04, xm, xB - 0.04]) {
    for (const sgn of [-1, 1]) {
      const leg = mesh(rounded(0.03, legH, 0.03, 0.008, 1), darkSteel);
      leg.position.set(x, legH / 2, sgn * (BW / 2 + 0.02));
      body.add(leg);
      const foot = mesh(rounded(0.06, 0.012, 0.06, 0.004, 1), darkSteel);
      foot.position.set(x, 0.006, sgn * (BW / 2 + 0.02));
      body.add(foot);
    }
    const cross = mesh(new THREE.BoxGeometry(0.012, 0.012, BW + 0.04), darkSteel);
    cross.position.set(x, 0.12, 0);
    body.add(cross);
  }
  for (const sgn of [-1, 1]) {
    const lb = mesh(new THREE.BoxGeometry(beltLen - 0.08, 0.012, 0.012), darkSteel);
    lb.position.set(xm, 0.12, sgn * (BW / 2 + 0.02));
    body.add(lb);
  }
  const motor = mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.08, seg(q, 28)), lacquer(p.base, 0.3));
  motor.rotation.x = Math.PI / 2;
  motor.position.set(xB, beltY - drumR - 0.004, -(BW / 2 + 0.075));
  body.add(motor);
  const motorRing = mesh(new THREE.TorusGeometry(0.03, 0.003, 6, seg(q, 28)), railGlow, NS);
  motorRing.position.set(xB, beltY - drumR - 0.004, -(BW / 2 + 0.116));
  body.add(motorRing);

  // Control console with buttons, and a beacon on the frame.
  const post = mesh(rounded(0.03, 0.22, 0.03, 0.008, 1), darkSteel);
  post.position.set(xA + 0.12, 0.11, BW / 2 + 0.11);
  body.add(post);
  const ctrl = mesh(rounded(0.12, 0.1, 0.07, 0.014, 2), lacquer(p.base, 0.3));
  ctrl.position.set(xA + 0.12, 0.27, BW / 2 + 0.11);
  ctrl.rotation.x = -0.35;
  body.add(ctrl);
  const btnMat = glow(p.glow, 1.6);
  const stopMat = lacquer(warmRed(p), 0.3);
  for (let i = 0; i < 3; i++) {
    const b = mesh(new THREE.CylinderGeometry(i === 2 ? 0.014 : 0.01, i === 2 ? 0.014 : 0.01, 0.012, seg(q, 16)), i === 2 ? stopMat : btnMat, NC);
    b.rotation.x = Math.PI / 2 - 0.35;
    b.position.set(xA + 0.085 + i * 0.035, 0.28, BW / 2 + 0.148);
    body.add(b);
  }
  const bPost = mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.08, 8), steel);
  bPost.position.set(xB - 0.02, beltY + 0.05, -(BW / 2 + 0.022));
  body.add(bPost);
  const beaconMat = glow(p.accent, 2);
  const beacon = mesh(new THREE.SphereGeometry(0.018, seg(q, 20), seg(q, 10), 0, TAU, 0, Math.PI / 2), beaconMat, NC);
  beacon.position.set(xB - 0.02, beltY + 0.09, -(BW / 2 + 0.022));
  body.add(beacon);

  // Hopper above the start, on two posts.
  const hopX = xA + 0.06;
  const hop = mesh(new THREE.CylinderGeometry(0.115, 0.075, 0.12, 4, 1, true), metal(mixc(p.base, WHITE, 0.35), 0.3));
  (hop.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
  hop.rotation.y = Math.PI / 4;
  hop.position.set(hopX, 0.72, 0);
  body.add(hop);
  const hopRim = mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.014, 4, 1, true), paint);
  (hopRim.material as THREE.MeshPhysicalMaterial).side = THREE.DoubleSide;
  hopRim.rotation.y = Math.PI / 4;
  hopRim.position.set(hopX, 0.78, 0);
  body.add(hopRim);
  for (const sgn of [-1, 1]) {
    const hp = mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.7 - beltY, 8), steel);
    hp.position.set(hopX, beltY + (0.7 - beltY) / 2 + 0.01, sgn * (BW / 2 + 0.022));
    body.add(hp);
  }
  const hArm = mesh(new THREE.BoxGeometry(0.012, 0.012, BW + 0.06), steel);
  hArm.position.set(hopX, 0.69, 0);
  body.add(hArm);

  // Bin at the end.
  const binX = xB + 0.17;
  const binMat = lacquer(mixc(p.dark, p.base, 0.4), 0.35);
  const binParts: [number, number, number, number, number, number][] = [
    [0.2, 0.014, 0.28, 0, 0.007, 0],
    [0.2, 0.13, 0.014, 0, 0.065, 0.133],
    [0.2, 0.13, 0.014, 0, 0.065, -0.133],
    [0.014, 0.13, 0.28, 0.093, 0.065, 0],
    [0.014, 0.13, 0.28, -0.093, 0.065, 0],
  ];
  for (const [w, h, d, x, y, z] of binParts) {
    const bp = mesh(rounded(w, h, d, 0.006, 1), binMat);
    bp.position.set(binX + x, y, z);
    body.add(bp);
  }
  for (const sgn of [-1, 1]) {
    const bs = mesh(new THREE.BoxGeometry(0.2, 0.004, 0.004), railGlow, NS);
    bs.position.set(binX, 0.132, sgn * 0.141);
    body.add(bs);
  }

  // Crates with glowing labels.
  const NCR = 5;
  const cw = 0.1;
  const ch = 0.075;
  const crateGeo = rounded(cw, ch, cw, 0.012, 2);
  const codes = ["API", "GPU", "SQL", "LLM", "JSON", "CDN", "RAG"];
  const crateMats = [lacquer(p.base, 0.3), lacquer(mixc(p.base, p.accent, 0.5), 0.3), lacquer(shade(p.base, 0.7), 0.3)];
  const stripMat = glow(p.glow, 1.8);
  const crates: THREE.Group[] = [];
  for (let i = 0; i < NCR; i++) {
    const g = new THREE.Group();
    g.add(mesh(crateGeo, crateMats[i % crateMats.length]));
    const lm = hot(0xffffff);
    lm.map = labelTexture(i === 0 && o.label ? o.label.toUpperCase() : codes[Math.floor(rand() * codes.length)], {
      fg: css(mixc(p.glow, WHITE, 0.35)),
      bg: null,
      w: 256,
      h: 96,
      weight: 800,
    });
    lm.transparent = true;
    for (const sgn of [1, -1]) {
      const lp = mesh(new THREE.PlaneGeometry(0.08, 0.03), lm, NS);
      lp.position.set(0, -0.005, sgn * (cw / 2 + 0.001));
      if (sgn < 0) lp.rotation.y = Math.PI;
      g.add(lp);
    }
    const sp = mesh(new THREE.BoxGeometry(cw * 0.8, 0.004, 0.008), stripMat, NS);
    sp.position.set(0, ch / 2 + 0.001, cw / 2 - 0.012);
    g.add(sp);
    body.add(g);
    crates.push(g);
  }
  const startX = xA + 0.06;
  const endX = xB + 0.02;
  const Ld = 0.25;
  const Lb = endX - startX;
  const Lf = 0.25;
  const Lbin = 0.3;
  const total = Ld + Lb + Lf + Lbin;
  const yBelt = beltY + ch / 2;
  const yBin = 0.014 + cw / 2;
  const redC = warmRed(p);

  const kick = new Kick();
  let sBase = rand() * total;
  return kitObject(root, {
    footprint: 0.55,
    height: 0.8,
    anchors: {
      front: new THREE.Vector3(-0.05, 0, 0.5),
      top: new THREE.Vector3(xm, beltY + 0.01, 0),
      handle: new THREE.Vector3(xA + 0.12, 0.28, BW / 2 + 0.16),
      focus: new THREE.Vector3(0, beltY + 0.05, 0),
    },
    update(ctx) {
      const dt = Math.min(ctx.dt, 0.05);
      const k = kick.step(dt, 1.2);
      if (o.behavior === "sway") idle(body, o.behavior, ctx, 0.3);
      const gm = glowMul(o.behavior, ctx);
      let v = 0.09 * (0.7 + ctx.focus * 1.4 + busy(ctx) * 0.3 + k * 2) * (ctx.reduced ? 0.45 : 1);
      if (ctx.fault > 0.01) v *= hash(Math.floor(ctx.t * 5)) > 0.5 ? 0.04 : 1 - 0.6 * ctx.fault;
      sBase = (sBase + v * dt) % total;
      beltTex.offset.x -= (v * dt) / 0.2;
      retTex.offset.x += (v * dt) / 0.2;
      for (let i = 0; i < 2; i++) drums[i].rotation.y -= (v * dt) / drumR;
      for (let i = 0; i < NCR; i++) {
        const g = crates[i];
        const s = (sBase + (i * total) / NCR) % total;
        let x: number;
        let y: number;
        let rz = 0;
        let sc = 1;
        if (s < Ld) {
          const f = s / Ld;
          x = startX;
          y = 0.7 - (0.7 - yBelt) * f * f;
          if (f > 0.85 && !ctx.reduced) y += Math.sin(((f - 0.85) / 0.15) * Math.PI) * 0.012;
          sc = 0.3 + 0.7 * smooth(f * 3);
        } else if (s < Ld + Lb) {
          x = startX + (s - Ld);
          y = yBelt;
        } else if (s < Ld + Lb + Lf) {
          const f = (s - Ld - Lb) / Lf;
          x = endX + 0.15 * f;
          y = yBelt - (yBelt - yBin) * f * f;
          rz = (-f * Math.PI) / 2;
        } else {
          const f = (s - Ld - Lb - Lf) / Lbin;
          x = endX + 0.15;
          y = yBin;
          rz = -Math.PI / 2;
          sc = 1 - smooth((f - 0.45) * 2);
        }
        if (ctx.fault > 0.01 && !ctx.reduced) y += Math.sin(ctx.t * 40 + i) * 0.002 * ctx.fault;
        g.position.set(x, y, 0);
        g.rotation.set(0, 0, rz);
        g.scale.setScalar(Math.max(0.001, sc));
      }
      const ff = faultFlick(ctx.t, ctx.fault);
      railGlow.emissiveIntensity = (1.1 + ctx.focus + k) * gm;
      stripMat.emissiveIntensity = (1.5 + ctx.focus + k) * gm;
      btnMat.emissiveIntensity = 1.2 + Math.sin(ctx.t * 3) * 0.4 + k;
      beltMat.emissiveIntensity = (0.2 + ctx.focus * 0.25) * gm;
      if (ctx.fault > 0.05) {
        beaconMat.emissive.copy(redC);
        beaconMat.emissiveIntensity = 0.4 + 3.5 * ff;
      } else {
        beaconMat.emissive.copy(p.accent);
        beaconMat.emissiveIntensity = 1 + (v > 0.05 ? 1.5 * (0.5 + 0.5 * Math.sin(ctx.t * 5)) : 0);
      }
    },
    poke(_action: ActionKind, strength: number) {
      kick.hit(0.7 + strength * 0.6);
    },
  });
};

// ---------------------------------------------------------------- pipes --

const pipes: Builder = (o) => {
  const p = o.palette;
  const q = o.quality;
  const rand = rng(o.seed || 0.91);
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const flangeMat = metal(mixc(p.base, WHITE, 0.5), 0.25);
  const darkSteel = metal(mixc(p.dark, p.base, 0.35), 0.4);
  const mats: THREE.Material[] = [
    lacquer(p.base, 0.32),
    metal(mixc(p.base, WHITE, 0.4), 0.3),
    lacquer(p.accent, 0.32),
    metal(mixc(p.accent, new THREE.Color(0xc87533), 0.55), 0.26),
  ];
  const off = rand() < 0.5 ? 1 : -1;
  const runs: { pts: THREE.Vector3[]; r: number; glassSeg: number }[] = [
    { pts: [V(-0.48, 0, -0.26), V(-0.48, 0.6, -0.26), V(0.48, 0.6, -0.26), V(0.48, 0, -0.26)], r: 0.065, glassSeg: 1 },
    { pts: [V(-0.58, 0.3, 0.22), V(0.05, 0.3, 0.22), V(0.05, 0.85, 0.22), V(0.05, 0.85, -0.44), V(0.05, 0, -0.44)], r: 0.05, glassSeg: 1 },
    { pts: [V(0.36, 0, 0), V(0.36, 0.45, 0), V(-0.3, 0.45, 0), V(-0.3, 0, 0)], r: 0.04, glassSeg: -1 },
    { pts: [V(0.56, 0, 0.34), V(0.56, 0.72, 0.34), V(0.2, 0.72, 0.34), V(0.2, 0, 0.34)], r: 0.028, glassSeg: 1 },
  ];
  if (off < 0) for (const run of runs) for (const pt of run.pts) pt.x = -pt.x;

  const flowTexBase = canvasTexture(64, 256, (g, w, h) => {
    g.fillStyle = "#000000";
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 3; i++) {
      const cy = (i + 0.5) * (h / 3);
      const gr = g.createLinearGradient(0, cy - 40, 0, cy + 40);
      gr.addColorStop(0, "rgba(255,255,255,0)");
      gr.addColorStop(0.5, "rgba(255,255,255,1)");
      gr.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = gr;
      g.fillRect(0, cy - 40, w, 80);
    }
  });
  flowTexBase.wrapT = THREE.RepeatWrapping;
  const flowTexs: THREE.Texture[] = [flowTexBase];
  const flowMats: THREE.MeshBasicMaterial[] = [];
  const boltPos: THREE.Vector3[] = [];
  const boltDir: THREE.Vector3[] = [];
  const radial = seg(q, 24);

  const orientTo = (obj: THREE.Object3D, d: THREE.Vector3) => obj.quaternion.setFromUnitVectors(UP, d);
  const addFlange = (c: THREE.Vector3, d: THREE.Vector3, r: number, bolts: number) => {
    const f = mesh(new THREE.CylinderGeometry(r * 1.5, r * 1.5, 0.02, radial), flangeMat);
    f.position.copy(c);
    orientTo(f, d);
    body.add(f);
    const u = Math.abs(d.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const a = new THREE.Vector3().crossVectors(d, u).normalize();
    const b = new THREE.Vector3().crossVectors(d, a).normalize();
    for (let i = 0; i < bolts; i++) {
      const ang = (i / bolts) * TAU;
      boltPos.push(c.clone().addScaledVector(a, Math.cos(ang) * r * 1.28).addScaledVector(b, Math.sin(ang) * r * 1.28));
      boltDir.push(d.clone());
    }
  };
  for (let ri = 0; ri < runs.length; ri++) {
    const { pts, r, glassSeg } = runs[ri];
    const mat = mats[ri % mats.length];
    const n = pts.length;
    const dirs: THREE.Vector3[] = [];
    let minLen = Infinity;
    for (let k = 0; k < n - 1; k++) {
      const d = new THREE.Vector3().subVectors(pts[k + 1], pts[k]);
      minLen = Math.min(minLen, d.length());
      dirs.push(d.normalize());
    }
    const Rb = Math.min(Math.max(r * 2.2, 0.07), minLen * 0.45);
    const cyl = new THREE.CylinderGeometry(r, r, 1, radial, 1, true);
    const elbowGeo = new THREE.TorusGeometry(Rb, r, Math.max(8, Math.round(radial * 0.75)), q === "high" ? 10 : 6, Math.PI / 2);
    const straight = (a: THREE.Vector3, b: THREE.Vector3) => {
      const len = a.distanceTo(b);
      if (len < 1e-4) return;
      const s = mesh(cyl, mat);
      s.position.addVectors(a, b).multiplyScalar(0.5);
      orientTo(s, new THREE.Vector3().subVectors(b, a).normalize());
      s.scale.y = len;
      body.add(s);
    };
    for (let k = 0; k < n - 1; k++) {
      const d = dirs[k];
      const start = pts[k].clone().addScaledVector(d, k > 0 ? Rb : 0);
      const end = pts[k + 1].clone().addScaledVector(d, k < n - 2 ? -Rb : 0);
      const L = start.distanceTo(end);
      if (k === glassSeg) {
        const gl = Math.min(0.32, L * 0.55);
        const g0 = start.clone().addScaledVector(d, (L - gl) / 2);
        const g1 = g0.clone().addScaledVector(d, gl);
        straight(start, g0);
        straight(g1, end);
        const mid = g0.clone().add(g1).multiplyScalar(0.5);
        const gm = mesh(new THREE.CylinderGeometry(r * 1.04, r * 1.04, gl, radial, 1, true), glass(mixc(p.glow, WHITE, 0.55), 0.22), NS);
        gm.position.copy(mid);
        orientTo(gm, d);
        body.add(gm);
        const ft = flowTexBase.clone();
        ft.needsUpdate = true;
        ft.repeat.set(1, gl / 0.16);
        flowTexs.push(ft);
        const fm = hot(p.glow, true, 1);
        fm.map = ft;
        fm.side = THREE.DoubleSide;
        flowMats.push(fm);
        const inner = mesh(new THREE.CylinderGeometry(r * 0.62, r * 0.62, gl, 16, 1, true), fm, NS);
        inner.position.copy(mid);
        orientTo(inner, d);
        body.add(inner);
        const coreLine = mesh(new THREE.CylinderGeometry(r * 0.16, r * 0.16, gl, 8, 1, true), hot(mixc(p.glow, WHITE, 0.5), true, 0.5), NS);
        coreLine.position.copy(mid);
        orientTo(coreLine, d);
        body.add(coreLine);
        addFlange(g0, d, r * 0.95, 8);
        addFlange(g1, d, r * 0.95, 8);
      } else {
        straight(start, end);
        if (L > 0.5) addFlange(start.clone().add(end).multiplyScalar(0.5), d, r, 8);
      }
    }
    for (let k = 1; k < n - 1; k++) {
      const d1 = dirs[k - 1];
      const d2 = dirs[k];
      const X = d2.clone().negate();
      const Y = d1.clone();
      const Z = new THREE.Vector3().crossVectors(X, Y);
      const e = mesh(elbowGeo, mat);
      e.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z));
      e.position.copy(pts[k]).addScaledVector(d1, -Rb).addScaledVector(d2, Rb);
      body.add(e);
    }
    // ends: flanges; grounded ends get a base plate, open ends a blind cap
    for (const [pt, d] of [[pts[0], dirs[0].clone().negate()], [pts[n - 1], dirs[n - 2]]] as [THREE.Vector3, THREE.Vector3][]) {
      const c = pt.clone().addScaledVector(d, -0.012);
      addFlange(c, d, r, 6);
      if (pt.y < 0.01) {
        const plate = mesh(rounded(r * 3.4, 0.012, r * 3.4, 0.004, 1), darkSteel);
        plate.position.set(pt.x, 0.006, pt.z);
        body.add(plate);
      } else {
        const cap = mesh(new THREE.CylinderGeometry(r * 1.2, r * 1.5, 0.02, radial), flangeMat);
        cap.position.copy(pt).addScaledVector(d, 0.008);
        orientTo(cap, d);
        body.add(cap);
      }
    }
  }

  // Support stand under run 2's open end.
  const sx = runs[1].pts[0].x * 0.86;
  const sPost = mesh(rounded(0.03, 0.24, 0.03, 0.008, 1), darkSteel);
  sPost.position.set(sx, 0.12, 0.22);
  body.add(sPost);
  const saddle = mesh(rounded(0.05, 0.016, 0.12, 0.006, 1), darkSteel);
  saddle.position.set(sx, 0.242, 0.22);
  body.add(saddle);
  const sFoot = mesh(rounded(0.09, 0.012, 0.09, 0.004, 1), darkSteel);
  sFoot.position.set(sx, 0.006, 0.22);
  body.add(sFoot);

  // Bolts, all in one instanced mesh.
  const bolts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0055, 0.0055, 0.028, 6), metal(mixc(p.base, WHITE, 0.65), 0.3), boltPos.length);
  for (let i = 0; i < boltPos.length; i++) {
    _q.setFromUnitVectors(UP, boltDir[i]);
    bolts.setMatrixAt(i, _m.compose(boltPos[i], _q, _s.set(1, 1, 1)));
  }
  bolts.castShadow = true;
  bolts.computeBoundingSphere();
  body.add(bolts);

  // Globe valve with a handwheel on the front run.
  const vx = runs[1].pts[0].x * 0.48 + runs[1].pts[1].x * 0.52;
  const vy = 0.3;
  const vz = 0.22;
  const valveBody = mesh(new THREE.SphereGeometry(0.075, seg(q, 32), seg(q, 20)), lacquer(mixc(p.accent, p.dark, 0.2), 0.3));
  valveBody.scale.set(1.25, 0.95, 0.95);
  valveBody.position.set(vx, vy, vz);
  body.add(valveBody);
  const bonnet = mesh(new THREE.CylinderGeometry(0.028, 0.04, 0.07, seg(q, 24)), flangeMat);
  bonnet.rotation.x = Math.PI / 2;
  bonnet.position.set(vx, vy, vz + 0.095);
  body.add(bonnet);
  const stem = mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.06, 10), flangeMat);
  stem.rotation.x = Math.PI / 2;
  stem.position.set(vx, vy, vz + 0.155);
  body.add(stem);
  const wheel = new THREE.Group();
  wheel.position.set(vx, vy, vz + 0.18);
  body.add(wheel);
  const wheelMat = lacquer(warmRed(p), 0.3);
  wheel.add(mesh(new THREE.TorusGeometry(0.075, 0.009, 10, seg(q, 48)), wheelMat));
  const spokeGeo = rounded(0.008, 0.07, 0.008, 0.003, 1);
  for (let i = 0; i < 5; i++) {
    const sg = new THREE.Group();
    sg.rotation.z = (i / 5) * TAU;
    const sp = mesh(spokeGeo, flangeMat);
    sp.position.y = 0.037;
    sg.add(sp);
    wheel.add(sg);
  }
  const hub = mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.022, seg(q, 20)), flangeMat);
  hub.rotation.x = Math.PI / 2;
  wheel.add(hub);
  const hubGlow = glow(p.glow, 2);
  const hubCap = mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.004, seg(q, 16)), hubGlow, NS);
  hubCap.rotation.x = Math.PI / 2;
  hubCap.position.z = 0.012;
  wheel.add(hubCap);
  const gauge = mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.016, seg(q, 24)), flangeMat);
  gauge.position.set(vx, vy + 0.085, vz);
  body.add(gauge);
  const gaugeFace = mesh(new THREE.CircleGeometry(0.024, seg(q, 24)), glow(mixc(p.glow, WHITE, 0.5), 1), NS);
  gaugeFace.position.set(vx, vy + 0.085, vz + 0.0085);
  body.add(gaugeFace);
  const needle = mesh(new THREE.BoxGeometry(0.0025, 0.02, 0.002), hot(warmRed(p)), NS);
  needle.geometry.translate(0, 0.008, 0);
  needle.position.set(vx, vy + 0.085, vz + 0.0095);
  body.add(needle);

  const kick = new Kick();
  const glowC = p.glow.clone();
  const redC = warmRed(p);
  let wheelVel = 0;
  let flow = 0;
  return kitObject(root, {
    footprint: 0.6,
    height: 0.92,
    anchors: {
      front: new THREE.Vector3(vx, 0, 0.62),
      top: new THREE.Vector3(0.05, 0.92, -0.1),
      handle: new THREE.Vector3(vx, vy, vz + 0.2),
      focus: new THREE.Vector3(vx, vy + 0.05, vz + 0.1),
    },
    update(ctx) {
      const dt = Math.min(ctx.dt, 0.05);
      const k = kick.step(dt, 0.8);
      if (o.behavior === "sway") idle(body, o.behavior, ctx, 0.2);
      const gm = glowMul(o.behavior, ctx);
      const ff = faultFlick(ctx.t, ctx.fault);
      const speed = (0.5 + ctx.focus * 1.2 + busy(ctx) * 0.3 + k * 2.5) * (ctx.reduced ? 0.4 : 1) * (1 - 0.6 * ctx.fault);
      flow += dt * speed;
      for (let i = 0; i < flowTexs.length; i++) flowTexs[i].offset.y = -flow;
      const inten = (1.2 + ctx.focus * 1.2 + ctx.audio * 0.6 + k * 1.5) * gm * (1 - ff * 0.85);
      for (let i = 0; i < flowMats.length; i++) {
        flowMats[i].color.copy(glowC).lerp(redC, ctx.fault).multiplyScalar(inten);
      }
      wheelVel *= Math.exp(-1.6 * dt);
      wheel.rotation.z += wheelVel * dt + (ctx.fault > 0.01 && !ctx.reduced ? Math.sin(ctx.t * 47) * 0.01 * ctx.fault : 0);
      needle.rotation.z = -0.9 + (0.6 + ctx.focus * 0.5 + k * 0.7) * 1.4 + (ctx.fault > 0.01 ? Math.sin(ctx.t * 23) * 0.4 * ctx.fault : 0);
      hubGlow.emissive.copy(glowC).lerp(redC, ctx.fault);
      hubGlow.emissiveIntensity = (1.6 + ctx.focus + k) * gm;
    },
    poke(action: ActionKind, strength: number) {
      kick.hit(0.5 + strength * 0.6);
      if (action === "operate" || action === "repair" || action === "pull" || action === "push") wheelVel += 6 + strength * 6;
    },
  });
};

// ------------------------------------------------------------ robot-arm --

const robotArm: Builder = (o) => {
  const p = o.palette;
  const q = o.quality;
  const rand = rng(o.seed || 0.12);
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const L1 = 0.42;
  const L2 = 0.36;
  const L3 = 0.14;
  const J1Y = 0.11;
  const SH = 0.19;
  const HS = J1Y + SH;
  const sm = seg(q, 40);
  const shell = lacquer(p.base, 0.3);
  const accentL = lacquer(p.accent, 0.3);
  const joint = metal(mixc(p.base, WHITE, 0.5), 0.22);
  const darkL = lacquer(shade(p.dark, 1.2), 0.35);
  const rubber = std(p.dark, { rough: 0.8 });
  const statusMat = glow(p.glow, 2);

  // Base: lathe pedestal, bolt ring, status ring.
  const baseProf = [v2(0, 0), v2(0.19, 0), v2(0.2, 0.012), v2(0.19, 0.03), v2(0.15, 0.05), v2(0.13, 0.1), v2(0.135, 0.11), v2(0, 0.11)];
  body.add(mesh(new THREE.LatheGeometry(baseProf, seg(q, 56)), darkL));
  const boltIM = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.008, 0.008, 0.01, 6), joint, 8);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + 0.2;
    boltIM.setMatrixAt(i, _m.compose(_p.set(Math.cos(a) * 0.183, 0.03, Math.sin(a) * 0.183), _q.identity(), _s.set(1, 1, 1)));
  }
  boltIM.computeBoundingSphere();
  body.add(boltIM);
  const status = mesh(new THREE.TorusGeometry(0.132, 0.005, 6, seg(q, 48)), statusMat, NS);
  status.rotation.x = Math.PI / 2;
  status.position.y = 0.106;
  body.add(status);

  // J1: turntable and shoulder.
  const j1 = new THREE.Group();
  j1.position.y = J1Y;
  body.add(j1);
  const turn = mesh(new THREE.CylinderGeometry(0.12, 0.125, 0.04, sm), joint);
  turn.position.y = 0.02;
  j1.add(turn);
  const column = mesh(rounded(0.16, 0.16, 0.15, 0.045, 3), shell);
  column.position.y = 0.11;
  j1.add(column);
  const shoulder = mesh(new THREE.CylinderGeometry(0.078, 0.078, 0.2, sm), shell);
  shoulder.rotation.z = Math.PI / 2;
  shoulder.position.y = SH;
  j1.add(shoulder);
  const jointRing = (parent: THREE.Object3D, x: number, y: number, r: number) => {
    const t = mesh(new THREE.TorusGeometry(r, 0.004, 6, seg(q, 32)), statusMat, NS);
    t.rotation.y = Math.PI / 2;
    t.position.set(x, y, 0);
    parent.add(t);
  };
  for (const sx of [-1, 1]) {
    const cap = mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.014, sm), accentL);
    cap.rotation.z = Math.PI / 2;
    cap.position.set(sx * 0.107, SH, 0);
    j1.add(cap);
    jointRing(j1, sx * 0.1155, SH, 0.05);
  }

  // J2: upper arm.
  const j2 = new THREE.Group();
  j2.position.y = SH;
  j1.add(j2);
  const upper = mesh(rounded(0.09, L1 + 0.05, 0.08, 0.04, 3), shell);
  upper.position.y = L1 / 2;
  j2.add(upper);
  for (const sx of [-1, 1]) {
    const plate = mesh(rounded(0.012, L1 * 0.62, 0.055, 0.005, 1), accentL);
    plate.position.set(sx * 0.051, L1 / 2, 0);
    j2.add(plate);
  }
  const conduit = mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(-0.06, 0.03, -0.03), V(-0.072, L1 * 0.5, -0.075), V(-0.06, L1 - 0.03, -0.03)]), 24, 0.008, 6, false),
    rubber,
  );
  j2.add(conduit);
  const led1 = mesh(new THREE.BoxGeometry(0.006, L1 * 0.5, 0.006), statusMat, NS);
  led1.position.set(0, L1 / 2, 0.042);
  j2.add(led1);

  // J3: elbow and forearm.
  const j3 = new THREE.Group();
  j3.position.y = L1;
  j2.add(j3);
  const elbow = mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.16, sm), accentL);
  elbow.rotation.z = Math.PI / 2;
  j3.add(elbow);
  const elbowCap = mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.17, sm), joint);
  elbowCap.rotation.z = Math.PI / 2;
  j3.add(elbowCap);
  for (const sx of [-1, 1]) jointRing(j3, sx * 0.086, 0, 0.038);
  const fore = mesh(new THREE.CylinderGeometry(0.036, 0.05, L2, sm), shell);
  fore.position.y = L2 / 2;
  j3.add(fore);
  const band = mesh(new THREE.CylinderGeometry(0.054, 0.054, 0.07, sm), darkL);
  band.position.y = 0.085;
  j3.add(band);
  const led2 = mesh(new THREE.BoxGeometry(0.005, L2 * 0.42, 0.005), statusMat, NS);
  led2.position.set(0, L2 * 0.58, 0.044);
  j3.add(led2);

  // J4 roll, J5 wrist pitch, J6 flange roll, gripper.
  const j4 = new THREE.Group();
  j4.position.y = L2;
  j3.add(j4);
  const j5 = new THREE.Group();
  j4.add(j5);
  const wrist = mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.09, sm), joint);
  wrist.rotation.z = Math.PI / 2;
  j5.add(wrist);
  for (const sx of [-1, 1]) {
    const wc = mesh(new THREE.CylinderGeometry(0.037, 0.037, 0.012, sm), accentL);
    wc.rotation.z = Math.PI / 2;
    wc.position.x = sx * 0.05;
    j5.add(wc);
  }
  const j6 = new THREE.Group();
  j6.position.y = 0.045;
  j5.add(j6);
  const flange = mesh(new THREE.CylinderGeometry(0.03, 0.032, 0.014, sm), joint);
  flange.position.y = 0.007;
  j6.add(flange);
  const palm = mesh(rounded(0.085, 0.032, 0.05, 0.01, 2), darkL);
  palm.position.y = 0.03;
  j6.add(palm);
  const fingerGeo = rounded(0.014, 0.062, 0.04, 0.005, 2);
  const padMat = glow(p.glow, 1.6);
  const fingers: THREE.Group[] = [];
  for (const sx of [-1, 1]) {
    const fg = new THREE.Group();
    fg.position.y = 0.077;
    j6.add(fg);
    fg.add(mesh(fingerGeo, joint));
    const pd = mesh(new THREE.BoxGeometry(0.003, 0.03, 0.03), padMat, NS);
    pd.position.set(-sx * 0.0085, 0.012, 0);
    fg.add(pd);
    fingers.push(fg);
  }
  const tcp = new THREE.Group();
  tcp.position.y = 0.095;
  j6.add(tcp);

  // Pick and place pads.
  const REACH = 0.48;
  const PICK = -0.95;
  const PLACE = 0.95;
  const padTop = 0.14;
  const padRingMats: THREE.MeshStandardMaterial[] = [];
  for (const yaw of [PICK, PLACE]) {
    const pg = new THREE.Group();
    pg.position.set(Math.sin(yaw) * REACH, 0, Math.cos(yaw) * REACH);
    body.add(pg);
    const ped = mesh(new THREE.CylinderGeometry(0.065, 0.08, padTop, sm), darkL);
    ped.position.y = padTop / 2;
    pg.add(ped);
    const pl = mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.006, sm), joint);
    pl.position.y = padTop - 0.002;
    pg.add(pl);
    const rm = glow(yaw === PICK ? p.glow : p.accent, 1.8);
    padRingMats.push(rm);
    const ring = mesh(new THREE.TorusGeometry(0.064, 0.004, 6, seg(q, 40)), rm, NS);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = padTop + 0.001;
    pg.add(ring);
  }

  // The part it moves: a glass data cube with a glowing core.
  const part = new THREE.Group();
  part.add(mesh(rounded(0.06, 0.06, 0.06, 0.01, 2), glass(mixc(p.glow, WHITE, 0.5), 0.35), NC));
  const partCoreMat = glow(mixc(p.glow, WHITE, 0.3), 2.4);
  part.add(mesh(rounded(0.032, 0.032, 0.032, 0.006, 1), partCoreMat, NC));
  body.add(part);
  const pickPos = new THREE.Vector3(Math.sin(PICK) * REACH, padTop + 0.03, Math.cos(PICK) * REACH);
  part.position.copy(pickPos);

  // Task-space keyframes: u, yaw, reach, tip height, grip, wrist roll.
  const KF = [
    0.0, PICK, 0.48, 0.36, 0, 0,
    0.13, PICK, 0.48, 0.17, 0, 0,
    0.2, PICK, 0.48, 0.17, 1, 0,
    0.31, PICK, 0.44, 0.42, 1, 0,
    0.56, PLACE, 0.46, 0.44, 1, Math.PI / 2,
    0.68, PLACE, 0.48, 0.17, 1, Math.PI / 2,
    0.75, PLACE, 0.48, 0.17, 0, Math.PI / 2,
    0.86, PLACE, 0.44, 0.4, 0, Math.PI / 2,
    1.0, PICK, 0.48, 0.36, 0, 0,
  ];
  const NK = KF.length / 6;
  const cur = new Float32Array(5);
  let a2 = 0;
  let a3 = 0;
  let a5 = 0;
  const solve = (reach: number, tipY: number) => {
    const dx = reach;
    const dy = tipY + L3 - HS;
    const D = Math.min(L1 + L2 - 1e-3, Math.max(Math.abs(L1 - L2) + 1e-3, Math.hypot(dx, dy)));
    const phi = Math.atan2(dx, dy);
    const alpha = Math.acos(Math.max(-1, Math.min(1, (L1 * L1 + D * D - L2 * L2) / (2 * L1 * D))));
    a2 = phi - alpha;
    const ex = L1 * Math.sin(a2);
    const ey = L1 * Math.cos(a2);
    const b = Math.atan2(dx - ex, dy - ey);
    a3 = b - a2;
    a5 = Math.PI - b;
  };

  const kick = new Kick();
  let u = rand() * 0.1;
  let state = 0;
  const glowC = p.glow.clone();
  const redC = warmRed(p);
  return kitObject(root, {
    footprint: 0.3,
    height: 0.8,
    anchors: {
      front: new THREE.Vector3(0, 0, 0.66),
      top: new THREE.Vector3(0, 0.78, 0),
      handle: new THREE.Vector3(0, 0.14, 0.16),
      focus: new THREE.Vector3(0, 0.35, 0.3),
    },
    update(ctx) {
      const dt = Math.min(ctx.dt, 0.05);
      const k = kick.step(dt, 1.2);
      const gm = glowMul(o.behavior, ctx);
      const speed = (0.7 + ctx.focus * 0.9 + busy(ctx) * 0.3 + k * 1.5) * (ctx.reduced ? 0.5 : 1) * (1 - 0.97 * ctx.fault);
      u = (u + (dt * speed) / 7) % 1;
      // interpolate the keyframes
      let j = 0;
      while (j < NK - 2 && u >= KF[(j + 1) * 6]) j++;
      const u0 = KF[j * 6];
      const u1 = KF[(j + 1) * 6];
      const f = smooth((u - u0) / Math.max(1e-4, u1 - u0));
      for (let c = 0; c < 5; c++) cur[c] = KF[j * 6 + 1 + c] + (KF[(j + 1) * 6 + 1 + c] - KF[j * 6 + 1 + c]) * f;
      solve(cur[1], cur[2]);
      const tw = ctx.fault > 0.01 && !ctx.reduced ? ctx.fault * 0.03 * (hash(Math.floor(ctx.t * 6)) > 0.5 ? 1 : 0.25) : 0;
      j1.rotation.y = cur[0] + Math.sin(ctx.t * 29) * tw * 0.5;
      j2.rotation.x = a2 + Math.sin(ctx.t * 41) * tw;
      j3.rotation.x = a3 + Math.sin(ctx.t * 37 + 1) * tw;
      j4.rotation.y = 0;
      j5.rotation.x = a5;
      j6.rotation.y = cur[4];
      const grip = cur[3];
      const fx = 0.037 + (1 - grip) * 0.025;
      fingers[0].position.x = -fx;
      fingers[1].position.x = fx;
      // carry the part
      if (state === 0) {
        part.scale.setScalar(Math.max(0.001, smooth(u / 0.1)));
        if (u >= 0.2 && u < 0.75) {
          part.scale.setScalar(1);
          tcp.attach(part);
          state = 1;
        }
      } else if (state === 1) {
        if (u >= 0.75 || u < 0.2) {
          body.attach(part);
          part.scale.setScalar(1);
          state = 2;
        }
      } else {
        if (u > 0.86) part.scale.setScalar(Math.max(0.001, 1 - smooth((u - 0.86) / 0.12)));
        else if (u < 0.2) {
          part.position.copy(pickPos);
          part.rotation.set(0, PICK, 0);
          part.scale.setScalar(0.001);
          state = 0;
        }
      }
      const ff = faultFlick(ctx.t, ctx.fault);
      statusMat.emissive.copy(glowC).lerp(redC, Math.min(1, ctx.fault * 1.3));
      statusMat.emissiveIntensity = (1.4 + ctx.focus * 1.2 + k * 1.5) * gm * (1 - ff * 0.8);
      padMat.emissiveIntensity = (1.2 + grip * 1.5) * gm;
      partCoreMat.emissiveIntensity = (2 + ctx.focus + k * 2) * gm;
      padRingMats[0].emissiveIntensity = (1.2 + (state === 0 ? 1.2 : 0)) * gm;
      padRingMats[1].emissiveIntensity = (1.2 + (state === 2 ? 1.2 : 0)) * gm;
    },
    poke(_action: ActionKind, strength: number) {
      kick.hit(0.6 + strength * 0.6);
    },
  });
};

// ---------------------------------------------------------------- export --

/**
 * Run one zero-time frame at build, so instanced parts, cables and joints are
 * already posed if the stage renders before its first update().
 */
const primed =
  (b: Builder): Builder =>
  (o) => {
    const obj = b(o);
    obj.update({ t: 0, dt: 0, activity: "idle", focus: 0, audio: 0, fault: 0, progress: 0, quality: o.quality, reduced: false });
    return obj;
  };

export const TECH_BUILDERS: Partial<Record<ObjectKind, Builder>> = {
  "ui-tower": primed(uiTower),
  "ui-panel": primed(uiPanel),
  "node-graph": primed(nodeGraph),
  terminal: primed(terminal),
  crane: primed(crane),
  "neural-net": primed(neuralNet),
  chip: primed(chip),
  "orb-core": primed(orbCore),
  candles: primed(candles),
  chart: primed(chart),
  coins: primed(coins),
  gears: primed(gears),
  conveyor: primed(conveyor),
  pipes: primed(pipes),
  "robot-arm": primed(robotArm),
};

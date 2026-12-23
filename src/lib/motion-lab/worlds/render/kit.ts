// ---------------------------------------------------------------------------
// The renderer's contract — what a world and a cast member must provide.
//
// A world is built ONCE per act from the film (the landings are known up
// front, so every cloud, key, puddle and notehead is placed before the first
// frame) and then only UPDATED per frame as a pure function of film time.
// Nothing here keeps state that depends on the previous frame: the live
// preview, scrubbing backwards and the frame-by-frame MP4 export all draw the
// same picture at the same t.
// ---------------------------------------------------------------------------

import * as THREE from "three";
import type { Quality } from "../../player";
import type { Landing, WorldAct, WorldFilm } from "../film";
import type { PaletteDef, WorldKind } from "../grammar";

export interface WorldLook {
  background: string;
  fog: { color: string; near: number; far: number };
  bloom: { strength: number; radius: number; threshold: number };
  exposure: number;
  /** How much light each cast member throws on the world (the reference's warm pools). */
  castLight: number;
  /** Hemisphere sky / ground colours and intensity. */
  ambient: { sky: string; ground: string; intensity: number };
  /** How much the studio environment map lights the world (reflections + fill). Default 1. */
  env?: number;
  /** Directional key light, if the world has a sun or a street lamp. */
  key?: { color: string; intensity: number; dir: [number, number, number] };
}

export interface WorldCtx {
  film: WorldFilm;
  act: WorldAct;
  /** Landings that happen in this act, time-sorted. */
  landings: Landing[];
  pal: PaletteDef;
  quality: Quality;
  scene: THREE.Scene;
  renderer: THREE.WebGLRenderer;
}

export interface WorldKit {
  readonly kind: WorldKind;
  readonly look: WorldLook;
  /** The surface height under x/z — the camera keeps above it. */
  surfaceY(x: number, z: number): number;
  /** Called every frame with film time and the camera's focus x. Pure in t. */
  update(t: number, focusX: number): void;
  dispose(): void;
}

export type WorldFactory = (ctx: WorldCtx) => WorldKit;

// ---------------------------------------------------------------------------
// Shared helpers every world uses
// ---------------------------------------------------------------------------

/** Landings of this act whose time is in [t - back, t + ahead], by binary search. */
export function landingsNear(sorted: Landing[], t: number, back: number, ahead = 0): Landing[] {
  let lo = 0;
  let hi = sorted.length;
  const from = t - back;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid].atSec < from) lo = mid + 1;
    else hi = mid;
  }
  const out: Landing[] = [];
  for (let i = lo; i < sorted.length && sorted[i].atSec <= t + ahead; i += 1) out.push(sorted[i]);
  return out;
}

/** A deterministic 0–1 from an integer — per-landing variety with no state. */
export function hash01(n: number): number {
  let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

export function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** A soft round glow, shared by flashes, fireflies and lamp halos. */
let glowTex: THREE.Texture | null = null;
export function glowTexture(): THREE.Texture {
  if (glowTex) return glowTex;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.18, "rgba(255,255,255,0.85)");
  grad.addColorStop(0.45, "rgba(255,255,255,0.25)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  glowTex = new THREE.CanvasTexture(c);
  glowTex.colorSpace = THREE.SRGBColorSpace;
  return glowTex;
}

/** Ease functions used for drops, pops and presses. */
export const easeOut = (k: number) => 1 - (1 - Math.max(0, Math.min(1, k))) ** 3;
export const easeInOut = (k: number) => {
  const x = Math.max(0, Math.min(1, k));
  return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
};

/** How strongly a landing at `at` is still "ringing" at t: 1 at the hit, decaying. */
export function ring(t: number, at: number, decay = 5): number {
  const d = t - at;
  return d < 0 ? 0 : Math.exp(-d * decay);
}

/** Collect a mesh's geometry/material for disposal. */
export function track<T extends THREE.Object3D>(bag: (THREE.BufferGeometry | THREE.Material | THREE.Texture)[], o: T): T {
  o.traverse((x) => {
    const m = x as THREE.Mesh;
    if (m.geometry) bag.push(m.geometry);
    const mat = m.material as THREE.Material | THREE.Material[] | undefined;
    if (Array.isArray(mat)) bag.push(...mat);
    else if (mat) bag.push(mat);
  });
  return o;
}

export function disposeAll(bag: (THREE.BufferGeometry | THREE.Material | THREE.Texture)[]) {
  for (const d of bag) d.dispose();
  bag.length = 0;
}

/** How widely the bodies spread across and up (10th–90th percentile), as a camera-distance factor. */
export function reachOf(f: WorldFilm): number {
  const ls = f.landings.filter((l) => !l.chordTone);
  if (ls.length < 4) return 1;
  const pct = (xs: number[]) => {
    const s = [...xs].sort((a, b) => a - b);
    return s[Math.floor(s.length * 0.9)] - s[Math.floor(s.length * 0.1)];
  };
  const spread = Math.max(pct(ls.map((l) => l.pos.z)), pct(ls.map((l) => l.pos.y)) * 1.2);
  return Math.min(2.6, Math.max(1, spread / 4));
}

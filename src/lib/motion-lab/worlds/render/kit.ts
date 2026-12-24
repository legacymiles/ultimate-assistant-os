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
  for (const d of bag) if (!SHARED.has(d)) d.dispose();
  bag.length = 0;
}

// ---------------------------------------------------------------------------
// Shared across films. A world switch used to freeze the page for 1–5 s,
// mostly regenerating the same procedural textures (asphalt noise, paper
// fibre, neon atlases, the night-city environment) for every new film.
// Anything made through `shared` is built once per page and never disposed
// by a kit — `disposeAll` skips it.
// ---------------------------------------------------------------------------

const SHARED = new WeakSet<object>();
const CACHE = new Map<string, unknown>();

/** Build once per page, keyed; every THREE resource in the result is protected from `disposeAll`. */
export function shared<T>(key: string, make: () => T): T {
  // Dev-only switch to measure the old, uncached cost (`globalThis.__mlNoCache = true`).
  if (process.env.NODE_ENV !== "production" && (globalThis as { __mlNoCache?: boolean }).__mlNoCache) return make();
  if (CACHE.has(key)) return CACHE.get(key) as T;
  const v = make();
  const mark = (x: unknown) => {
    if (x && typeof x === "object" && "dispose" in (x as object)) SHARED.add(x as object);
  };
  mark(v);
  if (v && typeof v === "object") for (const x of Object.values(v as object)) mark(x);
  CACHE.set(key, v);
  return v;
}

/** A per-film copy of a shared texture: own repeat/offset, same image (and GPU upload) underneath. */
export function sharedCopy<T extends THREE.Texture>(tex: T): T {
  const c = tex.clone() as T;
  c.needsUpdate = true;
  return c;
}

export function isShared(x: object): boolean {
  return SHARED.has(x);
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

// ---------------------------------------------------------------------------
// Nothing between the lens and the subject.
//
// A part of a world that passes closer to the camera than the thing being
// filmed becomes a giant blurred bar across the frame. Materials wrapped by
// `fadeNearCamera` dissolve (a dithered discard, so they stay opaque and
// sort correctly) when they are nearer than `CAM_FADE` — which the stage
// sets every frame from how far away the subject is.
// ---------------------------------------------------------------------------

/** x: fully gone nearer than this (view depth); y: fully there beyond this. Set by the stage each frame. */
export const CAM_FADE = { value: new THREE.Vector2(0.4, 1.2) };

export function fadeNearCamera<T extends THREE.Material>(m: T): T {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uCamFade = CAM_FADE;
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying float vCamD;")
      .replace("#include <project_vertex>", "#include <project_vertex>\n  vCamD = -mvPosition.z;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vCamD;\nuniform vec2 uCamFade;")
      .replace(
        "#include <clipping_planes_fragment>",
        "#include <clipping_planes_fragment>\n  { float camK = smoothstep(uCamFade.x, uCamFade.y, vCamD); float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); if (camK < ign) discard; }",
      );
  };
  m.customProgramCacheKey = () => "cam-fade";
  return m;
}

// ---------------------------------------------------------------------------
// The studio environment — real reflections without a download.
//
// A dark room lit by lightformers: one big softbox overhead, two long strip
// lights at the sides, a warm rim behind and a faint floor bounce. Rendered
// once per renderer into a PMREM and shared by every world, so glass, brass,
// lacquer and wet asphalt all show clean softbox highlights. Each world keeps
// its own `env` level, so nothing goes white.
// ---------------------------------------------------------------------------

const studioByRenderer = new WeakMap<THREE.WebGLRenderer, THREE.Texture>();

export function studioEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const have = studioByRenderer.get(renderer);
  if (have) return have;
  const room = new THREE.Scene();
  room.background = new THREE.Color("#141210");
  const mats: THREE.Material[] = [];
  const geos: THREE.BufferGeometry[] = [];
  const panel = (w: number, h: number, color: string, power: number, pos: [number, number, number], look: [number, number, number]) => {
    const g = new THREE.PlaneGeometry(w, h);
    const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set(...pos);
    mesh.lookAt(...look);
    room.add(mesh);
    mats.push(m);
    geos.push(g);
  };
  // A dim shell so the diffuse light is never black.
  {
    const g = new THREE.SphereGeometry(30, 24, 12);
    const m = new THREE.MeshBasicMaterial({ color: "#5a524a", side: THREE.BackSide });
    room.add(new THREE.Mesh(g, m));
    mats.push(m);
    geos.push(g);
  }
  panel(10, 5, "#fff6ea", 5, [0, 8, 0], [0, 0, 0]); // the big overhead softbox
  panel(1.3, 10, "#ffffff", 4, [-9, 3, 0], [0, 3, 0]); // left strip
  panel(1.3, 10, "#f1f4ff", 3.4, [9, 3, 1], [0, 3, 1]); // right strip
  panel(14, 1.4, "#ffb05a", 3.4, [0, 2.2, -10], [0, 2.2, 0]); // warm rim behind
  panel(8, 2, "#ffd7a8", 1.8, [3, 1.4, 9], [0, 1.4, 0]); // soft front fill
  panel(16, 16, "#4a3828", 1, [0, -3, 0], [0, 0, 0]); // floor bounce
  const pmrem = new THREE.PMREMGenerator(renderer);
  const tex = pmrem.fromScene(room, 0.02).texture;
  pmrem.dispose();
  for (const m of mats) m.dispose();
  for (const g of geos) g.dispose();
  SHARED.add(tex);
  studioByRenderer.set(renderer, tex);
  return tex;
}

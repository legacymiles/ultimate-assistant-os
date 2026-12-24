// ---------------------------------------------------------------------------
// Puddles — "3 balls on fire bouncing in puddles".
//
// A wet neon street at night: rain-dark asphalt with worn lane markings,
// curbs and wet pavers, a row of buildings down each side with lit windows,
// shopfronts, neon words and blade signs, sodium street lamps with light
// cones and pools, steam from the manholes and rain falling through it all.
// Every landing of the cast is a puddle; when a fireball hits one the water
// ripples, splashes a crown, hisses steam and glows orange for a moment.
//
// Wet reflections are cheap and real-looking: every emissive thing (windows,
// neon, lamps) has a mirrored, slightly stretched twin under the street, and
// the street surfaces are drawn slightly see-through — mostly asphalt, more
// mirror inside the puddles — so the neon streaks down into the wet ground.
// The wet surfaces reflect a painted night-city environment, not the studio
// RoomEnvironment, so their highlights are neon and sky, never a grey room.
//
// Built once from the act's landings; `update(t, focusX)` is pure in t.
// ---------------------------------------------------------------------------

import * as THREE from "three";
import type { Landing } from "../film";
import { Bursts, Rings } from "./fx";
import { disposeAll, glowTexture, hash01, landingsNear, shared, sharedCopy, type WorldCtx, type WorldKit, type WorldLook } from "./kit";

type Bag = (THREE.BufferGeometry | THREE.Material | THREE.Texture)[];

/** The street's cross-section (z): road to the curb, pavement, then the facades. */
const ROAD_HALF = 4.8;
const CURB_W = 0.22;
const CURB_H = 0.14;
const WALK_IN = ROAD_HALF + CURB_W;
const FACADE = 7.6;
const MARGIN = 15;
/** Reflections sit under the street, a little stretched — the wet-asphalt streak. */
const MIRROR = new THREE.Matrix4().makeScale(1, -1.28, 1);

const WORDS = ["OPEN", "BAR", "HOTEL", "NOODLES", "24 HR", "LIVE", "DINER", "RAMEN"];

const mod = (a: number, b: number) => ((a % b) + b) % b;
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const smooth01 = (x: number) => {
  const k = clamp01(x);
  return k * k * (3 - 2 * k);
};

// ---------------------------------------------------------------------------
// Textures (canvas, seeded, tileable)
// ---------------------------------------------------------------------------

/** Tileable value noise in 0–1: `cells` lattice cells across the tile. */
function tileNoise(size: number, cells: number, seed: number): Float32Array {
  const out = new Float32Array(size * size);
  const lat = new Float32Array(cells * cells);
  for (let i = 0; i < lat.length; i += 1) lat[i] = hash01(seed * 7919 + i);
  for (let y = 0; y < size; y += 1) {
    const fy = (y / size) * cells;
    const j0 = Math.floor(fy);
    const ty = fy - j0;
    const sy = ty * ty * (3 - 2 * ty);
    const ja = (j0 % cells) * cells;
    const jb = ((j0 + 1) % cells) * cells;
    for (let x = 0; x < size; x += 1) {
      const fx = (x / size) * cells;
      const i0 = Math.floor(fx);
      const tx = fx - i0;
      const sx = tx * tx * (3 - 2 * tx);
      const ia = i0 % cells;
      const ib = (i0 + 1) % cells;
      const a = lat[ja + ia] + (lat[ja + ib] - lat[ja + ia]) * sx;
      const b = lat[jb + ia] + (lat[jb + ib] - lat[jb + ia]) * sx;
      out[y * size + x] = a + (b - a) * sy;
    }
  }
  return out;
}

function fbm(size: number, cells: number, octaves: number, seed: number): Float32Array {
  const out = new Float32Array(size * size);
  let amp = 1;
  let total = 0;
  for (let o = 0; o < octaves; o += 1) {
    const n = tileNoise(size, cells << o, seed + o * 101);
    for (let i = 0; i < out.length; i += 1) out[i] += n[i] * amp;
    total += amp;
    amp *= 0.5;
  }
  for (let i = 0; i < out.length; i += 1) out[i] /= total;
  return out;
}

function canvasOf(size: number): { c: HTMLCanvasElement; g: CanvasRenderingContext2D } {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  return { c, g: c.getContext("2d")! };
}

function repeatTex(c: HTMLCanvasElement, color: boolean, aniso: number): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Wet asphalt: aggregate grain, darker wet patches that are also smoother. */
function asphaltMaps(aniso: number) {
  const S = 512;
  const big = fbm(S, 3, 3, 11);
  const mid = fbm(S, 14, 3, 23);
  const fine = fbm(S, 90, 2, 37);
  const col = canvasOf(S);
  const rough = canvasOf(S);
  const bump = canvasOf(S);
  const ci = col.g.createImageData(S, S);
  const ri = rough.g.createImageData(S, S);
  const bi = bump.g.createImageData(S, S);
  for (let p = 0; p < S * S; p += 1) {
    const wet = smooth01((big[p] - 0.47) / 0.16);
    const speck = hash01(p * 3 + 17);
    const stone = speck > 0.982 ? 1 : 0;
    const v = (78 + mid[p] * 46 + fine[p] * 30 + stone * 55) * (1 - 0.42 * wet);
    const r = clamp01(0.98 - wet * 0.72 + (fine[p] - 0.5) * 0.3 + (speck > 0.965 ? 0.18 : 0));
    const b = clamp01(0.55 * fine[p] + 0.3 * mid[p] + 0.15 * speck + stone * 0.25);
    const k = p * 4;
    ci.data[k] = v * 0.96;
    ci.data[k + 1] = v;
    ci.data[k + 2] = v * 1.06;
    ci.data[k + 3] = 255;
    ri.data[k] = ri.data[k + 1] = ri.data[k + 2] = r * 255;
    ri.data[k + 3] = 255;
    bi.data[k] = bi.data[k + 1] = bi.data[k + 2] = b * 255;
    bi.data[k + 3] = 255;
  }
  col.g.putImageData(ci, 0, 0);
  rough.g.putImageData(ri, 0, 0);
  bump.g.putImageData(bi, 0, 0);
  // Tar seams: a couple of tileable repair lines.
  col.g.strokeStyle = "rgba(8,9,12,0.55)";
  col.g.lineWidth = 3;
  for (const y of [148, 391]) {
    col.g.beginPath();
    col.g.moveTo(0, y);
    for (let x = 0; x <= S; x += 32) col.g.lineTo(x, y + Math.sin((x / S) * Math.PI * 4 + y) * 6);
    col.g.stroke();
  }
  return { map: repeatTex(col.c, true, aniso), rough: repeatTex(rough.c, false, aniso), bump: repeatTex(bump.c, false, aniso) };
}

/** Concrete pavers: slabs with dark wet joints. One canvas is both colour and roughness. */
function paverMaps(aniso: number) {
  const S = 256;
  const n = fbm(S, 8, 3, 61);
  const f = fbm(S, 64, 2, 71);
  const col = canvasOf(S);
  const rough = canvasOf(S);
  const ci = col.g.createImageData(S, S);
  const ri = rough.g.createImageData(S, S);
  for (let y = 0; y < S; y += 1) {
    for (let x = 0; x < S; x += 1) {
      const p = y * S + x;
      const joint = x % 128 < 3 || y % 128 < 3 ? 1 : 0;
      const slab = hash01(Math.floor(x / 128) * 13 + Math.floor(y / 128) * 7 + 5);
      const v = (92 + n[p] * 40 + f[p] * 22 + slab * 18) * (joint ? 0.35 : 1);
      const r = joint ? 0.2 : clamp01(0.55 + n[p] * 0.4 - (f[p] > 0.62 ? 0.25 : 0));
      const k = p * 4;
      ci.data[k] = v;
      ci.data[k + 1] = v;
      ci.data[k + 2] = v * 1.04;
      ci.data[k + 3] = 255;
      ri.data[k] = ri.data[k + 1] = ri.data[k + 2] = r * 255;
      ri.data[k + 3] = 255;
    }
  }
  col.g.putImageData(ci, 0, 0);
  rough.g.putImageData(ri, 0, 0);
  return { map: repeatTex(col.c, true, aniso), rough: repeatTex(rough.c, false, aniso) };
}

/** Neon words in white with a soft glow, 2 × 4 cells of 512 × 128 (tinted per instance). */
function wordAtlas(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 512;
  const g = c.getContext("2d")!;
  g.clearRect(0, 0, 1024, 512);
  g.textAlign = "center";
  g.textBaseline = "middle";
  WORDS.forEach((w, i) => {
    const cx = (i % 2) * 512 + 256;
    const cy = Math.floor(i / 2) * 128 + 66;
    g.font = `bold ${w.length > 5 ? 84 : 98}px "Arial Narrow", "Helvetica Neue", Arial, sans-serif`;
    g.shadowColor = "rgba(255,255,255,0.9)";
    g.shadowBlur = 22;
    g.fillStyle = "rgba(255,255,255,0.55)";
    g.fillText(w, cx, cy);
    g.shadowBlur = 6;
    g.fillStyle = "#ffffff";
    g.fillText(w, cx, cy);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** A lamp's light cone: bright at the head, nothing at the ground (uv v = 1 at the top). */
function coneTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 4;
  c.height = 128;
  const g = c.getContext("2d")!;
  const grad = g.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.35, "rgba(150,150,150,1)");
  grad.addColorStop(1, "rgba(0,0,0,1)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 4, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** A painted night city as an environment, so wet surfaces reflect neon and haze. */
function nightEnv(renderer: THREE.WebGLRenderer, pal: WorldCtx["pal"]): THREE.WebGLRenderTarget {
  const W = 1024;
  const H = 512;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  const haze = new THREE.Color(pal.haze);
  const sky = g.createLinearGradient(0, 0, 0, H / 2);
  sky.addColorStop(0, "#" + new THREE.Color(pal.void).getHexString());
  sky.addColorStop(0.7, "#" + haze.clone().multiplyScalar(1.3).getHexString());
  sky.addColorStop(1, "#" + haze.clone().lerp(new THREE.Color("#5a6f9a"), 0.35).getHexString());
  g.fillStyle = sky;
  g.fillRect(0, 0, W, H / 2);
  g.fillStyle = "#020305";
  g.fillRect(0, H / 2, W, H / 2);
  // Skyline all round, lower where the street opens (u = 0 / 0.5 are ±x).
  let s = 91;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let x = 0; x < W; ) {
    const w = 18 + r() * 46;
    const open = Math.min(Math.abs(((x / W) % 0.5) - 0.25), 0.25) / 0.25; // 1 at the street ends
    const h = (30 + r() * 120) * (0.35 + 0.65 * (1 - open * 0.8));
    g.fillStyle = "#05070b";
    g.fillRect(x, H / 2 - h, w, h);
    for (let wy = H / 2 - h + 6; wy < H / 2 - 4; wy += 7) {
      for (let wx = x + 3; wx < x + w - 3; wx += 6) {
        if (r() < 0.22) {
          g.fillStyle = r() < 0.7 ? "rgba(255,200,140,0.75)" : "rgba(150,200,255,0.7)";
          g.fillRect(wx, wy, 3, 3);
        }
      }
    }
    x += w + r() * 4;
  }
  // Neon smears at street level.
  const neon = [pal.accent, pal.voices[0], pal.voices[1], pal.voices[3], pal.accent];
  for (let i = 0; i < 26; i += 1) {
    const x = r() * W;
    const y = H / 2 - 6 - r() * 40;
    const rad = 10 + r() * 30;
    const col = new THREE.Color(neon[i % neon.length]);
    const grad = g.createRadialGradient(x, y, 0, x, y, rad);
    const css = `${Math.round(col.r * 255)},${Math.round(col.g * 255)},${Math.round(col.b * 255)}`;
    grad.addColorStop(0, `rgba(${css},1)`);
    grad.addColorStop(0.3, `rgba(${css},0.6)`);
    grad.addColorStop(1, `rgba(${css},0)`);
    g.fillStyle = grad;
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  // Sodium lamps, a string of warm dots.
  for (let i = 0; i < 40; i += 1) {
    const x = r() * W;
    const y = H / 2 - 20 - r() * 30;
    const grad = g.createRadialGradient(x, y, 0, x, y, 9);
    grad.addColorStop(0, "rgba(255,200,130,1)");
    grad.addColorStop(1, "rgba(255,170,90,0)");
    g.fillStyle = grad;
    g.fillRect(x - 9, y - 9, 18, 18);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const rt = pmrem.fromEquirectangular(tex);
  pmrem.dispose();
  tex.dispose();
  return rt;
}

const rendererIds = new WeakMap<THREE.WebGLRenderer, number>();
let nextRenderer = 1;
/** A render target belongs to one renderer: key the cache by it. */
function rendererId(r: THREE.WebGLRenderer): number {
  let id = rendererIds.get(r);
  if (!id) rendererIds.set(r, (id = nextRenderer++));
  return id;
}

/** An irregular puddle outline, radius ~1 (scaled per instance). */
function puddleGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const N = 40;
  for (let i = 0; i <= N; i += 1) {
    const a = (i / N) * Math.PI * 2;
    const r = 1 + 0.13 * Math.sin(2 * a + 0.7) + 0.08 * Math.sin(3 * a + 2.1) + 0.05 * Math.sin(5 * a + 4.2) + 0.025 * Math.sin(9 * a);
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  const geo = new THREE.ShapeGeometry(shape, 1);
  geo.rotateX(-Math.PI / 2);
  return geo;
}

// ---------------------------------------------------------------------------
// The look
// ---------------------------------------------------------------------------

export const puddlesLook = (pal: WorldCtx["pal"]): WorldLook => {
  const voidC = new THREE.Color(pal.void);
  const haze = new THREE.Color(pal.haze);
  const hex = (c: THREE.Color) => "#" + c.getHexString();
  return {
    background: hex(voidC.clone().lerp(haze, 0.4)),
    fog: { color: hex(haze.clone().lerp(voidC, 0.3)), near: 3.2, far: 23 },
    bloom: { strength: 0.75, radius: 0.5, threshold: 0.82 },
    exposure: 1.0,
    castLight: 0.9,
    ambient: { sky: hex(haze.clone().lerp(new THREE.Color("#3d5c92"), 0.35)), ground: "#020306", intensity: 0.32 },
    key: { color: "#8fb0ff", intensity: 0.22, dir: [-0.35, 1, -0.5] },
  };
};

// ---------------------------------------------------------------------------
// Builders
// ---------------------------------------------------------------------------

/** Matrices and colours collected first, so each InstancedMesh is made at its exact size. */
class Batch {
  mats: THREE.Matrix4[] = [];
  cols: THREE.Color[] = [];
  private o = new THREE.Object3D();
  add(x: number, y: number, z: number, sx: number, sy: number, sz: number, ry = 0, rz = 0, col?: THREE.Color): number {
    this.o.position.set(x, y, z);
    this.o.rotation.set(0, ry, rz);
    this.o.scale.set(sx, sy, sz);
    this.o.updateMatrix();
    this.mats.push(this.o.matrix.clone());
    if (col) this.cols.push(col.clone());
    return this.mats.length - 1;
  }
}

interface Building {
  x0: number;
  w: number;
  h: number;
  side: 1 | -1;
  /** |z| of the street-facing facade. */
  fz: number;
  seed: number;
}

interface Lamp {
  x: number;
  side: 1 | -1;
}

interface Flicker {
  i: number;
  seed: number;
  base: THREE.Color;
}

export function buildPuddles(ctx: WorldCtx): WorldKit {
  const { act, pal, scene, renderer, quality } = ctx;
  const low = quality === "low";
  const bag: Bag = [];
  const meshes: THREE.InstancedMesh[] = [];
  const group = new THREE.Group();
  group.name = "world:puddles";
  scene.add(group);

  const xs = act.x0 - MARGIN;
  const xe = act.x1 + MARGIN;
  const len = xe - xs;
  const cx = (xs + xe) / 2;
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  // The night city's environment depends only on the palette: built once per page and renderer.
  const envRT = shared(`puddles-env:${pal.id}:${rendererId(renderer)}`, () => nightEnv(renderer, pal));
  const env = envRT.texture;

  const accent = new THREE.Color(pal.accent);
  const voiceCol = pal.voices.map((c) => new THREE.Color(c));
  const neon = [accent, voiceCol[1], voiceCol[0], voiceCol[3], accent, voiceCol[2]];
  const white = new THREE.Color("#ffffff");
  const lampCol = new THREE.Color("#ffb36b").lerp(accent, pal.id === "ultraviolet" ? 0.4 : 0.06);
  const surface = new THREE.Color(pal.surface).lerp(new THREE.Color("#30353f"), 0.55);

  const instanced = (b: Batch, geo: THREE.BufferGeometry, mat: THREE.Material, order = 0): THREE.InstancedMesh => {
    const im = new THREE.InstancedMesh(geo, mat, Math.max(1, b.mats.length));
    b.mats.forEach((m, i) => im.setMatrixAt(i, m));
    b.cols.forEach((c, i) => im.setColorAt(i, c));
    im.count = b.mats.length;
    im.renderOrder = order;
    group.add(im);
    meshes.push(im);
    return im;
  };
  /** The reflection twin of an emissive batch: mirrored under the street, dimmer. */
  const mirrorOf = (src: THREE.InstancedMesh, dim: number): THREE.InstancedMesh => {
    const mat = (src.material as THREE.MeshBasicMaterial).clone();
    mat.side = THREE.DoubleSide;
    mat.color.multiplyScalar(dim);
    bag.push(mat);
    const im = new THREE.InstancedMesh(src.geometry, mat, Math.max(1, src.count));
    const m4 = new THREE.Matrix4();
    const c = new THREE.Color();
    for (let i = 0; i < src.count; i += 1) {
      src.getMatrixAt(i, m4);
      im.setMatrixAt(i, m4.premultiply(MIRROR));
      if (src.instanceColor) {
        src.getColorAt(i, c);
        im.setColorAt(i, c);
      }
    }
    im.count = src.count;
    group.add(im);
    meshes.push(im);
    return im;
  };
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const baseBoxGeo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const planeGeo = new THREE.PlaneGeometry(1, 1);
  bag.push(boxGeo, baseBoxGeo, planeGeo);

  // --- The road ------------------------------------------------------------
  // Transparent wet surfaces are drawn top-most first (puddles → markings →
  // road), each writing depth, so each one blends only over the reflections.
  const asphaltBase = shared(`puddles-asphalt:${aniso}`, () => asphaltMaps(aniso));
  const asphalt = { map: sharedCopy(asphaltBase.map), rough: sharedCopy(asphaltBase.rough), bump: sharedCopy(asphaltBase.bump) };
  for (const t of [asphalt.map, asphalt.rough, asphalt.bump]) t.repeat.set(len / 5, (2 * ROAD_HALF) / 5);
  const roadMat = new THREE.MeshStandardMaterial({
    color: surface,
    map: asphalt.map,
    roughness: 0.6,
    roughnessMap: asphalt.rough,
    bumpMap: asphalt.bump,
    bumpScale: 1.1,
    metalness: 0.1,
    envMap: env,
    envMapIntensity: 1.5,
    transparent: true,
    opacity: 0.8,
  });
  const roadGeo = new THREE.PlaneGeometry(len, 2 * ROAD_HALF).rotateX(-Math.PI / 2);
  const road = new THREE.Mesh(roadGeo, roadMat);
  road.position.set(cx, 0, 0);
  road.renderOrder = -1;
  group.add(road);
  bag.push(roadGeo, roadMat, asphalt.map, asphalt.rough, asphalt.bump);

  // Lane markings: double centre line, dashed lane lines, solid edge lines.
  const markMat = new THREE.MeshStandardMaterial({
    color: "#ffffff",
    roughness: 0.38,
    metalness: 0,
    envMap: env,
    envMapIntensity: 1.2,
    transparent: true,
    opacity: 0.55,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
  });
  bag.push(markMat);
  const yellow = new THREE.Color(0.7, 0.55, 0.22);
  const paint = new THREE.Color(0.62, 0.64, 0.68);
  const marks = new Batch();
  const flat = -Math.PI / 2;
  for (const z of [-0.09, 0.09]) marks.add(cx, 0.003, z, len, 1, 0.07, 0, 0, yellow);
  for (const z of [-4.45, 4.45]) marks.add(cx, 0.003, z, len, 1, 0.1, 0, 0, paint);
  for (let x = xs + 0.8; x < xe; x += 4) for (const z of [-2.45, 2.45]) marks.add(x, 0.003, z, 1.9, 1, 0.1, 0, 0, paint);
  // Planes face +z; lay them flat (applied first, so the batch's z scale is the width).
  const layFlat = new THREE.Matrix4().makeRotationX(flat);
  for (const m of marks.mats) m.multiply(layFlat);
  instanced(marks, planeGeo, markMat, -2);

  // Gutter water running along each curb: a long glossy strip.
  const waterMat = new THREE.MeshPhysicalMaterial({
    color: "#04060a",
    roughness: 0.04,
    metalness: 0.5,
    clearcoat: 1,
    clearcoatRoughness: 0.03,
    envMap: env,
    envMapIntensity: 2.5,
    transparent: true,
    opacity: 0.6,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
  });
  bag.push(waterMat);
  const gutter = new Batch();
  for (const side of [-1, 1]) gutter.add(cx, 0.004, side * (ROAD_HALF - 0.17), len, 1, 0.3);
  for (const m of gutter.mats) m.multiply(layFlat);
  instanced(gutter, planeGeo, waterMat, -3);

  // Manholes.
  const manholes: { x: number; z: number }[] = [];
  for (let x = xs + 6, k = 0; x < xe; x += 11 + hash01(k * 5 + 3) * 6, k += 1) manholes.push({ x, z: (hash01(k * 5 + 4) - 0.5) * 6 });
  const manMat = new THREE.MeshStandardMaterial({ color: "#1b1d22", roughness: 0.35, metalness: 0.85, envMap: env, envMapIntensity: 1.4, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  const manGeo = new THREE.CircleGeometry(0.36, 28).rotateX(-Math.PI / 2);
  bag.push(manMat, manGeo);
  const manB = new Batch();
  for (const m of manholes) manB.add(m.x, 0.003, m.z, 1, 1, 1);
  instanced(manB, manGeo, manMat);

  // --- Curbs and pavements --------------------------------------------------
  const curbMat = new THREE.MeshStandardMaterial({ color: "#41444b", roughness: 0.55, metalness: 0.05, envMap: env, envMapIntensity: 1 });
  bag.push(curbMat);
  const curbs = new Batch();
  for (const side of [-1, 1]) curbs.add(cx, CURB_H / 2, side * (ROAD_HALF + CURB_W / 2), len, CURB_H, CURB_W);
  instanced(curbs, boxGeo, curbMat);

  const paverBase = shared(`puddles-pavers:${aniso}`, () => paverMaps(aniso));
  const pavers = { map: sharedCopy(paverBase.map), rough: sharedCopy(paverBase.rough) };
  const walkW = FACADE + 0.6 - WALK_IN;
  for (const t of [pavers.map, pavers.rough]) t.repeat.set(len / 1.5, walkW / 1.5);
  const walkMat = new THREE.MeshStandardMaterial({
    color: surface.clone().lerp(new THREE.Color("#6a6e78"), 0.45),
    map: pavers.map,
    roughness: 0.75,
    roughnessMap: pavers.rough,
    metalness: 0.05,
    envMap: env,
    envMapIntensity: 1.3,
    transparent: true,
    opacity: 0.86,
  });
  const walkGeo = new THREE.PlaneGeometry(len, walkW).rotateX(-Math.PI / 2);
  bag.push(walkMat, walkGeo, pavers.map, pavers.rough);
  for (const side of [-1, 1]) {
    const w = new THREE.Mesh(walkGeo, walkMat);
    w.position.set(cx, CURB_H, side * (WALK_IN + walkW / 2));
    w.renderOrder = -1;
    group.add(w);
  }

  // --- Buildings ------------------------------------------------------------
  const buildings: Building[] = [];
  for (const side of [-1, 1] as const) {
    let x = xs - 4;
    let k = side > 0 ? 50000 : 0;
    while (x < xe + 4) {
      const h1 = hash01(k * 7 + 1);
      if (h1 < 0.09) {
        x += 1.8 + hash01(k * 7 + 2) * 1.4; // an alley
        k += 1;
        continue;
      }
      const w = 2.2 + hash01(k * 7 + 3) * 3.4;
      const tall = hash01(k * 7 + 4) < 0.16;
      const h = tall ? 11 + hash01(k * 7 + 5) * 8 : 3.8 + hash01(k * 7 + 5) * 7.5;
      buildings.push({ x0: x, w, h, side, fz: FACADE + hash01(k * 7 + 6) * 0.5, seed: k });
      x += w + 0.04 + hash01(k * 7 + 7) * 0.16;
      k += 1;
    }
  }
  const bodyMat = new THREE.MeshStandardMaterial({ color: "#1a1e27", roughness: 0.82, metalness: 0.15, envMap: env, envMapIntensity: 0.7 });
  const ledgeMat = new THREE.MeshStandardMaterial({ color: "#2a2e37", roughness: 0.6, metalness: 0.1, envMap: env, envMapIntensity: 0.9 });
  const glassMat = new THREE.MeshStandardMaterial({ color: "#0a0d12", roughness: 0.1, metalness: 0.85, envMap: env, envMapIntensity: 1.7 });
  const litMat = new THREE.MeshBasicMaterial({ color: "#ffffff", toneMapped: false });
  const tubeMat = new THREE.MeshBasicMaterial({ color: "#ffffff", toneMapped: false });
  const signBackMat = new THREE.MeshStandardMaterial({ color: "#07080b", roughness: 0.5, metalness: 0.4, envMap: env, envMapIntensity: 0.8 });
  const atlas = shared("puddles-words", wordAtlas);
  const wordMat = new THREE.MeshBasicMaterial({ map: atlas, color: "#ffffff", transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  bag.push(bodyMat, ledgeMat, glassMat, litMat, tubeMat, signBackMat, wordMat, atlas);
  const wordGeos = WORDS.map((_, i) => {
    const g = new THREE.PlaneGeometry(1, 0.25);
    const uv = g.getAttribute("uv") as THREE.BufferAttribute;
    const col = i % 2;
    const row = Math.floor(i / 2);
    for (let j = 0; j < uv.count; j += 1) uv.setXY(j, (col + uv.getX(j)) / 2, 1 - (row + 1) / 4 + uv.getY(j) / 4);
    uv.needsUpdate = true;
    bag.push(g);
    return g;
  });

  const bodies = new Batch();
  const ledges = new Batch();
  const glass = new Batch();
  const lit = new Batch();
  const shops = new Batch();
  const tubes = new Batch();
  const backs = new Batch();
  const words = WORDS.map(() => new Batch());
  const flick: Flicker[] = [];
  const warmWin = new THREE.Color(1, 0.76, 0.48);
  const coolWin = new THREE.Color(0.55, 0.78, 1);
  const tmp = new THREE.Color();

  for (const b of buildings) {
    const s = b.seed * 31;
    const r = (j: number) => hash01(s + j);
    const bx = b.x0 + b.w / 2;
    const face = b.side * b.fz; // facade plane z
    const out = -b.side; // toward the street
    const ry = b.side > 0 ? Math.PI : 0; // planes face the street
    const shade = 0.55 + r(1) * 0.55;
    bodies.add(bx, 0, b.side * (b.fz + 3), b.w, b.h, 6, 0, 0, tmp.setRGB(shade, shade * (0.96 + r(2) * 0.08), shade * (1 + r(3) * 0.12)));

    // Upper floors: glass everywhere, some lit.
    const cols = Math.max(1, Math.floor((b.w - 0.4) / 0.85));
    const span = (b.w - 0.4) / cols;
    const litBias = 0.18 + r(4) * 0.3;
    const ledged = r(5) < 0.6;
    let row = 0;
    for (let y = CURB_H + 2.15; y < b.h - 0.55; y += 1.12, row += 1) {
      if (ledged) ledges.add(bx, y - 0.5, face + out * 0.05, b.w, 0.05, 0.1);
      for (let c = 0; c < cols; c += 1) {
        const wx = b.x0 + 0.2 + span * (c + 0.5);
        const j = 100 + row * 17 + c;
        glass.add(wx, y, face + out * 0.012, span * 0.62, 0.72, 1, ry);
        if (r(j) < litBias) {
          const pick = r(j + 500);
          const base = pick < 0.62 ? warmWin : pick < 0.88 ? coolWin : neon[Math.floor(r(j + 900) * neon.length)];
          const v = 0.22 + r(j + 700) * 0.62;
          lit.add(wx, y, face + out * 0.02, span * 0.6, 0.7, 1, ry, 0, tmp.copy(base).multiplyScalar(v));
        }
      }
    }

    // Ground floor: a shopfront, a neon word over it, a tube under the word.
    if (r(6) < 0.78) {
      const sw = b.w * 0.82;
      const pick = r(7);
      const inside = pick < 0.5 ? warmWin : pick < 0.78 ? coolWin : neon[Math.floor(r(8) * neon.length)];
      shops.add(bx, CURB_H + 0.8, face + out * 0.02, sw, 1.05, 1, ry, 0, tmp.copy(inside).multiplyScalar(0.3 + r(9) * 0.25));
      if (r(10) < 0.72) {
        const sc = Math.min(b.w * 0.6, 2.4);
        const ncol = neon[Math.floor(r(11) * neon.length)];
        const wi = Math.floor(r(12) * WORDS.length);
        words[wi].add(bx, CURB_H + 1.68, face + out * 0.06, sc, sc, 1, ry, 0, tmp.copy(ncol).multiplyScalar(2.3));
        backs.add(bx, CURB_H + 1.68, face + out * 0.03, sc * 1.04, sc * 0.27, 0.05);
        const ti = tubes.add(bx, CURB_H + 1.47, face + out * 0.07, sc * 1.02, 0.035, 0.035, 0, 0, tmp.copy(ncol).multiplyScalar(2.6));
        if (r(13) < 0.16) flick.push({ i: ti, seed: b.seed * 3 + 1, base: tmp.clone() });
      }
    }

    // A blade sign sticking out over the pavement, read head-on down the street.
    if (r(14) < 0.32 && b.h > 4.5) {
      const H = 1.5 + r(15) * 1.3;
      const depth = H * 0.27;
      const y = CURB_H + 2.5 + H / 2 + r(16) * Math.max(0, b.h - 4 - H) * 0.4;
      const zc = face + out * (0.08 + depth / 2);
      const sx = b.x0 + 0.35;
      const ncol = neon[Math.floor(r(17) * neon.length)];
      backs.add(sx, y, zc, 0.07, H * 1.05, depth * 1.08);
      const wi = Math.floor(r(18) * WORDS.length);
      words[wi].add(sx - 0.045, y, zc, H, H, 1, -Math.PI / 2, -Math.PI / 2, tmp.copy(ncol).multiplyScalar(2.4));
      const ti = tubes.add(sx, y, face + out * (0.1 + depth), 0.04, H * 1.05, 0.04, 0, 0, tmp.copy(ncol).multiplyScalar(2.8));
      if (r(19) < 0.2) flick.push({ i: ti, seed: b.seed * 3 + 2, base: tmp.clone() });
    }

    // Rooftop sign on a few tall ones.
    if (b.h > 9 && r(20) < 0.25) {
      const sc = Math.min(b.w * 0.85, 4);
      const ncol = neon[Math.floor(r(21) * neon.length)];
      const wi = Math.floor(r(22) * WORDS.length);
      words[wi].add(bx, b.h + sc * 0.14 + 0.15, face + out * 0.1, sc, sc, 1, ry, 0, tmp.copy(ncol).multiplyScalar(1.9));
    }
  }
  instanced(bodies, baseBoxGeo, bodyMat);
  instanced(ledges, boxGeo, ledgeMat);
  instanced(glass, planeGeo, glassMat);
  instanced(backs, boxGeo, signBackMat);
  const litMesh = instanced(lit, planeGeo, litMat);
  const shopMesh = instanced(shops, planeGeo, litMat);
  const tubeMesh = instanced(tubes, boxGeo, tubeMat);
  tubeMesh.instanceColor?.setUsage(THREE.DynamicDrawUsage);
  const wordMeshes = words.map((w, i) => instanced(w, wordGeos[i], wordMat, 1));
  mirrorOf(litMesh, 0.6);
  mirrorOf(shopMesh, 0.75);
  const tubeMirror = mirrorOf(tubeMesh, 0.7);
  tubeMirror.instanceColor?.setUsage(THREE.DynamicDrawUsage);
  for (const wm of wordMeshes) mirrorOf(wm, 0.65).renderOrder = 1;

  // --- Street lamps ---------------------------------------------------------
  const lamps: Lamp[] = [];
  for (let x = xs; x < xe; x += 7) {
    lamps.push({ x, side: -1 });
    lamps.push({ x: x + 3.5, side: 1 });
  }
  const POLE_H = 3.6;
  const headY = POLE_H - 0.06;
  const headZ = (l: Lamp) => l.side * (ROAD_HALF - 0.4);
  const poleMat = new THREE.MeshStandardMaterial({ color: "#1d2027", roughness: 0.45, metalness: 0.7, envMap: env, envMapIntensity: 1 });
  const poleGeo = new THREE.CylinderGeometry(0.045, 0.065, 1, 10).translate(0, 0.5, 0);
  const lampFaceMat = new THREE.MeshBasicMaterial({ color: "#ffffff", toneMapped: false });
  const coneTex = shared("puddles-cone", coneTexture);
  const coneMat = new THREE.MeshBasicMaterial({ map: coneTex, color: lampCol.clone().multiplyScalar(0.075), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const coneGeo = new THREE.ConeGeometry(1, 1, 28, 1, true).translate(0, -0.5, 0); // apex at y=0
  const poolMat = new THREE.MeshBasicMaterial({ map: glowTexture(), color: lampCol.clone().multiplyScalar(0.32), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const discGeo = new THREE.CircleGeometry(1, 32).rotateX(-Math.PI / 2);
  bag.push(poleMat, poleGeo, lampFaceMat, coneTex, coneMat, coneGeo, poolMat, discGeo);
  const poles = new Batch();
  const arms = new Batch();
  const heads = new Batch();
  const faces = new Batch();
  const cones = new Batch();
  const pools = new Batch();
  const hot = lampCol.clone().multiplyScalar(3.2);
  for (const l of lamps) {
    const pz = l.side * (WALK_IN + 0.25);
    const hz = headZ(l);
    poles.add(l.x, CURB_H, pz, 1, POLE_H - CURB_H, 1);
    arms.add(l.x, POLE_H, (pz + hz) / 2, 0.05, 0.05, Math.abs(pz - hz) + 0.1);
    heads.add(l.x, headY, hz, 0.36, 0.1, 0.2);
    const fi = faces.add(l.x, headY - 0.052, hz, 0.3, 1, 0.16, 0, 0, hot);
    faces.mats[fi].multiply(layFlat).multiply(new THREE.Matrix4().makeRotationX(Math.PI)); // facing down
    cones.add(l.x, headY - 0.06, hz, 1.45, headY - 0.06, 1.45);
    pools.add(l.x, 0.012, hz * 0.92, 2.5, 1, 2.1);
  }
  instanced(poles, poleGeo, poleMat);
  instanced(arms, boxGeo, poleMat);
  instanced(heads, boxGeo, poleMat);
  const faceMesh = instanced(faces, planeGeo, lampFaceMat);
  mirrorOf(faceMesh, 0.8);
  instanced(cones, coneGeo, coneMat, 2);
  instanced(pools, discGeo, poolMat, 0);

  // Halo sprites at each lamp head, and their reflections.
  const haloMat = new THREE.PointsMaterial({ size: 1.5, map: glowTexture(), vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true, toneMapped: false });
  bag.push(haloMat);
  const haloOf = (mirror: boolean) => {
    const pos = new Float32Array(lamps.length * 3);
    const col = new Float32Array(lamps.length * 3);
    const k = mirror ? 0.55 : 1;
    lamps.forEach((l, i) => {
      pos[i * 3] = l.x;
      pos[i * 3 + 1] = mirror ? -(headY - 0.1) * 1.28 : headY - 0.1;
      pos[i * 3 + 2] = headZ(l);
      col[i * 3] = lampCol.r * 1.4 * k;
      col[i * 3 + 1] = lampCol.g * 1.4 * k;
      col[i * 3 + 2] = lampCol.b * 1.4 * k;
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    bag.push(g);
    const p = new THREE.Points(g, haloMat);
    p.renderOrder = 2;
    group.add(p);
  };
  haloOf(false);
  haloOf(true);

  // A few real lights, moved to the lamps nearest the camera's focus.
  const lights: THREE.PointLight[] = [];
  for (let i = 0; i < (low ? 2 : 4); i += 1) {
    const L = new THREE.PointLight(lampCol, 0, 10, 1.7);
    group.add(L);
    lights.push(L);
  }

  // --- Puddles: one per landing ---------------------------------------------
  const hits = ctx.landings.filter((l) => l.world === "puddles");
  const seedOf = (l: Landing, i: number) => Math.floor(l.atSec * 1000) * 7 + l.voice * 131 + i;
  const pr = new Map<Landing, number>();
  const pGeo = puddleGeometry();
  const pMat = new THREE.MeshPhysicalMaterial({
    color: "#04060a",
    roughness: 0.03,
    metalness: 0.5,
    clearcoat: 1,
    clearcoatRoughness: 0.02,
    envMap: env,
    envMapIntensity: 2.5,
    transparent: true,
    opacity: 0.6,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
  });
  const rimMat = new THREE.MeshBasicMaterial({ map: glowTexture(), color: "#000000", transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  bag.push(pGeo, pMat, rimMat);
  const puddleB = new Batch();
  const rimB = new Batch();
  hits.forEach((l, i) => {
    const s = seedOf(l, 0);
    const rad = 0.22 + 0.18 * (0.5 * hash01(s + 1) + 0.5 * l.strength);
    const sx = rad * (0.85 + 0.4 * hash01(s + 2));
    const sz = rad * (0.68 + 0.3 * hash01(s + 3));
    const ry = hash01(s + 4) * Math.PI * 2;
    pr.set(l, Math.max(sx, sz));
    puddleB.add(l.pos.x, 0.005 + (i % 5) * 0.0004, l.pos.z, sx, 1, sz, ry);
    rimB.add(l.pos.x, 0.0025, l.pos.z, sx * 1.7, 1, sz * 1.7, ry);
  });
  instanced(puddleB, pGeo, pMat, -3);
  instanced(rimB, discGeo, rimMat, -0.5);

  // --- Landing reactions: fire hitting water ---------------------------------
  const rippleCol = accent.clone().lerp(white, 0.55);
  const splashCol = new THREE.Color("#cfe4ff");
  const steamCol = new THREE.Color("#b9c1cc");
  const fireCol = new THREE.Color("#ff7a2a");
  const scratch = new THREE.Color();
  const ripples = new Rings(scene, low ? 90 : 220, { life: 1.05, from: 0.05, to: 0.62, echoes: 3, lift: 0.006, power: 0.7, color: () => rippleCol }, hits);
  const splash = new Bursts(scene, low ? 320 : 1000, {
    perHit: 26,
    life: 0.75,
    speed: [1.2, 2.6],
    up: 0.9,
    gravity: 9,
    size: 0.03,
    power: 1.6,
    lift: 0.02,
    color: (_l, r) => scratch.copy(splashCol).lerp(accent, r * 0.35),
  }, hits);
  const steam = new Bursts(scene, low ? 160 : 420, {
    perHit: 10,
    life: 1.6,
    speed: [0.15, 0.5],
    up: 0.95,
    gravity: 0,
    buoyancy: 0.9,
    drag: 2.4,
    size: 0.34,
    power: 0.42,
    lift: 0.05,
    color: (_l, r) => scratch.copy(steamCol).multiplyScalar(0.8 + r * 0.3),
  }, hits);
  const hiss = new Bursts(scene, low ? 100 : 260, {
    perHit: 7,
    life: 0.5,
    speed: [0.7, 1.7],
    up: 0.7,
    gravity: 6,
    drag: 1,
    size: 0.026,
    power: 2.4,
    lift: 0.04,
    color: (l, r) => scratch.copy(fireCol).lerp(voiceCol[l.voice], 0.3).lerp(white, r * 0.25),
  }, hits);

  // The puddle glows warm for a moment where the fire hit it.
  const GLOW_MAX = low ? 40 : 96;
  const glowMat = new THREE.MeshBasicMaterial({ map: glowTexture(), color: "#ffffff", transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  bag.push(glowMat);
  const glow = new THREE.InstancedMesh(discGeo, glowMat, GLOW_MAX);
  glow.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  glow.frustumCulled = false;
  for (let i = 0; i < GLOW_MAX; i += 1) glow.setColorAt(i, new THREE.Color(0, 0, 0));
  glow.count = 0;
  glow.renderOrder = 1;
  group.add(glow);
  meshes.push(glow);

  // --- Rain: streaks near the camera, and the rings they make on the street ---
  const RAIN = low ? 500 : 1200;
  const rainPos = new Float32Array(RAIN * 6);
  const rainCol = new Float32Array(RAIN * 6);
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute("position", new THREE.BufferAttribute(rainPos, 3).setUsage(THREE.DynamicDrawUsage));
  rainGeo.setAttribute("color", new THREE.BufferAttribute(rainCol, 3).setUsage(THREE.DynamicDrawUsage));
  const rainMat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const rain = new THREE.LineSegments(rainGeo, rainMat);
  rain.frustumCulled = false;
  rain.renderOrder = 3;
  group.add(rain);
  bag.push(rainGeo, rainMat);
  const rainTint = new THREE.Color("#8fb4ff").lerp(accent, 0.15);

  const DRIPS = low ? 60 : 150;
  const dripGeo = new THREE.RingGeometry(0.8, 1, 24).rotateX(-Math.PI / 2);
  const dripMat = new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  bag.push(dripGeo, dripMat);
  const drips = new THREE.InstancedMesh(dripGeo, dripMat, DRIPS);
  drips.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  drips.frustumCulled = false;
  for (let i = 0; i < DRIPS; i += 1) drips.setColorAt(i, new THREE.Color(0, 0, 0));
  drips.count = 0;
  drips.renderOrder = 1;
  group.add(drips);
  meshes.push(drips);

  // Manhole steam: a slow column from each nearby cover.
  const STEAM_PER = 14;
  const STEAM_HOLES = 3;
  const mPos = new Float32Array(STEAM_PER * STEAM_HOLES * 3);
  const mCol = new Float32Array(STEAM_PER * STEAM_HOLES * 3);
  const mGeo = new THREE.BufferGeometry();
  mGeo.setAttribute("position", new THREE.BufferAttribute(mPos, 3).setUsage(THREE.DynamicDrawUsage));
  mGeo.setAttribute("color", new THREE.BufferAttribute(mCol, 3).setUsage(THREE.DynamicDrawUsage));
  const mMat = new THREE.PointsMaterial({ size: 0.75, map: glowTexture(), vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true, toneMapped: false });
  const ventSteam = new THREE.Points(mGeo, mMat);
  ventSteam.frustumCulled = false;
  ventSteam.renderOrder = 2;
  group.add(ventSteam);
  bag.push(mGeo, mMat);
  const ventTint = new THREE.Color("#9aa6b8").lerp(lampCol, 0.15);

  // --- Per-frame -------------------------------------------------------------
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const v = new THREE.Vector3();
  const sc = new THREE.Vector3();
  const c = new THREE.Color();

  const nearestLamps = (x: number, n: number): Lamp[] => {
    let lo = 0;
    let hi = lamps.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (lamps[mid].x < x) lo = mid + 1;
      else hi = mid;
    }
    let a = lo - 1;
    let b = lo;
    const out: Lamp[] = [];
    while (out.length < n && (a >= 0 || b < lamps.length)) {
      if (b >= lamps.length || (a >= 0 && x - lamps[a].x <= lamps[b].x - x)) out.push(lamps[a--]);
      else out.push(lamps[b++]);
    }
    return out;
  };

  const flickerAt = (t: number, seed: number) => {
    const fault = hash01(seed * 53 + Math.floor(t / 6)) < 0.35; // some 6-second spells it misbehaves
    const r = hash01(seed * 977 + Math.floor(t * 13));
    const drop = fault ? (r < 0.22 ? 0.08 : r < 0.35 ? 0.45 : 1) : r < 0.03 ? 0.4 : 1;
    return drop * (0.93 + 0.07 * Math.sin(t * 61 + seed));
  };

  return {
    kind: "puddles",
    look: puddlesLook(pal),
    surfaceY: (_x, z) => (Math.abs(z) > ROAD_HALF ? CURB_H : 0),
    update(t, focusX) {
      const lightK = smooth01((t - (act.startSec - 2)) / 1.6) * smooth01((act.endSec + 2.4 - t) / 1.8);
      const rainK = smooth01((t - (act.startSec - 0.8)) / 1.2) * smooth01((act.endSec + 0.8 - t) / 1.2);

      // Real lamp light on the street around the camera.
      const near = nearestLamps(focusX + 2.5, lights.length);
      lights.forEach((L, i) => {
        const l = near[i];
        if (!l) {
          L.intensity = 0;
          return;
        }
        L.position.set(l.x, headY - 0.25, headZ(l));
        L.intensity = 8 * lightK;
      });

      // Neon that buzzes and drops out.
      if (flick.length) {
        for (const f of flick) {
          c.copy(f.base).multiplyScalar(flickerAt(t, f.seed));
          tubeMesh.setColorAt(f.i, c);
          tubeMirror.setColorAt(f.i, c);
        }
        if (tubeMesh.instanceColor) tubeMesh.instanceColor.needsUpdate = true;
        if (tubeMirror.instanceColor) tubeMirror.instanceColor.needsUpdate = true;
      }

      ripples.update(t);
      splash.update(t);
      steam.update(t);
      hiss.update(t);

      // Warm glow where the fire met the water.
      let n = 0;
      q.identity();
      for (const l of landingsNear(hits, t, 0.85)) {
        if (n >= GLOW_MAX) break;
        const age = t - l.atSec;
        if (age < 0 || age > 0.85) continue;
        const k = (1 - age / 0.85) ** 2 * (0.7 + 0.6 * l.strength);
        const r = (pr.get(l) ?? 0.3) * (2.4 + age * 0.9);
        m4.compose(v.set(l.pos.x, 0.03, l.pos.z), q, sc.set(r, 1, r));
        glow.setMatrixAt(n, m4);
        glow.setColorAt(n, c.copy(fireCol).lerp(voiceCol[l.voice], 0.35).multiplyScalar(2.4 * k));
        n += 1;
      }
      glow.count = n;
      glow.instanceMatrix.needsUpdate = true;
      if (glow.instanceColor) glow.instanceColor.needsUpdate = true;

      // Rain streaks, tiled in world x so they never slide with the camera.
      rain.visible = rainK > 0;
      if (rain.visible) {
        const W = 26;
        const X0 = focusX - 7;
        for (let i = 0; i < RAIN; i += 1) {
          const hx = hash01(i * 5 + 1);
          const hz = hash01(i * 5 + 2);
          const hy = hash01(i * 5 + 3);
          const hv = hash01(i * 5 + 4);
          const x = X0 + mod(hx * W - X0, W);
          const z = -7 + hz * 14;
          const sp = 8 + hv * 3;
          const y = 7.5 - mod(hy * 7.5 + t * sp, 7.5);
          const L = 0.16 + hv * 0.14;
          const k = i * 6;
          rainPos[k] = x;
          rainPos[k + 1] = y;
          rainPos[k + 2] = z;
          rainPos[k + 3] = x + 0.028;
          rainPos[k + 4] = y + L;
          rainPos[k + 5] = z + 0.008;
          const b = (0.22 + 0.3 * hash01(i * 5 + 5)) * rainK;
          rainCol[k] = rainTint.r * b;
          rainCol[k + 1] = rainTint.g * b;
          rainCol[k + 2] = rainTint.b * b;
          rainCol[k + 3] = rainCol[k + 4] = rainCol[k + 5] = 0;
        }
        (rainGeo.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
        (rainGeo.getAttribute("color") as THREE.BufferAttribute).needsUpdate = true;
      }

      // Raindrop rings on the road: each drip lives a short cycle at a new spot.
      let d = 0;
      if (rainK > 0) {
        const W = 18;
        const X0 = focusX - 4;
        for (let i = 0; i < DRIPS; i += 1) {
          const p = 0.5 + hash01(i * 7 + 1) * 0.5;
          const u = t / p + hash01(i * 7 + 2);
          const cyc = Math.floor(u);
          const age = (u - cyc) * p;
          const life = 0.42;
          if (age > life) continue;
          const k = age / life;
          const hs = i * 7919 + cyc * 104729;
          const x = X0 + mod(hash01(hs) * W - X0, W);
          const z = -4.4 + hash01(hs + 1) * 8.8;
          const r = 0.015 + k * 0.12;
          m4.compose(v.set(x, 0.008, z), q, sc.set(r, 1, r));
          drips.setMatrixAt(d, m4);
          drips.setColorAt(d, c.copy(rainTint).lerp(white, 0.4).multiplyScalar(0.55 * (1 - k) ** 2 * rainK));
          d += 1;
        }
      }
      drips.count = d;
      drips.instanceMatrix.needsUpdate = true;
      if (drips.instanceColor) drips.instanceColor.needsUpdate = true;

      // Manhole steam from the covers around the camera.
      let sIdx = 0;
      for (const mh of manholes) {
        if (sIdx >= STEAM_HOLES * STEAM_PER) break;
        if (mh.x < focusX - 8 || mh.x > focusX + 22) continue;
        const ms = Math.round(mh.x * 10);
        for (let j = 0; j < STEAM_PER; j += 1) {
          const P = 3.4;
          const age = mod(t + (j / STEAM_PER + hash01(ms + j) * 0.07) * P, P);
          const k = age / P;
          const o = sIdx * 3;
          mPos[o] = mh.x + Math.sin(k * 5 + j) * 0.12 + k * 0.45;
          mPos[o + 1] = 0.05 + k * 1.9;
          mPos[o + 2] = mh.z + Math.cos(k * 4 + j * 1.7) * 0.14;
          const b = 0.2 * Math.sin(Math.PI * k) * rainK;
          mCol[o] = ventTint.r * b;
          mCol[o + 1] = ventTint.g * b;
          mCol[o + 2] = ventTint.b * b;
          sIdx += 1;
        }
      }
      for (let i = sIdx; i < STEAM_PER * STEAM_HOLES; i += 1) {
        mCol[i * 3] = mCol[i * 3 + 1] = mCol[i * 3 + 2] = 0;
        mPos[i * 3 + 1] = -999;
      }
      (mGeo.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
      (mGeo.getAttribute("color") as THREE.BufferAttribute).needsUpdate = true;
    },
    dispose() {
      ripples.dispose();
      splash.dispose();
      steam.dispose();
      hiss.dispose();
      for (const L of lights) L.dispose();
      for (const im of meshes) im.dispose();
      group.removeFromParent();
      disposeAll(bag);
    },
  };
}

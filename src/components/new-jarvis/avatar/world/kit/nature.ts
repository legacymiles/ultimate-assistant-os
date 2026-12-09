// ---------------------------------------------------------------------------
// Knowledge and the rest of the world: bookshelf, books, globe, magnifier,
// scroll, tree, crystal, monolith, stairs, planet, lamp, pencil, rocket,
// building and the parametric `custom` sculpture.
//
// Every builder follows the kit contract (./types.ts): unit size (about 1 tall,
// base on y = 0, front facing +z), palette-driven materials, a non-allocating
// update(), a decaying poke() impulse and dispose through kitObject().
// The runtime owns root's transform, so builders only ever animate children.
// ---------------------------------------------------------------------------

import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { ParametricGeometry } from "three/examples/jsm/geometries/ParametricGeometry.js";
import type { ActionKind, Behavior, CustomShape, ObjectKind } from "@/lib/new-jarvis/world/types";
import type { Builder, BuildOptions, KitContext, KitObject, KitPalette } from "./types";
import { beam, canvasTexture, css, damp, glass, glow, kitObject, labelTexture, lacquer, metal, mesh, mixc, rng, rounded, shade, std } from "./materials";

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

const TAU = Math.PI * 2;
const WHITE = new THREE.Color(0xffffff);
const WOOD = new THREE.Color(0x6e4528);
const PAPER = new THREE.Color(0xf1e6cf);
const BRASS = new THREE.Color(0xd2ae62);
const UP = new THREE.Vector3(0, 1, 0);

const isHigh = (o: BuildOptions) => o.quality === "high";
/** Segment count for round things: `high` on the high tier, about half on mid. */
const segs = (o: BuildOptions, high: number) => (o.quality === "high" ? high : Math.max(6, Math.round(high / 2)));
const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** Motion scale: reduced motion keeps things alive but much calmer. */
const calm = (ctx: KitContext) => (ctx.reduced ? 0.3 : 1);

/** A decaying one-shot impulse, fed by poke() and read in update(). */
class Kick {
  v = 0;
  hit(s: number): void {
    this.v = Math.min(1.5, this.v + 0.4 + 0.6 * clamp01(s));
  }
  step(dt: number, rate = 2): number {
    this.v *= Math.exp(-rate * dt);
    return this.v;
  }
}

/** How bright the glowing bits should be this frame (behaviour, focus, voice, fault). */
function glowLevel(ctx: KitContext, b: Behavior | undefined): number {
  const t = ctx.reduced ? ctx.t * 0.35 : ctx.t;
  let k: number;
  if (b === "pulse") k = 0.55 + 0.5 * (0.5 + 0.5 * Math.sin(t * 2.6));
  else if (b === "glow") k = 1.3 + 0.1 * Math.sin(t * 1.3);
  else if (b === "flicker" && !ctx.reduced) k = Math.sin(t * 23.1) * Math.sin(t * 5.7 + 2) > -0.35 ? 1 : 0.3;
  else k = 0.85 + 0.08 * Math.sin(t * 1.1);
  k += ctx.focus * 0.7 + ctx.audio * 0.6;
  if (ctx.fault > 0.01 && Math.sin(ctx.t * 41.3) * Math.sin(ctx.t * 9.7) > 0.15) k *= 1 - ctx.fault * 0.75;
  return k;
}

/** Spin speed (rad/s) a behaviour asks for. */
function spinRate(b: Behavior | undefined, base: number): number {
  if (b === "still") return base * 0.15;
  if (b === "spin" || b === "orbit") return base * 2.6;
  return base;
}

/** Emissive intensities and opacities that follow one master level each frame. */
class Dimmer {
  private readonly e: THREE.MeshStandardMaterial[] = [];
  private readonly eb: number[] = [];
  private readonly a: THREE.Material[] = [];
  private readonly ab: number[] = [];
  emit<M extends THREE.MeshStandardMaterial>(m: M, base = m.emissiveIntensity): M {
    this.e.push(m);
    this.eb.push(base);
    return m;
  }
  fade<M extends THREE.Material>(m: M, base = m.opacity): M {
    this.a.push(m);
    this.ab.push(base);
    return m;
  }
  set(k: number): void {
    for (let i = 0; i < this.e.length; i++) this.e[i].emissiveIntensity = this.eb[i] * k;
    for (let i = 0; i < this.a.length; i++) this.a[i].opacity = Math.min(1, this.ab[i] * k);
  }
}

/** A mesh that never casts or receives shadows (beams, glows, decals). */
function fx(geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[]): THREE.Mesh {
  return mesh(geo, mat, { cast: false, receive: false });
}

/** Merge same-layout geometries into one and free the parts. */
function merge(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const out = mergeGeometries(geos, false);
  for (let i = 0; i < geos.length; i++) geos[i].dispose();
  if (!out) throw new Error("kit/nature: geometries could not be merged");
  return out;
}

/** A turned profile. Points are [radius, y], listed bottom to top. */
function lathe(pts: ReadonlyArray<readonly [number, number]>, radial: number, smoothN = 0): THREE.LatheGeometry {
  let v = pts.map(([r, y]) => new THREE.Vector2(r, y));
  if (smoothN > 0) v = new THREE.SplineCurve(v).getPoints(smoothN).map((p) => new THREE.Vector2(Math.max(0, p.x), p.y));
  return new THREE.LatheGeometry(v, radial);
}

/** A tube along a curve whose radius follows taper(u), u = 0 at the start. */
function taperTube(curve: THREE.Curve<THREE.Vector3>, tubular: number, radial: number, radius: number, taper: (u: number) => number): THREE.TubeGeometry {
  const g = new THREE.TubeGeometry(curve, tubular, radius, radial, false);
  const pos = g.getAttribute("position") as THREE.BufferAttribute;
  const p = new THREE.Vector3();
  for (let i = 0; i <= tubular; i++) {
    curve.getPointAt(i / tubular, p);
    const k = taper(i / tubular);
    for (let j = 0; j <= radial; j++) {
      const idx = i * (radial + 1) + j;
      pos.setXYZ(idx, p.x + (pos.getX(idx) - p.x) * k, p.y + (pos.getY(idx) - p.y) * k, p.z + (pos.getZ(idx) - p.z) * k);
    }
  }
  g.computeVertexNormals();
  return g;
}

/** Lumpy stone: a dodecahedron pushed about by smooth noise. Use with flat shading. */
function rockGeo(radius: number, detail: number, seed: number, squash = 1): THREE.BufferGeometry {
  const g = new THREE.DodecahedronGeometry(radius, detail);
  const pos = g.getAttribute("position") as THREE.BufferAttribute;
  const r = rng(seed);
  const a1 = r() * 6;
  const a2 = r() * 6;
  const a3 = r() * 6;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) / radius;
    const y = pos.getY(i) / radius;
    const z = pos.getZ(i) / radius;
    const k = 1 + 0.16 * Math.sin(x * 3.1 + a1) * Math.sin(y * 2.7 + a2) + 0.1 * Math.sin(z * 3.7 + a3 + x);
    pos.setXYZ(i, x * radius * k, y * radius * k * squash, z * radius * k);
  }
  g.computeVertexNormals();
  return g;
}

/** Matrix for a unit-height strut (geometry along +y, height 1) from a to b. Build time only. */
function strutMatrix(a: THREE.Vector3, b: THREE.Vector3, thick: number, out: THREE.Matrix4): THREE.Matrix4 {
  const d = new THREE.Vector3().subVectors(b, a);
  const len = d.length();
  const q = new THREE.Quaternion().setFromUnitVectors(UP, d.normalize());
  return out.compose(new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5), q, new THREE.Vector3(thick, len, thick));
}

/** Re-map a RingGeometry's UVs: u along the radius (angular = false) or around it. */
function ringUV(g: THREE.RingGeometry, inner: number, outer: number, angular: boolean): THREE.RingGeometry {
  const pos = g.getAttribute("position") as THREE.BufferAttribute;
  const uv = g.getAttribute("uv") as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const rad = (Math.sqrt(x * x + y * y) - inner) / (outer - inner);
    const ang = (Math.atan2(y, x) / TAU + 1) % 1;
    if (angular) uv.setXY(i, ang, rad);
    else uv.setXY(i, rad, 0.5);
  }
  return g;
}

/** Normals of an (nx+1)×(ny+1) vertex grid by central differences. No allocation. */
function gridNormals(p: Float32Array, n: Float32Array, nx: number, ny: number): void {
  const row = nx + 1;
  for (let j = 0; j <= ny; j++) {
    for (let i = 0; i <= nx; i++) {
      const a = (j * row + Math.min(nx, i + 1)) * 3;
      const b = (j * row + Math.max(0, i - 1)) * 3;
      const c = (Math.min(ny, j + 1) * row + i) * 3;
      const d = (Math.max(0, j - 1) * row + i) * 3;
      const ux = p[a] - p[b];
      const uy = p[a + 1] - p[b + 1];
      const uz = p[a + 2] - p[b + 2];
      const vx = p[c] - p[d];
      const vy = p[c + 1] - p[d + 1];
      const vz = p[c + 2] - p[d + 2];
      // v × u keeps PlaneGeometry's winding (its unbent normal is +z).
      const x = vy * uz - vz * uy;
      const y = vz * ux - vx * uz;
      const z = vx * uy - vy * ux;
      const l = Math.sqrt(x * x + y * y + z * z) || 1;
      const k = (j * row + i) * 3;
      n[k] = x / l;
      n[k + 1] = y / l;
      n[k + 2] = z / l;
    }
  }
}

// --- canvas textures --------------------------------------------------------

/** A soft white disc fading to transparent (glows, pools of light). */
function softDisc(size = 128, core = 0.25): THREE.CanvasTexture {
  return canvasTexture(size, size, (g, w, h) => {
    const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    gr.addColorStop(0, "rgba(255,255,255,1)");
    gr.addColorStop(core, "rgba(255,255,255,0.55)");
    gr.addColorStop(0.62, "rgba(255,255,255,0.12)");
    gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
  });
}

/** Vertical fade for beams. `brightTop` puts the bright end at v = 1. */
function fadeTexture(brightTop: boolean): THREE.CanvasTexture {
  return canvasTexture(8, 256, (g, w, h) => {
    const gr = g.createLinearGradient(0, brightTop ? 0 : h, 0, brightTop ? h : 0);
    gr.addColorStop(0, "rgba(255,255,255,1)");
    gr.addColorStop(0.3, "rgba(255,255,255,0.4)");
    gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
  });
}

/** One invented glyph in a box (runes for scrolls, rings, monoliths). */
function drawGlyph(g: CanvasRenderingContext2D, r: () => number, x: number, y: number, w: number, h: number): void {
  const cx = x + w / 2;
  g.lineWidth = Math.max(1, h * 0.13);
  g.lineCap = "round";
  g.beginPath();
  const kind = Math.floor(r() * 6);
  if (kind === 0) {
    g.moveTo(cx, y - h / 2);
    g.lineTo(cx, y + h / 2);
    g.moveTo(cx, y - h * 0.1);
    g.lineTo(cx + w * 0.4, y - h * 0.4);
  } else if (kind === 1) {
    g.arc(cx, y, Math.min(w, h) * 0.38, 0, TAU);
    g.moveTo(cx, y - h / 2);
    g.lineTo(cx, y + h / 2);
  } else if (kind === 2) {
    g.moveTo(x, y + h / 2);
    g.lineTo(cx, y - h / 2);
    g.lineTo(x + w, y + h / 2);
    g.moveTo(x + w * 0.25, y + h * 0.1);
    g.lineTo(x + w * 0.75, y + h * 0.1);
  } else if (kind === 3) {
    g.moveTo(x, y - h / 2);
    g.lineTo(x + w, y + h / 2);
    g.moveTo(x + w, y - h / 2);
    g.lineTo(x, y + h / 2);
  } else if (kind === 4) {
    g.moveTo(x, y - h * 0.3);
    g.lineTo(x + w, y - h * 0.3);
    g.moveTo(x, y + h * 0.3);
    g.lineTo(x + w, y + h * 0.3);
    g.moveTo(cx, y - h / 2);
    g.lineTo(cx, y + h / 2);
  } else {
    g.moveTo(x, y + h / 2);
    g.quadraticCurveTo(x + w * 1.1, y, x, y - h / 2);
    g.moveTo(cx, y);
    g.arc(cx, y, h * 0.08, 0, TAU);
  }
  g.stroke();
}

interface InkOpts {
  /** Paper colour, or null for an emissive mask (white ink on black). */
  paper: string | null;
  ink: string;
  accent?: string;
  rows: number;
  margin?: number;
  glyphs?: boolean;
  figure?: boolean;
  border?: string;
  aged?: boolean;
}

/** A page of invented writing. Same seed + size gives the same layout, so a colour
 *  map and its emissive mask line up exactly. */
function inkTexture(seed: number, w: number, h: number, o: InkOpts): THREE.CanvasTexture {
  return canvasTexture(w, h, (g) => {
    const r = rng(seed);
    const lit = o.paper !== null;
    if (o.paper) {
      g.fillStyle = o.paper;
      g.fillRect(0, 0, w, h);
    } else {
      g.fillStyle = "#000";
      g.fillRect(0, 0, w, h);
    }
    // Same number of rng draws either way, so layouts match.
    const fibres: number[] = [];
    for (let i = 0; i < 300; i++) fibres.push(r(), r(), r(), r());
    if (lit && o.aged) {
      const gr = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.25, w / 2, h / 2, Math.max(w, h) * 0.75);
      gr.addColorStop(0, "rgba(0,0,0,0)");
      gr.addColorStop(1, "rgba(90,55,20,0.38)");
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < fibres.length; i += 4) {
        g.fillStyle = `rgba(110,80,40,${0.03 + fibres[i + 3] * 0.05})`;
        g.fillRect(fibres[i] * w, fibres[i + 1] * h, 1 + fibres[i + 2] * 4, 1);
      }
    }
    const m = (o.margin ?? 0.1) * w;
    if (lit && o.border) {
      g.strokeStyle = o.border;
      g.lineWidth = Math.max(2, w * 0.008);
      g.strokeRect(m * 0.45, m * 0.45, w - m * 0.9, h - m * 0.9);
      g.lineWidth = Math.max(1, w * 0.003);
      g.strokeRect(m * 0.6, m * 0.6, w - m * 1.2, h - m * 1.2);
    }
    const lh = (h - m * 2) / o.rows;
    const figAt = o.figure ? Math.floor(o.rows * (0.2 + r() * 0.4)) : -99;
    const figRows = Math.max(3, Math.round(o.rows * 0.24));
    g.fillStyle = o.ink;
    g.strokeStyle = o.ink;
    for (let row = 0; row < o.rows; row++) {
      const y = m + row * lh + lh * 0.5;
      if (row >= figAt && row < figAt + figRows) {
        if (row === figAt) {
          // A small diagram: a circle with spokes and a caption bar.
          const cy = y + (figRows * lh) / 2 - lh / 2;
          const rad = Math.min(w * 0.18, (figRows * lh) / 2.4);
          g.save();
          g.strokeStyle = o.accent ?? o.ink;
          g.lineWidth = Math.max(1.5, w * 0.005);
          g.beginPath();
          g.arc(w / 2, cy, rad, 0, TAU);
          g.stroke();
          g.beginPath();
          g.arc(w / 2, cy, rad * 0.55, 0, TAU);
          g.stroke();
          for (let s = 0; s < 8; s++) {
            const a = (s / 8) * TAU + r() * 0.2;
            g.beginPath();
            g.moveTo(w / 2 + Math.cos(a) * rad * 0.55, cy + Math.sin(a) * rad * 0.55);
            g.lineTo(w / 2 + Math.cos(a) * rad * 1.15, cy + Math.sin(a) * rad * 1.15);
            g.stroke();
          }
          g.restore();
        }
        continue;
      }
      const short = r() < 0.12;
      let x = m + (row === 0 || r() < 0.08 ? lh * 0.9 : 0);
      const end = w - m - (short ? (w - 2 * m) * (0.3 + r() * 0.4) : 0);
      while (x < end) {
        const ww = o.glyphs ? lh * (0.35 + r() * 0.35) : w * 0.025 + r() * w * 0.09;
        const x2 = Math.min(end, x + ww);
        if (o.glyphs) drawGlyph(g, r, x, y, x2 - x, lh * 0.55);
        else g.fillRect(x, y - lh * 0.15, x2 - x, lh * 0.3);
        x = x2 + (o.glyphs ? lh * 0.2 : w * 0.012);
      }
    }
  });
}

/** A text plane (label on a surface). */
function labelPlane(text: string, w: number, h: number, fg: string, emissive?: THREE.Color): THREE.Mesh {
  const ch = Math.max(48, Math.round((512 * h) / w));
  const tex = labelTexture(text, { fg, bg: null, w: 512, h: ch });
  const mat = std(0xffffff, { map: tex, rough: 0.4, metal: 0.2 });
  mat.transparent = true;
  mat.depthWrite = false;
  if (emissive) {
    mat.emissive.copy(emissive);
    mat.emissiveMap = tex;
    mat.emissiveIntensity = 0.7;
  }
  return fx(new THREE.PlaneGeometry(w, h), mat);
}

/** A small brass plaque with engraved text. Faces +z. */
function plaque(text: string, w: number, h: number, P: KitPalette): THREE.Group {
  const g = new THREE.Group();
  g.add(mesh(rounded(w, h, 0.012, 0.004, 2), metal(mixc(P.accent, BRASS, 0.55), 0.3)));
  const l = labelPlane(text, w * 0.88, h * 0.78, css(mixc(P.dark, new THREE.Color(0x000000), 0.4)));
  l.position.z = 0.0068;
  g.add(l);
  return g;
}

/** Glowing motes: a pool of tiny additive diamonds that rise, fade and respawn.
 *  Instanced (so they scale with the object, unlike points). No allocation per frame. */
class Motes {
  readonly mesh: THREE.InstancedMesh;
  private readonly n: number;
  private readonly p: Float32Array;
  private readonly v: Float32Array;
  private readonly life: Float32Array;
  private readonly dur: Float32Array;
  private readonly tint: THREE.Color;
  private readonly spawn: (at: THREE.Vector3, vel: THREE.Vector3) => void;
  private readonly size: number;
  private readonly span: number;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly s = new THREE.Vector3();
  private readonly at = new THREE.Vector3();
  private readonly vel = new THREE.Vector3();
  private readonly c = new THREE.Color();

  constructor(n: number, tint: THREE.Color, spawn: (at: THREE.Vector3, vel: THREE.Vector3) => void, size = 0.009, span = 2.4) {
    this.n = n;
    this.tint = tint.clone();
    this.spawn = spawn;
    this.size = size;
    this.span = span;
    this.p = new Float32Array(n * 3);
    this.v = new Float32Array(n * 3);
    this.life = new Float32Array(n);
    this.dur = new Float32Array(n).fill(1);
    this.mesh = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0), beam(0xffffff, 1), n);
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.m.makeScale(0, 0, 0);
    this.c.setRGB(0, 0, 0);
    for (let i = 0; i < n; i++) {
      this.mesh.setMatrixAt(i, this.m);
      this.mesh.setColorAt(i, this.c);
    }
  }

  /** rate: 0–1 how eagerly dead motes respawn; bright: colour multiplier. */
  update(dt: number, rate: number, bright: number): void {
    const p = this.p;
    const v = this.v;
    for (let i = 0; i < this.n; i++) {
      let L = this.life[i] - dt / this.dur[i];
      const k = i * 3;
      if (L <= 0) {
        if (rate > 0 && Math.random() < rate * dt * 4) {
          this.spawn(this.at, this.vel);
          p[k] = this.at.x;
          p[k + 1] = this.at.y;
          p[k + 2] = this.at.z;
          v[k] = this.vel.x;
          v[k + 1] = this.vel.y;
          v[k + 2] = this.vel.z;
          this.dur[i] = this.span * (0.6 + Math.random() * 0.8);
          L = 1;
        } else {
          this.life[i] = 0;
          this.m.makeScale(0, 0, 0);
          this.mesh.setMatrixAt(i, this.m);
          continue;
        }
      }
      this.life[i] = L;
      p[k] += v[k] * dt;
      p[k + 1] += v[k + 1] * dt;
      p[k + 2] += v[k + 2] * dt;
      const f = Math.sin(Math.PI * L);
      const sc = this.size * (0.35 + 0.65 * f);
      this.e.set(L * 5 + i, L * 3, 0);
      this.q.setFromEuler(this.e);
      this.m.compose(this.at.set(p[k], p[k + 1], p[k + 2]), this.q, this.s.set(sc, sc * 1.6, sc));
      this.mesh.setMatrixAt(i, this.m);
      this.c.copy(this.tint).multiplyScalar(f * bright);
      this.mesh.setColorAt(i, this.c);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}

/** Root-local position of a point given in `obj`'s space (build time; root is identity then). */
function localPoint(root: THREE.Object3D, obj: THREE.Object3D, x: number, y: number, z: number): THREE.Vector3 {
  root.updateMatrixWorld(true);
  return new THREE.Vector3(x, y, z).applyMatrix4(obj.matrixWorld);
}

// ---------------------------------------------------------------------------
// bookshelf — an ornate bookcase packed with books, a library ladder, a book
// that slides out and glows when inspected, and books that orbit out on focus.
// ---------------------------------------------------------------------------

function buildBookshelf(o: BuildOptions): KitObject {
  const P = o.palette;
  const r = rng(o.seed);
  const q = isHigh(o);
  const root = new THREE.Group();
  const W = 1.0;
  const D = 0.3;
  const T = 0.035;
  const H = 0.96;
  const woodC = mixc(WOOD, P.base, 0.4);
  const wood = lacquer(woodC, 0.42);
  const woodDeep = lacquer(shade(woodC, 0.5), 0.6);
  const brass = metal(mixc(P.accent, BRASS, 0.55), 0.3);

  // Plinth with a brass kick strip.
  const plinth = mesh(rounded(W + 0.06, 0.075, D + 0.05, 0.012, 2), wood);
  plinth.position.y = 0.0375;
  root.add(plinth);
  const kick = mesh(rounded(W + 0.064, 0.01, 0.012, 0.004, 1), brass);
  kick.position.set(0, 0.068, (D + 0.05) / 2);
  root.add(kick);

  // Carcass sides, fluted pilasters with brass capitals.
  const midY = 0.075 + (H - 0.075) / 2;
  for (const s of [-1, 1]) {
    const side = mesh(rounded(T, H - 0.075, D, 0.008, 2), wood);
    side.position.set(s * (W / 2 - T / 2), midY, 0);
    root.add(side);
    const pil = mesh(rounded(0.05, H - 0.13, 0.026, 0.008, 2), wood);
    pil.position.set(s * (W / 2 - 0.02), midY, D / 2 + 0.013);
    root.add(pil);
    for (const yy of [0.105, H - 0.04]) {
      const cap = mesh(rounded(0.066, 0.03, 0.04, 0.006, 2), brass);
      cap.position.set(s * (W / 2 - 0.02), yy, D / 2 + 0.016);
      root.add(cap);
    }
    for (const f of [-0.012, 0, 0.012]) {
      const fl = mesh(new THREE.BoxGeometry(0.004, H - 0.2, 0.004), woodDeep, { cast: false });
      fl.position.set(s * (W / 2 - 0.02) + f, midY, D / 2 + 0.026);
      root.add(fl);
    }
  }
  const back = mesh(rounded(W - 2 * T + 0.004, H - 0.075, 0.018, 0.004, 1), woodDeep);
  back.position.set(0, midY, -D / 2 + 0.009);
  root.add(back);

  // Shelves with brass lips.
  const step = (H - 0.0125 - 0.0925) / 4;
  const boardYs = [0, 1, 2, 3, 4].map((i) => 0.0925 + i * step);
  const boardGeo = rounded(W - 2 * T, 0.025, D - 0.02, 0.005, 1);
  const lipGeo = new THREE.BoxGeometry(W - 2 * T, 0.006, 0.006);
  for (const y of boardYs) {
    const b = mesh(boardGeo, wood);
    b.position.set(0, y, 0.01);
    root.add(b);
    const lip = mesh(lipGeo, brass, { cast: false });
    lip.position.set(0, y + 0.008, D / 2 + 0.002);
    root.add(lip);
  }

  // Apron, dentil row and the carved crown moulding.
  const apron = mesh(rounded(W - 2 * T, 0.045, 0.014, 0.004, 1), wood);
  apron.position.set(0, H - 0.035, D / 2 - 0.004);
  root.add(apron);
  const nDent = q ? 34 : 22;
  const dentils = new THREE.InstancedMesh(new THREE.BoxGeometry(0.014, 0.014, 0.012), wood, nDent);
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < nDent; i++) {
    m4.makeTranslation(-W / 2 + 0.03 + (i / (nDent - 1)) * (W - 0.06), H - 0.006, D / 2 + 0.06);
    dentils.setMatrixAt(i, m4);
  }
  dentils.castShadow = true;
  root.add(dentils);

  const crownShape = new THREE.Shape();
  crownShape.moveTo(0, 0);
  crownShape.lineTo(D + 0.01, 0);
  crownShape.quadraticCurveTo(D + 0.035, 0, D + 0.035, 0.025);
  crownShape.bezierCurveTo(D + 0.035, 0.055, D + 0.075, 0.045, D + 0.075, 0.075);
  crownShape.lineTo(D + 0.075, 0.1);
  crownShape.lineTo(0, 0.1);
  crownShape.closePath();
  const L = W + 0.1;
  const crownGeo = new THREE.ExtrudeGeometry(crownShape, { depth: L, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 2, curveSegments: q ? 12 : 6 });
  crownGeo.rotateY(-Math.PI / 2);
  crownGeo.translate(L / 2, H, -D / 2);
  root.add(mesh(crownGeo, wood));

  const crest = new THREE.Shape();
  crest.moveTo(-0.24, 0);
  crest.bezierCurveTo(-0.2, 0.05, -0.1, 0.1, 0, 0.1);
  crest.bezierCurveTo(0.1, 0.1, 0.2, 0.05, 0.24, 0);
  crest.closePath();
  const crestGeo = new THREE.ExtrudeGeometry(crest, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 2, curveSegments: 16 });
  crestGeo.translate(0, H + 0.1, D / 2 + 0.02);
  root.add(mesh(crestGeo, wood));
  const medalMat = glow(P.glow, 1.4);
  const medal = mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.012, segs(o, 32)), medalMat, { cast: false });
  medal.rotation.x = Math.PI / 2;
  medal.position.set(0, H + 0.15, D / 2 + 0.062);
  root.add(medal);
  const medalRim = mesh(new THREE.TorusGeometry(0.038, 0.006, 8, segs(o, 32)), brass);
  medalRim.position.copy(medal.position);
  root.add(medalRim);
  const urnGeo = lathe(
    [
      [0.022, 0],
      [0.026, 0.01],
      [0.014, 0.02],
      [0.024, 0.04],
      [0.018, 0.058],
      [0.006, 0.07],
      [0, 0.078],
    ],
    segs(o, 24),
    24,
  );
  for (const s of [-1, 1]) {
    const urn = mesh(urnGeo, brass);
    urn.position.set(s * (W / 2 + 0.02), H + 0.1, D / 2 + 0.02);
    root.add(urn);
  }
  if (o.label) {
    const pl = plaque(o.label, 0.3, 0.034, P);
    pl.position.set(0, H - 0.035, D / 2 + 0.01);
    root.add(pl);
  }

  // Books — one InstancedMesh, per-instance colour, spines banded by a texture.
  const spineTex = canvasTexture(64, 256, (g, w, h) => {
    g.fillStyle = "#c4c4c4";
    g.fillRect(0, 0, w, h);
    g.fillStyle = "#ffffff";
    g.fillRect(0, h * 0.08, w, h * 0.03);
    g.fillRect(0, h * 0.87, w, h * 0.03);
    g.fillRect(w * 0.18, h * 0.3, w * 0.64, h * 0.2);
    g.fillStyle = "#6f6f6f";
    g.fillRect(0, h * 0.13, w, h * 0.012);
    g.fillRect(0, h * 0.84, w, h * 0.012);
    g.fillRect(w * 0.28, h * 0.35, w * 0.44, h * 0.025);
    g.fillRect(w * 0.28, h * 0.42, w * 0.3, h * 0.02);
  });
  const spineMat = std(0xffffff, { map: spineTex, rough: 0.55 });
  const coverMat = std(0xbdbdbd, { rough: 0.62 });
  const bookMats = [coverMat, coverMat, coverMat, coverMat, spineMat, coverMat];
  const palette = [
    P.base,
    P.accent,
    shade(P.base, 0.55),
    mixc(P.base, P.dark, 0.55),
    mixc(P.accent, P.base, 0.5),
    mixc(WOOD, P.base, 0.25),
    mixc(P.accent, WHITE, 0.3),
    shade(P.accent, 0.5),
    mixc(new THREE.Color(0x7d2e2a), P.base, 0.3),
  ];
  const pick = () => palette[Math.floor(r() * palette.length)];
  interface Book {
    x: number;
    y: number;
    z: number;
    w: number;
    h: number;
    d: number;
    rz: number;
    ry: number;
    c: THREE.Color;
  }
  const books: Book[] = [];
  let hero: { x: number; y: number; w: number; h: number; d: number } | null = null;
  for (let k = 0; k < 4; k++) {
    const floor = boardYs[k] + 0.0125;
    const comp = boardYs[k + 1] - 0.0125 - floor;
    let x = -W / 2 + T + 0.008;
    const xEnd = W / 2 - T - 0.008;
    const stackAt = r() < 0.75 ? -W / 2 + T + 0.08 + r() * (W - 0.4) : 99;
    let stacked = false;
    const zFront = (d: number) => D / 2 - d / 2 - 0.012 + (r() - 0.5) * 0.012;
    while (x < xEnd - 0.022) {
      if (!hero && k === 2 && x > -0.06) {
        const w = 0.044;
        const h = comp * 0.86;
        hero = { x: x + w / 2, y: floor + h / 2, w, h, d: 0.21 };
        x += w + 0.004;
        continue;
      }
      if (!stacked && x > stackAt && xEnd - x > 0.2) {
        stacked = true;
        const n = 2 + Math.floor(r() * 3);
        const len = 0.13 + r() * 0.04;
        let y = floor;
        for (let i = 0; i < n; i++) {
          const th = 0.02 + r() * 0.016;
          const d = 0.17 + r() * 0.05;
          books.push({ x: x + len / 2 + 0.004, y: y + th / 2, z: zFront(d), w: len - r() * 0.02, h: th, d, rz: 0, ry: (r() - 0.5) * 0.14, c: pick() });
          y += th;
        }
        x += len + 0.016;
        continue;
      }
      if (r() < 0.05) {
        x += 0.03 + r() * 0.05;
        continue;
      }
      const w = 0.02 + r() * 0.028;
      const h = comp * (0.6 + r() * 0.33);
      const d = 0.17 + r() * 0.08;
      if (r() < 0.07 && xEnd - x > 0.12) {
        const lean = 0.18 + r() * 0.2;
        books.push({
          x: x + (w / 2) * Math.cos(lean) + (h / 2) * Math.sin(lean),
          y: floor + (w / 2) * Math.sin(lean) + (h / 2) * Math.cos(lean),
          z: zFront(d),
          w,
          h,
          d,
          rz: -lean,
          ry: 0,
          c: pick(),
        });
        x += w * Math.cos(lean) + h * Math.sin(lean) + 0.003;
        continue;
      }
      books.push({ x: x + w / 2, y: floor + h / 2, z: zFront(d), w, h, d, rz: (r() - 0.5) * 0.03, ry: 0, c: pick() });
      x += w + 0.0015 + r() * 0.002;
    }
  }
  const shelfBooks = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), bookMats, books.length);
  const qq = new THREE.Quaternion();
  const ee = new THREE.Euler();
  const pv = new THREE.Vector3();
  const sv = new THREE.Vector3();
  books.forEach((b, i) => {
    ee.set(0, b.ry, b.rz);
    qq.setFromEuler(ee);
    m4.compose(pv.set(b.x, b.y, b.z), qq, sv.set(b.w, b.h, b.d));
    shelfBooks.setMatrixAt(i, m4);
    shelfBooks.setColorAt(i, b.c);
  });
  shelfBooks.castShadow = true;
  shelfBooks.receiveShadow = true;
  root.add(shelfBooks);

  // The hero book — slides out and glows on inspect/pull.
  const slot = hero ?? { x: 0, y: boardYs[2] + 0.1, w: 0.044, h: 0.16, d: 0.21 };
  const heroSpine = std(mixc(P.accent, WHITE, 0.15), { map: spineTex, emissive: P.glow, emissiveIntensity: 0.4, rough: 0.4 });
  const heroCover = lacquer(shade(P.accent, 0.7), 0.3);
  const heroBook = mesh(rounded(slot.w, slot.h, slot.d, 0.004, 1), [heroCover, heroCover, heroCover, heroCover, heroSpine, heroCover]);
  const heroZ = D / 2 - slot.d / 2 - 0.01;
  heroBook.position.set(slot.x, slot.y, heroZ);
  root.add(heroBook);
  const auraMat = beam(P.glow, 0);
  const aura = fx(new THREE.BoxGeometry(slot.w * 1.5, slot.h * 1.1, slot.d * 1.05), auraMat);
  heroBook.add(aura);

  // Library ladder on a brass rail.
  const rail = mesh(new THREE.CylinderGeometry(0.008, 0.008, W - 0.12, 12), brass);
  rail.rotation.z = Math.PI / 2;
  rail.position.set(0, 0.935, D / 2 + 0.035);
  root.add(rail);
  for (const s of [-1, 1]) {
    const br = mesh(rounded(0.016, 0.03, 0.04, 0.004, 1), brass);
    br.position.set(s * (W / 2 - 0.07), 0.935, D / 2 + 0.02);
    root.add(br);
  }
  const LL = 0.98;
  const ladder = new THREE.Group();
  ladder.position.set(0.27, 0, D / 2 + 0.26);
  ladder.rotation.x = -0.265;
  const railGeo = rounded(0.022, LL, 0.03, 0.006, 1);
  const rungGeos: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 8; i++) {
    const g = new THREE.CylinderGeometry(0.009, 0.009, 0.17, 12);
    g.rotateZ(Math.PI / 2);
    g.translate(0, 0.1 + i * 0.11, 0);
    rungGeos.push(g);
  }
  ladder.add(mesh(merge(rungGeos), brass));
  const wheelGeo = new THREE.CylinderGeometry(0.02, 0.02, 0.012, 16);
  wheelGeo.rotateZ(Math.PI / 2);
  const hookGeo = new THREE.TorusGeometry(0.02, 0.005, 8, 16, Math.PI);
  for (const s of [-1, 1]) {
    const rl = mesh(railGeo, wood);
    rl.position.set(s * 0.085, LL / 2, 0);
    ladder.add(rl);
    const wh = mesh(wheelGeo, metal(P.dark, 0.5));
    wh.position.set(s * 0.085, 0.02, 0.01);
    ladder.add(wh);
    const hook = mesh(hookGeo, brass);
    hook.rotation.y = Math.PI / 2;
    hook.position.set(s * 0.085, LL - 0.005, -0.02);
    ladder.add(hook);
  }
  root.add(ladder);

  // Books that float out and orbit on focus.
  const NO = 5;
  const orbit = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), bookMats, NO);
  orbit.frustumCulled = false;
  orbit.castShadow = true;
  orbit.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  for (let i = 0; i < NO; i++) {
    orbit.setMatrixAt(i, m4.makeScale(0, 0, 0));
    orbit.setColorAt(i, palette[(i * 3 + 1) % palette.length]);
  }
  orbit.visible = false;
  root.add(orbit);

  const pull = new Kick();
  let fe = 0;
  return kitObject(root, {
    footprint: 0.55,
    height: H + 0.21,
    anchors: {
      front: new THREE.Vector3(-0.1, 0, 0.6),
      top: new THREE.Vector3(0, H + 0.21, 0),
      handle: new THREE.Vector3(slot.x, slot.y, D / 2),
      focus: new THREE.Vector3(0, 0.55, D / 2),
    },
    update(ctx) {
      const k = Math.min(1, pull.step(ctx.dt, 0.9));
      fe = damp(fe, ctx.focus, 3, ctx.dt);
      const gl = glowLevel(ctx, o.behavior);
      heroBook.position.z = heroZ + k * 0.14;
      heroBook.rotation.y = k * 0.08;
      heroSpine.emissiveIntensity = 0.35 * gl + k * 2.6 + fe * 0.6;
      auraMat.opacity = k * 0.3;
      medalMat.emissiveIntensity = 1.3 * gl;
      const show = Math.max(fe, k * 0.6);
      orbit.visible = show > 0.02;
      if (!orbit.visible) return;
      const mo = calm(ctx);
      for (let i = 0; i < NO; i++) {
        const a = ctx.t * 0.55 * mo + (i * TAU) / NO;
        pv.set(Math.cos(a) * 0.42, 0.46 + i * 0.05 + 0.1 * Math.sin(ctx.t * 0.9 * mo + i * 1.7), D / 2 + 0.3 + Math.sin(a) * 0.15);
        ee.set(0.3 * Math.sin(a + i), a + Math.PI / 2, 0.2 * Math.cos(a));
        qq.setFromEuler(ee);
        m4.compose(pv, qq, sv.set(0.032 * show, 0.13 * show, 0.1 * show));
        orbit.setMatrixAt(i, m4);
      }
      orbit.instanceMatrix.needsUpdate = true;
    },
    poke(action: ActionKind, strength: number) {
      pull.hit(action === "inspect" || action === "pull" || action === "carry" ? strength : strength * 0.5);
    },
  });
}

// ---------------------------------------------------------------------------
// books — open books floating at different heights, pages turning, motes rising,
// above a closed volume carrying the label.
// ---------------------------------------------------------------------------

function bentPage(pw: number, pd: number, nx: number, lift: number): THREE.PlaneGeometry {
  const g = new THREE.PlaneGeometry(pw, pd, nx, 1);
  g.rotateX(-Math.PI / 2);
  g.translate(pw / 2, 0, 0);
  const pos = g.getAttribute("position") as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i) / pw;
    pos.setY(i, lift * (1 - Math.pow(1 - u, 3)) * (1 - 0.35 * u * u));
  }
  g.computeVertexNormals();
  return g;
}

function coverTexture(text: string | undefined, gold: string, bg: string): THREE.CanvasTexture {
  return canvasTexture(512, 384, (g, w, h) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = gold;
    g.lineWidth = 6;
    g.strokeRect(22, 22, w - 44, h - 44);
    g.lineWidth = 2;
    g.strokeRect(36, 36, w - 72, h - 72);
    for (const [x, y] of [
      [36, 36],
      [w - 36, 36],
      [36, h - 36],
      [w - 36, h - 36],
    ]) {
      g.beginPath();
      g.arc(x, y, 10, 0, TAU);
      g.stroke();
    }
    g.fillStyle = gold;
    g.textAlign = "center";
    g.textBaseline = "middle";
    if (text) {
      let size = 64;
      g.font = `700 ${size}px Georgia, serif`;
      while (g.measureText(text).width > w * 0.78 && size > 14) {
        size -= 2;
        g.font = `700 ${size}px Georgia, serif`;
      }
      g.fillText(text, w / 2, h / 2);
      g.fillRect(w * 0.3, h / 2 + size * 0.75, w * 0.4, 3);
    } else {
      g.beginPath();
      g.arc(w / 2, h / 2, 56, 0, TAU);
      g.stroke();
      g.beginPath();
      g.arc(w / 2, h / 2, 30, 0, TAU);
      g.stroke();
    }
  });
}

interface OpenBook {
  group: THREE.Group;
  baseY: number;
  baseRx: number;
  baseRz: number;
  phase: number;
  turnAcc: number;
  turn: THREE.Mesh;
  turnMat: THREE.MeshStandardMaterial;
  pos: THREE.BufferAttribute;
  nrm: THREE.BufferAttribute;
  nx: number;
  pw: number;
  pd: number;
  topY: number;
}

function buildBooks(o: BuildOptions): KitObject {
  const P = o.palette;
  const r = rng(o.seed);
  const q = isHigh(o);
  const root = new THREE.Group();
  const flock = new THREE.Group();
  root.add(flock);

  const paper = css(mixc(PAPER, P.base, 0.06));
  const ink = css(mixc(P.dark, P.base, 0.25));
  const tw = q ? 512 : 256;
  const pageTex = inkTexture(o.seed + 0.11, tw, Math.round(tw * 1.35), { paper, ink, accent: css(P.accent), rows: 24, figure: true, aged: true });
  const pageGlowTex = inkTexture(o.seed + 0.11, tw, Math.round(tw * 1.35), { paper: null, ink: "#fff", rows: 24, figure: true });
  const pageTop = std(0xffffff, { map: pageTex, rough: 0.85, side: THREE.DoubleSide });
  pageTop.emissive.copy(P.glow);
  pageTop.emissiveMap = pageGlowTex;
  pageTop.emissiveIntensity = 0.15;
  const pagePlain = std(mixc(PAPER, P.base, 0.08), { rough: 0.9, side: THREE.DoubleSide });
  const coverColors = [P.base, P.accent, shade(P.base, 0.6), mixc(P.accent, P.dark, 0.4), mixc(WOOD, P.base, 0.35)];

  const n = 3 + Math.floor(r() * 4);
  const nx = q ? 20 : 12;
  const open: OpenBook[] = [];
  for (let i = 0; i < n; i++) {
    const pw = 0.13 + r() * 0.05;
    const pd = 0.19 + r() * 0.07;
    const group = new THREE.Group();
    const coverMat = lacquer(coverColors[i % coverColors.length], 0.38);
    const coverGeo = rounded(pw + 0.014, 0.01, pd + 0.022, 0.004, 1);
    const pivots: THREE.Group[] = [];
    for (const s of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.rotation.z = s * 0.1;
      const cover = mesh(coverGeo, coverMat);
      cover.position.set((s * (pw + 0.014)) / 2, -0.005, 0);
      pivot.add(cover);
      for (let l = 0; l < 4; l++) {
        const geo = bentPage(pw - 0.004, pd - 0.006, nx, 0.022 * (0.6 + l * 0.14));
        const page = mesh(geo, l === 3 ? pageTop : pagePlain, { cast: l === 0 });
        page.position.y = 0.004 + l * 0.0055;
        if (s < 0) page.rotation.y = Math.PI;
        pivot.add(page);
      }
      group.add(pivot);
      pivots.push(pivot);
    }
    const spine = mesh(new THREE.CylinderGeometry(0.016, 0.016, pd + 0.022, 16, 1, true, -Math.PI / 2, Math.PI), coverMat);
    spine.rotation.x = Math.PI / 2;
    group.add(spine);

    // The page that turns: geometry rewritten every frame.
    const turnGeo = new THREE.PlaneGeometry(pw - 0.004, pd - 0.006, nx, 1);
    turnGeo.rotateX(-Math.PI / 2);
    const turnMat = pageTop.clone();
    turnMat.transparent = true;
    const turn = mesh(turnGeo, turnMat, { cast: false });
    turn.frustumCulled = false;
    const topY = 0.004 + 3 * 0.0055 + 0.003;
    turn.position.y = topY;
    turn.rotation.z = 0;
    group.add(turn);

    const a = (i / n) * TAU + r() * 0.6;
    const rad = 0.14 + r() * 0.16;
    const y = 0.3 + (n > 1 ? i / (n - 1) : 0) * 0.56 + (r() - 0.5) * 0.04;
    group.position.set(Math.cos(a) * rad, y, Math.sin(a) * rad);
    const baseRx = 0.22 + r() * 0.3;
    const baseRz = (r() - 0.5) * 0.35;
    group.rotation.set(baseRx, (r() - 0.5) * 1.2, baseRz);
    flock.add(group);
    open.push({
      group,
      baseY: y,
      baseRx,
      baseRz,
      phase: r() * TAU,
      turnAcc: r(),
      turn,
      turnMat,
      pos: turnGeo.getAttribute("position") as THREE.BufferAttribute,
      nrm: turnGeo.getAttribute("normal") as THREE.BufferAttribute,
      nx,
      pw: pw - 0.004,
      pd: pd - 0.006,
      topY,
    });
  }

  // The closed volume on the ground carries the label.
  const gb = new THREE.Group();
  const cw = 0.36;
  const cd = 0.27;
  const th = 0.075;
  const gbCover = lacquer(shade(P.accent, 0.55), 0.35);
  const slabGeo = rounded(cw, 0.012, cd, 0.004, 1);
  const bottom = mesh(slabGeo, gbCover);
  bottom.position.y = 0.006;
  gb.add(bottom);
  const top = mesh(slabGeo, gbCover);
  top.position.y = th - 0.006;
  gb.add(top);
  const gbSpine = mesh(rounded(0.022, th, cd, 0.008, 2), gbCover);
  gbSpine.position.set(-cw / 2 + 0.011, th / 2, 0);
  gb.add(gbSpine);
  const edgeTex = canvasTexture(256, 64, (g, w, h) => {
    g.fillStyle = paper;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = "rgba(90,70,40,0.35)";
    for (let y = 2; y < h; y += 3) {
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(w, y);
      g.stroke();
    }
  });
  const block = mesh(new THREE.BoxGeometry(cw - 0.03, th - 0.022, cd - 0.02), std(0xffffff, { map: edgeTex, rough: 0.9 }));
  block.position.set(0.006, th / 2, 0);
  gb.add(block);
  const coverTex = coverTexture(o.label, css(mixc(BRASS, P.accent, 0.3)), css(shade(P.accent, 0.55)));
  const coverFace = std(0xffffff, { map: coverTex, rough: 0.4, metal: 0.2 });
  coverFace.emissive.copy(P.glow);
  coverFace.emissiveMap = coverTex;
  coverFace.emissiveIntensity = 0.08;
  const face = fx(new THREE.PlaneGeometry(cw - 0.03, cd - 0.03), coverFace);
  face.rotation.x = -Math.PI / 2;
  face.position.y = th + 0.0008;
  gb.add(face);
  const clasp = mesh(rounded(0.02, 0.034, 0.05, 0.005, 1), metal(mixc(BRASS, P.accent, 0.3), 0.3));
  clasp.position.set(cw / 2, th / 2, 0);
  gb.add(clasp);
  gb.rotation.y = 0.35;
  gb.position.set(0.04, 0, 0.1);
  root.add(gb);

  // Motes rise off the open pages.
  const tmp = new THREE.Vector3();
  const motes = new Motes(
    q ? 56 : 28,
    P.glow,
    (at, vel) => {
      const b = open[Math.floor(Math.random() * open.length)];
      tmp.set((Math.random() * 2 - 1) * b.pw * 0.8, b.topY + 0.012, (Math.random() - 0.5) * b.pd * 0.8);
      at.copy(tmp).applyMatrix4(b.group.matrix);
      vel.set((Math.random() - 0.5) * 0.02, 0.05 + Math.random() * 0.07, (Math.random() - 0.5) * 0.02);
    },
    0.007,
    2.6,
  );
  flock.add(motes.mesh);

  const boost = new Kick();
  const jump = new Kick();
  let fe = 0;
  return kitObject(root, {
    footprint: 0.42,
    height: 1.02,
    anchors: {
      front: new THREE.Vector3(0, 0, 0.5),
      top: new THREE.Vector3(0, 1.0, 0),
      handle: new THREE.Vector3(0.04, 0.08, 0.1),
      focus: new THREE.Vector3(0, 0.55, 0.1),
    },
    update(ctx) {
      const dt = ctx.dt;
      const mo = calm(ctx);
      const b = boost.step(dt, 0.8);
      const j = jump.step(dt, 3);
      fe = damp(fe, ctx.focus, 3, dt);
      const gl = glowLevel(ctx, o.behavior);
      if (o.behavior === "spin" || o.behavior === "orbit") flock.rotation.y += dt * 0.12 * mo;
      const amp = (o.behavior === "float" ? 0.03 : 0.018) * mo;
      const per = (ctx.reduced ? 9 : o.behavior === "open" ? 3.2 : 5.5) / (1 + b * 2);
      for (let i = 0; i < open.length; i++) {
        const bk = open[i];
        const g = bk.group;
        g.position.y = bk.baseY + Math.sin(ctx.t * 0.7 * mo + bk.phase) * amp + j * 0.06 * Math.abs(Math.sin(ctx.t * 9 + i));
        g.rotation.x = bk.baseRx + Math.sin(ctx.t * 0.5 * mo + bk.phase) * 0.03;
        g.rotation.z = bk.baseRz + Math.sin(ctx.t * 0.43 * mo + bk.phase * 1.3) * 0.025;
        // Turn a page.
        bk.turnAcc += dt / per;
        const p = bk.turnAcc % 1;
        if (p < 0.62) {
          const s = smooth(0, 0.62, p);
          const a = 0.1 + s * (Math.PI - 0.2);
          const bend = -0.85 * Math.sin(a);
          const du = bk.pw / bk.nx;
          let x = 0;
          let y = 0;
          for (let c = 0; c <= bk.nx; c++) {
            const u = c / bk.nx;
            if (c > 0) {
              const mid = a + bend * (u - 0.5 / bk.nx);
              x += du * Math.cos(mid);
              y += du * Math.sin(mid);
            }
            const phi = a + bend * u;
            for (let row = 0; row < 2; row++) {
              const idx = row * (bk.nx + 1) + c;
              bk.pos.setXY(idx, x, y);
              bk.nrm.setXYZ(idx, -Math.sin(phi), Math.cos(phi), 0);
            }
          }
          bk.pos.needsUpdate = true;
          bk.nrm.needsUpdate = true;
          bk.turnMat.opacity = Math.min(1, p / 0.05, (0.62 - p) / 0.05);
          bk.turnMat.emissiveIntensity = 0.12 + fe * 0.9 + ctx.audio * 0.4;
          bk.turn.visible = true;
        } else bk.turn.visible = false;
      }
      pageTop.emissiveIntensity = 0.1 + fe * 0.9 + ctx.audio * 0.4 + b * 0.3;
      coverFace.emissiveIntensity = 0.06 + 0.25 * fe;
      motes.update(dt, clamp01(0.3 + fe * 0.7 + b), 1.1 * gl);
    },
    poke(action: ActionKind, strength: number) {
      boost.hit(strength);
      if (action === "celebrate" || action === "jump") jump.hit(strength);
    },
  });
}

// ---------------------------------------------------------------------------
// globe — a desk globe on a brass meridian; invented continents, a glowing
// graticule, and (on focus) arcs hopping between cities.
// ---------------------------------------------------------------------------

interface Arc {
  mat: THREE.MeshBasicMaterial;
  geo: THREE.TubeGeometry;
  pts: Float32Array;
  head: THREE.Mesh;
  phase: number;
}

function buildGlobe(o: BuildOptions): KitObject {
  const P = o.palette;
  const r = rng(o.seed);
  const root = new THREE.Group();
  const R = 0.3;
  const CY = 0.62;
  const TILT = 0.41;
  const brass = metal(mixc(P.accent, BRASS, 0.6), 0.26);
  const woodMat = lacquer(mixc(WOOD, P.base, 0.45), 0.35);

  // Stand: turned base, baluster column, bracket up to the meridian.
  root.add(
    mesh(
      lathe(
        [
          [0.25, 0],
          [0.256, 0.012],
          [0.25, 0.026],
          [0.22, 0.036],
          [0.2, 0.05],
          [0.12, 0.064],
          [0.07, 0.074],
          [0.05, 0.085],
        ],
        segs(o, 48),
        20,
      ),
      woodMat,
    ),
  );
  const trim = mesh(new THREE.TorusGeometry(0.246, 0.006, 6, segs(o, 48)), brass);
  trim.rotation.x = Math.PI / 2;
  trim.position.y = 0.028;
  root.add(trim);
  root.add(
    mesh(
      lathe(
        [
          [0.05, 0.08],
          [0.035, 0.1],
          [0.045, 0.125],
          [0.03, 0.15],
          [0.022, 0.19],
          [0.024, 0.21],
          [0.034, 0.225],
          [0.022, 0.24],
          [0.016, 0.25],
        ],
        segs(o, 28),
        24,
      ),
      brass,
    ),
  );
  const mb = new THREE.Vector3((R + 0.045) * Math.sin(TILT), CY - (R + 0.045) * Math.cos(TILT), 0);
  root.add(mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0.24, 0), new THREE.Vector3(0.11, 0.235, 0), mb), 24, 0.013, 10), brass));
  if (o.label) {
    const pl = plaque(o.label, 0.18, 0.036, P);
    pl.position.set(0, 0.05, 0.215);
    pl.rotation.x = -0.6;
    root.add(pl);
  }

  // Tilted assembly: meridian ring, ticks, pins, spinning sphere.
  const tilt = new THREE.Group();
  tilt.position.y = CY;
  tilt.rotation.z = TILT;
  root.add(tilt);
  tilt.add(mesh(new THREE.TorusGeometry(R + 0.045, 0.011, 8, segs(o, 72)), brass));
  const nTick = 36;
  const ticks = new THREE.InstancedMesh(new THREE.BoxGeometry(0.004, 0.012, 0.026), brass, nTick);
  const m4 = new THREE.Matrix4();
  const qa = new THREE.Quaternion();
  const zAxis = new THREE.Vector3(0, 0, 1);
  const tp = new THREE.Vector3();
  const one = new THREE.Vector3(1, 1, 1);
  for (let i = 0; i < nTick; i++) {
    const a = (i / nTick) * TAU;
    qa.setFromAxisAngle(zAxis, a);
    tp.set(-Math.sin(a) * (R + 0.058), Math.cos(a) * (R + 0.058), 0);
    ticks.setMatrixAt(i, m4.compose(tp, qa, one));
  }
  tilt.add(ticks);
  const pinGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.05, 12);
  const capGeo = new THREE.SphereGeometry(0.016, 12, 8);
  for (const s of [-1, 1]) {
    const pin = mesh(pinGeo, brass);
    pin.position.y = s * (R + 0.02);
    tilt.add(pin);
    const cap = mesh(capGeo, brass);
    cap.position.y = s * (R + 0.056);
    tilt.add(cap);
  }

  const spin = new THREE.Group();
  tilt.add(spin);
  const lands: Array<[number, number]> = [];
  const W = isHigh(o) ? 1024 : 512;
  const mapTex = canvasTexture(W, W / 2, (g, w, h) => {
    const og = g.createLinearGradient(0, 0, 0, h);
    og.addColorStop(0, css(mixc(P.dark, P.base, 0.35)));
    og.addColorStop(0.5, css(mixc(P.dark, P.base, 0.72)));
    og.addColorStop(1, css(mixc(P.dark, P.base, 0.35)));
    g.fillStyle = og;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = "rgba(255,255,255,0.05)";
    for (let i = 0; i < 40; i++) {
      g.beginPath();
      const y = r() * h;
      g.moveTo(0, y);
      g.bezierCurveTo(w * 0.3, y + (r() - 0.5) * 40, w * 0.6, y + (r() - 0.5) * 40, w, y);
      g.stroke();
    }
    const blobs: Array<[number, number, number]> = [];
    const nC = 6 + Math.floor(r() * 3);
    const sc = w / 1024;
    for (let c = 0; c < nC; c++) {
      let x = r() * w;
      let y = h * (0.2 + r() * 0.6);
      lands.push([x / w, y / h]);
      const nb = 10 + Math.floor(r() * 14);
      for (let b = 0; b < nb; b++) {
        x += (r() - 0.5) * 60 * sc;
        y = Math.min(h * 0.86, Math.max(h * 0.14, y + (r() - 0.5) * 40 * sc));
        blobs.push([x, y, (12 + r() * 34) * sc]);
      }
    }
    const paint = (color: string, grow: number) => {
      g.fillStyle = color;
      for (const [x, y, rad] of blobs) {
        const stretch = 1 / Math.max(0.4, Math.sin((Math.PI * y) / h));
        for (const dx of [-w, 0, w]) {
          g.beginPath();
          g.ellipse(x + dx, y, (rad + grow) * stretch, rad + grow, 0, 0, TAU);
          g.fill();
        }
      }
    };
    paint(css(mixc(P.base, WHITE, 0.3)), 9 * sc);
    const landC = mixc(P.accent, new THREE.Color(0xcdb88c), 0.5);
    paint(css(landC), 0);
    g.fillStyle = css(shade(landC, 0.78));
    for (let i = 0; i < 260; i++) {
      const b = blobs[Math.floor(r() * blobs.length)];
      g.beginPath();
      g.arc(b[0] + (r() - 0.5) * b[2], b[1] + (r() - 0.5) * b[2], (2 + r() * 5) * sc, 0, TAU);
      g.fill();
    }
    g.fillStyle = "rgba(240,246,250,0.85)";
    for (let x = 0; x < w; x += 6 * sc) {
      g.fillRect(x, 0, 6 * sc + 1, (14 + r() * 14) * sc);
      g.fillRect(x, h - (14 + r() * 14) * sc, 6 * sc + 1, 30 * sc);
    }
  });
  const sphereMat = lacquer(0xffffff, 0.45);
  sphereMat.map = mapTex;
  spin.add(mesh(new THREE.SphereGeometry(R, segs(o, 48), segs(o, 32)), sphereMat));
  const gridTex = canvasTexture(W, W / 2, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = "rgba(255,255,255,0.85)";
    for (let i = 0; i < 12; i++) {
      g.lineWidth = Math.max(1, w / 600);
      g.beginPath();
      g.moveTo((i / 12) * w, 0);
      g.lineTo((i / 12) * w, h);
      g.stroke();
    }
    for (let j = 1; j < 6; j++) {
      g.lineWidth = j === 3 ? Math.max(2, w / 300) : Math.max(1, w / 600);
      g.beginPath();
      g.moveTo(0, (j / 6) * h);
      g.lineTo(w, (j / 6) * h);
      g.stroke();
    }
  });
  const gridMat = beam(P.glow, 0.45);
  gridMat.map = gridTex;
  gridMat.side = THREE.FrontSide;
  spin.add(fx(new THREE.SphereGeometry(R * 1.012, segs(o, 40), segs(o, 24)), gridMat));
  const haloMat = beam(P.glow, 0.1);
  haloMat.side = THREE.BackSide;
  const halo = fx(new THREE.SphereGeometry(R * 1.08, segs(o, 28), segs(o, 18)), haloMat);
  halo.position.y = CY;
  root.add(halo);

  // Cities on the land masses, and arcs between them.
  const onSphere = (u: number, v: number, rad: number, out: THREE.Vector3) => {
    const phi = u * TAU;
    const th = v * Math.PI;
    return out.set(-Math.cos(phi) * Math.sin(th) * rad, Math.cos(th) * rad, Math.sin(phi) * Math.sin(th) * rad);
  };
  const cityMat = glow(P.glow, 2.2);
  const cities = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.009, 0), cityMat, Math.max(1, lands.length));
  lands.forEach(([u, v], i) => {
    onSphere(u, v, R * 1.004, tp);
    cities.setMatrixAt(i, m4.makeTranslation(tp.x, tp.y, tp.z));
  });
  cities.castShadow = false;
  spin.add(cities);
  const arcs: Arc[] = [];
  const nArc = Math.min(6, lands.length);
  const RADIAL = 4;
  const SEG = 32;
  for (let i = 0; i < nArc && lands.length > 1; i++) {
    const a = lands[i];
    const b = lands[(i + 1 + Math.floor(r() * (lands.length - 1))) % lands.length];
    const A = onSphere(a[0], a[1], R * 1.01, new THREE.Vector3());
    const B = onSphere(b[0], b[1], R * 1.01, new THREE.Vector3());
    const C = A.clone().add(B).multiplyScalar(0.5);
    const lift = R * (1.3 + A.distanceTo(B) * 0.9);
    if (C.lengthSq() < 1e-6) C.set(0, 1, 0);
    C.normalize().multiplyScalar(lift);
    const curve = new THREE.QuadraticBezierCurve3(A, C, B);
    const geo = new THREE.TubeGeometry(curve, SEG, 0.0035, RADIAL, false);
    geo.setDrawRange(0, 0);
    const mat = beam(P.glow, 0);
    spin.add(fx(geo, mat));
    const pts = new Float32Array((SEG + 1) * 3);
    curve.getPoints(SEG).forEach((p, k) => {
      pts[k * 3] = p.x;
      pts[k * 3 + 1] = p.y;
      pts[k * 3 + 2] = p.z;
    });
    const head = fx(new THREE.IcosahedronGeometry(0.011, 1), mat);
    head.visible = false;
    spin.add(head);
    arcs.push({ mat, geo, pts, head, phase: i * 0.37 + r() * 0.2 });
  }

  const kick = new Kick();
  let fe = 0;
  return kitObject(root, {
    footprint: 0.27,
    height: CY + R + 0.07,
    anchors: {
      front: new THREE.Vector3(0, 0, 0.48),
      top: new THREE.Vector3(0, CY + R + 0.07, 0),
      handle: new THREE.Vector3(0, 0.15, 0.05),
      focus: new THREE.Vector3(0, CY, R),
    },
    update(ctx) {
      const k = kick.step(ctx.dt, 1.2);
      fe = damp(fe, ctx.focus, 3, ctx.dt);
      const gl = glowLevel(ctx, o.behavior);
      spin.rotation.y += ctx.dt * (spinRate(o.behavior, 0.22) * calm(ctx) + k * 3);
      gridMat.opacity = 0.22 + 0.25 * gl;
      haloMat.opacity = 0.06 + 0.08 * gl;
      cityMat.emissiveIntensity = 1.4 * gl;
      const show = fe > 0.02;
      for (let i = 0; i < arcs.length; i++) {
        const A = arcs[i];
        if (!show) {
          A.geo.setDrawRange(0, 0);
          A.head.visible = false;
          continue;
        }
        const cyc = (ctx.t * 0.42 * (ctx.reduced ? 0.5 : 1) + A.phase) % 1;
        const headSeg = Math.floor(smooth(0, 0.5, cyc) * SEG);
        const tailSeg = Math.floor(smooth(0.55, 1, cyc) * SEG);
        A.geo.setDrawRange(tailSeg * RADIAL * 6, Math.max(0, headSeg - tailSeg) * RADIAL * 6);
        A.mat.opacity = 0.85 * fe;
        const hk = Math.min(SEG, headSeg) * 3;
        A.head.position.set(A.pts[hk], A.pts[hk + 1], A.pts[hk + 2]);
        A.head.visible = headSeg > tailSeg;
      }
    },
    poke(_action: ActionKind, strength: number) {
      kick.hit(strength);
    },
  });
}

// ---------------------------------------------------------------------------
// magnifier — a giant reading glass standing in a weighted base; the lens
// shimmers, and on focus it gathers a burning point of light on the ground.
// ---------------------------------------------------------------------------

function buildMagnifier(o: BuildOptions): KitObject {
  const P = o.palette;
  const root = new THREE.Group();
  const Rl = 0.27;
  const LEAN = 0.18;
  const brassC = mixc(P.accent, BRASS, 0.55);
  const brass = metal(brassC, 0.24);
  const brassDark = metal(shade(brassC, 0.6), 0.35);
  const woodMat = lacquer(mixc(WOOD, P.base, 0.35), 0.32);

  const tool = new THREE.Group();
  // Lens (biconvex) and rims.
  const lensPts: Array<[number, number]> = [];
  for (let k = 0; k <= 14; k++) {
    const ph = -Math.PI / 2 + (k / 14) * Math.PI;
    lensPts.push([Rl * Math.cos(ph), 0.028 * Math.sin(ph)]);
  }
  const lensGeo = lathe(lensPts, segs(o, 64));
  lensGeo.rotateX(Math.PI / 2);
  const lensMat = glass(mixc(WHITE, P.glow, 0.25), 0.2);
  lensMat.emissive.copy(P.glow);
  lensMat.emissiveIntensity = 0.04;
  tool.add(fx(lensGeo, lensMat));
  tool.add(mesh(new THREE.TorusGeometry(Rl + 0.01, 0.026, segs(o, 16), segs(o, 72)), brass));
  for (const z of [-0.018, 0.018]) {
    const bevel = mesh(new THREE.TorusGeometry(Rl - 0.004, 0.007, 6, segs(o, 72)), brassDark);
    bevel.position.z = z;
    tool.add(bevel);
  }
  const rimGlowMat = beam(P.glow, 0.5);
  tool.add(fx(new THREE.TorusGeometry(Rl - 0.012, 0.0035, 4, segs(o, 72)), rimGlowMat));
  // Shimmer: a soft streak that slowly turns across the glass.
  const streakTex = canvasTexture(256, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.save();
    g.translate(w / 2, h / 2);
    g.rotate(0.7);
    for (const [off, wd, a] of [
      [-40, 50, 0.7],
      [30, 16, 0.45],
    ]) {
      const gr = g.createLinearGradient(off - wd, 0, off + wd, 0);
      gr.addColorStop(0, "rgba(255,255,255,0)");
      gr.addColorStop(0.5, `rgba(255,255,255,${a})`);
      gr.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = gr;
      g.fillRect(off - wd, -h, wd * 2, h * 2);
    }
    g.restore();
    g.globalCompositeOperation = "destination-in";
    const mask = g.createRadialGradient(w / 2, h / 2, w * 0.3, w / 2, h / 2, w / 2);
    mask.addColorStop(0, "rgba(0,0,0,1)");
    mask.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = mask;
    g.fillRect(0, 0, w, h);
  });
  const shimmerMat = beam(mixc(WHITE, P.glow, 0.3), 0.25);
  shimmerMat.map = streakTex;
  const shimmerFront = fx(new THREE.CircleGeometry(Rl * 0.97, segs(o, 48)), shimmerMat);
  shimmerFront.position.z = 0.031;
  tool.add(shimmerFront);
  const shimmerBack = fx(new THREE.CircleGeometry(Rl * 0.97, segs(o, 48)), shimmerMat);
  shimmerBack.position.z = -0.031;
  shimmerBack.rotation.y = Math.PI;
  tool.add(shimmerBack);
  const screwGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.06, 12);
  screwGeo.rotateX(Math.PI / 2);
  for (const a of [Math.PI * 0.25, Math.PI * 0.75]) {
    const sc = mesh(screwGeo, brassDark);
    sc.position.set(Math.cos(a) * (Rl + 0.01), Math.sin(a) * (Rl + 0.01), 0);
    tool.add(sc);
  }
  // Ferrule and handle, along -y.
  const y0 = -Rl - 0.03;
  tool.add(
    mesh(
      lathe(
        [
          [0.034, y0 - 0.07],
          [0.037, y0 - 0.062],
          [0.032, y0 - 0.052],
          [0.037, y0 - 0.042],
          [0.031, y0 - 0.022],
          [0.022, y0 - 0.004],
          [0.016, y0 + 0.01],
        ],
        segs(o, 32),
      ),
      brass,
    ),
  );
  const y1 = y0 - 0.07;
  tool.add(
    mesh(
      lathe(
        [
          [0, y1 - 0.38],
          [0.024, y1 - 0.376],
          [0.033, y1 - 0.35],
          [0.04, y1 - 0.25],
          [0.038, y1 - 0.12],
          [0.032, y1 - 0.04],
          [0.031, y1],
        ],
        segs(o, 32),
        24,
      ),
      woodMat,
    ),
  );
  const band = mesh(new THREE.TorusGeometry(0.035, 0.005, 8, segs(o, 32)), brass);
  band.rotation.x = Math.PI / 2;
  band.position.y = y1 - 0.33;
  tool.add(band);
  const yEnd = y1 - 0.38;
  tool.rotation.x = -LEAN;
  tool.position.set(0, 0.04 - yEnd * Math.cos(LEAN), yEnd * Math.sin(LEAN));
  root.add(tool);

  // Weighted base with a socket collar.
  root.add(
    mesh(
      lathe(
        [
          [0.2, 0],
          [0.205, 0.012],
          [0.196, 0.03],
          [0.15, 0.045],
          [0.07, 0.056],
          [0.05, 0.075],
          [0.042, 0.1],
        ],
        segs(o, 48),
        18,
      ),
      lacquer(mixc(P.dark, P.base, 0.25), 0.25),
    ),
  );
  const collar = mesh(new THREE.TorusGeometry(0.044, 0.01, 10, segs(o, 32)), brass);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.1;
  root.add(collar);
  const ring = mesh(new THREE.TorusGeometry(0.2, 0.005, 6, segs(o, 48)), brass);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.022;
  root.add(ring);
  if (o.label) {
    const pl = plaque(o.label, 0.16, 0.032, P);
    pl.position.set(0, 0.034, 0.175);
    pl.rotation.x = -0.75;
    root.add(pl);
  }

  // The gathered light: a cone from the lens to a hot spot on the ground.
  const lensC = localPoint(root, tool, 0, 0, 0);
  const handleP = localPoint(root, tool, 0, y1 - 0.2, 0);
  const spotP = new THREE.Vector3(0, 0.003, 0.44);
  const dir = lensC.clone().sub(spotP);
  const dist = dir.length();
  const coneMat = beam(P.glow, 0);
  coneMat.map = fadeTexture(false);
  const cone = fx(new THREE.CylinderGeometry(Rl * 0.85, 0.012, dist, segs(o, 32), 1, true), coneMat);
  cone.quaternion.setFromUnitVectors(UP, dir.normalize());
  cone.position.copy(lensC).add(spotP).multiplyScalar(0.5);
  cone.visible = false;
  root.add(cone);
  const spotMat = beam(mixc(P.glow, WHITE, 0.4), 0);
  spotMat.map = softDisc(128, 0.12);
  const spot = fx(new THREE.CircleGeometry(0.09, 32), spotMat);
  spot.rotation.x = -Math.PI / 2;
  spot.position.copy(spotP);
  spot.visible = false;
  root.add(spot);

  const wob = new Kick();
  let fe = 0;
  const topY = lensC.y + Rl + 0.04;
  return kitObject(root, {
    footprint: 0.22,
    height: topY,
    anchors: {
      front: new THREE.Vector3(0, 0, 0.5),
      top: new THREE.Vector3(0, topY, lensC.z),
      handle: handleP,
      focus: lensC.clone(),
    },
    update(ctx) {
      const k = wob.step(ctx.dt, 2.2);
      fe = damp(fe, ctx.focus, 3, ctx.dt);
      const gl = glowLevel(ctx, o.behavior);
      const mo = calm(ctx);
      tool.rotation.z = Math.sin(ctx.t * 9) * k * 0.05 + (o.behavior === "sway" ? Math.sin(ctx.t * 0.8) * 0.02 * mo : 0);
      tool.rotation.x = -LEAN - k * 0.03 * Math.sin(ctx.t * 7);
      shimmerFront.rotation.z = ctx.t * 0.25 * mo;
      shimmerBack.rotation.z = -ctx.t * 0.2 * mo;
      shimmerMat.opacity = 0.12 + 0.08 * Math.sin(ctx.t * 1.7 * mo) + 0.25 * fe + k * 0.2;
      rimGlowMat.opacity = 0.25 * gl + k * 0.4;
      lensMat.emissiveIntensity = 0.03 + 0.12 * fe;
      coneMat.opacity = 0.16 * fe * gl;
      spotMat.opacity = Math.min(1, fe * (0.75 + 0.25 * Math.sin(ctx.t * 13)) * gl);
      cone.visible = fe > 0.01;
      spot.visible = cone.visible;
    },
    poke(_action: ActionKind, strength: number) {
      wob.hit(strength);
    },
  });
}

// ---------------------------------------------------------------------------
// scroll — a huge parchment arching between two wooden rollers, gently waving,
// its runes lighting up with focus.
// ---------------------------------------------------------------------------

function buildScroll(o: BuildOptions): KitObject {
  const P = o.palette;
  const q = isHigh(o);
  const root = new THREE.Group();
  const W = 0.82;
  const RR = 0.05;
  const nX = q ? 10 : 6;
  const nL = q ? 72 : 40;
  const path = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(0, 0.055, 0.385),
      new THREE.Vector3(0, 0.36, 0.36),
      new THREE.Vector3(0, 0.7, 0.24),
      new THREE.Vector3(0, 0.87, 0.02),
      new THREE.Vector3(0, 0.77, -0.2),
      new THREE.Vector3(0, 0.42, -0.34),
      new THREE.Vector3(0, 0.055, -0.385),
    ],
    false,
    "centripetal",
  );
  const by = new Float32Array(nL + 1);
  const bz = new Float32Array(nL + 1);
  const ny = new Float32Array(nL + 1);
  const nz = new Float32Array(nL + 1);
  const pt = new THREE.Vector3();
  const tg = new THREE.Vector3();
  for (let j = 0; j <= nL; j++) {
    path.getPointAt(j / nL, pt);
    path.getTangentAt(j / nL, tg);
    by[j] = pt.y;
    bz[j] = pt.z;
    const l = Math.hypot(tg.y, tg.z) || 1;
    ny[j] = -tg.z / l;
    nz[j] = tg.y / l;
  }

  const paper = css(mixc(PAPER, P.base, 0.12));
  const tw = q ? 512 : 256;
  const th = Math.round(tw * 2.5);
  const tex = inkTexture(o.seed + 0.37, tw, th, { paper, ink: css(mixc(P.dark, P.base, 0.3)), accent: css(P.accent), rows: 40, glyphs: true, figure: true, border: css(mixc(P.accent, BRASS, 0.4)), aged: true, margin: 0.12 });
  const glowTex = inkTexture(o.seed + 0.37, tw, th, { paper: null, ink: "#fff", rows: 40, glyphs: true, figure: true, margin: 0.12 });
  const sheetMat = std(0xffffff, { map: tex, rough: 0.82, side: THREE.DoubleSide });
  sheetMat.emissive.copy(P.glow);
  sheetMat.emissiveMap = glowTex;
  sheetMat.emissiveIntensity = 0.05;
  const sheetGeo = new THREE.PlaneGeometry(W, 1, nX, nL);
  const posAttr = sheetGeo.getAttribute("position") as THREE.BufferAttribute;
  const nrmAttr = sheetGeo.getAttribute("normal") as THREE.BufferAttribute;
  posAttr.setUsage(THREE.DynamicDrawUsage);
  nrmAttr.setUsage(THREE.DynamicDrawUsage);
  const pos = posAttr.array as Float32Array;
  const nrm = nrmAttr.array as Float32Array;
  const sheet = mesh(sheetGeo, sheetMat);
  sheet.frustumCulled = false;
  root.add(sheet);

  const shape = (t: number, amp: number) => {
    for (let j = 0; j <= nL; j++) {
      const s = j / nL;
      const env = Math.sin(Math.PI * s);
      const wave = Math.sin(TAU * 1.4 * s - 1.2 * t);
      for (let i = 0; i <= nX; i++) {
        const x = (i / nX - 0.5) * W;
        const e = (2 * Math.abs(x)) / W;
        const d = amp * env * (wave + 0.4 * Math.sin(5 * x + 1.7 * t + 4 * s)) + 0.014 * e * e * e * e * (0.4 + env);
        const k = (j * (nX + 1) + i) * 3;
        pos[k] = x;
        pos[k + 1] = by[j] + ny[j] * d;
        pos[k + 2] = bz[j] + nz[j] * d;
      }
    }
    gridNormals(pos, nrm, nX, nL);
    posAttr.needsUpdate = true;
    nrmAttr.needsUpdate = true;
  };
  shape(0, 0.018);
  sheetGeo.computeBoundingSphere();

  // Rollers: paper roll, wooden rod, turned finials, brass rings, chocks.
  const capTex = canvasTexture(128, 128, (g, w, h) => {
    g.fillStyle = paper;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = "rgba(90,60,30,0.5)";
    g.lineWidth = 1.5;
    g.beginPath();
    for (let a = 0; a < TAU * 6; a += 0.1) {
      const rad = 8 + (a / (TAU * 6)) * 54;
      const x = w / 2 + Math.cos(a) * rad;
      const y = h / 2 + Math.sin(a) * rad;
      if (a === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.stroke();
  });
  const rollSide = std(mixc(PAPER, P.base, 0.12), { rough: 0.85 });
  const rollCap = std(0xffffff, { map: capTex, rough: 0.85 });
  const woodMat = lacquer(mixc(WOOD, P.base, 0.3), 0.35);
  const brass = metal(mixc(P.accent, BRASS, 0.55), 0.28);
  const rollGeo = new THREE.CylinderGeometry(RR, RR, W + 0.01, segs(o, 40));
  rollGeo.rotateZ(Math.PI / 2);
  const rodGeo = new THREE.CylinderGeometry(0.016, 0.016, W + 0.16, 16);
  rodGeo.rotateZ(Math.PI / 2);
  const knobGeo = lathe(
    [
      [0.016, 0],
      [0.026, 0.012],
      [0.02, 0.024],
      [0.032, 0.045],
      [0.02, 0.065],
      [0, 0.075],
    ],
    segs(o, 24),
    24,
  );
  const ringGeo = new THREE.TorusGeometry(RR + 0.002, 0.006, 8, segs(o, 32));
  ringGeo.rotateY(Math.PI / 2);
  const chockGeo = rounded(0.05, 0.03, 0.12, 0.008, 1);
  const rollers: THREE.Group[] = [];
  for (const zs of [1, -1]) {
    const g = new THREE.Group();
    g.position.set(0, RR + 0.005, zs * (0.385 + RR));
    g.add(mesh(rollGeo, [rollSide, rollCap, rollCap]));
    g.add(mesh(rodGeo, woodMat));
    for (const xs of [-1, 1]) {
      const knob = mesh(knobGeo, woodMat);
      knob.rotation.z = -xs * (Math.PI / 2);
      knob.position.x = xs * (W / 2 + 0.08);
      g.add(knob);
      const rg = mesh(ringGeo, brass);
      rg.position.x = xs * (W / 2 + 0.012);
      g.add(rg);
      const chock = mesh(chockGeo, woodMat);
      chock.position.set(xs * (W / 2 + 0.05), -RR + 0.01, 0);
      g.add(chock);
    }
    rollers.push(g);
    root.add(g);
  }
  if (o.label) {
    const pl = plaque(o.label, 0.26, 0.05, P);
    pl.position.set(0, 0.09, 0.385 + RR * 2 + 0.03);
    pl.rotation.x = -0.5;
    root.add(pl);
  }

  // Runes lift off the parchment with focus.
  const motes = new Motes(
    q ? 40 : 20,
    P.glow,
    (at, vel) => {
      const j = 4 + Math.floor(Math.random() * (nL - 8));
      const i = Math.floor(Math.random() * (nX + 1));
      const k = (j * (nX + 1) + i) * 3;
      at.set(pos[k] + nrm[k] * 0.01, pos[k + 1] + Math.abs(nrm[k + 1]) * 0.01, pos[k + 2] + nrm[k + 2] * 0.01);
      vel.set(nrm[k] * 0.02, 0.05 + Math.random() * 0.05, nrm[k + 2] * 0.03);
    },
    0.008,
    2.2,
  );
  root.add(motes.mesh);

  const kick = new Kick();
  let fe = 0;
  let tt = 0;
  return kitObject(root, {
    footprint: 0.5,
    height: 0.9,
    anchors: {
      front: new THREE.Vector3(0, 0, 0.62),
      top: new THREE.Vector3(0, 0.89, 0.02),
      handle: new THREE.Vector3(W / 2 + 0.1, RR + 0.005, 0.385 + RR),
      focus: new THREE.Vector3(0, 0.55, 0.32),
    },
    update(ctx) {
      const k = kick.step(ctx.dt, 1.6);
      fe = damp(fe, ctx.focus, 3, ctx.dt);
      const gl = glowLevel(ctx, o.behavior);
      const mo = calm(ctx);
      tt += ctx.dt * mo * (o.behavior === "stream" || o.behavior === "sway" ? 1.6 : 1) * (1 + k);
      shape(tt, (ctx.reduced ? 0.006 : 0.018) + k * 0.035 + ctx.audio * 0.01);
      sheetMat.emissiveIntensity = 0.04 + fe * 0.9 * gl + k * 0.4;
      motes.update(ctx.dt, fe * 0.9 + k * 0.5, gl);
      rollers[0].rotation.x = Math.sin(tt * 0.6) * 0.03 * mo;
      rollers[1].rotation.x = -Math.sin(tt * 0.6 + 1) * 0.03 * mo;
    },
    poke(_action: ActionKind, strength: number) {
      kick.hit(strength);
    },
  });
}

// ---------------------------------------------------------------------------
// tree — a sculpted, twisting trunk with flared roots, soft clustered canopy,
// glowing fruit and luminous leaves drifting down.
// ---------------------------------------------------------------------------

function buildTree(o: BuildOptions): KitObject {
  const P = o.palette;
  const r = rng(o.seed);
  const q = isHigh(o);
  const root = new THREE.Group();
  const barkC = mixc(mixc(WOOD, P.dark, 0.35), P.base, 0.12);
  const barkTex = canvasTexture(256, 512, (g, w, h) => {
    g.fillStyle = css(barkC);
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 70; i++) {
      const x0 = r() * w;
      g.strokeStyle = r() < 0.4 ? css(shade(barkC, 1.35)) : css(shade(barkC, 0.6));
      g.lineWidth = 1 + r() * 4;
      g.beginPath();
      g.moveTo(x0, 0);
      for (let y = 0; y <= h; y += 32) g.lineTo(x0 + Math.sin(y * 0.02 + i) * 10, y);
      g.stroke();
    }
  });
  barkTex.wrapS = THREE.RepeatWrapping;
  barkTex.wrapT = THREE.RepeatWrapping;
  barkTex.repeat.set(3, 1);
  const bark = std(0xffffff, { map: barkTex, rough: 0.85 });

  // Trunk.
  const tw = 0.03 + r() * 0.03;
  const trunkCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.02, 0),
    new THREE.Vector3(tw, 0.15, 0.01),
    new THREE.Vector3(-tw * 0.7, 0.32, -0.02),
    new THREE.Vector3(tw * 1.1, 0.48, 0.02),
    new THREE.Vector3(0, 0.62, 0),
  ]);
  root.add(mesh(taperTube(trunkCurve, q ? 48 : 24, q ? 20 : 10, 0.075, (u) => (1 - 0.55 * u) * (1 + 0.9 * Math.pow(1 - u, 6))), bark));

  // Roots.
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU + r() * 0.5;
    const c = new THREE.CatmullRomCurve3([
      new THREE.Vector3(Math.cos(a) * 0.03, 0.07, Math.sin(a) * 0.03),
      new THREE.Vector3(Math.cos(a) * 0.12, 0.025, Math.sin(a) * 0.12),
      new THREE.Vector3(Math.cos(a + 0.2) * 0.23, -0.01, Math.sin(a + 0.2) * 0.23),
    ]);
    root.add(mesh(taperTube(c, 12, 8, 0.03, (u) => 1 - u * 0.85), bark));
  }

  // Moss mound and stones.
  const moundGeo = new THREE.SphereGeometry(0.6, segs(o, 48), 8, 0, TAU, 0, 0.5);
  moundGeo.translate(0, -0.6 * Math.cos(0.5), 0);
  moundGeo.scale(1, 0.6, 1);
  root.add(mesh(moundGeo, std(mixc(P.base, P.dark, 0.62), { rough: 0.95 })));
  const stoneMat = std(mixc(P.dark, P.base, 0.25), { rough: 0.8, flat: true });
  for (let i = 0; i < 3; i++) {
    const a = r() * TAU;
    const st = mesh(rockGeo(0.035 + r() * 0.03, 0, o.seed + i * 0.13, 0.6), stoneMat);
    st.position.set(Math.cos(a) * 0.25, 0.012, Math.sin(a) * 0.25);
    root.add(st);
  }

  // Crown (sways as one): branches, canopy clusters, fruit.
  const PIV = 0.45;
  const crown = new THREE.Group();
  crown.position.y = PIV;
  root.add(crown);
  const leafDark = mixc(P.base, P.dark, 0.55);
  const leafLight = mixc(P.base, WHITE, 0.2);
  const leafAccent = mixc(P.base, P.accent, 0.4);
  const leafMat = std(0xffffff, { rough: 0.72 });
  leafMat.vertexColors = true;
  const clusters: THREE.Group[] = [];
  const centers: THREE.Vector3[] = [];
  const tmp = new THREE.Vector3();
  const col = new THREE.Color();
  const addCluster = (c: THREE.Vector3, size: number, seed: number) => {
    const cr = rng(seed);
    const grp = new THREE.Group();
    grp.position.set(c.x, c.y - PIV, c.z);
    const parts: THREE.BufferGeometry[] = [];
    const n = 3 + Math.floor(cr() * 3);
    for (let b = 0; b < n; b++) {
      const rad = size * (0.55 + cr() * 0.45);
      const ico = new THREE.IcosahedronGeometry(rad, q ? 2 : 1);
      ico.deleteAttribute("normal");
      ico.deleteAttribute("uv");
      // Weld the icosahedron so the canopy shades soft, not faceted.
      const g = mergeVertices(ico);
      ico.dispose();
      const ox = (cr() - 0.5) * size * 1.2;
      const oy = (cr() - 0.3) * size * 0.7;
      const oz = (cr() - 0.5) * size * 1.2;
      const pa = g.getAttribute("position") as THREE.BufferAttribute;
      const cols = new Float32Array(pa.count * 3);
      const tint = cr() < 0.25 ? leafAccent : P.base;
      const ph = cr() * 6;
      for (let i = 0; i < pa.count; i++) {
        const x = pa.getX(i);
        const y = pa.getY(i);
        const z = pa.getZ(i);
        const k = 1 + 0.1 * Math.sin((x * 2.6) / rad + ph) * Math.sin((z * 2.2) / rad + ph) + 0.06 * Math.sin((y * 3.1) / rad + ph * 0.5);
        pa.setXYZ(i, x * k + ox, y * k * 0.85 + oy, z * k + oz);
        const h = (y / rad + 1) / 2;
        col.copy(leafDark).lerp(tint, smooth(0, 0.6, h)).lerp(leafLight, smooth(0.6, 1, h) * 0.8);
        cols[i * 3] = col.r;
        cols[i * 3 + 1] = col.g;
        cols[i * 3 + 2] = col.b;
      }
      g.setAttribute("color", new THREE.BufferAttribute(cols, 3));
      g.computeVertexNormals();
      parts.push(g);
    }
    grp.add(mesh(merge(parts), leafMat));
    crown.add(grp);
    clusters.push(grp);
    centers.push(c.clone());
  };
  const nB = 6;
  for (let i = 0; i < nB; i++) {
    const u = 0.5 + (i / nB) * 0.45 + r() * 0.05;
    const s = trunkCurve.getPointAt(Math.min(1, u), new THREE.Vector3());
    const a = (i / nB) * TAU + r() * 0.6;
    const len = 0.2 + r() * 0.1;
    const end = new THREE.Vector3(s.x + Math.cos(a) * len, s.y + 0.16 + r() * 0.12, s.z + Math.sin(a) * len);
    const mid = new THREE.Vector3((s.x + end.x) / 2, (s.y + end.y) / 2 - 0.03, (s.z + end.z) / 2);
    const br = mesh(taperTube(new THREE.CatmullRomCurve3([s, mid, end]), 14, 8, 0.03 * (1 - u * 0.45), (v) => 1 - v * 0.7), bark);
    br.position.y = -PIV;
    crown.add(br);
    addCluster(end.clone().add(tmp.set(0, 0.05, 0)), 0.13 + r() * 0.05, o.seed + i * 0.071);
  }
  addCluster(new THREE.Vector3(0, 0.78, 0), 0.19, o.seed + 0.9);

  // Fruit / lanterns hang under the canopy.
  const nF = q ? 26 : 14;
  const fruitMat = glow(P.glow, 1);
  const fruit = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.016, 1), fruitMat, nF);
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < nF; i++) {
    const c = centers[i % centers.length];
    const a = r() * TAU;
    const rad = 0.08 + r() * 0.08;
    m4.makeTranslation(c.x + Math.cos(a) * rad, c.y - PIV - 0.05 - r() * 0.06, c.z + Math.sin(a) * rad);
    fruit.setMatrixAt(i, m4);
  }
  fruit.castShadow = false;
  crown.add(fruit);

  // Luminous leaves drifting down.
  const leafShape = new THREE.Shape();
  leafShape.moveTo(0, -0.5);
  leafShape.quadraticCurveTo(0.35, 0, 0, 0.5);
  leafShape.quadraticCurveTo(-0.35, 0, 0, -0.5);
  const nLeaf = q ? 14 : 7;
  const fall = new THREE.InstancedMesh(new THREE.ShapeGeometry(leafShape, 4), beam(0xffffff, 1), nLeaf);
  fall.frustumCulled = false;
  fall.castShadow = false;
  fall.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const lp = new Float32Array(nLeaf * 3);
  const lph = new Float32Array(nLeaf);
  const seedLeaf = (i: number, anyHeight: boolean) => {
    const c = centers[Math.floor(Math.random() * centers.length)];
    lp[i * 3] = c.x + (Math.random() - 0.5) * 0.25;
    lp[i * 3 + 1] = anyHeight ? 0.05 + Math.random() * (c.y - 0.1) : c.y - 0.05;
    lp[i * 3 + 2] = c.z + (Math.random() - 0.5) * 0.25;
    lph[i] = Math.random() * TAU;
  };
  const lc = new THREE.Color(0, 0, 0);
  for (let i = 0; i < nLeaf; i++) {
    seedLeaf(i, true);
    fall.setColorAt(i, lc);
  }
  root.add(fall);

  const shake = new Kick();
  let fe = 0;
  const pv = new THREE.Vector3();
  const sv = new THREE.Vector3();
  const qq = new THREE.Quaternion();
  const ee = new THREE.Euler();
  return kitObject(root, {
    footprint: 0.3,
    height: 1.0,
    anchors: {
      front: new THREE.Vector3(0, 0, 0.45),
      top: new THREE.Vector3(0, 0.98, 0),
      handle: new THREE.Vector3(0, 0.3, 0.06),
      focus: new THREE.Vector3(0, 0.72, 0.15),
    },
    update(ctx) {
      const dt = ctx.dt;
      const mo = calm(ctx);
      const k = shake.step(dt, 1.8);
      fe = damp(fe, ctx.focus, 3, dt);
      const sway = (o.behavior === "sway" ? 2 : 1) * mo;
      crown.rotation.z = Math.sin(ctx.t * 0.7) * 0.022 * sway + Math.sin(ctx.t * 11) * k * 0.05;
      crown.rotation.x = Math.sin(ctx.t * 0.53 + 1) * 0.016 * sway + Math.cos(ctx.t * 9) * k * 0.03;
      for (let i = 0; i < clusters.length; i++) {
        clusters[i].rotation.y = Math.sin(ctx.t * 0.9 + i * 1.3) * 0.05 * sway;
        clusters[i].rotation.z = Math.sin(ctx.t * 1.1 + i) * 0.03 * sway;
      }
      const gl = glowLevel(ctx, o.behavior);
      fruitMat.emissiveIntensity = (o.behavior === "glow" ? 2.4 : 0.7) * gl + k * 1.5 + fe * 0.8;
      const speed = (0.045 + k * 0.08) * mo;
      for (let i = 0; i < nLeaf; i++) {
        const b = i * 3;
        lp[b + 1] -= speed * dt * (0.7 + 0.3 * Math.sin(lph[i]));
        lp[b] += Math.sin(ctx.t * 1.3 + lph[i]) * 0.03 * dt * mo;
        lp[b + 2] += Math.cos(ctx.t * 1.1 + lph[i]) * 0.03 * dt * mo;
        if (lp[b + 1] < 0.02) seedLeaf(i, false);
        ee.set(ctx.t * 1.4 * mo + lph[i], ctx.t * 0.9 * mo + lph[i] * 2, Math.sin(ctx.t + lph[i]) * 0.8);
        qq.setFromEuler(ee);
        m4.compose(pv.set(lp[b], lp[b + 1], lp[b + 2]), qq, sv.set(0.022, 0.03, 0.022));
        fall.setMatrixAt(i, m4);
        const fadeIn = clamp01((0.78 - lp[b + 1]) * 8) * clamp01(lp[b + 1] * 12);
        lc.copy(P.glow).multiplyScalar(fadeIn * (0.5 + 0.5 * gl));
        fall.setColorAt(i, lc);
      }
      fall.instanceMatrix.needsUpdate = true;
      if (fall.instanceColor) fall.instanceColor.needsUpdate = true;
    },
    poke(_action: ActionKind, strength: number) {
      shake.hit(strength);
    },
  });
}

// ---------------------------------------------------------------------------
// crystal — a cluster of hexagonal crystals with glowing cores jutting from a
// rock, glints at the tips, shards orbiting; the cores breathe.
// ---------------------------------------------------------------------------

/** A hexagonal prism with a pointed tip, base at y = 0, along +y. */
function crystalGeo(rc: number, L: number): THREE.BufferGeometry {
  const body = new THREE.CylinderGeometry(rc * 0.9, rc, L * 0.78, 6, 1, true);
  body.translate(0, L * 0.39, 0);
  const tip = new THREE.ConeGeometry(rc * 0.9, L * 0.22, 6, 1, true);
  tip.translate(0, L * 0.89, 0);
  return merge([body, tip]);
}

function buildCrystal(o: BuildOptions): KitObject {
  const P = o.palette;
  const r = rng(o.seed);
  const q = isHigh(o);
  const root = new THREE.Group();
  const rockMat = std(mixc(P.dark, P.base, 0.22), { rough: 0.9, flat: true });
  const rock = mesh(rockGeo(0.3, 1, o.seed, 0.4), rockMat);
  rock.position.y = 0.05;
  root.add(rock);
  for (let i = 0; i < 5; i++) {
    const a = r() * TAU;
    const pebble = mesh(rockGeo(0.035 + r() * 0.04, 0, o.seed + i * 0.17, 0.6), rockMat);
    pebble.position.set(Math.cos(a) * (0.3 + r() * 0.12), 0.015, Math.sin(a) * (0.3 + r() * 0.12));
    root.add(pebble);
  }

  const shellMat = new THREE.MeshPhysicalMaterial({
    color: mixc(P.base, WHITE, 0.35),
    roughness: 0.08,
    metalness: 0.05,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
    iridescence: 0.5,
    iridescenceIOR: 1.4,
    transparent: true,
    opacity: 0.55,
    flatShading: true,
    emissive: P.glow,
    emissiveIntensity: 0.06,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const coreMat = glow(P.glow, 1.4);
  coreMat.flatShading = true;
  const edgeMat = new THREE.LineBasicMaterial({ color: mixc(P.glow, WHITE, 0.4), transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });

  const tips: THREE.Vector3[] = [];
  const qa = new THREE.Quaternion();
  const qb = new THREE.Quaternion();
  const addCrystal = (parent: THREE.Object3D, base: THREE.Vector3, dir: THREE.Vector3, rc: number, L: number, withCore: boolean) => {
    const g = new THREE.Group();
    g.position.copy(base);
    qa.setFromUnitVectors(UP, dir.clone().normalize());
    qb.setFromAxisAngle(UP, r() * TAU);
    g.quaternion.copy(qa).multiply(qb);
    g.scale.set(0.85 + r() * 0.3, 1, 0.85 + r() * 0.3);
    const geo = crystalGeo(rc, L);
    g.add(mesh(geo, shellMat, { cast: true, receive: false }));
    if (withCore) {
      g.add(mesh(crystalGeo(rc * 0.42, L * 0.86), coreMat, { cast: false }));
      g.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 20), edgeMat));
    }
    parent.add(g);
    return base.clone().add(dir.clone().normalize().multiplyScalar(L));
  };
  const nMain = q ? 7 : 5;
  for (let i = 0; i < nMain; i++) {
    if (i === 0) {
      tips.push(addCrystal(root, new THREE.Vector3(0, 0.08, 0), new THREE.Vector3(0.05, 1, 0.03), 0.1, 0.95, true));
      continue;
    }
    const az = (i / (nMain - 1)) * TAU + r() * 0.5;
    const tilt = 0.32 + r() * 0.5;
    const dir = new THREE.Vector3(Math.sin(tilt) * Math.cos(az), Math.cos(tilt), Math.sin(tilt) * Math.sin(az));
    tips.push(addCrystal(root, new THREE.Vector3(Math.cos(az) * 0.06, 0.08, Math.sin(az) * 0.06), dir, 0.045 + r() * 0.05, (0.32 + r() * 0.38) * (1 - tilt * 0.35), true));
  }
  const nSmall = q ? 9 : 5;
  for (let i = 0; i < nSmall; i++) {
    const az = r() * TAU;
    const tilt = 0.6 + r() * 0.5;
    const dir = new THREE.Vector3(Math.sin(tilt) * Math.cos(az), Math.cos(tilt), Math.sin(tilt) * Math.sin(az));
    const rad = 0.17 + r() * 0.1;
    addCrystal(root, new THREE.Vector3(Math.cos(az) * rad, 0.03, Math.sin(az) * rad), dir, 0.018 + r() * 0.018, 0.08 + r() * 0.1, i % 2 === 0);
  }

  // Shards orbiting the cluster.
  const orbit = new THREE.Group();
  orbit.position.y = 0.5;
  root.add(orbit);
  const shards: THREE.Group[] = [];
  for (let i = 0; i < 3; i++) {
    const g = new THREE.Group();
    const a = (i / 3) * TAU;
    g.position.set(Math.cos(a) * 0.4, (r() - 0.5) * 0.2, Math.sin(a) * 0.4);
    const s = crystalGeo(0.018, 0.09);
    s.translate(0, -0.045, 0);
    const sh = mesh(s, shellMat, { cast: false });
    g.add(sh);
    const core = mesh(crystalGeo(0.008, 0.07).translate(0, -0.035, 0), coreMat, { cast: false });
    g.add(core);
    g.rotation.set(r() * 3, r() * 3, r() * 3);
    orbit.add(g);
    shards.push(g);
  }

  // Glints at the tips (two crossed stretched diamonds each).
  const nG = tips.length * 2;
  const glints = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0), beam(mixc(P.glow, WHITE, 0.5), 0.9), nG);
  glints.frustumCulled = false;
  glints.castShadow = false;
  glints.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  root.add(glints);

  const discMat = beam(P.glow, 0.25);
  discMat.map = softDisc();
  const disc = fx(new THREE.CircleGeometry(0.45, 48), discMat);
  disc.rotation.x = -Math.PI / 2;
  disc.position.y = 0.004;
  root.add(disc);
  const ringMat = beam(P.glow, 0);
  const ring = fx(new THREE.RingGeometry(0.27, 0.3, segs(o, 64)), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.006;
  root.add(ring);
  if (o.label) {
    const pl = plaque(o.label, 0.2, 0.04, P);
    pl.position.set(0, 0.06, 0.29);
    pl.rotation.x = -0.4;
    root.add(pl);
  }

  const kick = new Kick();
  let fe = 0;
  const m4 = new THREE.Matrix4();
  const pv = new THREE.Vector3();
  const sv = new THREE.Vector3();
  const qq = new THREE.Quaternion();
  const zAx = new THREE.Vector3(0, 0, 1);
  return kitObject(root, {
    footprint: 0.32,
    height: 1.05,
    anchors: {
      front: new THREE.Vector3(0, 0, 0.48),
      top: tips[0].clone(),
      handle: new THREE.Vector3(0, 0.3, 0.1),
      focus: new THREE.Vector3(0, 0.45, 0.1),
    },
    update(ctx) {
      const mo = calm(ctx);
      const k = kick.step(ctx.dt, 1.5);
      fe = damp(fe, ctx.focus, 3, ctx.dt);
      const gl = glowLevel(ctx, o.behavior);
      coreMat.emissiveIntensity = (1.1 + 0.5 * Math.sin(ctx.t * 1.6 * mo)) * gl + k * 2.5;
      shellMat.emissiveIntensity = 0.05 + 0.14 * fe + k * 0.2;
      edgeMat.opacity = 0.22 + 0.35 * fe;
      discMat.opacity = 0.16 * gl + k * 0.2;
      orbit.rotation.y += ctx.dt * spinRate(o.behavior, 0.25) * mo;
      for (let i = 0; i < shards.length; i++) {
        shards[i].rotation.x += ctx.dt * 0.4 * mo;
        shards[i].rotation.y += ctx.dt * 0.6 * mo;
        shards[i].position.y = Math.sin(ctx.t * 0.8 * mo + i * 2) * 0.06;
      }
      const kk = Math.min(1, k);
      ring.visible = kk > 0.01;
      ring.scale.setScalar(1 + (1 - kk) * 1.6);
      ringMat.opacity = kk * 0.7;
      for (let i = 0; i < tips.length; i++) {
        const tw = Math.sin(ctx.t * (ctx.reduced ? 0.8 : 2.3) + i * 1.7);
        const s = 0.014 * Math.pow(Math.max(0, tw), 4) * (1 + fe + kk);
        pv.copy(tips[i]);
        qq.identity();
        m4.compose(pv, qq, sv.set(s * 0.25, s * 2.4, s * 0.25));
        glints.setMatrixAt(i * 2, m4);
        qq.setFromAxisAngle(zAx, Math.PI / 2);
        m4.compose(pv, qq, sv.set(s * 0.25, s * 2.4, s * 0.25));
        glints.setMatrixAt(i * 2 + 1, m4);
      }
      glints.instanceMatrix.needsUpdate = true;
    },
    poke(_action: ActionKind, strength: number) {
      kick.hit(strength);
    },
  });
}

// ---------------------------------------------------------------------------
// monolith — a sleek dark slab whose engraved circuitry lights from the bottom
// up with focus/progress, a glyph ring orbiting it.
// ---------------------------------------------------------------------------

function buildMonolith(o: BuildOptions): KitObject {
  const P = o.palette;
  const q = isHigh(o);
  const root = new THREE.Group();
  const SW = 0.36;
  const SH = 1.0;
  const SD = 0.11;
  const BASE = 0.09;
  const stone = std(mixc(P.dark, P.base, 0.3), { rough: 0.55, metal: 0.1 });
  const p1 = mesh(rounded(0.52, 0.05, 0.28, 0.012, 2), stone);
  p1.position.y = 0.025;
  root.add(p1);
  const p2 = mesh(rounded(0.44, 0.04, 0.2, 0.01, 2), stone);
  p2.position.y = 0.07;
  root.add(p2);
  const seamMat = glow(P.glow, 1.2);
  root.add(fx(new THREE.BoxGeometry(0.446, 0.004, 0.206), seamMat).translateY(0.0505));
  const slabMat = lacquer(mixc(P.dark, P.base, 0.16), 0.16);
  const slab = mesh(rounded(SW, SH, SD, 0.025, 4), slabMat);
  slab.position.y = BASE + SH / 2;
  root.add(slab);
  // Bevel trim lines down the slab edges.
  const trimMat = metal(mixc(P.accent, WHITE, 0.15), 0.25);
  for (const s of [-1, 1]) {
    const t = mesh(new THREE.BoxGeometry(0.004, SH - 0.06, 0.004), trimMat, { cast: false });
    t.position.set(s * (SW / 2 - 0.004), BASE + SH / 2, SD / 2 - 0.004);
    root.add(t);
  }

  const seed2 = (o.seed * 0.7 + 0.13) % 1;
  const drawCircuit = (g: CanvasRenderingContext2D, w: number, h: number) => {
    const rr = rng(seed2);
    g.fillStyle = "#000";
    g.fillRect(0, 0, w, h);
    g.strokeStyle = "#fff";
    g.fillStyle = "#fff";
    g.lineWidth = Math.max(1.5, w * 0.011);
    g.lineCap = "round";
    g.lineJoin = "round";
    g.beginPath();
    g.moveTo(w / 2, h * 0.04);
    g.lineTo(w / 2, h * 0.96);
    g.stroke();
    for (let k = 0; k < 28; k++) {
      let x = w / 2;
      let y = h * (0.08 + rr() * 0.86);
      g.beginPath();
      g.moveTo(x, y);
      const dir = rr() < 0.5 ? -1 : 1;
      const steps = 2 + Math.floor(rr() * 3);
      for (let s = 0; s < steps; s++) {
        if (s % 2 === 0) x += dir * w * (0.08 + rr() * 0.16);
        else {
          const dy = (rr() - 0.5) * h * 0.08;
          x += dir * Math.abs(dy) * 0.6;
          y += dy;
        }
        x = Math.min(w * 0.9, Math.max(w * 0.1, x));
        g.lineTo(x, y);
      }
      g.stroke();
      g.beginPath();
      g.arc(x, y, w * 0.022, 0, TAU);
      g.fill();
    }
    g.lineWidth = Math.max(1.5, w * 0.009);
    for (const rad of [0.24, 0.14]) {
      g.beginPath();
      g.arc(w / 2, h * 0.14, w * rad, 0, TAU);
      g.stroke();
    }
    for (let y = h * 0.05; y < h * 0.95; y += h * 0.025) {
      g.fillRect(w * 0.035, y, w * 0.04, Math.max(1, h * 0.003));
      g.fillRect(w * 0.925, y, w * 0.04, Math.max(1, h * 0.003));
    }
  };
  const tw = q ? 256 : 128;
  const th = Math.round(tw * 3);
  const faintMat = beam(P.glow, 0.07);
  faintMat.map = canvasTexture(tw, th, drawCircuit);
  const brightTex = canvasTexture(tw, th, drawCircuit);
  const brightMat = beam(P.glow, 0.95);
  brightMat.map = brightTex;
  const PW = SW - 0.05;
  const PH = SH - 0.07;
  const faintGeo = new THREE.PlaneGeometry(PW, PH);
  const brightGeo = new THREE.PlaneGeometry(PW, PH);
  brightGeo.translate(0, PH / 2, 0);
  const scanMat = beam(mixc(P.glow, WHITE, 0.5), 0.9);
  const scanGeo = new THREE.PlaneGeometry(PW + 0.02, 0.008);
  const brights: THREE.Mesh[] = [];
  const scans: THREE.Mesh[] = [];
  for (const s of [1, -1]) {
    const f = fx(faintGeo, faintMat);
    f.position.set(0, BASE + SH / 2, s * (SD / 2 + 0.0012));
    if (s < 0) f.rotation.y = Math.PI;
    root.add(f);
    const b = fx(brightGeo, brightMat);
    b.position.set(0, BASE + 0.035, s * (SD / 2 + 0.0018));
    if (s < 0) b.rotation.y = Math.PI;
    b.scale.y = 0.0001;
    root.add(b);
    brights.push(b);
    const sc = fx(scanGeo, scanMat);
    sc.position.set(0, BASE + 0.035, s * (SD / 2 + 0.0024));
    if (s < 0) sc.rotation.y = Math.PI;
    root.add(sc);
    scans.push(sc);
  }

  // The orbiting glyph ring.
  const ringTilt = new THREE.Group();
  ringTilt.position.y = 0.62;
  ringTilt.rotation.set(Math.PI / 2 - 0.35, 0, 0.2);
  root.add(ringTilt);
  const spinner = new THREE.Group();
  ringTilt.add(spinner);
  spinner.add(mesh(new THREE.TorusGeometry(0.34, 0.008, 8, segs(o, 128)), trimMat, { cast: true }));
  spinner.add(mesh(new THREE.TorusGeometry(0.29, 0.004, 6, segs(o, 128)), trimMat, { cast: false }));
  const glyphTex = canvasTexture(1024, 48, (g, w, h) => {
    const rr = rng(seed2 + 0.31);
    g.fillStyle = "#000";
    g.fillRect(0, 0, w, h);
    g.strokeStyle = "#fff";
    for (let x = 6; x < w - 20; x += 22) drawGlyph(g, rr, x, h / 2, 14, h * 0.6);
  });
  const bandMat = beam(P.glow, 0.8);
  bandMat.map = glyphTex;
  spinner.add(fx(ringUV(new THREE.RingGeometry(0.297, 0.333, segs(o, 128), 1), 0.297, 0.333, true), bandMat));
  const beadMat = glow(P.glow, 2);
  for (let i = 0; i < 3; i++) {
    const b = mesh(new THREE.SphereGeometry(0.016, 16, 12), beadMat, { cast: false });
    const a = (i / 3) * TAU;
    b.position.set(Math.cos(a) * 0.34, Math.sin(a) * 0.34, 0);
    spinner.add(b);
  }
  const discMat = beam(P.glow, 0.2);
  discMat.map = softDisc();
  const disc = fx(new THREE.CircleGeometry(0.5, 48), discMat);
  disc.rotation.x = -Math.PI / 2;
  disc.position.y = 0.003;
  root.add(disc);
  if (o.label) {
    const pl = plaque(o.label, 0.26, 0.032, P);
    pl.position.set(0, 0.025, 0.141);
    root.add(pl);
  }

  const kick = new Kick();
  let rev = 0;
  return kitObject(root, {
    footprint: 0.3,
    height: BASE + SH,
    anchors: {
      front: new THREE.Vector3(0, 0, 0.42),
      top: new THREE.Vector3(0, BASE + SH, 0),
      handle: new THREE.Vector3(0, 0.5, SD / 2),
      focus: new THREE.Vector3(0, 0.55, SD / 2),
    },
    update(ctx) {
      const mo = calm(ctx);
      const k = kick.step(ctx.dt, 1.4);
      const gl = glowLevel(ctx, o.behavior);
      const target = clamp01(Math.max(ctx.progress, ctx.focus, o.behavior === "assemble" ? ctx.progress : 0) + k * 0.25);
      rev = damp(rev, target, 1.6, ctx.dt);
      const sy = Math.max(0.0001, rev);
      brightTex.repeat.y = sy;
      for (let i = 0; i < 2; i++) brights[i].scale.y = sy;
      brightMat.opacity = Math.min(1, 0.75 * gl + k * 0.4);
      faintMat.opacity = 0.05 + 0.04 * gl;
      // Scan line: at the reveal front, or an idle sweep when nothing is lit.
      let scanY = rev;
      let scanA = rev > 0.005 && rev < 0.995 ? 0.9 : 0;
      if (rev <= 0.005) {
        const ph = (ctx.t * 0.12 * mo) % 1.6;
        scanY = ph;
        scanA = ph < 1 ? 0.35 * Math.sin(Math.PI * ph) : 0;
      }
      scanMat.opacity = scanA;
      for (let i = 0; i < 2; i++) {
        scans[i].position.y = BASE + 0.035 + scanY * PH;
        scans[i].visible = scanA > 0.01;
      }
      seamMat.emissiveIntensity = 1.1 * gl + k;
      beadMat.emissiveIntensity = 1.8 * gl;
      bandMat.opacity = 0.45 + 0.35 * gl;
      discMat.opacity = 0.12 * gl + rev * 0.1;
      spinner.rotation.z += ctx.dt * (spinRate(o.behavior, 0.3) * mo + k * 2);
      ringTilt.position.y = 0.62 + Math.sin(ctx.t * 0.7 * mo) * 0.03;
    },
    poke(_action: ActionKind, strength: number) {
      kick.hit(strength);
    },
  });
}

// ---------------------------------------------------------------------------
// stairs — a floating spiral of separate marble steps rising to a landing.
// Step i: angle i*DT around the axis, radius R, top surface at Y0 + i*RISE + SH/2.
// anchors.front = top of the bottom step, anchors.top = the landing's surface.
// ---------------------------------------------------------------------------

function buildStairs(o: BuildOptions): KitObject {
  const P = o.palette;
  const root = new THREE.Group();
  const N = 13;
  const R = 0.3;
  const DT = 0.46;
  const RISE = 0.068;
  const Y0 = 0.05;
  const SH = 0.045;
  const SW = 0.15;
  const SD = 0.28;
  const marbleC = mixc(P.base, new THREE.Color(0xf2efe8), 0.68);
  const marbleTex = canvasTexture(256, 256, (g, w, h) => {
    const rr = rng(o.seed + 0.5);
    g.fillStyle = css(marbleC);
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 9; i++) {
      g.strokeStyle = `rgba(${Math.round(P.dark.r * 255)},${Math.round(P.dark.g * 255)},${Math.round(P.dark.b * 255)},${0.08 + rr() * 0.18})`;
      g.lineWidth = 0.6 + rr() * 2.2;
      g.beginPath();
      g.moveTo(rr() * w, 0);
      g.bezierCurveTo(rr() * w, h * 0.3, rr() * w, h * 0.7, rr() * w, h);
      g.stroke();
    }
  });
  const stepMat = lacquer(0xffffff, 0.28);
  stepMat.map = marbleTex;
  const keelMat = metal(mixc(P.dark, P.accent, 0.25), 0.35);
  const steps = new THREE.InstancedMesh(rounded(SW, SH, SD, 0.012, 2), stepMat, N);
  const keelGeo = new THREE.ConeGeometry(0.05, 0.09, 4);
  keelGeo.rotateX(Math.PI);
  keelGeo.rotateY(Math.PI / 4);
  keelGeo.scale(SW / 0.1, 1, SD / 0.1);
  keelGeo.translate(0, -SH / 2 - 0.045, 0);
  const keels = new THREE.InstancedMesh(keelGeo, keelMat, N);
  const glowStrip = new THREE.InstancedMesh(new THREE.BoxGeometry(SW * 0.86, 0.004, SD * 0.88), beam(0xffffff, 1), N);
  glowStrip.castShadow = false;
  glowStrip.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3);
  const posts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.005, 0.005, 1, 6), keelMat, N);
  const m4 = new THREE.Matrix4();
  const qq = new THREE.Quaternion();
  const pv = new THREE.Vector3();
  const one = new THREE.Vector3(1, 1, 1);
  const railPts: THREE.Vector3[] = [];
  const RO = R + SD / 2 - 0.02;
  for (let i = 0; i < N; i++) {
    const th = i * DT;
    const y = Y0 + i * RISE;
    qq.setFromAxisAngle(UP, th);
    m4.compose(pv.set(R * Math.sin(th), y, R * Math.cos(th)), qq, one);
    steps.setMatrixAt(i, m4);
    keels.setMatrixAt(i, m4);
    m4.compose(pv.set(R * Math.sin(th), y - SH / 2 - 0.004, R * Math.cos(th)), qq, one);
    glowStrip.setMatrixAt(i, m4);
    const top = y + SH / 2;
    strutMatrix(new THREE.Vector3(RO * Math.sin(th), top, RO * Math.cos(th)), new THREE.Vector3(RO * Math.sin(th), top + 0.16, RO * Math.cos(th)), 1, m4);
    posts.setMatrixAt(i, m4);
    railPts.push(new THREE.Vector3(RO * Math.sin(th), top + 0.16, RO * Math.cos(th)));
  }
  steps.castShadow = true;
  steps.receiveShadow = true;
  keels.castShadow = true;
  root.add(steps, keels, glowStrip, posts);
  const railMat = metal(mixc(P.accent, WHITE, 0.1), 0.22);
  root.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(railPts), segs(o, 160), 0.007, 8, false), railMat));
  const capMat = glow(P.glow, 1.6);
  for (const p of [railPts[0], railPts[N - 1]]) {
    const cap = mesh(new THREE.SphereGeometry(0.014, 16, 12), capMat, { cast: false });
    cap.position.copy(p);
    root.add(cap);
  }

  // The landing.
  const thP = N * DT - 0.05;
  const yP = Y0 + N * RISE;
  const RP = 0.26;
  const landing = new THREE.Group();
  landing.position.set(RP * Math.sin(thP), yP, RP * Math.cos(thP));
  root.add(landing);
  const platMat = lacquer(0xffffff, 0.28);
  platMat.map = marbleTex;
  landing.add(mesh(new THREE.CylinderGeometry(0.17, 0.165, SH, segs(o, 48)), platMat));
  const rim = mesh(new THREE.TorusGeometry(0.168, 0.006, 8, segs(o, 64)), railMat);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = SH / 2 - 0.004;
  landing.add(rim);
  const runeMat = beam(P.glow, 0.6);
  const rune = fx(new THREE.RingGeometry(0.1, 0.12, segs(o, 64)), runeMat);
  rune.rotation.x = -Math.PI / 2;
  rune.position.y = SH / 2 + 0.0015;
  landing.add(rune);
  const keel = mesh(new THREE.ConeGeometry(0.12, 0.16, 6).rotateX(Math.PI).translate(0, -SH / 2 - 0.08, 0), keelMat);
  landing.add(keel);
  const underMat = beam(P.glow, 0.3);
  underMat.map = softDisc();
  const under = fx(new THREE.CircleGeometry(0.2, 32), underMat);
  under.rotation.x = Math.PI / 2;
  under.position.y = -SH / 2 - 0.01;
  landing.add(under);

  const groundMat = beam(P.glow, 0.15);
  groundMat.map = softDisc();
  const ground = fx(new THREE.CircleGeometry(0.55, 48), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = 0.003;
  root.add(ground);
  if (o.label) {
    const pl = plaque(o.label, 0.22, 0.036, P);
    pl.position.set(0, SH / 2 + 0.024, 0.06);
    pl.rotation.x = -Math.PI / 2;
    landing.add(pl);
  }

  const kick = new Kick();
  let kickT = 99;
  let fe = 0;
  const col = new THREE.Color();
  const mid = Math.floor(N / 2);
  return kitObject(root, {
    footprint: 0.47,
    height: yP + SH / 2 + 0.12,
    anchors: {
      front: new THREE.Vector3(0, Y0 + SH / 2, R),
      top: new THREE.Vector3(landing.position.x, yP + SH / 2, landing.position.z),
      handle: railPts[0].clone(),
      focus: new THREE.Vector3(R * Math.sin(mid * DT), Y0 + mid * RISE + SH / 2, R * Math.cos(mid * DT)),
      seat: new THREE.Vector3(landing.position.x, yP + SH / 2, landing.position.z),
    },
    update(ctx) {
      const k = kick.step(ctx.dt, 1.2);
      kickT += ctx.dt;
      fe = damp(fe, ctx.focus, 3, ctx.dt);
      const gl = glowLevel(ctx, o.behavior);
      const wave = (ctx.t * (ctx.reduced ? 1 : 2.2)) % (N + 4);
      const kw = kickT * 9;
      for (let i = 0; i < N; i++) {
        let v = 0.14 * gl;
        const d = i - wave;
        v += fe * Math.exp(-d * d * 0.6) * 1.5;
        v += clamp01(ctx.progress * N - i) * 0.55;
        const e = i - kw;
        v += Math.min(1, k) * Math.exp(-e * e * 0.5) * 1.6;
        col.copy(P.glow).multiplyScalar(v);
        glowStrip.setColorAt(i, col);
      }
      if (glowStrip.instanceColor) glowStrip.instanceColor.needsUpdate = true;
      runeMat.opacity = 0.35 * gl + fe * 0.3;
      rune.rotation.z += ctx.dt * 0.2 * calm(ctx);
      underMat.opacity = 0.22 * gl;
      groundMat.opacity = 0.1 * gl;
      capMat.emissiveIntensity = 1.4 * gl;
    },
    poke(_action: ActionKind, strength: number) {
      kick.hit(strength);
      kickT = 0;
    },
  });
}

// ---------------------------------------------------------------------------
// planet — a banded world with an atmosphere, a ring and two moons, floating
// over a rocky pedestal on a column of light.
// ---------------------------------------------------------------------------

function buildPlanet(o: BuildOptions): KitObject {
  const P = o.palette;
  const r = rng(o.seed);
  const q = isHigh(o);
  const root = new THREE.Group();
  const R = 0.24;
  const CY = 0.66;

  // Pedestal and light column.
  const rockMat = std(mixc(P.dark, P.base, 0.25), { rough: 0.9, flat: true });
  const ped = mesh(rockGeo(0.17, 1, o.seed + 0.2, 0.55), rockMat);
  ped.position.y = 0.07;
  root.add(ped);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + r();
    const sh = mesh(rockGeo(0.025 + r() * 0.02, 0, o.seed + i * 0.11, 1), rockMat);
    sh.position.set(Math.cos(a) * 0.24, 0.18 + r() * 0.12, Math.sin(a) * 0.24);
    root.add(sh);
  }
  const cradleMat = glow(P.glow, 1.6);
  const cradle = mesh(new THREE.TorusGeometry(0.1, 0.007, 6, segs(o, 48)), cradleMat, { cast: false });
  cradle.rotation.x = Math.PI / 2;
  cradle.position.y = 0.15;
  root.add(cradle);
  const colH = CY - R - 0.15;
  const colMat = beam(P.glow, 0.25);
  colMat.map = fadeTexture(false);
  const column = fx(new THREE.CylinderGeometry(0.1, 0.06, colH, 32, 1, true), colMat);
  column.position.y = 0.15 + colH / 2;
  root.add(column);

  // The planet.
  const body = new THREE.Group();
  body.position.y = CY;
  root.add(body);
  const spin = new THREE.Group();
  spin.rotation.z = 0.2;
  body.add(spin);
  const stops = [P.base, mixc(P.base, P.accent, 0.5), P.accent, mixc(P.base, WHITE, 0.45), shade(P.base, 0.55), mixc(P.accent, P.dark, 0.4)];
  const TW = q ? 768 : 512;
  const f1 = r() * 6;
  const f2 = r() * 6;
  const f3 = r() * 6;
  const bands = 7 + r() * 5;
  const planetTex = canvasTexture(TW, TW / 2, (g, w, h) => {
    const img = g.createImageData(w, h);
    const d = img.data;
    const n = stops.length;
    for (let y = 0; y < h; y++) {
      const yy = y / h;
      for (let x = 0; x < w; x++) {
        const xx = x / w;
        const warp = 0.018 * Math.sin(xx * TAU * 3 + yy * 20 + f1) + 0.01 * Math.sin(xx * TAU * 7 + f2 + yy * 41);
        const b = (yy + warp) * bands;
        let t = 0.5 + 0.5 * Math.sin(b * Math.PI + Math.sin(b * 1.3 + f3) * 1.4);
        t = clamp01(t + 0.06 * Math.sin(yy * 190 + warp * 320));
        const f = t * (n - 1);
        const i0 = Math.min(n - 2, Math.floor(f));
        const u = f - i0;
        const a = stops[i0];
        const c = stops[i0 + 1];
        const shadePole = 0.75 + 0.25 * Math.sin(Math.PI * yy);
        const k = (y * w + x) * 4;
        d[k] = Math.min(255, (a.r + (c.r - a.r) * u) * 255 * shadePole);
        d[k + 1] = Math.min(255, (a.g + (c.g - a.g) * u) * 255 * shadePole);
        d[k + 2] = Math.min(255, (a.b + (c.b - a.b) * u) * 255 * shadePole);
        d[k + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    // A storm.
    const sx = w * (0.2 + r() * 0.6);
    const sy = h * (0.55 + r() * 0.2);
    const gr = g.createRadialGradient(sx, sy, 0, sx, sy, w * 0.05);
    gr.addColorStop(0, css(mixc(P.accent, WHITE, 0.5)));
    gr.addColorStop(0.6, css(shade(P.accent, 0.8)));
    gr.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = gr;
    g.beginPath();
    g.ellipse(sx, sy, w * 0.05, h * 0.035, 0, 0, TAU);
    g.fill();
  });
  const planetMat = std(0xffffff, { map: planetTex, rough: 0.65 });
  spin.add(mesh(new THREE.SphereGeometry(R, segs(o, 56), segs(o, 36)), planetMat));
  const atmoMat = beam(P.glow, 0.22);
  atmoMat.side = THREE.BackSide;
  body.add(fx(new THREE.SphereGeometry(R * 1.09, segs(o, 40), segs(o, 24)), atmoMat));
  const hazeMat = beam(mixc(P.glow, WHITE, 0.3), 0.05);
  hazeMat.side = THREE.FrontSide;
  body.add(fx(new THREE.SphereGeometry(R * 1.025, segs(o, 40), segs(o, 24)), hazeMat));

  // Ring.
  const ringTilt = new THREE.Group();
  ringTilt.rotation.set(Math.PI / 2 - 0.35, 0, 0.2);
  body.add(ringTilt);
  const ringTex = canvasTexture(512, 8, (g, w, h) => {
    const rr = rng(o.seed + 0.77);
    g.clearRect(0, 0, w, h);
    for (let x = 0; x < w; x++) {
      const t = x / w;
      const a = clamp01(0.25 + 0.6 * Math.abs(Math.sin(t * 23 + rr() * 0.4)) * (t > 0.62 && t < 0.68 ? 0.1 : 1)) * smooth(0, 0.08, t) * smooth(1, 0.9, t);
      const c = t < 0.5 ? mixc(P.accent, WHITE, 0.3 + rr() * 0.2) : mixc(P.base, WHITE, 0.4 + rr() * 0.2);
      g.fillStyle = `rgba(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)},${a.toFixed(3)})`;
      g.fillRect(x, 0, 1, h);
    }
  });
  const ringMat = std(0xffffff, { map: ringTex, rough: 0.6, side: THREE.DoubleSide });
  ringMat.transparent = true;
  ringMat.emissive.copy(P.glow);
  ringMat.emissiveMap = ringTex;
  ringMat.emissiveIntensity = 0.08;
  const ringMesh = mesh(ringUV(new THREE.RingGeometry(R * 1.35, R * 2.05, segs(o, 128), 2), R * 1.35, R * 2.05, false), ringMat, { cast: false, receive: true });
  ringTilt.add(ringMesh);

  // Moons on visible orbits.
  const moonTex = canvasTexture(128, 64, (g, w, h) => {
    const rr = rng(o.seed + 0.9);
    g.fillStyle = css(mixc(P.base, new THREE.Color(0x9a9a9a), 0.7));
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 40; i++) {
      g.fillStyle = `rgba(0,0,0,${0.1 + rr() * 0.2})`;
      g.beginPath();
      g.arc(rr() * w, rr() * h, 1 + rr() * 5, 0, TAU);
      g.fill();
    }
  });
  const moonMat = std(0xffffff, { map: moonTex, rough: 0.9 });
  const orbitMat = beam(P.glow, 0.15);
  const moons: Array<{ pivot: THREE.Group; speed: number }> = [];
  const moonDefs = [
    { r: 0.034, d: 0.5, tilt: 0.3, speed: 0.35 },
    { r: 0.02, d: 0.38, tilt: -0.5, speed: 0.6 },
  ];
  for (const md of moonDefs) {
    const t = new THREE.Group();
    t.rotation.set(md.tilt, r() * TAU, md.tilt * 0.4);
    body.add(t);
    const path = fx(new THREE.TorusGeometry(md.d, 0.0012, 3, segs(o, 96)), orbitMat);
    path.rotation.x = Math.PI / 2;
    t.add(path);
    const pivot = new THREE.Group();
    pivot.rotation.y = r() * TAU;
    t.add(pivot);
    const m = mesh(new THREE.SphereGeometry(md.r, segs(o, 24), segs(o, 16)), moonMat);
    m.position.x = md.d;
    pivot.add(m);
    moons.push({ pivot, speed: md.speed });
  }
  if (o.label) {
    const pl = plaque(o.label, 0.2, 0.036, P);
    pl.position.set(0, 0.06, 0.17);
    pl.rotation.x = -0.5;
    root.add(pl);
  }

  const kick = new Kick();
  let fe = 0;
  return kitObject(root, {
    footprint: 0.3,
    height: 0.95,
    anchors: {
      front: new THREE.Vector3(0, 0, 0.5),
      top: new THREE.Vector3(0, CY + R, 0),
      handle: new THREE.Vector3(0, 0.15, 0.12),
      focus: new THREE.Vector3(0, CY, R),
    },
    update(ctx) {
      const mo = calm(ctx);
      const k = kick.step(ctx.dt, 1.2);
      fe = damp(fe, ctx.focus, 3, ctx.dt);
      const gl = glowLevel(ctx, o.behavior);
      spin.rotation.y += ctx.dt * (spinRate(o.behavior, 0.18) * mo + k * 2.5);
      body.position.y = CY + Math.sin(ctx.t * 0.6 * mo) * (o.behavior === "float" ? 0.03 : 0.015);
      ringTilt.rotation.y += ctx.dt * 0.05 * mo;
      for (let i = 0; i < moons.length; i++) moons[i].pivot.rotation.y += ctx.dt * moons[i].speed * mo * (1 + k);
      atmoMat.opacity = 0.14 + 0.12 * gl + ctx.audio * 0.1;
      hazeMat.opacity = 0.03 + 0.05 * fe;
      ringMat.emissiveIntensity = 0.06 + 0.3 * fe;
      orbitMat.opacity = 0.08 + 0.2 * fe;
      colMat.opacity = 0.14 * gl;
      cradleMat.emissiveIntensity = 1.4 * gl;
    },
    poke(_action: ActionKind, strength: number) {
      kick.hit(strength);
    },
  });
}

// ---------------------------------------------------------------------------
// lamp — a giant articulated desk lamp with springs, a glowing bulb, a cone of
// light with dust drifting in it, and a pool of light on the ground.
// ---------------------------------------------------------------------------

function buildLamp(o: BuildOptions): KitObject {
  const P = o.palette;
  const q = isHigh(o);
  const root = new THREE.Group();
  const SY = 0.1;
  const SZ = -0.16;
  const L1 = 0.7;
  const L2 = 0.5;
  const A1 = 0.12;
  const A2 = 1.55;
  const body = lacquer(P.base, 0.3);
  const steel = metal(mixc(P.accent, WHITE, 0.2), 0.25);
  const dark = lacquer(mixc(P.dark, P.base, 0.2), 0.3);

  // Base.
  const base = mesh(
    lathe(
      [
        [0.2, 0],
        [0.205, 0.012],
        [0.2, 0.03],
        [0.17, 0.05],
        [0.08, 0.064],
        [0.05, 0.08],
        [0.044, 0.09],
        [0, 0.092],
      ],
      segs(o, 64),
      18,
    ),
    body,
  );
  base.position.z = SZ + 0.03;
  root.add(base);
  const trim = mesh(new THREE.TorusGeometry(0.2, 0.005, 8, segs(o, 64)), steel);
  trim.rotation.x = Math.PI / 2;
  trim.position.set(0, 0.02, SZ + 0.03);
  root.add(trim);
  const switchMat = glow(P.glow, 1.2);
  const sw = mesh(new THREE.CylinderGeometry(0.018, 0.02, 0.016, 24), switchMat, { cast: false });
  sw.position.set(0.1, 0.05, SZ + 0.1);
  sw.rotation.x = 0.3;
  root.add(sw);
  const cable = mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0.02, SZ - 0.15), new THREE.Vector3(0.1, 0.008, SZ - 0.28), new THREE.Vector3(0.3, 0.008, SZ - 0.3), new THREE.Vector3(0.45, 0.008, SZ - 0.38)]), 32, 0.008, 8, false),
    dark,
  );
  root.add(cable);

  const hubGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.08, segs(o, 24));
  hubGeo.rotateZ(Math.PI / 2);
  const rodGeo1 = new THREE.CylinderGeometry(0.009, 0.009, L1, 12).translate(0, L1 / 2, 0);
  const rodGeo2 = new THREE.CylinderGeometry(0.009, 0.009, L2, 12).translate(0, L2 / 2, 0);
  const springGeo = new THREE.TorusGeometry(0.011, 0.0022, 5, 12);
  springGeo.rotateX(Math.PI / 2);
  const addArm = (parent: THREE.Group, L: number, rod: THREE.BufferGeometry) => {
    for (const s of [-1, 1]) {
      const rd = mesh(rod, steel);
      rd.position.x = s * 0.024;
      parent.add(rd);
    }
    const nS = q ? 14 : 9;
    const coils = new THREE.InstancedMesh(springGeo, steel, nS);
    const m = new THREE.Matrix4();
    for (let i = 0; i < nS; i++) coils.setMatrixAt(i, m.makeTranslation(0, L * 0.22 + (i / (nS - 1)) * L * 0.36, -0.032));
    coils.castShadow = true;
    parent.add(coils);
    for (const y of [L * 0.16, L * 0.64]) {
      const tab = mesh(new THREE.BoxGeometry(0.006, 0.006, 0.034), steel, { cast: false });
      tab.position.set(0, y, -0.016);
      parent.add(tab);
    }
  };

  const shoulder = new THREE.Group();
  shoulder.position.set(0, SY, SZ);
  root.add(shoulder);
  const post = mesh(new THREE.CylinderGeometry(0.02, 0.026, SY - 0.06, 16), dark);
  post.position.set(0, (SY + 0.06) / 2, SZ);
  root.add(post);
  shoulder.add(mesh(hubGeo, dark));
  addArm(shoulder, L1, rodGeo1);
  const elbow = new THREE.Group();
  elbow.position.y = L1;
  shoulder.add(elbow);
  elbow.add(mesh(hubGeo, dark));
  addArm(elbow, L2, rodGeo2);
  const head = new THREE.Group();
  head.position.y = L2;
  elbow.add(head);
  head.add(mesh(hubGeo, dark));
  const neck = mesh(new THREE.CylinderGeometry(0.034, 0.036, 0.05, segs(o, 24)), body);
  neck.position.y = 0.035;
  head.add(neck);
  const shadeGeo = lathe(
    [
      [0.036, 0.05],
      [0.05, 0.075],
      [0.08, 0.11],
      [0.13, 0.17],
      [0.155, 0.215],
      [0.158, 0.222],
    ],
    segs(o, 64),
    14,
  );
  head.add(mesh(shadeGeo, body));
  const innerMat = std(mixc(WHITE, P.glow, 0.3), { rough: 0.5, emissive: P.glow, emissiveIntensity: 0.6, side: THREE.BackSide });
  const inner = mesh(shadeGeo, innerMat, { cast: false });
  inner.scale.setScalar(0.985);
  head.add(inner);
  const lip = mesh(new THREE.TorusGeometry(0.157, 0.006, 8, segs(o, 64)), steel);
  lip.rotation.x = Math.PI / 2;
  lip.position.y = 0.222;
  head.add(lip);
  const socket = mesh(new THREE.CylinderGeometry(0.024, 0.02, 0.05, 16), steel, { cast: false });
  socket.position.y = 0.08;
  head.add(socket);
  const bulbMat = glow(mixc(P.glow, WHITE, 0.45), 3);
  const bulb = mesh(new THREE.SphereGeometry(0.045, segs(o, 32), segs(o, 24)), bulbMat, { cast: false });
  bulb.position.y = 0.13;
  head.add(bulb);
  const CONE = 0.62;
  const coneGeo = new THREE.ConeGeometry(0.4, CONE, segs(o, 48), 1, true);
  coneGeo.rotateX(Math.PI);
  coneGeo.translate(0, CONE / 2 + 0.13, 0);
  const coneMat = beam(P.glow, 0.14);
  coneMat.map = fadeTexture(true);
  head.add(fx(coneGeo, coneMat));

  shoulder.rotation.x = A1;
  elbow.rotation.x = A2;
  head.rotation.x = Math.PI - A1 - A2;
  let hy = SY + L1 * Math.cos(A1) + L2 * Math.cos(A1 + A2);
  let hz = SZ + L1 * Math.sin(A1) + L2 * Math.sin(A1 + A2);

  const poolMat = beam(P.glow, 0.5);
  poolMat.map = softDisc(128, 0.3);
  const pool = fx(new THREE.CircleGeometry(0.36, 48), poolMat);
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(0, 0.003, hz);
  root.add(pool);

  const dust = new Motes(
    q ? 36 : 18,
    mixc(P.glow, WHITE, 0.5),
    (at, vel) => {
      const s = 0.15 + Math.random() * 0.8;
      const rad = s * 0.32 * Math.sqrt(Math.random());
      const a = Math.random() * TAU;
      at.set(Math.cos(a) * rad, hy - 0.13 - s * (hy - 0.2), hz + Math.sin(a) * rad);
      vel.set((Math.random() - 0.5) * 0.015, (Math.random() - 0.3) * 0.012, (Math.random() - 0.5) * 0.015);
    },
    0.004,
    4,
  );
  root.add(dust.mesh);
  if (o.label) {
    const pl = plaque(o.label, 0.16, 0.03, P);
    pl.position.set(-0.08, 0.045, SZ + 0.2);
    pl.rotation.x = -0.6;
    root.add(pl);
  }

  const kick = new Kick();
  let fe = 0;
  return kitObject(root, {
    footprint: 0.3,
    height: SY + L1 * Math.cos(A1) + 0.04,
    anchors: {
      front: new THREE.Vector3(0, 0, hz + 0.08),
      top: new THREE.Vector3(0, SY + L1 * Math.cos(A1) + 0.03, SZ + L1 * Math.sin(A1)),
      handle: new THREE.Vector3(0, hy, hz),
      focus: new THREE.Vector3(0, 0, hz),
    },
    update(ctx) {
      const mo = ctx.reduced || o.behavior === "still" ? 0.2 : 1;
      const k = kick.step(ctx.dt, 1.6);
      fe = damp(fe, ctx.focus, 3, ctx.dt);
      const gl = glowLevel(ctx, o.behavior);
      const a1 = A1 + Math.sin(ctx.t * 0.4) * 0.012 * mo + Math.sin(ctx.t * 6) * k * 0.06;
      const a2 = A2 - Math.sin(ctx.t * 0.4) * 0.01 * mo - Math.sin(ctx.t * 6 + 0.5) * k * 0.08;
      shoulder.rotation.x = a1;
      elbow.rotation.x = a2;
      head.rotation.x = Math.PI - a1 - a2 + Math.sin(ctx.t * 5) * k * 0.06;
      hy = SY + L1 * Math.cos(a1) + L2 * Math.cos(a1 + a2);
      hz = SZ + L1 * Math.sin(a1) + L2 * Math.sin(a1 + a2);
      pool.position.z = hz;
      const lit = gl + fe * 0.3 + k * 0.6;
      bulbMat.emissiveIntensity = 2.8 * lit;
      innerMat.emissiveIntensity = 0.5 * lit;
      coneMat.opacity = Math.min(0.5, 0.11 * lit);
      poolMat.opacity = Math.min(1, 0.42 * lit);
      switchMat.emissiveIntensity = 1 * gl;
      dust.update(ctx.dt, 0.6 + fe * 0.4, 0.6 * lit);
    },
    poke(_action: ActionKind, strength: number) {
      kick.hit(strength);
    },
  });
}

// ---------------------------------------------------------------------------
// pencil — a giant hexagonal pencil leaning on its tip, drawing a glowing
// spiral on the ground that grows with progress (or loops when idle).
// ---------------------------------------------------------------------------

function buildPencil(o: BuildOptions): KitObject {
  const P = o.palette;
  const q = isHigh(o);
  const root = new THREE.Group();
  const HR = 0.05;
  const N = q ? 240 : 140;
  const TURNS = 2.1;
  const RMIN = 0.04;
  const RMAX = 0.3;
  const sx = new Float32Array(N + 1);
  const sz = new Float32Array(N + 1);
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    const rad = RMIN + (RMAX - RMIN) * u;
    const th = u * TURNS * TAU;
    sx[i] = Math.cos(th) * rad;
    sz[i] = Math.sin(th) * rad;
  }
  const ribbon = (half: number, y: number) => {
    const pos = new Float32Array((N + 1) * 6);
    const uv = new Float32Array((N + 1) * 4);
    const nrm = new Float32Array((N + 1) * 6);
    const idx: number[] = [];
    for (let i = 0; i <= N; i++) {
      const a = Math.max(0, i - 1);
      const b = Math.min(N, i + 1);
      const dx = sx[b] - sx[a];
      const dz = sz[b] - sz[a];
      const l = Math.sqrt(dx * dx + dz * dz) || 1;
      const nx = -dz / l;
      const nz = dx / l;
      pos.set([sx[i] + nx * half, y, sz[i] + nz * half, sx[i] - nx * half, y, sz[i] - nz * half], i * 6);
      uv.set([i / N, 0, i / N, 1], i * 4);
      nrm.set([0, 1, 0, 0, 1, 0], i * 6);
      if (i < N) {
        const c = i * 2;
        idx.push(c, c + 2, c + 1, c + 1, c + 2, c + 3);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(nrm, 3));
    g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.setDrawRange(0, 0);
    return g;
  };
  const coreGeo = ribbon(0.0045, 0.0025);
  const haloGeo = ribbon(0.024, 0.002);
  const coreMat = beam(mixc(P.glow, WHITE, 0.5), 0.95);
  const haloMat = beam(P.glow, 0.5);
  haloMat.map = canvasTexture(4, 64, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, "rgba(255,255,255,0)");
    gr.addColorStop(0.5, "rgba(255,255,255,1)");
    gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
  });
  root.add(fx(haloGeo, haloMat), fx(coreGeo, coreMat));

  // The pencil, tip at the origin, along +y.
  const pivot = new THREE.Group();
  root.add(pivot);
  const lean = new THREE.Group();
  lean.rotation.set(-0.18, 0, 0.24);
  pivot.add(lean);
  const pencil = new THREE.Group();
  lean.add(pencil);
  const graphite = new THREE.ConeGeometry(0.012, 0.035, segs(o, 24));
  graphite.rotateX(Math.PI);
  graphite.translate(0, 0.0175, 0);
  pencil.add(mesh(graphite, std(0x2b2b31, { rough: 0.35, metal: 0.6 })));
  const woodGeo = new THREE.CylinderGeometry(HR * 0.866, 0.012, 0.125, segs(o, 32), 1, true);
  woodGeo.translate(0, 0.035 + 0.0625, 0);
  const woodTex = canvasTexture(128, 64, (g, w, h) => {
    g.fillStyle = css(mixc(new THREE.Color(0xd8b48a), P.base, 0.08));
    g.fillRect(0, 0, w, h);
    g.strokeStyle = "rgba(120,80,40,0.35)";
    for (let i = 0; i < 18; i++) {
      g.beginPath();
      g.moveTo((i / 18) * w, 0);
      g.lineTo((i / 18) * w + 4, h);
      g.stroke();
    }
  });
  pencil.add(mesh(woodGeo, std(0xffffff, { map: woodTex, rough: 0.75 })));
  const hex = new THREE.Shape();
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * TAU;
    if (k === 0) hex.moveTo(Math.cos(a) * HR, Math.sin(a) * HR);
    else hex.lineTo(Math.cos(a) * HR, Math.sin(a) * HR);
  }
  hex.closePath();
  const bodyGeo = new THREE.ExtrudeGeometry(hex, { depth: 0.7, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.003, bevelSegments: 2 });
  bodyGeo.rotateX(-Math.PI / 2);
  bodyGeo.translate(0, 0.16, 0);
  pencil.add(mesh(bodyGeo, lacquer(P.base, 0.22)));
  const stripeGeo = new THREE.ExtrudeGeometry(hex, { depth: 0.012, bevelEnabled: false });
  stripeGeo.rotateX(-Math.PI / 2);
  stripeGeo.scale(1.02, 1, 1.02);
  const stripeMat = lacquer(P.accent, 0.25);
  for (const y of [0.78, 0.81]) {
    const st = mesh(stripeGeo, stripeMat);
    st.position.y = y;
    pencil.add(st);
  }
  if (o.label) {
    const lp = labelPlane(o.label, 0.34, 0.032, css(mixc(BRASS, P.accent, 0.3)), P.glow);
    lp.rotation.z = Math.PI / 2;
    lp.position.set(0, 0.48, HR * 0.866 + 0.0012);
    pencil.add(lp);
  }
  const ferruleMat = metal(mixc(new THREE.Color(0xc9c4b8), P.accent, 0.3), 0.22);
  const ferrule = mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.075, segs(o, 32)), ferruleMat);
  ferrule.position.y = 0.8975;
  pencil.add(ferrule);
  const ridgeGeo = new THREE.TorusGeometry(0.0525, 0.0028, 6, segs(o, 32));
  ridgeGeo.rotateX(Math.PI / 2);
  for (const y of [0.872, 0.884, 0.911, 0.923]) {
    const rg = mesh(ridgeGeo, ferruleMat, { cast: false });
    rg.position.y = y;
    pencil.add(rg);
  }
  const eraser = mesh(
    lathe(
      [
        [0.047, 0],
        [0.047, 0.05],
        [0.044, 0.065],
        [0.035, 0.075],
        [0.02, 0.08],
        [0, 0.081],
      ],
      segs(o, 32),
      20,
    ),
    std(mixc(new THREE.Color(0xf08a9a), P.accent, 0.2), { rough: 0.85 }),
  );
  eraser.position.y = 0.935;
  pencil.add(eraser);

  // Sparkle where graphite meets ground.
  const tipMat = beam(mixc(P.glow, WHITE, 0.4), 0.8);
  const tip = fx(new THREE.SphereGeometry(0.016, 16, 12), tipMat);
  root.add(tip);
  const tipPoolMat = beam(P.glow, 0.6);
  tipPoolMat.map = softDisc();
  const tipPool = fx(new THREE.CircleGeometry(0.07, 24), tipPoolMat);
  tipPool.rotation.x = -Math.PI / 2;
  root.add(tipPool);

  const kick = new Kick();
  let d = 0;
  let prev = 0;
  let fe = 0;
  const L = 1.016;
  return kitObject(root, {
    footprint: 0.32,
    height: 0.98,
    anchors: {
      front: new THREE.Vector3(0, 0, 0.55),
      top: new THREE.Vector3(RMIN - 0.24 * L, 0.97, -0.17),
      handle: new THREE.Vector3(RMIN - 0.12, 0.48, -0.09),
      focus: new THREE.Vector3(0, 0, 0),
    },
    update(ctx) {
      const dt = ctx.dt;
      const k = kick.step(dt, 2.5);
      fe = damp(fe, ctx.focus, 3, dt);
      const gl = glowLevel(ctx, o.behavior);
      let target: number;
      let fade = 1;
      if (ctx.progress > 0.001) target = ctx.progress;
      else if (ctx.reduced || o.behavior === "still") target = 0.65;
      else {
        const ph = (ctx.t / 16) % 1;
        target = smooth(0.02, 0.8, ph);
        fade = ph > 0.9 ? (1 - ph) / 0.1 : 1;
        if (ph < 0.02) d = 0;
      }
      d = damp(d, target, 2.5, dt);
      const f = d * N;
      const i0 = Math.min(N - 1, Math.floor(f));
      const u = f - i0;
      const x = sx[i0] + (sx[i0 + 1] - sx[i0]) * u;
      const z = sz[i0] + (sz[i0 + 1] - sz[i0]) * u;
      const tap = k * 0.05 * Math.abs(Math.sin(ctx.t * 14));
      pivot.position.set(x, 0.002 + tap, z);
      const speed = Math.min(1, (Math.abs(d - prev) / Math.max(dt, 1e-4)) * 6);
      prev = d;
      pencil.rotation.y = d * 6;
      lean.rotation.x = -0.18 + Math.sin(ctx.t * 37) * 0.004 * speed;
      const cnt = Math.floor(f) * 6;
      coreGeo.setDrawRange(0, cnt);
      haloGeo.setDrawRange(0, cnt);
      coreMat.opacity = 0.9 * fade * Math.min(1.2, gl);
      haloMat.opacity = (0.35 + 0.3 * fe) * fade * gl;
      tip.position.set(x, 0.006, z);
      tipPool.position.set(x, 0.003, z);
      const spark = 0.4 + speed * 0.6 + k + fe * 0.3;
      tipMat.opacity = Math.min(1, spark * (0.7 + 0.3 * Math.sin(ctx.t * 23)));
      tip.scale.setScalar(0.7 + spark * 0.5);
      tipPoolMat.opacity = Math.min(1, 0.4 * spark * gl);
    },
    poke(_action: ActionKind, strength: number) {
      kick.hit(strength);
    },
  });
}

// ---------------------------------------------------------------------------
// rocket — a retro-futurist rocket on a launch stand beside a gantry; steam
// curls from the pit, and celebrate makes it rumble and flare.
// ---------------------------------------------------------------------------

function buildRocket(o: BuildOptions): KitObject {
  const P = o.palette;
  const q = isHigh(o);
  const root = new THREE.Group();
  const BY = 0.17;
  const darkMetal = metal(mixc(P.dark, P.accent, 0.2), 0.45);
  const chrome = metal(mixc(WHITE, P.accent, 0.15), 0.15);

  // Launch stand.
  const platMat = lacquer(mixc(P.dark, P.accent, 0.25), 0.35);
  platMat.side = THREE.DoubleSide;
  root.add(
    mesh(
      lathe(
        [
          [0.1, 0.08],
          [0.31, 0.08],
          [0.322, 0.09],
          [0.322, 0.11],
          [0.31, 0.12],
          [0.1, 0.12],
          [0.1, 0.08],
        ],
        segs(o, 64),
      ),
      platMat,
    ),
  );
  const stripeTex = canvasTexture(1024, 32, (g, w, h) => {
    g.fillStyle = css(P.dark);
    g.fillRect(0, 0, w, h);
    g.fillStyle = css(mixc(P.accent, new THREE.Color(0xf2c230), 0.4));
    for (let x = -h; x < w; x += 48) {
      g.beginPath();
      g.moveTo(x, h);
      g.lineTo(x + 24, h);
      g.lineTo(x + 24 + h, 0);
      g.lineTo(x + h, 0);
      g.closePath();
      g.fill();
    }
  });
  const hazard = mesh(ringUV(new THREE.RingGeometry(0.24, 0.3, segs(o, 64), 1), 0.24, 0.3, true), std(0xffffff, { map: stripeTex, rough: 0.6 }), { cast: false });
  hazard.rotation.x = -Math.PI / 2;
  hazard.position.y = 0.1215;
  root.add(hazard);
  const legGeo = rounded(0.05, 0.08, 0.05, 0.008, 1);
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2;
    const leg = mesh(legGeo, darkMetal);
    leg.position.set(Math.cos(a) * 0.24, 0.04, Math.sin(a) * 0.24);
    root.add(leg);
  }
  const pitMat = std(P.dark, { emissive: P.glow, emissiveIntensity: 0.4, rough: 0.8 });
  const pit = mesh(new THREE.CircleGeometry(0.1, segs(o, 32)), pitMat, { cast: false });
  pit.rotation.x = -Math.PI / 2;
  pit.position.y = 0.081;
  root.add(pit);
  const pitRingMat = glow(P.glow, 1.4);
  const pitRing = mesh(new THREE.TorusGeometry(0.1, 0.005, 8, segs(o, 48)), pitRingMat, { cast: false });
  pitRing.rotation.x = Math.PI / 2;
  pitRing.position.y = 0.12;
  root.add(pitRing);

  // The rocket.
  const rocket = new THREE.Group();
  rocket.position.y = BY;
  root.add(rocket);
  const bodyMat = lacquer(P.base, 0.25);
  const noseMat = lacquer(P.accent, 0.25);
  rocket.add(
    mesh(
      lathe(
        [
          [0.085, 0],
          [0.11, 0.03],
          [0.125, 0.08],
          [0.13, 0.16],
          [0.13, 0.38],
          [0.127, 0.46],
        ],
        segs(o, 48),
        24,
      ),
      bodyMat,
    ),
  );
  rocket.add(
    mesh(
      lathe(
        [
          [0.127, 0.46],
          [0.115, 0.54],
          [0.095, 0.62],
          [0.068, 0.69],
          [0.038, 0.745],
          [0.012, 0.78],
          [0, 0.79],
        ],
        segs(o, 48),
        24,
      ),
      noseMat,
    ),
  );
  for (const [y, rad] of [
    [0.46, 0.128],
    [0.16, 0.131],
  ]) {
    const band = mesh(new THREE.TorusGeometry(rad, 0.006, 6, segs(o, 48)), chrome);
    band.rotation.x = Math.PI / 2;
    band.position.y = y;
    rocket.add(band);
  }
  const nRiv = q ? 24 : 16;
  const rivets = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.0045, 0), chrome, nRiv * 2);
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < nRiv; i++) {
    const a = (i / nRiv) * TAU;
    rivets.setMatrixAt(i, m4.makeTranslation(Math.cos(a) * 0.131, 0.18, Math.sin(a) * 0.131));
    rivets.setMatrixAt(i + nRiv, m4.makeTranslation(Math.cos(a) * 0.127, 0.44, Math.sin(a) * 0.127));
  }
  rocket.add(rivets);
  const portMat = std(mixc(P.dark, P.glow, 0.2), { emissive: P.glow, emissiveIntensity: 1.2, rough: 0.2 });
  const glassMat = glass(WHITE, 0.25);
  for (const [y, s] of [
    [0.34, 1],
    [0.235, 0.62],
  ]) {
    const port = new THREE.Group();
    port.position.set(0, y, 0.124);
    port.scale.setScalar(s);
    port.add(mesh(new THREE.TorusGeometry(0.04, 0.008, 8, segs(o, 24)), chrome));
    port.add(fx(new THREE.CircleGeometry(0.038, segs(o, 32)), portMat));
    const gl = fx(new THREE.CircleGeometry(0.038, segs(o, 32)), glassMat);
    gl.position.z = 0.003;
    port.add(gl);
    rocket.add(port);
  }
  const finShape = new THREE.Shape();
  finShape.moveTo(0, 0.28);
  finShape.quadraticCurveTo(0.05, 0.16, 0.13, 0.0);
  finShape.lineTo(0.15, -0.12);
  finShape.quadraticCurveTo(0.07, -0.07, 0, -0.02);
  finShape.closePath();
  const finGeo = new THREE.ExtrudeGeometry(finShape, { depth: 0.016, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 2, curveSegments: 12 });
  finGeo.translate(0, 0, -0.008);
  for (let i = 0; i < 4; i++) {
    const fg = new THREE.Group();
    fg.position.y = 0.08;
    fg.rotation.y = Math.PI / 4 + (i * Math.PI) / 2;
    const fin = mesh(finGeo, noseMat);
    fin.position.x = 0.1;
    fg.add(fin);
    rocket.add(fg);
  }
  rocket.add(
    mesh(
      lathe(
        [
          [0.075, -0.07],
          [0.062, -0.05],
          [0.048, -0.02],
          [0.05, 0],
          [0.07, 0.01],
        ],
        segs(o, 32),
        12,
      ),
      darkMetal,
    ),
  );
  const nozzleGlowMat = glow(P.glow, 1);
  const nozzleGlow = mesh(new THREE.CircleGeometry(0.068, segs(o, 32)), nozzleGlowMat, { cast: false });
  nozzleGlow.rotation.x = Math.PI / 2;
  nozzleGlow.position.y = -0.066;
  rocket.add(nozzleGlow);
  const antenna = mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.06, 8), chrome, { cast: false });
  antenna.position.y = 0.815;
  rocket.add(antenna);
  const tipMat = glow(P.glow, 2);
  const tipLight = mesh(new THREE.SphereGeometry(0.008, 12, 8), tipMat, { cast: false });
  tipLight.position.y = 0.85;
  rocket.add(tipLight);
  if (o.label) {
    const lp = labelPlane(o.label, 0.17, 0.04, css(mixc(P.accent, WHITE, 0.5)));
    lp.rotation.z = Math.PI / 2;
    lp.position.set(0.0, 0.3, 0.001);
    const holder = new THREE.Group();
    holder.rotation.y = Math.PI / 2;
    lp.position.z = 0.1315;
    holder.add(lp);
    rocket.add(holder);
  }

  // Exhaust flame.
  const flame = new THREE.Group();
  flame.position.y = -0.07;
  rocket.add(flame);
  const outerGeo = new THREE.ConeGeometry(0.065, 0.32, segs(o, 32), 1, true);
  outerGeo.rotateX(Math.PI);
  outerGeo.translate(0, -0.16, 0);
  const fadeTex = fadeTexture(false);
  const flameMat = beam(P.glow, 0.6);
  flameMat.map = fadeTex;
  flame.add(fx(outerGeo, flameMat));
  const innerGeo = new THREE.ConeGeometry(0.035, 0.2, segs(o, 24), 1, true);
  innerGeo.rotateX(Math.PI);
  innerGeo.translate(0, -0.1, 0);
  const coreMat = beam(mixc(P.glow, WHITE, 0.6), 0.8);
  coreMat.map = fadeTex;
  flame.add(fx(innerGeo, coreMat));
  flame.visible = false;

  // Gantry tower with an umbilical arm and a beacon.
  const tower = new THREE.Group();
  tower.position.set(-0.4, 0, -0.06);
  root.add(tower);
  const TH = 0.92;
  const half = 0.06;
  const struts: Array<[THREE.Vector3, THREE.Vector3, number]> = [];
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const corners: Array<[number, number]> = [
    [-half, -half],
    [half, -half],
    [half, half],
    [-half, half],
  ];
  for (const [x, z] of corners) struts.push([V(x, 0, z), V(x, TH, z), 0.016]);
  const levels = 8;
  for (let l = 1; l <= levels; l++) {
    const y = (l / levels) * TH;
    const y0 = ((l - 1) / levels) * TH;
    for (let c = 0; c < 4; c++) {
      const a = corners[c];
      const b = corners[(c + 1) % 4];
      struts.push([V(a[0], y, a[1]), V(b[0], y, b[1]), 0.01]);
    }
    const flip = l % 2 === 0 ? 1 : -1;
    struts.push([V(-half * flip, y0, half), V(half * flip, y, half), 0.007]);
    struts.push([V(-half * flip, y0, -half), V(half * flip, y, -half), 0.007]);
    struts.push([V(-half, y0, -half * flip), V(-half, y, half * flip), 0.007]);
  }
  const towerMat = std(mixc(P.dark, P.accent, 0.35), { rough: 0.45, metal: 0.75 });
  const lattice = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), towerMat, struts.length);
  struts.forEach(([a, b, t], i) => lattice.setMatrixAt(i, strutMatrix(a, b, t, m4)));
  lattice.castShadow = true;
  lattice.receiveShadow = true;
  tower.add(lattice);
  const deck = mesh(rounded(0.18, 0.02, 0.18, 0.005, 1), towerMat);
  deck.position.y = TH + 0.01;
  tower.add(deck);
  const pad = mesh(rounded(0.2, 0.025, 0.2, 0.006, 1), towerMat);
  pad.position.y = 0.0125;
  tower.add(pad);
  const beaconMat = glow(P.glow, 2.4);
  const beacon = mesh(new THREE.SphereGeometry(0.018, 16, 12), beaconMat, { cast: false });
  beacon.position.y = TH + 0.04;
  tower.add(beacon);
  const arm = mesh(rounded(0.2, 0.024, 0.04, 0.006, 1), towerMat);
  arm.position.set(0.16, 0.62, 0.06);
  tower.add(arm);
  const hose = mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(0.25, 0.61, 0.06), V(0.27, 0.55, 0.06), V(0.27, 0.5, 0.06)]), 16, 0.008, 8, false), darkMetal);
  tower.add(hose);

  // Steam curling from the pit.
  const nPuff = q ? 12 : 8;
  const puffs = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), beam(0xffffff, 1), nPuff);
  puffs.frustumCulled = false;
  puffs.castShadow = false;
  puffs.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const steamC = mixc(WHITE, P.glow, 0.25);
  const pc = new THREE.Color(0, 0, 0);
  for (let i = 0; i < nPuff; i++) puffs.setColorAt(i, pc);
  root.add(puffs);

  const rumble = new Kick();
  let fe = 0;
  const pv = new THREE.Vector3();
  const sv = new THREE.Vector3();
  const qi = new THREE.Quaternion();
  return kitObject(root, {
    footprint: 0.34,
    height: BY + 0.87,
    anchors: {
      front: new THREE.Vector3(0, 0, 0.48),
      top: new THREE.Vector3(0, BY + 0.79, 0),
      handle: new THREE.Vector3(-0.4, 0.05, 0.08),
      focus: new THREE.Vector3(0, BY + 0.34, 0.13),
    },
    update(ctx) {
      const dt = ctx.dt;
      const mo = calm(ctx);
      const rm = Math.min(1.2, rumble.step(dt, 0.9));
      fe = damp(fe, ctx.focus, 3, dt);
      const gl = glowLevel(ctx, o.behavior);
      const shakeAmt = ctx.reduced ? rm * 0.3 : rm;
      rocket.position.x = (Math.sin(ctx.t * 53) * 0.004 + Math.sin(ctx.t * 71) * 0.003) * shakeAmt;
      rocket.position.z = (Math.sin(ctx.t * 61 + 1) * 0.004 + Math.sin(ctx.t * 47) * 0.002) * shakeAmt;
      rocket.position.y = BY + rm * 0.025 * (0.6 + 0.4 * Math.sin(ctx.t * 3)) + (o.behavior === "float" ? Math.sin(ctx.t * 0.8) * 0.01 * mo : 0);
      const thrust = 0.2 * fe + rm * 1.3 + ctx.audio * 0.3;
      flame.visible = thrust > 0.03;
      flame.scale.set(1 + rm * 0.3, Math.max(0.01, thrust * (0.9 + 0.1 * Math.sin(ctx.t * 40))), 1 + rm * 0.3);
      flameMat.opacity = Math.min(0.9, 0.35 + thrust * 0.4);
      coreMat.opacity = Math.min(1, 0.5 + thrust * 0.4);
      nozzleGlowMat.emissiveIntensity = 0.4 + thrust * 2.5;
      portMat.emissiveIntensity = 1.1 * gl;
      pitMat.emissiveIntensity = 0.3 + thrust;
      pitRingMat.emissiveIntensity = 1.2 * gl + rm;
      tipMat.emissiveIntensity = Math.sin(ctx.t * 3) > 0.6 ? 3 : 0.4;
      beaconMat.emissiveIntensity = Math.sin(ctx.t * 2.2 + 1) > 0.3 ? 2.6 * gl : 0.3;
      const steam = (0.3 + fe * 0.4 + rm * 1.2) * (ctx.reduced ? 0.6 : 1);
      for (let i = 0; i < nPuff; i++) {
        const age = (ctx.t * (0.3 + rm * 0.5) * mo + i / nPuff) % 1;
        const a = (i * 2.399) % TAU;
        const rad = 0.08 + age * (0.32 + rm * 0.2);
        const y = 0.03 + age * (0.16 + rm * 0.1) + Math.sin(age * 6 + i) * 0.01;
        const s = 0.025 + age * (0.08 + rm * 0.05);
        m4.compose(pv.set(Math.cos(a) * rad, y, Math.sin(a) * rad), qi, sv.set(s, s * 0.8, s));
        puffs.setMatrixAt(i, m4);
        pc.copy(steamC).multiplyScalar((1 - age) * Math.min(1, age * 5) * steam * 0.35);
        puffs.setColorAt(i, pc);
      }
      puffs.instanceMatrix.needsUpdate = true;
      if (puffs.instanceColor) puffs.instanceColor.needsUpdate = true;
    },
    poke(action: ActionKind, strength: number) {
      rumble.hit(action === "celebrate" || action === "operate" || action === "jump" ? Math.max(0.8, strength) : strength * 0.35);
    },
  });
}

// ---------------------------------------------------------------------------
// building — by seed, either a stepped art-deco tower or a modern glass house.
// Windows light up floor by floor with progress.
// ---------------------------------------------------------------------------

/** Window grid: `lit` = emissive mask (white panes on black), else the facade. Same seed → same layout. */
function windowDraw(seed: number, cols: number, rows: number, lit: boolean, stone: string, pane: string, pier: string) {
  return (g: CanvasRenderingContext2D, w: number, h: number) => {
    const rr = rng(seed);
    g.fillStyle = lit ? "#000" : stone;
    g.fillRect(0, 0, w, h);
    const cw = w / cols;
    const rh = h / rows;
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const b = rr();
        const v = rr();
        const x = i * cw + cw * 0.2;
        const y = j * rh + rh * 0.18;
        const ww = cw * 0.6;
        const hh = rh * 0.62;
        if (lit) {
          g.fillStyle = `rgba(255,255,255,${b < 0.2 ? 0.06 : 0.55 + v * 0.45})`;
          g.fillRect(x, y, ww, hh);
        } else {
          g.fillStyle = pane;
          g.fillRect(x, y, ww, hh);
          g.fillStyle = pier;
          g.fillRect(x, y + hh * 0.48, ww, Math.max(1, hh * 0.05));
        }
      }
    }
    if (!lit) {
      g.fillStyle = pier;
      for (let i = 0; i <= cols; i++) g.fillRect(i * cw - cw * 0.06, 0, cw * 0.12, h);
    }
  };
}

function buildBuilding(o: BuildOptions): KitObject {
  const r = rng(o.seed);
  return r() < 0.5 ? buildDecoTower(o, r) : buildGlassHouse(o, r);
}

function buildDecoTower(o: BuildOptions, r: () => number): KitObject {
  const P = o.palette;
  const root = new THREE.Group();
  const stone = css(mixc(P.base, WHITE, 0.2));
  const pane = css(mixc(P.dark, P.glow, 0.12));
  const pier = css(mixc(P.base, WHITE, 0.45));
  const roofMat = lacquer(mixc(P.dark, P.base, 0.35), 0.4);
  const trimMat = metal(mixc(P.accent, BRASS, 0.4), 0.25);
  const plinth = mesh(rounded(0.62, 0.05, 0.54, 0.01, 2), std(mixc(P.dark, P.base, 0.4), { rough: 0.6 }));
  plinth.position.y = 0.025;
  root.add(plinth);
  const tiers = [
    { w: 0.5, d: 0.42, h: 0.32 },
    { w: 0.4, d: 0.34, h: 0.22 },
    { w: 0.3, d: 0.26, h: 0.14 },
    { w: 0.2, d: 0.18, h: 0.09 },
  ];
  const tierMats: THREE.MeshStandardMaterial[] = [];
  const stripMats: THREE.MeshStandardMaterial[] = [];
  let y = 0.05;
  tiers.forEach((t, i) => {
    const cols = Math.max(3, Math.round(t.w / 0.04));
    const rows = Math.max(2, Math.round(t.h / 0.045));
    const tw = cols * 24;
    const th = rows * 32;
    const seed = (o.seed + i * 0.137) % 1;
    const facade = canvasTexture(tw, th, windowDraw(seed, cols, rows, false, stone, pane, pier));
    const litTex = canvasTexture(tw, th, windowDraw(seed, cols, rows, true, stone, pane, pier));
    const side = std(0xffffff, { map: facade, rough: 0.45, metal: 0.15, emissive: P.glow, emissiveIntensity: 0.1 });
    side.emissiveMap = litTex;
    tierMats.push(side);
    const box = mesh(rounded(t.w, t.h, t.d, 0.012, 2), [side, side, roofMat, roofMat, side, side]);
    box.position.y = y + t.h / 2;
    root.add(box);
    const sm = glow(P.glow, 0.4);
    stripMats.push(sm);
    const strip = mesh(rounded(t.w + 0.014, 0.008, t.d + 0.014, 0.003, 1), sm, { cast: false });
    strip.position.y = y + t.h - 0.004;
    root.add(strip);
    const band = mesh(rounded(t.w + 0.02, 0.01, t.d + 0.02, 0.004, 1), trimMat);
    band.position.y = y + t.h + 0.005;
    root.add(band);
    if (i < 2) {
      const pg = rounded(0.03, t.h + 0.02, 0.03, 0.008, 1);
      for (const [sx, sz] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ]) {
        const p = mesh(pg, trimMat);
        p.position.set((sx * t.w) / 2, y + t.h / 2, (sz * t.d) / 2);
        root.add(p);
      }
    }
    y += t.h + 0.01;
  });
  // Entrance.
  const doorMat = glow(mixc(P.glow, WHITE, 0.3), 1.2);
  const door = mesh(new THREE.PlaneGeometry(0.09, 0.1), doorMat, { cast: false });
  door.position.set(0, 0.1, tiers[0].d / 2 + 0.002);
  root.add(door);
  const canopy = mesh(rounded(0.16, 0.012, 0.06, 0.004, 1), trimMat);
  canopy.position.set(0, 0.16, tiers[0].d / 2 + 0.03);
  root.add(canopy);
  if (o.label) {
    const lp = labelPlane(o.label, 0.3, 0.04, css(mixc(P.accent, WHITE, 0.4)), P.glow);
    lp.position.set(0, 0.2, tiers[0].d / 2 + 0.004);
    root.add(lp);
  }
  // Spire, antennas, beacon.
  const spireGeo = new THREE.ConeGeometry(0.075, 0.18, 4);
  spireGeo.rotateY(Math.PI / 4);
  const spire = mesh(spireGeo, lacquer(P.accent, 0.25));
  spire.position.y = y + 0.09;
  root.add(spire);
  for (let i = 0; i < 3; i++) {
    const ringM = mesh(new THREE.TorusGeometry(0.06 - i * 0.017, 0.004, 6, 24), trimMat, { cast: false });
    ringM.rotation.x = Math.PI / 2;
    ringM.position.y = y + 0.03 + i * 0.045;
    root.add(ringM);
  }
  const needle = mesh(new THREE.CylinderGeometry(0.003, 0.005, 0.12, 8), trimMat, { cast: false });
  needle.position.y = y + 0.24;
  root.add(needle);
  const beaconMat = glow(P.glow, 2.4);
  const beaconTop = mesh(new THREE.SphereGeometry(0.011, 12, 8), beaconMat, { cast: false });
  beaconTop.position.y = y + 0.305;
  root.add(beaconTop);
  const y2 = 0.05 + tiers[0].h + tiers[1].h + 0.02;
  for (const s of [-1, 1]) {
    const ant = mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.08 + r() * 0.05, 6), trimMat, { cast: false });
    ant.position.set((s * tiers[2].w) / 2 - s * 0.02, y2 + tiers[2].h + 0.06, -tiers[2].d / 2 + 0.03);
    root.add(ant);
  }
  const height = y + 0.32;

  const kick = new Kick();
  let level = 0;
  let fe = 0;
  return kitObject(root, {
    footprint: 0.36,
    height,
    anchors: {
      front: new THREE.Vector3(0, 0, 0.45),
      top: new THREE.Vector3(0, y, 0),
      handle: new THREE.Vector3(0, 0.1, tiers[0].d / 2),
      focus: new THREE.Vector3(0, 0.4, tiers[0].d / 2),
    },
    update(ctx) {
      const k = kick.step(ctx.dt, 1.5);
      fe = damp(fe, ctx.focus, 3, ctx.dt);
      const gl = glowLevel(ctx, o.behavior);
      const idle = o.behavior === "glow" ? 0.6 : 0.18;
      level = damp(level, clamp01(Math.max(ctx.progress, idle + fe * 0.6) + k * 0.3), 2, ctx.dt);
      const n = tierMats.length;
      for (let i = 0; i < n; i++) {
        const lit = clamp01(level * (n + 0.5) - i);
        tierMats[i].emissiveIntensity = 0.05 + lit * 1.25 * gl;
        stripMats[i].emissiveIntensity = 0.15 + lit * 1.4 * gl;
      }
      doorMat.emissiveIntensity = 1.1 * gl;
      beaconMat.emissiveIntensity = Math.sin(ctx.t * 2.4) > 0.4 ? 2.8 * gl : 0.4;
    },
    poke(_action: ActionKind, strength: number) {
      kick.hit(strength);
    },
  });
}

function buildGlassHouse(o: BuildOptions, r: () => number): KitObject {
  const P = o.palette;
  const root = new THREE.Group();
  const stoneMat = std(mixc(P.dark, P.base, 0.45), { rough: 0.6 });
  const slabMat = lacquer(mixc(P.dark, P.base, 0.25), 0.35);
  const wallMat = lacquer(mixc(P.base, WHITE, 0.55), 0.3);
  const frameMat = metal(mixc(P.dark, P.accent, 0.3), 0.35);
  const glassMat = glass(mixc(WHITE, P.glow, 0.2), 0.22);
  const podium = mesh(rounded(0.94, 0.04, 0.72, 0.01, 2), stoneMat);
  podium.position.y = 0.02;
  root.add(podium);

  const interiorTex = (seed: number) =>
    canvasTexture(256, 128, (g, w, h) => {
      const rr = rng(seed);
      const gr = g.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, "#ffffff");
      gr.addColorStop(1, "#8a8a8a");
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
      g.fillStyle = "rgba(0,0,0,0.75)";
      for (let i = 0; i < 6; i++) {
        const x = rr() * w;
        const kind = rr();
        if (kind < 0.33) g.fillRect(x, h * 0.55, 30 + rr() * 30, h * 0.45);
        else if (kind < 0.66) {
          g.beginPath();
          g.ellipse(x, h * 0.6, 14, 26, 0, 0, TAU);
          g.fill();
          g.fillRect(x - 2, h * 0.6, 4, h * 0.4);
        } else g.fillRect(x, h * 0.25, 8, h * 0.75);
      }
    });
  const lightMats: THREE.MeshStandardMaterial[] = [];
  const room = (w: number, h: number, d: number, x: number, y: number, z: number, seed: number) => {
    const tex = interiorTex(seed);
    const m = std(mixc(P.dark, P.base, 0.3), { rough: 0.8, emissive: mixc(P.glow, WHITE, 0.25), emissiveIntensity: 0.2 });
    m.emissiveMap = tex;
    lightMats.push(m);
    const inner = mesh(rounded(w - 0.02, h - 0.02, d - 0.02, 0.004, 1), m, { cast: false });
    inner.position.set(x, y, z);
    root.add(inner);
    const shell = mesh(rounded(w, h, d, 0.006, 1), glassMat, { cast: false, receive: false });
    shell.position.set(x, y, z);
    root.add(shell);
    // Mullions on front/back and sides.
    const bars: Array<[number, number, number, number, number, number]> = [];
    const nxb = Math.max(2, Math.round(w / 0.1));
    const nzb = Math.max(2, Math.round(d / 0.1));
    for (let i = 0; i <= nxb; i++) {
      const bx = x - w / 2 + (i / nxb) * w;
      bars.push([bx, y, z + d / 2, 0.008, h, 0.008]);
      bars.push([bx, y, z - d / 2, 0.008, h, 0.008]);
    }
    for (let i = 1; i < nzb; i++) {
      const bz = z - d / 2 + (i / nzb) * d;
      bars.push([x + w / 2, y, bz, 0.008, h, 0.008]);
      bars.push([x - w / 2, y, bz, 0.008, h, 0.008]);
    }
    for (const yy of [y - h / 2, y + h / 2]) {
      bars.push([x, yy, z + d / 2, w, 0.01, 0.01]);
      bars.push([x, yy, z - d / 2, w, 0.01, 0.01]);
      bars.push([x + w / 2, yy, z, 0.01, 0.01, d]);
      bars.push([x - w / 2, yy, z, 0.01, 0.01, d]);
    }
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), frameMat, bars.length);
    const m4 = new THREE.Matrix4();
    bars.forEach(([bx, by, bz, sw, sh, sd], i) => im.setMatrixAt(i, m4.makeScale(sw, sh, sd).setPosition(bx, by, bz)));
    im.castShadow = true;
    root.add(im);
  };
  // Level 1: glass living box.
  room(0.62, 0.3, 0.42, -0.06, 0.04 + 0.15, 0.04, o.seed + 0.1);
  const slab1 = mesh(rounded(0.72, 0.022, 0.52, 0.006, 1), slabMat);
  slab1.position.set(0.02, 0.351, 0.02);
  root.add(slab1);
  // Level 2: solid cantilever with a ribbon window.
  const L2 = mesh(rounded(0.66, 0.24, 0.4, 0.02, 2), wallMat);
  L2.position.set(0.12, 0.362 + 0.12, -0.04);
  root.add(L2);
  const ribbonTex = canvasTexture(512, 64, (g, w, h) => {
    g.fillStyle = "#fff";
    g.fillRect(0, 0, w, h);
    g.fillStyle = "#222";
    for (let x = 0; x < w; x += 40) g.fillRect(x, 0, 4, h);
    g.fillRect(0, 0, w, 4);
    g.fillRect(0, h - 4, w, 4);
  });
  const ribbonMat = std(mixc(P.dark, P.glow, 0.2), { map: ribbonTex, emissive: mixc(P.glow, WHITE, 0.25), emissiveIntensity: 0.2, rough: 0.2 });
  ribbonMat.emissiveMap = ribbonTex;
  lightMats.push(ribbonMat);
  const ribbon = mesh(new THREE.PlaneGeometry(0.58, 0.075), ribbonMat, { cast: false });
  ribbon.position.set(0.12, 0.49, -0.04 + 0.2 + 0.0015);
  root.add(ribbon);
  const ribbonSide = mesh(new THREE.PlaneGeometry(0.32, 0.075), ribbonMat, { cast: false });
  ribbonSide.rotation.y = Math.PI / 2;
  ribbonSide.position.set(0.12 + 0.33 + 0.0015, 0.49, -0.04);
  root.add(ribbonSide);
  const column = mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.31, 12), frameMat);
  column.position.set(0.42, 0.04 + 0.155, 0.12);
  root.add(column);
  // Level 3: a glass study on the roof, with a terrace rail.
  room(0.34, 0.2, 0.3, -0.08, 0.602 + 0.1, -0.04, o.seed + 0.3);
  const roof = mesh(rounded(0.46, 0.025, 0.42, 0.006, 1), slabMat);
  roof.position.set(-0.08, 0.815, -0.04);
  root.add(roof);
  const rail = mesh(new THREE.PlaneGeometry(0.62, 0.05), glassMat, { cast: false, receive: false });
  rail.position.set(0.12, 0.627, 0.158);
  root.add(rail);
  // Pool.
  const rim = mesh(rounded(0.3, 0.02, 0.16, 0.006, 1), stoneMat);
  rim.position.set(0.28, 0.045, 0.27);
  root.add(rim);
  const waterMat = std(mixc(P.glow, P.dark, 0.5), { rough: 0.05, metal: 0.3, emissive: P.glow, emissiveIntensity: 0.3 });
  const water = mesh(new THREE.PlaneGeometry(0.27, 0.13), waterMat, { cast: false });
  water.rotation.x = -Math.PI / 2;
  water.position.set(0.28, 0.0555, 0.27);
  root.add(water);
  if (o.label) {
    const lp = labelPlane(o.label, 0.3, 0.04, css(mixc(P.dark, P.base, 0.3)));
    lp.position.set(0.12, 0.4, -0.04 + 0.2 + 0.002);
    root.add(lp);
  }
  // Rooftop lights.
  const nLamp = 3 + Math.floor(r() * 3);
  const lampMat = glow(P.glow, 1.6);
  for (let i = 0; i < nLamp; i++) {
    const lamp = mesh(new THREE.SphereGeometry(0.008, 10, 8), lampMat, { cast: false });
    lamp.position.set(-0.2 + (i / Math.max(1, nLamp - 1)) * 0.6, 0.0475, 0.345);
    root.add(lamp);
  }

  const kick = new Kick();
  let level = 0;
  let fe = 0;
  return kitObject(root, {
    footprint: 0.45,
    height: 0.83,
    anchors: {
      front: new THREE.Vector3(-0.06, 0, 0.5),
      top: new THREE.Vector3(0.3, 0.602, 0.05),
      handle: new THREE.Vector3(-0.06, 0.15, 0.25),
      focus: new THREE.Vector3(-0.06, 0.2, 0.25),
    },
    update(ctx) {
      const k = kick.step(ctx.dt, 1.5);
      fe = damp(fe, ctx.focus, 3, ctx.dt);
      const gl = glowLevel(ctx, o.behavior);
      const idle = o.behavior === "glow" ? 0.6 : 0.2;
      level = damp(level, clamp01(Math.max(ctx.progress, idle + fe * 0.6) + k * 0.3), 2, ctx.dt);
      const n = lightMats.length;
      for (let i = 0; i < n; i++) {
        const lit = clamp01(level * (n + 0.5) - i);
        lightMats[i].emissiveIntensity = 0.06 + lit * 1.3 * gl;
      }
      waterMat.emissiveIntensity = 0.2 + 0.2 * gl + 0.05 * Math.sin(ctx.t * 1.3);
      lampMat.emissiveIntensity = 1.2 * gl;
    },
    poke(_action: ActionKind, strength: number) {
      kick.hit(strength);
    },
  });
}

// ---------------------------------------------------------------------------
// custom — a parametric sculpture on a plinth, shaped by o.shape. This stands
// in for anything the kit has no model for, so every shape is composed to look
// deliberate: lacquer body, metal trims, light where it matters.
// ---------------------------------------------------------------------------

interface SculptMats {
  body: THREE.MeshPhysicalMaterial;
  second: THREE.MeshPhysicalMaterial;
  trim: THREE.MeshStandardMaterial;
  light: THREE.MeshStandardMaterial;
  haze: THREE.MeshBasicMaterial;
}

interface Sculpt {
  group: THREE.Group;
  top: number;
  update(ctx: KitContext, fe: number, k: number): void;
}

const PLINTH = 0.09;

function sculptRing(o: BuildOptions, M: SculptMats): Sculpt {
  const g = new THREE.Group();
  const R = 0.33;
  const tube = 0.042;
  const cy = PLINTH + 0.07 + R + tube;
  const ring = mesh(new THREE.TorusGeometry(R, tube, segs(o, 20), segs(o, 96)), M.body);
  ring.position.y = cy;
  g.add(ring);
  const saddle = mesh(rounded(0.13, 0.075, 0.11, 0.015, 2), M.trim);
  saddle.position.y = PLINTH + 0.0375;
  g.add(saddle);
  const inner = new THREE.Group();
  inner.position.y = cy;
  inner.rotation.x = 0.3;
  g.add(inner);
  inner.add(mesh(new THREE.TorusGeometry(R * 0.8, 0.007, 6, segs(o, 96)), M.light, { cast: false }));
  const orb = mesh(new THREE.SphereGeometry(0.06, segs(o, 32), segs(o, 24)), M.light, { cast: false });
  orb.position.y = cy;
  g.add(orb);
  const halo = fx(new THREE.SphereGeometry(0.1, 24, 16), M.haze);
  halo.position.y = cy;
  g.add(halo);
  const NB = 10;
  const beads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.013, 12, 8), M.light, NB);
  beads.frustumCulled = false;
  beads.castShadow = false;
  beads.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  g.add(beads);
  const m4 = new THREE.Matrix4();
  return {
    group: g,
    top: cy + R + tube,
    update(ctx, fe, k) {
      const mo = calm(ctx);
      inner.rotation.y += ctx.dt * (0.6 + fe + k * 3) * mo;
      const s = 1 + 0.12 * Math.sin(ctx.t * 2 * mo) + fe * 0.2 + k * 0.3;
      orb.scale.setScalar(s);
      halo.scale.setScalar(s);
      for (let i = 0; i < NB; i++) {
        const a = ctx.t * 0.5 * mo * (1 + k) + (i * TAU) / NB;
        const side = i % 2 === 0 ? 1 : -1;
        beads.setMatrixAt(i, m4.makeTranslation(Math.cos(a) * R, cy + Math.sin(a) * R, side * (tube + 0.012)));
      }
      beads.instanceMatrix.needsUpdate = true;
    },
  };
}

function sculptSpire(o: BuildOptions, M: SculptMats): Sculpt {
  const g = new THREE.Group();
  const H = 0.82;
  const prof = (v: number) => 0.13 * Math.pow(1 - v, 0.85) + 0.004;
  const geo = new ParametricGeometry(
    (u, v, t) => {
      const th = u * TAU + v * 1.8;
      const rad = prof(v) * (1 + 0.18 * Math.cos(6 * u * TAU));
      t.set(Math.cos(th) * rad, PLINTH + v * H, Math.sin(th) * rad);
    },
    segs(o, 64),
    segs(o, 36),
  );
  g.add(mesh(geo, M.body));
  for (const u0 of [0, 0.5]) {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 40; i++) {
      const v = (i / 40) * 0.96;
      const th = u0 * TAU + v * 1.8;
      const rad = prof(v) * 1.18 + 0.002;
      pts.push(new THREE.Vector3(Math.cos(th) * rad, PLINTH + v * H, Math.sin(th) * rad));
    }
    g.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 80, 0.003, 5, false), M.light, { cast: false }));
  }
  const rings: THREE.Group[] = [];
  [0.22, 0.45, 0.66].forEach((v, i) => {
    const rg = new THREE.Group();
    rg.position.y = PLINTH + v * H;
    rg.rotation.x = 0.25 * (i % 2 === 0 ? 1 : -1);
    rg.add(mesh(new THREE.TorusGeometry(prof(v) + 0.07, 0.005, 6, segs(o, 48)), M.trim));
    g.add(rg);
    rings.push(rg);
  });
  const tip = mesh(new THREE.SphereGeometry(0.03, 24, 16), M.light, { cast: false });
  tip.position.y = PLINTH + H + 0.04;
  g.add(tip);
  const halo = fx(new THREE.SphereGeometry(0.06, 20, 14), M.haze);
  halo.position.copy(tip.position);
  g.add(halo);
  return {
    group: g,
    top: PLINTH + H + 0.07,
    update(ctx, fe, k) {
      const mo = calm(ctx);
      for (let i = 0; i < rings.length; i++) {
        rings[i].rotation.y += ctx.dt * (0.3 + i * 0.15) * mo * (i % 2 === 0 ? 1 : -1) * (1 + k * 3);
        rings[i].position.y = PLINTH + [0.22, 0.45, 0.66][i] * H + Math.sin(ctx.t * 0.9 * mo + i * 2) * 0.012;
      }
      tip.position.y = PLINTH + H + 0.04 + Math.sin(ctx.t * 1.2 * mo) * 0.01;
      halo.position.y = tip.position.y;
      halo.scale.setScalar(1 + fe * 0.5 + k * 0.5);
    },
  };
}

function sculptArch(o: BuildOptions, M: SculptMats): Sculpt {
  const g = new THREE.Group();
  const SPAN = 0.24;
  const AH = 0.8;
  const pts: THREE.Vector3[] = [];
  const inner: THREE.Vector3[] = [];
  for (let i = 0; i <= 24; i++) {
    const s = i / 24;
    const x = (s * 2 - 1) * SPAN;
    const y = AH * (1 - Math.pow(Math.abs(s * 2 - 1), 2.2));
    pts.push(new THREE.Vector3(x, PLINTH + y, 0));
    inner.push(new THREE.Vector3(x * 0.72, PLINTH + 0.02 + y * 0.86, 0));
  }
  g.add(mesh(taperTube(new THREE.CatmullRomCurve3(pts), segs(o, 96), segs(o, 20), 0.045, (u) => 1.3 - 0.6 * Math.sin(Math.PI * u)), M.body));
  g.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(inner), segs(o, 96), 0.005, 6, false), M.light, { cast: false }));
  for (const s of [-1, 1]) {
    const foot = mesh(rounded(0.1, 0.05, 0.1, 0.012, 2), M.trim);
    foot.position.set(s * SPAN, PLINTH + 0.025, 0);
    g.add(foot);
  }
  const key = mesh(rounded(0.06, 0.08, 0.11, 0.01, 2), M.trim);
  key.position.y = PLINTH + AH;
  g.add(key);
  const orbY = PLINTH + 0.42;
  const orb = mesh(new THREE.SphereGeometry(0.055, segs(o, 32), segs(o, 24)), M.light, { cast: false });
  orb.position.y = orbY;
  g.add(orb);
  const halo = fx(new THREE.SphereGeometry(0.1, 24, 16), M.haze);
  halo.position.y = orbY;
  g.add(halo);
  const tether = fx(new THREE.CylinderGeometry(0.0015, 0.0015, 1, 6).translate(0, 0.5, 0), M.haze);
  g.add(tether);
  return {
    group: g,
    top: PLINTH + AH + 0.05,
    update(ctx, fe, k) {
      const y = orbY + Math.sin(ctx.t * 0.9 * calm(ctx)) * 0.03 + k * 0.03 * Math.sin(ctx.t * 8);
      orb.position.y = y;
      halo.position.y = y;
      halo.scale.setScalar(1 + fe * 0.6 + k * 0.4);
      tether.position.y = y + 0.055;
      tether.scale.y = Math.max(0.001, PLINTH + AH - 0.04 - (y + 0.055));
    },
  };
}

function sculptSphere(o: BuildOptions, M: SculptMats): Sculpt {
  const g = new THREE.Group();
  const R = 0.22;
  const cy = PLINTH + 0.12 + R;
  const cradle = mesh(
    lathe(
      [
        [0.09, 0],
        [0.1, 0.02],
        [0.06, 0.06],
        [0.07, 0.1],
        [0.1, 0.125],
      ],
      segs(o, 48),
      14,
    ),
    M.trim,
  );
  cradle.position.y = PLINTH;
  g.add(cradle);
  const core = new THREE.Group();
  core.position.y = cy;
  g.add(core);
  const topH = new THREE.Group();
  const botH = new THREE.Group();
  core.add(topH, botH);
  topH.add(mesh(new THREE.SphereGeometry(R, segs(o, 48), segs(o, 16), 0, TAU, 0, Math.PI / 2), M.body));
  botH.add(mesh(new THREE.SphereGeometry(R, segs(o, 48), segs(o, 16), 0, TAU, Math.PI / 2, Math.PI / 2), M.body));
  const capGeo = new THREE.CircleGeometry(R, segs(o, 64));
  const capTop = mesh(capGeo, M.second, { cast: false });
  capTop.rotation.x = Math.PI / 2;
  topH.add(capTop);
  const capBot = mesh(capGeo, M.second, { cast: false });
  capBot.rotation.x = -Math.PI / 2;
  botH.add(capBot);
  const seam = mesh(new THREE.CylinderGeometry(R * 0.94, R * 0.94, 1, segs(o, 64)), M.light, { cast: false });
  core.add(seam);
  const rings: THREE.Group[] = [];
  [0.3, 0.33, 0.36].forEach((rad, i) => {
    const rg = new THREE.Group();
    rg.position.y = cy;
    rg.rotation.set(0.5 + i * 0.6, i * 1.1, 0.3 * i);
    const spinner = new THREE.Group();
    rg.add(spinner);
    spinner.add(mesh(new THREE.TorusGeometry(rad, 0.005, 6, segs(o, 96)), M.trim));
    const bead = mesh(new THREE.SphereGeometry(0.012, 12, 8), M.light, { cast: false });
    bead.position.x = rad;
    spinner.add(bead);
    g.add(rg);
    rings.push(spinner);
  });
  let gap = 0.02;
  return {
    group: g,
    top: cy + 0.37,
    update(ctx, fe, k) {
      const mo = calm(ctx);
      gap = damp(gap, 0.018 + fe * 0.05 + Math.min(1, k) * 0.05, 4, ctx.dt);
      topH.position.y = gap / 2;
      botH.position.y = -gap / 2;
      seam.scale.y = gap;
      core.rotation.y += ctx.dt * 0.15 * mo;
      for (let i = 0; i < rings.length; i++) rings[i].rotation.z += ctx.dt * (0.25 + i * 0.12) * mo * (i % 2 ? -1 : 1) * (1 + k * 2);
    },
  };
}

function sculptHelix(o: BuildOptions, M: SculptMats): Sculpt {
  const g = new THREE.Group();
  const spin = new THREE.Group();
  g.add(spin);
  const H = 0.78;
  const R = 0.15;
  const TURNS = 1.6;
  const Y0 = PLINTH + 0.04;
  const band = new THREE.Shape();
  const bw = 0.035;
  const bt = 0.008;
  band.moveTo(-bw, -bt);
  band.lineTo(bw, -bt);
  band.quadraticCurveTo(bw + bt, 0, bw, bt);
  band.lineTo(-bw, bt);
  band.quadraticCurveTo(-bw - bt, 0, -bw, -bt);
  for (const [phase, mat] of [
    [0, M.body],
    [Math.PI, M.second],
  ] as const) {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 64; i++) {
      const v = i / 64;
      const th = v * TURNS * TAU + phase;
      pts.push(new THREE.Vector3(Math.cos(th) * R, Y0 + v * H, Math.sin(th) * R));
    }
    const geo = new THREE.ExtrudeGeometry(band, { steps: segs(o, 110), curveSegments: 3, bevelEnabled: false, extrudePath: new THREE.CatmullRomCurve3(pts) });
    spin.add(mesh(geo, mat));
  }
  const K = 13;
  const rungs = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 8, 1, true), M.light, K);
  const nodes = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.014, 1), M.trim, K * 2);
  const m4 = new THREE.Matrix4();
  for (let k = 0; k < K; k++) {
    const v = (k + 0.5) / K;
    const th = v * TURNS * TAU;
    const y = Y0 + v * H;
    const a = new THREE.Vector3(Math.cos(th) * (R - 0.02), y, Math.sin(th) * (R - 0.02));
    const b = new THREE.Vector3(Math.cos(th + Math.PI) * (R - 0.02), y, Math.sin(th + Math.PI) * (R - 0.02));
    rungs.setMatrixAt(k, strutMatrix(a, b, 0.006, m4));
    nodes.setMatrixAt(k * 2, m4.makeTranslation(a.x, a.y, a.z));
    nodes.setMatrixAt(k * 2 + 1, m4.makeTranslation(b.x, b.y, b.z));
  }
  rungs.castShadow = false;
  spin.add(rungs, nodes);
  const axis = fx(new THREE.CylinderGeometry(0.01, 0.01, H, 8, 1, true), M.haze);
  axis.position.y = Y0 + H / 2;
  g.add(axis);
  return {
    group: g,
    top: Y0 + H + 0.04,
    update(ctx, fe, k) {
      spin.rotation.y += ctx.dt * (0.25 + fe * 0.4 + k * 2) * calm(ctx);
    },
  };
}

function sculptStack(o: BuildOptions, M: SculptMats, r: () => number): Sculpt {
  const g = new THREE.Group();
  const sizes = [0.2, 0.17, 0.145, 0.12, 0.1, 0.08];
  const mats = [M.body, M.second, M.body, M.second, M.body, M.second];
  const stones: THREE.Group[] = [];
  let y = PLINTH;
  const geo = new THREE.SphereGeometry(1, segs(o, 36), segs(o, 18));
  sizes.forEach((rad, i) => {
    const sg = new THREE.Group();
    const hh = rad * 0.42;
    sg.position.set((r() - 0.5) * 0.03, y + hh, (r() - 0.5) * 0.03);
    const st = mesh(geo, mats[i]);
    st.scale.set(rad, hh, rad * (0.9 + r() * 0.15));
    st.rotation.y = r() * TAU;
    sg.add(st);
    if (i > 0) {
      const seam = mesh(new THREE.TorusGeometry(rad * 0.55, 0.004, 4, segs(o, 40)), M.light, { cast: false });
      seam.rotation.x = Math.PI / 2;
      seam.position.y = -hh * 0.92;
      sg.add(seam);
    }
    g.add(sg);
    stones.push(sg);
    y += hh * 2 - 0.004;
  });
  const orbY = y + 0.07;
  const orb = mesh(new THREE.SphereGeometry(0.035, 24, 16), M.light, { cast: false });
  orb.position.y = orbY;
  g.add(orb);
  const halo = fx(new THREE.SphereGeometry(0.07, 20, 14), M.haze);
  halo.position.y = orbY;
  g.add(halo);
  return {
    group: g,
    top: orbY + 0.05,
    update(ctx, fe, k) {
      const mo = calm(ctx);
      for (let i = 0; i < stones.length; i++) {
        stones[i].rotation.z = Math.sin(ctx.t * 0.6 * mo + i) * 0.008 * i * mo + Math.sin(ctx.t * 10 + i) * k * 0.01 * i;
        stones[i].rotation.y += ctx.dt * 0.05 * mo * (i % 2 ? 1 : -1);
      }
      const yy = orbY + Math.sin(ctx.t * 1.1 * mo) * 0.015;
      orb.position.y = yy;
      halo.position.y = yy;
      halo.scale.setScalar(1 + fe * 0.6 + k * 0.4);
    },
  };
}

function sculptCluster(o: BuildOptions, M: SculptMats, r: () => number): Sculpt {
  const g = new THREE.Group();
  const cy = 0.52;
  g.add(mesh(new THREE.SphereGeometry(0.09, segs(o, 32), segs(o, 24)), M.light, { cast: false }).translateY(cy));
  const shell = mesh(new THREE.SphereGeometry(0.125, segs(o, 48), segs(o, 32)), glass(mixc(WHITE, M.light.emissive, 0.3), 0.25), { cast: false, receive: false });
  shell.position.y = cy;
  g.add(shell);
  const stem = fx(new THREE.CylinderGeometry(0.008, 0.012, cy - 0.125 - PLINTH, 8, 1, true).translate(0, (cy - 0.125 + PLINTH) / 2, 0), M.haze);
  g.add(stem);
  const planes = [
    { r: 0.2, inc: 0.3, node: 0 },
    { r: 0.28, inc: -0.6, node: 1.2 },
    { r: 0.36, inc: 1.0, node: 2.3 },
  ];
  for (const p of planes) {
    const t = new THREE.Group();
    t.position.y = cy;
    t.rotation.set(p.inc, p.node, 0);
    const path = fx(new THREE.TorusGeometry(p.r, 0.0012, 4, segs(o, 128)), M.haze);
    path.rotation.x = Math.PI / 2;
    t.add(path);
    g.add(t);
  }
  const K = 16;
  const balls = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 2), std(0xffffff, { rough: 0.25, metal: 0.4 }), K);
  balls.frustumCulled = false;
  balls.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const plane = new Uint8Array(K);
  const phase = new Float32Array(K);
  const speed = new Float32Array(K);
  const size = new Float32Array(K);
  const cols = [M.body.color, M.second.color, M.trim.color];
  for (let i = 0; i < K; i++) {
    plane[i] = i % 3;
    phase[i] = r() * TAU;
    speed[i] = (0.25 + r() * 0.35) / (1 + plane[i] * 0.4);
    size[i] = 0.018 + r() * 0.035;
    balls.setColorAt(i, cols[i % cols.length]);
  }
  g.add(balls);
  const m4 = new THREE.Matrix4();
  const pv = new THREE.Vector3();
  const sv = new THREE.Vector3();
  const qi = new THREE.Quaternion();
  return {
    group: g,
    top: cy + 0.42,
    update(ctx, fe, k) {
      const mo = calm(ctx) * (1 + fe * 0.5 + k * 2);
      for (let i = 0; i < K; i++) {
        const p = planes[plane[i]];
        const a = phase[i] + ctx.t * speed[i] * mo;
        const x1 = Math.cos(a) * p.r;
        const z1 = Math.sin(a) * p.r;
        const y2 = z1 * Math.sin(p.inc);
        const z2 = z1 * Math.cos(p.inc);
        const x3 = x1 * Math.cos(p.node) + z2 * Math.sin(p.node);
        const z3 = -x1 * Math.sin(p.node) + z2 * Math.cos(p.node);
        const s = size[i];
        m4.compose(pv.set(x3, cy + y2, z3), qi, sv.set(s, s, s));
        balls.setMatrixAt(i, m4);
      }
      balls.instanceMatrix.needsUpdate = true;
    },
  };
}

function sculptWave(o: BuildOptions, M: SculptMats): Sculpt {
  const g = new THREE.Group();
  const W = 0.6;
  const H = 0.7;
  const nx = segs(o, 48);
  const ny = segs(o, 20);
  const geo = new THREE.PlaneGeometry(W, H, nx, ny);
  const posA = geo.getAttribute("position") as THREE.BufferAttribute;
  const nrmA = geo.getAttribute("normal") as THREE.BufferAttribute;
  posA.setUsage(THREE.DynamicDrawUsage);
  nrmA.setUsage(THREE.DynamicDrawUsage);
  const pos = posA.array as Float32Array;
  const nrm = nrmA.array as Float32Array;
  const sheetMat = M.body.clone();
  sheetMat.side = THREE.DoubleSide;
  const sheet = mesh(geo, sheetMat);
  sheet.frustumCulled = false;
  g.add(sheet);
  const beads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.006, 8, 6), M.light, nx + 1);
  beads.frustumCulled = false;
  beads.castShadow = false;
  beads.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  g.add(beads);
  const foot = mesh(rounded(W + 0.04, 0.025, 0.06, 0.008, 2), M.trim);
  foot.position.y = PLINTH + 0.0125;
  g.add(foot);
  const Y0 = PLINTH + 0.02;
  const m4 = new THREE.Matrix4();
  const shape = (t: number, amp: number) => {
    for (let j = 0; j <= ny; j++) {
      const yr = 1 - j / ny;
      for (let i = 0; i <= nx; i++) {
        const u = i / nx;
        const x = (u - 0.5) * W;
        const z0 = 0.09 * Math.sin(u * TAU * 0.75 + 0.6) * (0.35 + 0.65 * yr);
        const z = z0 + amp * yr * (Math.sin(TAU * u * 1.5 - t * 1.2 + yr * 3) + 0.4 * Math.sin(t * 0.8 + u * 9));
        const k = (j * (nx + 1) + i) * 3;
        pos[k] = x;
        pos[k + 1] = Y0 + yr * H;
        pos[k + 2] = z;
      }
    }
    gridNormals(pos, nrm, nx, ny);
    posA.needsUpdate = true;
    nrmA.needsUpdate = true;
    for (let i = 0; i <= nx; i++) {
      const k = i * 3;
      beads.setMatrixAt(i, m4.makeTranslation(pos[k], pos[k + 1] + 0.004, pos[k + 2]));
    }
    beads.instanceMatrix.needsUpdate = true;
  };
  shape(0, 0.035);
  geo.computeBoundingSphere();
  let tt = 0;
  return {
    group: g,
    top: Y0 + H + 0.02,
    update(ctx, fe, k) {
      tt += ctx.dt * calm(ctx) * (1 + fe * 0.5 + k);
      shape(tt, (ctx.reduced ? 0.012 : 0.035) + k * 0.03 + ctx.audio * 0.015);
    },
  };
}

function sculptSpiral(o: BuildOptions, M: SculptMats): Sculpt {
  const g = new THREE.Group();
  const H = 0.78;
  const TURNS = 2.3;
  const Y0 = PLINTH + 0.01;
  const S = 240;
  const px = new Float32Array(S + 1);
  const py = new Float32Array(S + 1);
  const pz = new Float32Array(S + 1);
  const make = (phase: number, scale: number) => {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 120; i++) {
      const s = i / 120;
      const th = s * TURNS * TAU + phase;
      const rad = (0.27 * (1 - s) + 0.05) * scale;
      pts.push(new THREE.Vector3(Math.cos(th) * rad, Y0 + s * H, Math.sin(th) * rad));
    }
    return new THREE.CatmullRomCurve3(pts);
  };
  const main = make(0, 1);
  g.add(mesh(taperTube(main, segs(o, 160), segs(o, 12), 0.028, (u) => 1 - 0.6 * u), M.body));
  g.add(mesh(taperTube(make(Math.PI, 0.62), segs(o, 120), 6, 0.009, (u) => 1 - 0.5 * u), M.trim));
  const pt = new THREE.Vector3();
  for (let i = 0; i <= S; i++) {
    main.getPointAt(i / S, pt);
    px[i] = pt.x;
    py[i] = pt.y + 0.028 * (1 - 0.6 * (i / S)) + 0.008;
    pz[i] = pt.z;
  }
  const core = fx(new THREE.CylinderGeometry(0.01, 0.01, H, 8, 1, true), M.haze);
  core.position.y = Y0 + H / 2;
  g.add(core);
  const orbY = Y0 + H + 0.06;
  const orb = mesh(new THREE.SphereGeometry(0.045, 24, 16), M.light, { cast: false });
  orb.position.y = orbY;
  g.add(orb);
  const ring = mesh(new THREE.TorusGeometry(0.075, 0.004, 6, segs(o, 64)), M.trim, { cast: false });
  ring.position.y = orbY;
  g.add(ring);
  const NB = 10;
  const beads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.012, 12, 8), M.light, NB);
  beads.frustumCulled = false;
  beads.castShadow = false;
  beads.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  g.add(beads);
  const m4 = new THREE.Matrix4();
  return {
    group: g,
    top: orbY + 0.05,
    update(ctx, fe, k) {
      const mo = calm(ctx);
      for (let i = 0; i < NB; i++) {
        const f = ((ctx.t * 0.06 * mo * (1 + fe + k * 2) + i / NB) % 1) * S;
        const i0 = Math.min(S - 1, Math.floor(f));
        const u = f - i0;
        beads.setMatrixAt(i, m4.makeTranslation(px[i0] + (px[i0 + 1] - px[i0]) * u, py[i0] + (py[i0 + 1] - py[i0]) * u, pz[i0] + (pz[i0 + 1] - pz[i0]) * u));
      }
      beads.instanceMatrix.needsUpdate = true;
      ring.rotation.x = Math.PI / 2 + Math.sin(ctx.t * 0.7 * mo) * 0.3;
      ring.rotation.y += ctx.dt * 0.8 * mo;
      orb.position.y = orbY + Math.sin(ctx.t * 1.1 * mo) * 0.01;
    },
  };
}

function sculptLattice(o: BuildOptions, M: SculptMats): Sculpt {
  const g = new THREE.Group();
  const R = 0.32;
  const cy = PLINTH + 0.08 + R;
  const spin = new THREE.Group();
  spin.position.y = cy;
  g.add(spin);
  const ico = new THREE.IcosahedronGeometry(R, 1);
  const pa = ico.getAttribute("position") as THREE.BufferAttribute;
  const verts: THREE.Vector3[] = [];
  const keyOf = (v: THREE.Vector3) => `${Math.round(v.x * 1e4)},${Math.round(v.y * 1e4)},${Math.round(v.z * 1e4)}`;
  const index = new Map<string, number>();
  const tri: number[] = [];
  for (let i = 0; i < pa.count; i++) {
    const v = new THREE.Vector3(pa.getX(i), pa.getY(i), pa.getZ(i));
    const key = keyOf(v);
    let id = index.get(key);
    if (id === undefined) {
      id = verts.length;
      index.set(key, id);
      verts.push(v);
    }
    tri.push(id);
  }
  ico.dispose();
  const edges = new Set<string>();
  const pairs: Array<[number, number]> = [];
  for (let t = 0; t < tri.length; t += 3) {
    for (const [a, b] of [
      [tri[t], tri[t + 1]],
      [tri[t + 1], tri[t + 2]],
      [tri[t + 2], tri[t]],
    ]) {
      const k = a < b ? `${a}-${b}` : `${b}-${a}`;
      if (!edges.has(k)) {
        edges.add(k);
        pairs.push([a, b]);
      }
    }
  }
  const struts = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 8, 1, true), M.trim, pairs.length);
  const m4 = new THREE.Matrix4();
  pairs.forEach(([a, b], i) => struts.setMatrixAt(i, strutMatrix(verts[a], verts[b], 0.006, m4)));
  struts.castShadow = true;
  spin.add(struts);
  const nodes = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.016, 1), M.light, verts.length);
  verts.forEach((v, i) => nodes.setMatrixAt(i, m4.makeTranslation(v.x, v.y, v.z)));
  nodes.castShadow = false;
  spin.add(nodes);
  const coreMat = M.light.clone();
  coreMat.flatShading = true;
  const core = mesh(new THREE.IcosahedronGeometry(0.11, 0), coreMat, { cast: false });
  core.position.y = cy;
  g.add(core);
  const halo = fx(new THREE.SphereGeometry(0.17, 20, 14), M.haze);
  halo.position.y = cy;
  g.add(halo);
  const stem = mesh(new THREE.CylinderGeometry(0.01, 0.014, cy - R - PLINTH + 0.01, 12).translate(0, (cy - R + PLINTH) / 2, 0), M.trim);
  g.add(stem);
  return {
    group: g,
    top: cy + R + 0.02,
    update(ctx, fe, k) {
      const mo = calm(ctx);
      spin.rotation.y += ctx.dt * (0.15 + fe * 0.3 + k * 1.5) * mo;
      spin.rotation.x = Math.sin(ctx.t * 0.3 * mo) * 0.1;
      core.rotation.y -= ctx.dt * 0.5 * mo;
      core.rotation.x += ctx.dt * 0.3 * mo;
      coreMat.emissiveIntensity = M.light.emissiveIntensity * 1.2;
      halo.scale.setScalar(1 + fe * 0.4 + k * 0.4);
    },
  };
}

const SCULPTS: Record<CustomShape, (o: BuildOptions, M: SculptMats, r: () => number) => Sculpt> = {
  ring: sculptRing,
  spire: sculptSpire,
  arch: sculptArch,
  sphere: sculptSphere,
  helix: sculptHelix,
  stack: sculptStack,
  cluster: sculptCluster,
  wave: sculptWave,
  spiral: sculptSpiral,
  lattice: sculptLattice,
};

function buildCustom(o: BuildOptions): KitObject {
  const P = o.palette;
  const r = rng(o.seed);
  const root = new THREE.Group();
  const shape: CustomShape = o.shape && o.shape in SCULPTS ? o.shape : "spiral";
  const M: SculptMats = {
    body: lacquer(P.base, 0.22),
    second: lacquer(P.accent, 0.25),
    trim: metal(mixc(P.accent, WHITE, 0.2), 0.24),
    light: glow(P.glow, 1.6),
    haze: beam(P.glow, 0.18),
  };
  const dim = new Dimmer();
  dim.emit(M.light);
  dim.fade(M.haze);

  // Plinth: turned base, trim ring, glowing seam, optional plaque.
  root.add(
    mesh(
      lathe(
        [
          [0.3, 0],
          [0.305, 0.012],
          [0.3, 0.025],
          [0.27, 0.035],
          [0.262, 0.07],
          [0.245, 0.082],
          [0.235, PLINTH],
          [0, PLINTH + 0.001],
        ],
        segs(o, 64),
        16,
      ),
      lacquer(mixc(P.dark, P.base, 0.2), 0.3),
    ),
  );
  const trim = mesh(new THREE.TorusGeometry(0.264, 0.005, 8, segs(o, 64)), M.trim);
  trim.rotation.x = Math.PI / 2;
  trim.position.y = 0.052;
  root.add(trim);
  const seamMat = beam(P.glow, 0.6);
  dim.fade(seamMat);
  const seam = fx(new THREE.TorusGeometry(0.238, 0.003, 6, segs(o, 64)), seamMat);
  seam.rotation.x = Math.PI / 2;
  seam.position.y = PLINTH;
  root.add(seam);
  if (o.label) {
    const pl = plaque(o.label, 0.2, 0.034, P);
    pl.position.set(0, 0.052, 0.272);
    root.add(pl);
  }
  const sc = SCULPTS[shape](o, M, r);
  root.add(sc.group);

  const kick = new Kick();
  let fe = 0;
  return kitObject(root, {
    footprint: 0.3,
    height: sc.top,
    anchors: {
      front: new THREE.Vector3(0, 0, 0.48),
      top: new THREE.Vector3(0, sc.top, 0),
      handle: new THREE.Vector3(0, PLINTH, 0.24),
      focus: new THREE.Vector3(0, Math.min(0.55, sc.top * 0.6), 0.2),
    },
    update(ctx) {
      const k = Math.min(1.2, kick.step(ctx.dt, 1.6));
      fe = damp(fe, ctx.focus, 3, ctx.dt);
      dim.set(glowLevel(ctx, o.behavior) + k * 0.8);
      sc.update(ctx, fe, k);
      if (o.behavior === "float") sc.group.position.y = 0.01 + Math.sin(ctx.t * 0.8 * calm(ctx)) * 0.012;
      if (o.behavior === "spin" || o.behavior === "orbit") sc.group.rotation.y += ctx.dt * 0.25 * calm(ctx);
    },
    poke(_action: ActionKind, strength: number) {
      kick.hit(strength);
    },
  });
}

// ---------------------------------------------------------------------------

export const NATURE_BUILDERS: Partial<Record<ObjectKind, Builder>> = {
  bookshelf: buildBookshelf,
  books: buildBooks,
  globe: buildGlobe,
  magnifier: buildMagnifier,
  scroll: buildScroll,
  tree: buildTree,
  crystal: buildCrystal,
  monolith: buildMonolith,
  stairs: buildStairs,
  planet: buildPlanet,
  lamp: buildLamp,
  pencil: buildPencil,
  rocket: buildRocket,
  building: buildBuilding,
  custom: buildCustom,
};

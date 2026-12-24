// ---------------------------------------------------------------------------
// The cast — what flies, rolls and lands. One look per CastKind.
//
//   comet    a white-hot head with a long tapering light trail (the reference)
//   raindrop real water: a clear drop that refracts the world, stretches with
//            speed and splats flat on landing, then wobbles back
//   fireball a burning core with a flame trail and embers, lighting the world
//   person   an articulated figure that tumbles (front flips, cartwheels,
//            twists — never the same twice), and lands in a different pose
//            each time: crouch, superhero knee, ta-da, wide stance
//   marble   a real glass marble: transmission, IOR 1.5, a thin iridescent
//            film and a twisted cat's-eye swirl inside; it ROLLS on rails
//
// Every body is placed by `bodyAt` — its solved arcs, or its rails in the
// marble machine — so it is EXACTLY on its landing at its note. On top of
// that, every body squashes and stretches: stretched along its velocity in
// flight, squashed flat on impact and settling with a damped spring (jelly
// wobbles longer). All of it is a function of t: scrub, export and preview
// agree frame for frame.
//
// Fans (chord tones) and split bodies are drawn from a small POOL of meshes,
// not one mesh each: a film can hold hundreds of them, but only a handful
// fly at once. Building hundreds of glass materials was a big part of the
// seconds a world switch used to take.
// ---------------------------------------------------------------------------

import * as THREE from "three";
import type { Arc } from "../../types";
import { bodyAt, segmentAt, type CastFlight, type Landing, type WorldFilm } from "../film";
import type { CastKind } from "../grammar";
import type { Quality } from "../../player";
import { glowTexture, hash01, reachOf } from "./kit";

// --- motion on arcs, by binary search ----------------------------------------

export function arcIndex(arcs: Arc[], t: number): number {
  let lo = 0;
  let hi = arcs.length - 1;
  if (!arcs.length) return -1;
  if (t <= arcs[0].t0) return 0;
  if (t >= arcs[hi].t1) return hi;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (arcs[mid].t1 < t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export function posAt(arcs: Arc[], t: number, out = new THREE.Vector3()): THREE.Vector3 {
  const i = arcIndex(arcs, t);
  if (i < 0) return out.set(0, -99, 0);
  const a = arcs[i];
  const dt = Math.max(0, Math.min(a.t1 - a.t0, t - a.t0));
  return out.set(a.p0.x + a.v.x * dt, a.p0.y + a.v.y * dt - 0.5 * a.g * dt * dt, a.p0.z + a.v.z * dt);
}

export function velAt(arcs: Arc[], t: number, out = new THREE.Vector3()): THREE.Vector3 {
  const i = arcIndex(arcs, t);
  if (i < 0) return out.set(0, 0, 0);
  const a = arcs[i];
  const dt = Math.max(0, Math.min(a.t1 - a.t0, t - a.t0));
  return out.set(a.v.x, a.v.y - a.g * dt, a.v.z);
}

/** Position on a flight's REAL path (rails included). */
function pathPos(fl: CastFlight, t: number, out: THREE.Vector3): THREE.Vector3 {
  if (!fl.path) return posAt(fl.arcs, t, out);
  const p = bodyAt(fl, t);
  return out.set(p.x, p.y, p.z);
}

/** Velocity on the real path: exact on arcs, a short central difference on rails. */
function pathVel(fl: CastFlight, t: number, out: THREE.Vector3): THREE.Vector3 {
  if (!fl.path) return velAt(fl.arcs, t, out);
  const seg = segmentAt(fl, t);
  if (seg && seg.kind === "arc") {
    const a = seg.arc;
    const dt = Math.max(0, Math.min(a.t1 - a.t0, t - a.t0));
    return out.set(a.v.x, a.v.y - a.g * dt, a.v.z);
  }
  const e = 0.006;
  const a = bodyAt(fl, t - e);
  const b = bodyAt(fl, t + e);
  return out.set((b.x - a.x) / (2 * e), (b.y - a.y) / (2 * e), (b.z - a.z) / (2 * e));
}

/** 0–1 squash: peaks at a landing, decays over ~120 ms. */
export function impactAt(arcs: Arc[], t: number): number {
  const i = arcIndex(arcs, t);
  if (i < 0) return 0;
  let best = 0;
  for (const j of [i - 1, i]) {
    const a = arcs[j];
    if (!a?.hit) continue;
    const d = t - a.t1;
    if (d < -0.05 || d > 0.14) continue;
    const k = d < 0 ? 1 - Math.abs(d) / 0.05 : 1 - d / 0.14;
    best = Math.max(best, k * (0.45 + a.hit.strength * 0.55));
  }
  return Math.max(0, Math.min(1, best));
}

/** The last landing at or before t on these arcs: its age and strength (for the settle spring). */
function lastHit(arcs: Arc[], t: number): { age: number; strength: number; index: number } | null {
  const i = arcIndex(arcs, t);
  if (i < 0) return null;
  for (const j of [i, i - 1, i - 2]) {
    const a = arcs[j];
    if (!a?.hit) continue;
    if (a.t1 <= t + 1e-6) return { age: t - a.t1, strength: a.hit.strength, index: j };
  }
  return null;
}

/**
 * The squash of a landing, as a damped spring: + flattens, − stretches up.
 * Glass barely gives, water splats and recovers, jelly wobbles for a while.
 */
export function settleAt(age: number, strength: number, give: "glass" | "water" | "jelly" | "body"): number {
  if (age < 0 || age > 1.2) return 0;
  const P = {
    glass: { a: 0.16, damp: 16, w: 46 },
    water: { a: 0.5, damp: 9, w: 30 },
    jelly: { a: 0.48, damp: 4.2, w: 21 },
    body: { a: 0.2, damp: 10, w: 24 },
  }[give];
  return P.a * (0.5 + strength * 0.5) * Math.exp(-age * P.damp) * Math.cos(age * P.w);
}

// --- trails --------------------------------------------------------------------

type Sampler = (t: number, out: THREE.Vector3) => THREE.Vector3;

class Ribbon {
  readonly mesh: THREE.Mesh;
  private pos: Float32Array;
  private col: Float32Array;
  private p = new THREE.Vector3();
  private q = new THREE.Vector3();
  private c = new THREE.Color();
  private side = new THREE.Vector3();
  private view = new THREE.Vector3();
  private dir = new THREE.Vector3();
  constructor(
    private n: number,
    private seconds: number,
    private width: number,
    public head: THREE.Color,
    public tail: THREE.Color,
  ) {
    this.pos = new Float32Array(n * 2 * 3);
    this.col = new Float32Array(n * 2 * 3);
    const idx: number[] = [];
    for (let i = 0; i < n - 1; i += 1) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute("color", new THREE.BufferAttribute(this.col, 3));
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(
      g,
      new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
    );
    this.mesh.frustumCulled = false;
  }

  update(at: Sampler, t: number, enter: number, cam: THREE.Vector3, fade: number, lift = 0) {
    for (let i = 0; i < this.n; i += 1) {
      const k = i / (this.n - 1);
      const ti = Math.max(enter, t - k * this.seconds);
      at(ti, this.p);
      at(Math.max(enter, ti - 0.01), this.q);
      this.p.y += lift;
      this.q.y += lift;
      this.dir.copy(this.p).sub(this.q);
      if (this.dir.lengthSq() < 1e-10) this.dir.set(1, 0, 0);
      this.dir.normalize();
      this.view.copy(cam).sub(this.p).normalize();
      this.side.crossVectors(this.dir, this.view).normalize();
      const w = this.width * (1 - k) ** 0.7;
      this.side.multiplyScalar(w);
      const o = i * 6;
      this.pos[o] = this.p.x + this.side.x;
      this.pos[o + 1] = this.p.y + this.side.y;
      this.pos[o + 2] = this.p.z + this.side.z;
      this.pos[o + 3] = this.p.x - this.side.x;
      this.pos[o + 4] = this.p.y - this.side.y;
      this.pos[o + 5] = this.p.z - this.side.z;
      this.c.copy(this.head).lerp(this.tail, k).multiplyScalar((1 - k) ** 1.4 * fade * (ti <= enter && i > 0 ? 0 : 1));
      this.col[o] = this.col[o + 3] = this.c.r;
      this.col[o + 1] = this.col[o + 4] = this.c.g;
      this.col[o + 2] = this.col[o + 5] = this.c.b;
    }
    const g = this.mesh.geometry;
    (g.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
    (g.getAttribute("color") as THREE.BufferAttribute).needsUpdate = true;
  }
}

// --- the articulated figure -----------------------------------------------------

interface Figure {
  root: THREE.Group;
  hips: THREE.Group;
  spine: THREE.Group;
  head: THREE.Mesh;
  arms: [THREE.Group, THREE.Group, THREE.Group, THREE.Group]; // L upper, L fore, R upper, R fore
  legs: [THREE.Group, THREE.Group, THREE.Group, THREE.Group]; // L thigh, L shin, R thigh, R shin
}

function limb(len: number, r: number, mat: THREE.Material, joint?: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, len - r * 2, 6, 12), mat);
  m.position.y = -len / 2;
  m.castShadow = true;
  g.add(m);
  if (joint) {
    const j = new THREE.Mesh(new THREE.SphereGeometry(r * 1.12, 14, 10), joint);
    g.add(j);
  }
  return g;
}

function buildFigure(color: string, quality: Quality): Figure {
  const suit = new THREE.MeshPhysicalMaterial({ color, roughness: 0.38, metalness: 0.05, clearcoat: quality === "low" ? 0 : 0.8, clearcoatRoughness: 0.25, sheen: 0.4, sheenColor: new THREE.Color(color).multiplyScalar(1.4) });
  const skin = new THREE.MeshPhysicalMaterial({ color: "#f1d2bf", roughness: 0.55, sheen: 0.3 });
  const dark = new THREE.MeshStandardMaterial({ color: "#1b1d26", roughness: 0.5 });
  const root = new THREE.Group();
  const hips = new THREE.Group();
  hips.position.y = 0.46;
  root.add(hips);
  const pelvis = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.08, 6, 12), suit);
  pelvis.rotation.z = Math.PI / 2;
  hips.add(pelvis);
  const spine = new THREE.Group();
  spine.position.y = 0.03;
  hips.add(spine);
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.17, 8, 14), suit);
  torso.position.y = 0.14;
  torso.scale.set(1.08, 1, 0.78);
  torso.castShadow = true;
  spine.add(torso);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.05, 10), skin);
  neck.position.y = 0.3;
  spine.add(neck);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.078, 22, 16), skin);
  head.position.y = 0.37;
  head.scale.set(0.92, 1.05, 0.98);
  spine.add(head);
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.081, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), dark);
  hair.position.y = 0.38;
  hair.rotation.x = -0.25;
  spine.add(hair);

  const arm = (sx: number): [THREE.Group, THREE.Group] => {
    const upper = limb(0.15, 0.03, suit, suit);
    upper.position.set(sx * 0.125, 0.25, 0);
    const fore = limb(0.14, 0.026, skin, skin);
    fore.position.y = -0.15;
    upper.add(fore);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), skin);
    hand.position.y = -0.15;
    fore.add(hand);
    spine.add(upper);
    return [upper, fore];
  };
  const leg = (sx: number): [THREE.Group, THREE.Group] => {
    const thigh = limb(0.21, 0.042, suit, suit);
    thigh.position.set(sx * 0.06, -0.02, 0);
    const shin = limb(0.2, 0.034, suit, suit);
    shin.position.y = -0.21;
    thigh.add(shin);
    const shoe = new THREE.Mesh(new THREE.CapsuleGeometry(0.032, 0.05, 4, 8), dark);
    shoe.rotation.x = Math.PI / 2;
    shoe.position.set(0, -0.215, 0.025);
    shin.add(shoe);
    hips.add(thigh);
    return [thigh, shin];
  };
  const [lu, lf] = arm(-1);
  const [ru, rf] = arm(1);
  const [lt, ls] = leg(-1);
  const [rt, rs] = leg(1);
  return { root, hips, spine, head, arms: [lu, lf, ru, rf], legs: [lt, ls, rt, rs] };
}

/**
 * Pose a figure from its motion: falling flails, rising tucks, and a landing
 * pose that changes from landing to landing — `variant` 0 crouch, 1 superhero
 * knee, 2 ta-da arms up, 3 wide stance. `land` is how deep into the landing
 * (0 in the air … 1 at the hit, settling back).
 */
function poseFigure(f: Figure, vel: THREE.Vector3, land: number, t: number, phase: number, variant: number) {
  const falling = Math.max(0, Math.min(1, -vel.y / 6)) * (1 - land);
  const rising = Math.max(0, Math.min(1, vel.y / 6)) * (1 - land);
  const wob = Math.sin(t * 9 + phase) * 0.25;
  const [lu, lf, ru, rf] = f.arms;
  const [lt, ls, rt, rs] = f.legs;
  // In the air: arms up and out when falling, tucked when rising.
  const armUp = 2.3 * falling + 0.6 * rising;
  let luz = -(0.35 + armUp) + wob * falling;
  let ruz = 0.35 + armUp - wob * falling;
  let lux = -0.4 * rising + Math.sin(t * 7 + phase) * 0.35 * falling;
  let rux = -0.4 * rising - Math.sin(t * 7 + phase) * 0.35 * falling;
  let tuckL = 1.1 * rising - Math.sin(t * 8 + phase) * 0.45 * falling;
  let tuckR = 1.1 * rising + Math.sin(t * 8 + phase) * 0.45 * falling;
  let kneeL = 1.1 * rising * 1.5 + 0.15;
  let kneeR = kneeL;
  let spread = 0.12 + 0.25 * falling;
  let lean = 0.45 * rising - 0.15 * falling;
  let drop = 0.08 * rising;
  // The landing pose, blended in by `land`.
  const L = land;
  switch (variant % 4) {
    case 0: // crouch, arms down and forward
      luz += L * 0.9;
      ruz -= L * 0.9;
      lux -= L * 0.6;
      rux -= L * 0.6;
      tuckL += L * 1.2;
      tuckR += L * 1.2;
      kneeL += L * 1.8;
      kneeR += L * 1.8;
      lean += L * 0.35;
      drop += L * 0.13;
      break;
    case 1: // superhero: one knee down, one fist on the floor, the other arm out
      tuckL += L * 1.5;
      kneeL += L * 1.4;
      tuckR += L * 0.2;
      kneeR += L * 2.3;
      lux -= L * 1.1;
      luz += L * 0.3;
      ruz += L * 1.1;
      lean += L * 0.5;
      drop += L * 0.2;
      break;
    case 2: // ta-da: arms flung up, legs straight
      luz -= L * 2.4;
      ruz += L * 2.4;
      tuckL += L * 0.15;
      tuckR += L * 0.15;
      kneeL += L * 0.2;
      kneeR += L * 0.2;
      lean -= L * 0.2;
      drop += L * 0.04;
      break;
    default: // wide stance, arms out level
      spread += L * 0.55;
      luz -= L * 1.25;
      ruz += L * 1.25;
      tuckL += L * 0.5;
      tuckR += L * 0.5;
      kneeL += L * 0.9;
      kneeR += L * 0.9;
      drop += L * 0.1;
  }
  lu.rotation.z = luz;
  ru.rotation.z = ruz;
  lu.rotation.x = lux;
  ru.rotation.x = rux;
  lf.rotation.z = -0.4 - 0.5 * rising;
  rf.rotation.z = 0.4 + 0.5 * rising;
  lt.rotation.x = -tuckL;
  rt.rotation.x = -tuckR;
  ls.rotation.x = kneeL;
  rs.rotation.x = kneeR;
  lt.rotation.z = -spread;
  rt.rotation.z = spread;
  f.spine.rotation.x = lean;
  f.hips.position.y = 0.46 - drop;
  f.head.rotation.x = -0.3 * falling;
}

// --- looks ------------------------------------------------------------------------

const BASE_R: Record<CastKind, number> = { comet: 0.035, raindrop: 0.09, fireball: 0.13, person: 0.9, marble: 0.11 };

/** How big a body of this film is — the marble machine sizes its glass tubes from it. */
export function bodyRadius(film: WorldFilm): number {
  return BASE_R[film.concept.cast] * Math.sqrt(reachOf(film));
}

/** The four classic cat's-eye colours (and two more), saturated — the marble's soul. */
const CATS = ["#1546ff", "#ff9408", "#0fbf68", "#e3102f", "#8a32ff", "#0fb2d4"];
/** A voice's colour picks one cat's-eye colour, the same one every time. */
export function catsEye(c: THREE.Color): THREE.Color {
  const hex = c.getHex();
  const k = ((hex >>> 16) * 7 + ((hex >>> 8) & 255) * 13 + (hex & 255) * 31) % CATS.length;
  return new THREE.Color(CATS[k]);
}

/**
 * One cat's-eye vane: a thin ribbon from the axis out to (nearly) the glass,
 * twisted round the axis and curved like a blade, narrowing to nothing at the
 * poles so it always stays inside the ball.
 */
function vaneGeometry(r: number): THREE.BufferGeometry {
  const U = 5;
  const V = 28;
  const h = r * 0.74;
  const w = r * 0.5;
  const pos: number[] = [];
  const idx: number[] = [];
  for (let j = 0; j <= V; j += 1) {
    const v = (j / V) * 2 - 1;
    const pinch = Math.sqrt(Math.max(0, 1 - v * v));
    for (let i = 0; i <= U; i += 1) {
      const u = i / U;
      const rho = u * w * pinch;
      const a = v * 1.5 + u * 0.45;
      pos.push(Math.cos(a) * rho, v * h, Math.sin(a) * rho);
    }
  }
  for (let j = 0; j < V; j += 1) {
    for (let i = 0; i < U; i += 1) {
      const a = j * (U + 1) + i;
      const b = a + U + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const RIM_VERT = /* glsl */ `
varying vec3 vN;
varying vec3 vV;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal);
  vV = -mv.xyz;
  gl_Position = projectionMatrix * mv;
}`;
const RIM_FRAG = /* glsl */ `
uniform vec3 uTint;
uniform float uPower;
varying vec3 vN;
varying vec3 vV;
void main() {
  float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 3.2);
  gl_FragColor = vec4(mix(vec3(1.0), uTint, 0.25) * f * uPower, 1.0);
}`;

/**
 * A real glass marble: clear glass with a faint tint, a hard fresnel edge and
 * a crisp softbox highlight (the studio environment), four thin twisted
 * vanes of one saturated colour inside, and a few tiny air bubbles.
 */
function glassMarble(r: number, col: THREE.Color, quality: Quality, bag: (THREE.BufferGeometry | THREE.Material)[]) {
  const cat = catsEye(col);
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: "#ffffff",
    roughness: 0,
    metalness: 0,
    transmission: quality === "low" ? 0 : 1,
    thickness: r * 1.1,
    ior: 1.52,
    iridescence: quality === "low" ? 0 : 0.12,
    iridescenceIOR: 1.3,
    clearcoat: 1,
    clearcoatRoughness: 0,
    attenuationColor: cat.clone().lerp(new THREE.Color("#ffffff"), 0.78),
    attenuationDistance: r * 9,
    specularIntensity: 1,
    envMapIntensity: 1.7,
    transparent: quality === "low",
    opacity: quality === "low" ? 0.35 : 1,
  });
  const glass = new THREE.Mesh(new THREE.SphereGeometry(r, 48, 32), glassMat);
  // The fresnel edge: glass is darkest face-on and bright at its silhouette.
  const rimMat = new THREE.ShaderMaterial({
    vertexShader: RIM_VERT,
    fragmentShader: RIM_FRAG,
    uniforms: { uTint: { value: cat.clone() }, uPower: { value: 0.75 } },
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  // Same tessellation as the glass, scaled out, so the glass never pokes through it in specks.
  const rim = new THREE.Mesh(glass.geometry, rimMat);
  rim.scale.setScalar(1.012);
  rim.renderOrder = 6;
  glass.add(rim);
  const vaneMat = new THREE.MeshPhysicalMaterial({ color: cat, emissive: cat, emissiveIntensity: 0.55, roughness: 0.25, metalness: 0, clearcoat: 0.6, side: THREE.DoubleSide, envMapIntensity: 0.8 });
  const vg = vaneGeometry(r);
  const swirl = new THREE.Group();
  for (let k = 0; k < 4; k += 1) {
    const v = new THREE.Mesh(vg, vaneMat);
    v.rotation.y = (k / 4) * Math.PI * 2;
    swirl.add(v);
  }
  // A few tiny air bubbles caught in the glass.
  const bubbleMat = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.02, metalness: 0, emissive: "#ffffff", emissiveIntensity: 0.12, envMapIntensity: 2 });
  const bg = new THREE.SphereGeometry(1, 10, 8);
  for (let i = 0; i < 6; i += 1) {
    const b = new THREE.Mesh(bg, bubbleMat);
    const a = hash01(i * 7 + 1) * Math.PI * 2;
    const yv = (hash01(i * 7 + 2) - 0.5) * 1.3;
    const rr = (0.35 + hash01(i * 7 + 3) * 0.45) * r * Math.sqrt(Math.max(0, 1 - yv * yv * 0.5));
    b.position.set(Math.cos(a) * rr, yv * r * 0.6, Math.sin(a) * rr);
    b.scale.setScalar(r * (0.022 + hash01(i * 7 + 4) * 0.03));
    swirl.add(b);
  }
  bag.push(glass.geometry, glassMat, rimMat, vg, vaneMat, bubbleMat, bg);
  return { glass, swirl, glassMat, vaneMat, rimMat };
}

function waterDrop(r: number, col: THREE.Color, quality: Quality, bag: (THREE.BufferGeometry | THREE.Material)[]) {
  const mat = new THREE.MeshPhysicalMaterial({
    color: col.clone().lerp(new THREE.Color("#ffffff"), 0.75),
    roughness: 0.02,
    metalness: 0,
    transmission: quality === "low" ? 0 : 1,
    thickness: r * 1.6,
    ior: 1.33,
    attenuationColor: col.clone().lerp(new THREE.Color("#ffffff"), 0.4),
    attenuationDistance: r * 6,
    clearcoat: 1,
    clearcoatRoughness: 0.02,
    specularIntensity: 1,
    envMapIntensity: 1.4,
    transparent: quality === "low",
    opacity: quality === "low" ? 0.7 : 1,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 32, 24), mat);
  bag.push(mesh.geometry, mat);
  return { mesh, mat };
}

// --- one body --------------------------------------------------------------------

interface Body {
  /** Positioned at the body's contact point. */
  obj: THREE.Group;
  /** Squash and stretch, in world axes (y = up or along velocity). */
  squash: THREE.Group;
  /** Rolling spin / tumble. */
  spin: THREE.Group;
  core?: THREE.Object3D;
  glow?: THREE.Sprite;
  figure?: Figure;
  ribbon?: Ribbon;
  light?: THREE.PointLight;
  embers?: THREE.Points;
  emberPos?: Float32Array;
  emberCol?: Float32Array;
  /** Materials tinted per assignment (pooled bodies). */
  tint?: (c: THREE.Color) => void;
  radius: number;
  /** How far the centre sits above the contact point. */
  lift: number;
  /** A figure's pivot height (it tumbles about its middle and squashes onto its feet). */
  mid?: number;
  give: "glass" | "water" | "jelly" | "body";
  /** What this body is (a morph swaps a member for a body of another kind). */
  kind?: CastKind;
}

interface Member {
  body: Body;
  /** What the member becomes in a morph moment. */
  alt?: Body;
  flight: CastFlight;
  phase: number;
}

/** A pooled body's job this frame: a fan, a split body (several hops), or a tapped-in guest. */
interface Ghost {
  flights: CastFlight[];
  enter: number;
  exit: number;
  color: string;
  /** The final landing's time; the ghost fades out after it. */
  lastLand: number;
  guest?: boolean;
}

export interface GuestDrop {
  arcs: Arc[];
  landing: Landing;
  color: string;
}

export interface CastKit {
  /** `t` is the picture's clock (it may be slowed by a moment); landings are always at real note times. */
  update(t: number, camera: THREE.Camera, lightScale: number): void;
  /** A live-only guest body (tap to drop). Never part of the film, so never exported. */
  addGuest(g: GuestDrop): void;
  clearGuests(): void;
  /** Where a body of this voice is at t (the macro camera follows it). */
  heroAt(voice: number, t: number, out: THREE.Vector3): THREE.Vector3 | null;
  dispose(): void;
}

export function buildCast(film: WorldFilm, scene: THREE.Scene, quality: Quality): CastKit {
  const filmKind = film.concept.cast;
  // The camera backs off when the bodies are spread wide; the bodies grow
  // with it (gently) so they still read as the stars of the shot.
  const grow = Math.sqrt(reachOf(film));
  const R = Object.fromEntries(Object.entries(BASE_R).map(([k, v]) => [k, v * grow])) as Record<CastKind, number>;
  const bag: (THREE.BufferGeometry | THREE.Material)[] = [];
  const trailN = quality === "low" ? 18 : quality === "medium" ? 32 : 48;
  const jelly = film.landings.some((l) => l.material === "jelly");

  const makeBody = (colHex: string, fan: boolean, pooled: boolean, kind: CastKind = filmKind): Body => {
    const col = new THREE.Color(colHex);
    const obj = new THREE.Group();
    const squash = new THREE.Group();
    const spin = new THREE.Group();
    obj.add(squash);
    squash.add(spin);
    let b: Body;
    if (kind === "person" && !fan) {
      const fig = buildFigure(colHex, quality);
      fig.root.scale.setScalar(1.7 * grow);
      // Tumble about the body's middle, not its feet.
      const mid = 0.46 * 1.7 * grow;
      squash.position.y = mid;
      fig.root.position.y = -mid;
      spin.add(fig.root);
      b = { obj, squash, spin, figure: fig, radius: R.person, lift: 0, mid, give: "body" };
    } else if (kind === "raindrop" || (kind === "person" && fan)) {
      const r = fan ? 0.055 : R.raindrop;
      const { mesh, mat } = waterDrop(r, col, quality, bag);
      spin.add(mesh);
      const ribbon = new Ribbon(Math.round(trailN * 0.4), 0.09, fan ? 0.025 : 0.05, col.clone().lerp(new THREE.Color("#fff"), 0.6).multiplyScalar(0.5), col.clone().multiplyScalar(0.08));
      b = {
        obj,
        squash,
        spin,
        core: mesh,
        radius: r,
        lift: r * 0.85,
        give: jelly ? "jelly" : "water",
        ribbon,
        tint: (c) => {
          mat.color.copy(c).lerp(new THREE.Color("#ffffff"), 0.75);
          mat.attenuationColor.copy(c).lerp(new THREE.Color("#ffffff"), 0.4);
          ribbon.head.copy(c).lerp(new THREE.Color("#fff"), 0.6).multiplyScalar(0.5);
          ribbon.tail.copy(c).multiplyScalar(0.08);
        },
      };
    } else if (kind === "fireball") {
      const r = fan ? 0.07 : R.fireball;
      const coreMat = new THREE.MeshBasicMaterial({ color: new THREE.Color("#fff1c9").multiplyScalar(1.6), toneMapped: false });
      const shellMat = new THREE.MeshBasicMaterial({ color: col.clone().multiplyScalar(1.1), transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
      const core = new THREE.Mesh(new THREE.SphereGeometry(r * 0.62, 20, 14), coreMat);
      const shell = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 16), shellMat);
      spin.add(core, shell);
      const glowMat = new THREE.SpriteMaterial({ map: glowTexture(), color: col.clone().multiplyScalar(0.9), blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
      const glow = new THREE.Sprite(glowMat);
      glow.scale.setScalar(r * 4.5);
      obj.add(glow);
      bag.push(core.geometry, shell.geometry, coreMat, shellMat, glowMat);
      b = { obj, squash, spin, core, glow, radius: r, lift: r, give: "body", tint: (c) => { shellMat.color.copy(c).multiplyScalar(1.1); glowMat.color.copy(c).multiplyScalar(0.9); } };
      if (!pooled) {
        const emberN = quality === "low" ? 16 : 40;
        const emberPos = new Float32Array(emberN * 3);
        const emberCol = new Float32Array(emberN * 3);
        const eg = new THREE.BufferGeometry();
        eg.setAttribute("position", new THREE.BufferAttribute(emberPos, 3));
        eg.setAttribute("color", new THREE.BufferAttribute(emberCol, 3));
        const embers = new THREE.Points(eg, new THREE.PointsMaterial({ size: r * 0.55, map: glowTexture(), vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
        embers.frustumCulled = false;
        scene.add(embers);
        bag.push(eg, embers.material as THREE.Material);
        Object.assign(b, { embers, emberPos, emberCol });
      }
      b.ribbon = new Ribbon(trailN, 0.28, r * 0.5, new THREE.Color("#ffd27a").multiplyScalar(1.1), new THREE.Color("#ff2a00").multiplyScalar(0.25));
    } else if (kind === "marble") {
      const r = fan ? 0.065 : R.marble;
      const m = glassMarble(r, col, quality, bag);
      spin.add(m.glass, m.swirl);
      const cat = catsEye(col);
      const ribbon = new Ribbon(Math.round(trailN * 0.5), 0.14, r * 0.42, cat.clone().multiplyScalar(0.6), cat.clone().multiplyScalar(0.03));
      b = {
        obj,
        squash,
        spin,
        core: m.swirl,
        radius: r,
        lift: r,
        give: jelly ? "jelly" : "glass",
        ribbon,
        tint: (c) => {
          const cat = catsEye(c);
          m.vaneMat.color.copy(cat);
          m.vaneMat.emissive.copy(cat);
          m.glassMat.attenuationColor.copy(cat).lerp(new THREE.Color("#ffffff"), 0.78);
          (m.rimMat.uniforms.uTint.value as THREE.Color).copy(cat);
          ribbon.head.copy(cat).multiplyScalar(0.6);
          ribbon.tail.copy(cat).multiplyScalar(0.03);
        },
      };
    } else {
      // comet — the reference: a white-hot head, a long thin trail of the voice's colour.
      const r = fan ? R.comet * 0.7 : R.comet;
      const coreMat = new THREE.MeshBasicMaterial({ color: new THREE.Color("#fff6e0").multiplyScalar(4), toneMapped: false });
      const core = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), coreMat);
      const glowMat = new THREE.SpriteMaterial({ map: glowTexture(), color: col.clone().multiplyScalar(1.8), blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
      const glow = new THREE.Sprite(glowMat);
      glow.scale.setScalar(r * 6);
      spin.add(core);
      obj.add(glow);
      bag.push(core.geometry, coreMat, glowMat);
      const ribbon = new Ribbon(trailN, fan ? 0.32 : 0.6, r * 0.6, new THREE.Color("#fff3d6").lerp(col, 0.45).multiplyScalar(1.5), col.clone().multiplyScalar(0.2));
      b = {
        obj,
        squash,
        spin,
        core,
        glow,
        radius: r,
        lift: 0,
        give: jelly ? "jelly" : "glass",
        ribbon,
        tint: (c) => {
          glowMat.color.copy(c).multiplyScalar(1.8);
          ribbon.head.set("#fff3d6").lerp(c, 0.45).multiplyScalar(1.5);
          ribbon.tail.copy(c).multiplyScalar(0.2);
        },
      };
    }
    b.kind = kind;
    if (!fan) {
      const light = new THREE.PointLight(kind === "fireball" ? "#ff8a3a" : colHex, 0, kind === "person" ? 3.5 : 3.2, 1.4);
      scene.add(light);
      b.light = light;
    }
    scene.add(obj);
    if (b.ribbon) {
      scene.add(b.ribbon.mesh);
      bag.push(b.ribbon.mesh.geometry, b.ribbon.mesh.material as THREE.Material);
    }
    if (b.figure) {
      b.obj.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.geometry) bag.push(mesh.geometry);
        const mat = mesh.material as THREE.Material | undefined;
        if (mat) bag.push(mat);
      });
    }
    return b;
  };

  // The voices' own bodies, one each.
  const members: Member[] = film.flights.filter((f) => !f.fan).map((fl) => ({ body: makeBody(fl.color, false, false), flight: fl, phase: fl.voice * 1.7 }));
  // A morph: each voice also gets a body of what it turns into.
  const morphs = (film.moments ?? []).filter((m) => m.kind === "morph" && m.to && m.to !== filmKind);
  if (morphs.length) for (const m of members) m.alt = makeBody(m.flight.color, false, false, morphs[0].to!);
  /** 0 → the film's own bodies, 1 → fully morphed. Eases in over 0.7 s at the section change and back at its end. */
  const morphAt = (t: number) => {
    for (const m of morphs) {
      if (t < m.peakSec - 0.35 || t > m.endSec) continue;
      const a = Math.max(0, Math.min(1, (t - (m.peakSec - 0.35)) / 0.7));
      const b = Math.max(0, Math.min(1, (m.endSec - t) / 0.6));
      return (a * a * (3 - 2 * a)) * (b * b * (3 - 2 * b));
    }
    return 0;
  };
  const hide = (b: Body) => {
    b.obj.visible = false;
    if (b.ribbon) b.ribbon.mesh.visible = false;
    if (b.embers) b.embers.visible = false;
    if (b.light) b.light.visible = false;
  };

  // Everything else — chord fans, split bodies, guests — shares a small pool.
  const ghosts: Ghost[] = [];
  const groups = new Map<string, CastFlight[]>();
  for (const fl of film.flights) {
    if (!fl.fan) continue;
    if (fl.group) {
      const g = groups.get(fl.group) ?? [];
      g.push(fl);
      groups.set(fl.group, g);
    } else ghosts.push({ flights: [fl], enter: fl.enterSec, exit: fl.exitSec, color: fl.color, lastLand: fl.arcs[0].t1 });
  }
  for (const g of groups.values()) {
    g.sort((a, b) => a.enterSec - b.enterSec);
    const last = g[g.length - 1];
    ghosts.push({ flights: g, enter: g[0].enterSec, exit: last.exitSec, color: g[0].color, lastLand: last.arcs[last.arcs.length - 1].t1 });
  }
  ghosts.sort((a, b) => a.enter - b.enter);
  const longest = ghosts.reduce((m, g) => Math.max(m, g.exit - g.enter), 0);
  const guests: Ghost[] = [];

  const POOL = quality === "low" ? 8 : 14;
  const pool: Body[] = [];
  const poolBody = (i: number) => {
    while (pool.length <= i) pool.push(makeBody(film.flights[0]?.color ?? "#ffffff", true, true));
    return pool[i];
  };
  // Build a few up front so the first chord does not hitch; the rest on demand.
  for (let i = 0; i < Math.min(4, POOL); i += 1) poolBody(i);
  const tintOf = new Map<Body, string>();

  const p = new THREE.Vector3();
  const v = new THREE.Vector3();
  const camPos = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const qVel = new THREE.Quaternion();
  const qId = new THREE.Quaternion();
  const vdir = new THREE.Vector3();
  const tmpC = new THREE.Color();

  /** Squash/stretch + spin for a non-person body. */
  const shape = (b: Body, arcs: Arc[], t: number, vel: THREE.Vector3) => {
    const hit = lastHit(arcs, t);
    let s = hit ? settleAt(hit.age, hit.strength, b.give) : 0;
    // Anticipation: a hair of squash in the last 30 ms before contact.
    const i = arcIndex(arcs, t);
    const next = arcs[i];
    if (next?.hit && next.t1 - t < 0.03 && next.t1 >= t) s = Math.max(s, ((0.03 - (next.t1 - t)) / 0.03) * 0.08);
    const speed = vel.length();
    const maxStretch = b.give === "glass" ? 0.06 : b.give === "body" ? 0.12 : 0.3;
    const st = 1 + Math.min(maxStretch, speed * 0.02);
    const w = Math.min(1, Math.abs(s) * 7);
    if (speed > 1e-3) {
      vdir.copy(vel).normalize();
      qVel.setFromUnitVectors(up, vdir);
    } else qVel.identity();
    b.squash.quaternion.copy(qVel).slerp(qId, w);
    const sy = (1 - w) * st + w * (1 - s);
    const sxz = (1 - w) / Math.sqrt(st) + w * (1 + s * 0.6);
    b.squash.scale.set(sxz, sy, sxz);
    // The contact point stays put while the body squashes onto it.
    b.squash.position.y = b.lift * (w * (1 - s) + (1 - w));
  };

  const fadeGhost = (g: Ghost, t: number) => Math.min(1, (t - g.enter) / 0.12, Math.max(0, 1 - (t - g.lastLand) / (g.guest ? 0.9 : 0.3)));

  const flightOfGhost = (g: Ghost, t: number) => {
    let f = g.flights[0];
    for (const x of g.flights) if (x.enterSec <= t) f = x;
    return f;
  };

  const drawGhost = (b: Body, g: Ghost, t: number) => {
    const fl = flightOfGhost(g, t);
    const fade = fadeGhost(g, t);
    if (tintOf.get(b) !== g.color) {
      b.tint?.(tmpC.set(g.color));
      tintOf.set(b, g.color);
    }
    posAt(fl.arcs, t, p);
    velAt(fl.arcs, t, v);
    b.obj.position.copy(p);
    b.obj.visible = fade > 0.01;
    shape(b, fl.arcs, t, v);
    b.obj.scale.setScalar(Math.max(0.01, Math.min(1, fade * 1.2)));
    if (b.kind === "marble") b.spin.rotation.set(p.z / b.radius, 0, -p.x / b.radius);
    if (b.ribbon) {
      b.ribbon.mesh.visible = b.obj.visible;
      const sampler: Sampler = (tt, out) => {
        const f2 = flightOfGhost(g, tt);
        return posAt(f2.arcs, tt, out);
      };
      b.ribbon.update(sampler, t, g.enter, camPos, fade, b.lift);
    }
  };

  /** One voice's body at t; `vis` scales it (a morph shrinks one body into the other). */
  const drawBody = (m: Member, b: Body, t: number, lightScale: number, vis: number) => {
        const fl = m.flight;
        const alive = t >= fl.enterSec && t <= fl.exitSec;
        const fade = Math.min(1, (t - fl.enterSec) / 0.35, (fl.exitSec - t) / 0.6);
        b.obj.visible = alive && fade > 0.01 && vis > 0.01;
        if (b.ribbon) b.ribbon.mesh.visible = b.obj.visible;
        if (b.embers) b.embers.visible = b.obj.visible;
        if (b.light) b.light.visible = b.obj.visible;
        if (!b.obj.visible) return;
        pathPos(fl, t, p);
        pathVel(fl, t, v);
        const hit = impactAt(fl.arcs, t);
        b.obj.position.copy(p);
        b.obj.scale.setScalar(Math.max(0.001, vis));

        if (b.figure) {
          // Feet on the landing point; face the way it travels; tumble in long flights.
          b.obj.rotation.set(0, Math.atan2(-v.z, v.x) - Math.PI / 2, 0);
          const i = arcIndex(fl.arcs, t);
          const a = fl.arcs[i];
          const span = a ? a.t1 - a.t0 : 0;
          const h = hash01(i * 7919 + fl.voice * 131 + 17);
          const flips = span > 0.5 ? (h < 0.35 ? 0 : h < 0.8 ? 1 : 2) : 0;
          const axis = Math.floor(hash01(i * 104729 + fl.voice) * 3);
          const k = a && span > 0 ? Math.max(0, Math.min(1, (t - a.t0) / span)) : 0;
          // Ease in-out so a flip starts and ends upright, ready to land.
          const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
          const ang = flips * Math.PI * 2 * e * (hash01(i + 3) < 0.5 ? 1 : -1);
          b.spin.rotation.set(axis === 0 ? ang : 0, axis === 2 ? ang : 0, axis === 1 ? ang : 0);
          if (!flips) b.obj.rotateX(Math.max(-0.5, Math.min(0.5, -v.y * 0.03)));
          const lh = lastHit(fl.arcs, t);
          const settle = lh ? settleAt(lh.age, lh.strength, "body") : 0;
          const landK = Math.max(hit, lh && lh.age < 0.45 ? Math.max(0, 1 - lh.age / 0.45) * 0.85 : 0);
          b.squash.scale.set(1 + settle * 0.35, 1 - settle * 0.6, 1 + settle * 0.35);
          b.squash.position.y = (b.mid ?? 0) * (1 - settle * 0.6);
          const variant = Math.floor(hash01((lh?.index ?? i) * 31 + fl.voice * 7 + 5) * 4);
          poseFigure(b.figure, v, landK, t, m.phase, variant);
        } else {
          shape(b, fl.arcs, t, v);
          if (b.kind === "marble") {
            b.spin.rotation.set(p.z / b.radius, 0, -p.x / b.radius);
            if (b.core) b.core.rotation.y = t * 0.6;
          } else if (b.kind === "fireball") {
            const flick = 1 + Math.sin(t * 31 + m.phase) * 0.06 + Math.sin(t * 17.3) * 0.05;
            b.spin.scale.setScalar(flick);
            if (b.embers && b.emberPos && b.emberCol) {
              const n = b.emberPos.length / 3;
              const q = new THREE.Vector3();
              for (let i = 0; i < n; i += 1) {
                const age = ((i / n) * 0.7 + t * 1.3 + m.phase) % 0.7;
                const tp = Math.max(fl.enterSec, t - age * 0.5);
                pathPos(fl, tp, q);
                const h = ((i * 92821 + 7) % 1000) / 1000;
                const h2 = ((i * 37159 + 3) % 1000) / 1000;
                b.emberPos[i * 3] = q.x + (h - 0.5) * 0.25 * age * 3;
                b.emberPos[i * 3 + 1] = q.y + b.radius + age * 0.9;
                b.emberPos[i * 3 + 2] = q.z + (h2 - 0.5) * 0.25 * age * 3;
                const kk = (1 - age / 0.7) ** 1.5 * 1.3;
                b.emberCol[i * 3] = 1 * kk;
                b.emberCol[i * 3 + 1] = (0.35 + 0.4 * h) * kk;
                b.emberCol[i * 3 + 2] = 0.05 * kk;
              }
              const g = b.embers.geometry;
              (g.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
              (g.getAttribute("color") as THREE.BufferAttribute).needsUpdate = true;
            }
          } else if (b.glow) {
            b.glow.scale.setScalar(b.radius * (6 + hit * 10));
          }
        }

        if (b.ribbon) b.ribbon.update((tt, out) => pathPos(fl, tt, out), t, fl.enterSec, camPos, Math.max(0, fade), b.lift);
        if (b.light) {
          b.light.position.set(p.x, p.y + (b.kind === "person" ? 0.9 : 0.12 + b.radius), p.z);
          const base = b.kind === "fireball" ? 1.5 : b.kind === "person" ? 1.2 : 1.6;
          b.light.intensity = lightScale * (base + hit * 3.5) * Math.max(0, fade) * vis;
        }
        };

  return {
    update(t, camera, lightScale) {
      camera.getWorldPosition(camPos);
      const mk = morphAt(t);
      for (const m of members) {
        if (m.alt && mk > 0) {
          const out = Math.max(0, Math.min(1, mk / 0.6));
          const inn = Math.max(0, Math.min(1, (mk - 0.4) / 0.6));
          drawBody(m, m.body, t, lightScale, 1 - out * out * (3 - 2 * out));
          drawBody(m, m.alt, t, lightScale, inn * inn * (3 - 2 * inn));
        } else {
          drawBody(m, m.body, t, lightScale, 1);
          if (m.alt) hide(m.alt);
        }
      }

      // Pooled bodies: the fans, splits and guests alive at t.
      let used = 0;
      const live: Ghost[] = [];
      let lo = 0;
      let hi = ghosts.length;
      const from = t - longest - 0.01;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (ghosts[mid].enter < from) lo = mid + 1;
        else hi = mid;
      }
      for (let i = lo; i < ghosts.length && ghosts[i].enter <= t; i += 1) if (ghosts[i].exit >= t) live.push(ghosts[i]);
      for (const g of guests) if (t >= g.enter && t <= g.exit) live.push(g);
      for (const g of live) {
        if (used >= POOL) break;
        drawGhost(poolBody(used), g, t);
        used += 1;
      }
      for (let i = used; i < pool.length; i += 1) {
        pool[i].obj.visible = false;
        if (pool[i].ribbon) pool[i].ribbon!.mesh.visible = false;
      }
    },
    addGuest(g) {
      const last = g.arcs[g.arcs.length - 1];
      const fl: CastFlight = { id: `guest-${g.landing.id}`, voice: 0, color: g.color, arcs: g.arcs, enterSec: g.arcs[0].t0, exitSec: last.t1 + 0.9, fan: true };
      guests.push({ flights: [fl], enter: fl.enterSec, exit: fl.exitSec, color: g.color, lastLand: g.landing.atSec, guest: true });
      if (guests.length > 24) guests.shift();
    },
    clearGuests() {
      guests.length = 0;
    },
    heroAt(voice, t, out) {
      // The asked-for voice if it is on screen at t, else the first one that is.
      const alive = (x: Member) => t >= x.flight.enterSec && t <= x.flight.exitSec;
      const m = members.find((x) => x.flight.voice === voice && alive(x)) ?? members.find(alive) ?? members[0];
      if (!m) return null;
      pathPos(m.flight, t, out);
      out.y += m.body.lift;
      return out;
    },
    dispose() {
      for (const b of [...members.flatMap((m) => (m.alt ? [m.body, m.alt] : [m.body])), ...pool]) {
        b.obj.removeFromParent();
        b.ribbon?.mesh.removeFromParent();
        b.embers?.removeFromParent();
        b.light?.removeFromParent();
        b.light?.dispose();
      }
      for (const d of new Set(bag)) d.dispose();
    },
  };
}

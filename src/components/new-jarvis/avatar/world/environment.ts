// ---------------------------------------------------------------------------
// The world's surroundings: sky, ground, far scenery, light and air.
//
// Nothing here is ever thrown away and rebuilt on a new scene. The ground is
// ONE grid whose heights and colours glide from the old world's to the new
// one's (dunes rise out of a studio floor, a glacier melts into a sea); the
// sky, fog and every light lerp to the new palette; far scenery sinks away and
// the next world's grows in. That is the transition.
// ---------------------------------------------------------------------------

import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { LIGHT_RIG } from "@/lib/new-jarvis/world/palettes";
import type { ParticleKind, SceneSpec, WorldKind } from "@/lib/new-jarvis/world/types";
import type { Quality } from "./kit/types";

const GRID = 90;
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// --- noise -------------------------------------------------------------------

function hash2(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
function vnoise(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x: number, y: number): number {
  let s = 0;
  let a = 0.5;
  for (let i = 0; i < 4; i += 1) {
    s += a * vnoise(x, y);
    x *= 2.03;
    y *= 2.03;
    a *= 0.5;
  }
  return s;
}

/** Ground height of a world at (x, z). The middle (r < ~6) stays flat: it is where the story happens. */
export function heightOf(world: WorldKind, x: number, z: number): number {
  const r = Math.hypot(x, z);
  const m = smooth(6, 17, r);
  switch (world) {
    case "soundstage": {
      // A cyclorama: the floor curves up into a wall behind and to the sides.
      const back = Math.max(0, -z - 12);
      const side = Math.max(0, Math.abs(x) - 18);
      return Math.min(26, back * back * 0.09 + side * side * 0.07);
    }
    case "tabletop": {
      const edge = Math.max(Math.abs(x) - 24, z - 18, -z - 26);
      return edge > 0 ? -38 : 0;
    }
    case "desert":
      return m * (Math.sin(x * 0.22 + Math.sin(z * 0.11) * 2.4) * 1.3 + fbm(x * 0.08, z * 0.08) * 3 - 1);
    case "ocean":
      return 0;
    case "clouds":
      return r < 8 ? 0 : -1.6 - smooth(8, 11, r) * 1.2 + fbm(x * 0.15, z * 0.15) * 1.8;
    case "cosmos":
      return r < 8.5 ? -smooth(7.6, 8.5, r) * 0.4 : -60;
    case "canyon": {
      const h = fbm(x * 0.07 + 3, z * 0.07) * 1.4;
      const terr = Math.floor(h * 5) / 5;
      return m * (terr * 14 - 2) * smooth(4, 20, Math.abs(x) + Math.max(0, -z) * 0.6);
    }
    case "city":
      return 0;
    case "forest":
      return m * (fbm(x * 0.06, z * 0.06) * 6 - 2);
    case "ice":
      return m * (Math.abs(fbm(x * 0.12, z * 0.12) - 0.5) * 9);
    case "library":
      return 0;
    case "factory":
      return 0;
    case "void":
      return 0;
    case "garden":
      return m * (fbm(x * 0.09 + 7, z * 0.09) * 3 - 1);
  }
}

/** How the ground's surface looks per world. */
const SURFACE: Record<WorldKind, { rough: number; metal: number; flat: boolean; vary: number }> = {
  soundstage: { rough: 0.32, metal: 0.05, flat: false, vary: 0.04 },
  tabletop: { rough: 0.48, metal: 0, flat: false, vary: 0.18 },
  desert: { rough: 0.95, metal: 0, flat: false, vary: 0.14 },
  ocean: { rough: 0.08, metal: 0.55, flat: false, vary: 0.02 },
  clouds: { rough: 1, metal: 0, flat: false, vary: 0.08 },
  cosmos: { rough: 0.4, metal: 0.4, flat: false, vary: 0.06 },
  canyon: { rough: 0.9, metal: 0, flat: true, vary: 0.22 },
  city: { rough: 0.6, metal: 0.1, flat: false, vary: 0.05 },
  forest: { rough: 0.95, metal: 0, flat: false, vary: 0.2 },
  ice: { rough: 0.18, metal: 0.1, flat: true, vary: 0.1 },
  library: { rough: 0.2, metal: 0.05, flat: false, vary: 0.12 },
  factory: { rough: 0.8, metal: 0.15, flat: false, vary: 0.1 },
  void: { rough: 0.12, metal: 0.4, flat: false, vary: 0.02 },
  garden: { rough: 0.9, metal: 0, flat: false, vary: 0.25 },
};

function groundColour(world: WorldKind, base: THREE.Color, accent: THREE.Color, x: number, z: number, h: number, out: THREE.Color) {
  const n = fbm(x * 0.3, z * 0.3);
  out.copy(base).multiplyScalar(0.82 + n * SURFACE[world].vary * 2.5);
  if (world === "tabletop") {
    const grain = Math.sin(x * 1.7 + Math.sin(z * 0.35) * 3 + fbm(x * 0.5, z * 2) * 4);
    out.multiplyScalar(0.88 + grain * 0.1);
  } else if (world === "library") {
    const tile = (Math.floor(x / 2.4) + Math.floor(z / 2.4)) & 1;
    out.multiplyScalar(tile ? 1.08 : 0.86);
  } else if (world === "soundstage" || world === "void") {
    out.lerp(accent, smooth(12, 0, Math.hypot(x, z)) * 0.05);
  } else if (world === "canyon" || world === "desert") {
    out.lerp(accent, Math.max(0, Math.sin(h * 2.2)) * 0.12);
  } else if (world === "garden" || world === "forest") {
    out.lerp(accent, Math.max(0, n - 0.62) * 0.8);
  } else if (world === "clouds") {
    out.lerp(new THREE.Color(1, 1, 1), 0.55 + n * 0.25);
  } else if (world === "cosmos" && Math.hypot(x, z) > 7.4) {
    out.lerp(accent, 0.5);
  } else if (world === "factory") {
    const stripe = Math.abs(z - 5.5) < 0.3 && Math.sin(x * 2) > 0 ? 1 : 0;
    out.lerp(new THREE.Color("#e0b43a"), stripe * 0.85);
  }
}

// --- far scenery ----------------------------------------------------------------

interface ScenerySet {
  mesh: THREE.InstancedMesh;
  base: THREE.Matrix4[];
  grow: number;
  leaving: boolean;
  delay: number[];
}

function sceneryGeometry(world: WorldKind): { geo: THREE.BufferGeometry; count: number; ring: [number, number]; size: [number, number]; lift: number; emissive: number } | null {
  switch (world) {
    case "city": {
      const g = new THREE.BoxGeometry(1, 1, 1);
      g.translate(0, 0.5, 0);
      return { geo: g, count: 70, ring: [20, 44], size: [3, 16], lift: 0, emissive: 0.15 };
    }
    case "forest":
    case "garden": {
      const trunk = new THREE.CylinderGeometry(0.06, 0.1, 0.5, 6);
      trunk.translate(0, 0.25, 0);
      const crown = world === "forest" ? new THREE.ConeGeometry(0.42, 1.2, 8) : new THREE.SphereGeometry(0.42, 10, 8);
      crown.translate(0, world === "forest" ? 1.05 : 0.85, 0);
      return { geo: mergeGeometries([trunk.toNonIndexed(), crown.toNonIndexed()])!, count: 80, ring: [16, 42], size: [3, 9], lift: 0, emissive: 0 };
    }
    case "library": {
      const shaft = new THREE.CylinderGeometry(0.32, 0.36, 1, 20);
      shaft.translate(0, 0.5, 0);
      const cap = new THREE.BoxGeometry(0.9, 0.06, 0.9);
      cap.translate(0, 1.0, 0);
      return { geo: mergeGeometries([shaft.toNonIndexed(), cap.toNonIndexed()])!, count: 28, ring: [14, 30], size: [16, 22], lift: 0, emissive: 0 };
    }
    case "factory": {
      const g = new THREE.CylinderGeometry(0.35, 0.5, 1, 14);
      g.translate(0, 0.5, 0);
      return { geo: g, count: 24, ring: [18, 40], size: [8, 22], lift: 0, emissive: 0.05 };
    }
    case "clouds": {
      const g = new THREE.IcosahedronGeometry(1, 2);
      return { geo: g, count: 60, ring: [12, 40], size: [2, 6], lift: -1.5, emissive: 0.05 };
    }
    case "cosmos": {
      const g = new THREE.IcosahedronGeometry(1, 1);
      return { geo: g, count: 40, ring: [14, 45], size: [0.4, 2.4], lift: 3, emissive: 0.2 };
    }
    case "ice":
    case "canyon":
    case "desert": {
      const g = new THREE.DodecahedronGeometry(1, 0);
      g.translate(0, 0.4, 0);
      return { geo: g, count: world === "desert" ? 26 : 44, ring: [18, 44], size: world === "desert" ? [1, 4] : [3, 9], lift: 0, emissive: 0 };
    }
    case "soundstage": {
      // Rigging: tall truss towers around the stage.
      const g = new THREE.BoxGeometry(0.4, 1, 0.4);
      g.translate(0, 0.5, 0);
      return { geo: g, count: 10, ring: [13, 16], size: [9, 12], lift: 0, emissive: 0 };
    }
    case "void": {
      const g = new THREE.TorusGeometry(1, 0.03, 8, 64);
      return { geo: g, count: 8, ring: [10, 26], size: [2, 6], lift: 4, emissive: 1.2 };
    }
    default:
      return null;
  }
}

// --- the sky --------------------------------------------------------------------

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww;
}`;
const SKY_FRAG = /* glsl */ `
uniform vec3 uTop; uniform vec3 uBottom; uniform vec3 uHorizon; uniform vec3 uSun; uniform vec3 uSunDir; uniform vec3 uAccent;
uniform float uStars; uniform float uAurora; uniform float uTime;
varying vec3 vDir;
float h21(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 col = mix(uBottom, uTop, smoothstep(-0.08, 0.65, h));
  col = mix(col, uHorizon, exp(-abs(h) * 9.0) * 0.55);
  float s = max(dot(d, normalize(uSunDir)), 0.0);
  col += uSun * (pow(s, 600.0) * 3.0 + pow(s, 12.0) * 0.28 + pow(s, 3.0) * 0.06);
  if (uStars > 0.01) {
    vec2 g = vec2(atan(d.z, d.x) * 90.0, d.y * 90.0);
    vec2 id = floor(g);
    float r = h21(id);
    float star = step(0.985, r) * smoothstep(0.5, 0.0, length(fract(g) - 0.5));
    star *= 0.6 + 0.4 * sin(uTime * (1.0 + r * 3.0) + r * 40.0);
    col += vec3(star) * uStars * smoothstep(-0.05, 0.25, h);
  }
  if (uAurora > 0.01) {
    float band = sin(d.x * 5.0 + uTime * 0.15 + sin(d.z * 3.0 + uTime * 0.1) * 2.0);
    float a = smoothstep(0.6, 1.0, band) * smoothstep(0.08, 0.35, h) * smoothstep(0.85, 0.4, h);
    col += uAccent * a * uAurora * 0.7;
  }
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// --- particles ------------------------------------------------------------------

const P_VERT = /* glsl */ `
attribute float aSeed;
uniform float uTime; uniform vec3 uVel; uniform float uSway; uniform float uSize; uniform float uTwinkle; uniform vec3 uCenter;
varying float vA; varying float vSeed;
void main() {
  vec3 box = vec3(24.0, 9.0, 24.0);
  vec3 p = position + uVel * uTime * (0.6 + aSeed * 0.8);
  p.x += sin(uTime * 0.6 + aSeed * 31.0) * uSway;
  p.z += cos(uTime * 0.5 + aSeed * 17.0) * uSway;
  p = mod(p - uCenter + box * 0.5, box) - box * 0.5 + uCenter;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = min(uSize * (0.6 + aSeed * 0.8) * (60.0 / -mv.z), uSize * 7.0);
  vA = 1.0 - uTwinkle + uTwinkle * (0.5 + 0.5 * sin(uTime * (1.5 + aSeed * 4.0) + aSeed * 60.0));
  vA *= smoothstep(26.0, 8.0, -mv.z) * smoothstep(0.9, 2.6, -mv.z);
  vSeed = aSeed;
}`;
const P_FRAG = /* glsl */ `
uniform vec3 uColor; uniform float uOpacity; uniform float uRing;
varying float vA; varying float vSeed;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float r = length(c);
  float disc = smoothstep(0.5, 0.05, r);
  float ring = smoothstep(0.5, 0.4, r) * smoothstep(0.25, 0.38, r);
  float a = mix(disc, ring + disc * 0.15, uRing);
  if (a < 0.01) discard;
  gl_FragColor = vec4(uColor * (0.8 + vSeed * 0.4), a * vA * uOpacity);
}`;

interface ParticleLook {
  vel: [number, number, number];
  sway: number;
  size: number;
  twinkle: number;
  opacity: number;
  ring: number;
  colour: "key" | "glow" | "accent" | string;
}
const PARTICLE_LOOK: Record<ParticleKind, ParticleLook> = {
  none: { vel: [0, 0, 0], sway: 0, size: 0, twinkle: 0, opacity: 0, ring: 0, colour: "key" },
  dust: { vel: [0.08, 0.03, 0.05], sway: 0.35, size: 2.2, twinkle: 0.3, opacity: 0.45, ring: 0, colour: "key" },
  embers: { vel: [0.05, 0.7, 0], sway: 0.5, size: 3.2, twinkle: 0.6, opacity: 0.95, ring: 0, colour: "#ff9a4d" },
  snow: { vel: [0.05, -0.55, 0.02], sway: 0.6, size: 3, twinkle: 0, opacity: 0.85, ring: 0, colour: "#f4f8ff" },
  fireflies: { vel: [0.02, 0.05, 0.02], sway: 1.1, size: 3.4, twinkle: 0.9, opacity: 1, ring: 0, colour: "glow" },
  data: { vel: [0, 1.1, 0], sway: 0.05, size: 2, twinkle: 0.4, opacity: 0.9, ring: 0, colour: "accent" },
  bubbles: { vel: [0.02, 0.45, 0], sway: 0.35, size: 6, twinkle: 0.1, opacity: 0.6, ring: 1, colour: "glow" },
  petals: { vel: [0.25, -0.3, 0.1], sway: 0.9, size: 4, twinkle: 0.2, opacity: 0.9, ring: 0, colour: "accent" },
  stars: { vel: [0, 0, 0], sway: 0, size: 2.2, twinkle: 0.8, opacity: 0.9, ring: 0, colour: "#ffffff" },
  sparks: { vel: [0.1, 1.4, 0.05], sway: 0.2, size: 1.8, twinkle: 0.8, opacity: 1, ring: 0, colour: "#ffd27a" },
  ash: { vel: [0.12, -0.15, 0.04], sway: 0.5, size: 2.6, twinkle: 0, opacity: 0.55, ring: 0, colour: "#a9a29a" },
};

class Particles {
  points: THREE.Points;
  mat: THREE.ShaderMaterial;
  fade = 0;
  target = 0;
  constructor(n: number) {
    const pos = new Float32Array(n * 3);
    const seed = new Float32Array(n);
    for (let i = 0; i < n; i += 1) {
      pos.set([(Math.random() - 0.5) * 24, Math.random() * 9, (Math.random() - 0.5) * 24], i * 3);
      seed[i] = Math.random();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
    this.mat = new THREE.ShaderMaterial({
      vertexShader: P_VERT,
      fragmentShader: P_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uVel: { value: new THREE.Vector3() },
        uSway: { value: 0 },
        uSize: { value: 2 },
        uTwinkle: { value: 0 },
        uCenter: { value: new THREE.Vector3(0, 4, 0) },
        uColor: { value: new THREE.Color() },
        uOpacity: { value: 0 },
        uRing: { value: 0 },
      },
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
  }
  set(kind: ParticleKind, pal: { key: THREE.Color; glow: THREE.Color; accent: THREE.Color }) {
    const l = PARTICLE_LOOK[kind];
    const u = this.mat.uniforms;
    u.uVel.value.set(...l.vel);
    u.uSway.value = l.sway;
    u.uSize.value = l.size;
    u.uTwinkle.value = l.twinkle;
    u.uRing.value = l.ring;
    const c = l.colour === "key" ? pal.key : l.colour === "glow" ? pal.glow : l.colour === "accent" ? pal.accent : new THREE.Color(l.colour);
    u.uColor.value.copy(c);
    this.target = l.opacity;
  }
  dispose() {
    this.points.geometry.dispose();
    this.mat.dispose();
  }
}

// --- the environment ---------------------------------------------------------------

export interface EnvTargets {
  skyTop: THREE.Color;
  skyBottom: THREE.Color;
  fog: THREE.Color;
  ground: THREE.Color;
  key: THREE.Color;
  accent: THREE.Color;
  glow: THREE.Color;
}

export class Environment {
  root = new THREE.Group();
  world: WorldKind = "soundstage";
  private prevWorld: WorldKind = "soundstage";
  private tmpM = new THREE.Matrix4();
  private tmpS = new THREE.Vector3();
  private tmpP = new THREE.Vector3();
  private tmpQ = new THREE.Quaternion();
  private sky: THREE.Mesh;
  private skyU: Record<string, THREE.IUniform>;
  private ground: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  private hFrom: Float32Array;
  private hTo: Float32Array;
  private cFrom: Float32Array;
  private cTo: Float32Array;
  private blend = 1;
  private normalTick = 0;
  private scenery: ScenerySet[] = [];
  private hemi: THREE.HemisphereLight;
  readonly key: THREE.DirectionalLight;
  private rim: THREE.DirectionalLight;
  private accentLight: THREE.PointLight;
  private fog: THREE.Fog;
  private cur: EnvTargets;
  private to: EnvTargets;
  private rigCur = { elev: 40, azim: -30, key: 2, fill: 0.4, rim: 1, stars: 0, aurora: 0, near: 14, far: 70 };
  private rigTo = { ...this.rigCur };
  private particles: [Particles, Particles];
  private pIndex = 0;
  private quality: Quality;

  constructor(quality: Quality) {
    this.quality = quality;
    const mk = () => ({
      skyTop: new THREE.Color("#1b1d22"),
      skyBottom: new THREE.Color("#3a3e47"),
      fog: new THREE.Color("#30333a"),
      ground: new THREE.Color("#2a2c31"),
      key: new THREE.Color("#ffffff"),
      accent: new THREE.Color("#47e8ff"),
      glow: new THREE.Color("#bff8ff"),
    });
    this.cur = mk();
    this.to = mk();

    // Sky
    this.skyU = {
      uTop: { value: this.cur.skyTop.clone() },
      uBottom: { value: this.cur.skyBottom.clone() },
      uHorizon: { value: this.cur.fog.clone() },
      uSun: { value: new THREE.Color() },
      uSunDir: { value: new THREE.Vector3(0, 0.3, -1) },
      uAccent: { value: new THREE.Color() },
      uStars: { value: 0 },
      uAurora: { value: 0 },
      uTime: { value: 0 },
    };
    this.sky = new THREE.Mesh(
      new THREE.SphereGeometry(150, 32, 20),
      new THREE.ShaderMaterial({ vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, uniforms: this.skyU, side: THREE.BackSide, depthWrite: false, fog: false }),
    );
    this.sky.renderOrder = -10;
    this.sky.frustumCulled = false;
    this.root.add(this.sky);

    // Ground
    const seg = quality === "high" ? 120 : 80;
    const geo = new THREE.PlaneGeometry(GRID, GRID, seg, seg);
    geo.rotateX(-Math.PI / 2);
    const n = geo.attributes.position.count;
    geo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    this.hFrom = new Float32Array(n);
    this.hTo = new Float32Array(n);
    this.cFrom = new Float32Array(n * 3);
    this.cTo = new Float32Array(n * 3);
    this.ground = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.05, envMapIntensity: 0.6 }));
    this.ground.receiveShadow = true;
    this.root.add(this.ground);

    // Light
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x222222, 0.5);
    this.key = new THREE.DirectionalLight(0xffffff, 2);
    this.key.castShadow = true;
    const sm = quality === "high" ? 1024 : 512;
    this.key.shadow.mapSize.set(sm, sm);
    const sc = this.key.shadow.camera;
    sc.left = -12;
    sc.right = 12;
    sc.top = 12;
    sc.bottom = -12;
    sc.near = 1;
    sc.far = 70;
    this.key.shadow.bias = -0.0004;
    this.key.shadow.normalBias = 0.03;
    this.key.shadow.radius = 4;
    this.rim = new THREE.DirectionalLight(0xffffff, 1);
    this.accentLight = new THREE.PointLight(0xffffff, 6, 14, 1.6);
    this.accentLight.position.set(0, 3, -3);
    this.root.add(this.hemi, this.key, this.key.target, this.rim, this.accentLight);

    this.fog = new THREE.Fog(0x30333a, 14, 70);

    // Air
    const pn = quality === "high" ? 700 : 320;
    this.particles = [new Particles(pn), new Particles(pn)];
    this.root.add(this.particles[0].points, this.particles[1].points);
  }

  get fogObject(): THREE.Fog {
    return this.fog;
  }

  /** Move toward a new scene. `instant` skips the glide (first build). */
  setScene(s: SceneSpec, instant: boolean) {
    const p = s.palette;
    this.to.skyTop.set(p.skyTop);
    this.to.skyBottom.set(p.skyBottom);
    this.to.fog.set(p.fog);
    this.to.ground.set(p.ground);
    this.to.key.set(p.key);
    this.to.accent.set(p.accent);
    this.to.glow.set(p.glow);
    const rig = LIGHT_RIG[s.lighting];
    const night = s.world === "cosmos" || s.lighting === "moonlit" || s.lighting === "aurora";
    this.rigTo = {
      elev: rig.elev,
      azim: rig.azim,
      key: rig.key,
      fill: rig.fill,
      rim: rig.rim,
      stars: night || s.particles === "stars" ? 1 : s.lighting === "neon-dusk" ? 0.3 : 0,
      aurora: s.lighting === "aurora" ? 1 : 0,
      near: 6 + (1 - s.fog) * 16,
      far: 34 + (1 - s.fog) * 70,
    };

    // The ground: from where it is now, to the new world's shape and colour.
    const pos = this.ground.geometry.attributes.position as THREE.BufferAttribute;
    const col = this.ground.geometry.attributes.color as THREE.BufferAttribute;
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i += 1) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      this.hFrom[i] = pos.getY(i);
      this.cFrom[i * 3] = col.getX(i);
      this.cFrom[i * 3 + 1] = col.getY(i);
      this.cFrom[i * 3 + 2] = col.getZ(i);
      const h = heightOf(s.world, x, z);
      this.hTo[i] = h;
      groundColour(s.world, this.to.ground, this.to.accent, x, z, h, c);
      this.cTo[i * 3] = c.r;
      this.cTo[i * 3 + 1] = c.g;
      this.cTo[i * 3 + 2] = c.b;
    }
    const surf = SURFACE[s.world];
    const m = this.ground.material;
    if (m.flatShading !== surf.flat) {
      m.flatShading = surf.flat;
      m.needsUpdate = true;
    }
    m.roughness = surf.rough;
    m.metalness = surf.metal;
    this.prevWorld = instant ? s.world : this.world;
    this.world = s.world;
    this.blend = instant ? 0.999 : 0;

    // Far scenery: the old set sinks away, the new one grows in.
    for (const set of this.scenery) set.leaving = true;
    const sg = sceneryGeometry(s.world);
    if (sg) {
      const isCloud = s.world === "clouds";
      const isRing = s.world === "void";
      const mat = new THREE.MeshStandardMaterial({
        color: isCloud ? new THREE.Color(1, 1, 1).lerp(this.to.skyBottom, 0.25) : this.to.ground.clone().lerp(this.to.skyTop, 0.35),
        roughness: isCloud ? 1 : 0.7,
        metalness: s.world === "factory" || s.world === "soundstage" ? 0.6 : 0.05,
        emissive: isRing ? this.to.glow : this.to.accent,
        emissiveIntensity: sg.emissive,
        flatShading: s.world === "canyon" || s.world === "ice" || s.world === "desert",
        fog: true,
      });
      const mesh = new THREE.InstancedMesh(sg.geo, mat, sg.count);
      mesh.castShadow = false;
      mesh.receiveShadow = !isCloud;
      const base: THREE.Matrix4[] = [];
      const delay: number[] = [];
      const q = new THREE.Quaternion();
      const e = new THREE.Euler();
      const v = new THREE.Vector3();
      const sc = new THREE.Vector3();
      for (let i = 0; i < sg.count; i += 1) {
        let x = 0;
        let z = 0;
        // Keep the band behind the camera's usual side mostly clear.
        for (let k = 0; k < 6; k += 1) {
          const a = Math.random() * Math.PI * 2;
          const r = sg.ring[0] + Math.random() * (sg.ring[1] - sg.ring[0]);
          x = Math.cos(a) * r;
          z = Math.sin(a) * r;
          if (z < 8 || Math.random() < 0.25) break;
        }
        const size = sg.size[0] + Math.random() * (sg.size[1] - sg.size[0]);
        const y = heightOf(s.world, x, z) + sg.lift + (s.world === "cosmos" ? Math.random() * 10 : 0);
        if (s.world === "city") sc.set(1.5 + Math.random() * 3, size, 1.5 + Math.random() * 3);
        else if (s.world === "library" || s.world === "factory" || s.world === "soundstage") sc.set(1.6, size, 1.6);
        else if (isRing) sc.setScalar(size);
        else sc.set(size * (0.8 + Math.random() * 0.4), size * (isCloud ? 0.45 : 1), size * (0.8 + Math.random() * 0.4));
        e.set(isRing ? Math.random() * Math.PI : 0, Math.random() * Math.PI * 2, isRing ? Math.random() : 0);
        q.setFromEuler(e);
        base.push(new THREE.Matrix4().compose(v.set(x, y, z), q, sc.clone()));
        delay.push(Math.random() * 1.2);
      }
      const zero = new THREE.Matrix4().makeScale(0.0001, 0.0001, 0.0001);
      for (let i = 0; i < sg.count; i += 1) mesh.setMatrixAt(i, instant ? base[i] : zero);
      mesh.instanceMatrix.needsUpdate = true;
      this.root.add(mesh);
      this.scenery.push({ mesh, base, grow: instant ? 1.01 : 0, leaving: false, delay });
    }

    // Air
    const next = this.particles[1 - this.pIndex];
    next.set(s.particles, { key: this.to.key, glow: this.to.glow, accent: this.to.accent });
    this.particles[this.pIndex].target = 0;
    this.pIndex = 1 - this.pIndex;
    if (instant) {
      next.fade = next.target;
      for (const c2 of Object.keys(this.cur) as (keyof EnvTargets)[]) this.cur[c2].copy(this.to[c2]);
      this.rigCur = { ...this.rigTo };
    }
  }

  /** The ground height under (x, z) as it is drawn right now (mid-transition included). */
  heightAt(x: number, z: number): number {
    if (this.blend >= 1) return heightOf(this.world, x, z);
    const k = this.blend * this.blend * (3 - 2 * this.blend);
    return heightOf(this.world, x, z) * k + heightOf(this.prevWorld, x, z) * (1 - k);
  }

  update(t: number, dt: number, center: THREE.Vector3, reduced: boolean) {
    const k = 1 - Math.exp(-dt * 1.4);
    for (const c of Object.keys(this.cur) as (keyof EnvTargets)[]) this.cur[c].lerp(this.to[c], k);
    const r = this.rigCur;
    const rt = this.rigTo;
    for (const key of Object.keys(r) as (keyof typeof r)[]) r[key] += (rt[key] - r[key]) * k;

    // Sky and fog
    const u = this.skyU;
    (u.uTop.value as THREE.Color).copy(this.cur.skyTop);
    (u.uBottom.value as THREE.Color).copy(this.cur.skyBottom);
    (u.uHorizon.value as THREE.Color).copy(this.cur.fog);
    (u.uSun.value as THREE.Color).copy(this.cur.key);
    (u.uAccent.value as THREE.Color).copy(this.cur.accent);
    u.uStars.value = r.stars;
    u.uAurora.value = r.aurora;
    u.uTime.value = t;
    const el = THREE.MathUtils.degToRad(r.elev);
    const az = THREE.MathUtils.degToRad(r.azim);
    const sun = u.uSunDir.value as THREE.Vector3;
    sun.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
    this.fog.color.copy(this.cur.fog);
    this.fog.near = r.near;
    this.fog.far = r.far;

    // Light follows the action so the shadow map is spent where it is seen.
    this.key.color.copy(this.cur.key);
    this.key.intensity = r.key;
    this.key.position.copy(center).addScaledVector(sun, 30);
    this.key.target.position.copy(center);
    this.rim.color.copy(this.cur.accent);
    this.rim.intensity = r.rim;
    this.rim.position.set(center.x - sun.x * 20, 8, center.z - sun.z * 20);
    this.hemi.color.copy(this.cur.skyTop).lerp(this.cur.key, 0.4);
    this.hemi.groundColor.copy(this.cur.ground);
    this.hemi.intensity = r.fill * 2.2;
    this.accentLight.color.copy(this.cur.glow);
    this.accentLight.intensity = 5 + Math.sin(t * 0.7) * (reduced ? 0 : 0.8);

    // Ground glide
    if (this.blend < 1) {
      this.blend = Math.min(1, this.blend + dt / 2.6);
      const e = this.blend * this.blend * (3 - 2 * this.blend);
      const pos = this.ground.geometry.attributes.position as THREE.BufferAttribute;
      const col = this.ground.geometry.attributes.color as THREE.BufferAttribute;
      const pa = pos.array as Float32Array;
      const ca = col.array as Float32Array;
      for (let i = 0; i < this.hFrom.length; i += 1) {
        pa[i * 3 + 1] = this.hFrom[i] + (this.hTo[i] - this.hFrom[i]) * e;
        const j = i * 3;
        ca[j] = this.cFrom[j] + (this.cTo[j] - this.cFrom[j]) * e;
        ca[j + 1] = this.cFrom[j + 1] + (this.cTo[j + 1] - this.cFrom[j + 1]) * e;
        ca[j + 2] = this.cFrom[j + 2] + (this.cTo[j + 2] - this.cFrom[j + 2]) * e;
      }
      pos.needsUpdate = true;
      col.needsUpdate = true;
      this.normalTick += 1;
      if (this.normalTick % 3 === 0 || this.blend >= 1) this.ground.geometry.computeVertexNormals();
    }

    // Scenery grow / sink
    const tmp = this.tmpM;
    const s3 = this.tmpS;
    const p3 = this.tmpP;
    const q4 = this.tmpQ;
    for (let si = this.scenery.length - 1; si >= 0; si -= 1) {
      const set = this.scenery[si];
      const before = set.grow;
      set.grow = set.leaving ? set.grow - dt * 0.7 : Math.min(2.4, set.grow + dt * 0.7);
      if (set.leaving && set.grow <= 0) {
        this.root.remove(set.mesh);
        set.mesh.geometry.dispose();
        (set.mesh.material as THREE.Material).dispose();
        this.scenery.splice(si, 1);
        continue;
      }
      if (!set.leaving && before >= 2.4) continue;
      for (let i = 0; i < set.base.length; i += 1) {
        const g = THREE.MathUtils.clamp(set.grow - set.delay[i], 0, 1);
        const e = 1 - (1 - g) ** 3;
        set.base[i].decompose(p3, q4, s3);
        p3.y -= (1 - e) * s3.y * 0.6;
        s3.multiplyScalar(Math.max(0.0001, e));
        tmp.compose(p3, q4, s3);
        set.mesh.setMatrixAt(i, tmp);
      }
      set.mesh.instanceMatrix.needsUpdate = true;
    }

    // Air: crossfade, and the box of particles follows the action.
    for (const p of this.particles) {
      p.fade += (p.target - p.fade) * (1 - Math.exp(-dt * 1.2));
      p.mat.uniforms.uOpacity.value = reduced ? p.fade * 0.6 : p.fade;
      p.mat.uniforms.uTime.value = reduced ? t * 0.3 : t;
      p.mat.uniforms.uCenter.value.set(center.x, 4, center.z);
      p.points.visible = p.fade > 0.01;
    }
  }

  dispose() {
    this.sky.geometry.dispose();
    (this.sky.material as THREE.Material).dispose();
    this.ground.geometry.dispose();
    this.ground.material.dispose();
    for (const s of this.scenery) {
      s.mesh.geometry.dispose();
      (s.mesh.material as THREE.Material).dispose();
    }
    for (const p of this.particles) p.dispose();
    this.key.dispose();
    this.rim.dispose();
    this.accentLight.dispose();
    this.hemi.dispose();
  }
}

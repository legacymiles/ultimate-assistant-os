// ---------------------------------------------------------------------------
// Clouds — "four raindrops bouncing on clouds" (the owner's own words).
//
// A pastel sky film: a gradient dome with a soft sun (or moon), a sea of cloud
// banks far below and towering cumulus on the horizon, and ONE cloud per
// landing whose highest puff tops out exactly at the landing point — so a
// higher note is a higher cloud and the drop visibly lands ON it. A struck
// cloud squashes and springs back, puffs mist, rings and blushes in its
// voice's colour before fading back to white.
//
// Everything per frame is a pure function of film time t (and the camera's
// focus x): only the clouds in a window around the focus are written into the
// instanced buffer, from scratch, every frame — so scrubbing backwards, live
// playback and the frame-by-frame export always draw the same picture.
// ---------------------------------------------------------------------------

import * as THREE from "three";
import type { Landing } from "../film";
import type { PaletteDef } from "../grammar";
import { Bursts, Rings } from "./fx";
import { disposeAll, hash01, hashStr, type WorldCtx, type WorldKit, type WorldLook } from "./kit";

// ---------------------------------------------------------------------------
// Per-palette sky. The clouds world is never black: the dark palettes
// (moonlight, candy) get a luminous night / cotton-candy dusk instead.
// ---------------------------------------------------------------------------

interface SkyDef {
  zenith: string;
  mid: string;
  horizon: string;
  /** Below the horizon, seen between the banks of the cloud sea. */
  below: string;
  sun: string;
  /** Lit cloud colour and the soft colour shadowed sides keep. */
  cloud: string;
  shade: string;
  stars: number;
  sunSize: number;
  halo: number;
  ambientSky: string;
  ambientGround: string;
  hemi: number;
  keyColor: string;
  key: number;
  exposure: number;
}

function skyFor(pal: PaletteDef): SkyDef {
  switch (pal.id) {
    case "sunrise":
      return {
        zenith: "#4a72c2",
        mid: "#e795b2",
        horizon: "#f7ad8f",
        below: "#c98fae",
        sun: "#fff0d2",
        cloud: "#fff7f2",
        shade: "#c98aa8",
        stars: 0,
        sunSize: 0.0028,
        halo: 1,
        ambientSky: "#ffe6dc",
        ambientGround: "#b9a0c8",
        hemi: 1.6,
        keyColor: "#ffe2c0",
        key: 2.4,
        exposure: 1,
      };
    case "moonlight":
      return {
        zenith: "#16234a",
        mid: "#2f4377",
        horizon: "#7387b9",
        below: "#4a5e90",
        sun: "#e6eeff",
        cloud: "#dde6ff",
        shade: "#586b9e",
        stars: 1,
        sunSize: 0.0014,
        halo: 0.6,
        ambientSky: "#a3b5e8",
        ambientGround: "#2e3a64",
        hemi: 1.45,
        keyColor: "#dfe8ff",
        key: 1.6,
        exposure: 1.05,
      };
    case "candy":
      return {
        zenith: "#5b4fd6",
        mid: "#ff7ebd",
        horizon: "#ffa9cf",
        below: "#c77fb8",
        sun: "#fff3dc",
        cloud: "#fff3fb",
        shade: "#c486c0",
        stars: 0,
        sunSize: 0.0026,
        halo: 0.9,
        ambientSky: "#ffe4f2",
        ambientGround: "#a99ad8",
        hemi: 1.6,
        keyColor: "#fff0e0",
        key: 2.3,
        exposure: 1,
      };
    default: {
      // Any other palette: a golden-hour sky built from its own accent.
      const c = (a: string, b: string, k: number) => "#" + new THREE.Color(a).lerp(new THREE.Color(b), k).getHexString();
      return {
        zenith: c(pal.voices[1], "#3a4a86", 0.55),
        mid: c(pal.voices[0], "#ffffff", 0.45),
        horizon: c(pal.accent, "#ffffff", 0.45),
        below: c(pal.accent, "#ffffff", 0.6),
        sun: "#fff2d8",
        cloud: "#fff8f2",
        shade: c(pal.voices[1], "#ffffff", 0.55),
        stars: 0,
        sunSize: 0.0026,
        halo: 0.9,
        ambientSky: c(pal.accent, "#ffffff", 0.7),
        ambientGround: c(pal.voices[1], "#404060", 0.5),
        hemi: 1.55,
        keyColor: "#ffe8c8",
        key: 2.2,
        exposure: 1,
      };
    }
  }
}

/** Where the light comes from: ahead, above and to one side, like the sun in the dome. */
const KEY_DIR: [number, number, number] = [0.55, 0.75, -0.35];

export const cloudsLook = (pal: PaletteDef): WorldLook => {
  const s = skyFor(pal);
  const bg = "#" + new THREE.Color(s.horizon).lerp(new THREE.Color(s.below), 0.4).getHexString();
  return {
    background: bg,
    // Measured on screen 2026-12-23: full-strength light on white puffs blew
    // the frame out to a white haze, so the light is about half and the fog
    // starts further out — clouds keep their shading and the sky its colour.
    fog: { color: s.horizon, near: 12, far: 70 },
    bloom: { strength: 0.45, radius: 0.55, threshold: 0.95 },
    exposure: s.exposure * 0.82,
    env: 0.25,
    castLight: 0.8,
    ambient: { sky: s.ambientSky, ground: s.ambientGround, intensity: s.hemi * 0.36 },
    key: { color: s.keyColor, intensity: s.key * 1.05, dir: KEY_DIR },
  };
};

// ---------------------------------------------------------------------------
// The sky dome
// ---------------------------------------------------------------------------

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
}`;

const SKY_FRAG = /* glsl */ `
uniform vec3 uZenith;
uniform vec3 uMid;
uniform vec3 uHorizon;
uniform vec3 uBelow;
uniform vec3 uSun;
uniform vec3 uSunDir;
uniform float uSunSize;
uniform float uHalo;
uniform float uStars;
uniform float uFade;
varying vec3 vDir;

float hash3(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float noise3(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash3(i + vec3(0, 0, 0)), hash3(i + vec3(1, 0, 0)), f.x),
                 mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), f.x),
                 mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float fbm(vec3 p) {
  float a = 0.5;
  float v = 0.0;
  for (int i = 0; i < 4; i++) { v += a * noise3(p); p *= 2.03; a *= 0.5; }
  return v;
}

void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 col;
  if (h >= 0.0) {
    float a = pow(clamp(h, 0.0, 1.0), 0.5);
    col = mix(uHorizon, uMid, smoothstep(0.0, 0.42, a));
    col = mix(col, uZenith, smoothstep(0.32, 1.0, a));
  } else {
    col = mix(uHorizon, uBelow, smoothstep(0.0, 0.3, -h));
  }
  // Sun (or moon): a broad warm halo, a tighter glow and an HDR disc for the bloom.
  float s = max(dot(d, normalize(uSunDir)), 0.0);
  col += uSun * (pow(s, 5.0) * 0.26 + pow(s, 40.0) * 0.42) * uHalo;
  col += uSun * smoothstep(1.0 - uSunSize, 1.0 - uSunSize * 0.55, s) * 2.6;
  // High wispy cirrus, stretched along the horizon.
  float band = smoothstep(0.03, 0.16, h) * (1.0 - smoothstep(0.38, 0.7, h));
  float cir = smoothstep(0.5, 0.78, fbm(d * vec3(3.2, 15.0, 3.2) + vec3(4.1, 0.0, 1.7)));
  col = mix(col, mix(col, uSun, 0.7) + 0.05, cir * band * 0.32);
  // Stars on a moonlit night, above the haze only.
  if (uStars > 0.0) {
    vec3 cell = floor(d * 320.0);
    float st = step(0.9975, hash3(cell)) * smoothstep(0.08, 0.35, h);
    col += vec3(st) * 0.9 * uStars * (0.6 + 0.4 * hash3(cell + 7.0));
  }
  // A little dither so the long gradient never bands.
  col += (hash3(vec3(gl_FragCoord.xy, 1.0)) - 0.5) / 255.0;
  gl_FragColor = vec4(col, uFade);
}`;

// ---------------------------------------------------------------------------
// Cloud material: lit, rough, with soft shaded sides, a silver lining on the
// rim and (on the landing clouds) a per-instance glow added to the emissive.
// ---------------------------------------------------------------------------

function cloudMaterial(sky: SkyDef, glow: boolean, emissive: number, rim: number): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    color: "#ffffff",
    roughness: 1,
    metalness: 0,
    emissive: new THREE.Color(sky.shade),
    emissiveIntensity: emissive,
    envMapIntensity: 0.4,
  });
  const rc = new THREE.Color(sky.sun);
  const v = (x: number) => x.toFixed(4);
  m.onBeforeCompile = (shader) => {
    if (glow) {
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nattribute vec3 aGlow;\nvarying vec3 vGlow;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvGlow = aGlow;");
    }
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", glow ? "#include <common>\nvarying vec3 vGlow;" : "#include <common>")
      .replace(
        "#include <emissivemap_fragment>",
        [
          "#include <emissivemap_fragment>",
          "float cloudRim = pow(1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), 2.6);",
          `totalEmissiveRadiance += vec3(${v(rc.r)}, ${v(rc.g)}, ${v(rc.b)}) * cloudRim * ${v(rim)};`,
          glow ? "totalEmissiveRadiance += vGlow;" : "",
        ].join("\n"),
      );
  };
  m.customProgramCacheKey = () => `motion-lab-cloud-${glow ? 1 : 0}-${rc.getHexString()}-${v(rim)}`;
  return m;
}

const WINDOW_BACK = 14;
const WINDOW_AHEAD = 44;
const CAP: Record<WorldCtx["quality"], number> = { low: 2500, medium: 5000, high: 7000, final: 9000 };

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const smoothstep = (a: number, b: number, x: number) => {
  const k = clamp01((x - a) / (b - a));
  return k * k * (3 - 2 * k);
};

export function buildClouds(ctx: WorldCtx): WorldKit {
  const { act, pal, scene, film, quality } = ctx;
  const sky = skyFor(pal);
  const bag: (THREE.BufferGeometry | THREE.Material | THREE.Texture)[] = [];
  const group = new THREE.Group();
  scene.add(group);

  // --- Sky dome: follows the focus along x, fades with the act. -----------
  const sunDir = new THREE.Vector3(KEY_DIR[0], 0.2, KEY_DIR[2]).normalize();
  const skyU = {
    uZenith: { value: new THREE.Color(sky.zenith) },
    uMid: { value: new THREE.Color(sky.mid) },
    uHorizon: { value: new THREE.Color(sky.horizon) },
    uBelow: { value: new THREE.Color(sky.below) },
    uSun: { value: new THREE.Color(sky.sun) },
    uSunDir: { value: sunDir },
    uSunSize: { value: sky.sunSize },
    uHalo: { value: sky.halo },
    uStars: { value: sky.stars },
    uFade: { value: 1 },
  };
  const skyGeo = new THREE.SphereGeometry(150, 48, 24);
  const skyMat = new THREE.ShaderMaterial({
    uniforms: skyU,
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    side: THREE.BackSide,
    fog: false,
    depthWrite: false,
    transparent: true,
  });
  bag.push(skyGeo, skyMat);
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyMesh.frustumCulled = false;
  // Drawn first of everything transparent, so mist and rings stay in front of it.
  skyMesh.renderOrder = -1000;
  skyMesh.position.set((act.x0 + act.x1) / 2, 4, 0);
  // If the stage stops updating this world (a scrub far away), the dome hides
  // itself instead of hanging over another act.
  let fresh = false;
  skyMesh.onBeforeRender = () => {
    if (!fresh) skyU.uFade.value = 0;
    fresh = false;
  };
  group.add(skyMesh);

  const actIdx = film.acts.indexOf(act);
  const isFirst = actIdx <= 0;
  const isLast = actIdx < 0 || actIdx === film.acts.length - 1;
  const fadeAt = (t: number) => {
    const fin = isFirst ? 1 : smoothstep(act.startSec - 0.8, act.startSec + 0.4, t);
    const fout = isLast ? 1 : 1 - smoothstep(act.endSec - 0.8, act.endSec + 0.4, t);
    return Math.min(fin, fout);
  };

  // --- Distant banks: a sea of cloud below and cumulus towers on the horizon.
  let seed = (hashStr(`${act.startSec}:${act.x0}:${pal.id}`) % 2147483646) + 1;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const xa = act.x0 - 30;
  const xb = act.x1 + 55;
  const span = Math.max(1, xb - xa);
  const dense = quality === "low" ? 0.5 : quality === "medium" ? 0.8 : 1;
  const seaN = Math.min(4200, Math.round((span / 3) * 6 * dense));
  const towerN = Math.min(1400, Math.round((span / 6) * 2 * 3 * dense));
  const bankGeo = new THREE.IcosahedronGeometry(1, quality === "low" ? 1 : 2);
  const bankMat = cloudMaterial(sky, false, 0.38, 0.5);
  bag.push(bankGeo, bankMat);
  const banks = new THREE.InstancedMesh(bankGeo, bankMat, Math.max(1, seaN + towerN));
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const p3 = new THREE.Vector3();
  const s3 = new THREE.Vector3();
  const cA = new THREE.Color(sky.cloud);
  const cB = new THREE.Color(sky.shade);
  const cH = new THREE.Color(sky.horizon);
  const tmp = new THREE.Color();
  let bi = 0;
  for (let i = 0; i < seaN; i += 1) {
    const z = (rnd() * 2 - 1) * 34;
    p3.set(xa + rnd() * span, -3.4 - rnd() * 2.6 - Math.abs(z) * 0.04, z);
    s3.set(2.4 + rnd() * 2.8, 0.7 + rnd() * 0.8, 1.8 + rnd() * 2.2);
    q.setFromAxisAngle(up, rnd() * Math.PI);
    m4.compose(p3, q, s3);
    banks.setMatrixAt(bi, m4);
    // Lower humps sit in their neighbours' shade; far ones drift toward the haze.
    tmp.copy(cA).lerp(cB, 0.15 + rnd() * 0.3).lerp(cH, clamp01(Math.abs(z) / 60));
    banks.setColorAt(bi, tmp);
    bi += 1;
  }
  for (let i = 0; i < towerN; i += 1) {
    const side = rnd() < 0.5 ? -1 : 1;
    const z = side * (22 + rnd() * 16);
    const tall = 2.2 + rnd() * 5;
    p3.set(xa + rnd() * span, -6 + tall * (0.3 + rnd() * 0.5), z);
    s3.set(3 + rnd() * 5, tall, 2.5 + rnd() * 3.5);
    q.setFromAxisAngle(up, rnd() * Math.PI);
    m4.compose(p3, q, s3);
    banks.setMatrixAt(bi, m4);
    tmp.copy(cA).lerp(cB, 0.1 + rnd() * 0.25).lerp(cH, 0.25 + rnd() * 0.2);
    banks.setColorAt(bi, tmp);
    bi += 1;
  }
  banks.count = bi;
  banks.frustumCulled = false;
  group.add(banks);

  // --- One cloud per landing ----------------------------------------------
  const clouds = ctx.landings.filter((l) => l.world === "clouds");
  const nC = clouds.length;
  const xs = new Float64Array(nC);
  const firstPuff = new Int32Array(nC + 1);
  const floorY = new Float32Array(nC);
  const yawC = new Float32Array(nC);
  const yawS = new Float32Array(nC);
  const phase = new Float32Array(nC);
  // Per puff: local offset (x, y, z), radii (x, y, z), own yaw (cos, sin), breath phase, tint rgb.
  const puffLocal: number[] = [];
  const puffTint: number[] = [];
  let total = 0;
  for (let i = 0; i < nC; i += 1) {
    const l = clouds[i];
    xs[i] = l.pos.x;
    firstPuff[i] = total;
    const sd = hashStr(l.id || `${l.atSec}:${l.voice}:${l.midi}`);
    const h = (k: number) => hash01(sd + k * 7919);
    const r0 = (0.2 + 0.07 * h(1)) * (l.chordTone ? 0.78 : 1) * (0.92 + 0.16 * l.strength);
    const W = (0.6 + 0.4 * h(2)) * (l.chordTone ? 0.8 : 1);
    const D = W * (0.5 + 0.2 * h(3));
    const count = 5 + Math.floor(h(4) * 5);
    const crownSy = r0 * 0.92;
    const floor = -2 * crownSy;
    floorY[i] = floor;
    const yaw = (h(5) - 0.5) * 0.9;
    yawC[i] = Math.cos(yaw);
    yawS[i] = Math.sin(yaw);
    phase[i] = h(6) * Math.PI * 2;
    const add = (x: number, y: number, z: number, rx: number, ry: number, rz: number, k: number, low: number) => {
      const a = (h(40 + k) - 0.5) * 1.2;
      puffLocal.push(x, y, z, rx, ry, rz, Math.cos(a), Math.sin(a), h(60 + k) * Math.PI * 2);
      // Lower puffs sit in a little shade; each cloud leans a touch warm or cool.
      tmp.copy(cA).lerp(cB, low * 0.32 + h(80 + k) * 0.08);
      puffTint.push(tmp.r, tmp.g, tmp.b);
      total += 1;
    };
    // The crown: centred under the landing, its top exactly at the landing point.
    add(0, -crownSy, 0, r0 * 1.05, crownSy, r0, 0, 0);
    // Shoulders and the rest of the heap, every top below the crown's, all
    // resting on one flat bottom.
    for (let k = 1; k < count - 1; k += 1) {
      const shoulder = k <= 2;
      const sideX = shoulder ? (k === 1 ? -1 : 1) * W * (0.26 + 0.12 * h(10 + k)) : (h(10 + k) * 2 - 1) * W * 0.5;
      const z = (h(20 + k) * 2 - 1) * D * (shoulder ? 0.2 : 0.5);
      const rs = r0 * (shoulder ? 0.72 + 0.16 * h(30 + k) : 0.5 + 0.25 * h(30 + k));
      const drop = shoulder ? 0.08 + 0.12 * h(50 + k) : 0.14 + 0.18 * h(50 + k);
      const sy = Math.max(r0 * 0.25, Math.min(rs * 0.85, (-floor - drop) / 2));
      add(sideX, -drop - sy, z, rs, sy, rs * (0.85 + 0.25 * h(70 + k)), k, clamp01(drop / (-floor)));
    }
    // The base: wide and flat, so the bottom reads as a real cumulus floor.
    const sb = r0 * 0.38;
    add(0, floor + sb, 0, W * 0.52, sb, D * 0.55, count - 1, 1);
  }
  firstPuff[nC] = total;
  const local = new Float32Array(puffLocal);
  const tint = new Float32Array(puffTint);

  const cap = Math.max(1, Math.min(total, CAP[quality]));
  const puffGeo = quality === "low" ? new THREE.SphereGeometry(1, 12, 8) : new THREE.SphereGeometry(1, 18, 12);
  const glowArr = new Float32Array(cap * 3);
  const glowAttr = new THREE.InstancedBufferAttribute(glowArr, 3);
  glowAttr.setUsage(THREE.DynamicDrawUsage);
  puffGeo.setAttribute("aGlow", glowAttr);
  const puffMat = cloudMaterial(sky, true, 0.24, 0.42);
  bag.push(puffGeo, puffMat);
  const puffs = new THREE.InstancedMesh(puffGeo, puffMat, cap);
  puffs.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  puffs.setColorAt(0, cA);
  puffs.instanceColor!.setUsage(THREE.DynamicDrawUsage);
  puffs.frustumCulled = false;
  puffs.count = 0;
  group.add(puffs);
  const mat = puffs.instanceMatrix.array as Float32Array;
  const col = puffs.instanceColor!.array as Float32Array;

  // --- Landing reactions ---------------------------------------------------
  const voiceCol = pal.voices.map((c) => new THREE.Color(c));
  const white = new THREE.Color("#ffffff");
  const mist = new Bursts(scene, quality === "low" ? 220 : 640, {
    perHit: 11,
    life: 0.9,
    speed: [0.25, 0.95],
    up: 0.3,
    gravity: 0.25,
    buoyancy: 0.55,
    drag: 3.2,
    size: 0.13,
    lift: 0.02,
    power: 0.85,
    color: (l, r) => white.clone().lerp(voiceCol[l.voice] ?? white, 0.12 + r * 0.12),
  }, clouds);
  const rings = new Rings(scene, quality === "low" ? 48 : 120, {
    life: 0.7,
    from: 0.06,
    to: 0.85,
    echoes: 2,
    lift: 0.014,
    power: 0.9,
    color: (l) => (voiceCol[l.voice] ?? white).clone().lerp(white, 0.5),
  }, clouds);

  const lowerBound = (x: number) => {
    let lo = 0;
    let hi = nC;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (xs[mid] < x) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };

  return {
    kind: "clouds",
    look: cloudsLook(pal),
    surfaceY: () => 0,
    update(t, focusX) {
      skyMesh.position.set(focusX, 4, 0);
      skyU.uFade.value = fadeAt(t);
      fresh = true;

      const a = lowerBound(focusX - WINDOW_BACK);
      const b = lowerBound(focusX + WINDOW_AHEAD);
      let n = 0;
      for (let i = a; i < b; i += 1) {
        const p0 = firstPuff[i];
        const p1 = firstPuff[i + 1];
        if (n + (p1 - p0) > cap) break;
        const l: Landing = clouds[i];
        const d = t - l.atSec;
        // Squash and spring back: zero at the hit (the drop meets the crown's top),
        // deepest ~0.08 s later, a damped wobble gone in ~0.7 s.
        const w = d >= 0 && d < 0.8 ? 0.44 * Math.exp(-5.5 * d) * Math.sin(19 * d) * (0.75 + 0.35 * l.strength) : 0;
        const sy = 1 - w;
        const sxz = 1 + w * 0.43;
        // Gentle bob and drift, held still around the landing.
        const gate = smoothstep(0.25, 0.8, Math.abs(d));
        const ph = phase[i];
        const by = (0.07 * Math.sin(t * 0.9 + ph) + 0.025 * Math.sin(t * 2.1 + ph * 1.7)) * gate;
        const bx = 0.035 * Math.sin(t * 0.55 + ph * 2.3) * gate;
        const bz = 0.03 * Math.cos(t * 0.47 + ph * 0.7) * gate;
        // The blush: a hint as the drop arrives, the voice's colour at the hit, back to white.
        const k = d >= 0 ? Math.exp(-d * 3.2) * (0.55 + 0.45 * l.strength) : d > -0.3 ? 0.15 * (1 + d / 0.3) : 0;
        const vc = voiceCol[l.voice] ?? white;
        const gr = vc.r * k * 1.25 + k * 0.15;
        const gg = vc.g * k * 1.25 + k * 0.15;
        const gb = vc.b * k * 1.25 + k * 0.15;
        const cc = yawC[i];
        const cs = yawS[i];
        const fl = floorY[i];
        const lx = l.pos.x + bx;
        const ly = l.pos.y + by;
        const lz = l.pos.z + bz;
        for (let p = p0; p < p1; p += 1) {
          const o = p * 9;
          const px = local[o];
          const py = local[o + 1];
          const pz = local[o + 2];
          const breath = 1 + 0.035 * Math.sin(t * 1.1 + local[o + 8]) * gate;
          // Cloud yaw, then squash about the flat bottom.
          const rx = (px * cc + pz * cs) * sxz;
          const rz = (-px * cs + pz * cc) * sxz;
          const ry = fl + (py - fl) * sy;
          const sx = local[o + 3] * sxz * breath;
          const syy = local[o + 4] * sy * breath;
          const sz = local[o + 5] * sxz * breath;
          // Puff's own yaw on top of the cloud's.
          const pc = local[o + 6] * cc - local[o + 7] * cs;
          const ps = local[o + 7] * cc + local[o + 6] * cs;
          const e = n * 16;
          mat[e] = pc * sx;
          mat[e + 1] = 0;
          mat[e + 2] = -ps * sx;
          mat[e + 3] = 0;
          mat[e + 4] = 0;
          mat[e + 5] = syy;
          mat[e + 6] = 0;
          mat[e + 7] = 0;
          mat[e + 8] = ps * sz;
          mat[e + 9] = 0;
          mat[e + 10] = pc * sz;
          mat[e + 11] = 0;
          mat[e + 12] = lx + rx;
          mat[e + 13] = ly + ry;
          mat[e + 14] = lz + rz;
          mat[e + 15] = 1;
          const c3 = n * 3;
          const tk = k * 0.45;
          col[c3] = tint[p * 3] + (vc.r - tint[p * 3]) * tk;
          col[c3 + 1] = tint[p * 3 + 1] + (vc.g - tint[p * 3 + 1]) * tk;
          col[c3 + 2] = tint[p * 3 + 2] + (vc.b - tint[p * 3 + 2]) * tk;
          glowArr[c3] = gr;
          glowArr[c3 + 1] = gg;
          glowArr[c3 + 2] = gb;
          n += 1;
        }
      }
      puffs.count = n;
      const im = puffs.instanceMatrix;
      im.clearUpdateRanges();
      im.addUpdateRange(0, Math.max(1, n) * 16);
      im.needsUpdate = true;
      const ic = puffs.instanceColor!;
      ic.clearUpdateRanges();
      ic.addUpdateRange(0, Math.max(1, n) * 3);
      ic.needsUpdate = true;
      glowAttr.clearUpdateRanges();
      glowAttr.addUpdateRange(0, Math.max(1, n) * 3);
      glowAttr.needsUpdate = true;

      mist.update(t);
      rings.update(t);
    },
    dispose() {
      mist.dispose();
      rings.dispose();
      group.removeFromParent();
      banks.dispose();
      puffs.dispose();
      disposeAll(bag);
    },
  };
}

// ---------------------------------------------------------------------------
// The Endless Keyboard — "5 people who are falling on a super cool colorful
// endless keyboard on the floor to the rhythm of the beats".
//
// A giant glossy candy keyboard lies on the floor: its keys run ACROSS z (pitch,
// exactly where `placeOn("keyboard")` puts each note) and the whole keyboard
// repeats along x (time) in tiles, so it stretches to the horizon. Neon seams
// glow up between the keys, black keys wear a coloured collar, and a candy
// night sky with giant glowing planets and searchlight beams hangs behind it.
//
// Every landing presses the key it lands on: the key dips, springs back with a
// little overshoot, flares in the lander's colour and keeps a faint residual
// glow, throws confetti, a shock ring and a light column. All of it is a pure
// function of film time t — only the bookkeeping of which instances were
// touched last frame is kept, so scrubbing backwards is exact.
// ---------------------------------------------------------------------------

import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { KEY_W, isSharp, whiteIndex, type Landing } from "../film";
import { Bursts, Rings } from "./fx";
import { disposeAll, easeOut, landingsNear, type WorldCtx, type WorldKit, type WorldLook } from "./kit";

/** Length of one keyboard tile along x (time). */
const TILE = 1.1;
const GAP_X = 0.05;
const WHITE_TOP = 0.34;
const BLACK_TOP = 0.46;
const KEY_BOTTOM = 0.02;
const WHITE_LEN = TILE - GAP_X;
const WHITE_DEPTH = KEY_W - 0.03;
const WHITE_H = WHITE_TOP - KEY_BOTTOM;
const BLACK_LEN = 0.62 * TILE;
const BLACK_DEPTH = 0.56 * KEY_W;
const BLACK_H = BLACK_TOP - KEY_BOTTOM;
const RIM_H = 0.018;
const RIM_Y = BLACK_TOP - 0.05;
/** Extra keys either side of the played range, fading into the fog. */
const EXTRA_KEYS = 6;
/** Tiles per instanced chunk, so the frustum culls what is off screen. */
const CHUNK = 24;
/** Seconds either side of t that a press can still be animating. */
const WINDOW = 2.5;
/** The faint glow a key keeps after it has been played. */
const RESIDUAL = 0.16;
const DIP = 0.08;
const W60 = whiteIndex(60);

/** White keys followed by a black key: C, D, F, G, A (diatonic index mod 7). */
const HAS_BLACK = [true, true, false, true, true, true, false];

const zWhite = (w: number) => -(w - W60) * KEY_W;
const mod = (a: number, n: number) => ((a % n) + n) % n;

/** The key's top drops ~0.08 in 40 ms from the landing, then springs back over 0.35 s with a small overshoot. */
function dipAt(age: number, strength: number): number {
  if (age < 0) return 0;
  const depth = DIP * (0.8 + 0.25 * strength);
  if (age < 0.04) return depth * easeOut(age / 0.04);
  const k = (age - 0.04) / 0.35;
  if (k >= 1) return 0;
  return depth * Math.exp(-k * 3.2) * Math.cos(k * Math.PI * 1.5);
}

/** HDR glow of a pressed key: a hot flash, a 2.2 s tail, then the faint residual for good. */
function glowAt(age: number, strength: number): number {
  if (age < 0) return 0;
  if (age >= 2.2) return RESIDUAL;
  const k = 1 - age / 2.2;
  const flash = 3.1 * (0.6 + 0.5 * strength) * Math.exp(-age * 7);
  return RESIDUAL + (flash + 0.9 * k) * k;
}

export const keyboardLook = (pal: WorldCtx["pal"]): WorldLook => {
  // Deep purple, never black: a near-black palette void is lifted toward its haze.
  const bg = new THREE.Color(pal.void);
  const lum = 0.2126 * bg.r + 0.7152 * bg.g + 0.0722 * bg.b;
  if (lum < 0.004) bg.lerp(new THREE.Color(pal.haze), 0.45);
  return {
    background: `#${bg.getHexString()}`,
    fog: { color: pal.haze, near: 6, far: 38 },
    // Tuned on screen 2026-12-23: at full studio light the glossy keys went
    // pure white. Lower fill, a real key light, bloom only on what glows.
    bloom: { strength: 0.6, radius: 0.5, threshold: 0.9 },
    exposure: 0.85,
    env: 0.3,
    castLight: 1.0,
    ambient: { sky: "#f4dcff", ground: pal.surface, intensity: 0.4 },
    key: { color: "#fff2fb", intensity: 0.8, dir: [0.35, 1, 0.45] },
  };
};

const SKY_VERT = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const SKY_FRAG = /* glsl */ `
uniform vec3 uVoid;
uniform vec3 uHaze;
uniform vec3 uCols[5];
uniform float uTime;
uniform float uBeat;
uniform float uX0;
uniform float uX1;
varying vec3 vWorld;

float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float angDiff(float a, float b) { return atan(sin(a - b), cos(a - b)); }
vec3 dirOf(float az, float el) { return vec3(cos(el) * cos(az), sin(el), cos(el) * sin(az)); }

void main() {
  // Only this act's sky: fade out once the camera has left the keyboard's stretch of x.
  float outside = max(uX0 - cameraPosition.x, cameraPosition.x - uX1);
  float vis = 1.0 - smoothstep(0.0, 4.0, outside);
  if (vis <= 0.001) discard;

  vec3 d = normalize(vWorld - cameraPosition);
  float e = d.y;
  float az = atan(d.z, d.x);

  // Candy night gradient: glowing haze at the horizon, deep void overhead.
  vec3 col = mix(uHaze * 1.5, uVoid, smoothstep(0.0, 0.5, e));
  col = mix(col, uVoid * 0.65, smoothstep(0.5, 1.0, e));
  // A horizon band that drifts between the palette's colours and breathes on the beat.
  vec3 band = mix(uCols[0], uCols[4], 0.5 + 0.5 * sin(az * 1.5 + uTime * 0.05));
  col += band * exp(-abs(e - 0.015) * 16.0) * (0.42 + 0.18 * uBeat);
  // Below the horizon: the floor's dark.
  col = mix(uVoid * 0.6, col, smoothstep(-0.22, 0.0, e));

  // Searchlight beams rising from beyond the horizon, sweeping slowly.
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    float base = -1.25 + fi * 0.5 + 0.22 * sin(uTime * 0.13 + fi * 1.7);
    float lean = 0.55 * sin(fi * 2.3 + 0.4);
    float a = angDiff(az, base + lean * e);
    float w = 0.018 + 0.05 * e;
    float beam = exp(-(a * a) / (w * w)) * smoothstep(-0.01, 0.04, e) * pow(max(0.0, 1.0 - e), 2.6);
    col += uCols[int(mod(fi, 5.0))] * beam * (0.32 + 0.22 * uBeat);
  }

  // Three giant soft planets with candy rings, floating far ahead.
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float pAz = -0.75 + fi * 0.75 + 0.03 * sin(uTime * 0.07 + fi);
    float pEl = 0.13 + 0.07 * fi + 0.012 * sin(uTime * 0.21 + fi * 2.0);
    vec3 c = dirOf(pAz, pEl);
    float ang = acos(clamp(dot(d, c), -1.0, 1.0));
    float r = 0.075 + 0.03 * fi;
    vec3 pc = uCols[int(mod(fi * 2.0 + 1.0, 5.0))];
    float disc = 1.0 - smoothstep(r * 0.92, r, ang);
    float shade = 0.55 + 0.45 * clamp(dot(normalize(d - c), vec3(0.0, 1.0, 0.0)) * 0.5 + 0.5, 0.0, 1.0);
    col = mix(col, pc * 0.55 * shade, disc * 0.85);
    col += pc * exp(-pow(ang / (r * 2.4), 2.0)) * 0.22;
    float ringR = r * (1.9 + 0.15 * sin(uTime * 0.3 + fi));
    float ring = exp(-pow((ang - ringR) / (r * 0.07), 2.0));
    col += uCols[int(mod(fi * 2.0 + 3.0, 5.0))] * ring * (0.75 + 0.35 * uBeat);
  }

  // Twinkling candy stars overhead.
  vec2 g = vec2(az * 70.0, e * 70.0);
  vec2 id = floor(g);
  float hs = h21(id);
  if (hs > 0.982 && e > 0.08) {
    vec2 f = fract(g) - 0.5;
    float s = exp(-dot(f, f) * 40.0) * (0.5 + 0.5 * sin(uTime * (1.2 + hs * 3.0) + hs * 60.0));
    col += uCols[int(mod(floor(hs * 1000.0), 5.0))] * s * 0.9;
  }

  gl_FragColor = vec4(col, vis);
}
`;

const BEAM_VERT = /* glsl */ `
varying float vY;
varying vec3 vCol;
void main() {
  vY = position.y;
  #ifdef USE_INSTANCING_COLOR
    vCol = instanceColor;
  #else
    vCol = vec3(1.0);
  #endif
  vec4 p = vec4(position, 1.0);
  #ifdef USE_INSTANCING
    p = instanceMatrix * p;
  #endif
  gl_Position = projectionMatrix * modelViewMatrix * p;
}
`;

const BEAM_FRAG = /* glsl */ `
varying float vY;
varying vec3 vCol;
void main() {
  float a = pow(1.0 - clamp(vY, 0.0, 1.0), 2.2) * smoothstep(0.0, 0.06, vY);
  gl_FragColor = vec4(vCol, a);
}
`;

interface HitKey {
  black: boolean;
  chunk: number;
  /** Index in the chunk's key mesh (and rim mesh for a black key). */
  idx: number;
  /** Index in the glow overlay of its kind. */
  glow: number;
  x: number;
  z: number;
  col: THREE.Color;
  /** Its presses, time-sorted. */
  hits: Landing[];
}

interface Chunk {
  group: THREE.Group;
  whites: THREE.InstancedMesh;
  blacks: THREE.InstancedMesh | null;
  rims: THREE.InstancedMesh | null;
  centerX: number;
}

export function buildKeyboard(ctx: WorldCtx): WorldKit {
  const { act, landings, pal, scene, film, quality } = ctx;
  const bag: (THREE.BufferGeometry | THREE.Material | THREE.Texture)[] = [];
  const group = new THREE.Group();
  scene.add(group);
  const look = keyboardLook(pal);
  const notes = landings.filter((l) => l.world === "keyboard");

  // ---- Extent: the played range ± extra keys; the act's x ± a margin (endless where no other world follows).
  let wLo = Infinity;
  let wHi = -Infinity;
  for (const l of notes) {
    const w = whiteIndex(l.midi);
    wLo = Math.min(wLo, w);
    wHi = Math.max(wHi, w + (isSharp(l.midi) ? 1 : 0));
  }
  if (!Number.isFinite(wLo)) {
    wLo = W60 - 7;
    wHi = W60 + 7;
  }
  const wMin = wLo - EXTRA_KEYS;
  const wMax = wHi + EXTRA_KEYS;
  const nW = wMax - wMin + 1;
  const blackWs: number[] = [];
  for (let w = wMin; w < wMax; w += 1) if (HAS_BLACK[mod(w, 7)]) blackWs.push(w);
  const nB = blackWs.length;
  const bSlot = new Map<number, number>();
  blackWs.forEach((w, i) => bSlot.set(w, i));

  const actIdx = film.acts.indexOf(act);
  const hasPrev = actIdx > 0;
  const hasNext = actIdx >= 0 && actIdx < film.acts.length - 1;
  const xs = act.x0 - (hasPrev ? 1.5 : 16);
  const xe = act.x1 + (hasNext ? 1.5 : 32);
  const kA = Math.floor(xs / TILE);
  const kB = Math.ceil(xe / TILE);
  const nTiles = Math.max(1, kB - kA);

  // ---- Colours: a glossy candy rainbow by pitch class, shifted by octave, fading at the edges.
  const voiceCol = pal.voices.map((c) => new THREE.Color(c));
  const lerpC = (a: THREE.Color, b: THREE.Color, k: number) => a.clone().lerp(b, k);
  const rainbow = [
    voiceCol[0],
    lerpC(voiceCol[0], voiceCol[2], 0.5),
    voiceCol[2],
    voiceCol[1],
    voiceCol[3],
    voiceCol[4],
    lerpC(voiceCol[4], voiceCol[0], 0.5),
  ];
  const white = new THREE.Color(1, 1, 1);
  const surface = new THREE.Color(pal.surface);
  const hsl = { h: 0, s: 0, l: 0 };
  const keyColour = (w: number): THREE.Color => {
    const c = rainbow[mod(w, 7)].clone();
    const octave = Math.floor((w - W60) / 7);
    c.getHSL(hsl);
    c.setHSL(mod(hsl.h + octave * 0.035, 1), Math.min(1, hsl.s * 1.05), Math.min(0.78, Math.max(0.42, hsl.l)));
    c.lerp(white, 0.1);
    const out = Math.max(wLo - w, w - wHi, 0);
    if (out > 0) c.lerp(surface, Math.min(0.9, (out / (EXTRA_KEYS + 1)) ** 1.2 * 0.95));
    return c;
  };
  const whiteCols = Array.from({ length: nW }, (_, i) => keyColour(wMin + i));
  const rimCol = (w: number) => whiteCols[w - wMin].clone().lerp(whiteCols[Math.min(nW - 1, w + 1 - wMin)], 0.5);

  // ---- Which tile + key every landing presses; black keys slide within their tile to sit under their landings.
  const tileOf = (x: number) => Math.max(kA, Math.min(kB - 1, Math.floor(x / TILE)));
  const blackShift = new Map<number, number>();
  {
    const spans = new Map<number, [number, number]>();
    for (const l of notes) {
      if (!isSharp(l.midi)) continue;
      const k = tileOf(l.pos.x);
      const id = k * 4096 + mod(whiteIndex(l.midi) - wMin, 4096);
      const s = spans.get(id);
      if (s) {
        s[0] = Math.min(s[0], l.pos.x);
        s[1] = Math.max(s[1], l.pos.x);
      } else spans.set(id, [l.pos.x, l.pos.x]);
    }
    for (const [id, [a, b]] of spans) {
      const k = Math.floor(id / 4096);
      const t0 = k * TILE;
      const half = BLACK_LEN / 2;
      blackShift.set(id, Math.max(t0 + half + 0.02, Math.min(t0 + TILE - half - 0.02, (a + b) / 2)));
    }
  }
  const blackX = (k: number, w: number) => blackShift.get(k * 4096 + mod(w - wMin, 4096)) ?? (k + 0.5) * TILE;

  // ---- Materials and geometry.
  const segs = quality === "low" || quality === "medium" ? 1 : 2;
  const whiteGeo = new RoundedBoxGeometry(WHITE_LEN, WHITE_H, WHITE_DEPTH, segs, 0.04);
  const blackGeo = new RoundedBoxGeometry(BLACK_LEN, BLACK_H, BLACK_DEPTH, segs, 0.035);
  const rimGeo = new THREE.BoxGeometry(BLACK_LEN + 0.016, RIM_H, BLACK_DEPTH + 0.016);
  bag.push(whiteGeo, blackGeo, rimGeo);
  const whiteMat = new THREE.MeshPhysicalMaterial({
    color: "#ffffff",
    roughness: 0.2,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.06,
    envMapIntensity: 0.9,
  });
  // A touch of self-light so every key reads its candy colour even in the dark.
  whiteMat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace(
      "#include <emissivemap_fragment>",
      "#include <emissivemap_fragment>\n  totalEmissiveRadiance += diffuseColor.rgb * 0.16;",
    );
  };
  const blackMat = new THREE.MeshPhysicalMaterial({
    color: "#140b22",
    roughness: 0.14,
    metalness: 0.25,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.2,
  });
  const rimMat = new THREE.MeshBasicMaterial({ color: "#ffffff", toneMapped: false });
  bag.push(whiteMat, blackMat, rimMat);

  // ---- The keyboard, in chunks of tiles.
  const m4 = new THREE.Matrix4();
  const tmpC = new THREE.Color();
  const chunks: Chunk[] = [];
  const nChunks = Math.ceil(nTiles / CHUNK);
  for (let c = 0; c < nChunks; c += 1) {
    const k0 = kA + c * CHUNK;
    const k1 = Math.min(kB, k0 + CHUNK);
    const tiles = k1 - k0;
    const cg = new THREE.Group();
    const whites = new THREE.InstancedMesh(whiteGeo, whiteMat, tiles * nW);
    whites.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    whites.receiveShadow = true;
    const blacks = nB ? new THREE.InstancedMesh(blackGeo, blackMat, tiles * nB) : null;
    const rims = nB ? new THREE.InstancedMesh(rimGeo, rimMat, tiles * nB) : null;
    if (blacks) {
      blacks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      blacks.receiveShadow = true;
    }
    if (rims) rims.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let k = k0; k < k1; k += 1) {
      const cx = (k + 0.5) * TILE;
      const shade = mod(k, 2) ? 0.92 : 1;
      for (let i = 0; i < nW; i += 1) {
        const at = (k - k0) * nW + i;
        m4.makeTranslation(cx, KEY_BOTTOM + WHITE_H / 2, zWhite(wMin + i));
        whites.setMatrixAt(at, m4);
        whites.setColorAt(at, tmpC.copy(whiteCols[i]).multiplyScalar(shade));
      }
      if (blacks && rims) {
        for (let j = 0; j < nB; j += 1) {
          const w = blackWs[j];
          const at = (k - k0) * nB + j;
          const bx = blackX(k, w);
          const bz = zWhite(w) - KEY_W / 2;
          m4.makeTranslation(bx, KEY_BOTTOM + BLACK_H / 2, bz);
          blacks.setMatrixAt(at, m4);
          m4.makeTranslation(bx, RIM_Y, bz);
          rims.setMatrixAt(at, m4);
          rims.setColorAt(at, tmpC.copy(rimCol(w)).multiplyScalar(1.35 * shade));
        }
      }
    }
    cg.add(whites);
    if (blacks) cg.add(blacks);
    if (rims) cg.add(rims);
    group.add(cg);
    chunks.push({ group: cg, whites, blacks, rims, centerX: ((k0 + k1) / 2) * TILE });
  }

  // ---- The floor: neon underglow showing through the seams, rails along both sides, a glossy ground beyond.
  const zNear = zWhite(wMin) + KEY_W / 2 + 0.16;
  const zFar = zWhite(wMax) - KEY_W / 2 - 0.16;
  const lenX = (kB - kA) * TILE;
  const midX = ((kA + kB) / 2) * TILE;
  const midZ = (zNear + zFar) / 2;
  const glowFloorGeo = new THREE.PlaneGeometry(lenX, zNear - zFar, 1, nW * 2);
  {
    // PlaneGeometry's +y becomes world -z after the rotation below.
    const pos = glowFloorGeo.getAttribute("position") as THREE.BufferAttribute;
    const cols = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i += 1) {
      const z = midZ - pos.getY(i);
      const w = Math.max(wMin, Math.min(wMax, Math.round(W60 - z / KEY_W)));
      const c = whiteCols[w - wMin].clone().multiplyScalar(1.15);
      cols[i * 3] = c.r;
      cols[i * 3 + 1] = c.g;
      cols[i * 3 + 2] = c.b;
    }
    glowFloorGeo.setAttribute("color", new THREE.BufferAttribute(cols, 3));
  }
  const glowFloorMat = new THREE.MeshBasicMaterial({ color: "#ffffff", vertexColors: true, toneMapped: false });
  const glowFloor = new THREE.Mesh(glowFloorGeo, glowFloorMat);
  glowFloor.rotation.x = -Math.PI / 2;
  glowFloor.position.set(midX, 0.004, midZ);
  const groundGeo = new THREE.PlaneGeometry(lenX + 60, 220);
  const groundMat = new THREE.MeshStandardMaterial({ color: pal.surface, roughness: 0.32, metalness: 0.45, envMapIntensity: 0.6 });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(midX, -0.03, midZ);
  ground.receiveShadow = true;
  const railGeo = new THREE.BoxGeometry(lenX, 0.05, 0.08);
  const railMatA = new THREE.MeshBasicMaterial({ color: voiceCol[0].clone().multiplyScalar(1.6), toneMapped: false });
  const railMatB = new THREE.MeshBasicMaterial({ color: voiceCol[1].clone().multiplyScalar(1.6), toneMapped: false });
  const railA = new THREE.Mesh(railGeo, railMatA);
  railA.position.set(midX, 0.03, zNear + 0.06);
  const railB = new THREE.Mesh(railGeo, railMatB);
  railB.position.set(midX, 0.03, zFar - 0.06);
  bag.push(glowFloorGeo, glowFloorMat, groundGeo, groundMat, railGeo, railMatA, railMatB);
  group.add(ground, glowFloor, railA, railB);

  // ---- Presses: one record per key that is ever played.
  const hitKeys: HitKey[] = [];
  const keyOfLanding = new Map<Landing, number>();
  {
    const byId = new Map<number, number>();
    let nWhiteGlow = 0;
    let nBlackGlow = 0;
    for (const l of notes) {
      const black = isSharp(l.midi);
      const w = whiteIndex(l.midi);
      const k = tileOf(l.pos.x);
      const wi = Math.max(wMin, Math.min(wMax, w));
      const id = (k - kA) * 8192 + (wi - wMin) * 2 + (black ? 1 : 0);
      let hk = byId.get(id);
      if (hk === undefined) {
        const c = Math.floor((k - kA) / CHUNK);
        const kc = kA + c * CHUNK;
        const slot = black ? bSlot.get(wi) : wi - wMin;
        if (slot === undefined || (black && !chunks[c]?.blacks)) continue;
        hk = hitKeys.length;
        hitKeys.push({
          black,
          chunk: c,
          idx: (k - kc) * (black ? nB : nW) + slot,
          glow: black ? nBlackGlow++ : nWhiteGlow++,
          x: black ? blackX(k, wi) : (k + 0.5) * TILE,
          z: black ? zWhite(wi) - KEY_W / 2 : zWhite(wi),
          col: black ? rimCol(wi) : whiteCols[wi - wMin].clone(),
          hits: [],
        });
        byId.set(id, hk);
      }
      hitKeys[hk].hits.push(l);
      keyOfLanding.set(l, hk);
    }
  }
  const glowMat = new THREE.MeshBasicMaterial({
    color: "#ffffff",
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    fog: false,
  });
  bag.push(glowMat);
  const nGW = Math.max(1, hitKeys.filter((h) => !h.black).length);
  const nGB = Math.max(1, hitKeys.filter((h) => h.black).length);
  const glowW = new THREE.InstancedMesh(whiteGeo, glowMat, nGW);
  const glowB = new THREE.InstancedMesh(blackGeo, glowMat, nGB);
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  const black0 = new THREE.Color(0, 0, 0);
  for (const g of [glowW, glowB]) {
    g.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    g.frustumCulled = false;
    for (let i = 0; i < g.count; i += 1) {
      g.setMatrixAt(i, zero);
      g.setColorAt(i, black0);
    }
    group.add(g);
  }

  // Keys sorted by their first press, for settling everything a big scrub jumped over.
  const byFirst = hitKeys.map((_, i) => i).sort((a, b) => hitKeys[a].hits[0].atSec - hitKeys[b].hits[0].atSec);
  const firstTimes = byFirst.map((i) => hitKeys[i].hits[0].atSec);
  const countFirstBefore = (t: number) => {
    let lo = 0;
    let hi = firstTimes.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (firstTimes[mid] <= t) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };

  const pos3 = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const scl = new THREE.Vector3();
  const glowScale = new THREE.Vector3(1.035, 1.035, 1.08);
  const dirty = new Set<number>();
  const paint = (hk: number, t: number) => {
    const h = hitKeys[hk];
    const ch = chunks[h.chunk];
    let last: Landing | null = null;
    for (let i = h.hits.length - 1; i >= 0; i -= 1) {
      if (h.hits[i].atSec <= t) {
        last = h.hits[i];
        break;
      }
    }
    const age = last ? t - last.atSec : -1;
    const dip = last ? dipAt(age, last.strength) : 0;
    const g = last ? glowAt(age, last.strength) : 0;
    const cy = KEY_BOTTOM + (h.black ? BLACK_H : WHITE_H) / 2 - dip;
    m4.makeTranslation(h.x, cy, h.z);
    if (h.black) {
      ch.blacks!.setMatrixAt(h.idx, m4);
      m4.makeTranslation(h.x, RIM_Y - dip, h.z);
      ch.rims!.setMatrixAt(h.idx, m4);
      ch.blacks!.instanceMatrix.needsUpdate = true;
      ch.rims!.instanceMatrix.needsUpdate = true;
    } else {
      ch.whites.setMatrixAt(h.idx, m4);
      ch.whites.instanceMatrix.needsUpdate = true;
    }
    const gm = h.black ? glowB : glowW;
    if (g <= 0 || !last) {
      gm.setMatrixAt(h.glow, zero);
      gm.setColorAt(h.glow, black0);
    } else {
      pos3.set(h.x, cy + 0.004, h.z);
      gm.setMatrixAt(h.glow, m4.compose(pos3, quat, scl.copy(glowScale)));
      tmpC.copy(h.col).lerp(voiceCol[last.voice] ?? h.col, 0.55).lerp(white, Math.min(0.6, Math.exp(-age * 9) * 0.6)).multiplyScalar(g * (h.black ? 0.9 : 0.55));
      gm.setColorAt(h.glow, tmpC);
    }
  };

  // ---- Landing reactions: confetti, a shock ring and a light column on every press.
  const confetti = new Bursts(
    scene,
    quality === "low" ? 320 : quality === "medium" ? 800 : 1400,
    {
      perHit: quality === "low" ? 12 : 22,
      life: 1.15,
      speed: [0.7, 2.1],
      up: 0.8,
      gravity: 6,
      size: 0.075,
      lift: 0.03,
      power: 2.3,
      color: (l, r) => voiceCol[Math.floor(r * 5) % 5].clone().lerp(voiceCol[l.voice] ?? white, 0.25).lerp(white, 0.12),
    },
    notes,
  );
  const shock = new Rings(
    scene,
    48,
    {
      life: 0.55,
      from: 0.06,
      to: 0.95,
      color: (l) => (voiceCol[l.voice] ?? white).clone().lerp(white, 0.35),
      power: 2,
      lift: 0.012,
      echoes: 2,
    },
    notes,
  );
  const BEAM_LIFE = 0.65;
  const beamGeo = new THREE.CylinderGeometry(0.12, 0.2, 1, 20, 1, true);
  beamGeo.translate(0, 0.5, 0);
  const beamMat = new THREE.ShaderMaterial({
    vertexShader: BEAM_VERT,
    fragmentShader: BEAM_FRAG,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  bag.push(beamGeo, beamMat);
  const BEAM_MAX = 64;
  const beams = new THREE.InstancedMesh(beamGeo, beamMat, BEAM_MAX);
  beams.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  beams.frustumCulled = false;
  for (let i = 0; i < BEAM_MAX; i += 1) beams.setColorAt(i, black0);
  beams.count = 0;
  group.add(beams);

  // ---- The candy night sky, following the camera's focus.
  const skyGeo = new THREE.SphereGeometry(90, 48, 24);
  const skyMat = new THREE.ShaderMaterial({
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    side: THREE.BackSide,
    depthWrite: false,
    transparent: true,
    fog: false,
    toneMapped: false,
    uniforms: {
      uVoid: { value: new THREE.Color(look.background) },
      uHaze: { value: new THREE.Color(pal.haze) },
      uCols: { value: voiceCol.map((c) => new THREE.Vector3(c.r, c.g, c.b)) },
      uTime: { value: 0 },
      uBeat: { value: 0 },
      uX0: { value: act.x0 - 6 },
      uX1: { value: act.x1 + 6 },
    },
  });
  bag.push(skyGeo, skyMat);
  const sky = new THREE.Mesh(skyGeo, skyMat);
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  sky.position.set(act.x0, 0, midZ);
  group.add(sky);

  const beats = film.beats;
  const beatPulse = (t: number) => {
    let lo = 0;
    let hi = beats.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (beats[mid] <= t) lo = mid + 1;
      else hi = mid;
    }
    return lo > 0 ? Math.exp(-(t - beats[lo - 1]) * 6) : 0;
  };

  let prevSettled = 0;
  const glowFloorBase = new THREE.Color(1, 1, 1);

  return {
    kind: "keyboard",
    look,
    surfaceY: () => BLACK_TOP,
    update(t, focusX) {
      // Chunks far from the focus are hidden outright.
      for (const ch of chunks) ch.group.visible = Math.abs(ch.centerX - focusX) < 70;

      // Presses: animate keys with a press in the window, reset the ones that left it,
      // and settle every key a scrub jumped over to its resting state.
      const near = landingsNear(notes, t, WINDOW);
      const now = new Set<number>();
      for (const l of near) {
        const hk = keyOfLanding.get(l);
        if (hk !== undefined) now.add(hk);
      }
      for (const hk of dirty) if (!now.has(hk)) paint(hk, t);
      for (const hk of now) paint(hk, t);
      const settled = countFirstBefore(t - WINDOW);
      for (let i = Math.min(prevSettled, settled); i < Math.max(prevSettled, settled); i += 1) paint(byFirst[i], t);
      prevSettled = settled;
      dirty.clear();
      for (const hk of now) dirty.add(hk);
      for (const g of [glowW, glowB]) {
        g.instanceMatrix.needsUpdate = true;
        if (g.instanceColor) g.instanceColor.needsUpdate = true;
      }

      // Light columns rising off the newest presses.
      let n = 0;
      for (const l of landingsNear(notes, t, BEAM_LIFE)) {
        const age = t - l.atSec;
        if (age < 0 || n >= BEAM_MAX) continue;
        const k = age / BEAM_LIFE;
        const hgt = 2.6 * (0.6 + l.strength * 0.6) * easeOut(age / 0.12);
        const wid = 1 + k * 0.8;
        const hk = keyOfLanding.get(l);
        const h = hk !== undefined ? hitKeys[hk] : null;
        const top = l.pos.y - dipAt(age, l.strength);
        pos3.set(h ? h.x : l.pos.x, top, h ? h.z : l.pos.z);
        beams.setMatrixAt(n, m4.compose(pos3, quat, scl.set(wid, Math.max(0.001, hgt), wid)));
        tmpC.copy(voiceCol[l.voice] ?? white).lerp(white, 0.25).multiplyScalar((1 - k) ** 2 * 1.7);
        beams.setColorAt(n, tmpC);
        n += 1;
      }
      beams.count = n;
      beams.instanceMatrix.needsUpdate = true;
      if (beams.instanceColor) beams.instanceColor.needsUpdate = true;

      // The floor's seams and the sky breathe on the beat.
      const pulse = beatPulse(t);
      glowFloorMat.color.copy(glowFloorBase).multiplyScalar(0.75 + 0.55 * pulse);
      const u = skyMat.uniforms;
      u.uTime.value = t;
      u.uBeat.value = pulse;
      sky.position.set(focusX, 0, midZ);

      confetti.update(t);
      shock.update(t);
    },
    dispose() {
      confetti.dispose();
      shock.dispose();
      group.removeFromParent();
      for (const ch of chunks) {
        ch.whites.dispose();
        ch.blacks?.dispose();
        ch.rims?.dispose();
      }
      glowW.dispose();
      glowB.dispose();
      beams.dispose();
      disposeAll(bag);
    },
  };
}

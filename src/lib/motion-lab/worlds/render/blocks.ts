// ---------------------------------------------------------------------------
// Block Drop — glossy tetrominoes that fall and lock in where the notes land.
//
// The reference's mid-song transformation (Polyfjord's Tetris-theme melody
// visualisation): one tetromino per landing, its LANDING cube's top face
// centre exactly on the landing point, the other three cubes reaching sideways
// and down (never above). Each piece is invisible until 0.6 s before its note,
// drops from 7 units up with an accelerating fall, shows a ghost outline where
// it will lock (the Tetris "ghost piece"), locks at atSec - 0.08 with a tiny
// settle bounce that is finished by atSec, then flashes HDR, throws shards and
// a shock ring, and stays — a wall of locked pieces grows behind the playhead.
//
// Around it, a dark well: an emissive grid floor with glowing rails along the
// ten columns, a grid back wall far at -z, big translucent tetrominoes
// drifting in the distance and a soft gradient dome instead of plain black.
//
// Pure in t. The only bookkeeping is which instance ranges were written last
// frame, so a scrub backwards re-hides pieces that have not dropped yet.
// ---------------------------------------------------------------------------

import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { Landing } from "../film";
import { Bursts, Rings } from "./fx";
import { disposeAll, easeOut, hash01, hashStr, shared, type WorldCtx, type WorldKit, type WorldLook } from "./kit";

// ---------------------------------------------------------------------------
// Tetrominoes
// ---------------------------------------------------------------------------

type Cell2 = readonly [number, number];
type Off3 = [number, number, number];

/** I O T S Z J L, as (along, up) cells. */
const SHAPES: ReadonlyArray<ReadonlyArray<Cell2>> = [
  [[0, 0], [1, 0], [2, 0], [3, 0]],
  [[0, 0], [1, 0], [0, 1], [1, 1]],
  [[0, 1], [1, 1], [2, 1], [1, 0]],
  [[1, 1], [2, 1], [0, 0], [1, 0]],
  [[0, 1], [1, 1], [1, 0], [2, 0]],
  [[0, 1], [0, 0], [1, 0], [2, 0]],
  [[2, 1], [0, 0], [1, 0], [2, 0]],
];
/** The classic guideline colours: I cyan, O yellow, T purple, S green, Z red, J blue, L orange. */
const CLASSIC = ["#1fe3ff", "#ffd60a", "#b14dff", "#36f07a", "#ff3b5c", "#3d6bff", "#ff8a1f"];

const CELL_X = 0.62; // matches the column pitch, so neighbours sit in their own columns
const CELL_Z = 0.62;
const CELL_Y = 0.6; // matches the tier pitch
const HALF = 0.3;
const COLS = 10;

function rotate(cells: ReadonlyArray<Cell2>, r: number): Cell2[] {
  let out: Cell2[] = cells.map((c) => [c[0], c[1]] as const);
  for (let k = 0; k < r; k += 1) out = out.map(([a, b]) => [-b, a] as const);
  return out;
}

/**
 * The cube offsets (in cells, landing cube first at 0,0,0) for one landing.
 * Plane 0 stands the piece in x/y, plane 1 in z/y, plane 2 lays it flat in x/z.
 * Valid = nothing above the landing cube, nothing under the floor, inside the ten columns.
 */
function pickPiece(seed: number, tier: number, col: number): { shape: number; offs: Off3[] } {
  const shape = Math.floor(hash01(seed) * 7) % 7;
  const hp = hash01(seed + 1);
  const planes = hp < 0.45 ? [1, 0, 2] : hp < 0.75 ? [0, 1, 2] : [2, 1, 0];
  const r0 = Math.floor(hash01(seed + 2) * 4);
  const c0 = Math.floor(hash01(seed + 3) * 4);
  for (const plane of planes) {
    for (let ri = 0; ri < 4; ri += 1) {
      const cells = rotate(SHAPES[shape], (r0 + ri) % 4);
      const top = Math.max(...cells.map((c) => c[1]));
      const cands = plane === 2 ? cells : cells.filter((c) => c[1] === top);
      for (let ci = 0; ci < cands.length; ci += 1) {
        const [la, lb] = cands[(c0 + ci) % cands.length];
        const offs: Off3[] = cells.map(([a, b]) =>
          plane === 0 ? [a - la, b - lb, 0] : plane === 1 ? [0, b - lb, a - la] : [a - la, 0, b - lb],
        );
        const ok = offs.every(([, dy, dz]) => dy <= 0 && tier + dy >= 0 && col + dz >= 0 && col + dz < COLS);
        if (!ok) continue;
        offs.sort((p, q) => Math.abs(p[0]) + Math.abs(p[1]) + Math.abs(p[2]) - (Math.abs(q[0]) + Math.abs(q[1]) + Math.abs(q[2])));
        return { shape, offs };
      }
    }
  }
  // Always valid: an I lying along x.
  return { shape: 0, offs: [[0, 0, 0], [-1, 0, 0], [1, 0, 0], [2, 0, 0]] };
}

interface Piece {
  l: Landing;
  at: number;
  strength: number;
  /** Landing point = top face centre of cube 0. */
  x: number;
  y: number;
  z: number;
  /** Cube centre offsets from the landing cube's centre, world units. */
  off: Float32Array;
  col: THREE.Color;
  twist: number;
}

// ---------------------------------------------------------------------------
// Shaders
// ---------------------------------------------------------------------------

/** Additive edge glow over a rounded cube: bright on the 12 edges, a faint face fill. */
const EDGE_VS = /* glsl */ `
uniform vec2 uFade;
varying vec3 vLocal;
varying vec3 vCol;
varying float vFade;
void main() {
  vLocal = position;
  #ifdef USE_INSTANCING_COLOR
  vCol = instanceColor;
  #else
  vCol = vec3(1.0);
  #endif
  #ifdef USE_INSTANCING
  vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
  #else
  vec4 wp = modelMatrix * vec4(position, 1.0);
  #endif
  vFade = 1.0 - smoothstep(uFade.x, uFade.y, distance(wp.xyz, cameraPosition));
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const EDGE_FS = /* glsl */ `
uniform float uFill;
uniform float uHalf;
varying vec3 vLocal;
varying vec3 vCol;
varying float vFade;
void main() {
  vec3 a = abs(vLocal) / uHalf;
  float mx = max(a.x, max(a.y, a.z));
  float mn = min(a.x, min(a.y, a.z));
  float mid = a.x + a.y + a.z - mx - mn;
  float edge = smoothstep(0.74, 0.96, mid);
  gl_FragColor = vec4(vCol * (edge + uFill) * vFade, 1.0);
}`;

function edgeMaterial(fill: number, fadeNear: number, fadeFar: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uFill: { value: fill }, uHalf: { value: HALF }, uFade: { value: new THREE.Vector2(fadeNear, fadeFar) } },
    vertexShader: EDGE_VS,
    fragmentShader: EDGE_FS,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
}

/** The well's floor grid and back wall grid (one shader, uWall picks which). */
const GRID_VS = /* glsl */ `
varying vec3 vW;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vW = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const GRID_FS = /* glsl */ `
uniform vec3 uLine;
uniform vec3 uAccent;
uniform float uWall;
uniform float uPulse;
uniform float uHead;
uniform float uHeadOn;
uniform float uX0;
uniform float uX1;
uniform float uRail;
uniform vec2 uFade;
varying vec3 vW;
float gridLine(vec2 p) {
  vec2 w = max(fwidth(p), vec2(1e-4));
  vec2 g = abs(fract(p - 0.5) - 0.5) / w;
  return 1.0 - min(min(g.x, g.y), 1.0);
}
void main() {
  vec2 p = uWall > 0.5 ? vec2(vW.x / ${CELL_X.toFixed(2)}, vW.y / ${CELL_Y.toFixed(2)}) : vec2(vW.x / ${CELL_X.toFixed(2)}, vW.z / ${CELL_Z.toFixed(2)});
  float fine = gridLine(p);
  float major = gridLine(p / 5.0);
  float mask = smoothstep(uX0 - 6.0, uX0, vW.x) * (1.0 - smoothstep(uX1, uX1 + 6.0, vW.x));
  float fade = 1.0 - smoothstep(uFade.x, uFade.y, distance(vW, cameraPosition));
  vec3 col;
  if (uWall > 0.5) {
    float up = 1.0 - smoothstep(1.0, 13.0, vW.y);
    float foot = exp(-vW.y * 1.4);
    col = uLine * (fine * 0.22 + major * 0.34) * up * (1.0 + uPulse * 0.7) + uAccent * foot * 0.16;
  } else {
    float inWell = 1.0 - smoothstep(uRail, uRail + 0.4, abs(vW.z));
    float rail = exp(-pow((abs(vW.z) - uRail) / 0.04, 2.0));
    float head = exp(-pow((vW.x - uHead) / 0.45, 2.0)) * uHeadOn;
    col = uLine * (fine * (0.08 + 0.3 * inWell) + major * 0.2) * (1.0 + uPulse * 0.9)
        + uAccent * rail * (0.85 + uPulse * 0.6)
        + uAccent * head * inWell * (0.16 + fine * 1.3);
  }
  gl_FragColor = vec4(col * fade * mask, 1.0);
}`;

/** A soft gradient dome that follows the camera (never plain black). */
const DOME_VS = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const DOME_FS = /* glsl */ `
uniform vec3 uBottom;
uniform vec3 uHorizon;
uniform vec3 uTop;
uniform vec3 uGlow;
uniform float uAlpha;
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 col = mix(uBottom, uHorizon, smoothstep(-0.35, 0.02, h));
  col = mix(col, uTop, smoothstep(0.04, 0.75, h));
  float back = pow(max(0.0, dot(d, normalize(vec3(0.25, 0.18, -1.0)))), 6.0);
  float side = pow(max(0.0, dot(d, normalize(vec3(0.6, 0.1, 1.0)))), 10.0);
  col += uGlow * (back * 0.55 + side * 0.25);
  gl_FragColor = vec4(col, uAlpha);
}`;

function squareSparkTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  g.clearRect(0, 0, 64, 64);
  g.shadowColor = "rgba(255,255,255,0.9)";
  g.shadowBlur = 12;
  g.fillStyle = "rgba(255,255,255,1)";
  g.fillRect(21, 21, 22, 22);
  g.shadowBlur = 0;
  g.fillRect(25, 25, 14, 14);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const smooth = (k: number) => {
  const x = Math.max(0, Math.min(1, k));
  return x * x * (3 - 2 * x);
};

// ---------------------------------------------------------------------------
// Look
// ---------------------------------------------------------------------------

export const blocksLook = (pal: WorldCtx["pal"]): WorldLook => {
  const voidC = new THREE.Color(pal.void);
  const haze = new THREE.Color(pal.haze);
  const bg = voidC.clone().lerp(haze, 0.35);
  const fog = voidC.clone().lerp(haze, 0.6);
  const sky = new THREE.Color(pal.accent).lerp(new THREE.Color("#ffffff"), 0.35);
  return {
    background: "#" + bg.getHexString(),
    fog: { color: "#" + fog.getHexString(), near: 5, far: 30 },
    bloom: { strength: 0.75, radius: 0.45, threshold: 0.85 },
    exposure: 0.95,
    castLight: 0.55,
    // Tuned on screen 2026-12-23: full studio reflections turned every
    // clearcoat piece white; at 0.3 the pieces keep their colours.
    env: 0.3,
    ambient: { sky: "#" + sky.getHexString(), ground: pal.haze, intensity: 0.35 },
    key: { color: "#f6efff", intensity: 1.15, dir: [-0.45, 1, 0.55] },
  };
};

// ---------------------------------------------------------------------------
// World
// ---------------------------------------------------------------------------

export function buildBlocks(ctx: WorldCtx): WorldKit {
  const { act, landings, pal, scene, film, quality } = ctx;
  const bag: (THREE.BufferGeometry | THREE.Material | THREE.Texture)[] = [];
  const group = new THREE.Group();
  scene.add(group);
  const speed = Math.max(1e-3, film.speed);
  const actIdx = film.acts.indexOf(act);
  const hasPrev = actIdx > 0;
  const hasNext = actIdx >= 0 && actIdx < film.acts.length - 1;
  const len = Math.max(4, act.x1 - act.x0);
  const cx = (act.x0 + act.x1) / 2;
  const white = new THREE.Color("#ffffff");
  const voiceCol = pal.voices.map((c) => new THREE.Color(c));
  const accent = new THREE.Color(pal.accent);

  /** How present this world's look is at film time tt (fades across a world turn). */
  const presence = (tt: number) =>
    (hasPrev ? smooth((tt - (act.startSec - 0.8)) / 0.8) : 1) * (hasNext ? 1 - smooth((tt - (act.endSec - 0.8)) / 0.8) : 1);

  /**
   * The stage only calls update() within [start - 2, end + 3]. Outside it, the
   * camera's x (itself a pure function of t) tells us we are clearly before or
   * after this act, with wide margins, so nothing left over from a scrub stays
   * on screen.
   */
  const gate = (camX: number): "before" | "in" | "after" => {
    if ((camX + 9) / speed < act.startSec - 2) return "before";
    if ((camX - 2.5) / speed > act.endSec + 3) return "after";
    return "in";
  };

  // --- Pieces --------------------------------------------------------------
  const notes = landings.filter((l) => l.world === "blocks");
  const pieces: Piece[] = notes.map((l) => {
    const seed = hashStr(l.id);
    const col = Math.max(0, Math.min(COLS - 1, Math.round(l.pos.z / CELL_Z + 4.5)));
    const tier = Math.max(0, Math.round((l.pos.y - 0.6) / CELL_Y));
    const { shape, offs } = pickPiece(seed, tier, col);
    const off = new Float32Array(12);
    offs.forEach(([dx, dy, dz], c) => {
      off[c * 3] = dx * CELL_X;
      off[c * 3 + 1] = dy * CELL_Y;
      off[c * 3 + 2] = dz * CELL_Z;
    });
    const colr = new THREE.Color(CLASSIC[shape]).lerp(voiceCol[l.voice % voiceCol.length], 0.22).lerp(accent, 0.06);
    return {
      l,
      at: l.atSec,
      strength: l.strength,
      x: l.pos.x,
      y: l.pos.y,
      z: l.pos.z,
      off,
      col: colr,
      twist: (hash01(seed + 9) < 0.5 ? -1 : 1) * (0.55 + hash01(seed + 10) * 0.7),
    };
  });
  const N = pieces.length;
  const cubes = Math.max(1, N * 4);
  const colOf = new Map<string, THREE.Color>(pieces.map((p) => [p.l.id, p.col]));

  const cubeGeo = new RoundedBoxGeometry(0.6, 0.6, 0.6, quality === "low" ? 1 : 2, 0.055);
  bag.push(cubeGeo);
  const blockMat = new THREE.MeshPhysicalMaterial({
    color: "#ffffff",
    roughness: 0.24,
    metalness: 0.02,
    clearcoat: 1,
    clearcoatRoughness: 0.06,
    envMapIntensity: 1.15,
    sheen: 0,
  });
  const glowMat = edgeMaterial(0.08, 9, 32);
  const ghostMat = edgeMaterial(0.03, 9, 32);
  bag.push(blockMat, glowMat, ghostMat);

  const main = new THREE.InstancedMesh(cubeGeo, blockMat, cubes);
  const glow = new THREE.InstancedMesh(cubeGeo, glowMat, cubes);
  const ghost = new THREE.InstancedMesh(cubeGeo, ghostMat, cubes);
  for (const im of [main, glow, ghost]) {
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.frustumCulled = false;
    im.castShadow = false;
  }
  main.receiveShadow = true;
  glow.renderOrder = 2;
  ghost.renderOrder = 1;
  const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
  const black = new THREE.Color(0, 0, 0);
  for (let i = 0; i < cubes; i += 1) {
    main.setMatrixAt(i, ZERO);
    glow.setMatrixAt(i, ZERO);
    ghost.setMatrixAt(i, ZERO);
    main.setColorAt(i, white);
    glow.setColorAt(i, black);
    ghost.setColorAt(i, black);
  }
  main.count = glow.count = ghost.count = N * 4;
  group.add(main, ghost, glow);

  const m4 = new THREE.Matrix4();
  const qY = new THREE.Quaternion();
  const Y = new THREE.Vector3(0, 1, 0);
  const vp = new THREE.Vector3();
  const vs = new THREE.Vector3();
  const tc = new THREE.Color();
  const RESIDUAL = 0.12;

  const hidePiece = (i: number) => {
    for (let c = 0; c < 4; c += 1) {
      const k = i * 4 + c;
      main.setMatrixAt(k, ZERO);
      glow.setMatrixAt(k, ZERO);
      ghost.setMatrixAt(k, ZERO);
    }
  };

  /** Write piece i as it is at film time t. */
  const writePiece = (i: number, t: number) => {
    const p = pieces[i];
    const k = t - p.at;
    if (k < -0.6) {
      hidePiece(i);
      return;
    }
    let yOff = 0;
    let theta = 0;
    let sc = 1;
    let glowK = RESIDUAL;
    let flash = 0;
    let ghostK = 0;
    if (k < -0.08) {
      // Falling: accelerating from y + 7, a twist that unwinds, a pop-in scale.
      const u = (k + 0.6) / 0.52;
      yOff = 7 * (1 - u * u);
      theta = p.twist * (1 - u) * (1 - u);
      sc = 0.6 + 0.4 * easeOut(u * 4);
      glowK = 0.45;
      ghostK = 0.28 * smooth(u * 2.5);
    } else if (k < 0) {
      // Locked, settling: one tiny bounce, back to exact by atSec.
      const s = (k + 0.08) / 0.08;
      yOff = 0.055 * Math.sin(Math.PI * s) * (1 - s * 0.35);
      glowK = 0.85;
    } else {
      // Struck: HDR flash decaying to a soft residual by ~1.5 s, exactly static after 2 s.
      flash = k < 2 ? Math.exp(-k * 2.6) * (1 - k / 2) : 0;
      glowK = RESIDUAL + 1.8 * flash * (0.6 + 0.6 * p.strength);
    }
    qY.setFromAxisAngle(Y, theta);
    const cs = Math.cos(theta);
    const sn = Math.sin(theta);
    const bright = 1 + 0.35 * flash;
    const glowCol = tc.copy(p.col).lerp(white, Math.min(0.7, flash * 0.9)).multiplyScalar(glowK);
    const gR = glowCol.r;
    const gG = glowCol.g;
    const gB = glowCol.b;
    for (let c = 0; c < 4; c += 1) {
      const dx = p.off[c * 3];
      const dy = p.off[c * 3 + 1];
      const dz = p.off[c * 3 + 2];
      vp.set(p.x + dx * cs + dz * sn, p.y - HALF + dy + yOff, p.z - dx * sn + dz * cs);
      const idx = i * 4 + c;
      main.setMatrixAt(idx, m4.compose(vp, qY, vs.setScalar(sc)));
      main.setColorAt(idx, tc.copy(p.col).multiplyScalar(bright));
      glow.setMatrixAt(idx, m4.compose(vp, qY, vs.setScalar(sc * 1.018)));
      glow.setColorAt(idx, tc.setRGB(gR, gG, gB));
      if (ghostK > 0) {
        vp.set(p.x + dx, p.y - HALF + dy, p.z + dz);
        m4.makeTranslation(vp.x, vp.y, vp.z);
        ghost.setMatrixAt(idx, m4);
        ghost.setColorAt(idx, tc.copy(p.col).multiplyScalar(ghostK));
      } else {
        ghost.setMatrixAt(idx, ZERO);
      }
    }
  };

  const firstAtOrAfter = (tt: number) => {
    let lo = 0;
    let hi = N;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (pieces[mid].at < tt) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  const firstAfter = (tt: number) => {
    let lo = 0;
    let hi = N;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (pieces[mid].at <= tt) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };

  // Display state: [0, pLo) locked & static, [pLo, pHi) animated, [pHi, N) hidden.
  let pLo = 0;
  let pHi = 0;
  const markRange = (a: number, b: number) => {
    if (b <= a) return;
    // Ranges accumulate until the next upload, which clears them (four cubes per piece).
    for (const im of [main, glow, ghost]) {
      im.instanceMatrix.addUpdateRange(a * 64, (b - a) * 64);
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) {
        im.instanceColor.addUpdateRange(a * 12, (b - a) * 12);
        im.instanceColor.needsUpdate = true;
      }
    }
  };
  const applyDrops = (t: number) => {
    if (!N) return;
    const lo = firstAtOrAfter(t - 2);
    const hi = firstAfter(t + 0.7);
    let a = N;
    let b = 0;
    // Jumped forward: lock everything that is now more than 2 s old.
    for (let i = pLo; i < lo; i += 1) writePiece(i, pieces[i].at + 3);
    if (lo > pLo) {
      a = Math.min(a, pLo);
      b = Math.max(b, lo);
    }
    // The live window.
    for (let i = lo; i < hi; i += 1) writePiece(i, t);
    if (hi > lo) {
      a = Math.min(a, lo);
      b = Math.max(b, hi);
    }
    // Scrubbed back: hide what has not dropped yet.
    const hFrom = Math.max(hi, lo);
    for (let i = hFrom; i < pHi; i += 1) hidePiece(i);
    if (pHi > hFrom) {
      a = Math.min(a, hFrom);
      b = Math.max(b, pHi);
    }
    pLo = lo;
    pHi = hi;
    markRange(a, b);
  };
  const gateBlocks = (im: THREE.InstancedMesh) => {
    im.onBeforeRender = (_r, _s, cam) => {
      const g = gate(cam.position.x);
      if (g === "before") im.count = 0;
      else {
        im.count = N * 4;
        if (g === "after" && im === main) applyDrops(act.endSec + 3.5);
      }
    };
  };
  gateBlocks(main);
  gateBlocks(glow);
  gateBlocks(ghost);

  // --- Hit reactions ---------------------------------------------------------
  const sparkTex = shared("blocks-spark", squareSparkTexture);
  bag.push(sparkTex);
  const shards = new Bursts(
    scene,
    quality === "low" ? 320 : 1000,
    {
      perHit: quality === "low" ? 10 : 18,
      life: 0.95,
      speed: [1.1, 3.4],
      up: 0.72,
      gravity: 7,
      size: 0.075,
      drag: 1.1,
      lift: 0.03,
      power: 2.6,
      color: (l, r) => (colOf.get(l.id) ?? white).clone().lerp(white, 0.12 + r * 0.4),
    },
    notes,
  );
  const shardMat = shards.points.material as THREE.PointsMaterial;
  shardMat.map = sparkTex;
  shardMat.needsUpdate = true;
  const rings = new Rings(
    scene,
    quality === "low" ? 32 : 96,
    { life: 0.6, from: 0.12, to: 1.15, echoes: 2, lift: 0.012, power: 1.9, color: (l) => (colOf.get(l.id) ?? white).clone().lerp(white, 0.25) },
    notes,
  );
  shards.points.onBeforeRender = (_r, _s, cam) => {
    if (gate(cam.position.x) !== "in") shards.points.geometry.setDrawRange(0, 0);
  };
  rings.mesh.onBeforeRender = (_r, _s, cam) => {
    if (gate(cam.position.x) !== "in") rings.mesh.count = 0;
  };

  // --- The well --------------------------------------------------------------
  const spanX = len + 14; // the grids fade out over 6 units past each end of the act
  const floorGeo = new THREE.PlaneGeometry(len + 8, 44, 1, 1);
  const gridGeo = new THREE.PlaneGeometry(spanX, 44, 1, 1);
  bag.push(floorGeo, gridGeo);
  const floorColor = new THREE.Color(pal.surface).lerp(new THREE.Color(pal.void), 0.55);
  const floorMat = new THREE.MeshStandardMaterial({ color: floorColor, roughness: 0.42, metalness: 0.25, envMapIntensity: 0.35 });
  bag.push(floorMat);
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(cx, -0.012, 0);
  floor.receiveShadow = true;
  group.add(floor);

  const lineCol = new THREE.Color(pal.accent).lerp(voiceCol[1 % voiceCol.length], 0.4).multiplyScalar(0.55);
  const gridUniforms = (wall: number) => ({
    uLine: { value: lineCol.clone() },
    uAccent: { value: accent.clone() },
    uWall: { value: wall },
    uPulse: { value: 0 },
    uHead: { value: act.x0 },
    uHeadOn: { value: 0 },
    uX0: { value: act.x0 },
    uX1: { value: act.x1 },
    uRail: { value: (COLS / 2) * CELL_Z },
    uFade: { value: wall ? new THREE.Vector2(8, 40) : new THREE.Vector2(4, 28) },
  });
  const gridMat = (wall: number) =>
    new THREE.ShaderMaterial({
      uniforms: gridUniforms(wall),
      vertexShader: GRID_VS,
      fragmentShader: GRID_FS,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      side: THREE.DoubleSide,
    });
  const floorGridMat = gridMat(0);
  const wallGridMat = gridMat(1);
  bag.push(floorGridMat, wallGridMat);
  const floorGrid = new THREE.Mesh(gridGeo, floorGridMat);
  floorGrid.rotation.x = -Math.PI / 2;
  floorGrid.position.set(cx, -0.006, 0);
  floorGrid.frustumCulled = false;
  floorGrid.onBeforeRender = (_r, _s, cam) => {
    if (gate(cam.position.x) !== "in") floorGridMat.uniforms.uHeadOn.value = 0;
  };
  const wallGeo = new THREE.PlaneGeometry(spanX, 16, 1, 1);
  bag.push(wallGeo);
  const wall = new THREE.Mesh(wallGeo, wallGridMat);
  wall.position.set(cx, 8 - 0.01, -9);
  wall.frustumCulled = false;
  group.add(floorGrid, wall);

  // Big translucent tetrominoes drifting far away.
  const farCount = Math.max(6, Math.min(quality === "low" ? 14 : 28, Math.ceil((len + 12) / 5)));
  interface FarPiece {
    x: number;
    y: number;
    z: number;
    s: number;
    cells: THREE.Vector3[];
    axis: THREE.Vector3;
    w: number;
    base: THREE.Quaternion;
    ph: number;
  }
  const farPieces: FarPiece[] = [];
  const farGeo = cubeGeo;
  const farMat = new THREE.MeshStandardMaterial({
    color: "#ffffff",
    transparent: true,
    opacity: 0.2,
    roughness: 0.18,
    metalness: 0.1,
    depthWrite: false,
    envMapIntensity: 0.8,
  });
  const farEdgeMat = edgeMaterial(0.05, 14, 62);
  bag.push(farMat, farEdgeMat);
  const farMesh = new THREE.InstancedMesh(farGeo, farMat, farCount * 4);
  const farEdge = new THREE.InstancedMesh(farGeo, farEdgeMat, farCount * 4);
  farMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  farEdge.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  farMesh.frustumCulled = farEdge.frustumCulled = false;
  const seedBase = hashStr(`${act.startSec.toFixed(3)}-blocks-far`);
  for (let i = 0; i < farCount; i += 1) {
    const h = (k: number) => hash01(seedBase + i * 31 + k);
    const shape = Math.floor(h(0) * 7) % 7;
    const s = 2.4 + h(1) * 2.2;
    const raw = rotate(SHAPES[shape], Math.floor(h(2) * 4));
    const ca = raw.reduce((a, c) => a + c[0], 0) / 4;
    const cb = raw.reduce((a, c) => a + c[1], 0) / 4;
    const cells = raw.map(([a, b]) => new THREE.Vector3((a - ca) * 0.6 * s, (b - cb) * 0.6 * s, 0));
    const front = h(3) < 0.25;
    const z = front ? 12 + h(4) * 9 : -(10 + h(4) * 15);
    const axis = new THREE.Vector3(h(5) - 0.5, h(6) - 0.5, h(7) - 0.5).normalize();
    const base = new THREE.Quaternion().setFromEuler(new THREE.Euler(h(8) * 6.28, h(9) * 6.28, h(10) * 6.28));
    farPieces.push({
      x: act.x0 - 6 + (len + 12) * ((i + h(11) * 0.8) / farCount),
      y: 1.2 + h(12) * 9.5,
      z,
      s,
      cells,
      axis,
      w: (0.05 + h(13) * 0.12) * (h(14) < 0.5 ? -1 : 1),
      base,
      ph: h(15) * 6.28,
    });
    const colr = new THREE.Color(CLASSIC[shape]).lerp(new THREE.Color(pal.haze), 0.3);
    for (let c = 0; c < 4; c += 1) {
      farMesh.setColorAt(i * 4 + c, colr);
      farEdge.setColorAt(i * 4 + c, colr.clone().multiplyScalar(0.55));
    }
  }
  group.add(farMesh, farEdge);
  const fq = new THREE.Quaternion();
  const fspin = new THREE.Quaternion();
  const fpos = new THREE.Vector3();
  const fcell = new THREE.Vector3();
  const fscale = new THREE.Vector3();
  const writeFar = (t: number) => {
    farPieces.forEach((f, i) => {
      fspin.setFromAxisAngle(f.axis, f.w * t + f.ph);
      fq.copy(f.base).premultiply(fspin);
      fpos.set(f.x + Math.sin(t * 0.07 + f.ph) * 1.6, f.y + Math.sin(t * 0.13 + f.ph * 1.7) * 0.7, f.z + Math.cos(t * 0.05 + f.ph) * 0.8);
      fscale.setScalar(f.s);
      for (let c = 0; c < 4; c += 1) {
        fcell.copy(f.cells[c]).applyQuaternion(fq).add(fpos);
        m4.compose(fcell, fq, fscale);
        farMesh.setMatrixAt(i * 4 + c, m4);
        farEdge.setMatrixAt(i * 4 + c, m4);
      }
    });
    farMesh.instanceMatrix.needsUpdate = true;
    farEdge.instanceMatrix.needsUpdate = true;
  };
  writeFar(act.startSec);

  // Gradient dome around the camera.
  const domeGeo = new THREE.SphereGeometry(1, 32, 18);
  const look = blocksLook(pal);
  const fogC = new THREE.Color(look.fog.color);
  const domeMat = new THREE.ShaderMaterial({
    uniforms: {
      uBottom: { value: new THREE.Color(pal.void).lerp(fogC, 0.3) },
      uHorizon: { value: fogC.clone() },
      uTop: { value: new THREE.Color(pal.void).multiplyScalar(0.7) },
      uGlow: { value: new THREE.Color(pal.haze).lerp(accent, 0.25).multiplyScalar(0.55) },
      uAlpha: { value: 1 },
    },
    vertexShader: DOME_VS,
    fragmentShader: DOME_FS,
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    fog: false,
  });
  bag.push(domeGeo, domeMat);
  const dome = new THREE.Mesh(domeGeo, domeMat);
  dome.frustumCulled = false;
  dome.renderOrder = -1000;
  dome.onBeforeRender = (_r, _s, cam) => {
    const camX = cam.position.x;
    domeMat.uniforms.uAlpha.value = gate(camX) === "in" ? presence((camX + 2.6) / speed) : 0;
    dome.matrixWorld.makeScale(120, 120, 120).setPosition(cam.position);
  };
  group.add(dome);

  // Beat pulse for the grid (gentle; never stands in for a landing).
  const beats = film.beats;
  const lastBeat = (t: number) => {
    let lo = 0;
    let hi = beats.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (beats[mid] <= t) lo = mid + 1;
      else hi = mid;
    }
    return lo - 1;
  };

  return {
    kind: "blocks",
    look,
    surfaceY: () => 0,
    update(t) {
      applyDrops(t);
      const bi = lastBeat(t);
      const pulse = bi >= 0 ? Math.exp(-(t - beats[bi]) * 7) * (bi % 4 === 0 ? 1 : 0.55) : 0;
      const on = presence(t) * (t >= act.startSec - 0.5 && t <= act.endSec + 0.5 ? 1 : 0);
      for (const gm of [floorGridMat, wallGridMat]) {
        gm.uniforms.uPulse.value = pulse;
        gm.uniforms.uHead.value = t * speed;
        gm.uniforms.uHeadOn.value = on;
      }
      writeFar(t);
      shards.update(t);
      rings.update(t);
    },
    dispose() {
      shards.dispose();
      rings.dispose();
      group.removeFromParent();
      for (const im of [main, glow, ghost, farMesh, farEdge]) im.dispose();
      disposeAll(bag);
    },
  };
}

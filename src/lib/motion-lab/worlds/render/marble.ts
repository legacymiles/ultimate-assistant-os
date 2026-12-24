// ---------------------------------------------------------------------------
// The Marble Machine — "the balls have to be in a more complex environment".
//
// The genre's best loop, built from the song: a walnut table in a warm studio,
// a tuned xylophone bar for every note (metal and rosewood alternating up the
// scale, exactly where `placeOn("marble-machine")` puts the pitch), and between
// the bars the machine the marbles ride — clear glass tubes, corkscrew spiral
// ramps, brass rails over quick xylophone runs, and polished brass coin
// funnels on the long held notes, where the marble swirls faster and faster
// round the cone and drops out of the hole onto its bar ON the note.
//
// Order and repetition everywhere: each lane is one straight glockenspiel —
// graded bars (long and low for the bass, short and high for the treble) on
// two felt-topped rails — and behind the lanes a second machine keeps moving
// whatever the song is doing: brass gears turning in meshing pairs, lift
// wheels carrying marbles up, helix towers and a long glass conveyor with a
// stream of marbles rolling through it.
//
// Every rail is the very path `film.ts` solved for the body (`film.rails`),
// so the glass is always exactly around the marble. Struck bars ring: they
// flex with a decaying wobble and flare in the striker's colour.
//
// The rails are the heavy part (a film can hold hundreds), so they are built
// lazily, a few seconds of song at a time around the playhead, merged into
// one mesh per chunk, and dropped again once the playhead is far away. What
// is on screen at t never depends on what was built before — the export and
// the preview draw the same frame.
// ---------------------------------------------------------------------------

import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { machineBarLength, machineBarMaterial, type Landing, type Rail } from "../film";
import { bodyRadius } from "./cast";
import { Bursts } from "./fx";
import { CAM_FADE, disposeAll, fadeNearCamera, glowTexture, hash01, landingsNear, shared, type WorldCtx, type WorldKit, type WorldLook } from "./kit";

const BAR_T = 0.04;
const BAR_W = 0.13;
/** Seconds a bar can still be ringing. */
const RING = 2.4;
/** Seconds of song per lazily built chunk of rails. */
const CHUNK = 8;

const lum = (c: THREE.Color) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;

export const marbleLook = (pal: WorldCtx["pal"]): WorldLook => {
  // Dark, but never black: a warm studio cyclorama.
  const bg = new THREE.Color(pal.void).lerp(new THREE.Color(pal.haze), 0.55);
  if (lum(bg) < 0.012) bg.lerp(new THREE.Color(pal.surface), 0.4);
  return {
    background: `#${bg.getHexString()}`,
    fog: { color: `#${bg.getHexString()}`, near: 5, far: 24 },
    bloom: { strength: 0.55, radius: 0.6, threshold: 0.86 },
    exposure: 0.95,
    // Every world here first rendered blown-out white at env 1. Modest on purpose.
    env: 0.38,
    castLight: 1.25,
    ambient: { sky: "#ffe6c4", ground: "#2a1c12", intensity: 0.42 },
    key: { color: "#ffe2b8", intensity: 1.15, dir: [-0.35, 1, 0.55] },
  };
};

// --- shared, cached across films (a world switch must not rebuild these) -----------

let woodTex: THREE.CanvasTexture | null = null;
/** Walnut: long dark grain with lighter flecks, tileable along its length. */
function walnut(): THREE.CanvasTexture {
  if (woodTex) return woodTex;
  const W = 1024;
  const H = 256;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  const base = g.createLinearGradient(0, 0, 0, H);
  base.addColorStop(0, "#3b2416");
  base.addColorStop(0.5, "#4a2d1b");
  base.addColorStop(1, "#38210f");
  g.fillStyle = base;
  g.fillRect(0, 0, W, H);
  let s = 4242;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 260; i += 1) {
    const y0 = r() * H;
    const amp = 2 + r() * 7;
    const f = 1 + Math.floor(r() * 3);
    const ph = r() * Math.PI * 2;
    const dark = r() < 0.6;
    g.strokeStyle = dark ? `rgba(20,10,4,${0.12 + r() * 0.2})` : `rgba(140,90,55,${0.06 + r() * 0.1})`;
    g.lineWidth = 0.6 + r() * 2.2;
    g.beginPath();
    for (let x = 0; x <= W; x += 16) {
      const y = y0 + Math.sin((x / W) * Math.PI * 2 * f + ph) * amp;
      if (x === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.stroke();
  }
  woodTex = new THREE.CanvasTexture(c);
  woodTex.wrapS = woodTex.wrapT = THREE.RepeatWrapping;
  woodTex.colorSpace = THREE.SRGBColorSpace;
  woodTex.anisotropy = 8;
  return woodTex;
}

let barGeoCache: THREE.BufferGeometry | null = null;
const barGeometry = () => (barGeoCache ??= new RoundedBoxGeometry(1, BAR_T, BAR_W, 2, 0.012));
let postGeoCache: THREE.BufferGeometry | null = null;
const postGeometry = () => (postGeoCache ??= new THREE.CylinderGeometry(1, 1, 1, 8).translate(0, 0.5, 0));
let collarGeoCache: THREE.BufferGeometry | null = null;
const collarGeometry = () => (collarGeoCache ??= new THREE.TorusGeometry(1, 0.05, 8, 32));
let boxGeoCache: THREE.BufferGeometry | null = null;
/** A unit box, scaled per instance (rails, felt, pads). */
const boxGeometry = () => (boxGeoCache ??= new THREE.BoxGeometry(1, 1, 1));
let gearGeoCache: THREE.BufferGeometry | null = null;
/** A 16-tooth brass gear, radius 1 at the tooth tips, facing +z, with a hub hole. */
function gearGeometry(): THREE.BufferGeometry {
  if (gearGeoCache) return gearGeoCache;
  const N = 16;
  const shape = new THREE.Shape();
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i < N; i += 1) {
    const a0 = (i / N) * Math.PI * 2;
    const step = (Math.PI * 2) / N;
    for (const [f, rr] of [[0, 0.84], [0.18, 0.84], [0.3, 1], [0.62, 1], [0.74, 0.84]] as const) pts.push(new THREE.Vector2(Math.cos(a0 + f * step) * rr, Math.sin(a0 + f * step) * rr));
  }
  shape.setFromPoints(pts);
  const hole = new THREE.Path();
  hole.absarc(0, 0, 0.16, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  // Five round windows make it read as a clock gear, not a cog sticker.
  for (let k = 0; k < 5; k += 1) {
    const w = new THREE.Path();
    const a = (k / 5) * Math.PI * 2;
    w.absarc(Math.cos(a) * 0.5, Math.sin(a) * 0.5, 0.17, 0, Math.PI * 2, true);
    shape.holes.push(w);
  }
  gearGeoCache = new THREE.ExtrudeGeometry(shape, { depth: 0.08, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2, curveSegments: 6 }).translate(0, 0, -0.04);
  return gearGeoCache;
}
let wheelGeoCache: THREE.BufferGeometry | null = null;
/** A lift wheel, radius 1: rim, eight spokes, a hub. Its cups are drawn separately (they hang level). */
function wheelGeometry(): THREE.BufferGeometry {
  if (wheelGeoCache) return wheelGeoCache;
  const parts: THREE.BufferGeometry[] = [new THREE.TorusGeometry(1, 0.035, 8, 64), new THREE.TorusGeometry(0.93, 0.018, 6, 64), new THREE.CylinderGeometry(0.1, 0.1, 0.12, 16).rotateX(Math.PI / 2)];
  for (let k = 0; k < 8; k += 1) parts.push(new THREE.BoxGeometry(0.9, 0.025, 0.025).translate(0.5, 0, 0).rotateZ((k / 8) * Math.PI * 2));
  wheelGeoCache = mergeGeometries(parts.map((g) => g.toNonIndexed()), false)!;
  for (const g of parts) g.dispose();
  return wheelGeoCache;
}
let cupGeoCache: THREE.BufferGeometry | null = null;
const cupGeometry = () => (cupGeoCache ??= new THREE.CylinderGeometry(1, 0.7, 0.9, 14, 1, true));
let ballGeoCache: THREE.BufferGeometry | null = null;
const ballGeometry = () => (ballGeoCache ??= new THREE.SphereGeometry(1, 20, 14));
const SHARED = () => [barGeoCache, postGeoCache, collarGeoCache, boxGeoCache, gearGeoCache, wheelGeoCache, cupGeoCache, ballGeoCache];

/** The cat's-eye colours the background marbles cycle through. */
const CATS = ["#1f4fff", "#ff9a12", "#12c46e", "#e0123a", "#8b3dff", "#13b5d6"].map((c) => new THREE.Color(c));

// --- glass tube: fresnel glass you can see a marble through ------------------------
//
// three's transmission cannot show one transmissive body inside another (the
// marble would vanish inside a transmissive tube), so the tube is honest
// thin-walled glass drawn the way glass reads: nearly clear face-on, bright at
// grazing angles, with a hard specular streak.

const TUBE_VERT = /* glsl */ `
varying vec3 vN;
varying vec3 vV;
varying float vDist;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal);
  vV = -mv.xyz;
  vDist = length(mv.xyz);
  gl_Position = projectionMatrix * mv;
}`;

const TUBE_FRAG = /* glsl */ `
uniform vec3 uTint;
uniform vec3 uLight;
uniform float uFar;
uniform float uNear;
uniform vec2 uCamFade;
varying vec3 vN;
varying vec3 vV;
varying float vDist;
void main() {
  vec3 n = normalize(vN);
  vec3 v = normalize(vV);
  if (!gl_FrontFacing) n = -n;
  float f = pow(1.0 - abs(dot(n, v)), 2.4);
  vec3 h = normalize(normalize(uLight) + v);
  float spec = pow(max(dot(n, h), 0.0), 90.0);
  float rim = smoothstep(0.55, 1.0, f);
  vec3 col = uTint * (0.18 + f * 0.75) + vec3(1.0) * (spec * 1.0 + rim * 0.3);
  float a = 0.035 + 0.5 * f + spec * 0.7;
  float fade = 1.0 - smoothstep(uNear, uFar, vDist);
  // Glass nearer the lens than the subject would be a white wall across the frame: it melts away.
  fade *= smoothstep(uCamFade.x, uCamFade.y * 1.15, vDist);
  gl_FragColor = vec4(col, a * fade);
}`;

// ---------------------------------------------------------------------------

interface Bar {
  x: number;
  y: number;
  z: number;
  len: number;
  metal: boolean;
  /** Index into its instanced mesh (metal or wood). */
  slot: number;
  hits: Landing[];
  color: THREE.Color;
}

export function buildMarbleMachine(ctx: WorldCtx): WorldKit {
  const { film, act, landings, pal, scene, quality } = ctx;
  const look = marbleLook(pal);
  const bag: (THREE.BufferGeometry | THREE.Material | THREE.Texture)[] = [];
  const group = new THREE.Group();
  scene.add(group);
  const r = bodyRadius(film);
  /** The glass tube's radius: a marble's width and a little play. */
  const tubeR = r * 1.28;
  const voiceCol = pal.voices.map((c) => new THREE.Color(c));
  const accent = new THREE.Color(pal.accent);

  // ---- The table: a long walnut slab under the whole act.
  const len = act.x1 - act.x0 + 30;
  const zs = landings.map((l) => l.pos.z);
  const laneMin = Math.min(0, ...zs);
  const laneMax = Math.max(0, ...zs);
  const zMin = laneMin - 4.5;
  const zMax = laneMax + 4.5;
  const tex = walnut().clone();
  tex.needsUpdate = true;
  tex.repeat.set(len / 6, (zMax - zMin) / 1.5);
  bag.push(tex);
  const tableMat = new THREE.MeshPhysicalMaterial({ map: tex, roughness: 0.42, metalness: 0, clearcoat: quality === "low" ? 0 : 0.35, clearcoatRoughness: 0.34, envMapIntensity: 0.32, color: "#b89a86" });
  const tableGeo = new THREE.PlaneGeometry(len, zMax - zMin).rotateX(-Math.PI / 2);
  bag.push(tableMat, tableGeo);
  const table = new THREE.Mesh(tableGeo, tableMat);
  table.position.set(act.x0 - 10 + len / 2, 0, (zMin + zMax) / 2);
  group.add(table);

  // ---- The bars: one per struck note (a bar struck again rings again).
  const bars: Bar[] = [];
  const byKey = new Map<string, Bar>();
  const barOf = new Map<Landing, Bar>();
  let nMetal = 0;
  let nWood = 0;
  for (const l of landings) {
    const key = `${l.voice}|${Math.round(l.midi)}|${Math.round(l.pos.z * 100)}|${Math.round(l.pos.x / 0.3)}`;
    let b = byKey.get(key);
    if (!b) {
      const metal = machineBarMaterial(l.midi) === "metal";
      b = { x: l.pos.x, y: l.pos.y - BAR_T / 2, z: l.pos.z, len: machineBarLength(l.midi), metal, slot: metal ? nMetal++ : nWood++, hits: [], color: voiceCol[l.voice] ?? accent };
      byKey.set(key, b);
      bars.push(b);
    }
    b.hits.push(l);
    barOf.set(l, b);
  }
  // Polished aluminium and lacquered rosewood, like a concert glockenspiel and marimba.
  const metalMat = fadeNearCamera(new THREE.MeshPhysicalMaterial({ color: new THREE.Color("#e2dccf").lerp(accent, 0.08), metalness: 1, roughness: 0.14, clearcoat: 0.3, envMapIntensity: 1.6 }));
  const woodMat = fadeNearCamera(new THREE.MeshPhysicalMaterial({ color: "#6a2414", roughness: 0.32, metalness: 0, clearcoat: quality === "low" ? 0 : 0.9, clearcoatRoughness: 0.12, sheen: 0.3, envMapIntensity: 1.1 }));
  // Brass and felt carry a whisper of clearcoat so they compile to the SAME shader as the
  // steel, rails and gears: one program instead of four, a shorter first frame.
  const brassMat = fadeNearCamera(new THREE.MeshPhysicalMaterial({ color: "#c89a48", metalness: 1, roughness: 0.2, clearcoat: 0.15, clearcoatRoughness: 0.3, envMapIntensity: 1.5 }));
  const feltMat = fadeNearCamera(new THREE.MeshPhysicalMaterial({ color: "#5e0f1c", roughness: 1, metalness: 0, clearcoat: 0.01, clearcoatRoughness: 1, envMapIntensity: 0.2 }));
  const railMat = fadeNearCamera(new THREE.MeshPhysicalMaterial({ color: "#2a1810", roughness: 0.35, clearcoat: 0.7, clearcoatRoughness: 0.2, envMapIntensity: 0.9 }));
  const glowMat = fadeNearCamera(new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  bag.push(metalMat, woodMat, brassMat, feltMat, railMat, glowMat);
  /** Bars lie ACROSS the lane, like a real glockenspiel. */
  const across = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
  const RAIL_Z = 0.085;
  const RAIL_Y = 0.12;
  const metalBars = new THREE.InstancedMesh(barGeometry(), metalMat, Math.max(1, nMetal));
  const woodBars = new THREE.InstancedMesh(barGeometry(), woodMat, Math.max(1, nWood));
  const glow = new THREE.InstancedMesh(barGeometry(), glowMat, Math.max(1, bars.length));
  const posts = new THREE.InstancedMesh(postGeometry(), brassMat, Math.max(1, bars.length * 2));
  const pads = new THREE.InstancedMesh(boxGeometry(), feltMat, Math.max(1, bars.length * 2));
  for (const im of [metalBars, woodBars, glow]) im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const qW = new THREE.Quaternion();
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();
  const black = new THREE.Color(0, 0, 0);
  const tmpC = new THREE.Color();
  const rest = (b: Bar, im: THREE.InstancedMesh) => {
    im.setMatrixAt(b.slot, m4.compose(pos.set(b.x, b.y, b.z), across, scl.set(b.len, 1, 1)));
  };
  bars.forEach((b, i) => {
    rest(b, b.metal ? metalBars : woodBars);
    glow.setMatrixAt(i, m4.compose(pos.set(b.x, b.y, b.z), across, scl.set(b.len * 1.04, 1.25, 1.12)));
    glow.setColorAt(i, black);
    // Two brass pins from the lane's rails up to the bar's nodes, each topped with a felt pad.
    const h = Math.max(0.01, b.y - BAR_T / 2 - 0.012 - RAIL_Y);
    for (const k of [-1, 1]) {
      const j = i * 2 + (k < 0 ? 0 : 1);
      posts.setMatrixAt(j, m4.compose(pos.set(b.x, RAIL_Y, b.z + k * RAIL_Z), q.identity(), scl.set(0.008, h, 0.008)));
      pads.setMatrixAt(j, m4.compose(pos.set(b.x, b.y - BAR_T / 2 - 0.006, b.z + k * RAIL_Z), q.identity(), scl.set(BAR_W * 0.7, 0.012, 0.03)));
    }
  });

  // ---- Each lane's frame: two long rails, felt on top, legs to the table.
  const lanes = new Map<number, { z: number; x0: number; x1: number }>();
  for (const b of bars) {
    const k = Math.round(b.z * 10);
    const ln = lanes.get(k) ?? { z: b.z, x0: b.x, x1: b.x };
    ln.x0 = Math.min(ln.x0, b.x);
    ln.x1 = Math.max(ln.x1, b.x);
    lanes.set(k, ln);
  }
  const laneList = [...lanes.values()];
  const legsN = laneList.reduce((n, ln) => n + 2 * (Math.ceil((ln.x1 - ln.x0 + 1) / 1.4) + 1), 0);
  const railIm = new THREE.InstancedMesh(boxGeometry(), railMat, Math.max(1, laneList.length * 2));
  const feltIm = new THREE.InstancedMesh(boxGeometry(), feltMat, Math.max(1, laneList.length * 2));
  const legIm = new THREE.InstancedMesh(postGeometry(), brassMat, Math.max(1, legsN));
  let legI = 0;
  laneList.forEach((ln, i) => {
    const L = ln.x1 - ln.x0 + 1;
    const cx = (ln.x0 + ln.x1) / 2;
    for (const k of [-1, 1]) {
      const j = i * 2 + (k < 0 ? 0 : 1);
      railIm.setMatrixAt(j, m4.compose(pos.set(cx, RAIL_Y - 0.02, ln.z + k * RAIL_Z), q.identity(), scl.set(L, 0.04, 0.03)));
      feltIm.setMatrixAt(j, m4.compose(pos.set(cx, RAIL_Y + 0.003, ln.z + k * RAIL_Z), q.identity(), scl.set(L, 0.006, 0.034)));
      for (let x = ln.x0 - 0.5; x <= ln.x1 + 0.5 + 1e-6; x += 1.4) legIm.setMatrixAt(legI++, m4.compose(pos.set(x, 0, ln.z + k * RAIL_Z), q.identity(), scl.set(0.012, RAIL_Y - 0.04, 0.012)));
    }
  });
  legIm.count = legI;
  for (const im of [metalBars, woodBars, glow, posts, pads, railIm, feltIm, legIm]) {
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.frustumCulled = false;
    group.add(im);
  }
  glow.count = bars.length;
  const barIndex = new Map(bars.map((b, i) => [b, i]));

  // ---- Glints off every strike.
  const glints = new Bursts(scene, quality === "low" ? 120 : 260, {
    perHit: 7,
    life: 0.55,
    speed: [0.6, 1.8],
    up: 0.75,
    gravity: 3.5,
    size: 0.045,
    drag: 2.5,
    lift: 0.02,
    color: (l, k) => (voiceCol[l.voice] ?? accent).clone().lerp(new THREE.Color("#fff3d8"), 0.45 + 0.4 * k),
    power: 1.6,
  }, landings);

  // ---- The bokeh: warm out-of-focus studio lights far behind the machine.
  const BOKEH = quality === "low" ? 70 : 170;
  const bPos = new Float32Array(BOKEH * 3);
  const bCol = new Float32Array(BOKEH * 3);
  const warm = [new THREE.Color("#ffb46a"), new THREE.Color("#ffd9a0"), accent, voiceCol[0], voiceCol[1] ?? accent];
  for (let i = 0; i < BOKEH; i += 1) {
    const a = hash01(i * 3 + 1) * Math.PI * 2;
    const rad = 9 + hash01(i * 3 + 2) * 13;
    bPos[i * 3] = Math.cos(a) * rad;
    bPos[i * 3 + 1] = 0.6 + hash01(i * 7 + 5) * 7;
    bPos[i * 3 + 2] = (zMin + zMax) / 2 + Math.sin(a) * rad;
    const c = warm[i % warm.length].clone().multiplyScalar(0.35 + hash01(i * 11) * 0.45);
    bCol[i * 3] = c.r;
    bCol[i * 3 + 1] = c.g;
    bCol[i * 3 + 2] = c.b;
  }
  const bokehGeo = new THREE.BufferGeometry();
  bokehGeo.setAttribute("position", new THREE.BufferAttribute(bPos, 3));
  bokehGeo.setAttribute("color", new THREE.BufferAttribute(bCol, 3));
  const bokehMat = new THREE.PointsMaterial({ size: 1.4, map: glowTexture(), vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true, toneMapped: false, fog: false });
  bag.push(bokehGeo, bokehMat);
  const bokeh = new THREE.Points(bokehGeo, bokehMat);
  bokeh.frustumCulled = false;
  group.add(bokeh);

  // ---- The rails, lazily, a chunk of song at a time.
  const tubeMat = new THREE.ShaderMaterial({
    vertexShader: TUBE_VERT,
    fragmentShader: TUBE_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTint: { value: new THREE.Color("#dfeeff").lerp(accent, 0.12) },
      uLight: { value: new THREE.Vector3(0.3, 1, 0.5) },
      uNear: { value: look.fog.near },
      uFar: { value: look.fog.far + 6 },
      uCamFade: CAM_FADE,
    },
  });
  const funnelMat = fadeNearCamera(new THREE.MeshPhysicalMaterial({ color: "#d3a35c", metalness: 1, roughness: 0.12, clearcoat: 0.6, envMapIntensity: 1.6, side: THREE.DoubleSide }));
  bag.push(tubeMat, funnelMat);
  const rails = film.rails.filter((x) => x.t0 >= act.startSec - 0.5 && x.t1 <= act.endSec + 0.5);
  const railChunks = new Map<number, Rail[]>();
  for (const rl of rails) {
    const k = Math.floor(rl.t0 / CHUNK);
    const list = railChunks.get(k) ?? [];
    list.push(rl);
    railChunks.set(k, list);
  }
  interface Built {
    meshes: THREE.Object3D[];
    geos: THREE.BufferGeometry[];
  }
  const built = new Map<number, Built>();
  const up = new THREE.Vector3(0, 1, 0);

  // ---- The back machine: it never stops, whatever the song is doing.
  const SIDES = [-1, 1] as const;
  const xLo = act.x0 - 6;
  const xHi = act.x1 + 6;
  /** z of the glass conveyor on each side, and of the gear wall behind it. */
  const backZ = (sd: number) => (sd < 0 ? laneMin - 1.7 : laneMax + 1.7);
  const wallZ = (sd: number) => (sd < 0 ? laneMin - 2.55 : laneMax + 2.55);
  const convY = (x: number, sd: number) => 1.72 + 0.2 * Math.sin(x * 0.55 + sd * 1.3);
  const convZ = (x: number, sd: number) => backZ(sd) + 0.12 * Math.sin(x * 0.31 + sd);
  const CONV_R = 0.055;
  const BALL_R = 0.038;
  const TOWER_SP = 4.6;
  const towerX = (n: number, sd: number) => n * TOWER_SP + (sd > 0 ? TOWER_SP / 2 : 0);
  const towerZ = (sd: number) => backZ(sd) + sd * 0.55;
  const HELIX = { r: 0.22, top: 1.5, bottom: 0.14, turns: 3 };
  const helixAt = (u: number, out: THREE.Vector3, x: number, z: number) => {
    const a = u * HELIX.turns * Math.PI * 2;
    return out.set(x + Math.cos(a) * HELIX.r, HELIX.top - u * (HELIX.top - HELIX.bottom) + CONV_R, z + Math.sin(a) * HELIX.r);
  };

  /** One helix tower's glass, built once and copied into place. */
  const helixGeometry = () =>
    shared("marble-helix", () => {
      const hp: THREE.Vector3[] = [];
      for (let i = 0; i <= 72; i += 1) hp.push(helixAt(i / 72, new THREE.Vector3(), 0, 0));
      return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(hp), 144, CONV_R, 10, false);
    });

  const buildChunk = (k: number): Built => {
    const glass: THREE.BufferGeometry[] = [];
    const brass: THREE.BufferGeometry[] = [];
    const funnels: THREE.BufferGeometry[] = [];
    const postAt: THREE.Vector3[] = [];
    const collars: { p: THREE.Vector3; d: THREE.Vector3; s: number }[] = [];
    // The back machine's glass for this stretch: the long conveyor and the helix towers.
    const xa = Math.max(xLo, k * CHUNK * film.speed);
    const xb = Math.min(xHi, (k + 1) * CHUNK * film.speed);
    if (xb > xa + 0.05) {
      for (const sd of SIDES) {
        const cpts: THREE.Vector3[] = [];
        const steps = Math.max(2, Math.ceil((xb - xa) / 0.3));
        for (let i = 0; i <= steps; i += 1) {
          const x = xa + ((xb - xa) * i) / steps;
          cpts.push(new THREE.Vector3(x, convY(x, sd) + CONV_R * 0.2, convZ(x, sd)));
        }
        glass.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(cpts), steps * 2, CONV_R, 12, false));
        for (let x = Math.ceil(xa / 1.6) * 1.6; x < xb; x += 1.6) postAt.push(new THREE.Vector3(x, convY(x, sd) - CONV_R, convZ(x, sd)));
        for (let nn = Math.ceil((xa - (sd > 0 ? TOWER_SP / 2 : 0)) / TOWER_SP); towerX(nn, sd) < xb; nn += 1) {
          const tx = towerX(nn, sd);
          const tz = towerZ(sd);
          glass.push(helixGeometry().clone().translate(tx, 0, tz));
          postAt.push(new THREE.Vector3(tx, HELIX.top + 0.2, tz));
        }
      }
    }
    for (const rl of railChunks.get(k) ?? []) {
      const n = rl.pts.length / 3;
      const centre: THREE.Vector3[] = [];
      for (let i = 0; i < n; i += 1) centre.push(new THREE.Vector3(rl.pts[i * 3], rl.pts[i * 3 + 1] + r, rl.pts[i * 3 + 2]));
      if (rl.kind === "funnel" && rl.funnel) {
        const f = rl.funnel;
        // The funnel's own surface, the curve the swirl was solved on.
        const prof: THREE.Vector2[] = [];
        const N = 28;
        for (let i = 0; i <= N; i += 1) {
          const rr = f.rBottom + (f.rTop - f.rBottom) * (i / N) ** 1.6;
          const y = (f.depth * (1 / rr - 1 / f.rBottom)) / (1 / f.rTop - 1 / f.rBottom);
          prof.push(new THREE.Vector2(rr, y - 0.004));
        }
        prof.push(new THREE.Vector2(f.rTop + 0.05, f.depth + 0.02));
        const lathe = new THREE.LatheGeometry(prof, quality === "low" ? 32 : 56).translate(f.cx, f.cy, f.cz);
        funnels.push(lathe);
        const rim = new THREE.TorusGeometry(f.rTop + 0.05, 0.018, 8, 64).rotateX(Math.PI / 2).translate(f.cx, f.cy + f.depth + 0.02, f.cz);
        brass.push(rim);
        // Feed tube onto the rim.
        const feed = centre.slice(0, 9);
        if (feed.length > 2) glass.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(feed), 16, tubeR, 16, false));
        // Three legs.
        for (let a = 0; a < 3; a += 1) postAt.push(new THREE.Vector3(f.cx + Math.cos(a * 2.1 + 0.4) * f.rTop * 0.95, f.cy + f.depth, f.cz + Math.sin(a * 2.1 + 0.4) * f.rTop * 0.95));
        continue;
      }
      const curve = new THREE.CatmullRomCurve3(centre);
      const segs = Math.min(320, Math.max(32, Math.round(n * (rl.kind === "spiral" ? 3 : 2))));
      if (rl.kind === "glide") {
        // Two brass rails either side of the run.
        for (const side of [-1, 1]) {
          const off = centre.map((c, i) => {
            const nb = centre[Math.min(n - 1, i + 1)];
            const pb = centre[Math.max(0, i - 1)];
            const d = nb.clone().sub(pb).setY(0).normalize();
            const s = new THREE.Vector3().crossVectors(up, d).normalize().multiplyScalar(side * r * 0.62);
            return c.clone().add(s).add(new THREE.Vector3(0, -r * 0.78, 0));
          });
          brass.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(off), 24, 0.011, 6, false));
        }
        continue;
      }
      glass.push(new THREE.TubeGeometry(curve, segs, tubeR, quality === "low" ? 10 : 16, false));
      // Brass collars at both mouths, posts down to the table along the way.
      for (const [i, j] of [[0, 1], [n - 1, n - 2]] as const) collars.push({ p: centre[i], d: centre[j].clone().sub(centre[i]).normalize(), s: tubeR * 1.03 });
      let acc = 0;
      for (let i = 1; i < n; i += 1) {
        acc += centre[i].distanceTo(centre[i - 1]);
        if (acc > (rl.kind === "spiral" ? 1.1 : 0.85)) {
          acc = 0;
          postAt.push(centre[i].clone().add(new THREE.Vector3(0, -tubeR, 0)));
        }
      }
    }
    const meshes: THREE.Object3D[] = [];
    const geos: THREE.BufferGeometry[] = [];
    const add = (list: THREE.BufferGeometry[], mat: THREE.Material, order = 0) => {
      if (!list.length) return;
      const g = list.length === 1 ? list[0] : mergeGeometries(list, false);
      if (!g) return;
      if (g !== list[0] || list.length > 1) for (const x of list) x.dispose();
      const mesh = new THREE.Mesh(g, mat);
      mesh.renderOrder = order;
      geos.push(g);
      meshes.push(mesh);
    };
    add(funnels, funnelMat);
    add(brass, brassMat);
    add(glass, tubeMat, 5);
    if (postAt.length) {
      const im = new THREE.InstancedMesh(postGeometry(), brassMat, postAt.length);
      postAt.forEach((p, i) => im.setMatrixAt(i, m4.compose(pos.set(p.x, 0, p.z), q.identity(), scl.set(0.012, Math.max(0.01, p.y), 0.012))));
      im.instanceMatrix.needsUpdate = true;
      meshes.push(im);
    }
    if (collars.length) {
      const im = new THREE.InstancedMesh(collarGeometry(), brassMat, collars.length);
      const z = new THREE.Vector3(0, 0, 1);
      collars.forEach((c, i) => im.setMatrixAt(i, m4.compose(c.p, q.setFromUnitVectors(z, c.d), scl.setScalar(c.s))));
      im.instanceMatrix.needsUpdate = true;
      meshes.push(im);
    }
    for (const m of meshes) group.add(m);
    return { meshes, geos };
  };

  /**
   * The chunk under the playhead is built at once; the rest of the window ahead and
   * behind, one chunk per frame — so a new film's first frame never waits for rails
   * twelve seconds away.
   */
  const ensure = (t: number, ahead = true) => {
    const a = Math.floor((t - 8) / CHUNK);
    const b = Math.floor((t + 12) / CHUNK);
    const kLo = Math.floor((act.startSec - 4) / CHUNK);
    const kHi = Math.floor((act.endSec + 4) / CHUNK);
    const here = Math.min(kHi, Math.max(kLo, Math.floor(t / CHUNK)));
    if (!built.has(here)) built.set(here, buildChunk(here));
    if (!ahead) return;
    // Nearest first: here+1, here-1, here+2, …
    for (let d = 1; d <= Math.max(here - a, b - here); d += 1) {
      const k1 = here + d;
      if (k1 <= Math.min(b, kHi) && !built.has(k1)) {
        built.set(k1, buildChunk(k1));
        break;
      }
      const k2 = here - d;
      if (k2 >= Math.max(a, kLo) && !built.has(k2)) {
        built.set(k2, buildChunk(k2));
        break;
      }
    }
    for (const [k, c] of built) {
      if (k >= a - 2 && k <= b + 2) continue;
      for (const m of c.meshes) {
        m.removeFromParent();
        if ((m as THREE.InstancedMesh).isInstancedMesh) (m as THREE.InstancedMesh).dispose();
      }
      for (const g of c.geos) g.dispose();
      built.delete(k);
    }
  };
  // The first stretch is built up front so the first frame is whole.
  ensure(act.startSec, false);
  /** Frames drawn so far: the first one only compiles shaders, the stretch ahead comes after. */
  let frames = 0;

  // ---- Gears in meshing pairs and lift wheels, on a wall behind each side.
  interface Gear {
    x: number;
    y: number;
    z: number;
    r: number;
    w: number;
    ph: number;
  }
  const gears: Gear[] = [];
  const wheels: { x: number; y: number; z: number; r: number; w: number }[] = [];
  for (const sd of SIDES) {
    for (let x = Math.floor(xLo / 9.4) * 9.4 + (sd > 0 ? 4.7 : 0); x < xHi; x += 9.4) wheels.push({ x, y: 1.15, z: wallZ(sd) + sd * 0.1, r: 0.72, w: 0.32 * sd });
    let i = 0;
    for (let x = Math.floor(xLo / 3.1) * 3.1 + (sd > 0 ? 1.4 : 0); x < xHi; x += 3.1, i += 1) {
      if (wheels.some((wl) => Math.abs(wl.x - x) < 1.6 && Math.sign(wl.z) === Math.sign(wallZ(sd)))) continue;
      const h = hash01(Math.round(x * 13) + (sd > 0 ? 7 : 0));
      const R = 0.38 + h * 0.24;
      const rs = R * (0.48 + hash01(i * 5 + 3) * 0.2);
      const y = 0.85 + hash01(i * 11 + 1) * 0.45;
      const ang = -0.6 + hash01(i * 17 + 2) * 1.2;
      const w = (0.45 + h * 0.4) * (hash01(i * 23) < 0.5 ? 1 : -1);
      const d = (R + rs) * 0.92;
      gears.push({ x, y, z: wallZ(sd), r: R, w, ph: 0 });
      // The small one turns the other way, faster, its teeth between the big one's.
      gears.push({ x: x + Math.cos(ang) * d, y: y + Math.sin(ang) * d, z: wallZ(sd), r: rs, w: (-w * R) / rs, ph: Math.PI / 16 });
    }
  }
  const gearMat = fadeNearCamera(new THREE.MeshPhysicalMaterial({ color: "#b98a3e", metalness: 1, roughness: 0.26, clearcoat: 0.3, envMapIntensity: 1.4 }));
  const ballMat = fadeNearCamera(new THREE.MeshPhysicalMaterial({ color: "#ffffff", roughness: 0.04, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.02, specularIntensity: 1, envMapIntensity: 1.8 }));
  bag.push(gearMat, ballMat);
  const gearIm = new THREE.InstancedMesh(gearGeometry(), gearMat, Math.max(1, gears.length));
  const wheelIm = new THREE.InstancedMesh(wheelGeometry(), brassMat, Math.max(1, wheels.length));
  const cupIm = new THREE.InstancedMesh(cupGeometry(), brassMat, Math.max(1, wheels.length * 8));
  const BALLS = 240;
  const ballIm = new THREE.InstancedMesh(ballGeometry(), ballMat, BALLS);
  for (let i = 0; i < BALLS; i += 1) ballIm.setColorAt(i, tmpC.copy(CATS[i % CATS.length]).lerp(new THREE.Color("#ffffff"), 0.12));
  for (const im of [gearIm, wheelIm, cupIm, ballIm]) {
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.frustumCulled = false;
    group.add(im);
  }
  const zAxis = new THREE.Vector3(0, 0, 1);
  const tmpV = new THREE.Vector3();
  const moveBack = (t: number, focusX: number) => {
    const lo = focusX - 22;
    const hi = focusX + 26;
    gears.forEach((g, i) => {
      if (g.x < lo || g.x > hi) return;
      gearIm.setMatrixAt(i, m4.compose(pos.set(g.x, g.y, g.z), q.setFromAxisAngle(zAxis, g.ph + g.w * t), scl.setScalar(g.r)));
    });
    let nb = 0;
    const ball = (p: THREE.Vector3) => {
      if (nb < BALLS) ballIm.setMatrixAt(nb++, m4.compose(p, q.identity(), scl.setScalar(BALL_R)));
    };
    wheels.forEach((wl, i) => {
      if (wl.x < lo || wl.x > hi) return;
      const a0 = wl.w * t;
      wheelIm.setMatrixAt(i, m4.compose(pos.set(wl.x, wl.y, wl.z), q.setFromAxisAngle(zAxis, a0), scl.setScalar(wl.r)));
      for (let c = 0; c < 8; c += 1) {
        const a = a0 + (c / 8) * Math.PI * 2;
        const cx = wl.x + Math.cos(a) * wl.r;
        const cy = wl.y + Math.sin(a) * wl.r - 0.03;
        // Cups hang level; the rising side carries a marble, the falling side has tipped it out.
        cupIm.setMatrixAt(i * 8 + c, m4.compose(pos.set(cx, cy, wl.z), q.identity(), scl.set(0.06, 0.07, 0.06)));
        if (Math.cos(a) * Math.sign(wl.w) > -0.2) ball(tmpV.set(cx, cy + 0.02, wl.z));
      }
    });
    // The conveyor: a stream of marbles rolling through the long tube.
    const SP = 0.85;
    const off = (t * 0.75) % SP;
    for (const sd of SIDES) {
      for (let x = Math.ceil((Math.max(lo, xLo) - off) / SP) * SP + off; x < Math.min(hi, xHi); x += SP) ball(tmpV.set(x, convY(x, sd) + CONV_R * 0.2 - CONV_R + BALL_R, convZ(x, sd)));
      // Three marbles spiralling down each helix tower.
      for (let nn = Math.ceil((Math.max(lo, xLo) - (sd > 0 ? TOWER_SP / 2 : 0)) / TOWER_SP); towerX(nn, sd) < Math.min(hi, xHi); nn += 1) {
        for (let j = 0; j < 3; j += 1) ball(helixAt((t * 0.16 + j / 3 + nn * 0.29) % 1, tmpV, towerX(nn, sd), towerZ(sd)).setY(tmpV.y - CONV_R + BALL_R));
      }
    }
    ballIm.count = nb;
    for (const im of [gearIm, wheelIm, cupIm, ballIm]) im.instanceMatrix.needsUpdate = true;
  };

  // ---- Ringing bars.
  const dirty = new Set<Bar>();
  const ringAt = (b: Bar, t: number) => {
    let last: Landing | null = null;
    for (const h of b.hits) if (h.atSec <= t) last = h;
    return last ? { age: t - last.atSec, s: last.strength, voice: last.voice } : null;
  };
  const paint = (b: Bar, t: number) => {
    const im = b.metal ? metalBars : woodBars;
    const gi = barIndex.get(b)!;
    const h = ringAt(b, t);
    if (!h || h.age > RING) {
      rest(b, im);
      glow.setColorAt(gi, black);
      glow.setMatrixAt(gi, m4.compose(pos.set(b.x, b.y, b.z), across, scl.set(b.len * 1.04, 1.25, 1.12)));
      return;
    }
    // A struck bar flexes: a dip and a twist that ring down (metal rings longer than wood).
    const decay = b.metal ? 2.6 : 4.5;
    const amp = Math.exp(-h.age * decay) * (0.5 + h.s * 0.5);
    const wob = Math.sin(h.age * (b.metal ? 62 : 44)) * amp;
    const dip = -0.018 * Math.exp(-h.age * 14) * (0.6 + h.s * 0.4);
    e.set(wob * 0.06, 0, wob * 0.035);
    q.copy(across).multiply(qW.setFromEuler(e));
    im.setMatrixAt(b.slot, m4.compose(pos.set(b.x, b.y + dip, b.z), q, scl.set(b.len, 1 + wob * 0.12, 1)));
    glow.setMatrixAt(gi, m4.compose(pos, q, scl.set(b.len * 1.05, 1.3 + Math.abs(wob) * 0.4, 1.14)));
    const flash = 2.6 * Math.exp(-h.age * 9) + 0.55 * Math.exp(-h.age * 1.6);
    tmpC.copy(voiceCol[h.voice] ?? accent).lerp(new THREE.Color("#fff2d0"), 0.25).multiplyScalar(flash);
    glow.setColorAt(gi, tmpC);
  };

  return {
    kind: "marble-machine",
    look,
    surfaceY: () => 0,
    update(t, focusX) {
      ensure(t, (frames += 1) > 1);
      const now = new Set<Bar>();
      for (const l of landingsNear(landings, t, RING)) {
        const b = barOf.get(l);
        if (b) now.add(b);
      }
      for (const b of dirty) if (!now.has(b)) paint(b, t);
      for (const b of now) paint(b, t);
      dirty.clear();
      for (const b of now) dirty.add(b);
      for (const im of [metalBars, woodBars, glow]) {
        im.instanceMatrix.needsUpdate = true;
        if (im.instanceColor) im.instanceColor.needsUpdate = true;
      }
      // Distant lights: almost no parallax, and a slow breath.
      bokeh.position.x = focusX * 0.88;
      bokehMat.size = 1.4 + Math.sin(t * 0.4) * 0.1;
      glints.update(t);
      moveBack(t, focusX);
    },
    dispose() {
      glints.dispose();
      for (const c of built.values()) {
        for (const m of c.meshes) {
          m.removeFromParent();
          if ((m as THREE.InstancedMesh).isInstancedMesh) (m as THREE.InstancedMesh).dispose();
        }
        for (const g of c.geos) g.dispose();
      }
      built.clear();
      group.removeFromParent();
      for (const im of [metalBars, woodBars, glow, posts, pads, railIm, feltIm, legIm, gearIm, wheelIm, cupIm, ballIm]) im.dispose();
      // Shared geometry stays cached for the next film.
      const keep = new Set(SHARED());
      disposeAll(bag.filter((x) => !keep.has(x as THREE.BufferGeometry)));
    },
  };
}

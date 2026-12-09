// ---------------------------------------------------------------------------
// Film, sound and character models for the agent's worlds: a cinema camera,
// a fresnel light, reels and strips of film, a slate, an edit timeline, a
// giant screen, the director's chair, and the sound and character-animation
// set (waveform, turntable, monitor speaker, piano, condenser mic, a clay head
// with a facial rig, keyframe cards, a posing mannequin).
//
// Every builder works at unit size (about 1 tall, base on y = 0, front +z),
// takes its colours from the palette, and animates without allocating.
// ---------------------------------------------------------------------------

import * as THREE from "three";
import type { ActionKind, ObjectKind } from "@/lib/new-jarvis/world/types";
import type { BuildOptions, Builder, KitContext, KitPalette } from "./types";
import {
  beam,
  canvasTexture,
  css,
  damp,
  glass,
  glow,
  kitObject,
  labelTexture,
  lacquer,
  mesh,
  metal,
  mixc,
  rng,
  rounded,
  shade,
  std,
} from "./materials";

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

const TAU = Math.PI * 2;
const WHITE = new THREE.Color(0xffffff);
const STEEL = new THREE.Color(0xa9aeb6);
const WOOD = new THREE.Color(0x7a5434);
const IVORY = new THREE.Color(0xf2eee4);
const TALLY = new THREE.Color(0xff2a1f);
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const X_AXIS = new THREE.Vector3(1, 0, 0);

// Scratch objects for update() — reused every frame, never allocated there.
const _m4 = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();

/** Radial segments: `high` on the high tier, about half on mid. */
const segs = (o: BuildOptions, high = 48) => (o.quality === "high" ? high : Math.max(8, Math.round(high / 2)));
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
/** Smoothstep that also works with a > b. */
const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const hash = (n: number) => {
  const s = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
};
/** 1 when healthy; stutters toward 0 as `fault` rises. */
const flicker = (t: number, fault: number) => {
  if (fault <= 0.001) return 1;
  const h = hash(Math.floor(t * 23));
  return 1 - fault * (h > 0.62 ? 0.85 : 0.12 * hash(Math.floor(t * 61) + 7));
};
/** Motion amplitude: much calmer when the viewer asked for reduced motion. */
const calm = (ctx: KitContext) => (ctx.reduced ? 0.25 : 1);
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** A one-shot impulse that decays: `hit` on poke, `step` every frame. */
class Impulse {
  v = 0;
  hit(s: number) {
    this.v = Math.min(1.6, this.v + 0.35 + s * 0.65);
  }
  step(dt: number, rate = 3) {
    this.v *= Math.exp(-rate * dt);
    if (this.v < 0.001) this.v = 0;
    return this.v;
  }
}

function lathe(points: ReadonlyArray<readonly [number, number]>, radial: number): THREE.LatheGeometry {
  return new THREE.LatheGeometry(
    points.map(([r, y]) => new THREE.Vector2(r, y)),
    radial,
  );
}

function place<T extends THREE.Object3D>(parent: THREE.Object3D, obj: T, x = 0, y = 0, z = 0): T {
  obj.position.set(x, y, z);
  parent.add(obj);
  return obj;
}

/** A cylinder from a to b (radius r at a, r2 at b). */
function strut(a: THREE.Vector3, b: THREE.Vector3, r: number, mat: THREE.Material, radial: number, r2 = r): THREE.Mesh {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const m = mesh(new THREE.CylinderGeometry(r2, r, len, radial), mat);
  m.position.copy(a).addScaledVector(dir, 0.5);
  m.quaternion.setFromUnitVectors(Y_AXIS, dir.normalize());
  return m;
}

/** A rounded flat bar from a to b, its face toward the axis it does not turn about. */
function slat(a: THREE.Vector3, b: THREE.Vector3, w: number, t: number, mat: THREE.Material, r = 0.006): THREE.Mesh {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const m = mesh(rounded(w, len, t, r, 2), mat);
  m.position.copy(a).addScaledVector(dir, 0.5);
  m.quaternion.setFromUnitVectors(Y_AXIS, dir.normalize());
  return m;
}

/** Many small screw heads, one draw call. */
class Bolts {
  private items: { p: THREE.Vector3; n: THREE.Vector3 }[] = [];
  add(x: number, y: number, z: number, nx = 0, ny = 0, nz = 1) {
    this.items.push({ p: v3(x, y, z), n: v3(nx, ny, nz).normalize() });
    return this;
  }
  build(parent: THREE.Object3D, radius: number, mat: THREE.Material, o: BuildOptions): void {
    if (!this.items.length) return;
    const geo = new THREE.CylinderGeometry(radius, radius * 0.85, radius * 0.5, segs(o, 12));
    const im = new THREE.InstancedMesh(geo, mat, this.items.length);
    this.items.forEach((it, i) => {
      _q.setFromUnitVectors(Y_AXIS, it.n);
      _p.copy(it.p).addScaledVector(it.n, radius * 0.2);
      _s.set(1, 1, 1);
      im.setMatrixAt(i, _m4.compose(_p, _q, _s));
    });
    im.instanceMatrix.needsUpdate = true;
    im.castShadow = false;
    im.receiveShadow = true;
    parent.add(im);
  }
}

/** A reel flange: a disc with annular-sector cut-outs and a hub hole, beveled. Face on xy, thickness along z, centred. */
function flangeGeometry(R: number, holes: number, o: BuildOptions, depth = 0.012): THREE.ExtrudeGeometry {
  // Outlines are explicit polylines: arcs in a Shape are subdivided per curve, which
  // multiplies the beveled side walls of every cut-out into tens of thousands of triangles.
  const big = R > 0.2;
  const nOuter = segs(o, big ? 96 : 40);
  const nArc = big ? segs(o, 16) : o.quality === "high" ? 6 : 4;
  const shape = new THREE.Shape();
  for (let i = 0; i < nOuter; i++) {
    const a = (i / nOuter) * TAU;
    if (i === 0) shape.moveTo(Math.cos(a) * R, Math.sin(a) * R);
    else shape.lineTo(Math.cos(a) * R, Math.sin(a) * R);
  }
  shape.closePath();
  const r1 = R * 0.32;
  const r2 = R * 0.8;
  const gap = 0.34; // fraction of each sector left as a spoke
  for (let i = 0; i < holes; i++) {
    const a0 = (i / holes) * TAU + (gap / holes) * Math.PI;
    const a1 = ((i + 1) / holes) * TAU - (gap / holes) * Math.PI;
    const hole = new THREE.Path();
    for (let k = 0; k <= nArc; k++) {
      const a = a0 + ((a1 - a0) * k) / nArc;
      if (k === 0) hole.moveTo(Math.cos(a) * r2, Math.sin(a) * r2);
      else hole.lineTo(Math.cos(a) * r2, Math.sin(a) * r2);
    }
    for (let k = 0; k <= nArc; k++) {
      const a = a1 - ((a1 - a0) * k) / nArc;
      hole.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
    }
    hole.closePath();
    shape.holes.push(hole);
  }
  const hub = new THREE.Path();
  const nHub = big ? segs(o, 20) : 10;
  for (let k = 0; k < nHub; k++) {
    const a = (k / nHub) * TAU;
    if (k === 0) hub.moveTo(Math.cos(a) * R * 0.07, Math.sin(a) * R * 0.07);
    else hub.lineTo(Math.cos(a) * R * 0.07, Math.sin(a) * R * 0.07);
  }
  hub.closePath();
  shape.holes.push(hub);
  const bevel = depth * 0.45;
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: big && o.quality === "high" ? 2 : 1,
    curveSegments: 1,
  });
  geo.translate(0, 0, -depth / 2);
  return geo;
}

/** A ribbon along a curve, its width carried by parallel transport (plus an optional twist). u across, v along. */
function ribbonGeometry(
  curve: THREE.Curve<THREE.Vector3>,
  width: number,
  segments: number,
  w0: THREE.Vector3,
  twist: (s: number) => number,
  vLength: number,
): THREE.BufferGeometry {
  const n = segments + 1;
  const pos = new Float32Array(n * 2 * 3);
  const uv = new Float32Array(n * 2 * 2);
  const P = new THREE.Vector3();
  const T = new THREE.Vector3();
  const w = w0.clone().normalize();
  const side = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const s = i / segments;
    curve.getPointAt(s, P);
    curve.getTangentAt(s, T);
    w.addScaledVector(T, -w.dot(T)).normalize();
    side.copy(w).applyAxisAngle(T, twist(s)).multiplyScalar(width / 2);
    pos.set([P.x - side.x, P.y - side.y, P.z - side.z, P.x + side.x, P.y + side.y, P.z + side.z], i * 6);
    uv.set([0, s * vLength, 1, s * vLength], i * 4);
  }
  const index: number[] = [];
  for (let i = 0; i < segments; i++) {
    const a = i * 2;
    index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}

function rr(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const k = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + k, y);
  g.arcTo(x + w, y, x + w, y + h, k);
  g.arcTo(x + w, y + h, x, y + h, k);
  g.arcTo(x, y + h, x, y, k);
  g.arcTo(x, y, x + w, y, k);
  g.closePath();
}

const rgba = (c: THREE.Color, a: number) =>
  `rgba(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)},${a})`;

/** White-to-black gradient along v (bright at the start) — for additive beams. */
function fadeTexture(power = 1.6): THREE.CanvasTexture {
  return canvasTexture(8, 256, (g, w, h) => {
    const img = g.createImageData(w, h);
    for (let y = 0; y < h; y++) {
      const k = Math.pow(1 - y / (h - 1), power);
      const v = Math.round(255 * k);
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        img.data[i] = v;
        img.data[i + 1] = v;
        img.data[i + 2] = v;
        img.data[i + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
  });
}

/** A soft round spot, white in the middle — for additive halos and pools. */
function spotTexture(): THREE.CanvasTexture {
  return canvasTexture(128, 128, (g, w, h) => {
    const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    gr.addColorStop(0, "rgba(255,255,255,1)");
    gr.addColorStop(0.35, "rgba(255,255,255,0.45)");
    gr.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = "#000";
    g.fillRect(0, 0, w, h);
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
  });
}

/** A self-lit display: dark glossy glass whose picture is the emissive map. */
function screenMat(tex: THREE.Texture, intensity = 1): THREE.MeshStandardMaterial {
  const m = std(0x040507, { rough: 0.18, metal: 0, emissive: 0xffffff, emissiveIntensity: intensity });
  m.emissiveMap = tex;
  return m;
}

/** A text decal on a plane. */
function labelPlane(text: string, w: number, h: number, fg: string, o: { bg?: string | null; glowI?: number } = {}): THREE.Mesh {
  const px = 512;
  const tex = labelTexture(text, { fg, bg: o.bg ?? null, w: px, h: Math.max(32, Math.round((px * h) / w)) });
  const mat = std(0xffffff, { map: tex, rough: 0.5 });
  mat.transparent = true;
  mat.alphaTest = 0.04;
  if (o.glowI) {
    mat.emissive.set(0xffffff);
    mat.emissiveMap = tex;
    mat.emissiveIntensity = o.glowI;
  }
  return mesh(new THREE.PlaneGeometry(w, h), mat, { cast: false });
}

/** A gear ring (focus / iris gear on a lens): an open cylinder with alternating teeth. Axis y. */
function gearRing(radius: number, h: number, teeth: number): THREE.BufferGeometry {
  const radial = teeth * 2;
  const geo = new THREE.CylinderGeometry(radius, radius, h, radial, 1, true);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    if ((i % (radial + 1)) % 2 === 1) {
      pos.setX(i, pos.getX(i) * 1.07);
      pos.setZ(i, pos.getZ(i) * 1.07);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

/** A three-legged stand: apex at `h`, feet at `spread`, with spreader braces and rubber feet. One leg points back. */
function tripod(
  o: BuildOptions,
  h: number,
  spread: number,
  m: { leg: THREE.Material; lower: THREE.Material; foot: THREE.Material; hub: THREE.Material },
): THREE.Group {
  const g = new THREE.Group();
  const r = segs(o, 16);
  const hubY = h * 0.22;
  for (let k = 0; k < 3; k++) {
    const a = Math.PI + (k * TAU) / 3;
    const sx = Math.sin(a);
    const sz = Math.cos(a);
    const top = v3(sx * 0.035, h - 0.01, sz * 0.035);
    const foot = v3(sx * spread, 0.016, sz * spread);
    const mid = top.clone().lerp(foot, 0.52);
    g.add(strut(top, mid, 0.016, m.leg, r, 0.018));
    g.add(strut(mid, foot, 0.011, m.lower, r));
    const d = foot.clone().sub(top).normalize();
    g.add(strut(mid.clone().addScaledVector(d, -0.022), mid.clone().addScaledVector(d, 0.022), 0.022, m.hub, r));
    // a clamp lever on each leg lock
    g.add(strut(mid, mid.clone().add(v3(sx * 0.05, 0.01, sz * 0.05)), 0.005, m.hub, 8));
    const f = mesh(new THREE.SphereGeometry(0.021, r, Math.max(6, r / 2)), m.foot);
    f.scale.set(1, 0.62, 1);
    place(g, f, foot.x, 0.012, foot.z);
    const braceEnd = top.clone().lerp(foot, 0.78);
    g.add(strut(v3(sx * 0.03, hubY, sz * 0.03), braceEnd, 0.006, m.hub, 8));
  }
  place(g, mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.022, r), m.hub), 0, hubY, 0);
  place(g, mesh(lathe([[0, -0.02], [0.05, -0.02], [0.062, 0.0], [0.058, 0.02], [0, 0.02]], r), m.leg), 0, h - 0.005, 0);
  return g;
}

/** Film stock: a dark base with transparent sprocket holes and glowing frames. u across, v along. */
function filmTexture(p: KitPalette, rand: () => number, frames: number): { tex: THREE.CanvasTexture; aspect: number } {
  const W = 192;
  const FH = 150;
  const H = FH * frames;
  const tex = canvasTexture(W, H, (g) => {
    g.fillStyle = css(shade(p.dark, 0.9));
    g.fillRect(0, 0, W, H);
    for (let f = 0; f < frames; f++) {
      const y0 = f * FH;
      const fx = 34;
      const fw = W - 68;
      const fy = y0 + 10;
      const fh = FH - 20;
      // the picture: a little scene, different every frame
      const sky = g.createLinearGradient(0, fy, 0, fy + fh);
      sky.addColorStop(0, css(mixc(p.dark, p.base, 0.55)));
      sky.addColorStop(0.62, css(mixc(p.glow, WHITE, 0.25)));
      sky.addColorStop(1, css(mixc(p.base, p.dark, 0.4)));
      rr(g, fx, fy, fw, fh, 8);
      g.fillStyle = sky;
      g.fill();
      g.save();
      rr(g, fx, fy, fw, fh, 8);
      g.clip();
      const sunX = fx + fw * (0.25 + rand() * 0.5);
      const sunY = fy + fh * (0.3 + rand() * 0.25);
      g.fillStyle = rgba(mixc(p.glow, WHITE, 0.6), 0.95);
      g.beginPath();
      g.arc(sunX, sunY, 10 + rand() * 10, 0, TAU);
      g.fill();
      g.fillStyle = css(mixc(p.dark, p.base, 0.25));
      g.beginPath();
      g.moveTo(fx, fy + fh);
      let x = fx;
      while (x < fx + fw + 20) {
        g.lineTo(x, fy + fh * (0.55 + rand() * 0.25));
        x += 14 + rand() * 18;
      }
      g.lineTo(fx + fw, fy + fh);
      g.closePath();
      g.fill();
      // a figure walking through the frames
      const hx = fx + fw * (0.2 + (f / Math.max(1, frames - 1)) * 0.6);
      const hy = fy + fh * 0.78;
      g.strokeStyle = css(shade(p.dark, 0.6));
      g.lineWidth = 6;
      g.lineCap = "round";
      g.beginPath();
      g.moveTo(hx, hy - 26);
      g.lineTo(hx, hy - 6);
      g.moveTo(hx, hy - 6);
      g.lineTo(hx - 7 + f * 3, hy + 10);
      g.moveTo(hx, hy - 6);
      g.lineTo(hx + 7 - f * 3, hy + 10);
      g.moveTo(hx, hy - 20);
      g.lineTo(hx + 9, hy - 10 + f * 2);
      g.stroke();
      g.fillStyle = css(shade(p.dark, 0.6));
      g.beginPath();
      g.arc(hx, hy - 33, 6, 0, TAU);
      g.fill();
      g.restore();
      // edge print: frame numbers
      g.fillStyle = rgba(mixc(p.accent, WHITE, 0.3), 0.85);
      g.font = "600 13px ui-monospace, monospace";
      g.save();
      g.translate(W - 8, y0 + FH / 2);
      g.rotate(Math.PI / 2);
      g.textAlign = "center";
      g.fillText(`${String(f + 1).padStart(2, "0")}  ▸  ${Math.floor(rand() * 90 + 10)}`, 0, 0);
      g.restore();
    }
    // sprocket holes: punched through (transparent)
    g.globalCompositeOperation = "destination-out";
    const holes = frames * 4;
    for (let i = 0; i < holes; i++) {
      const y = (i + 0.5) * (H / holes) - 9;
      rr(g, 9, y, 16, 18, 4);
      g.fill();
      rr(g, W - 25 - 6, y, 16, 18, 4);
      g.fill();
    }
    g.globalCompositeOperation = "source-over";
  });
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return { tex, aspect: H / W };
}

function filmMaterial(p: KitPalette, tex: THREE.Texture): THREE.MeshStandardMaterial {
  const m = std(0xffffff, { map: tex, rough: 0.32, metal: 0.15, side: THREE.DoubleSide });
  m.emissive.copy(p.glow);
  m.emissiveMap = tex;
  m.emissiveIntensity = 0.55;
  m.alphaTest = 0.5;
  return m;
}

// ---------------------------------------------------------------------------
// camera — a cinema camera on a fluid head and tripod
// ---------------------------------------------------------------------------

const camera: Builder = (o) => {
  const p = o.palette;
  const R = segs(o, 40);
  const r = segs(o, 20);
  const root = new THREE.Group();
  const housing = std(p.dark, { rough: 0.62, metal: 0.25 });
  const housingDS = std(p.dark, { rough: 0.7, metal: 0.2, side: THREE.DoubleSide });
  const body = lacquer(mixc(p.base, p.dark, 0.2), 0.38);
  const trim = metal(p.accent, 0.3);
  const steel = metal(STEEL, 0.32);
  const lensBody = std(shade(p.dark, 1.2), { rough: 0.38, metal: 0.65 });
  const rubber = std(p.dark, { rough: 0.95 });
  const lensGlass = glass(mixc(p.glow, WHITE, 0.45), 0.4);
  const ring = glow(p.glow, 1.4);
  const tally = glow(TALLY, 0.05);
  const flare = beam(p.glow, 0.14);
  flare.map = spotTexture();
  const bolts = new Bolts();

  root.add(tripod(o, 0.5, 0.42, { leg: housing, lower: steel, foot: rubber, hub: trim }));

  // fluid head — pans
  const head = place(root, new THREE.Group(), 0, 0.5, 0);
  place(head, mesh(lathe([[0, 0], [0.07, 0], [0.076, 0.012], [0.06, 0.035], [0.066, 0.05], [0, 0.05]], R), steel));
  place(head, mesh(rounded(0.17, 0.05, 0.15, 0.016), housing), 0, 0.074, 0);
  head.add(strut(v3(0.06, 0.08, -0.05), v3(0.2, 0.03, -0.46), 0.011, steel, r));
  head.add(strut(v3(0.19, 0.033, -0.43), v3(0.225, 0.02, -0.55), 0.019, rubber, r));
  const panKnob = mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.03, r), trim);
  panKnob.rotation.z = Math.PI / 2;
  place(head, panKnob, 0.1, 0.074, 0);

  // tilt plate and the camera itself
  const tilt = place(head, new THREE.Group(), 0, 0.1, 0);
  const cam = place(tilt, new THREE.Group(), 0, 0, -0.08);
  place(cam, mesh(rounded(0.2, 0.026, 0.42, 0.008), housing), 0, 0.013, 0.02);
  for (const x of [-0.05, 0.05]) cam.add(strut(v3(x, 0.012, -0.1), v3(x, 0.012, 0.55), 0.008, steel, r));
  place(cam, mesh(rounded(0.3, 0.24, 0.46, 0.035, 2), housing), 0, 0.145, -0.02);
  // side door in the body colour, with screws, buttons and a status readout
  place(cam, mesh(rounded(0.014, 0.17, 0.3, 0.006, 2), body), 0.155, 0.145, -0.03);
  for (const [y, z] of [[0.072, -0.17], [0.218, -0.17], [0.072, 0.11], [0.218, 0.11]] as const) bolts.add(0.163, y, z, 1, 0, 0);
  for (let k = 0; k < 3; k++) {
    const b = mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.012, r), k === 0 ? trim : rubber);
    b.rotation.z = Math.PI / 2;
    place(cam, b, 0.166, 0.09, -0.12 + k * 0.035);
  }
  const readout = canvasTexture(256, 128, (g, w, h) => {
    g.fillStyle = "#05070a";
    g.fillRect(0, 0, w, h);
    g.fillStyle = css(mixc(p.glow, WHITE, 0.35));
    g.font = "700 30px ui-monospace, monospace";
    g.fillText("24 FPS", 16, 44);
    g.font = "600 22px ui-monospace, monospace";
    g.fillStyle = rgba(p.glow, 0.8);
    g.fillText("180°  ISO 800", 16, 82);
    g.fillRect(16, 100, w * 0.55, 8);
    g.fillStyle = rgba(WHITE, 0.15);
    g.fillRect(16 + w * 0.55, 100, w * 0.3, 8);
  });
  const readoutMat = screenMat(readout, 0.9);
  const ro = mesh(new THREE.PlaneGeometry(0.11, 0.055), readoutMat, { cast: false });
  ro.rotation.y = Math.PI / 2;
  place(cam, ro, 0.1635, 0.185, 0.02);
  // lens mount plate
  place(cam, mesh(rounded(0.22, 0.2, 0.02, 0.01), trim), 0, 0.145, 0.214);
  for (const [x, y] of [[-0.095, 0.06], [0.095, 0.06], [-0.095, 0.23], [0.095, 0.23]] as const) bolts.add(x, y, 0.224);
  // lens barrel (lathe along +z)
  const lens = place(cam, new THREE.Group(), 0, 0.145, 0.224);
  const barrel = lathe(
    [
      [0.062, 0], [0.072, 0], [0.072, 0.028], [0.079, 0.03], [0.079, 0.05], [0.074, 0.056], [0.074, 0.11],
      [0.081, 0.114], [0.081, 0.17], [0.076, 0.176], [0.076, 0.2], [0.09, 0.212], [0.096, 0.236], [0.09, 0.244], [0.072, 0.244],
    ],
    R,
  );
  barrel.rotateX(Math.PI / 2);
  lens.add(mesh(barrel, lensBody));
  const focusGear = gearRing(0.083, 0.032, segs(o, 36));
  focusGear.rotateX(Math.PI / 2);
  place(lens, mesh(focusGear, trim), 0, 0, 0.142);
  const irisGear = gearRing(0.077, 0.018, segs(o, 30));
  irisGear.rotateX(Math.PI / 2);
  place(lens, mesh(irisGear, trim), 0, 0, 0.078);
  // witness marks
  for (let k = 0; k < 5; k++) {
    const mk = mesh(new THREE.BoxGeometry(0.003, 0.012, 0.003), ring, { cast: false });
    const a = -0.5 + k * 0.25;
    mk.position.set(Math.sin(a) * 0.081, Math.cos(a) * 0.081, 0.19);
    mk.rotation.z = -a;
    lens.add(mk);
  }
  const depth = mesh(new THREE.CircleGeometry(0.072, R), std(0x020203, { rough: 0.2 }), { cast: false });
  place(lens, depth, 0, 0, 0.226);
  const fl = mesh(new THREE.CircleGeometry(0.07, R), flare, { cast: false });
  place(lens, fl, 0, 0, 0.229);
  const capGeo = new THREE.SphereGeometry(0.15, R, 6, 0, TAU, 0, 0.49);
  capGeo.rotateX(Math.PI / 2);
  place(lens, mesh(capGeo, lensGlass, { cast: false }), 0, 0, 0.1);
  place(lens, mesh(new THREE.TorusGeometry(0.08, 0.0035, 8, R), ring, { cast: false }), 0, 0, 0.246);
  // matte box: a square frustum with a hinged top flag
  const mb = new THREE.CylinderGeometry(0.17, 0.12, 0.13, 4, 1, true);
  mb.rotateY(Math.PI / 4);
  mb.rotateX(Math.PI / 2);
  place(cam, mesh(mb, housingDS), 0, 0.145, 0.535);
  place(cam, mesh(new THREE.TorusGeometry(0.168, 0.005, 6, 4), trim), 0, 0.145, 0.6).rotation.z = Math.PI / 4;
  const flag = place(cam, new THREE.Group(), 0, 0.265, 0.598);
  flag.rotation.x = -0.28;
  place(flag, mesh(rounded(0.24, 0.006, 0.14, 0.003, 1), housing), 0, 0, 0.07);
  // the film magazine: two reels that spin
  const mag = place(cam, new THREE.Group(), 0, 0.265, -0.2);
  place(mag, mesh(rounded(0.09, 0.05, 0.24, 0.015), housing), 0, 0.025, -0.06);
  const spinners: THREE.Group[] = [];
  const flangeGeo = flangeGeometry(0.098, 5, o, 0.006);
  flangeGeo.rotateY(Math.PI / 2);
  for (const z of [0.06, -0.18]) {
    const reelHousing = new THREE.CylinderGeometry(0.105, 0.105, 0.064, segs(o, 32));
    reelHousing.rotateZ(Math.PI / 2);
    place(mag, mesh(reelHousing, body), 0, 0.155, z);
    for (const sx of [-1, 1]) {
      const rim = new THREE.TorusGeometry(0.105, 0.006, 6, segs(o, 32));
      rim.rotateY(Math.PI / 2);
      place(mag, mesh(rim, trim), sx * 0.032, 0.155, z);
    }
    const sp = place(mag, new THREE.Group(), 0, 0.155, z);
    for (const sx of [-1, 1]) {
      place(sp, mesh(flangeGeo, steel), sx * 0.036, 0, 0);
      const cap = new THREE.CylinderGeometry(0.018, 0.018, 0.012, r);
      cap.rotateZ(Math.PI / 2);
      place(sp, mesh(cap, trim), sx * 0.04, 0, 0);
    }
    spinners.push(sp);
  }
  // top handle
  const handleCurve = new THREE.CatmullRomCurve3([v3(0, 0.262, 0.0), v3(0, 0.33, 0.03), v3(0, 0.34, 0.15), v3(0, 0.262, 0.19)]);
  cam.add(mesh(new THREE.TubeGeometry(handleCurve, 24, 0.012, r, false), steel));
  // tally lamps: front and back
  for (const [x, z] of [[-0.1, 0.214], [0.1, -0.252]] as const) {
    place(cam, mesh(new THREE.SphereGeometry(0.011, r, r / 2), tally, { cast: false }), x, 0.24, z);
    const bez = new THREE.TorusGeometry(0.013, 0.003, 6, r);
    place(cam, mesh(bez, trim), x, 0.24, z);
  }
  // viewfinder on the operator side
  cam.add(strut(v3(-0.15, 0.22, 0.0), v3(-0.21, 0.25, -0.05), 0.008, steel, r));
  const vf = new THREE.CylinderGeometry(0.03, 0.03, 0.2, r);
  vf.rotateX(Math.PI / 2);
  place(cam, mesh(vf, housing), -0.21, 0.25, -0.15);
  const cup = new THREE.CylinderGeometry(0.04, 0.032, 0.04, r);
  cup.rotateX(Math.PI / 2);
  place(cam, mesh(cup, rubber), -0.21, 0.25, -0.27);
  // a small monitor up front
  place(cam, mesh(rounded(0.014, 0.09, 0.14, 0.006, 2), housing), -0.17, 0.155, 0.08);
  const mon = mesh(new THREE.PlaneGeometry(0.12, 0.07), readoutMat, { cast: false });
  mon.rotation.y = -Math.PI / 2;
  place(cam, mon, -0.1775, 0.155, 0.08);

  bolts.build(cam, 0.0065, steel, o);

  const kick = new Impulse();
  let tallyI = 0.05;
  return kitObject(root, {
    footprint: 0.45,
    height: 1.12,
    anchors: {
      front: v3(-0.58, 0, -0.35),
      top: v3(0, 1.12, -0.28),
      handle: v3(0, 0.94, 0.07),
      focus: v3(0, 0.745, 0.39),
    },
    update(ctx) {
      const k = kick.step(ctx.dt, 2.4);
      const c = calm(ctx);
      const fl1 = flicker(ctx.t, ctx.fault);
      const spin = ((o.behavior === "spin" ? 2.4 : 0.12) + ctx.focus * 5 + k * 9) * (ctx.reduced ? 0.4 : 1);
      spinners[0].rotation.x -= spin * ctx.dt;
      spinners[1].rotation.x -= spin * 1.18 * ctx.dt;
      head.rotation.y = Math.sin(ctx.t * 0.21) * 0.14 * c + Math.sin(ctx.t * 9) * k * 0.025 * c;
      tilt.rotation.x = Math.sin(ctx.t * 0.13 + 1) * 0.04 * c - ctx.focus * 0.035;
      tallyI = damp(tallyI, ctx.focus > 0.3 ? 3.4 : 0.04, 8, ctx.dt);
      tally.emissiveIntensity = tallyI * fl1;
      ring.emissiveIntensity = (1.1 + ctx.audio * 2 + ctx.focus * 1.2 + k * 3) * fl1;
      flare.opacity = (0.12 + ctx.focus * 0.22 + k * 0.3) * fl1;
      readoutMat.emissiveIntensity = (0.7 + ctx.focus * 0.6) * fl1;
    },
    poke(_action: ActionKind, strength: number) {
      kick.hit(strength);
    },
  });
};

// ---------------------------------------------------------------------------
// spotlight — a fresnel on a stand with barn doors and a visible light cone
// ---------------------------------------------------------------------------

const spotlight: Builder = (o) => {
  const p = o.palette;
  const R = segs(o, 48);
  const r = segs(o, 18);
  const root = new THREE.Group();
  const body = lacquer(p.base, 0.36);
  const dark = std(p.dark, { rough: 0.55, metal: 0.5 });
  const trim = metal(p.accent, 0.3);
  const steel = metal(STEEL, 0.3);
  const rubber = std(p.dark, { rough: 0.95 });
  const lensMat = std(mixc(p.glow, WHITE, 0.6), { emissive: p.glow, emissiveIntensity: 1.6, rough: 0.12 });
  const bolts = new Bolts();

  root.add(tripod(o, 0.3, 0.36, { leg: dark, lower: steel, foot: rubber, hub: trim }));
  root.add(strut(v3(0, 0.06, 0), v3(0, 0.47, 0), 0.02, dark, r));
  place(root, mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.04, r), trim), 0, 0.47, 0);
  root.add(strut(v3(0.028, 0.47, 0), v3(0.075, 0.47, 0), 0.006, steel, 8));
  place(root, mesh(new THREE.SphereGeometry(0.016, r, r / 2), rubber), 0.08, 0.47, 0);
  root.add(strut(v3(0, 0.47, 0), v3(0, 0.64, 0), 0.014, steel, r));
  place(root, mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.03, r), trim), 0, 0.64, 0);

  // yoke — pans
  const yoke = place(root, new THREE.Group(), 0, 0.655, 0);
  place(yoke, mesh(rounded(0.46, 0.026, 0.046, 0.01), dark), 0, 0.013, 0);
  for (const sx of [-1, 1]) {
    place(yoke, mesh(rounded(0.026, 0.22, 0.046, 0.01), dark), sx * 0.22, 0.12, 0);
    const knob = new THREE.CylinderGeometry(0.034, 0.034, 0.03, r);
    knob.rotateZ(Math.PI / 2);
    place(yoke, mesh(knob, trim), sx * 0.248, 0.2, 0);
    yoke.add(strut(v3(sx * 0.262, 0.2, 0), v3(sx * 0.27, 0.27, 0.02), 0.006, steel, 8));
    const boss = new THREE.CylinderGeometry(0.03, 0.03, 0.05, r);
    boss.rotateZ(Math.PI / 2);
    place(yoke, mesh(boss, steel), sx * 0.185, 0.2, 0);
  }

  // the lamp — tilts down
  const lamp = place(yoke, new THREE.Group(), 0, 0.2, 0);
  lamp.rotation.x = 0.38;
  const shell = lathe(
    [[0, -0.2], [0.08, -0.2], [0.13, -0.186], [0.157, -0.152], [0.165, -0.1], [0.165, 0.12], [0.178, 0.13], [0.178, 0.165], [0.16, 0.165]],
    R,
  );
  shell.rotateX(Math.PI / 2);
  lamp.add(mesh(shell, body));
  for (let k = 0; k < 6; k++) place(lamp, mesh(new THREE.TorusGeometry(0.167, 0.006, 6, R), dark), 0, 0, -0.09 + k * 0.032);
  const rearKnob = new THREE.CylinderGeometry(0.026, 0.026, 0.04, r);
  rearKnob.rotateX(Math.PI / 2);
  place(lamp, mesh(rearKnob, rubber), 0, 0.03, -0.215);
  const gland = new THREE.CylinderGeometry(0.014, 0.014, 0.04, r);
  gland.rotateX(Math.PI / 2);
  place(lamp, mesh(gland, trim), 0, -0.06, -0.21);
  const hc = new THREE.CatmullRomCurve3([v3(0, 0.163, -0.11), v3(0, 0.225, -0.07), v3(0, 0.225, 0.04), v3(0, 0.163, 0.08)]);
  lamp.add(mesh(new THREE.TubeGeometry(hc, 20, 0.011, r, false), rubber));
  // fresnel lens: a stepped (sawtooth) lathe that glows
  const steps: [number, number][] = [[0, 0.013]];
  for (let k = 1; k <= 6; k++) {
    steps.push([k * 0.025, 0]);
    if (k < 6) steps.push([k * 0.025, 0.013]);
  }
  const fres = lathe(steps, R);
  fres.rotateX(Math.PI / 2);
  place(lamp, mesh(fres, lensMat, { cast: false }), 0, 0, 0.152);
  place(lamp, mesh(new THREE.TorusGeometry(0.165, 0.012, 8, R), trim), 0, 0, 0.168);
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * TAU + 0.2;
    bolts.add(Math.cos(a) * 0.165, Math.sin(a) * 0.165, 0.181);
  }
  // barn doors
  for (const [w, h, x, y] of [[0.36, 0.015, 0, 0.172], [0.36, 0.015, 0, -0.172], [0.015, 0.36, 0.172, 0], [0.015, 0.36, -0.172, 0]] as const) {
    place(lamp, mesh(rounded(w, h, 0.015, 0.005, 1), dark), x, y, 0.18);
  }
  const flaps: THREE.Group[] = [];
  const flapRest: number[] = [];
  const hGeo = rounded(0.34, 0.006, 0.16, 0.003, 1);
  hGeo.translate(0, 0, 0.08);
  const vGeo = rounded(0.006, 0.3, 0.13, 0.003, 1);
  vGeo.translate(0, 0, 0.065);
  for (const [geo, x, y, axis, a] of [
    [hGeo, 0, 0.18, "x", -0.55],
    [hGeo, 0, -0.18, "x", 0.55],
    [vGeo, -0.18, 0, "y", -0.5],
    [vGeo, 0.18, 0, "y", 0.5],
  ] as const) {
    const pv = place(lamp, new THREE.Group(), x, y, 0.185);
    if (axis === "x") pv.rotation.x = a;
    else pv.rotation.y = a;
    pv.add(mesh(geo, dark));
    flaps.push(pv);
    flapRest.push(a);
  }
  // the light cone: two nested open cones, fading with distance
  const fade = fadeTexture(1.4);
  const outerMat = beam(p.glow, 0.09);
  outerMat.map = fade;
  const innerMat = beam(mixc(p.glow, WHITE, 0.5), 0.13);
  innerMat.map = fade;
  const outer = new THREE.CylinderGeometry(0.15, 0.78, 1.7, R, 1, true);
  outer.translate(0, -0.85, 0);
  outer.rotateX(-Math.PI / 2);
  const inner = new THREE.CylinderGeometry(0.1, 0.42, 1.5, R, 1, true);
  inner.translate(0, -0.75, 0);
  inner.rotateX(-Math.PI / 2);
  place(lamp, mesh(outer, outerMat, { cast: false, receive: false }), 0, 0, 0.17);
  place(lamp, mesh(inner, innerMat, { cast: false, receive: false }), 0, 0, 0.17);
  const discMat = beam(p.glow, 0.45);
  discMat.map = spotTexture();
  place(lamp, mesh(new THREE.CircleGeometry(0.2, R), discMat, { cast: false, receive: false }), 0, 0, 0.172);
  bolts.build(lamp, 0.006, steel, o);

  const kick = new Impulse();
  return kitObject(root, {
    footprint: 0.38,
    height: 1.13,
    anchors: { front: v3(0.32, 0, 0.42), top: v3(0, 1.12, 0), handle: v3(0.08, 0.47, 0), focus: v3(0, 0.84, 0.17) },
    update(ctx) {
      const k = kick.step(ctx.dt, 2.6);
      const c = calm(ctx);
      const sway = o.behavior === "sway" ? Math.sin(ctx.t * 0.45) * 0.5 : Math.sin(ctx.t * 0.12) * 0.08;
      yoke.rotation.y = sway * c;
      lamp.rotation.x = 0.38 + Math.sin(ctx.t * 0.3) * 0.03 * c;
      const pulse = (0.82 + 0.18 * Math.sin(ctx.t * 1.7) * c + ctx.focus * 0.5 + k * 1.8) * flicker(ctx.t, ctx.fault);
      outerMat.opacity = 0.09 * pulse;
      innerMat.opacity = 0.13 * pulse;
      discMat.opacity = 0.45 * pulse;
      lensMat.emissiveIntensity = 1.3 * pulse;
      const flut = Math.sin(ctx.t * 19) * k * 0.07 * c;
      for (let i = 0; i < flaps.length; i++) {
        const f = flaps[i];
        if (i < 2) f.rotation.x = flapRest[i] + (i === 0 ? -flut : flut);
        else f.rotation.y = flapRest[i] + (i === 2 ? -flut : flut);
      }
    },
    poke(_a, s) {
      kick.hit(s);
    },
  });
};

// ---------------------------------------------------------------------------
// film-reel — a reel standing on rollers, film wound on it, a strip trailing off
// ---------------------------------------------------------------------------

const filmReel: Builder = (o) => {
  const p = o.palette;
  const R = segs(o, 56);
  const r = segs(o, 20);
  const rand = rng(o.seed);
  const root = new THREE.Group();
  const alu = metal(mixc(STEEL, p.base, 0.35), 0.24);
  const trim = metal(p.accent, 0.3);
  const steel = metal(STEEL, 0.3);
  const rubber = std(p.dark, { rough: 0.9 });
  const plinthMat = lacquer(mixc(p.dark, p.base, 0.3), 0.3);
  const blockMat = lacquer(p.base, 0.34);
  const filmEdge = std(shade(p.dark, 1.1), { rough: 0.2, metal: 0.45 });
  const rings = canvasTexture(512, 512, (g, w, h) => {
    g.fillStyle = css(p.dark);
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 160; i++) {
      const rad = (w / 2) * (0.2 + (i / 160) * 0.8);
      g.strokeStyle = rgba(mixc(p.dark, WHITE, 0.12 + rand() * 0.12), 0.55);
      g.lineWidth = 1 + rand();
      g.beginPath();
      g.arc(w / 2, h / 2, rad, 0, TAU);
      g.stroke();
    }
    g.fillStyle = css(shade(p.dark, 0.6));
    g.beginPath();
    g.arc(w / 2, h / 2, w * 0.1, 0, TAU);
    g.fill();
  });
  const filmCap = std(0xffffff, { map: rings, rough: 0.28, metal: 0.3 });

  place(root, mesh(rounded(0.6, 0.04, 0.42, 0.015), plinthMat), 0, 0.02, 0);
  const rollers: THREE.Mesh[] = [];
  for (const sx of [-1, 1]) {
    const rg = new THREE.CylinderGeometry(0.04, 0.04, 0.3, r);
    rg.rotateX(Math.PI / 2);
    rollers.push(place(root, mesh(rg, rubber), sx * 0.2, 0.1, 0));
    for (const sz of [-1, 1]) {
      place(root, mesh(rounded(0.1, 0.13, 0.03, 0.01), blockMat), sx * 0.2, 0.085, sz * 0.165);
      const capG = new THREE.CylinderGeometry(0.018, 0.018, 0.012, r);
      capG.rotateX(Math.PI / 2);
      place(root, mesh(capG, trim), sx * 0.2, 0.1, sz * 0.184);
    }
  }
  const cy = 0.547;
  const ax = new THREE.CylinderGeometry(0.02, 0.02, 0.24, r);
  ax.rotateX(Math.PI / 2);
  place(root, mesh(ax, steel), 0, cy, 0);
  const spinner = place(root, new THREE.Group(), 0, cy, 0);
  const fg = flangeGeometry(0.45, 6, o, 0.012);
  for (const z of [0.074, -0.074]) place(spinner, mesh(fg, alu), 0, 0, z);
  const wound = new THREE.CylinderGeometry(0.34, 0.34, 0.135, R, 1, false);
  wound.rotateX(Math.PI / 2);
  spinner.add(mesh(wound, [filmEdge, filmCap, filmCap]));
  const hub = new THREE.CylinderGeometry(0.07, 0.07, 0.17, R);
  hub.rotateX(Math.PI / 2);
  spinner.add(mesh(hub, trim));
  for (let k = 0; k < 3; k++) {
    const key = mesh(rounded(0.014, 0.05, 0.176, 0.004, 1), steel);
    const a = (k / 3) * TAU;
    key.position.set(Math.sin(a) * 0.045, Math.cos(a) * 0.045, 0);
    key.rotation.z = -a;
    spinner.add(key);
  }
  const bolts = new Bolts();
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * TAU + 0.25;
    bolts.add(Math.cos(a) * 0.4, Math.sin(a) * 0.4, 0.083);
    bolts.add(Math.cos(a) * 0.4, Math.sin(a) * 0.4, -0.083, 0, 0, -1);
  }
  bolts.build(spinner, 0.008, steel, o);

  // the strip unspooling down the right and curling across the floor
  const { tex, aspect } = filmTexture(p, rand, 4);
  const filmMat = filmMaterial(p, tex);
  const curve = new THREE.CatmullRomCurve3([
    v3(0.34, 0.56, 0), v3(0.345, 0.38, 0), v3(0.37, 0.18, 0.02), v3(0.45, 0.06, 0.1),
    v3(0.52, 0.025, 0.25), v3(0.44, 0.022, 0.42), v3(0.25, 0.025, 0.48), v3(0.12, 0.055, 0.42),
  ], false, "centripetal");
  const width = 0.11;
  const texLen = width * aspect;
  const len = curve.getLength();
  place(root, mesh(ribbonGeometry(curve, width, segs(o, 140), v3(0, 0, 1), () => 0, len / texLen), filmMat));

  const kick = new Impulse();
  return kitObject(root, {
    footprint: 0.5,
    height: 1.0,
    anchors: { front: v3(-0.2, 0, 0.5), top: v3(0, 1.0, 0), focus: v3(0, cy, 0.09), handle: v3(0, cy, 0.1) },
    update(ctx) {
      const k = kick.step(ctx.dt, 2);
      const spin = ((o.behavior === "spin" ? 1.6 : 0.35) + ctx.focus * 3 + k * 8) * (ctx.reduced ? 0.35 : 1);
      spinner.rotation.z -= spin * ctx.dt;
      rollers[0].rotation.z += spin * 11 * ctx.dt;
      rollers[1].rotation.z += spin * 11 * ctx.dt;
      tex.offset.y = (tex.offset.y - (spin * 0.34 * ctx.dt) / texLen) % 1;
      filmMat.emissiveIntensity = (0.5 + ctx.focus * 0.6 + k * 0.8) * flicker(ctx.t, ctx.fault);
    },
    poke(_a, s) {
      kick.hit(s);
    },
  });
};

// ---------------------------------------------------------------------------
// film-strip — a ribbon of frames arching through the air, streaming
// ---------------------------------------------------------------------------

const filmStrip: Builder = (o) => {
  const p = o.palette;
  const r = segs(o, 20);
  const rand = rng(o.seed);
  const root = new THREE.Group();
  const blockMat = lacquer(p.base, 0.32);
  const trim = metal(p.accent, 0.28);
  const slitMat = glow(p.glow, 1.8);
  const { tex, aspect } = filmTexture(p, rand, 5);
  const filmMat = filmMaterial(p, tex);
  const jx = (rand() - 0.5) * 0.06;
  const curve = new THREE.CatmullRomCurve3([
    v3(-0.5, 0.0, 0.08), v3(-0.46, 0.3, 0.0), v3(-0.3 + jx, 0.72, -0.08), v3(0.0, 0.96, -0.02),
    v3(0.28 + jx, 0.82, 0.1), v3(0.44, 0.5, 0.12), v3(0.4, 0.22, 0.02), v3(0.5, 0.0, -0.08),
  ], false, "centripetal");
  const width = 0.14;
  const texLen = width * aspect;
  const t0 = curve.getTangentAt(0);
  const w0 = new THREE.Vector3(0, 0, 1).cross(t0).normalize();
  const geo = ribbonGeometry(curve, width, segs(o, 220), w0, (s) => Math.sin(s * Math.PI * 2) * 0.55, curve.getLength() / texLen);
  root.add(mesh(geo, filmMat));
  // gates where the ends meet the floor
  for (const end of [0, 1]) {
    const pt = curve.getPointAt(end);
    const g = place(root, new THREE.Group(), pt.x, 0, pt.z);
    g.rotation.y = end === 0 ? 0.3 : -0.3;
    place(g, mesh(rounded(0.2, 0.06, 0.13, 0.018), blockMat), 0, 0.03, 0);
    const roller = new THREE.CylinderGeometry(0.022, 0.022, 0.16, r);
    roller.rotateX(Math.PI / 2);
    for (const sx of [-1, 1]) place(g, mesh(roller, trim), sx * 0.04, 0.07, 0);
    place(g, mesh(rounded(0.16, 0.006, 0.02, 0.003, 1), slitMat, { cast: false }), 0, 0.061, 0.05);
  }
  const poolMat = beam(p.glow, 0.08);
  poolMat.map = spotTexture();
  const pool = mesh(new THREE.PlaneGeometry(1.4, 0.7), poolMat, { cast: false, receive: false });
  pool.rotation.x = -Math.PI / 2;
  place(root, pool, 0, 0.003, 0.02);

  const kick = new Impulse();
  return kitObject(root, {
    footprint: 0.55,
    height: 1.0,
    anchors: { front: v3(0, 0, 0.42), top: v3(0, 0.98, -0.02), focus: v3(0, 0.62, 0) },
    update(ctx) {
      const k = kick.step(ctx.dt, 1.8);
      const speed = ((o.behavior === "stream" ? 0.3 : 0.06) + ctx.focus * 0.3 + k * 1.2) * (ctx.reduced ? 0.3 : 1);
      tex.offset.y = (tex.offset.y + speed * ctx.dt) % 1;
      if (ctx.fault > 0.2 && hash(Math.floor(ctx.t * 9)) > 0.9) tex.offset.y = (tex.offset.y + 0.13) % 1;
      const fl1 = flicker(ctx.t, ctx.fault);
      filmMat.emissiveIntensity = (0.55 + ctx.focus * 0.7 + k * 0.9 + ctx.audio * 0.3) * fl1;
      poolMat.opacity = (0.07 + ctx.focus * 0.08 + k * 0.08) * fl1;
      slitMat.emissiveIntensity = (1.4 + ctx.focus + k * 2) * fl1;
    },
    poke(_a, s) {
      kick.hit(s);
    },
  });
};

// ---------------------------------------------------------------------------
// clapperboard — slate with a hinged striped clapper that snaps shut
// ---------------------------------------------------------------------------

function stripeTexture(dir: 1 | -1, p: KitPalette): THREE.CanvasTexture {
  return canvasTexture(512, 64, (g, w, h) => {
    g.fillStyle = "#f1f1ee";
    g.fillRect(0, 0, w, h);
    g.fillStyle = css(shade(p.dark, 0.7));
    const step = 64;
    for (let x = -h; x < w + h; x += step) {
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x + step / 2, 0);
      g.lineTo(x + step / 2 + dir * h * 0.8, h);
      g.lineTo(x + dir * h * 0.8, h);
      g.closePath();
      g.fill();
    }
  });
}

const clapperboard: Builder = (o) => {
  const p = o.palette;
  const r = segs(o, 20);
  const root = new THREE.Group();
  const label = (o.label ?? "SCENE 1").toUpperCase();
  const baseMat = lacquer(p.base, 0.34);
  const slateMat = lacquer(shade(p.dark, 1.3), 0.4);
  const steel = metal(STEEL, 0.28);
  const trim = metal(p.accent, 0.3);
  const flashMat = glow(p.glow, 0.3);
  const chalk = "rgba(244,244,240,0.92)";
  const face = canvasTexture(768, 528, (g, w, h) => {
    g.fillStyle = css(shade(p.dark, 1.35));
    g.fillRect(0, 0, w, h);
    g.strokeStyle = chalk;
    g.lineWidth = 5;
    const rows = [0.4, 0.66, 0.84];
    for (const ry of rows) {
      g.beginPath();
      g.moveTo(18, h * ry);
      g.lineTo(w - 18, h * ry);
      g.stroke();
    }
    g.beginPath();
    g.moveTo(w / 3, h * 0.4);
    g.lineTo(w / 3, h * 0.66);
    g.moveTo((2 * w) / 3, h * 0.4);
    g.lineTo((2 * w) / 3, h * 0.66);
    g.moveTo(w / 2, h * 0.66);
    g.lineTo(w / 2, h * 0.84);
    g.stroke();
    rr(g, 10, 10, w - 20, h - 20, 18);
    g.stroke();
    g.fillStyle = css(mixc(p.accent, WHITE, 0.25));
    g.font = "700 26px Inter, system-ui, sans-serif";
    g.fillText("PROD.", 30, 52);
    g.fillText("ROLL", 30, h * 0.4 + 34);
    g.fillText("SCENE", w / 3 + 14, h * 0.4 + 34);
    g.fillText("TAKE", (2 * w) / 3 + 14, h * 0.4 + 34);
    g.fillText("DIRECTOR", 30, h * 0.66 + 32);
    g.fillText("CAMERA", w / 2 + 14, h * 0.66 + 32);
    g.fillText("DATE", 30, h * 0.84 + 32);
    g.fillStyle = chalk;
    let size = 120;
    g.font = `800 ${size}px Inter, system-ui, sans-serif`;
    while (g.measureText(label).width > w * 0.86 && size > 30) {
      size -= 4;
      g.font = `800 ${size}px Inter, system-ui, sans-serif`;
    }
    g.textAlign = "center";
    g.fillText(label, w / 2, h * 0.27 + size * 0.35);
    g.font = "700 64px Inter, system-ui, sans-serif";
    g.fillText("A07", w / 6, h * 0.6);
    g.fillText("1", w / 2, h * 0.6);
    g.fillText("3", (5 * w) / 6, h * 0.6);
    g.font = "600 36px Inter, system-ui, sans-serif";
    g.fillText("JARVIS", w / 4, h * 0.8);
    g.fillText("A CAM", (3 * w) / 4, h * 0.8);
    g.textAlign = "left";
    g.fillText("NIGHT · EXT", 140, h * 0.84 + 34);
  });
  const faceMat = std(0xffffff, { map: face, rough: 0.85 });
  faceMat.emissive.set(0xffffff);
  faceMat.emissiveMap = face;
  faceMat.emissiveIntensity = 0.05;

  place(root, mesh(rounded(0.86, 0.05, 0.24, 0.015), baseMat), 0, 0.025, 0);
  const slate = place(root, new THREE.Group(), 0, 0.05, 0.02);
  slate.rotation.x = -0.1;
  place(slate, mesh(rounded(0.8, 0.56, 0.035, 0.02), slateMat), 0, 0.28, 0);
  place(slate, mesh(new THREE.PlaneGeometry(0.76, 0.52), faceMat, { cast: false }), 0, 0.28, 0.0182);
  const lowerStick = mesh(rounded(0.8, 0.075, 0.04, 0.01, 2), std(0xffffff, { map: stripeTexture(1, p), rough: 0.4 }));
  place(slate, lowerStick, 0, 0.5975, 0);
  place(slate, mesh(rounded(0.78, 0.004, 0.042, 0.002, 1), flashMat, { cast: false }), 0.01, 0.636, 0);
  const pivot = place(slate, new THREE.Group(), -0.4, 0.637, 0);
  const upperGeo = rounded(0.8, 0.075, 0.04, 0.01, 2);
  upperGeo.translate(0.4, 0.0375, 0);
  pivot.add(mesh(upperGeo, std(0xffffff, { map: stripeTexture(-1, p), rough: 0.4 })));
  const pin = new THREE.CylinderGeometry(0.018, 0.018, 0.052, r);
  pin.rotateX(Math.PI / 2);
  place(slate, mesh(pin, steel), -0.4, 0.637, 0);
  const bolts = new Bolts();
  for (const [x, y] of [[-0.37, 0.03], [0.37, 0.03], [-0.37, 0.53], [0.37, 0.53]] as const) bolts.add(x, y, 0.019);
  bolts.add(-0.36, 0.6, 0.021).add(-0.36, 0.672, 0.021);
  bolts.build(slate, 0.008, steel, o);
  root.add(slat(v3(0, 0.42, -0.04), v3(0, 0.05, -0.12), 0.06, 0.016, baseMat));
  // a marker resting on the base
  const marker = new THREE.CylinderGeometry(0.012, 0.012, 0.14, r);
  marker.rotateZ(Math.PI / 2);
  place(root, mesh(marker, trim), 0.2, 0.062, 0.09);
  const capG = new THREE.CylinderGeometry(0.013, 0.013, 0.04, r);
  capG.rotateZ(Math.PI / 2);
  place(root, mesh(capG, std(p.dark, { rough: 0.5 })), 0.29, 0.062, 0.09);

  const OPEN = 0.45;
  let since = 10;
  let auto = 0;
  const kick = new Impulse();
  return kitObject(root, {
    footprint: 0.44,
    height: 1.04,
    anchors: { front: v3(0, 0, 0.44), top: v3(0, 1.02, -0.06), handle: v3(0.38, 0.98, 0.0), focus: v3(0, 0.36, 0.04) },
    update(ctx) {
      const k = kick.step(ctx.dt, 3);
      const c = calm(ctx);
      since += ctx.dt;
      if (ctx.focus > 0.6 && !ctx.reduced) {
        auto += ctx.dt;
        if (auto > 3.8) {
          auto = 0;
          since = 0;
        }
      } else auto = 0;
      let ang: number;
      if (since < 0.1) {
        const u = since / 0.1;
        ang = OPEN * (1 - u * u);
      } else if (since < 0.32) {
        ang = 0.035 * Math.sin(((since - 0.1) / 0.22) * Math.PI) * c;
      } else if (since < 1.2) {
        const u = smooth(0, 1, (since - 0.32) / 0.88);
        ang = OPEN * u;
      } else {
        ang = OPEN + Math.sin(ctx.t * 0.8) * 0.03 * c + ctx.focus * 0.12;
      }
      pivot.rotation.z = ang + Math.sin(ctx.t * 22) * k * 0.08 * c;
      const flash = since < 0.1 ? 0 : Math.exp(-(since - 0.1) * 6);
      flashMat.emissiveIntensity = (0.3 + flash * 6 + ctx.focus * 0.6) * flicker(ctx.t, ctx.fault);
      faceMat.emissiveIntensity = 0.05 + ctx.focus * 0.12 + flash * 0.2;
    },
    poke(action, s) {
      if (action === "operate" || action === "direct") since = 0;
      else kick.hit(s);
    },
  });
};

// ---------------------------------------------------------------------------
// timeline — a tilted edit timeline: tracks, clips that slide in, a playhead
// ---------------------------------------------------------------------------

const timeline: Builder = (o) => {
  const p = o.palette;
  const rand = rng(o.seed);
  const root = new THREE.Group();
  const frame = lacquer(mixc(p.dark, p.base, 0.12), 0.32);
  const rim = metal(p.accent, 0.3);
  const legMat = std(p.dark, { rough: 0.5, metal: 0.5 });
  const trackMat = std(shade(p.dark, 1.5), { rough: 0.85, metal: 0 });
  const headerMat = std(mixc(p.dark, p.accent, 0.25), { rough: 0.5 });
  const dotMat = glow(p.glow, 1.2);
  const phMat = glow(p.glow, 2.4);
  const clipMats = [
    lacquer(p.base, 0.3),
    lacquer(p.accent, 0.3),
    lacquer(mixc(p.base, p.glow, 0.45), 0.3),
    lacquer(mixc(p.accent, p.glow, 0.35), 0.3),
  ];
  const audioMat = lacquer(mixc(p.glow, p.dark, 0.45), 0.3);
  const stripMat = std(p.dark, { opacity: 0.4, rough: 0.6 });

  // stand
  for (const sx of [-1, 1]) {
    root.add(slat(v3(sx * 0.42, 0.5, -0.06), v3(sx * 0.45, 0.025, -0.12), 0.05, 0.04, legMat, 0.012));
    place(root, mesh(rounded(0.08, 0.025, 0.44, 0.01), legMat), sx * 0.45, 0.0125, -0.02);
  }
  const panel = place(root, new THREE.Group(), 0, 0.6, 0);
  panel.rotation.x = -0.3;
  place(panel, mesh(rounded(1.18, 0.66, 0.03, 0.014), rim), 0, 0, -0.012);
  place(panel, mesh(rounded(1.16, 0.64, 0.05, 0.022), frame), 0, 0, 0);
  const z0 = 0.026;
  const hdr = labelPlane((o.label ?? "TIMELINE").toUpperCase(), 0.34, 0.06, css(mixc(p.glow, WHITE, 0.5)), { glowI: 0.6 });
  place(panel, hdr, -0.37, 0.272, z0);
  const tcTex = canvasTexture(384, 80, (g, w, h) => {
    g.fillStyle = "#04060a";
    g.fillRect(0, 0, w, h);
    g.fillStyle = css(mixc(p.glow, WHITE, 0.3));
    g.font = "700 46px ui-monospace, monospace";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("00:01:24:12", w / 2, h / 2 + 2);
  });
  const tcMat = screenMat(tcTex, 1.0);
  place(panel, mesh(new THREE.PlaneGeometry(0.22, 0.046), tcMat, { cast: false }), 0.43, 0.272, z0);
  const ruler = canvasTexture(1024, 40, (g, w, h) => {
    g.fillStyle = "#06080c";
    g.fillRect(0, 0, w, h);
    g.strokeStyle = rgba(mixc(p.glow, WHITE, 0.4), 0.7);
    g.fillStyle = rgba(mixc(p.glow, WHITE, 0.4), 0.7);
    g.font = "600 14px ui-monospace, monospace";
    for (let i = 0; i <= 80; i++) {
      const x = 8 + (i / 80) * (w - 16);
      const big = i % 10 === 0;
      g.lineWidth = big ? 2 : 1;
      g.beginPath();
      g.moveTo(x, h);
      g.lineTo(x, big ? 8 : h - 12);
      g.stroke();
      if (big && i < 80) g.fillText(`${i / 10}:00`, x + 4, 18);
    }
  });
  place(panel, mesh(new THREE.PlaneGeometry(1.06, 0.035), screenMat(ruler, 0.8), { cast: false }), 0.01, 0.218, z0);

  const trackY = [0.13, 0.03, -0.07, -0.17];
  const xMin = -0.425;
  const xMax = 0.53;
  for (let ti = 0; ti < trackY.length; ti++) {
    const y = trackY[ti];
    place(panel, mesh(rounded(1.08, 0.085, 0.012, 0.006, 2), trackMat), 0.015, y, 0.03);
    place(panel, mesh(rounded(0.085, 0.075, 0.016, 0.006, 2), headerMat), -0.49, y, 0.034);
    for (let d = 0; d < 2; d++) {
      place(panel, mesh(new THREE.SphereGeometry(0.008, 10, 6), dotMat, { cast: false }), -0.51 + d * 0.025, y, 0.044);
    }
  }
  // clips
  const waveTex = canvasTexture(512, 64, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = rgba(mixc(p.glow, WHITE, 0.55), 0.9);
    for (let x = 0; x < w; x += 3) {
      const a = (0.15 + 0.85 * Math.abs(Math.sin(x * 0.05) * Math.sin(x * 0.013 + 1))) * (h * 0.42);
      g.fillRect(x, h / 2 - a, 2, a * 2);
    }
  });
  const waveMat = std(0xffffff, { map: waveTex, rough: 0.5 });
  waveMat.transparent = true;
  waveMat.alphaTest = 0.05;
  waveMat.emissive.set(0xffffff);
  waveMat.emissiveMap = waveTex;
  waveMat.emissiveIntensity = 0.5;
  interface Clip {
    m: THREE.Mesh;
    tx: number;
    ty: number;
    sx: number;
    sy: number;
    at: number;
    k: number;
  }
  const clips: Clip[] = [];
  for (let ti = 0; ti < trackY.length; ti++) {
    let x = xMin + rand() * 0.04;
    const audio = ti === trackY.length - 1;
    while (x < xMax - 0.1 && clips.length < 18) {
      const w = Math.min(xMax - x, audio ? 0.22 + rand() * 0.24 : 0.1 + rand() * 0.18);
      const mat = audio ? audioMat : clipMats[Math.floor(rand() * clipMats.length)];
      const m = mesh(rounded(w, 0.07, 0.018, 0.008, 2), mat);
      const strip = mesh(new THREE.PlaneGeometry(w - 0.012, 0.016), stripMat, { cast: false });
      strip.position.set(0, 0.022, 0.0095);
      m.add(strip);
      if (audio) {
        const wv = mesh(new THREE.PlaneGeometry(w - 0.012, 0.04), waveMat, { cast: false });
        wv.position.set(0, -0.008, 0.0095);
        m.add(wv);
      }
      const tx = x + w / 2;
      const ty = trackY[ti];
      panel.add(m);
      clips.push({ m, tx, ty, sx: tx + 0.3 + rand() * 0.2, sy: ty + 0.12 + rand() * 0.1, at: 0, k: 0 });
      x += w + 0.008 + rand() * 0.04;
    }
  }
  // stagger the order clips arrive in
  const order = clips.map((_, i) => i).sort((a, b) => clips[a].tx - clips[b].tx + (rand() - 0.5) * 0.2);
  order.forEach((ci, n) => {
    clips[ci].at = (n + 0.5) / clips.length;
  });
  // playhead
  const ph = place(panel, new THREE.Group(), xMin, 0, 0.058);
  place(ph, mesh(new THREE.BoxGeometry(0.005, 0.47, 0.004), phMat, { cast: false }), 0, 0.0, 0);
  const tri = new THREE.ConeGeometry(0.02, 0.032, 3);
  tri.rotateZ(Math.PI);
  place(ph, mesh(tri, phMat, { cast: false }), 0, 0.245, 0);
  const haloTex = canvasTexture(64, 8, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, w, 0);
    gr.addColorStop(0, "#000");
    gr.addColorStop(0.5, "#fff");
    gr.addColorStop(1, "#000");
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
  });
  const haloMat = beam(p.glow, 0.35);
  haloMat.map = haloTex;
  place(ph, mesh(new THREE.PlaneGeometry(0.06, 0.47), haloMat, { cast: false, receive: false }), 0, 0, -0.002);
  // transport buttons
  place(panel, mesh(rounded(0.24, 0.045, 0.02, 0.01), frame), 0, -0.3, 0.03);
  const btnGeo = new THREE.CylinderGeometry(0.013, 0.013, 0.012, 16);
  btnGeo.rotateX(Math.PI / 2);
  for (let b = 0; b < 3; b++) place(panel, mesh(btnGeo, b === 1 ? dotMat : rim), -0.06 + b * 0.06, -0.3, 0.043);

  const kick = new Impulse();
  return kitObject(root, {
    footprint: 0.55,
    height: 0.93,
    anchors: { front: v3(0, 0, 0.5), top: v3(0, 0.92, -0.1), focus: v3(0, 0.62, 0.03) },
    update(ctx) {
      const k = kick.step(ctx.dt, 2.5);
      const c = calm(ctx);
      const idle = ctx.reduced ? 1 : 0.25 + 0.75 * Math.min(1, (ctx.t % 16) / 11);
      const f = ctx.progress > 0.002 ? ctx.progress : idle;
      for (let i = 0; i < clips.length; i++) {
        const cl = clips[i];
        cl.k = damp(cl.k, f >= cl.at ? 1 : 0, 5, ctx.dt);
        const e = cl.k * cl.k * (3 - 2 * cl.k);
        const bounce = Math.sin(ctx.t * 14 + i) * k * 0.012 * c;
        cl.m.position.set(cl.sx + (cl.tx - cl.sx) * e, cl.sy + (cl.ty - cl.sy) * e, 0.045 + (1 - e) * 0.08 + bounce);
        cl.m.scale.setScalar(Math.max(0.001, e));
        if (ctx.fault > 0.3 && hash(i * 7 + Math.floor(ctx.t * 12)) > 0.93) cl.m.position.x += (hash(i) - 0.5) * 0.02 * ctx.fault;
      }
      const x =
        ctx.progress > 0.002 ? xMin + (xMax - xMin) * ctx.progress : xMin + (xMax - xMin) * ((ctx.t * 0.07 * (1 + ctx.focus)) % 1);
      ph.position.x = x;
      const fl1 = flicker(ctx.t, ctx.fault);
      phMat.emissiveIntensity = (2.2 + k * 4 + ctx.focus) * fl1;
      haloMat.opacity = (0.3 + ctx.focus * 0.25 + k * 0.4) * fl1;
      dotMat.emissiveIntensity = (1 + ctx.audio * 1.5) * fl1;
      tcMat.emissiveIntensity = (0.9 + ctx.focus * 0.4) * fl1;
    },
    poke(_a, s) {
      kick.hit(s);
    },
  });
};

// ---------------------------------------------------------------------------
// screen — a giant display on a stand
// ---------------------------------------------------------------------------

const screen: Builder = (o) => {
  const p = o.palette;
  const rand = rng(o.seed);
  const root = new THREE.Group();
  const label = o.label ?? "NOW SHOWING";
  const bezel = lacquer(shade(p.dark, 1.1), 0.3);
  const standMat = metal(mixc(STEEL, p.dark, 0.5), 0.3);
  const trim = metal(p.accent, 0.28);
  const led = glow(p.glow, 2);
  const tex = canvasTexture(1024, 576, (g, w, h) => {
    const bg = g.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, css(shade(p.dark, 1.2)));
    bg.addColorStop(0.6, css(mixc(p.base, p.dark, 0.55)));
    bg.addColorStop(1, css(mixc(p.glow, p.dark, 0.5)));
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    const blob = g.createRadialGradient(w * 0.78, h * 0.3, 0, w * 0.78, h * 0.3, w * 0.45);
    blob.addColorStop(0, rgba(p.glow, 0.55));
    blob.addColorStop(1, rgba(p.glow, 0));
    g.fillStyle = blob;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = rgba(WHITE, 0.05);
    g.lineWidth = 1;
    for (let x = 0; x < w; x += 32) {
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x, h);
      g.stroke();
    }
    for (let y = 0; y < h; y += 32) {
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(w, y);
      g.stroke();
    }
    // top bar + sidebar
    g.fillStyle = rgba(p.dark, 0.6);
    g.fillRect(0, 0, w, 44);
    g.fillRect(0, 44, 190, h - 44);
    for (let i = 0; i < 3; i++) {
      g.fillStyle = i === 0 ? css(p.glow) : rgba(WHITE, 0.3);
      g.beginPath();
      g.arc(24 + i * 22, 22, 7, 0, TAU);
      g.fill();
    }
    for (let i = 0; i < 8; i++) {
      rr(g, 18, 70 + i * 44, 150 - (i % 3) * 22, 22, 8);
      g.fillStyle = i === 2 ? rgba(p.glow, 0.85) : rgba(WHITE, 0.14);
      g.fill();
    }
    // headline
    g.fillStyle = "#ffffff";
    let size = 86;
    g.font = `800 ${size}px Inter, system-ui, sans-serif`;
    while (g.measureText(label).width > w - 260 && size > 28) {
      size -= 4;
      g.font = `800 ${size}px Inter, system-ui, sans-serif`;
    }
    g.fillText(label, 220, 70 + size);
    g.font = "500 26px Inter, system-ui, sans-serif";
    g.fillStyle = rgba(WHITE, 0.6);
    g.fillText("LIVE  ·  4K  ·  24 FPS", 222, 110 + size);
    // chart
    const cx0 = 220;
    const cy0 = h - 150;
    const cw = w - 270;
    g.beginPath();
    g.moveTo(cx0, cy0);
    const pts: number[] = [];
    for (let i = 0; i <= 24; i++) {
      const y = cy0 - 30 - (Math.sin(i * 0.6) * 0.4 + 0.5 + rand() * 0.35) * 90;
      pts.push(y);
      g.lineTo(cx0 + (i / 24) * cw, y);
    }
    g.lineTo(cx0 + cw, cy0);
    g.closePath();
    const fillG = g.createLinearGradient(0, cy0 - 140, 0, cy0);
    fillG.addColorStop(0, rgba(p.glow, 0.45));
    fillG.addColorStop(1, rgba(p.glow, 0));
    g.fillStyle = fillG;
    g.fill();
    g.strokeStyle = css(mixc(p.glow, WHITE, 0.3));
    g.lineWidth = 4;
    g.beginPath();
    pts.forEach((y, i) => (i === 0 ? g.moveTo(cx0, y) : g.lineTo(cx0 + (i / 24) * cw, y)));
    g.stroke();
    // progress bar
    rr(g, 220, h - 70, w - 270, 14, 7);
    g.fillStyle = rgba(WHITE, 0.14);
    g.fill();
    rr(g, 220, h - 70, (w - 270) * 0.62, 14, 7);
    g.fillStyle = css(p.accent);
    g.fill();
  });
  const scrMat = screenMat(tex, 1);
  const scanTex = canvasTexture(8, 64, (g, w, h) => {
    g.fillStyle = "#000";
    g.fillRect(0, 0, w, h);
    g.fillStyle = "#fff";
    for (let y = 0; y < h; y += 4) g.fillRect(0, y, w, 1);
  });
  scanTex.wrapT = THREE.RepeatWrapping;
  scanTex.repeat.set(1, 6);
  const scanMat = beam(p.glow, 0);
  scanMat.map = scanTex;

  place(root, mesh(rounded(0.52, 0.03, 0.32, 0.012), standMat), 0, 0.015, 0);
  place(root, mesh(rounded(0.3, 0.008, 0.2, 0.004, 1), trim), 0, 0.032, 0);
  place(root, mesh(rounded(0.08, 0.32, 0.05, 0.016), standMat), 0, 0.19, -0.04);
  const disp = place(root, new THREE.Group(), 0, 0.62, 0);
  disp.rotation.x = -0.05;
  place(disp, mesh(rounded(1.16, 0.68, 0.05, 0.024), bezel), 0, 0, 0);
  place(disp, mesh(rounded(0.7, 0.4, 0.08, 0.03), bezel), 0, -0.02, -0.05);
  for (let k = 0; k < 6; k++) place(disp, mesh(rounded(0.5, 0.008, 0.01, 0.003, 1), standMat), 0, 0.12 - k * 0.04, -0.092);
  const scr = place(disp, mesh(new THREE.PlaneGeometry(1.1, 0.62), scrMat, { cast: false }), 0, 0, 0.0255);
  place(disp, mesh(new THREE.PlaneGeometry(1.1, 0.62), scanMat, { cast: false, receive: false }), 0, 0, 0.027);
  place(disp, mesh(rounded(0.26, 0.014, 0.01, 0.004, 1), trim), 0, -0.327, 0.026);
  place(disp, mesh(new THREE.SphereGeometry(0.006, 10, 6), led, { cast: false }), 0.16, -0.327, 0.028);
  const eq: THREE.Mesh[] = [];
  const eqGeo = new THREE.BoxGeometry(0.014, 1, 0.003);
  eqGeo.translate(0, 0.5, 0);
  const eqMat = glow(p.glow, 2.2);
  for (let j = 0; j < 7; j++) {
    const bar = place(disp, mesh(eqGeo, eqMat, { cast: false }), 0.34 + j * 0.024, -0.27, 0.029);
    bar.scale.y = 0.03;
    eq.push(bar);
  }

  const kick = new Impulse();
  return kitObject(root, {
    footprint: 0.4,
    height: 0.97,
    anchors: { front: v3(0, 0, 0.5), top: v3(0, 0.97, 0), focus: v3(0, 0.62, 0.03) },
    update(ctx) {
      const k = kick.step(ctx.dt, 2.5);
      const fl1 = flicker(ctx.t, ctx.fault);
      scrMat.emissiveIntensity = (0.95 + ctx.audio * 0.7 + ctx.focus * 0.35 + k * 0.9) * fl1;
      scanMat.opacity = ctx.fault > 0 ? ctx.fault * (0.25 + 0.3 * hash(Math.floor(ctx.t * 30))) : 0;
      scanTex.offset.y = (ctx.t * 0.6) % 1;
      const jitter = ctx.fault > 0 && hash(Math.floor(ctx.t * 15) + 3) > 0.85 ? (hash(Math.floor(ctx.t * 41)) - 0.5) * 0.012 * ctx.fault : 0;
      scr.position.x = jitter;
      const amp = (0.4 + ctx.audio * 1.5 + ctx.focus * 0.4 + k) * (ctx.reduced ? 0.4 : 1);
      for (let j = 0; j < eq.length; j++) {
        eq[j].scale.y = 0.012 + (0.5 + 0.5 * Math.sin(ctx.t * (3 + j * 0.7) + j * 1.3)) * 0.06 * amp;
      }
      eqMat.emissiveIntensity = 2.2 * fl1;
      led.emissiveIntensity = ctx.fault > 0.2 ? (Math.sin(ctx.t * 12) > 0 ? 2.5 : 0.1) : 2;
    },
    poke(_a, s) {
      kick.hit(s);
    },
  });
};

// ---------------------------------------------------------------------------
// director-chair — wooden frame, canvas seat and back with a name on it
// ---------------------------------------------------------------------------

const directorChair: Builder = (o) => {
  const p = o.palette;
  const r = segs(o, 16);
  const rand = rng(o.seed);
  const root = new THREE.Group();
  const grain = canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = "#ececec";
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 70; i++) {
      g.strokeStyle = `rgba(60,40,25,${0.05 + rand() * 0.12})`;
      g.lineWidth = 1 + rand() * 2;
      g.beginPath();
      const x = rand() * w;
      g.moveTo(x, 0);
      g.bezierCurveTo(x + (rand() - 0.5) * 20, h / 3, x + (rand() - 0.5) * 20, (2 * h) / 3, x + (rand() - 0.5) * 10, h);
      g.stroke();
    }
  });
  const wood = new THREE.MeshPhysicalMaterial({
    color: mixc(WOOD, p.base, 0.15),
    map: grain,
    roughness: 0.42,
    metalness: 0,
    clearcoat: 0.6,
    clearcoatRoughness: 0.25,
  });
  const canvasCol = mixc(p.dark, p.accent, 0.35);
  const cloth = std(canvasCol, { rough: 0.95, side: THREE.DoubleSide });
  const steel = metal(STEEL, 0.3);
  const name = (o.label ?? "DIRECTOR").toUpperCase();
  const backTex = canvasTexture(768, 256, (g, w, h) => {
    g.fillStyle = css(canvasCol);
    g.fillRect(0, 0, w, h);
    g.strokeStyle = rgba(WHITE, 0.35);
    g.setLineDash([10, 8]);
    g.lineWidth = 3;
    g.strokeRect(14, 14, w - 28, h - 28);
    g.setLineDash([]);
    g.fillStyle = "#f4f1ea";
    let size = 120;
    g.font = `800 ${size}px Inter, system-ui, sans-serif`;
    while (g.measureText(name).width > w * 0.84 && size > 24) {
      size -= 4;
      g.font = `800 ${size}px Inter, system-ui, sans-serif`;
    }
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(name, w / 2, h / 2 + 6);
  });
  const backMat = std(0xffffff, { map: backTex, rough: 0.92 });
  backMat.emissive.copy(p.glow);
  backMat.emissiveMap = backTex;
  backMat.emissiveIntensity = 0;

  const W = 0.27;
  const D = 0.2;
  const seatY = 0.45;
  const chair = place(root, new THREE.Group());
  // posts
  for (const sx of [-1, 1]) {
    chair.add(strut(v3(sx * W, 0, D), v3(sx * W, 0.68, D), 0.02, wood, r));
    chair.add(strut(v3(sx * W, 0, -D), v3(sx * W, 1.0, -D), 0.02, wood, r));
    chair.add(strut(v3(sx * W, 0.06, -D), v3(sx * W, 0.06, D), 0.012, wood, r));
    place(chair, mesh(rounded(0.036, 0.036, 0.48, 0.012), wood), sx * W, seatY, 0);
    place(chair, mesh(rounded(0.062, 0.024, 0.5, 0.01), wood), sx * W, 0.69, 0.01);
    for (const z of [D, -D]) {
      const cap = new THREE.CylinderGeometry(0.022, 0.024, 0.014, r);
      place(chair, mesh(cap, steel), sx * W, 0.007, z);
    }
  }
  // X braces front and back, pinned in the middle
  for (const z of [D + 0.024, -D - 0.024]) {
    chair.add(slat(v3(-W, 0.04, z), v3(W, seatY - 0.03, z), 0.036, 0.018, wood));
    chair.add(slat(v3(W, 0.04, z), v3(-W, seatY - 0.03, z), 0.036, 0.018, wood));
    const pin = new THREE.CylinderGeometry(0.012, 0.012, 0.05, r);
    pin.rotateX(Math.PI / 2);
    place(chair, mesh(pin, steel), 0, (0.04 + seatY - 0.03) / 2, z);
  }
  // seat: canvas sagging between the rails
  const seatGeo = new THREE.PlaneGeometry(0.52, 0.44, 14, 6);
  seatGeo.rotateX(-Math.PI / 2);
  const sp = seatGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < sp.count; i++) sp.setY(i, -0.035 * Math.sin(Math.PI * (sp.getX(i) / 0.52 + 0.5)));
  seatGeo.computeVertexNormals();
  place(chair, mesh(seatGeo, cloth), 0, seatY + 0.012, 0);
  // back: canvas bowing between the rear posts, the name on the front
  const backGeo = new THREE.PlaneGeometry(0.52, 0.2, 14, 2);
  const bp = backGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < bp.count; i++) bp.setZ(i, -0.025 * Math.sin(Math.PI * (bp.getX(i) / 0.52 + 0.5)));
  backGeo.computeVertexNormals();
  const back = place(chair, new THREE.Group(), 0, 0.86, -D);
  back.add(mesh(backGeo, backMat));
  const backRear = mesh(backGeo, std(canvasCol, { rough: 0.95, side: THREE.BackSide }));
  back.add(backRear);
  for (const y of [0.1, -0.1]) {
    const rod = new THREE.CylinderGeometry(0.01, 0.01, 0.54, r);
    rod.rotateZ(Math.PI / 2);
    place(back, mesh(rod, wood), 0, y, 0);
  }

  const kick = new Impulse();
  return kitObject(root, {
    footprint: 0.38,
    height: 1.0,
    anchors: { front: v3(0, 0, 0.5), seat: v3(0, 0.47, 0.02), top: v3(0, 1.0, -0.2), handle: v3(W, 0.7, 0.18) },
    update(ctx) {
      const k = kick.step(ctx.dt, 2.2);
      const c = calm(ctx);
      back.scale.z = 1 + Math.sin(ctx.t * 1.3) * 0.18 * c;
      chair.rotation.z = Math.sin(ctx.t * 17) * k * 0.05 * c;
      chair.position.y = Math.abs(Math.sin(ctx.t * 17)) * k * 0.01 * c;
      backMat.emissiveIntensity = ctx.focus * 0.22 + k * 0.15;
    },
    poke(_a, s) {
      kick.hit(s);
    },
  });
};

// ---------------------------------------------------------------------------
// waveform — a row of glowing bars on a reflective plate, dancing to audio
// ---------------------------------------------------------------------------

const waveform: Builder = (o) => {
  const p = o.palette;
  const N = o.quality === "high" ? 72 : 48;
  const root = new THREE.Group();
  const plate = metal(shade(p.dark, 1.2), 0.12);
  const endMat = lacquer(p.base, 0.3);
  const trim = metal(p.accent, 0.28);
  const ledMat = glow(p.glow, 1.6);
  place(root, mesh(rounded(1.2, 0.05, 0.3, 0.02), plate), 0, 0.025, 0);
  place(root, mesh(rounded(1.16, 0.012, 0.012, 0.005, 1), trim), 0, 0.03, 0.152);
  for (const sx of [-1, 1]) {
    place(root, mesh(rounded(0.05, 0.14, 0.3, 0.016), endMat), sx * 0.6, 0.07, 0);
    for (let k = 0; k < 3; k++) place(root, mesh(new THREE.SphereGeometry(0.006, 10, 6), ledMat, { cast: false }), sx * 0.6, 0.1 - k * 0.022, 0.152);
    const knob = new THREE.CylinderGeometry(0.014, 0.014, 0.02, 16);
    knob.rotateZ(Math.PI / 2);
    place(root, mesh(knob, trim), sx * 0.63, 0.11, 0.05);
  }
  const plaque = labelPlane((o.label ?? "AUDIO").toUpperCase(), 0.22, 0.03, css(mixc(p.glow, WHITE, 0.5)), { glowI: 0.6 });
  place(root, plaque, 0, 0.012, 0.1505);
  plaque.position.y = 0.014;
  const poolMat = beam(p.glow, 0.15);
  poolMat.map = spotTexture();
  const pool = mesh(new THREE.PlaneGeometry(1.15, 0.26), poolMat, { cast: false, receive: false });
  pool.rotation.x = -Math.PI / 2;
  place(root, pool, 0, 0.0515, 0);

  // bars: a box body plus a half-cylinder cap, both instanced
  const span = 1.08;
  const gap = span / N;
  const bw = gap * 0.62;
  const bd = 0.05;
  const bodyGeo = new THREE.BoxGeometry(1, 1, 1);
  bodyGeo.translate(0, 0.5, 0);
  const capGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 10, 1, false, 0, Math.PI);
  capGeo.rotateX(Math.PI / 2);
  capGeo.rotateZ(Math.PI / 2);
  const barMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const bodies = new THREE.InstancedMesh(bodyGeo, barMat, N);
  const caps = new THREE.InstancedMesh(capGeo, barMat, N);
  for (const im of [bodies, caps]) {
    im.castShadow = true;
    im.frustumCulled = false;
    root.add(im);
  }
  const hs = new Float32Array(N);
  const low = shade(p.base, 0.9);
  const high = mixc(p.glow, WHITE, 0.2);
  const base0 = 0.052;
  const kick = new Impulse();

  const write = () => {
    for (let i = 0; i < N; i++) {
      const x = -span / 2 + gap * (i + 0.5);
      const h = hs[i];
      _q.identity();
      _p.set(x, base0, 0);
      _s.set(bw, h, bd);
      bodies.setMatrixAt(i, _m4.compose(_p, _q, _s));
      _p.set(x, base0 + h, 0);
      _s.set(bw, bw, bd);
      caps.setMatrixAt(i, _m4.compose(_p, _q, _s));
      const k = clamp01(h / 0.7);
      _c.copy(low).lerp(high, k).multiplyScalar(0.55 + k * 1.6);
      bodies.setColorAt(i, _c);
      caps.setColorAt(i, _c);
    }
    bodies.instanceMatrix.needsUpdate = true;
    caps.instanceMatrix.needsUpdate = true;
    if (bodies.instanceColor) bodies.instanceColor.needsUpdate = true;
    if (caps.instanceColor) caps.instanceColor.needsUpdate = true;
  };
  for (let i = 0; i < N; i++) hs[i] = 0.05 + 0.2 * Math.abs(Math.sin(i * 0.31));
  write();

  return kitObject(root, {
    footprint: 0.6,
    height: 0.7,
    anchors: { front: v3(0, 0, 0.4), top: v3(0, 0.7, 0), focus: v3(0, 0.3, 0.05) },
    update(ctx) {
      const k = kick.step(ctx.dt, 2.2);
      const c = calm(ctx);
      const t = ctx.t * (ctx.reduced ? 0.35 : 1);
      const amp = 0.3 + ctx.audio * 0.5 + ctx.focus * 0.12 + k * 0.35;
      for (let i = 0; i < N; i++) {
        const u = i / (N - 1);
        const env = 0.35 + 0.65 * Math.sin(u * Math.PI);
        const n =
          Math.sin(i * 0.35 + t * 3.1) * 0.5 + Math.sin(i * 0.13 - t * 1.7) * 0.3 + Math.sin(i * 0.77 + t * 5.3) * 0.2 * c;
        let target = 0.03 + env * amp * (0.35 + 0.65 * Math.abs(n));
        if (ctx.fault > 0.1 && hash(i * 3.1 + Math.floor(ctx.t * 14)) < ctx.fault * 0.3) target = 0.015;
        hs[i] = damp(hs[i], Math.min(0.82, target), ctx.reduced ? 4 : 12, ctx.dt);
      }
      write();
      const fl1 = flicker(ctx.t, ctx.fault);
      poolMat.opacity = (0.1 + ctx.audio * 0.25 + k * 0.15) * fl1;
      ledMat.emissiveIntensity = (1.2 + ctx.audio * 2) * fl1;
    },
    poke(_a, s) {
      kick.hit(s);
    },
  });
};

// ---------------------------------------------------------------------------
// vinyl — a turntable: plinth, platter, grooved record, swinging tonearm
// ---------------------------------------------------------------------------

const vinyl: Builder = (o) => {
  const p = o.palette;
  const R = segs(o, 64);
  const r = segs(o, 18);
  const rand = rng(o.seed);
  const root = new THREE.Group();
  const plinth = lacquer(p.base, 0.3);
  const topPlate = metal(shade(p.dark, 1.4), 0.32);
  const platterMat = metal(mixc(STEEL, p.accent, 0.15), 0.22);
  const trim = metal(p.accent, 0.28);
  const steel = metal(STEEL, 0.25);
  const rubber = std(p.dark, { rough: 0.9 });
  const ledMat = glow(p.glow, 1.8);
  const label = (o.label ?? "SIDE A").toUpperCase();
  const grooves = canvasTexture(1024, 1024, (g, w, h) => {
    const cx = w / 2;
    const cy = h / 2;
    g.fillStyle = css(shade(p.dark, 0.7));
    g.fillRect(0, 0, w, h);
    for (let rad = w * 0.165; rad < w * 0.495; rad += 1.6) {
      const gapBand = Math.sin(rad * 0.045) > 0.985;
      g.strokeStyle = gapBand ? "rgba(255,255,255,0.18)" : `rgba(255,255,255,${0.03 + rand() * 0.06})`;
      g.lineWidth = gapBand ? 2.5 : 1;
      g.beginPath();
      g.arc(cx, cy, rad, 0, TAU);
      g.stroke();
    }
    const lg = g.createRadialGradient(cx, cy, 0, cx, cy, w * 0.16);
    lg.addColorStop(0, css(mixc(p.accent, WHITE, 0.2)));
    lg.addColorStop(1, css(p.accent));
    g.fillStyle = lg;
    g.beginPath();
    g.arc(cx, cy, w * 0.16, 0, TAU);
    g.fill();
    g.fillStyle = css(shade(p.dark, 0.6));
    g.textAlign = "center";
    g.textBaseline = "middle";
    let size = 54;
    g.font = `800 ${size}px Inter, system-ui, sans-serif`;
    while (g.measureText(label).width > w * 0.26 && size > 16) {
      size -= 2;
      g.font = `800 ${size}px Inter, system-ui, sans-serif`;
    }
    g.fillText(label, cx, cy - w * 0.065);
    g.font = "600 22px Inter, system-ui, sans-serif";
    g.fillText("33⅓ RPM  ·  STEREO", cx, cy + w * 0.07);
    g.beginPath();
    g.arc(cx, cy, 10, 0, TAU);
    g.fillStyle = "#000";
    g.fill();
  });
  const recTop = std(0xffffff, { map: grooves, rough: 0.3, metal: 0.25 });
  const recSide = std(shade(p.dark, 0.6), { rough: 0.3, metal: 0.2 });
  const strobe = canvasTexture(512, 16, (g, w, h) => {
    g.fillStyle = "#9aa0a6";
    g.fillRect(0, 0, w, h);
    g.fillStyle = "#2a2d31";
    for (let x = 0; x < w; x += 8) g.fillRect(x, 3, 4, h - 6);
  });
  const platterSide = metal(0xffffff, 0.25);
  platterSide.map = strobe;

  for (const [x, z] of [[-0.44, 0.33], [0.44, 0.33], [-0.44, -0.33], [0.44, -0.33]] as const) {
    place(root, mesh(new THREE.CylinderGeometry(0.05, 0.055, 0.03, r), rubber), x, 0.015, z);
  }
  place(root, mesh(rounded(1.0, 0.11, 0.78, 0.03), plinth), 0, 0.085, 0);
  place(root, mesh(rounded(0.96, 0.006, 0.74, 0.003, 1), topPlate), 0, 0.142, 0);
  const cx = -0.08;
  const cz = 0.02;
  const spin = place(root, new THREE.Group(), cx, 0.145, cz);
  const platGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.03, R);
  spin.add(place(new THREE.Group(), mesh(platGeo, [platterSide, platterMat, platterMat]), 0, 0.015, 0));
  const rec = new THREE.CylinderGeometry(0.33, 0.33, 0.006, R);
  place(spin, mesh(rec, [recSide, recTop, recSide]), 0, 0.034, 0);
  place(spin, mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.03, 10), steel), 0, 0.045, 0);
  // static sheen streak over the spinning record
  const sheenTex = canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = "#000";
    g.fillRect(0, 0, w, h);
    g.translate(w / 2, h / 2);
    for (const a of [0.6, 0.6 + Math.PI]) {
      const gr = g.createRadialGradient(0, 0, w * 0.17, 0, 0, w * 0.5);
      gr.addColorStop(0, "rgba(255,255,255,0.0)");
      gr.addColorStop(0.5, "rgba(255,255,255,0.8)");
      gr.addColorStop(1, "rgba(255,255,255,0.0)");
      g.fillStyle = gr;
      g.beginPath();
      g.moveTo(0, 0);
      g.arc(0, 0, w * 0.5, a - 0.16, a + 0.16);
      g.closePath();
      g.fill();
    }
  });
  const sheenMat = beam(WHITE, 0.1);
  sheenMat.map = sheenTex;
  const sheen = mesh(new THREE.CircleGeometry(0.33, R), sheenMat, { cast: false, receive: false });
  sheen.rotation.x = -Math.PI / 2;
  place(root, sheen, cx, 0.1825, cz);

  // tonearm
  const px = 0.38;
  const pz = -0.26;
  place(root, mesh(new THREE.CylinderGeometry(0.06, 0.065, 0.02, R), steel), px, 0.152, pz);
  place(root, mesh(new THREE.CylinderGeometry(0.02, 0.024, 0.06, r), trim), px, 0.19, pz);
  const gimbal = place(root, new THREE.Group(), px, 0.215, pz);
  const lift = place(gimbal, new THREE.Group());
  place(lift, mesh(new THREE.SphereGeometry(0.026, r, r / 2), steel));
  const armCurve = new THREE.CatmullRomCurve3([v3(0, 0, -0.06), v3(0, 0, 0.18), v3(-0.03, -0.005, 0.34), v3(-0.07, -0.012, 0.45)]);
  lift.add(mesh(new THREE.TubeGeometry(armCurve, 32, 0.009, r, false), steel));
  const cw = new THREE.CylinderGeometry(0.034, 0.034, 0.05, r);
  cw.rotateX(Math.PI / 2);
  place(lift, mesh(cw, trim), 0, 0, -0.09);
  const shellG = place(lift, new THREE.Group(), -0.075, -0.014, 0.465);
  shellG.rotation.y = -0.35;
  place(shellG, mesh(rounded(0.035, 0.008, 0.065, 0.003, 1), steel));
  place(shellG, mesh(rounded(0.022, 0.02, 0.032, 0.004, 1), lacquer(p.accent, 0.3)), 0, -0.013, 0.01);
  place(shellG, mesh(new THREE.SphereGeometry(0.004, 8, 6), ledMat, { cast: false }), 0, -0.004, 0.03);
  place(root, mesh(new THREE.CylinderGeometry(0.008, 0.01, 0.05, r), steel), 0.36, 0.17, 0.08);
  place(root, mesh(rounded(0.02, 0.012, 0.03, 0.004, 1), rubber), 0.36, 0.198, 0.08);
  // controls: start/stop, speed buttons, strobe lamp, pitch slider, power LED
  place(root, mesh(rounded(0.09, 0.016, 0.06, 0.006, 2), trim), -0.4, 0.152, 0.3);
  for (let b = 0; b < 2; b++) place(root, mesh(rounded(0.04, 0.012, 0.03, 0.005, 1), b === 0 ? ledMat : rubber), -0.29 + b * 0.05, 0.15, 0.32);
  place(root, mesh(new THREE.CylinderGeometry(0.03, 0.034, 0.02, r), steel), -0.43, 0.152, -0.31);
  place(root, mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.012, r), ledMat, { cast: false }), -0.43, 0.165, -0.31);
  place(root, mesh(rounded(0.024, 0.006, 0.22, 0.003, 1), rubber), 0.44, 0.146, 0.16);
  const slider = place(root, mesh(rounded(0.04, 0.02, 0.025, 0.006, 1), trim), 0.44, 0.155, 0.16);
  // dust cover, hinged open at the back
  const cover = place(root, new THREE.Group(), 0, 0.15, -0.39);
  cover.rotation.x = -1.22;
  const coverGeo = rounded(0.98, 0.12, 0.76, 0.02, 2);
  coverGeo.translate(0, 0.06, 0.38);
  cover.add(mesh(coverGeo, glass(mixc(p.glow, WHITE, 0.6), 0.16), { cast: false }));
  for (const sx of [-1, 1]) place(root, mesh(rounded(0.06, 0.03, 0.03, 0.008, 1), steel), sx * 0.34, 0.155, -0.38);

  const kick = new Impulse();
  let arm = 0;
  let liftV = 0;
  let spinV = 0.6;
  let operate = 0;
  return kitObject(root, {
    footprint: 0.6,
    height: 0.88,
    anchors: { front: v3(0, 0, 0.55), top: v3(cx, 0.19, cz), handle: v3(0.36, 0.2, 0.1), focus: v3(cx, 0.19, cz) },
    update(ctx) {
      const k = kick.step(ctx.dt, 2.4);
      operate = Math.max(0, operate - ctx.dt);
      const playing = ctx.focus > 0.25 || operate > 0 || o.behavior === "spin";
      const target = playing ? -0.55 : 0;
      const prev = arm;
      arm = damp(arm, target, ctx.reduced ? 1.5 : 2.4, ctx.dt);
      const moving = Math.abs(arm - prev) / Math.max(ctx.dt, 1e-4) > 0.05;
      liftV = damp(liftV, moving ? 1 : 0, 8, ctx.dt);
      gimbal.rotation.y = arm;
      lift.rotation.x = -liftV * 0.08;
      const want = ((playing ? 3.5 : 0.6) + ctx.focus * 1.2) * (ctx.reduced ? 0.5 : 1);
      spinV = damp(spinV, want, 1.6, ctx.dt);
      spin.rotation.y -= (spinV + Math.sin(ctx.t * 24) * k * 6) * ctx.dt;
      slider.position.z = 0.16 + Math.sin(ctx.t * 0.4) * 0.04 * calm(ctx);
      const fl1 = flicker(ctx.t, ctx.fault);
      ledMat.emissiveIntensity = (playing ? 2.4 : 0.9) * fl1 + ctx.audio;
      sheenMat.opacity = 0.08 + ctx.focus * 0.05;
    },
    poke(action, s) {
      if (action === "operate" || action === "direct" || action === "push") operate = 6;
      kick.hit(s);
    },
  });
};

// ---------------------------------------------------------------------------
// speaker — a tall studio monitor whose cones move with the voice
// ---------------------------------------------------------------------------

const speaker: Builder = (o) => {
  const p = o.palette;
  const R = segs(o, 48);
  const r = segs(o, 16);
  const root = new THREE.Group();
  const cab = lacquer(p.base, 0.3);
  const baffle = std(shade(p.dark, 1.1), { rough: 0.85 });
  const trim = metal(p.accent, 0.28);
  const steel = metal(STEEL, 0.3);
  const rubber = std(p.dark, { rough: 0.92 });
  const coneMat = std(mixc(p.base, p.dark, 0.45), { rough: 0.55, metal: 0.15, side: THREE.DoubleSide });
  const capMat = metal(mixc(STEEL, p.accent, 0.3), 0.22);
  const ringGlow = glow(p.glow, 1.2);
  const led = glow(p.glow, 2);
  const bolts = new Bolts();

  for (const [x, z] of [[-0.2, 0.17], [0.2, 0.17], [-0.2, -0.17], [0.2, -0.17]] as const) {
    const foot = new THREE.ConeGeometry(0.026, 0.05, r);
    foot.rotateX(Math.PI);
    place(root, mesh(foot, steel), x, 0.025, z);
  }
  place(root, mesh(rounded(0.5, 0.86, 0.44, 0.04, 3), cab), 0, 0.48, 0);
  place(root, mesh(rounded(0.46, 0.82, 0.02, 0.03, 3), baffle), 0, 0.48, 0.215);
  for (const sx of [-1, 1]) place(root, mesh(rounded(0.006, 0.78, 0.02, 0.003, 1), trim), sx * 0.251, 0.48, 0.19);

  const zf = 0.226;
  // woofer
  const woofer = place(root, new THREE.Group(), 0, 0.36, zf);
  place(woofer, mesh(new THREE.TorusGeometry(0.165, 0.012, 10, R), trim));
  place(woofer, mesh(new THREE.TorusGeometry(0.152, 0.004, 6, R), ringGlow, { cast: false }), 0, 0, 0.006);
  place(woofer, mesh(new THREE.CircleGeometry(0.16, R), std(0x050505, { rough: 0.9 }), { cast: false }), 0, 0, -0.05);
  const wCone = place(woofer, new THREE.Group());
  place(wCone, mesh(new THREE.TorusGeometry(0.138, 0.016, 10, R), rubber));
  const wc = lathe([[0.13, 0.0], [0.1, -0.012], [0.07, -0.028], [0.045, -0.044]], R);
  wc.rotateX(Math.PI / 2);
  wCone.add(mesh(wc, coneMat));
  const dc = new THREE.SphereGeometry(0.06, R, Math.max(6, R / 4), 0, TAU, 0, 0.85);
  dc.rotateX(Math.PI / 2);
  place(wCone, mesh(dc, capMat), 0, 0, -0.082);
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * TAU + 0.2;
    bolts.add(Math.cos(a) * 0.165, 0.36 + Math.sin(a) * 0.165, zf + 0.012);
  }
  // tweeter in a waveguide
  const tw = place(root, new THREE.Group(), 0, 0.71, zf);
  place(tw, mesh(new THREE.TorusGeometry(0.088, 0.01, 8, R), trim));
  const guide = lathe([[0.085, 0], [0.07, -0.01], [0.045, -0.022], [0.028, -0.03]], R);
  guide.rotateX(Math.PI / 2);
  tw.add(mesh(guide, std(mixc(p.dark, STEEL, 0.35), { rough: 0.3, metal: 0.7, side: THREE.DoubleSide })));
  const domeG = new THREE.SphereGeometry(0.026, r * 2, r, 0, TAU, 0, Math.PI / 2);
  domeG.rotateX(Math.PI / 2);
  const dome = place(tw, mesh(domeG, capMat), 0, 0, -0.03);
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * TAU + Math.PI / 4;
    bolts.add(Math.cos(a) * 0.088, 0.71 + Math.sin(a) * 0.088, zf + 0.01);
  }
  // round ports
  for (const sx of [-1, 1]) {
    const port = new THREE.CylinderGeometry(0.034, 0.034, 0.08, r * 2, 1, true);
    port.rotateX(Math.PI / 2);
    place(root, mesh(port, std(0x060606, { rough: 0.9, side: THREE.DoubleSide })), sx * 0.13, 0.14, zf - 0.04);
    place(root, mesh(new THREE.TorusGeometry(0.036, 0.008, 8, r * 2), trim), sx * 0.13, 0.14, zf);
  }
  const plate = labelPlane((o.label ?? "MONITOR").toUpperCase(), 0.18, 0.032, css(mixc(p.accent, WHITE, 0.4)), { glowI: 0.2 });
  place(root, plate, -0.04, 0.85, zf + 0.001);
  place(root, mesh(new THREE.SphereGeometry(0.007, 10, 6), led, { cast: false }), 0.15, 0.85, zf + 0.002);
  bolts.build(root, 0.007, steel, o);

  const kick = new Impulse();
  return kitObject(root, {
    footprint: 0.36,
    height: 0.92,
    anchors: { front: v3(0, 0, 0.5), top: v3(0, 0.92, 0), focus: v3(0, 0.36, zf) },
    update(ctx) {
      const k = kick.step(ctx.dt, 3);
      const c = calm(ctx);
      const a = ctx.audio;
      const exc = a * 0.012 * (0.6 + 0.4 * Math.sin(ctx.t * 47)) * c + Math.sin(ctx.t * 31) * k * 0.016 * c + Math.sin(ctx.t * 2) * 0.0015 * c;
      wCone.position.z = exc;
      dome.scale.setScalar(1 + (a * 0.08 + k * 0.1) * Math.abs(Math.sin(ctx.t * 60)) * c);
      const fl1 = flicker(ctx.t, ctx.fault);
      ringGlow.emissiveIntensity = (0.6 + a * 3 + ctx.focus * 0.8 + k * 2) * fl1;
      led.emissiveIntensity = (1.5 + a * 2) * fl1;
    },
    poke(_a, s) {
      kick.hit(s);
    },
  });
};

// ---------------------------------------------------------------------------
// piano — a lacquered grand with a real keyboard whose keys ripple
// ---------------------------------------------------------------------------

const piano: Builder = (o) => {
  const p = o.palette;
  const r = segs(o, 24);
  const root = new THREE.Group();
  const caseMat = lacquer(mixc(p.dark, p.base, 0.3), 0.22);
  const gold = metal(mixc(p.accent, IVORY, 0.25), 0.3);
  const steel = metal(STEEL, 0.25);
  const ivory = std(IVORY, { rough: 0.32 });
  const ebony = lacquer(shade(p.dark, 0.7), 0.25);
  const keyGlow = glow(p.glow, 0.4);

  const sy = 0.9;
  const shape = new THREE.Shape();
  shape.moveTo(-0.5, 0);
  shape.lineTo(0.5, 0);
  shape.lineTo(0.5, 0.18 * sy);
  shape.bezierCurveTo(0.5, 0.42 * sy, 0.12, 0.42 * sy, 0.06, 0.68 * sy);
  shape.bezierCurveTo(0.02, 0.9 * sy, -0.2, 0.96 * sy, -0.36, 0.92 * sy);
  shape.bezierCurveTo(-0.46, 0.9 * sy, -0.5, 0.84 * sy, -0.5, 0.76 * sy);
  shape.lineTo(-0.5, 0);
  const curveSegments = segs(o, 24);
  const caseGeo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.17,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.008,
    bevelSegments: o.quality === "high" ? 2 : 1,
    curveSegments,
  });
  caseGeo.rotateX(-Math.PI / 2);
  const zF = 0.3;
  const yB = 0.44;
  place(root, mesh(caseGeo, caseMat), 0, yB, zF);
  const top = yB + 0.178;
  // the plate and strings, seen under the open lid
  const strings = canvasTexture(256, 64, (g, w, h) => {
    g.fillStyle = "#8a7a5a";
    g.fillRect(0, 0, w, h);
    g.fillStyle = "rgba(255,255,255,0.85)";
    for (let x = 2; x < w; x += 4) g.fillRect(x, 0, 1, h);
  });
  strings.wrapS = THREE.RepeatWrapping;
  strings.wrapT = THREE.RepeatWrapping;
  strings.repeat.set(16, 1);
  const inner = new THREE.ShapeGeometry(shape, curveSegments);
  inner.scale(0.9, 0.9, 1);
  inner.translate(0, 0.03, 0);
  inner.rotateX(-Math.PI / 2);
  const plateMat = metal(mixc(p.accent, IVORY, 0.35), 0.38);
  plateMat.map = strings;
  place(root, mesh(inner, plateMat, { cast: false }), 0, top + 0.003, zF);
  // lid on the straight side, propped open
  const lidGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.012, bevelEnabled: false, curveSegments });
  lidGeo.rotateX(-Math.PI / 2);
  lidGeo.translate(0.5, 0, 0);
  const lid = place(root, new THREE.Group(), -0.5, top + 0.004, zF);
  lid.rotation.z = 0.5;
  lid.add(mesh(lidGeo, caseMat));
  root.add(strut(v3(0.2, top, zF - 0.35), v3(-0.5 + 0.7 * Math.cos(0.5), top + 0.7 * Math.sin(0.5), zF - 0.35), 0.007, gold, r));
  // legs, pedal lyre
  const legGeo = lathe([[0.03, 0], [0.036, 0.02], [0.026, 0.05], [0.03, 0.2], [0.04, 0.35], [0.046, 0.42], [0.052, 0.44], [0, 0.44]], r);
  for (const [x, z] of [[-0.44, 0.24], [0.44, 0.24], [-0.25, -0.4]] as const) {
    place(root, mesh(legGeo, caseMat), x, 0.0, z);
    place(root, mesh(new THREE.SphereGeometry(0.02, 12, 8), gold), x, 0.015, z);
  }
  for (const sx of [-1, 1]) root.add(slat(v3(sx * 0.05, 0.08, 0.16), v3(sx * 0.05, yB, 0.2), 0.022, 0.016, caseMat));
  place(root, mesh(rounded(0.18, 0.04, 0.08, 0.012), caseMat), 0, 0.06, 0.16);
  for (let k = -1; k <= 1; k++) {
    const ped = mesh(rounded(0.022, 0.008, 0.08, 0.003, 1), gold);
    ped.rotation.x = -0.12;
    place(root, ped, k * 0.045, 0.05, 0.22);
  }
  // keybed, cheeks, fallboard with the name, music desk with a sheet
  place(root, mesh(rounded(1.0, 0.04, 0.22, 0.01), caseMat), 0, 0.47, zF + 0.07);
  for (const sx of [-1, 1]) place(root, mesh(rounded(0.04, 0.085, 0.22, 0.012), caseMat), sx * 0.48, 0.5, zF + 0.07);
  place(root, mesh(rounded(0.94, 0.06, 0.02, 0.008), caseMat), 0, 0.535, zF + 0.0);
  const brand = labelPlane((o.label ?? "GRAND").toUpperCase(), 0.18, 0.026, css(mixc(p.accent, IVORY, 0.3)), { glowI: 0.15 });
  place(root, brand, 0, 0.54, zF + 0.0105);
  const desk = place(root, new THREE.Group(), 0, top + 0.06, zF - 0.1);
  desk.rotation.x = -0.25;
  place(desk, mesh(rounded(0.46, 0.13, 0.012, 0.004, 1), caseMat));
  const sheet = canvasTexture(256, 160, (g, w, h) => {
    g.fillStyle = "#f4efe3";
    g.fillRect(0, 0, w, h);
    g.strokeStyle = "rgba(40,40,40,0.75)";
    g.fillStyle = "rgba(30,30,30,0.9)";
    for (let s = 0; s < 3; s++) {
      const y0 = 22 + s * 46;
      for (let l = 0; l < 5; l++) {
        g.beginPath();
        g.moveTo(12, y0 + l * 5);
        g.lineTo(w - 12, y0 + l * 5);
        g.stroke();
      }
      for (let n = 0; n < 9; n++) {
        const x = 30 + n * 24;
        const y = y0 + ((n * 7 + s * 3) % 9) * 2.5;
        g.beginPath();
        g.ellipse(x, y, 3.5, 2.6, -0.4, 0, TAU);
        g.fill();
        g.fillRect(x + 2.5, y - 14, 1, 14);
      }
    }
  });
  const sh = mesh(new THREE.PlaneGeometry(0.2, 0.12), std(0xffffff, { map: sheet, rough: 0.9 }), { cast: false });
  place(desk, sh, -0.06, 0, 0.007);

  // keys (instanced): 36 white, 25 black
  const NW = 36;
  const kbW = 0.92;
  const kw = kbW / NW;
  const whiteGeo = new THREE.BoxGeometry(kw * 0.92, 0.022, 0.15);
  const blackGeo = rounded(kw * 0.56, 0.024, 0.092, 0.004, 1);
  const blackIdx: number[] = [];
  for (let i = 0; i < NW - 1; i++) {
    const m = i % 7;
    if (m === 0 || m === 1 || m === 3 || m === 4 || m === 5) blackIdx.push(i);
  }
  const whites = new THREE.InstancedMesh(whiteGeo, ivory, NW);
  const blacks = new THREE.InstancedMesh(blackGeo, ebony, blackIdx.length);
  for (const im of [whites, blacks]) {
    im.castShadow = true;
    im.receiveShadow = true;
    root.add(im);
  }
  const x0 = -kbW / 2 + kw / 2;
  const keyZ = zF + 0.09;
  const glowStrip = mesh(new THREE.BoxGeometry(kbW, 0.004, 0.004), keyGlow, { cast: false });
  place(root, glowStrip, 0, 0.492, zF + 0.167);
  const kick = new Impulse();
  const setKeys = (t: number, amp: number) => {
    for (let i = 0; i < NW; i++) {
      const w = Math.sin(t * 6 - i * 0.45);
      const dip = amp * (w > 0 ? Math.pow(w, 6) : 0);
      _q.setFromAxisAngle(X_AXIS, dip * 0.07);
      _p.set(x0 + i * kw, 0.501 - dip * 0.007, keyZ);
      _s.set(1, 1, 1);
      whites.setMatrixAt(i, _m4.compose(_p, _q, _s));
    }
    for (let j = 0; j < blackIdx.length; j++) {
      const i = blackIdx[j];
      const w = Math.sin(t * 6 - (i + 0.5) * 0.45 - 0.6);
      const dip = amp * (w > 0 ? Math.pow(w, 6) : 0);
      _q.setFromAxisAngle(X_AXIS, dip * 0.07);
      _p.set(x0 + i * kw + kw / 2, 0.523 - dip * 0.008, keyZ - 0.028);
      _s.set(1, 1, 1);
      blacks.setMatrixAt(j, _m4.compose(_p, _q, _s));
    }
    whites.instanceMatrix.needsUpdate = true;
    blacks.instanceMatrix.needsUpdate = true;
  };
  setKeys(0, 0);

  return kitObject(root, {
    footprint: 0.6,
    height: 1.1,
    anchors: { front: v3(0, 0, 0.66), top: v3(0, top, -0.1), handle: v3(0, 0.52, zF + 0.12), focus: v3(0, 0.52, zF + 0.1) },
    update(ctx) {
      const k = kick.step(ctx.dt, 1.6);
      const idle = ctx.reduced ? 0 : 0.12;
      const amp = Math.min(1.2, idle + ctx.focus * 0.9 + ctx.audio * 0.9 + k);
      setKeys(ctx.t * (ctx.reduced ? 0.4 : 1), amp);
      keyGlow.emissiveIntensity = (0.3 + amp * 1.8) * flicker(ctx.t, ctx.fault);
      lid.rotation.z = 0.5 + Math.sin(ctx.t * 20) * k * 0.012 * calm(ctx);
    },
    poke(_a, s) {
      kick.hit(s);
    },
  });
};

// ---------------------------------------------------------------------------
// microphone — a studio condenser in a shock mount, on a stand, with a pop filter
// ---------------------------------------------------------------------------

const microphone: Builder = (o) => {
  const p = o.palette;
  const R = segs(o, 48);
  const r = segs(o, 16);
  const root = new THREE.Group();
  const baseMat = metal(shade(p.dark, 1.3), 0.3);
  const steel = metal(STEEL, 0.25);
  const trim = metal(p.accent, 0.28);
  const bodyMat = lacquer(p.base, 0.28);
  const coreMat = std(0x0a0a0c, { rough: 0.8 });
  const ringGlow = glow(p.glow, 1);
  const band = std(p.dark, { rough: 0.85 });
  const gridTex = canvasTexture(128, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = "#ffffff";
    g.lineWidth = 3;
    for (let i = -h; i < w + h; i += 16) {
      g.beginPath();
      g.moveTo(i, 0);
      g.lineTo(i + h, h);
      g.moveTo(i + h, 0);
      g.lineTo(i, h);
      g.stroke();
    }
  });
  gridTex.wrapS = THREE.RepeatWrapping;
  gridTex.wrapT = THREE.RepeatWrapping;
  gridTex.repeat.set(10, 4);
  const grille = std(mixc(STEEL, WHITE, 0.2), { map: gridTex, metal: 1, rough: 0.3, side: THREE.DoubleSide });
  grille.alphaTest = 0.45;

  place(root, mesh(lathe([[0, 0], [0.16, 0], [0.166, 0.01], [0.152, 0.03], [0.05, 0.045], [0.026, 0.05], [0, 0.05]], R), baseMat));
  root.add(strut(v3(0, 0.05, 0), v3(0, 0.6, 0), 0.012, steel, r));
  place(root, mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.04, r), trim), 0, 0.6, 0);
  root.add(strut(v3(0.022, 0.6, 0), v3(0.06, 0.6, 0), 0.005, steel, 8));
  root.add(strut(v3(0, 0.6, 0), v3(0, 0.7, 0), 0.009, steel, r));

  // yoke + shock mount; the mic hangs inside
  const mount = place(root, new THREE.Group(), 0, 0.7, 0);
  mount.add(slat(v3(-0.105, 0.0, 0), v3(0.105, 0.0, 0), 0.02, 0.012, baseMat));
  for (const sx of [-1, 1]) {
    mount.add(slat(v3(sx * 0.105, 0.0, 0), v3(sx * 0.105, 0.14, 0), 0.02, 0.012, baseMat));
    const knob = new THREE.CylinderGeometry(0.016, 0.016, 0.02, r);
    knob.rotateZ(Math.PI / 2);
    place(mount, mesh(knob, trim), sx * 0.12, 0.14, 0);
  }
  const shock = place(mount, new THREE.Group(), 0, 0.14, 0);
  for (const y of [-0.05, 0.05]) {
    const ring = new THREE.TorusGeometry(0.088, 0.006, 8, R);
    ring.rotateX(Math.PI / 2);
    place(shock, mesh(ring, steel), 0, y, 0);
  }
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * TAU + Math.PI / 4;
    shock.add(strut(v3(Math.cos(a) * 0.088, -0.05, Math.sin(a) * 0.088), v3(Math.cos(a) * 0.088, 0.05, Math.sin(a) * 0.088), 0.004, steel, 8));
    // elastic cradle bands
    shock.add(strut(v3(Math.cos(a) * 0.088, 0.05, Math.sin(a) * 0.088), v3(Math.cos(a + 0.5) * 0.05, -0.02, Math.sin(a + 0.5) * 0.05), 0.0025, band, 6));
    shock.add(strut(v3(Math.cos(a) * 0.088, -0.05, Math.sin(a) * 0.088), v3(Math.cos(a - 0.5) * 0.05, 0.02, Math.sin(a - 0.5) * 0.05), 0.0025, band, 6));
  }
  const mic = place(shock, new THREE.Group(), 0, -0.13, 0);
  mic.add(mesh(lathe([[0, 0], [0.03, 0], [0.045, 0.01], [0.05, 0.03], [0.052, 0.16], [0.054, 0.165], [0, 0.165]], R), bodyMat));
  place(mic, mesh(new THREE.TorusGeometry(0.054, 0.004, 8, R).rotateX(Math.PI / 2), ringGlow, { cast: false }), 0, 0.168, 0);
  const capsuleProfile: [number, number][] = [];
  const steps = segs(o, 16);
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * (Math.PI / 2);
    capsuleProfile.push([0.056 * Math.cos(a), 0.27 + 0.056 * Math.sin(a)]);
  }
  const head: [number, number][] = [[0.056, 0.17], ...capsuleProfile];
  mic.add(mesh(lathe(head, R), grille, { cast: false }));
  mic.add(mesh(lathe(head.map(([rr0, y]) => [rr0 * 0.82, y - 0.004] as [number, number]), r * 2), coreMat));
  for (const y of [0.172, 0.22, 0.27]) {
    place(mic, mesh(new THREE.TorusGeometry(0.0565, 0.003, 6, R).rotateX(Math.PI / 2), steel), 0, y, 0);
  }
  place(mic, mesh(new THREE.SphereGeometry(0.006, 10, 6), ringGlow, { cast: false }), 0, 0.12, 0.052);
  const xlr = new THREE.CylinderGeometry(0.03, 0.03, 0.03, r);
  place(mic, mesh(xlr, steel), 0, -0.012, 0);
  // pop filter on a gooseneck
  const neck = new THREE.CatmullRomCurve3([v3(0.022, 0.58, 0), v3(0.12, 0.68, 0.06), v3(0.13, 0.88, 0.16), v3(0.075, 0.95, 0.21)]);
  root.add(mesh(new THREE.TubeGeometry(neck, 32, 0.005, 8, false), steel));
  const pop = place(root, new THREE.Group(), 0, 0.95, 0.21);
  place(pop, mesh(new THREE.TorusGeometry(0.075, 0.005, 8, R), baseMat));
  const fabric = std(p.dark, { opacity: 0.45, rough: 0.9, side: THREE.DoubleSide });
  fabric.depthWrite = false;
  place(pop, mesh(new THREE.CircleGeometry(0.073, R), fabric, { cast: false }));

  const kick = new Impulse();
  return kitObject(root, {
    footprint: 0.17,
    height: 1.0,
    anchors: { front: v3(0, 0, 0.42), top: v3(0, 1.0, 0), handle: v3(0.06, 0.6, 0), focus: v3(0, 0.92, 0.06) },
    update(ctx) {
      const k = kick.step(ctx.dt, 2.6);
      const c = calm(ctx);
      shock.rotation.z = Math.sin(ctx.t * 0.9) * 0.02 * c + Math.sin(ctx.t * 13) * k * 0.06 * c;
      shock.rotation.x = Math.sin(ctx.t * 0.7 + 1) * 0.015 * c;
      ringGlow.emissiveIntensity = (0.6 + ctx.audio * 4.5 + k * 3 + ctx.focus * 0.8) * flicker(ctx.t, ctx.fault);
    },
    poke(_a, s) {
      kick.hit(s);
    },
  });
};

// ---------------------------------------------------------------------------
// face — a porcelain head with a facial-animation rig of glowing control points
// ---------------------------------------------------------------------------

const HX = 0.15;
const HY = 0.19;
const HZ = 0.172;
/** [yaw, pitch, yaw sigma, pitch sigma, amount] — features as radial bumps. */
const FACE_BUMPS: ReadonlyArray<readonly [number, number, number, number, number]> = [
  [0, 0.0, 0.6, 0.55, -0.06], // a flatter face plane
  [0, -0.05, 0.09, 0.22, 0.16], // nose bridge
  [0, -0.22, 0.1, 0.07, 0.1], // nose tip
  [0.36, 0.1, 0.14, 0.09, -0.08], // eye sockets
  [-0.36, 0.1, 0.14, 0.09, -0.08],
  [0.34, 0.26, 0.22, 0.06, 0.05], // brows
  [-0.34, 0.26, 0.22, 0.06, 0.05],
  [0.62, -0.1, 0.17, 0.12, 0.05], // cheekbones
  [-0.62, -0.1, 0.17, 0.12, 0.05],
  [0, -0.42, 0.2, 0.055, 0.06], // upper lip
  [0, -0.53, 0.18, 0.05, 0.045], // lower lip
  [0, -0.475, 0.24, 0.018, -0.03], // lip line
  [0, -0.66, 0.2, 0.05, -0.025], // under the lip
  [0, -0.8, 0.17, 0.1, 0.08], // chin
  [Math.PI, 0.3, 0.9, 0.55, 0.07], // back of the skull
  [1.15, 0.3, 0.2, 0.2, -0.03], // temples
  [-1.15, 0.3, 0.2, 0.2, -0.03],
  [1.57, 0.0, 0.08, 0.18, 0.06], // ears
  [-1.57, 0.0, 0.08, 0.18, 0.06],
];

function headDeform(dx: number, dy: number, dz: number, out: THREE.Vector3): THREE.Vector3 {
  const yaw = Math.atan2(dx, dz);
  const pitch = Math.asin(Math.max(-1, Math.min(1, dy)));
  let rad = 1;
  for (const [by, bp, sx, sy, a] of FACE_BUMPS) {
    let d = yaw - by;
    if (d > Math.PI) d -= TAU;
    if (d < -Math.PI) d += TAU;
    const e = (d * d) / (2 * sx * sx) + ((pitch - bp) * (pitch - bp)) / (2 * sy * sy);
    if (e < 12) rad += a * Math.exp(-e);
  }
  const kx = 1 - 0.32 * smooth(-0.12, -1.1, pitch);
  const kz = dz < 0 ? 1 - 0.22 * smooth(-0.25, -1.1, pitch) : 1 - 0.08 * smooth(-0.5, -1.3, pitch);
  return out.set(dx * rad * kx * HX, dy * rad * HY, dz * rad * kz * HZ);
}

const face: Builder = (o) => {
  const p = o.palette;
  const R = segs(o, 48);
  const root = new THREE.Group();
  const porcelain = new THREE.MeshPhysicalMaterial({
    color: mixc(p.base, IVORY, 0.62),
    roughness: 0.55,
    metalness: 0,
    clearcoat: 0.25,
    clearcoatRoughness: 0.5,
    sheen: 0.4,
    sheenRoughness: 0.6,
    sheenColor: mixc(p.glow, WHITE, 0.6),
  });
  const plinth = lacquer(p.dark, 0.3);
  const trim = metal(p.accent, 0.28);
  const pointMat = glow(p.glow, 2);
  const lineMat = new THREE.LineBasicMaterial({
    color: mixc(p.glow, WHITE, 0.3),
    transparent: true,
    opacity: 0.7,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const wireMat = new THREE.MeshBasicMaterial({
    color: p.glow,
    wireframe: true,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });

  place(root, mesh(lathe([[0, 0], [0.17, 0], [0.175, 0.012], [0.16, 0.03], [0.09, 0.045], [0.075, 0.09], [0.1, 0.105], [0.135, 0.115], [0, 0.115]], R), plinth));
  place(root, mesh(new THREE.TorusGeometry(0.168, 0.004, 6, R).rotateX(Math.PI / 2), trim), 0, 0.013, 0);
  // bust: one deformed sphere — wide through the upper chest, sloping into rounded
  // shoulders, cut flat where it sits on the plinth — then a trapezius into the neck
  const cut = 2.35;
  const torsoGeo = new THREE.SphereGeometry(1, R, Math.round(R * 0.6), 0, TAU, 0, cut);
  const tp = torsoGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < tp.count; i++) {
    const y = tp.getY(i);
    const wide = 0.17 + 0.1 * smooth(-0.7, 0.35, y);
    tp.setXYZ(i, tp.getX(i) * wide, y * 0.18 - (y > 0.5 ? (y - 0.5) * 0.05 : 0), tp.getZ(i) * (0.12 + 0.01 * smooth(-0.7, 0.3, y)));
  }
  torsoGeo.computeVertexNormals();
  const torsoY = 0.115 - Math.cos(cut) * 0.18;
  place(root, mesh(torsoGeo, porcelain), 0, torsoY, 0);
  const capDisc = new THREE.CircleGeometry(1, R);
  capDisc.rotateX(Math.PI / 2);
  const capM = mesh(capDisc, porcelain);
  const capW = Math.sin(cut);
  capM.scale.set((0.17 + 0.1 * smooth(-0.7, 0.35, Math.cos(cut))) * capW, 1, 0.12 * capW);
  place(root, capM, 0, 0.115, 0);
  const trap = lathe([[0.15, 0.33], [0.13, 0.37], [0.105, 0.405], [0.085, 0.44], [0.074, 0.49], [0.067, 0.58], [0, 0.62]], R);
  trap.scale(1, 1, 0.7);
  place(root, mesh(trap, porcelain), 0, 0, -0.01);

  const head = place(root, new THREE.Group(), 0, 0.72, 0.008);
  const tmp = new THREE.Vector3();
  const headGeometry = (w: number, h: number) => {
    const geo = new THREE.SphereGeometry(1, w, h);
    const hp = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < hp.count; i++) {
      headDeform(hp.getX(i), hp.getY(i), hp.getZ(i), tmp);
      hp.setXYZ(i, tmp.x, tmp.y, tmp.z);
    }
    geo.computeVertexNormals();
    return geo;
  };
  const hi = o.quality === "high";
  head.add(mesh(headGeometry(hi ? 64 : 36, hi ? 48 : 26), porcelain));
  const wire = mesh(headGeometry(28, 20), wireMat, { cast: false, receive: false });
  wire.scale.setScalar(1.006);
  wire.visible = false;
  head.add(wire);

  // rig points: eyes, brows, nose, lips, mouth corners, jaw, cheeks
  const PTS: ReadonlyArray<readonly [number, number]> = [
    [0.36, 0.1], [-0.36, 0.1], // 0,1 eyes
    [0.34, 0.3], [-0.34, 0.3], // 2,3 brows
    [0, -0.15], // 4 nose
    [0, -0.4], // 5 upper lip
    [0, -0.52], // 6 lower lip
    [0.24, -0.46], [-0.24, -0.46], // 7,8 mouth corners
    [0, -0.82], // 9 jaw
    [0.6, -0.12], [-0.6, -0.12], // 10,11 cheeks
  ];
  const basePos = new Float32Array(PTS.length * 3);
  const points: THREE.Mesh[] = [];
  const ptGeo = new THREE.SphereGeometry(0.0085, 12, 8);
  PTS.forEach(([yaw, pitch], i) => {
    const d = v3(Math.cos(pitch) * Math.sin(yaw), Math.sin(pitch), Math.cos(pitch) * Math.cos(yaw));
    headDeform(d.x, d.y, d.z, tmp);
    tmp.multiplyScalar(i <= 1 ? 1.05 : 1.025);
    basePos.set([tmp.x, tmp.y, tmp.z], i * 3);
    points.push(place(head, mesh(ptGeo, pointMat, { cast: false }), tmp.x, tmp.y, tmp.z));
  });
  const PAIRS: ReadonlyArray<readonly [number, number]> = [
    [2, 0], [3, 1], [2, 3], [0, 4], [1, 4], [4, 5], [5, 7], [5, 8], [7, 6], [8, 6], [6, 9], [10, 7], [11, 8], [10, 0], [11, 1],
  ];
  const linePos = new Float32Array(PAIRS.length * 6);
  const lineGeo = new THREE.BufferGeometry();
  const lineAttr = new THREE.BufferAttribute(linePos, 3);
  lineGeo.setAttribute("position", lineAttr);
  const lines = new THREE.LineSegments(lineGeo, lineMat);
  lines.frustumCulled = false;
  head.add(lines);
  // a scan ring that sweeps the head while the agent works on it
  const scanMat = beam(p.glow, 0);
  const scan = mesh(new THREE.TorusGeometry(0.205, 0.0025, 6, R).rotateX(Math.PI / 2), scanMat, { cast: false, receive: false });
  head.add(scan);

  const kick = new Impulse();
  return kitObject(root, {
    footprint: 0.3,
    height: 0.93,
    anchors: { front: v3(0, 0, 0.45), top: v3(0, 0.93, 0), focus: v3(0, 0.68, 0.19) },
    update(ctx) {
      const k = kick.step(ctx.dt, 2.2);
      const c = calm(ctx);
      head.rotation.y = Math.sin(ctx.t * 0.25) * 0.18 * c;
      head.rotation.x = Math.sin(ctx.t * 0.19 + 0.7) * 0.04 * c;
      const jaw = clamp01(ctx.audio * 1.1 + (0.08 + 0.08 * Math.sin(ctx.t * 1.7)) * c + k * 0.5);
      const smile = (0.5 + 0.5 * Math.sin(ctx.t * 0.5)) * c;
      const brow = clamp01(k * 0.9 + ctx.focus * 0.2);
      for (let i = 0; i < points.length; i++) {
        let x = basePos[i * 3];
        let y = basePos[i * 3 + 1];
        const z = basePos[i * 3 + 2];
        if (i === 6) y -= jaw * 0.026;
        else if (i === 9) y -= jaw * 0.042;
        else if (i === 7 || i === 8) {
          y += smile * 0.007 - jaw * 0.012;
          x += (i === 7 ? 1 : -1) * smile * 0.008;
        } else if (i === 2 || i === 3) y += brow * 0.012;
        points[i].position.set(x, y, z);
      }
      for (let j = 0; j < PAIRS.length; j++) {
        const a = points[PAIRS[j][0]].position;
        const b = points[PAIRS[j][1]].position;
        linePos[j * 6] = a.x;
        linePos[j * 6 + 1] = a.y;
        linePos[j * 6 + 2] = a.z;
        linePos[j * 6 + 3] = b.x;
        linePos[j * 6 + 4] = b.y;
        linePos[j * 6 + 5] = b.z;
      }
      lineAttr.needsUpdate = true;
      const fl1 = flicker(ctx.t, ctx.fault);
      pointMat.emissiveIntensity = (1.6 + ctx.focus * 2 + k * 2 + ctx.audio) * fl1;
      lineMat.opacity = (0.45 + ctx.focus * 0.4) * fl1;
      wireMat.opacity = ctx.focus * 0.2 * fl1;
      wire.visible = wireMat.opacity > 0.01;
      scanMat.opacity = ctx.focus * 0.8 * fl1;
      scan.visible = scanMat.opacity > 0.01;
      scan.position.y = Math.sin(ctx.t * 1.3) * 0.17;
      const sr = Math.sqrt(Math.max(0.05, 1 - (scan.position.y / HY) * (scan.position.y / HY)));
      scan.scale.set(sr, 1, sr);
    },
    poke(_a, s) {
      kick.hit(s);
    },
  });
};

// ---------------------------------------------------------------------------
// frames — standing keyframe cards, one highlighted at a time
// ---------------------------------------------------------------------------

/** [torso lean, neck, L upper arm, L forearm, R upper arm, R forearm, L thigh, L shin, R thigh, R shin] (0 = hanging down). */
const KEY_POSES: ReadonlyArray<ReadonlyArray<number>> = [
  [0.05, 0, 0.5, 0.3, -0.5, 0.2, -0.45, 0.05, 0.4, 0.15],
  [0.1, 0, 0.3, 0.4, -0.3, 0.3, -0.3, 0.5, 0.25, 0.05],
  [0.05, 0, 0.0, 0.2, 0, 0.2, 0.05, 0.6, -0.1, 0.05],
  [0, 0, -0.3, 0.2, 0.3, 0.3, 0.3, 0.1, -0.35, 0.4],
  [-0.1, 0.1, -2.6, -0.2, 2.6, 0.2, 0.2, 0.6, -0.2, 0.7],
];

function poseTexture(p: KitPalette, pose: ReadonlyArray<number>, n: number, label: string): THREE.CanvasTexture {
  return canvasTexture(256, 896, (g, w, h) => {
    const bg = g.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, css(shade(p.dark, 1.3)));
    bg.addColorStop(1, css(mixc(p.dark, p.base, 0.35)));
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = rgba(WHITE, 0.06);
    for (let y = 0; y < h; y += 32) {
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(w, y);
      g.stroke();
    }
    const floor = h * 0.86;
    g.strokeStyle = rgba(p.glow, 0.5);
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(20, floor);
    g.lineTo(w - 20, floor);
    g.stroke();
    // figure
    const [lean, neck, lua, lfa, rua, rfa, lth, lsh, rth, rsh] = pose;
    const U = 108;
    const hip = { x: w / 2, y: floor - U * 2.05 };
    const seg = (x: number, y: number, a: number, L: number) => ({ x: x + Math.sin(a) * L, y: y + Math.cos(a) * L });
    const chest = { x: hip.x + Math.sin(lean) * U * 1.25, y: hip.y - Math.cos(lean) * U * 1.25 };
    const headC = { x: chest.x + Math.sin(lean + neck) * U * 0.5, y: chest.y - Math.cos(lean + neck) * U * 0.5 };
    g.strokeStyle = css(mixc(p.glow, WHITE, 0.55));
    g.lineCap = "round";
    g.lineJoin = "round";
    const limb = (x: number, y: number, a1: number, a2: number, L1: number, L2: number, wdt: number) => {
      const k = seg(x, y, a1, L1);
      const e = seg(k.x, k.y, a1 + a2, L2);
      g.lineWidth = wdt;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(k.x, k.y);
      g.lineTo(e.x, e.y);
      g.stroke();
    };
    limb(hip.x - 6, hip.y, lth, lsh, U, U, 26);
    limb(hip.x + 6, hip.y, rth, rsh, U, U, 26);
    g.lineWidth = 40;
    g.beginPath();
    g.moveTo(hip.x, hip.y);
    g.lineTo(chest.x, chest.y);
    g.stroke();
    limb(chest.x, chest.y + 8, lua, lfa, U * 0.8, U * 0.75, 20);
    limb(chest.x, chest.y + 8, rua, rfa, U * 0.8, U * 0.75, 20);
    g.fillStyle = css(mixc(p.glow, WHITE, 0.55));
    g.beginPath();
    g.ellipse(headC.x, headC.y - 18, 30, 36, lean + neck, 0, TAU);
    g.fill();
    g.fillStyle = rgba(WHITE, 0.85);
    g.font = "700 40px ui-monospace, monospace";
    g.fillText(String(n).padStart(2, "0"), 20, 56);
    g.font = "600 22px Inter, system-ui, sans-serif";
    g.fillStyle = rgba(WHITE, 0.55);
    g.fillText(label, 20, h - 34);
  });
}

const frames: Builder = (o) => {
  const p = o.palette;
  const rand = rng(o.seed);
  const r = segs(o, 24);
  const root = new THREE.Group();
  const n = 3 + Math.floor(rand() * 3);
  const label = (o.label ?? "KEY").toUpperCase();
  const cardMat = lacquer(mixc(p.dark, p.base, 0.25), 0.3);
  const standMat = metal(mixc(STEEL, p.dark, 0.4), 0.3);
  const trim = metal(p.accent, 0.3);
  const borderTex = canvasTexture(128, 384, (g, w, h) => {
    g.fillStyle = "#000";
    g.fillRect(0, 0, w, h);
    g.strokeStyle = "#fff";
    g.lineWidth = 6;
    rr(g, 6, 6, w - 12, h - 12, 12);
    g.stroke();
  });
  const halo = spotTexture();
  const cw = 0.22;
  const ch = 0.7;
  const spacing = Math.min(0.27, 1.1 / n);
  interface Card {
    g: THREE.Group;
    border: THREE.MeshBasicMaterial;
    halo: THREE.MeshBasicMaterial;
    face: THREE.MeshStandardMaterial;
    lvl: number;
    x: number;
    z: number;
    ry: number;
  }
  const cards: Card[] = [];
  const faceGeo = new THREE.PlaneGeometry(cw, ch);
  const borderGeo = new THREE.PlaneGeometry(cw + 0.02, ch + 0.02);
  const haloGeo = new THREE.PlaneGeometry(cw + 0.2, ch + 0.2);
  const bodyGeo = rounded(cw + 0.024, ch + 0.024, 0.018, 0.01, 2);
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * spacing;
    const z = -Math.abs(x) * 0.25;
    const g = place(root, new THREE.Group(), x, 0, z);
    const ry = -x * 0.5;
    g.rotation.y = ry;
    place(g, mesh(new THREE.CylinderGeometry(0.075, 0.08, 0.016, r), standMat), 0, 0.008, -0.02);
    g.add(strut(v3(0, 0.016, -0.03), v3(0, 0.32, -0.03), 0.008, standMat, r));
    place(g, mesh(rounded(0.05, 0.03, 0.03, 0.006, 1), trim), 0, 0.3, -0.022);
    const pose = KEY_POSES[(i + Math.floor(rand() * 2)) % KEY_POSES.length];
    const tex = poseTexture(p, pose, i + 1, `${label} · ${String(i + 1).padStart(2, "0")}`);
    const fm = std(0xffffff, { map: tex, rough: 0.35 });
    fm.emissive.set(0xffffff);
    fm.emissiveMap = tex;
    fm.emissiveIntensity = 0.3;
    place(g, mesh(bodyGeo, cardMat), 0, 0.1 + ch / 2, 0);
    place(g, mesh(faceGeo, fm, { cast: false }), 0, 0.1 + ch / 2, 0.0095);
    const bm = beam(p.glow, 0.08);
    bm.map = borderTex;
    place(g, mesh(borderGeo, bm, { cast: false, receive: false }), 0, 0.1 + ch / 2, 0.011);
    const hm = beam(p.glow, 0.04);
    hm.map = halo;
    place(g, mesh(haloGeo, hm, { cast: false, receive: false }), 0, 0.1 + ch / 2, -0.012);
    cards.push({ g, border: bm, halo: hm, face: fm, lvl: 0, x, z, ry });
  }
  let active = 0;
  let timer = 0;
  const kick = new Impulse();
  return kitObject(root, {
    footprint: 0.55,
    height: 0.84,
    anchors: { front: v3(0, 0, 0.42), top: v3(0, 0.84, 0), focus: v3(0, 0.45, 0.02) },
    update(ctx) {
      const k = kick.step(ctx.dt, 2.5);
      const c = calm(ctx);
      timer += ctx.dt * (ctx.reduced ? 0.4 : 1);
      if (timer > 2.6) {
        timer = 0;
        active = (active + 1) % cards.length;
      }
      const fl1 = flicker(ctx.t, ctx.fault);
      for (let i = 0; i < cards.length; i++) {
        const cd = cards[i];
        cd.lvl = damp(cd.lvl, i === active ? 1 : 0, 6, ctx.dt);
        cd.border.opacity = (0.08 + cd.lvl * (0.85 + k * 0.6)) * fl1;
        cd.halo.opacity = (0.03 + cd.lvl * (0.35 + k * 0.3)) * fl1;
        cd.face.emissiveIntensity = (0.25 + cd.lvl * 0.35 + ctx.focus * 0.2) * fl1;
        cd.g.position.set(cd.x, cd.lvl * 0.02 * c, cd.z + cd.lvl * 0.03);
        cd.g.rotation.y = cd.ry * (1 - cd.lvl * 0.5);
      }
    },
    poke(action, s) {
      if (action === "inspect" || action === "look" || action === "touch" || action === "direct") {
        active = (active + 1) % cards.length;
        timer = 0;
      }
      kick.hit(s);
    },
  });
};

// ---------------------------------------------------------------------------
// mannequin — an artist's wooden posing figure that changes pose
// ---------------------------------------------------------------------------

// joint channels
const J_SPX = 0, J_SPZ = 1, J_CHX = 2, J_CHY = 3, J_NKX = 4, J_NKY = 5;
const J_LSX = 6, J_LSZ = 7, J_LEL = 8, J_RSX = 9, J_RSZ = 10, J_REL = 11;
const J_LHX = 12, J_LHZ = 13, J_LKN = 14, J_RHX = 15, J_RHZ = 16, J_RKN = 17;
const MANNEQUIN_POSES: ReadonlyArray<ReadonlyArray<number>> = [
  // contrapposto, hand on hip
  [0, 0.04, -0.02, 0.1, 0.05, 0.25, 0.1, 0.12, -0.3, -0.2, -0.35, -1.4, -0.05, 0.03, 0.1, 0.08, -0.06, 0.25],
  // reaching up, stepping back
  [0.05, 0, -0.1, -0.15, -0.35, 0, -2.8, 0.2, -0.2, -0.6, -0.4, -0.5, -0.1, 0.02, 0.1, 0.25, -0.03, 0.6],
  // mid-stride
  [-0.08, 0, 0.04, 0.25, 0.05, -0.2, 0.5, 0.06, -0.4, -0.6, -0.06, -0.7, -0.5, 0.02, 0.35, 0.35, -0.02, 0.5],
  // waving, weight on one leg
  [0, -0.06, 0, -0.15, 0.1, -0.3, 0.2, 0.15, -1.5, -0.2, -2.4, -1.0, -0.25, 0.04, 0.4, 0.05, -0.03, 0.08],
];

const mannequin: Builder = (o) => {
  const p = o.palette;
  const R = segs(o, 16);
  const rand = rng(o.seed);
  const root = new THREE.Group();
  const grain = canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = "#d8d8d8";
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 60; i++) {
      g.strokeStyle = `rgba(70,45,25,${0.04 + rand() * 0.1})`;
      g.lineWidth = 1 + rand() * 2.5;
      const y = rand() * h;
      g.beginPath();
      g.moveTo(0, y);
      g.bezierCurveTo(w / 3, y + (rand() - 0.5) * 18, (2 * w) / 3, y + (rand() - 0.5) * 18, w, y + (rand() - 0.5) * 8);
      g.stroke();
    }
  });
  const woodCol = mixc(mixc(WOOD, IVORY, 0.35), p.base, 0.25);
  const wood = std(woodCol, { map: grain, rough: 0.48 });
  const jointWood = std(shade(woodCol, 0.78), { map: grain, rough: 0.45 });
  const baseMat = lacquer(p.dark, 0.3);
  const rod = metal(p.accent, 0.25);

  const ovoid = (sx: number, sy: number, sz: number, mat: THREE.Material) => {
    const m = mesh(new THREE.SphereGeometry(1, R, Math.max(8, Math.round(R * 0.7))), mat);
    m.scale.set(sx, sy, sz);
    return m;
  };
  const joint = (rad: number) => mesh(new THREE.SphereGeometry(rad, R, Math.max(8, Math.round(R * 0.7))), jointWood);
  const limb = (S: number, rad: number) => {
    const geo = new THREE.CapsuleGeometry(rad, Math.max(0.01, S - rad * 1.8), Math.max(3, Math.round(R / 5)), R);
    geo.translate(0, -S / 2, 0);
    return mesh(geo, wood);
  };

  place(root, mesh(lathe([[0, 0], [0.16, 0], [0.165, 0.012], [0.155, 0.03], [0.12, 0.04], [0, 0.04]], segs(o, 48)), baseMat));
  place(root, mesh(new THREE.TorusGeometry(0.158, 0.004, 6, segs(o, 48)).rotateX(Math.PI / 2), rod), 0, 0.014, 0);
  root.add(strut(v3(0, 0.04, -0.07), v3(0, 0.44, -0.07), 0.007, rod, 12));
  root.add(strut(v3(0, 0.44, -0.07), v3(0, 0.47, -0.02), 0.007, rod, 12));

  const pelvis = place(root, new THREE.Group(), 0, 0.47, 0);
  pelvis.add(ovoid(0.075, 0.055, 0.05, wood));
  const spine = place(pelvis, new THREE.Group(), 0, 0.055, 0);
  spine.add(joint(0.03));
  place(spine, ovoid(0.06, 0.07, 0.045, wood), 0, 0.06, 0);
  const chest = place(spine, new THREE.Group(), 0, 0.13, 0);
  place(chest, ovoid(0.088, 0.095, 0.056, wood), 0, 0.07, 0);
  const neck = place(chest, new THREE.Group(), 0, 0.165, 0);
  place(neck, mesh(new THREE.CylinderGeometry(0.016, 0.019, 0.05, R), wood), 0, 0.02, 0);
  const headG = place(neck, new THREE.Group(), 0, 0.05, 0);
  place(headG, ovoid(0.05, 0.068, 0.056, wood), 0, 0.058, 0.004);
  // arms
  const arm = (side: 1 | -1) => {
    const sh = place(chest, new THREE.Group(), side * 0.1, 0.125, 0);
    sh.add(joint(0.028));
    sh.add(limb(0.15, 0.022));
    const el = place(sh, new THREE.Group(), 0, -0.15, 0);
    el.add(joint(0.021));
    el.add(limb(0.14, 0.019));
    const wr = place(el, new THREE.Group(), 0, -0.145, 0);
    wr.add(joint(0.014));
    place(wr, ovoid(0.018, 0.042, 0.011, wood), 0, -0.042, 0);
    return { sh, el };
  };
  const leg = (side: 1 | -1) => {
    const hip = place(pelvis, new THREE.Group(), side * 0.048, -0.035, 0);
    hip.add(joint(0.03));
    hip.add(limb(0.2, 0.028));
    const kn = place(hip, new THREE.Group(), 0, -0.2, 0);
    kn.add(joint(0.025));
    kn.add(limb(0.19, 0.023));
    const an = place(kn, new THREE.Group(), 0, -0.19, 0);
    an.add(joint(0.017));
    place(an, ovoid(0.024, 0.016, 0.052, wood), 0, -0.016, 0.022);
    return { hip, kn };
  };
  const L = arm(1);
  const Rr = arm(-1);
  const LL = leg(1);
  const RL = leg(-1);

  let poseIdx = Math.floor(rand() * MANNEQUIN_POSES.length);
  const cur = Float32Array.from(MANNEQUIN_POSES[poseIdx]);
  let since = 0;
  const kick = new Impulse();
  return kitObject(root, {
    footprint: 0.17,
    height: 1.0,
    anchors: { front: v3(0, 0, 0.38), top: v3(0, 1.0, 0), focus: v3(0, 0.7, 0.06), handle: v3(0.13, 0.55, 0) },
    update(ctx) {
      const k = kick.step(ctx.dt, 2.4);
      const c = calm(ctx);
      since += ctx.dt;
      if (!ctx.reduced && o.behavior !== "still" && since > 11) {
        since = 0;
        poseIdx = (poseIdx + 1) % MANNEQUIN_POSES.length;
      }
      const target = MANNEQUIN_POSES[poseIdx];
      const rate = ctx.reduced ? 1.5 : 3.2;
      for (let i = 0; i < cur.length; i++) cur[i] = damp(cur[i], target[i], rate, ctx.dt);
      const sway = (o.behavior === "sway" ? 0.07 : 0.025) * c;
      const breathe = Math.sin(ctx.t * 1.4) * 0.012 * c;
      spine.rotation.set(cur[J_SPX] + breathe, 0, cur[J_SPZ] + Math.sin(ctx.t * 0.6) * sway);
      chest.rotation.set(cur[J_CHX] - breathe, cur[J_CHY], 0);
      neck.rotation.set(cur[J_NKX] + Math.sin(ctx.t * 9) * k * 0.05 * c, cur[J_NKY] + Math.sin(ctx.t * 0.4) * 0.15 * c + ctx.focus * 0.15, 0);
      L.sh.rotation.set(cur[J_LSX], 0, cur[J_LSZ] + Math.sin(ctx.t * 0.8) * 0.03 * c);
      L.el.rotation.x = cur[J_LEL];
      Rr.sh.rotation.set(cur[J_RSX], 0, cur[J_RSZ] - Math.sin(ctx.t * 0.8 + 1) * 0.03 * c);
      Rr.el.rotation.x = cur[J_REL];
      LL.hip.rotation.set(cur[J_LHX], 0, cur[J_LHZ]);
      LL.kn.rotation.x = cur[J_LKN];
      RL.hip.rotation.set(cur[J_RHX], 0, cur[J_RHZ]);
      RL.kn.rotation.x = cur[J_RKN];
      pelvis.position.y = 0.47 + Math.sin(ctx.t * 12) * k * 0.006 * c;
    },
    poke(_a, s) {
      poseIdx = (poseIdx + 1) % MANNEQUIN_POSES.length;
      since = 0;
      kick.hit(s);
    },
  });
};

// ---------------------------------------------------------------------------

export const FILM_BUILDERS: Partial<Record<ObjectKind, Builder>> = {
  camera,
  spotlight,
  "film-reel": filmReel,
  "film-strip": filmStrip,
  clapperboard,
  timeline,
  screen,
  "director-chair": directorChair,
  waveform,
  vinyl,
  speaker,
  piano,
  microphone,
  face,
  frames,
  mannequin,
};

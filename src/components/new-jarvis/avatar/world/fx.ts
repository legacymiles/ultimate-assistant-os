// ---------------------------------------------------------------------------
// One-shot effects, pooled: sparks off a repair, a burst when something is
// touched, confetti when work really finishes, the stream of light an object
// dissolves into when it turns into the next one, and the glowing pieces the
// agent throws onto whatever it is building. Nothing is allocated per frame.
// ---------------------------------------------------------------------------

import * as THREE from "three";
import { rounded } from "./kit/materials";

const VERT = /* glsl */ `
attribute float aSize; attribute vec3 aColor; attribute float aAlpha;
varying vec3 vC; varying float vA;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = min(aSize * (60.0 / -mv.z), aSize * 9.0);
  vC = aColor; vA = aAlpha;
}`;
const FRAG = /* glsl */ `
varying vec3 vC; varying float vA;
void main() {
  float r = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.0, r) * vA;
  if (a < 0.01) discard;
  gl_FragColor = vec4(vC, a);
}`;

interface Brick {
  mesh: THREE.Mesh;
  from: THREE.Vector3;
  to: THREE.Vector3;
  t: number;
  dur: number;
  live: boolean;
  done?: () => void;
}

export class Fx {
  root = new THREE.Group();
  private n: number;
  private pos: Float32Array;
  private vel: Float32Array;
  private life: Float32Array;
  private max: Float32Array;
  private size: Float32Array;
  private base: Float32Array;
  private col: Float32Array;
  private alpha: Float32Array;
  private gravity: Float32Array;
  /** For flows: each particle's target, and where it started. */
  private goal: Float32Array;
  private start: Float32Array;
  private geo: THREE.BufferGeometry;
  private mat: THREE.ShaderMaterial;
  private cursor = 0;
  private alive = 0;
  private bricks: Brick[] = [];
  private brickMat: THREE.MeshStandardMaterial;
  private c = new THREE.Color();

  constructor(n = 700) {
    this.n = n;
    this.pos = new Float32Array(n * 3);
    this.vel = new Float32Array(n * 3);
    this.life = new Float32Array(n);
    this.max = new Float32Array(n);
    this.size = new Float32Array(n);
    this.base = new Float32Array(n);
    this.col = new Float32Array(n * 3);
    this.alpha = new Float32Array(n);
    this.gravity = new Float32Array(n);
    this.goal = new Float32Array(n * 3).fill(NaN);
    this.start = new Float32Array(n * 3);
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute("aColor", new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute("aSize", new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute("aAlpha", new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const pts = new THREE.Points(this.geo, this.mat);
    pts.frustumCulled = false;
    this.root.add(pts);

    const bg = rounded(0.16, 0.1, 0.16, 0.025, 2);
    this.brickMat = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0x47e8ff, emissiveIntensity: 1.6, roughness: 0.3, metalness: 0.2 });
    for (let i = 0; i < 8; i += 1) {
      const m = new THREE.Mesh(bg, this.brickMat);
      m.visible = false;
      m.castShadow = true;
      this.root.add(m);
      this.bricks.push({ mesh: m, from: new THREE.Vector3(), to: new THREE.Vector3(), t: 0, dur: 1, live: false });
    }
  }

  private spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, color: THREE.Color, gravity: number) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.n;
    this.pos[i * 3] = x;
    this.pos[i * 3 + 1] = y;
    this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx;
    this.vel[i * 3 + 1] = vy;
    this.vel[i * 3 + 2] = vz;
    this.life[i] = life;
    this.max[i] = life;
    this.base[i] = size;
    this.col[i * 3] = color.r;
    this.col[i * 3 + 1] = color.g;
    this.col[i * 3 + 2] = color.b;
    this.gravity[i] = gravity;
    this.goal[i * 3] = NaN;
    return i;
  }

  /** A puff of light at `at`. */
  burst(at: THREE.Vector3, color: THREE.ColorRepresentation, count = 30, speed = 1.2, size = 3) {
    this.c.set(color);
    for (let k = 0; k < count; k += 1) {
      const a = Math.random() * Math.PI * 2;
      const u = Math.random() * 2 - 1;
      const s = Math.sqrt(1 - u * u) * speed * (0.4 + Math.random() * 0.6);
      this.spawn(at.x, at.y, at.z, Math.cos(a) * s, u * speed * 0.8 + speed * 0.3, Math.sin(a) * s, 0.5 + Math.random() * 0.7, size * (0.6 + Math.random() * 0.8), this.c, 1.2);
    }
    this.alive = this.n;
  }

  /** Sparks: fast, small, falling — a repair. */
  sparks(at: THREE.Vector3, count = 14) {
    this.c.set("#ffd27a");
    for (let k = 0; k < count; k += 1) {
      const a = Math.random() * Math.PI * 2;
      this.spawn(at.x, at.y, at.z, Math.cos(a) * 1.6, 1 + Math.random() * 1.6, Math.sin(a) * 1.6, 0.35 + Math.random() * 0.4, 1.6, this.c, 6);
    }
    this.alive = this.n;
  }

  /** Confetti in the scene's colours — only ever for work that really finished. */
  confetti(at: THREE.Vector3, colours: THREE.Color[]) {
    for (let k = 0; k < 140; k += 1) {
      const a = Math.random() * Math.PI * 2;
      const s = 0.6 + Math.random() * 1.8;
      this.spawn(at.x, at.y, at.z, Math.cos(a) * s, 2.2 + Math.random() * 2.4, Math.sin(a) * s, 1.6 + Math.random() * 1.2, 3.2, colours[k % colours.length], 2.4);
    }
    this.alive = this.n;
  }

  /** Light streaming from one place to another — an object turning into the next. */
  flow(from: THREE.Vector3, to: THREE.Vector3, color: THREE.ColorRepresentation, spread = 1, count = 90) {
    this.c.set(color);
    for (let k = 0; k < count; k += 1) {
      const i = this.spawn(
        from.x + (Math.random() - 0.5) * spread,
        from.y + Math.random() * spread * 1.4,
        from.z + (Math.random() - 0.5) * spread,
        0,
        0,
        0,
        1.4 + Math.random() * 0.9,
        2.6,
        this.c,
        0,
      );
      this.start[i * 3] = this.pos[i * 3];
      this.start[i * 3 + 1] = this.pos[i * 3 + 1];
      this.start[i * 3 + 2] = this.pos[i * 3 + 2];
      this.goal[i * 3] = to.x + (Math.random() - 0.5) * spread * 0.6;
      this.goal[i * 3 + 1] = to.y + Math.random() * spread;
      this.goal[i * 3 + 2] = to.z + (Math.random() - 0.5) * spread * 0.6;
    }
    this.alive = this.n;
  }

  /** A glowing piece thrown along an arc; `done` runs when it lands. */
  brick(from: THREE.Vector3, to: THREE.Vector3, color: THREE.Color, done?: () => void) {
    const b = this.bricks.find((x) => !x.live);
    if (!b) return;
    b.from.copy(from);
    b.to.copy(to);
    b.t = 0;
    b.dur = 0.55 + from.distanceTo(to) * 0.12;
    b.live = true;
    b.done = done;
    b.mesh.visible = true;
    this.brickMat.emissive.copy(color);
  }

  update(dt: number) {
    for (const b of this.bricks) {
      if (!b.live) continue;
      b.t += dt / b.dur;
      const t = Math.min(1, b.t);
      b.mesh.position.lerpVectors(b.from, b.to, t);
      b.mesh.position.y += Math.sin(t * Math.PI) * (0.6 + b.from.distanceTo(b.to) * 0.25);
      b.mesh.rotation.set(t * 6, t * 4, 0);
      b.mesh.scale.setScalar(t < 0.9 ? 1 : 1 - (t - 0.9) * 10);
      if (t >= 1) {
        b.live = false;
        b.mesh.visible = false;
        this.burst(b.to, this.brickMat.emissive, 10, 0.6, 2);
        b.done?.();
      }
    }
    if (!this.alive) return;
    let any = false;
    for (let i = 0; i < this.n; i += 1) {
      if (this.life[i] <= 0) {
        this.alpha[i] = 0;
        continue;
      }
      any = true;
      this.life[i] -= dt;
      const j = i * 3;
      const p = 1 - this.life[i] / this.max[i];
      if (!Number.isNaN(this.goal[j])) {
        // Flow: an eased path with a lift in the middle.
        const e = p * p * (3 - 2 * p);
        this.pos[j] = this.start[j] + (this.goal[j] - this.start[j]) * e;
        this.pos[j + 1] = this.start[j + 1] + (this.goal[j + 1] - this.start[j + 1]) * e + Math.sin(p * Math.PI) * 1.5;
        this.pos[j + 2] = this.start[j + 2] + (this.goal[j + 2] - this.start[j + 2]) * e;
        this.alpha[i] = Math.sin(p * Math.PI);
      } else {
        this.vel[j + 1] -= this.gravity[i] * dt;
        this.vel[j] *= 1 - dt * 0.8;
        this.vel[j + 2] *= 1 - dt * 0.8;
        this.pos[j] += this.vel[j] * dt;
        this.pos[j + 1] += this.vel[j + 1] * dt;
        this.pos[j + 2] += this.vel[j + 2] * dt;
        this.alpha[i] = 1 - p * p;
      }
      this.size[i] = this.base[i] * (1 - p * 0.4);
    }
    const g = this.geo.attributes;
    g.position.needsUpdate = true;
    g.aColor.needsUpdate = true;
    g.aSize.needsUpdate = true;
    g.aAlpha.needsUpdate = true;
    if (!any) this.alive = 0;
  }

  dispose() {
    this.geo.dispose();
    this.mat.dispose();
    this.bricks[0]?.mesh.geometry.dispose();
    this.brickMat.dispose();
  }
}

// ---------------------------------------------------------------------------
// Landing reactions every world can use: bursts (sparks, splash crowns, mist,
// confetti, shards) and rings (ripples, shock rings).
//
// Both are PURE IN t: a particle's position is computed from its landing's
// time and a hash, never integrated frame to frame, so a scrub backwards or a
// frame-by-frame export sees exactly what live playback saw.
// ---------------------------------------------------------------------------

import * as THREE from "three";
import type { Landing } from "../film";
import { glowTexture, hash01, landingsNear } from "./kit";

export interface BurstStyle {
  perHit: number;
  /** Seconds a particle lives. */
  life: number;
  /** Launch speed range. */
  speed: [number, number];
  /** 0 = all sideways, 1 = all straight up. */
  up: number;
  gravity: number;
  size: number;
  /** Colour from the landing (and a 0–1 per-particle random). */
  color: (l: Landing, r: number) => THREE.Color;
  /** Brightness multiplier at birth (HDR, for bloom). */
  power?: number;
  /** Velocity damping per second (mist and steam slow down; sparks don't). */
  drag?: number;
  /** Rises instead of falls after a moment (steam). */
  buoyancy?: number;
  /** Starting offset above the landing point. */
  lift?: number;
  /** Only react to landings at least this strong. */
  minStrength?: number;
}

export class Bursts {
  readonly points: THREE.Points;
  private pos: Float32Array;
  private col: Float32Array;
  private max: number;

  constructor(scene: THREE.Scene, max: number, private style: BurstStyle, private landings: Landing[]) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute("color", new THREE.BufferAttribute(this.col, 3));
    this.points = new THREE.Points(
      g,
      new THREE.PointsMaterial({
        size: style.size,
        map: glowTexture(),
        vertexColors: true,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        sizeAttenuation: true,
        toneMapped: false,
      }),
    );
    this.points.frustumCulled = false;
    scene.add(this.points);
  }

  update(t: number) {
    const s = this.style;
    const near = landingsNear(this.landings, t, s.life);
    let n = 0;
    const c = new THREE.Color();
    for (const l of near) {
      if (l.strength < (s.minStrength ?? 0)) continue;
      const age = t - l.atSec;
      if (age < 0 || age > s.life) continue;
      const seed = Math.floor(l.atSec * 1000) * 7 + l.voice * 131 + Math.round(l.midi);
      const count = Math.round(s.perHit * (0.55 + l.strength * 0.6));
      for (let i = 0; i < count && n < this.max; i += 1) {
        const r1 = hash01(seed + i * 3);
        const r2 = hash01(seed + i * 3 + 1);
        const r3 = hash01(seed + i * 3 + 2);
        const ang = r1 * Math.PI * 2;
        const elev = s.up * (0.35 + 0.65 * r2);
        const sp = s.speed[0] + (s.speed[1] - s.speed[0]) * r3;
        const horiz = Math.sqrt(Math.max(0, 1 - elev * elev));
        const vx = Math.cos(ang) * horiz * sp;
        const vz = Math.sin(ang) * horiz * sp;
        const vy = elev * sp;
        // Closed-form damped ballistic motion.
        const d = s.drag ?? 0;
        const k = d > 0 ? (1 - Math.exp(-d * age)) / d : age;
        const g = s.gravity - (s.buoyancy ?? 0);
        const y = l.pos.y + (s.lift ?? 0) + vy * k - 0.5 * g * age * age;
        this.pos[n * 3] = l.pos.x + vx * k;
        this.pos[n * 3 + 1] = Math.max(l.pos.y - 0.02, y);
        this.pos[n * 3 + 2] = l.pos.z + vz * k;
        const fade = (1 - age / s.life) ** 1.6 * (s.power ?? 2);
        c.copy(s.color(l, r1)).multiplyScalar(fade);
        this.col[n * 3] = c.r;
        this.col[n * 3 + 1] = c.g;
        this.col[n * 3 + 2] = c.b;
        n += 1;
      }
    }
    for (let i = n; i < this.max; i += 1) {
      this.col[i * 3] = this.col[i * 3 + 1] = this.col[i * 3 + 2] = 0;
      this.pos[i * 3 + 1] = -999;
    }
    const g = this.points.geometry;
    (g.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
    (g.getAttribute("color") as THREE.BufferAttribute).needsUpdate = true;
    g.setDrawRange(0, Math.max(1, n));
  }

  dispose() {
    this.points.geometry.dispose();
    (this.points.material as THREE.Material).dispose();
    this.points.removeFromParent();
  }
}

export interface RingStyle {
  life: number;
  /** Radius at birth and at death. */
  from: number;
  to: number;
  color: (l: Landing) => THREE.Color;
  power?: number;
  /** Concentric echoes (puddle ripples have 2–3). */
  echoes?: number;
  /** Lift above the surface, so it never z-fights. */
  lift?: number;
  minStrength?: number;
}

export class Rings {
  readonly mesh: THREE.InstancedMesh;
  private max: number;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);

  constructor(scene: THREE.Scene, max: number, private style: RingStyle, private landings: Landing[]) {
    this.max = max;
    this.mesh = new THREE.InstancedMesh(
      new THREE.RingGeometry(0.9, 1, 48),
      new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
      max,
    );
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    for (let i = 0; i < max; i += 1) this.mesh.setColorAt(i, new THREE.Color(0, 0, 0));
    scene.add(this.mesh);
  }

  update(t: number) {
    const s = this.style;
    const echoes = s.echoes ?? 1;
    const near = landingsNear(this.landings, t, s.life + 0.25 * (echoes - 1));
    let n = 0;
    const c = new THREE.Color();
    for (const l of near) {
      if (l.strength < (s.minStrength ?? 0)) continue;
      for (let e = 0; e < echoes && n < this.max; e += 1) {
        const age = t - l.atSec - e * 0.18;
        if (age < 0 || age > s.life) continue;
        const k = age / s.life;
        const r = s.from + (s.to - s.from) * (1 - (1 - k) ** 2.2) * (0.7 + l.strength * 0.5);
        this.m.compose(new THREE.Vector3(l.pos.x, l.pos.y + (s.lift ?? 0.01), l.pos.z), this.q, new THREE.Vector3(r, r, r));
        this.mesh.setMatrixAt(n, this.m);
        c.copy(s.color(l)).multiplyScalar((1 - k) ** 1.5 * (s.power ?? 1.6) * (1 - e * 0.28));
        this.mesh.setColorAt(n, c);
        n += 1;
      }
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.removeFromParent();
  }
}

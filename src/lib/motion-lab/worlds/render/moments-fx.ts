// ---------------------------------------------------------------------------
// What the moments put in the world (the camera half lives in stage.ts):
//
//   chain    a line of glossy glass dominoes between consecutive notes of a
//            run; they topple in sequence and the last one of each stretch
//            falls exactly ON the next note — the cascade arrives with it
//   split    a flash where the hero bursts into many
//   shatter  on the last hit the surface around it breaks into glass shards
//            that tumble out in slow motion and catch the light
//
// All of it is a pure function of t (positions from the moment's own times
// and a hash — never integrated), and built lazily the first time a moment
// comes near the playhead.
// ---------------------------------------------------------------------------

import * as THREE from "three";
import type { Landing, WorldFilm } from "../film";
import type { Moment } from "../moments";
import { PALETTES } from "../grammar";
import { glowTexture, hash01, reachOf } from "./kit";

interface Domino {
  x: number;
  y: number;
  z: number;
  /** Topple axis (horizontal, across the travel direction). */
  ax: number;
  az: number;
  /** When it starts to fall; it lies flat FALL seconds later. */
  at: number;
  color: THREE.Color;
}

const FALL = 0.14;

interface ChainFx {
  m: Moment;
  dominoes: Domino[];
  solid: THREE.InstancedMesh;
  glow: THREE.InstancedMesh;
}

interface ShatterFx {
  m: Moment;
  origin: THREE.Vector3;
  mesh: THREE.InstancedMesh;
  seeds: Float32Array;
}

export class MomentsFx {
  private chains: ChainFx[] = [];
  private shatters: ShatterFx[] = [];
  private built = new Set<Moment>();
  private flash: THREE.Sprite;
  private flashMat: THREE.SpriteMaterial;
  private geos: THREE.BufferGeometry[] = [];
  private mats: THREE.Material[] = [];
  private size: number;
  private m4 = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private p = new THREE.Vector3();
  private s = new THREE.Vector3();
  private axis = new THREE.Vector3();
  private c = new THREE.Color();
  private byId: Map<string, Landing>;
  private dominoGeo: THREE.BufferGeometry;
  private dominoMat: THREE.MeshPhysicalMaterial;
  private dominoGlowMat: THREE.MeshBasicMaterial;

  constructor(private film: WorldFilm, private scene: THREE.Scene) {
    this.size = Math.sqrt(reachOf(film));
    this.byId = new Map(film.landings.map((l) => [l.id, l]));
    this.flashMat = new THREE.SpriteMaterial({ map: glowTexture(), color: new THREE.Color(PALETTES[film.concept.palette].accent), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false });
    this.flash = new THREE.Sprite(this.flashMat);
    this.flash.visible = false;
    scene.add(this.flash);
    this.mats.push(this.flashMat);
    // A domino, pivoting on its bottom edge.
    this.dominoGeo = new THREE.BoxGeometry(0.035, 0.22, 0.12).translate(0, 0.11, 0);
    this.dominoMat = new THREE.MeshPhysicalMaterial({ color: "#ffffff", roughness: 0.12, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 0.9 });
    this.dominoGlowMat = new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    this.geos.push(this.dominoGeo);
    this.mats.push(this.dominoMat, this.dominoGlowMat);
  }

  private build(m: Moment) {
    this.built.add(m);
    const pal = PALETTES[this.film.concept.palette];
    if (m.kind === "chain" && m.run) {
      const run = m.run.map((id) => this.byId.get(id)).filter(Boolean) as Landing[];
      const dominoes: Domino[] = [];
      for (let i = 0; i + 1 < run.length; i += 1) {
        const a = run[i];
        const b = run[i + 1];
        const dx = b.pos.x - a.pos.x;
        const dz = b.pos.z - a.pos.z;
        const d = Math.hypot(dx, dz) || 1;
        const K = Math.max(2, Math.min(9, Math.round(d / (0.16 * this.size))));
        for (let j = 1; j <= K; j += 1) {
          const f = (j - 0.35) / K;
          // The fall of domino j ends at its share of the gap; the last one ends ON note b.
          const end = a.atSec + (j / K) * (b.atSec - a.atSec);
          // Beside the body's line, not on it, so the marble and the cascade race side by side.
          const side = 0.24 * this.size;
          dominoes.push({
            x: a.pos.x + dx * f - (dz / d) * side,
            y: a.pos.y + (b.pos.y - a.pos.y) * f,
            z: a.pos.z + dz * f + (dx / d) * side,
            ax: -dz / d,
            az: dx / d,
            at: end - FALL,
            color: new THREE.Color(pal.voices[(i + j) % pal.voices.length]),
          });
        }
      }
      if (!dominoes.length) return;
      const solid = new THREE.InstancedMesh(this.dominoGeo, this.dominoMat, dominoes.length);
      const glow = new THREE.InstancedMesh(this.dominoGeo, this.dominoGlowMat, dominoes.length);
      dominoes.forEach((d, i) => {
        solid.setColorAt(i, d.color.clone().lerp(new THREE.Color("#ffffff"), 0.25));
        glow.setColorAt(i, new THREE.Color(0, 0, 0));
      });
      for (const im of [solid, glow]) {
        im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        im.frustumCulled = false;
        this.scene.add(im);
      }
      this.chains.push({ m, dominoes, solid, glow });
    } else if (m.kind === "shatter") {
      const last = [...this.film.landings].reverse().find((l) => !l.chordTone && Math.abs(l.atSec - m.peakSec) < 1e-6) ?? this.film.landings[this.film.landings.length - 1];
      if (!last) return;
      const N = 200;
      const geo = new THREE.TetrahedronGeometry(1, 0);
      const mat = new THREE.MeshPhysicalMaterial({ color: "#e8f4ff", roughness: 0.04, metalness: 0.15, clearcoat: 1, transparent: true, opacity: 0.85, envMapIntensity: 1.6, side: THREE.DoubleSide, iridescence: 0.4 });
      this.geos.push(geo);
      this.mats.push(mat);
      const mesh = new THREE.InstancedMesh(geo, mat, N);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      const tint = [pal.accent, pal.voices[0], pal.voices[1], "#ffffff"];
      for (let i = 0; i < N; i += 1) mesh.setColorAt(i, new THREE.Color(tint[i % tint.length]).lerp(new THREE.Color("#ffffff"), 0.5));
      this.scene.add(mesh);
      const seeds = new Float32Array(N * 6);
      for (let i = 0; i < N * 6; i += 1) seeds[i] = hash01(i * 7 + 13);
      this.shatters.push({ m, origin: new THREE.Vector3(last.pos.x, last.pos.y, last.pos.z), mesh, seeds });
    }
  }

  /** `t` is real film time; `vt` the picture's clock (slowed in a slow-motion window). */
  update(t: number, vt: number, heroAt: (t: number, out: THREE.Vector3) => THREE.Vector3 | null) {
    // Build what is about to happen.
    for (const m of this.film.moments) if (!this.built.has(m) && t > m.startSec - 6 && t < m.endSec + 1) this.build(m);

    // Dominoes.
    for (const ch of this.chains) {
      const live = t > ch.m.startSec - 0.2 && t < ch.m.endSec + 0.6;
      ch.solid.visible = ch.glow.visible = live;
      if (!live) continue;
      // They rise into place before the run and sink away after it.
      const rise = Math.min(1, Math.max(0, (t - ch.m.startSec) / 0.7));
      const sink = Math.min(1, Math.max(0, 1 - (t - (ch.m.endSec - 0.5)) / 0.9));
      const sc = this.size * Math.max(0.001, rise * sink);
      ch.dominoes.forEach((d, i) => {
        const k = Math.min(1, Math.max(0, (vt - d.at) / FALL));
        const ang = (Math.PI / 2 - 0.16) * k * k; // falls faster as it goes
        this.axis.set(d.ax, 0, d.az).normalize();
        this.q.setFromAxisAngle(this.axis, ang);
        this.m4.compose(this.p.set(d.x, d.y, d.z), this.q, this.s.set(sc, sc, sc));
        ch.solid.setMatrixAt(i, this.m4);
        ch.glow.setMatrixAt(i, this.m4.compose(this.p, this.q, this.s.set(sc * 1.08, sc * 1.03, sc * 1.08)));
        const age = vt - (d.at + FALL);
        const g = age < 0 ? (k > 0 ? 0.6 * k : 0.08) : 2.2 * Math.exp(-age * 6) + 0.25;
        ch.glow.setColorAt(i, this.c.copy(d.color).multiplyScalar(g));
      });
      ch.solid.instanceMatrix.needsUpdate = true;
      ch.glow.instanceMatrix.needsUpdate = true;
      if (ch.glow.instanceColor) ch.glow.instanceColor.needsUpdate = true;
    }

    // Shards, in slow motion: a burst of glass off the last hit.
    for (const sh of this.shatters) {
      const age = vt - sh.m.peakSec;
      const live = age >= 0 && age < 6;
      sh.mesh.visible = live;
      if (!live) continue;
      const N = sh.mesh.count;
      const slow = 0.42;
      const at = age * slow;
      for (let i = 0; i < N; i += 1) {
        const s = sh.seeds.subarray(i * 6, i * 6 + 6);
        const ang = s[0] * Math.PI * 2;
        const rad = (0.15 + s[1] * 1.4) * this.size;
        const sp = (1.2 + s[2] * 3.2) * this.size;
        const vx = Math.cos(ang) * sp * 0.8;
        const vz = Math.sin(ang) * sp * 0.8;
        const vy = (1.6 + s[3] * 3.4) * this.size;
        const x = sh.origin.x + Math.cos(ang) * rad * 0.35 + vx * at;
        const y = sh.origin.y + 0.02 + vy * at - 0.5 * 5.5 * at * at;
        const z = sh.origin.z + Math.sin(ang) * rad * 0.35 + vz * at;
        const size = (0.025 + s[4] * 0.07) * this.size * Math.max(0, 1 - age / 6);
        this.axis.set(s[5] - 0.5, s[0] - 0.5, s[2] - 0.5).normalize();
        this.q.setFromAxisAngle(this.axis, at * (4 + s[1] * 9));
        sh.mesh.setMatrixAt(i, this.m4.compose(this.p.set(x, y, z), this.q, this.s.set(size, size * 0.35, size)));
      }
      sh.mesh.instanceMatrix.needsUpdate = true;
    }

    // A burst of light where the hero splits, where it morphs, and on the last hit.
    let flash = 0;
    let fm: Moment | null = null;
    for (const m of this.film.moments) {
      if (m.kind !== "split" && m.kind !== "shatter" && m.kind !== "morph") continue;
      const age = vt - m.peakSec;
      if (age < -0.05 || age > 0.8) continue;
      const k = age < 0 ? 1 + age / 0.05 : Math.exp(-age * 5);
      if (k > flash) {
        flash = k;
        fm = m;
      }
    }
    this.flash.visible = flash > 0.01;
    if (fm && this.flash.visible) {
      const at = heroAt(fm.peakSec, this.p);
      if (at) this.flash.position.copy(at);
      this.flash.scale.setScalar(this.size * (0.6 + (1 - flash) * 2.4));
      this.flashMat.opacity = Math.min(1, flash);
    }
  }

  dispose() {
    for (const ch of this.chains) {
      ch.solid.removeFromParent();
      ch.glow.removeFromParent();
      ch.solid.dispose();
      ch.glow.dispose();
    }
    for (const sh of this.shatters) {
      sh.mesh.removeFromParent();
      sh.mesh.dispose();
    }
    this.flash.removeFromParent();
    for (const g of this.geos) g.dispose();
    for (const m of this.mats) m.dispose();
    this.chains = [];
    this.shatters = [];
  }
}

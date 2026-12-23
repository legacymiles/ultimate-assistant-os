// ---------------------------------------------------------------------------
// The cast — what flies and lands. One look per CastKind.
//
//   comet    a white-hot head with a long tapering light trail (the reference)
//   raindrop a glass drop that stretches with speed and squashes on landing
//   fireball a burning core with a flame trail and embers, lighting the world
//   person   an articulated figure that falls, flails, tucks and lands — a
//            real body with joints, never a stick figure
//   marble   a glass marble with a glowing core that rolls as it travels
//
// Every body is placed by binary search on its own solved arcs, so it is
// EXACTLY on its landing at its note, and every pose is a function of t.
// ---------------------------------------------------------------------------

import * as THREE from "three";
import type { Arc } from "../../types";
import type { CastFlight, WorldFilm } from "../film";
import type { CastKind } from "../grammar";
import type { Quality } from "../../player";
import { glowTexture, reachOf } from "./kit";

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

// --- trails --------------------------------------------------------------------

class Ribbon {
  readonly mesh: THREE.Mesh;
  private pos: Float32Array;
  private col: Float32Array;
  private p = new THREE.Vector3();
  private q = new THREE.Vector3();
  constructor(
    private n: number,
    private seconds: number,
    private width: number,
    private head: THREE.Color,
    private tail: THREE.Color,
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

  update(arcs: Arc[], t: number, enter: number, cam: THREE.Vector3, fade: number) {
    const c = new THREE.Color();
    const side = new THREE.Vector3();
    const view = new THREE.Vector3();
    for (let i = 0; i < this.n; i += 1) {
      const k = i / (this.n - 1);
      const ti = Math.max(enter, t - k * this.seconds);
      posAt(arcs, ti, this.p);
      posAt(arcs, Math.max(enter, ti - 0.01), this.q);
      const dir = this.p.clone().sub(this.q);
      if (dir.lengthSq() < 1e-10) dir.set(1, 0, 0);
      dir.normalize();
      view.copy(cam).sub(this.p).normalize();
      side.crossVectors(dir, view).normalize();
      const w = this.width * (1 - k) ** 0.7;
      side.multiplyScalar(w);
      this.pos.set([this.p.x + side.x, this.p.y + side.y, this.p.z + side.z], i * 6);
      this.pos.set([this.p.x - side.x, this.p.y - side.y, this.p.z - side.z], i * 6 + 3);
      c.copy(this.head).lerp(this.tail, k).multiplyScalar((1 - k) ** 1.4 * fade * (ti <= enter && i > 0 ? 0 : 1));
      this.col.set([c.r, c.g, c.b], i * 6);
      this.col.set([c.r, c.g, c.b], i * 6 + 3);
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

/** Pose a figure from its motion: falling flails, rising tucks, landing crouches. */
function poseFigure(f: Figure, vel: THREE.Vector3, impact: number, t: number, phase: number) {
  const falling = Math.max(0, Math.min(1, -vel.y / 6));
  const rising = Math.max(0, Math.min(1, vel.y / 6));
  const wob = Math.sin(t * 9 + phase) * 0.25;
  const [lu, lf, ru, rf] = f.arms;
  const [lt, ls, rt, rs] = f.legs;
  // Arms: up and out when falling, tucked when rising, down on landing.
  const armUp = 2.3 * falling + 0.6 * rising - 0.9 * impact;
  lu.rotation.z = -(0.35 + armUp) + wob * falling;
  ru.rotation.z = 0.35 + armUp - wob * falling;
  lu.rotation.x = -0.4 * rising + Math.sin(t * 7 + phase) * 0.35 * falling;
  ru.rotation.x = -0.4 * rising - Math.sin(t * 7 + phase) * 0.35 * falling;
  lf.rotation.z = -0.4 - 0.5 * rising;
  rf.rotation.z = 0.4 + 0.5 * rising;
  // Legs: kick when falling, tuck when rising, bend on landing.
  const tuck = 1.1 * rising + 1.2 * impact;
  lt.rotation.x = -tuck + Math.sin(t * 8 + phase) * 0.45 * falling;
  rt.rotation.x = -tuck - Math.sin(t * 8 + phase) * 0.45 * falling;
  ls.rotation.x = tuck * 1.5 + 0.15;
  rs.rotation.x = tuck * 1.5 + 0.15;
  lt.rotation.z = -0.12 - 0.25 * falling;
  rt.rotation.z = 0.12 + 0.25 * falling;
  f.spine.rotation.x = 0.45 * rising + 0.35 * impact - 0.15 * falling;
  f.hips.position.y = 0.46 - 0.13 * impact - 0.08 * rising;
  f.head.rotation.x = -0.3 * falling;
}

// --- one cast member -------------------------------------------------------------

interface Member {
  flight: CastFlight;
  obj: THREE.Object3D;
  core?: THREE.Mesh;
  glow?: THREE.Sprite;
  figure?: Figure;
  ribbon?: Ribbon;
  light?: THREE.PointLight;
  embers?: THREE.Points;
  emberPos?: Float32Array;
  emberCol?: Float32Array;
  radius: number;
  phase: number;
}

export interface CastKit {
  update(t: number, camera: THREE.Camera, lightScale: number): void;
  dispose(): void;
}

const BASE_R: Record<CastKind, number> = { comet: 0.035, raindrop: 0.09, fireball: 0.13, person: 0.9, marble: 0.11 };

export function buildCast(film: WorldFilm, scene: THREE.Scene, quality: Quality): CastKit {
  const kind = film.concept.cast;
  // The camera backs off when the bodies are spread wide; the bodies grow
  // with it (gently) so they still read as the stars of the shot.
  const grow = Math.sqrt(reachOf(film));
  const R = Object.fromEntries(Object.entries(BASE_R).map(([k, v]) => [k, v * grow])) as Record<CastKind, number>;
  const bag: (THREE.BufferGeometry | THREE.Material)[] = [];
  const members: Member[] = [];
  const trailN = quality === "low" ? 18 : quality === "medium" ? 32 : 48;

  for (const fl of film.flights) {
    const col = new THREE.Color(fl.color);
    const phase = fl.voice * 1.7 + (fl.fan ? 0.5 : 0);
    const fan = !!fl.fan;
    let m: Member;
    if (kind === "person" && !fan) {
      const fig = buildFigure(fl.color, quality);
      fig.root.scale.setScalar(1.7 * grow);
      m = { flight: fl, obj: fig.root, figure: fig, radius: R.person, phase };
    } else if (kind === "raindrop" || (kind === "person" && fan)) {
      const drop = new THREE.Mesh(
        new THREE.SphereGeometry(fan ? 0.05 : R.raindrop, 24, 18),
        new THREE.MeshPhysicalMaterial({ color: col.clone().lerp(new THREE.Color("#ffffff"), 0.55), roughness: 0.03, metalness: 0, transmission: quality === "low" ? 0 : 0.92, thickness: 0.35, ior: 1.33, transparent: quality === "low", opacity: 0.85, envMapIntensity: 1.6, clearcoat: 1 }),
      );
      const g = new THREE.Group();
      g.add(drop);
      m = { flight: fl, obj: g, core: drop, radius: fan ? 0.05 : R.raindrop, phase, ribbon: new Ribbon(Math.round(trailN * 0.4), 0.09, (fan ? 0.025 : 0.05), col.clone().lerp(new THREE.Color("#fff"), 0.6).multiplyScalar(0.6), col.clone().multiplyScalar(0.1)) };
    } else if (kind === "fireball") {
      const r = fan ? 0.07 : R.fireball;
      const g = new THREE.Group();
      const core = new THREE.Mesh(new THREE.SphereGeometry(r * 0.62, 20, 14), new THREE.MeshBasicMaterial({ color: new THREE.Color("#fff1c9").multiplyScalar(1.6), toneMapped: false }));
      const shell = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 16), new THREE.MeshBasicMaterial({ color: col.clone().multiplyScalar(1.1), transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
      g.add(core, shell);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: col.clone().multiplyScalar(0.9), blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
      glow.scale.setScalar(r * 4.5);
      g.add(glow);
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
      m = { flight: fl, obj: g, core, glow, radius: r, phase, embers, emberPos, emberCol, ribbon: new Ribbon(trailN, 0.28, r * 0.5, new THREE.Color("#ffd27a").multiplyScalar(1.1), new THREE.Color("#ff2a00").multiplyScalar(0.25)) };
    } else if (kind === "marble") {
      const r = fan ? 0.06 : R.marble;
      const g = new THREE.Group();
      const glass = new THREE.Mesh(new THREE.SphereGeometry(r, 32, 24), new THREE.MeshPhysicalMaterial({ color: "#ffffff", roughness: 0.02, transmission: quality === "low" ? 0 : 1, thickness: r * 1.6, ior: 1.52, envMapIntensity: 2, clearcoat: 1, transparent: quality === "low", opacity: 0.6, attenuationColor: col, attenuationDistance: r * 3 }));
      const core = new THREE.Mesh(new THREE.TorusKnotGeometry(r * 0.32, r * 0.09, 64, 8, 2, 3), new THREE.MeshBasicMaterial({ color: col.clone().multiplyScalar(2.4), toneMapped: false }));
      g.add(glass, core);
      m = { flight: fl, obj: g, core, radius: r, phase, ribbon: new Ribbon(Math.round(trailN * 0.5), 0.16, r * 0.5, col.clone().multiplyScalar(0.9), col.clone().multiplyScalar(0.05)) };
    } else {
      // comet — the reference: a white-hot head, a long thin trail of the voice's colour.
      const r = fan ? R.comet * 0.7 : R.comet;
      const g = new THREE.Group();
      const core = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color("#fff6e0").multiplyScalar(4), toneMapped: false }));
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: col.clone().multiplyScalar(1.8), blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
      glow.scale.setScalar(r * 6);
      g.add(core, glow);
      m = { flight: fl, obj: g, core, glow, radius: r, phase, ribbon: new Ribbon(trailN, fan ? 0.32 : 0.6, r * 0.6, new THREE.Color("#fff3d6").lerp(col, 0.45).multiplyScalar(1.5), col.clone().multiplyScalar(0.2)) };
    }
    if (!fan) {
      const light = new THREE.PointLight(kind === "fireball" ? "#ff8a3a" : fl.color, 0, kind === "person" ? 3.5 : 3.2, 1.4);
      scene.add(light);
      m.light = light;
    }
    scene.add(m.obj);
    if (m.ribbon) {
      scene.add(m.ribbon.mesh);
      bag.push(m.ribbon.mesh.geometry, m.ribbon.mesh.material as THREE.Material);
    }
    m.obj.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.geometry) bag.push(mesh.geometry);
      const mat = mesh.material as THREE.Material | undefined;
      if (mat) bag.push(mat);
    });
    members.push(m);
  }

  const p = new THREE.Vector3();
  const v = new THREE.Vector3();
  const camPos = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);

  return {
    update(t, camera, lightScale) {
      camera.getWorldPosition(camPos);
      for (const m of members) {
        const fl = m.flight;
        const alive = t >= fl.enterSec && t <= fl.exitSec;
        // Fans fade in on leaving the melody and out after landing.
        const fade = fl.fan ? Math.min(1, (t - fl.enterSec) / 0.12, Math.max(0, 1 - (t - fl.arcs[0].t1) / 0.3)) : Math.min(1, (t - fl.enterSec) / 0.35, (fl.exitSec - t) / 0.6);
        m.obj.visible = alive && fade > 0.01;
        if (m.ribbon) m.ribbon.mesh.visible = m.obj.visible;
        if (m.embers) m.embers.visible = m.obj.visible;
        if (m.light) m.light.visible = m.obj.visible;
        if (!m.obj.visible) continue;
        posAt(fl.arcs, t, p);
        velAt(fl.arcs, t, v);
        const hit = impactAt(fl.arcs, t);
        m.obj.position.copy(p);

        if (m.figure) {
          // Feet on the landing point; face the way it travels.
          m.obj.rotation.set(0, Math.atan2(-v.z, v.x) - Math.PI / 2 + 0, 0);
          m.obj.rotateX(Math.max(-0.5, Math.min(0.5, -v.y * 0.03)));
          poseFigure(m.figure, v, hit, t, m.phase);
        } else if (fl.fan && m.core) {
          m.obj.scale.setScalar(Math.max(0.01, fade));
        } else if (kind === "raindrop" && m.core) {
          const speed = v.length();
          if (speed > 1e-3) m.obj.quaternion.setFromUnitVectors(up, v.clone().normalize());
          const stretch = 1 + Math.min(1.4, speed * 0.05);
          m.core.scale.set(1 + hit * 0.7, stretch * (1 - hit * 0.55), 1 + hit * 0.7);
          m.obj.position.y += m.radius * (stretch - 1) * 0.2 - m.radius * hit * 0.35;
        } else if (kind === "marble" && m.core) {
          m.obj.rotation.set(0, 0, -p.x / Math.max(0.05, m.radius));
          m.obj.position.y += m.radius;
          m.core.rotation.y = t * 2;
        } else if (kind === "fireball") {
          const flick = 1 + Math.sin(t * 31 + m.phase) * 0.06 + Math.sin(t * 17.3) * 0.05;
          m.obj.scale.set(flick * (1 + hit * 0.45), flick * (1 - hit * 0.35), flick * (1 + hit * 0.45));
          m.obj.position.y += m.radius * (1 - hit * 0.35);
          if (m.embers && m.emberPos && m.emberCol) {
            const n = m.emberPos.length / 3;
            for (let i = 0; i < n; i += 1) {
              const age = ((i / n) * 0.7 + t * 1.3 + m.phase) % 0.7;
              const tp = Math.max(fl.enterSec, t - age * 0.5);
              const q = posAt(fl.arcs, tp);
              const h = (i * 92821 + 7) % 1000 / 1000;
              const h2 = (i * 37159 + 3) % 1000 / 1000;
              m.emberPos[i * 3] = q.x + (h - 0.5) * 0.25 * age * 3;
              m.emberPos[i * 3 + 1] = q.y + m.radius + age * 0.9;
              m.emberPos[i * 3 + 2] = q.z + (h2 - 0.5) * 0.25 * age * 3;
              const k = (1 - age / 0.7) ** 1.5 * 1.3;
              m.emberCol[i * 3] = 1 * k;
              m.emberCol[i * 3 + 1] = (0.35 + 0.4 * h) * k;
              m.emberCol[i * 3 + 2] = 0.05 * k;
            }
            const g = m.embers.geometry;
            (g.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
            (g.getAttribute("color") as THREE.BufferAttribute).needsUpdate = true;
          }
        } else if (m.glow) {
          m.glow.scale.setScalar(m.radius * (6 + hit * 10));
        }

        if (m.ribbon) m.ribbon.update(fl.arcs, t, fl.enterSec, camPos, Math.max(0, fade));
        if (m.light) {
          m.light.position.set(p.x, p.y + (kind === "person" ? 0.9 : 0.12 + m.radius), p.z);
          const base = kind === "fireball" ? 1.5 : kind === "person" ? 1.2 : 1.6;
          m.light.intensity = lightScale * (base + hit * 3.5) * Math.max(0, fade);
        }
      }
    },
    dispose() {
      for (const m of members) {
        m.obj.removeFromParent();
        m.ribbon?.mesh.removeFromParent();
        m.embers?.removeFromParent();
        m.light?.removeFromParent();
        m.light?.dispose();
      }
      for (const d of new Set(bag)) d.dispose();
    },
  };
}

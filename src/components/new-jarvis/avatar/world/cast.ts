// ---------------------------------------------------------------------------
// The miniature cast: performers the agent directs, a crew that works, robots,
// birds overhead, fish, drifting sparks. A handful of small figures sharing
// one geometry and one material each — they are extras, not stars. When the
// agent directs them they answer: a dance swells, the crew hurries.
// ---------------------------------------------------------------------------

import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { CastKind, CastMood } from "@/lib/new-jarvis/world/types";

interface Member {
  obj: THREE.Object3D;
  home: THREE.Vector3;
  phase: number;
  speed: number;
  wings?: [THREE.Object3D, THREE.Object3D];
}

function figureGeometry(kind: CastKind): THREE.BufferGeometry {
  if (kind === "robot") {
    const body = new THREE.BoxGeometry(0.16, 0.2, 0.12);
    body.translate(0, 0.18, 0);
    const head = new THREE.BoxGeometry(0.12, 0.1, 0.11);
    head.translate(0, 0.35, 0);
    const legs = new THREE.BoxGeometry(0.14, 0.08, 0.08);
    legs.translate(0, 0.04, 0);
    return mergeGeometries([body.toNonIndexed(), head.toNonIndexed(), legs.toNonIndexed()])!;
  }
  if (kind === "fish") {
    const body = new THREE.SphereGeometry(0.1, 12, 8);
    body.scale(1, 0.55, 2);
    const tail = new THREE.ConeGeometry(0.07, 0.12, 4);
    tail.rotateX(Math.PI / 2);
    tail.translate(0, 0, -0.24);
    return mergeGeometries([body.toNonIndexed(), tail.toNonIndexed()])!;
  }
  if (kind === "spark") return new THREE.IcosahedronGeometry(0.06, 1);
  // performer / crew: a little mannequin — capsule body, round head.
  const body = new THREE.CapsuleGeometry(0.065, 0.16, 4, 10);
  body.translate(0, 0.17, 0);
  const head = new THREE.SphereGeometry(0.065, 14, 10);
  head.translate(0, 0.36, 0);
  const parts = [body.toNonIndexed(), head.toNonIndexed()];
  if (kind === "crew") {
    const hat = new THREE.CylinderGeometry(0.075, 0.08, 0.04, 14);
    hat.translate(0, 0.42, 0);
    parts.push(hat.toNonIndexed());
  }
  return mergeGeometries(parts)!;
}

export class Cast {
  root = new THREE.Group();
  private members: Member[] = [];
  private geo: THREE.BufferGeometry | null = null;
  private wingGeo: THREE.BufferGeometry | null = null;
  private mat: THREE.MeshStandardMaterial | null = null;
  private kind: CastKind | null = null;
  private mood: CastMood = "watch";
  private fade = 0;
  private target = 0;
  private excite = 0;
  private next: { kind: CastKind; count: number; mood: CastMood; colour: THREE.Color; centre: THREE.Vector3; radius: number } | null = null;

  /** Ask for a new cast (or none). The old one bows out first. */
  set(cast: { kind: CastKind; count: number; mood: CastMood } | null, colour: THREE.Color, centre: THREE.Vector3, radius: number) {
    this.next = cast ? { ...cast, colour: colour.clone(), centre: centre.clone(), radius } : null;
    this.target = 0;
    if (!this.members.length) this.swap();
  }

  /** The agent directs them: a moment of extra energy. */
  cue() {
    this.excite = 1;
  }

  /** Where they are gathered (for the agent to face). */
  centre(out: THREE.Vector3): THREE.Vector3 | null {
    if (!this.members.length) return null;
    out.set(0, 0, 0);
    for (const m of this.members) out.add(m.obj.position);
    return out.multiplyScalar(1 / this.members.length);
  }

  private clear() {
    for (const m of this.members) this.root.remove(m.obj);
    this.members = [];
    this.geo?.dispose();
    this.wingGeo?.dispose();
    this.mat?.dispose();
    this.geo = this.wingGeo = null;
    this.mat = null;
  }

  private swap() {
    this.clear();
    const n = this.next;
    this.next = null;
    this.kind = n?.kind ?? null;
    if (!n) return;
    this.mood = n.mood;
    this.mat = new THREE.MeshStandardMaterial({
      color: n.kind === "robot" ? new THREE.Color("#c9d3df") : n.colour,
      roughness: n.kind === "robot" ? 0.3 : 0.55,
      metalness: n.kind === "robot" ? 0.8 : 0.05,
      emissive: n.kind === "spark" ? n.colour : new THREE.Color(0, 0, 0),
      emissiveIntensity: n.kind === "spark" ? 2.4 : 1,
    });
    if (n.kind === "bird") {
      this.wingGeo = new THREE.PlaneGeometry(0.22, 0.08);
      this.wingGeo.translate(0.11, 0, 0);
      this.mat.side = THREE.DoubleSide;
    } else {
      this.geo = figureGeometry(n.kind);
    }
    for (let i = 0; i < n.count; i += 1) {
      const a = (i / n.count) * Math.PI * 1.4 - Math.PI * 0.7 + (Math.random() - 0.5) * 0.3;
      const r = n.radius * (0.8 + Math.random() * 0.4);
      const home = new THREE.Vector3(n.centre.x + Math.sin(a) * r, n.centre.y, n.centre.z + Math.cos(a) * r);
      let obj: THREE.Object3D;
      let wings: Member["wings"];
      if (n.kind === "bird") {
        const g = new THREE.Group();
        const l = new THREE.Mesh(this.wingGeo!, this.mat);
        const rr = new THREE.Mesh(this.wingGeo!, this.mat);
        rr.scale.x = -1;
        g.add(l, rr);
        wings = [l, rr];
        obj = g;
      } else {
        const m = new THREE.Mesh(this.geo!, this.mat);
        m.castShadow = n.kind !== "spark";
        obj = m;
      }
      obj.position.copy(home);
      this.root.add(obj);
      this.members.push({ obj, home, phase: Math.random() * Math.PI * 2, speed: 0.7 + Math.random() * 0.6, wings });
    }
    this.target = 1;
    this.fade = 0;
  }

  update(t: number, dt: number, agent: THREE.Vector3, groundAt: (x: number, z: number) => number, reduced: boolean) {
    this.fade += (this.target - this.fade) * (1 - Math.exp(-dt * 2.5));
    if (this.target === 0 && this.fade < 0.02 && (this.members.length || this.next)) {
      this.swap();
    }
    this.excite = Math.max(0, this.excite - dt * 0.35);
    const energy = (reduced ? 0.3 : 1) * (1 + this.excite * 1.5);
    const s = Math.max(0.0001, this.fade);
    for (const m of this.members) {
      const o = m.obj;
      const ph = t * m.speed + m.phase;
      o.scale.setScalar(s);
      switch (this.kind) {
        case "bird": {
          const r = 4 + Math.sin(m.phase) * 1.5;
          o.position.set(m.home.x * 0.2 + Math.cos(ph * 0.4) * r, 4 + Math.sin(ph * 0.7) * 0.8 + m.phase * 0.3, m.home.z * 0.2 + Math.sin(ph * 0.4) * r);
          o.rotation.y = -ph * 0.4;
          const flap = Math.sin(t * 12 * m.speed) * 0.7;
          if (m.wings) {
            m.wings[0].rotation.z = flap;
            m.wings[1].rotation.z = -flap;
          }
          break;
        }
        case "fish":
          o.position.set(m.home.x + Math.cos(ph * 0.5) * 2, 1 + Math.sin(ph) * 0.4 + m.phase * 0.2, m.home.z + Math.sin(ph * 0.5) * 2);
          o.rotation.y = -ph * 0.5 + Math.PI / 2;
          break;
        case "spark":
          o.position.set(m.home.x + Math.sin(ph * 0.6) * 1.2, 0.8 + Math.sin(ph * 0.9) * 0.6 + m.phase * 0.2, m.home.z + Math.cos(ph * 0.5) * 1.2);
          break;
        default: {
          const g = groundAt(o.position.x, o.position.z);
          if (this.mood === "dance") {
            o.position.set(m.home.x, g + Math.abs(Math.sin(ph * 3 * energy)) * 0.06 * energy, m.home.z);
            o.rotation.y = Math.sin(ph * 1.5) * 1.2 * energy;
            o.rotation.z = Math.sin(ph * 3 * energy) * 0.15;
          } else if (this.mood === "work" || this.mood === "walk") {
            const k = Math.sin(ph * 0.35 * energy);
            o.position.set(m.home.x + k * 0.9, g + Math.abs(Math.sin(ph * 6)) * 0.02, m.home.z + Math.cos(ph * 0.35) * 0.5);
            o.rotation.y = Math.cos(ph * 0.35 * energy) > 0 ? Math.PI / 2 : -Math.PI / 2;
          } else {
            // watch: face the agent, shuffle a little
            o.position.set(m.home.x, g, m.home.z);
            o.rotation.y = Math.atan2(agent.x - o.position.x, agent.z - o.position.z) + Math.sin(ph * 0.3) * 0.15;
          }
        }
      }
    }
  }

  dispose() {
    this.clear();
  }
}

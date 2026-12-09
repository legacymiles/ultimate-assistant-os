// ---------------------------------------------------------------------------
// The camera operator. Frames the agent and what it is working on together,
// in one of the director's moves (orbit, dolly, crane, track, low hero shot,
// top-down miniature, handheld, slow push-in), moves in close when it talks
// or listens, and makes every scene change a move rather than a cut: a crane
// up and over, a dolly through the fog, a spin round.
// ---------------------------------------------------------------------------

import * as THREE from "three";
import type { CameraMode, TransitionKind } from "@/lib/new-jarvis/world/types";

/** Something solid in the world, as an upright cylinder: the camera never sits in one or looks through one. */
export interface Obstacle {
  x: number;
  z: number;
  r: number;
  base: number;
  h: number;
}

export interface Shot {
  actor: THREE.Vector3;
  /** What the agent is engaged with (or the agent itself). */
  focus: THREE.Vector3;
  /** Height of what is in focus, so giant things fit. */
  focusSize: number;
  actorYaw: number;
  /** 0–1: come in close (talking, listening). */
  close: number;
  aspect: number;
  pointer: { x: number; y: number };
  obstacles: readonly Obstacle[];
}

const OFFSETS = [0, 0.45, -0.45, 0.9, -0.9, 1.35, -1.35, 1.8, -1.8, 2.4, -2.4, Math.PI];

export class CameraRig {
  mode: CameraMode = "orbit";
  readonly look = new THREE.Vector3(0, 0.6, 0);
  private pos = new THREE.Vector3(0, 2, 6);
  private want = new THREE.Vector3();
  private wantLook = new THREE.Vector3();
  private mid = new THREE.Vector3();
  private swoop = 0;
  private transition: TransitionKind = "morph";
  private sceneAge = 0;
  private first = true;
  /** Swing round whatever is in the way: the wanted and the eased angle offset. */
  private wantOff = 0;
  private angOff = 0;
  private lift = 0;
  private recheck = 0;
  private readonly head = new THREE.Vector3();
  private readonly probe = new THREE.PerspectiveCamera();
  private readonly pv = new THREE.Vector3();

  /** A new scene: start its move. */
  cut(mode: CameraMode, transition: TransitionKind, instant: boolean) {
    this.mode = mode;
    this.transition = transition;
    this.sceneAge = 0;
    this.swoop = instant ? 0 : 1;
  }

  /** Where the focus point is, for depth of field. */
  focusDistance(cam: THREE.Camera): number {
    return cam.position.distanceTo(this.look);
  }

  update(cam: THREE.PerspectiveCamera, t: number, dt: number, s: Shot, groundAt: (x: number, z: number) => number, reduced: boolean) {
    this.sceneAge += dt;
    this.swoop = Math.max(0, this.swoop - dt / 3.2);
    const sw = this.swoop * this.swoop * (3 - 2 * this.swoop);

    // The agent is the star: the shot leans its way, and giant things are framed around it.
    this.mid.lerpVectors(s.actor, s.focus, 0.3);
    const span = s.actor.distanceTo(s.focus);
    let dist = THREE.MathUtils.clamp(2.4 + span * 0.85 + s.focusSize * 0.32, 2.4, 10);
    if (s.aspect < 1) dist *= 1.25;
    dist *= 1 - s.close * 0.42;
    const slow = reduced ? 0.25 : 1;
    let ang = 0.3;
    let h = 0.75 + dist * 0.28;
    let lookLift = Math.min(0.9, s.focusSize * 0.14);

    switch (this.mode) {
      case "orbit":
        ang = 0.25 + Math.sin(t * 0.05 * slow) * 0.85;
        break;
      case "dolly":
        ang = 0.4 + Math.sin(t * 0.04 * slow) * 0.3;
        dist *= 1 + Math.sin(t * 0.09 * slow) * 0.18;
        break;
      case "crane":
        ang = 0.15 + Math.sin(t * 0.035 * slow) * 0.5;
        h = 0.5 + (0.5 + 0.5 * Math.sin(t * 0.07 * slow)) * dist * 0.85;
        break;
      case "track":
        ang = s.actorYaw + Math.PI * 0.78;
        h = 0.6 + dist * 0.2;
        break;
      case "low-hero":
        ang = 0.32 + Math.sin(t * 0.04 * slow) * 0.35;
        h = 0.16;
        lookLift = Math.min(2.2, s.focusSize * 0.35);
        dist *= 0.92;
        break;
      case "top-down":
        ang = 0.2 + Math.sin(t * 0.03 * slow) * 0.4;
        h = dist * 1.25;
        dist *= 0.62;
        lookLift = 0;
        break;
      case "handheld":
        ang = 0.35 + Math.sin(t * 0.05 * slow) * 0.5;
        break;
      case "push-in":
        ang = 0.22 + Math.sin(t * 0.03 * slow) * 0.2;
        dist *= 1.3 - Math.min(0.4, this.sceneAge * 0.012);
        break;
    }
    // Close-ups sit at the agent's eye line.
    h = THREE.MathUtils.lerp(h, 0.42, s.close * 0.75);

    // The scene-change move.
    if (sw > 0) {
      switch (this.transition) {
        case "crane":
          h += sw * 7;
          dist += sw * 5;
          break;
        case "dolly-through":
          dist += sw * 9;
          h += sw * 1.2;
          break;
        case "spin":
          ang += sw * Math.PI * 1.2;
          dist += sw * 2;
          break;
        case "fog":
          dist += sw * 3;
          h += sw * 2;
          break;
        default:
          dist += sw * 2.5;
          h += sw * 2.5;
      }
    }

    ang += s.pointer.x * 0.12;
    h += s.pointer.y * 0.25;

    // Never inside a prop, never looking at the agent through one: a few times a second,
    // find the nearest clear angle round it (keeping the current one while it stays clear).
    this.head.set(s.actor.x, s.actor.y + 0.35, s.actor.z);
    this.recheck -= dt;
    if (this.recheck <= 0) {
      this.recheck = 0.35;
      const y = this.mid.y + h;
      const clear = (off: number) => {
        const a = ang + off;
        return this.clear(this.mid.x + Math.sin(a) * dist, y, this.mid.z + Math.cos(a) * dist, s.obstacles);
      };
      if (!clear(this.wantOff)) {
        const found = OFFSETS.find(clear);
        this.wantOff = found ?? this.wantOff;
        this.lift = found === undefined ? 1 : 0;
      } else {
        this.lift = 0;
      }
    }
    const k = 1 - Math.exp(-dt * (reduced ? 0.8 : 1.4));
    this.angOff += (this.wantOff - this.angOff) * k;
    ang += this.angOff;
    // Boxed in on every side: crane up over the tallest thing near.
    if (this.lift > 0) {
      let top = 0;
      for (const o of s.obstacles) if (Math.hypot(o.x - this.mid.x, o.z - this.mid.z) < dist + o.r) top = Math.max(top, o.base + o.h);
      h = Math.max(h, top - this.mid.y + 0.6);
    }

    this.want.set(this.mid.x + Math.sin(ang) * dist, this.mid.y + h, this.mid.z + Math.cos(ang) * dist);
    if (this.mode === "handheld" && !reduced) {
      this.want.x += Math.sin(t * 1.7) * 0.03 + Math.sin(t * 2.9) * 0.015;
      this.want.y += Math.sin(t * 2.3) * 0.025;
    }
    const floor = groundAt(this.want.x, this.want.z) + 0.14;
    if (this.want.y < floor) this.want.y = floor;
    this.wantLook.set(this.mid.x, this.mid.y + 0.35 + lookLift * (1 - s.close), this.mid.z);

    // Keep the agent in frame: if the wanted view would lose it, lean the look its way.
    this.probe.fov = cam.fov;
    this.probe.aspect = cam.aspect;
    this.probe.near = cam.near;
    this.probe.far = cam.far;
    this.probe.updateProjectionMatrix();
    for (let i = 0; i < 4; i += 1) {
      this.probe.position.copy(this.want);
      this.probe.lookAt(this.wantLook);
      this.probe.updateMatrixWorld();
      this.pv.copy(this.head).project(this.probe);
      if (this.pv.z < 1 && Math.abs(this.pv.x) < 0.7 && this.pv.y > -0.55 && this.pv.y < 0.75) break;
      this.wantLook.lerp(this.head, 0.4);
    }

    if (this.first) {
      this.pos.copy(this.want);
      this.look.copy(this.wantLook);
      this.first = false;
    }
    const kp = 1 - Math.exp(-dt * (sw > 0 ? 2.2 : 1.5));
    const kl = 1 - Math.exp(-dt * 2.6);
    this.pos.lerp(this.want, kp);
    this.look.lerp(this.wantLook, kl);
    cam.position.copy(this.pos);
    cam.lookAt(this.look);
  }

  /** Is a camera at (x, y, z) outside every prop, with a clear line to the agent? */
  private clear(x: number, y: number, z: number, obs: readonly Obstacle[]): boolean {
    const hx = this.head.x;
    const hz = this.head.z;
    const dx = hx - x;
    const dz = hz - z;
    const len2 = dx * dx + dz * dz || 1;
    for (const o of obs) {
      const top = o.base + o.h;
      if (Math.hypot(x - o.x, z - o.z) < o.r + 0.35 && y < top + 0.25) return false;
      // Closest point of the sight line to the prop, short of the agent itself.
      const t = Math.max(0, Math.min(1, ((o.x - x) * dx + (o.z - z) * dz) / len2));
      if (t < 0.04 || t > 0.9) continue;
      const px = x + dx * t;
      const pz = z + dz * t;
      const lineY = y + (this.head.y - y) * t;
      if (Math.hypot(px - o.x, pz - o.z) < o.r * 0.8 && lineY < top && lineY > o.base - 0.2) return false;
    }
    return true;
  }
}

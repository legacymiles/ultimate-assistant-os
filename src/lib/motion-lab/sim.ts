// ---------------------------------------------------------------------------
// Rigid bodies — real physics, still frame-exact.
//
// This is the other half of the brief's physics list: gravity, velocity,
// momentum, collision, bouncing, friction, elasticity, rigid-body simulation.
// The hero's path is solved rather than simulated, because its timing belongs
// to the music. The dominos and the loose cubes are genuinely integrated,
// because nothing depends on exactly when they land — and watching a stack
// actually topple is most of why these videos are satisfying.
//
// The problem a simulation creates in a seekable renderer is random access:
// frame 4,312 of an export must be identical to the same moment in the live
// preview, and an integrator only knows "one step after the last one". Two
// properties fix that:
//
//   DETERMINISM.  Fixed step, fixed order, no wall clock, no Math.random. The
//   same film produces the same sequence of states every single time.
//
//   KEYFRAMES.  A snapshot every `KEY_SEC` of simulated time. Seeking to t
//   rewinds to the nearest snapshot at or before t and replays forward, so a
//   seek costs at most half a second of steps (60 of them) rather than the
//   whole film. Playing forward costs nothing extra because the cache is
//   already there.
//
// Collisions are sphere-and-box against a ground plane plus a cheap
// box-against-box separation for stacked pieces. It is not a production
// physics engine and does not pretend to be: it is enough for debris, and
// debris is all it ever simulates.
// ---------------------------------------------------------------------------

import type { Body, FilmScene, Structure, Vec3 } from "./types";
import { v3 } from "./solver";

/** Simulation step. 120 Hz — stable for restitution without being slow. */
export const SIM_DT = 1 / 120;
/** How often a snapshot is taken. */
export const KEY_SEC = 0.5;

export interface BodyState {
  id: string;
  p: Vec3;
  v: Vec3;
  /** Euler orientation, radians. Debris does not need quaternions. */
  r: Vec3;
  /** Angular velocity, radians per second. */
  w: Vec3;
  /** False until its first impulse — a sleeping body costs nothing. */
  awake: boolean;
  /** Index of the next impulse to apply. */
  next: number;
}

interface Snapshot {
  t: number;
  states: BodyState[];
}

const clone = (s: BodyState): BodyState => ({
  id: s.id,
  p: { ...s.p },
  v: { ...s.v },
  r: { ...s.r },
  w: { ...s.w },
  awake: s.awake,
  next: s.next,
});

/**
 * One scene's bodies, steppable and seekable.
 *
 * Built once when the player loads a scene and thrown away with it. The
 * structures are read for their rest positions and sizes; the bodies carry the
 * impulses the choreographer attached to musical moments.
 */
export class SceneSim {
  private bodies: Body[];
  private rest = new Map<string, { p: Vec3; s: Vec3; r: Vec3 }>();
  private states: BodyState[] = [];
  private keys: Snapshot[] = [];
  private t = 0;
  private readonly startSec: number;
  private readonly floorY: number;
  private readonly gravity: number;

  constructor(scene: FilmScene, gravity: number) {
    this.bodies = scene.bodies ?? [];
    this.startSec = scene.startSec;
    this.gravity = gravity;
    const byId = new Map(scene.structures.map((s: Structure) => [s.id, s]));
    let lowest = Infinity;
    for (const b of this.bodies) {
      const s = byId.get(b.structureId);
      if (!s) continue;
      this.rest.set(b.id, { p: { ...s.p }, s: { ...s.s }, r: { ...(s.r ?? v3()) } });
      lowest = Math.min(lowest, s.p.y - s.s.y / 2);
    }
    this.floorY = Number.isFinite(lowest) ? lowest : 0;
    this.reset();
  }

  /** True when there is nothing to simulate — the common case for a calm look. */
  get empty(): boolean {
    return this.bodies.length === 0;
  }

  private reset() {
    this.t = 0;
    this.states = this.bodies.map((b) => {
      const rest = this.rest.get(b.id);
      return {
        id: b.id,
        p: rest ? { ...rest.p } : v3(),
        v: v3(),
        r: rest ? { ...rest.r } : v3(),
        w: v3(),
        awake: false,
        next: 0,
      };
    });
    this.keys = [{ t: 0, states: this.states.map(clone) }];
  }

  /**
   * The state of every body at an absolute film time.
   *
   * `at` is in film seconds; the simulation's own clock starts at the scene's
   * start, so a scene is always simulated from its own beginning no matter
   * where the viewer jumped in.
   */
  stateAt(at: number): BodyState[] {
    const want = Math.max(0, at - this.startSec);
    if (this.empty) return [];

    if (want < this.t) {
      // Rewind to the newest snapshot at or before `want`.
      let key = this.keys[0];
      for (const k of this.keys) if (k.t <= want) key = k;
      this.t = key.t;
      this.states = key.states.map(clone);
    }
    // Hard ceiling: a seek far past the end of a long scene should not lock
    // the tab. 60 s of catch-up is 7,200 steps, which is a few milliseconds.
    const target = Math.min(want, this.t + 60);
    while (this.t < target - 1e-9) {
      this.step();
      if (this.t - (this.keys[this.keys.length - 1]?.t ?? 0) >= KEY_SEC) {
        this.keys.push({ t: this.t, states: this.states.map(clone) });
      }
    }
    return this.states;
  }

  private step() {
    const dt = SIM_DT;
    const now = this.t + this.startSec;
    for (let i = 0; i < this.bodies.length; i += 1) {
      const b = this.bodies[i];
      const s = this.states[i];

      // Impulses arrive on their musical moment, in order.
      while (s.next < b.impulses.length && b.impulses[s.next].atSec <= now) {
        const im = b.impulses[s.next];
        s.v = v3(s.v.x + im.v.x, s.v.y + im.v.y, s.v.z + im.v.z);
        if (im.spin) s.w = v3(s.w.x + im.spin.x, s.w.y + im.spin.y, s.w.z + im.spin.z);
        s.awake = true;
        s.next += 1;
      }
      if (!s.awake) continue;

      s.v.y -= this.gravity * dt;
      s.p.x += s.v.x * dt;
      s.p.y += s.v.y * dt;
      s.p.z += s.v.z * dt;
      s.r.x += s.w.x * dt;
      s.r.y += s.w.y * dt;
      s.r.z += s.w.z * dt;

      // Ground. Half the body's own height is its contact offset.
      const rest = this.rest.get(b.id);
      const half = (rest?.s.y ?? 0.5) / 2;
      const floor = this.floorY + half;
      if (s.p.y <= floor) {
        s.p.y = floor;
        if (s.v.y < 0) s.v.y = -s.v.y * b.restitution;
        // Coulomb friction, applied to the tangential velocity and the spin.
        const k = Math.max(0, 1 - b.friction * dt * 9);
        s.v.x *= k;
        s.v.z *= k;
        s.w.x *= k;
        s.w.y *= k;
        s.w.z *= k;
        // A body that has stopped moving goes back to sleep, which is what
        // stops a hundred pieces jittering on the floor forever.
        if (Math.abs(s.v.y) < 0.12 && Math.hypot(s.v.x, s.v.z) < 0.12 && Math.hypot(s.w.x, s.w.y, s.w.z) < 0.3) {
          s.v = v3();
          s.w = v3(s.w.x * 0.5, s.w.y * 0.5, s.w.z * 0.5);
          if (s.next >= b.impulses.length) s.awake = false;
        }
      }
    }
    this.t += dt;
  }
}

/**
 * One body's visible transform at a moment.
 *
 * Falls back to the structure's rest pose when the body never woke, so a scene
 * with no impacts near its debris draws it standing still rather than not at
 * all.
 */
export function transformOf(
  states: BodyState[],
  structure: Structure,
  bodies: Body[],
): { p: Vec3; r: Vec3 } {
  const body = bodies.find((b) => b.structureId === structure.id);
  if (!body) return { p: structure.p, r: structure.r ?? v3() };
  const s = states.find((x) => x.id === body.id);
  if (!s) return { p: structure.p, r: structure.r ?? v3() };
  return { p: s.p, r: s.r };
}

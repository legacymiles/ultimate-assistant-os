// ---------------------------------------------------------------------------
// The world engine — performs a SceneSpec around the existing agent.
//
// The agent itself (the face, the morphing body, the voice-driven mouth) is
// still AvatarScene's Rig: this engine only MOVES it. It owns everything
// around it: the environment, the giant objects and props, the cast, the
// effects, the camera, and the agent's two floating hands and its tools.
//
// What the agent does comes from two places, in this order:
//   1. what Jarvis is really doing (the activity): building → it assembles
//      the centrepiece, researching → it examines things with a magnifier,
//      debugging → it repairs the broken piece, waiting → it sits and waits;
//      listening and speaking → it turns to you. "Completed" (only from a turn
//      that really finished) is the one thing that makes it celebrate.
//   2. otherwise, the scene's own beats — the little story the director wrote
//      (walk to the camera, operate it, direct the dancers, climb the reel…)
//      with small unprompted moments in between.
// ---------------------------------------------------------------------------

import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { ActionKind, ActivityState, ObjectSpec, SceneSpec } from "@/lib/new-jarvis/world/types";
import { worldStore } from "@/lib/new-jarvis/world/store";
import { CameraRig, type Obstacle } from "./camera";
import { Cast } from "./cast";
import { Environment, heightOf } from "./environment";
import { Fx } from "./fx";
import { build } from "./kit";
import { canvasTexture, damp, glass, glow, metal, rng, std } from "./kit/materials";
import type { KitContext, KitObject, Quality } from "./kit/types";

/** World units: the agent's head is 2·ACTOR across. */
export const ACTOR = 0.38;
const HOVER = 0.42;

/** Shared with the Rig: how the head should turn, squash and whether it is "on stage". */
export interface ActorLink {
  active: boolean;
  lookYaw: number;
  lookPitch: number;
  squash: number;
  /** Taps on the stage so far. */
  pokes: number;
}

export interface FrameInputs {
  voice: string;
  busy: boolean;
  audio: number;
  pointer: { x: number; y: number };
  primary: THREE.Color;
  secondary: THREE.Color;
  aspect: number;
}

interface Placed {
  id: string;
  spec: ObjectSpec;
  kit: KitObject;
  group: THREE.Group;
  pos: THREE.Vector3;
  yaw: number;
  scale: number;
  appear: number;
  delay: number;
  leaving: boolean;
  focus: number;
  nudge: THREE.Vector3;
  prop: boolean;
}

type TaskKind = ActionKind | "pace" | "idle" | "survey";
interface Task {
  act: TaskKind;
  target: Placed | null;
  to: "camera" | "cast" | null;
  dur: number;
  leg: number;
  t: number;
  /** carry: where it goes after picking up. */
  then?: Placed | null;
  tick: number;
}

const WORK: ActivityState[] = ["coding", "editing", "creating"];

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

function blobTexture(): THREE.Texture {
  return canvasTexture(64, 64, (g) => {
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, "rgba(0,0,0,0.55)");
    r.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
  });
}

// --- the agent's hands and tools -----------------------------------------------

class Hands {
  group = new THREE.Group();
  hands: THREE.Group[] = [];
  pos = [new THREE.Vector3(), new THREE.Vector3()];
  want = [new THREE.Vector3(), new THREE.Vector3()];
  private arms: THREE.Line[] = [];
  private armPts: Float32Array[] = [];
  private mat: THREE.MeshPhysicalMaterial;
  private armMat: THREE.LineBasicMaterial;
  tools: Record<"magnifier" | "wrench" | "baton" | "brick", THREE.Group> = {} as Record<"magnifier" | "wrench" | "baton" | "brick", THREE.Group>;
  private toolScale: Record<string, number> = {};
  tool: keyof Hands["tools"] | null = null;
  private first = true;

  constructor() {
    this.mat = new THREE.MeshPhysicalMaterial({ color: 0x47e8ff, emissive: 0x47e8ff, emissiveIntensity: 0.55, roughness: 0.22, metalness: 0.1, clearcoat: 1, transparent: true, opacity: 0.94 });
    this.armMat = new THREE.LineBasicMaterial({ color: 0x47e8ff, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false });
    const palm = new THREE.SphereGeometry(1, 20, 14);
    const thumb = new THREE.SphereGeometry(1, 12, 10);
    for (let i = 0; i < 2; i += 1) {
      const h = new THREE.Group();
      const p = new THREE.Mesh(palm, this.mat);
      p.scale.set(0.05, 0.06, 0.035);
      p.castShadow = true;
      const th = new THREE.Mesh(thumb, this.mat);
      th.scale.set(0.02, 0.032, 0.02);
      th.position.set(i === 0 ? 0.045 : -0.045, 0.01, 0.012);
      th.rotation.z = i === 0 ? -0.6 : 0.6;
      h.add(p, th);
      this.group.add(h);
      this.hands.push(h);
      const pts = new Float32Array(10 * 3);
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(pts, 3));
      const line = new THREE.Line(g, this.armMat);
      line.frustumCulled = false;
      this.group.add(line);
      this.arms.push(line);
      this.armPts.push(pts);
    }
    // Tools, held in the right hand.
    const mag = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.009, 12, 40), metal("#d9b36a", 0.25));
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.066, 32), glass("#cfefff", 0.35));
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.012, 0.11, 12), std("#3a2a1c", { rough: 0.5 }));
    handle.position.y = -0.125;
    ring.position.y = lens.position.y = 0;
    mag.add(ring, lens, handle);
    mag.position.set(0, 0.12, 0.02);
    const wrench = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.16, 0.01), metal("#b8c2cc", 0.3));
    const jaw = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.009, 8, 20, Math.PI * 1.5), metal("#b8c2cc", 0.3));
    jaw.position.y = 0.09;
    wrench.add(shaft, jaw);
    wrench.position.set(0, 0.06, 0.02);
    const baton = new THREE.Group();
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.007, 0.2, 8), std("#f4efe6", { rough: 0.4 }));
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.012, 10, 8), glow("#ffe9b0", 3));
    tip.position.y = 0.1;
    baton.add(stick, tip);
    baton.position.set(0, 0.08, 0.02);
    baton.rotation.x = -0.5;
    const brick = new THREE.Group();
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 0.12), glow("#47e8ff", 1.6));
    brick.add(b);
    brick.position.set(0.05, 0.02, 0.06);
    this.tools = { magnifier: mag, wrench, baton, brick };
    for (const [k, g] of Object.entries(this.tools)) {
      g.scale.setScalar(0.0001);
      this.toolScale[k] = 0;
      this.hands[0].add(g);
    }
  }

  colour(c: THREE.Color) {
    this.mat.color.copy(c);
    this.mat.emissive.copy(c);
    this.armMat.color.copy(c);
    const brick = this.tools.brick.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
    brick.material.emissive.copy(c);
  }

  update(dt: number, agent: THREE.Vector3, yaw: number) {
    const k = 1 - Math.exp(-dt * 14);
    for (let i = 0; i < 2; i += 1) {
      if (this.first) this.pos[i].copy(this.want[i]);
      this.pos[i].lerp(this.want[i], k);
      const h = this.hands[i];
      h.position.copy(this.pos[i]);
      h.rotation.set(0, yaw, i === 0 ? -0.2 : 0.2);
      // A glowing tether from the shoulder, sagging a little.
      const side = i === 0 ? 1 : -1;
      const sx = agent.x + Math.cos(yaw) * 0.2 * side;
      const sz = agent.z - Math.sin(yaw) * 0.2 * side;
      const sy = agent.y - 0.1;
      const pts = this.armPts[i];
      const ex = this.pos[i].x;
      const ey = this.pos[i].y;
      const ez = this.pos[i].z;
      for (let j = 0; j < 10; j += 1) {
        const u = j / 9;
        pts[j * 3] = sx + (ex - sx) * u;
        pts[j * 3 + 1] = sy + (ey - sy) * u - Math.sin(u * Math.PI) * 0.05;
        pts[j * 3 + 2] = sz + (ez - sz) * u;
      }
      (this.arms[i].geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }
    this.first = false;
    for (const [name, g] of Object.entries(this.tools)) {
      const want = this.tool === name ? 1 : 0;
      this.toolScale[name] = damp(this.toolScale[name], want, 10, dt);
      g.scale.setScalar(Math.max(0.0001, this.toolScale[name]));
      g.visible = this.toolScale[name] > 0.01;
    }
  }

  dispose() {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
      for (const x of mats) (x as THREE.Material).dispose();
    });
  }
}

// --- the engine -----------------------------------------------------------------

export class WorldEngine {
  readonly root = new THREE.Group();
  private env: Environment;
  private fx = new Fx();
  private cast = new Cast();
  private cam = new CameraRig();
  private hands = new Hands();
  private blob: THREE.Mesh;
  private placed = new Map<string, Placed>();
  private props: Placed[] = [];
  private leaving: Placed[] = [];
  private scene: SceneSpec | null = null;
  private version = -1;
  private quality: Quality;
  private reduced: boolean;
  private three: THREE.Scene;
  private envMap: THREE.Texture | null = null;
  private saved: { bg: THREE.Scene["background"]; fog: THREE.Scene["fog"]; env: THREE.Scene["environment"] };

  // the agent
  private actor: THREE.Object3D | null = null;
  private link: ActorLink;
  readonly agent = new THREE.Vector3(0, HOVER, 1.4);
  private yaw = Math.PI;
  private gait = 0;
  private moving = 0;
  private lift = 0;
  private sitting = 0;
  private task: Task | null = null;
  private beat = 0;
  private lastActivity: ActivityState = "idle";
  private celebrated = 0;
  private faulted = 0;
  private fault = 0;
  private progress = 0.35;
  private bonus = 0;
  private hover: Placed | null = null;
  private home = new THREE.Vector3(0, 0, 1.4);
  private palette = { key: new THREE.Color(), accent: new THREE.Color(), glow: new THREE.Color() };
  private primary = new THREE.Color("#47e8ff");
  private camPos = new THREE.Vector3(0, 2, 8);
  private closeness = 0;
  private lastStore: ActivityState = "idle";
  private seenPokes = 0;

  // scratch
  private v1 = new THREE.Vector3();
  private v2 = new THREE.Vector3();
  private v3 = new THREE.Vector3();
  private look = new THREE.Vector3();
  private focusPt = new THREE.Vector3();
  private ctx: KitContext = { t: 0, dt: 0, activity: "idle", focus: 0, audio: 0, fault: 0, progress: 0.35, quality: "mid", reduced: false };

  constructor(three: THREE.Scene, gl: THREE.WebGLRenderer, link: ActorLink, quality: Quality, reduced: boolean) {
    this.three = three;
    this.quality = quality;
    this.reduced = reduced;
    this.link = link;
    this.env = new Environment(quality);
    this.root.add(this.env.root, this.fx.root, this.cast.root, this.hands.group);
    this.blob = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, depthWrite: false }),
    );
    this.blob.rotation.x = -Math.PI / 2;
    this.root.add(this.blob);

    this.saved = { bg: three.background, fog: three.fog, env: three.environment };
    try {
      const pm = new THREE.PMREMGenerator(gl);
      this.envMap = pm.fromScene(new RoomEnvironment(), 0.04).texture;
      pm.dispose();
      three.environment = this.envMap;
      three.environmentIntensity = 0.55;
    } catch {
      /* no reflections, still lit */
    }
    three.fog = this.env.fogObject;
    gl.shadowMap.enabled = true;
    gl.shadowMap.type = THREE.PCFSoftShadowMap;
    link.active = true;
    this.seenPokes = link.pokes;
  }

  attachActor(obj: THREE.Object3D | null) {
    this.actor = obj;
  }

  /** The pointer is over an object: the agent glances at it and it stirs. */
  setHover(obj: THREE.Object3D | null) {
    let p: Placed | null = null;
    let o: THREE.Object3D | null = obj;
    while (o && !p) {
      const id = o.userData.placedId as string | undefined;
      if (id) p = this.placed.get(id) ?? this.props.find((x) => x.id === id) ?? null;
      o = o.parent;
    }
    if (p && p !== this.hover) p.kit.poke?.("touch", 0.3);
    this.hover = p;
  }

  /** A tap on the stage: the agent notices you. */
  poke() {
    if (!this.task || this.task.act === "idle" || this.task.act === "pace" || this.task.act === "look") {
      this.task = { act: "wave", target: null, to: "camera", dur: 1.6, leg: 1, t: 0, tick: 0 };
    }
  }

  // --- scenes -------------------------------------------------------------------

  private paletteFor(spec: ObjectSpec, i: number, s: SceneSpec) {
    const p = s.palette;
    const key = new THREE.Color(p.key);
    const accent = new THREE.Color(p.accent);
    const ground = new THREE.Color(p.ground);
    const sky = new THREE.Color(p.skyTop);
    const choices = [
      key.clone().lerp(accent, 0.25).multiplyScalar(0.85),
      ground.clone().lerp(key, 0.55),
      accent.clone().lerp(sky, 0.35),
      key.clone().lerp(ground, 0.3).multiplyScalar(0.9),
    ];
    return {
      base: spec.color ? new THREE.Color(spec.color) : choices[i % choices.length],
      accent,
      glow: new THREE.Color(p.glow),
      dark: new THREE.Color("#0d0f14").lerp(ground, 0.18),
    };
  }

  private make(spec: ObjectSpec, i: number, s: SceneSpec, prop: boolean): Placed {
    const kit = build(spec.kind, {
      palette: this.paletteFor(spec, i, s),
      seed: (i * 0.137 + spec.id.length * 0.071 + 0.31) % 1,
      label: spec.label,
      behavior: spec.behavior,
      shape: spec.shape,
      quality: prop ? "mid" : this.quality,
    });
    const group = new THREE.Group();
    group.add(kit.root);
    group.scale.setScalar(0.0001);
    group.userData.placedId = spec.id;
    this.root.add(group);
    return { id: spec.id, spec, kit, group, pos: new THREE.Vector3(), yaw: 0, scale: spec.scale, appear: 0, delay: 0, leaving: false, focus: 0, nudge: new THREE.Vector3(), prop };
  }

  private apply(s: SceneSpec, instant: boolean) {
    const prev = this.scene;
    this.scene = s;
    this.env.setScene(s, instant);
    this.palette.key.set(s.palette.key);
    this.palette.accent.set(s.palette.accent);
    this.palette.glow.set(s.palette.glow);

    // Objects: keep what carries over (same id and kind), build the rest.
    const specs = [s.hero, ...s.objects];
    const keep = new Map<string, Placed>();
    for (const [i, spec] of specs.entries()) {
      const old = this.placed.get(spec.id);
      if (old && old.spec.kind === spec.kind && !old.leaving) {
        old.spec = spec;
        old.scale = spec.scale;
        keep.set(spec.id, old);
      } else {
        const p = this.make(spec, i, s, false);
        p.delay = instant ? 0 : 0.5 + i * 0.32;
        keep.set(spec.id, p);
      }
    }
    for (const [id, p] of this.placed) {
      if (keep.get(id) !== p) {
        p.leaving = true;
        this.leaving.push(p);
      }
    }
    this.placed = keep;
    for (const p of this.props) {
      p.leaving = true;
      this.leaving.push(p);
    }
    this.props = [];
    const r = rng((s.id.charCodeAt(1) % 97) / 97 + 0.013);
    const maxProps = this.quality === "high" ? 6 : 3;
    let n = 0;
    for (const pr of s.props) {
      for (let k = 0; k < pr.count && n < maxProps; k += 1, n += 1) {
        const spec: ObjectSpec = { id: `p${n}`, kind: pr.kind, scale: 0.55 + r() * 0.45, behavior: "still" };
        const p = this.make(spec, n + 3, s, true);
        p.delay = instant ? 0 : 1.4 + n * 0.15;
        this.props.push(p);
      }
    }
    this.layout(s, r);

    // Things that turned into other things: light flows from the old to the new.
    if (!instant) {
      const fresh = [...this.placed.values()].filter((p) => p.appear === 0);
      this.leaving.forEach((old, i) => {
        if (old.prop) return;
        const to = fresh[i % Math.max(1, fresh.length)];
        if (!to) return;
        this.v1.copy(old.group.position);
        this.v1.y += 0.6;
        this.v2.copy(to.pos);
        this.v2.y += 0.6;
        this.fx.flow(this.v1, this.v2, this.palette.glow, Math.min(2.5, old.kit.footprint * old.scale), 70);
      });
    }

    const hero = this.placed.get(s.hero.id)!;
    this.cast.set(s.cast, this.palette.accent.clone().lerp(new THREE.Color("#ffffff"), 0.25), this.v1.set(hero.pos.x * 0.3 + 2.2, 0, 1.6), 1.1);
    this.cam.cut(s.camera, s.transition, instant);
    this.beat = 0;
    this.task = null;
    if (instant) this.agent.set(this.home.x, HOVER, this.home.z);
    if (!prev) this.yaw = Math.PI;
  }

  /** Where everything stands: the hero behind the agent's spot, the rest on an arc, props scattered. */
  private layout(s: SceneSpec, r: () => number) {
    const world = s.world;
    const hero = this.placed.get(s.hero.id)!;
    const hr = hero.kit.footprint * hero.scale;
    hero.pos.set(0, 0, -(hr + 0.7));
    hero.yaw = 0;
    const angles = [-58, 60, -104, 106, 22].map((d) => THREE.MathUtils.degToRad(d + (r() - 0.5) * 14));
    const others = [...this.placed.values()].filter((p) => p !== hero);
    others.forEach((p, i) => {
      const a = angles[i % angles.length];
      const pr = p.kit.footprint * p.scale;
      const R = (i === 4 ? hr + 2.4 : 2.3) + pr + r() * 0.8;
      p.pos.set(Math.sin(a) * R, 0, -Math.cos(a) * R + (i === 4 ? -hr : 0));
    });
    // Push apart anything that overlaps.
    const all = [hero, ...others];
    for (let it = 0; it < 24; it += 1) {
      for (let i = 0; i < all.length; i += 1) {
        for (let j = i + 1; j < all.length; j += 1) {
          const a = all[i];
          const b = all[j];
          const need = a.kit.footprint * a.scale + b.kit.footprint * b.scale + 0.6;
          this.v1.subVectors(b.pos, a.pos).setY(0);
          const d = this.v1.length() || 0.01;
          if (d < need) {
            this.v1.multiplyScalar((need - d) / d / 2);
            if (i !== 0) a.pos.sub(this.v1);
            b.pos.add(this.v1).add(this.v1.clone().multiplyScalar(i === 0 ? 1 : 0));
          }
        }
        // Keep the agent's own spot clear.
        const p = all[i];
        const clear = p.kit.footprint * p.scale + 1.1;
        this.v1.set(p.pos.x - this.home.x, 0, p.pos.z - this.home.z);
        const dh = this.v1.length() || 0.01;
        if (dh < clear && p !== hero) p.pos.addScaledVector(this.v1, (clear - dh) / dh);
      }
    }
    for (const p of others) p.yaw = Math.atan2(-p.pos.x, -p.pos.z + 0.6);
    // Props: scattered in the gaps, small.
    for (const p of this.props) {
      for (let k = 0; k < 12; k += 1) {
        const a = (r() - 0.5) * Math.PI * 1.8;
        const R = 2 + r() * 4.5;
        p.pos.set(Math.sin(a) * R, 0, -Math.cos(a) * R * 0.8 + 1);
        const hit = all.some((o) => o.pos.distanceTo(p.pos) < o.kit.footprint * o.scale + 0.5) || p.pos.distanceTo(this.home) < 1.1;
        if (!hit) break;
      }
      p.yaw = r() * Math.PI * 2;
    }
    for (const p of [...all, ...this.props]) p.pos.y = heightOf(world, p.pos.x, p.pos.z);
  }

  // --- the agent's tasks ------------------------------------------------------------

  private objects(): Placed[] {
    return [...this.placed.values()];
  }

  private byId(id: string): Placed | null {
    return this.placed.get(id) ?? null;
  }

  private pickOther(not: Placed | null, prefer?: (p: Placed) => boolean): Placed | null {
    const list = this.objects().filter((p) => p !== not);
    const good = prefer ? list.filter(prefer) : [];
    const from = good.length ? good : list;
    return from.length ? from[Math.floor(Math.random() * from.length)] : null;
  }

  private nextTask(activity: ActivityState): Task {
    const s = this.scene!;
    const hero = this.byId(s.hero.id);
    const mk = (act: TaskKind, target: Placed | null, dur: number, to: Task["to"] = null): Task => ({ act, target, to, dur, leg: 0, t: 0, tick: 0 });
    if (WORK.includes(activity)) {
      return Math.random() < 0.6 || this.objects().length < 2
        ? mk("assemble", hero, 4.5)
        : { ...mk("carry", this.pickOther(hero), 1), then: hero };
    }
    if (activity === "researching" || activity === "browsing") {
      const screens = (p: Placed) => /screen|ui-panel|books|bookshelf|terminal|frames|globe|chart/.test(p.spec.kind);
      return mk("inspect", this.pickOther(null, activity === "browsing" ? screens : undefined) ?? hero, 4);
    }
    if (activity === "debugging") return mk("repair", hero, 5);
    if (activity === "running") {
      const handled = (p: Placed) => !!p.kit.anchors.handle;
      return mk("operate", this.pickOther(null, handled) ?? hero, 4);
    }
    if (activity === "thinking" || activity === "planning") return Math.random() < 0.5 ? mk("pace", hero, 4) : mk("survey", null, 4.5);
    if (activity === "waiting") return mk("sit", null, 6, "camera");
    // Idle: the director's beats, with small moments in between.
    if (this.beat > 0 && this.beat % 2 === 0 && Math.random() < 0.45) {
      this.beat += 1;
      const pick = Math.random();
      return pick < 0.3 ? mk("wave", null, 1.8, "camera") : pick < 0.65 ? mk("survey", null, 3.5) : mk("idle", null, 2.5);
    }
    const b = s.beats[this.beat % s.beats.length];
    this.beat += 1;
    if (b.target === "cast") return mk(b.do === "direct" ? "direct" : "look", null, b.seconds, "cast");
    if (b.target === "camera") return mk(b.do, null, b.seconds, "camera");
    const target = this.byId(b.target) ?? hero;
    if (b.do === "carry") return { ...mk("carry", target, 1), then: hero };
    return mk(b.do === "celebrate" ? "jump" : b.do, target, b.seconds);
  }

  /** Where to stand to work on `p`: its `front` anchor, out of its way. */
  private station(p: Placed, out: THREE.Vector3): THREE.Vector3 {
    const front = p.kit.anchors.front;
    if (front) {
      out.copy(front);
      p.group.localToWorld(out);
    } else {
      out.set(0, 0, p.kit.footprint + 0.2);
      p.group.localToWorld(out);
    }
    this.v3.subVectors(out, p.pos).setY(0);
    const d = this.v3.length() || 1;
    const minR = p.kit.footprint * p.scale + ACTOR * 0.9;
    if (d < minR) out.copy(p.pos).addScaledVector(this.v3, minR / d);
    out.addScaledVector(this.v3.normalize(), 0.08);
    out.y = 0;
    return out;
  }

  private anchorWorld(p: Placed, name: "top" | "handle" | "focus" | "seat", out: THREE.Vector3): THREE.Vector3 {
    const a = p.kit.anchors[name] ?? (name === "top" ? new THREE.Vector3(0, p.kit.height, 0) : new THREE.Vector3(0, Math.min(p.kit.height * 0.5, 0.9 / p.scale), p.kit.footprint * 0.6));
    out.copy(a);
    p.group.localToWorld(out);
    return out;
  }

  /** Walk toward `goal` (ground plane), steering round objects. Returns true on arrival. */
  private walk(goal: THREE.Vector3, dt: number, speed = 1.05): boolean {
    this.v1.set(goal.x - this.agent.x, 0, goal.z - this.agent.z);
    const d = this.v1.length();
    if (d < 0.06) {
      this.moving = damp(this.moving, 0, 8, dt);
      return true;
    }
    this.v1.multiplyScalar(1 / d);
    for (const p of this.objects()) {
      const R = p.kit.footprint * p.scale + ACTOR * 0.7;
      this.v2.set(this.agent.x - p.pos.x, 0, this.agent.z - p.pos.z);
      const dd = this.v2.length();
      if (dd < R + 0.35 && dd > 0.001) this.v1.addScaledVector(this.v2.multiplyScalar(1 / dd), ((R + 0.35 - dd) / 0.35) * 1.4);
    }
    this.v1.normalize();
    const step = Math.min(d, speed * (this.reduced ? 0.6 : 1) * dt);
    this.agent.x += this.v1.x * step;
    this.agent.z += this.v1.z * step;
    this.turnTo(Math.atan2(this.v1.x, this.v1.z), dt, 7);
    this.moving = damp(this.moving, 1, 8, dt);
    return false;
  }

  private turnTo(yaw: number, dt: number, rate = 5) {
    this.yaw += wrap(yaw - this.yaw) * (1 - Math.exp(-rate * dt));
  }

  private face(p: THREE.Vector3, dt: number) {
    this.turnTo(Math.atan2(p.x - this.agent.x, p.z - this.agent.z), dt);
  }

  private restHands(t: number, ground: number) {
    const cy = Math.cos(this.yaw);
    const sy = Math.sin(this.yaw);
    const swing = Math.sin(this.gait) * 0.07 * this.moving;
    const bob = Math.sin(t * 1.6) * 0.012;
    for (let i = 0; i < 2; i += 1) {
      const side = i === 0 ? 1 : -1;
      const lx = 0.34 * side;
      const lz = 0.06 + swing * side;
      const w = this.hands.want[i];
      w.set(this.agent.x + cy * lx + sy * lz, this.agent.y - 0.2 + bob * side - this.sitting * 0.08, this.agent.z - sy * lx + cy * lz);
      if (w.y < ground + 0.05) w.y = ground + 0.05;
    }
  }

  private reach(i: number, at: THREE.Vector3, k = 1) {
    this.hands.want[i].lerp(at, k);
  }

  private perform(t: number, dt: number, activity: ActivityState, voice: string) {
    const ground = this.env.heightAt(this.agent.x, this.agent.z);
    this.hands.tool = null;
    this.sitting = damp(this.sitting, 0, 4, dt);
    let lift = 0;
    this.restHands(t, ground);

    // Honest moments, triggered by what really happened (the store's own
    // edge, so reading the answer aloud afterwards cannot celebrate twice).
    const store = worldStore.get().activity;
    const finished = store === "completed" && this.lastStore !== "completed";
    this.lastStore = store;
    if (finished || activity !== this.lastActivity) {
      if (finished && t - this.celebrated > 4) {
        this.celebrated = t;
        this.task = { act: "celebrate", target: null, to: "camera", dur: 2.6, leg: 1, t: 0, tick: 0 };
        const hero = this.scene ? this.byId(this.scene.hero.id) : null;
        hero?.kit.poke?.("celebrate", 1);
        this.v2.copy(this.agent).setY(this.agent.y + 0.5);
        this.fx.confetti(this.v2, [this.palette.accent, this.palette.glow, this.palette.key, this.primary]);
      } else if (activity === "error" && this.lastActivity !== "error") {
        this.faulted = t;
        this.task = { act: "look", target: this.scene ? this.byId(this.scene.hero.id) : null, to: null, dur: 2.5, leg: 1, t: 0, tick: 0 };
      } else if (activity !== this.lastActivity && this.task && this.task.act !== "celebrate") {
        this.task = null; // a new kind of work: change what it is doing now
      }
      this.lastActivity = activity;
    }

    // Listening and speaking override everything: it turns to you.
    const listening = voice === "hearing";
    const talking = voice === "speaking";
    if (listening || talking) {
      this.moving = damp(this.moving, 0, 6, dt);
      this.face(this.camPos, dt);
      this.look.copy(this.camPos);
      if (talking) {
        // Talking hands.
        const cy = Math.cos(this.yaw);
        const sy = Math.sin(this.yaw);
        for (let i = 0; i < 2; i += 1) {
          const side = i === 0 ? 1 : -1;
          const g = Math.sin(t * (3 + i) + i) * 0.05;
          this.v2.set(this.agent.x + cy * 0.3 * side + sy * 0.2, this.agent.y - 0.1 + g, this.agent.z - sy * 0.3 * side + cy * 0.2);
          this.reach(i, this.v2, 0.8);
        }
      } else {
        lift = 0.02;
      }
      this.lift = damp(this.lift, lift, 6, dt);
      return;
    }

    if (!this.task) this.task = this.nextTask(activity);
    const k = this.task;
    k.t += dt;
    k.tick -= dt;
    const tgt = k.target;
    const cyw = Math.cos(this.yaw);
    const syw = Math.sin(this.yaw);
    const forward = (d: number, y: number, out: THREE.Vector3) => out.set(this.agent.x + syw * d, this.agent.y + y, this.agent.z + cyw * d);

    // Leg 0: get there.
    if (k.leg === 0) {
      let goal: THREE.Vector3 | null = null;
      if (tgt && k.act !== "look" && k.act !== "survey") goal = this.station(tgt, this.v3.clone());
      else if (k.to === "camera" && k.act === "sit") goal = this.v3.set(this.home.x + 0.2, 0, this.home.z + 0.3);
      else if (k.to === "cast") {
        const c = this.cast.centre(this.v3);
        if (c) goal = c.lerp(this.agent, 0.55);
      } else if (k.act === "pace" && tgt) goal = this.v3.set(tgt.pos.x * 0.3 + Math.sin(t) * 0.2, 0, this.home.z - 0.4);
      if (!goal || this.walk(goal, dt) || k.t > 12) {
        k.leg = 1;
        k.t = 0;
      }
      if (tgt) this.anchorWorld(tgt, "focus", this.look);
      else this.forward3(this.look);
      this.settle(dt, ground, lift);
      return;
    }

    // Leg 1+: do it.
    let focusOn: Placed | null = tgt;
    switch (k.act) {
      case "inspect": {
        this.hands.tool = "magnifier";
        if (tgt) {
          this.anchorWorld(tgt, "focus", this.look);
          this.face(this.look, dt);
          this.v2.copy(this.agent).lerp(this.look, 0.42);
          this.v2.y = Math.max(this.v2.y, this.agent.y - 0.05) + Math.sin(t * 1.3) * 0.03;
          this.reach(0, this.v2);
          // Circle the thing a little, looking closely.
          this.agent.x += Math.cos(this.yaw) * Math.sin(t * 0.7) * 0.12 * dt;
          if (k.tick <= 0) {
            tgt.kit.poke?.("inspect", 0.4);
            k.tick = 1.3;
          }
        }
        break;
      }
      case "touch":
      case "push":
      case "pull":
      case "operate": {
        if (tgt) {
          const anchor = k.act === "operate" ? (tgt.kit.anchors.handle ? "handle" : "focus") : "focus";
          this.anchorWorld(tgt, anchor, this.look);
          this.face(this.look, dt);
          const reachY = THREE.MathUtils.clamp(this.look.y, ground + 0.15, this.agent.y + 0.25);
          this.v2.copy(this.agent).lerp(this.look, k.act === "touch" ? 0.75 : 0.6);
          this.v2.y = reachY;
          const rhythm = k.act === "operate" ? Math.sin(t * 5) * 0.03 : k.act === "touch" ? 0 : Math.sin(t * 3) * 0.04;
          this.v2.addScaledVector(this.v1.set(syw, 0, cyw), rhythm);
          this.reach(0, this.v2);
          if (k.act !== "touch") {
            this.v2.addScaledVector(this.v1.set(cyw, 0, -syw), -0.16);
            this.reach(1, this.v2);
          }
          if (k.act === "push" || k.act === "pull") {
            const s = (k.act === "push" ? 1 : -1) * Math.max(0, Math.sin(t * 3)) * 0.05;
            tgt.nudge.set(syw * s, 0, cyw * s);
            this.agent.x += syw * Math.sin(t * 3) * 0.06 * dt;
            this.agent.z += cyw * Math.sin(t * 3) * 0.06 * dt;
          }
          if (k.tick <= 0) {
            tgt.kit.poke?.(k.act, k.act === "touch" ? 0.7 : 0.5);
            if (k.act === "touch") this.fx.burst(this.v2, this.palette.glow, 16, 0.6, 2.4);
            k.tick = k.act === "touch" ? 9 : 1.4;
          }
        }
        break;
      }
      case "assemble": {
        if (tgt) {
          this.anchorWorld(tgt, "top", this.look);
          const dest = this.v3.copy(this.look);
          dest.y = Math.min(dest.y, this.agent.y + 2.5);
          this.face(this.look, dt);
          forward(0.22, 0.12 + Math.sin(t * 4) * 0.05, this.v2);
          this.reach(0, this.v2);
          this.hands.tool = k.tick > 0.35 ? null : "brick";
          if (k.tick <= 0) {
            const from = this.hands.pos[0].clone();
            const target = tgt;
            this.fx.brick(from, dest.clone(), this.primary, () => {
              target.kit.poke?.("assemble", 0.6);
              this.bonus = Math.min(0.5, this.bonus + 0.03);
            });
            k.tick = 0.75;
          }
        }
        break;
      }
      case "carry": {
        if (k.leg === 1) {
          // Pick up a glowing piece from the source.
          this.hands.tool = k.t > 0.4 ? "brick" : null;
          forward(0.15, -0.02, this.v2);
          this.reach(0, this.v2);
          this.reach(1, this.v2);
          if (k.t > 0.9) {
            tgt?.kit.poke?.("pull", 0.5);
            k.leg = 2;
            k.t = 0;
          }
        } else if (k.leg === 2) {
          this.hands.tool = "brick";
          forward(0.16, 0.02, this.v2);
          this.reach(0, this.v2);
          this.reach(1, this.v2);
          const to = k.then;
          if (!to || this.walk(this.station(to, this.v3.clone()), dt, 0.85) || k.t > 10) {
            k.leg = 3;
            k.t = 0;
          }
          focusOn = to ?? null;
          if (to) this.anchorWorld(to, "focus", this.look);
          this.settle(dt, ground, lift);
          this.hands.update(dt, this.agent, this.yaw);
          return;
        } else {
          const to = k.then;
          if (to && k.tick <= 0 && k.t < 0.3) {
            this.anchorWorld(to, "top", this.v3);
            this.v3.y = Math.min(this.v3.y, this.agent.y + 2.5);
            this.fx.brick(this.hands.pos[0].clone(), this.v3.clone(), this.primary, () => to.kit.poke?.("assemble", 0.7));
            k.tick = 5;
          }
          if (k.t > 0.9) k.t = 99;
          focusOn = to ?? null;
        }
        break;
      }
      case "repair": {
        this.hands.tool = "wrench";
        if (tgt) {
          this.anchorWorld(tgt, "focus", this.look);
          this.face(this.look, dt);
          const strike = Math.max(0, Math.sin(t * 7));
          this.v2.copy(this.agent).lerp(this.look, 0.55 + strike * 0.08);
          this.v2.y = THREE.MathUtils.clamp(this.look.y, ground + 0.15, this.agent.y + 0.2);
          this.reach(0, this.v2);
          if (k.tick <= 0) {
            this.fx.sparks(this.v2, 10);
            tgt.kit.poke?.("repair", 0.6);
            k.tick = 0.45;
          }
        }
        break;
      }
      case "climb":
      case "ride": {
        if (!tgt) break;
        if (k.leg === 1) {
          // Up it goes, hand over hand.
          this.anchorWorld(tgt, "top", this.v3);
          const top = Math.min(this.v3.y, 4);
          this.v2.subVectors(this.v3, this.agent).setY(0);
          const span = this.v2.length();
          const climbed = THREE.MathUtils.clamp(k.t / 2.2, 0, 1);
          lift = climbed * Math.max(0, top - ground);
          if (span > 0.05) {
            const mv = Math.min(span, dt * 0.8);
            this.agent.x += (this.v2.x / span) * mv * climbed;
            this.agent.z += (this.v2.z / span) * mv * climbed;
          }
          this.face(this.v3, dt);
          const alt = Math.sin(t * 6);
          forward(0.16, 0.18 + alt * 0.08, this.v2);
          this.reach(0, this.v2);
          forward(0.16, 0.18 - alt * 0.08, this.v2);
          this.v2.addScaledVector(this.v1.set(cyw, 0, -syw), -0.2);
          this.reach(1, this.v2);
          this.look.copy(this.v3);
          if (climbed >= 1) {
            k.leg = 2;
            k.t = 0;
            tgt.kit.poke?.("climb", 0.5);
          }
          this.lift = lift;
          this.settle(dt, ground, lift, true);
          this.hands.update(dt, this.agent, this.yaw);
          return;
        }
        if (k.leg === 2) {
          // On top: look out over the world (or ride it round).
          this.anchorWorld(tgt, "top", this.v3);
          lift = Math.max(0, Math.min(this.v3.y, 4) - ground);
          if (k.act === "ride") {
            const a = t * 0.6;
            const rr = Math.min(0.5, tgt.kit.footprint * tgt.scale * 0.45);
            this.agent.x = damp(this.agent.x, this.v3.x + Math.cos(a) * rr, 3, dt);
            this.agent.z = damp(this.agent.z, this.v3.z + Math.sin(a) * rr, 3, dt);
            this.turnTo(-a, dt);
            if (k.tick <= 0) {
              tgt.kit.poke?.("ride", 0.4);
              k.tick = 1.5;
            }
          } else {
            this.turnTo(this.yaw + Math.sin(t * 0.5) * 0.02, dt);
            if (k.t > k.dur * 0.5 && k.t < k.dur * 0.5 + dt * 2) {
              this.v2.set(this.agent.x, this.agent.y + lift + 0.3, this.agent.z);
              this.fx.burst(this.v2, this.palette.glow, 20, 0.8, 2.6);
            }
            forward(0.1, 0.35, this.v2);
            this.v2.x += Math.cos(this.yaw) * 0.2;
            this.reach(0, this.v2, 0.6 + 0.4 * Math.abs(Math.sin(t * 2)));
          }
          this.forward3(this.look);
          if (k.t > k.dur) {
            k.leg = 3;
            k.t = 0;
          }
          this.lift = lift;
          this.settle(dt, ground, lift, true);
          this.hands.update(dt, this.agent, this.yaw);
          return;
        }
        // Leg 3: jump down to a spot beside it.
        this.station(tgt, this.v3);
        const p = Math.min(1, k.t / 0.9);
        this.agent.x = damp(this.agent.x, this.v3.x, 4, dt);
        this.agent.z = damp(this.agent.z, this.v3.z, 4, dt);
        lift = this.lift * (1 - p) + Math.sin(p * Math.PI) * 0.4;
        if (p >= 1) k.t = 99;
        this.settle(dt, ground, Math.max(0, lift), true);
        this.hands.update(dt, this.agent, this.yaw);
        if (k.t >= 99) this.task = null;
        return;
      }
      case "direct": {
        this.hands.tool = "baton";
        const c = this.cast.centre(this.v3) ?? this.v3.set(2, 0, 1.6);
        this.face(c, dt);
        this.look.copy(c).setY(0.3);
        forward(0.18, 0.15 + Math.sin(t * 4) * 0.08, this.v2);
        this.v2.x += Math.cos(this.yaw) * Math.sin(t * 2) * 0.08;
        this.reach(0, this.v2);
        forward(0.12, 0.25 + Math.sin(t * 4 + 1) * 0.05, this.v2);
        this.v2.addScaledVector(this.v1.set(cyw, 0, -syw), -0.25);
        this.reach(1, this.v2);
        if (k.tick <= 0) {
          this.cast.cue();
          const slate = this.objects().find((p) => p.spec.kind === "clapperboard");
          slate?.kit.poke?.("direct", 0.8);
          k.tick = 2.2;
        }
        focusOn = null;
        break;
      }
      case "look": {
        if (tgt) this.anchorWorld(tgt, "focus", this.look);
        else if (k.to === "cast") this.cast.centre(this.look) ?? this.look.set(2, 0.3, 1.6);
        else if (k.to === "camera") this.look.copy(this.camPos);
        else this.forward3(this.look);
        this.face(this.look, dt);
        if (this.faulted && t - this.faulted < 3 && k.t > 0.6) {
          // Puzzled: a hand to the head.
          forward(0.05, 0.22, this.v2);
          this.v2.x += cyw * 0.2;
          this.reach(1, this.v2);
        }
        break;
      }
      case "survey": {
        // Look from one thing to the next.
        const list = this.objects();
        const i = Math.floor(k.t / 1.2) % Math.max(1, list.length);
        const p = list[i];
        if (p) {
          this.anchorWorld(p, "focus", this.look);
          this.face(this.look, dt);
          focusOn = p;
        }
        if (activity === "thinking" || activity === "planning") {
          forward(0.12, 0.02, this.v2);
          this.reach(1, this.v2);
        }
        break;
      }
      case "pace": {
        const side = Math.sin(k.t * 0.9);
        this.v3.set(this.home.x + side * 0.7, 0, this.home.z - 0.3);
        this.walk(this.v3, dt, 0.45);
        if (tgt) this.anchorWorld(tgt, "focus", this.look);
        // A hand on the chin.
        forward(0.1, -0.02, this.v2);
        this.reach(1, this.v2);
        break;
      }
      case "sit": {
        this.sitting = damp(this.sitting, 1, 4, dt);
        this.face(this.camPos, dt);
        this.look.copy(this.camPos);
        lift = -0.2 * this.sitting;
        // Tap, tap — it is waiting on you.
        forward(0.14, -0.22 + Math.abs(Math.sin(t * 3)) * 0.03, this.v2);
        this.reach(0, this.v2);
        break;
      }
      case "wave":
      case "celebrate":
      case "jump": {
        if (k.to === "camera" || k.act !== "jump") this.face(this.camPos, dt);
        this.look.copy(this.camPos);
        if (k.act === "wave") {
          forward(0.08, 0.32 + Math.sin(t * 9) * 0.02, this.v2);
          this.v2.x += cyw * 0.28 + Math.sin(t * 9) * 0.06;
          this.reach(0, this.v2);
        } else {
          const hops = k.act === "celebrate" ? 2 : 1;
          lift = Math.abs(Math.sin((k.t / k.dur) * Math.PI * hops)) * (k.act === "celebrate" ? 0.5 : 0.35);
          for (let i = 0; i < 2; i += 1) {
            forward(0.05, 0.35 + Math.sin(t * 12 + i) * 0.04, this.v2);
            this.v2.addScaledVector(this.v1.set(cyw, 0, -syw), i === 0 ? 0.22 : -0.22);
            this.reach(i, this.v2);
          }
          if (k.act === "celebrate") this.turnTo(this.yaw + dt * 3, dt, 1);
        }
        focusOn = null;
        break;
      }
      default: {
        // walk / idle: a breath, a look around.
        this.look.set(this.agent.x + Math.sin(t * 0.4) * 3, this.agent.y + 0.3, this.agent.z + Math.cos(t * 0.4) * 2 + 1);
        if (tgt) this.anchorWorld(tgt, "focus", this.look);
      }
    }
    if (focusOn) focusOn.focus = Math.min(1, focusOn.focus + dt * 3);
    if (k.t > k.dur) this.task = null;
    this.lift = damp(this.lift, lift, 8, dt);
    this.settle(dt, ground, this.lift);
    this.hands.update(dt, this.agent, this.yaw);
  }

  private forward3(out: THREE.Vector3) {
    out.set(this.agent.x + Math.sin(this.yaw) * 3, this.agent.y + 0.2, this.agent.z + Math.cos(this.yaw) * 3);
  }

  /** Put the agent on the ground (hovering), with its walk bounce. */
  private settle(dt: number, ground: number, lift: number, exact = false) {
    this.gait += dt * 9 * this.moving;
    const hop = Math.abs(Math.sin(this.gait)) * 0.07 * this.moving;
    const want = ground + HOVER + lift + hop;
    this.agent.y = exact ? want : damp(this.agent.y, want, 14, dt);
    this.link.squash = 1 - Math.cos(this.gait * 2) * 0.04 * this.moving;
  }

  // --- the frame -------------------------------------------------------------------

  frame(cam: THREE.PerspectiveCamera, t: number, dt: number, inp: FrameInputs) {
    const st = worldStore.get();
    if (st.version !== this.version || !this.scene) {
      const first = !this.scene;
      this.version = st.version;
      if (!this.scene || st.scene.id !== this.scene.id) this.apply(st.scene, first);
    }
    if (!this.scene) return;

    // What it is really doing. The voice outranks the store: you are talking to it.
    let activity: ActivityState = st.activity;
    if (inp.voice === "hearing") activity = "listening";
    else if (inp.voice === "speaking") activity = "speaking";
    else if ((inp.voice === "thinking" || inp.busy) && (activity === "idle" || activity === "completed")) activity = activity === "completed" ? "completed" : "thinking";

    this.camPos.copy(cam.position);
    if (this.link.pokes !== this.seenPokes) {
      this.seenPokes = this.link.pokes;
      this.poke();
    }
    if (!this.primary.equals(inp.primary)) {
      this.primary.copy(inp.primary);
      this.hands.colour(this.primary);
    }

    this.perform(t, dt, activity, inp.voice);

    // The agent on screen: the Rig is moved, never rebuilt.
    const a = this.actor;
    if (a) {
      a.position.copy(this.agent);
      a.rotation.set(0, this.yaw, 0);
      a.scale.set(ACTOR, ACTOR * this.link.squash, ACTOR);
    }
    // Where it looks, relative to where it faces. Something under your pointer catches its eye.
    const hov = this.hover;
    if (hov && !this.task?.target && activity !== "speaking" && activity !== "listening") {
      this.anchorWorld(hov, "focus", this.v2);
      this.v1.subVectors(this.v2, this.agent);
    } else {
      this.v1.subVectors(this.look, this.agent);
    }
    const yawTo = Math.atan2(this.v1.x, this.v1.z);
    const flat = Math.hypot(this.v1.x, this.v1.z);
    this.link.lookYaw = THREE.MathUtils.clamp(wrap(yawTo - this.yaw), -1, 1);
    this.link.lookPitch = THREE.MathUtils.clamp(Math.atan2(this.v1.y, Math.max(0.1, flat)), -0.6, 0.7);

    const ground = this.env.heightAt(this.agent.x, this.agent.z);
    this.blob.position.set(this.agent.x, ground + 0.012, this.agent.z);
    const hgt = this.agent.y - ground;
    this.blob.scale.setScalar(0.62 / (0.6 + hgt * 0.8));
    (this.blob.material as THREE.MeshBasicMaterial).opacity = THREE.MathUtils.clamp(1.1 - hgt * 0.6, 0.15, 1);

    // Faults and progress: only from real work.
    const broken = activity === "debugging" || (activity === "error" && t - this.faulted < 10);
    this.fault = damp(this.fault, broken ? 1 : 0, 2, dt);
    if (st.activity === "completed") this.bonus = 0;
    const want = st.activity === "completed" ? 1 : Math.min(0.95, st.progress + this.bonus);
    this.progress = damp(this.progress, want, 1.5, dt);
    if (WORK.includes(st.activity) === false && st.activity !== "completed") this.bonus = Math.max(0, this.bonus - dt * 0.002);

    // Objects
    const c = this.ctx;
    c.t = t;
    c.dt = dt;
    c.activity = activity;
    c.audio = inp.audio;
    c.quality = this.quality;
    c.reduced = this.reduced;
    const heroId = this.scene.hero.id;
    const tick = (p: Placed) => {
      if (p.leaving) {
        p.appear -= dt * 1.1;
      } else if (p.delay > 0) {
        p.delay -= dt;
      } else {
        p.appear = Math.min(1, p.appear + dt * 0.9);
      }
      const e = p.appear <= 0 ? 0 : p.leaving ? p.appear * p.appear : 1 - (1 - p.appear) ** 3 + Math.sin(p.appear * Math.PI) * 0.06;
      const g = p.group;
      if (!p.leaving) {
        // Glide to its place (objects that carried over move, not pop).
        g.position.x = damp(g.position.x || p.pos.x, p.pos.x, 2.2, dt);
        g.position.z = damp(g.position.z || p.pos.z, p.pos.z, 2.2, dt);
        g.position.y = damp(g.position.y, p.pos.y - (1 - e) * 0.5, 4, dt);
        g.rotation.y += wrap(p.yaw - g.rotation.y) * (1 - Math.exp(-2 * dt));
      } else {
        g.rotation.y += dt * 2 * (1 - p.appear);
      }
      p.nudge.multiplyScalar(1 - Math.min(1, dt * 6));
      g.position.add(p.nudge);
      g.scale.setScalar(Math.max(0.0001, e * p.scale));
      g.visible = e > 0.001;
      if (p.focus > 0 && this.task?.target !== p && this.hover !== p) p.focus = Math.max(0, p.focus - dt * 0.8);
      if (this.hover === p) p.focus = Math.max(p.focus, 0.4);
      c.focus = p.focus;
      c.fault = p.id === heroId ? this.fault : 0;
      c.progress = p.id === heroId ? this.progress : 1;
      p.kit.update(c);
      g.position.sub(p.nudge);
    };
    for (const p of this.placed.values()) tick(p);
    for (const p of this.props) tick(p);
    for (let i = this.leaving.length - 1; i >= 0; i -= 1) {
      const p = this.leaving[i];
      tick(p);
      if (p.appear <= 0) {
        this.root.remove(p.group);
        p.kit.dispose();
        this.leaving.splice(i, 1);
      }
    }

    this.env.update(t, dt, this.agent, this.reduced);
    this.cast.update(t, dt, this.agent, (x, z) => this.env.heightAt(x, z), this.reduced);
    this.fx.update(dt);

    // The shot.
    const focusP = this.task?.target ?? (this.task?.then && this.task.leg >= 2 ? this.task.then : null);
    if (focusP) this.anchorWorld(focusP, "focus", this.focusPt);
    else this.focusPt.copy(this.look);
    const close = activity === "speaking" || activity === "listening" ? 1 : 0;
    this.closeness = damp(this.closeness, close, 1.6, dt);
    this.cam.update(
      cam,
      t,
      dt,
      {
        actor: this.agent,
        focus: this.focusPt,
        focusSize: focusP ? Math.min(6, focusP.kit.height * focusP.scale) : 1,
        actorYaw: this.yaw,
        close: this.closeness,
        aspect: inp.aspect,
        pointer: inp.pointer,
        obstacles: this.obstacles(),
      },
      (x, z) => this.env.heightAt(x, z),
      this.reduced,
    );
  }

  private readonly obs: Obstacle[] = [];
  /** Everything solid in the world, for the camera to keep clear of. */
  private obstacles(): Obstacle[] {
    let n = 0;
    for (const p of this.placed.values()) {
      if (p.leaving || p.appear < 0.3) continue;
      const o = (this.obs[n] ??= { x: 0, z: 0, r: 0, base: 0, h: 0 });
      o.x = p.group.position.x;
      o.z = p.group.position.z;
      // Tall, thin things (a reel on its edge) are wider than their base: use their bulk.
      o.r = Math.max(p.kit.footprint, p.kit.height * 0.42) * p.scale * 0.85;
      o.base = p.group.position.y;
      o.h = p.kit.height * p.scale;
      n += 1;
    }
    this.obs.length = n;
    return this.obs;
  }

  /** Where the camera is looking (for depth of field). */
  get focus(): THREE.Vector3 {
    return this.cam.look;
  }

  dispose() {
    for (const p of [...this.placed.values(), ...this.props, ...this.leaving]) p.kit.dispose();
    this.env.dispose();
    this.fx.dispose();
    this.cast.dispose();
    this.hands.dispose();
    this.blob.geometry.dispose();
    (this.blob.material as THREE.MeshBasicMaterial).map?.dispose();
    (this.blob.material as THREE.Material).dispose();
    this.envMap?.dispose();
    this.three.background = this.saved.bg;
    this.three.fog = this.saved.fog;
    this.three.environment = this.saved.env;
    this.link.active = false;
    this.link.lookYaw = this.link.lookPitch = 0;
    this.link.squash = 1;
  }
}

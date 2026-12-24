// ---------------------------------------------------------------------------
// MotionPlayer — one moment of a film, drawn.
//
// `render(t)` is a pure function of (film, t) and nothing else: no wall clock,
// no accumulated state, no Math.random. Call it with 12.5 twice and you get
// the same pixels. That is what makes the live preview, the MP4 export and a
// headless render on the PC the same film rather than three similar ones, and
// it is what makes scrubbing instant.
//
// The 3D scene renders into its own WebGL canvas and is composited onto a 2D
// output canvas, where the bloom, the vignette, the fades and the optional
// safe-area guides are applied. Three reasons that is the right shape here:
//
//   - bloom done as a downscale-blur-add in 2D is deterministic and works on
//     every browser and in headless Chromium, where a WebGL post-processing
//     chain is the thing most likely to differ or fail outright
//   - the export reads the OUTPUT canvas, so what is encoded is exactly what
//     was on screen, guides excepted (they are preview-only by design)
//   - overlays that must not be burned into the video have somewhere to live
//
// Particles are analytic. A spark's position at k is its launch direction
// times k plus gravity — a closed form from a seeded direction — not an
// integrated system. Seeking to the middle of an explosion therefore shows the
// middle of that explosion, which an integrated particle system cannot do.
// ---------------------------------------------------------------------------

import * as THREE from "three";
import { activeAt, timeScaleAt } from "./effects";
import { poseAt, targetResolver } from "./camera";
import { sceneAt, sizeFor } from "./film";
import { flightAt, flightVelAt, rng, v3 } from "./solver";
import { SceneSim, transformOf } from "./sim";
import { WorldStage } from "./worlds/render/stage";
import type { WorldFilm } from "./worlds/film";
import { isMaterial, type ContactMaterial } from "./worlds/sound/material";
import type {
  Actor,
  AmbientPlan,
  EffectCue,
  FilmScene,
  MaterialId,
  MotionFilm,
  Structure,
  StructureKind,
} from "./types";

export type Quality = "low" | "medium" | "high" | "final";

const PARTICLES: Record<Quality, number> = { low: 400, medium: 1200, high: 2600, final: 4200 };
const TRAIL_POINTS: Record<Quality, number> = { low: 0, medium: 10, high: 18, final: 26 };
const SHADOWS: Record<Quality, false | number> = { low: false, medium: 1024, high: 2048, final: 2048 };

export interface PlayerOptions {
  canvas?: HTMLCanvasElement;
  width: number;
  height: number;
  quality?: Quality;
  /** Draw 9:16 safe-area guides. Preview only — never on an export. */
  guides?: boolean;
}

interface BuiltScene {
  group: THREE.Group;
  /** Mesh per structure id, so bodies can be moved each frame. */
  meshes: Map<string, THREE.Mesh>;
  actors: Map<string, THREE.Mesh>;
  trails: Map<string, THREE.Line>;
  sim: SceneSim;
  lights: { key: THREE.DirectionalLight; rim: THREE.PointLight; fill: THREE.HemisphereLight; impact: THREE.PointLight };
  dust: THREE.Points | null;
  disposables: (THREE.BufferGeometry | THREE.Material | THREE.Texture)[];
}

export class MotionPlayer {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private gl: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 4000);
  private scene = new THREE.Scene();
  private film: MotionFilm | null = null;
  private built = new Map<string, BuiltScene>();
  private current: string | null = null;
  private quality: Quality;
  private guides: boolean;
  private width = 0;
  private height = 0;
  private env: THREE.Texture | null = null;
  /** The world renderer, for films with a world concept. */
  private world: WorldStage | null = null;
  private worldFilm: WorldFilm | null = null;

  /** Shared geometry — one of each shape for the whole player. */
  private geo = {
    box: new THREE.BoxGeometry(1, 1, 1),
    sphere: new THREE.SphereGeometry(0.5, 32, 20),
    sphereLow: new THREE.SphereGeometry(0.5, 16, 12),
    cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 24),
    cone: new THREE.ConeGeometry(0.5, 1, 24),
    shard: new THREE.ConeGeometry(0.5, 1, 5),
    torus: new THREE.TorusGeometry(0.5, 0.06, 10, 48),
    knot: new THREE.TorusGeometry(0.5, 0.02, 8, 64),
    arch: new THREE.TorusGeometry(0.5, 0.05, 8, 32, Math.PI),
    petal: new THREE.SphereGeometry(0.5, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
  };

  /** Particle pool — one Points object, re-aimed every frame. */
  private sparks: THREE.Points;
  private sparkPos: Float32Array;
  private sparkCol: Float32Array;
  private sparkSize: Float32Array;

  /** Expanding rings for shockwaves and ripples. */
  private rings: THREE.Mesh[] = [];

  /** Bloom scratch. */
  private glowCanvas: HTMLCanvasElement | null = null;
  private glowCtx: CanvasRenderingContext2D | null = null;

  constructor(opts: PlayerOptions) {
    this.quality = opts.quality ?? "medium";
    this.guides = opts.guides ?? false;
    this.canvas = opts.canvas ?? document.createElement("canvas");
    const ctx = this.canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("This browser can't draw the film (no 2D canvas).");
    this.ctx = ctx;

    this.gl = document.createElement("canvas");
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.gl,
      antialias: this.quality !== "low",
      alpha: false,
      powerPreference: "high-performance",
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.setPixelRatio(1);
    const shadow = SHADOWS[this.quality];
    this.renderer.shadowMap.enabled = shadow !== false;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const n = PARTICLES[this.quality];
    this.sparkPos = new Float32Array(n * 3);
    this.sparkCol = new Float32Array(n * 3);
    this.sparkSize = new Float32Array(n);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(this.sparkPos, 3));
    g.setAttribute("color", new THREE.BufferAttribute(this.sparkCol, 3));
    g.setAttribute("size", new THREE.BufferAttribute(this.sparkSize, 1));
    this.sparks = new THREE.Points(
      g,
      new THREE.PointsMaterial({ size: 0.16, vertexColors: true, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true }),
    );
    this.sparks.frustumCulled = false;
    this.scene.add(this.sparks);

    for (let i = 0; i < 10; i += 1) {
      const m = new THREE.Mesh(
        new THREE.RingGeometry(0.92, 1, 64),
        new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }),
      );
      m.visible = false;
      m.frustumCulled = false;
      this.rings.push(m);
      this.scene.add(m);
    }

    this.setSize(opts.width, opts.height);
  }

  setSize(width: number, height: number) {
    if (width === this.width && height === this.height) return;
    this.width = Math.max(2, Math.round(width));
    this.height = Math.max(2, Math.round(height));
    this.canvas.width = this.width;
    this.canvas.height = this.height;
    this.renderer.setSize(this.width, this.height, false);
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
    this.world?.setSize(this.width, this.height);
    this.glowCanvas = null;
    this.glowCtx = null;
  }

  setQualityGuides(guides: boolean) {
    this.guides = guides;
  }

  /** Load a film. Scenes are built lazily, on first visit. */
  setFilm(film: MotionFilm) {
    if (this.film?.id === film.id && this.film === film) return;
    this.clearScenes();
    this.film = film;
    if (film.world) {
      if (!this.world) this.world = new WorldStage(this.renderer, this.quality, this.width, this.height);
      if (this.worldFilm !== film.world) {
        this.world.setFilm(film.world);
        this.worldFilm = film.world;
      }
    }
    this.current = null;
    if (!this.env) this.env = buildEnv(this.renderer);
    this.scene.environment = this.env;
    const { width, height } = sizeFor(film, Math.min(this.height, this.width));
    void width;
    void height;
  }

  /**
   * Draw the film at film-time `t`.
   *
   * Slow motion is applied as a TIME REMAP, not a playback-rate change: the
   * cue sheet says the moment is dilated, so the geometry is sampled at a
   * different instant than the camera's own clock. That keeps a slow-motion
   * impact exactly on its beat — the audio never slows down.
   */
  render(t: number) {
    const film = this.film;
    if (!film) {
      this.clear();
      return;
    }
    if (film.world && this.world) {
      this.world.render(t);
      this.compositeWorld(t, film, film.world);
      return;
    }
    const scene = sceneAt(film, t);
    if (!scene) {
      this.clear();
      return;
    }
    const built = this.show(scene, film);

    // The dilated clock used for everything the viewer sees moving.
    const scale = timeScaleAt(film.effects, t);
    const vt = scale >= 0.999 ? t : dilate(film.effects, t);

    this.poseCamera(film, vt);
    this.placeActors(scene, built, vt);
    this.placeBodies(scene, built, vt);
    const cues = activeAt(film.effects, t);
    this.light(scene, built, cues, t);
    this.particles(scene, cues, vt);
    this.ringCues(cues);

    this.renderer.render(this.scene, this.camera);
    this.composite(scene, built, cues, t, film);
  }

  // --- interaction (world films) ----------------------------------------------
  //
  // The world stage owns guests and the orbit; these are thin, defensive
  // doors to it, so the stage and the sound lane compile and run whether or
  // not the world renderer has those methods yet.

  /**
   * Drop an extra body that lands on the next note after `t`. Returns that
   * contact — when, which note, what it sounds like — for the sound to be
   * scheduled on the song's clock, or null when nothing is ahead.
   */
  dropGuest(t: number): { atSec: number; midi: number; material: ContactMaterial } | null {
    const w = this.world as unknown as { addGuest?: (t: number) => unknown } | null;
    if (!this.film?.world || !w || typeof w.addGuest !== "function") return null;
    try {
      const g = w.addGuest(t) as { atSec?: unknown; midi?: unknown; material?: unknown } | null | undefined;
      if (!g || typeof g.atSec !== "number" || typeof g.midi !== "number") return null;
      return { atSec: g.atSec, midi: g.midi, material: isMaterial(g.material) ? g.material : "glass" };
    } catch {
      return null;
    }
  }

  /** Can this film take guests (the world renderer supports them)? */
  get canDropGuests(): boolean {
    const w = this.world as unknown as { addGuest?: unknown } | null;
    return !!this.film?.world && !!w && typeof w.addGuest === "function";
  }

  /** Turn the camera by a drag (radians). The world eases it back by itself when left alone. */
  nudgeOrbit(dYaw: number, dPitch: number): boolean {
    const w = this.world as unknown as { orbit?: (a: number, b: number) => void } | null;
    if (!this.film?.world || !w || typeof w.orbit !== "function") return false;
    try {
      w.orbit(dYaw, dPitch);
      return true;
    } catch {
      return false;
    }
  }

  dispose() {
    this.world?.dispose();
    this.world = null;
    this.clearScenes();
    for (const g of Object.values(this.geo)) g.dispose();
    for (const r of this.rings) {
      r.geometry.dispose();
      (r.material as THREE.Material).dispose();
    }
    this.sparks.geometry.dispose();
    (this.sparks.material as THREE.Material).dispose();
    this.env?.dispose();
    this.renderer.dispose();
  }

  // --- scenes ---------------------------------------------------------------

  private clearScenes() {
    for (const b of this.built.values()) {
      this.scene.remove(b.group);
      for (const d of b.disposables) d.dispose();
    }
    this.built.clear();
  }

  private show(scene: FilmScene, film: MotionFilm): BuiltScene {
    let built = this.built.get(scene.id);
    if (!built) {
      built = this.build(scene, film);
      this.built.set(scene.id, built);
      this.scene.add(built.group);
      // Keep at most three scenes resident: a film with twelve scenes of
      // sixty meshes each would otherwise hold everything forever, and a
      // phone runs out of memory long before the outro.
      if (this.built.size > 3) {
        for (const [id, old] of this.built) {
          if (id === scene.id || id === this.current) continue;
          this.scene.remove(old.group);
          for (const d of old.disposables) d.dispose();
          this.built.delete(id);
          break;
        }
      }
    }
    if (this.current !== scene.id) {
      for (const [id, b] of this.built) b.group.visible = id === scene.id;
      this.current = scene.id;
    }
    built.group.visible = true;
    return built;
  }

  private build(scene: FilmScene, film: MotionFilm): BuiltScene {
    const group = new THREE.Group();
    const meshes = new Map<string, THREE.Mesh>();
    const actors = new Map<string, THREE.Mesh>();
    const trails = new Map<string, THREE.Line>();
    const disposables: BuiltScene["disposables"] = [];
    const shadow = SHADOWS[this.quality] !== false;

    for (const s of scene.structures) {
      const mat = materialFor(s.material, s.color ?? scene.palette.ground, s.glow ?? 0, this.env);
      disposables.push(mat);
      const mesh = new THREE.Mesh(this.geometryFor(s.kind), mat);
      mesh.position.set(s.p.x, s.p.y, s.p.z);
      if (s.r) mesh.rotation.set(s.r.x, s.r.y, s.r.z);
      mesh.scale.set(...scaleFor(s));
      mesh.castShadow = shadow && s.role !== "scenery";
      mesh.receiveShadow = shadow;
      mesh.userData.id = s.id;
      group.add(mesh);
      meshes.set(s.id, mesh);
    }

    for (const a of scene.actors) {
      const mat = materialFor(a.material, a.color ?? scene.palette.hero, a.glow ?? 0, this.env);
      disposables.push(mat);
      const mesh = new THREE.Mesh(a.lane === "hero" ? this.geo.sphere : this.geo.sphereLow, mat);
      mesh.scale.setScalar(a.radius * 2);
      mesh.castShadow = shadow;
      group.add(mesh);
      actors.set(a.id, mesh);

      const points = TRAIL_POINTS[this.quality];
      if (a.trail && points > 1) {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(points * 3), 3));
        const lmat = new THREE.LineBasicMaterial({ color: new THREE.Color(a.color ?? scene.palette.hero), transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false });
        disposables.push(geo, lmat);
        const line = new THREE.Line(geo, lmat);
        line.frustumCulled = false;
        group.add(line);
        trails.set(a.id, line);
      }
    }

    // Lights: a key with shadows, a coloured rim, a hemisphere fill, and one
    // impact light that is moved to whatever just got hit.
    const key = new THREE.DirectionalLight(new THREE.Color(scene.ambient.key), 1.5);
    key.position.set(8, 18, 6);
    if (shadow) {
      key.castShadow = true;
      const size = SHADOWS[this.quality] as number;
      key.shadow.mapSize.set(size, size);
      key.shadow.camera.near = 1;
      key.shadow.camera.far = 220;
      const ext = 60;
      key.shadow.camera.left = -ext;
      key.shadow.camera.right = ext;
      key.shadow.camera.top = ext;
      key.shadow.camera.bottom = -ext;
    }
    const rim = new THREE.PointLight(new THREE.Color(scene.ambient.rim), 60, 220, 2);
    rim.position.set(-14, 10, -12);
    const fill = new THREE.HemisphereLight(new THREE.Color(scene.ambient.key), new THREE.Color(scene.palette.void), 0.45);
    const impact = new THREE.PointLight(new THREE.Color(scene.palette.accent), 0, 60, 2);
    group.add(key, key.target, rim, fill, impact);

    let dust: THREE.Points | null = null;
    if (scene.ambient.dust > 0.03 && this.quality !== "low") {
      const n = Math.round(250 + scene.ambient.dust * 900);
      const pos = new Float32Array(n * 3);
      const r = rng(scene.seed + 991);
      const spread = 90;
      for (let i = 0; i < n; i += 1) {
        pos[i * 3] = (r() - 0.5) * spread;
        pos[i * 3 + 1] = (r() - 0.5) * spread * 0.7;
        pos[i * 3 + 2] = (r() - 0.5) * spread;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      const dmat = new THREE.PointsMaterial({ color: new THREE.Color(scene.palette.accent2), size: 0.1, transparent: true, opacity: 0.35 * scene.ambient.dust, blending: THREE.AdditiveBlending, depthWrite: false });
      disposables.push(geo, dmat);
      dust = new THREE.Points(geo, dmat);
      dust.frustumCulled = false;
      group.add(dust);
    }

    return { group, meshes, actors, trails, sim: new SceneSim(scene, film.gravity), lights: { key, rim, fill, impact }, dust, disposables };
  }

  private geometryFor(kind: StructureKind): THREE.BufferGeometry {
    switch (kind) {
      case "sphere":
        return this.geo.sphere;
      case "pillar":
      case "tube":
      case "chime":
      case "pendulum":
        return this.geo.cyl;
      case "cone":
        return this.geo.cone;
      case "shard":
        return this.geo.shard;
      case "ring":
        return this.geo.torus;
      case "torus-knot":
        return this.geo.knot;
      case "arch":
        return this.geo.arch;
      case "petal":
        return this.geo.petal;
      default:
        return this.geo.box;
    }
  }

  // --- per-frame ------------------------------------------------------------

  private poseCamera(film: MotionFilm, t: number) {
    const pose = poseAt(film.camera, t, targetResolver(film));
    this.camera.position.set(pose.eye.x, pose.eye.y, pose.eye.z);
    this.camera.lookAt(pose.look.x, pose.look.y, pose.look.z);
    if (Math.abs(this.camera.fov - pose.fov) > 0.01) {
      this.camera.fov = pose.fov;
      this.camera.updateProjectionMatrix();
    }
  }

  private placeActors(scene: FilmScene, built: BuiltScene, t: number) {
    for (const flight of scene.flights) {
      const mesh = built.actors.get(flight.actorId);
      if (!mesh) continue;
      const p = flightAt(flight.arcs, t);
      mesh.position.set(p.x, p.y, p.z);

      // Squash on impact: a ball that deforms when it lands reads as having
      // mass. Driven by how close `t` is to a solved impact, so it is exact.
      const actor = scene.actors.find((a) => a.id === flight.actorId);
      const radius = actor?.radius ?? 0.5;
      const squash = squashAt(flight.arcs, t);
      mesh.scale.set(radius * 2 * (1 + squash * 0.35), radius * 2 * (1 - squash * 0.42), radius * 2 * (1 + squash * 0.35));

      const trail = built.trails.get(flight.actorId);
      if (trail) {
        const attr = trail.geometry.getAttribute("position") as THREE.BufferAttribute;
        const n = attr.count;
        const vel = flightVelAt(flight.arcs, t);
        const speed = Math.hypot(vel.x, vel.y, vel.z);
        // The trail is sampled BACKWARDS from the exact arcs, never
        // accumulated, so seeking shows the right trail instantly.
        const stepSec = Math.min(0.05, 0.012 + speed * 0.0009);
        for (let i = 0; i < n; i += 1) {
          const q = flightAt(flight.arcs, Math.max(scene.startSec, t - i * stepSec));
          attr.setXYZ(i, q.x, q.y, q.z);
        }
        attr.needsUpdate = true;
        (trail.material as THREE.LineBasicMaterial).opacity = Math.min(0.75, 0.12 + speed * 0.014);
      }
    }
  }

  private placeBodies(scene: FilmScene, built: BuiltScene, t: number) {
    if (built.sim.empty) return;
    const states = built.sim.stateAt(t);
    for (const s of scene.structures) {
      if (s.role !== "debris") continue;
      const mesh = built.meshes.get(s.id);
      if (!mesh) continue;
      const tr = transformOf(states, s, scene.bodies);
      mesh.position.set(tr.p.x, tr.p.y, tr.p.z);
      mesh.rotation.set(tr.r.x, tr.r.y, tr.r.z);
    }
  }

  private light(scene: FilmScene, built: BuiltScene, cues: { cue: EffectCue; k: number }[], t: number) {
    const a: AmbientPlan = scene.ambient;
    let flash = 0;
    let tint: string | null = null;
    for (const { cue, k } of cues) {
      if (cue.kind === "flash" || cue.kind === "burst") flash = Math.max(flash, cue.power * (1 - k) ** 2);
      if (cue.kind === "bloom-pulse") flash = Math.max(flash, cue.power * Math.sin(Math.PI * k) * 0.6);
      if (cue.kind === "color-shift" && cue.color) tint = cue.color;
      if ((cue.kind === "flash" || cue.kind === "burst" || cue.kind === "shockwave") && cue.p && k < 0.45) {
        built.lights.impact.position.set(cue.p.x, cue.p.y + 0.4, cue.p.z);
        built.lights.impact.color.set(cue.color ?? scene.palette.accent);
        built.lights.impact.intensity = Math.max(built.lights.impact.intensity, cue.power * 260 * (1 - k / 0.45) ** 2);
      }
    }
    built.lights.impact.intensity *= 0.001 < 1 ? 1 : 1; // keep the assignment above authoritative
    if (!cues.some((c) => c.cue.p && c.k < 0.45)) built.lights.impact.intensity = 0;

    built.lights.key.intensity = 1.35 * a.exposure + flash * 2.4;
    built.lights.rim.intensity = 60 * a.exposure * (1 + flash);
    built.lights.fill.intensity = 0.4 * a.exposure + flash * 0.5;
    if (tint) built.lights.rim.color.set(tint);
    else built.lights.rim.color.set(a.rim);

    this.scene.background = new THREE.Color(scene.palette.void);
    const fog = Math.max(0, a.fog);
    this.scene.fog = fog > 0.02 ? new THREE.Fog(new THREE.Color(scene.palette.haze), 18, 40 + (1 - fog) * 300) : null;
    if (built.dust) built.dust.rotation.y = t * 0.02;
  }

  /**
   * Sparks, bursts and smoke, all analytic.
   *
   * Every particle's position is its seeded launch direction times the cue's
   * own progress, plus gravity. No integration, so the pool can be rebuilt
   * from scratch each frame and seeking is exact.
   */
  private particles(scene: FilmScene, cues: { cue: EffectCue; k: number }[], t: number) {
    const max = PARTICLES[this.quality];
    let w = 0;
    const emitters = cues.filter((c) => (c.cue.kind === "sparks" || c.cue.kind === "burst" || c.cue.kind === "smoke") && c.cue.p);
    if (emitters.length) {
      const per = Math.max(6, Math.floor(max / emitters.length));
      for (const { cue, k } of emitters) {
        const p = cue.p!;
        const r = rng(hash(cue.id));
        const count = Math.max(4, Math.round(per * cue.power));
        const smoke = cue.kind === "smoke";
        const speed = smoke ? 2.2 + cue.power * 2 : 5 + cue.power * 16;
        const grav = smoke ? -1.2 : 14;
        const col = new THREE.Color(cue.color ?? scene.palette.accent);
        const life = cue.durationSec;
        for (let i = 0; i < count && w < max; i += 1) {
          const theta = r() * Math.PI * 2;
          const phi = Math.acos(1 - r() * (smoke ? 0.7 : 1.5));
          const sp = speed * (0.35 + r() * 0.9);
          const age = k * life;
          const dx = Math.sin(phi) * Math.cos(theta) * sp;
          const dy = Math.abs(Math.cos(phi)) * sp * (smoke ? 1.1 : 0.85);
          const dz = Math.sin(phi) * Math.sin(theta) * sp;
          this.sparkPos[w * 3] = p.x + dx * age;
          this.sparkPos[w * 3 + 1] = p.y + dy * age - 0.5 * grav * age * age;
          this.sparkPos[w * 3 + 2] = p.z + dz * age;
          const fade = Math.max(0, 1 - k) ** (smoke ? 1 : 1.8);
          this.sparkCol[w * 3] = col.r * fade;
          this.sparkCol[w * 3 + 1] = col.g * fade;
          this.sparkCol[w * 3 + 2] = col.b * fade;
          this.sparkSize[w] = smoke ? 0.5 + k * 1.6 : 0.1 + cue.power * 0.12;
          w += 1;
        }
      }
    }
    // Park the rest behind the camera rather than resizing the buffer.
    for (let i = w; i < max; i += 1) {
      this.sparkPos[i * 3] = 0;
      this.sparkPos[i * 3 + 1] = -99999;
      this.sparkPos[i * 3 + 2] = 0;
      this.sparkCol[i * 3] = 0;
      this.sparkCol[i * 3 + 1] = 0;
      this.sparkCol[i * 3 + 2] = 0;
    }
    const geo = this.sparks.geometry;
    (geo.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
    (geo.getAttribute("color") as THREE.BufferAttribute).needsUpdate = true;
    (geo.getAttribute("size") as THREE.BufferAttribute).needsUpdate = true;
    void t;
  }

  private ringCues(cues: { cue: EffectCue; k: number }[]) {
    const wanted = cues.filter((c) => (c.cue.kind === "shockwave" || c.cue.kind === "ripple" || c.cue.kind === "ring") && c.cue.p).slice(0, this.rings.length);
    this.rings.forEach((mesh, i) => {
      const hit = wanted[i];
      if (!hit) {
        mesh.visible = false;
        return;
      }
      const { cue, k } = hit;
      const p = cue.p!;
      const grow = cue.kind === "shockwave" ? 16 : cue.kind === "ripple" ? 7 : 4.5;
      const size = 0.4 + k * grow * (0.4 + cue.power);
      mesh.visible = true;
      mesh.position.set(p.x, p.y + 0.06, p.z);
      mesh.rotation.set(-Math.PI / 2, 0, 0);
      mesh.scale.setScalar(size);
      const m = mesh.material as THREE.MeshBasicMaterial;
      m.color.set(cue.color ?? "#ffffff");
      m.opacity = Math.max(0, (1 - k) ** 1.6) * Math.min(1, cue.power + 0.2) * 0.85;
    });
  }

  // --- the 2D composite -----------------------------------------------------

  private composite(
    scene: FilmScene,
    built: BuiltScene,
    cues: { cue: EffectCue; k: number }[],
    t: number,
    film: MotionFilm,
  ) {
    const { ctx, width, height } = this;
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    ctx.fillStyle = scene.palette.void;
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(this.gl, 0, 0, width, height);

    // Bloom: downscale, blur, add. Deterministic and portable.
    const bloom = scene.ambient.bloom;
    if (bloom > 0.05 && this.quality !== "low") {
      if (!this.glowCanvas || this.glowCanvas.width !== Math.max(2, width >> 2)) {
        this.glowCanvas = document.createElement("canvas");
        this.glowCanvas.width = Math.max(2, width >> 2);
        this.glowCanvas.height = Math.max(2, height >> 2);
        this.glowCtx = this.glowCanvas.getContext("2d");
      }
      const gctx = this.glowCtx;
      if (gctx) {
        gctx.clearRect(0, 0, this.glowCanvas.width, this.glowCanvas.height);
        gctx.filter = "brightness(1.5) saturate(1.2) blur(3px)";
        gctx.drawImage(this.gl, 0, 0, this.glowCanvas.width, this.glowCanvas.height);
        gctx.filter = "none";
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = Math.min(0.9, bloom * 0.52);
        ctx.drawImage(this.glowCanvas, 0, 0, width, height);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = "source-over";
      }
    }

    // A white flash sits on top so it reads at full strength regardless of
    // what the tone mapper did to the scene below it.
    let flash = 0;
    let flashColor = "#ffffff";
    for (const { cue, k } of cues) {
      if (cue.kind !== "flash" && cue.kind !== "burst") continue;
      const v = cue.power * (1 - k) ** 2.4 * (cue.kind === "burst" ? 0.5 : 0.36);
      if (v > flash) {
        flash = v;
        flashColor = cue.color ?? "#ffffff";
      }
    }
    if (flash > 0.004) {
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = Math.min(0.72, flash);
      ctx.fillStyle = flashColor;
      ctx.fillRect(0, 0, width, height);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
    }

    // Vignette: cheap, and it does more for the look than any shader here.
    const grad = ctx.createRadialGradient(width / 2, height / 2, Math.min(width, height) * 0.32, width / 2, height / 2, Math.max(width, height) * 0.78);
    grad.addColorStop(0, "rgba(0,0,0,0)");
    grad.addColorStop(1, "rgba(0,0,0,0.55)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Fade in and out, so a film never starts or ends on a hard frame.
    const dur = film.durationSec;
    const fade = Math.min(0.9, Math.max(0, 0.9 - t) ) + Math.min(0.9, Math.max(0, t - (dur - 0.9)));
    if (fade > 0.002) {
      ctx.globalAlpha = Math.min(1, fade / 0.9);
      ctx.fillStyle = "#000000";
      ctx.fillRect(0, 0, width, height);
      ctx.globalAlpha = 1;
    }

    if (this.guides) this.drawGuides();
    void built;
  }

  /**
   * The world film's frame: the WebGL picture (already bloomed and focused by
   * the world stage), the concept's title card, a vignette and the fades.
   */
  private compositeWorld(t: number, film: MotionFilm, wf: WorldFilm) {
    const { ctx, width, height } = this;
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    ctx.drawImage(this.gl, 0, 0, width, height);

    // Title card — the reference opens on one; every concept gets its own.
    const card = Math.min(1, Math.max(0, (t - 0.25) / 0.6)) * Math.min(1, Math.max(0, (3.6 - t) / 0.8));
    if (card > 0.004) {
      const short = Math.min(width, height);
      ctx.save();
      ctx.globalAlpha = card;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.shadowColor = "rgba(0,0,0,0.55)";
      ctx.shadowBlur = short / 40;
      ctx.fillStyle = "rgba(255,255,255,0.72)";
      ctx.font = `500 ${Math.round(short / 42)}px ui-sans-serif, system-ui, "Segoe UI", sans-serif`;
      const small = "a  m u s i c   e x p e r i m e n t";
      ctx.fillText(small, width / 2, height / 2 - short / 13);
      ctx.fillStyle = "#ffffff";
      ctx.font = `600 ${Math.round(short / 12)}px "Iowan Old Style", "Palatino Linotype", Georgia, serif`;
      ctx.fillText(wf.concept.name, width / 2, height / 2 + short / 60);
      ctx.fillStyle = "rgba(255,255,255,0.62)";
      ctx.font = `400 ${Math.round(short / 36)}px ui-sans-serif, system-ui, "Segoe UI", sans-serif`;
      ctx.fillText(film.title, width / 2, height / 2 + short / 9);
      ctx.restore();
    }

    const grad = ctx.createRadialGradient(width / 2, height / 2, Math.min(width, height) * 0.36, width / 2, height / 2, Math.max(width, height) * 0.8);
    grad.addColorStop(0, "rgba(0,0,0,0)");
    grad.addColorStop(1, "rgba(0,0,0,0.42)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    const dur = film.durationSec;
    const fade = Math.max(0, 0.6 - t) / 0.6 + Math.max(0, t - (dur - 0.9)) / 0.9;
    if (fade > 0.002) {
      ctx.globalAlpha = Math.min(1, fade);
      ctx.fillStyle = "#000000";
      ctx.fillRect(0, 0, width, height);
      ctx.globalAlpha = 1;
    }
    if (this.guides) this.drawGuides();
  }

  /**
   * 9:16 safe-area guides.
   *
   * Preview only. They exist because a vertical export buries the impact
   * behind a caption otherwise, and the owner would find that out after the
   * render rather than before it.
   */
  private drawGuides() {
    const { ctx, width, height } = this;
    const top = height * 0.12;
    const bottom = height * 0.2;
    const side = width * 0.06;
    ctx.save();
    ctx.strokeStyle = "rgba(124,246,255,0.45)";
    ctx.setLineDash([8, 8]);
    ctx.lineWidth = Math.max(1, width / 900);
    ctx.strokeRect(side, top, width - side * 2, height - top - bottom);
    ctx.fillStyle = "rgba(0,0,0,0.3)";
    ctx.fillRect(0, 0, width, top);
    ctx.fillRect(0, height - bottom, width, bottom);
    ctx.setLineDash([]);
    ctx.fillStyle = "rgba(124,246,255,0.8)";
    ctx.font = `${Math.max(10, Math.round(width / 62))}px ui-sans-serif, system-ui, sans-serif`;
    ctx.fillText("safe area", side + 8, top + Math.max(14, width / 50));
    ctx.restore();
  }

  private clear() {
    this.ctx.fillStyle = "#06070c";
    this.ctx.fillRect(0, 0, this.width, this.height);
  }
}

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------

/**
 * How squashed the ball is at `t`.
 *
 * Peaks exactly at an impact and decays over 90 ms, read straight off the
 * solved arcs — so the deformation is on the beat for the same reason the
 * landing is.
 */
function squashAt(arcs: { t1: number; hit?: { strength: number } }[], t: number): number {
  let best = 0;
  for (const a of arcs) {
    if (!a.hit) continue;
    const d = t - a.t1;
    if (d < -0.04 || d > 0.12) continue;
    const k = d < 0 ? 1 - Math.abs(d) / 0.04 : 1 - d / 0.12;
    best = Math.max(best, k * (0.4 + a.hit.strength * 0.6));
  }
  return Math.max(0, Math.min(1, best));
}

/**
 * The time the GEOMETRY is sampled at, when a slow-motion cue is running.
 *
 * Integrating the remap would be the textbook approach; here a local
 * approximation around the cue is enough and keeps `render` a pure function of
 * t. The audio clock is never touched, so the beat stays where it was.
 */
function dilate(cues: EffectCue[], t: number): number {
  let shift = 0;
  for (const c of cues) {
    if (c.kind !== "slowmo") continue;
    if (t < c.atSec || t > c.atSec + c.durationSec) continue;
    const into = t - c.atSec;
    const k = into / c.durationSec;
    // Mean slowdown over the part already elapsed, integrated as a sine hump.
    const mean = (c.power * 0.7 * (1 - Math.cos(Math.PI * k))) / (Math.PI * k || 1);
    shift += into * Math.min(0.7, mean);
  }
  return t - shift;
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function scaleFor(s: Structure): [number, number, number] {
  switch (s.kind) {
    case "sphere":
    case "petal":
      return [s.s.x * 2, s.s.y * 2, s.s.z * 2];
    case "ring":
    case "torus-knot":
    case "arch":
      return [s.s.x * 2, s.s.y === 0 ? 1 : s.s.x * 2, Math.max(0.05, s.s.z) * 2];
    case "pillar":
    case "tube":
    case "chime":
    case "cone":
    case "shard":
    case "pendulum":
      return [s.s.x * 2, s.s.y, s.s.z * 2];
    default:
      return [s.s.x, s.s.y, s.s.z];
  }
}

function materialFor(id: MaterialId, color: string, glow: number, env: THREE.Texture | null): THREE.Material {
  const c = new THREE.Color(color);
  const emissive = new THREE.Color(color).multiplyScalar(Math.min(1, glow));
  switch (id) {
    case "glow":
      return new THREE.MeshBasicMaterial({ color: c, toneMapped: false });
    case "neon-wire":
      return new THREE.MeshBasicMaterial({ color: c, wireframe: true, transparent: true, opacity: 0.75, toneMapped: false });
    case "chrome":
      return new THREE.MeshStandardMaterial({ color: c, metalness: 1, roughness: 0.07, envMap: env, envMapIntensity: 1.5, emissive, emissiveIntensity: glow });
    case "metal-brushed":
      return new THREE.MeshStandardMaterial({ color: c, metalness: 0.85, roughness: 0.38, envMap: env, envMapIntensity: 0.9, emissive, emissiveIntensity: glow });
    case "glass":
      return new THREE.MeshPhysicalMaterial({ color: c, metalness: 0, roughness: 0.04, transparent: true, opacity: 0.4, envMap: env, envMapIntensity: 1.6, ior: 1.5, emissive, emissiveIntensity: glow });
    case "crystal":
      return new THREE.MeshPhysicalMaterial({ color: c, metalness: 0.1, roughness: 0.02, transparent: true, opacity: 0.55, envMap: env, envMapIntensity: 1.8, emissive, emissiveIntensity: glow * 1.3 });
    case "liquid":
      return new THREE.MeshStandardMaterial({ color: c, metalness: 0.35, roughness: 0.03, envMap: env, envMapIntensity: 1.3, transparent: true, opacity: 0.86, emissive, emissiveIntensity: glow });
    case "stone":
      return new THREE.MeshStandardMaterial({ color: c, metalness: 0, roughness: 1, emissive, emissiveIntensity: glow * 0.4 });
    default:
      return new THREE.MeshStandardMaterial({ color: c, metalness: 0.08, roughness: 0.82, emissive, emissiveIntensity: glow });
  }
}

/**
 * A small procedural environment, for the reflections.
 *
 * Chrome with no environment map is flat grey, and flat grey chrome is most of
 * what makes a 3D scene look like a student exercise. A two-stop vertical
 * gradient through PMREM is cheap and reads as a studio.
 */
function buildEnv(renderer: THREE.WebGLRenderer): THREE.Texture | null {
  try {
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 128;
    const g = c.getContext("2d");
    if (!g) return null;
    const grad = g.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0, "#dfe8ff");
    grad.addColorStop(0.42, "#5d6a86");
    grad.addColorStop(0.52, "#1a1f2b");
    grad.addColorStop(1, "#05060a");
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 128);
    // One bright patch gives a specular highlight to track across a sphere.
    g.fillStyle = "rgba(255,255,255,0.9)";
    g.beginPath();
    g.ellipse(18, 26, 10, 7, 0, 0, Math.PI * 2);
    g.fill();
    const tex = new THREE.CanvasTexture(c);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    const pmrem = new THREE.PMREMGenerator(renderer);
    const env = pmrem.fromEquirectangular(tex).texture;
    pmrem.dispose();
    tex.dispose();
    return env;
  } catch {
    // An environment map is a nicety; a player that refuses to start is not.
    return null;
  }
}

export { v3 };

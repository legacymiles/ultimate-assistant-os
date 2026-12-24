// ---------------------------------------------------------------------------
// The world stage — draws a WorldFilm at film time t.
//
// One scene holds every act's world (they sit on different stretches of x),
// the cast, and the camera. Per frame: pose the camera from the smoothed focus
// and the concept's camera style, blend the look (sky, fog, bloom, exposure)
// across a world turn, update each world and the cast, then post-process —
// UnrealBloom for the glow, Bokeh for the macro depth of field.
//
// Everything is a function of t. Rendering into the MotionPlayer's own WebGL
// canvas, so the stage, Compare and the MP4 export all use it unchanged.
//
// On top of the base camera, the film's MOMENTS (moments.ts) bend the shot:
// a slow-motion whip round the bodies, a gravity flip (the camera rolls 180°),
// a macro close-up on one body with a razor-thin focus, a punch-in at the
// split. Slow motion bends only the picture's clock (`warpAt`), and only
// where no landing falls — every body is still on its note.
//
// Live only (never in an export, which builds its own stage): a tapped-in
// guest marble that lands on the next free note (`addGuest`), and a drag to
// orbit the camera that eases home after 3 s idle (`orbit`).
//
// Speed: world kits are built lazily — only acts within ±10 s of the playhead
// — and the heavy shared textures are cached across films, so a world switch
// is a fraction of a second instead of seconds of a frozen page.
// ---------------------------------------------------------------------------

import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { BokehPass } from "three/examples/jsm/postprocessing/BokehPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import type { Quality } from "../../player";
import { arcTo } from "../../solver";
import { MACHINE_LANE, actAt, focusAt, gravityFor, nextFreeLanding, sectionAt, type ContactMaterial, type WorldAct, type WorldFilm } from "../film";
import { PALETTES, type CameraStyle, type WorldKind } from "../grammar";
import { momentsAt, warpAt, type Moment } from "../moments";
import { bodyRadius, buildCast, type CastKit } from "./cast";
import { buildMarbleMachine } from "./marble";
import { MomentsFx } from "./moments-fx";
import { CAM_FADE, hash01, landingsNear, reachOf, studioEnvironment, type WorldFactory, type WorldKit, type WorldLook } from "./kit";
import { buildScore } from "./score";
import { buildClouds } from "./clouds";
import { buildPuddles } from "./puddles";
import { buildKeyboard } from "./keyboard";
import { buildBlocks } from "./blocks";

const FACTORIES: Record<WorldKind, WorldFactory> = {
  score: buildScore,
  clouds: buildClouds,
  puddles: buildPuddles,
  keyboard: buildKeyboard,
  blocks: buildBlocks,
  "marble-machine": buildMarbleMachine,
};

const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

interface CamPose {
  pos: THREE.Vector3;
  target: THREE.Vector3;
  fov: number;
}

/** How far back and up each style sits, relative to the focus. Section variants alternate side and height. */
function poseFor(style: CameraStyle, world: WorldKind, focus: THREE.Vector3, variant: number, t: number, reach = 1): CamPose {
  const side = variant % 2 ? -1 : 1;
  const lift = 1 + (hash01(variant * 17 + 3) - 0.5) * 0.4;
  const drift = new THREE.Vector3(Math.sin(t * 0.37) * 0.08, Math.sin(t * 0.29 + 1) * 0.05, Math.cos(t * 0.31) * 0.07);
  // `reach` widens the shot when the bodies are spread wide (five lanes of
  // clouds), so the lens never ends up inside the field it is filming.
  const big = (world === "clouds" ? 1.35 : world === "keyboard" ? 1.15 : world === "puddles" ? 1.2 : world === "blocks" ? 1.9 : world === "marble-machine" ? 1.05 : 1) * reach;
  let back: THREE.Vector3;
  let ahead = 0.7;
  let fov = 34;
  switch (style) {
    case "macro":
      // Side-on and low, a few bars in frame: the lit past on one side, the
      // notes still to come on the other (the reference's framing).
      back = new THREE.Vector3(-1.5, 0.95 * lift, 2.7 * side).multiplyScalar(big);
      ahead = 0.25 * big;
      fov = 34;
      break;
    case "follow":
      back = new THREE.Vector3(-3.6, 1.7 * lift, 2.4 * side).multiplyScalar(big);
      ahead = 1.2 * big;
      fov = 36;
      break;
    case "crane": {
      const sw = Math.sin(t * 0.11 + variant) * 1.8;
      back = new THREE.Vector3(-3.4 + sw * 0.4, 2.9 * lift, (4.2 + sw) * side).multiplyScalar(big);
      ahead = 1 * big;
      fov = 38;
      break;
    }
    case "top":
      back = new THREE.Vector3(-1.4, 7.5 * lift, 0.9 * side).multiplyScalar(big * 0.8);
      ahead = 0.8 * big;
      fov = 40;
      break;
  }
  // In the sky the lens stays near the clouds' height and looks a touch up,
  // so the frame holds sky and sun, not just the cloud sea below.
  if (world === "clouds") back.y *= 0.4;
  const target = focus.clone().add(new THREE.Vector3(ahead, world === "clouds" ? 0.6 : 0, 0));
  return { pos: target.clone().add(back).add(drift), target, fov };
}

function lerpLook(a: WorldLook, b: WorldLook, k: number): WorldLook {
  const col = (x: string, y: string) => "#" + new THREE.Color(x).lerp(new THREE.Color(y), k).getHexString();
  const n = (x: number, y: number) => x + (y - x) * k;
  return {
    background: col(a.background, b.background),
    fog: { color: col(a.fog.color, b.fog.color), near: n(a.fog.near, b.fog.near), far: n(a.fog.far, b.fog.far) },
    bloom: { strength: n(a.bloom.strength, b.bloom.strength), radius: n(a.bloom.radius, b.bloom.radius), threshold: n(a.bloom.threshold, b.bloom.threshold) },
    exposure: n(a.exposure, b.exposure),
    env: n(a.env ?? 1, b.env ?? 1),
    castLight: n(a.castLight, b.castLight),
    ambient: { sky: col(a.ambient.sky, b.ambient.sky), ground: col(a.ambient.ground, b.ambient.ground), intensity: n(a.ambient.intensity, b.ambient.intensity) },
    key: {
      color: col(a.key?.color ?? "#ffffff", b.key?.color ?? "#ffffff"),
      intensity: n(a.key?.intensity ?? 0, b.key?.intensity ?? 0),
      dir: (b.key ?? a.key)?.dir ?? [0, 1, 0],
    },
  };
}

const smooth = (k: number) => {
  const x = Math.max(0, Math.min(1, k));
  return x * x * (3 - 2 * x);
};

export class WorldStage {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(34, 16 / 9, 0.03, 220);
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private bokeh: BokehPass | null = null;
  private hemi = new THREE.HemisphereLight("#ffffff", "#000000", 0.4);
  private key = new THREE.DirectionalLight("#ffffff", 0.3);
  private worlds: { act: WorldAct; kit: WorldKit | null }[] = [];
  private cast: CastKit | null = null;
  private fx: MomentsFx | null = null;
  /** The drag-to-orbit offset (radians) and when it last moved (wall clock, ms). */
  private userYaw = 0;
  private userPitch = 0;
  private lastOrbit = -1e9;
  private lastWall = 0;
  private guests: { id: string; expires: number }[] = [];
  private guestTaken = new Set<string>();
  /** Milliseconds the last `setFilm` took, and each kit build — read by the dev hook. */
  readonly timings: { setFilm: number; kits: { world: WorldKind; ms: number }[]; cast: number } = { setFilm: 0, kits: [], cast: 0 };
  private film: WorldFilm | null = null;
  private env: THREE.Texture | null = null;
  private bg = new THREE.Color();
  private focus = new THREE.Vector3();

  constructor(private renderer: THREE.WebGLRenderer, private quality: Quality, width: number, height: number) {
    this.scene.add(this.hemi, this.key, this.key.target);
    this.scene.fog = new THREE.Fog("#000000", 4, 20);
    this.scene.background = this.bg;
    // One procedural studio of softboxes for every world (shared per renderer, never disposed here).
    this.env = studioEnvironment(renderer);
    this.scene.environment = this.env;

    this.composer = new EffectComposer(renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(width, height), 1, 0.5, 0.75);
    this.composer.addPass(this.bloom);
    if (quality !== "low") {
      this.bokeh = new BokehPass(this.scene, this.camera, { focus: 2.5, aperture: 0.0025, maxblur: 0.008 });
      this.composer.addPass(this.bokeh);
    }
    this.composer.addPass(new OutputPass());
    this.setSize(width, height);
    // Development only: lets the test tools inspect what is on stage.
    if (process.env.NODE_ENV !== "production") (globalThis as unknown as { __mlWorld?: WorldStage }).__mlWorld = this;
  }

  setSize(width: number, height: number) {
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.composer.setPixelRatio(1);
    this.composer.setSize(width, height);
    this.bloom.resolution.set(width, height);
  }

  setFilm(film: WorldFilm) {
    if (this.film === film) return;
    const t0 = now();
    this.clear();
    this.film = film;
    this.reach = reachOf(film);
    this.timings.kits = [];
    // Kits are built when the playhead comes within 10 s of their act; the first one now.
    this.worlds = film.acts.map((act) => ({ act, kit: null }));
    this.ensureKits(0);
    const c0 = now();
    this.cast = buildCast(film, this.scene, this.quality);
    this.timings.cast = now() - c0;
    this.fx = new MomentsFx(film, this.scene);
    this.timings.setFilm = now() - t0;
    // Dev hook: the stage that last got a film is the one on screen.
    if (process.env.NODE_ENV !== "production") (globalThis as unknown as { __mlWorld?: WorldStage }).__mlWorld = this;
  }

  private kitFor(w: { act: WorldAct; kit: WorldKit | null }): WorldKit {
    if (w.kit) return w.kit;
    const f = this.film!;
    const t0 = now();
    const act = w.act;
    const landings = f.landings.filter((l) => l.atSec >= act.startSec - 0.001 && l.atSec < act.endSec);
    w.kit = FACTORIES[act.world]({ film: f, act, landings, pal: PALETTES[f.concept.palette], quality: this.quality, scene: this.scene, renderer: this.renderer });
    this.timings.kits.push({ world: act.world, ms: now() - t0 });
    return w.kit;
  }

  /** Build every act within ±10 s of t. */
  private ensureKits(t: number) {
    for (const w of this.worlds) if (!w.kit && w.act.startSec < t + 10 && w.act.endSec > t - 10) this.kitFor(w);
  }

  /**
   * Tap to drop: a guest marble arcs in and lands on the next free note after
   * t + 0.25 s. Live only — never part of the film, so never in an export.
   * Returns what the sound lane needs to ring it, or null when no note is ahead.
   */
  addGuest(t: number): { atSec: number; midi: number; material: ContactMaterial } | null {
    const f = this.film;
    if (!f || !this.cast) return null;
    const l = nextFreeLanding(f, t, this.guestTaken);
    if (!l) return null;
    this.guestTaken.add(l.id);
    const dt = Math.max(0.25, l.atSec - t);
    const side = this.guests.length % 2 ? -1 : 1;
    const start = { x: l.pos.x - Math.min(2.4, dt * f.speed * 0.7), y: l.pos.y + 1.6 + Math.min(1.6, dt * 1.4), z: l.pos.z + 0.45 * side };
    const g = gravityFor(l.world, dt);
    const into = arcTo(start, l.pos, t, l.atSec, { atSec: l.atSec, kind: "note", strength: 0.85, midi: l.midi }, g);
    const away = arcTo(l.pos, { x: l.pos.x + 0.7, y: l.pos.y, z: l.pos.z + 0.3 * side }, l.atSec, l.atSec + 0.42, undefined, 14);
    const pal = PALETTES[f.concept.palette];
    this.cast.addGuest({ arcs: [into, away], landing: l, color: pal.accent });
    this.guests.push({ id: l.id, expires: now() + (dt + 2) * 1000 });
    return { atSec: l.atSec, midi: l.midi, material: l.material };
  }

  /** Drag to orbit: adds to the camera's yaw / pitch (radians). Eases back to 0 after 3 s idle. */
  orbit(dYaw: number, dPitch: number) {
    this.userYaw += dYaw;
    this.userPitch = Math.max(-0.5, Math.min(0.85, this.userPitch + dPitch));
    this.lastOrbit = now();
  }

  /** Smoothed point the camera looks at: x from the film's focus track, y/z from the landings around t. */
  private reach = 1;

  private focusPoint(f: WorldFilm, t: number): THREE.Vector3 {
    const x = focusAt(f, t);
    const near = landingsNear(f.landings, t, 2.2, 2.2);
    let wy = 0;
    let wz = 0;
    let w = 0;
    for (const l of near) {
      if (l.chordTone) continue;
      const d = (l.atSec - t) / 1.1;
      // In the marble machine the lanes are metres apart: follow the melody's lane, not the empty table between.
      const k = Math.exp(-d * d) * (l.voice === 0 ? (l.world === "marble-machine" ? 12 : 1.6) : 1);
      wy += l.pos.y * k;
      wz += l.pos.z * k;
      w += k;
    }
    return this.focus.set(x, w > 0 ? wy / w : 0.2, w > 0 ? wz / w : 0);
  }

  render(t: number) {
    const f = this.film;
    if (!f) return;
    this.ensureKits(t);
    this.expireGuests(t);
    const style = f.concept.camera;
    const act = actAt(f, t);
    const actIdx = f.acts.indexOf(act);
    // The picture's clock: real time, except inside a slow-motion window (which holds no landing).
    const vt = warpAt(f.moments, t);
    const live = momentsAt(f.moments, t);

    // Look: blend into the next act over the last 0.8 s of this one.
    const kitOf = (a: WorldAct) => {
      const w = this.worlds.find((x) => x.act === a);
      return w ? this.kitFor(w) : undefined;
    };
    let look = kitOf(act)!.look;
    const next = f.acts[actIdx + 1];
    const prev = f.acts[actIdx - 1];
    if (next && t > act.endSec - 0.8) look = lerpLook(look, kitOf(next)!.look, smooth((t - (act.endSec - 0.8)) / 0.8));
    else if (prev && t < act.startSec + 0.4) look = lerpLook(kitOf(prev)!.look, look, smooth((t - act.startSec + 0.4) / 0.8));

    this.bg.set(look.background);
    const fog = this.scene.fog as THREE.Fog;
    fog.color.set(look.fog.color);
    fog.near = look.fog.near;
    fog.far = look.fog.far;
    this.hemi.color.set(look.ambient.sky);
    this.hemi.groundColor.set(look.ambient.ground);
    this.hemi.intensity = look.ambient.intensity;
    this.key.color.set(look.key?.color ?? "#fff");
    this.key.intensity = look.key?.intensity ?? 0;
    this.renderer.toneMappingExposure = look.exposure;
    this.scene.environmentIntensity = look.env ?? 1;
    this.bloom.strength = look.bloom.strength;
    this.bloom.radius = look.bloom.radius;
    this.bloom.threshold = look.bloom.threshold;

    // Camera: the concept's style, a variant per section, blended across a cut.
    const focus = this.focusPoint(f, vt).clone();
    const secIdx = f.sections.indexOf(sectionAt(f, t));
    const sec = f.sections[secIdx];
    let pose = poseFor(style, act.world, focus, secIdx, vt, this.reach);
    if (secIdx > 0 && t - sec.startSec < 1.2) {
      const a = poseFor(style, actAt(f, sec.startSec - 0.01).world, focus, secIdx - 1, vt, this.reach);
      const k = smooth((t - sec.startSec) / 1.2);
      pose = { pos: a.pos.lerp(pose.pos, k), target: a.target.lerp(pose.target, k), fov: a.fov + (pose.fov - a.fov) * k };
    }
    const shot = this.momentShot(f, t, vt, live, pose);
    pose = shot.pose;
    if (shot.macro > 0) {
      // Up close, the body's own light and the bloom would burn it white: ease both down.
      this.bloom.strength = look.bloom.strength * (1 - 0.6 * shot.macro);
      this.bloom.threshold = look.bloom.threshold + (1 - look.bloom.threshold) * 0.5 * shot.macro;
      this.renderer.toneMappingExposure = look.exposure * (1 - 0.18 * shot.macro);
    }
    // The ending: rise and pull back to see the lit passage.
    const end = smooth((t - (f.durationSec - 3.4)) / 3);
    if (end > 0) {
      pose.pos.add(new THREE.Vector3(-1.6 * end, 1.6 * end, 0.8 * end));
      pose.target.add(new THREE.Vector3(-1.2 * end, 0, 0));
    }
    // The owner's drag: orbit round the target, easing home after 3 s idle.
    this.applyUserOrbit(pose);
    // Keep the lens above the world's surface.
    const kit = kitOf(act)!;
    pose.pos.y = Math.max(pose.pos.y, kit.surfaceY(pose.pos.x, pose.pos.z) + 0.12);
    if (act.world === "marble-machine" && shot.macro < 1) {
      // Never inside the machine: over its lanes (and the back machine of gears and
      // conveyors beside them) the lens rises above the tallest tube and wheel.
      const W = ((Math.max(1, f.concept.count) - 1) / 2) * MACHINE_LANE + 2.9;
      const inside = 1 - smooth((Math.abs(pose.pos.z) - W) / 1.1);
      const top = 2.35;
      if (pose.pos.y < top) pose.pos.y += (top - pose.pos.y) * inside * (1 - shot.macro);
    }
    // Anything nearer the lens than the subject dissolves (see `fadeNearCamera`).
    {
      const d = pose.pos.distanceTo(pose.target);
      // Gone nearer than 55% of the subject's distance, whole again by 85%.
      CAM_FADE.value.set(d * 0.55, d * 0.85);
    }
    this.camera.position.copy(pose.pos);
    this.camera.fov = pose.fov;
    this.camera.updateProjectionMatrix();
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(pose.target);
    if (shot.roll) this.camera.rotateZ(shot.roll);
    this.camera.updateMatrixWorld();

    const [dx, dy, dz] = look.key?.dir ?? [0, 1, 0];
    this.key.position.set(focus.x + dx * 10, focus.y + dy * 10, focus.z + dz * 10);
    this.key.target.position.copy(focus);

    if (this.bokeh) {
      const u = this.bokeh.uniforms as unknown as Record<string, { value: number }>;
      u.focus.value = this.camera.position.distanceTo(pose.target);
      const macro = style === "macro" ? 1 : style === "follow" ? 0.45 : 0.25;
      // A macro moment: a razor-thin plane of focus on the one body.
      const ap = 0.0018 * macro * (1 - end * 0.7);
      u.aperture.value = ap + (0.004 - ap) * shot.macro;
      u.maxblur.value = 0.009 * macro + (0.012 - 0.009 * macro) * shot.macro;
    }

    for (const w of this.worlds) {
      if (!w.kit) continue;
      // Worlds far from the playhead skip their per-frame work — except Blocks,
      // whose pieces stay on screen and must re-settle after a long scrub
      // (it only touches the pieces near t, so it is cheap).
      if (w.kit.kind !== "blocks" && (t < w.act.startSec - 2 || t > w.act.endSec + 3)) continue;
      w.kit.update(vt, focus.x);
    }
    this.cast?.update(vt, this.camera, look.castLight * (1 - 0.75 * shot.macro));
    this.fx?.update(t, vt, (tt, out) => this.cast?.heroAt(0, tt, out) ?? null);
    this.composer.render();
  }

  /**
   * The moments' camera: slow-motion whip, gravity-flip roll, macro dive,
   * split punch-in. Pure in t (the user's orbit is applied separately).
   */
  private momentShot(f: WorldFilm, t: number, vt: number, live: Moment[], base: CamPose): { pose: CamPose; roll: number; macro: number } {
    let pose = base;
    let roll = 0;
    let macro = 0;
    const ramp = (m: Moment, inS: number, outS: number) => smooth((t - m.startSec) / inS) * (1 - smooth((t - (m.endSec - outS)) / outS));
    for (const m of live) {
      if (m.kind === "macro" && this.cast) {
        const k = ramp(m, 0.55, 0.55);
        const hero = this.cast.heroAt(m.voice ?? 0, vt, new THREE.Vector3());
        if (hero && k > 0) {
          const r = this.film ? bodyRadius(this.film) : 0.1;
          const person = f.concept.cast === "person";
          // A person is framed head to toe (r is their height); a ball fills a third of the frame.
          const dist = person ? Math.max(2, Math.min(4.2, r * 3.8)) : Math.max(0.42, Math.min(1.3, r * 6.5));
          if (person) hero.y += r * 0.45;
          // Low and beside the body, drifting round it a little over the two bars.
          const a = m.dir * (0.9 + (t - m.startSec) * 0.12);
          const pos = hero.clone().add(new THREE.Vector3(-Math.cos(a) * dist, dist * 0.32, Math.sin(a) * dist));
          pose = { pos: pose.pos.clone().lerp(pos, k), target: pose.target.clone().lerp(hero, k), fov: pose.fov + ((person ? 32 : 26) - pose.fov) * k };
          macro = Math.max(macro, k);
        }
      } else if (m.kind === "slowmo-orbit") {
        // A whip half-way round and back, fastest in the middle — round the hero itself.
        const k = (t - m.startSec) / Math.max(0.2, m.endSec - m.startSec);
        const hold = Math.sin(Math.PI * Math.max(0, Math.min(1, k)));
        const hero = this.cast?.heroAt(m.voice ?? 0, vt, new THREE.Vector3());
        if (hero) {
          const shift = hero.sub(pose.target).multiplyScalar(Math.min(1, hold * 1.6));
          pose = { pos: pose.pos.clone().add(shift), target: pose.target.clone().add(shift), fov: pose.fov };
        }
        const yaw = m.dir * Math.PI * Math.sin(Math.PI * Math.max(0, Math.min(1, k))) ** 2;
        const off = pose.pos.clone().sub(pose.target).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
        off.multiplyScalar(1 - 0.18 * Math.sin(Math.PI * Math.max(0, Math.min(1, k))));
        pose = { pos: pose.target.clone().add(off), target: pose.target, fov: pose.fov };
      } else if (m.kind === "gravity-flip") {
        roll = m.dir * Math.PI * ramp(m, 0.9, 0.9);
      } else if (m.kind === "split") {
        const age = vt - m.peakSec;
        if (age > -0.3 && age < 1.2) {
          const punch = age < 0 ? smooth((age + 0.3) / 0.3) : Math.exp(-age * 2.5);
          pose = { ...pose, fov: pose.fov * (1 - 0.16 * punch) };
        }
      } else if (m.kind === "shatter") {
        // Pull back and rise slowly to watch the glass fall.
        const k = smooth((vt - m.peakSec) / 3);
        if (k > 0) pose = { pos: pose.pos.clone().add(new THREE.Vector3(-0.6 * k, 0.9 * k, 0.4 * k)), target: pose.target, fov: pose.fov };
      }
    }
    return { pose, roll, macro };
  }

  private applyUserOrbit(pose: CamPose) {
    const wall = now();
    const dt = Math.min(0.1, Math.max(0, (wall - this.lastWall) / 1000));
    this.lastWall = wall;
    if (wall - this.lastOrbit > 3000) {
      const k = Math.exp(-dt * 2.2);
      this.userYaw *= k;
      this.userPitch *= k;
      if (Math.abs(this.userYaw) < 1e-4) this.userYaw = 0;
      if (Math.abs(this.userPitch) < 1e-4) this.userPitch = 0;
    }
    if (!this.userYaw && !this.userPitch) return;
    const off = pose.pos.clone().sub(pose.target);
    off.applyAxisAngle(new THREE.Vector3(0, 1, 0), this.userYaw);
    const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), off).normalize();
    if (right.lengthSq() > 0.5) off.applyAxisAngle(right, -this.userPitch);
    pose.pos.copy(pose.target).add(off);
  }

  private expireGuests(t: number) {
    if (!this.guests.length) return;
    const wall = now();
    const keep = this.guests.filter((g) => g.expires > wall);
    // A scrub back past a guest also sends it home.
    const f = this.film;
    const ahead = f ? keep.filter((g) => (f.landings.find((l) => l.id === g.id)?.atSec ?? 0) > t - 3) : keep;
    if (ahead.length !== this.guests.length) {
      this.guests = ahead;
      if (!ahead.length) {
        this.cast?.clearGuests();
        this.guestTaken.clear();
      }
    }
  }

  private clear() {
    for (const w of this.worlds) w.kit?.dispose();
    this.worlds = [];
    this.cast?.dispose();
    this.cast = null;
    this.fx?.dispose();
    this.fx = null;
    this.guests = [];
    this.guestTaken.clear();
  }

  dispose() {
    this.clear();
    this.composer.dispose();
  }
}

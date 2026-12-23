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
// ---------------------------------------------------------------------------

import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { BokehPass } from "three/examples/jsm/postprocessing/BokehPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { Quality } from "../../player";
import { actAt, focusAt, sectionAt, type WorldAct, type WorldFilm } from "../film";
import { PALETTES, type CameraStyle, type WorldKind } from "../grammar";
import { buildCast, type CastKit } from "./cast";
import { hash01, landingsNear, reachOf, type WorldFactory, type WorldKit, type WorldLook } from "./kit";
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
};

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
  const big = (world === "clouds" ? 1.35 : world === "keyboard" ? 1.15 : world === "puddles" ? 1.2 : world === "blocks" ? 1.9 : 1) * reach;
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
  private worlds: { act: WorldAct; kit: WorldKit }[] = [];
  private cast: CastKit | null = null;
  private film: WorldFilm | null = null;
  private env: THREE.Texture | null = null;
  private bg = new THREE.Color();
  private focus = new THREE.Vector3();

  constructor(private renderer: THREE.WebGLRenderer, private quality: Quality, width: number, height: number) {
    this.scene.add(this.hemi, this.key, this.key.target);
    this.scene.fog = new THREE.Fog("#000000", 4, 20);
    this.scene.background = this.bg;
    const pmrem = new THREE.PMREMGenerator(renderer);
    this.env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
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
    this.clear();
    this.film = film;
    this.reach = reachOf(film);
    const pal = PALETTES[film.concept.palette];
    for (const act of film.acts) {
      const landings = film.landings.filter((l) => l.atSec >= act.startSec - 0.001 && l.atSec < act.endSec);
      const kit = FACTORIES[act.world]({ film, act, landings, pal, quality: this.quality, scene: this.scene, renderer: this.renderer });
      this.worlds.push({ act, kit });
    }
    this.cast = buildCast(film, this.scene, this.quality);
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
      const k = Math.exp(-d * d) * (l.voice === 0 ? 1.6 : 1);
      wy += l.pos.y * k;
      wz += l.pos.z * k;
      w += k;
    }
    return this.focus.set(x, w > 0 ? wy / w : 0.2, w > 0 ? wz / w : 0);
  }

  render(t: number) {
    const f = this.film;
    if (!f) return;
    const style = f.concept.camera;
    const act = actAt(f, t);
    const actIdx = f.acts.indexOf(act);

    // Look: blend into the next act over the last 0.8 s of this one.
    const kitOf = (a: WorldAct) => this.worlds.find((w) => w.act === a)?.kit;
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
    const focus = this.focusPoint(f, t).clone();
    const secIdx = f.sections.indexOf(sectionAt(f, t));
    const sec = f.sections[secIdx];
    let pose = poseFor(style, act.world, focus, secIdx, t, this.reach);
    if (secIdx > 0 && t - sec.startSec < 1.2) {
      const a = poseFor(style, actAt(f, sec.startSec - 0.01).world, focus, secIdx - 1, t, this.reach);
      const k = smooth((t - sec.startSec) / 1.2);
      pose = { pos: a.pos.lerp(pose.pos, k), target: a.target.lerp(pose.target, k), fov: a.fov + (pose.fov - a.fov) * k };
    }
    // The ending: rise and pull back to see the lit passage.
    const end = smooth((t - (f.durationSec - 3.4)) / 3);
    if (end > 0) {
      pose.pos.add(new THREE.Vector3(-1.6 * end, 1.6 * end, 0.8 * end));
      pose.target.add(new THREE.Vector3(-1.2 * end, 0, 0));
    }
    // Keep the lens above the world's surface.
    const kit = kitOf(act)!;
    pose.pos.y = Math.max(pose.pos.y, kit.surfaceY(pose.pos.x, pose.pos.z) + 0.12);
    this.camera.position.copy(pose.pos);
    this.camera.fov = pose.fov;
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(pose.target);
    this.camera.updateMatrixWorld();

    const [dx, dy, dz] = look.key?.dir ?? [0, 1, 0];
    this.key.position.set(focus.x + dx * 10, focus.y + dy * 10, focus.z + dz * 10);
    this.key.target.position.copy(focus);

    if (this.bokeh) {
      const u = this.bokeh.uniforms as unknown as Record<string, { value: number }>;
      u.focus.value = this.camera.position.distanceTo(pose.target);
      const macro = style === "macro" ? 1 : style === "follow" ? 0.45 : 0.25;
      u.aperture.value = 0.0018 * macro * (1 - end * 0.7);
      u.maxblur.value = 0.009 * macro;
    }

    for (const w of this.worlds) {
      // Worlds far from the playhead skip their per-frame work — except Blocks,
      // whose pieces stay on screen and must re-settle after a long scrub
      // (it only touches the pieces near t, so it is cheap).
      if (w.kit.kind !== "blocks" && (t < w.act.startSec - 2 || t > w.act.endSec + 3)) continue;
      w.kit.update(t, focus.x);
    }
    this.cast?.update(t, this.camera, look.castLight);
    this.composer.render();
  }

  private clear() {
    for (const w of this.worlds) w.kit.dispose();
    this.worlds = [];
    this.cast?.dispose();
    this.cast = null;
  }

  dispose() {
    this.clear();
    this.env?.dispose();
    this.composer.dispose();
  }
}

"use client";

// ---------------------------------------------------------------------------
// The arena, on Babylon.js.
//
// The match sim (useMatch) owns time; this only draws it. Every frame it reads
// stateRef, poses the fighters, moves the camera, and writes the nameplate and
// damage-number projections the DOM HUD draws. React mounts it once and never
// re-renders it during a match.
//
// window.__gameQA is the evidence tools/game-qa reads: real fps, draw calls,
// triangles, what loaded, which clips each rig actually has, and errors. It is
// never a score — only measurements.
// ---------------------------------------------------------------------------

import { useEffect, useRef, useState } from "react";
import {
  Color3,
  DefaultRenderingPipeline,
  Engine,
  GlowLayer,
  ImageProcessingConfiguration,
  Scene,
  SceneInstrumentation,
  SSAO2RenderingPipeline,
  SharpenPostProcess,
  FSR1RenderingPipeline,
  Matrix,
  UniversalCamera,
  Vector3,
} from "./babylon/bjs";
import { buildWorld, type World } from "./babylon/world";
import { FighterView, loadFighter } from "./babylon/fighters";
import { SoldierView, hasSoldier, loadPosterBody, loadSoldier, loadWarrior } from "./babylon/soldier";
import { useLook } from "./look";
import { Fx } from "./babylon/fx";
import { framing, newRig, projectOverlay, updateCamera, youOnScreen } from "./babylon/rig";
import { ObjectiveView } from "./babylon/objectives";
import type { ArenaProps } from "./Arena";
import { gameMap } from "@/lib/gods-army/maps";
import { skinFor } from "@/lib/gods-army/vision";
import { aimAt, lockTarget, rayHit, weaponOf, type Actor } from "@/lib/gods-army/engine";
import { PITCH_MAX, PITCH_MIN } from "./useControls";

export interface GameQA {
  renderer: "babylon";
  map: string;
  ready: boolean;
  loadSeconds: number | null;
  fps: number;
  frameMs: number;
  drawCalls: number;
  triangles: number;
  activeMeshes: number;
  fighters: { id: string; fighterId: string; skin: string; clips: string[] }[];
  missingAssets: string[];
  errors: string[];
  frames: number;
  gpu: string;
  /** Where your own fighter sits on screen, 0 top to 1 bottom; null = off screen. */
  youAt: number | null;
  /** Frames since load where your own fighter was not on screen while alive. */
  youMissing: number;
  /** The fighter under the crosshair right now, if any. */
  aimAt?: string | null;
  /** Set in the poster copy when FSR is upscaling the frame. */
  upscale?: string;
  /** Frames your own fighter stood over the crosshair (it fades when it does). */
  selfBlocked?: number;
  /** Frames the aim assist eased the view onto a target. */
  assistFrames?: number;
}

declare global {
  interface Window {
    __gameQA?: GameQA;
    __gaStill?: { x: number; y: number; z: number; tx: number; ty: number; tz: number; fov?: number };
    /** QA only: where the nearest enemy you can actually see sits on screen. */
    __gaAimHelp?: () => { dx: number; dy: number; fov: number; h: number; id: string; dist: number } | null;
  }
}

export default function BabylonArena(props: ArenaProps) {
  const look = useLook();
  const lookRef = useRef(look);
  lookRef.current = look;
  const { stateRef, mapId, viewerTeam, freeForAll, overlayRef, camYawRef, camPitchRef, aimRef, aimFixRef, quality } = props;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState<string | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const t0 = performance.now();
    const map = gameMap(mapId);
    const errors: string[] = [];
    const qa: GameQA = {
      renderer: "babylon",
      map: mapId,
      ready: false,
      loadSeconds: null,
      fps: 0,
      frameMs: 0,
      drawCalls: 0,
      triangles: 0,
      activeMeshes: 0,
      fighters: [],
      missingAssets: [],
      errors,
      frames: 0,
      gpu: "",
      youAt: null,
      youMissing: 0,
    };
    window.__gameQA = qa;
    const onErr = (e: ErrorEvent) => errors.push(String(e.message).slice(0, 200));
    window.addEventListener("error", onErr);

    let engine: Engine;
    try {
      engine = new Engine(canvas, quality === "high", { preserveDrawingBuffer: true, stencil: true, powerPreference: "high-performance" }, false);
    } catch (e) {
      setFailed(e instanceof Error ? e.message : "WebGL is not available on this device.");
      return;
    }
    // The poster copy upscales the whole frame with AMD FidelityFX Super
    // Resolution: the canvas is drawn at twice its CSS pixels, FSR renders the
    // scene at two thirds of that (still more pixels than the original game
    // draws) and its edge-aware upscale and sharpen fill in the rest.
    const upscale = lookRef.current === "poster" && quality === "high";
    const dpr = upscale ? 2 : Math.min(window.devicePixelRatio || 1, quality === "high" ? 1.5 : 1);
    engine.setHardwareScalingLevel(1 / dpr);
    qa.gpu = engine.getGlInfo().renderer ?? "";

    const scene = new Scene(engine);
    scene.useRightHandedSystem = true; // same handedness as the sim (and the three.js build before it)
    scene.skipPointerMovePicking = true;
    scene.imageProcessingConfiguration.toneMappingEnabled = true;
    scene.imageProcessingConfiguration.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
    scene.imageProcessingConfiguration.contrast = 1.12;

    const camera = new UniversalCamera("cam", new Vector3(0, 6, -10), scene);
    camera.minZ = 0.1;
    camera.maxZ = 900;
    camera.inputs.clear();
    const rig = newRig();

    const glow = new GlowLayer("glow", scene, { mainTextureSamples: quality === "high" ? 4 : 1, blurKernelSize: 48 });
    glow.intensity = map.gimmick === "bloom" ? 0.85 : 0.6;
    // Only what is meant to shine glows: halos, eyes, weapon strips, tracers,
    // light strips. Everything else (shields, bodies) would bloom into blobs.
    glow.customEmissiveColorSelector = (mesh, _sub, material, result) => {
      const g = (mesh.metadata as { glow?: boolean | string } | null)?.glow;
      const e = (material as unknown as { emissiveColor?: Color3 }).emissiveColor;
      const ok = g === true || (g === "eyes" && /eye|pupil|iris|glow/i.test(material.name));
      if (ok && e) result.set(e.r, e.g, e.b, 1);
      else result.set(0, 0, 0, 0);
    };

    const pipe = new DefaultRenderingPipeline("post", true, scene, [camera]);
    pipe.fxaaEnabled = true;
    pipe.bloomEnabled = true;
    pipe.bloomThreshold = 0.82;
    pipe.bloomWeight = map.gimmick === "bloom" ? 0.55 : 0.32;
    pipe.bloomKernel = 64;
    pipe.bloomScale = 0.5;
    pipe.imageProcessingEnabled = true;
    pipe.imageProcessing.toneMappingEnabled = true;
    pipe.imageProcessing.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
    pipe.imageProcessing.vignetteEnabled = true;
    pipe.imageProcessing.vignetteWeight = 1.6;
    pipe.imageProcessing.vignetteColor = new Color3(0, 0, 0).toColor4(1);
    pipe.imageProcessing.contrast = 1.12;
    if (quality === "high") {
      pipe.grainEnabled = true;
      pipe.grain.intensity = 6;
      pipe.grain.animated = true;
      pipe.chromaticAberrationEnabled = true;
      pipe.chromaticAberration.aberrationAmount = 0;
      try {
        // Geometry buffer, not prepass: prepass makes every outline and
        // unlit material draw into MRT targets it has no outputs for.
        const ssao = new SSAO2RenderingPipeline("ssao", scene, { ssaoRatio: 0.5, blurRatio: 0.5 }, [camera], true);
        ssao.radius = 1.2;
        ssao.totalStrength = 1.1;
        ssao.samples = 16;
        ssao.maxZ = 120;
        // See-through things (zone light, tracers, smoke) are not walls: kept out of
        // the depth the shading reads, or they come out as black slabs.
        const gb = scene.geometryBufferRenderer;
        if (gb) gb.renderTransparentMeshes = false;
      } catch (e) {
        errors.push(`SSAO unavailable: ${e instanceof Error ? e.message : e}`);
      }
      // The useful half of FidelityFX: FSR's contrast-adaptive sharpen, run at
      // full resolution. FSR proper renders the scene smaller and upscales it,
      // which would soften every face to buy frames we are not short of.
      if (upscale) {
        // Last on the camera, so it upscales the finished frame. Its own
        // contrast-adaptive sharpen replaces the plain one.
        const fsr = new FSR1RenderingPipeline("fsr", scene, [camera]);
        if (fsr.isSupported) {
          fsr.scaleFactor = FSR1RenderingPipeline.SCALE_QUALITY;
          fsr.sharpnessStops = 0.25;
          qa.upscale = `fsr1 x${FSR1RenderingPipeline.SCALE_QUALITY}`;
        } else {
          fsr.dispose();
          errors.push("FSR unsupported here; drawing without it");
        }
      } else {
        const sharp = new SharpenPostProcess("sharpen", 1, camera);
        sharp.edgeAmount = 0.22;
        sharp.colorAmount = 1;
      }
    }

    const instr = new SceneInstrumentation(scene);
    instr.captureFrameTime = true;

    let world: World | null = null;
    let fx: Fx | null = null;
    let objView: ObjectiveView | null = null;
    const views = new Map<string, FighterView | SoldierView>();
    const pending = new Set<string>();
    let disposed = false;

    const spawnView = (a: Actor) => {
      const key = a.id;
      if (pending.has(key)) return;
      pending.add(key);
      // Your own body is drawn in the host you enlisted in on the deploy
      // screen, not a hard-coded holy. Choose the fallen and you deploy as the
      // demon the enemy already saw — horns, membrane wings, ember motes.
      const skin = skinFor(viewerTeam, a.team, freeForAll, stateRef.current?.youSide);
      // THE FIGHTER YOU PICKED IS THE BODY YOU PLAY. Each of the thirteen has
      // its own soldier — its own head, build and height on an armoured,
      // winged frame, painted holy or fallen by Faction Vision. The two v2
      // warriors (Seraph Lion, Hellbear) used to load FIRST, so every fighter
      // on a side was the same body with a different tint: pick the mantis,
      // deploy as the bear. They are the fallback now, and the animal model
      // the fallback after that.
      const animal = () => loadFighter(scene, a.fighterId).then((c) => new FighterView(scene, c, a, skin, world?.shadow ?? null, glow) as FighterView | SoldierView);
      const warrior = () =>
        loadWarrior(scene, skin)
          .then((files) => (files ? (new SoldierView(scene, files, a, skin, world?.shadow ?? null, glow) as FighterView | SoldierView) : animal()))
          .catch((e) => {
            errors.push(`warrior ${skin}: ${e instanceof Error ? e.message : e}`);
            return animal();
          });
      const soldier = () =>
        hasSoldier(a.fighterId)
          ? loadSoldier(scene, a.fighterId)
              .then((files) => new SoldierView(scene, files, a, skin, world?.shadow ?? null, glow) as FighterView | SoldierView)
              .catch((e) => {
                errors.push(`soldier ${a.fighterId}: ${e instanceof Error ? e.message : e}`);
                return warrior();
              })
          : warrior();
      // A load that never settles used to leave the arena with nameplates and
      // no bodies, silently. Say where it is stuck.
      const stage = "soldier";
      const born = performance.now();
      const watchdog = window.setTimeout(() => {
        if (pending.has(key)) errors.push(`fighter ${a.fighterId} still loading after 15 s (${stage}, ${Math.round(performance.now() - born)} ms)`);
      }, 15000);
      // The poster copy: a fighter drawn whole from its own poster, when one
      // is built for it. Anything that fails falls back to the normal chain.
      const make =
        lookRef.current === "poster"
          ? loadPosterBody(scene, a.fighterId, skin)
              .then((files) => (files ? (new SoldierView(scene, files, a, skin, world?.shadow ?? null, glow) as FighterView | SoldierView) : soldier()))
              .catch((e) => {
                errors.push(`poster body ${a.fighterId}: ${e instanceof Error ? e.message : e}`);
                return soldier();
              })
          : soldier();
      make
        .then((v) => {
          if (disposed) {
            v.dispose();
            return;
          }
          const old = views.get(key);
          old?.dispose();
          views.set(key, v);
          qa.fighters = [...views.entries()].map(([id, x]) => ({ id, fighterId: x.fighterId, skin: x.skin, clips: [...x.clipsFound] }));
        })
        .catch((e) => errors.push(`fighter ${a.fighterId}: ${e instanceof Error ? e.message : e}`))
        .finally(() => {
          window.clearTimeout(watchdog);
          pending.delete(key);
        });
    };

    buildWorld(scene, map, quality)
      .then((w) => {
        if (disposed) return;
        world = w;
        qa.missingAssets = w.missing;
        fx = new Fx(scene, quality, map.blocks);
        return scene.whenReadyAsync();
      })
      .then(() => {
        if (disposed) return;
        qa.ready = true;
        qa.loadSeconds = Math.round((performance.now() - t0) / 100) / 10;
        setLoading(false);
      })
      .catch((e) => {
        // A dev-mode remount disposes the first scene mid-load; that is not a failure.
        if (disposed) return;
        errors.push(`world: ${e instanceof Error ? e.message : e}`);
        setFailed("The arena didn't load. Check your connection and try again.");
      });

    if (process.env.NODE_ENV !== "production") {
      (window as unknown as Record<string, unknown>).__ga = { scene, engine, camera, map };
    }

    let last = performance.now();
    let qaAt = 0;
    // Recoil the player has to hold down: each shot lifts the view (and the
    // aim with it); most of it settles back once the trigger is let go.
    const recoil = { debt: 0, lastShot: 0 };
    engine.runRenderLoop(() => {
      const now = performance.now();
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const s = stateRef.current;
      if (s && world) {
        // Fighters: create on first sight, rebuild if one switches animal.
        for (const a of s.actors) {
          const v = views.get(a.id);
          if (!v || v.fighterId !== a.fighterId) spawnView(a);
          else {
            const wasAlive = v.wasAlive;
            v.update(a, s, dt, viewerTeam);
            if (wasAlive && !a.alive) fx?.death(new Vector3(a.pos.x, a.y + v.height * 0.5, a.pos.z), v.skin === "holy");
          }
        }
        for (const [id, v] of views) {
          if (!s.actors.some((a) => a.id === id)) {
            v.dispose();
            views.delete(id);
          }
        }
        // Muzzle flashes from whoever just fired.
        for (const a of s.actors) {
          const v = views.get(a.id);
          if (!v || !a.alive) continue;
          if (v.justFired) {
            const ally = a.you || (freeForAll ? false : a.team === viewerTeam);
            const w = weaponOf(a);
            for (const m of v.muzzles) fx?.flash(m, ally, a.you, w.id, a.yaw);
            if (a.you) {
              rig.kick = Math.min(1.6, rig.kick + (w.pellets > 1 || w.id === "sniper" ? 1.4 : 0.45));
              if (w.pellets > 1 || w.id === "sniper") rig.shake = Math.min(1, rig.shake + 0.35);
              const k = w.kick * (a.ads ? 0.65 : 1) * (a.crouch ? 0.8 : 1);
              if (camPitchRef) camPitchRef.current = Math.max(PITCH_MIN, Math.min(PITCH_MAX, (camPitchRef.current ?? 0) + k));
              camYawRef.current = (camYawRef.current ?? 0) + (Math.random() - 0.45) * 2 * w.kickSide;
              recoil.debt += k;
              recoil.lastShot = now;
            }
          }
        }
        fx?.update(
          s,
          viewerTeam,
          freeForAll,
          dt,
          (id) => views.get(id)?.skin ?? null,
          (id) => views.get(id)?.hitFlash(),
        );
        world.tick(s.t);
        // Domination zones, flags: made on first sight of a state that has them.
        if (s.obj && !objView) objView = new ObjectiveView(scene, s);
        objView?.update(s, viewerTeam, now / 1000);

        const aspect = engine.getRenderWidth() / Math.max(1, engine.getRenderHeight());
        const me = s.actors.find((a) => a.id === s.youId);
        const mySize = (me && views.get(me.id)?.height) || 2.6;
        // The climb pulls back the whole time: under sustained fire it settles
        // a couple of degrees up (rate x kick / 3), and snaps home once the
        // trigger is let go. Without the in-fire pull a held trigger walked the
        // view into the sky — every round missed and your fighter fell off
        // the bottom of the screen (measured: 0 hits in 97 rounds).
        if (recoil.debt > 0 && camPitchRef && me) {
          const w = weaponOf(me);
          const firing = now - recoil.lastShot < 1000 / w.rate + 80;
          const r = recoil.debt * (1 - Math.exp(-(firing ? 3 : 10) * dt));
          camPitchRef.current = Math.max(PITCH_MIN, (camPitchRef.current ?? 0) - r);
          recoil.debt -= r;
          if (recoil.debt < 1e-4) recoil.debt = 0;
        }
        const myWeapon = me ? weaponOf(me) : null;
        const aimNow = me?.alive ? (aimRef?.current ?? 0) : 0;
        // Aim assist, the console kind: while you shoot or aim and an enemy
        // is close to the crosshair, the view eases onto them. Only sideways
        // (bullets already settle on the body's height), only inside about
        // 8 degrees, and never through cover (the lock needs a clear line).
        if (me?.alive && myWeapon) {
          const engaged = now - recoil.lastShot < 300 || aimNow > 0.3;
          const lock = engaged ? lockTarget(s, me) : null;
          if (lock) {
            const want = Math.atan2(lock.target.pos.x - me.pos.x, lock.target.pos.z - me.pos.z);
            let d = want - (camYawRef.current ?? 0);
            while (d > Math.PI) d -= Math.PI * 2;
            while (d < -Math.PI) d += Math.PI * 2;
            const window_ = Math.max(0.05, Math.min(0.14, 1.6 / Math.max(1, lock.dist)));
            if (Math.abs(d) < window_) {
              const k = 1 - Math.exp(-(aimNow > 0.5 ? 7 : 4.5) * dt);
              camYawRef.current = (camYawRef.current ?? 0) + d * k;
              qa.assistFrames = (qa.assistFrames ?? 0) + 1;
            }
          }
        }
        const scoped = !!myWeapon && myWeapon.id === "sniper" && aimNow > 0.85;
        updateCamera(camera, rig, s, map, camYawRef.current ?? me?.yaw ?? 0, dt, aspect, mySize, {
          pitch: me?.alive ? (camPitchRef?.current ?? 0) : 0,
          aim: aimNow,
          zoom: myWeapon?.zoom,
          scoped,
        });
        // Dev only: a fixed camera for the map cards on the Battle screen
        // (tools/game-qa/projects/gods-army/map-cards.mjs sets it).
        const still = process.env.NODE_ENV !== "production" ? window.__gaStill : undefined;
        if (still) {
          camera.position.set(still.x, still.y, still.z);
          camera.setTarget(new Vector3(still.tx, still.ty, still.tz));
          camera.fov = still.fov ?? camera.fov;
        }
        // Scoped, your own body would fill the lens.
        const myView = me ? views.get(me.id) : undefined;
        if (myView) myView.root.setEnabled(!scoped || !me?.alive);
        // Your own fighter must never hide what you are shooting at. When the
        // camera comes in close (cover behind you, a wall at your back) the
        // body can stand over the crosshair: it goes see-through until the
        // view is clear again.
        if (myView instanceof SoldierView && me) {
          const ray = camera.getForwardRay(1);
          const blocked = me.alive && !scoped && overCrosshair(ray.origin, ray.direction, me.pos.x, me.pos.z, me.y, myView.height);
          const goal = blocked ? 0.22 : 1;
          myView.selfFade += (goal - myView.selfFade) * (1 - Math.exp(-(blocked ? 18 : 6) * dt));
          if (blocked) qa.selfBlocked = (qa.selfBlocked ?? 0) + 1;
        }
        // Where the crosshair really points: the first thing on the ray
        // through the middle of the screen, past your own fighter.
        if (aimFixRef?.current && me?.alive) {
          const ray = camera.getForwardRay(240);
          const o = ray.origin;
          const d = ray.direction;
          const toMe = (me.pos.x - o.x) * d.x + (me.y + 1.3 - o.y) * d.y + (me.pos.z - o.z) * d.z;
          const hit = rayHit(s, map, { x: o.x, y: o.y, z: o.z }, { x: d.x, y: d.y, z: d.z }, 240, me.id, Math.max(0.5, toMe + 1));
          const fix = aimAt(me, { x: o.x + d.x * hit.dist, y: o.y + d.y * hit.dist, z: o.z + d.z * hit.dist });
          if (fix) {
            aimFixRef.current.yaw = fix.yaw;
            aimFixRef.current.pitch = fix.pitch;
            aimFixRef.current.at = performance.now();
          } else aimFixRef.current.at = 0;
          qa.aimAt = hit.actor;
        }
        const o = overlayRef.current;
        if (o) {
          projectOverlay(scene, camera, o, s, viewerTeam, dt, canvas.clientWidth, canvas.clientHeight, (fid) => {
            for (const v of views.values()) if (v.fighterId === fid) return v.height + 0.7;
            return 3;
          });
          if (quality === "high") pipe.chromaticAberration.aberrationAmount = o.hurt * 12;
        }
        if (s.phase === "live") {
          qa.youAt = youOnScreen(scene, camera, s, mySize, canvas.clientWidth, canvas.clientHeight);
          if (qa.youAt === null && me?.alive) qa.youMissing += 1;
        }
      } else {
        const f = framing(engine.getRenderWidth() / Math.max(1, engine.getRenderHeight()));
        camera.fov = f.fov;
      }
      scene.render();
      qa.frames += 1;
      if (now - qaAt > 1000) {
        qaAt = now;
        qa.fps = Math.round(engine.getFps());
        qa.frameMs = Math.round(instr.frameTimeCounter.lastSecAverage * 10) / 10;
        qa.drawCalls = instr.drawCallsCounter.current;
        qa.activeMeshes = scene.getActiveMeshes().length;
        qa.triangles = Math.round(scene.getActiveIndices() / 3);
      }
    });

    const onResize = () => engine.resize();
    window.addEventListener("resize", onResize);
    const ro = new ResizeObserver(onResize);
    ro.observe(canvas);

    // The playtest aims the way a person does: find an enemy you can see, put
    // the crosshair on their chest. This hands it where that enemy is on screen.
    window.__gaAimHelp = () => {
      const s = stateRef.current;
      const me = s?.actors.find((x) => x.id === s.youId);
      if (!s || !me?.alive) return null;
      const w = engine.getRenderWidth();
      const h = engine.getRenderHeight();
      const vp = camera.viewport.toGlobal(w, h);
      const tm = scene.getTransformMatrix();
      const o = camera.position;
      let best: { dx: number; dy: number; fov: number; h: number; id: string; dist: number } | null = null;
      for (const e of s.actors) {
        if (!e.alive || e.team === me.team || e.id === me.id) continue;
        const chest = new Vector3(e.pos.x, e.y + 1.4, e.pos.z);
        const p = Vector3.Project(chest, Matrix.IdentityReadOnly, tm, vp);
        if (p.z < 0 || p.z > 1 || p.x < 0 || p.x > w || p.y < 0 || p.y > h) continue;
        const d = chest.subtract(o);
        const len = d.length();
        d.scaleInPlace(1 / len);
        const hit = rayHit(s, map, { x: o.x, y: o.y, z: o.z }, { x: d.x, y: d.y, z: d.z }, len + 1, me.id, 0.5);
        if (hit.actor !== e.id) continue;
        const dx = p.x - w / 2;
        const dy = p.y - h / 2;
        if (!best || Math.hypot(dx, dy) < Math.hypot(best.dx, best.dy)) best = { dx, dy, fov: camera.fov, h, id: e.id, dist: len };
      }
      return best;
    };

    return () => {
      disposed = true;
      delete window.__gaAimHelp;
      window.removeEventListener("resize", onResize);
      window.removeEventListener("error", onErr);
      ro.disconnect();
      for (const v of views.values()) v.dispose();
      objView?.dispose();
      engine.stopRenderLoop();
      scene.dispose();
      engine.dispose();
    };
  }, [mapId, viewerTeam, freeForAll, quality, stateRef, overlayRef, camYawRef, camPitchRef, aimRef, aimFixRef]);

  return (
    <div className="ga-arena">
      <canvas ref={canvasRef} className="ga-arena-canvas" aria-label="God's Army arena" />
      {loading && !failed && <div className="ga-arena-loading">Loading the arena…</div>}
      {failed && <div className="ga-arena-loading" role="alert">{failed}</div>}
    </div>
  );
}

/**
 * Does the line through the crosshair pass through your own fighter? The body
 * is taken as an upright column a little narrower than the fighter is tall,
 * which also covers the shoulders and the gun.
 */
function overCrosshair(o: Vector3, d: Vector3, x: number, z: number, y: number, height: number): boolean {
  const h2 = d.x * d.x + d.z * d.z;
  if (h2 < 1e-4) return false;
  const t = -((o.x - x) * d.x + (o.z - z) * d.z) / h2;
  if (t <= 0) return false;
  const px = o.x + d.x * t - x;
  const pz = o.z + d.z * t - z;
  const py = o.y + d.y * t;
  return Math.hypot(px, pz) < height * 0.2 && py > y + 0.2 && py < y + height * 1.02;
}

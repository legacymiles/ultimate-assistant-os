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
  UniversalCamera,
  Vector3,
} from "./babylon/bjs";
import { buildWorld, type World } from "./babylon/world";
import { FighterView, loadFighter } from "./babylon/fighters";
import { SoldierView, hasSoldier, loadSoldier, loadWarrior } from "./babylon/soldier";
import { Fx } from "./babylon/fx";
import { framing, newRig, projectOverlay, updateCamera, youOnScreen } from "./babylon/rig";
import type { ArenaProps } from "./Arena";
import { gameMap } from "@/lib/gods-army/maps";
import { skinFor } from "@/lib/gods-army/vision";
import type { Actor } from "@/lib/gods-army/engine";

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
}

declare global {
  interface Window {
    __gameQA?: GameQA;
  }
}

export default function BabylonArena(props: ArenaProps) {
  const { stateRef, mapId, viewerTeam, freeForAll, overlayRef, camYawRef, camPitchRef, aimRef, quality } = props;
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
    const dpr = Math.min(window.devicePixelRatio || 1, quality === "high" ? 1.5 : 1);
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
      } catch (e) {
        errors.push(`SSAO unavailable: ${e instanceof Error ? e.message : e}`);
      }
    }

    const instr = new SceneInstrumentation(scene);
    instr.captureFrameTime = true;

    let world: World | null = null;
    let fx: Fx | null = null;
    const views = new Map<string, FighterView | SoldierView>();
    const pending = new Set<string>();
    let disposed = false;

    const spawnView = (a: Actor) => {
      const key = a.id;
      if (pending.has(key)) return;
      pending.add(key);
      const skin = a.you ? "holy" : skinFor(viewerTeam, a.team, freeForAll);
      // The v2 Angel / Demon warrior for the side this viewer sees; the older
      // per-fighter soldier, then the animal model, only if those fail to load.
      const animal = () => loadFighter(scene, a.fighterId).then((c) => new FighterView(scene, c, a, skin, world?.shadow ?? null, glow) as FighterView | SoldierView);
      const soldier = () =>
        hasSoldier(a.fighterId)
          ? loadSoldier(scene, a.fighterId)
              .then((files) => new SoldierView(scene, files, a, skin, world?.shadow ?? null, glow) as FighterView | SoldierView)
              .catch((e) => {
                errors.push(`soldier ${a.fighterId}: ${e instanceof Error ? e.message : e}`);
                return animal();
              })
          : animal();
      const make = loadWarrior(scene, skin)
        .then((files) => (files ? (new SoldierView(scene, files, a, skin, world?.shadow ?? null, glow) as FighterView | SoldierView) : soldier()))
        .catch((e) => {
          errors.push(`warrior ${skin}: ${e instanceof Error ? e.message : e}`);
          return soldier();
        });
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
        .finally(() => pending.delete(key));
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
            for (const m of v.muzzles) fx?.flash(m, ally, a.you);
            if (a.you) rig.kick = Math.min(1, rig.kick + 0.5);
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

        const aspect = engine.getRenderWidth() / Math.max(1, engine.getRenderHeight());
        const me = s.actors.find((a) => a.id === s.youId);
        const mySize = (me && views.get(me.id)?.height) || 2.6;
        updateCamera(camera, rig, s, map, camYawRef.current ?? me?.yaw ?? 0, dt, aspect, mySize, {
          pitch: me?.alive ? (camPitchRef?.current ?? 0) : 0,
          aim: me?.alive ? (aimRef?.current ?? 0) : 0,
        });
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

    return () => {
      disposed = true;
      window.removeEventListener("resize", onResize);
      window.removeEventListener("error", onErr);
      ro.disconnect();
      for (const v of views.values()) v.dispose();
      engine.stopRenderLoop();
      scene.dispose();
      engine.dispose();
    };
  }, [mapId, viewerTeam, freeForAll, quality, stateRef, overlayRef, camYawRef, camPitchRef, aimRef]);

  return (
    <div className="ga-arena">
      <canvas ref={canvasRef} className="ga-arena-canvas" aria-label="God's Army arena" />
      {loading && !failed && <div className="ga-arena-loading">Loading the arena…</div>}
      {failed && <div className="ga-arena-loading" role="alert">{failed}</div>}
    </div>
  );
}

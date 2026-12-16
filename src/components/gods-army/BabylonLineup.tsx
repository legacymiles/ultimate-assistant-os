"use client";

// ---------------------------------------------------------------------------
// The roster on one stage: every fighter, one faction look, idling side by
// side under the same light. Two jobs:
//   - ?lineup=holy | ?lineup=fallen  — the character sheet Game Studio's
//     visual QA captures and compares (window.__gameQA reports it like a match).
//   - <BabylonLineup only="bear" spin /> — the hero turntable on the deploy
//     and lobby screens.
// ---------------------------------------------------------------------------

import { useEffect, useRef } from "react";
import {
  Color3,
  Color4,
  DefaultRenderingPipeline,
  DirectionalLight,
  Engine,
  GlowLayer,
  HDRCubeTexture,
  HemisphericLight,
  ImageProcessingConfiguration,
  MeshBuilder,
  PBRMaterial,
  Scene,
  ShadowGenerator,
  UniversalCamera,
  Vector3,
} from "./babylon/bjs";
import { FighterView, loadFighter } from "./babylon/fighters";
import { SoldierView, hasSoldier, loadPosterBody, loadSoldier, loadWarrior } from "./babylon/soldier";
import { useLook } from "./look";
import { ASSET_ROOT, HDRIS } from "@/lib/gods-army/assets";
import { ROSTER, fighter } from "@/lib/gods-army/roster";
import type { Actor } from "@/lib/gods-army/engine";
import type { Skin } from "@/lib/gods-army/vision";
import type { GameQA } from "./BabylonArena";

function standIn(fighterId: string, i: number): Actor {
  const f = fighter(fighterId);
  return {
    id: `lineup${i}`,
    name: f.name,
    fighterId,
    team: 0,
    bot: true,
    you: false,
    pos: { x: 0, z: 0 },
    vel: { x: 0, z: 0 },
    yaw: 0,
    y: 0,
    hp: f.hp,
    maxHp: f.hp,
    alive: true,
    ammo: f.magazine,
    abilityUntil: 0,
  } as unknown as Actor;
}

export default function BabylonLineup({
  skin = "holy",
  only,
  spin = false,
  lite = false,
  className,
}: {
  skin?: Skin;
  only?: string;
  spin?: boolean;
  /** Small cards: no post-processing, 1x pixels. */
  lite?: boolean;
  className?: string;
}) {
  const look = useLook();
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ids = only ? [only] : ROSTER.map((r) => r.id);
    const engine = new Engine(canvas, true, { preserveDrawingBuffer: true, stencil: true }, false);
    engine.setHardwareScalingLevel(lite ? 1 : 1 / Math.min(window.devicePixelRatio || 1, 1.5));
    const scene = new Scene(engine);
    scene.useRightHandedSystem = true;
    scene.clearColor = new Color4(0, 0, 0, 0);
    const hdr = new HDRCubeTexture(`${ASSET_ROOT}/${HDRIS.sunset.file}`, scene, 128, false, true, false, true);
    scene.environmentTexture = hdr;
    scene.environmentIntensity = 1.1;
    const hemi = new HemisphericLight("h", new Vector3(0, 1, 0.3), scene);
    hemi.intensity = 0.7;
    const key = new DirectionalLight("k", new Vector3(-0.4, -1, 0.6).normalize(), scene);
    key.position = key.direction.scale(-30);
    key.intensity = 3.2;
    const shadow = new ShadowGenerator(1024, key);
    shadow.usePercentageCloserFiltering = true;
    shadow.darkness = 0.2;
    const floor = MeshBuilder.CreateDisc("floor", { radius: only ? 3 : 40, tessellation: 64 }, scene);
    floor.rotation.x = Math.PI / 2;
    const fm = new PBRMaterial("floorM", scene);
    fm.albedoColor = skin === "holy" ? new Color3(0.86, 0.82, 0.74) : new Color3(0.12, 0.08, 0.09);
    fm.roughness = 0.5;
    fm.metallic = 0.1;
    if (only) fm.alpha = 0.55;
    floor.material = fm;
    floor.receiveShadows = true;

    const glow = new GlowLayer("glow", scene, { blurKernelSize: 32 });
    glow.intensity = 0.6;
    glow.customEmissiveColorSelector = (mesh, _s, material, result) => {
      const g = (mesh.metadata as { glow?: boolean | string } | null)?.glow;
      const e = (material as unknown as { emissiveColor?: Color3 }).emissiveColor;
      if (e && (g === true || (g === "eyes" && /eye|pupil|iris/i.test(material.name)))) result.set(e.r, e.g, e.b, 1);
      else result.set(0, 0, 0, 0);
    };
    if (!lite) {
      const pipe = new DefaultRenderingPipeline("p", true, scene);
      pipe.fxaaEnabled = true;
      pipe.bloomEnabled = true;
      pipe.bloomThreshold = 0.85;
      pipe.bloomWeight = 0.3;
      pipe.imageProcessing.toneMappingEnabled = true;
      pipe.imageProcessing.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
    } else {
      scene.imageProcessingConfiguration.toneMappingEnabled = true;
      scene.imageProcessingConfiguration.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
    }

    const gap = 3.1;
    const width = (ids.length - 1) * gap;
    const cam = new UniversalCamera("c", only ? new Vector3(0, 1.7, 5.2) : new Vector3(0, 4.2, 15 + width * 0.32), scene);
    cam.setTarget(new Vector3(0, only ? 1.1 : 1.4, 0));
    cam.fov = only ? 0.7 : 0.9;
    cam.inputs.clear();

    const views: (FighterView | SoldierView)[] = [];
    const qa: GameQA = {
      renderer: "babylon",
      map: `lineup-${skin}`,
      ready: false,
      loadSeconds: null,
      fps: 0,
      frameMs: 0,
      drawCalls: 0,
      triangles: 0,
      activeMeshes: 0,
      fighters: [],
      missingAssets: [],
      errors: [],
      frames: 0,
      gpu: engine.getGlInfo().renderer ?? "",
      youAt: null,
      youMissing: 0,
    };
    if (!only) window.__gameQA = qa;
    const t0 = performance.now();
    let disposed = false;
    Promise.all(
      ids.map(async (id, i) => {
        try {
          const a = standIn(id, i);
          let v: FighterView | SoldierView;
          // Each fighter's own soldier, same as the arena draws. A lineup of
          // thirteen identical warriors told nobody which one they were picking.
          const poster = look === "poster" ? await loadPosterBody(scene, id, skin).catch(() => null) : null;
          const files = poster ?? (hasSoldier(id) ? await loadSoldier(scene, id).catch(() => null) : null);
          const warrior = files ? null : await loadWarrior(scene, skin).catch(() => null);
          if (files || warrior) {
            if (disposed) return;
            v = new SoldierView(scene, (files ?? warrior)!, a, skin, shadow, glow);
          } else {
            const c = await loadFighter(scene, id);
            if (disposed) return;
            v = new FighterView(scene, c, a, skin, shadow, glow);
          }
          v.root.position.x = -width / 2 + i * gap;
          v.root.rotation.y = only ? 0.5 : 0.35;
          views.push(v);
          if (only) {
            // Frame by the fighter's own height: a gnome and a bigfoot fill the card alike.
            const h = v.height;
            cam.position.set(0, h * 0.62, h * 1.75 + 1.4);
            cam.setTarget(new Vector3(0, h * 0.48, 0));
            floor.scaling.setAll(Math.max(1, h / 2.4));
          }
          qa.fighters.push({ id: a.id, fighterId: id, skin, clips: [...v.clipsFound] });
        } catch (e) {
          qa.errors.push(`${id}: ${e instanceof Error ? e.message : e}`);
          qa.missingAssets.push(id);
        }
      }),
    ).then(() => scene.whenReadyAsync()).then(() => {
      qa.ready = true;
      qa.loadSeconds = Math.round((performance.now() - t0) / 100) / 10;
    });
    if (!only && process.env.NODE_ENV !== "production") (window as unknown as Record<string, unknown>).__ga = { scene, engine, camera: cam };

    let last = performance.now();
    engine.runRenderLoop(() => {
      const now = performance.now();
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (spin) for (const v of views) v.root.rotation.y += dt * 0.5;
      scene.render();
      qa.frames += 1;
      qa.fps = Math.round(engine.getFps());
    });
    const ro = new ResizeObserver(() => engine.resize());
    ro.observe(canvas);
    return () => {
      disposed = true;
      ro.disconnect();
      for (const v of views) v.dispose();
      engine.stopRenderLoop();
      scene.dispose();
      engine.dispose();
    };
  }, [skin, only, spin, lite, look]);

  return <canvas ref={canvasRef} className={className ?? "ga-arena-canvas"} aria-label={only ? `${fighter(only).name}, turning` : "The God's Army roster"} />;
}

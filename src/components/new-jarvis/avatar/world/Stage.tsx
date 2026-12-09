"use client";

// ---------------------------------------------------------------------------
// The stage — the world engine mounted INSIDE the avatar's existing canvas.
// Same renderer, same camera, same character: the Rig keeps drawing the face
// and voice-driven mouth, the engine moves it around a world and builds
// everything else. The high tier adds bloom, depth of field and a vignette;
// a frame-time watch drops them (and then the pixel ratio) on a slow GPU.
// ---------------------------------------------------------------------------

import { useFrame, useThree } from "@react-three/fiber";
import { Bloom, DepthOfField, EffectComposer, Vignette } from "@react-three/postprocessing";
import type { DepthOfFieldEffect } from "postprocessing";
import { useEffect, useRef, useState, type MutableRefObject } from "react";
import * as THREE from "three";
import { WorldEngine, type ActorLink } from "./engine";
import type { Quality } from "./kit/types";

export interface StageProps {
  actor: MutableRefObject<THREE.Group | null>;
  link: ActorLink;
  quality: Quality;
  reduced: boolean;
  /** Read every frame, never re-rendered. */
  inputs: MutableRefObject<{
    voice: string;
    busy: boolean;
    audio: number;
    pointer: { x: number; y: number };
    primary: THREE.Color;
    secondary: THREE.Color;
  }>;
}

export function WorldStage({ actor, link, quality, reduced, inputs }: StageProps) {
  const { scene, gl, camera, size, setDpr } = useThree();
  // Made in an effect, not a memo: it changes the scene (fog, reflections),
  // and React's double mount in development would otherwise keep using one
  // it had already disposed.
  const [engine, setEngine] = useState<WorldEngine | null>(null);
  const [post, setPost] = useState(quality === "high");
  const dof = useRef<DepthOfFieldEffect>(null);
  const perf = useRef({ acc: 0, n: 0, strikes: 0 });

  useEffect(() => {
    const engine = new WorldEngine(scene, gl, link, quality, reduced);
    setEngine(engine);
    const cam = camera as THREE.PerspectiveCamera;
    const before = { fov: cam.fov, near: cam.near, far: cam.far, pos: cam.position.clone(), quat: cam.quaternion.clone() };
    cam.fov = quality === "high" ? 38 : 42;
    cam.near = 0.05;
    cam.far = 400;
    cam.updateProjectionMatrix();
    const exposure = gl.toneMappingExposure;
    gl.toneMappingExposure = 1.05;
    return () => {
      engine.dispose();
      cam.fov = before.fov;
      cam.near = before.near;
      cam.far = before.far;
      cam.position.copy(before.pos);
      cam.quaternion.copy(before.quat);
      cam.updateProjectionMatrix();
      gl.toneMappingExposure = exposure;
      // Back to the plain floating head.
      const a = actor.current;
      if (a) {
        a.position.set(0, 0, 0);
        a.rotation.set(0, 0, 0);
        a.scale.setScalar(1);
      }
      setEngine(null);
    };
  }, [scene, gl, link, quality, reduced, camera, actor]);

  useEffect(() => {
    engine?.attachActor(actor.current);
  });

  useFrame((state, dt) => {
    if (!engine) return;
    const d = Math.min(dt, 1 / 20);
    const i = inputs.current;
    engine.frame(camera as THREE.PerspectiveCamera, state.clock.elapsedTime, d, { ...i, aspect: size.width / Math.max(1, size.height) });
    if (dof.current) dof.current.target = engine.focus;

    // A slow GPU loses the luxuries before it loses frames.
    const p = perf.current;
    p.acc += dt;
    p.n += 1;
    if (p.acc > 2.5) {
      const ms = (p.acc / p.n) * 1000;
      p.acc = 0;
      p.n = 0;
      if (ms > 26) {
        p.strikes += 1;
        if (p.strikes === 1 && post) setPost(false);
        else if (p.strikes === 2) setDpr(1);
        else if (p.strikes === 3) setDpr(0.8);
      }
    }
  });

  if (!engine) return null;
  return (
    <>
      <primitive
        object={engine.root}
        onPointerMove={(e: { object: THREE.Object3D }) => engine.setHover(e.object)}
        onPointerOut={() => engine.setHover(null)}
      />
      {post && (
        <EffectComposer multisampling={0}>
          <DepthOfField ref={dof} worldFocusRange={4} bokehScale={1.4} resolutionScale={0.5} />
          <Bloom mipmapBlur intensity={0.55} luminanceThreshold={0.82} luminanceSmoothing={0.2} />
          <Vignette eskil={false} offset={0.22} darkness={0.62} />
        </EffectComposer>
      )}
    </>
  );
}

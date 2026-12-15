"use client";

import type { AimFix } from "./useControls";

// ---------------------------------------------------------------------------
// The arena.
//
// React mounts this once per match and then gets out of the way: the camera,
// every fighter, every tracer and the nameplate projections are all driven
// from `stateRef` inside useFrame. Nothing here calls setState, so a 60 fps
// match costs zero renders.
// ---------------------------------------------------------------------------

import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Bloom, EffectComposer, Vignette } from "@react-three/postprocessing";
import * as THREE from "three";
import FighterModel, { type LiveModel } from "./FighterModel";
import { gameMap, type Block, type GameMap } from "@/lib/gods-army/maps";
import { skinFor } from "@/lib/gods-army/vision";
import { blockAt, type Actor, type MatchState } from "@/lib/gods-army/engine";

/** Where each fighter's nameplate and each damage number landed on screen. */
export interface Projected {
  id: string;
  x: number;
  y: number;
  /** Behind the camera or off screen. */
  off: boolean;
  depth: number;
}

export interface Overlay {
  plates: Projected[];
  pops: (Projected & { text: string; kind: string; age: number })[];
  /** 0-1, for the hit flash and the vignette. */
  hurt: number;
}

export interface ArenaProps {
  stateRef: React.RefObject<MatchState | null>;
  mapId: string;
  viewerTeam: number;
  freeForAll: boolean;
  /** Written every frame; the HUD reads it on its own clock. */
  overlayRef: React.RefObject<Overlay>;
  /** Radians, written by the look control. */
  camYawRef: React.RefObject<number>;
  /** Look up/down, radians (+ up). Optional: the three.js fallback ignores it. */
  camPitchRef?: React.RefObject<number>;
  /** 0..1 over-the-shoulder aim blend. */
  aimRef?: React.RefObject<number>;
  /** The renderer writes where the crosshair truly points; shots go there. */
  aimFixRef?: React.RefObject<AimFix>;
  quality: "high" | "low";
}

const KIND_TINT: Record<string, { color: string; rough: number; metal: number }> = {
  wall: { color: "#3a4150", rough: 0.9, metal: 0.05 },
  crate: { color: "#6b5a3e", rough: 0.85, metal: 0.05 },
  shelf: { color: "#4a5565", rough: 0.75, metal: 0.25 },
  rock: { color: "#5a5d55", rough: 0.95, metal: 0 },
  tree: { color: "#3b4a2e", rough: 0.95, metal: 0 },
  glass: { color: "#7fd8ff", rough: 0.15, metal: 0.1 },
  pillar: { color: "#4b4150", rough: 0.6, metal: 0.3 },
  barrier: { color: "#22252b", rough: 0.4, metal: 0.8 },
};

function Cover({ map }: { map: GameMap }) {
  const groups = useMemo(() => {
    const by: Record<string, Block[]> = {};
    for (const b of map.blocks) {
      const k = b.kind ?? "wall";
      (by[k] ??= []).push(b);
    }
    return by;
  }, [map]);

  return (
    <>
      {Object.entries(groups).map(([kind, blocks]) => {
        const tint = KIND_TINT[kind] ?? KIND_TINT.wall;
        const glassy = kind === "glass";
        return (
          <group key={kind}>
            {blocks.map((b, i) => (
              <mesh key={i} position={[b.x, b.h / 2, b.z]} castShadow receiveShadow>
                <boxGeometry args={[b.w, b.h, b.d]} />
                <meshStandardMaterial
                  color={tint.color}
                  roughness={tint.rough}
                  metalness={tint.metal}
                  transparent={glassy}
                  opacity={glassy ? 0.35 : 1}
                />
              </mesh>
            ))}
          </group>
        );
      })}
    </>
  );
}

function Floor({ map }: { map: GameMap }) {
  return (
    <>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[map.size + 8, map.size + 8]} />
        <meshStandardMaterial color={map.palette.floor} roughness={0.92} metalness={0.05} />
      </mesh>
      <gridHelper
        args={[map.size, map.size / 4, map.palette.accent, map.palette.accent]}
        position={[0, 0.02, 0]}
      >
        <meshBasicMaterial attach="material" transparent opacity={0.07} />
      </gridHelper>
    </>
  );
}

// A lamp is never the sky. Lighting a night map with its own sky colour
// (#070a10 on MegaMart) emits black light and the whole arena renders as a
// void — which is exactly what happened. Lamps are the accent lifted to white.
function lamp(hex: string, lift: number) {
  return new THREE.Color(hex).lerp(new THREE.Color("#ffffff"), lift);
}

function Lights({ map, quality }: { map: GameMap; quality: "high" | "low" }) {
  const p = map.palette;
  const key = useMemo(() => lamp(p.accent, 0.74), [p.accent]);
  const sky = useMemo(() => lamp(p.accent, 0.42), [p.accent]);
  return (
    <>
      <ambientLight intensity={0.5 + p.light * 0.6} color={sky} />
      <hemisphereLight args={[sky, p.ground, 1.0 + p.light * 0.8]} />
      <directionalLight
        position={[map.size * 0.4, map.size * 0.7, map.size * 0.3]}
        intensity={1.5 + p.light * 1.4}
        color={key}
        castShadow={quality === "high"}
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-map.size / 2}
        shadow-camera-right={map.size / 2}
        shadow-camera-top={map.size / 2}
        shadow-camera-bottom={-map.size / 2}
      />
      {/* Accent rim so the dark maps still read. */}
      <pointLight position={[0, 8, 0]} intensity={18 + (1 - p.light) * 55} color={p.accent} distance={map.size} />
      <pointLight position={[-map.size / 3, 5, map.size / 3]} intensity={12} color={p.accent} distance={map.size * 0.6} />
      <pointLight position={[map.size / 3, 5, -map.size / 3]} intensity={12} color={p.accent} distance={map.size * 0.6} />
    </>
  );
}

function ActorView({
  stateRef,
  actorId,
  viewerTeam,
  freeForAll,
}: {
  stateRef: React.RefObject<MatchState | null>;
  actorId: string;
  viewerTeam: number;
  freeForAll: boolean;
}) {
  const g = useRef<THREE.Group>(null);
  const live = useRef<LiveModel>({ gait: 0, firedAt: -99, lift: 0, ghost: 1, shielded: false });
  const lastAmmo = useRef<number>(-1);

  const actor = stateRef.current?.actors.find((a) => a.id === actorId);
  const skin = skinFor(viewerTeam, actor?.team ?? 0, freeForAll, stateRef.current?.youSide);
  const fighterId = actor?.fighterId ?? "werewolf";

  useFrame((three) => {
    const s = stateRef.current;
    const a = s?.actors.find((x) => x.id === actorId);
    if (!s || !a || !g.current) return;

    // This is third person, like the reference footage: you see your own
    // beast from behind. Only the dead are hidden.
    g.current.visible = a.alive;
    if (!a.alive) return;

    g.current.position.set(a.pos.x, 0, a.pos.z);
    g.current.rotation.y = a.yaw;

    const speed = Math.hypot(a.vel.x, a.vel.z);
    live.current.gait = Math.min(1, speed / 8);
    live.current.lift = a.y;
    live.current.shielded = s.t < a.shieldUntil;

    // Scott Free: invisible to the other side, a glassy outline to your own.
    const cloaked = s.t < a.cloakUntil;
    const ally = freeForAll ? a.team === viewerTeam : a.team === viewerTeam;
    live.current.ghost = cloaked ? (ally ? 0.3 : 0.04) : 1;

    if (lastAmmo.current !== a.ammo) {
      if (a.ammo < lastAmmo.current) live.current.firedAt = three.clock.elapsedTime;
      lastAmmo.current = a.ammo;
    }
  });

  return (
    <group ref={g}>
      <FighterModel fighterId={fighterId} skin={skin} live={live} />
    </group>
  );
}

const MAX_SHOTS = 160;

function Tracers({
  stateRef,
  viewerTeam,
  freeForAll,
}: {
  stateRef: React.RefObject<MatchState | null>;
  viewerTeam: number;
  freeForAll: boolean;
}) {
  const ally = useRef<THREE.InstancedMesh>(null);
  const foe = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  useFrame(() => {
    const s = stateRef.current;
    if (!s || !ally.current || !foe.current) return;
    let na = 0;
    let nf = 0;
    for (const sh of s.shots) {
      const mine = freeForAll ? sh.team === viewerTeam : sh.team === viewerTeam;
      const mesh = mine ? ally.current : foe.current;
      const i = mine ? na++ : nf++;
      if (i >= MAX_SHOTS) continue;
      dummy.position.set(sh.x, sh.y, sh.z);
      dummy.rotation.set(Math.PI / 2, 0, -Math.atan2(sh.dx, sh.dz));
      dummy.rotation.order = "YXZ";
      dummy.lookAt(sh.x + sh.dx, sh.y, sh.z + sh.dz);
      dummy.rotateX(Math.PI / 2);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    ally.current.count = Math.min(na, MAX_SHOTS);
    foe.current.count = Math.min(nf, MAX_SHOTS);
    ally.current.instanceMatrix.needsUpdate = true;
    foe.current.instanceMatrix.needsUpdate = true;
  });

  return (
    <>
      <instancedMesh ref={ally} args={[undefined, undefined, MAX_SHOTS]} frustumCulled={false}>
        <capsuleGeometry args={[0.07, 1.5, 2, 5]} />
        <meshBasicMaterial color="#9fe9ff" toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={foe} args={[undefined, undefined, MAX_SHOTS]} frustumCulled={false}>
        <capsuleGeometry args={[0.07, 1.5, 2, 5]} />
        <meshBasicMaterial color="#ff5a3c" toneMapped={false} />
      </instancedMesh>
    </>
  );
}

/** Camera rig + the world-to-screen pass the HUD draws on top of. */
function Rig({
  stateRef,
  overlayRef,
  camYawRef,
  viewerTeam,
  freeForAll,
  map,
}: {
  stateRef: React.RefObject<MatchState | null>;
  overlayRef: React.RefObject<Overlay>;
  camYawRef: React.RefObject<number>;
  viewerTeam: number;
  freeForAll: boolean;
  map: GameMap;
}) {
  const { camera, size } = useThree();
  const v = useMemo(() => new THREE.Vector3(), []);
  const target = useMemo(() => new THREE.Vector3(), []);
  const lastHp = useRef(99999);

  useFrame((_, dt) => {
    const s = stateRef.current;
    if (!s) return;
    const me = s.actors.find((a) => a.id === s.youId);
    if (!me) return;

    // Over the shoulder, slightly right, like the reference footage.
    const yaw = camYawRef.current ?? me.yaw;
    let high = 3.2 + me.y * 0.8;
    const side = 0.95;
    // Spawns sit against the outer wall, so a fixed 7.4 behind put the camera
    // OUTSIDE the arena, staring at the back of a wall whose faces are culled —
    // the whole arena rendered as empty fog. Walk the boom in until it is
    // inside the map and clear of cover.
    const limit = map.size / 2 - 1.1;
    // A portrait phone has a narrow HORIZONTAL field of view at a fixed
    // vertical fov, so the same boom length put the player across half the
    // screen. Widen the lens and stand further back as the screen narrows.
    const aspect = size.width / Math.max(1, size.height);
    const wantFov = aspect < 1 ? 78 : aspect < 1.4 ? 68 : 62;
    if (camera instanceof THREE.PerspectiveCamera && camera.fov !== wantFov) {
      camera.fov = wantFov;
      camera.updateProjectionMatrix();
    }
    let back = aspect < 1 ? 10.4 : 8.6;
    let wantX = me.pos.x;
    let wantZ = me.pos.z;
    for (let i = 0; i < 7; i += 1) {
      wantX = me.pos.x - Math.sin(yaw) * back + Math.cos(yaw) * side;
      wantZ = me.pos.z - Math.cos(yaw) * back - Math.sin(yaw) * side;
      const inside = Math.abs(wantX) < limit && Math.abs(wantZ) < limit;
      if (inside && !blockAt(wantX, wantZ, me.y + high, map.blocks)) break;
      back -= 0.85;
      if (back < 4.2) {
        // Pinned against cover: lift the boom instead of shoving it into the
        // player's back, so the shot stays readable.
        back = 4.2;
        high += 1.6;
        wantX = me.pos.x - Math.sin(yaw) * back + Math.cos(yaw) * side * 0.5;
        wantZ = me.pos.z - Math.cos(yaw) * back - Math.sin(yaw) * side * 0.5;
        break;
      }
    }
    wantX = Math.max(-limit, Math.min(limit, wantX));
    wantZ = Math.max(-limit, Math.min(limit, wantZ));
    const lerp = 1 - Math.pow(0.0015, dt);

    camera.position.x += (wantX - camera.position.x) * lerp;
    camera.position.y += (me.y + high - camera.position.y) * lerp;
    camera.position.z += (wantZ - camera.position.z) * lerp;

    target.set(
      me.pos.x + Math.sin(yaw) * 13 + Math.cos(yaw) * side * 0.5,
      me.y + 1.5,
      me.pos.z + Math.cos(yaw) * 13 - Math.sin(yaw) * side * 0.5,
    );
    camera.lookAt(target);

    // Project every nameplate and damage number into screen space.
    const o = overlayRef.current;
    if (!o) return;
    const project = (x: number, y: number, z: number) => {
      v.set(x, y, z).project(camera);
      return {
        x: ((v.x + 1) / 2) * size.width,
        y: ((1 - v.y) / 2) * size.height,
        off: v.z > 1 || v.x < -1.2 || v.x > 1.2 || v.y < -1.2 || v.y > 1.2,
        depth: v.z,
      };
    };

    o.plates = [];
    for (const a of s.actors) {
      if (!a.alive || a.you) continue;
      if (s.t < a.cloakUntil && a.team !== viewerTeam) continue;
      const p = project(a.pos.x, a.y + 3.1, a.pos.z);
      o.plates.push({ id: a.id, ...p });
    }
    o.pops = s.pops.map((p) => {
      const q = project(p.x, p.y + (s.t - p.at) * 1.6, p.z);
      return { id: String(p.id), ...q, text: p.text, kind: p.kind, age: s.t - p.at };
    });

    if (me.hp < lastHp.current) o.hurt = 1;
    lastHp.current = me.hp;
    o.hurt = Math.max(0, o.hurt - dt * 2.2);
  });

  void map;
  void freeForAll;
  return null;
}

export default function Arena(props: ArenaProps) {
  const { stateRef, mapId, viewerTeam, freeForAll, overlayRef, camYawRef, quality } = props;
  const map = gameMap(mapId);
  // The match state is built a tick AFTER this mounts, so reading it once at
  // first render found no actors and the arena rendered an empty world with
  // nameplates floating over nothing. Latch the ids the moment they exist.
  const [actorIds, setActorIds] = useState<string[]>(
    () => stateRef.current?.actors.map((a: Actor) => a.id) ?? [],
  );
  useEffect(() => {
    let raf = 0;
    const want = () => {
      const s = stateRef.current;
      if (s && s.actors.length) {
        const ids = s.actors.map((a: Actor) => a.id);
        setActorIds((prev) => (prev.length === ids.length && prev.every((v, i) => v === ids[i]) ? prev : ids));
        return;
      }
      raf = requestAnimationFrame(want);
    };
    want();
    return () => cancelAnimationFrame(raf);
  }, [mapId, stateRef]);

  return (
    <Canvas
      shadows={quality === "high"}
      dpr={quality === "high" ? [1, 1.75] : 1}
      camera={{ fov: 62, near: 0.1, far: map.size * 3, position: [0, 5, 12] }}
      gl={{ antialias: quality === "high", powerPreference: "high-performance" }}
      onCreated={({ scene, gl, camera }) => {
        // Dev only: a handle on the scene. Two of this arena's worst bugs
        // (black screen, camera outside the wall) were only findable by
        // reading camera.position and the mesh list from the console.
        if (process.env.NODE_ENV !== "production") {
          (window as unknown as Record<string, unknown>).__ga = { scene, gl, camera, map };
        }
        scene.background = new THREE.Color(map.palette.sky);
        scene.fog = new THREE.Fog(map.palette.fog, map.palette.fogNear, map.palette.fogFar);
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.05;
      }}
    >
      <Lights map={map} quality={quality} />
      <Floor map={map} />
      <Cover map={map} />
      <Tracers stateRef={stateRef} viewerTeam={viewerTeam} freeForAll={freeForAll} />
      {actorIds.map((id) => (
        <ActorView
          key={id}
          actorId={id}
          stateRef={stateRef}
          viewerTeam={viewerTeam}
          freeForAll={freeForAll}
        />
      ))}
      <Rig
        stateRef={stateRef}
        overlayRef={overlayRef}
        camYawRef={camYawRef}
        viewerTeam={viewerTeam}
        freeForAll={freeForAll}
        map={map}
      />
      {quality === "high" && (
        <EffectComposer>
          <Bloom intensity={0.75} luminanceThreshold={0.42} luminanceSmoothing={0.85} mipmapBlur />
          <Vignette eskil={false} offset={0.2} darkness={0.7} />
        </EffectComposer>
      )}
    </Canvas>
  );
}

"use client";

// ---------------------------------------------------------------------------
// One animal, two readings.
//
// Nothing here is a downloaded asset: a fighter's `build` in roster.ts is a
// handful of numbers, and this turns them into a low-poly creature. The skin
// comes from the VIEWER's side, so the same mesh is a haloed ally on one
// screen and a horned demon on another, frame for frame.
// ---------------------------------------------------------------------------

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { adornmentFor, paletteFor, type Skin } from "@/lib/gods-army/vision";
import { fighter } from "@/lib/gods-army/roster";

/**
 * The per-frame values a fighter in a live match changes constantly. Passed as
 * a ref so sixty updates a second never touch React.
 */
export interface LiveModel {
  gait: number;
  firedAt: number;
  lift: number;
  ghost: number;
  shielded: boolean;
}

export interface FighterModelProps {
  fighterId: string;
  skin: Skin;
  /** 0 = still, 1 = sprinting. Drives the gait. */
  gait?: number;
  /** Seconds since the last shot — kicks the recoil. */
  firedAt?: number;
  /** Height above the floor. */
  lift?: number;
  /** Fades the whole fighter for Scott Free. */
  ghost?: number;
  /** A shell of light while Chill Pill holds. */
  shielded?: boolean;
  /** Turntable spin for the deploy card and the roster. */
  spin?: boolean;
  scale?: number;
  /** In a match, these come from here instead of from props. */
  live?: React.RefObject<LiveModel | null>;
}

export default function FighterModel({
  fighterId,
  skin,
  gait = 0,
  firedAt = -99,
  lift = 0,
  ghost = 1,
  shielded = false,
  spin = false,
  scale = 1,
  live,
}: FighterModelProps) {
  const f = fighter(fighterId);
  const b = f.build;
  const pal = paletteFor(fighterId, skin);
  const ad = adornmentFor(fighterId, skin);
  const holy = skin === "holy";

  const root = useRef<THREE.Group>(null);
  const torso = useRef<THREE.Group>(null);
  const head = useRef<THREE.Group>(null);
  const halo = useRef<THREE.Mesh>(null);
  const legL = useRef<THREE.Group>(null);
  const legR = useRef<THREE.Group>(null);
  const legL2 = useRef<THREE.Group>(null);
  const legR2 = useRef<THREE.Group>(null);
  const wingL = useRef<THREE.Group>(null);
  const wingR = useRef<THREE.Group>(null);
  const aura = useRef<THREE.Mesh>(null);

  const mats = useMemo(() => {
    const coat = new THREE.MeshStandardMaterial({
      color: pal.coat,
      roughness: holy ? 0.42 : 0.72,
      metalness: holy ? 0.22 : 0.12,
      transparent: true,
      opacity: 1,
      emissive: new THREE.Color(pal.glow),
      emissiveIntensity: holy ? 0.1 : 0.05,
    });
    const trim = new THREE.MeshStandardMaterial({
      color: pal.trim,
      roughness: 0.3,
      metalness: 0.65,
      transparent: true,
    });
    const glow = new THREE.MeshBasicMaterial({
      color: pal.glow,
      transparent: true,
      opacity: 0.95,
      toneMapped: false,
    });
    const membrane = new THREE.MeshStandardMaterial({
      color: pal.trim,
      roughness: 0.6,
      metalness: 0.1,
      transparent: true,
      opacity: holy ? 0.75 : 0.88,
      side: THREE.DoubleSide,
    });
    return { coat, trim, glow, membrane };
  }, [pal.coat, pal.trim, pal.glow, holy]);

  useMemo(() => {
    return () => {
      Object.values(mats).forEach((m) => m.dispose());
    };
  }, [mats]);

  const legCount = b.stance === "quad" ? 4 : 2;
  const bodyY = b.legs + b.body[1] / 2;
  const headY = bodyY + b.body[1] / 2 + b.head * 0.55;
  const headZ = b.stance === "quad" ? b.body[2] / 2 : b.body[2] * 0.18;

  useFrame((state, dt) => {
    const t = state.clock.elapsedTime;
    const L = live?.current;
    const g = Math.min(1, Math.max(0, L ? L.gait : gait));
    const vFired = L ? L.firedAt : firedAt;
    const vLift = L ? L.lift : lift;
    const vGhost = L ? L.ghost : ghost;
    const vShield = L ? L.shielded : shielded;

    if (root.current) {
      root.current.position.y = vLift;
      if (spin) root.current.rotation.y += dt * 0.5;
    }

    // Breathing at rest, a hard bob at a run.
    if (torso.current) {
      const bob = Math.sin(t * (4 + g * 9)) * (0.02 + g * 0.075);
      torso.current.position.y = bob;
      torso.current.rotation.z = Math.sin(t * (2 + g * 5)) * g * 0.05;
      const recoil = Math.max(0, 1 - (t - vFired) * 7);
      torso.current.position.z = -recoil * 0.14;
    }

    if (head.current) {
      head.current.rotation.x = Math.sin(t * 1.7) * 0.04 - g * 0.12;
    }

    if (halo.current) {
      halo.current.rotation.z += dt * 0.9;
      halo.current.position.y = headY + b.head + 0.3 + Math.sin(t * 1.6) * 0.04;
    }

    const swing = Math.sin(t * (5 + g * 10)) * (0.1 + g * 0.85);
    if (legL.current) legL.current.rotation.x = swing;
    if (legR.current) legR.current.rotation.x = -swing;
    if (legL2.current) legL2.current.rotation.x = -swing;
    if (legR2.current) legR2.current.rotation.x = swing;

    const flap = Math.sin(t * (ad.wings === "insect" ? 22 : 3.4)) * (ad.wings === "insect" ? 0.3 : 0.5);
    if (wingL.current) wingL.current.rotation.z = 0.35 + flap;
    if (wingR.current) wingR.current.rotation.z = -0.35 - flap;

    if (aura.current) {
      const m = aura.current.material as THREE.MeshBasicMaterial;
      m.opacity = vShield ? 0.18 + Math.sin(t * 6) * 0.06 : 0;
      aura.current.visible = vShield;
    }

    // Scott Free fades the whole thing.
    mats.coat.opacity = vGhost;
    mats.trim.opacity = vGhost;
    mats.membrane.opacity = (holy ? 0.75 : 0.88) * vGhost;
    mats.glow.opacity = 0.95 * vGhost;
  });

  const earGeom = () => {
    switch (ad.horns ? "horn" : b.ears) {
      case "horn":
        return <coneGeometry args={[b.head * 0.26, b.head * 1.5, 5]} />;
      case "point":
        return <coneGeometry args={[b.head * 0.3, b.head * 0.95, 4]} />;
      case "round":
        return <sphereGeometry args={[b.head * 0.34, 8, 6]} />;
      case "long":
        return <capsuleGeometry args={[b.head * 0.18, b.head * 1.5, 2, 6]} />;
      case "antenna":
        return <capsuleGeometry args={[b.head * 0.07, b.head * 1.3, 2, 4]} />;
      default:
        return null;
    }
  };

  const hasEars = ad.horns || b.ears !== "none";
  const earTilt = ad.horns ? 0.45 : b.ears === "long" ? 0.12 : 0.3;

  const Leg = ({ r, x, z }: { r: React.RefObject<THREE.Group | null>; x: number; z: number }) => (
    <group ref={r} position={[x, b.legs, z]}>
      <mesh position={[0, -b.legs / 2, 0]} material={mats.coat} castShadow>
        <capsuleGeometry args={[b.body[0] * 0.14, b.legs * 0.8, 2, 6]} />
      </mesh>
      <mesh position={[0, -b.legs + 0.06, 0.08]} material={mats.trim}>
        <boxGeometry args={[b.body[0] * 0.3, 0.12, b.body[2] * 0.22]} />
      </mesh>
    </group>
  );

  const Wing = ({ r, side }: { r: React.RefObject<THREE.Group | null>; side: 1 | -1 }) => {
    if (ad.wings === "none") return null;
    const span = b.body[0] * (ad.wings === "insect" ? 1.5 : 2.3);
    const tall = b.body[1] * (ad.wings === "insect" ? 1.1 : 1.5);
    return (
      <group ref={r} position={[(side * b.body[0]) / 2, bodyY + b.body[1] * 0.18, -b.body[2] * 0.14]}>
        {ad.wings === "feather" ? (
          [0, 1, 2].map((i) => (
            <mesh
              key={i}
              position={[side * (span * 0.3 + i * span * 0.18), tall * (0.22 - i * 0.2), -i * 0.08]}
              rotation={[0, 0, side * (0.2 - i * 0.26)]}
              material={mats.membrane}
            >
              <boxGeometry args={[span * 0.52, tall * (0.6 - i * 0.12), 0.05]} />
            </mesh>
          ))
        ) : (
          <mesh
            position={[side * span * 0.45, 0, -0.05]}
            rotation={[0, side * 0.2, side * 0.1]}
            material={mats.membrane}
          >
            <boxGeometry args={[span, tall, 0.045]} />
          </mesh>
        )}
      </group>
    );
  };

  return (
    <group ref={root} scale={scale * b.bulk}>
      {/* Chill Pill's shell. */}
      <mesh ref={aura} position={[0, bodyY, 0]} visible={false}>
        <sphereGeometry args={[Math.max(b.body[0], b.body[2]) * 1.15, 14, 10]} />
        <meshBasicMaterial color={pal.glow} transparent opacity={0} side={THREE.BackSide} toneMapped={false} />
      </mesh>

      <group ref={torso}>
        {/* Torso. */}
        <mesh position={[0, bodyY, 0]} material={mats.coat} castShadow>
          <boxGeometry args={b.body} />
        </mesh>
        {/* Chest plate — the trim colour is what reads at a distance. */}
        <mesh position={[0, bodyY + b.body[1] * 0.1, b.body[2] / 2 + 0.02]} material={mats.trim}>
          <boxGeometry args={[b.body[0] * 0.56, b.body[1] * 0.46, 0.08]} />
        </mesh>

        {/* Head. */}
        <group ref={head} position={[0, headY, headZ]}>
          <mesh material={mats.coat} castShadow>
            <sphereGeometry args={[b.head, 12, 9]} />
          </mesh>
          {b.snout > 0.05 && (
            <mesh position={[0, -b.head * 0.22, b.head * 0.6 + b.snout * 0.4]} material={mats.coat}>
              <boxGeometry args={[b.head * 0.78, b.head * 0.6, b.snout]} />
            </mesh>
          )}
          {/* Eyes — fire in the fallen reading. */}
          {[-1, 1].map((s) => (
            <mesh
              key={s}
              position={[s * b.head * 0.38, b.head * 0.14, b.head * 0.82]}
              material={mats.glow}
            >
              <sphereGeometry args={[b.head * (ad.horns ? 0.17 : 0.13), 8, 6]} />
            </mesh>
          ))}
          {hasEars &&
            [-1, 1].map((s) => (
              <mesh
                key={s}
                position={[s * b.head * 0.56, b.head * 0.72, ad.horns ? -b.head * 0.1 : 0]}
                rotation={[ad.horns ? -0.3 : 0, 0, s * earTilt]}
                material={ad.horns ? mats.trim : mats.coat}
              >
                {earGeom()}
              </mesh>
            ))}
        </group>

        {/* Halo, for your side only. */}
        {ad.halo && (
          <mesh ref={halo} position={[0, headY + b.head + 0.3, headZ]} rotation={[Math.PI / 2, 0, 0]} material={mats.glow}>
            <torusGeometry args={[b.head * 0.95, 0.045, 6, 20]} />
          </mesh>
        )}

        <Wing r={wingL} side={1} />
        <Wing r={wingR} side={-1} />
      </group>

      {/* Legs, or a hover column for the ones that float. */}
      {b.legs > 0.05 ? (
        <>
          <Leg r={legL} x={-b.body[0] * 0.3} z={legCount === 4 ? b.body[2] * 0.32 : 0} />
          <Leg r={legR} x={b.body[0] * 0.3} z={legCount === 4 ? b.body[2] * 0.32 : 0} />
          {legCount === 4 && (
            <>
              <Leg r={legL2} x={-b.body[0] * 0.3} z={-b.body[2] * 0.32} />
              <Leg r={legR2} x={b.body[0] * 0.3} z={-b.body[2] * 0.32} />
            </>
          )}
        </>
      ) : (
        <mesh position={[0, bodyY - b.body[1] * 0.62, 0]} material={mats.glow}>
          <coneGeometry args={[b.body[0] * 0.42, b.body[1] * 0.7, 10, 1, true]} />
        </mesh>
      )}

      {/* Tail. */}
      {b.tail > 0.05 && (
        <mesh
          position={[0, bodyY - b.body[1] * 0.1, -b.body[2] / 2 - b.tail * 0.35]}
          rotation={[0.5, 0, 0]}
          material={mats.coat}
        >
          <capsuleGeometry args={[b.body[0] * 0.1, b.tail, 2, 6]} />
        </mesh>
      )}

      {/* The weapon arm. Every fighter carries one — it is what the tracer leaves. */}
      <mesh
        position={[b.body[0] * 0.52, bodyY + b.body[1] * 0.08, b.body[2] * 0.42]}
        rotation={[Math.PI / 2, 0, 0]}
        material={mats.trim}
      >
        <cylinderGeometry args={[0.1, 0.13, b.body[2] * 0.85, 7]} />
      </mesh>
    </group>
  );
}

"use client";

// A fighter on a turntable. Used on the deploy card, the roster, the gear hub
// and the MVP podium — the same model the match renders, lit for a showroom.

import { Canvas } from "@react-three/fiber";
import { Bloom, EffectComposer } from "@react-three/postprocessing";
import FighterModel from "./FighterModel";
import type { Skin } from "@/lib/gods-army/vision";

export interface FighterStageProps {
  fighterId: string;
  skin: Skin;
  spin?: boolean;
  /** Turns off bloom and shadows for the small cards. */
  lite?: boolean;
  className?: string;
}

export default function FighterStage({
  fighterId,
  skin,
  spin = true,
  lite = false,
  className,
}: FighterStageProps) {
  const warm = skin === "holy";
  // The wrapper is the sized box: R3F puts `height: 100%` inline on its own
  // div, so without one the canvas eats the whole panel and the caption under
  // it gets clipped away.
  return (
    <div className={`ga-stage${className ? ` ${className}` : ""}`}>
      <Canvas
        dpr={lite ? 1 : [1, 1.6]}
        camera={{ fov: 34, position: [3.0, 1.2, 8.1] }}
        gl={{ antialias: !lite, alpha: true }}
        frameloop="always"
      >
        <hemisphereLight args={[warm ? "#fff3d6" : "#30141a", warm ? "#2a2f3d" : "#120608", 0.85]} />
        <directionalLight
          position={[4, 6, 5]}
          intensity={warm ? 1.45 : 1.15}
          color={warm ? "#fff0cc" : "#ff8a6a"}
        />
        <pointLight position={[-4, 2, -3]} intensity={14} color={warm ? "#8fd8ff" : "#ff2b2b"} distance={16} />
        <group position={[0, -2.1, 0]}>
          <FighterModel fighterId={fighterId} skin={skin} spin={spin} gait={0} scale={0.92} />
        </group>
        {!lite && (
          <EffectComposer>
            <Bloom intensity={0.7} luminanceThreshold={0.62} luminanceSmoothing={0.85} mipmapBlur />
          </EffectComposer>
        )}
      </Canvas>
    </div>
  );
}

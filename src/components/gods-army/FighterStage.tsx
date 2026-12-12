"use client";

// A fighter on a turntable. Used on the deploy card, the roster, the gear hub
// and the MVP podium — the same rigged model, faction look and animation the
// match renders (Babylon), lit for a showroom.

import dynamic from "next/dynamic";
import type { Skin } from "@/lib/gods-army/vision";

const BabylonLineup = dynamic(() => import("./BabylonLineup"), {
  ssr: false,
  loading: () => <div className="ga-stage-loading" aria-hidden />,
});

export interface FighterStageProps {
  fighterId: string;
  skin: Skin;
  spin?: boolean;
  /** Turns off post-processing for the small cards. */
  lite?: boolean;
  className?: string;
}

export default function FighterStage({ fighterId, skin, spin = true, lite = false, className }: FighterStageProps) {
  return (
    <div className={`ga-stage${className ? ` ${className}` : ""}`}>
      <BabylonLineup key={`${fighterId}-${skin}`} only={fighterId} skin={skin} spin={spin} lite={lite} className="ga-stage-canvas" />
    </div>
  );
}

"use client";

import { useState } from "react";
import { Marquee } from "@/components/magicui/marquee";
import { stylePoster } from "@/lib/seedance/create/styles";
import { previewVideo } from "@/lib/seedance/create/styleWall";
import { vfxStyleById } from "@/lib/seedance/vfx/styles";
import "./poster-reel.css";

/** Three reels, chosen so no two neighbours share a colour or a subject. */
const REELS = [
  ["detonation-theory", "neon-velocity", "liquid-reverie", "riot-frame", "halo-drift"],
  ["streetframe-collage", "emberstorm", "chrome-havoc", "velvet-suspension", "cashfall-cinema"],
  ["prism-collision", "wallbreak-typography", "frozen-in-motion", "scribble-warfare", "nightwatch-protocol"],
];

function Poster({ id, onOpen }: { id: string; onOpen: (id: string) => void }) {
  const [live, setLive] = useState(false);
  return (
    <button type="button" tabIndex={-1} className="mvr-card" onClick={() => onOpen(id)} onPointerEnter={(e) => setLive(e.pointerType === "mouse")} onPointerLeave={() => setLive(false)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={stylePoster(id)} alt="" width={560} height={840} decoding="async" />
      {live && <video src={previewVideo(id)} autoPlay muted loop playsInline />}
      <b>{vfxStyleById(id)?.name}</b>
    </button>
  );
}

/**
 * The styles themselves, running past like posters on a wall. Pointing at one
 * plays its real render; pressing it opens that style on step 2. It is hidden
 * from the keyboard and screen readers because it loops every poster twice and
 * "Pick a VFX editing style" reaches the same thirty.
 */
export function PosterReel({ onOpen }: { onOpen: (id: string) => void }) {
  return (
    <div className="mvr" aria-hidden="true" data-component="@magicui/marquee">
      {REELS.map((ids, n) => (
        <Marquee key={n} vertical pauseOnHover reverse={n === 1} repeat={2} className="mvr-col" style={{ "--duration": `${38 + n * 8}s` } as React.CSSProperties}>
          {ids.map((id) => <Poster key={id} id={id} onOpen={onOpen} />)}
        </Marquee>
      ))}
    </div>
  );
}

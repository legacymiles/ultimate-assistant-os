"use client";

// ---------------------------------------------------------------------------
// A fighter's promo poster: the painted key art (one per side), used wherever
// the menus show a fighter. It replaced the live 3D stage on these screens,
// which drew a dark empty box until its model loaded, and on a phone often
// never did.
// ---------------------------------------------------------------------------

import { fighter } from "@/lib/gods-army/roster";
import { promoArt } from "@/lib/gods-army/assets";

export interface FighterPosterProps {
  fighterId: string;
  side: "holy" | "fallen";
  /** "thumb" for rows and cards (288 px wide), "full" for a hero (832 px). */
  size?: "thumb" | "full";
  className?: string;
  /** Lazy for long lists; the hero poster loads straight away. */
  lazy?: boolean;
}

export default function FighterPoster({ fighterId, side, size = "full", className, lazy }: FighterPosterProps) {
  const f = fighter(fighterId);
  const name = side === "fallen" && f.fallenName ? f.fallenName : f.name;
  return (
    <figure className={`ga-poster ${className ?? ""}`} data-side={side} data-size={size}>
      {/* Keyed so a new fighter or side fades in instead of swapping mid-frame. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        key={`${fighterId}-${side}-${size}`}
        src={promoArt(fighterId, side, size)}
        alt={`${name}, ${side === "holy" ? "as your side sees it" : "as the other side sees it"}`}
        width={size === "thumb" ? 288 : 832}
        height={size === "thumb" ? 420 : 1216}
        loading={lazy ? "lazy" : "eager"}
        decoding="async"
      />
      {size === "full" && <span className="ga-poster-shine" aria-hidden />}
    </figure>
  );
}

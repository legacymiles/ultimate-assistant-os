"use client";

// The picture on a style: what was drawn in it, else its example picture, else
// its inks. Shared by Explore, the Styles popup and the artist's answers.

import { assetUrl } from "@/lib/dtf/create/client";
import { coverFor } from "@/lib/dtf/create/covers";
import type { ShirtStyle } from "@/lib/dtf/create/types";

export function StyleArt({ s, big = false }: { s: ShirtStyle; big?: boolean }) {
  if (s.previewAssetId) return <img src={assetUrl(s.previewAssetId)} alt={`Artwork drawn in ${s.name}`} loading="lazy" />;
  const cover = coverFor(s);
  if (cover) return <img className="cover" src={cover} alt={`Example of ${s.name}`} loading="lazy" />;
  const inks = s.colors.length ? s.colors : ["#5ee1ff", "#a796ff", "#f5c56b"];
  return (
    <svg viewBox="0 0 200 200" width="86%" height="86%" role="img" aria-label={`${s.name} colour swatch`} style={{ display: "block" }}>
      {inks.slice(0, 6).map((c, i) => (
        <circle key={c + i} cx="100" cy="100" r={92 - i * 14} fill={c} stroke="#1b1c20" strokeWidth={big ? 3 : 4} />
      ))}
    </svg>
  );
}

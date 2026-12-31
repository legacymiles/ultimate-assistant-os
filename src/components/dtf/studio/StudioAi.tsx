"use client";

// The Studio's AI tab: the shop artist, wired to the garment on the stage. Its
// finished design previews on the shirt and becomes a layer when it is kept.

import { useMemo } from "react";
import { ArtistChat } from "@/components/dtf/create/ArtistChat";
import { getColor, getGarment } from "@/lib/dtf/garments";
import { useStudio } from "./useStudio";

export default function StudioAi() {
  const s = useStudio();
  const color = getColor(getGarment(s.project.garmentId), s.project.colorId);
  const { setArtPreview } = s;

  return useMemo(
    () => (
      <ArtistChat
        shirtHex={color.hex}
        signedIn={s.caps ? Boolean(s.caps.signedIn) : null}
        onPreview={setArtPreview}
        onPutOnShirt={(a) => {
          s.addAsset(a);
          s.notify("It's on the shirt. Drag, resize or rotate it, then Add to bag.", "ok");
        }}
      />
    ),
    [s, color.hex, setArtPreview],
  );
}

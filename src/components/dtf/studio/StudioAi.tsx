"use client";

// The Studio's AI tab: the shop artist (Create, folded in on 29 Dec 2026) and,
// as its fifth mode, the layout assistant that was here before. The artist stays
// mounted while Edit layout shows, so the conversation and the drawing survive.

import { useState } from "react";
import { ArtistChat, ModeBar } from "@/components/dtf/create/ArtistChat";
import { getColor, getGarment } from "@/lib/dtf/garments";
import type { CreateMode } from "@/lib/dtf/create/types";
import AiPanel from "./AiPanel";
import { useStudio } from "./useStudio";

export default function StudioAi() {
  const s = useStudio();
  const [layout, setLayout] = useState(false);
  const [req, setReq] = useState<{ mode: CreateMode; n: number }>();
  const color = getColor(getGarment(s.project.garmentId), s.project.colorId);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <ArtistChat
        hidden={layout}
        shirtHex={color.hex}
        signedIn={s.caps ? Boolean(s.caps.signedIn) : null}
        onLayout={() => setLayout(true)}
        requestMode={req}
        onPutOnShirt={(a) => {
          s.addAsset(a);
          s.notify("It's on the shirt — drag, resize or rotate it, then Add to bag.", "ok");
        }}
      />
      {layout && (
        <>
          <div className="dtfc dtfp bar">
            <div className="ph">
              <ModeBar
                mode={null}
                layout
                onMode={(mode) => {
                  setLayout(false);
                  setReq({ mode, n: Date.now() });
                }}
                onLayout={() => undefined}
              />
            </div>
          </div>
          <div className="min-h-0 flex-1">
            <AiPanel />
          </div>
        </>
      )}
    </div>
  );
}

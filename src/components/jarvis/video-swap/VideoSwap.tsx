"use client";

// ---------------------------------------------------------------------------
// Custom Video Swap — the app's own page (Jarvis › Studio, and
// /apps/custom-video-swap).
//
// It is a SHELL, and a thin one. Everything inside it is <Casting>, the same
// component the casting sheet renders over a chat, under the same stylesheet —
// the owner's ask of 2026-12-29: "i just wanted the pop up from the chat and
// the app to look the same … if u want to redesign just make sure both are the
// same."
//
// What that replaced: three dark numbered panels (Driving video / Cast / New
// world) in their own stylesheet, which is why the two screens looked nothing
// alike. There is no second set of panels now, so they cannot drift again.
//
// It holds no state of its own ON PURPOSE. It used to call useVideoSwap() as
// well, to decide whether to show the line-up or the render screen — two
// independent copies of one draft. Make it filed the job and moved one of them
// on; the other, the one drawing the page, never heard, so the button looked
// like it had done nothing. <Casting page> owns both views now.
// ---------------------------------------------------------------------------

import "./casting.css";
import { useState } from "react";
import { Icon } from "../../icons";
import type { SwapSeed } from "@/lib/studio/video-swap/useVideoSwap";
import { SWAP_FOLDER } from "@/lib/studio/video-swap/plan";
import { seedFromSentence } from "@/lib/studio/video-swap/intent";
import { castingPersonas } from "@/lib/studio/video-swap/chatRead";
import type { CastingAsk } from "@/lib/studio/video-swap/casting";
import { Casting } from "./Casting";
import { CastingHost } from "./CastingHost";

export function VideoSwap({ seed, onClose }: { seed?: SwapSeed | null; onClose?: () => void }) {
  // The page's own opening. No sentence brought anybody here, so there is
  // nothing "recognised from" to show — and nothing to load over the draft
  // already saved on this device (seedIsEmpty, in Casting's own guard).
  const [ask] = useState<CastingAsk>(() => ({
    how: "app",
    said: "",
    because: "",
    confidence: 0,
    seed: seedFromSentence({ text: "", personas: castingPersonas() }),
  }));

  return (
    <>
      <Casting ask={ask} personas={castingPersonas()} queueFolder={SWAP_FOLDER} page swapSeed={seed} />
      {/* A sentence typed into this page's own chat still raises the sheet, so
          the owner can say the change here too. */}
      <CastingHost queueFolder={SWAP_FOLDER} />
      {onClose && (
        <button type="button" className="cs-x cs-x-page" onClick={onClose} aria-label="Back to the workflows">
          <Icon.ArrowLeft width={13} height={13} aria-hidden />
        </button>
      )}
    </>
  );
}

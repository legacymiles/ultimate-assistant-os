"use client";

// The App plugins pages for the two Studio screens: the same component, full
// height, with a way back to Jarvis instead of back to the Studio wall.

import { useRouter } from "next/navigation";
import { VideoSwap } from "./VideoSwap";
import { WorkflowMaker } from "../workflow-maker/WorkflowMaker";

export function VideoSwapPage() {
  const router = useRouter();
  // min-h, not h: the line-up is one scrolling page now, the same one the sheet
  // shows over a chat, so a fixed-height box would cut it off at the fold.
  return (
    <div className="min-h-dvh">
      <VideoSwap onClose={() => router.push("/apps/jarvis#studio")} />
    </div>
  );
}

export function WorkflowMakerPage() {
  const router = useRouter();
  return (
    <div className="h-dvh">
      <WorkflowMaker onClose={() => router.push("/apps/jarvis#studio")} />
    </div>
  );
}

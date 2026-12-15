// ---------------------------------------------------------------------------
// What a face needs to be drawn: the voice it listens to, and how big it is.
//
// These lived in AvatarScene.tsx until the 3D agent was removed (owner,
// 2026-12-15: "can u remove the 3d agent. its slowing my website down and it
// doesnt work correct"). They are shared by the real face and by every chat
// box that shows it, so they live on their own rather than inside a renderer.
// ---------------------------------------------------------------------------

import type { MutableRefObject } from "react";
import type { SpeechClock, VoiceState } from "@/lib/new-jarvis/useWakeVoice";

export type AvatarVariant = "hero" | "panel" | "pill";

export interface AvatarVoice {
  state: VoiceState;
  analyser: MutableRefObject<AnalyserNode | null>;
  speech?: MutableRefObject<SpeechClock>;
}

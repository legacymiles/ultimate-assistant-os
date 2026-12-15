"use client";

// ---------------------------------------------------------------------------
// Jarvis's face, and the big voice button.
//
// There used to be two faces here — a Three.js avatar with a world built from
// the conversation, and the real-looking one — behind a 3D | Real switch. The
// 3D half was removed on 2026-12-15 at the owner's word ("can u remove the 3d
// agent. its slowing my website down and it doesnt work correct"): it loaded
// about 25,000 lines of scene code and a scene-director API call into every
// Jarvis page, and the result was a toy. One face now, always the real one.
// ---------------------------------------------------------------------------

import { Mic, Square } from "lucide-react";
import { useEffect, useState } from "react";
import type { VoiceState } from "@/lib/new-jarvis/useWakeVoice";
import { liveFace } from "@/lib/new-jarvis/avatar/liveFace";
import { connectPc, START_LINK } from "@/lib/new-jarvis/bridge";
import { RealFace, useLiveFace } from "./RealFace";
import type { AvatarVariant, AvatarVoice } from "./types";
import "./avatar.css";

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const q = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(q.matches);
    const on = () => setReduced(q.matches);
    q.addEventListener("change", on);
    return () => q.removeEventListener("change", on);
  }, []);
  return reduced;
}

/** What the avatar is doing, in one word, for the caption under it. */
export function avatarStateLabel(state: VoiceState | undefined, busy?: boolean, handsFree?: boolean): string {
  if (state === "hearing") return "Listening";
  if (state === "thinking" || (busy && state !== "speaking")) return "Thinking";
  if (state === "speaking") return "Speaking";
  if (state === "waiting") return handsFree ? "Say “Jarvis”" : "Listening";
  return "Ready";
}

export function JarvisAvatar({ voice, busy, variant, className = "" }: { voice: AvatarVoice | null; busy?: boolean; variant: AvatarVariant; className?: string }) {
  const reduced = useReducedMotion();
  const state = voice?.state ?? "off";
  return (
    <div className={`jav jav--${variant} jav--real ${className}`} data-state={busy && state === "off" ? "thinking" : state}>
      <RealFace voice={voice} variant={variant} reduced={reduced} />
    </div>
  );
}

/**
 * Under the big face: whether the real face is lip-synced, and the one button
 * that fixes it when it isn't — so a silent face always says why. (The chat
 * boxes' popover has the full switch.)
 */
export function LipSyncLine() {
  const lf = useLiveFace();
  if (lf.enabled && lf.state === "live") {
    return (
      <p className="jav-lipline" data-state="live" role="status">
        {lf.asr ? "Lips and hearing on this PC — tap the mic and talk" : "Lip sync on — tap the mic and talk"}
      </p>
    );
  }
  if (!lf.enabled) {
    return (
      <p className="jav-lipline" data-state="off" role="status">
        Lip sync is off
        <button type="button" onClick={() => liveFace.setEnabled(true)}>
          Turn on
        </button>
      </p>
    );
  }
  if (lf.state === "unavailable") {
    return (
      <p className="jav-lipline" data-state="unavailable" role="status">
        {lf.note || "Alex isn’t answering on this PC."}
        <FixFace />
      </p>
    );
  }
  return (
    <p className="jav-lipline" data-state="connecting" role="status">
      {lf.note || "Connecting to Alex…"}
    </p>
  );
}

/** The one button that fixes a face that isn't there: wake him, or reach the PC helper that wakes him. */
export function FixFace({ className }: { className?: string }) {
  const lf = useLiveFace();
  if (lf.fix === "connect") {
    const connect = async () => {
      // Starts the helper on this PC if it's off, then carries the connection if the browser blocks it.
      const a = document.createElement("a");
      a.href = START_LINK;
      a.click();
      await connectPc();
      liveFace.retry();
    };
    return (
      <button type="button" className={className} onClick={() => void connect()}>
        Connect to my PC
      </button>
    );
  }
  return (
    <button type="button" className={className} onClick={() => liveFace.retry()}>
      {lf.busy ? "Try again" : "Wake him up"}
    </button>
  );
}

/**
 * THE voice button. Tap to talk (one request, then the microphone goes off by
 * itself), tap again to stop listening or cut off the answer.
 */
export function VoiceButton({
  state,
  supported,
  onTap,
  size = "big",
  label = true,
}: {
  state: VoiceState;
  supported: boolean;
  onTap: () => void;
  size?: "big" | "small";
  label?: boolean;
}) {
  const live = state === "hearing" || state === "thinking" || state === "speaking";
  const text = !supported
    ? "This browser can't listen — Chrome or Edge can"
    : state === "hearing"
      ? "Listening… tap to stop"
      : state === "thinking"
        ? "Thinking… tap to stop"
        : state === "speaking"
          ? "Speaking — tap to interrupt"
          : "Start a conversation";
  return (
    <div className={`jav-voice jav-voice--${size}`} data-state={state} data-live={live || undefined}>
      <button
        type="button"
        className="jav-voice__btn"
        onClick={onTap}
        disabled={!supported}
        aria-pressed={live}
        aria-label={live ? "Stop" : "Start a voice conversation"}
        title={text}
      >
        <span className="jav-voice__ring" aria-hidden />
        {live ? <Square size={size === "big" ? 20 : 12} fill="currentColor" aria-hidden /> : <Mic size={size === "big" ? 26 : 15} aria-hidden />}
      </button>
      {label && <span className="jav-voice__label">{text}</span>}
    </div>
  );
}

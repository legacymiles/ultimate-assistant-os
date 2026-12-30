"use client";

// ---------------------------------------------------------------------------
// The ONE voice button of a Jarvis chat: a microphone and the word Talk.
//
// It used to be a face. Owner, 2026-12-28: "u can remove all the faces and
// face panels in the chats in all apps. just keep the chat users can talk to
// no face." So: no portrait, no lip sync, nothing that looks back.
//
//   Talk   → one request, then the microphone goes off by itself; tap again to
//            stop listening or cut the answer off.
//   Voice  → the two voice switches, in a popover that opens only when asked.
//
// Used by every chat that registers with the hub voice: Jarvis chat (and its
// status bar on the other tabs), Profiles, App Builder, Website Studio drafts,
// a Client Review build, a harness thread and the Dashboard agent. Outside the
// hub voice (a framed app, a client page) it draws nothing.
// ---------------------------------------------------------------------------

import { ChevronUp, Mic, Square } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { VoiceState } from "@/lib/new-jarvis/useWakeVoice";
import { useHubVoice } from "./VoiceProvider";
import "./chat-voice.css";

function voiceLabel(state: VoiceState | undefined, busy?: boolean, handsFree?: boolean): string {
  if (state === "hearing") return "Listening";
  if (state === "thinking" || (busy && state !== "speaking")) return "Thinking";
  if (state === "speaking") return "Speaking";
  if (state === "waiting") return handsFree ? "Say “Jarvis”" : "Listening";
  return "Ready";
}

export function ChatVoiceButton({ busy, size = "md" }: { busy?: boolean; size?: "sm" | "md" }) {
  const hub = useHubVoice();
  // Saying "there is a Jarvis chat on this page". The hub keeps the microphone
  // off every page that has none (App Builder and Website Studio hand their
  // chat's sentence straight to their own composer rather than registering a
  // voice target, so the registry alone would miss them).
  const announceChat = hub?.announceChat;
  useEffect(() => announceChat?.(), [announceChat]);
  const root = useRef<HTMLSpanElement>(null);
  if (!hub || !hub.allowed) return null;
  const voice = hub.voice;
  const live = voice.state === "hearing" || voice.state === "thinking" || voice.state === "speaking";
  const label = voiceLabel(voice.state, busy, hub.handsFree);
  const title = !voice.supported
    ? "This browser can't listen — Chrome or Edge can"
    : live
      ? `${label} — tap to stop`
      : `Talk to ${hub.target?.label ?? "Jarvis"}`;

  return (
    <span ref={root} className={`jav-chat jav-chat--${size}`} data-state={voice.state} data-live={live || undefined} data-hub-voice="">
      <button
        type="button"
        className="jav-chat__talk"
        onClick={() => void hub.tap()}
        disabled={!voice.supported}
        aria-pressed={live}
        aria-label={live ? "Stop" : "Talk to Jarvis"}
        title={title}
      >
        <span className="jav-chat__orb">
          {live ? <Square size={13} fill="currentColor" aria-hidden /> : <Mic size={18} aria-hidden />}
          <span className="jav-chat__ring" aria-hidden />
        </span>
        <span className="jav-chat__word">{live ? "Stop" : "Talk"}</span>
      </button>
      <VoiceMore busy={busy} />
    </span>
  );
}

/** The voice switches, in a popover. */
function VoiceMore({ busy }: { busy?: boolean }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLSpanElement>(null);
  // A microphone that would not start used to say so only inside this closed
  // popover, so Talk looked dead. The error opens it.
  const error = useHubVoice()?.voice.error;
  useEffect(() => {
    if (error) setOpen(true);
  }, [error]);
  return (
    <span ref={wrap} className="jav-more" data-hub-voice="">
      <button
        type="button"
        className="jav-chat__more"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label="Voice settings"
        title="Voice settings"
      >
        <ChevronUp size={14} aria-hidden />
        <span className="jav-chat__word">Voice</span>
      </button>
      {open && <VoicePopover anchor={wrap} busy={busy} onClose={() => setOpen(false)} />}
    </span>
  );
}

function VoicePopover({
  anchor,
  busy,
  onClose,
}: {
  anchor: React.RefObject<HTMLSpanElement | null>;
  busy?: boolean;
  onClose: () => void;
}) {
  const hub = useHubVoice();
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  // Sit just above the button (below it when there is no room above), kept
  // inside the window — anchored to the button, never parked in a corner.
  useLayoutEffect(() => {
    const place = () => {
      const a = anchor.current?.getBoundingClientRect();
      const b = box.current;
      if (!a || !b) return;
      const w = b.offsetWidth;
      const h = b.offsetHeight;
      const left = Math.min(window.innerWidth - w - 8, Math.max(8, a.right - w));
      const above = a.top - h - 8;
      const top = above >= 8 ? above : Math.min(window.innerHeight - h - 8, a.bottom + 8);
      setPos({ left, top: Math.max(8, top) });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [anchor]);

  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (box.current?.contains(t) || anchor.current?.contains(t)) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [anchor, onClose]);

  if (!hub) return null;
  const voice = hub.voice;

  return createPortal(
    <div
      ref={box}
      className="jav-pop"
      role="dialog"
      aria-label="Voice settings"
      data-state={voice.state}
      data-hub-voice=""
      style={pos ? { left: pos.left, top: pos.top } : { visibility: "hidden", left: 0, top: 0 }}
    >
      <header className="jav-pop__head">
        <span className="jav-pop__dot" aria-hidden />
        <span className="jav-pop__state" aria-live="polite">
          {voiceLabel(voice.state, busy, hub.handsFree)}
          {hub.target ? <em> · {hub.target.label}</em> : null}
        </span>
      </header>
      {(voice.heard || voice.error) && (
        <p className={`jav-pop__heard ${voice.error ? "is-err" : ""}`} role={voice.error ? "alert" : undefined}>
          {voice.error || voice.heard}
        </p>
      )}
      {voice.error && voice.supported && (
        <button type="button" className="jav-pop__again" onClick={() => void hub.tap()}>
          Try the microphone again
        </button>
      )}
      <div className="jav-pop__opts">
        <Switch on={hub.handsFree} onChange={hub.setHandsFree} label="Always listen for “Jarvis”" />
        <Switch on={hub.speakReplies} onChange={hub.setSpeakReplies} label="Speak answers aloud" />
      </div>
    </div>,
    document.body,
  );
}

function Switch({ on, onChange, label }: { on: boolean; onChange: (on: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} className="jav-switch" onClick={() => onChange(!on)}>
      <span className="jav-switch__track" aria-hidden>
        <span className="jav-switch__knob" />
      </span>
      {label}
    </button>
  );
}

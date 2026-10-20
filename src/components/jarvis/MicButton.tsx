"use client";

// The talk-to-text button for Studio's text boxes. Tap, speak, the words land
// in the box; tap again (or send) to stop. While it listens it glows and pulses
// so it is obvious the mic is live.

import { Icon } from "../icons";
import type { UseDictation } from "@/lib/new-jarvis/useDictation";

export function MicButton({ dictation, compact }: { dictation: UseDictation; compact?: boolean }) {
  const { supported, listening, toggle } = dictation;
  return (
    <button
      type="button"
      onClick={toggle}
      disabled={!supported}
      aria-pressed={listening}
      aria-label={listening ? "Stop talking" : "Talk to type"}
      title={!supported ? "This browser can't listen — Chrome, Edge or Safari can." : listening ? "Listening… tap to stop" : "Talk instead of typing"}
      className={`relative inline-flex h-7 shrink-0 items-center gap-1.5 rounded-lg border px-2 text-[11px] transition disabled:opacity-40 ${
        listening
          ? "border-[color-mix(in_oklab,var(--color-accent)_70%,transparent)] bg-[color-mix(in_oklab,var(--color-accent)_16%,transparent)] text-ink shadow-[0_0_14px_-4px_var(--color-accent)]"
          : "border-line text-ink-muted hover:border-ink-faint hover:text-ink"
      }`}
    >
      {listening && (
        <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-[var(--color-accent)] motion-safe:animate-ping" aria-hidden />
      )}
      <Icon.Mic width={14} height={14} className={listening ? "text-[var(--color-accent)]" : ""} />
      {!compact && <span>{listening ? "Listening…" : "Talk"}</span>}
    </button>
  );
}

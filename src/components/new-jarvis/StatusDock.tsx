"use client";

// ---------------------------------------------------------------------------
// The dock — one status line across the bottom, where the right column was.
//
// That column cost 300px of the widest thing on the surface to say two things
// the owner needs about once a session: is voice on, and can it reach this PC.
// A console is read left to right across its full width; a permanent column on
// the right is a tax on every block, every table and every screenshot. So the
// two facts move to a strip that is one line tall and the whole width, and the
// detail behind them is one click away rather than permanently on screen.
//
// It is not a decoration. The rim takes the colour of whoever is talking, so
// the ROOM changes while Jarvis answers and not just a widget in the corner —
// and when it cannot reach the PC it says which capability is missing and what
// to run, because that is the moment the detail is worth the space.
// ---------------------------------------------------------------------------

import { useEffect, useState, type ReactNode } from "react";
import { Icon } from "../icons";
import {
  DEFAULT_VOICE_SETTINGS,
  VOICE_SETTINGS_CHANGED,
  loadVoiceSettings,
} from "@/lib/voice-settings/settings";
import { BridgePanel } from "./SidePanels";
import type { BridgeHealth } from "@/lib/new-jarvis/bridge";
import type { UseWakeVoice } from "@/lib/new-jarvis/useWakeVoice";

const CAP_KEYS = ["browser", "shell", "files", "system"] as const;

interface Props {
  voice: UseWakeVoice;
  health: BridgeHealth;
  ready: boolean;
  hasToken: boolean;
  onPair: (token: string) => void;
  onUnpair: () => void;
  onRefresh: () => void;
  /** Blocks currently running, so the dock can say so without a tab change. */
  running: number;
  /** Rows in the queue that are not finished. The one number worth a glance. */
  queued: number;
  onQueue: () => void;
  /** Jarvis's avatar as the voice button, on tabs that have no chat box of their own. */
  voiceSlot?: ReactNode;
}

export function StatusDock({
  voice,
  health,
  ready,
  hasToken,
  onPair,
  onUnpair,
  onRefresh,
  running,
  queued,
  onQueue,
  voiceSlot,
}: Props) {
  const [open, setOpen] = useState(false);

  // Which voice is live, so the dock says it without opening the Voice stage.
  // Read after mount (localStorage), then kept current by the stage's event.
  const [voiceName, setVoiceName] = useState(DEFAULT_VOICE_SETTINGS.voice);
  useEffect(() => {
    setVoiceName(loadVoiceSettings().voice);
    const onChange = () => setVoiceName(loadVoiceSettings().voice);
    window.addEventListener(VOICE_SETTINGS_CHANGED, onChange);
    return () => window.removeEventListener(VOICE_SETTINGS_CHANGED, onChange);
  }, []);
  const caps = health.capabilities;
  const usable = health.up && health.paired;
  const readyCount = caps ? CAP_KEYS.filter((k) => caps[k] === true).length : 0;

  const voiceWord =
    voice.state === "off"
      ? "voice off"
      : voice.state === "waiting"
        ? "waiting for its name"
        : voice.state === "hearing"
          ? "listening"
          : voice.state === "thinking"
            ? "thinking"
            : "speaking";

  const pc = !ready
    ? "checking this PC"
    : !health.up
      ? "PC not reachable"
      : !health.paired
        ? "PC not paired"
        : `${readyCount} of 4 ready on this PC`;

  return (
    <div className="nj-dock" data-state={voice.state}>
      {/* The expanded half sits ABOVE the line, so opening it never moves the
          line itself — the thing you just clicked stays under your cursor. */}
      {open && (
        <div className="nj-dock__sheet">
          {/*
            On a phone the line carries Talk and one labelled control, so what
            it used to spell out across the bottom is said here instead — in
            full words, rather than clipped off the right-hand edge where
            nothing could reach it. On a laptop the line still says all of it
            and this block is not rendered at all.
          */}
          <div className="nj-dock__facts">
            <p className="nj-dock__fact">
              <span className={`nj-dot ${usable ? "bg-core" : "bg-ink-faint/50"}`} aria-hidden />
              <span className="nj-dock__label" data-num>
                {pc}
              </span>
            </p>
            <p className="nj-dock__fact">
              <span className={`nj-dot ${voice.listening ? "bg-core" : "bg-ink-faint/50"}`} aria-hidden />
              <span className="nj-dock__label">
                {voiceWord} · {voiceName}
              </span>
            </p>
            {running > 0 && (
              <p className="nj-dock__fact">
                <span className="nj-dot bg-brand-2" data-live="true" aria-hidden />
                <span className="nj-dock__label" data-num>
                  {running} running
                </span>
              </p>
            )}
            <button type="button" onClick={onQueue} className="nj-dock__btn">
              <span className="nj-pip nj-pip-wip" aria-hidden />
              <span className="nj-dock__label" data-num>
                {queued} in the queue
              </span>
            </button>
          </div>
          <BridgePanel
            health={health}
            ready={ready}
            hasToken={hasToken}
            onPair={onPair}
            onUnpair={onUnpair}
            onRefresh={onRefresh}
          />
        </div>
      )}

      <div className="nj-dock__line">
        {/* Talk is the one CONTROL in the dock, so it stays at every width. */}
        {voiceSlot && <span className="nj-dock__item nj-dock__talk">{voiceSlot}</span>}

        {/*
          The phone's whole dock: Talk, then this. The full line is 771px of
          readouts — at 390px it was cut off mid-word ("voic") with no way to
          scroll to the rest, so under 768px the readouts move into the sheet
          behind one control that says what it opens.
        */}
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className="nj-dock__btn nj-dock__all"
        >
          <span className={`nj-dot ${usable ? "bg-core" : "bg-ink-faint/50"}`} aria-hidden />
          <span className="nj-dock__label" data-num>
            Status · {queued} queued
          </span>
          <Icon.Chevron
            width={14}
            height={14}
            className={`text-ink-faint transition-transform ${open ? "-rotate-90" : "rotate-90"}`}
            aria-hidden
          />
        </button>

        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className="nj-dock__btn nj-dock__wide"
        >
          <span className={`nj-dot ${usable ? "bg-core" : "bg-ink-faint/50"}`} aria-hidden />
          <span className="nj-dock__label" data-num>
            {pc}
          </span>
          <Icon.Chevron
            width={14}
            height={14}
            className={`text-ink-faint transition-transform ${open ? "-rotate-90" : "rotate-90"}`}
            aria-hidden
          />
        </button>

        <span className="nj-dock__rule nj-dock__wide" aria-hidden />

        {/* Voice state as a word, not only a dot. The orb carries the live
            picture; this carries the fact, for anyone reading rather than
            watching. */}
        <span className="nj-dock__item nj-dock__wide">
          <span
            className={`nj-dot ${voice.listening ? "bg-core" : "bg-ink-faint/50"}`}
            data-live={voice.state === "hearing" || voice.state === "speaking" ? "true" : undefined}
            aria-hidden
          />
          <span className="nj-dock__label">
            {voiceWord}
            {/* The state is still the fact this carries; the name is which
                voice would say it. */}
            <span className="text-[15px] text-ink-faint"> · {voiceName}</span>
          </span>
        </span>

        {running > 0 && (
          <>
            <span className="nj-dock__rule nj-dock__wide" aria-hidden />
            <span className="nj-dock__item nj-dock__wide">
              <span className="nj-dot bg-brand-2" data-live="true" aria-hidden />
              <span className="nj-dock__label" data-num>
                {running} running
              </span>
            </span>
          </>
        )}

        <button
          type="button"
          onClick={onQueue}
          className="nj-dock__btn nj-dock__queue nj-dock__wide"
          title="Open In Queue"
        >
          <span className="nj-pip nj-pip-wip" aria-hidden />
          <span className="nj-dock__label" data-num>
            {queued} in the queue
          </span>
        </button>
      </div>
    </div>
  );
}

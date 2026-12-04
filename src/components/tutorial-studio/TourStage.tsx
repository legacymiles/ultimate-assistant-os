"use client";

// ---------------------------------------------------------------------------
// The page's one standout: a small, fake app window with a real tour running
// round it, so what this studio makes is visible before anything is made.
//
// It is the app's argument in three beats — it points at a real button, it
// says so plainly when a button has gone, and nothing reaches anyone until the
// owner approves it. Hand-built (no library), transform/opacity only, and
// perfectly still under prefers-reduced-motion, where it holds beat one.
// ---------------------------------------------------------------------------

import { useEffect, useRef, useState } from "react";
import { BorderBeam } from "@/components/video-hub/BorderBeam";

interface Beat {
  /** Which mock control the ring sits on, or none for a centred note. */
  on: 0 | 1 | 2 | null;
  title: string;
  body: string;
  tone: "ok" | "skip" | "gate";
}

const BEATS: Beat[] = [
  { on: 0, title: "Press Approve", body: "The ring sits on the real button, on the real screen.", tone: "ok" },
  { on: null, title: "One step was skipped", body: "“Add Filter” is not on this screen, so it was left out — and said so.", tone: "skip" },
  { on: 2, title: "Nothing publishes itself", body: "Jarvis writes the draft. You approve it before anyone sees it.", tone: "gate" },
];

const HOLD_MS = 3200;

/** `working` runs the Magic UI beam, so the light only ever means real work. */
export function TourStage({ working = false }: { working?: boolean }) {
  const [beat, setBeat] = useState(0);
  const still = useRef(false);

  useEffect(() => {
    still.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (still.current) return;
    const timer = window.setInterval(() => setBeat((b) => (b + 1) % BEATS.length), HOLD_MS);
    return () => window.clearInterval(timer);
  }, []);

  const current = BEATS[beat];

  return (
    <div className="ts-stage" data-standout="tour-stage" aria-hidden="true">
      {working ? <BorderBeam size={120} duration={6} colorFrom="#00cae0" colorTo="#6366f1" /> : null}

      <div className="ts-stage-window">
        <div className="ts-stage-bar">
          <span />
          <span />
          <span />
          <p>Your app</p>
        </div>
        <div className="ts-stage-body">
          {["Approve", "Decline", "Settings"].map((label, i) => (
            <div key={label} className="ts-stage-control" data-lit={current.on === i ? "" : undefined}>
              {label}
            </div>
          ))}
          <div className="ts-stage-rows">
            <span />
            <span />
            <span />
          </div>
        </div>

        {current.on === null ? null : <div className="ts-stage-ring" data-at={current.on} />}
      </div>

      <div className="ts-stage-pop" data-tone={current.tone} data-centred={current.on === null ? "" : undefined}>
        <p className="ts-stage-pop-title">{current.title}</p>
        <p className="ts-stage-pop-body">{current.body}</p>
        <div className="ts-stage-dots">
          {BEATS.map((b, i) => (
            <span key={b.title} data-on={i === beat ? "" : undefined} />
          ))}
        </div>
      </div>
    </div>
  );
}

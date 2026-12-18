"use client";

// ---------------------------------------------------------------------------
// Before and after, on one clock.
//
// Two renderers, one scrubber, the same instant in both — which is only
// possible because `render(t)` is a pure function of (film, t) with no internal
// state to drift. The previous film is kept one deep on the project, so this is
// always "what it looked like before the last thing I asked for".
//
// No audio here on purpose: this is a comparison of the picture, and two songs
// playing over each other would tell the owner nothing.
// ---------------------------------------------------------------------------

import { useEffect, useRef, useState } from "react";

import { reportCaught } from "@/lib/site-errors/client";
import { mmss, sizeFor } from "@/lib/motion-lab/film";
// Dynamic below, so Three.js is not in the page's first load.
import type { MotionPlayer } from "@/lib/motion-lab/player";
import type { MotionFilm } from "@/lib/motion-lab/types";

import { Sheet } from "./Sheets";

function Frame({ film, at, label }: { film: MotionFilm; at: number; label: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const player = useRef<MotionPlayer | null>(null);
  const [trouble, setTrouble] = useState("");

  useEffect(() => {
    if (!canvas.current) return;
    const { width, height } = sizeFor(film, 420);
    let dead = false;
    void (async () => {
      try {
        player.current?.dispose();
        const { MotionPlayer } = await import("@/lib/motion-lab/player");
        if (dead || !canvas.current) return;
        player.current = new MotionPlayer({ canvas: canvas.current, width, height, quality: "low" });
        player.current.setFilm(film);
        player.current.render(at);
      } catch (e) {
        if (dead) return;
        reportCaught(e, "motion-lab/compare");
        setTrouble("WebGL would not start a second view here. Close the other one and try again.");
      }
    })();
    return () => {
      dead = true;
      player.current?.dispose();
      player.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [film]);

  useEffect(() => {
    player.current?.render(at);
  }, [at]);

  return (
    <div className="ml-compare__side">
      <span className="ml-compare__tag">{label}</span>
      <div className="ml-stage">
        <canvas ref={canvas} className="ml-stage__canvas" aria-label={label} />
      </div>
      {trouble ? <p className="ml-check__found">{trouble}</p> : null}
    </div>
  );
}

export function CompareSheet({
  film,
  previous,
  at,
  onRestore,
  onForget,
  onClose,
}: {
  film: MotionFilm;
  previous: MotionFilm;
  at: number;
  onRestore: () => void;
  onForget: () => void;
  onClose: () => void;
}) {
  const span = Math.min(film.durationSec, previous.durationSec);
  const [t, setT] = useState(Math.min(at, span));

  return (
    <Sheet
      title="Before and after"
      blurb="The same instant in both, on one scrubber. The left is what it looked like before your last change."
      onClose={onClose}
    >
      <div className="ml-compare">
        <Frame film={previous} at={t} label="Before" />
        <Frame film={film} at={t} label="Now" />
      </div>

      <div className="ml-slider" style={{ marginTop: 16 }}>
        <div className="ml-slider__row">
          <span className="ml-label" style={{ textTransform: "none", letterSpacing: 0 }}>
            Position
          </span>
          <span className="ml-slider__value">{mmss(t)} / {mmss(span)}</span>
        </div>
        <input
          type="range"
          min={0}
          max={Math.round(span * 10)}
          value={Math.round(t * 10)}
          onChange={(e) => setT(Number(e.target.value) / 10)}
          aria-label="Position in both films"
        />
      </div>

      <div className="ml-transport" style={{ padding: "14px 0 0" }}>
        <button type="button" className="ml-btn ml-btn--primary ml-btn--big" onClick={() => { onRestore(); onClose(); }}>
          Put the &ldquo;before&rdquo; back
        </button>
        <button type="button" className="ml-btn" onClick={() => { onForget(); onClose(); }}>
          Keep this one and forget the before
        </button>
      </div>
    </Sheet>
  );
}

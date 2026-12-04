"use client";

// ---------------------------------------------------------------------------
// The 5-second preview of an editing style, playing.
//
// The owner asked for "a 5 sec preview highlight video of the editing style
// mix. for confirmation or they can go back and keep trying."
//
// It is not a generated video, and it does not pretend to be: it is the real
// cut rhythm of the chosen style — mixed or single — running at the hook's pace
// over the frames the app already has, with the style's own transitions and its
// grade applied. That makes it free, instant, and honest: what you watch here
// is the editing you will get, because both come off the same preset.
//
// preview.ts does the arithmetic and is tested. This file only plays it.
// ---------------------------------------------------------------------------

import { useEffect, useMemo, useRef, useState } from "react";
import type { DirectorPreset } from "@/lib/seedance/presets/types";
import { buildPreview } from "@/lib/seedance/create/preview";

interface Props {
  /** The resolved style — a mix is just a preset by the time it gets here. */
  preset: DirectorPreset;
  bpm: number;
  /** Frames to cut between: the user's own photos when they have added any. */
  frames: string[];
  /** Pressed "Use this mix". */
  onUse: () => void;
  /** Pressed "Keep trying" — goes back to the slider without choosing. */
  onBack?: () => void;
  useLabel?: string;
  busy?: boolean;
}

export function MixPreview({ preset, bpm, frames, onUse, onBack, useLabel = "Use this mix", busy }: Props) {
  const pics = frames.length ? frames : [`/seedance/cuts/${preset.id}.webp`];
  const preview = useMemo(() => buildPreview(preset, bpm, { frames: pics.length }), [preset, bpm, pics.length]);

  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  const raf = useRef<number | null>(null);
  const started = useRef(0);

  // A new style means a new preview: never leave the last one's progress bar
  // sitting under a different mix.
  useEffect(() => {
    setPlaying(false);
    setAt(0);
  }, [preset.id]);

  useEffect(() => {
    if (!playing) return;
    const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      // Respect the setting: show the whole strip at once instead of flashing
      // through it. The cut rhythm is still readable as ticks.
      setAt(preview.seconds);
      setPlaying(false);
      return;
    }
    started.current = performance.now();
    const tick = () => {
      const t = (performance.now() - started.current) / 1000;
      if (t >= preview.seconds) {
        setAt(preview.seconds);
        setPlaying(false);
        return;
      }
      setAt(t);
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => {
      if (raf.current !== null) cancelAnimationFrame(raf.current);
    };
  }, [playing, preview.seconds]);

  const done = at >= preview.seconds;
  const shot = preview.cuts.filter((c) => c.at <= at).pop() ?? preview.cuts[0];
  const idx = preview.cuts.indexOf(shot);
  const pct = Math.min(100, (at / preview.seconds) * 100);

  const play = () => {
    setAt(0);
    setPlaying(true);
  };

  return (
    <div className="mvc-pv">
      <div className="mvc-pvh">
        <span className="mvc-pvdot" aria-hidden="true" />
        5-second preview of this {preset.id.startsWith("mix:") ? "mix" : "style"}
        <span className="mvc-pvsp" />
        <span className="mvc-pvn">{preview.caption}</span>
      </div>

      <div className="mvc-pvstage" style={{ filter: preview.filter }}>
        {pics.map((src, i) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={`${src}-${i}`}
            src={src}
            alt=""
            // The current shot is shown at rest too, not only while playing:
            // an unplayed preview used to be a black rectangle, which reads as
            // something that failed to load rather than something to press.
            className={i === shot.frame ? "is-on" : ""}
            data-trans={playing && i === shot.frame ? shot.transition : undefined}
          />
        ))}
        {shot.accent && (playing || done) && <span className="mvc-accent" data-fx={shot.accent} key={`${idx}-${shot.accent}`} aria-hidden="true" />}

        {!playing && (
          <button type="button" className="mvc-play" onClick={play} aria-label={done ? "Watch it again" : "Play the 5-second preview"}>
            {done ? "↺" : "▶"}
          </button>
        )}

        <div className="mvc-scrub">
          <div className="mvc-ticks" aria-hidden="true">
            {preview.cuts.map((c, i) => (
              <s key={i} className={i <= idx && (playing || done) ? "is-cut" : ""} style={{ flexGrow: Math.max(0.3, c.dur) }} />
            ))}
          </div>
          <div className="mvc-bar" role="progressbar" aria-valuemin={0} aria-valuemax={5} aria-valuenow={Math.round(at * 10) / 10} aria-label="Preview position">
            <i style={{ width: `${pct}%` }} />
          </div>
        </div>
      </div>

      <div className="mvc-pvf">
        {onBack && (
          <button type="button" className="mvc-pvb" onClick={onBack}>
            Keep trying
          </button>
        )}
        <button type="button" className="mvc-pvb is-go" onClick={onUse} disabled={busy}>
          {busy ? "Re-cutting…" : useLabel}
        </button>
      </div>
    </div>
  );
}

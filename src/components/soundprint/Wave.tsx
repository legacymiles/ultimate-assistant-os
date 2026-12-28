"use client";

// The song on screen: waveform, moment chips and the transport.
//
// One <audio> per open source. Clicking the waveform seeks; a moment chip seeks
// and plays from it, so "the second voice answers at 1:15" is one tap from
// being heard. Chips are coloured by where they came from — cyan = measured
// from the audio, magenta = placed by the listener (≈) — and a moment the
// song never reaches is never drawn (they are dropped before they get here).

import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { fmtTime } from "@/lib/soundprint/moments";
import type { Moment, SoundSource } from "@/lib/soundprint/types";
import { reportCaught } from "@/lib/site-errors/client";

/** Chip text: a few words. The whole sentence is in the chip's tooltip and the chat. */
export function chipLabel(label: string, max = 26): string {
  const t = label.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  return `${cut.slice(0, cut.lastIndexOf(" ") > 10 ? cut.lastIndexOf(" ") : max).replace(/[,.;:—-]+$/, "")}…`;
}

export interface WaveHandle {
  playAt: (sec: number) => void;
}

const BARS = 160;

export const Wave = forwardRef<WaveHandle, { source: SoundSource; src: string | null; onMiniPlayer?: (playing: boolean) => void }>(function Wave(
  { source, src, onMiniPlayer },
  ref,
) {
  const audio = useRef<HTMLAudioElement>(null);
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const dur = source.durationSec || 1;

  const bars = useMemo(() => {
    const p = source.peaks.length ? source.peaks : new Array(BARS).fill(0.3);
    const out: number[] = [];
    for (let i = 0; i < BARS; i++) {
      const a = Math.floor((i / BARS) * p.length);
      const b = Math.max(a + 1, Math.floor(((i + 1) / BARS) * p.length));
      let m = 0;
      for (let j = a; j < b; j++) m = Math.max(m, p[j] ?? 0);
      out.push(Math.max(0.06, m));
    }
    return out;
  }, [source.peaks]);

  const playAt = useCallback(
    (sec: number) => {
      const el = audio.current;
      if (!el) return;
      el.currentTime = Math.max(0, Math.min(sec, dur - 0.1));
      void el.play().catch((err) => {
        setFailed(true);
        reportCaught(err, "soundprint/play");
      });
    },
    [dur],
  );
  useImperativeHandle(ref, () => ({ playAt }), [playAt]);

  useEffect(() => onMiniPlayer?.(playing), [playing, onMiniPlayer]);

  const toggle = () => {
    const el = audio.current;
    if (!el) return;
    if (el.paused) playAt(el.currentTime);
    else el.pause();
  };

  const seekFrom = (e: React.MouseEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    playAt(((e.clientX - box.left) / box.width) * dur);
  };

  // Chips never sit on top of each other: each goes in the first row with room,
  // measured against the real width of the lane. Past three rows they wait in
  // the list below instead of piling up.
  const lane = useRef<HTMLDivElement>(null);
  const [laneW, setLaneW] = useState(800);
  useEffect(() => {
    const el = lane.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setLaneW(e.contentRect.width || 800));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const { placed, rows, spill } = useMemo(() => {
    const ends: number[] = [];
    const placed: { m: Moment; row: number; x: number }[] = [];
    const spill: Moment[] = [];
    for (const m of [...source.moments].sort((a, b) => a.atSec - b.atSec).slice(0, 24)) {
      const w = 26 + (fmtTime(m.atSec).length + chipLabel(m.label).length + 2) * 6.8;
      const x = Math.min(laneW - w / 2, Math.max(w / 2, (m.atSec / dur) * laneW));
      const row = ends.findIndex((e) => e + 6 <= x - w / 2);
      const r = row === -1 ? ends.length : row;
      if (r > 2) {
        spill.push(m);
        continue;
      }
      ends[r] = x + w / 2;
      placed.push({ m, row: r, x });
    }
    return { placed, rows: Math.max(1, ends.length), spill };
  }, [source.moments, laneW, dur]);
  const played = t / dur;

  return (
    <div className="spx-wavebox">
      <div
        className="spx-wave"
        role="slider"
        tabIndex={0}
        aria-label={`Seek in ${source.name}`}
        aria-valuemin={0}
        aria-valuemax={Math.round(dur)}
        aria-valuenow={Math.round(t)}
        aria-valuetext={`${fmtTime(t)} of ${fmtTime(dur)}`}
        onClick={seekFrom}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") playAt(t + 5);
          else if (e.key === "ArrowLeft") playAt(t - 5);
          else if (e.key === " " || e.key === "Enter") {
            e.preventDefault();
            toggle();
          }
        }}
      >
        {bars.map((h, i) => (
          <i key={i} className={i / BARS <= played ? "on" : ""} style={{ height: `${Math.round(h * 100)}%` }} />
        ))}
        <span className="spx-head" style={{ left: `${played * 100}%` }} aria-hidden />
      </div>

      <div ref={lane} className="spx-lane" aria-label="Moments in this song" style={{ height: placed.length ? rows * 32 + 2 : 0 }}>
          {placed.map(({ m, row, x }) => (
            <button
              key={`${m.id}@${m.atSec}`}
              type="button"
              className={`spx-chip ${m.evidence === "heard" ? "is-heard" : ""}`}
              style={{ left: x, top: row * 32 }}
              onClick={() => playAt(m.atSec)}
              title={`${m.label}${m.detail ? ` — ${m.detail}` : ""} (${m.evidence === "heard" ? "heard by the listener, ≈" : "measured from the audio"})`}
            >
              <b>
                {m.evidence === "heard" ? "≈" : ""}
                {fmtTime(m.atSec)}
              </b>{" "}
              {chipLabel(m.label)}
            </button>
          ))}
      </div>
      {spill.length > 0 && (
        <div className="spx-spill">
          {spill.map((m) => (
            <button key={`${m.id}@${m.atSec}`} type="button" className={`spx-chip is-inline ${m.evidence === "heard" ? "is-heard" : ""}`} onClick={() => playAt(m.atSec)}>
              <b>{fmtTime(m.atSec)}</b> {chipLabel(m.label)}
            </button>
          ))}
        </div>
      )}

      <div className="spx-transport">
        <button type="button" className="spx-play" onClick={toggle} disabled={!src} aria-label={playing ? "Pause" : "Play"}>
          {playing ? "❚❚" : "▶"}
        </button>
        <span className="spx-mono">
          {fmtTime(t)} / {fmtTime(dur)}
        </span>
        <span className="spx-legend">
          <i className="meas" /> measured <i className="heard" /> heard
        </span>
        {!src && <span className="spx-dim">The audio isn&apos;t stored for this song — the analysis is kept.</span>}
        {failed && <span className="spx-dim">This browser couldn&apos;t play the file.</span>}
      </div>
      {src && (
        <audio
          ref={audio}
          src={src}
          preload="metadata"
          onTimeUpdate={(e) => setT(e.currentTarget.currentTime)}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => setPlaying(false)}
          onError={() => setFailed(true)}
        />
      )}
    </div>
  );
});

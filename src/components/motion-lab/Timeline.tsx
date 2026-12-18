"use client";

// ---------------------------------------------------------------------------
// The timeline: the song as a picture, and the film laid over it.
//
// The waveform is drawn from the analysis's own peaks, with the bar lines and
// the section boundaries on it — so what the owner clicks is the same grid the
// choreographer used. Under it, one lane per track the brief asks for:
// animation (the hero's landings), camera (one span per shot), scene (one span
// per section), lighting and particles (the effect cues).
//
// Scrubbing is BEAT-LOCKED by default (hold Alt for the raw position), because
// a film whose impacts are on the grid is far easier to inspect on the grid.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { mmss } from "@/lib/motion-lab/film";
import { snapToBar, snapToBeat } from "@/lib/motion-lab/music";
import type { MotionFilm, MusicAnalysis } from "@/lib/motion-lab/types";

interface Props {
  film: MotionFilm;
  analysis: MusicAnalysis | null;
  audio: AudioBuffer | null;
  at: number;
  onSeek: (t: number) => void;
}

type Snap = "beat" | "bar" | "free";

export function Timeline({ film, analysis, audio, at, onSeek }: Props) {
  const wave = useRef<HTMLCanvasElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [snap, setSnap] = useState<Snap>("beat");
  const duration = film.durationSec || analysis?.durationSec || 1;

  // --- the waveform ---------------------------------------------------------

  const peaks = useMemo(() => {
    if (analysis?.peaks.length) return analysis.peaks;
    if (!audio) return [];
    // No analysis peaks (a project opened without one): measure them here.
    const data = audio.getChannelData(0);
    const n = 800;
    const step = Math.max(1, Math.floor(data.length / n));
    const out: number[] = [];
    for (let i = 0; i < n; i += 1) {
      let peak = 0;
      for (let k = 0; k < step; k += 32) {
        const v = Math.abs(data[i * step + k] ?? 0);
        if (v > peak) peak = v;
      }
      out.push(peak);
    }
    return out;
  }, [analysis, audio]);

  const paint = useCallback(() => {
    const c = wave.current;
    const parent = box.current;
    if (!c || !parent) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(2, Math.round(parent.clientWidth * dpr));
    const h = Math.max(2, Math.round(parent.clientHeight * dpr));
    if (c.width !== w || c.height !== h) {
      c.width = w;
      c.height = h;
    }
    const g = c.getContext("2d");
    if (!g) return;
    g.clearRect(0, 0, w, h);

    // Sections as bands, so the shape of the song is visible without reading.
    for (const s of analysis?.sections ?? []) {
      const x0 = (s.startSec / duration) * w;
      const x1 = (s.endSec / duration) * w;
      g.fillStyle = `rgba(110, 231, 255, ${0.03 + s.energy * 0.07})`;
      g.fillRect(x0, 0, Math.max(1, x1 - x0), h);
      g.fillStyle = "rgba(255,255,255,0.09)";
      g.fillRect(x0, 0, 1, h);
    }

    // Bar lines, faint — the grid the impacts were planned on.
    g.fillStyle = "rgba(255,255,255,0.055)";
    for (const b of analysis?.bars ?? []) g.fillRect((b / duration) * w, h * 0.2, 1, h * 0.6);

    // The wave itself.
    const mid = h / 2;
    const n = peaks.length || 1;
    const bw = w / n;
    for (let i = 0; i < n; i += 1) {
      const v = Math.min(1, (peaks[i] ?? 0) * 1.25);
      const bar = Math.max(1, v * (h * 0.44));
      const x = i * bw;
      const grad = g.createLinearGradient(0, mid - bar, 0, mid + bar);
      grad.addColorStop(0, "rgba(167,139,250,0.85)");
      grad.addColorStop(0.5, "rgba(110,231,255,0.95)");
      grad.addColorStop(1, "rgba(167,139,250,0.85)");
      g.fillStyle = grad;
      g.fillRect(x, mid - bar, Math.max(1, bw * 0.72), bar * 2);
    }

    // Where the hero actually lands — the thing this app is about.
    g.fillStyle = "rgba(255,207,122,0.9)";
    for (const s of film.scenes) {
      for (const f of s.flights) {
        if (!f.actorId.endsWith("-hero")) continue;
        for (const arc of f.arcs) {
          if (!arc.hit) continue;
          g.fillRect((arc.t1 / duration) * w - 1, h - 7, 2, 7);
        }
      }
    }
  }, [analysis, duration, peaks, film]);

  useEffect(() => {
    paint();
    const parent = box.current;
    if (!parent) return;
    const ro = new ResizeObserver(paint);
    ro.observe(parent);
    return () => ro.disconnect();
  }, [paint]);

  // --- scrubbing ------------------------------------------------------------

  const seekFromEvent = useCallback(
    (clientX: number, raw: boolean) => {
      const parent = box.current;
      if (!parent) return;
      const rect = parent.getBoundingClientRect();
      const frac = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
      const t = frac * duration;
      if (raw || snap === "free" || !analysis) return onSeek(t);
      onSeek(snap === "bar" ? snapToBar(analysis, t) : snapToBeat(analysis, t));
    },
    [duration, snap, analysis, onSeek],
  );

  const dragging = useRef(false);

  // --- the lanes ------------------------------------------------------------

  const lanes = useMemo(() => {
    const pct = (sec: number) => `${Math.max(0, Math.min(100, (sec / duration) * 100))}%`;
    const span = (from: number, to: number) => ({ left: pct(from), width: `${Math.max(0.25, ((to - from) / duration) * 100)}%` });

    const landings = film.scenes.flatMap((s) =>
      s.flights
        .filter((f) => f.actorId.endsWith("-hero"))
        .flatMap((f) => f.arcs.filter((a) => a.hit).map((a) => a.t1)),
    );
    const satellites = film.scenes.flatMap((s) =>
      s.flights
        .filter((f) => !f.actorId.endsWith("-hero"))
        .flatMap((f) => f.arcs.filter((a) => a.hit).map((a) => a.t1)),
    );
    const lighting = film.effects.filter((c) => c.kind === "flash" || c.kind === "bloom-pulse" || c.kind === "color-shift");
    const particles = film.effects.filter((c) => c.kind === "sparks" || c.kind === "burst" || c.kind === "smoke" || c.kind === "ripple" || c.kind === "shockwave" || c.kind === "ring" || c.kind === "trail");

    return [
      { name: "Animation", color: "#ffcf7a", dots: landings },
      { name: "Instruments", color: "#a78bfa", dots: satellites.slice(0, 900) },
      { name: "Camera", color: "#6ee7ff", spans: film.camera.map((c) => span(c.atSec, c.endSec)) },
      { name: "Scene", color: "#5eead4", spans: film.scenes.map((s) => span(s.startSec, s.endSec)) },
      { name: "Lighting", color: "#fde68a", dots: lighting.slice(0, 900).map((c) => c.atSec) },
      { name: "Particles", color: "#f0abfc", dots: particles.slice(0, 900).map((c) => c.atSec) },
    ].map((lane) => ({
      ...lane,
      dots: (lane.dots ?? []).map((sec) => pct(sec)),
      spans: lane.spans ?? [],
    }));
  }, [film, duration]);

  const head = `${Math.max(0, Math.min(100, (at / duration) * 100))}%`;

  return (
    <div className="ml-timeline">
      <div
        className="ml-timeline__wave"
        ref={box}
        role="slider"
        tabIndex={0}
        aria-label="Song position"
        aria-valuemin={0}
        aria-valuemax={Math.round(duration)}
        aria-valuenow={Math.round(at)}
        aria-valuetext={mmss(at)}
        onPointerDown={(e) => {
          dragging.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          seekFromEvent(e.clientX, e.altKey);
        }}
        onPointerMove={(e) => {
          if (dragging.current) seekFromEvent(e.clientX, e.altKey);
        }}
        onPointerUp={(e) => {
          dragging.current = false;
          e.currentTarget.releasePointerCapture(e.pointerId);
        }}
        onKeyDown={(e) => {
          if (e.key === "Home") onSeek(0);
          if (e.key === "End") onSeek(duration);
        }}
      >
        <canvas ref={wave} />
        <div className="ml-timeline__head" style={{ left: head }} />
      </div>

      {analysis?.sections.length ? (
        <div className="ml-timeline__sections">
          {analysis.sections.map((s) => (
            <button
              key={s.id}
              type="button"
              className="ml-section"
              aria-current={at >= s.startSec && at < s.endSec}
              title={`${s.label} — ${s.bars} bars, ${s.why}. Click to jump here.`}
              onClick={() => onSeek(s.startSec)}
            >
              {s.label}
            </button>
          ))}
        </div>
      ) : null}

      <div className="ml-tracks">
        {lanes.map((lane) => (
          <div className="ml-track" key={lane.name}>
            <span className="ml-track__name">{lane.name}</span>
            <div className="ml-track__lane" style={{ color: lane.color }}>
              {lane.spans.map((s, i) => (
                <span key={i} className="ml-track__span" style={s} />
              ))}
              {lane.dots.map((left, i) => (
                <span key={i} className="ml-track__dot" style={{ left }} />
              ))}
            </div>
          </div>
        ))}
      </div>

      <div className="ml-transport" style={{ paddingLeft: 0, paddingRight: 0 }}>
        <span className="ml-chip">
          <b>{mmss(at)}</b>
          <span>of {mmss(duration)}</span>
        </span>
        <label className="ml-label">
          Scrub snaps to
          <select className="ml-select" value={snap} onChange={(e) => setSnap(e.target.value as Snap)}>
            <option value="beat">the beat</option>
            <option value="bar">the bar</option>
            <option value="free">anywhere</option>
          </select>
        </label>
        <span className="ml-item__meta">Space plays · ← → step a beat · Shift + ← → step a bar · Alt-drag ignores the grid</span>
      </div>
    </div>
  );
}

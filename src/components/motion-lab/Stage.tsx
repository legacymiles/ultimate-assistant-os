"use client";

// ---------------------------------------------------------------------------
// The stage: the real Three.js film, on the song's own clock.
//
// The one thing this file must get right is SYNC, and it gets it by refusing to
// keep its own time. When the song is playing, film-time is read from the
// AudioContext — `ctx.currentTime - startedAt + offset` — so a dropped frame
// moves the picture, never the music. With no song loaded it falls back to
// `performance.now()`, which is honest: there is nothing to be in sync with.
//
// Everything else is a consequence. Scrubbing seeks the audio node and the
// renderer to the same instant because `render(t)` is a pure function of
// (film, t). Slow motion is a time remap inside the renderer, so the audio
// never slows. Playback speed is the one place the two clocks are allowed to
// part, and it says so by muting nothing and resampling the source's rate.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type RefObject } from "react";

import { BorderBeam } from "@/components/magicui/border-beam";
import { NumberTicker } from "@/components/magicui/number-ticker";
import { reportCaught } from "@/lib/site-errors/client";
import { mmss, posterTime, sceneAt, sizeFor } from "@/lib/motion-lab/film";
// Three.js is half a megabyte, and nothing on the page needs it until a film
// exists to draw. It is fetched the moment the stage first mounts, in
// parallel with the song being read, so the panel, the chat and the timeline
// paint without waiting on it. Measured before: 642 KB of gzipped JS on first
// load.
import type { MotionPlayer, Quality } from "@/lib/motion-lab/player";
import { snapToBar, snapToBeat } from "@/lib/motion-lab/music";
import type { AccuracyReport } from "@/lib/motion-lab/accuracy";
import { resolveLook } from "@/lib/motion-lab/presets";
import type { MotionFilm, MusicAnalysis, StyleBlend } from "@/lib/motion-lab/types";

import { DemoStage } from "./DemoStage";
import { Timeline } from "./Timeline";

export interface StageHandle {
  /** A still of the current frame, for the project list. */
  thumb: () => string;
  seek: (t: number) => void;
}

interface Props {
  film: MotionFilm | null;
  analysis: MusicAnalysis | null;
  audio: AudioBuffer | null;
  accuracy: AccuracyReport | null;
  quality: "low" | "medium" | "high";
  handle?: RefObject<StageHandle | null>;
  /** Called the first time a film is on screen, with a still for the list. */
  onThumb?: (dataUrl: string) => void;
  /** The playhead, for anything outside that needs the same instant. */
  onAt?: (sec: number) => void;
  onOpenLook: () => void;
  /** A look chosen before any song: the empty screen wears it and says so. */
  picked?: StyleBlend | null;
  onOpenExport: () => void;
}

const SPEEDS = [0.25, 0.5, 1, 1.5, 2] as const;

export function Stage({ film, analysis, audio, accuracy, quality, handle, onThumb, onAt, onOpenLook, onOpenExport, picked }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const player = useRef<MotionPlayer | null>(null);

  const ctx = useRef<AudioContext | null>(null);
  const source = useRef<AudioBufferSourceNode | null>(null);
  const startedAt = useRef(0);
  const offset = useRef(0);
  const frame = useRef(0);
  const thumbed = useRef("");

  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  const [speed, setSpeed] = useState<number>(1);
  const [guides, setGuides] = useState(false);
  const [full, setFull] = useState(false);
  const [trouble, setTrouble] = useState("");

  const duration = film?.durationSec ?? analysis?.durationSec ?? 0;
  const scene = useMemo(() => (film ? sceneAt(film, at) : null), [film, at]);
  const section = useMemo(() => analysis?.sections.find((s) => at >= s.startSec && at < s.endSec) ?? null, [analysis, at]);

  // --- the renderer ---------------------------------------------------------

  useEffect(() => {
    if (!canvas.current || !film) return;
    const { width, height } = sizeFor(film, quality === "low" ? 480 : quality === "medium" ? 720 : 1080);
    // `dead` is why this is not a plain async effect: the import can land
    // after the film changed again, and a renderer built for the old one
    // would paint over the new.
    let dead = false;
    void (async () => {
      try {
        player.current?.dispose();
        const { MotionPlayer } = await import("@/lib/motion-lab/player");
        if (dead || !canvas.current) return;
        player.current = new MotionPlayer({ canvas: canvas.current, width, height, quality: quality as Quality, guides });
        player.current.setFilm(film);
        // A new film opens from black, so park the playhead where it is lit.
        const open = at > 0 ? at : posterTime(film);
        offset.current = open;
        setAt(open);
        onAt?.(open);
        player.current.render(open);
        setTrouble("");
      } catch (e) {
        if (dead) return;
        reportCaught(e, "motion-lab/stage-create");
        // Say WHAT went wrong. A dead end that will not name its cause is the
        // one thing this app is not allowed to do.
        const why = e instanceof Error ? e.message : String(e);
        setTrouble(`The preview could not start here — ${why}. Everything else still works: the analysis, the chat, the plan, and a render on your PC.`);
      }
    })();
    return () => {
      dead = true;
      player.current?.dispose();
      player.current = null;
    };
    // `at` is deliberately not a dependency: re-creating the renderer on every
    // frame would be a new WebGL context sixty times a second.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [film?.id, quality]);

  // A patched film keeps the same renderer and swaps the plan.
  useEffect(() => {
    if (!film || !player.current) return;
    player.current.setFilm(film);
    player.current.render(at);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [film]);

  useEffect(() => {
    player.current?.setQualityGuides(guides);
    if (!playing) player.current?.render(at);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [guides]);

  // --- the clock ------------------------------------------------------------

  const now = useCallback((): number => {
    if (source.current && ctx.current) {
      const played = (ctx.current.currentTime - startedAt.current) * speed;
      return Math.min(duration, offset.current + Math.max(0, played));
    }
    return offset.current;
  }, [duration, speed]);

  /**
   * A still of the film, taken from the renderer that is already on screen.
   *
   * It used to build a second MotionPlayer (encode.ts grabThumb), which meant
   * the stage imported the encoder, which imports Three.js — so the 3D engine
   * was in the page's first load even before a film existed. This draws the
   * wanted moment on the live renderer, reads the canvas, and puts the
   * playhead back.
   */
  const shot = useCallback(
    (t: number, back?: number) => {
      const p = player.current;
      if (!p) return "";
      try {
        p.render(t);
        const url = p.canvas.toDataURL("image/jpeg", 0.7);
        // Put back the frame being shown — the caller's instant when it has
        // one: right after a seek, `at` in this closure is still the old time.
        p.render(back ?? at);
        return url;
      } catch (e) {
        reportCaught(e, "motion-lab/thumb");
        return "";
      }
    },
    [at],
  );

  const draw = useCallback(
    (t: number) => {
      const p = player.current;
      if (!p) return;
      p.render(t);
      if (!thumbed.current && film && t > 0.5) {
        thumbed.current = film.id;
        const still = shot(Math.min(t, duration * 0.4), t);
        if (still) onThumb?.(still);
      }
    },
    [film, duration, onThumb, shot],
  );

  // --- playback -------------------------------------------------------------

  const stop = useCallback(() => {
    try {
      source.current?.stop();
    } catch {
      /* already stopped */
    }
    source.current?.disconnect();
    source.current = null;
    setPlaying(false);
  }, []);

  const start = useCallback(
    async (from: number) => {
      offset.current = Math.max(0, Math.min(duration, from));
      if (!audio) {
        // No song on this device: the picture still plays, on its own clock.
        startedAt.current = 0;
        setPlaying(true);
        return;
      }
      try {
        ctx.current ??= new AudioContext();
        if (ctx.current.state === "suspended") await ctx.current.resume();
        stop();
        const node = ctx.current.createBufferSource();
        node.buffer = audio;
        node.playbackRate.value = speed;
        node.connect(ctx.current.destination);
        startedAt.current = ctx.current.currentTime;
        node.start(0, offset.current);
        source.current = node;
        setPlaying(true);
      } catch (e) {
        reportCaught(e, "motion-lab/play");
        setTrouble("The song could not be played here, so the picture is playing on its own clock. Check your browser's sound permission for this tab.");
        setPlaying(true);
      }
    },
    [audio, duration, speed, stop],
  );

  // --- the frame loop -------------------------------------------------------

  useEffect(() => {
    if (!playing) return;
    let live = true;
    const tick = () => {
      if (!live) return;
      const t = now();
      setAt(t);
      onAt?.(t);
      draw(t);
      if (t >= duration - 1 / 120) {
        stop();
        offset.current = 0;
        setAt(0);
        draw(0);
        return;
      }
      frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
    return () => {
      live = false;
      cancelAnimationFrame(frame.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, duration, now, draw]);

  const toggle = useCallback(() => {
    if (playing) {
      offset.current = now();
      stop();
      draw(offset.current);
    } else {
      void start(offset.current >= duration - 0.05 ? 0 : offset.current);
    }
  }, [playing, now, stop, draw, start, duration]);

  const seek = useCallback(
    (t: number) => {
      const target = Math.max(0, Math.min(duration, t));
      offset.current = target;
      setAt(target);
      onAt?.(target);
      draw(target);
      if (playing) void start(target);
    },
    [duration, draw, playing, start, onAt],
  );

  useImperativeHandle(handle, () => ({
    thumb: () => (film ? shot(Math.min(at, duration * 0.4)) : ""),
    seek,
  }), [film, at, duration, seek, shot]);

  useEffect(() => () => {
    stop();
    void ctx.current?.close();
    ctx.current = null;
  }, [stop]);

  // Speed applies live, because the owner is usually watching one impact.
  useEffect(() => {
    if (source.current) source.current.playbackRate.value = speed;
  }, [speed]);

  // --- sizing ---------------------------------------------------------------

  useEffect(() => {
    const box = wrap.current;
    if (!box || !film) return;
    const fit = () => {
      const w = box.clientWidth;
      if (!w) return;
      const { width, height } = sizeFor(film, quality === "low" ? 480 : quality === "medium" ? 720 : 1080);
      const scale = Math.min(1, w / width);
      if (canvas.current) {
        canvas.current.style.width = `${Math.round(width * scale)}px`;
        canvas.current.style.height = `${Math.round(height * scale)}px`;
      }
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(box);
    return () => ro.disconnect();
  }, [film, quality]);

  const goFull = useCallback(async () => {
    const box = wrap.current;
    if (!box) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
        setFull(false);
      } else {
        await box.requestFullscreen();
        setFull(true);
      }
    } catch (e) {
      reportCaught(e, "motion-lab/fullscreen");
      setTrouble("This browser refused full screen. The stage is still the same size it renders at.");
    }
  }, []);

  // Keyboard: space plays, arrows step a beat, shift+arrows step a bar.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName ?? "";
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.code === "Space") {
        e.preventDefault();
        toggle();
        return;
      }
      if (!analysis) return;
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        e.preventDefault();
        const dir = e.key === "ArrowRight" ? 1 : -1;
        const step = e.shiftKey ? snapToBar(analysis, at + dir * 0.001) : snapToBeat(analysis, at + dir * 0.001);
        const grid = e.shiftKey ? analysis.bars : analysis.beats;
        const i = grid.indexOf(step);
        const next = i >= 0 ? grid[Math.max(0, Math.min(grid.length - 1, i + dir))] : step;
        seek(next ?? step);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle, analysis, at, seek]);

  // --- empty ----------------------------------------------------------------

  if (!film) {
    return (
      <div className="ml-stage ml-reveal" data-standout="motion-lab-stage">
        <span data-component="@magicui/border-beam" style={{ display: "contents" }}>
          <BorderBeam size={190} duration={9} colorFrom="#6ee7ff" colorTo="#a78bfa" />
        </span>
        <DemoStage style={picked} />
        <div className="ml-stage__empty">
          <p className="ml-stage__demotag">
            {picked
              ? `${resolveLook(picked).label} — built here, just now, from a test song`
              : "Built here, just now, from a test song — no upload yet"}
          </p>
          <h2>Drop a song in and watch it become a world.</h2>
          <p>
            Motion Lab listens to the actual music. Every kick, snare, hat and note. Then it builds a 3D film where a
            ball and everything around it land exactly on those moments. Nothing here is a visualiser reacting to
            volume.
          </p>
          <div className="ml-transport" style={{ padding: 0 }}>
            <button type="button" className="ml-btn ml-btn--primary ml-btn--big" onClick={onOpenLook}>
              {picked ? "Change the look" : "Pick a look first"}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const hit = accuracy ? Math.round(accuracy.withinFrame * 100) : 0;

  return (
    <div>
      <div className="ml-stage" ref={wrap} data-standout="motion-lab-stage">
        <span data-component="@magicui/border-beam" style={{ display: "contents" }}>
          <BorderBeam size={210} duration={11} colorFrom="#6ee7ff" colorTo="#ffcf7a" />
        </span>
        <canvas ref={canvas} className="ml-stage__canvas" aria-label="The film" />
        {!full && (
          <div className="ml-stage__hud">
            <span className="ml-chip">
              {section ? <b>{section.label}</b> : <b>{scene?.intent ?? "scene"}</b>}
              <span>{mmss(at)} / {mmss(duration)}</span>
            </span>
            <span className="ml-chip ml-chip--good" title="Share of landings inside one video frame of the note they belong to">
              <b data-component="@magicui/number-ticker">
                <NumberTicker value={hit} />%
              </b>
              <span>on the note</span>
            </span>
          </div>
        )}
      </div>

      {trouble ? (
        <div className="ml-note" role="status">
          <span>{trouble}</span>
          <button type="button" className="ml-btn ml-btn--ghost" onClick={() => setTrouble("")}>
            Hide
          </button>
        </div>
      ) : null}

      <div className="ml-transport">
        <button type="button" className="ml-btn ml-btn--primary ml-btn--big" onClick={toggle}>
          {playing ? "Pause" : "Play"}
        </button>
        <button type="button" className="ml-btn" onClick={() => seek(0)}>
          Restart
        </button>
        <label className="ml-label">
          Speed
          <select className="ml-select" value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>
            {SPEEDS.map((s) => (
              <option key={s} value={s}>
                {s}×
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="ml-btn" onClick={goFull}>
          Full screen
        </button>
        <button
          type="button"
          className="ml-btn"
          aria-pressed={guides}
          onClick={() => setGuides((g) => !g)}
          title="Shows where a phone crops a 9:16 reel"
        >
          Safe area
        </button>
        <button type="button" className="ml-btn" onClick={onOpenLook}>
          Change the look
        </button>
        <button type="button" className="ml-btn ml-btn--primary" onClick={onOpenExport}>
          Export the video
        </button>
      </div>

      <Timeline
        film={film}
        analysis={analysis}
        audio={audio}
        at={at}
        onSeek={seek}
      />
    </div>
  );
}

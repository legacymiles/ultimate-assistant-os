"use client";

// ---------------------------------------------------------------------------
// The stage (what is under the playhead) and the film panel (what every prompt
// inherits). Together they are the two things you look at that are not the
// timeline: one shot, and the whole picture.
// ---------------------------------------------------------------------------

import { useEffect, useRef, useState } from "react";
import { BRIDGE } from "@/lib/studio/render";
import { ASPECT_CSS, ASPECT_RATIOS, SINGS, blockSkin, timecode } from "@/lib/seedance/constants";
import { lookImage } from "@/lib/seedance/create/styles";
import { reelSetup, setupFor } from "@/lib/seedance/filmSetup";
import { mergedCinema, paletteOf, posterOf } from "@/lib/seedance/prompt";
import type { AspectRatio, PlacedPrompt, Reel } from "@/lib/seedance/types";
import type { CinemaSelection } from "@/lib/studio/cinema";
import { selectionCount } from "@/lib/studio/cinema";
import { Icon } from "../icons";
import { CinemaBar } from "../jarvis/CinemaDeck";

/** The still the stage wears before anything is rendered or chosen. */
const DEFAULT_PLATE = "/seedance/story/small-stage.webp";

/**
 * The owner's own clip under the playhead: the real footage at the real moment,
 * from their PC. A helper that is off (or too old to serve it) leaves the
 * clip's still showing underneath, so this never becomes a hole.
 */
function StageClip({ clipId, atSec, playing }: { clipId: string; atSec: number; playing: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    const v = ref.current;
    if (!v || !on) return;
    if (Math.abs(v.currentTime - atSec) > (playing ? 0.35 : 0.04)) v.currentTime = Math.min(atSec, Math.max(0, v.duration - 0.05));
    // Refused playback just holds the frame; the next playhead tick asks again.
    if (playing && v.paused) void v.play().catch(() => undefined);
    if (!playing && !v.paused) v.pause();
  }, [atSec, playing, on]);
  return (
    <video
      ref={ref}
      src={`${BRIDGE}/clip/${clipId}/file`}
      muted
      playsInline
      preload="auto"
      aria-label="Your clip at this moment"
      onLoadedData={() => setOn(true)}
      onError={() => setOn(false)}
      className="absolute inset-0 h-full w-full object-cover"
      style={{ opacity: on ? 1 : 0 }}
    />
  );
}

export function Stage({
  reel,
  placed,
  playing,
  playheadSec,
  totalSec,
  renderedCount,
  totalCount,
  setupLine,
  onTogglePlay,
  onRewind,
  onScrub,
  onOpen,
}: {
  reel: Reel;
  placed: PlacedPrompt | null;
  playing: boolean;
  playheadSec: number;
  totalSec: number;
  renderedCount: number;
  totalCount: number;
  /** "Cinematic realism · Larger Than Life" — the film setup, in names. */
  setupLine?: string;
  onTogglePlay: () => void;
  onRewind: () => void;
  onScrub?: (sec: number) => void;
  onOpen: () => void;
}) {
  const block = placed?.block;
  const skin = blockSkin(Boolean(placed?.lipSynced));
  const merged = placed ? mergedCinema(reel, placed.block) : {};
  const palette = paletteOf(merged);
  const poster = block ? posterOf(block, reel.clips) : null;
  // The plate behind an unrendered shot is the film's own look, so the stage
  // is never a blank rectangle. Unset, it is the house still.
  const setup = placed ? setupFor(reel, placed.block) : reelSetup(reel);
  const plate = setup.look ? lookImage(setup.look) : DEFAULT_PLATE;
  // The scan line and the transport read the same number the beam downstairs
  // does, which is the whole design: one playhead, shown in three places.
  const pct = totalSec > 0 ? Math.min(100, (playheadSec / totalSec) * 100) : 0;

  const caption = !block?.videoUrl && !block?.clip && (
    <span className="mvd-captwrap pointer-events-none absolute inset-x-[8%] top-[44%] z-[5] text-center">
      <span className="mvd-capt line-clamp-3 text-[13.5px] leading-snug text-ink">
        {block?.prompt?.trim() ||
          (placed
            ? "No prompt on this shot yet. Open it and say what happens."
            : "The cut ends before this point.")}
      </span>
    </span>
  );

  return (
    <section className="mvd-screen" style={{ aspectRatio: ASPECT_CSS[reel.aspectRatio] }}>
      <span className="mvd-marks" aria-hidden>
        <i />
        <i />
        <i />
        <i />
      </span>
      <span className="mvd-scan" style={{ left: `${pct}%` }} aria-hidden />

      <div className="absolute inset-0">
          {block?.videoUrl ? (
            <video
              key={block.id}
              src={block.videoUrl}
              className="h-full w-full object-cover"
              autoPlay={playing}
              loop
              muted
              playsInline
            />
          ) : poster ? (
            <>
              {/* Until a clip exists, the block's own image stands in for it. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={poster} alt="" className="absolute inset-0 h-full w-full object-cover" />
              {block?.clip && placed && (
                <StageClip key={block.clip.clipId} clipId={block.clip.clipId} atSec={Math.max(0, block.clip.fromSec + playheadSec - placed.startSec)} playing={playing} />
              )}
              <span aria-hidden className={`absolute inset-0 bg-gradient-to-t ${block?.clip ? "from-black/60 via-transparent to-transparent" : "from-black/85 to-black/10"}`} />
            </>
          ) : (
            <>
              {/* No clip and no image: a plate in the film's own look, graded
                  to this shot. An unrendered reel previews as the film it is
                  going to be instead of reading as a hole in the page. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={plate}
                alt=""
                width={1280}
                height={720}
                className="mvd-plate absolute inset-0 h-full w-full object-cover"
              />
              <span
                aria-hidden
                className="absolute inset-0"
                style={{
                  background: palette
                    ? `linear-gradient(153deg, ${palette.slice(0, 6).join(", ")})`
                    : `radial-gradient(118% 112% at 72% 16%, hsl(${skin.hue} 72% 46% / 0.22), rgba(7, 5, 14, 0.3) 78%)`,
                  opacity: palette ? 0.72 : 1,
                }}
              />
              <span
                aria-hidden
                className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-black/20"
              />
            </>
          )}

      </div>

      {/* The corner chip says what this moment IS before you read a word of it. */}
      <span
        className="absolute left-[46px] top-4 z-[5] rounded-lg border bg-black/55 px-2.5 py-1 text-[9.5px] font-bold uppercase tracking-[0.1em] tabular-nums backdrop-blur-sm"
        style={{ color: skin.text, borderColor: skin.edge }}
      >
        {placed
          ? `${timecode(placed.startSec)} · ${placed.lipSynced ? "Lip sync" : "Under music"}`
          : "Nothing here yet"}
      </span>

      {/* The caption is part of the button: what it says is what a press does. */}
      {!placed && caption}
      {placed && (
        <button
          onClick={onOpen}
          className="absolute inset-0 z-[5] focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-accent"
        >
          {caption}
          <span
            className={
              "absolute right-4 rounded-lg border border-line bg-black/70 px-2.5 py-1 text-[15px] text-ink sm:bottom-[78px] " +
              (caption ? "top-3" : "bottom-[78px]") + " sm:top-auto"
            }
          >
            Open this shot
          </span>
        </button>
      )}

      {/* ----- the transport, floating on the glass ----- */}
      <div className="mvd-glass absolute inset-x-3 bottom-3 z-[6] flex items-center gap-2 rounded-2xl px-3 py-2.5 sm:gap-3">
        <button
          onClick={onRewind}
          disabled={playheadSec < 0.05}
          aria-label="Back to the top"
          className="disabled:opacity-45 flex shrink-0 items-center gap-1 rounded-md p-1.5 text-[15px] text-ink-muted transition hover:bg-white/10 hover:text-ink"
        >
          <Icon.Rewind width={14} height={14} />
          Top
        </button>
        <button
          onClick={onTogglePlay}
          aria-label={playing ? "Pause" : "Play the reel"}
          className="mvd-play flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-full px-3.5 text-[15px] font-semibold"
        >
          {playing ? <Icon.Pause width={14} height={14} /> : <Icon.Play width={14} height={14} />}
          {playing ? "Pause" : "Play"}
        </button>
        <span className="shrink-0 text-[11.5px] font-medium tabular-nums text-ink">
          {timecode(playheadSec, true)}
        </span>

        <input
          type="range"
          min={0}
          max={Math.max(1, Math.round(totalSec * 10))}
          value={Math.round(playheadSec * 10)}
          onChange={(e) => onScrub?.(Number(e.target.value) / 10)}
          disabled={!onScrub}
          aria-label="Playhead"
          className="mvd-seekin h-1.5 min-w-0 flex-1 cursor-pointer appearance-none rounded-full bg-white/20 accent-[var(--mvd-cyan)]"
          style={{
            background: `linear-gradient(90deg, var(--mvd-magenta) 0%, var(--mvd-cyan) ${pct}%, rgba(255,255,255,.2) ${pct}%)`,
          }}
        />

        <span className="shrink-0 text-[11.5px] tabular-nums text-ink-muted">
          {timecode(totalSec)}
        </span>
        <span className="hidden shrink-0 text-[10.5px] tabular-nums text-ink-faint sm:inline">
          {renderedCount}/{totalCount} rendered
        </span>
      </div>

      {setupLine && (
        <span className="absolute right-4 top-4 z-[5] hidden max-w-[45%] truncate rounded-lg border border-line bg-black/45 px-2.5 py-1 text-[10.5px] text-ink-muted backdrop-blur-sm sm:inline">
          {setupLine}
        </span>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------

export function FilmPanel({
  reel,
  onDirection,
  onCinema,
  onAspect,
}: {
  reel: Reel;
  onDirection: (v: string) => void;
  onCinema: (s: CinemaSelection) => void;
  onAspect: (a: AspectRatio) => void;
}) {
  const set = selectionCount(reel.cinema);
  return (
    <section className="flex min-h-0 flex-col gap-2.5 overflow-hidden rounded-xl border border-line bg-panel p-3">
      <div className="flex items-center gap-2">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.1em] text-ink">The film</h2>
        <span className="text-[10px] text-ink-faint">
          {set
            ? `${set} rail${set === 1 ? "" : "s"} set, and every prompt inherits them`
            : "Every prompt inherits this"}
        </span>
        <div className="ml-auto flex overflow-hidden rounded-md border border-line">
          {ASPECT_RATIOS.map((a) => (
            <button
              key={a.value}
              onClick={() => onAspect(a.value)}
              aria-pressed={reel.aspectRatio === a.value}
              title={a.note}
              className={
                "px-2 py-1 text-[10px] font-medium tabular-nums transition " +
                (reel.aspectRatio === a.value
                  ? "bg-accent/15 text-accent"
                  : "text-ink-muted hover:bg-panel-2 hover:text-ink")
              }
            >
              {a.label}
            </button>
          ))}
        </div>
      </div>

      <textarea
        value={reel.direction}
        onChange={(e) => onDirection(e.target.value)}
        rows={3}
        placeholder="The whole video in a sentence: who it is about, where it lives, what it is doing to the viewer…"
        className="w-full resize-none rounded-lg border border-line bg-canvas px-2.5 py-2 text-[13px] leading-relaxed text-ink outline-none transition placeholder:text-ink-faint focus:border-accent focus:ring-2 focus:ring-accent/25"
      />

      <CinemaBar
        selection={reel.cinema}
        onSelection={onCinema}
        text={reel.direction}
        onText={onDirection}
      />
    </section>
  );
}

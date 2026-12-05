"use client";

// ---------------------------------------------------------------------------
// The stage (what is under the playhead) and the film panel (what every prompt
// inherits). Together they are the two things you look at that are not the
// timeline: one shot, and the whole picture.
// ---------------------------------------------------------------------------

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
const DEFAULT_PLATE = "/seedance/looks/cinematic-realism.webp";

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
  const poster = block ? posterOf(block) : null;
  // The plate behind an unrendered shot is the film's own look, so the stage
  // is never a blank rectangle. Unset, it is the house still.
  const setup = placed ? setupFor(reel, placed.block) : reelSetup(reel);
  const plate = setup.look ? lookImage(setup.look) : DEFAULT_PLATE;
  // The scan line and the transport read the same number the beam downstairs
  // does, which is the whole design: one playhead, shown in three places.
  const pct = totalSec > 0 ? Math.min(100, (playheadSec / totalSec) * 100) : 0;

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
              <span aria-hidden className="absolute inset-0 bg-gradient-to-t from-black/85 to-black/10" />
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
                className="mvd-plate absolute inset-0 h-full w-full object-cover"
              />
              <span
                aria-hidden
                className="absolute inset-0"
                style={{
                  background: palette
                    ? `linear-gradient(153deg, ${palette.slice(0, 6).join(", ")})`
                    : `radial-gradient(118% 112% at 72% 16%, hsl(${skin.hue} 72% 46% / 0.42), rgba(7, 5, 14, 0.9) 68%)`,
                  opacity: palette ? 0.72 : 1,
                }}
              />
              <span
                aria-hidden
                className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-black/45"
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

      {!block?.videoUrl && (
        <div className="mvd-captwrap pointer-events-none absolute inset-x-[8%] top-[44%] z-[5] text-center">
          <p className="mvd-capt line-clamp-3 text-[13.5px] leading-snug text-ink">
            {block?.prompt?.trim() ||
              (placed
                ? "No prompt on this shot yet — open it and say what happens."
                : "The cut ends before this point.")}
          </p>
        </div>
      )}

      {placed && (
        <button
          onClick={onOpen}
          className="absolute inset-0 z-[5] focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-accent"
          aria-label="Open this shot's prompt"
        />
      )}

      {/* ----- the transport, floating on the glass ----- */}
      <div className="mvd-glass absolute inset-x-3 bottom-3 z-[6] flex items-center gap-3 rounded-2xl px-3 py-2.5">
        <button
          onClick={onRewind}
          aria-label="Back to the top"
          className="shrink-0 rounded-md p-1.5 text-ink-muted transition hover:bg-white/10 hover:text-ink"
        >
          <Icon.Rewind width={14} height={14} />
        </button>
        <button
          onClick={onTogglePlay}
          aria-label={playing ? "Pause" : "Play the reel"}
          className="mvd-play flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
        >
          {playing ? <Icon.Pause width={14} height={14} /> : <Icon.Play width={14} height={14} />}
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
            ? `${set} rail${set === 1 ? "" : "s"} set — every prompt inherits them`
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
        placeholder="The whole video in a sentence — who it is about, where it lives, what it is doing to the viewer…"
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

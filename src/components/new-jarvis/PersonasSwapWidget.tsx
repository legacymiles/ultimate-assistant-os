"use client";

// ---------------------------------------------------------------------------
// Personas Swap — paste a video link on the dashboard, get a clip you can use.
//
// The owner's ask, 2026-12-23: "i can add links and i click it it shows all the
// links ive saved and i can delete them here. it will show video in a
// placeholder. this will be a widget for creating videos with personas, we can
// add and implement more later ... make it so users can add videos quickly on
// the dashboard of jarvis."
//
// So: the paste box is the first thing and the biggest thing, the card shows
// the newest clips, and the whole shelf opens on a tap. The swap step is not
// built yet and the card says so in one line rather than implying a button that
// is not there — but each clip already carries the persona it is FOR, because
// that is the fact that is painful to add later.
//
// A pasted link is parked in the download queue, so the placeholder fills with
// the real video once the PC has it, even if the laptop was shut at the time.
// ---------------------------------------------------------------------------

import { useCallback, useRef, useState } from "react";

import { Icon } from "../icons";
import { NumberTicker } from "../ui/number-ticker";
import { clipStatus, type SwapClip } from "@/lib/personas-swap/clips";
import { useSwapClips, type UseSwapClips } from "@/lib/personas-swap/useSwapClips";
import { PLATFORM_LABEL, type Platform } from "@/lib/social-import/platform";

import { Widget, WidgetSheet, stop } from "./Widgets";

/** The paste box: one field, one big button, nothing else to learn. */
function Paste({ swap, autoFocus = false }: { swap: UseSwapClips; autoFocus?: boolean }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLInputElement>(null);

  const send = useCallback(async () => {
    const value = text.trim();
    if (!value || busy) return;
    setBusy(true);
    const out = await swap.add(value);
    setBusy(false);
    // Only clear when something was taken, so a mistyped link is still there to
    // fix rather than silently swallowed.
    if (out.added.length) setText("");
    box.current?.focus();
  }, [busy, swap, text]);

  return (
    <div className="flex items-center gap-1.5" onClick={stop} onKeyDown={stop}>
      <input
        ref={box}
        value={text}
        autoFocus={autoFocus}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") void send();
        }}
        inputMode="url"
        enterKeyHint="go"
        aria-label="Paste a video link"
        placeholder="Paste a video link…"
        className="min-h-[40px] w-full rounded-lg border border-line bg-elevated px-2.5 text-[13px] text-ink placeholder:text-ink-faint focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--hud)]"
      />
      <button
        type="button"
        onClick={() => void send()}
        disabled={busy || !text.trim()}
        className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-lg border border-[var(--hud)] px-3 text-[12.5px] font-semibold text-ink transition hover:bg-[color-mix(in_oklab,var(--hud)_18%,transparent)] disabled:opacity-40"
      >
        <Icon.Plus width={13} height={13} aria-hidden />
        {busy ? "Saving…" : "Add"}
      </button>
    </div>
  );
}

/** One clip: the video when there is one, an honest placeholder when not. */
function ClipTile({ clip, swap, big = false }: { clip: SwapClip; swap: UseSwapClips; big?: boolean }) {
  const [playing, setPlaying] = useState(false);
  const site = PLATFORM_LABEL[clip.platform as Platform] ?? "Web";

  return (
    <li className="flex items-start gap-2.5" onClick={stop} onKeyDown={stop}>
      <div
        className={`relative shrink-0 overflow-hidden rounded-lg border border-line bg-elevated ${big ? "h-[84px] w-[132px]" : "h-[46px] w-[74px]"}`}
      >
        {clip.state === "ready" && clip.videoUrl ? (
          playing ? (
            <video src={clip.videoUrl} controls autoPlay playsInline className="h-full w-full object-cover" />
          ) : (
            <button
              type="button"
              onClick={() => setPlaying(true)}
              aria-label={`Play ${clip.title || site} clip`}
              className="group/play flex h-full w-full items-center justify-center bg-[color-mix(in_oklab,var(--hud)_10%,transparent)] transition hover:bg-[color-mix(in_oklab,var(--hud)_22%,transparent)]"
            >
              <Icon.Play width={big ? 22 : 16} height={big ? 22 : 16} className="text-[var(--hud)]" aria-hidden />
            </button>
          )
        ) : (
          // The placeholder the owner asked for: never blank, never a bare
          // spinner — it says which state this clip is in.
          <div className="flex h-full w-full items-center justify-center">
            <Icon.Film
              width={big ? 20 : 15}
              height={big ? 20 : 15}
              className={clip.state === "failed" ? "text-ink-faint" : "animate-pulse text-ink-muted"}
              aria-hidden
            />
          </div>
        )}
      </div>

      <div className="min-w-0 flex-1">
        <p className="truncate text-[12.5px] text-ink">{clip.title || clip.url.replace(/^https?:\/\/(www\.)?/, "")}</p>
        <p className="truncate text-[11px] text-ink-muted">
          <span className="text-ink-faint">{site}</span>
          {clip.personaName ? <span className="text-[var(--hud)]"> · {clip.personaName}</span> : null}
          {" · "}
          {clipStatus(clip, swap.pcOnline)}
        </p>
      </div>

      <button
        type="button"
        onClick={() => swap.drop(clip.id)}
        aria-label={`Delete ${clip.title || clip.url}`}
        // 40px square: measured at 24 on a phone first time round, which is
        // under a thumb and against the owner's own "nothing small" rule.
        className="inline-flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded text-ink-muted transition hover:bg-elevated hover:text-ink"
      >
        <Icon.Trash width={14} height={14} aria-hidden />
      </button>
    </li>
  );
}

/** The line under the paste box: what just happened, and how to take it back. */
function Note({ swap }: { swap: UseSwapClips }) {
  if (!swap.note) return null;
  return (
    <p className="flex items-center gap-2 text-[11px] text-ink-muted" onClick={stop} onKeyDown={stop}>
      <span className="truncate">{swap.note}</span>
      {swap.canUndo ? (
        <button
          type="button"
          onClick={swap.undoDrop}
          className="shrink-0 rounded border border-line px-1.5 py-0.5 text-[10.5px] font-semibold text-ink transition hover:bg-elevated"
        >
          Undo
        </button>
      ) : null}
    </p>
  );
}

export function PersonasSwapWidget({ onExpand }: { onExpand: () => void }) {
  const swap = useSwapClips();

  return (
    <Widget
      title="Personas Swap"
      icon="Users"
      count={swap.counts.total}
      live={swap.counts.failed > 0}
      onExpand={onExpand}
      status={swap.counts.total > 3 ? `+${swap.counts.total - 3} more — tap to see them all` : undefined}
    >
      <div className="flex min-h-0 flex-1 flex-col gap-2">
        <Paste swap={swap} />
        <Note swap={swap} />

        {swap.counts.total === 0 ? (
          <div
            data-standout="the empty state that tells you exactly what this widget takes"
            className="flex flex-1 flex-col items-center justify-center gap-1 text-center"
          >
            <Icon.Film width={20} height={20} className="text-ink-faint" aria-hidden />
            <p className="text-[12px] text-ink-muted">Paste a reel, TikTok or short.</p>
            <p className="text-[10.5px] text-ink-faint">Your PC fetches the video — videos to swap onto a persona.</p>
          </div>
        ) : (
          <ul className="space-y-1.5">
            {swap.clips.slice(0, 3).map((clip) => (
              <ClipTile key={clip.id} clip={clip} swap={swap} />
            ))}
          </ul>
        )}
      </div>
    </Widget>
  );
}

export function PersonasSwapExpanded({ onClose }: { onClose: () => void }) {
  const swap = useSwapClips();

  return (
    <WidgetSheet title="Personas Swap" kicker="Clips to make persona videos from" onClose={onClose}>
      <div className="flex flex-col gap-3 p-3">
        {/* The one thing worth seeing at a glance: how much is ready to use. */}
        <div
          data-standout="how many clips are ready to use, against how many are still coming"
          className="flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded-lg border border-line bg-panel px-3 py-3"
        >
          <span className="font-mono text-[30px] font-semibold leading-none text-ink" data-num>
            <NumberTicker value={swap.counts.ready} data-component="magicui/number-ticker" className="tabular-nums text-inherit" />
          </span>
          <span className="text-[12px] text-ink-muted">ready to use</span>
          {swap.counts.waiting > 0 ? (
            <span className="text-[11px] text-ink-faint">· {swap.counts.waiting} still coming</span>
          ) : null}
          {swap.counts.failed > 0 ? (
            <span className="text-[11px] text-ink-faint">· {swap.counts.failed} couldn&rsquo;t be fetched</span>
          ) : null}
          <span className="ml-auto inline-flex items-center gap-1.5 self-center text-[10.5px]">
            <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${swap.pcOnline ? "animate-pulse bg-[var(--hud)]" : "bg-ink-faint"}`} />
            <span className={swap.pcOnline ? "text-ink" : "text-ink-muted"}>
              {swap.pcOnline ? "Your PC is fetching" : "Waiting for your PC"}
            </span>
          </span>
        </div>

        <Paste swap={swap} autoFocus />
        <Note swap={swap} />

        {swap.clips.length === 0 ? (
          <p className="px-1 py-8 text-center text-[12.5px] text-ink-muted">
            Nothing saved yet. Paste a link above — it stays here until you delete it.
          </p>
        ) : (
          <ul className="space-y-2.5">
            {swap.clips.map((clip) => (
              <ClipTile key={clip.id} clip={clip} swap={swap} big />
            ))}
          </ul>
        )}

        {/* Said plainly rather than shown as a button that does nothing. */}
        <p className="border-t border-line pt-2 text-[11px] text-ink-faint">
          Swapping a persona onto these clips comes next. For now this is the shelf you collect them on — every clip
          keeps the persona it is for.
        </p>
      </div>
    </WidgetSheet>
  );
}

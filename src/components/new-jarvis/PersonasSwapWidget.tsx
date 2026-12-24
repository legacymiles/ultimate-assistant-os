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

import { useCallback, useEffect, useRef, useState } from "react";

import { Icon } from "../icons";
import { BlurFade } from "../magicui/blur-fade";
import { Lens } from "../magicui/lens";
import { NumberTicker } from "../ui/number-ticker";
import { clipStatus, type SwapClip } from "@/lib/personas-swap/clips";
import { clipLength, framePolicy, stillSource } from "@/lib/personas-swap/frame";
import { personaLabel, studioLink, type PersonaChoice } from "@/lib/personas-swap/personas";
import { usePersonaChoices, useSwapClips, type UseSwapClips } from "@/lib/personas-swap/useSwapClips";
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

/**
 * Who this clip is for, and the way through to them.
 *
 * A plain <select>: the phone draws its own full-height picker, which beats
 * any list we could build in a 46px row, and it is one tap either way.
 */
function WhoseClip({ clip, swap, choices }: { clip: SwapClip; swap: UseSwapClips; choices: PersonaChoice[] }) {
  const named = personaLabel(choices, clip);
  const known = choices.some((c) => c.id === clip.personaId);

  // No personas yet: say what to do instead of showing an empty menu.
  if (!choices.length) {
    return (
      <a
        href="/apps/personas-studio"
        target="_blank"
        rel="noopener"
        onClick={stop}
        className="inline-flex min-h-[40px] items-center gap-1 rounded border border-line px-2 text-[11px] text-ink-muted transition hover:bg-elevated hover:text-ink"
      >
        <Icon.Users width={11} height={11} aria-hidden />
        Make a persona first
      </a>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <label className="sr-only" htmlFor={`whose-${clip.id}`}>
        Whose video is this
      </label>
      <select
        id={`whose-${clip.id}`}
        // A persona deleted in the studio is still the one this clip is filed
        // under, and the row says so — the picker must not disagree with it.
        value={clip.personaId && (known || named) ? clip.personaId : ""}
        onChange={(e) => {
          const pick = choices.find((c) => c.id === e.target.value);
          swap.setPersona(clip.id, pick ? { id: pick.id, name: pick.name } : null);
        }}
        className="min-h-[40px] max-w-[11rem] rounded border border-line bg-elevated px-1.5 text-[11.5px] text-ink focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--hud)]"
      >
        <option value="">Whose video? —</option>
        {choices.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
            {c.group ? ` · ${c.group}` : ""}
          </option>
        ))}
        {/* A persona deleted in the studio still reads as a name here. */}
        {named && !known ? (
          <option value={clip.personaId ?? ""}>{named} (gone)</option>
        ) : null}
      </select>

      <a
        href={studioLink(clip.personaId)}
        target="_blank"
        rel="noopener"
        onClick={stop}
        title="Open in Personas Studio"
        className="inline-flex min-h-[40px] items-center gap-1 rounded border border-line px-2 text-[11px] text-ink-muted transition hover:bg-elevated hover:text-ink"
      >
        <Icon.Users width={11} height={11} aria-hidden />
        Studio
      </a>
    </div>
  );
}

/** One clip: the video when there is one, an honest placeholder when not. */
/**
 * True once this tile has come within a screen of the viewport, and true for
 * good after that.
 *
 * The shelf holds up to 60 clips and every still is a range request over the
 * owner's phone data, so a tile far down the list stays a glyph until it is
 * worth paying for. No observer (jsdom, an old browser) means load it.
 */
function useNearScreen(ref: React.RefObject<HTMLElement | null>) {
  const [near, setNear] = useState(false);
  useEffect(() => {
    if (near) return;
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") {
      setNear(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setNear(true);
      },
      { rootMargin: "300px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [near, ref]);
  return near;
}

function ClipTile({
  clip,
  swap,
  choices,
  index = 0,
  big = false,
}: {
  clip: SwapClip;
  swap: UseSwapClips;
  choices: PersonaChoice[];
  index?: number;
  big?: boolean;
}) {
  const [playing, setPlaying] = useState(false);
  const [length, setLength] = useState<string | null>(null);
  const [painted, setPainted] = useState(false);
  const tileRef = useRef<HTMLDivElement>(null);
  const near = useNearScreen(tileRef);
  const site = PLATFORM_LABEL[clip.platform as Platform] ?? "Web";
  const shows = framePolicy(clip, near);

  // The still itself. It reports how long the clip runs the moment its
  // metadata lands, and sharpens out of a blur once a frame is really there —
  // the tile is never a thing that pops into place.
  const still = clip.videoUrl ? (
    <video
      src={stillSource(clip.videoUrl)}
      muted
      playsInline
      preload="metadata"
      tabIndex={-1}
      aria-hidden
      onLoadedMetadata={(e) => setLength(clipLength(e.currentTarget.duration))}
      onLoadedData={() => setPainted(true)}
      className={`h-full w-full object-cover transition duration-500 ${painted ? "scale-100 blur-0" : "scale-105 blur-[6px]"}`}
    />
  ) : null;

  return (
    <li onClick={stop} onKeyDown={stop}>
      <BlurFade
        inView
        delay={Math.min(index, 8) * 0.03}
        className="flex items-start gap-2.5"
        data-component="@magicui/blur-fade"
      >
      <div
        ref={tileRef}
        className={`relative shrink-0 overflow-hidden rounded-lg border border-line bg-elevated ${big ? "h-[84px] w-[132px]" : "h-[46px] w-[74px]"}`}
      >
        {playing && clip.videoUrl ? (
          <video src={clip.videoUrl} controls autoPlay playsInline className="h-full w-full object-cover" />
        ) : shows === "frame" ? (
          big ? (
            // On the shelf the thumbnail is a zoom area: two clips of the same
            // scene look identical at 132px, and this is where you tell them
            // apart. Its zoomed copy only exists while the pointer is over it,
            // so a phone — which never hovers — pays nothing for it.
            <>
              <div className="absolute inset-0 [&>div]:h-full [&>div]:rounded-none" data-component="@magicui/lens">
                <Lens zoomFactor={2} lensSize={88} ariaLabel={`Zoom into ${clip.title || site}`}>
                  {still}
                </Lens>
              </div>
              <span className="pointer-events-none absolute inset-0 bg-black/20" aria-hidden />
              {/*
                On a pointer device the button is a 40px pill and the rest of
                the thumbnail belongs to the zoom. A touch screen can never
                hover, so there the button IS the whole thumbnail again — the
                owner taps clips on a phone, and shrinking that target to 40px
                to make room for an effect they cannot trigger is a bad trade.
              */}
              <button
                type="button"
                onClick={() => setPlaying(true)}
                aria-label={`Play ${clip.title || site} clip`}
                className="absolute left-1/2 top-1/2 z-30 inline-flex h-10 w-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-sm transition hover:bg-black/65 [@media(hover:none)]:inset-0 [@media(hover:none)]:h-full [@media(hover:none)]:w-full [@media(hover:none)]:translate-x-0 [@media(hover:none)]:translate-y-0 [@media(hover:none)]:rounded-none [@media(hover:none)]:bg-transparent [@media(hover:none)]:backdrop-blur-none"
              >
                <Icon.Play
                  width={18}
                  height={18}
                  className="drop-shadow-[0_1px_3px_rgba(0,0,0,0.75)]"
                  aria-hidden
                />
              </button>
              {length ? (
                <span className="pointer-events-none absolute bottom-1 right-1 z-30 rounded bg-black/65 px-1 py-px text-[10px] font-medium tabular-nums text-white backdrop-blur-sm">
                  {length}
                </span>
              ) : null}
            </>
          ) : (
            <button
              type="button"
              onClick={() => setPlaying(true)}
              aria-label={`Play ${clip.title || site} clip`}
              className="group/play relative flex h-full w-full items-center justify-center transition"
            >
              <span className="absolute inset-0">{still}</span>
              <span className="absolute inset-0 bg-black/25 transition group-hover/play:bg-black/10" aria-hidden />
              <Icon.Play
                width={16}
                height={16}
                className="relative text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.75)]"
                aria-hidden
              />
            </button>
          )
        ) : (
          // The placeholder the owner asked for: never blank, never a bare
          // spinner — it says which state this clip is in. There is nothing to
          // blur yet here: until the PC finishes, no frame of this clip exists
          // on this device to show.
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
          {personaLabel(choices, clip) ? (
            <span className="text-[var(--hud)]"> · {personaLabel(choices, clip)}</span>
          ) : null}
          {" · "}
          {clipStatus(clip, swap.pcOnline)}
        </p>
        {/* The picker only on the big rows: the card stays a paste box with a
            list under it, and setting a persona is one tap away in the sheet. */}
        {big ? (
          <div className="mt-1.5">
            <WhoseClip clip={clip} swap={swap} choices={choices} />
          </div>
        ) : null}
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
      </BlurFade>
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
  const choices = usePersonaChoices();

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
            {swap.clips.slice(0, 3).map((clip, i) => (
              <ClipTile key={clip.id} clip={clip} swap={swap} choices={choices} index={i} />
            ))}
          </ul>
        )}
      </div>
    </Widget>
  );
}

export function PersonasSwapExpanded({ onClose }: { onClose: () => void }) {
  const swap = useSwapClips();
  const choices = usePersonaChoices();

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
            {swap.clips.map((clip, i) => (
              <ClipTile key={clip.id} clip={clip} swap={swap} choices={choices} index={i} big />
            ))}
          </ul>
        )}

        {/* Honest about the one half that is not built, with the half that
            is — filing a clip under a persona — sitting on every row above. */}
        <p className="border-t border-line pt-2 text-[11px] text-ink-faint">
          File each clip under the persona it is for, and open that persona in Personas Studio. Doing the swap itself
          — their face on this video — comes next.
        </p>
      </div>
    </WidgetSheet>
  );
}

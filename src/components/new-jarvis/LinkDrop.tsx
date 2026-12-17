"use client";

// ---------------------------------------------------------------------------
// The paste box that sits on a homepage widget, and the popup that opens when
// something lands in it.
//
// The YouTube videos widget had the box first, and the owner asked for it on
// every app that takes links (2026-12-16) — with the part that was missing
// there: a link must not save silently. So the flow is always the same three
// beats, whichever app the box belongs to:
//
//   paste   → the link is pulled out of whatever was pasted (share sheets
//             paste a sentence around it), and nothing has been saved yet
//   read    → the DESTINATION APP'S OWN reader is called. Cook Connect's
//             import route reads the recipe, Viral Studio's add route resolves
//             the clip. Jarvis never writes a second reader, so what the popup
//             shows is genuinely what that app made of the link.
//   confirm → the popup shows what came back and where it is going, with the
//             one choice that matters for that app (which category, which
//             cookbook). Keep it saves. Skip throws it away. "Open <app>"
//             leaves with the link in hand.
//
// Two of the three save in the popup, because their store is a synced blob
// this page can write through the app's own functions (addClip/saveBoard,
// useLibrary().save). Cook Connect's save needs its cookbook, its Supabase
// session and its "Recipes found" tray — so its Keep it opens Add a recipe
// with the link already in it rather than growing a second way to write a
// recipe here. Which one a destination does is `saves` in the registry, and
// the popup says so in words rather than leaving it to be discovered.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useRef, useState } from "react";

import { Icon } from "../icons";
import { MiniBtn, SheetPortal, Widget, stop, useTopEscape } from "./Widgets";
import "./linkdrop.css";

import {
  describeLink,
  dropById,
  guessCategory,
  readDrop,
  type DropId,
} from "@/lib/new-jarvis/linkdrop/destinations";
import { PLATFORM_LABEL, instantThumb, type ParsedLink } from "@/lib/youtube-videos/links";
import { TABS, type TabId } from "@/lib/viral-studio/types";
import { addClip, findDuplicate, guessVertical, offlinePlayback } from "@/lib/viral-studio/board";
import { loadBoard, saveBoard } from "@/lib/viral-studio/store";
import { parseLink as socialLink } from "@/lib/social-import/platform";
import { useLibrary } from "@/lib/youtube-videos/useLibrary";

/** What the destination's reader made of the link, in the shape the popup draws. */
interface Found {
  url: string;
  parsed: ParsedLink | null;
  title: string;
  /** The second line: author, time, servings — whatever that app knows. */
  meta: string;
  /** Up to six lines of detail: ingredients, or what the clip is. */
  lines: string[];
  /** How many more lines there were than we show. */
  more: number;
  thumb?: string;
  /** Viral Studio only: the resolved clip, ready to put on the board. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  clip?: any;
}

/**
 * Where this box is standing. The reading and the saving are identical in all
 * three — only the size changes, because the same box is now shown at three
 * scales: in a widget, across a billboard, and on a spine.
 */
export type DropSize = "widget" | "board" | "spine";

export function LinkDrop({
  dest,
  onSaved,
  size = "widget",
}: {
  dest: DropId;
  onSaved?: () => void;
  size?: DropSize;
}) {
  const d = dropById(dest);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [found, setFound] = useState<Found | null>(null);
  /** Kept so a read that is still running when the box is emptied is ignored. */
  const run = useRef(0);

  const say = useCallback((m: string | null) => {
    setNote(m);
    if (m) window.setTimeout(() => setNote((cur) => (cur === m ? null : cur)), 4000);
  }, []);

  const send = useCallback(
    async (text: string) => {
      const r = readDrop(text);
      if (!r.ok) {
        say("That doesn't look like a link.");
        return;
      }
      setDraft("");
      setBusy(true);
      const mine = ++run.current;
      try {
        const f = await readFor(dest, r.url, r.parsed);
        if (run.current !== mine) return;
        setFound(f);
        if (r.extra > 0) say(`Reading the first of ${r.extra + 1} links — paste the rest after.`);
      } catch (err) {
        if (run.current !== mine) return;
        // A reader that is down must not swallow the link: the popup still
        // opens, with what the address itself says, so it can still be kept
        // or opened in the app.
        setFound(fallbackFound(r.url, r.parsed));
        // An abort is the timeout above, and "The operation was aborted" tells
        // the owner nothing they can act on.
        const aborted = err instanceof DOMException && err.name === "AbortError";
        say(
          aborted
            ? "That took too long to read — the link is still here to keep or open."
            : err instanceof Error && err.message
              ? err.message
              : "Couldn't read that link — you can still open it.",
        );
      } finally {
        if (run.current === mine) setBusy(false);
      }
    },
    [dest, say],
  );

  return (
    <div className={`ld ld--${size}`}>
      <form
        className="ld-box"
        onClick={stop}
        onKeyDown={stop}
        onSubmit={(e) => {
          e.preventDefault();
          void send(draft);
        }}
      >
        <label htmlFor={`ld-${dest}`} className="sr-only">
          {d.placeholder}
        </label>
        <input
          id={`ld-${dest}`}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onPaste={(e) => {
            const t = e.clipboardData.getData("text");
            if (!t) return;
            // Pasting IS the action — nobody wants to paste and then aim for a
            // button. It still only reads; the saving is the popup's.
            e.preventDefault();
            void send(t);
          }}
          placeholder={d.placeholder}
          inputMode="url"
          autoComplete="off"
          disabled={busy}
        />
        <button type="submit" disabled={busy || !draft.trim()}>
          {busy ? "Reading…" : "Save"}
        </button>
      </form>
      {/* A spine hides this line to stay compact, but never hides a note:
          an error swallowed is a link the owner thinks they saved. */}
      <p className="ld-goes" data-note={note ? "1" : undefined}>
        {note ?? d.goes}
      </p>

      {found && (
        <LinkConfirm
          dest={dest}
          found={found}
          onClose={() => setFound(null)}
          onSaved={(m) => {
            setFound(null);
            say(m);
            onSaved?.();
          }}
        />
      )}
    </div>
  );
}

// ----- reading ---------------------------------------------------------------

function fallbackFound(url: string, parsed: ParsedLink | null): Found {
  return {
    url,
    parsed,
    title: parsed && parsed.platform !== "web" ? `${PLATFORM_LABEL[parsed.platform]} link` : "Link",
    meta: describeLink(parsed, url),
    lines: [],
    more: 0,
    thumb: parsed ? instantThumb(parsed) : undefined,
  };
}

/**
 * A reader has a ceiling, always.
 *
 * Without one the box sits on "Reading…" for ever when a route hangs — which
 * is exactly what a link reader does when the network it has to ask is slow,
 * rate-limiting or unreachable. A timeout is not an error here: the popup
 * still opens, with what the address itself says, so the link can be kept or
 * opened in the app. Losing the title is a shame; losing the link is not
 * allowed.
 */
async function askJson(url: string, init: RequestInit, ms: number): Promise<Response> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(t);
  }
}

/**
 * How long each reader gets.
 *
 * The recipe and clip readers really do take their time — the recipe route
 * watches a video, and the clip route may fetch yt-dlp before it can answer —
 * so they are given most of a minute. A video's title is an oEmbed lookup and
 * nothing more, so it gets seconds: the popup is more useful open with a
 * plain title than waiting for a prettier one.
 */
const READ_MS: Record<DropId, number> = {
  "cook-connect": 55_000,
  "viral-studio": 45_000,
  "youtube-videos": 8_000,
};

async function readFor(dest: DropId, url: string, parsed: ParsedLink | null): Promise<Found> {
  if (dest === "cook-connect") return readRecipe(url, parsed);
  if (dest === "viral-studio") return readClip(url, parsed);
  return readVideo(url, parsed);
}

/** Cook Connect's own import route — the one Add a recipe uses. */
async function readRecipe(url: string, parsed: ParsedLink | null): Promise<Found> {
  const res = await askJson(
    "/api/cookbook/import-from-link",
    { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url }) },
    READ_MS["cook-connect"],
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(typeof data?.error === "string" ? data.error : "Couldn't read that recipe.");
  const list = Array.isArray(data?.recipes) ? data.recipes : data?.recipe ? [data.recipe] : [];
  const first = list[0];
  if (!first) throw new Error("No recipe in that link.");
  const ing: string[] = Array.isArray(first.ingredients)
    ? first.ingredients.map((i: { amount?: string; unit?: string; name?: string } | string) =>
        typeof i === "string" ? i : [i.amount, i.unit, i.name].filter(Boolean).join(" "),
      )
    : [];
  const steps = Array.isArray(first.instructions) ? first.instructions.length : 0;
  const mins = (Number(first.prep_time) || 0) + (Number(first.cook_time) || 0);
  return {
    url,
    parsed,
    title: String(first.title ?? "Recipe"),
    meta: [
      Array.isArray(first.tags) && first.tags[0] ? String(first.tags[0]) : null,
      mins ? `${mins} min` : null,
      first.servings ? `serves ${first.servings}` : null,
      list.length > 1 ? `${list.length} recipes in this link` : null,
    ]
      .filter(Boolean)
      .join(" · "),
    lines: ing.slice(0, 5),
    more: Math.max(0, ing.length - 5) + steps,
    thumb: typeof first.image === "string" ? first.image : undefined,
  };
}

/** Viral Studio's own add route — the one its board uses. */
async function readClip(url: string, parsed: ParsedLink | null): Promise<Found> {
  const tab = guessCategory(parsed);
  const res = await askJson(
    "/api/viral-studio/add",
    { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url, tab }) },
    READ_MS["viral-studio"],
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(typeof data?.error === "string" ? data.error : "Couldn't read that clip.");
  return {
    url,
    parsed,
    title: String(data?.title || "Clip"),
    meta: [data?.author ? String(data.author) : null, parsed ? PLATFORM_LABEL[parsed.platform] : null]
      .filter(Boolean)
      .join(" · "),
    lines: data?.note ? [String(data.note)] : [],
    more: 0,
    thumb: typeof data?.poster === "string" ? data.poster : parsed ? instantThumb(parsed) : undefined,
    clip: data,
  };
}

/** YouTube videos: the oEmbed title route, which is all the library wants. */
async function readVideo(url: string, parsed: ParsedLink | null): Promise<Found> {
  let title = parsed && parsed.platform !== "web" ? `${PLATFORM_LABEL[parsed.platform]} video` : "Video";
  let thumb = parsed ? instantThumb(parsed) : undefined;
  try {
    const res = await askJson(`/api/youtube-videos/meta?url=${encodeURIComponent(url)}`, {}, READ_MS["youtube-videos"]);
    if (res.ok) {
      const d = await res.json();
      if (typeof d?.title === "string" && d.title) title = d.title;
      if (typeof d?.thumb === "string" && d.thumb) thumb = d.thumb;
    }
  } catch {
    // The title is a nicety; the link is the thing. Fall through with what
    // the address itself gave us.
  }
  return { url, parsed, title, meta: describeLink(parsed, url), lines: [], more: 0, thumb };
}

// ----- the confirm popup -----------------------------------------------------

function LinkConfirm({
  dest,
  found,
  onClose,
  onSaved,
}: {
  dest: DropId;
  found: Found;
  onClose: () => void;
  onSaved: (note: string) => void;
}) {
  const d = dropById(dest);
  const lib = useLibrary();
  const [tab, setTab] = useState<TabId>(guessCategory(found.parsed));
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useTopEscape(onClose);

  // The popup is the thing that just appeared: the keep button takes focus so
  // Enter answers it and a screen reader lands inside rather than behind.
  const keep = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    keep.current?.focus();
  }, []);

  const save = () => {
    setErr(null);
    if (d.saves === "in-app") {
      window.open(d.openWith(found.url), "_blank", "noopener");
      onSaved(`Opened ${d.app} with it.`);
      return;
    }
    setSaving(true);
    try {
      if (dest === "viral-studio") {
        const clip = {
          id: `c${Date.now().toString(36)}`,
          tab,
          url: found.url,
          // Viral Studio's own, narrower platform list — not the video
          // parser's, which knows networks its board does not.
          platform: found.clip?.platform ?? socialLink(found.url)?.platform ?? "web",
          title: found.title,
          author: found.clip?.author ?? "",
          play: found.clip?.play ?? offlinePlayback(found.url),
          vertical: found.clip?.vertical ?? guessVertical(found.url),
          note: found.clip?.note,
          needsLogin: found.clip?.needsLogin,
          addedAt: new Date().toISOString(),
        };
        const board = loadBoard();
        const dupe = findDuplicate(board, tab, clip);
        if (dupe) {
          onSaved(`Already in ${TABS.find((t) => t.id === tab)?.label ?? tab}.`);
          return;
        }
        saveBoard(addClip(board, clip));
        onSaved(`Saved to ${TABS.find((t) => t.id === tab)?.label ?? tab}.`);
        return;
      }
      const r = lib.save(found.url);
      onSaved(r.added ? "Saved to watch later." : "Already saved. Moved to the top.");
    } catch {
      setErr("Couldn't save that — try opening the app instead.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <SheetPortal>
      <div className="ld-scrim" onClick={onClose} aria-hidden />
      <div className="ld-modal" role="dialog" aria-modal="true" aria-labelledby="ld-title" onClick={stop}>
        <header className="ld-head">
          <span className="ld-badge" style={{ background: d.badge }} aria-hidden>
            {initials(d.app)}
          </span>
          <div className="ld-headtext">
            <p className="ld-kicker">GOING TO {d.app.toUpperCase()}</p>
            <h2 id="ld-title" className="deck-display">
              {found.title}
            </h2>
            <p className="ld-src">{found.meta || found.url}</p>
          </div>
          <button type="button" className="ld-x" onClick={onClose} aria-label="Close without saving">
            <Icon.Close width={14} height={14} aria-hidden />
          </button>
        </header>

        <div className="ld-body">
          <div className="ld-thumb" aria-hidden>
            {found.thumb ? <img src={found.thumb} alt="" loading="lazy" /> : null}
          </div>
          <div className="ld-meta">
            {found.lines.length > 0 ? (
              <ul>
                {found.lines.map((l, i) => (
                  <li key={i}>{l}</li>
                ))}
              </ul>
            ) : (
              <p className="ld-plain">{describeLink(found.parsed, found.url)}</p>
            )}
            {found.more > 0 && <p className="ld-more">+ {found.more} more read from the link</p>}
          </div>
        </div>

        <div className="ld-where">
          <span className="ld-wl">Save it to</span>
          {dest === "viral-studio" ? (
            <div className="ld-cats" role="radiogroup" aria-label="Category">
              {TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="radio"
                  aria-checked={tab === t.id}
                  className={`ld-cat ${tab === t.id ? "is-on" : ""}`}
                  onClick={() => setTab(t.id)}
                >
                  {t.label}
                </button>
              ))}
            </div>
          ) : (
            <span className="ld-dest">
              {d.app} › {d.screen}
            </span>
          )}
        </div>

        {err && <p className="ld-err">{err}</p>}

        <footer className="ld-foot">
          <a href={d.openWith(found.url)} target="_blank" rel="noopener" className="ld-open">
            Or open {d.app}
          </a>
          <span className="ld-acts">
            <button type="button" className="ld-btn" onClick={onClose}>
              Skip
            </button>
            <button ref={keep} type="button" className="ld-btn ld-btn--go" onClick={save} disabled={saving}>
              {d.saves === "in-app" ? `Open ${d.screen}` : saving ? "Saving…" : "Keep it"}
            </button>
          </span>
        </footer>
      </div>
    </SheetPortal>
  );
}

function initials(name: string): string {
  return name
    .replace(/[^A-Za-z ]/g, "")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
}

// ----- the widget a drop box lives on ----------------------------------------

/**
 * A homepage widget whose whole point is its paste box.
 *
 * Cook Connect and Viral Studio Content have no other business on the
 * homepage — you do not read your cookbook here — so the card is the box, a
 * line saying where a link lands, and whatever that app can show for free.
 * Viral Studio can count its own board, because the board is a synced blob
 * this page already holds; Cook Connect's recipes live behind its Supabase
 * session, and an empty count is worse than none, so it shows nothing rather
 * than a zero that might be a lie.
 */
export function DropWidget({ dest, onExpand }: { dest: DropId; onExpand: () => void }) {
  const d = dropById(dest);
  const [count, setCount] = useState<number | undefined>(undefined);
  const [beat, setBeat] = useState(0);

  useEffect(() => {
    if (dest !== "viral-studio") return;
    try {
      setCount(loadBoard().clips.length);
    } catch {
      setCount(undefined);
    }
  }, [dest, beat]);

  return (
    <Widget
      title={d.app}
      icon={dest === "cook-connect" ? "Bulb" : "Play"}
      count={count}
      onExpand={onExpand}
      actions={
        <MiniBtn label={`Open ${d.app} in its own tab`} onClick={onExpand}>
          <Icon.Launch width={12} height={12} aria-hidden />
        </MiniBtn>
      }
      status={`Paste a link here and it opens ${d.app} › ${d.screen} to check before it saves`}
    >
      <LinkDrop dest={dest} onSaved={() => setBeat((b) => b + 1)} />
    </Widget>
  );
}

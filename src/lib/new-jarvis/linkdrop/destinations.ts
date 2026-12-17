// ---------------------------------------------------------------------------
// Link drops — pasting a social link on the homepage.
//
// The YouTube videos widget had a paste box from the start, and it is the one
// widget people actually used that way: the link is already on the clipboard,
// and the box is right there. The owner asked for the same on every app that
// takes links (2026-12-16) — Cook Connect, Viral Studio Content — with one
// rule attached: a pasted link must never save silently. It is read first,
// and the destination's own screen is shown so the person can see it is going
// to the right place before anything is kept.
//
// This file is the registry of those destinations and the pure rules around
// them. No fetch, no DOM — the widgets, the confirm popup and the tests all
// read the same table.
//
// Adding an app that takes links is one entry here plus a widget that mounts
// <LinkDrop dest="..." />. Nothing else needs to know.
// ---------------------------------------------------------------------------

import { extractUrls, parseLink, type ParsedLink } from "@/lib/youtube-videos/links";

/** The apps that take a pasted link from the homepage. */
export type DropId = "cook-connect" | "viral-studio" | "youtube-videos";

/**
 * Where "Keep it" actually writes.
 *
 *   "here"    the popup saves it, using the app's own store — the board and
 *             the library are synced blobs this page can write directly, so
 *             there is one save path, not a copy of one.
 *   "in-app"  the popup hands the read link to the app's own add screen.
 *             Cook Connect's save needs its cookbook, its Supabase session and
 *             its "Recipes found" tray; duplicating that here would be a
 *             second way to write a recipe, and the second way is always the
 *             one that drifts. So the popup shows what was read and opens the
 *             real screen with the link already in it.
 */
export type SaveMode = "here" | "in-app";

export interface DropDest {
  id: DropId;
  /** Catalog slug of the app this box belongs to. */
  slug: string;
  /** What the app is called, as the person knows it. */
  app: string;
  /** The box's placeholder — name the thing, not the format. */
  placeholder: string;
  /** The screen the link is going to, named the way that app names it. */
  screen: string;
  /** One plain line under the box: where this lands. */
  goes: string;
  /** The app's own front door. */
  href: string;
  /** Where "Open <app>" goes with the link in hand. */
  openWith: (url: string) => string;
  saves: SaveMode;
  /** Hue for the badge on the confirm popup, matching the app's own colour. */
  badge: string;
}

export const DROPS: readonly DropDest[] = [
  {
    id: "cook-connect",
    slug: "cook-connect",
    app: "Cook Connect",
    placeholder: "Paste a recipe link",
    screen: "Add a recipe",
    goes: "Read into a recipe you check before it saves.",
    href: "/apps/cook-connect",
    openWith: (url) => `/apps/cook-connect?page=recipe-editor&link=${encodeURIComponent(url)}`,
    saves: "in-app",
    badge: "#ff8a4c",
  },
  {
    id: "viral-studio",
    slug: "viral-studio-content",
    app: "Viral Studio Content",
    placeholder: "Paste a TikTok, Reel or Short",
    screen: "pick a category",
    goes: "Saved to a category you pick — audio, fights, dances or motion.",
    href: "/apps/viral-studio-content",
    openWith: (url) => `/apps/viral-studio-content?add=${encodeURIComponent(url)}`,
    saves: "here",
    badge: "#c084fc",
  },
  {
    id: "youtube-videos",
    slug: "youtube-videos",
    app: "YouTube videos",
    placeholder: "Paste a video link",
    screen: "Watch later",
    goes: "Kept to watch later — and read for your For you picks.",
    href: "/apps/youtube-videos",
    openWith: () => "/apps/youtube-videos",
    saves: "here",
    badge: "#ff4b3e",
  },
];

export function dropById(id: DropId): DropDest {
  const d = DROPS.find((x) => x.id === id);
  // Every caller names a literal from the union, so this cannot happen at
  // runtime — but throwing beats rendering a widget with no destination.
  if (!d) throw new Error(`Unknown link drop: ${id}`);
  return d;
}

/**
 * What a box was handed.
 *
 * `nothing` is its own answer rather than an error: someone pasting a
 * sentence, or a half-copied address, has not done anything wrong, and the
 * box says "that doesn't look like a link" instead of going red.
 */
export type DropRead =
  | { ok: false; reason: "nothing" }
  | { ok: true; url: string; parsed: ParsedLink | null; extra: number };

/**
 * Pull the link out of whatever was pasted.
 *
 * Share sheets paste a sentence around the address ("Look at this! https://…
 * via TikTok"), so the first real URL in the text wins. More than one link is
 * normal from a notes app — the first is taken and `extra` says how many were
 * left, which the box reports rather than silently dropping them.
 */
export function readDrop(raw: string): DropRead {
  const urls = extractUrls(String(raw ?? ""));
  if (!urls.length) return { ok: false, reason: "nothing" };
  const [first, ...rest] = urls;
  return { ok: true, url: first, parsed: parseLink(first), extra: rest.length };
}

/** The host, without the www, or "" when the address will not even parse. */
function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

/**
 * The line the confirm popup puts under the title: what Jarvis recognised.
 * Always a sentence a person can check, never a format string with nulls in it.
 *
 * `parseLink` answers for any address, giving platform "web" and kind "video"
 * to one it does not know — which is right for its own purpose and wrong to
 * repeat here, because an ordinary recipe page is not a video. So anything
 * that is not a recognised network is described as a page.
 */
export function describeLink(parsed: ParsedLink | null, url: string): string {
  const host = hostOf(parsed?.url ?? url);
  if (!parsed || parsed.platform === "web") return host ? `A page on ${host}` : "A link";
  return host ? `A ${parsed.kind} on ${host}` : `A ${parsed.kind}`;
}

/**
 * Viral Studio's four categories, guessed from the link so the popup opens on
 * the likely one instead of making every save a four-way decision. It is only
 * ever a default — the popup shows all four and the person can change it,
 * which is the whole point of the popup.
 */
export function guessCategory(parsed: ParsedLink | null): "audio" | "fights" | "dances" | "motion" {
  if (!parsed || parsed.platform === "web") return "audio";
  // A vertical short-form clip is far more often a dance or a sound than a
  // fight; "motion" is for the edited, effect-led posts, which nothing in a
  // URL can tell us about. So: short form → dances, everything else → audio.
  if (parsed.kind === "short" || parsed.kind === "reel" || parsed.kind === "clip") return "dances";
  return "audio";
}

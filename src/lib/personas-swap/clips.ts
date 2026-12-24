// ---------------------------------------------------------------------------
// Personas Swap — the clips the owner is collecting to make persona videos from.
//
// Asked for on 2026-12-23, in their words: "i can add links and i click it it
// shows all the links ive saved and i can delete them here. it will show video
// in a placeholder ... a widget for creating videos with personas, we can add
// and implement more later ... users can add videos quickly on the dashboard".
//
// So this file is deliberately small and about one thing: a list of clips the
// owner pasted, newest first, with no duplicates, and a delete they can take
// back. The swap itself is not here yet and nothing pretends otherwise — a clip
// carries the persona it is FOR, which is the one fact the later step needs and
// the one thing that is painful to add afterwards.
//
// Pure on purpose: every rule below is a decision the owner will feel (what
// counts as the same link twice, what "quickly" means for a paste of five), and
// a rule in a component is a rule nobody can test.
// ---------------------------------------------------------------------------

import { parseLinks } from "@/lib/cook-connect/compose";
import { parseLink, type Platform } from "@/lib/social-import/platform";

/** Where a clip is on its way from a link to something that plays. */
export type ClipState = "link" | "fetching" | "ready" | "failed";

export interface SwapClip {
  id: string;
  /** The post it came from, exactly as pasted. */
  url: string;
  platform: Platform;
  addedAt: string;
  state: ClipState;
  /** The persona this clip is for, when the owner has said. */
  personaId?: string;
  personaName?: string;
  /** What the owner, or the download, called it. */
  title?: string;
  /** The parked download this clip is waiting on (social-import queue). */
  queueId?: string;
  /** A link that plays, once the PC has fetched it. */
  videoUrl?: string;
  /** Why it could not be fetched, in the words the queue used. */
  error?: string;
}

/** Enough to collect for days without the widget becoming a filing cabinet. */
export const MAX_CLIPS = 60;

/** The same post pasted twice is one clip: ignore a trailing slash and case. */
export function clipKey(url: string): string {
  try {
    const u = new URL(url);
    // Tracking junk makes one post look like five different ones.
    for (const p of [...u.searchParams.keys()]) {
      if (/^(utm_|fbclid|igshid|igsh|si$|feature$|ref$)/i.test(p)) u.searchParams.delete(p);
    }
    return `${u.hostname.replace(/^www\./, "")}${u.pathname.replace(/\/+$/, "")}${u.search}`.toLowerCase();
  } catch {
    return url.trim().toLowerCase();
  }
}

export interface AddResult {
  clips: SwapClip[];
  /** The clips this paste actually added, newest first. */
  added: SwapClip[];
  /** How many were already there — said out loud, never silently swallowed. */
  duplicates: number;
}

/**
 * Add everything in one paste.
 *
 * The owner collects clips on their phone in batches, so a paste of five links
 * is five clips, not one link and four ignored. Anything that is not a link is
 * skipped rather than refused: a share sheet puts a caption around the URL, and
 * making the owner clean that up by hand is the opposite of "quickly".
 */
export function addClips(
  clips: SwapClip[],
  text: string,
  opts: { now: Date; id: () => string; personaId?: string; personaName?: string },
): AddResult {
  const seen = new Set(clips.map((c) => clipKey(c.url)));
  const added: SwapClip[] = [];
  let duplicates = 0;

  for (const raw of parseLinks(text)) {
    const link = parseLink(raw);
    if (!link) continue;
    const key = clipKey(link.url.href);
    if (seen.has(key)) {
      duplicates += 1;
      continue;
    }
    seen.add(key);
    added.unshift({
      id: opts.id(),
      url: link.url.href,
      platform: link.platform,
      addedAt: opts.now.toISOString(),
      state: "link",
      ...(opts.personaId ? { personaId: opts.personaId } : {}),
      ...(opts.personaName ? { personaName: opts.personaName } : {}),
    });
  }

  // Newest first, and capped from the OLD end so a big paste never pushes out
  // what it just added.
  return { clips: [...added, ...clips].slice(0, MAX_CLIPS), added, duplicates };
}

/** Change one clip, leaving the rest exactly as they were. */
export function updateClip(clips: SwapClip[], id: string, patch: Partial<SwapClip>): SwapClip[] {
  return clips.map((c) => (c.id === id ? { ...c, ...patch, id: c.id } : c));
}

export interface RemoveResult {
  clips: SwapClip[];
  /** The clip and where it was, so Undo puts it back where the eye expects. */
  undo: { clip: SwapClip; at: number } | null;
}

/**
 * Delete one, keeping what Undo needs.
 *
 * A row on a phone is a thumb wide and these clips take real effort to find, so
 * a mis-tap must be recoverable. The index matters: putting a restored clip at
 * the top would reorder a list the owner was reading.
 */
export function removeClip(clips: SwapClip[], id: string): RemoveResult {
  const at = clips.findIndex((c) => c.id === id);
  if (at < 0) return { clips, undo: null };
  return { clips: clips.filter((c) => c.id !== id), undo: { clip: clips[at], at } };
}

export function restoreClip(clips: SwapClip[], undo: { clip: SwapClip; at: number } | null): SwapClip[] {
  if (!undo) return clips;
  if (clips.some((c) => c.id === undo.clip.id)) return clips;
  const out = [...clips];
  out.splice(Math.min(Math.max(undo.at, 0), out.length), 0, undo.clip);
  return out.slice(0, MAX_CLIPS);
}

/** What the widget says about itself in one glance. */
export function tally(clips: SwapClip[]): { total: number; ready: number; waiting: number; failed: number } {
  return {
    total: clips.length,
    ready: clips.filter((c) => c.state === "ready").length,
    waiting: clips.filter((c) => c.state === "link" || c.state === "fetching").length,
    failed: clips.filter((c) => c.state === "failed").length,
  };
}

/**
 * What a clip's tile says while there is no video to show.
 *
 * Never "null", never a spinner with no words: the owner's own checklist asks
 * for plain English and no dead ends, and "waiting for your PC" is the honest
 * answer most of the time.
 */
export function clipStatus(clip: SwapClip, pcOnline: boolean): string {
  if (clip.state === "ready") return "Ready to use";
  if (clip.state === "failed") return clip.error?.trim() || "Couldn't fetch this one";
  if (clip.state === "fetching") return pcOnline ? "Fetching it on your PC now" : "Saved — it fetches when your PC is on";
  return "Saved as a link";
}

// ---------------------------------------------------------------------------
// "jarvis:cast" — how any chat raises the casting sheet.
//
// The owner asked for the popup to come up in four places: the main chat, the
// Video Studio chat, Content Creator Studio and Custom Video Swap itself. Those
// are four different components in three different trees, so the alternative to
// an event is four copies of the same open-and-close state — and four chances
// for one of them to drift.
//
// So: one event out of whichever chat read the sentence (src/lib/studio/
// video-swap/casting.ts), one <CastingHost/> listening on the page. The files
// the owner attached to that turn ride along, because the clip IS the turn.
//
// Modelled on askEvent.ts, which does the same thing in the other direction.
// ---------------------------------------------------------------------------

import type { CastingAsk } from "./casting";

export const CAST_EVENT = "jarvis:cast";

export interface CastRequest {
  ask: CastingAsk;
  /** The clip and pictures from the same turn. The clip goes straight in. */
  files: File[];
  /**
   * Which opening this is. The host keys the sheet on it, so a SECOND sentence
   * really re-seeds the line-up: without it React keeps the same instance, the
   * "already started" guard is still true, and the new cast never loads — the
   * owner says something and nothing changes, which is the failure they have
   * reported before ("a pick must change the thing").
   */
  n: number;
}

const MAX_FILES = 8;

/** Whatever was fired, as a request the host can trust — or null. */
export function parseCast(detail: unknown): CastRequest | null {
  if (!detail || typeof detail !== "object") return null;
  const d = detail as Record<string, unknown>;
  const ask = d.ask as CastingAsk | undefined;
  if (!ask || typeof ask !== "object" || !ask.seed || !Array.isArray(ask.seed.cast)) return null;
  const files = Array.isArray(d.files)
    ? d.files.filter((f): f is File => typeof Blob !== "undefined" && f instanceof Blob).slice(0, MAX_FILES)
    : [];
  return { ask, files, n: typeof d.n === "number" ? d.n : 0 };
}

let opened = 0;

/** Raise the sheet. Safe during SSR (does nothing). */
export function openCasting(ask: CastingAsk, files: File[] = []): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(CAST_EVENT, { detail: { ask, files, n: ++opened } }));
}

/** Listen. Returns the unsubscribe. */
export function onCasting(fn: (req: CastRequest) => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = (e: Event) => {
    const req = parseCast((e as CustomEvent).detail);
    if (req) fn(req);
  };
  window.addEventListener(CAST_EVENT, handler);
  return () => window.removeEventListener(CAST_EVENT, handler);
}

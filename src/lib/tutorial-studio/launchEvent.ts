// ---------------------------------------------------------------------------
// "tutorial:start" — how anything in the hub asks for a tour to run here.
//
// Two ways in, and they are different on purpose:
//
//   * this event, when the tutorial's app is the page already open. Jarvis
//     firing it starts the tour without a reload, so the reader keeps their
//     place and whatever they had typed.
//   * `?tutorial=<id>` in the URL, when it is not. `tourUrl` builds that, and
//     the runner picks it up after the page loads.
//
// Pure, and the same shape both roads end in, so one code path runs the tour.
// ---------------------------------------------------------------------------

export const TUTORIAL_EVENT = "tutorial:start";

export interface TutorialRequest {
  /** The tutorial's id. */
  id: string;
  /** The step to open on. Left out, it picks up where the reader left off. */
  at?: number;
}

export function parseTutorialRequest(detail: unknown): TutorialRequest | null {
  if (typeof detail === "string") {
    const id = detail.trim().slice(0, 60);
    return id ? { id } : null;
  }
  if (!detail || typeof detail !== "object") return null;
  const d = detail as Record<string, unknown>;
  const id = typeof d.id === "string" ? d.id.trim().slice(0, 60) : "";
  if (!id) return null;
  const at = typeof d.at === "number" && Number.isFinite(d.at) && d.at >= 0 ? Math.floor(d.at) : undefined;
  return { id, ...(at === undefined ? {} : { at }) };
}

/** Fire one. Safe during SSR (does nothing). */
export function startTutorial(req: TutorialRequest | string): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(TUTORIAL_EVENT, { detail: req }));
}

/** `/apps/iphone-notes` → `iphone-notes`. Null anywhere that is not an app. */
export function slugOfPath(pathname: string): string | null {
  const m = /^\/apps\/([a-z0-9-]+)/i.exec(pathname);
  return m ? m[1].toLowerCase() : null;
}

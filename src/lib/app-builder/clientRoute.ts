"use client";

// ---------------------------------------------------------------------------
// A build that is for someone else → that client's folder, automatically.
//
// The only step the owner used to have for this was typing a name into a small
// box on the build panel ("Who's reviewing it?"). Nobody types that, so
// websites built for clients sat in the same undifferentiated list as the
// owner's own, and the brief and the reference pictures lived in one browser
// tab's IndexedDB until the tab closed.
//
// So: whichever door starts a build — Jarvis chat or Website Studio's box —
// calls this once with the owner's words. It recognises a client project
// (src/lib/client-projects/detect.ts), files it on that client (making the
// client when they are new), keeps the attached pictures and clips as the
// project's references, and writes the link onto the App Builder project so
// the build panel and `openReview` both already know whose it is.
//
// Best-effort by design. A client project that cannot be filed must never stop
// the build — the owner asked for routing, not for a new way for a build to
// fail. What comes back is either a sentence worth saying or null.
// ---------------------------------------------------------------------------

import { keepMedia, route, type Keepable } from "@/lib/client-projects/client";
import { readStore, writeStore } from "./useAppBuilder";
import type { ProjectClient } from "./types";

/**
 * Write the client onto the App Builder project in the synced store.
 *
 * Done here rather than through the hook: the two callers (Jarvis chat and
 * Website Studio's start box) both run outside App Builder's own React tree,
 * and the project they are writing to is one they have just created.
 */
function setClient(draftId: string, client: ProjectClient): void {
  const s = readStore();
  if (!s.projects.some((p) => p.id === draftId)) return;
  writeStore({
    ...s,
    projects: s.projects.map((p) => (p.id === draftId ? { ...p, client, updatedAt: new Date().toISOString() } : p)),
  });
}

export interface Filed {
  /** One line for the owner: where it went. */
  said: string;
  /** It is a client project, but nobody said which client. Ask once. */
  needsClient: boolean;
  client: string;
  /** The Client Review project id (crp_…). */
  id: string;
  /** How many references were kept alongside it. */
  references: number;
}

/**
 * File a just-started build under its client, if it has one.
 *
 * `draftId` is the App Builder project; the client link is written onto it so
 * the build uses the same Client Review project instead of opening a second
 * one at hand-off.
 */
export async function fileUnderClient(
  text: string,
  draftId: string,
  media: readonly Keepable[] = [],
  extra: { client?: string; forClient?: boolean } = {},
): Promise<Filed | null> {
  try {
    const out = await route({
      text,
      prompt: text,
      source: "jarvis",
      ...(extra.client ? { client: extra.client } : {}),
      ...(typeof extra.forClient === "boolean" ? { forClient: extra.forClient } : {}),
    });
    if (out.needsClient) {
      return { said: "", needsClient: true, client: "", id: "", references: 0 };
    }
    if (!out.routed || !out.project) return null;

    const client: ProjectClient = {
      name: out.project.client,
      reviewId: out.project.id,
      token: out.project.token,
      signal: out.signal.phrase,
      at: new Date().toISOString(),
    };
    setClient(draftId, client);

    const references = media.length ? await keepMedia(out.project.id, media).catch(() => 0) : 0;
    return {
      said: references
        ? `${out.said} The ${references} reference${references === 1 ? "" : "s"} you gave are kept on it.`
        : out.said,
      needsClient: false,
      client: out.project.client,
      id: out.project.id,
      references,
    };
  } catch {
    // Routing failed (offline, no service key). The build is unaffected, and
    // the owner can still file it by hand from the build panel.
    return null;
  }
}

"use client";

// ---------------------------------------------------------------------------
// "Make it in Director Chat" — the door out, and the clip's way back in.
//
// Out: the post becomes a Production seeded with this channel's cast, look book
// and voice, carrying `sourceDraft` so it knows which post it is for. Then the
// browser goes to it. Director Chat is where the video gets made; nothing is
// duplicated here.
//
// Back: `sendClipToPost` copies the rendered clip into the personas bucket (the
// route explains why a copy) and writes it onto the draft through the SAME
// board controller the studio uses — mutatePersona — so the calendar slot
// changes by itself on the next poll, with no reload and no second poller (A1).
// video-hub already writes to the board this way; this is not a new channel.
// ---------------------------------------------------------------------------

import { boardNow, commitBoard, mutatePersona } from "@/components/social-personas/useBoard";
import { pullRemote } from "@/lib/sync/appState";
import { api as directorApi } from "@/lib/video-director/client";

import { attachClip, markRenderFailed, markRendering, personaBrief, productionFromBrief } from "./handoff";
import { BOARD_KEY } from "./key";
import { normalizeBoard } from "./store";
import type { Draft, Persona, PersonaAsset, WritingSample } from "./types";

/**
 * This channel’s writing samples and look book.
 *
 * Best effort on purpose: if the tables are not set up, or the request fails,
 * the hand-off still happens with what the board knows. Refusing to open
 * Director Chat because a look book could not be read would be a worse answer
 * than opening it with the story and the voice card alone.
 */
async function loadProfile(personaId: string): Promise<{ samples: WritingSample[]; assets: PersonaAsset[] }> {
  try {
    const res = await fetch(`/api/social-personas/profile?persona=${encodeURIComponent(personaId)}`);
    const data = (await res.json().catch(() => null)) as { samples?: WritingSample[]; assets?: PersonaAsset[] } | null;
    return { samples: data?.samples ?? [], assets: data?.assets ?? [] };
  } catch {
    return { samples: [], assets: [] };
  }
}

export interface OpenInDirectorInput {
  persona: Persona;
  draft: Draft;
  /** Pass both when the screen already has them; otherwise they are fetched. */
  samples?: WritingSample[];
  assets?: PersonaAsset[];
  /** Which director to use; the post's own recipe wins when it has one. */
  workflowId?: string;
}

/**
 * Hand this post to Director Chat and go there.
 *
 * The draft is marked "rendering" BEFORE navigating, so the calendar says what
 * is happening even if the owner comes straight back — and `markRenderFailed`
 * puts the reason on the slot rather than leaving it spinning for ever if the
 * production cannot even be saved.
 */
export async function openInDirector({ persona, draft, samples, assets, workflowId }: OpenInDirectorInput): Promise<void> {
  // The cast and the look book are the POINT of this hand-off, and they live on
  // the server (persona_samples, persona_assets) rather than on the board. A
  // caller that has them already passes them; everyone else gets them fetched
  // here, because a brief that arrives with an empty cast is the exact failure
  // this door was built to avoid.
  const profile = samples && assets ? { samples, assets } : await loadProfile(persona.id);
  const brief = personaBrief({ persona, draft, samples: profile.samples, assets: profile.assets });
  const production = productionFromBrief(brief, brief.workflow || workflowId || "talking-head");
  try {
    const saved = await directorApi.save(production);
    mutatePersona(persona.id, (p) => ({
      ...p,
      drafts: p.drafts.map((d) => (d.id === draft.id ? markRendering(d, saved.production.id) : d)),
    }));
    window.location.href = `/apps/video-director?v=p&id=${encodeURIComponent(saved.production.id)}`;
  } catch (e) {
    mutatePersona(persona.id, (p) => ({
      ...p,
      drafts: p.drafts.map((d) => (d.id === draft.id ? markRenderFailed(d, e instanceof Error ? e.message : "Director Chat couldn't be opened.") : d)),
    }));
    throw e;
  }
}

/**
 * Make sure this browser actually holds the board before writing to it.
 *
 * Director Chat is a different page, and the board lives in this browser’s own
 * storage. On a machine where the studio has never been opened, `boardNow()`
 * is empty, `mutatePersona` would find nothing, and "Sent" would be a lie with
 * the clip copied and attached to no post. So it is pulled first, and if it
 * still is not there, the caller is told rather than reassured.
 */
async function boardWith(personaId: string): Promise<boolean> {
  if (boardNow().personas.some((p) => p.id === personaId)) return true;
  const remote = await pullRemote<unknown>(BOARD_KEY);
  if (!remote) return false;
  const board = normalizeBoard(remote.data);
  commitBoard(board);
  return board.personas.some((p) => p.id === personaId);
}

/** The rendered clip, onto the post it was made for. Called from Director Chat. */
export async function sendClipToPost(source: { personaId: string; draftId: string }, productionId: string, clipKey: string): Promise<void> {
  if (!(await boardWith(source.personaId))) {
    throw new Error("This browser doesn’t have that channel yet. Open Content Creator Studio once here, then send it again.");
  }
  const res = await fetch("/api/social-personas/attach", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ draftId: source.draftId, productionId, clipKey }),
  });
  const data = (await res.json().catch(() => null)) as { media?: { key: string; name: string; size: number; type: string }; error?: string } | null;
  if (!res.ok || !data?.media) throw new Error(data?.error ?? "The clip couldn't be put on the post.");

  mutatePersona(source.personaId, (p) => ({
    ...p,
    drafts: p.drafts.map((d) =>
      d.id === source.draftId
        ? attachClip(d, { productionId, key: data.media!.key, name: data.media!.name, bytes: data.media!.size, mime: data.media!.type })
        : d,
    ),
  }));
}

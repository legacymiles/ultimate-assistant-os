// ---------------------------------------------------------------------------
// The door between a planned post and the apps that actually make the video.
//
// Video Director Chat already has everything needed to shoot something; what it
// never had was a way to be TOLD what this channel is, who is in it and what it
// looks and sounds like. That is what this module is: one pure function from a
// persona and a post to a brief that seeds a Production, and the small set of
// state changes for the clip coming back.
//
// It is pure on purpose. Opening the door is a click in a component; what the
// door SAYS is testable, and that is the part that goes wrong — a brief with an
// empty cast and no look book is how a hand-off quietly becomes a blank page.
//
// Nothing here maps roles: a persona's `AssetRole` IS Video Director's
// `RefRole`, asserted at compile time in roleVocabulary.ts. That was the point
// of matching them in phase 1.
// ---------------------------------------------------------------------------

import { describeLook, voiceCard } from "./profile";
import { PLATFORM_SPECS } from "./preview";
import type { CastMember, Production, RefItem } from "@/lib/video-director/types";

import type { AssetKind, AssetRole, Draft, Persona, PersonaAsset, SocialPlatform, WritingSample } from "./types";

/** A reference handed over, in Video Director's own shape. */
export interface BriefRef {
  name: string;
  kind: "image" | "video" | "audio";
  role: AssetRole;
  /** Key in the persona-voice bucket — the ORIGINAL file, never a copy. */
  key: string;
  /**
   * A link Director can show and render from, when the caller had one.
   *
   * The profile route hands out signed URLs that last an hour, and that is the
   * honest shape of this: good for the render the owner is about to start, not
   * a permanent address. `key` is what survives, so a production reopened days
   * later can be re-signed rather than silently losing its faces.
   */
  url?: string;
  castToken?: string;
  note?: string;
}

export interface VideoBrief {
  /** Which post this is for. Travels with the production so the clip knows its way home. */
  personaId: string;
  draftId: string;
  title: string;
  /** What happens in the video, in the owner's own words where there are any. */
  story: string;
  /** Who this channel is, how it sounds, what it looks like. */
  vibe: string;
  refs: BriefRef[];
  castTokens: string[];
  /** The voice to clone or speak with, when the channel has one on file. */
  voiceId?: string;
  aspect: "9:16" | "1:1" | "16:9";
  lengthSec: number;
  workflow?: string;
}

/**
 * A persona asset kind as a reference kind. A font or a colour has no file to
 * hand over, so it is left out rather than sent as a picture of nothing.
 */
const KIND: Partial<Record<AssetKind, "image" | "video" | "audio">> = {
  image: "image",
  video: "video",
  voice: "audio",
  audio: "audio",
};

/** A persona asset as a reference, or null for the ones that are only meta (a colour). */
function asRef(a: PersonaAsset): BriefRef | null {
  if (!a.storageKey) return null;
  const kind = KIND[a.kind];
  if (!kind) return null;
  return {
    name: a.name,
    kind,
    role: a.role,
    key: a.storageKey,
    url: typeof (a as { url?: string | null }).url === "string" ? ((a as { url?: string }).url as string) : undefined,
    castToken: a.role === "character" ? castTokenOf(a) : undefined,
    note: a.transcript ? a.transcript.slice(0, 200) : undefined,
  };
}

/**
 * A character's token: the owner's own label where they gave one, else the
 * asset's file name cleaned up. Stable per asset, because a token that changes
 * between hand-offs casts a different person each time.
 */
export function castTokenOf(a: PersonaAsset): string {
  const named = typeof a.meta?.token === "string" ? a.meta.token : typeof a.meta?.who === "string" ? a.meta.who : "";
  const base = named || a.name.replace(/\.[a-z0-9]+$/i, "");
  return base.trim().replace(/\s+/g, "_").slice(0, 40) || a.id;
}

/** The shape a post should be shot in, from the platforms it is actually going to. */
export function aspectFor(persona: Persona, draft: Draft): "9:16" | "1:1" | "16:9" {
  // The accounts this POST is going to, not every account the channel has.
  const platforms = draft.accountIds
    .map((id) => persona.accounts.find((a) => a.id === id)?.platform)
    .filter((p): p is SocialPlatform => Boolean(p));
  if (!platforms.length) return "9:16";
  const counts = new Map<string, number>();
  for (const p of platforms) {
    const aspect = PLATFORM_SPECS[p].aspect;
    counts.set(aspect, (counts.get(aspect) ?? 0) + 1);
  }
  // A tie goes to the tallest: a 9:16 clip can be cropped into a 1:1 or letterboxed
  // into a 16:9 slot, and the other two directions lose the subject's head.
  const order: ("9:16" | "1:1" | "16:9")[] = ["9:16", "1:1", "16:9"];
  return order.reduce((best, a) => ((counts.get(a) ?? 0) > (counts.get(best) ?? 0) ? a : best), order[0]);
}

/** What the video should say, from whatever the owner has written so far. */
export function storyOf(draft: Draft): string {
  // outline is a list of beats, so it is joined rather than printed as an array.
  const parts = [draft.hook, draft.outline.join("\n"), draft.caption].map((x) => (x ?? "").trim()).filter(Boolean);
  if (!parts.length) return draft.title?.trim() || "No story written yet — ask what this one is about before shooting it.";
  return parts.join("\n\n");
}

export interface BriefInput {
  persona: Persona;
  draft: Draft;
  samples?: WritingSample[];
  assets?: PersonaAsset[];
}

/**
 * Everything Video Director needs about this channel and this post.
 *
 * `samples` and `assets` are passed in rather than read: they live on the
 * server (persona_samples, persona_assets), and a pure function that fetched
 * them could not be tested or called from the server itself.
 */
export function personaBrief({ persona, draft, samples = [], assets = [] }: BriefInput): VideoBrief {
  const refs = assets.map(asRef).filter((r): r is BriefRef => r !== null);
  // The built voice first; failing that, a note the owner cleared for cloning,
  // so a channel that has given permission but no model yet still hands
  // something over instead of nothing.
  const voice = assets.find((a) => a.use === "clone") ?? assets.find((a) => a.use === "clone-source" && a.storageKey);

  return {
    personaId: persona.id,
    draftId: draft.id,
    title: draft.title?.trim() || "Untitled post",
    story: storyOf(draft),
    vibe: [voiceCard({ persona, samples, assets }), describeLook(assets)].filter(Boolean).join("\n\n"),
    refs,
    castTokens: [...new Set(refs.filter((r) => r.role === "character" && r.castToken).map((r) => r.castToken!))],
    voiceId: voice?.id,
    aspect: aspectFor(persona, draft),
    lengthSec: 20,
    workflow: draft.recipe?.workflow,
  };
}

const defaultId = (prefix: string) => `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

/**
 * The brief as a Production Video Director can open.
 *
 * Here rather than in toDirector.ts because this mapping is the part that goes
 * wrong — an empty cast, a ref with no role, a title Director will not save —
 * and a pure function is the only version of it that can be tested.
 *
 * `newId` is injected so a test can see what it built.
 */
export function productionFromBrief(brief: VideoBrief, workflowId: string, newId: (prefix: string) => string = defaultId): Production {
  const now = new Date().toISOString();
  const refs: RefItem[] = brief.refs.map((r) => ({
    id: newId("r_"),
    name: r.name,
    kind: r.kind,
    role: r.role,
    key: r.key,
    // Director shows and renders from `thumb`; `key` is kept so the file can be
    // found again once this link has expired.
    thumb: r.url,
    castToken: r.castToken,
    note: r.note,
  }));
  const cast: CastMember[] = brief.castTokens.map((token) => ({
    token,
    name: token.replace(/_/g, " "),
    role: "character",
    // The faces are on the refs that carry this token — Director reads them from
    // there when it renders (Workspace.tsx builds each job’s `characters` that
    // way), so copying them here as well would only make the production too big
    // to save.
    images: [],
    source: "library",
  }));

  return {
    id: newId("p_"),
    title: brief.title,
    workflowId,
    stage: cast.length ? "cast" : "concept",
    createdAt: now,
    updatedAt: now,
    intake: { story: brief.story, direction: brief.vibe },
    cast,
    refs,
    scenes: [],
    turns: [],
    notes: `For ${brief.title} — ${brief.aspect}, about ${brief.lengthSec}s.`,
    sourceDraft: { personaId: brief.personaId, draftId: brief.draftId, title: brief.title },
  };
}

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

// --- the clip coming back ---------------------------------------------------

export type MediaState = "none" | "rendering" | "ready" | "failed";

/**
 * What the calendar slot should say about this post's video (F9).
 *
 * Read from the draft itself, not from a second poller: the board is already
 * kept live by useBoard's one poll, so a slot updates by itself (A1).
 */
export function mediaState(draft: Draft): MediaState {
  if (draft.media) return "ready";
  if (draft.render?.state === "rendering") return "rendering";
  if (draft.render?.state === "failed") return "failed";
  return "none";
}

export function renderLabel(state: MediaState): string {
  return state === "ready" ? "video ready" : state === "rendering" ? "rendering…" : state === "failed" ? "render failed" : "no video";
}

/** Mark a post as being shot, so its slot says so before anything comes back. */
export function markRendering(draft: Draft, productionId: string, now = new Date()): Draft {
  return { ...draft, render: { productionId, state: "rendering", startedAt: now.toISOString() }, updatedAt: now.toISOString() };
}

export function markRenderFailed(draft: Draft, note: string, now = new Date()): Draft {
  const r = draft.render;
  return {
    ...draft,
    render: { productionId: r?.productionId ?? "", state: "failed", startedAt: r?.startedAt ?? now.toISOString(), note },
    updatedAt: now.toISOString(),
  };
}

/**
 * The finished clip, onto the post.
 *
 * The media key here is in the PERSONAS bucket: the attach route copies the
 * file across server-side rather than pointing the post at Video Director's
 * bucket, because publishing reads one bucket and a cross-bucket key would fail
 * at the only moment that matters — when it is being posted.
 */
export function attachClip(
  draft: Draft,
  clip: { productionId: string; key: string; name: string; bytes: number; mime: string },
  now = new Date(),
): Draft {
  return {
    ...draft,
    media: { key: clip.key, name: clip.name, size: clip.bytes, type: clip.mime },
    videoId: clip.productionId,
    render: { productionId: clip.productionId, state: "ready", startedAt: draft.render?.startedAt ?? now.toISOString() },
    updatedAt: now.toISOString(),
  };
}

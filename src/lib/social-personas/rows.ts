// ---------------------------------------------------------------------------
// Posts and drafts as database rows, and back.
//
// The studio's own shape (src/lib/social-personas/types.ts) stays exactly as
// it was — every screen, the learning loop and the shared board controller read
// it. This module is the only place that knows the column names, so the move
// out of the one JSON blob is a translation at the edge rather than a rewrite
// of the app.
//
// Pure on purpose: no Supabase import, no `server-only`. The round trip is the
// thing that has to be right (a post that loses its stat history loses the
// curve every video is judged against), and a pure function is the only kind
// you can prove that about in a test.
// ---------------------------------------------------------------------------

import type { Board, Draft, DraftMedia, DraftResult, Post, PostStats, SocialPlatform, Stage, StatSnapshot } from "./types";

// --- small coercions --------------------------------------------------------
//
// A blob written by an older version of the app is the normal case, not the
// exception, so nothing here may throw on a missing or misshapen field.

/** An ISO timestamp Postgres will accept, or null — never "" and never Invalid Date. */
function ts(v: unknown): string | null {
  if (typeof v !== "string" || !v.trim()) return null;
  const t = Date.parse(v);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

function str(v: unknown): string {
  return typeof v === "string" ? v : "";
}

/** A nullable text column read back as the optional field it came from. */
function opt(v: unknown): string | undefined {
  return typeof v === "string" && v !== "" ? v : undefined;
}

function strArray(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
}

function num(v: unknown): number | undefined {
  return typeof v === "number" && Number.isFinite(v) ? v : undefined;
}

function stats(v: unknown): PostStats {
  const s = (v ?? {}) as PostStats;
  return s && typeof s === "object" ? s : {};
}

function history(v: unknown): StatSnapshot[] {
  return Array.isArray(v) ? (v.filter((x) => x && typeof x === "object") as StatSnapshot[]) : [];
}

// --- posts ------------------------------------------------------------------

export interface PostRow {
  id: string;
  user_id: string;
  persona_id: string;
  platform: string;
  url: string;
  external_id: string | null;
  caption: string;
  thumbnail: string | null;
  posted_at: string | null;
  added_at: string | null;
  stats: PostStats;
  history: StatSnapshot[];
  draft_id: string | null;
  source: Post["source"];
  title: string | null;
  format: string | null;
  topic: string | null;
  hook: string | null;
  summary: string | null;
  watched: boolean;
  analyzed_at: string | null;
  from_idea_id: string | null;
  lever_keys: string[];
  based_on_lesson_version: number | null;
  about_me_version: number | null;
}

const POST_SOURCES: Post["source"][] = ["sync", "link", "manual"];

export function postToRow(uid: string, personaId: string, p: Post): PostRow {
  return {
    id: p.id,
    user_id: uid,
    persona_id: personaId,
    platform: p.platform ?? "other",
    url: str(p.url),
    external_id: p.externalId || null,
    caption: str(p.caption),
    thumbnail: p.thumbnail || null,
    posted_at: ts(p.postedAt),
    // addedAt is how the studio orders a feed, so a row with no usable value
    // takes now() rather than null — newest first still has to mean something.
    added_at: ts(p.addedAt) ?? new Date().toISOString(),
    stats: stats(p.stats),
    history: history(p.history),
    draft_id: p.draftId || null,
    source: POST_SOURCES.includes(p.source) ? p.source : "manual",
    title: p.title || null,
    format: p.format || null,
    topic: p.topic || null,
    hook: p.hook || null,
    summary: p.summary || null,
    watched: p.watched === true,
    analyzed_at: ts(p.analyzedAt),
    from_idea_id: p.fromIdeaId || null,
    lever_keys: strArray(p.leverKeys),
    based_on_lesson_version: num(p.basedOnLessonVersion) ?? null,
    about_me_version: num(p.aboutMeVersion) ?? null,
  };
}

export function rowToPost(r: PostRow): Post {
  const post: Post = {
    id: r.id,
    platform: (r.platform || "other") as SocialPlatform | "other",
    url: str(r.url),
    caption: str(r.caption),
    addedAt: ts(r.added_at) ?? new Date().toISOString(),
    source: POST_SOURCES.includes(r.source) ? r.source : "manual",
    stats: stats(r.stats),
    watched: r.watched === true,
  };
  // Optional fields are left OFF the object rather than set to undefined, so a
  // post read back from the database is deep-equal to the one that was saved.
  const externalId = opt(r.external_id);
  if (externalId) post.externalId = externalId;
  if (r.thumbnail !== null && r.thumbnail !== undefined) post.thumbnail = r.thumbnail;
  post.postedAt = ts(r.posted_at);
  const h = history(r.history);
  if (h.length) post.history = h;
  const draftId = opt(r.draft_id);
  if (draftId) post.draftId = draftId;
  for (const k of ["title", "format", "topic", "hook", "summary"] as const) {
    const v = opt(r[k]);
    if (v) post[k] = v;
  }
  const analyzedAt = ts(r.analyzed_at);
  if (analyzedAt) post.analyzedAt = analyzedAt;
  const fromIdeaId = opt(r.from_idea_id);
  if (fromIdeaId) post.fromIdeaId = fromIdeaId;
  const lesson = num(r.based_on_lesson_version);
  if (lesson !== undefined) post.basedOnLessonVersion = lesson;
  const about = num(r.about_me_version);
  if (about !== undefined) post.aboutMeVersion = about;
  const levers = strArray(r.lever_keys);
  if (levers.length) post.leverKeys = levers;
  return post;
}

// --- drafts -----------------------------------------------------------------

export interface DraftRow {
  id: string;
  user_id: string;
  persona_id: string;
  title: string;
  hook: string;
  caption: string;
  hashtags: string[];
  outline: string[];
  notes: string;
  stage: Stage;
  account_ids: string[];
  scheduled_at: string | null;
  approved_at: string | null;
  media: DraftMedia | null;
  idea_id: string | null;
  video_id: string | null;
  hub_idea_id: string | null;
  recipe: Draft["recipe"] | null;
  results: DraftResult[];
  created_at: string | null;
  updated_at: string | null;
}

const STAGE_IDS: Stage[] = ["idea", "script", "film", "edit", "ready", "scheduled", "posted"];

function results(v: unknown): DraftResult[] {
  return Array.isArray(v) ? (v.filter((x) => x && typeof x === "object" && typeof (x as DraftResult).accountId === "string") as DraftResult[]) : [];
}

function media(v: unknown): DraftMedia | null {
  const m = v as DraftMedia | null;
  return m && typeof m === "object" && typeof m.key === "string" ? m : null;
}

export function draftToRow(uid: string, personaId: string, d: Draft): DraftRow {
  const now = new Date().toISOString();
  return {
    id: d.id,
    user_id: uid,
    persona_id: personaId,
    title: str(d.title),
    hook: str(d.hook),
    caption: str(d.caption),
    hashtags: strArray(d.hashtags),
    outline: strArray(d.outline),
    notes: str(d.notes),
    stage: STAGE_IDS.includes(d.stage) ? d.stage : "idea",
    account_ids: strArray(d.accountIds),
    scheduled_at: ts(d.scheduledAt),
    // Nothing is approved by being imported. The gate starts closed.
    approved_at: null,
    media: media(d.media),
    idea_id: d.ideaId || null,
    video_id: d.videoId || null,
    hub_idea_id: d.hubIdeaId || null,
    recipe: d.recipe ?? null,
    results: results(d.results),
    created_at: ts(d.createdAt) ?? now,
    updated_at: ts(d.updatedAt) ?? now,
  };
}

export function rowToDraft(r: DraftRow): Draft {
  const now = new Date().toISOString();
  const draft: Draft = {
    id: r.id,
    title: str(r.title),
    hook: str(r.hook),
    caption: str(r.caption),
    hashtags: strArray(r.hashtags),
    outline: strArray(r.outline),
    notes: str(r.notes),
    stage: STAGE_IDS.includes(r.stage) ? r.stage : "idea",
    accountIds: strArray(r.account_ids),
    scheduledAt: ts(r.scheduled_at),
    media: media(r.media),
    results: results(r.results),
    createdAt: ts(r.created_at) ?? now,
    updatedAt: ts(r.updated_at) ?? now,
  };
  const ideaId = opt(r.idea_id);
  if (ideaId) draft.ideaId = ideaId;
  // Video Studio's fields. The board controller promises these survive every
  // save, so they survive the round trip too.
  const videoId = opt(r.video_id);
  if (videoId) draft.videoId = videoId;
  const hubIdeaId = opt(r.hub_idea_id);
  if (hubIdeaId) draft.hubIdeaId = hubIdeaId;
  if (r.recipe) draft.recipe = r.recipe;
  return draft;
}

// --- the one-time import ----------------------------------------------------

export interface ImportPlan {
  posts: PostRow[];
  drafts: DraftRow[];
  /** Personas the rows came from — reported, so a silent empty import is visible. */
  personas: number;
}

/**
 * Every post and draft in a saved board, as rows.
 *
 * Idempotent by construction: each row keeps the id it already had, so writing
 * the plan twice is an upsert onto the same primary keys and the second run
 * changes nothing (D5). Nothing is deleted from the blob here — the import is
 * verified live before the blob's copy is trimmed, and that is a separate
 * change.
 */
export function planImport(uid: string, board: Board): ImportPlan {
  const posts: PostRow[] = [];
  const drafts: DraftRow[] = [];
  const seenPosts = new Set<string>();
  const seenDrafts = new Set<string>();
  for (const p of board.personas ?? []) {
    if (!p?.id) continue;
    for (const post of p.posts ?? []) {
      // A blob written by an older build can carry the same post under two
      // personas; the unique index would reject the batch, so the duplicate is
      // dropped here where it can be counted instead.
      if (!post?.id || seenPosts.has(post.id)) continue;
      seenPosts.add(post.id);
      posts.push(postToRow(uid, p.id, post));
    }
    for (const d of p.drafts ?? []) {
      if (!d?.id || seenDrafts.has(d.id)) continue;
      seenDrafts.add(d.id);
      drafts.push(draftToRow(uid, p.id, d));
    }
  }
  return { posts, drafts, personas: (board.personas ?? []).length };
}

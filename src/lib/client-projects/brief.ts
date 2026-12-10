// ---------------------------------------------------------------------------
// What gets kept about a client's website, and nothing else.
//
// The owner's line was explicit: the project, the ORIGINAL prompt, an
// overview, and the reference pictures and videos they handed over. Not every
// conversation, not an asset manager. So this file is four fields and a list,
// and the rules that keep them honest:
//
//  - the original prompt is written ONCE. It is the brief the website was
//    agreed on; rewriting it later with a better-phrased version destroys the
//    only record of what was actually asked for. Later prompts are additions,
//    never replacements.
//  - the overview is derived-ish and may be improved, because "what it is for"
//    genuinely gets clearer as a site is built.
//  - where it lives is merged field by field, so a preview URL arriving from
//    Claude Code never wipes the repo Jarvis wrote an hour earlier.
//  - references are capped and deduped. A cap is what stops "preserve my
//    references" turning into a media library nobody asked for.
//
// Pure: the store calls these, the route calls the store, and the tests call
// these directly with no browser and no network.
// ---------------------------------------------------------------------------

import type { ProjectBrief, ProjectReference, ProjectWhere, WriteSource } from "@/lib/client-review/types";

export const MAX_PROMPT = 8_000;
export const MAX_OVERVIEW = 4_000;
/** Enough for the references of one website; past this the oldest fall off. */
export const MAX_REFERENCES = 60;
/** The inline preview the folder draws without fetching anything. */
export const MAX_THUMB_CHARS = 60_000;

const str = (v: unknown, max: number): string => (typeof v === "string" ? v.trim().slice(0, max) : "");

export function emptyBrief(at: string, source: WriteSource = "owner"): ProjectBrief {
  return { prompt: "", overview: "", where: {}, source, at };
}

/** The three addresses and two places a website can be, cleaned. */
export function cleanWhere(raw: unknown): ProjectWhere {
  const r = (raw ?? {}) as Record<string, unknown>;
  const out: ProjectWhere = {};
  const repo = str(r.repo, 140);
  // "owner/name", or a full GitHub URL reduced to it.
  const m = repo.match(/(?:github\.com[/:])?([\w.-]+\/[\w.-]+?)(?:\.git)?$/);
  if (m) out.repo = m[1];
  const path = str(r.path, 400);
  if (path) out.path = path;
  for (const k of ["previewUrl", "liveUrl"] as const) {
    const url = str(r[k], 500);
    if (/^https?:\/\//i.test(url) || url.startsWith("/")) out[k] = url;
  }
  return out;
}

/** Anything written here at all? An empty brief should not be saved. */
export function hasBrief(b: ProjectBrief | undefined): boolean {
  if (!b) return false;
  return Boolean(b.prompt || b.overview || Object.keys(b.where ?? {}).length);
}

export interface BriefInput {
  /** The owner's words that started this website. Kept as the original. */
  prompt?: unknown;
  /** What it is for, its purpose, its main features. */
  overview?: unknown;
  where?: unknown;
  /** The phrase that said this was a client project. */
  signal?: unknown;
  source?: WriteSource;
}

/**
 * Fold a write into the brief. The ORIGINAL prompt survives every later one:
 * a second prompt is appended under a rule, never written over the first.
 */
export function foldBrief(
  current: ProjectBrief | undefined,
  input: BriefInput,
  at = new Date().toISOString(),
): ProjectBrief {
  const source: WriteSource = input.source ?? current?.source ?? "owner";
  const base = current ?? emptyBrief(at, source);
  const prompt = str(input.prompt, MAX_PROMPT);
  const overview = str(input.overview, MAX_OVERVIEW);
  const where = { ...(base.where ?? {}), ...cleanWhere(input.where) };
  let kept = base.prompt;
  if (prompt && !kept) kept = prompt;
  else if (prompt && kept && !kept.includes(prompt)) {
    // Later words about the same website: added, so the first brief is still
    // readable as the first brief.
    kept = `${kept}\n\n--- later, ${at.slice(0, 10)} ---\n${prompt}`.slice(0, MAX_PROMPT);
  }
  return {
    ...base,
    prompt: kept,
    overview: overview || base.overview,
    where,
    signal: str(input.signal, 120) || base.signal,
    source,
    at,
    firstAt: base.firstAt ?? base.at ?? at,
  };
}

// --- references ------------------------------------------------------------

const IMAGE_MIME = /^image\/(png|jpeg|jpg|webp|gif|avif|heic|heif)$/i;
const VIDEO_MIME = /^video\/(mp4|quicktime|webm|x-m4v|x-matroska)$/i;

/** A reference's kind from its mime type, or "" when it is neither. */
export function kindOfMime(mime: unknown): "image" | "video" | "" {
  const m = typeof mime === "string" ? mime.split(";")[0].trim() : "";
  if (IMAGE_MIME.test(m)) return "image";
  if (VIDEO_MIME.test(m)) return "video";
  return "";
}

/** A file extension for the storage key, so a download opens in the right app. */
export function extOf(mime: string, name: string): string {
  const fromName = (name.match(/\.([a-z0-9]{2,5})$/i)?.[1] ?? "").toLowerCase();
  if (fromName) return fromName;
  const sub = mime.split("/")[1]?.split(";")[0] ?? "";
  if (sub === "quicktime") return "mov";
  if (sub === "jpeg") return "jpg";
  return sub.replace(/[^a-z0-9]/g, "") || "bin";
}

export interface ReferenceInput {
  id: string;
  kind: "image" | "video";
  name?: unknown;
  mime?: unknown;
  bytes?: unknown;
  key: string;
  thumb?: unknown;
  note?: unknown;
  source?: WriteSource;
}

export function newReference(input: ReferenceInput, at = new Date().toISOString()): ProjectReference {
  const thumb = typeof input.thumb === "string" && input.thumb.startsWith("data:image/") ? input.thumb : "";
  return {
    id: input.id,
    kind: input.kind,
    name: str(input.name, 160) || (input.kind === "video" ? "Reference clip" : "Reference picture"),
    mime: str(input.mime, 100),
    bytes: typeof input.bytes === "number" && input.bytes > 0 ? Math.round(input.bytes) : 0,
    key: input.key,
    ...(thumb && thumb.length <= MAX_THUMB_CHARS ? { thumb } : {}),
    ...(str(input.note, 400) ? { note: str(input.note, 400) } : {}),
    source: input.source ?? "owner",
    at,
  };
}

/**
 * Add references, newest last, without duplicating one that is already there.
 *
 * Two references are the same when they are the same bytes under the same
 * name — which is what happens when the owner re-sends the same screenshot in
 * a follow-up message, or when a build is handed over twice.
 */
export function addReferences(
  current: readonly ProjectReference[] | undefined,
  incoming: readonly ProjectReference[],
): { references: ProjectReference[]; added: number; dropped: number } {
  const out = [...(current ?? [])];
  let added = 0;
  for (const r of incoming) {
    const same = out.find((x) => x.name === r.name && x.bytes === r.bytes && x.kind === r.kind && x.bytes > 0);
    if (same) continue;
    out.push(r);
    added++;
  }
  const dropped = Math.max(0, out.length - MAX_REFERENCES);
  return { references: dropped ? out.slice(dropped) : out, added, dropped };
}

export function removeReference(
  current: readonly ProjectReference[] | undefined,
  id: string,
): { references: ProjectReference[]; removed: ProjectReference | null } {
  const list = [...(current ?? [])];
  const i = list.findIndex((r) => r.id === id);
  if (i < 0) return { references: list, removed: null };
  const [removed] = list.splice(i, 1);
  return { references: list, removed };
}

// --- reading it back -------------------------------------------------------

/**
 * The project, in the words a model (or the owner) needs to pick it up again.
 *
 * This is the answer to "if I later open that project through Jarvis, it
 * should know which client it belongs to and understand the original project
 * idea". A payload would make a model narrate fields; a briefing makes it
 * answer — the same reasoning as clientBrief in ../client-folder/folder.ts.
 */
export function projectIdea(input: {
  name: string;
  clientName: string;
  brief?: ProjectBrief;
  references?: readonly ProjectReference[];
}): string {
  const { brief } = input;
  const lines: string[] = [];
  lines.push(`# ${input.name || "This website"}`);
  lines.push(input.clientName ? `Built for ${input.clientName} — a client project.` : "The owner's own project.");
  if (brief?.overview) lines.push("", "## What it is for", brief.overview);
  if (brief?.prompt) lines.push("", "## The original brief, in their words", brief.prompt);
  const w = brief?.where ?? {};
  const where = [
    w.repo ? `code in ${w.repo}` : "",
    w.path ? `on the PC at ${w.path}` : "",
    w.previewUrl ? `preview at ${w.previewUrl}` : "",
    w.liveUrl ? `live at ${w.liveUrl}` : "",
  ].filter(Boolean);
  if (where.length) lines.push("", "## Where it lives", `- ${where.join(" · ")}`);
  const refs = input.references ?? [];
  if (refs.length) {
    lines.push("", `## References they gave (${refs.length})`);
    for (const r of refs.slice(-20)) {
      lines.push(`- ${r.kind === "video" ? "Clip" : "Picture"}: ${r.name}${r.note ? ` — ${r.note}` : ""} (id ${r.id})`);
    }
  }
  return lines.join("\n").slice(0, 6_000);
}

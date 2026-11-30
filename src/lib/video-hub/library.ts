// ---------------------------------------------------------------------------
// The Video Library: one record per video, filed by itself.
//
// Content type comes from the workflow that made it, channel from the idea or
// plan it was made for, and publishing status from that plan. Nothing here is
// typed in twice; the owner's own edits (name, channel, type, tags) win.
// ---------------------------------------------------------------------------

import type { GalleryItem } from "@/lib/studio/gallery";
import type { Account, Board, Draft, Persona } from "@/lib/social-personas/types";
import { itemById, itemByLabel } from "./catalog";
import { planStatusLabel, planStatusOf, type PlanStatus } from "./plan";
import type { ImportedItem, Recipe, VideoRecord } from "./types";

export function contentTypeOf(recipe: Recipe, imported: ImportedItem[] = []): string {
  const wf = recipe.workflow ? itemById(recipe.workflow, imported) : undefined;
  if (wf) return wf.group;
  const skill = recipe.skills.map((s) => itemById(s, imported)).find(Boolean);
  return skill ? skill.group : "Unsorted";
}

/** A finished Studio render, as a library record. */
export function recordFromGallery(
  item: GalleryItem,
  ctx: { recipe?: Recipe; channelId?: string | null; draftId?: string; ideaId?: string; source?: VideoRecord["source"] } = {},
): VideoRecord {
  const labelled = item.workflows.map(itemByLabel).filter((x): x is NonNullable<typeof x> => Boolean(x));
  const recipe: Recipe = ctx.recipe ?? {
    ...(labelled.find((i) => i.system === "workflow") ? { workflow: labelled.find((i) => i.system === "workflow")!.id } : {}),
    skills: labelled.filter((i) => i.system === "skill").map((i) => i.id),
  };
  return {
    id: item.id,
    title: item.title || "Untitled",
    contentType: contentTypeOf(recipe),
    recipe,
    channelId: ctx.channelId ?? null,
    ...(ctx.draftId ? { draftId: ctx.draftId } : {}),
    ...(ctx.ideaId ? { ideaId: ctx.ideaId } : {}),
    prompt: item.prompt.slice(0, 4000),
    spec: item.spec.slice(0, 300),
    source: ctx.source ?? "studio",
    createdAt: item.createdAt,
    mime: item.mime,
    bytes: item.bytes,
    tags: [],
  };
}

export type PublishState = "unplanned" | PlanStatus;

export interface VideoView {
  video: VideoRecord;
  persona: Persona | null;
  draft: Draft | null;
  accounts: Account[];
  state: PublishState;
  stateLabel: string;
  links: string[];
}

export function videoViews(videos: VideoRecord[], board: Board): VideoView[] {
  const byVideo = new Map<string, { p: Persona; d: Draft }>();
  for (const p of board.personas) {
    for (const d of p.drafts) {
      for (const k of [d.videoId, d.media ? `key:${d.media.key}` : undefined]) {
        // The one furthest along wins: a published draft says more than a twin still in planning.
        if (k && (!byVideo.has(k) || rank(d) > rank(byVideo.get(k)!.d))) byVideo.set(k, { p, d });
      }
    }
  }
  return videos.map((video) => {
    const hit = byVideo.get(video.id) ?? (video.mediaKey ? byVideo.get(`key:${video.mediaKey}`) : undefined);
    const persona = hit?.p ?? board.personas.find((p) => p.id === video.channelId) ?? null;
    const state: PublishState = hit ? planStatusOf(hit.d) : "unplanned";
    return {
      video,
      persona,
      draft: hit?.d ?? null,
      accounts: hit ? hit.p.accounts.filter((a) => hit.d.accountIds.includes(a.id)) : [],
      state,
      stateLabel: state === "unplanned" ? "Not planned" : planStatusLabel(state),
      links: hit ? hit.d.results.map((r) => r.url).filter((u): u is string => Boolean(u)) : [],
    };
  });
}

const rank = (d: Draft) => ({ idea: 0, script: 1, film: 2, edit: 3, ready: 4, scheduled: 5, posted: 6 })[d.stage];

export interface LibraryFilter {
  q: string;
  type: string | "all";
  channelId: string | "all" | "none";
  accountId: string | "all";
  state: PublishState | "all";
  source: VideoRecord["source"] | "all";
  sort: "newest" | "oldest" | "name";
}

export const NO_FILTER: LibraryFilter = { q: "", type: "all", channelId: "all", accountId: "all", state: "all", source: "all", sort: "newest" };

export function filterLibrary(views: VideoView[], f: LibraryFilter): VideoView[] {
  const q = f.q.trim().toLowerCase();
  const out = views.filter((v) => {
    if (f.type !== "all" && v.video.contentType !== f.type) return false;
    if (f.channelId === "none" ? v.persona : f.channelId !== "all" && v.persona?.id !== f.channelId) return false;
    if (f.accountId !== "all" && !v.accounts.some((a) => a.id === f.accountId)) return false;
    if (f.state !== "all" && v.state !== f.state) return false;
    if (f.source !== "all" ? v.video.source !== f.source : v.video.source === "test") return false;
    if (!q) return true;
    const names = [v.video.recipe.workflow, v.video.recipe.style, ...v.video.recipe.skills].map((id) => (id ? (itemById(id)?.name ?? "") : ""));
    return `${v.video.title} ${v.video.contentType} ${v.persona?.name ?? ""} ${v.video.prompt} ${v.video.tags.join(" ")} ${names.join(" ")}`.toLowerCase().includes(q);
  });
  return out.sort((a, b) =>
    f.sort === "name" ? a.video.title.localeCompare(b.video.title) : f.sort === "oldest" ? a.video.createdAt.localeCompare(b.video.createdAt) : b.video.createdAt.localeCompare(a.video.createdAt),
  );
}

export function cleanVideoPatch(raw: Record<string, unknown>): Partial<VideoRecord> {
  const out: Partial<VideoRecord> = {};
  if (typeof raw.title === "string" && raw.title.trim()) out.title = raw.title.trim().slice(0, 120);
  if (typeof raw.contentType === "string" && raw.contentType.trim()) out.contentType = raw.contentType.trim().slice(0, 60);
  if (raw.channelId === null || typeof raw.channelId === "string") out.channelId = (raw.channelId as string | null) || null;
  if (Array.isArray(raw.tags)) out.tags = [...new Set(raw.tags.map((t) => String(t).trim().toLowerCase().slice(0, 30)).filter(Boolean))].slice(0, 12);
  if (typeof raw.draftId === "string") out.draftId = raw.draftId.slice(0, 60);
  return out;
}

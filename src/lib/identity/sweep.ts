// ---------------------------------------------------------------------------
// The back catalogue — looking through photos ALREADY in the library for
// someone who has only just been enrolled.
//
// Enrolling someone (lib/identity/enroll) makes Camera Autopilot look for them
// in every NEW photo. It cannot do anything about the pictures already filed:
// those were triaged when nobody knew that face, so photos of the owner's son
// sit in Unsorted under a name nobody gave them. This is the catch-up.
//
// Three rules shape it:
//
// 1. IT COSTS MONEY, so it never runs by itself. Every entry point says how
//    many photos and that it is one AI look each, and the owner starts it.
// 2. IT REMEMBERS WHAT IT CHECKED (`identity-swept:v1`), per person, so a
//    second run is about the photos that arrived since — not the same bill
//    again.
// 3. IT DOES NOT MOVE ANYTHING. A match tags the picture with the person's
//    identity, which is what makes it findable everywhere; re-filing hundreds
//    of photos into folders is a far bigger, harder-to-undo action and is the
//    owner's to ask for separately.
//
// Pure here — no storage, no window, no fetch — so the ranking and the
// thresholds can be tested. The runner lives in ./sweepRun.
// ---------------------------------------------------------------------------

import type { Folder, Item, RecallData } from "@/lib/recall/types";
import { personTag } from "./tags";

/** Photos sent to the model in one call. Six keeps each answer short and cheap. */
export const SWEEP_BATCH = 6;
/** Most ids remembered per person, so the "already checked" list cannot grow forever. */
export const SWEPT_CAP = 5000;
export const SWEPT_KEY = "identity-swept:v1";

export interface SweptAtRest {
  v: 1;
  /** identity id → item ids already looked at for that person. */
  by: Record<string, string[]>;
}

/** A photo worth looking at, with why it is worth looking at first. */
export interface SweepItem {
  id: string;
  title: string;
  /** The small square already on the item — fine for the result list, NOT for matching. */
  thumb?: string;
  /** The stored original. Matching needs this; without it the photo cannot be checked here. */
  fileId?: string;
  folderPath: string;
  /** It is in Unsorted: the camera roll could not say who was in it. */
  inUnsorted: boolean;
  /**
   * What gets looked at first. 0 = in Unsorted with nobody named in it, which
   * is exactly what a photo of an unenrolled person looks like; 1 = nobody
   * named, elsewhere in the library; 2 = somebody else is named in it.
   */
  rank: 0 | 1 | 2;
}

/** The ids under the camera-roll root, including the root itself. */
export function photoFolderIds(folders: Folder[]): Set<string> {
  const root = folders.find((f) => f.role === "photos");
  if (!root) return new Set();
  const out = new Set([root.id]);
  // Walk down until nothing new is added; folder trees here are shallow.
  for (let pass = 0; pass < 32; pass++) {
    let grew = false;
    for (const f of folders) if (f.parentId && out.has(f.parentId) && !out.has(f.id)) (out.add(f.id), (grew = true));
    if (!grew) break;
  }
  return out;
}

function pathOf(folders: Folder[], id: string | null): string {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const parts: string[] = [];
  let cur = id ? byId.get(id) : undefined;
  const seen = new Set<string>();
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id);
    parts.unshift(cur.name);
    cur = cur.parentId ? byId.get(cur.parentId) : undefined;
  }
  return parts.join(" › ") || "Inbox";
}

function isUnsorted(path: string): boolean {
  return /(^|› )Unsorted$/.test(path);
}

/**
 * Photos in the library that have never been checked for this person, best
 * first: the ones nobody was named in, then the ones with no identity at all,
 * then everything else. A picture already tagged as them is never a candidate,
 * and neither is one whose original this device no longer holds — matching a
 * face needs the real picture, not the 180px square on the card.
 */
export function sweepCandidates(data: RecallData, identityId: string, swept: string[] = []): SweepItem[] {
  const folders = data.folders ?? [];
  const inPhotos = photoFolderIds(folders);
  const done = new Set(swept);
  const out: SweepItem[] = [];
  for (const it of data.items ?? []) {
    if (it.kind !== "image" || !it.folderId || !inPhotos.has(it.folderId)) continue;
    if (it.identityIds?.includes(identityId)) continue;
    if (done.has(it.id)) continue;
    const folderPath = pathOf(folders, it.folderId);
    const named = Boolean(it.identityIds?.length);
    const inUnsorted = isUnsorted(folderPath);
    const rank: SweepItem["rank"] = named ? 2 : inUnsorted ? 0 : 1;
    out.push({
      id: it.id,
      title: it.title,
      thumb: it.attachment?.url ?? undefined,
      fileId: it.attachment?.fileId ?? undefined,
      folderPath,
      inUnsorted,
      rank,
    });
  }
  return out.sort((a, b) => a.rank - b.rank || a.title.localeCompare(b.title));
}

export interface SweepCounts {
  /** Everything never checked for them. */
  total: number;
  /** Of those, the ones sitting in Unsorted — where the camera roll gave up. */
  unsorted: number;
  /** Of those, the ones whose original is not on this device and cannot be checked here. */
  unreadable: number;
  /** What a run would actually look at. */
  checkable: number;
}

export function sweepCounts(items: SweepItem[]): SweepCounts {
  const unreadable = items.filter((i) => !i.fileId).length;
  return {
    total: items.length,
    unsorted: items.filter((i) => i.inUnsorted).length,
    unreadable,
    checkable: items.length - unreadable,
  };
}

/** One photo's verdict. */
export interface SweepHit {
  id: string;
  /** 0-1: how sure the model is that this person is in the picture. */
  confidence: number;
  why: string;
}

export interface SweepSplit {
  /** Sure enough to tag without asking. */
  sure: SweepHit[];
  /** Worth showing, not worth assuming. */
  maybe: SweepHit[];
  /** Looked at, not them. */
  missed: number;
}

/**
 * Sort the verdicts by the owner's OWN thresholds — the same two numbers
 * Camera Autopilot files by, so the back catalogue and the camera roll never
 * disagree about how sure is sure.
 */
export function splitSweep(hits: SweepHit[], autoAssign: number, suggestFloor: number): SweepSplit {
  const out: SweepSplit = { sure: [], maybe: [], missed: 0 };
  for (const h of hits) {
    if (h.confidence >= autoAssign) out.sure.push(h);
    else if (h.confidence >= suggestFloor) out.maybe.push(h);
    else out.missed++;
  }
  out.sure.sort((a, b) => b.confidence - a.confidence);
  out.maybe.sort((a, b) => b.confidence - a.confidence);
  return out;
}

/** What tagging one picture as this person changes on the item. */
export function tagPatch(item: Item, identityId: string, name: string): Partial<Item> {
  const tag = personTag(name);
  return {
    identityIds: [...new Set([...(item.identityIds ?? []), identityId])],
    tags: tag ? [...new Set([...(item.tags ?? []), tag])] : item.tags,
  };
}

/** Remember what was looked at, newest kept, so a second run is only the new photos. */
export function rememberSwept(at: SweptAtRest | null, identityId: string, ids: string[]): SweptAtRest {
  const by = { ...(at?.by ?? {}) };
  by[identityId] = [...new Set([...(by[identityId] ?? []), ...ids])].slice(-SWEPT_CAP);
  return { v: 1, by };
}

/** Forget what was checked for someone — after new reference photos, say. */
export function forgetSwept(at: SweptAtRest | null, identityId: string): SweptAtRest {
  const by = { ...(at?.by ?? {}) };
  delete by[identityId];
  return { v: 1, by };
}

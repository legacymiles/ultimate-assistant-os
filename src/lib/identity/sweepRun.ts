"use client";

// ---------------------------------------------------------------------------
// Running a back-catalogue sweep (rules in ./sweep).
//
// Reads each photo's ORIGINAL out of this device's storage, not the 180px
// square on the card: that thumbnail is a centre crop at quality 0.62, which
// is below the size a model can tell two relatives apart at — and a face at
// the edge of the frame is not in it at all. So a sweep only covers photos
// whose pixels this browser still holds, and says plainly how many that is.
//
// Six photos per call, one call at a time. Slower than the import pipeline's
// three-at-once on purpose: this is a long run the owner is watching and
// paying for, it must stop the moment they say stop, and a rate limit halfway
// through would throw away work already paid for.
// ---------------------------------------------------------------------------

import { loadLocal, saveSynced } from "@/lib/sync/appState";
import type { Item } from "@/lib/recall/types";
import { cachedFaces } from "./faces";
import { getFaceSettings } from "./settings";
import {
  rememberSwept,
  splitSweep,
  SWEEP_BATCH,
  SWEPT_KEY,
  sweepCandidates,
  sweepCounts,
  tagPatch,
  type SweepCounts,
  type SweepHit,
  type SweepItem,
  type SweepSplit,
  type SweptAtRest,
} from "./sweep";

export function loadSwept(): SweptAtRest | null {
  return loadLocal<SweptAtRest | null>(SWEPT_KEY, null);
}

export function sweptFor(identityId: string): string[] {
  return loadSwept()?.by?.[identityId] ?? [];
}

const NOTHING: SweepCounts = { total: 0, unsorted: 0, unreadable: 0, checkable: 0 };

/** What a sweep for this person would cover right now. */
export async function sweepPlan(identityId: string): Promise<{ items: SweepItem[]; counts: SweepCounts }> {
  if (typeof window === "undefined") return { items: [], counts: NOTHING };
  try {
    // Imported lazily: the Images library is a big module, and most pages that
    // show the face screens never need it.
    const { getData } = await import("@/lib/recall/store");
    const items = sweepCandidates(getData(), identityId, sweptFor(identityId));
    return { items, counts: sweepCounts(items) };
  } catch {
    return { items: [], counts: NOTHING };
  }
}

export interface SweepProgress {
  done: number;
  total: number;
  /** Matches found so far, sure and maybe together. */
  found: number;
}

export interface SweepResult {
  split: SweepSplit;
  /** Every photo actually looked at, by id. */
  looked: string[];
  /** False when no AI provider is configured. */
  available: boolean;
  error?: string;
  stopped: boolean;
}

async function pictureFor(item: SweepItem): Promise<string | null> {
  if (!item.fileId) return null;
  try {
    const [{ getFile }, { toAnalysisDataUrl }] = await Promise.all([
      import("@/lib/recall/files"),
      import("@/lib/recall/photos/vision"),
    ]);
    const blob = await getFile(item.fileId);
    if (!blob) return null;
    return await toAnalysisDataUrl(blob, 720);
  } catch {
    return null;
  }
}

/**
 * Look through the library for one person. Stops the moment `signal` aborts,
 * keeping everything found and looked at up to that point — a stopped sweep
 * is a shorter sweep, never a wasted one.
 */
export async function runSweep(args: {
  identityId: string;
  name: string;
  items: SweepItem[];
  identifiers?: string[];
  onProgress?: (p: SweepProgress) => void;
  signal?: AbortSignal;
}): Promise<SweepResult> {
  const { identityId, name, items, identifiers = [], onProgress, signal } = args;
  // Templates live in memory and are built by syncIdentity. A page opened
  // straight onto Photos may not have run one yet, and a sweep that gave up
  // with "no reference faces" on a person the owner can see enrolled would be
  // a lie about their own data — so build them before deciding that.
  let faces = cachedFaces(identityId);
  if (!faces.length) {
    const { syncIdentity, readProfiles } = await import("./sync");
    await syncIdentity(await readProfiles()).catch(() => undefined);
    faces = cachedFaces(identityId);
  }
  const settings = await getFaceSettings();
  const usable = items.filter((i) => i.fileId);
  const hits: SweepHit[] = [];
  const looked: string[] = [];
  let available = true;
  let error: string | undefined;

  if (!faces.length) {
    return { split: splitSweep([], settings.autoAssign, settings.suggestFloor), looked: [], available: false, stopped: false, error: `There are no reference faces for ${name} on this device yet.` };
  }

  for (let i = 0; i < usable.length; i += SWEEP_BATCH) {
    if (signal?.aborted) break;
    const batch = usable.slice(i, i + SWEEP_BATCH);
    const pictures: { id: string; url: string }[] = [];
    for (const it of batch) {
      const url = await pictureFor(it);
      if (url) pictures.push({ id: it.id, url });
      // A photo whose bytes have gone counts as looked at: there is nothing
      // more this device can ever do with it, and re-offering it every run
      // would make the count never go down.
      else looked.push(it.id);
    }
    if (!pictures.length) {
      onProgress?.({ done: Math.min(i + SWEEP_BATCH, usable.length), total: usable.length, found: hits.length });
      continue;
    }
    try {
      const res = await fetch("/api/identity/face-sweep", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, faces, identifiers, photos: pictures }),
        signal,
      });
      const j = (await res.json().catch(() => ({}))) as { hits?: SweepHit[]; available?: boolean; error?: string };
      if (j.available === false) {
        available = false;
        error = j.error ?? "No AI model is set up, so the library can't be searched.";
        break;
      }
      for (const h of j.hits ?? []) if (h?.id) hits.push(h);
      for (const p of pictures) looked.push(p.id);
    } catch (err) {
      if (signal?.aborted) break;
      error = err instanceof Error ? err.message : "A batch could not be checked.";
      break;
    }
    onProgress?.({ done: Math.min(i + SWEEP_BATCH, usable.length), total: usable.length, found: hits.length });
  }

  // Remember what was looked at even on a stop or an error, so the bill is
  // never paid twice for the same picture.
  if (looked.length) saveSynced(SWEPT_KEY, rememberSwept(loadSwept(), identityId, looked));

  return {
    split: splitSweep(hits, settings.autoAssign, settings.suggestFloor),
    looked,
    available,
    error,
    stopped: Boolean(signal?.aborted),
  };
}

/** Tag the pictures the owner confirmed. Nothing is moved; nothing is re-filed. */
export async function tagSwept(ids: string[], identityId: string, name: string): Promise<number> {
  if (!ids.length) return 0;
  const { getData, updateItem } = await import("@/lib/recall/store");
  const byId = new Map(getData().items.map((i: Item) => [i.id, i]));
  let n = 0;
  for (const id of ids) {
    const item = byId.get(id);
    if (!item) continue;
    updateItem(id, tagPatch(item, identityId, name));
    n++;
  }
  return n;
}

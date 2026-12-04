"use client";

// ---------------------------------------------------------------------------
// Reading occasions off photos, six at a time.
//
// The same shape as the face sweep (lib/identity/sweepRun) and for the same
// reasons: one call at a time so a rate limit halfway through does not throw
// away work already paid for, a Stop that keeps what it found, and the
// ORIGINAL pixels rather than the 180px card thumbnail — a centre crop at
// quality 0.62 loses the decorations round the edge of the frame, which are
// exactly what says "Thanksgiving".
//
// Every read is reported the moment it lands, so the feed on screen is the
// work itself rather than a bar pretending to be it.
// ---------------------------------------------------------------------------

import type { Item } from "@/lib/recall/types";
import { loadLocal, saveLocal } from "@/lib/sync/appState";
import { getFile } from "@/lib/recall/files";
import { occasionCards, type CardPerson } from "./occasionMemory";
import { toAnalysisDataUrl } from "./vision";
import { asTag, type Occasion } from "./occasions";

/** Photos per call. Matches MAX_PHOTOS in the route. */
export const READ_BATCH = 6;

export interface OccasionRead {
  id: string;
  /** Occasion tags proposed for this photo. Empty means "not an occasion". */
  occasions: string[];
  why: string;
  confidence: number;
}

export interface ReadProgress {
  done: number;
  total: number;
  found: number;
}

export interface ReadResult {
  available: boolean;
  reads: OccasionRead[];
  stopped: boolean;
  error?: string;
}

/** Photos worth asking about: images this device still holds the pixels for. */
export function readable(items: Item[]): Item[] {
  return items.filter((i) => i.kind === "image" && i.attachment?.fileId);
}

async function pictureFor(item: Item): Promise<string | null> {
  const fileId = item.attachment?.fileId;
  if (!fileId) return null;
  try {
    const blob = await getFile(fileId);
    if (!blob) return null;
    return await toAnalysisDataUrl(blob, 720);
  } catch {
    return null;
  }
}

export async function runOccasions({
  items,
  vocab,
  people,
  onRead,
  onProgress,
  signal,
}: {
  items: Item[];
  vocab: Occasion[];
  people: string[];
  /** Called once per photo, as its answer lands. */
  onRead?: (read: OccasionRead, item: Item) => void;
  onProgress?: (p: ReadProgress) => void;
  signal?: AbortSignal;
}): Promise<ReadResult> {
  const out: ReadResult = { available: true, reads: [], stopped: false };
  const todo = readable(items);
  const total = todo.length;
  let done = 0;
  let found = 0;
  onProgress?.({ done, total, found });

  const words = vocab.map((o) => o.id);

  for (let i = 0; i < todo.length; i += READ_BATCH) {
    if (signal?.aborted) {
      out.stopped = true;
      break;
    }
    const slice = todo.slice(i, i + READ_BATCH);
    const shots: { id: string; url: string }[] = [];
    for (const it of slice) {
      const url = await pictureFor(it);
      if (url) shots.push({ id: it.id, url });
    }
    // Nothing in this batch could be opened on this device: count them as
    // looked at rather than retrying pixels that are not here.
    if (!shots.length) {
      done += slice.length;
      onProgress?.({ done, total, found });
      continue;
    }

    try {
      const r = await fetch("/api/photos/occasions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ photos: shots, vocabulary: words, people }),
        signal,
      });
      const j = (await r.json().catch(() => ({}))) as { available?: boolean; reads?: OccasionRead[]; error?: string };
      if (j.available === false) {
        out.available = false;
        out.error = "No AI key is set, so nothing can be read. Pick the tags by hand instead.";
        break;
      }
      if (j.error) out.error = j.error;
      for (const read of j.reads ?? []) {
        const item = slice.find((s) => s.id === read.id);
        if (!item) continue;
        const clean: OccasionRead = { ...read, occasions: read.occasions.map(asTag).filter(Boolean) };
        out.reads.push(clean);
        if (clean.occasions.length) found++;
        onRead?.(clean, item);
      }
    } catch (err) {
      if (signal?.aborted) {
        out.stopped = true;
        break;
      }
      out.error = err instanceof Error ? err.message : "The look failed.";
      break;
    }

    done += slice.length;
    onProgress?.({ done, total, found });
  }

  return out;
}

// ---------------------------------------------------------------------------
// Telling Jarvis what the library holds (see ./occasionMemory for the cards).
// ---------------------------------------------------------------------------

const SENT_KEY = "photo-occasions-sent:v1";

function hash(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

/**
 * Push the occasion index to Jarvis Memory when it has actually changed.
 *
 * Nothing here is a picture: counts, dates and names only. Unchanged since the
 * last push costs one string comparison and no request, because this runs
 * whenever the Photos board mounts.
 */
export async function syncOccasionMemory(items: Item[], vocab: Occasion[], people: CardPerson[]): Promise<boolean> {
  if (typeof window === "undefined") return false;
  const cards = occasionCards(items, vocab, people).map((c) => ({ ...c, hash: hash(c.title + c.content) }));
  const sig = hash(cards.map((c) => c.externalId + c.hash).join("|"));
  if (loadLocal<string>(SENT_KEY, "") === sig) return false;
  try {
    const r = await fetch("/api/photos/memory", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cards }),
    });
    const j = (await r.json().catch(() => ({}))) as { available?: boolean };
    // Only a push that landed is remembered, so a signed-out device retries.
    if (r.ok && j.available) saveLocal(SENT_KEY, sig);
    return Boolean(j.available);
  } catch {
    return false;
  }
}

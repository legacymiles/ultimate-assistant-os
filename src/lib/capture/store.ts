// ---------------------------------------------------------------------------
// The pending store — what the popup is showing, in the browser.
//
// One key in `app_state`, so a capture noticed on the laptop is still waiting
// on the phone. Small by design: a batch is a question, not a record, and
// anything the owner answers leaves immediately.
// ---------------------------------------------------------------------------

import { loadLocal, saveSynced } from "@/lib/sync/appState";
import { CAPTURE_KEY, emptyCaptureStore, type CaptureBatch, type CaptureStore } from "./types";

/** Refs are remembered for this many entries, which is weeks of conversations. */
const MAX_SEEN = 200;

export function loadCapture(): CaptureStore {
  const raw = loadLocal<CaptureStore>(CAPTURE_KEY, emptyCaptureStore());
  return {
    version: 1,
    pending: Array.isArray(raw?.pending) ? raw.pending : [],
    seen: Array.isArray(raw?.seen) ? raw.seen : [],
  };
}

export function saveCapture(store: CaptureStore): void {
  saveSynced(CAPTURE_KEY, store);
}

/**
 * Queue a batch.
 *
 * A batch with no facts is never queued — the popup exists to ask a question,
 * and an empty popup teaches the owner that opening it is a waste of time.
 * Its ref is still recorded, so the same conversation is not re-read.
 */
export function queueBatch(store: CaptureStore, batch: CaptureBatch): CaptureStore {
  const ref = batch.source.ref;
  const seen = ref ? [ref, ...store.seen.filter((s) => s !== ref)].slice(0, MAX_SEEN) : store.seen;
  if (!batch.facts.length) return { ...store, seen };

  // Same ref replaces, rather than stacking: re-reading a conversation that
  // gained a turn should refresh the question, not ask it twice.
  const pending = [batch, ...store.pending.filter((b) => !ref || b.source.ref !== ref)].slice(0, 12);
  return { ...store, pending, seen };
}

export function alreadySeen(store: CaptureStore, ref: string): boolean {
  return Boolean(ref) && store.seen.includes(ref);
}

/** Drop a batch once it has been answered, accepted or dismissed. */
export function closeBatch(store: CaptureStore, batchId: string): CaptureStore {
  return { ...store, pending: store.pending.filter((b) => b.id !== batchId) };
}

/** The batch to show now: oldest first, so nothing waits behind a new arrival. */
export function nextBatch(store: CaptureStore): CaptureBatch | null {
  if (!store.pending.length) return null;
  return [...store.pending].sort((a, b) => a.at.localeCompare(b.at))[0];
}

/** Merge batches drained from the server inbox, skipping any already answered. */
export function mergeInbox(store: CaptureStore, batches: CaptureBatch[]): CaptureStore {
  return batches.reduce((acc, batch) => {
    if (batch.source.ref && alreadySeen(acc, batch.source.ref)) return acc;
    return queueBatch(acc, batch);
  }, store);
}

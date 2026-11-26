import { scopedKey } from "@/lib/sync/identity";

// ---------------------------------------------------------------------------
// The offload ledger.
//
// Offloading is the one operation here that DELETES something — the device's
// only copy of a photo — so it is the one operation that has to be able to
// answer "what happened to my picture?" months later, from the device it
// happened on, without Drive or a network.
//
// So every freed file writes a line: what it was, which Drive file holds it
// now, how many bytes came back, and when. A failure writes a line too, with
// why, because "it skipped 200 photos every night and never said" is the
// failure mode that makes you run out of space all over again.
//
// Newest first, capped, and scoped to the signed-in account like every other
// key in the hub (lib/sync/identity.ts).
// ---------------------------------------------------------------------------

const KEY = "dashboard-drive-offload-log:v1";

/** Enough to cover months of nightly runs; a line is well under 200 bytes. */
export const MAX_ENTRIES = 1000;

export interface OffloadLogEntry {
  at: string;
  /** The Recall item the file belonged to. */
  itemId: string;
  title: string;
  /** Bytes that left this device (0 when the attempt failed). */
  bytes: number;
  driveFileId?: string;
  driveUrl?: string;
  /** Which Google account holds it now. */
  account?: string;
  outcome: "freed" | "restored" | "skipped" | "failed";
  /** Why, for anything that is not "freed". */
  reason?: string;
}

export function readOffloadLog(): OffloadLogEntry[] {
  try {
    const raw = localStorage.getItem(scopedKey(KEY));
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? (parsed as OffloadLogEntry[]) : [];
  } catch {
    return [];
  }
}

/** Append lines, newest first. Never throws — a lost log must not lose a photo. */
export function appendOffloadLog(entries: readonly OffloadLogEntry[]): OffloadLogEntry[] {
  if (!entries.length) return readOffloadLog();
  const next = [...entries, ...readOffloadLog()].slice(0, MAX_ENTRIES);
  try {
    localStorage.setItem(scopedKey(KEY), JSON.stringify(next));
  } catch {
    // Ironic, but possible: the log itself cannot be written because storage
    // is full. The offload still happened and Drive still holds the file.
  }
  return next;
}

/** Totals for the card: how much has been moved off this device, and when last. */
export function offloadTotals(log: readonly OffloadLogEntry[] = readOffloadLog()): {
  freed: number;
  bytes: number;
  failed: number;
  last: string | null;
} {
  let freed = 0;
  let bytes = 0;
  let failed = 0;
  for (const e of log) {
    if (e.outcome === "freed") {
      freed++;
      bytes += e.bytes;
    } else if (e.outcome === "failed") {
      failed++;
    }
  }
  return { freed, bytes, failed, last: log[0]?.at ?? null };
}

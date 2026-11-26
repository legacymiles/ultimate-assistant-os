import type { Folder, Item } from "@/lib/recall/types";
import { allFileIds, deleteFile, getFile, putFile } from "@/lib/recall/files";
import { downloadEntry, headEntry, listAppEntries } from "./driveApi";
import { APP_VALUE, buildPlan, type DriveEntry } from "./plan";
import { appendOffloadLog, type OffloadLogEntry } from "./offloadLog";

// ---------------------------------------------------------------------------
// Running out of space, and not running out of it again.
//
// The Drive link used to be a pure BACKUP: every photo was copied up and every
// photo also stayed here, so this browser's storage only ever went one way. A
// phone camera roll filled it, writes started failing, and the only fix was
// deleting things by hand. That is the bug this file exists for.
//
// Offloading is that backup plus one more step, and the ORDER is the whole
// safety argument:
//
//   1. The backup has already uploaded the file. Nothing is uploaded here.
//   2. We ask DRIVE what it is holding - its real size, and that it is not in
//      the trash. Not our record of the upload: the file itself (headEntry).
//   3. Only if Drive's size matches the bytes this device holds is the local
//      copy deleted - and even then the item keeps its thumbnail, its Drive
//      file id and a link, so the photo is still in the library and still
//      openable.
//   4. Every one of those is written to the ledger (offloadLog.ts) - freed or
//      not - with the reason.
//
// Anything that does not clear step 2 or 3 is SKIPPED and stays on the device.
// Filling up is an inconvenience; a silently deleted photo is not.
// ---------------------------------------------------------------------------

/** Below this share of the browser's quota, nothing is offloaded at all. */
export const DEFAULT_START_AT = 0.6;
/** Offloading stops as soon as use is back under this. */
export const DEFAULT_STOP_AT = 0.4;

export interface StorageUse {
  usage: number;
  quota: number;
  /** 0-1. A quota of 0 reports 0, so nothing ever triggers on a guess. */
  ratio: number;
}

/** What this browser says it is using. Null where the API does not exist. */
export async function storageUse(): Promise<StorageUse | null> {
  if (typeof navigator === "undefined" || !navigator.storage?.estimate) return null;
  try {
    const { usage = 0, quota = 0 } = await navigator.storage.estimate();
    return { usage, quota, ratio: quota > 0 ? usage / quota : 0 };
  } catch {
    return null;
  }
}

export interface OffloadCandidate {
  itemId: string;
  title: string;
  fileId: string;
  /** What the item records the file's size as. Drive is asked to confirm it. */
  size: number;
  driveFileId: string;
  /** True when the item keeps a visible thumbnail after the original goes. */
  hasPreview: boolean;
}

export interface OffloadPlan {
  /** In the order they should be freed. */
  candidates: OffloadCandidate[];
  /** Bytes we are trying to free; 0 means there is nothing to do. */
  target: number;
  /** Local files that could NOT be offloaded, and why. */
  held: { title: string; reason: string }[];
}

/**
 * Which local files can go, biggest first.
 *
 * Biggest first on purpose: freeing 800MB by moving four videos touches four
 * things in the library, where freeing it one 2MB photo at a time touches four
 * hundred. Ties break on a stable id rather than chance.
 *
 * Pure, so the rule that decides what gets deleted is tested without a browser
 * or a Google account anywhere near it.
 */
export function planOffload(
  items: readonly Item[],
  backedUp: ReadonlyMap<string, string>,
  localFileIds: ReadonlySet<string>,
  target: number,
): OffloadPlan {
  const held: OffloadPlan["held"] = [];
  const candidates: OffloadCandidate[] = [];

  for (const item of items) {
    const att = item.attachment;
    if (!att?.fileId) continue;
    if (!localFileIds.has(att.fileId)) continue; // already gone from this device
    if (att.offloadedAt) continue;

    const driveFileId = backedUp.get(item.id);
    if (!driveFileId) {
      held.push({ title: item.title, reason: "Drive does not have this version yet" });
      continue;
    }
    if (!att.size) {
      held.push({
        title: item.title,
        reason: "its size was never recorded, so Drive's copy cannot be checked against it",
      });
      continue;
    }
    candidates.push({
      itemId: item.id,
      title: item.title,
      fileId: att.fileId,
      size: att.size,
      driveFileId,
      hasPreview: Boolean(att.url),
    });
  }

  candidates.sort((a, b) => b.size - a.size || a.itemId.localeCompare(b.itemId));

  if (target <= 0) return { candidates: [], target: 0, held };

  const take: OffloadCandidate[] = [];
  let freed = 0;
  for (const c of candidates) {
    if (freed >= target) break;
    take.push(c);
    freed += c.size;
  }
  return { candidates: take, target, held };
}

/** Item ids whose attachment Drive already holds at the CURRENT version. */
export function backedUpFileIds(
  folders: readonly Folder[],
  items: readonly Item[],
  index: readonly DriveEntry[],
): Map<string, string> {
  const out = new Map<string, string>();
  for (const step of buildPlan(folders, items, index).files) {
    // `existing && !changed` is the backup's own words for "Drive holds this
    // exact version". An item whose file has changed since the last run is not
    // a candidate - those new bytes are only here.
    if (step.source.type !== "blob" || !step.existing || step.changed) continue;
    const itemId = step.key.startsWith("item:") ? step.key.slice(5) : "";
    if (itemId) out.set(itemId, step.existing.id);
  }
  return out;
}

export interface OffloadSummary {
  freed: number;
  bytes: number;
  skipped: number;
  failed: number;
  entries: OffloadLogEntry[];
  /** Items whose attachment changed - the caller saves these back. */
  items: Item[];
}

export interface OffloadOptions {
  /** Offload starts only above this share of the browser's quota. */
  startAt?: number;
  /** And stops as soon as use is back under this one. */
  stopAt?: number;
  /** Free this many bytes whatever the thresholds say ("Free up space now"). */
  force?: number;
  /** Named in the ledger, so a later you knows which Drive to look in. */
  account?: string;
  onProgress?: (done: number, total: number, title: string) => void;
}

/**
 * Free local space by deleting originals Drive is verified to hold.
 *
 * Returns the items whose attachment changed; the caller writes those back
 * through the Recall store, because this module does not own that state.
 */
export async function runOffload(
  folders: readonly Folder[],
  items: readonly Item[],
  opts: OffloadOptions = {},
): Promise<OffloadSummary> {
  const startAt = opts.startAt ?? DEFAULT_START_AT;
  const stopAt = opts.stopAt ?? DEFAULT_STOP_AT;
  const empty: OffloadSummary = { freed: 0, bytes: 0, skipped: 0, failed: 0, entries: [], items: [] };

  let target = opts.force ?? 0;
  if (!target) {
    const use = await storageUse();
    // No estimate, or plenty of room: nothing to do. Offloading a device that
    // is not filling up would be deleting photos for no reason at all.
    if (!use || use.quota <= 0 || use.ratio < startAt) return empty;
    target = Math.max(0, use.usage - use.quota * stopAt);
  }
  if (target <= 0) return empty;

  const index = await listAppEntries(APP_VALUE);
  const plan = planOffload(
    items,
    backedUpFileIds(folders, items, index),
    new Set(await allFileIds()),
    target,
  );

  const entries: OffloadLogEntry[] = [];
  const changed: Item[] = [];
  let freed = 0;
  let bytes = 0;
  let skipped = 0;
  let failed = 0;
  const now = () => new Date().toISOString();

  let done = 0;
  for (const c of plan.candidates) {
    opts.onProgress?.(done++, plan.candidates.length, c.title);
    try {
      // The bytes about to be deleted, read back from this device. If they are
      // already gone there is nothing to free and nothing to log.
      const local = await getFile(c.fileId);
      if (!local) continue;

      const facts = await headEntry(c.driveFileId);
      if (!facts || facts.trashed) {
        skipped++;
        entries.push({
          at: now(),
          itemId: c.itemId,
          title: c.title,
          bytes: 0,
          account: opts.account,
          outcome: "skipped",
          reason: facts ? "the Drive copy is in the trash" : "the Drive copy no longer exists",
        });
        continue;
      }
      if (facts.size !== local.size) {
        skipped++;
        entries.push({
          at: now(),
          itemId: c.itemId,
          title: c.title,
          bytes: 0,
          account: opts.account,
          outcome: "skipped",
          reason: `Drive holds ${facts.size} bytes, this device holds ${local.size}`,
        });
        continue;
      }

      await deleteFile(c.fileId);
      freed++;
      bytes += local.size;

      const item = items.find((i) => i.id === c.itemId);
      if (item?.attachment) {
        changed.push({
          ...item,
          attachment: {
            ...item.attachment,
            offloadedAt: now(),
            driveFileId: facts.id,
            driveUrl: facts.webViewLink,
          },
        });
      }
      entries.push({
        at: now(),
        itemId: c.itemId,
        title: c.title,
        bytes: local.size,
        driveFileId: facts.id,
        driveUrl: facts.webViewLink,
        account: opts.account,
        outcome: "freed",
      });
    } catch (err) {
      failed++;
      entries.push({
        at: now(),
        itemId: c.itemId,
        title: c.title,
        bytes: 0,
        account: opts.account,
        outcome: "failed",
        reason: err instanceof Error ? err.message : "Drive refused the check",
      });
    }
  }

  for (const h of plan.held) {
    skipped++;
    entries.push({ at: now(), itemId: "", title: h.title, bytes: 0, outcome: "skipped", reason: h.reason });
  }

  appendOffloadLog(entries);
  return { freed, bytes, skipped, failed, entries, items: changed };
}

/**
 * Bring an offloaded original back to this device.
 *
 * Used when something actually needs the full file - opening it, downloading
 * it, re-reading it. It goes back into IndexedDB so the next open is instant,
 * and the restore is logged, because a photo coming back changes what this
 * device holds just as much as one leaving.
 */
export async function restoreOffloaded(item: Item): Promise<Blob> {
  const att = item.attachment;
  if (!att?.driveFileId) throw new Error("That file was never offloaded to Drive.");
  const blob = await downloadEntry(att.driveFileId);
  if (att.fileId) await putFile(att.fileId, blob);
  appendOffloadLog([
    {
      at: new Date().toISOString(),
      itemId: item.id,
      title: item.title,
      bytes: blob.size,
      driveFileId: att.driveFileId,
      driveUrl: att.driveUrl,
      outcome: "restored",
    },
  ]);
  return blob;
}

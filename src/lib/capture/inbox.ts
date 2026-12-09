// ---------------------------------------------------------------------------
// The inbox — captures that arrive from outside the browser.
//
// A fact noticed in a Claude Code session has nowhere to put itself: the
// Profile tree and the Folders board live in the owner's browser (localStorage
// plus their own `app_state` row), and a terminal on their PC is not that
// browser. So an outside capture lands here as a batch and waits.
//
// Deliberately a QUEUE and not a write. Nothing outside the browser is ever
// allowed to change the owner's record on its own — it can only ask. The next
// time Jarvis opens, it drains this inbox into the same popup a Jarvis-chat
// capture uses, and the owner confirms both the same way.
//
// Server docs, not the `app_state` table: `app_state` is written by the
// browser with the user's own session, and a route reaching into it with the
// service role would be a second writer on a blob with no merge rule.
// ---------------------------------------------------------------------------

import "server-only";

import path from "node:path";
import { readDoc, writeDoc } from "@/lib/server/docStore";
import type { CaptureBatch } from "./types";

const DOC = (userId: string) => `.capture-inbox-${userId}.json`;

function dir(): string {
  return path.join(process.cwd(), ".data", "capture");
}

export interface InboxDoc {
  version: 1;
  batches: CaptureBatch[];
}

/** How many batches are kept. Beyond this the oldest are dropped. */
const MAX_BATCHES = 40;

export async function readInbox(userId: string): Promise<InboxDoc> {
  const raw = await readDoc<Partial<InboxDoc>>(DOC(userId), dir());
  return { version: 1, batches: Array.isArray(raw?.batches) ? raw!.batches! : [] };
}

/**
 * Add a batch.
 *
 * Deduplicated on `source.ref`: a Claude Code hook can fire twice for one
 * session (a retry, a resumed session), and the owner should not be asked
 * about the same subscription twice because a shell command ran again.
 */
export async function addBatch(userId: string, batch: CaptureBatch): Promise<InboxDoc> {
  const doc = await readInbox(userId);
  const ref = batch.source.ref;
  const kept = ref ? doc.batches.filter((b) => b.source.ref !== ref) : doc.batches;
  const next: InboxDoc = { version: 1, batches: [batch, ...kept].slice(0, MAX_BATCHES) };
  await writeDoc(DOC(userId), dir(), next);
  return next;
}

/**
 * Hand every waiting batch to the browser and clear the inbox in one step.
 *
 * Drain-on-read rather than read-then-delete: the browser merges what it gets
 * into its own pending list, which it owns and syncs, so a batch living in
 * both places is a batch the owner can be asked about twice.
 */
export async function drainInbox(userId: string): Promise<CaptureBatch[]> {
  const doc = await readInbox(userId);
  if (!doc.batches.length) return [];
  await writeDoc(DOC(userId), dir(), { version: 1, batches: [] } satisfies InboxDoc);
  return doc.batches;
}

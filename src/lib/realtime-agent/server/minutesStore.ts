import "server-only";

// Where the hub keeps its own count of Anam minutes: one server document per
// account in public.server_docs (service role only, no migration), or a file
// locally — the same pattern as Text Inbox and Find My Life.
//
//   .realtime-agent-minutes.<uid>.json
//
// Anam is the one that actually bills. This is the hub's estimate, kept only
// so the page can say what is left BEFORE you press Talk, instead of letting
// you find out by getting nothing. A host with no service role key simply
// cannot count — and that must not stop him talking, so every write here is
// allowed to fail quietly. Being unable to count is not a reason to refuse a
// free session.

import { cookies } from "next/headers";

import { readDoc, writeDoc } from "@/lib/server/docStore";
import { dataDir } from "@/lib/recall/dataDir";
import { addSeconds, normalize, type MinutesDoc } from "../minutes";

const safe = (uid: string) => uid.replace(/[^a-zA-Z0-9-]/g, "");
const docName = (uid: string) => `.realtime-agent-minutes.${safe(uid)}.json`;

/** Whose minutes these are. The hub's own cookie, as every other app reads it. */
export async function viewerUid(): Promise<string> {
  return (await cookies()).get("hub_uid")?.value ?? "local";
}

export async function readMinutes(uid: string): Promise<MinutesDoc> {
  try {
    return normalize(await readDoc<MinutesDoc>(docName(uid), dataDir()));
  } catch {
    // Unreadable is the same as unused: it must never stop a free session.
    return { used: {} };
  }
}

/**
 * Add a finished session's seconds. Re-reads immediately before writing, so a
 * session ending on a phone while another ends on a laptop does not overwrite
 * it. Returns the new document, and never throws: a count that cannot be saved
 * is a worse page, not a broken one.
 */
export async function recordSeconds(uid: string, seconds: number): Promise<MinutesDoc> {
  const next = addSeconds(await readMinutes(uid), seconds);
  try {
    await writeDoc(docName(uid), dataDir(), next);
  } catch {
    /* no service role key on this host: the estimate is just not kept */
  }
  return next;
}

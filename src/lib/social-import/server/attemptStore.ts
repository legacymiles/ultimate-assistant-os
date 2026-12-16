import "server-only";

// ---------------------------------------------------------------------------
// Where the download log lives: one server document per account in
// public.server_docs (service role only, no migration — the table already
// exists), or a file under the data directory locally. Per account because
// Jarvis is for other people too: nobody's links are anyone else's.
//
// Both readers resolve to the same account id — the browser through its
// Supabase session, Claude Code through the jarvis-memory connector token —
// so a failure that happened on the phone is the one the PC can read.
//
// Writing must never break a download. `record` swallows its own errors: a
// host with no service-role key, a full disk, two writes at once — none of
// those are reasons to turn a video the owner DID get into an error. The log
// is for diagnosis, and a diagnosis tool that can break the thing it watches
// is worse than no tool.
// ---------------------------------------------------------------------------

import { dataDir } from "@/lib/recall/dataDir";
import { readDoc, writeDoc } from "@/lib/server/docStore";

import { addAttempt, normalizeAttempts, prune, type AttemptsDoc, type DownloadAttempt } from "../attempts";

function docName(uid: string): string {
  // The id goes into a key, so only the characters a Supabase uuid or "local" has.
  return `.social-downloads.${uid.replace(/[^a-zA-Z0-9-]/g, "")}.json`;
}

export async function readAttempts(uid: string): Promise<AttemptsDoc> {
  return prune(normalizeAttempts(await readDoc<AttemptsDoc>(docName(uid), dataDir())));
}

/**
 * One attempt written. Never throws — see the header.
 *
 * Returns whether it was actually stored, so a caller that cares (the test, the
 * route that reports back to the page) can tell the difference between "logged"
 * and "quietly dropped".
 */
export async function record(uid: string, attempt: DownloadAttempt): Promise<boolean> {
  try {
    const next = addAttempt(await readAttempts(uid), attempt);
    return Boolean(await writeDoc(docName(uid), dataDir(), next));
  } catch {
    return false;
  }
}

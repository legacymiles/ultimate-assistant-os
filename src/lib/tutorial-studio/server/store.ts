import "server-only";

// ---------------------------------------------------------------------------
// Where Jarvis Tutorials keeps each account's tutorials: one server document
// per account in public.server_docs (service role only, no migration), or a
// file locally — the same pattern as iPhone Notes and Find My Life.
//
//   .tutorial-studio.<uid>.json   that account's tutorials, progress, health
//
// No SQL table was added. The data is a handful of documents read whole and
// written whole, never queried across accounts, and the one thing a table
// would buy — asking "who finished what" across people — is the feature the
// owner held back. A migration can come with it if he ever wants it.
// ---------------------------------------------------------------------------

import { readDocStrict, writeDoc } from "@/lib/server/docStore";
import { dataDir } from "@/lib/recall/dataDir";
import { normalizeDoc, type StudioDoc } from "../engine";

const NO_HOST = "Your tutorials couldn't be saved on this host. On the live site it needs SUPABASE_SERVICE_ROLE_KEY.";
const UNREADABLE =
  "Your tutorials could not be read, so nothing was changed — saving now would have written over them. Try again in a moment.";

const safe = (uid: string) => uid.replace(/[^a-zA-Z0-9-]/g, "");
const docName = (uid: string) => `.tutorial-studio.${safe(uid)}.json`;

/**
 * `readDocStrict`, not `readDoc`: a read that FAILED must not come back as an
 * empty studio. This whole document is read, changed and written whole, so a
 * hiccup read as "no tutorials yet" and then saved deletes every one of them.
 * Measured, not theorised — it happened during this app's own build.
 */
export async function readStudio(uid: string): Promise<StudioDoc> {
  try {
    return normalizeDoc(await readDocStrict<StudioDoc>(docName(uid), dataDir()));
  } catch {
    throw new Error(UNREADABLE);
  }
}

/**
 * One change at a time, per account.
 *
 * Read-change-write is only safe if nothing else writes between the read and
 * the write. A tour sends its progress as the reader moves, and those requests
 * arrive together: two of them racing lose a change at best, and on a host
 * that keeps documents in files — `fs.writeFile` truncates before it writes —
 * leave a half-overwritten file that cannot be parsed at all. This queue is
 * what stopped that, and it is why the reads above are strict.
 *
 * It is per server instance, which is the honest limit: it makes one account's
 * own requests orderly. Across instances, the strict read is the backstop.
 */
const queues = new Map<string, Promise<unknown>>();

export async function updateStudio<T>(
  uid: string,
  change: (doc: StudioDoc) => { doc: StudioDoc; out: T },
): Promise<{ doc: StudioDoc; out: T }> {
  const run = async (): Promise<{ doc: StudioDoc; out: T }> => {
    const { doc, out } = change(await readStudio(uid));
    if (!(await writeDoc(docName(uid), dataDir(), doc))) throw new Error(NO_HOST);
    return { doc, out };
  };
  // Chain onto whatever is already running for this account, and keep the
  // chain alive whether that one succeeded or failed.
  const next = (queues.get(uid) ?? Promise.resolve()).then(run, run);
  queues.set(
    uid,
    next.catch(() => undefined),
  );
  return next;
}

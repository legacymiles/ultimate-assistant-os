import "server-only";

// The site-error log, kept as one server-owned document (public.server_docs,
// RLS on with no policy — only the service role reads it). No migration to
// run: the table already exists for Tap Safe and the Lists board. Locally it
// is a file under the data directory, like the other server documents.

import { readDoc, readDocStrict, writeDoc } from "@/lib/server/docStore";
import { dataDir } from "@/lib/recall/dataDir";
import { record, resolve, type ErrorEntry, type ErrorLog, type ErrorReport } from "./log";

const DOC = ".site-errors.json";

export async function readLog(): Promise<ErrorLog> {
  const doc = await readDoc<ErrorLog>(DOC, dataDir());
  return { entries: Array.isArray(doc?.entries) ? doc.entries : [] };
}

/** Fold one report in. Last write wins between two simultaneous reports, which can only undercount. */
export async function saveReport(report: ErrorReport): Promise<{ entry: ErrorEntry; saved: boolean }> {
  // A read that FAILED must not be taken for an empty log, or this write would wipe every entry.
  const doc = await readDocStrict<ErrorLog>(DOC, dataDir());
  const { log, entry } = record({ entries: Array.isArray(doc?.entries) ? doc.entries : [] }, report, new Date());
  const saved = await writeDoc(DOC, dataDir(), log);
  return { entry, saved };
}

/** Write the whole log back (the nightly auto-file stamps entries as filed). */
export async function writeLog(log: ErrorLog): Promise<boolean> {
  return writeDoc(DOC, dataDir(), log);
}

export async function setResolved(id: string, reopen: boolean): Promise<ErrorLog> {
  const doc = await readDocStrict<ErrorLog>(DOC, dataDir());
  const log = resolve({ entries: Array.isArray(doc?.entries) ? doc.entries : [] }, id, new Date(), reopen);
  await writeDoc(DOC, dataDir(), log);
  return log;
}

/**
 * A server route's failure, written straight to the log. Never throws — a
 * reporter that breaks the route it reports on is worse than none.
 */
export async function reportServer(err: unknown, where: string, url?: string): Promise<void> {
  try {
    const e = err instanceof Error ? err : new Error(String(err));
    await saveReport({ site: "hub", kind: "server", message: `[${where}] ${e.message}`.slice(0, 500), stack: (e.stack ?? "").slice(0, 4000), url: url ?? where });
  } catch (e) {
    console.error("site-errors: could not record", where, e);
  }
}

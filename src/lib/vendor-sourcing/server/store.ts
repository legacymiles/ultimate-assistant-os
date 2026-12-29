import "server-only";

// ---------------------------------------------------------------------------
// Where the sourcing desk lives: one server document per account in
// public.server_docs (service role only, no migration), or a file locally -
// the same pattern as Text Inbox, iPhone Notes and Find My Life.
//
// Supplier prices, sample verdicts and what the owner paid are their trade
// secrets, so the browser never reads the table: the routes hand each account
// its own copy and nothing else.
//
//   .vendor-sourcing.<uid>.json    one account's vendors, products, samples,
//                                  purchases, messages and costing
// ---------------------------------------------------------------------------

import { readDoc, writeDoc } from "@/lib/server/docStore";
import { dataDir } from "@/lib/recall/dataDir";
import { normalizeDoc, prune, type SourcingDoc } from "../engine";

const NO_HOST = "Your vendor database couldn't be saved on this host. On the live site it needs SUPABASE_SERVICE_ROLE_KEY.";

const safe = (uid: string) => uid.replace(/[^a-zA-Z0-9-]/g, "");
const docName = (uid: string) => `.vendor-sourcing.${safe(uid)}.json`;

export async function readDesk(uid: string): Promise<SourcingDoc> {
  return normalizeDoc(await readDoc<SourcingDoc>(docName(uid), dataDir()));
}

/**
 * Read, change, write.
 *
 * Re-reads immediately before the change so a vendor the harness saves while
 * the owner is rating a sample in another tab does not overwrite it.
 */
export async function updateDesk<T>(
  uid: string,
  change: (doc: SourcingDoc) => { doc: SourcingDoc; out: T },
): Promise<{ doc: SourcingDoc; out: T }> {
  const { doc, out } = change(await readDesk(uid));
  const next = prune(doc);
  if (!(await writeDoc(docName(uid), dataDir(), next))) throw new Error(NO_HOST);
  return { doc: next, out };
}

export async function wipeDesk(uid: string): Promise<boolean> {
  return writeDoc(docName(uid), dataDir(), normalizeDoc(null));
}

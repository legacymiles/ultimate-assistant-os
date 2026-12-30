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
  const current = await readDesk(uid);
  const { doc, out } = change(current);
  // A question writes nothing, so the desk keeps its stamp and Undo stays good.
  if (doc === current) return { doc: current, out };
  const next = prune(doc);
  if (!(await writeDoc(docName(uid), dataDir(), next))) throw new Error(NO_HOST);
  return { doc: next, out };
}

export async function wipeDesk(uid: string): Promise<boolean> {
  return writeDoc(docName(uid), dataDir(), normalizeDoc(null));
}

// --- Undo ------------------------------------------------------------------
//
// One chat turn can save a supplier and six products. Undo takes the whole turn
// back, by keeping the desk as it was before the turn's first write. It refuses
// when anything else has changed since: putting back an old copy over newer work
// would lose that work silently.

interface UndoDoc {
  turn: string;
  before: SourcingDoc;
  /** The desk's stamp after the turn's latest write. */
  stamp: string;
}

const undoName = (uid: string) => `.vendor-sourcing-undo.${safe(uid)}.json`;

export async function rememberTurn(uid: string, turn: string, before: SourcingDoc, after: SourcingDoc): Promise<void> {
  const kept = await readDoc<UndoDoc>(undoName(uid), dataDir());
  const same = kept?.turn === turn;
  // Something else wrote in the middle of this turn, so there is no clean "before".
  if (same && kept.stamp !== before.updatedAt) return;
  await writeDoc(undoName(uid), dataDir(), { turn, before: same ? kept.before : before, stamp: after.updatedAt } satisfies UndoDoc);
}

/** The desk as it was before that turn, or null when it is no longer safe to put back. */
export async function undoTurn(uid: string, turn: string): Promise<SourcingDoc | null> {
  const kept = await readDoc<UndoDoc>(undoName(uid), dataDir());
  if (!kept || kept.turn !== turn) return null;
  const current = await readDesk(uid);
  if (current.updatedAt !== kept.stamp) return null;
  const { doc } = await updateDesk(uid, () => ({ doc: normalizeDoc(kept.before), out: null }));
  // Spent, so a second press cannot put it back over whatever came next.
  await writeDoc(undoName(uid), dataDir(), { ...kept, turn: "" });
  return doc;
}

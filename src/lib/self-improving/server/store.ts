import "server-only";

// ---------------------------------------------------------------------------
// Where the owner's decisions live: one server document per account in
// public.server_docs (service role only — no migration, the table is already
// there), or a file under the data directory locally.
//
// Only decisions, the ideas the owner typed, and the chat are kept. The
// scanned improvements are deliberately NOT stored: they are recomputed from
// the record and log files on every load, so an idea the code has since fixed
// stops appearing without anyone having to tidy up after it.
// ---------------------------------------------------------------------------

import { readDoc, writeDoc } from "@/lib/server/docStore";
import { dataDir } from "@/lib/recall/dataDir";
import { coerceDoc, type ImproveDoc } from "../types";

const NO_HOST =
  "Your decisions couldn't be saved on this host. On the live site it needs SUPABASE_SERVICE_ROLE_KEY.";

function docName(uid: string): string {
  return `.self-improving.${uid.replace(/[^a-zA-Z0-9-]/g, "")}.json`;
}

export async function readImprove(uid: string): Promise<ImproveDoc> {
  return coerceDoc(await readDoc<ImproveDoc>(docName(uid), dataDir()));
}

/**
 * Read, change, write. Last write wins between two simultaneous changes — the
 * same guarantee every server document here has, and fine for one person
 * pressing accept. Throws when the host kept nothing, so the page can say so
 * rather than showing a decision that was never saved.
 */
export async function updateImprove(
  uid: string,
  change: (doc: ImproveDoc) => ImproveDoc,
): Promise<ImproveDoc> {
  const next = coerceDoc(change(await readImprove(uid)));
  if (!(await writeDoc(docName(uid), dataDir(), next))) throw new Error(NO_HOST);
  return next;
}

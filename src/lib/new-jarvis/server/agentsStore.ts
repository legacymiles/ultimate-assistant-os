import "server-only";

// ---------------------------------------------------------------------------
// Where 24/7 Agents live: one server document per account, in the same
// public.server_docs table In Queue requests use (no migration), or a file in
// the data directory locally.
//
// The browser reaches it through its Supabase session, the VPS worker through
// JARVIS_MCP_TOKEN, which is pinned to JARVIS_MCP_USER_ID — so both resolve to
// the same account id and see the same agents.
//
// Two writers hit this document at once by design — the owner's taps and the
// worker's heartbeat every few seconds — so every write is a compare-and-swap
// on the document's `rev`: a write that lost the race re-reads and re-applies
// its change instead of overwriting the other one. An Approve tap can never be
// erased by a heartbeat that read the document a moment earlier.
// ---------------------------------------------------------------------------

import { casDoc, readDoc } from "@/lib/server/docStore";
import { dataDir } from "@/lib/recall/dataDir";
import { mcpContext } from "@/lib/jarvis/server/mcpAuth";
import { normalizeAgents, type AgentsDoc } from "../agents";

function docName(uid: string): string {
  return `.agents-247.${uid.replace(/[^a-zA-Z0-9-]/g, "")}.json`;
}

/**
 * readDoc answers null both for "never written" and for "the read failed".
 * Treating a failed read as an empty document would be a wipe, so a null is
 * read again; if this instance has seen agents, the read is what's wrong and
 * the last good copy stands in (its rev then fails the compare-and-swap if it
 * is stale, which forces a fresh read before anything is written).
 */
const lastGood = new Map<string, AgentsDoc>();

async function readRaw(uid: string): Promise<AgentsDoc | null> {
  const first = await readDoc<AgentsDoc>(docName(uid), dataDir());
  if (first) return first;
  await new Promise((r) => setTimeout(r, 200));
  return readDoc<AgentsDoc>(docName(uid), dataDir());
}

/** The document plus the rev it was read at (undefined = never written). */
async function load(uid: string): Promise<{ doc: AgentsDoc; rev: number | undefined }> {
  const raw = await readRaw(uid);
  if (!raw) {
    const known = lastGood.get(uid);
    if (known?.agents.length) return { doc: known, rev: known.rev ?? 0 };
    return { doc: normalizeAgents(null), rev: undefined };
  }
  const doc = normalizeAgents(raw);
  lastGood.set(uid, doc);
  return { doc, rev: doc.rev ?? 0 };
}

export async function readAgents(uid: string): Promise<AgentsDoc> {
  return (await load(uid)).doc;
}

const TRIES = 12;

/** Read, change, write-if-unchanged; on a lost race, read again and re-apply. */
export async function updateAgents(uid: string, change: (doc: AgentsDoc) => AgentsDoc): Promise<AgentsDoc> {
  for (let attempt = 0; attempt < TRIES; attempt++) {
    const { doc: before, rev } = await load(uid);
    const changed = change(before);
    if (changed === before) return before;
    const next: AgentsDoc = { ...changed, rev: (rev ?? 0) + 1 };
    const result = await casDoc(docName(uid), dataDir(), rev, next);
    if (result === "ok") {
      lastGood.set(uid, next);
      return next;
    }
    if (result === "failed") {
      throw new Error("Your agents could not be saved on this host. On a deployed site it needs SUPABASE_SERVICE_ROLE_KEY.");
    }
    // Lost the race: forget the cached copy and go again after a short, jittered wait.
    lastGood.delete(uid);
    await new Promise((r) => setTimeout(r, 40 + Math.random() * 120 * (attempt + 1)));
  }
  throw new Error("Your agents were busy changing — try that again.");
}

/**
 * Who the VPS worker is acting for. With Supabase configured, only the
 * memory token gets in, and it is pinned to one account. With nothing
 * configured (local demo mode), a worker on the same machine is "local".
 */
export function workerUid(req: Request): { uid: string } | { error: string; status: number } {
  const configured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  if (!configured) {
    if (process.env.NODE_ENV === "production") {
      return { error: "This site has no accounts set up yet, so it can't take a worker.", status: 503 };
    }
    return { uid: "local" };
  }
  const ctx = mcpContext(req);
  if (!ctx.available) return { error: ctx.reason, status: ctx.status };
  return { uid: ctx.userId };
}

import "server-only";
import { knowledgeBlock, markUsed, retrieve, typesForWorkflow, typesIn } from "../knowledge";
import type { ProductionType } from "../types";
import { mutateKnowledge, readKnowledge } from "./store";

// ---------------------------------------------------------------------------
// What a production reads from Reverse Engineer's knowledge: the entries for
// the kinds of production in play (from the picked cards, else the request's
// own words), as one prompt block. Best effort — no knowledge, no block.
// ---------------------------------------------------------------------------

export interface KnowledgeContext {
  block: string;
  ids: string[];
  types: ProductionType[];
}

export async function knowledgeFor(
  uid: string,
  opts: { workflows?: Array<{ id: string; name: string; blurb?: string; category?: string; keywords?: string[] }>; text?: string; limit?: number },
): Promise<KnowledgeContext> {
  const fromCards = (opts.workflows ?? []).flatMap((w) => typesForWorkflow(w));
  const types = [...new Set(fromCards.length ? fromCards : typesIn(opts.text ?? ""))].slice(0, 4);
  if (!types.length) return { block: "", ids: [], types };
  try {
    const doc = await readKnowledge(uid);
    if (!doc.entries.length) return { block: "", ids: [], types };
    const entries = retrieve(doc, { types, text: opts.text, limit: opts.limit ?? 12 });
    return { block: knowledgeBlock(entries, types), ids: entries.map((e) => e.id), types };
  } catch {
    return { block: "", ids: [], types };
  }
}

/** Count the hand-off, after the answer has gone. */
export async function noteKnowledgeUse(uid: string, ids: string[]): Promise<void> {
  if (!ids.length) return;
  await mutateKnowledge(uid, (doc) => markUsed(doc, ids)).catch(() => undefined);
}

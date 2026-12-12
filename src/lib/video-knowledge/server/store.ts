import "server-only";
import path from "node:path";
import { readDoc, readDocStrict, writeDoc } from "@/lib/server/docStore";
import { normalizeKnowledge } from "../knowledge";
import type { KnowledgeDoc, Study } from "../types";

// ---------------------------------------------------------------------------
// Reverse Engineer's knowledge base on disk — server_docs (Supabase, service
// role) when configured, a local file otherwise.
//
//   video-knowledge.<uid>           the entries + study summaries
//   video-study.<uid>.<studyId>     one full Study (scenes, recreation plan)
//
// Writes are serialised in-process: a Study saving lessons while the owner
// edits an entry must not drop one of the two.
// ---------------------------------------------------------------------------

const DIR = () => process.env.H3LAB_DATA_DIR || path.resolve(".data");
const docName = (uid: string) => `video-knowledge.${uid}`;
const studyName = (uid: string, id: string) => `video-study.${uid}.${id.replace(/[^a-z0-9_-]/gi, "")}`;

export async function readKnowledge(uid: string): Promise<KnowledgeDoc> {
  return normalizeKnowledge(await readDoc<KnowledgeDoc>(docName(uid), DIR()));
}

let chain: Promise<unknown> = Promise.resolve();

/** Read-modify-write. A failed READ throws — a hiccup is never saved over the real knowledge as empty. */
export function mutateKnowledge<T>(uid: string, fn: (doc: KnowledgeDoc) => T | Promise<T>): Promise<{ value: T; doc: KnowledgeDoc; saved: boolean }> {
  const run = chain.then(async () => {
    const doc = normalizeKnowledge(await readDocStrict<KnowledgeDoc>(docName(uid), DIR()));
    const value = await fn(doc);
    const saved = await writeDoc(docName(uid), DIR(), doc);
    return { value, doc, saved };
  });
  chain = run.catch(() => undefined);
  return run;
}

export async function saveStudy(uid: string, study: Study): Promise<boolean> {
  return writeDoc(studyName(uid, study.id), DIR(), study);
}

export async function loadStudy(uid: string, id: string): Promise<Study | null> {
  return readDoc<Study>(studyName(uid, id), DIR());
}

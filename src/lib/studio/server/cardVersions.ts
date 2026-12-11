import "server-only";
import path from "node:path";
import { readDoc, readDocStrict, writeDoc } from "@/lib/server/docStore";
import { normalizeCardVersions, type CardVersionsDoc } from "../cardVersions";

// ---------------------------------------------------------------------------
// Studio card versions on disk: server_docs `studio-card-versions.<uid>`, or a
// local file. One doc per owner — the live version is per account, the repo
// file stays the same for everyone.
// ---------------------------------------------------------------------------

const DIR = () => process.env.H3LAB_DATA_DIR || path.resolve(".data");
const docName = (uid: string) => `studio-card-versions.${uid}`;

export async function readCardVersions(uid: string): Promise<CardVersionsDoc> {
  return normalizeCardVersions(await readDoc<CardVersionsDoc>(docName(uid), DIR()));
}

let chain: Promise<unknown> = Promise.resolve();

export function mutateCardVersions<T>(uid: string, fn: (doc: CardVersionsDoc) => T | Promise<T>): Promise<{ value: T; doc: CardVersionsDoc; saved: boolean }> {
  const run = chain.then(async () => {
    const doc = normalizeCardVersions(await readDocStrict<CardVersionsDoc>(docName(uid), DIR()));
    const value = await fn(doc);
    const saved = await writeDoc(docName(uid), DIR(), doc);
    return { value, doc, saved };
  });
  chain = run.catch(() => undefined);
  return run;
}

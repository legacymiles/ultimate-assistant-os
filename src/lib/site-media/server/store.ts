import "server-only";

// One server document for every site's slots, one private bucket for the files.
// Same homes as the 3D Assets library: server_docs and Storage, no migration.

import path from "node:path";
import { readDocStrict, writeDoc } from "@/lib/server/docStore";
import { ensureBucket, getBlob, putBlob, signedBlobUrl, signedUploadUrl } from "@/lib/server/blobStore";
import { dataDir } from "@/lib/recall/dataDir";
import { normalizeDoc, type MediaDoc } from "../plan";

const DOC = ".site-media.json";
const BUCKET = "site-media";
const files = () => path.join(dataDir(), "site-media");

/** Throws when the store cannot be reached: an empty answer here would be written back over real art. */
export async function readMedia(): Promise<MediaDoc> {
  return normalizeDoc(await readDocStrict<MediaDoc>(DOC, dataDir()));
}

export async function updateMedia<T extends { doc: MediaDoc }>(change: (doc: MediaDoc) => T): Promise<T> {
  const next = change(await readMedia());
  if (!(await writeDoc(DOC, dataDir(), next.doc))) throw new Error("The media queue could not be saved on this host.");
  return next;
}

export async function putMedia(key: string, body: Buffer, type: string): Promise<boolean> {
  return (await ensureBucket(BUCKET)) && putBlob(BUCKET, key, files(), body, type);
}
export async function uploadLink(key: string): Promise<string | null> {
  return (await ensureBucket(BUCKET)) ? signedUploadUrl(BUCKET, key) : null;
}
export const readLink = (key: string) => signedBlobUrl(BUCKET, key, 24 * 3600);
export const readLocal = (key: string) => getBlob(BUCKET, key, files());

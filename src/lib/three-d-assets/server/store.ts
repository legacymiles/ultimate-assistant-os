import "server-only";

// ---------------------------------------------------------------------------
// Where 3D Assets lives: one library document per account in server_docs (no
// migration) and the files in the private Storage bucket "3d-assets" (created
// on first use), or a local folder in development.
// ---------------------------------------------------------------------------

import path from "node:path";
import { readDoc, writeDoc } from "@/lib/server/docStore";
import { ensureBucket, getBlob, putBlob, signedBlobUrl, signedUploadUrl } from "@/lib/server/blobStore";
import { dataDir } from "@/lib/recall/dataDir";
import { normalizeLibrary, type Asset, type Library } from "../engine";
import type { Pc } from "../view";

export const BUCKET = "3d-assets";
const NO_HOST = "The 3D Assets library couldn't be saved on this host. On the live site it needs SUPABASE_SERVICE_ROLE_KEY.";

const safe = (uid: string) => uid.replace(/[^a-zA-Z0-9-]/g, "");
const docName = (uid: string) => `.3d-assets.${safe(uid)}.json`;
const localDir = () => path.join(dataDir(), "3d-assets");
/** Files are kept per account: <uid>/<slug>/<kind>.<ext>. */
export const objectKey = (uid: string, key: string) => `${safe(uid)}/${key}`;

export async function readLibrary(uid: string): Promise<Library> {
  return normalizeLibrary(await readDoc<Library>(docName(uid), dataDir()));
}

export async function updateLibrary(uid: string, change: (lib: Library) => Library): Promise<Library> {
  const next = change(await readLibrary(uid));
  if (!(await writeDoc(docName(uid), dataDir(), next))) throw new Error(NO_HOST);
  return next;
}

// The builder's heartbeat has its own document: it is written every 30 s, and must never race the owner's clicks on the library.
const pcDoc = (uid: string) => `.3d-assets-pc.${safe(uid)}.json`;
export type PcBeat = NonNullable<Pc> & { by: string };

export async function readPc(uid: string): Promise<PcBeat | null> {
  const p = await readDoc<PcBeat>(pcDoc(uid), dataDir());
  return p && typeof p.at === "string" ? p : null;
}

export async function writePc(uid: string, beat: PcBeat): Promise<void> {
  if (!(await writeDoc(pcDoc(uid), dataDir(), beat))) throw new Error(NO_HOST);
}

export async function putFile(uid: string, key: string, body: Buffer, contentType: string): Promise<boolean> {
  await ensureBucket(BUCKET);
  return putBlob(BUCKET, objectKey(uid, key), localDir(), body, contentType);
}

export async function getFile(uid: string, key: string): Promise<Buffer | null> {
  return getBlob(BUCKET, objectKey(uid, key), localDir());
}

/** A signed PUT for the PC to upload a big file (a GLB, a loop) straight to Storage. */
export async function uploadLink(uid: string, key: string): Promise<string | null> {
  await ensureBucket(BUCKET);
  return signedUploadUrl(BUCKET, objectKey(uid, key));
}

/** The page's view: every file as a URL it can load. Signed when on Storage, else our own route. */
export async function withUrls(uid: string, lib: Library): Promise<(Asset & { urls: Record<string, string> })[]> {
  return Promise.all(
    lib.assets.map(async (a) => {
      const urls: Record<string, string> = {};
      for (const [kind, key] of Object.entries(a.files)) {
        if (!key) continue;
        urls[kind] = (await signedBlobUrl(BUCKET, objectKey(uid, key), 3600)) ?? `/api/3d-assets/file?key=${encodeURIComponent(key)}`;
      }
      return { ...a, urls };
    }),
  );
}

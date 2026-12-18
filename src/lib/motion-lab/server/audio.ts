// ---------------------------------------------------------------------------
// The song, and the finished video — the two things too big for a document.
//
// Deployed, the browser PUTs straight to Supabase Storage through a one-time
// signed link, because a Worker body is capped far below a song. Locally, where
// there is no Storage, the file is posted to the route and written under the
// data directory instead. Either way the KEY IS DERIVED from the account and
// the project id and never taken from the caller, so one project can never
// write over another's — or another account's.
//
// Both live in one bucket under two prefixes, so a project's files are a
// listing away and deleting a project is one prefix.
// ---------------------------------------------------------------------------

import "server-only";

import { ensureBucket, getBlob, isRemoteConfigured, putBlob, signedBlobUrl, signedUploadUrl } from "@/lib/server/blobStore";
import { dataDir } from "@/lib/recall/dataDir";

export const MOTION_BUCKET = "motion-lab";

/** Local uploads travel in a request body, so they are capped. Signed uploads are capped by Storage. */
// Without Supabase there is no object store, so the bytes come through this
// app's own routes — and Next truncates a request body at 10 MB before a route
// ever sees it, which showed up live as a 503 on a 28 MB export rather than
// the size message below. Both limits sit UNDER that cap and are told to the
// browser, so it can decline before sending instead of failing after.
// With Supabase configured neither applies: the browser PUTs to a signed
// storage URL and nothing passes through here.
export const MAX_LOCAL_AUDIO = 9 * 1024 * 1024;
export const MAX_LOCAL_VIDEO = 9 * 1024 * 1024;

const safe = (s: string) => s.replace(/[^a-z0-9_-]/gi, "").slice(0, 80) || "x";

export const audioKey = (uid: string, projectId: string) => `audio/${safe(uid)}/${safe(projectId)}`;
export const renderKey = (uid: string, projectId: string, renderId: string) =>
  `video/${safe(uid)}/${safe(projectId)}/${safe(renderId)}`;

/** A one-time upload link, or null on a local hub (post the file to the route instead). */
export async function uploadLink(key: string): Promise<string | null> {
  if (!isRemoteConfigured()) return null;
  await ensureBucket(MOTION_BUCKET);
  return signedUploadUrl(MOTION_BUCKET, key);
}

export async function put(key: string, bytes: Buffer, type: string, max: number): Promise<boolean> {
  if (bytes.length > max) return false;
  await ensureBucket(MOTION_BUCKET);
  return Boolean(await putBlob(MOTION_BUCKET, key, dataDir(), bytes, type));
}

/** A link the browser can use for an hour (deployed), or null — then stream the bytes. */
export async function readLink(key: string, downloadAs?: string): Promise<string | null> {
  return signedBlobUrl(MOTION_BUCKET, key, 3600, downloadAs);
}

export async function read(key: string): Promise<Buffer | null> {
  return getBlob(MOTION_BUCKET, key, dataDir());
}

/** Does it exist yet? A signed upload cannot tell the hub it finished. */
export async function exists(key: string): Promise<boolean> {
  if (isRemoteConfigured()) return Boolean(await signedBlobUrl(MOTION_BUCKET, key, 60));
  return Boolean(await getBlob(MOTION_BUCKET, key, dataDir()));
}

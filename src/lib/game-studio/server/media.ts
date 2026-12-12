import "server-only";

// Reference pictures for Game Studio projects: stored in the private
// `game-studio` bucket (or a file locally) and served back through
// /api/game-studio/media, so a project document holds links, not megabytes.

import { createHash } from "node:crypto";
import { ensureBucket, getBlob, putBlob } from "@/lib/server/blobStore";
import { dataDir } from "@/lib/recall/dataDir";

export const BUCKET = "game-studio";

function dir(): string {
  return `${dataDir()}/game-studio-media`;
}

function safeUid(uid: string): string {
  return uid.replace(/[^a-zA-Z0-9-]/g, "");
}

/** Save a data-URL picture; returns its served URL, or null if it was not a picture. */
export async function storeImage(uid: string, dataUrl: string): Promise<string | null> {
  const m = /^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl.trim());
  if (!m) return null;
  const bytes = Buffer.from(m[2], "base64");
  if (bytes.length > 6 * 1024 * 1024) return null;
  const ext = m[1].endsWith("png") ? "png" : m[1].endsWith("webp") ? "webp" : "jpg";
  const hash = createHash("sha256").update(bytes).digest("hex").slice(0, 24);
  const key = `${safeUid(uid)}/${hash}.${ext}`;
  await ensureBucket(BUCKET);
  const ok = await putBlob(BUCKET, key, dir(), bytes, m[1]);
  return ok ? `/api/game-studio/media?k=${encodeURIComponent(key)}` : null;
}

/** Read a stored picture, only from the asking account's own folder. */
export async function readImage(uid: string, key: string): Promise<{ bytes: Buffer; type: string } | null> {
  if (!/^[a-zA-Z0-9-]+\/[a-f0-9]{24}\.(png|jpg|webp)$/.test(key)) return null;
  if (!key.startsWith(`${safeUid(uid)}/`)) return null;
  const bytes = await getBlob(BUCKET, key, dir());
  if (!bytes) return null;
  const type = key.endsWith(".png") ? "image/png" : key.endsWith(".webp") ? "image/webp" : "image/jpeg";
  return { bytes, type };
}

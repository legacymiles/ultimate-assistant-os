// ---------------------------------------------------------------------------
// Turning bytes into a stored, served image.
//
// Styleprint stores two kinds: reference pictures someone uploaded (private
// forever) and previews or examples it generated (served with the style they
// belong to). Both go through ingest(), both are keyed by their own id, and
// both are streamed by /api/image-studio/styleprint/file, which checks who may
// see them before it reads a byte.
// ---------------------------------------------------------------------------

import "server-only";

import sharp from "sharp";
import { HttpError } from "./access";
import { previewKey, putBytes, refKey } from "./store";

const MAX_BYTES = 12 * 1024 * 1024;

export interface Ingested {
  width: number;
  height: number;
  tint: string;
}

/**
 * Validate an uploaded or generated image by actually decoding it (a renamed
 * file or a script never gets stored), strip its metadata (GPS, camera
 * serials, the photographer's name), store a webp at most 2048 px on its long
 * side plus a 480 px thumbnail, and measure its average colour so a card can
 * show something while the picture loads.
 */
export async function ingest(key: string, dataUrl: string): Promise<Ingested> {
  const m = /^data:image\/[a-z0-9.+-]+;base64,(.+)$/i.exec(dataUrl);
  if (!m) throw new HttpError(400, "That isn't an image file.");
  const buf = Buffer.from(m[1], "base64");
  if (buf.length > MAX_BYTES) throw new HttpError(413, "That image is over 12 MB. Use a smaller one.");
  let meta: sharp.Metadata;
  try {
    meta = await sharp(buf).metadata();
  } catch {
    throw new HttpError(400, "That file couldn't be opened as an image.");
  }
  if (!meta.width || !meta.height) throw new HttpError(400, "That file couldn't be opened as an image.");
  if (meta.width * meta.height > 40_000_000) throw new HttpError(413, "That image is too large to process.");
  const base = sharp(buf).rotate();
  const full = await base
    .clone()
    .resize({ width: 2048, height: 2048, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 84 })
    .toBuffer({ resolveWithObject: true });
  const thumb = await base.clone().resize({ width: 480, withoutEnlargement: true }).webp({ quality: 74 }).toBuffer();
  const { dominant } = await sharp(full.data).stats();
  await putBytes(key, full.data, thumb);
  return { width: full.info.width, height: full.info.height, tint: `rgb(${dominant.r} ${dominant.g} ${dominant.b})` };
}

/** Store a reference picture. Returns what the draft records about it. */
export async function ingestRef(id: string, dataUrl: string): Promise<Ingested> {
  return ingest(refKey(id), dataUrl);
}

/** Store a preview or example. Returns what the Styleprint records about it. */
export async function ingestPreview(id: string, dataUrl: string): Promise<Ingested> {
  return ingest(previewKey(id), dataUrl);
}

/**
 * A reference picture as a data URL, to hand to a vision model. Read from the
 * bucket rather than kept in the draft, so a 2 MB picture is not carried in
 * every row the browser loads.
 */
export async function refDataUrl(id: string): Promise<string | null> {
  const { getBytes } = await import("./store");
  const bytes = await getBytes(refKey(id), false);
  return bytes ? `data:image/webp;base64,${bytes.toString("base64")}` : null;
}

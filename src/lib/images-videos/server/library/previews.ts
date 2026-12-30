import "server-only";

// Small pictures and voice notes: checked by their real bytes, kept in the
// private bucket, and handed out only to someone allowed to see them.

import path from "node:path";
import { deleteBlob, ensureBucket, getBlob, putBlob } from "@/lib/server/blobStore";
import type { NewFile, PreviewRow } from "../../types";
import type { Who } from "../access";
import { Fail, bad, id as asId, notFound } from "../http";
import { across, repo } from "../repo";

export const BUCKET = "media-previews";
export const KB = 1024;
const blobDir = () => path.join(process.env.IMAGES_VIDEOS_DATA_DIR || process.env.RECALL_DATA_DIR || path.join(process.cwd(), ".data"), BUCKET);

export interface Bytes { body: Buffer; mime: string; ext: string }

const ascii = (b: Buffer, from: number, to: number) => b.subarray(from, to).toString("latin1");
/** What the bytes are, whatever the label says. */
export function sniff(b: Buffer): { mime: string; ext: string } | null {
  if (b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { mime: "image/jpeg", ext: "jpg" };
  if (ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 12) === "WEBP") return { mime: "image/webp", ext: "webp" };
  if (ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 12) === "WAVE") return { mime: "audio/wav", ext: "wav" };
  if (b.readUInt32BE(0) === 0x1a45dfa3) return { mime: "audio/webm", ext: "webm" };
  if (ascii(b, 4, 8) === "ftyp") return { mime: "audio/mp4", ext: "m4a" };
  if (ascii(b, 0, 4) === "OggS") return { mime: "audio/ogg", ext: "ogg" };
  return null;
}

/** A data: URL as bytes of a kind we accept, or null. */
export function fromDataUrl(v: unknown, family: "image" | "audio", maxBytes: number): Bytes | "too_big" | null {
  if (typeof v !== "string") return null;
  const m = /^data:[^,]{0,120};base64,/i.exec(v);
  if (!m) return null;
  const b64 = v.slice(m[0].length);
  if (b64.length > Math.ceil(maxBytes / 3) * 4 + 4) return "too_big";
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) return null;
  const body = Buffer.from(b64, "base64"), kind = sniff(body);
  if (body.length > maxBytes) return "too_big";
  return kind?.mime.startsWith(`${family}/`) ? { body, ...kind } : null;
}

export type ReadPreview = Bytes & Pick<PreviewRow, "variant" | "width" | "height">;
const VARIANTS = ["thumb", "poster", "strip"] as const;

/** One file's previews, inside the budget that keeps a thousand photos under 40 MB. */
export function readPreviews(v: unknown, name: string): ReadPreview[] {
  if (!Array.isArray(v) || v.length > 3) throw bad(`The small picture of ${name} didn't come through right.`);
  const out = v.map((raw) => {
    const p = (raw ?? {}) as Partial<NewFile["previews"][number]>;
    const variant = VARIANTS.find((x) => x === p.variant);
    const img = fromDataUrl(p.dataUrl, "image", (variant === "thumb" ? 40 : 120) * KB);
    if (img === "too_big") throw new Fail(413, "preview_too_big", `The small picture of ${name} is too big.`, { label: "Try again", action: "retry" });
    if (!variant || !img) throw bad(`The small picture of ${name} has to be a WebP or a JPEG.`);
    const side = (n: unknown) => (Number.isInteger(n) && (n as number) > 0 && (n as number) <= 20_000 ? (n as number) : null);
    return { ...img, variant, width: side(p.width), height: side(p.height) };
  });
  if (new Set(out.map((p) => p.variant)).size !== out.length) throw bad(`${name} came with the same small picture twice.`);
  if (out.filter((p) => p.variant !== "thumb").reduce((n, p) => n + p.body.length, 0) > 120 * KB) {
    throw new Fail(413, "preview_too_big", `The small pictures of ${name} are too big together.`, { label: "Try again", action: "retry" });
  }
  return out;
}

export async function store(key: string, b: Bytes): Promise<void> {
  if (!(await ensureBucket(BUCKET)) || !(await putBlob(BUCKET, key, blobDir(), b.body, b.mime))) {
    throw new Fail(503, "storage", "We couldn't save that just now. Your original is untouched.", { label: "Try again", action: "retry" });
  }
}
export const unstore = (key: string) => deleteBlob(BUCKET, key, blobDir());

const NOTE = /^note-(.+)$/;

/** The bytes for one preview, or a plain 404 for anyone who may not see it. */
export async function previewResponse(who: Who, rawId: string, variant: string): Promise<Response> {
  const mediaId = asId(rawId, "that picture");
  const [file] = await across("media_files", { id: mediaId }, 1);
  const mine = file?.user_id === who.id;
  if (!file || (!mine && !(file.room_id && (await (await import("../rooms")).mayPlay(who, mediaId))))) throw notFound("that picture");
  const db = mine ? who.db : repo(file.user_id, { as: "server" });

  let key: string, bucket: string;
  const note = NOTE.exec(variant)?.[1];
  if (note) {
    // Voice notes are the family's own, never a client's.
    const row = mine ? await db.get("media_notes", { id: asId(note, "that voice note"), media_id: mediaId }) : null;
    if (!row?.audio_key) throw notFound("that voice note");
    [key, bucket] = [row.audio_key, BUCKET];
  } else {
    const v = VARIANTS.find((x) => x === variant);
    const row = v && (await db.get("media_previews", { media_id: mediaId, variant: v }));
    if (!row) throw notFound("that picture");
    [key, bucket] = [row.object_key, row.bucket];
  }
  const cache = mine ? "private, max-age=86400" : "private, max-age=60";
  if (bucket === "sample") {
    if (!/^[\w-]+\.(jpg|jpeg|webp|png)$/.test(key)) throw notFound("that picture");
    return new Response(null, { status: 302, headers: { location: `/images-videos/sample/${key}`, "cache-control": cache } });
  }
  const body = await getBlob(BUCKET, key, blobDir()), kind = body && sniff(body);
  if (!body || !kind) throw notFound("that picture");
  return new Response(new Uint8Array(body), {
    headers: {
      "content-type": kind.mime, "content-length": String(body.length), "cache-control": cache,
      "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; sandbox", "content-disposition": "inline",
    },
  });
}

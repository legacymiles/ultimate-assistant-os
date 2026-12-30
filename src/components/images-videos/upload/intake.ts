"use client";

// From "these files" to "on their way": a small picture and the length are read
// on this device, the file gets its row, and the original goes to the uploader.
// Picking a video by hand is the yes, so nothing waits on the table.

import { reportCaught } from "@/lib/site-errors/client";
import { api } from "@/lib/images-videos/client";
import { encodeUnder, fit, scaled } from "@/lib/images-videos/sort/canvas";
import { mimeOf } from "@/lib/images-videos/sort/engine";
import { readVideo } from "@/lib/images-videos/sort/video";
import type { NewFile, UploadView } from "@/lib/images-videos/types";
import { uploader, type AddEntry, type FileHandle } from "@/lib/images-videos/upload";

export interface Picked { file: File; handle?: FileHandle }
/** Camera formats a browser has no name for. */
const CAMERA: Record<string, string> = { mxf: "video/mxf", mts: "video/mp2t", m2ts: "video/mp2t", mkv: "video/x-matroska", avi: "video/x-msvideo", mpg: "video/mpeg", "3gp": "video/3gpp" };
function typeOf(f: File): string {
  const known = mimeOf(f);
  return known === "application/octet-stream" ? CAMERA[f.name.split(".").pop()!.toLowerCase()] ?? known : known;
}

/** Small pictures for this visit, so the list shows a face before the server has one. */
export const looks = new Map<string, string>();

async function look(file: File, kind: "video" | "photo"): Promise<Pick<NewFile, "width" | "height" | "durationMs" | "previews" | "phash" | "sharpness">> {
  const none = { width: null, height: null, durationMs: null, previews: [], phash: null, sharpness: null };
  try {
    if (kind === "video") {
      const v = await readVideo(file, async (frame) => { frame.close(); return {}; });
      return { width: v.width, height: v.height, durationMs: v.durationMs, previews: v.previews, phash: v.phash, sharpness: v.sharpness };
    }
    const bmp = await createImageBitmap(file), [w, h] = fit(bmp.width, bmp.height, 480);
    const thumb = await encodeUnder(scaled(bmp, w, h), 38_000);
    const out = { ...none, width: bmp.width, height: bmp.height, previews: [{ variant: "thumb" as const, ...thumb }] };
    bmp.close();
    return out;
  } catch {
    return none; // a camera format this browser can't open: it uploads all the same, only without a picture
  }
}

/** Hands every file over. `elsewhere` is what the server says was cut off, maybe on another device. Returns what was left out: photos meant for the sorting table, and files that are neither. */
export async function sendIn(picked: Picked[], roomId: string | null, step: (done: number, name: string) => void, elsewhere: UploadView[] = []): Promise<{ photos: string[]; other: string[] }> {
  const out = { photos: [] as string[], other: [] as string[] };
  for (const [i, { file: raw, handle }] of picked.entries()) {
    step(i, raw.name);
    const mime = typeOf(raw), kind = mime.startsWith("video/") ? "video" : "photo";
    if (!raw.size || !/^(video|image)\//.test(mime) || mime.includes("svg")) { out.other.push(raw.name); continue; }
    // Family photos get sorted into piles first. That happens on the Add photos page.
    if (!roomId && kind === "photo") { out.photos.push(raw.name); continue; }
    // One that was cut off carries on instead of starting a second copy.
    const here = uploader.items();
    const cut = here.find((x) => x.phase === "needs_file" && x.name === raw.name && x.bytes === raw.size)?.mediaId
      ?? elsewhere.find((u) => u.name === raw.name && u.bytesTotal === raw.size && !here.some((x) => x.mediaId === u.mediaId))?.id;
    if (cut && (await uploader.resume(cut, raw))) continue;
    const file = raw.type ? raw : new File([raw], raw.name, { type: mime, lastModified: raw.lastModified });
    const id = crypto.randomUUID(), seen = await look(file, kind);
    const picture = seen.previews.find((p) => p.variant !== "strip")?.dataUrl;
    if (picture) looks.set(id, picture);
    const row: NewFile = {
      id, kind, name: file.name, mime, bytes: file.size, ...seen, takenAt: file.lastModified ? new Date(file.lastModified).toISOString() : null, takenAtSource: "file",
      duplicateOf: null, source: roomId ? "room" : "upload", deviceRef: null, roomId, words: [],
    };
    try {
      await api.post("files", { files: [row], piles: [] });
    } catch (e) {
      // In a room the uploader makes the row itself; only the small picture is missing then.
      if (!roomId) throw e;
      reportCaught(e, "images-videos/upload/row");
    }
    const entry: AddEntry = { file, mediaId: id, handle };
    await uploader.add([entry], roomId ? { roomId } : {});
  }
  step(picked.length, "");
  return out;
}

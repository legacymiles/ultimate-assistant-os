// ---------------------------------------------------------------------------
// The sort: 25 files at a time, each saved as soon as it is done, piles after
// every batch. No network here. The analyzer (the worker) is handed in, so the
// rules are tested without a browser.
// ---------------------------------------------------------------------------

import { phoneRefOf } from "./phone";
import type { NewFile } from "../types";
import { categorize } from "./classify";
import { doubleOf } from "./doubles";
import { readExif, readMovieDate } from "./exif";
import { buildPiles } from "./piles";
import type { SortStore } from "./store";
import type { Analysis, Analyzer, FaceRecord, FileRecord, SortOptions, SortProblem, SortProgress, SortUpdate } from "./types";

export const BATCH = 25;
const HEAD = 256 * 1024;

const VIDEO = /\.(mp4|mov|m4v|webm|mkv|avi|3gp)$/i;
const MIMES: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", heic: "image/heic", heif: "image/heif", avif: "image/avif", mp4: "video/mp4", mov: "video/quicktime", m4v: "video/mp4", webm: "video/webm" };
export const mimeOf = (f: File) => f.type || MIMES[f.name.split(".").pop()!.toLowerCase()] || "application/octet-stream";

/** The same bytes always get the same id, whatever the file is called. */
export async function fileId(file: Blob): Promise<string> {
  const parts = [await file.slice(0, HEAD).arrayBuffer(), await file.slice(Math.max(0, file.size - HEAD)).arrayBuffer()];
  const all = new Uint8Array(parts[0].byteLength + parts[1].byteLength + 8);
  all.set(new Uint8Array(parts[0]), 0);
  all.set(new Uint8Array(parts[1]), parts[0].byteLength);
  new DataView(all.buffer).setFloat64(all.length - 8, file.size);
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", all)).slice(0, 16);
  h[6] = (h[6] & 15) | 64;
  h[8] = (h[8] & 63) | 128;
  const x = [...h].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
}

function whyNot(file: File, err: unknown): string {
  if (/\.(heic|heif)$/i.test(file.name)) return "This browser can't open iPhone HEIC photos. It's kept here; open it on the iPhone, or save it as JPEG.";
  if (mimeOf(file).startsWith("video/")) return "This browser can't play this video's format. It's kept as it is.";
  if (!/^(image|video)\//.test(mimeOf(file))) return "This isn't a photo or a video we know. It's kept as it is.";
  return err instanceof Error && /model|checksum|fetch|wasm/i.test(err.message)
    ? "The sorting helper didn't load, so this one wasn't looked at. Try again."
    : "This file wouldn't open. It may be damaged. It's kept as it is.";
}
const helperFailed = (reason: string) => reason.startsWith("The sorting helper");

async function headAndTail(file: File, size: number): Promise<Uint8Array[]> {
  const head = new Uint8Array(await file.slice(0, size).arrayBuffer());
  return file.size > size ? [head, new Uint8Array(await file.slice(file.size - size).arrayBuffer())] : [head];
}

export interface EngineDeps {
  store: SortStore;
  analyzer: Analyzer;
  onError?: (err: unknown, where: string) => void;
  now?: () => number;
}

export async function* runSort(files: File[], onProgress: (p: SortProgress) => void, opts: SortOptions, deps: EngineDeps): AsyncGenerator<SortUpdate> {
  const { store, analyzer } = deps;
  const now = deps.now ?? Date.now;
  const faces = opts.faceGrouping === true;
  const known = faces ? (opts.known ?? []) : [];
  if (faces) await store.purge(now());
  else await store.dropUnnamed();

  const state = await store.state();
  const have = (await store.files()).map((r) => ({ id: r.id, hash: r.file.phash ?? undefined, name: r.file.name, size: r.file.bytes, takenAt: r.file.takenAtSource === "exif" ? (r.file.takenAt ?? undefined) : undefined, original: !r.file.duplicateOf }));
  const run = new Map<string, FileRecord>();
  const faceRecords = new Map((faces ? await store.faces() : []).map((f) => [f.id, f]));
  const problems: SortProblem[] = [];
  let done = 0, doubles = 0, resumable = true;
  const total = files.length;

  // Keep a copy to carry on from if the tab closes. No room is not a failure.
  const ids: string[] = [];
  for (const file of files) {
    const id = await fileId(file);
    ids.push(id);
    if (!resumable) continue;
    const rec = await store.file(id);
    if (rec && (rec.facesDone || !faces)) continue;
    try {
      await store.enqueue(id, file);
    } catch {
      resumable = false; // told to the person through SortUpdate.resumable
    }
  }

  const update = (batch: NewFile[], stopped: SortUpdate["stopped"]): SortUpdate => ({
    done, total, files: batch, problems: [...problems], doubles, resumable, stopped,
    piles: buildPiles([...run.values()], [...faceRecords.values()], known, state, now()).piles,
  });

  let batch: NewFile[] = [];
  for (let i = 0; i < files.length; i++) {
    if (opts.signal?.aborted) {
      const last = update(batch, { reason: "canceled", notAdded: total - done });
      await store.putState(state);
      for (const q of await store.queue()) await store.dequeue(q.id);
      yield last;
      return;
    }
    const file = files[i], id = ids[i];
    onProgress({ done, total, name: file.name });
    try {
      if (!run.has(id)) {
        let rec = await store.file(id);
        let previews: NewFile["previews"] = [];
        // A helper that failed to load last time is tried again.
        if (rec && (rec.facesDone || !faces) && !(rec.problem && helperFailed(rec.problem))) previews = await store.previews(id);
        else {
          const made = await analyzeOne(file, id, faces, opts, deps, rec ? [] : have);
          if (rec) made.rec.file.duplicateOf = rec.file.duplicateOf;
          rec = made.rec;
          previews = made.previews;
          await store.putFaces(made.faces);
          await store.putFile(rec, previews);
          for (const f of made.faces) faceRecords.set(f.id, f);
          have.push({ id, hash: rec.file.phash ?? undefined, name: rec.file.name, size: rec.file.bytes, takenAt: rec.file.takenAtSource === "exif" ? (rec.file.takenAt ?? undefined) : undefined, original: !rec.file.duplicateOf });
        }
        run.set(id, rec);
        if (rec.problem) problems.push({ mediaId: id, name: rec.file.name, reason: rec.problem });
        if (rec.file.duplicateOf) doubles++;
        batch.push({ ...rec.file, previews });
      }
      await store.dequeue(id);
    } catch (err) {
      deps.onError?.(err, "images-videos/sort");
      if (!(err instanceof DOMException && /quota/i.test(err.name))) throw err;
      const last = update(batch, { reason: "full", notAdded: total - done });
      yield last;
      return;
    }
    done++;
    onProgress({ done, total, name: file.name });
    if (batch.length >= BATCH || done === total) {
      const out = update(batch, null);
      batch = [];
      await store.putState(state);
      yield out;
    }
  }
}

async function analyzeOne(
  file: File, id: string, faces: boolean, opts: SortOptions, deps: EngineDeps,
  have: { id: string; hash?: string; name: string; size: number; takenAt?: string; original: boolean }[],
): Promise<{ rec: FileRecord; previews: NewFile["previews"]; faces: FaceRecord[] }> {
  const mime = mimeOf(file);
  const kind = mime.startsWith("video/") || VIDEO.test(file.name) ? "video" : "photo";
  let exifDate: string | null = null, camera = false;
  if (kind === "photo") {
    for (const part of await headAndTail(file, 512 * 1024)) {
      const e = readExif(part);
      exifDate ??= e.takenAt;
      camera ||= e.camera;
    }
  } else {
    for (const part of await headAndTail(file, 1024 * 1024)) exifDate ??= readMovieDate(part);
  }

  let got: Analysis | null = null, problem: string | null = null;
  try {
    got = await deps.analyzer.analyze({ file, kind, faces });
  } catch (err) {
    deps.onError?.(err, "images-videos/sort/open");
    problem = whyNot(file, err);
  }

  const takenAt = exifDate ?? (file.lastModified ? new Date(file.lastModified).toISOString() : null);
  const phash = got?.phash ?? null;
  const duplicateOf = doubleOf({ id, hash: phash ?? undefined, name: file.name, size: file.size, takenAt: exifDate ?? undefined }, have.filter((h) => h.original));
  const category = got ? categorize({ kind, name: file.name, mime, camera, width: got.width ?? 0, height: got.height ?? 0, scene: got.scene, text: got.text }) : null;
  const words: NewFile["words"] = [];
  if (category && category !== "meme" && category !== "screenshot") {
    const kindOf = category === "christmas" || category === "thanksgiving" ? "holiday" : category === "beach" ? "place" : category === "cooking" ? "thing" : "event";
    words.push({ label: category[0].toUpperCase() + category.slice(1), kind: kindOf, confidence: Math.round((got!.scene[category] ?? 0) * 100) / 100 });
  }
  const now = (deps.now ?? Date.now)(), phoneRef = phoneRefOf(file);
  return {
    previews: got?.previews ?? [],
    // Belt as well as braces: with grouping off no face is ever stored.
    faces: faces && got
      ? got.faces.map((f, n) => ({
          id: `${id}:${n}`, mediaId: id, signature: f.signature, crop: f.crop, who: f.who, identityId: null, createdAt: now,
          founds: f.size >= 48 && f.score >= 0.85 && f.sharpness >= 25,
        }))
      : [],
    rec: {
      id, camera, category, problem, facesDone: faces,
      file: {
        id, kind, name: file.name, mime, bytes: file.size,
        width: got?.width ?? null, height: got?.height ?? null, durationMs: got?.durationMs ?? null,
        takenAt, takenAtSource: exifDate ? "exif" : "file",
        phash, sharpness: got?.sharpness ?? null, duplicateOf,
        source: phoneRef ? "phone" : (opts.source ?? "upload"), deviceRef: phoneRef, words,
      },
    },
  };
}

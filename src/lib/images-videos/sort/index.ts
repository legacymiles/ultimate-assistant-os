"use client";

// ---------------------------------------------------------------------------
// sortFiles(): the one door the pages use.
//
//   for await (const u of sortFiles(files, onProgress, { faceGrouping, known }))
//     ... POST u.files and u.piles
//
// Everything happens on the device. The only requests are for the model files
// under /images-videos/, the first time.
// ---------------------------------------------------------------------------

import { reportCaught } from "@/lib/site-errors/client";
import { runSort } from "./engine";
import { idbKv, sortStore } from "./store";
import type { Analysis, Analyzer, SortOptions, SortProgress, SortUpdate } from "./types";
import { readVideo } from "./video";

export * from "./types";

/** A picture that takes longer than this has hung the worker; start a new one. */
const PICTURE_MS = 180_000;

export function workerAnalyzer(opts: Pick<SortOptions, "workerUrl" | "assetBase"> = {}): Analyzer {
  const base = opts.assetBase ?? "/images-videos/";
  let worker: Worker | null = null;
  let seq = 0;
  const waiting = new Map<number, { resolve(v: unknown): void; reject(e: Error): void }>();
  const stop = (why: string) => {
    worker?.terminate();
    worker = null;
    for (const w of waiting.values()) w.reject(new Error(why));
    waiting.clear();
  };
  const start = () => {
    const w = opts.workerUrl
      ? new Worker(opts.workerUrl, { type: "module" })
      : new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
    w.onmessage = ({ data }: MessageEvent<{ id: number; result?: unknown; error?: string }>) => {
      const p = waiting.get(data.id);
      waiting.delete(data.id);
      if (data.error !== undefined) p?.reject(new Error(data.error));
      else p?.resolve(data.result);
    };
    w.onerror = () => stop("The sorting helper (model worker) stopped.");
    return w;
  };
  const ask = <T>(msg: Record<string, unknown>, transfer: Transferable[] = []) =>
    new Promise<T>((resolve, reject) => {
      const id = ++seq;
      const timer = setTimeout(() => stop("The sorting helper (model worker) stopped answering."), PICTURE_MS);
      waiting.set(id, {
        resolve: (v) => { clearTimeout(timer); resolve(v as T); },
        reject: (e) => { clearTimeout(timer); reject(e); },
      });
      (worker ??= start()).postMessage({ ...msg, id, base }, transfer);
    });
  return {
    analyze: (job) =>
      job.kind === "video"
        ? readVideo(job.file, (frame) => ask<Record<string, number>>({ type: "scene", frame }, [frame]))
        : ask<Analysis>({ type: "image", job }),
    close: () => stop("Sorting was closed."),
  };
}

export async function* sortFiles(files: File[], onProgress: (p: SortProgress) => void = () => {}, opts: SortOptions = {}): AsyncGenerator<SortUpdate> {
  const analyzer = workerAnalyzer(opts);
  try {
    yield* runSort(files, onProgress, opts, { store: sortStore(idbKv()), analyzer, onError: reportCaught });
  } finally {
    analyzer.close();
  }
}

/** Files still waiting from a sort that was cut off (a closed tab). */
export async function pendingSort(): Promise<number> {
  return (await sortStore(idbKv()).queue()).length;
}

export async function* resumeSort(onProgress: (p: SortProgress) => void = () => {}, opts: SortOptions = {}): AsyncGenerator<SortUpdate> {
  const queued = await sortStore(idbKv()).queue();
  if (queued.length) yield* sortFiles(queued.map((q) => q.file), onProgress, opts);
}

export async function discardPending(): Promise<void> {
  const store = sortStore(idbKv());
  for (const q of await store.queue()) await store.dequeue(q.id);
}

"use client";

// The page's one uploader. It lives outside React, so moving between pages or
// hiding the tab does not stop it.

import { reportCaught } from "@/lib/site-errors/client";
import { api } from "../client";
import { hashBlob } from "./sha256";
import { idbStore } from "./store";
import { createUploader, type Uploader } from "./uploader";

export type { AddEntry, UploadItem, UploadPhase } from "./uploader";
export type { FileHandle } from "./store";

let worker: Worker | null = null;
let next = 0;
const waiting = new Map<number, { resolve(s: string): void; reject(e: Error): void }>();

function hash(blob: Blob): Promise<string> {
  if (typeof Worker === "undefined") return hashBlob(blob);
  if (!worker) {
    worker = new Worker(new URL("./hash.worker.ts", import.meta.url));
    worker.onmessage = (e: MessageEvent<{ id: number; sha256?: string; error?: string }>) => {
      const w = waiting.get(e.data.id);
      waiting.delete(e.data.id);
      if (e.data.sha256) w?.resolve(e.data.sha256);
      else w?.reject(new Error(e.data.error ?? "could not read the file"));
    };
    worker.onerror = () => {
      for (const w of waiting.values()) w.reject(new Error("could not read the file"));
      waiting.clear();
      worker = null;
    };
  }
  return new Promise((resolve, reject) => {
    waiting.set(++next, { resolve, reject });
    worker!.postMessage({ id: next, blob });
  });
}

async function lock(key: string, work: () => Promise<void>): Promise<boolean> {
  if (!navigator.locks) return work().then(() => true);
  return navigator.locks.request(key, { ifAvailable: true }, async (got) => {
    if (got) await work();
    return !!got;
  });
}

let one: Uploader | null = null;
function make(): Uploader {
  const u = createUploader({ api, store: idbStore(), fetch: (...a) => fetch(...a), hash, report: (e, w) => reportCaught(e, w), lock });
  window.addEventListener("online", () => u.online());
  // Coming back to the tab: files kept meanwhile (here or on another device) start now.
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") void u.check(); });
  return u;
}
const get = () => (one ??= make());

export const uploader: Pick<Uploader, "add" | "hold" | "resume" | "pause" | "cancel" | "check" | "subscribe" | "items" | "idle"> = {
  add: (files, opts) => get().add(files, opts),
  hold: (mediaId, blob, name) => get().hold(mediaId, blob, name),
  resume: (id, file) => get().resume(id, file),
  pause: (id) => get().pause(id),
  cancel: (id) => get().cancel(id),
  check: () => get().check(),
  subscribe: (fn) => get().subscribe(fn),
  items: () => get().items(),
  idle: () => get().idle(),
};

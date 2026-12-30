// The upload engine. Pieces go straight to Drive; the app's server only opens
// the upload, says where to carry on, and checks the result.

import type { Receipt, UploadView } from "../types";
import { fingerprint as fingerprintOf } from "./sha256";
import type { FileHandle, Held, UploadStore } from "./store";

export const PIECE = 8 * 1024 * 1024;
const AT_ONCE = 2;
/** Larger than this is not copied into the browser's storage; after a reload it is picked again. */
const MAX_COPY = 500 * 1024 * 1024;
const TRIES = 8;

export type UploadPhase = "held" | "queued" | "uploading" | "checking" | "done" | "paused" | "needs_file" | "failed";
export interface UploadItem {
  mediaId: string;
  uploadId: string | null;
  roomId: string | null;
  name: string;
  bytes: number;
  sent: number;
  phase: UploadPhase;
  driveName: string;
  /** Bytes per second over the current run; 0 when idle. */
  speed: number;
  error: string | null;
  button: { label: string; action?: string; href?: string } | null;
  receipt: Receipt | null;
}

export interface UploaderApi {
  get<T>(path: string): Promise<T>;
  post<T>(path: string, body?: unknown): Promise<T>;
  del<T>(path: string): Promise<T>;
}
export interface UploaderDeps {
  api: UploaderApi;
  store: UploadStore;
  fetch: typeof fetch;
  hash: (blob: Blob) => Promise<string>;
  report?: (err: unknown, where: string) => void;
  sleep?: (ms: number) => Promise<void>;
  /** One tab at a time per file. Resolves false when another tab has it. */
  lock?: (key: string, work: () => Promise<void>) => Promise<boolean>;
}

export interface AddEntry { file: File; mediaId?: string; handle?: FileHandle }

type Failure = { code?: string; status?: number; message?: string; button?: UploadItem["button"] };
class Stop extends Error {
  constructor(public phase: UploadPhase, message: string, public button: UploadItem["button"] = null) { super(message); }
}
const TRY_AGAIN = { label: "Try again", action: "retry" };
const CARRY_ON = { label: "Carry on", action: "retry" };
const PICK = { label: "Pick the same file", action: "pick" };

export function createUploader(deps: UploaderDeps) {
  const items = new Map<string, UploadItem>();
  const held = new Map<string, Held>();
  const bytes = new Map<string, Blob>();
  const running = new Map<string, Promise<void>>();
  const cancelled = new Set<string>();
  /** Between two pieces is where a pause or a cancel takes hold. */
  const mayGoOn = (id: string) => {
    if (cancelled.has(id)) throw new Stop("paused", "Cancelled.");
    if (held.get(id)?.resting) throw new Stop("paused", "Paused.", CARRY_ON);
  };
  const listeners = new Set<(items: UploadItem[]) => void>();
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let wake: (() => void)[] = [];
  let loading: Promise<void> | null = null;

  const list = () => [...items.values()];
  const emit = () => { for (const fn of listeners) fn(list()); };
  const set = (id: string, patch: Partial<UploadItem>) => {
    const item = items.get(id);
    if (item) { items.set(id, { ...item, ...patch }); emit(); }
  };

  const save = async (h: Held) => {
    held.set(h.mediaId, h);
    try {
      await deps.store.put(h);
    } catch (e) {
      // No room to copy the bytes: keep the note, so a reload can ask for the file again.
      if (!h.blob) return deps.report?.(e, "images-videos/upload/store");
      const { blob: _dropped, ...note } = h;
      await deps.store.put(note).catch((err) => deps.report?.(err, "images-videos/upload/store"));
    }
  };

  const show = (h: Held, phase: UploadPhase, patch: Partial<UploadItem> = {}) => {
    items.set(h.mediaId, {
      mediaId: h.mediaId, uploadId: h.uploadId ?? null, roomId: h.roomId ?? null, name: h.name, bytes: h.size, sent: h.confirmed,
      phase, driveName: "", speed: 0, error: null, button: null, receipt: null, ...patch,
    });
    emit();
  };

  /** The bytes of a waiting file, if this device can still reach them. */
  async function source(h: Held): Promise<Blob | null> {
    const inMemory = bytes.get(h.mediaId) ?? h.blob;
    if (inMemory) return inMemory;
    if (!h.handle) return null;
    try {
      if (h.handle.queryPermission && (await h.handle.queryPermission({ mode: "read" })) !== "granted") return null;
      const file = await h.handle.getFile();
      return (await fingerprintOf(file)) === h.fingerprint ? file : null;
    } catch {
      return null; // moved or deleted: the person is asked to pick it again
    }
  }

  async function load() {
    for (const h of await deps.store.all()) {
      if (items.has(h.mediaId)) continue;
      held.set(h.mediaId, h);
      if (!(await source(h))) show(h, "needs_file", { error: "Pick the same file to carry on.", button: PICK });
      else if (h.resting) show(h, "paused", { error: "Paused.", button: CARRY_ON });
      else show(h, h.held ? "held" : "queued");
    }
  }
  const ready = () => (loading ??= load().catch((e) => { loading = null; deps.report?.(e, "images-videos/upload/load"); }));

  function pump() {
    for (const item of items.values()) {
      if (running.size >= AT_ONCE) return;
      if (item.phase !== "queued" || running.has(item.mediaId)) continue;
      const id = item.mediaId;
      let mine = false;
      const work = async () => { mine = true; await upload(id); };
      const run = Promise.resolve()
        .then(() => (deps.lock ? deps.lock(`iv-upload-${id}`, work) : work().then(() => true)))
        .then((got) => { if (!got && !mine) set(id, { phase: "paused", error: "Another tab is sending this one.", button: TRY_AGAIN }); })
        .catch((e) => { deps.report?.(e, "images-videos/upload"); set(id, { phase: "failed", error: "That didn't go through. Your file is safe here.", button: TRY_AGAIN }); })
        .finally(() => { running.delete(id); pump(); if (!running.size) { wake.forEach((r) => r()); wake = []; } });
      running.set(id, run);
    }
  }

  /** Retries a call while the line is down; refusals go straight up. */
  async function patiently<T>(id: string, work: () => Promise<T>): Promise<T> {
    for (let i = 1; ; i++) {
      mayGoOn(id);
      try {
        return await work();
      } catch (e) {
        const f = e as Failure;
        const passing = f.status === undefined || f.status === 0 || f.status === 429 || f.status >= 500 || f.code === "drive";
        if (e instanceof Stop || !passing) throw e;
        if (i >= TRIES) throw new Stop("paused", "The connection keeps dropping. Your file is safe here.", TRY_AGAIN);
        await sleep(Math.min(60_000, 1000 * 2 ** (i - 1)) + Math.random() * 500);
      }
    }
  }

  async function send(id: string, blob: Blob, h: Held, restarts = 0): Promise<string> {
    const body = {
      mediaId: h.mediaId, fingerprint: h.fingerprint,
      ...(h.roomId ? { roomId: h.roomId, file: { name: h.name, mime: h.mime, bytes: h.size } } : {}),
    };
    const startOver = () => {
      if (restarts >= 3) throw new Stop("failed", "This upload keeps starting over. Try again in a while.", TRY_AGAIN);
      h.confirmed = 0;
      return send(id, blob, h, restarts + 1);
    };
    const { upload, url } = await patiently(id, () => deps.api.post<{ upload: UploadView; url: string }>("uploads", body));
    h.uploadId = upload.id;
    await save(h);
    set(id, { uploadId: upload.id, driveName: upload.driveName });
    const where = async (problem = "") => (await deps.api.get<{ offset: number }>(`uploads/${upload.id}${problem}`)).offset;

    try {
      let offset = await patiently(id, () => where());
      const started = Date.now(), from = offset;
      let drops = 0;
      while (offset < h.size) {
        mayGoOn(id);
        h.confirmed = offset;
        set(id, { phase: "uploading", error: null, button: null, sent: offset, speed: offset > from ? (offset - from) / Math.max(1, (Date.now() - started) / 1000) : 0 });
        const end = Math.min(offset + PIECE, h.size);
        let res: Response | null = null;
        try {
          res = await deps.fetch(url, { method: "PUT", headers: { "content-range": `bytes ${offset}-${end - 1}/${h.size}` }, body: blob.slice(offset, end) });
        } catch {
          res = null; // the line dropped mid-piece; the server is asked how far it got
        }
        if (res?.status === 200 || res?.status === 201) break;
        if (res?.status === 308) {
          // Google does not always let a page read Range, so the server is asked when it is hidden.
          const m = /bytes=0-(\d+)/.exec(res.headers.get("range") ?? "");
          const next = m ? Number(m[1]) + 1 : await patiently(id, () => where());
          if (next > offset) { offset = next; drops = 0; await save(h); continue; }
        } else if (res && (res.status === 404 || res.status === 410)) {
          await patiently(id, () => deps.api.del(`uploads/${upload.id}`));
          return startOver();
        } else if (res && res.status === 403) {
          await patiently(id, () => where("?problem=full"));
        }
        if (++drops >= TRIES) throw new Stop("paused", "The connection keeps dropping. Your file is safe here.", TRY_AGAIN);
        await sleep(Math.min(60_000, 1000 * 2 ** (drops - 1)) + Math.random() * 500);
        offset = await patiently(id, () => where());
      }
      h.confirmed = h.size;
      set(id, { sent: h.size, speed: 0 });
      return upload.id;
    } catch (e) {
      const code = (e as Failure).code;
      if (code === "drive_full" || code === "upload_expired") return startOver();
      throw e;
    }
  }

  async function upload(id: string): Promise<void> {
    const h = held.get(id);
    if (!h) return;
    const blob = await source(h);
    if (!blob) return show(h, "needs_file", { error: "Pick the same file to carry on.", button: PICK });
    set(id, { phase: "uploading", error: null, button: null });
    try {
      // Hashed alongside the sending; kept, so a reload does not start it again.
      const hashing = h.sha256 ? Promise.resolve(h.sha256) : deps.hash(blob).then((s) => (h.sha256 = s));
      hashing.catch(() => { /* awaited below, where it is handled */ });
      for (let round = 0; ; round++) {
        const uploadId = await send(id, blob, h);
        set(id, { phase: "checking" });
        const sha256 = await hashing;
        try {
          const { receipt } = await patiently(id, () => deps.api.post<{ receipt: Receipt }>(`uploads/${uploadId}`, { sha256 }));
          if (receipt.state !== "verified") return set(id, { phase: "paused", receipt, error: "Sent. Waiting for Drive to confirm it.", button: TRY_AGAIN });
          return await finished(id, receipt);
        } catch (e) {
          const code = (e as Failure).code;
          if (round < 2 && (code === "mismatch" || code === "still_uploading" || code === "upload_expired")) { set(id, { phase: "uploading" }); continue; }
          throw e;
        }
      }
    } catch (e) {
      const f = e as Failure;
      if (cancelled.has(id)) return;
      if (f.code === "already_safe") return finished(id, null);
      if (f.code === "not_approved") h.held = true;
      await save(h);
      // Carried on again before the pause took hold.
      if (e instanceof Stop && e.button === CARRY_ON && !h.resting) return set(id, { phase: "queued", error: null, button: null });
      if (e instanceof Stop) return set(id, { phase: e.phase, error: e.message, button: e.button, speed: 0 });
      if (f.code === "not_approved") return set(id, { phase: "held" });
      if (f.code === "different_file") return set(id, { phase: "needs_file", error: f.message ?? null, button: PICK });
      if (f.status === undefined) deps.report?.(e, "images-videos/upload");
      set(id, { phase: "failed", error: f.message ?? "That didn't go through. Your file is safe here.", button: f.button ?? TRY_AGAIN, speed: 0 });
    }
  }

  /** Checked in Drive: only now is this device's copy let go. */
  async function finished(id: string, receipt: Receipt | null) {
    await deps.store.remove(id).catch((e) => deps.report?.(e, "images-videos/upload/store"));
    held.delete(id);
    bytes.delete(id);
    set(id, { phase: "done", sent: items.get(id)?.bytes ?? 0, receipt, error: null, button: null, speed: 0 });
  }

  /** Ask which kept files Drive still needs, and start any this device holds. */
  async function check(): Promise<void> {
    await ready();
    if (list().some((i) => i.phase === "held")) {
      try {
        const { wanted } = await deps.api.get<{ wanted: string[] }>("uploads?wanted=1");
        for (const id of wanted) {
          const h = held.get(id);
          if (h?.held && items.get(id)?.phase === "held") { h.held = false; await save(h); set(id, { phase: "queued" }); }
        }
      } catch (e) {
        // Asked again on the next check; a failure here loses nothing.
        if ((e as Failure).status === undefined) deps.report?.(e, "images-videos/upload/wanted");
      }
    }
    pump();
  }

  const keep = (blob: Blob) => (blob.size <= MAX_COPY ? blob : undefined);

  return {
    /**
     * Hand over originals. For a client room pass `{roomId}` and they go at once.
     * Otherwise each needs the `mediaId` it was filed under, and waits until kept.
     */
    async add(entries: (File | AddEntry)[], opts: { roomId?: string } = {}): Promise<string[]> {
      await ready();
      const ids: string[] = [];
      for (const raw of entries) {
        const e: AddEntry = "file" in raw ? raw : { file: raw };
        if (!opts.roomId && !e.mediaId) throw new Error("uploader.add needs the mediaId the file was filed under");
        const mediaId = e.mediaId ?? crypto.randomUUID();
        const f = e.file;
        if (!f.size) { deps.report?.(new Error("empty file"), "images-videos/upload/empty"); continue; }
        // Already on its way: adding it again must not reset it.
        if (running.has(mediaId)) { ids.push(mediaId); continue; }
        const h: Held = {
          mediaId, name: f.name, mime: f.type || "application/octet-stream", size: f.size, fingerprint: await fingerprintOf(f),
          roomId: opts.roomId, confirmed: 0, held: !opts.roomId, handle: e.handle, blob: e.handle ? undefined : keep(f),
        };
        cancelled.delete(mediaId);
        bytes.set(mediaId, f);
        await save(h);
        show(h, h.held ? "held" : "queued");
        ids.push(mediaId);
      }
      await check();
      return ids;
    },
    /** Keep the original of a file that already has a row; it goes once the row is approved. */
    async hold(mediaId: string, blob: Blob, name: string): Promise<void> {
      await ready();
      if (!blob.size) return void deps.report?.(new Error("empty file"), "images-videos/upload/empty");
      const phase = items.get(mediaId)?.phase;
      if (phase === "done" || running.has(mediaId)) return;
      const old = held.get(mediaId);
      bytes.set(mediaId, blob);
      cancelled.delete(mediaId);
      if (old && phase !== "needs_file") return check();
      const h: Held = {
        ...old, mediaId, name, mime: blob.type || "application/octet-stream", size: blob.size,
        fingerprint: old?.fingerprint ?? (await fingerprintOf(blob, name)), confirmed: old?.confirmed ?? 0,
        held: old ? old.held : true, blob: keep(blob),
      };
      await save(h);
      show(h, h.held ? "held" : "queued");
      await check();
    },
    /** Try again, or carry on with the file picked again. `id` is a mediaId or an upload id. */
    async resume(id: string, file?: File): Promise<boolean> {
      await ready();
      const item = items.get(id) ?? list().find((i) => i.uploadId === id);
      let h = item ? held.get(item.mediaId) : undefined;
      if (!h && file) {
        // Started on this account but not remembered by this browser.
        const u = (await deps.api.get<UploadView[]>("uploads")).find((x) => x.id === id || x.mediaId === id);
        if (!u) return false;
        h = { mediaId: u.mediaId, uploadId: u.id, roomId: u.roomId ?? undefined, name: file.name, mime: file.type, size: file.size, fingerprint: u.fingerprint, confirmed: u.bytesConfirmed };
      }
      if (!h) return false;
      if (file) {
        if ((await fingerprintOf(file)) !== h.fingerprint) {
          show(h, "needs_file", { error: "That's a different file. Pick the same one to carry on.", button: PICK });
          return false;
        }
        bytes.set(h.mediaId, file);
        h.blob = keep(file);
      } else if (h.handle?.requestPermission && !bytes.get(h.mediaId) && !h.blob) {
        // Needs the person's click, which is why resume() is called from a button.
        await h.handle.requestPermission({ mode: "read" });
      }
      cancelled.delete(h.mediaId);
      h.resting = false;
      await save(h);
      show(h, h.held ? "held" : "queued", { driveName: item?.driveName ?? "" });
      await check();
      return true;
    },
    /** Stops after the piece that is on its way. It stays put until the person carries on. */
    async pause(mediaId: string): Promise<void> {
      await ready();
      const h = held.get(mediaId), phase = items.get(mediaId)?.phase;
      if (!h || (phase !== "uploading" && phase !== "queued")) return;
      h.resting = true;
      await save(h);
      set(mediaId, { phase: "paused", error: "Paused.", button: CARRY_ON, speed: 0 });
    },
    async cancel(mediaId: string): Promise<void> {
      cancelled.add(mediaId);
      const uploadId = items.get(mediaId)?.uploadId;
      if (uploadId) await deps.api.del(`uploads/${uploadId}`).catch((e) => { if ((e as Failure).code !== "not_found") deps.report?.(e, "images-videos/upload/cancel"); });
      await deps.store.remove(mediaId);
      held.delete(mediaId);
      bytes.delete(mediaId);
      items.delete(mediaId);
      emit();
    },
    check,
    /** The line came back: carry on with everything that was paused. */
    online() {
      for (const i of list()) if (i.phase === "paused" && !held.get(i.mediaId)?.resting) set(i.mediaId, { phase: "queued", error: null, button: null });
      void check();
    },
    subscribe(fn: (items: UploadItem[]) => void): () => void {
      listeners.add(fn);
      fn(list());
      void ready().then(check);
      return () => void listeners.delete(fn);
    },
    items: list,
    /** Resolves when nothing is being sent. */
    idle: () => (running.size ? new Promise<void>((r) => wake.push(r)) : Promise.resolve()),
  };
}
export type Uploader = ReturnType<typeof createUploader>;

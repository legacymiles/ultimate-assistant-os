// ---------------------------------------------------------------------------
// What this device remembers about sorting: results (so a closed tab carries
// on), unnamed face signatures (30 days at most), and the owner's answers.
// Never leaves the browser.
// ---------------------------------------------------------------------------

import { fromPhone, phoneRefOf } from "./phone";
import { UNNAMED_TTL_MS, type KnownPerson } from "@/lib/identity/signatures";
import { currentUid } from "@/lib/sync/identity";
import type { NewFile } from "../types";
import { emptyState, type FaceRecord, type FileRecord, type SortState } from "./types";

type Bucket = "files" | "previews" | "faces" | "meta" | "queue" | "known";
const BUCKETS: Bucket[] = ["files", "previews", "faces", "meta", "queue", "known"];

/** A tiny key/value door, so tests can use memory and the browser IndexedDB. */
export interface Kv {
  get<T>(b: Bucket, key: string): Promise<T | undefined>;
  set(b: Bucket, key: string, value: unknown): Promise<void>;
  del(b: Bucket, key: string): Promise<void>;
  all<T>(b: Bucket): Promise<T[]>;
}

export function memoryKv(): Kv {
  const data = new Map<string, Map<string, unknown>>(BUCKETS.map((b) => [b, new Map()]));
  return {
    async get<T>(b: Bucket, k: string) { return data.get(b)!.get(k) as T | undefined; },
    async set(b, k, v) { data.get(b)!.set(k, v); },
    async del(b, k) { data.get(b)!.delete(k); },
    async all<T>(b: Bucket) { return [...data.get(b)!.values()] as T[]; },
  };
}

export function idbKv(name = `images-videos-sort:${currentUid() ?? "local"}`): Kv {
  let db: Promise<IDBDatabase> | null = null;
  const open = () =>
    (db ??= new Promise<IDBDatabase>((resolve, reject) => {
      const r = indexedDB.open(name, 1);
      r.onupgradeneeded = () => BUCKETS.forEach((b) => r.result.createObjectStore(b));
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => { db = null; reject(r.error); };
    }));
  const run = async <T>(b: Bucket, mode: IDBTransactionMode, act: (s: IDBObjectStore) => IDBRequest): Promise<T> => {
    const tx = (await open()).transaction(b, mode);
    return new Promise<T>((resolve, reject) => {
      const req = act(tx.objectStore(b));
      tx.oncomplete = () => resolve(req.result as T);
      tx.onerror = tx.onabort = () => reject(tx.error ?? req.error);
    });
  };
  return {
    get: (b, k) => run(b, "readonly", (s) => s.get(k)),
    async set(b, k, v) { await run(b, "readwrite", (s) => s.put(v, k)); },
    async del(b, k) { await run(b, "readwrite", (s) => s.delete(k)); },
    all: (b) => run(b, "readonly", (s) => s.getAll()),
  };
}

export function sortStore(kv: Kv) {
  return {
    kv,
    file: (id: string) => kv.get<FileRecord>("files", id),
    files: () => kv.all<FileRecord>("files"),
    previews: async (id: string) => (await kv.get<NewFile["previews"]>("previews", id)) ?? [],
    async putFile(rec: FileRecord, previews: NewFile["previews"]) {
      await kv.set("previews", rec.id, previews);
      await kv.set("files", rec.id, rec);
    },
    faces: () => kv.all<FaceRecord>("faces"),
    async putFaces(list: FaceRecord[]) { for (const f of list) await kv.set("faces", f.id, f); },
    delFace: (id: string) => kv.del("faces", id),
    state: async () => ({ ...emptyState(), ...(await kv.get<SortState>("meta", "state")) }),
    putState: (s: SortState) => kv.set("meta", "state", s),
    /** Named and allowed people kept here only because the server could not lock them away. */
    localKnown: () => kv.all<KnownPerson>("known"),
    putLocalKnown: (p: KnownPerson) => kv.set("known", p.identityId, p),
    delLocalKnown: (id: string) => kv.del("known", id),
    async queue() {
      const waiting = await kv.all<{ id: string; file: File; ref?: string | null }>("queue");
      for (const q of waiting) fromPhone(q.file, q.ref ?? undefined);
      return waiting;
    },
    enqueue: (id: string, file: File) => kv.set("queue", id, { id, file, ref: phoneRefOf(file) }),
    dequeue: (id: string) => kv.del("queue", id),
    /** Unnamed signatures older than 30 days go. */
    async purge(now = Date.now()) {
      for (const f of await kv.all<FaceRecord>("faces")) if (!f.identityId && now - f.createdAt > UNNAMED_TTL_MS) await kv.del("faces", f.id);
    },
    /** Grouping switched off: every unnamed signature goes at once. */
    async dropUnnamed() {
      for (const f of await kv.all<FaceRecord>("faces")) if (!f.identityId) await kv.del("faces", f.id);
    },
  };
}
export type SortStore = ReturnType<typeof sortStore>;

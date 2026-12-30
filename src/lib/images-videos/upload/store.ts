// Originals wait here until Drive has them and they have been checked.

/** The File System Access API's handle, only the parts used here. */
export interface FileHandle {
  getFile(): Promise<File>;
  queryPermission?(o: { mode: "read" }): Promise<string>;
  requestPermission?(o: { mode: "read" }): Promise<string>;
}

export interface Held {
  mediaId: string;
  name: string;
  mime: string;
  size: number;
  fingerprint: string;
  roomId?: string;
  /** A copy of the bytes, when this device could keep one. */
  blob?: Blob;
  /** Desktop Chrome: the file on disk, so nothing is copied. */
  handle?: FileHandle;
  sha256?: string;
  uploadId?: string;
  confirmed: number;
  /** Not approved yet: wait until the server asks for it. */
  held?: boolean;
  /** The person pressed Pause: it waits for them, also after a reload. */
  resting?: boolean;
}

export interface UploadStore {
  all(): Promise<Held[]>;
  put(item: Held): Promise<void>;
  remove(mediaId: string): Promise<void>;
}

export function memoryStore(): UploadStore {
  const m = new Map<string, Held>();
  return {
    all: async () => [...m.values()].map((v) => ({ ...v })),
    put: async (i) => void m.set(i.mediaId, { ...i }),
    remove: async (id) => void m.delete(id),
  };
}

export function idbStore(): UploadStore {
  let db: Promise<IDBDatabase> | null = null;
  const openDb = () =>
    (db ??= new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("images-videos-uploads", 1);
      req.onupgradeneeded = () => req.result.createObjectStore("files", { keyPath: "mediaId" });
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => { db = null; reject(req.error); };
    }));
  async function run<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const tx = (await openDb()).transaction("files", mode);
    const req = work(tx.objectStore("files"));
    return new Promise<T>((resolve, reject) => {
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = tx.onabort = () => reject(tx.error ?? new Error("This device could not save the file."));
    });
  }
  return {
    all: () => run<Held[]>("readonly", (s) => s.getAll()),
    put: async (i) => void (await run("readwrite", (s) => s.put(i))),
    remove: async (id) => void (await run("readwrite", (s) => s.delete(id))),
  };
}

"use client";

// ---------------------------------------------------------------------------
// The last few songs, kept in this browser.
//
// A project remembers a song's name and length and nothing else, because a
// song is far too big for the synced store. So reloading the page, or taking a
// story to the Director, used to ask for the same file again. It now waits here
// in IndexedDB. It never leaves this browser, and a browser without IndexedDB
// asks for the song as before.
// ---------------------------------------------------------------------------

const DB = "music-video-studio";
const STORE = "songs";
const KEEP = 4;

interface Kept {
  name: string;
  type: string;
  sec: number;
  at: number;
  file: Blob;
}

const open = () => new Promise<IDBDatabase | null>((done) => {
  try {
    const q = indexedDB.open(DB, 1);
    q.onupgradeneeded = () => q.result.createObjectStore(STORE, { keyPath: "name" });
    q.onsuccess = () => done(q.result);
    q.onerror = () => done(null);
  } catch {
    done(null); // no IndexedDB here: the page asks for the song, as it always did
  }
});

const all = (db: IDBDatabase) => new Promise<Kept[]>((done) => {
  const q = db.transaction(STORE).objectStore(STORE).getAll();
  q.onsuccess = () => done((q.result as Kept[]).sort((a, b) => b.at - a.at));
  q.onerror = () => done([]);
});

export async function keepSong(file: File, sec: number): Promise<void> {
  const db = await open();
  if (!db) return;
  try {
    const old = (await all(db)).filter((k) => k.name !== file.name).slice(KEEP - 1);
    const s = db.transaction(STORE, "readwrite").objectStore(STORE);
    s.put({ name: file.name, type: file.type, sec, at: Date.now(), file } satisfies Kept);
    for (const k of old) s.delete(k.name);
  } catch {
    // A full disk or a private window. The song still plays; it just has to be added again next time.
  }
}

/** The song a project was made on. Its length has to match: the story is laid on it to the second. */
export const songFor = <T extends { name: string; sec: number }>(kept: T[], want: { name?: string; sec: number }): T | undefined =>
  kept.filter((k) => Math.abs(k.sec - want.sec) < 1.5).sort((a, b) => Number(b.name === want.name) - Number(a.name === want.name))[0];

export async function heldSong(want: { name?: string; sec: number }): Promise<File | null> {
  const db = await open();
  if (!db) return null;
  try {
    const k = songFor(await all(db), want);
    return k ? new File([k.file], k.name, { type: k.type }) : null;
  } catch {
    return null; // unreadable: the page asks for the song instead
  }
}

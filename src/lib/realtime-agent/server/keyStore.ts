import "server-only";

// Where the Anam key lives when it was pasted into the page rather than set on
// the host: one server document in public.server_docs (RLS on, no policy, so
// the service role is the only thing that can read it), or a file locally.
//
//   .realtime-agent-anam-key.json
//
// It is NOT per-account. One Anam account, one set of free minutes, one key —
// the same shape Personas Studio's platform keys use. The route layer decides
// who may touch it, and `routeAccess` makes that the owner.
//
// The key never goes back to the browser. The page is told only that there is
// one, and its last four characters, which is what lets it say WHICH key is in
// use without being able to use it.

import { readDoc, writeDoc } from "@/lib/server/docStore";
import { dataDir } from "@/lib/recall/dataDir";
import { cleanKey, keyTail, type KeySource } from "../key";

const DOC = ".realtime-agent-anam-key.json";

interface KeyDoc {
  key?: string;
  savedAt?: string;
}

/** Re-read at most this often: the key changes once, and the session route asks every press. */
const CACHE_MS = 30_000;
let cache: { at: number; doc: KeyDoc } | null = null;

async function doc(): Promise<KeyDoc> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.doc;
  let next: KeyDoc = {};
  try {
    const raw = await readDoc<KeyDoc>(DOC, dataDir());
    if (raw && typeof raw.key === "string") next = { key: raw.key, savedAt: raw.savedAt };
  } catch {
    // Unreadable is the same as unset: the page then offers the paste box,
    // which is the right thing to show when the key cannot be found.
  }
  cache = { at: Date.now(), doc: next };
  return next;
}

/**
 * The key to call Anam with. The environment wins, so a host that already sets
 * ANAM_API_KEY keeps working exactly as before and the pasted one is only ever
 * the fallback.
 */
export async function anamKey(): Promise<string> {
  const env = cleanKey(process.env.ANAM_API_KEY ?? "");
  if (env) return env;
  return cleanKey((await doc()).key ?? "");
}

/** Whether there is a key, where it came from, and the four characters that name it. */
export async function keyState(): Promise<{ set: boolean; source: KeySource; tail: string }> {
  const env = cleanKey(process.env.ANAM_API_KEY ?? "");
  if (env) return { set: true, source: "env", tail: keyTail(env) };
  const saved = cleanKey((await doc()).key ?? "");
  if (saved) return { set: true, source: "saved", tail: keyTail(saved) };
  return { set: false, source: null, tail: "" };
}

/** Keep a pasted key. False when the host cannot write one — said plainly, not swallowed. */
export async function saveKey(raw: string): Promise<boolean> {
  const key = cleanKey(raw);
  if (!key) return false;
  const next: KeyDoc = { key, savedAt: new Date().toISOString() };
  try {
    const ok = await writeDoc(DOC, dataDir(), next);
    if (ok) cache = { at: Date.now(), doc: next };
    return ok;
  } catch {
    return false;
  }
}

/** Forget it. Used by the page's Remove, so a key can be swapped without a dashboard. */
export async function clearKey(): Promise<boolean> {
  try {
    const ok = await writeDoc(DOC, dataDir(), {});
    if (ok) cache = { at: Date.now(), doc: {} };
    return ok;
  } catch {
    return false;
  }
}

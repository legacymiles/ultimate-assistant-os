// ---------------------------------------------------------------------------
// One JSON document, owned by the server.
//
// Tap Safe and the Recall Lists board both keep their entire state as a single
// document that the server owns and guards. Neither can use app_state: that
// table is keyed by viewer and readable by that viewer, and these documents are
// shared, multi-party, and full of things one participant must not see.
//
// Both wrote it to a file next to the project, which is right locally and
// broken on Vercel — a read-only, per-instance filesystem means the write
// either fails or disappears at the next deploy. This module keeps the file
// behaviour for local development and adds a Postgres-backed one for
// deployment, chosen by whether a service-role key is configured.
//
// Why the service role: public.server_docs has RLS enabled and no policy, so
// the publishable key cannot touch it at all. That is the point — the rules
// about who may read which health record live in the route layer, and a
// client-readable copy of the document would route around every one of them.
// This module must therefore only ever be imported from server code.
// ---------------------------------------------------------------------------

import "server-only";

import { promises as fs } from "node:fs";
import path from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const TABLE = "server_docs";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";

/** True when documents can be kept in Postgres rather than on local disk. */
export function isRemoteConfigured(): boolean {
  return Boolean(SUPABASE_URL && SERVICE_ROLE_KEY);
}

let client: SupabaseClient | null = null;

function remote(): SupabaseClient | null {
  if (!isRemoteConfigured()) return null;
  if (!client) {
    client = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
      // No session to persist or refresh: this client is a server identity,
      // not a signed-in person, and every request carries the same key.
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return client;
}

// --- local file fallback ---------------------------------------------------

function localPath(name: string, dir: string): string {
  return path.join(dir, name);
}

async function ensureDir(dir: string): Promise<boolean> {
  try {
    await fs.mkdir(dir, { recursive: true });
    return true;
  } catch {
    return false;
  }
}

/**
 * Read a document, or null when it has never been written.
 *
 * `dir` is only consulted by the file backend; callers pass their own data
 * directory so the two apps stay independently relocatable, exactly as they
 * were when each owned its own file.
 */
export async function readDoc<T>(name: string, dir: string): Promise<T | null> {
  const db = remote();
  if (db) {
    try {
      const { data, error } = await db
        .from(TABLE)
        .select("data")
        .eq("name", name)
        .maybeSingle();
      if (error) return null;
      return (data?.data as T) ?? null;
    } catch {
      return null;
    }
  }

  try {
    const raw = await fs.readFile(localPath(name, dir), "utf8");
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

/**
 * Persist a document. Returns whether it actually landed — callers surface
 * that rather than assuming, because "the host silently discarded your health
 * record" is not something to find out later.
 */
export async function writeDoc<T>(name: string, dir: string, data: T): Promise<boolean> {
  const db = remote();
  if (db) {
    try {
      const { error } = await db
        .from(TABLE)
        .upsert({ name, data: data as unknown as object }, { onConflict: "name" });
      return !error;
    } catch {
      return false;
    }
  }

  if (!(await ensureDir(dir))) return false;
  // Write beside, then rename over: a reader that lands mid-write sees the old
  // document or the new one, never half of one. Half of one parses as "never
  // written", and a read-change-write on that wipes the document.
  const file = localPath(name, dir);
  const tmp = `${file}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
  try {
    await fs.writeFile(tmp, JSON.stringify(data, null, 2), "utf8");
    await fs.rename(tmp, file);
    return true;
  } catch {
    await fs.unlink(tmp).catch(() => {});
    return false;
  }
}

/**
 * Whether this host will actually keep what is written, and why.
 *
 * Both apps show this to the user. The honest answers differ: Postgres keeps
 * it, a writable local directory keeps it until the next deploy, and a
 * read-only one keeps nothing at all.
 */
export async function persistence(
  dir: string,
): Promise<{ persistent: boolean; reason: string }> {
  if (isRemoteConfigured()) {
    const db = remote();
    if (!db) return { persistent: false, reason: "Storage is not configured." };
    try {
      // A cheap round trip: proves the key works and the table is reachable,
      // without writing anything.
      const { error } = await db.from(TABLE).select("name").limit(1);
      if (error) {
        return {
          persistent: false,
          reason: "The database rejected the connection. Check SUPABASE_SERVICE_ROLE_KEY.",
        };
      }
      return { persistent: true, reason: "Saved to the database." };
    } catch {
      return { persistent: false, reason: "The database could not be reached." };
    }
  }

  if (!(await ensureDir(dir))) {
    return {
      persistent: false,
      reason:
        "This host's filesystem is read-only, so nothing here is saved. Set SUPABASE_SERVICE_ROLE_KEY to store it in the database instead.",
    };
  }
  return {
    persistent: true,
    reason: "Saved to this machine. On a deployed host, set SUPABASE_SERVICE_ROLE_KEY.",
  };
}

/**
 * Write only if nobody else wrote since we read — compare-and-swap on a
 * top-level `rev` number the document carries.
 *
 * For documents written by several parties at once (24/7 Agents: the owner's
 * taps and the VPS worker's heartbeat every few seconds), plain last-write-wins
 * would quietly drop an Approve tap that lands between a heartbeat's read and
 * its write. `prevRev` is the rev that was read (undefined = the document did
 * not exist). Returns "ok", "conflict" (re-read and try again) or "failed".
 */
export async function casDoc<T extends { rev?: number }>(
  name: string,
  dir: string,
  prevRev: number | undefined,
  data: T,
): Promise<"ok" | "conflict" | "failed"> {
  const db = remote();
  if (db) {
    try {
      if (prevRev === undefined) {
        const { error } = await db.from(TABLE).insert({ name, data: data as unknown as object });
        if (!error) return "ok";
        // 23505 = the row appeared since we read: someone else created it first.
        return error.code === "23505" ? "conflict" : "failed";
      }
      const { data: rows, error } = await db
        .from(TABLE)
        .update({ data: data as unknown as object, updated_at: new Date().toISOString() })
        .eq("name", name)
        .eq("data->>rev", String(prevRev))
        .select("name");
      if (error) return "failed";
      return rows && rows.length === 1 ? "ok" : "conflict";
    } catch {
      return "failed";
    }
  }

  // Local file: the check and the write happen under a lock file, so two
  // requests (or two route bundles, or two processes) can't both pass the
  // check and then both write.
  if (!(await ensureDir(dir))) return "failed";
  const lock = `${localPath(name, dir)}.lock`;
  if (!(await takeLock(lock))) return "conflict";
  try {
    const current = await readDoc<T>(name, dir);
    const onDisk = current ? (current.rev ?? 0) : undefined;
    if (onDisk !== prevRev) return "conflict";
    return (await writeDoc(name, dir, data)) ? "ok" : "failed";
  } finally {
    await fs.unlink(lock).catch(() => {});
  }
}

/** Create the lock file exclusively; a lock older than 5 s is a crashed holder's and is broken. */
async function takeLock(lock: string): Promise<boolean> {
  for (let i = 0; i < 50; i++) {
    try {
      const fh = await fs.open(lock, "wx");
      await fh.close();
      return true;
    } catch {
      try {
        const st = await fs.stat(lock);
        if (Date.now() - st.mtimeMs > 5_000) await fs.unlink(lock).catch(() => {});
      } catch {
        /* released between the two calls */
      }
      await new Promise((r) => setTimeout(r, 10 + Math.random() * 20));
    }
  }
  return false;
}

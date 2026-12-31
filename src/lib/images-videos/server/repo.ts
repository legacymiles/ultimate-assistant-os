import "server-only";

// ---------------------------------------------------------------------------
// The only door to the media_* tables.
//
// `repo(userId)` puts that account's id on every read and every write itself,
// so a route cannot forget it. Owner tables go through the caller's own signed
// in session, which makes row-level security a second, real lock. Tables that
// hold sealed values have no policy at all and need `{ as: "server" }`, used
// only after the route has checked who is asking.
//
// With no Supabase (the local preview) the same calls run on one JSON file of
// invented sample data. That path refuses to run once Supabase is configured.
// ---------------------------------------------------------------------------

import { promises as fs } from "node:fs";
import path from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import type { DriveRow, TableName, Tables, UploadRow, FileRow, AccountRow } from "../types";

type Scalar = string | number | boolean | null;
export type Cond = Scalar | { in: string[] } | { not: null } | { gte: string | number } | { lt: string | number } | { neq: string }
  /** Contains any of these pieces of text, any case. Letters, digits, spaces and hyphens only. */
  | { has: string[] }
  /** From, up to but not including. */
  | { between: [string, string] };
export type Where<T> = { [K in keyof T]?: Cond };
export interface ListOpts<T> { order?: keyof T & string; desc?: boolean; limit?: number; offset?: number }

/** Written by the server only: RLS has no policy, or only a read policy. */
const SERVER_ONLY = new Set<TableName>([
  "media_drives", "media_face_signatures", "media_room_invites", "media_upload_sessions", "media_jobs",
]);
const SERVER_WRITE = new Set<TableName>([...SERVER_ONLY, "media_locations", "media_room_members", "media_caretaker_runs", "media_caretaker_actions", "media_transcripts"]);
export const isServerOnly = (t: TableName) => SERVER_ONLY.has(t);

export const sampleMode = () => !isSupabaseConfigured();

const KEYS: Partial<Record<TableName, string[]>> = {
  media_accounts: ["user_id"],
  media_previews: ["media_id", "variant"],
  media_pile_items: ["pile_id", "media_id"],
  media_album_items: ["album_id", "media_id"],
};
const keyOf = (t: TableName) => KEYS[t] ?? ["id"];

let service: SupabaseClient | null = null;
function serviceClient(): SupabaseClient {
  if (!service) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not set, so Images & Videos cannot reach its server tables.");
    service = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  }
  return service;
}

export interface Repo {
  readonly userId: string;
  list<T extends TableName>(t: T, where?: Where<Tables[T]>, opts?: ListOpts<Tables[T]>): Promise<Tables[T][]>;
  get<T extends TableName>(t: T, where: Where<Tables[T]>): Promise<Tables[T] | null>;
  count<T extends TableName>(t: T, where?: Where<Tables[T]>): Promise<number>;
  insert<T extends TableName>(t: T, rows: Partial<Tables[T]>[]): Promise<Tables[T][]>;
  /** Insert, leaving rows whose key already exists untouched. Returns only the new ones. */
  insertNew<T extends TableName>(t: T, rows: Partial<Tables[T]>[]): Promise<Tables[T][]>;
  /** Insert or overwrite by primary key. */
  upsert<T extends TableName>(t: T, rows: Partial<Tables[T]>[]): Promise<Tables[T][]>;
  update<T extends TableName>(t: T, where: Where<Tables[T]>, patch: Partial<Tables[T]>): Promise<Tables[T][]>;
  remove<T extends TableName>(t: T, where: Where<Tables[T]>): Promise<number>;
}

// ----- Supabase --------------------------------------------------------------

const PAGE = 1000;
// `in` lists travel in the URL; more than this and the request line gets refused.
const IN_MAX = 150;

/** Only plain letters reach the filter string, so typed words can never change the query. */
function plainParts(parts: string[]): string[] {
  const out = parts.map((p) => p.toLowerCase().replace(/[^\p{L}\p{N} -]/gu, " ").trim()).filter(Boolean);
  if (!out.length) throw new Error("has: nothing to look for");
  return out;
}

/* eslint-disable @typescript-eslint/no-explicit-any -- supabase-js has no generated types for these tables */
function filter(q: any, where: Record<string, Cond | undefined>) {
  for (const [k, c] of Object.entries(where)) {
    if (c === undefined) continue;
    if (c === null) q = q.is(k, null);
    else if (typeof c !== "object") q = q.eq(k, c);
    else if ("in" in c) q = q.in(k, c.in);
    else if ("not" in c) q = q.not(k, "is", null);
    else if ("gte" in c) q = q.gte(k, c.gte);
    else if ("lt" in c) q = q.lt(k, c.lt);
    else if ("between" in c) q = q.gte(k, c.between[0]).lt(k, c.between[1]);
    else if ("has" in c) q = q.or(plainParts(c.has).map((p) => `${k}.ilike."%${p}%"`).join(","));
    else q = q.neq(k, c.neq);
  }
  return q;
}

/** Splits one long `in` list into several short requests. */
function chunks(where: Record<string, Cond | undefined>): Record<string, Cond | undefined>[] {
  const long = Object.entries(where).find(([, c]) => c && typeof c === "object" && "in" in c && c.in.length > IN_MAX);
  if (!long) return [where];
  const list = (long[1] as { in: string[] }).in, out = [];
  for (let i = 0; i < list.length; i += IN_MAX) out.push({ ...where, [long[0]]: { in: list.slice(i, i + IN_MAX) } });
  return out;
}

function remoteRepo(userId: string, as: "session" | "server"): Repo {
  const client = async (t: TableName, write: boolean): Promise<any> => {
    if (as === "server") return serviceClient();
    if (SERVER_ONLY.has(t) || (write && SERVER_WRITE.has(t))) throw new Error(`${t} needs repo(user, { as: "server" })`);
    const c = await getSupabaseServerClient();
    if (!c) throw new Error("Supabase session client unavailable");
    return c;
  };
  const fail = (t: string, e: { message: string } | null) => { if (e) throw new Error(`${t}: ${e.message}`); };
  const own = (rows: any[]) => rows.map((r) => ({ ...r, user_id: userId }));

  const list: Repo["list"] = async (t, where = {}, opts = {}) => {
    const c = await client(t, false), out: any[] = [], want = opts.limit ?? Infinity;
    const parts = chunks(where as any);
    for (const part of parts) {
      for (let from = opts.offset ?? 0; out.length < want; from += PAGE) {
        let q = filter(c.from(t).select("*").eq("user_id", userId), part);
        if (opts.order) q = q.order(opts.order, { ascending: !opts.desc, nullsFirst: false });
        // A stable tiebreak, or paging can skip and repeat rows with equal dates.
        for (const k of keyOf(t)) if (k !== opts.order) q = q.order(k);
        const { data, error } = await q.range(from, from + Math.min(PAGE, want - out.length) - 1);
        fail(t, error);
        out.push(...data);
        if (data.length < PAGE) break;
      }
    }
    if (parts.length > 1 && opts.order) sortRows(out, opts.order, !!opts.desc);
    return out;
  };
  return {
    userId,
    list,
    async get(t, where) { return (await list(t, where, { limit: 1 }))[0] ?? null; },
    async count(t, where = {}) {
      const c = await client(t, false);
      let n = 0;
      for (const part of chunks(where as any)) {
        const { count, error } = await filter(c.from(t).select("*", { count: "exact", head: true }).eq("user_id", userId), part);
        fail(t, error);
        n += count ?? 0;
      }
      return n;
    },
    async insert(t, rows) {
      if (!rows.length) return [];
      const { data, error } = await (await client(t, true)).from(t).insert(own(rows)).select();
      fail(t, error);
      return data;
    },
    async insertNew(t, rows) {
      if (!rows.length) return [];
      const { data, error } = await (await client(t, true)).from(t).upsert(own(rows), { onConflict: keyOf(t).join(","), ignoreDuplicates: true }).select();
      fail(t, error);
      return data;
    },
    async upsert(t, rows) {
      if (!rows.length) return [];
      if (as === "server" && keyOf(t)[0] === "id") {
        // The service key skips RLS, so a reused id could take over another account's row.
        const known = rows.map((r: any) => r.id).filter(Boolean);
        if (known.length) {
          const { data: taken, error: e } = await serviceClient().from(t).select("id").in("id", known).neq("user_id", userId).limit(1);
          fail(t, e);
          if (taken?.length) throw new Error(`${t}: that id belongs to another account`);
        }
      }
      const { data, error } = await (await client(t, true)).from(t).upsert(own(rows), { onConflict: keyOf(t).join(",") }).select();
      fail(t, error);
      return data;
    },
    async update(t, where, patch) {
      const c = await client(t, true), out: any[] = [];
      const { user_id: _never, ...safe } = patch as any;
      for (const part of chunks(where as any)) {
        const { data, error } = await filter(c.from(t).update(safe).eq("user_id", userId), part).select();
        fail(t, error);
        out.push(...data);
      }
      return out;
    },
    async remove(t, where) {
      const c = await client(t, true);
      let n = 0;
      for (const part of chunks(where as any)) {
        const { data, error } = await filter(c.from(t).delete().eq("user_id", userId), part).select(keyOf(t).join(","));
        fail(t, error);
        n += data.length;
      }
      return n;
    },
  };
}

// ----- the sample file --------------------------------------------------------

export type Db = { [T in TableName]: Tables[T][] };
export const TABLES: TableName[] = [
  "media_accounts", "media_files", "media_previews", "media_drives", "media_locations", "media_piles", "media_pile_items",
  "media_approvals", "media_albums", "media_album_items", "media_face_signatures", "media_words", "media_notes",
  "media_transcripts", "media_rooms", "media_room_members", "media_room_invites", "media_room_versions",
  "media_room_comments", "media_room_approvals", "media_upload_sessions", "media_jobs", "media_caretaker_runs", "media_caretaker_actions",
];
const DEFAULTS: { [T in TableName]?: Partial<Tables[T]> } = {
  media_accounts: { face_grouping_at: null, face_notice_version: null, minors_attested_at: null, caretaker_on: true, reserve_bytes: 2 ** 30, migrated_at: null, migration_report: null },
  media_files: { sha256: null, width: null, height: null, duration_ms: null, taken_at: null, taken_at_source: "file", place: null, room_id: null, uploaded_by: null, approved_at: null, device_ref: null, phone_state: "unknown", phash: null, sharpness: null, duplicate_of: null, extra_decision: null, legacy_item_id: null, trashed_at: null },
  media_previews: { bucket: "media-previews", width: null, height: null },
  media_drives: { label: null, refresh_token_sealed: null, root_folder_id: null, limit_bytes: null, used_bytes: null, trash_bytes: null, measured_at: null, state: "ready", last_error: null },
  media_locations: { role: "original", sha256: null, md5: null, state: "uploaded", verified_at: null, last_checked_at: null, last_error: null },
  media_piles: { identity_id: null, suggested_album_id: null, state: "open", count: 0 },
  media_pile_items: { confidence: null, removed_at: null },
  media_approvals: { pile_id: null, album_id: null },
  media_albums: { kind: "other", identity_id: null, cover_media_id: null, legacy_category_id: null, position: 0 },
  media_face_signatures: { media_id: null },
  media_words: { state: "kept", identity_id: null, confidence: null },
  media_notes: { audio_key: null },
  media_transcripts: { lang: null, edited_at: null },
  media_rooms: { client_ref: null, state: "open", allow_upload: true, allow_download: true },
  media_room_members: { role: "reviewer", recognition_agreed_at: null, recognition_notice_version: null, revoked_at: null },
  media_room_invites: { claimed_by: null, claimed_at: null, revoked_at: null },
  media_room_versions: { cut_name: "Main", note: null, state: "draft" },
  media_room_comments: { parent_id: null, resolved_at: null },
  media_room_approvals: { note: null },
  media_upload_sessions: { bytes_confirmed: 0, state: "open", last_error: null },
  media_jobs: { state: "queued", lease_until: null, attempts: 0, last_error: null },
  media_caretaker_runs: { finished_at: null, state: "running", cursor: null, checked: 0, verified: 0, repaired: 0, problems: 0, summary: null },
  media_caretaker_actions: { media_id: null, drive_id: null, detail: null },
};

const fileOf = () => path.join(process.env.IMAGES_VIDEOS_DATA_DIR || process.env.RECALL_DATA_DIR || path.join(process.cwd(), ".data"), "images-videos.json");
// One copy per process: Next gives each route its own module instance in dev.
const G = globalThis as unknown as { __ivDb?: { file: string; db: Promise<Db>; writing: Promise<void> } };

export async function sampleDb(): Promise<Db> {
  if (!sampleMode()) throw new Error("The sample shoebox is switched off once real accounts are connected.");
  const file = fileOf();
  if (!G.__ivDb || G.__ivDb.file !== file) {
    G.__ivDb = {
      file, writing: Promise.resolve(),
      db: (async () => {
        const raw = await fs.readFile(file, "utf8").catch((e: NodeJS.ErrnoException) => { if (e.code === "ENOENT") return null; throw e; });
        const blank = Object.fromEntries(TABLES.map((t) => [t, []])) as unknown as Db;
        if (raw) return { ...blank, ...(JSON.parse(raw) as Db) };
        const { seedDb } = await import("../seed");
        return { ...blank, ...seedDb() };
      })(),
    };
  }
  return G.__ivDb.db;
}
async function saveSample(): Promise<void> {
  const g = G.__ivDb!;
  const db = await g.db;
  g.writing = g.writing.catch(() => { /* the earlier write already threw to its own caller */ }).then(async () => {
    await fs.mkdir(path.dirname(g.file), { recursive: true });
    const tmp = `${g.file}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(db));
    await fs.rename(tmp, g.file);
  });
  await g.writing;
}
/** Tests and the preview's "start again". */
export async function setSampleDb(db: Partial<Db>): Promise<void> {
  if (!sampleMode()) throw new Error("The sample shoebox is switched off once real accounts are connected.");
  const blank = Object.fromEntries(TABLES.map((t) => [t, []])) as unknown as Db;
  // Wait behind a write still going to disk, or both would fight over one file.
  G.__ivDb = { file: fileOf(), writing: G.__ivDb?.writing ?? Promise.resolve(), db: Promise.resolve({ ...blank, ...db }) };
  await saveSample();
}

export function matches(row: any, where: Record<string, Cond | undefined>): boolean {
  return Object.entries(where).every(([k, c]) => {
    const v = row[k];
    if (c === undefined) return true;
    if (c === null) return v == null;
    if (typeof c !== "object") return v === c;
    if ("in" in c) return c.in.includes(v);
    if ("not" in c) return v != null;
    if ("gte" in c) return v != null && v >= c.gte;
    if ("lt" in c) return v != null && v < c.lt;
    if ("between" in c) return v != null && v >= c.between[0] && v < c.between[1];
    if ("has" in c) { const text = String(v ?? "").toLowerCase(); return plainParts(c.has).some((p) => text.includes(p)); }
    return v != null && v !== c.neq;
  });
}
function sortRows(rows: any[], by: string, desc: boolean) {
  rows.sort((a, b) => {
    if (a[by] == null || b[by] == null) return a[by] == null ? (b[by] == null ? 0 : 1) : -1;
    return (a[by] < b[by] ? -1 : a[by] > b[by] ? 1 : 0) * (desc ? -1 : 1);
  });
}

function sampleRepo(userId: string, as: "session" | "server"): Repo {
  const guard = (t: TableName, write: boolean) => {
    // The same refusal as the real thing, so a mistake shows up in the preview.
    if (as !== "server" && (SERVER_ONLY.has(t) || (write && SERVER_WRITE.has(t)))) throw new Error(`${t} needs repo(user, { as: "server" })`);
  };
  const same = (t: TableName, a: any, b: any) => keyOf(t).every((k) => a[k] === b[k]);
  const fill = (t: TableName, r: any) => ({ ...(keyOf(t)[0] === "id" ? { id: crypto.randomUUID() } : {}), created_at: new Date().toISOString(), ...DEFAULTS[t], ...Object.fromEntries(Object.entries(r).filter(([, v]) => v !== undefined)), user_id: userId });
  const list: Repo["list"] = async (t, where = {}, opts = {}) => {
    guard(t, false);
    const rows = ((await sampleDb())[t] as any[]).filter((r) => r.user_id === userId && matches(r, where as any));
    if (opts.order) sortRows(rows, opts.order, !!opts.desc);
    const from = opts.offset ?? 0;
    return structuredClone(rows.slice(from, opts.limit === undefined ? undefined : from + opts.limit)) as any;
  };
  const put = async (t: TableName, rows: any[], mode: "insert" | "new" | "upsert") => {
    guard(t, true);
    const table = (await sampleDb())[t] as any[], out = [];
    for (const r of rows) {
      const full = fill(t, r), i = table.findIndex((x) => same(t, x, full));
      if (i < 0) table.push(full);
      else if (mode === "new") continue;
      else if (mode === "insert" || table[i].user_id !== userId) throw new Error(`${t}: duplicate key`);
      else Object.assign(table[i], r, { user_id: userId });
      out.push(i < 0 ? full : table[i]);
    }
    await saveSample();
    return structuredClone(out);
  };
  return {
    userId,
    list,
    async get(t, where) { return (await list(t, where, { limit: 1 }))[0] ?? null; },
    async count(t, where = {}) { return (await list(t, where)).length; },
    insert: (t, rows) => put(t, rows, "insert") as any,
    insertNew: (t, rows) => put(t, rows, "new") as any,
    upsert: (t, rows) => put(t, rows, "upsert") as any,
    async update(t, where, patch) {
      guard(t, true);
      const hit = ((await sampleDb())[t] as any[]).filter((r) => r.user_id === userId && matches(r, where as any));
      const { user_id: _never, ...safe } = patch as any;
      for (const r of hit) Object.assign(r, safe);
      await saveSample();
      return structuredClone(hit) as any;
    },
    async remove(t, where) {
      guard(t, true);
      const db = await sampleDb(), before = (db[t] as any[]).length;
      (db as any)[t] = (db[t] as any[]).filter((r) => !(r.user_id === userId && matches(r, where as any)));
      await saveSample();
      return before - (db[t] as any[]).length;
    },
  };
}

// ----- doors --------------------------------------------------------------------

export function repo(userId: string, opts: { as?: "session" | "server" } = {}): Repo {
  if (!userId) throw new Error("repo() needs an account id");
  return sampleMode() ? sampleRepo(userId, opts.as ?? "session") : remoteRepo(userId, opts.as ?? "session");
}

/**
 * Read across accounts. Only for finding out WHOSE a thing is before checking it:
 * an invite by its hash, a member's rooms, the night shift's list of accounts.
 */
export async function across<T extends TableName>(t: T, where: Where<Tables[T]>, limit = PAGE): Promise<Tables[T][]> {
  if (sampleMode()) return structuredClone(((await sampleDb())[t] as any[]).filter((r) => matches(r, where as any)).slice(0, limit)) as any;
  const { data, error } = await filter((serviceClient() as any).from(t).select("*"), where as any).limit(limit);
  if (error) throw new Error(`${t}: ${error.message}`);
  return data;
}

/**
 * Pick the first Drive in line with room for this file. In Postgres this is
 * media_reserve_drive(), which locks the account's Drives so two uploads cannot
 * claim the same space. Null = nothing has room.
 */
export async function reserveDrive(userId: string, mediaId: string, bytes: number): Promise<string | null> {
  if (!sampleMode()) {
    const { data, error } = await (serviceClient() as any).rpc("media_reserve_drive", { p_user: userId, p_media: mediaId, p_bytes: bytes });
    if (error) throw new Error(`media_reserve_drive: ${error.message}`);
    return (data as string | null) ?? null;
  }
  const db = await sampleDb();
  const file = db.media_files.find((f) => f.id === mediaId && f.user_id === userId);
  const account = db.media_accounts.find((a) => a.user_id === userId);
  if (!file?.approved_at) throw new Error("media_reserve_drive: not approved");
  return pickDrive(db.media_drives.filter((d) => d.user_id === userId), db.media_upload_sessions.filter((u) => u.user_id === userId), account, bytes);
}

/**
 * Let go of the space media_reserve_drive() held, once the upload's own session
 * row counts it or the upload is off. The sample file keeps no holds.
 */
export async function releaseDrive(userId: string, mediaId: string): Promise<void> {
  if (sampleMode()) return;
  const { error } = await (serviceClient() as any).from("media_drive_holds").delete().eq("user_id", userId).eq("media_id", mediaId);
  if (error) throw new Error(`media_drive_holds: ${error.message}`);
}

/** The same rule as the SQL function, kept pure so both can be tested against it. */
export function pickDrive(drives: DriveRow[], uploads: UploadRow[], account: Pick<AccountRow, "reserve_bytes"> | undefined, bytes: number): string | null {
  const keep = account?.reserve_bytes ?? 2 ** 30;
  for (const d of [...drives].sort((a, b) => a.position - b.position)) {
    if (d.state !== "ready") continue;
    if (d.limit_bytes === null) return d.id;
    const promised = uploads.filter((u) => u.drive_id === d.id && ["open", "paused", "finishing"].includes(u.state)).reduce((n, u) => n + Math.max(0, u.bytes_total - u.bytes_confirmed), 0);
    if (d.limit_bytes - (d.used_bytes ?? 0) - promised - keep >= bytes) return d.id;
  }
  return null;
}
export type { FileRow };
/* eslint-enable @typescript-eslint/no-explicit-any */

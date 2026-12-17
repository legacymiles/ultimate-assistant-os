// ---------------------------------------------------------------------------
// The studio's Postgres tables: posts, drafts, variants, assets, samples.
//
// Service role only. These tables have RLS on and NO policy, which is the
// hub's posture for server-owned data: the publishable key cannot read a row
// at all, so the owner-only check in middleware cannot be routed around, and
// the approval gate that decides whether a draft may publish stays in the
// route layer rather than in a column a browser could set.
//
// `user_id` is text, not uuid, for the same reason queue_247's is: the hub
// runs with no auth at all in local development, where viewerUid() answers
// "local". A uuid column would make the whole app undevelopable offline, and
// an app that only works signed in is not the deal here (R4).
// ---------------------------------------------------------------------------

import "server-only";

import path from "node:path";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { dataDir } from "@/lib/dances/dataDir";
import type { Board, PersonaAsset, WritingSample } from "../types";
import {
  assetToRow,
  rowToAsset,
  rowToSample,
  sampleToRow,
  type AssetRow,
  type DraftRow,
  type PostRow,
  type SampleRow,
} from "../rows";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";

/** True when the tables are reachable. False is an ordinary state, not an error. */
export function isTablesConfigured(): boolean {
  return Boolean(SUPABASE_URL && SERVICE_ROLE_KEY);
}

let client: SupabaseClient | null = null;

function db(): SupabaseClient | null {
  if (!isTablesConfigured()) return null;
  if (!client) {
    client = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return client;
}

/**
 * Postgres takes a large insert happily; a serverless function's memory and a
 * request's time limit are the real ceiling. A year of one persona's posts is
 * a few hundred rows, so this never costs more than a handful of round trips.
 */
const CHUNK = 200;

function chunks<T>(rows: T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < rows.length; i += CHUNK) out.push(rows.slice(i, i + CHUNK));
  return out;
}

export interface WriteResult {
  written: number;
  /** Plain English, ready to show someone (R3) — never a Postgres code. */
  error?: string;
}

/**
 * Write every batch, stopping at the first failure.
 *
 * A partial write is fine — every row keeps its own id, so running the import
 * again finishes the job — but a partial write REPORTED as success is not,
 * which is why this returns how many rows actually landed.
 *
 * The caller passes the query rather than a table name on purpose: it keeps
 * `.from("persona_posts")` written out as a literal, and that is the only form
 * `tablesUsed` in src/lib/timeline/records.ts can see. A table this app touches
 * through a variable is a table missing from docs/apps/personas-studio.md.
 */
async function writeAll<T extends object>(
  table: string,
  rows: T[],
  write: (batch: T[]) => PromiseLike<{ error: { message: string } | null }>,
): Promise<WriteResult> {
  let written = 0;
  for (const batch of chunks(rows)) {
    const { error } = await write(batch);
    if (error) return { written, error: `Couldn't save to ${table}: ${error.message}` };
    written += batch.length;
  }
  return { written };
}

const NOT_CONNECTED: WriteResult = { written: 0, error: "The database isn't connected on this install." };

export function upsertPosts(rows: PostRow[]): Promise<WriteResult> {
  const supabase = db();
  if (!supabase) return Promise.resolve(NOT_CONNECTED);
  return writeAll("persona_posts", rows, (batch) => supabase.from("persona_posts").upsert(batch, { onConflict: "id" }));
}

export function upsertDrafts(rows: DraftRow[]): Promise<WriteResult> {
  const supabase = db();
  if (!supabase) return Promise.resolve(NOT_CONNECTED);
  return writeAll("persona_drafts", rows, (batch) => supabase.from("persona_drafts").upsert(batch, { onConflict: "id" }));
}

/**
 * How many rows this account has, per table.
 *
 * This is what makes "verified live" a number rather than a feeling: the import
 * reports what it wrote, and this reports what is actually there. -1 means the
 * count itself failed, which is a different thing from zero and must not be
 * shown as "nothing imported".
 */
export async function rowCounts(uid: string): Promise<Record<string, number>> {
  const supabase = db();
  if (!supabase) return {};
  const head = { count: "exact" as const, head: true };
  const [posts, drafts, variants, assets, samples] = await Promise.all([
    supabase.from("persona_posts").select("id", head).eq("user_id", uid),
    supabase.from("persona_drafts").select("id", head).eq("user_id", uid),
    supabase.from("persona_draft_variants").select("id", head).eq("user_id", uid),
    supabase.from("persona_assets").select("id", head).eq("user_id", uid),
    supabase.from("persona_samples").select("id", head).eq("user_id", uid),
  ]);
  const n = (r: { count: number | null; error: unknown }) => (r.error ? -1 : (r.count ?? 0));
  return {
    persona_posts: n(posts),
    persona_drafts: n(drafts),
    persona_draft_variants: n(variants),
    persona_assets: n(assets),
    persona_samples: n(samples),
  };
}

/**
 * The saved board blob for one account, read straight from app_state.
 *
 * The browser is the usual author of this row, but reading it here rather than
 * accepting it in a POST means the import works from whatever is actually
 * saved — not from whatever the device that happened to press the button had
 * in its localStorage, which may be behind.
 *
 * app_state.user_id is the Supabase auth id and the `hub_uid` cookie carries
 * that same id, so viewerUid() is the right key. In local development it is
 * "local", there is no row, and null is the correct answer.
 */
export async function readBoardBlob(uid: string, key: string): Promise<Board | null> {
  const supabase = db();
  if (!supabase) return null;
  // A non-uuid uid (local development) would make Postgres reject the
  // comparison against app_state's uuid column, so don't ask.
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(uid)) return null;
  const { data, error } = await supabase.from("app_state").select("data").eq("user_id", uid).eq("key", key).maybeSingle();
  if (error || !data) return null;
  const board = data.data as Board | null;
  return board && typeof board === "object" && Array.isArray(board.personas) ? board : null;
}

// --- writing samples and reference assets -----------------------------------
//
// Unlike posts and drafts, these two are read from the tables directly rather
// than mirrored into the board blob. They are the only parts of a persona a
// screen waits on, which is a deliberate trade: a voice note is megabytes and
// a look book is dozens of pictures, and putting either in the blob would undo
// the instant open that the blob exists for.

/** Voice notes and cloned voices. Created by the phase 0 migration. */
export const VOICE_BUCKET = "persona-voice";
/**
 * Where the file backend keeps these when there is no Storage — the same
 * fallback every other media app here uses, so a keyless install still works
 * end to end (checklist R4).
 */
export function assetDir(): string {
  return path.join(dataDir(), ".persona-assets");
}

/** Look-book pictures and clips. Created on first use by ensureBucket. */
export const LOOK_BUCKET = "persona-look";

/** Newest first, like every other list in this app (checklist U6). */
export async function listSamples(uid: string, personaId: string): Promise<WritingSample[]> {
  const supabase = db();
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("persona_samples")
    .select("*")
    .eq("user_id", uid)
    .eq("persona_id", personaId)
    .order("created_at", { ascending: false })
    .limit(500);
  if (error || !data) return [];
  return (data as SampleRow[]).map(rowToSample);
}

export async function listAssets(uid: string, personaId: string): Promise<PersonaAsset[]> {
  const supabase = db();
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("persona_assets")
    .select("*")
    .eq("user_id", uid)
    .eq("persona_id", personaId)
    .order("created_at", { ascending: false })
    .limit(500);
  if (error || !data) return [];
  return (data as AssetRow[]).map(rowToAsset);
}

export async function saveSample(uid: string, personaId: string, sample: WritingSample): Promise<WriteResult> {
  const supabase = db();
  if (!supabase) return NOT_CONNECTED;
  return writeAll("persona_samples", [sampleToRow(uid, personaId, sample)], (batch) =>
    supabase.from("persona_samples").upsert(batch, { onConflict: "id" }),
  );
}

export async function saveAsset(uid: string, personaId: string, asset: PersonaAsset): Promise<WriteResult> {
  const supabase = db();
  if (!supabase) return NOT_CONNECTED;
  return writeAll("persona_assets", [assetToRow(uid, personaId, asset)], (batch) =>
    supabase.from("persona_assets").upsert(batch, { onConflict: "id" }),
  );
}

/**
 * Deletes are always scoped by user AND persona, never by id alone.
 *
 * The id is a client-supplied string. Scoping by it alone would mean a request
 * naming someone else's row id deletes someone else's row — the service role
 * has no RLS to stop it, so the scope IS the check.
 */
export async function removeSample(uid: string, personaId: string, id: string): Promise<boolean> {
  const supabase = db();
  if (!supabase) return false;
  const { error } = await supabase.from("persona_samples").delete().eq("user_id", uid).eq("persona_id", personaId).eq("id", id);
  return !error;
}

export async function removeAsset(uid: string, personaId: string, id: string): Promise<boolean> {
  const supabase = db();
  if (!supabase) return false;
  const { error } = await supabase.from("persona_assets").delete().eq("user_id", uid).eq("persona_id", personaId).eq("id", id);
  return !error;
}

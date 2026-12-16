// ---------------------------------------------------------------------------
// Styleprint's single door to persistence.
//
// With SUPABASE_SERVICE_ROLE_KEY set, rows live in the styleprint_* tables and
// image bytes in the private `styleprint-images` bucket. Without it, everything
// is a JSON file or a binary under `.data/styleprint/`, so the app works on a
// laptop with no account at all. Same split as Inspire and DTF Studio.
//
// Styleprint reads and writes styleprint_* only. It never touches an inspire_*
// table or the inspire-images bucket: the two applications share accounts and
// nothing else.
//
// The routes check ownership before every read and write (./access.ts). The
// tables ALSO carry row-level security, so the public anon key can only ever
// read a published style — defence in depth, not the primary gate.
// ---------------------------------------------------------------------------

import "server-only";

import { promises as fs } from "node:fs";
import path from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { deleteBlob, ensureBucket, getBlob, putBlob } from "@/lib/server/blobStore";
import { searchText } from "../spec";
import { isSeedId, seedById, seedStyleprints } from "../seed";
import type { Generation, Report, StyleDraft, Styleprint } from "../types";

export const BUCKET = "styleprint-images";
const ROOT = path.join(process.cwd(), ".data", "styleprint");
const BLOBS = path.join(ROOT, "blobs");

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";

export function remoteConfigured(): boolean {
  return Boolean(SUPABASE_URL && SERVICE_KEY);
}

let client: SupabaseClient | null = null;
function db(): SupabaseClient | null {
  if (!remoteConfigured()) return null;
  if (!client) client = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  return client;
}

/**
 * The database answered, but not with data: a rotated key, a project that is
 * paused, a network that is not there. Measured on a production server whose
 * service-role key had gone stale — PostgREST answered "Invalid API key" and
 * the whole Explore wall 500'd with that string printed above the headline.
 *
 * A read that hits this is not an error the visitor can do anything about, so
 * reads catch it and fall back to what the app ships with, saying so. A WRITE
 * that hits it must still fail loudly: pretending a save happened is worse
 * than any error message.
 */
export class StoreDown extends Error {
  constructor(public readonly detail: string) {
    super("The styles library could not be reached.");
  }
}

export class SetupError extends Error {
  constructor() {
    super(
      "Styleprint's database tables are not set up yet. Run supabase/migrations/20261215000000_image_studio_styleprint.sql in the Supabase SQL editor.",
    );
  }
}

function check(error: { code?: string; message?: string } | null): void {
  if (!error) return;
  const message = error.message ?? "Database error";
  if (error.code === "42P01" || /relation .* does not exist|Could not find the table|function .* does not exist/i.test(message)) {
    throw new SetupError();
  }
  // Credentials, reachability, a paused project: nothing about the request.
  if (/invalid api key|jwt|unauthorized|fetch failed|ENOTFOUND|ECONNREFUSED|timeout/i.test(message) || error.code === "PGRST301") {
    throw new StoreDown(message);
  }
  throw new Error(message);
}

/**
 * A read that would rather show less than nothing. Returns the fallback and the
 * line to put on screen when the database is unreachable or unmigrated; any
 * other failure is a real bug and still throws.
 */
export async function readOrFallback<T>(read: () => Promise<T>, fallback: T): Promise<{ value: T; notice?: string }> {
  try {
    return { value: await read() };
  } catch (err) {
    if (err instanceof StoreDown) {
      console.error("[styleprint] store unreachable:", err.detail);
      return {
        value: fallback,
        notice: "The styles library could not be reached just now, so you are seeing the starter styles only. Nothing of yours is lost — try again in a moment.",
      };
    }
    if (err instanceof SetupError) {
      return {
        value: fallback,
        notice:
          "Styleprint's database tables are not set up yet, so you are seeing the starter styles only. Run supabase/migrations/20261215000000_image_studio_styleprint.sql in the Supabase SQL editor.",
      };
    }
    throw err;
  }
}

// ----- local files ---------------------------------------------------------

async function readJsonFile<T>(file: string): Promise<T | null> {
  try {
    return JSON.parse(await fs.readFile(file, "utf8")) as T;
  } catch {
    return null;
  }
}

async function writeJsonFile(file: string, data: unknown): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(data));
  await fs.rename(tmp, file);
}

async function listJsonDir<T>(dir: string): Promise<T[]> {
  try {
    const names = (await fs.readdir(dir)).filter((n) => n.endsWith(".json"));
    const rows = await Promise.all(names.map((n) => readJsonFile<T>(path.join(dir, n))));
    return rows.filter((r): r is Awaited<T> => r !== null) as T[];
  } catch {
    return [];
  }
}

/** Ids reach the filesystem and object keys; refuse anything but a plain token. */
export function safeId(id: string): string {
  if (!/^[A-Za-z0-9_-]{4,80}$/.test(id)) throw new Error("Bad id");
  return id;
}

// ----- styleprints ---------------------------------------------------------

export async function putStyleprint(s: Styleprint): Promise<void> {
  // The starter set lives in code. Remixing one makes a style of your own;
  // nothing writes over a seed.
  if (isSeedId(s.id)) throw new Error("Starter styles can't be changed. Remix it to make it yours.");
  const d = db();
  if (d) {
    const { error } = await d.from("styleprints").upsert({
      id: safeId(s.id),
      owner_id: s.ownerId,
      name: s.name,
      visibility: s.visibility,
      category: s.category,
      origin: s.origin,
      uses: s.uses,
      favorites: s.favorites,
      featured: Boolean(s.featured),
      staff_pick: Boolean(s.staffPick),
      removed: Boolean(s.removed),
      search: searchText(s),
      data: s,
      created_at: s.createdAt,
      updated_at: s.updatedAt,
    });
    check(error);
    return;
  }
  await writeJsonFile(path.join(ROOT, "styles", `${safeId(s.id)}.json`), s);
}

export async function getStyleprint(id: string): Promise<Styleprint | null> {
  if (isSeedId(id)) return seedById(id);
  const d = db();
  if (d) {
    const { data, error } = await d.from("styleprints").select("data, uses, favorites").eq("id", safeId(id)).maybeSingle();
    check(error);
    if (!data) return null;
    // The counters are columns so Explore can sort on them; keep the returned
    // object in step with them rather than with the older copy in the blob.
    return { ...(data.data as Styleprint), uses: Number(data.uses ?? 0), favorites: Number(data.favorites ?? 0) };
  }
  return readJsonFile<Styleprint>(path.join(ROOT, "styles", `${safeId(id)}.json`));
}

/** Several at once, for a mix bench or a list of parents. Missing ids are skipped. */
export async function getStyleprints(ids: string[]): Promise<Styleprint[]> {
  const all = Array.from(new Set(ids.filter(Boolean))).slice(0, 50);
  const seeds = all.filter(isSeedId).map(seedById).filter((s): s is Styleprint => Boolean(s));
  const clean = all.filter((id) => !isSeedId(id));
  if (!clean.length) return seeds;
  const d = db();
  if (d) {
    const { data, error } = await d.from("styleprints").select("data, uses, favorites").in("id", clean.map(safeId));
    check(error);
    return [...seeds, ...(data ?? []).map((r) => ({ ...(r.data as Styleprint), uses: Number(r.uses ?? 0), favorites: Number(r.favorites ?? 0) }))];
  }
  const rows = await Promise.all(clean.map((id) => getStyleprint(id)));
  return [...seeds, ...rows.filter((r): r is Styleprint => r !== null)];
}

/** Published styles, newest first. Taken-down ones are never included. */
export async function listPublished(limit = 300): Promise<Styleprint[]> {
  const seeds = seedStyleprints();
  const d = db();
  if (d) {
    const { data, error } = await d
      .from("styleprints")
      .select("data, uses, favorites")
      .eq("visibility", "public")
      .eq("removed", false)
      .order("created_at", { ascending: false })
      .limit(limit);
    check(error);
    const rows = (data ?? []).map((r) => ({ ...(r.data as Styleprint), uses: Number(r.uses ?? 0), favorites: Number(r.favorites ?? 0) }));
    return [...rows, ...seeds].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit);
  }
  const all = await listJsonDir<Styleprint>(path.join(ROOT, "styles"));
  return [...all.filter((s) => s.visibility === "public" && !s.removed), ...seeds]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, limit);
}

/** Everything one account owns — private, published and taken-down alike. */
export async function listOwned(ownerId: string, limit = 500): Promise<Styleprint[]> {
  const d = db();
  if (d) {
    const { data, error } = await d
      .from("styleprints")
      .select("data, uses, favorites")
      .eq("owner_id", ownerId)
      .order("updated_at", { ascending: false })
      .limit(limit);
    check(error);
    return (data ?? []).map((r) => ({ ...(r.data as Styleprint), uses: Number(r.uses ?? 0), favorites: Number(r.favorites ?? 0) }));
  }
  const all = await listJsonDir<Styleprint>(path.join(ROOT, "styles"));
  return all.filter((s) => s.ownerId === ownerId).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, limit);
}

/** One creator's published styles, for their public page. */
export async function listByCreator(ownerId: string, limit = 120): Promise<Styleprint[]> {
  const d = db();
  if (d) {
    const { data, error } = await d
      .from("styleprints")
      .select("data, uses, favorites")
      .eq("owner_id", ownerId)
      .eq("visibility", "public")
      .eq("removed", false)
      .order("created_at", { ascending: false })
      .limit(limit);
    check(error);
    return (data ?? []).map((r) => ({ ...(r.data as Styleprint), uses: Number(r.uses ?? 0), favorites: Number(r.favorites ?? 0) }));
  }
  return (await listOwned(ownerId)).filter((s) => s.visibility === "public" && !s.removed).slice(0, limit);
}

export async function deleteStyleprint(s: Styleprint): Promise<void> {
  if (isSeedId(s.id)) throw new Error("Starter styles can't be deleted.");
  const keys = [...s.previews, ...s.examples].map((p) => p.src).filter(Boolean);
  await Promise.all(keys.flatMap((k) => [deleteBlob(BUCKET, k, BLOBS), deleteBlob(BUCKET, thumbKeyOf(k), BLOBS)]));
  const d = db();
  if (d) {
    const { error } = await d.from("styleprints").delete().eq("id", safeId(s.id));
    check(error);
    return;
  }
  await fs.rm(path.join(ROOT, "styles", `${safeId(s.id)}.json`), { force: true });
}

/** +1 use, atomically — two people generating at once must both be counted. */
export async function countUse(id: string): Promise<void> {
  // A seed's use count is a fixed part of the starter set, not a live total.
  if (isSeedId(id)) return;
  const d = db();
  if (d) {
    const { error } = await d.rpc("styleprint_count_use", { p_id: safeId(id) });
    check(error);
    return;
  }
  const file = path.join(ROOT, "styles", `${safeId(id)}.json`);
  const s = await readJsonFile<Styleprint>(file);
  if (s) await writeJsonFile(file, { ...s, uses: s.uses + 1 });
}

async function countFavorite(id: string, delta: number): Promise<void> {
  if (isSeedId(id)) return;
  const d = db();
  if (d) {
    const { error } = await d.rpc("styleprint_count_favorite", { p_id: safeId(id), p_delta: delta });
    check(error);
    return;
  }
  const file = path.join(ROOT, "styles", `${safeId(id)}.json`);
  const s = await readJsonFile<Styleprint>(file);
  if (s) await writeJsonFile(file, { ...s, favorites: Math.max(0, s.favorites + delta) });
}

// ----- drafts ---------------------------------------------------------------
//
// A draft is not a Styleprint and lives in its own table, so no library or
// Explore query can ever reach one. Approving it writes a styleprints row and
// deletes the draft.

export async function putDraft(draft: StyleDraft): Promise<void> {
  const d = db();
  if (d) {
    const { error } = await d.from("styleprint_drafts").upsert({
      id: safeId(draft.id),
      owner_id: draft.ownerId,
      data: draft,
      updated_at: draft.updatedAt,
    });
    check(error);
    return;
  }
  await writeJsonFile(path.join(ROOT, "drafts", `${safeId(draft.id)}.json`), draft);
}

export async function getDraft(id: string): Promise<StyleDraft | null> {
  const d = db();
  if (d) {
    const { data, error } = await d.from("styleprint_drafts").select("data").eq("id", safeId(id)).maybeSingle();
    check(error);
    return (data?.data as StyleDraft) ?? null;
  }
  return readJsonFile<StyleDraft>(path.join(ROOT, "drafts", `${safeId(id)}.json`));
}

export async function listDrafts(ownerId: string): Promise<StyleDraft[]> {
  const d = db();
  if (d) {
    const { data, error } = await d
      .from("styleprint_drafts")
      .select("data")
      .eq("owner_id", ownerId)
      .order("updated_at", { ascending: false })
      .limit(60);
    check(error);
    return (data ?? []).map((r) => r.data as StyleDraft);
  }
  const all = await listJsonDir<StyleDraft>(path.join(ROOT, "drafts"));
  return all.filter((x) => x.ownerId === ownerId).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function deleteDraft(id: string): Promise<void> {
  const d = db();
  if (d) {
    const { error } = await d.from("styleprint_drafts").delete().eq("id", safeId(id));
    check(error);
    return;
  }
  await fs.rm(path.join(ROOT, "drafts", `${safeId(id)}.json`), { force: true });
}

// ----- reference images -------------------------------------------------------
//
// The row records WHO uploaded it; the bytes live in the bucket. Publishing a
// style publishes its spec, never the picture it was read from, so these are
// only ever streamed back to the account that uploaded them.

export async function putRef(id: string, ownerId: string, draftId: string | null): Promise<void> {
  const d = db();
  if (d) {
    const { error } = await d.from("styleprint_refs").upsert({ id: safeId(id), owner_id: ownerId, draft_id: draftId });
    check(error);
    return;
  }
  await writeJsonFile(path.join(ROOT, "refs", `${safeId(id)}.json`), { id, ownerId, draftId, createdAt: new Date().toISOString() });
}

export async function refOwner(id: string): Promise<string | null> {
  const d = db();
  if (d) {
    const { data, error } = await d.from("styleprint_refs").select("owner_id").eq("id", safeId(id)).maybeSingle();
    check(error);
    return (data?.owner_id as string) ?? null;
  }
  const row = await readJsonFile<{ ownerId: string }>(path.join(ROOT, "refs", `${safeId(id)}.json`));
  return row?.ownerId ?? null;
}

export async function deleteRef(id: string): Promise<void> {
  await Promise.all([deleteBlob(BUCKET, refKey(id), BLOBS), deleteBlob(BUCKET, thumbKeyOf(refKey(id)), BLOBS)]);
  const d = db();
  if (d) {
    const { error } = await d.from("styleprint_refs").delete().eq("id", safeId(id));
    check(error);
    return;
  }
  await fs.rm(path.join(ROOT, "refs", `${safeId(id)}.json`), { force: true });
}

// ----- generation history -------------------------------------------------------

export async function addGeneration(g: Generation): Promise<void> {
  const d = db();
  if (d) {
    const { error } = await d.from("styleprint_generations").insert({
      id: safeId(g.id),
      user_id: g.userId,
      styleprint_id: g.styleprintId || null,
      data: g,
      created_at: g.createdAt,
    });
    check(error);
    return;
  }
  await writeJsonFile(path.join(ROOT, "generations", safeId(g.userId), `${safeId(g.id)}.json`), g);
}

export async function listGenerations(userId: string, limit = 200): Promise<Generation[]> {
  const d = db();
  if (d) {
    const { data, error } = await d
      .from("styleprint_generations")
      .select("data")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(limit);
    check(error);
    return (data ?? []).map((r) => r.data as Generation);
  }
  const all = await listJsonDir<Generation>(path.join(ROOT, "generations", safeId(userId)));
  return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit);
}

export async function getGeneration(id: string, userId: string): Promise<Generation | null> {
  const d = db();
  if (d) {
    const { data, error } = await d.from("styleprint_generations").select("data").eq("id", safeId(id)).eq("user_id", userId).maybeSingle();
    check(error);
    return (data?.data as Generation) ?? null;
  }
  return readJsonFile<Generation>(path.join(ROOT, "generations", safeId(userId), `${safeId(id)}.json`));
}

// ----- favourites -----------------------------------------------------------------

export async function listFavorites(userId: string): Promise<string[]> {
  const d = db();
  if (d) {
    const { data, error } = await d
      .from("styleprint_favorites")
      .select("styleprint_id")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(500);
    check(error);
    return (data ?? []).map((r) => r.styleprint_id as string);
  }
  return (await readJsonFile<string[]>(path.join(ROOT, "favorites", `${safeId(userId)}.json`))) ?? [];
}

/** Returns the state it settled on, so the caller never has to guess. */
export async function setFavorite(userId: string, styleprintId: string, on: boolean): Promise<boolean> {
  const id = safeId(styleprintId);
  const already = (await listFavorites(userId)).includes(id);
  if (already === on) return on;
  const d = db();
  if (d) {
    if (on) {
      const { error } = await d.from("styleprint_favorites").upsert({ user_id: userId, styleprint_id: id });
      check(error);
    } else {
      const { error } = await d.from("styleprint_favorites").delete().eq("user_id", userId).eq("styleprint_id", id);
      check(error);
    }
  } else {
    const list = await listFavorites(userId);
    const next = on ? [id, ...list.filter((x) => x !== id)] : list.filter((x) => x !== id);
    await writeJsonFile(path.join(ROOT, "favorites", `${safeId(userId)}.json`), next);
  }
  await countFavorite(id, on ? 1 : -1);
  return on;
}

// ----- follows ------------------------------------------------------------------------

export async function listFollowing(followerId: string): Promise<string[]> {
  const d = db();
  if (d) {
    const { data, error } = await d.from("styleprint_follows").select("creator_id").eq("follower_id", followerId).limit(500);
    check(error);
    return (data ?? []).map((r) => r.creator_id as string);
  }
  return (await readJsonFile<string[]>(path.join(ROOT, "follows", `${safeId(followerId)}.json`))) ?? [];
}

export async function countFollowers(creatorId: string): Promise<number> {
  const d = db();
  if (d) {
    const { count, error } = await d
      .from("styleprint_follows")
      .select("follower_id", { count: "exact", head: true })
      .eq("creator_id", creatorId);
    check(error);
    return count ?? 0;
  }
  const all = await listJsonDir<string[]>(path.join(ROOT, "follows"));
  return all.filter((list) => Array.isArray(list) && list.includes(creatorId)).length;
}

export async function setFollow(followerId: string, creatorId: string, on: boolean): Promise<boolean> {
  if (followerId === creatorId) return false;
  const d = db();
  if (d) {
    if (on) {
      const { error } = await d.from("styleprint_follows").upsert({ follower_id: followerId, creator_id: creatorId });
      check(error);
    } else {
      const { error } = await d.from("styleprint_follows").delete().eq("follower_id", followerId).eq("creator_id", creatorId);
      check(error);
    }
    return on;
  }
  const list = await listFollowing(followerId);
  const next = on ? Array.from(new Set([creatorId, ...list])) : list.filter((x) => x !== creatorId);
  await writeJsonFile(path.join(ROOT, "follows", `${safeId(followerId)}.json`), next);
  return on;
}

// ----- reports ---------------------------------------------------------------------------

export async function addReport(r: Report): Promise<void> {
  const d = db();
  if (d) {
    const { error } = await d.from("styleprint_reports").insert({
      id: safeId(r.id),
      styleprint_id: r.styleprintId,
      reporter_id: r.reporterId,
      status: r.status,
      data: r,
      created_at: r.createdAt,
    });
    check(error);
    return;
  }
  await writeJsonFile(path.join(ROOT, "reports", `${safeId(r.id)}.json`), r);
}

export async function listReports(status?: Report["status"]): Promise<Report[]> {
  const d = db();
  if (d) {
    let q = d.from("styleprint_reports").select("data").order("created_at", { ascending: false }).limit(300);
    if (status) q = q.eq("status", status);
    const { data, error } = await q;
    check(error);
    return (data ?? []).map((r) => r.data as Report);
  }
  const all = await listJsonDir<Report>(path.join(ROOT, "reports"));
  return all.filter((r) => !status || r.status === status).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function setReportStatus(id: string, status: Report["status"]): Promise<Report | null> {
  const d = db();
  if (d) {
    const { data, error } = await d.from("styleprint_reports").select("data").eq("id", safeId(id)).maybeSingle();
    check(error);
    if (!data) return null;
    const next = { ...(data.data as Report), status };
    const { error: e2 } = await d.from("styleprint_reports").update({ status, data: next }).eq("id", safeId(id));
    check(e2);
    return next;
  }
  const file = path.join(ROOT, "reports", `${safeId(id)}.json`);
  const row = await readJsonFile<Report>(file);
  if (!row) return null;
  const next = { ...row, status };
  await writeJsonFile(file, next);
  return next;
}

// ----- image bytes ----------------------------------------------------------------------------

export function previewKey(id: string): string {
  return `pv/${safeId(id)}.webp`;
}

export function refKey(id: string): string {
  return `ref/${safeId(id)}.webp`;
}

export function thumbKeyOf(key: string): string {
  return key.replace(/\.webp$/, "-thumb.webp");
}

export async function putBytes(key: string, full: Buffer, thumb: Buffer): Promise<void> {
  if (db()) await ensureBucket(BUCKET);
  const a = await putBlob(BUCKET, key, BLOBS, full, "image/webp");
  const b = await putBlob(BUCKET, thumbKeyOf(key), BLOBS, thumb, "image/webp");
  if (!a || !b) throw new Error("Could not store the image. Try again.");
}

export async function getBytes(key: string, thumb: boolean): Promise<Buffer | null> {
  return getBlob(BUCKET, thumb ? thumbKeyOf(key) : key, BLOBS);
}

// ----- the daily AI allowance -------------------------------------------------------------------

export async function usedToday(userId: string, day: string): Promise<number> {
  const d = db();
  if (d) {
    const { data, error } = await d.from("styleprint_usage").select("used").eq("user_id", userId).eq("day", day).maybeSingle();
    check(error);
    return Number(data?.used ?? 0);
  }
  const all = (await readJsonFile<Record<string, number>>(path.join(ROOT, "usage.json"))) ?? {};
  return all[`${userId}:${day}`] ?? 0;
}

export async function addUsage(userId: string, day: string, cost: number): Promise<void> {
  const d = db();
  if (d) {
    const { error } = await d.rpc("styleprint_add_usage", { p_user: userId, p_day: day, p_cost: cost });
    check(error);
    return;
  }
  const file = path.join(ROOT, "usage.json");
  const all = (await readJsonFile<Record<string, number>>(file)) ?? {};
  all[`${userId}:${day}`] = (all[`${userId}:${day}`] ?? 0) + cost;
  await writeJsonFile(file, all);
}

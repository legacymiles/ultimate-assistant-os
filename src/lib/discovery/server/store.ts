// ---------------------------------------------------------------------------
// Discovery's single door to persistence.
//
// With SUPABASE_SERVICE_ROLE_KEY set, rows live in the discovery_* tables.
// Without it, every table is a JSON file under `.data/discovery/`, so the app
// works on a laptop with no account at all — the rule the rest of the hub
// follows. Same split as Styleprint, Inspire and DTF Studio.
//
// WHY A SMALL GENERIC CORE
//
// Twenty tables with hand-written read/write pairs is two thousand lines in
// which one of them forgets the `removed` check. So there is one `Table<T>`
// with the five operations every entity needs, and the typed wrappers below are
// thin. The geographic read is the only clever one: a bounding box pushed into
// SQL (or a JS filter locally), then exact haversine in the caller, which is
// how the whole app avoids needing PostGIS.
//
// READS FALL BACK, WRITES FAIL LOUDLY
//
// A read that cannot reach the database returns the seed set and says so: a
// visitor seeing starter content beats a visitor seeing a stack trace. A WRITE
// that cannot reach it throws, because pretending a save happened is worse than
// any error message. Measured on a production server whose service-role key had
// gone stale — PostgREST answered "Invalid API key" and an entire wall rendered
// that string above the headline.
// ---------------------------------------------------------------------------

import "server-only";

import { promises as fs } from "node:fs";
import path from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const ROOT = path.join(process.cwd(), ".data", "discovery");

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";

export function remoteConfigured(): boolean {
  return Boolean(SUPABASE_URL && SERVICE_KEY);
}

let client: SupabaseClient | null = null;
function db(): SupabaseClient | null {
  if (!remoteConfigured()) return null;
  if (!client) {
    client = createClient(SUPABASE_URL, SERVICE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return client;
}

/** The database answered, but not with data: a rotated key, a paused project. */
export class StoreDown extends Error {
  constructor(public readonly detail: string) {
    super("Discovery could not reach its database.");
  }
}

export class SetupError extends Error {
  constructor() {
    super(
      "Discovery's database tables are not set up yet. Run supabase/migrations/20261217120000_discovery_platform.sql in the Supabase SQL editor.",
    );
  }
}

/** PostgREST's code for "that relation does not exist". */
function isMissingTable(err: { code?: string; message?: string } | null): boolean {
  return err?.code === "42P01" || Boolean(err?.message?.includes("does not exist"));
}

function raise(err: { code?: string; message?: string } | null): never {
  if (isMissingTable(err)) throw new SetupError();
  throw new StoreDown(err?.message ?? "unknown error");
}

// ----- the local backend ------------------------------------------------------

async function localRead<T>(table: string): Promise<T[]> {
  try {
    const raw = await fs.readFile(path.join(ROOT, `${table}.json`), "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

async function localWrite<T>(table: string, rows: T[]): Promise<void> {
  await fs.mkdir(ROOT, { recursive: true });
  const file = path.join(ROOT, `${table}.json`);
  // Write-then-rename, so a crash mid-write cannot truncate the file.
  const tmp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(rows, null, 2), "utf8");
  await fs.rename(tmp, file);
}

// ----- the generic table --------------------------------------------------------

export interface Filter {
  /** Equality matches, ANDed. */
  eq?: Record<string, string | number | boolean | null>;
  /** `column IN (...)`. */
  in?: Record<string, (string | number)[]>;
  /** Bounding box on lat/lng. */
  box?: { south: number; north: number; west: number; east: number };
  /** Exclude rows whose `removed` is true. Default true where the column exists. */
  includeRemoved?: boolean;
  order?: { column: string; ascending?: boolean };
  limit?: number;
}

export class Table<Row extends { id?: string }> {
  constructor(
    public readonly name: string,
    /** Columns that form the primary key, when it is not `id`. */
    private readonly pk: string[] = ["id"],
  ) {}

  private matches(row: Record<string, unknown>, f: Filter): boolean {
    if (f.eq) {
      for (const [k, v] of Object.entries(f.eq)) if (row[k] !== v) return false;
    }
    if (f.in) {
      for (const [k, vs] of Object.entries(f.in)) {
        if (!vs.includes(row[k] as string | number)) return false;
      }
    }
    if (f.box) {
      const lat = Number(row.lat);
      const lng = Number(row.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
      if (lat < f.box.south || lat > f.box.north) return false;
      if (lng < f.box.west || lng > f.box.east) return false;
    }
    if (!f.includeRemoved && row.removed === true) return false;
    return true;
  }

  async list(f: Filter = {}): Promise<Row[]> {
    const sb = db();
    if (!sb) {
      let rows = (await localRead<Record<string, unknown>>(this.name)).filter((r) => this.matches(r, f));
      if (f.order) {
        const { column, ascending = true } = f.order;
        rows = rows.sort((a, b) => {
          const av = a[column] as string | number | null;
          const bv = b[column] as string | number | null;
          if (av === bv) return 0;
          if (av === null || av === undefined) return 1;
          if (bv === null || bv === undefined) return -1;
          return (av < bv ? -1 : 1) * (ascending ? 1 : -1);
        });
      }
      return (f.limit ? rows.slice(0, f.limit) : rows) as Row[];
    }

    let q = sb.from(this.name).select("*");
    if (f.eq) for (const [k, v] of Object.entries(f.eq)) q = q.eq(k, v as never);
    if (f.in) for (const [k, vs] of Object.entries(f.in)) q = q.in(k, vs as never[]);
    if (f.box) {
      q = q.gte("lat", f.box.south).lte("lat", f.box.north).gte("lng", f.box.west).lte("lng", f.box.east);
    }
    if (!f.includeRemoved) q = q.or("removed.is.null,removed.eq.false");
    if (f.order) q = q.order(f.order.column, { ascending: f.order.ascending ?? true, nullsFirst: false });
    if (f.limit) q = q.limit(f.limit);

    const { data, error } = await q;
    if (error) raise(error);
    return (data ?? []) as Row[];
  }

  async get(id: string): Promise<Row | null> {
    const [row] = await this.list({ eq: { id }, includeRemoved: true, limit: 1 });
    return row ?? null;
  }

  /** Insert or replace by primary key. Throws on failure — never silent. */
  async upsert(row: Row): Promise<Row> {
    const sb = db();
    if (!sb) {
      const rows = await localRead<Record<string, unknown>>(this.name);
      const key = (r: Record<string, unknown>) => this.pk.map((k) => String(r[k])).join("\u0000");
      const target = key(row as Record<string, unknown>);
      const idx = rows.findIndex((r) => key(r) === target);
      if (idx >= 0) rows[idx] = { ...rows[idx], ...(row as Record<string, unknown>) };
      else rows.push(row as Record<string, unknown>);
      await localWrite(this.name, rows);
      return row;
    }
    const { data, error } = await sb
      .from(this.name)
      .upsert(row as never, { onConflict: this.pk.join(",") })
      .select()
      .maybeSingle();
    if (error) raise(error);
    return (data ?? row) as Row;
  }

  async upsertMany(rows: Row[]): Promise<void> {
    if (rows.length === 0) return;
    const sb = db();
    if (!sb) {
      for (const row of rows) await this.upsert(row);
      return;
    }
    // Chunked: a few thousand places from one Overpass sweep exceeds the
    // statement size PostgREST will accept in a single call.
    for (let i = 0; i < rows.length; i += 200) {
      const { error } = await sb
        .from(this.name)
        .upsert(rows.slice(i, i + 200) as never[], { onConflict: this.pk.join(",") });
      if (error) raise(error);
    }
  }

  /** Hard delete. Used only where there is nothing to preserve (a reaction, a follow). */
  async remove(match: Record<string, string>): Promise<void> {
    const sb = db();
    if (!sb) {
      const rows = await localRead<Record<string, unknown>>(this.name);
      const keep = rows.filter((r) => !Object.entries(match).every(([k, v]) => r[k] === v));
      await localWrite(this.name, keep);
      return;
    }
    let q = sb.from(this.name).delete();
    for (const [k, v] of Object.entries(match)) q = q.eq(k, v);
    const { error } = await q;
    if (error) raise(error);
  }

  async count(f: Filter = {}): Promise<number> {
    return (await this.list(f)).length;
  }
}

// ----- the tables ------------------------------------------------------------------

export const T = {
  profiles: new Table<Record<string, unknown> & { id?: string }>("discovery_profiles"),
  places: new Table<Record<string, unknown> & { id?: string }>("discovery_places"),
  events: new Table<Record<string, unknown> & { id?: string }>("discovery_events"),
  occurrences: new Table<Record<string, unknown> & { id?: string }>("discovery_occurrences"),
  collections: new Table<Record<string, unknown> & { id?: string }>("discovery_collections"),
  collectionItems: new Table<Record<string, unknown> & { id?: string }>("discovery_collection_items"),
  follows: new Table<Record<string, unknown> & { id?: string }>("discovery_follows", [
    "follower_id",
    "target_kind",
    "target_id",
  ]),
  posts: new Table<Record<string, unknown> & { id?: string }>("discovery_posts"),
  reactions: new Table<Record<string, unknown> & { id?: string }>("discovery_reactions", [
    "user_id",
    "kind",
    "target_id",
  ]),
  comments: new Table<Record<string, unknown> & { id?: string }>("discovery_comments"),
  deals: new Table<Record<string, unknown> & { id?: string }>("discovery_deals"),
  birthdayOffers: new Table<Record<string, unknown> & { id?: string }>("discovery_birthday_offers"),
  redemptions: new Table<Record<string, unknown> & { id?: string }>("discovery_birthday_redemptions", [
    "user_id",
    "offer_id",
    "year",
  ]),
  providers: new Table<Record<string, unknown> & { id?: string }>("discovery_rewards_providers"),
  memberships: new Table<Record<string, unknown> & { id?: string }>("discovery_rewards_memberships"),
  stations: new Table<Record<string, unknown> & { id?: string }>("discovery_stations"),
  fuelReports: new Table<Record<string, unknown> & { id?: string }>("discovery_fuel_reports"),
  submissions: new Table<Record<string, unknown> & { id?: string }>("discovery_submissions"),
  reports: new Table<Record<string, unknown> & { id?: string }>("discovery_reports"),
  recommendations: new Table<Record<string, unknown> & { id?: string }>("discovery_recommendations"),
  sources: new Table<Record<string, unknown> & { id?: string }>("discovery_sources"),
} as const;

/**
 * Run a read, and fall back to a default if the store is unreachable.
 *
 * Used for the public browse surfaces only. Anything that writes, and anything
 * showing somebody their own library, must not silently show them a fallback —
 * they would think their saves had vanished.
 */
export async function readOr<T>(read: () => Promise<T>, fallback: T, what: string): Promise<T> {
  try {
    return await read();
  } catch (err) {
    if (err instanceof SetupError) throw err;
    console.error(`[discovery] ${what} read failed, using starter content:`, err);
    return fallback;
  }
}

/** Whether a given table has any rows — used to decide whether to plant the seed. */
export async function isEmpty(table: Table<Record<string, unknown> & { id?: string }>): Promise<boolean> {
  const rows = await table.list({ limit: 1, includeRemoved: true });
  return rows.length === 0;
}

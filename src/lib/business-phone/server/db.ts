// One door to the database.
//
// `rootDb()` sees everything and is used by three callers only: signed
// webhooks, the owner's admin routes, and working out who is signed in.
// Everything a customer asks for goes through `tenantDb(id)`, which adds the
// tenant to every read, change and delete, and refuses tables that are not
// per-customer. A route cannot forget the check, because there is no way to
// ask without it.
//
// With no Supabase service key the rows live in memory, saved under .data/ for
// local development, so the app opens and can be tested with no account.

import "server-only";
import { promises as fs } from "node:fs";
import path from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Row = Record<string, any>;
export interface Query {
  eq?: Row; in?: Record<string, unknown[]>; gte?: Row; lt?: Row;
  search?: { cols: string[]; text: string };
  order?: string; asc?: boolean; limit?: number;
}
export interface Db {
  find<T = Row>(table: string, q?: Query): Promise<T[]>;
  one<T = Row>(table: string, eq: Row): Promise<T | null>;
  /** Throws Conflict when a unique value is already taken. */
  insert<T = Row>(table: string, row: Row): Promise<T>;
  /** Returns the rows changed, so `eq: {id, status}` works as a claim: none back means someone else took it. */
  update<T = Row>(table: string, eq: Row, patch: Row): Promise<T[]>;
  remove(table: string, eq: Row): Promise<number>;
}

/** Told by name, not by class: the dev server loads this file once per route, and one route's class is not another's. */
export class Conflict extends Error {
  name = "BpConflict";
  static [Symbol.hasInstance](e: unknown) { return (e as Error | null)?.name === "BpConflict"; }
}
export class SetupError extends Error {
  constructor(why?: string) { super(why ?? "The phone system's database tables are not set up yet. Run supabase/migrations/20261230000000_business_phone.sql in the Supabase SQL editor."); }
}

/** Rows that belong to one customer. bp_usage is included: the server reads it for them, never raw. */
export const TENANT_TABLES = new Set(["bp_members", "bp_subscriptions", "bp_number_orders", "bp_numbers", "bp_contacts", "bp_calls",
  "bp_messages", "bp_assistants", "bp_requests", "bp_usage", "bp_payments", "bp_tickets"]);

const UNIQUE: Record<string, string[][]> = {
  bp_tenants: [["id"], ["owner_user_id"]], bp_members: [["tenant_id", "user_id"]], bp_plans: [["id"]], bp_config: [["id"]],
  bp_subscriptions: [["tenant_id"]], bp_contacts: [["tenant_id", "e164"]], bp_calls: [["session_id"]], bp_messages: [["telnyx_id"]],
  bp_assistants: [["number_id"]], bp_requests: [["source_id"]], bp_usage: [["kind", "source_id"]], bp_payments: [["id"]], bp_webhook_events: [["id"]],
};

/** Same column defaults as the migration, for the in-memory store. */
const DEFAULTS: Record<string, Row> = {
  bp_tenants: { email: "", texting: "not_started", status: "active", house: false, stripe_customer_id: null },
  bp_members: { role: "agent", ring_phone: "" },
  bp_subscriptions: { price_cents: 0, stripe_subscription_id: null, period_start: null, period_end: null, cancel_at_period_end: false },
  bp_number_orders: { telnyx_order_id: null, stripe_session_id: null, monthly_cost: 0, error: null, attempts: 0 },
  bp_numbers: { telnyx_id: null, label: "", assigned_to: "", status: "active", monthly_cost: 0, released_at: null },
  bp_contacts: { name: "", email: "", notes: "", opted_out: false },
  bp_calls: { handled_by: "", bridged: false, ended_at: null, duration_secs: 0, ai_secs: 0, conversation_id: null, transcript: [], summary: "", recording_key: null, voicemail: false, heard: false, text_back: "" },
  bp_messages: { media: [], error: null, kind: "person", read: true, telnyx_id: null },
  bp_assistants: { enabled: false, telnyx_assistant_id: null, sync_status: "draft", sync_error: null },
  bp_requests: { contact_e164: "", status: "new" }, bp_payments: { detail: "" },
  bp_webhook_events: { attempts: 1, error: null, tenant_id: null }, bp_logs: { tenant_id: null }, bp_tickets: { status: "open", urgent: false, thread: [] },
};

export class MemoryDb implements Db {
  tables: Record<string, Row[]> = {};
  constructor(private file?: string) {}
  private loaded?: Promise<void>;
  private saving = Promise.resolve();
  private async ready() {
    if (!this.file) return;
    this.loaded ??= fs.readFile(this.file, "utf8").then((s) => { this.tables = JSON.parse(s); }).catch((e: NodeJS.ErrnoException) => { if (e.code !== "ENOENT") throw e; });
    await this.loaded;
  }
  private async save() {
    if (!this.file) return;
    // One write at a time, or two quick saves leave half a file.
    const file = this.file;
    this.saving = this.saving.then(async () => { await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, JSON.stringify(this.tables)); });
    await this.saving;
  }
  private rows(t: string) { return (this.tables[t] ??= []); }
  private hit = (r: Row, eq: Row = {}) => Object.entries(eq).every(([k, v]) => (r[k] ?? null) === (v ?? null));
  async find<T>(t: string, q: Query = {}) {
    await this.ready();
    let out = this.rows(t).filter((r) => this.hit(r, q.eq)
      && Object.entries(q.in ?? {}).every(([k, v]) => v.includes(r[k]))
      && Object.entries(q.gte ?? {}).every(([k, v]) => r[k] >= v)
      && Object.entries(q.lt ?? {}).every(([k, v]) => r[k] < v)
      && (!q.search?.text || q.search.cols.some((c) => String(r[c] ?? "").toLowerCase().includes(q.search!.text.toLowerCase()))));
    if (q.order) { const k = q.order, d = q.asc ? 1 : -1; out = [...out].sort((a, b) => (a[k] < b[k] ? -d : a[k] > b[k] ? d : 0)); }
    return structuredClone(out.slice(0, q.limit ?? 1000)) as T[];
  }
  async one<T>(t: string, eq: Row) { return (await this.find<T>(t, { eq, limit: 1 }))[0] ?? null; }
  async insert<T>(t: string, row: Row) {
    await this.ready();
    const now = new Date().toISOString();
    const full: Row = structuredClone({ id: crypto.randomUUID(), created_at: now, updated_at: now, at: now, received_at: now, ...DEFAULTS[t], ...row });
    for (const cols of UNIQUE[t] ?? []) {
      if (cols.every((c) => full[c] != null) && this.rows(t).some((r) => cols.every((c) => r[c] === full[c]))) throw new Conflict(`${t}: ${cols.join(", ")} already exists`);
    }
    if (t === "bp_numbers" && full.status === "active" && this.rows(t).some((r) => r.e164 === full.e164 && r.status === "active")) throw new Conflict("bp_numbers: e164 already live");
    this.rows(t).push(full); await this.save();
    return structuredClone(full) as T;
  }
  async update<T>(t: string, eq: Row, patch: Row) {
    await this.ready();
    const hits = this.rows(t).filter((r) => this.hit(r, eq));
    for (const r of hits) Object.assign(r, structuredClone(patch));
    if (hits.length) await this.save();
    return structuredClone(hits) as T[];
  }
  async remove(t: string, eq: Row) {
    await this.ready();
    const keep = this.rows(t).filter((r) => !this.hit(r, eq)); const n = this.rows(t).length - keep.length;
    this.tables[t] = keep; await this.save(); return n;
  }
}

function fail(e: { code?: string; message?: string } | null) {
  if (!e) return;
  if (e.code === "23505") throw new Conflict(e.message);
  if (e.code === "42P01" || e.code === "PGRST205") throw new SetupError();
  throw new Error(e.message ?? "Database error");
}

class SupabaseDb implements Db {
  constructor(private sb: SupabaseClient) {}
  async find<T>(t: string, q: Query = {}) {
    let r = this.sb.from(t).select("*");
    for (const [k, v] of Object.entries(q.eq ?? {})) r = v === null ? r.is(k, null) : r.eq(k, v);
    for (const [k, v] of Object.entries(q.in ?? {})) r = r.in(k, v as string[]);
    for (const [k, v] of Object.entries(q.gte ?? {})) r = r.gte(k, v);
    for (const [k, v] of Object.entries(q.lt ?? {})) r = r.lt(k, v);
    // The text goes inside a PostgREST filter, so its own punctuation is removed first.
    const s = q.search?.text.replace(/[^\p{L}\p{N}\s@+-]/gu, " ").trim();
    if (s && q.search) r = r.or(q.search.cols.map((c) => `${c}.ilike.%${s}%`).join(","));
    if (q.order) r = r.order(q.order, { ascending: Boolean(q.asc) });
    const { data, error } = await r.limit(q.limit ?? 1000);
    fail(error); return (data ?? []) as T[];
  }
  async one<T>(t: string, eq: Row) { return (await this.find<T>(t, { eq, limit: 1 }))[0] ?? null; }
  async insert<T>(t: string, row: Row) { const { data, error } = await this.sb.from(t).insert(row).select().single(); fail(error); return data as T; }
  async update<T>(t: string, eq: Row, patch: Row) {
    let r = this.sb.from(t).update(patch);
    for (const [k, v] of Object.entries(eq)) r = v === null ? r.is(k, null) : r.eq(k, v);
    const { data, error } = await r.select(); fail(error); return (data ?? []) as T[];
  }
  async remove(t: string, eq: Row) {
    let r = this.sb.from(t).delete();
    for (const [k, v] of Object.entries(eq)) r = r.eq(k, v);
    const { data, error } = await r.select("*"); fail(error); return data?.length ?? 0;
  }
}

let root: Db | null = null;
export function rootDb(): Db {
  if (!root) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (url && key) root = new SupabaseDb(createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }));
    else if (process.env.NODE_ENV === "production") throw new SetupError("SUPABASE_SERVICE_ROLE_KEY is not set, so the phone system has nowhere safe to keep customer data.");
    // The dev server loads each route on its own, so they share one copy here.
    else root = (globalThis as { bpDevDb?: MemoryDb }).bpDevDb ??= new MemoryDb(path.join(process.env.BUSINESS_PHONE_DATA_DIR || path.join(process.cwd(), ".data", "business-phone"), "db.json"));
  }
  return root;
}
/** Tests only. */
export const useDb = (db: Db) => { root = db; };

export function tenantDb(tenantId: string, db: Db = rootDb()): Db {
  if (!tenantId) throw new Error("tenantDb needs a tenant.");
  const own = (t: string) => { if (!TENANT_TABLES.has(t)) throw new Error(`${t} is not a per-customer table.`); };
  const mine = (eq: Row = {}) => ({ ...eq, tenant_id: tenantId });
  return {
    find: (t, q = {}) => { own(t); return db.find(t, { ...q, eq: mine(q.eq) }); },
    one: (t, eq) => { own(t); return db.one(t, mine(eq)); },
    insert: (t, row) => { own(t); return db.insert(t, mine(row)); },
    // tenant_id is dropped from the patch so a row can never be moved to another customer.
    update: (t, eq, patch) => { own(t); const { tenant_id: _drop, ...rest } = patch; void _drop; return db.update(t, mine(eq), rest); },
    remove: (t, eq) => { own(t); return db.remove(t, mine(eq)); },
  };
}

/** Every row, a page at a time: Supabase stops at 1,000 and money must not. */
export async function findAll<T extends Row>(db: Db, table: string, q: Query, key = "id"): Promise<T[]> {
  const out: T[] = [];
  let after: string | null = null;
  for (;;) {
    const page: T[] = await db.find<T>(table, { ...q, order: key, asc: true, limit: 1000, gte: { ...q.gte, ...(after ? { [key]: after } : {}) } });
    const fresh: T[] = after ? page.filter((r) => r[key] !== after) : page;
    out.push(...fresh);
    if (page.length < 1000 || !fresh.length) return out;
    after = fresh[fresh.length - 1][key];
  }
}

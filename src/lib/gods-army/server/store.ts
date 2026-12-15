// ---------------------------------------------------------------------------
// God's Army — the one door to the accounts tables.
//
// Two clients, on purpose:
//
//   · own(...)   the CALLER's session client. Row-level security limits it to
//                the caller's own row, and column privileges keep role, plan
//                and welcomed_at out of its reach. Every player-facing route
//                uses this, so RLS is the real gate there.
//   · admin()    the service role. Used only after requireOwner(), and for the
//                few server-only writes (welcomed_at, the signup event).
//                Null when SUPABASE_SERVICE_ROLE_KEY is not set — the dashboard
//                then says so instead of failing.
//
// Server-only. Never import from a client component.
// ---------------------------------------------------------------------------

import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import {
  columnsOf,
  economyOf,
  planOf,
  roleFor,
  sanitizeProfile,
  type PlayerRow,
  type Role,
} from "../account";
import type { Profile } from "../profile";
import { ownerEmails } from "./access";

export const TABLE = "gods_army_players";
export const EVENTS = "gods_army_events";
export const MIGRATION = "supabase/migrations/20261213000000_gods_army_accounts.sql";

/** The migration has not been run yet. Said in words, not as a Postgres code. */
export class SetupError extends Error {
  constructor() {
    super(`God's Army accounts are not set up yet. Run ${MIGRATION} in the Supabase SQL editor.`);
  }
}

function check(error: { code?: string; message?: string } | null): void {
  if (!error) return;
  if (error.code === "42P01" || error.code === "PGRST205" || /does not exist|schema cache/i.test(error.message ?? "")) {
    throw new SetupError();
  }
  throw new Error(error.message || "Database error.");
}

export async function own(): Promise<SupabaseClient | null> {
  return (await getSupabaseServerClient()) as SupabaseClient | null;
}

let service: SupabaseClient | null = null;
export function admin(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  if (!url || !key) return null;
  if (!service) service = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return service;
}

export interface OwnRow {
  role: string;
  plan: string;
  email: string;
  profile: Profile;
  updatedAt: string;
}

// --- the player's own row (session client, RLS) ------------------------------

export async function readOwn(sb: SupabaseClient, userId: string): Promise<OwnRow | null> {
  const { data, error } = await sb
    .from(TABLE)
    .select("role, plan, email, profile, updated_at")
    .eq("user_id", userId)
    .maybeSingle();
  check(error);
  if (!data) return null;
  return {
    role: data.role,
    plan: data.plan,
    email: data.email,
    profile: sanitizeProfile(data.profile),
    updatedAt: data.updated_at,
  };
}

/** False when the row already exists (another tab created it first). */
export async function createOwn(sb: SupabaseClient, userId: string, email: string, profile: Profile): Promise<boolean> {
  const { error } = await sb.from(TABLE).insert({
    user_id: userId,
    email,
    ...columnsOf(profile),
    profile,
    updated_at: new Date().toISOString(),
  });
  if (error?.code === "23505") return false;
  check(error);
  return true;
}

export async function saveOwn(sb: SupabaseClient, userId: string, email: string, profile: Profile): Promise<string> {
  const updatedAt = new Date().toISOString();
  const { error } = await sb
    .from(TABLE)
    .update({ email, ...columnsOf(profile), profile, updated_at: updatedAt })
    .eq("user_id", userId);
  check(error);
  return updatedAt;
}

/** The account's old copy from the per-user app_state blob, if it had one. */
export async function readLegacy(sb: SupabaseClient, userId: string, key: string): Promise<unknown> {
  try {
    const { data } = await sb.from("app_state").select("data").eq("user_id", userId).eq("key", key).maybeSingle();
    return data?.data ?? null;
  } catch {
    return null;
  }
}

export type PlayerEvent = "match" | "room_opened" | "invite_sent";

export async function logOwnEvent(sb: SupabaseClient, userId: string, kind: PlayerEvent, data: Record<string, unknown> = {}) {
  const { error } = await sb.from(EVENTS).insert({ user_id: userId, kind, data });
  check(error);
}

// --- server-only writes and the dashboard (service role) ---------------------

export async function markWelcomed(userId: string): Promise<void> {
  const db = admin();
  if (!db) return;
  await db.from(TABLE).update({ welcomed_at: new Date().toISOString() }).eq("user_id", userId);
  await db.from(EVENTS).insert({ user_id: userId, kind: "signup", data: {} });
}

export async function invitesToday(userId: string): Promise<number | null> {
  const db = admin();
  if (!db) return null;
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const { count, error } = await db
    .from(EVENTS)
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("kind", "invite_sent")
    .gte("created_at", since);
  check(error);
  return count ?? 0;
}

/** Whether the invited address belongs to a player who turned invites off. */
export async function inviteeClosed(email: string): Promise<boolean> {
  const db = admin();
  if (!db) return false;
  const { data } = await db.from(TABLE).select("profile").ilike("email", email).limit(1).maybeSingle();
  if (!data) return false;
  return sanitizeProfile(data.profile).invitesOpen === false;
}

function toRow(r: Record<string, unknown>): PlayerRow {
  const profile = sanitizeProfile(r.profile);
  return {
    userId: String(r.user_id),
    email: String(r.email ?? ""),
    handle: String(r.handle ?? profile.handle),
    callsign: String(r.callsign ?? profile.callsign),
    role: roleFor(String(r.email ?? ""), r.role, ownerEmails()),
    plan: planOf(r.plan),
    faith: Number(r.faith ?? profile.coins),
    matches: Number(r.matches ?? profile.stats.matches),
    wins: Number(r.wins ?? profile.stats.wins),
    kills: Number(r.kills ?? profile.stats.kills),
    rank: String(r.rank ?? ""),
    createdAt: String(r.created_at ?? ""),
    updatedAt: String(r.updated_at ?? ""),
    economy: economyOf(profile),
  };
}

function needAdmin(): SupabaseClient {
  const db = admin();
  if (!db) {
    throw new Error(
      "The dashboard reads every player with the server key. Add SUPABASE_SERVICE_ROLE_KEY to the server's environment.",
    );
  }
  return db;
}

export async function listPlayers(limit = 1000): Promise<PlayerRow[]> {
  const { data, error } = await needAdmin()
    .from(TABLE)
    .select("user_id, email, handle, callsign, role, plan, faith, matches, wins, kills, rank, profile, created_at, updated_at")
    .order("updated_at", { ascending: false })
    .limit(limit);
  check(error);
  return (data ?? []).map(toRow);
}

export async function getPlayer(userId: string): Promise<{ row: PlayerRow; profile: Profile } | null> {
  const { data, error } = await needAdmin().from(TABLE).select("*").eq("user_id", userId).maybeSingle();
  check(error);
  if (!data) return null;
  return { row: toRow(data), profile: sanitizeProfile(data.profile) };
}

export async function writePlayer(userId: string, profile: Profile): Promise<void> {
  const { error } = await needAdmin()
    .from(TABLE)
    .update({ ...columnsOf(profile), profile, updated_at: new Date().toISOString() })
    .eq("user_id", userId);
  check(error);
}

export async function setRole(userId: string, role: Role): Promise<void> {
  const { error } = await needAdmin().from(TABLE).update({ role }).eq("user_id", userId);
  check(error);
}

export async function logAdminEvent(userId: string, kind: "reset", data: Record<string, unknown>) {
  await needAdmin().from(EVENTS).insert({ user_id: userId, kind, data });
}

export async function countEvents(kind: string): Promise<number> {
  const { count, error } = await needAdmin().from(EVENTS).select("id", { count: "exact", head: true }).eq("kind", kind);
  check(error);
  return count ?? 0;
}

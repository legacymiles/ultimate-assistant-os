// ---------------------------------------------------------------------------
// God's Army — who is asking.
//
// The game's page and its /api/gods-army routes are public in middleware
// (src/lib/hubAccess.ts GODS_ARMY_PUBLIC), because its players are not the
// hub's owner. So every route here resolves the caller itself:
//
//   guest  — nobody signed in, or no Supabase: the game runs on the device
//   player — any signed-in account; touches only its own row
//   owner  — HUB_OWNER_EMAILS or GODS_ARMY_OWNER_EMAILS, or a player the
//            owner promoted on the dashboard (stored role); runs the dashboard
//
// The owner check never trusts the browser: it reads the session cookie and
// the stored role on the server, and fails closed on any error.
// ---------------------------------------------------------------------------

import "server-only";

import { getSupabaseServerClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { parseOwnerEmails } from "@/lib/hubAccess";
import { roleFor, type Role } from "../account";

export interface Caller {
  id: string;
  email: string;
  role: Role;
}

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Everyone who is an owner by setting: the hub's owners plus the game's own. */
export function ownerEmails(): string[] {
  return Array.from(
    new Set([
      ...parseOwnerEmails(process.env.HUB_OWNER_EMAILS),
      ...parseOwnerEmails(process.env.GODS_ARMY_OWNER_EMAILS),
    ]),
  );
}

export function accountsConfigured(): boolean {
  return isSupabaseConfigured();
}

/** The signed-in caller with their role, or null for a guest. */
export async function caller(): Promise<Caller | null> {
  if (!isSupabaseConfigured()) return null;
  const sb = await getSupabaseServerClient();
  if (!sb) return null;
  try {
    const { data, error } = await sb.auth.getUser();
    if (error || !data.user) return null;
    const email = data.user.email ?? "";
    // The stored role, read with the caller's own session (RLS: own row only).
    let stored: unknown = null;
    const { data: row } = await sb.from("gods_army_players").select("role").eq("user_id", data.user.id).maybeSingle();
    stored = row?.role ?? null;
    return { id: data.user.id, email, role: roleFor(email, stored, ownerEmails()) };
  } catch {
    // An outage must not hand the dashboard to whoever is asking.
    return null;
  }
}

export async function requirePlayer(): Promise<Caller> {
  const c = await caller();
  if (!c) throw new HttpError(401, "Sign in to keep your Faith and unlocks on every device.");
  return c;
}

export async function requireOwner(): Promise<Caller> {
  const c = await requirePlayer();
  if (c.role !== "owner") throw new HttpError(403, "The God's Army dashboard is for the game's owner only.");
  return c;
}

/** A thrown error as JSON with a plain-English message. */
export function errorResponse(err: unknown): Response {
  if (err instanceof HttpError) return Response.json({ error: err.message }, { status: err.status });
  const message = err instanceof Error ? err.message : "Something went wrong.";
  console.error("[gods-army]", err);
  return Response.json({ error: message }, { status: 500 });
}

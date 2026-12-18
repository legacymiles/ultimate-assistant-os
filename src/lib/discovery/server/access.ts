// ---------------------------------------------------------------------------
// Who is asking Discovery, and what they may touch.
//
//   visitor — anyone; browses public places, events, deals and public
//             collections, and sees nothing of anybody's private library
//   member  — any signed-in account; owns its profile, collections, saves,
//             posts, memberships and submissions
//   owner   — HUB_OWNER_EMAILS; the moderation queue, the admin dashboard,
//             source health, and the verify/publish actions
//
// Without Supabase there are no accounts: everyone is one local account that is
// also the owner — the rule the rest of the hub follows with no keys set, so the
// app is fully usable on a laptop with nothing configured.
//
// Same shape as Styleprint's access.ts deliberately. Two applications that
// resolve their caller differently are two applications that will eventually
// disagree about who somebody is.
// ---------------------------------------------------------------------------

import "server-only";

import { getSupabaseServerClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { isOwner, parseOwnerEmails } from "@/lib/hubAccess";
import { SetupError, StoreDown } from "./store";
import { reportServer } from "@/lib/site-errors/store";

export interface Caller {
  id: string;
  email: string;
  /** What other people see next to their saves. Never the full address. */
  handle: string;
  owner: boolean;
  local: boolean;
}

export const LOCAL_USER_ID = "local-discovery-account";

export function handleFor(email: string, local: boolean): string {
  if (local) return "you";
  const at = email.indexOf("@");
  return (at > 0 ? email.slice(0, at) : email).replace(/[^a-zA-Z0-9._-]/g, "").slice(0, 24) || "explorer";
}

export async function caller(): Promise<Caller | null> {
  if (!isSupabaseConfigured()) {
    return { id: LOCAL_USER_ID, email: "you@this-computer", handle: "you", owner: true, local: true };
  }
  const sb = await getSupabaseServerClient();
  if (!sb) return null;
  try {
    const { data, error } = await sb.auth.getUser();
    if (error || !data.user) return null;
    const email = data.user.email ?? "";
    return {
      id: data.user.id,
      email,
      handle: handleFor(email, false),
      owner: isOwner(email, parseOwnerEmails(process.env.HUB_OWNER_EMAILS)),
      local: false,
    };
  } catch {
    return null;
  }
}

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function requireUser(action = "do that"): Promise<Caller> {
  const c = await caller();
  if (!c) throw new HttpError(401, `Sign in to ${action}.`);
  return c;
}

export async function requireOwner(): Promise<Caller> {
  const c = await requireUser("moderate");
  if (!c.owner) throw new HttpError(403, "That is for the site owner only.");
  return c;
}

/**
 * A thrown error as JSON with a plain-English message (checklist R4).
 *
 * The distinction that matters: an HttpError is a sentence somebody wrote for
 * the person reading it. Anything else is a machine talking to a machine — a
 * PostgREST code, "Invalid API key", a stack — and printing that at a visitor
 * tells them nothing they can act on while handing a stranger the shape of the
 * system. It goes to the log.
 */
/**
 * The one place a Discovery route turns a thrown thing into an answer.
 *
 * Two jobs, and they are different. The person gets a sentence in plain words
 * that says whether anything changed. The owner gets the failure in the crash
 * log — `reportServer`, read with the `site_errors` connector tool — because a
 * failure nobody recorded is one the owner has to be told about by a user.
 *
 * Only OUR faults are logged. A 400 is the request being wrong, which is the
 * normal working of a validated API; filing those would bury the real ones.
 */
export function errorResponse(err: unknown, where = "discovery"): Response {
  if (err instanceof HttpError) return Response.json({ error: err.message }, { status: err.status });
  if (err instanceof StoreDown) {
    console.error("[discovery] store unreachable:", err.detail);
    void reportServer(err, `${where}/store-unreachable`);
    return Response.json(
      { error: "Discovery could not reach its database just now. Nothing was changed — try that again in a moment." },
      { status: 503 },
    );
  }
  if (err instanceof SetupError) return Response.json({ error: err.message }, { status: 503 });
  console.error("[discovery]", err);
  void reportServer(err, where);
  return Response.json(
    { error: "Something went wrong at our end. Nothing was changed — try that again in a moment." },
    { status: 500 },
  );
}

export function newId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 18)}`;
}

export async function readJson(req: Request): Promise<Record<string, unknown>> {
  try {
    const body = await req.json();
    return body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  } catch {
    throw new HttpError(400, "That request couldn't be read.");
  }
}

// ----- input coercion ----------------------------------------------------------
//
// Every route reads its input through these rather than trusting the body. A
// string that arrives as an object, a latitude of 1e9, a note with a null byte
// in it — all of those reach Postgres otherwise.

export function str(v: unknown, max: number): string {
  return typeof v === "string" ? v.replace(/\u0000/g, "").trim().slice(0, max) : "";
}

/**
 * A number in range, or the fallback when there isn't one.
 *
 * The first two lines are the whole lesson of this file. `Number(null)` is 0
 * and `Number("")` is 0, and `url.searchParams.get()` returns null for a
 * parameter that was never sent — so without this check, a request with NO
 * location read as a request about latitude 0, longitude 0, a point in the
 * Atlantic. Every screen then answered "0 things within 25 miles" to someone
 * sitting in Ohio who simply had not shared their location yet. One missing
 * null check, four empty screens, found by reading the dev server's log.
 *
 * It bites the same way outside geography: `num(body.price, 0.5, 9.99, 0)` on
 * a request with no price would have clamped 0 up to 0.5 and saved a made-up
 * figure instead of refusing.
 */
export function num(v: unknown, min: number, max: number, fallback: number): number {
  if (v === null || v === undefined || v === "") return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
}

export function int(v: unknown, min: number, max: number, fallback: number): number {
  return Math.round(num(v, min, max, fallback));
}

export function bool(v: unknown, fallback = false): boolean {
  return typeof v === "boolean" ? v : fallback;
}

export function strList(v: unknown, maxItems: number, maxLen: number): string[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((x): x is string => typeof x === "string")
    .map((x) => x.replace(/\u0000/g, "").trim().slice(0, maxLen))
    .filter(Boolean)
    .slice(0, maxItems);
}

/** A latitude/longitude pair, or null. Rejects the out-of-range values. */
export function coords(v: unknown): { lat: number; lng: number } | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const lat = Number(o.lat);
  const lng = Number(o.lng ?? o.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return { lat, lng };
}

/**
 * A URL we are willing to store and later render as a link.
 *
 * http(s) only. A `javascript:` or `data:` URL in a source field becomes a
 * clickable link on somebody else's screen, which is the whole of stored XSS
 * via an "official source" field.
 */
export function webUrl(v: unknown, max = 500): string {
  const s = str(v, max);
  if (!s) return "";
  try {
    const u = new URL(s);
    return u.protocol === "http:" || u.protocol === "https:" ? u.toString() : "";
  } catch {
    return "";
  }
}

/** One of a fixed set, or the fallback. Never the raw input. */
export function oneOf<T extends string>(v: unknown, allowed: readonly T[], fallback: T): T {
  return typeof v === "string" && (allowed as readonly string[]).includes(v) ? (v as T) : fallback;
}

/** An ISO timestamp, or undefined. Rejects anything unparseable. */
export function isoDate(v: unknown): string | undefined {
  const s = str(v, 40);
  if (!s) return undefined;
  const t = Date.parse(s);
  return Number.isFinite(t) ? new Date(t).toISOString() : undefined;
}

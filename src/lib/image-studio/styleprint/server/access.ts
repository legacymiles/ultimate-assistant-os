// ---------------------------------------------------------------------------
// Who is asking Styleprint, and what they may touch.
//
//   visitor  — anyone; may browse published styles and read their specs
//   member   — any signed-in account; owns drafts, styles, generations,
//              favourites and follows, and may publish
//   owner    — HUB_OWNER_EMAILS; unlimited AI, the moderation queue, and the
//              featured / staff-pick flags
//
// Without Supabase there are no accounts: everyone is one local account that
// is also the owner, the rule the rest of the hub follows with no keys set.
//
// Same shape as Inspire's access.ts deliberately. Two applications that resolve
// their caller differently are two applications that will eventually disagree
// about who someone is.
// ---------------------------------------------------------------------------

import "server-only";

import { SetupError, StoreDown } from "./store";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { isOwner, parseOwnerEmails } from "@/lib/hubAccess";
import { reportServer } from "@/lib/site-errors/store";

export interface Caller {
  id: string;
  email: string;
  /** What other people see next to their styles. Never the full address. */
  handle: string;
  owner: boolean;
  local: boolean;
}

export const LOCAL_USER_ID = "local-styleprint-account";

/** A display name that is not an email address. */
export function handleFor(email: string, local: boolean): string {
  if (local) return "you";
  const at = email.indexOf("@");
  return (at > 0 ? email.slice(0, at) : email).replace(/[^a-zA-Z0-9._-]/g, "").slice(0, 24) || "creator";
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
  if (!c.owner) throw new HttpError(403, "That is for the studio owner only.");
  return c;
}

/** A thrown error as JSON with a plain-English message (checklist R4). */
export function errorResponse(err: unknown): Response {
  if (err instanceof HttpError) return Response.json({ error: err.message }, { status: err.status });
  if (err instanceof StoreDown) {
    console.error("[styleprint] store unreachable:", err.detail);
    return Response.json(
      { error: "The styles library could not be reached just now. Nothing was changed — try that again in a moment." },
      { status: 503 },
    );
  }
  if (err instanceof SetupError) return Response.json({ error: err.message }, { status: 503 });
  // An HttpError is a sentence somebody wrote for the person reading it. Anything
  // else is a machine talking to a machine — "Invalid API key", a stack, a
  // PostgREST code — and printing that at a visitor tells them nothing they can
  // act on while handing a stranger the shape of the system. It goes to the log.
  console.error("[styleprint]", err);
  // And into the error log, where the site_errors tool reads it. A console line
  // on a Worker is gone by the time anyone asks what broke.
  void reportServer(err, "styleprint/route");
  return Response.json({ error: "Something went wrong at our end. Nothing was changed — try that again in a moment." }, { status: 500 });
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

export function str(v: unknown, max: number): string {
  return typeof v === "string" ? v.replace(/\u0000/g, "").trim().slice(0, max) : "";
}

export function num(v: unknown, min: number, max: number, fallback: number): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : fallback;
}

/**
 * May this caller see this style at all?
 *
 * One function, used by every route that reads a style, because "published, or
 * mine" written out by hand in nine places is how one of them ends up missing
 * the `removed` check.
 */
export function canSee(
  style: { ownerId: string | null; visibility: string; removed?: boolean },
  who: Pick<Caller, "id" | "owner"> | null,
): boolean {
  if (style.ownerId && who && style.ownerId === who.id) return true;
  if (who?.owner) return true;
  return style.visibility === "public" && !style.removed;
}

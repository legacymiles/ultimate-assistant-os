// ---------------------------------------------------------------------------
// Who is asking Soundprint.
//
// Signed in: the Supabase user, and everything is scoped to their id. With no
// Supabase configured (a laptop with no keys) everyone is one local account,
// the rule the rest of the hub follows, so the app still works end to end.
// ---------------------------------------------------------------------------

import "server-only";

import { NextResponse } from "next/server";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { reportServer } from "@/lib/site-errors/store";
import { StoreError } from "./store";

export const LOCAL_OWNER = "local-soundprint";

export async function ownerId(): Promise<string | null> {
  if (!isSupabaseConfigured()) return LOCAL_OWNER;
  const sb = await getSupabaseServerClient();
  if (!sb) return null;
  try {
    const { data, error } = await sb.auth.getUser();
    return error || !data.user ? null : data.user.id;
  } catch {
    return null;
  }
}

export async function requireOwner(): Promise<string> {
  const id = await ownerId();
  if (!id) throw new StoreError(401, "Sign in to use Soundprint.");
  return id;
}

/** Every route's catch: a StoreError is the person's to read; anything else is logged and said plainly. */
export async function failure(err: unknown, where: string): Promise<NextResponse> {
  if (err instanceof StoreError) return NextResponse.json({ error: err.message }, { status: err.status });
  console.error(`[soundprint] ${where}:`, err);
  // The error log itself failing must not turn a worded reply into a crash; console.error above keeps it.
  await reportServer(err, `soundprint/${where}`).catch(() => undefined);
  return NextResponse.json({ error: "Soundprint hit a problem on the server. It has been logged — try again." }, { status: 500 });
}

import "server-only";

// Who is asking. The page and its API are reachable by any signed-in account
// (household members), so every route resolves the person here and then checks
// their place in a home.

import { getSupabaseServerClient } from "@/lib/supabase/server";
import { isOwner, parseOwnerEmails } from "@/lib/hubAccess";
import { RemoteError } from "../engine";
import { createHome, readHome, readIndex } from "./store";
import type { Home, Member } from "../types";

export interface Person {
  uid: string;
  email: string;
  name: string;
  /** May start a home of their own (the hub's owner, or local demo mode). */
  canStart: boolean;
}

export async function person(): Promise<Person | null> {
  const configured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  if (!configured) return { uid: "local", email: "you@this-computer", name: "You", canStart: true };
  const supabase = await getSupabaseServerClient();
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;
  if (!user) return null;
  const email = user.email ?? "";
  const name = String(user.user_metadata?.full_name || user.user_metadata?.name || email.split("@")[0] || "Member").slice(0, 60);
  return { uid: user.id, email, name, canStart: isOwner(email, parseOwnerEmails(process.env.HUB_OWNER_EMAILS)) };
}

export async function requirePerson(): Promise<Person> {
  const p = await person();
  if (!p) throw new RemoteError("Sign in to use your remote.", 401);
  return p;
}

/** This person's home and their place in it. The hub owner gets a home on first visit. */
export async function requireMember(p: Person): Promise<{ home: Home; me: Member }> {
  const id = (await readIndex()).users[p.uid];
  let home = id ? await readHome(id) : null;
  if (!home) {
    if (!p.canStart) throw new RemoteError("You're not part of a home yet. Ask its owner for an invite link.", 403);
    home = await createHome(p);
  }
  const me = home.members.find((m) => m.uid === p.uid);
  if (!me) throw new RemoteError("You were removed from this home.", 403);
  return { home, me };
}

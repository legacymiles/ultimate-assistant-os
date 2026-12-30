import "server-only";

// Who is asking. `holder` owns a shoebox; `guest` only has rooms they were
// invited to; a stranger's account opens nothing.

import { createHash, timingSafeEqual } from "node:crypto";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { isOwner, parseOwnerEmails } from "@/lib/hubAccess";
import type { AccountRow, Role } from "../types";
import { across, repo, sampleMode, type Repo } from "./repo";
import { Fail, inviteOnly, signIn } from "./http";

export const SAMPLE_USER = "00000000-0000-4000-8000-000000000001";

export interface Who {
  id: string;
  email: string;
  name: string | null;
  role: Exclude<Role, "signed_out">;
  hubOwner: boolean;
  sample: boolean;
  /** This account's own rows. */
  db: Repo;
}

export async function whoIsAsking(): Promise<Who | null> {
  if (sampleMode()) return { id: SAMPLE_USER, email: "you@example.com", name: "You", role: "holder", hubOwner: true, sample: true, db: repo(SAMPLE_USER) };
  const sb = await getSupabaseServerClient();
  const { data, error } = (await sb?.auth.getUser()) ?? { data: null, error: null };
  const u = data?.user;
  if (error || !u) return null;
  const email = (u.email ?? "").toLowerCase();
  const hubOwner = isOwner(email, parseOwnerEmails(process.env.HUB_OWNER_EMAILS));
  const [account] = await across("media_accounts", { user_id: u.id }, 1);
  let role: Who["role"] = hubOwner || account ? "holder" : "stranger";
  if (role === "stranger" && (await across("media_room_members", { member_user_id: u.id, revoked_at: null }, 1)).length) role = "guest";
  const name = typeof u.user_metadata?.full_name === "string" ? u.user_metadata.full_name : null;
  return { id: u.id, email, name, role, hubOwner, sample: false, db: repo(u.id) };
}

/** Someone with their own shoebox. The default gate for every route. */
export async function caller(): Promise<Who> {
  const who = await whoIsAsking();
  if (!who) throw signIn();
  if (who.role !== "holder") throw inviteOnly();
  return who;
}

/** Any signed-in person. The route must then check the room with roomAccess(). */
export async function anyone(): Promise<Who> {
  const who = await whoIsAsking();
  if (!who) throw signIn();
  return who;
}

/**
 * This holder's settings row, made on first use. An account row IS what makes a
 * person a holder, so signed-in sessions may not insert one (no RLS insert
 * policy): only the server does, and only for someone already let in.
 */
export async function accountOf(who: Pick<Who, "db" | "id">): Promise<AccountRow> {
  return (await who.db.get("media_accounts", {})) ?? (await repo(who.id, { as: "server" }).insertNew("media_accounts", [{}]))[0] ?? (await who.db.get("media_accounts", {}))!;
}

const sha = (s: string) => createHash("sha256").update(s).digest();
/** A machine with its own secret (the night timer, the PC). Unset secret = nobody. */
export function machine(req: Request, envName: "IMAGES_VIDEOS_TICK_TOKEN" | "IMAGES_VIDEOS_PC_TOKEN"): void {
  const want = process.env[envName], got = /^Bearer (.+)$/.exec(req.headers.get("authorization") ?? "")?.[1];
  if (!want || !got || !timingSafeEqual(sha(want), sha(got))) throw new Fail(401, "machine", "This door is for the helper only.");
}

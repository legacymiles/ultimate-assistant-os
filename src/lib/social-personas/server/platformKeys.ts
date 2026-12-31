// ---------------------------------------------------------------------------
// The developer-app keys each platform's login needs, saved from inside the
// app instead of the hosting dashboard.
//
// Connecting TikTok/Instagram/Facebook needs a developer app per platform —
// that's the platforms' rule, not ours. What we can remove is everything
// after: no environment variables, no redeploy. The owner pastes the two keys
// into Personas Studio › Connect setup once, they're kept server-side
// (server_docs: RLS on, no policy, service role only), and every person's
// Connect button works straight away. Env vars still win when set.
//
// The secret never goes back to the browser — only the last 4 characters of
// the public id, so the setup screen can show which key is in use.
// ---------------------------------------------------------------------------

import "server-only";

import path from "node:path";
import { readDoc, writeDoc } from "@/lib/server/docStore";
import type { ConnectablePlatform } from "../types";

const DOC = "social-personas-platform-keys";
const dir = () => process.env.SOCIAL_PERSONAS_DATA_DIR || path.resolve(".data");

export interface SavedKey {
  id: string;
  secret: string;
  updatedAt: string;
}
type KeyDoc = Partial<Record<ConnectablePlatform, SavedKey>>;

let cache: { at: number; doc: KeyDoc } | null = null;

export async function savedKeys(): Promise<KeyDoc> {
  if (cache && Date.now() - cache.at < 30_000) return cache.doc;
  const doc = (await readDoc<KeyDoc>(DOC, dir())) ?? {};
  cache = { at: Date.now(), doc };
  return doc;
}

export async function saveKey(p: ConnectablePlatform, id: string, secret: string): Promise<boolean> {
  const doc = { ...(await savedKeys()), [p]: { id, secret, updatedAt: new Date().toISOString() } };
  const ok = await writeDoc(DOC, dir(), doc);
  if (ok) cache = { at: Date.now(), doc };
  return ok;
}

export async function clearKey(p: ConnectablePlatform): Promise<boolean> {
  const { [p]: _gone, ...rest } = await savedKeys();
  const ok = await writeDoc(DOC, dir(), rest);
  if (ok) cache = { at: Date.now(), doc: rest };
  return ok;
}

/**
 * Ask the platform itself whether these two keys are real, before they are
 * saved.
 *
 * The owner, 2026-12-29: "the set up connection looks like a lot". The portal
 * steps are Meta's and TikTok's rule and cannot be removed — what CAN be
 * removed is finding out at login that one character was missed. Both
 * platforms hand out an app-level token for an app's own id and secret, which
 * costs nothing, touches no account and proves the pair in one call.
 *
 * "unknown" is a real answer and never blocks a save: an outage at Meta is not
 * a reason to refuse the owner their own keys.
 */
export async function verifyKey(
  p: ConnectablePlatform,
  id: string,
  secret: string,
): Promise<{ ok: true } | { ok: false; why: string } | { ok: "unknown"; why: string }> {
  try {
    if (p === "facebook" || p === "instagram") {
      const url = `https://graph.facebook.com/v23.0/oauth/access_token?grant_type=client_credentials&client_id=${encodeURIComponent(id)}&client_secret=${encodeURIComponent(secret)}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(12_000) });
      // A body that is not JSON is not lost: `data` falls to null and the lines
      // below answer from res.status instead, in the owner's own words, with the
      // field to re-copy. Reading the raw body would add nothing Meta did not say.
      const data = (await res.json().catch(() => null)) as { access_token?: string; error?: { message?: string; code?: number } } | null;
      if (data?.access_token) return { ok: true };
      const why = data?.error?.message ?? `Meta answered ${res.status}`;
      // 190/101 and friends mean the pair is wrong; anything else may be Meta.
      if (res.status >= 400 && res.status < 500) {
        return {
          ok: false,
          why: /client_secret|secret/i.test(why)
            ? "Meta says that secret doesn't match that App ID. Press Show next to App secret and copy it again — it's easy to miss the last character."
            : /client_id|application|app id/i.test(why)
              ? "Meta doesn't recognise that App ID. Copy it from App settings › Basic, at the top of the page."
              : `Meta refused the pair: ${why}`,
        };
      }
      return { ok: "unknown", why: `Couldn't reach Meta to check (${why}).` };
    }
    if (p === "tiktok") {
      const res = await fetch("https://open.tiktokapis.com/v2/oauth/token/", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ client_key: id, client_secret: secret, grant_type: "client_credentials" }),
        signal: AbortSignal.timeout(12_000),
      });
      // Same as Meta above: a non-JSON body leaves `data` null and the status
      // branch below still tells the owner whether the pair was refused or
      // TikTok was simply unreachable, so nothing is thrown away here.
      const data = (await res.json().catch(() => null)) as { access_token?: string; error?: string; error_description?: string } | null;
      if (data?.access_token) return { ok: true };
      const why = data?.error_description ?? data?.error ?? `TikTok answered ${res.status}`;
      if (res.status >= 400 && res.status < 500) return { ok: false, why: `TikTok refused the pair: ${why}` };
      return { ok: "unknown", why: `Couldn't reach TikTok to check (${why}).` };
    }
    // Google hands out no app-level token, so a client id and secret can only
    // be proved by a real sign-in. Saying so is better than a check that
    // always passes.
    return { ok: "unknown", why: "Google only proves a client id and secret at the first sign-in, so this pair is saved unchecked." };
  } catch (err) {
    return { ok: "unknown", why: `Couldn't reach the platform to check (${(err as Error).message.slice(0, 120)}).` };
  }
}

/** Plain checks before saving, so a pasted label or a swapped field is caught here, not at login. */
export function checkKey(p: ConnectablePlatform, id: string, secret: string): string | null {
  if (!id || !secret) return "Paste both keys.";
  if (id === secret) return "The two keys are the same — the second box needs the secret, not the id again.";
  if (/\s/.test(id) || /\s/.test(secret)) return "Keys have no spaces in them — check nothing extra was copied.";
  if (id.length < 8 || id.length > 120 || secret.length < 16 || secret.length > 200) return "Those don't look like the right keys — copy them from the app's Basic settings page.";
  if ((p === "instagram" || p === "facebook") && !/^\d+$/.test(id)) return "A Meta app id is all numbers. Copy the App ID from App settings › Basic.";
  if (p === "youtube" && !id.endsWith(".apps.googleusercontent.com")) return "A Google client ID ends in .apps.googleusercontent.com — copy the Client ID from your OAuth client.";
  return null;
}

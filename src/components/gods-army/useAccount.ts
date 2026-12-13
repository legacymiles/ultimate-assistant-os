"use client";

// ---------------------------------------------------------------------------
// God's Army — the account, from the browser's side.
//
// Local-first, always. The record is read from this device first and written
// to it on every change, so the game never waits on the network and works with
// no keys at all. When a player is signed in, the record ALSO goes to their
// row in gods_army_players (debounced), and on load the account's copy wins —
// that is what makes Faith and unlocks follow them to another device.
//
// The first sign-in on a device moves that device's guest record into the
// account (if it has the most progress) and then clears the guest copy, so the
// next person to sign in on a shared computer does not inherit it.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useRef, useState } from "react";
import { currentUid } from "@/lib/sync/identity";
import { pickSeed, type Role } from "@/lib/gods-army/account";
import { PROFILE_KEY, type Profile } from "@/lib/gods-army/profile";
import type { PlanId } from "@/lib/gods-army/plan";

export type AccountMode = "loading" | "guest" | "synced" | "saving" | "offline" | "setup";

export interface Account {
  mode: AccountMode;
  /** Supabase is configured on this server (sign-in exists at all). */
  configured: boolean;
  signedIn: boolean;
  email: string | null;
  role: Role;
  plan: PlanId;
  /** A plain-English line for the Profile panel, when something needs saying. */
  message: string | null;
}

const GUEST: Account = {
  mode: "loading",
  configured: false,
  signedIn: false,
  email: null,
  role: "player",
  plan: "free",
  message: null,
};

export const SIGN_IN_HREF = "/login?next=/apps/gods-army";

/** The device's signed-out record. Under the bare key, whoever is signed in. */
function readGuest(): unknown {
  if (typeof window === "undefined" || !currentUid()) return null;
  try {
    const raw = window.localStorage.getItem(PROFILE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function clearGuest(): void {
  if (typeof window === "undefined" || !currentUid()) return;
  try {
    window.localStorage.removeItem(PROFILE_KEY);
  } catch {
    /* storage blocked — nothing to clear */
  }
}

async function put(profile: Profile): Promise<Response> {
  return fetch("/api/gods-army/me", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ profile }),
    keepalive: true,
  });
}

/**
 * `local` is the record already loaded from this device; `adopt` replaces the
 * game's record with the account's copy (without writing it back).
 */
export function useAccount(local: () => Profile, adopt: (p: Profile) => void) {
  const [account, setAccount] = useState<Account>(GUEST);
  const signedIn = useRef(false);
  const pending = useRef<Profile | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const localRef = useRef(local);
  const adoptRef = useRef(adopt);
  localRef.current = local;
  adoptRef.current = adopt;

  const patch = useCallback((p: Partial<Account>) => setAccount((a) => ({ ...a, ...p })), []);

  const flush = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const p = pending.current;
    if (!p || !signedIn.current) return;
    patch({ mode: "saving" });
    try {
      const res = await put(p);
      if (!res.ok) throw new Error(String(res.status));
      if (pending.current === p) pending.current = null;
      patch({ mode: "synced", message: null });
    } catch {
      // Kept in `pending`; the next change, or coming back online, retries it.
      patch({ mode: "offline", message: "Couldn't reach your account — saved on this device, and it will retry." });
    }
  }, [patch]);

  // Who is playing, and the account's copy of the record.
  useEffect(() => {
    let alive = true;
    (async () => {
      let body: Record<string, unknown> = {};
      let status = 0;
      try {
        const res = await fetch("/api/gods-army/me", { cache: "no-store" });
        status = res.status;
        body = await res.json();
      } catch {
        if (alive) patch({ mode: "guest", message: null });
        return;
      }
      if (!alive) return;
      const base = {
        configured: Boolean(body.configured),
        signedIn: Boolean(body.signedIn),
        email: (body.email as string) ?? null,
        role: (body.role as Role) ?? "player",
        plan: (body.plan as PlanId) ?? "free",
      };
      if (status === 503) {
        patch({ ...base, mode: "setup", message: String(body.setup ?? body.error ?? "Accounts are not set up yet.") });
        return;
      }
      if (!base.signedIn) {
        patch({ ...base, mode: "guest", message: null });
        return;
      }
      signedIn.current = true;
      if (body.exists && body.profile) {
        adoptRef.current(body.profile as Profile);
        patch({ ...base, mode: "synced", message: null });
        return;
      }
      // First sign-in: start the account from this device's best copy.
      patch({ ...base, mode: "saving" });
      try {
        const res = await put(pickSeed([localRef.current(), readGuest()]));
        const out = await res.json();
        if (!res.ok) throw new Error(out.error ?? String(res.status));
        adoptRef.current(out.profile as Profile);
        clearGuest();
        patch({
          mode: "synced",
          message: out.welcomed ? `Welcome mail sent to ${base.email}.` : "Your record is now on your account.",
        });
      } catch (e) {
        patch({ mode: "offline", message: `Couldn't create your account record (${e instanceof Error ? e.message : "error"}). Playing on this device.` });
      }
    })();
    return () => {
      alive = false;
    };
  }, [patch]);

  // Retry when the connection comes back, and push the last change on leave.
  useEffect(() => {
    const online = () => void flush();
    const leave = () => {
      if (pending.current && signedIn.current) void put(pending.current).catch(() => undefined);
    };
    window.addEventListener("online", online);
    window.addEventListener("pagehide", leave);
    return () => {
      window.removeEventListener("online", online);
      window.removeEventListener("pagehide", leave);
    };
  }, [flush]);

  /** Queue the record for the account. A no-op for guests. */
  const save = useCallback(
    (p: Profile) => {
      if (!signedIn.current) return;
      pending.current = p;
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), 700);
    },
    [flush],
  );

  /** Note a room or a match for the owner's totals. Silent, and only when signed in. */
  const logEvent = useCallback((kind: "match" | "room_opened", data: { mode?: string; map?: string } = {}) => {
    if (!signedIn.current) return;
    void fetch("/api/gods-army/events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind, ...data }),
    }).catch(() => undefined);
  }, []);

  /** Email a friend an invite (and the room code, when a room is open). */
  const invite = useCallback(async (email: string, room: string | null): Promise<{ ok: boolean; message: string }> => {
    try {
      const res = await fetch("/api/gods-army/invite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, room }),
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) return { ok: false, message: out.error ?? "That didn't send." };
      return { ok: Boolean(out.sent), message: out.message ?? "" };
    } catch {
      return { ok: false, message: "No connection. Try again when you're back online." };
    }
  }, []);

  return { account, save, logEvent, invite };
}

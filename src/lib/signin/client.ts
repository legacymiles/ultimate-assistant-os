// ---------------------------------------------------------------------------
// Talking to the two borrowed sign-ins from the browser.
//
// Both live on this PC and both are reached straight from the owner's own tab,
// because bighomieai.com is a Cloudflare Worker and a Worker cannot see
// 127.0.0.1 — the browser can. gflow answers on its own loopback port; Claude
// goes through the paired helper, which already has the token and the guard.
//
// Every function here is "ask, then say what happened". None of them throws at
// the popup: a failure is a state with a sentence, because the whole point is
// that the owner is never left holding an error.
//
// The words and the rules are in ./connections.ts, which is pure and tested.
// ---------------------------------------------------------------------------

import { call as bridgeCall } from "@/lib/new-jarvis/bridge";
import { reportCaught } from "@/lib/site-errors/client";
import {
  GFLOW_URL as GFLOW,
  type ConnectionId,
  type SignInState,
  readClaudeHealth,
  readGflowHealth,
} from "./connections";

const PROBE_MS = 3500;

export interface Probe {
  state: SignInState;
  why: string;
  /** Claude only: a long-lived token is held, so it does not lapse with the app. */
  hasToken?: boolean;
}

/** Where each connection stands, right now. Never throws. */
export async function probeConnection(id: ConnectionId, signal?: AbortSignal): Promise<Probe> {
  if (typeof window === "undefined") return { state: "unknown", why: "" };
  if (id === "gflow") {
    try {
      const res = await fetch(`${GFLOW}/health`, {
        signal: signal ?? AbortSignal.timeout(PROBE_MS),
        cache: "no-store",
      });
      return readGflowHealth(await res.json());
    } catch {
      return { state: "offline", why: "" };
    }
  }
  try {
    const body = await bridgeCall<{ claude?: unknown }>("auth/claude", {}, { signal });
    return readClaudeHealth(body);
  } catch {
    return { state: "offline", why: "" };
  }
}

export async function probeAll(signal?: AbortSignal): Promise<Record<ConnectionId, Probe>> {
  const [claude, gflow] = await Promise.all([probeConnection("claude", signal), probeConnection("gflow", signal)]);
  return { claude, gflow };
}

// ---------------------------------------------------------------------------
// Opening the real login screen
// ---------------------------------------------------------------------------

export interface Opened {
  ok: boolean;
  /** What to tell the owner — always something, success or not. */
  said: string;
}

/**
 * Put the actual login screen in front of the owner.
 *
 * gflow opens Google's own page in the Flow profile's Chrome, on screen and in
 * front. Claude runs `claude setup-token`, which opens claude.ai's own approval
 * page in a real browser window. Neither imitates a login page and neither ever
 * sees a password — that is the owner's, by hand, in a window they can see.
 */
export async function startSignIn(id: ConnectionId): Promise<Opened> {
  if (id === "gflow") {
    try {
      const res = await fetch(`${GFLOW}/signin`, { method: "POST", signal: AbortSignal.timeout(30_000) });
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; said?: string; error?: string };
      if (!res.ok || !body.ok) {
        return { ok: false, said: body.error || "The picture drawer would not open the sign-in window." };
      }
      return { ok: true, said: body.said || "Google's sign-in window is open on your screen." };
    } catch (e) {
      reportCaught(e, "signin/gflow-start");
      return {
        ok: false,
        said: "The picture drawer isn't running on this PC. Start it and press this again.",
      };
    }
  }
  try {
    await bridgeCall("auth/claude/signin", {});
    return {
      ok: true,
      said: "A window is opening with Claude's own approval page. Approve it there — Jarvis picks the rest up by itself.",
    };
  } catch (e) {
    reportCaught(e, "signin/claude-start");
    return { ok: false, said: e instanceof Error ? e.message : "The PC helper could not open the sign-in window." };
  }
}

export interface Waiting {
  state: SignInState;
  /** gflow: a live picture of the real window, so the popup can show it. */
  image?: string | null;
  at?: string | null;
  said?: string;
}

/** Polled while the owner signs in. Flips to `in` by itself the moment it works. */
export async function pollSignIn(id: ConnectionId): Promise<Waiting> {
  if (id === "gflow") {
    try {
      const res = await fetch(`${GFLOW}/signin/status`, { cache: "no-store", signal: AbortSignal.timeout(20_000) });
      const b = (await res.json().catch(() => ({}))) as {
        signedIn?: boolean;
        signingIn?: boolean;
        image?: string | null;
        at?: string | null;
      };
      return {
        state: b.signedIn ? "in" : b.signingIn ? "signing" : "out",
        image: b.image ?? null,
        at: b.at ?? null,
      };
    } catch {
      return { state: "signing", image: null, at: null };
    }
  }
  try {
    // The window's transcript is read, and a token found in it is saved — so a
    // normal sign-in needs no copying, no pasting and no file editing.
    const b = await bridgeCall<{ found?: boolean; saved?: boolean; claude?: unknown }>("auth/claude/collect", {});
    const now = readClaudeHealth(b);
    return {
      state: now.state === "in" ? "in" : "signing",
      said: b.saved ? "Token picked up — Claude is signed in on this PC." : "",
    };
  } catch {
    return { state: "signing" };
  }
}

/**
 * The hand path for Claude, for the run where the window's transcript catches
 * nothing. A sign-in must never end in "now go and find the token yourself" —
 * so the popup always offers this box as well as the automatic pickup.
 */
export async function pasteClaudeToken(token: string): Promise<{ ok: boolean; said: string }> {
  try {
    const b = await bridgeCall<{ saved?: boolean; why?: string }>("auth/claude/paste", { token: token.trim() });
    return {
      ok: b.saved === true,
      said: b.saved ? "Saved. Claude is signed in on this PC for about a year." : b.why || "That was not accepted.",
    };
  } catch (e) {
    reportCaught(e, "signin/claude-paste");
    return { ok: false, said: e instanceof Error ? e.message : "The PC helper did not answer." };
  }
}

/** Park the gflow window off-screen again once it is done with. */
export async function closeSignIn(id: ConnectionId): Promise<void> {
  if (id !== "gflow") return;
  await fetch(`${GFLOW}/signin/close`, { method: "POST" }).catch(() => {
    // Nothing is owed for this one. The sign-in popup has already closed and the
    // person is signed in either way; this call only parks gflow's own browser
    // window back off-screen. A failure changes nothing they can see and leaves
    // them nothing to retry, so it is not reported and not shown.
  });
}

// ---------------------------------------------------------------------------
// Raising the popup from anywhere
// ---------------------------------------------------------------------------
//
// It lives in ./raise.ts so the bridge and the drawer can raise it without
// importing this file, which calls them. Re-exported here because this is the
// door the UI already comes to.

export { SIGNIN_EVENT, askSignIn, parseSignInAsk, raiseIfSignIn, type SignInAsk } from "./raise";

// ---------------------------------------------------------------------------
// "Put the sign-in popup up" — the smallest possible module.
//
// It is separate from ./client.ts on purpose. The lowest-level code is where a
// lapsed session is actually DISCOVERED — the bridge call that just got a 401,
// the draw that just fell back — and that code must be able to raise the popup
// without pulling in a client that calls the bridge, which would be a cycle.
// So this imports nothing but the pure registry, and anything may import it.
// ---------------------------------------------------------------------------

import { type ConnectionId, signInProblem } from "./connections";

export const SIGNIN_EVENT = "jarvis:signin";

export interface SignInAsk {
  id: ConnectionId;
  /** What was being attempted, so the popup can say why it is asking. */
  why?: string;
}

/** Whatever was fired, as an ask the shell can trust — or null. PURE. */
export function parseSignInAsk(detail: unknown): SignInAsk | null {
  if (typeof detail === "string") {
    return detail === "claude" || detail === "gflow" ? { id: detail } : null;
  }
  if (!detail || typeof detail !== "object") return null;
  const d = detail as { id?: unknown; why?: unknown };
  if (d.id !== "claude" && d.id !== "gflow") return null;
  return { id: d.id, why: typeof d.why === "string" ? d.why.slice(0, 300) : "" };
}

/**
 * Ask Jarvis to put the sign-in popup up. Safe during SSR.
 *
 * Only ever ONE ask in flight for a connection: a chat turn can fail against
 * the same signed-out brain several times in a few seconds, and three identical
 * popups stacking up would be its own kind of dead end.
 */
const recent = new Map<ConnectionId, number>();
const QUIET_MS = 20_000;

export function askSignIn(id: ConnectionId, why = ""): void {
  if (typeof window === "undefined") return;
  const now = Date.now();
  const last = recent.get(id) ?? 0;
  if (now - last < QUIET_MS) return;
  recent.set(id, now);
  window.dispatchEvent(new CustomEvent(SIGNIN_EVENT, { detail: { id, why } satisfies SignInAsk }));
}

/**
 * Any failure, anywhere: if it is really a lapsed sign-in, turn it into the
 * popup and say so. Returns true when it was handled that way.
 *
 * This is C4 — *"we always need a solution for our problems"* — as one call the
 * low-level paths can make without knowing anything about popups.
 */
export function raiseIfSignIn(message: unknown): boolean {
  const id = signInProblem(message);
  if (!id) return false;
  askSignIn(id, String(message ?? ""));
  return true;
}

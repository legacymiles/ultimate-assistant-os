// Sending a crash report from the browser. Never throws, never blocks, and
// sends each distinct message at most once every 30 seconds per tab, so a
// render loop cannot flood the log or the network.

import type { ErrorKind } from "./log";

const ENDPOINT = "/api/site-errors/report";
const recent = new Map<string, number>();

export function reportError(err: unknown, kind: ErrorKind, extra?: { digest?: string; site?: string }): void {
  try {
    if (typeof window === "undefined") return;
    const e = err instanceof Error ? err : new Error(typeof err === "string" ? err : safeString(err));
    const message = (e.message || e.name || "Unknown error").slice(0, 500);
    const now = Date.now();
    if ((recent.get(message) ?? 0) > now - 30_000) return;
    recent.set(message, now);
    if (recent.size > 50) recent.clear();
    const body = JSON.stringify({
      site: extra?.site ?? "hub",
      kind,
      message,
      stack: (e.stack ?? "").slice(0, 4_000),
      url: window.location.pathname,
      digest: extra?.digest,
      // Which deploy this browser is running, so the log can mark a crash as
      // new since the last one (see `weigh` in log.ts).
      release: process.env.NEXT_PUBLIC_RELEASE,
    });
    // sendBeacon survives the page closing; fetch keepalive is the fallback.
    const sent = navigator.sendBeacon?.(ENDPOINT, new Blob([body], { type: "application/json" }));
    if (!sent) void fetch(ENDPOINT, { method: "POST", body, headers: { "Content-Type": "application/json" }, keepalive: true }).catch(() => {});
  } catch {
    // A reporter that crashes is worse than none.
  }
}

function safeString(v: unknown): string {
  try {
    return typeof v === "object" ? JSON.stringify(v).slice(0, 300) : String(v);
  } catch {
    return "Unknown error";
  }
}

/**
 * A failure the page caught and explained to the owner — a route that answered
 * 5xx or a crash page, a model that returned nothing usable, a render that
 * failed. Showing a message is not enough: it goes in the log too, so Claude
 * Code sees it without the owner having to say "it didn't work".
 * `where` names the feature ("video-director/watch"), and leads the message.
 */
export function reportCaught(err: unknown, where: string): void {
  const message = err instanceof Error ? err.message : typeof err === "string" ? err : safeString(err);
  const e = new Error(`[${where}] ${message}`.slice(0, 500));
  if (err instanceof Error && err.stack) e.stack = err.stack;
  reportError(e, "caught");
}

// Every request reports itself.
//
// 347 files in this repo call fetch(); 26 of them reported a failure. Rather
// than edit 347 files and trust the 348th to remember, window.fetch is wrapped
// once: a 4xx/5xx or a request that never answers goes to the error log, and
// the response or the rejection is handed back untouched, so no caller can
// tell the difference. Rules live in `watch.ts`; this file is only the wiring.

import { reportError } from "./client";
import { cleanUrl } from "./log";
import { fetchDeadMessage, fetchFailureMessage, shouldReportStatus } from "./watch";

type Fetch = typeof globalThis.fetch;
const MARK = "__siteErrorsWrapped";

let ticks = 0;

/** Bumped on every request started. The dead-click watcher reads it: a click
 *  that fired a request did something, even if nothing has drawn yet. */
export function requestTicks(): number {
  return ticks;
}

function partsOf(input: RequestInfo | URL, init?: RequestInit): { url: string; method: string } {
  try {
    if (typeof input === "string") return { url: input, method: init?.method ?? "GET" };
    if (input instanceof URL) return { url: input.href, method: init?.method ?? "GET" };
    const req = input as Request;
    return { url: req.url ?? String(input), method: init?.method ?? req.method ?? "GET" };
  } catch {
    return { url: "", method: init?.method ?? "GET" };
  }
}

export function installFetchReporter(): () => void {
  if (typeof window === "undefined") return () => {};
  const original = window.fetch as Fetch & { [MARK]?: boolean };
  if (!original || original[MARK]) return () => {};

  const wrapped = async function (this: unknown, input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    ticks++;
    const { url, method } = partsOf(input, init);
    try {
      const res = await original.call(this ?? window, input as RequestInfo, init);
      try {
        if (shouldReportStatus(url, res.status)) {
          reportError(new Error(fetchFailureMessage(method, cleanUrl(url) || url, res.status)), "http");
        }
      } catch {
        // Reporting must never change what the caller gets back.
      }
      return res;
    } catch (err) {
      try {
        const name = err instanceof Error ? err.name : "";
        const reason = err instanceof Error ? err.message || name : String(err);
        // An abort is the app's own choice (a cancelled search, a closed page).
        if (name !== "AbortError" && !/abort/i.test(reason)) {
          reportError(new Error(fetchDeadMessage(method, cleanUrl(url) || url, reason)), "http");
        }
      } catch {
        // Same: swallow anything the reporter does, rethrow the real failure.
      }
      throw err;
    }
  } as Fetch & { [MARK]?: boolean };

  wrapped[MARK] = true;
  window.fetch = wrapped;
  return () => {
    if (window.fetch === wrapped) window.fetch = original;
  };
}

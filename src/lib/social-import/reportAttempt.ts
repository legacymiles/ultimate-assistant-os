// ---------------------------------------------------------------------------
// "Write this attempt down" — the browser's half of the download log.
//
// Its own module because two screens ask the PC directly (usePcVideo, and
// Viral Studio's own older flow) and a log with two implementations is a log
// that disagrees with itself. The server's half is getVideo.ts.
//
// Fire-and-forget on purpose. A download the owner actually got must never
// fail because the thing watching it did: `void` plus a swallowed rejection is
// the whole contract.
// ---------------------------------------------------------------------------

import type { Platform } from "./platform";

export interface ReportedAttempt {
  url: string;
  platform: Platform;
  /** Which screen asked — "cook-connect", "dance-studio", "viral-studio". */
  app: string;
  ok: boolean;
  ms: number;
  bytes?: number;
  /** The sentence the person read. Only on a failure. */
  error?: string;
  needsLogin?: boolean;
}

export function reportAttempt(attempt: ReportedAttempt): void {
  try {
    void fetch("/api/social-import/attempts", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(attempt),
      // So it still goes out if the page navigates right after a download.
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Nothing. See the header.
  }
}

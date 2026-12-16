import "server-only";

// ---------------------------------------------------------------------------
// THE one server-side door for "this link, as a video file".
//
// Every app that takes a social link goes through this function. Not because
// one more layer is nice, but because four apps each had their own copy of
// the same three decisions — what counts as a failure, what sentence the
// person reads, and what gets written down — and they disagreed on all three:
//
//   cook-connect   caught VideoUnavailableError, showed its message, kept nothing
//   dance-studio   rewrapped it as ImportError with a different sentence
//   queue-247      logged a line to the task and kept nothing
//   viral-studio   wrote its own "Couldn't download that video."
//
// So a failure looked different in each app, and NONE of them wrote the
// attempt down anywhere. That is why the owner had to keep pasting links into
// a chat to report a bug that had already happened dozens of times.
//
// One door fixes all of it at once: one uniform answer, one sentence, and one
// log (attempts.ts) that the owner, the apps and Claude Code all read.
//
// It deliberately does NOT throw on a download failure. A link that cannot be
// downloaded is an ordinary outcome of asking — not an exception — and making
// every caller write a try/catch was how they drifted apart in the first place.
// Real programming errors still throw.
//
// The browser half of the same door is usePcVideo.ts: on Facebook and
// Instagram the page asks the PC FIRST, because this server cannot run yt-dlp.
// See pcVideo.ts for why, with the measurements.
// ---------------------------------------------------------------------------

import { browserUid } from "@/lib/new-jarvis/server/requestsAuth";

import type { DownloadAttempt } from "./attempts";
import type { Platform } from "./platform";
import { record } from "./server/attemptStore";
import { VideoUnavailableError, downloadVideo, type DownloadedVideo } from "./videoDownload";

export interface GetVideoOptions {
  maxBytes: number;
  /** Which screen is asking — "cook-connect", "dance-studio", "queue-247", "viral-studio". */
  app: string;
  /**
   * The account to log against. Left out, it is resolved from the browser
   * session; pass it where there is no session (the 24/7 queue worker).
   */
  uid?: string | null;
  /** Set false for a caller that must not touch the log at all. */
  log?: boolean;
}

export type GotVideo =
  | { ok: true; video: DownloadedVideo; attempt: DownloadAttempt }
  | { ok: false; problem: string; needsLogin: boolean; trail: string[]; attempt: DownloadAttempt };

let seq = 0;
const attemptId = () => `d${Date.now().toString(36)}${(seq = (seq + 1) % 1296).toString(36).padStart(2, "0")}`;

/**
 * The video behind a link, or an honest sentence saying why not — and either
 * way, a line in the log.
 */
export async function getVideo(url: URL, platform: Platform, opts: GetVideoOptions): Promise<GotVideo> {
  const started = Date.now();
  const base = { id: attemptId(), at: new Date().toISOString(), url: url.href, platform, app: opts.app, where: "server" as const };

  let got: GotVideo;
  try {
    const video = await downloadVideo(url, platform, { maxBytes: opts.maxBytes });
    got = {
      ok: true,
      video,
      attempt: { ...base, ok: true, ms: Date.now() - started, via: video.via, bytes: video.bytes.length, trail: video.trail },
    };
  } catch (err) {
    const unavailable = err instanceof VideoUnavailableError;
    const problem = unavailable ? err.message : err instanceof Error ? err.message : String(err);
    const trail = unavailable ? err.trail : [];
    got = {
      ok: false,
      problem,
      needsLogin: unavailable ? err.needsLogin : false,
      trail,
      attempt: {
        ...base,
        ok: false,
        ms: Date.now() - started,
        error: problem,
        needsLogin: unavailable ? err.needsLogin : false,
        trail,
      },
    };
  }

  if (opts.log !== false) await logAttempt(got.attempt, opts.uid);
  return got;
}

/**
 * One attempt written against the right account, best effort.
 *
 * `browserUid()` needs a request context, which the 24/7 worker does not have,
 * so being unable to work out who to log against is a normal outcome and not
 * worth an error — the download already happened either way.
 */
export async function logAttempt(attempt: DownloadAttempt, uid?: string | null): Promise<boolean> {
  try {
    const who = uid ?? (await browserUid());
    if (!who) return false;
    return await record(who, attempt);
  } catch {
    return false;
  }
}

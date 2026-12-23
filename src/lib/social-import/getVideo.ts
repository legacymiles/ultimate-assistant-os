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
import { statusLine, worthParking, type QueuedDownload } from "./downloadQueue";
import type { Platform } from "./platform";
import { record } from "./server/attemptStore";
import { park } from "./server/downloadQueueStore";
import { VideoUnavailableError, downloadVideo, type DownloadedVideo } from "./videoDownload";

export interface GetVideoOptions {
  maxBytes: number;
  /** Which screen is asking — "cook-connect", "dance-studio", "queue-247", "viral-studio". */
  app: string;
  /**
   * What to call the parked job on screen, when the download fails and the PC
   * has to finish it later. The link itself, if nothing better is known.
   */
  title?: string;
  /**
   * Set false for a caller that must not park a failed download — the 24/7
   * worker, which has no owner watching a screen for the video to turn up.
   */
  park?: boolean;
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
  | {
      ok: false;
      problem: string;
      needsLogin: boolean;
      trail: string[];
      attempt: DownloadAttempt;
      /**
       * The job now waiting for the PC, when the link was worth parking. The
       * caller shows `problem` either way; this says the video is still coming.
       */
      queued?: QueuedDownload;
    };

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
  if (!got.ok && opts.park !== false) {
    const queued = await parkForPc(url, platform, opts, got.problem);
    // Every screen already shows `problem`, so the good news rides along with
    // it: no app has to be taught about the queue to stop telling the owner
    // their video is simply gone.
    if (queued) got = { ...got, queued, problem: `${got.problem} ${statusLine(queued, false)}`.trim() };
  }
  return got;
}

/**
 * A link the server could not get, handed to the PC to finish later.
 *
 * This is the whole point of the queue: before it, a failed download was shown
 * as one sentence and then thrown away, so the owner had to paste the same reel
 * again another day. Now the ask outlives the attempt.
 *
 * Best effort, and silent when it cannot: the caller is already telling the
 * person the download failed, and "it failed, and also the note about it
 * failed" helps nobody. The attempt log records what happened either way.
 */
async function parkForPc(
  url: URL,
  platform: Platform,
  opts: GetVideoOptions,
  problem: string,
): Promise<QueuedDownload | null> {
  if (!worthParking(platform)) return null;
  try {
    const who = opts.uid ?? (await browserUid());
    if (!who) return null;
    return await park(who, {
      url: url.href,
      platform,
      app: opts.app,
      title: opts.title,
      why: problem,
    });
  } catch {
    return null;
  }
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

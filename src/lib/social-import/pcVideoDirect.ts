"use client";

// ---------------------------------------------------------------------------
// "Ask my PC for that video" for callers that are NOT React components.
//
// usePcVideo is the hook, and it is the right door for a screen. But the
// Reverse Engineer tab reaches its downloader from a plain async function
// (`fetchLinkVideo` in src/lib/video-director/watch.ts), and a plain function
// cannot call a hook — which is exactly how that screen ended up with no PC
// path at all, on the two sites where the server has none either.
//
// So: the same decision, the same reporting, without React. It probes the
// bridge itself rather than reading health from context, which costs one extra
// request and is why the hook still exists for screens that already have it.
// ---------------------------------------------------------------------------

import { call, probe } from "@/lib/new-jarvis/bridge";

import { PC_VIDEO_MAX_BYTES, askPcFirst, fileFromPcVideo, pcVideoProblem, type PcVideo } from "./pcVideo";
import { parseLink, type Platform } from "./platform";
import { reportAttempt } from "./reportAttempt";

/** Whether this PC is worth asking FIRST for this site, right now. Never throws. */
export async function pcWorthAsking(platform: Platform): Promise<boolean> {
  try {
    return askPcFirst(platform, await probe());
  } catch {
    return false;
  }
}

/**
 * The video behind a link, from this PC, as a File — or null.
 *
 * Null rather than a thrown error on purpose: every caller's next move is the
 * server route, and a try/catch around "the optional faster path" is how the
 * four apps drifted apart in the first place.
 */
export async function grabVideoWithPc(
  url: string,
  app: string,
  maxBytes = PC_VIDEO_MAX_BYTES,
): Promise<{ file: File; answer: PcVideo } | null> {
  const platform = parseLink(url)?.platform ?? "web";
  const started = Date.now();
  try {
    const answer = (await call("video/grab", {
      url,
      maxBytes: Math.min(maxBytes, PC_VIDEO_MAX_BYTES),
    })) as unknown as PcVideo;
    const problem = pcVideoProblem(answer);
    if (problem) {
      reportAttempt({ url, platform, app, ok: false, ms: Date.now() - started, error: problem, needsLogin: answer?.signedIn === false });
      return null;
    }
    reportAttempt({ url, platform, app, ok: true, ms: Date.now() - started, bytes: answer.size });
    return { file: fileFromPcVideo(answer), answer };
  } catch (err) {
    reportAttempt({
      url,
      platform,
      app,
      ok: false,
      ms: Date.now() - started,
      error: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}

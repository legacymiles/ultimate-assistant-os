"use client";

// ---------------------------------------------------------------------------
// The "ask my PC for that video" hook, for any screen with a link box.
//
// Before this, exactly one screen out of four knew the PC could be asked —
// Viral Studio — so Cook Connect, Dance Studio and the queue all told the owner
// "get it with your PC" without anything on screen that would. The route that
// works was already built and almost nothing called it.
//
// Three lines to adopt it:
//
//   const pc = usePcVideo("cook-connect");
//   if (pc.first(platform)) { const got = await pc.grab(url); ... }   // before the server
//   if (serverFailed && pc.ready) { const got = await pc.grab(url); } // after it
//
// `grab` never throws: it answers with the video or with a sentence the owner
// can act on, because every caller was going to have to write that branch.
//
// Measurements and the per-site ordering live in pcVideo.ts.
//
// Every attempt it makes is REPORTED (attempts.ts), because a PC download never
// touches the server and would otherwise leave no trace at all — and those are
// exactly the attempts worth seeing. Reporting is fire-and-forget: a log that
// can fail a download the owner actually got is worse than no log.
// ---------------------------------------------------------------------------

import { useCallback } from "react";

import { useBridge } from "@/lib/new-jarvis/useBridge";

import {
  PC_VIDEO_MAX_BYTES,
  askPcFirst,
  fileFromPcVideo,
  dataUrlFromPcVideo,
  pcReady,
  pcVideoFailureNote,
  pcVideoProblem,
  pcWhy,
  type PcVideo,
} from "./pcVideo";
import { parseLink, type Platform } from "./platform";
import { reportAttempt } from "./reportAttempt";

/** What one attempt produced: the video, or why not. */
export type PcVideoResult =
  | { ok: true; answer: PcVideo; file: File; dataUrl: string }
  | { ok: false; problem: string };

export interface UsePcVideo {
  /** True once this PC is reachable and paired. */
  ready: boolean;
  /** Why it isn't, in the owner's language, or "" when it is. */
  why: string;
  /** Whether to ask the PC before the server for this site. */
  first: (platform: Platform) => boolean;
  /** Ask this PC for the video behind a link. Never throws. */
  grab: (url: string, opts?: { maxBytes?: number }) => Promise<PcVideoResult>;
}

/**
 * @param app which screen is asking — "cook-connect", "dance-studio". It is
 *   what turns the log from "a download failed" into "this screen's link box
 *   failed", which is the half that says where to look.
 */
export function usePcVideo(app = "unknown"): UsePcVideo {
  const bridge = useBridge();
  const health = bridge.health;

  const grab = useCallback(
    async (url: string, opts?: { maxBytes?: number }): Promise<PcVideoResult> => {
      if (!pcReady(health)) return { ok: false, problem: pcWhy(health) };
      const platform = parseLink(url)?.platform ?? "web";
      const started = Date.now();
      let answer: PcVideo;
      try {
        answer = (await bridge.run("video/grab", {
          url,
          maxBytes: Math.min(opts?.maxBytes ?? PC_VIDEO_MAX_BYTES, PC_VIDEO_MAX_BYTES),
        })) as unknown as PcVideo;
      } catch (err) {
        const problem = pcVideoFailureNote(err, null);
        reportAttempt({ url, platform, app, ok: false, ms: Date.now() - started, error: problem });
        return { ok: false, problem };
      }
      const problem = pcVideoProblem(answer);
      if (problem) {
        reportAttempt({ url, platform, app, ok: false, ms: Date.now() - started, error: problem, needsLogin: answer?.signedIn === false });
        return { ok: false, problem };
      }
      reportAttempt({ url, platform, app, ok: true, ms: Date.now() - started, bytes: answer.size });
      return { ok: true, answer, file: fileFromPcVideo(answer), dataUrl: dataUrlFromPcVideo(answer) };
    },
    [app, bridge, health],
  );

  return {
    ready: pcReady(health),
    why: pcWhy(health),
    first: useCallback((platform: Platform) => askPcFirst(platform, health), [health]),
    grab,
  };
}

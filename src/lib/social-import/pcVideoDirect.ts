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
//
// That probe is remembered for a few seconds, and given a deadline, because a
// helper that is OFF must not be paid for twice. `probe()` retries once after
// 250 ms, asks the browser about local-network permission, and — if a relay
// window is open but not answering — spends up to 8 SECONDS in `relayCall`
// before admitting it. Per link. Paste five links with the PC off and that is
// most of a minute spent proving the same thing five times, which is exactly
// the "waiting on a dead helper" this is meant to avoid.
// ---------------------------------------------------------------------------

import { call, probe, readToken } from "@/lib/new-jarvis/bridge";

import { PC_FIRST_PLATFORMS, PC_VIDEO_MAX_BYTES, askPcFirst, fileFromPcVideo, pcVideoProblem, type PcVideo } from "./pcVideo";
import { parseLink, type Platform } from "./platform";
import { reportAttempt } from "./reportAttempt";

/** How long a probe's answer is trusted, by what it said. */
export const PROBE_TTL_DOWN_MS = 30_000;
export const PROBE_TTL_UP_MS = 5_000;
/** A probe that has not answered by now is treated as "off" and left behind. */
export const PROBE_DEADLINE_MS = 2_500;

export interface ProbeMemo {
  at: number;
  ready: boolean;
  /**
   * Whether this PC was paired when the probe ran. Pressing "Connect to my PC"
   * saves a token, so remembering this is what makes a stale "it's off" correct
   * itself the moment the owner acts — without every screen with a Connect
   * button having to know this cache exists.
   */
  paired: boolean;
}

/**
 * Whether a remembered probe still answers for right now.
 *
 * Asymmetric on purpose, and the asymmetry is the point: being wrong about a
 * PC that is OFF costs one pointless round of waiting, while being wrong about
 * one that is ON costs a single failed grab and then the server route, which
 * was going to run anyway. So "off" is remembered six times longer than "on".
 */
export function probeIsFresh(memo: ProbeMemo | null, now: number, paired = memo?.paired ?? false): boolean {
  if (!memo) return false;
  // Pairing changed since the probe, so what it said no longer describes this PC.
  if (memo.paired !== paired) return false;
  const age = now - memo.at;
  if (age < 0) return false;
  return age < (memo.ready ? PROBE_TTL_UP_MS : PROBE_TTL_DOWN_MS);
}

let memo: ProbeMemo | null = null;

/** Forget what the last probe said — for tests, and after a Connect press. */
export function forgetPcProbe(): void {
  memo = null;
}

/** Whether this PC is worth asking FIRST for this site, right now. Never throws. */
export async function pcWorthAsking(platform: Platform): Promise<boolean> {
  // The site decides before the PC does: on a site the server can serve, the
  // answer is no whatever the helper is doing, so there is nothing to probe.
  if (!PC_FIRST_PLATFORMS.includes(platform)) return false;
  const paired = Boolean(readToken());
  if (probeIsFresh(memo, Date.now(), paired)) return memo!.ready;
  try {
    // RACED, not just aborted. An AbortSignal only reaches the fetches that are
    // handed it, and probe()'s relay fallback runs its own 8-second timeout
    // that ignores any signal — so a signal alone would let the deadline be
    // quietly overrun by three times. Racing bounds the wait whatever it does
    // inside; the abort is still passed so the losing fetch stops promptly.
    const give = AbortSignal.timeout(PROBE_DEADLINE_MS);
    const health = await Promise.race([
      probe(give),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), PROBE_DEADLINE_MS)),
    ]);
    const ready = health ? askPcFirst(platform, health) : false;
    memo = { at: Date.now(), ready, paired };
    return ready;
  } catch {
    // A thrown probe is a probe that timed out or was refused: same answer,
    // and worth remembering so the next link does not wait for it again.
    memo = { at: Date.now(), ready: false, paired };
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

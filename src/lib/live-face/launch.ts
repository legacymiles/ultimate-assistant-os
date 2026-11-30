// Getting the live face running, from the page.
//
// Alex's live face is LiveTalking on the owner's PC. Nothing used to start it,
// so after any restart the Chat agent, the Realtime Agent and the TikTok Live
// agent all said "LiveTalking isn't running on this PC" until somebody typed a
// command. Now a page that wants the face asks Jarvis's PC helper, which
// starts with Windows, to start it (tools/jarvis-bridge/face.mjs).
//
// One launch per page, however many faces ask. Browser-only.

import { LIVETALKING_URL, LiveTalking } from "@/lib/ai-live-studio/livetalking";
import { BridgeError, call, probe } from "@/lib/new-jarvis/bridge";

export type LaunchFix =
  /** Trying again may be enough. */
  | "retry"
  /** Jarvis's PC helper isn't running, or this browser hasn't connected to it. */
  | "connect";

export type LaunchResult = { ok: true } | { ok: false; problem: string; fix: LaunchFix };

/** Longest a start may take: a cold disk right after Windows starts is slow. */
export const LAUNCH_LIMIT_MS = 180_000;
const POLL_MS = 1_500;

interface FaceStatus {
  installed?: boolean;
  running?: boolean;
  starting?: boolean;
  problem?: string;
  seconds?: number;
}

const lt = new LiveTalking();
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** What to say while it loads. Pure, so the wording is tested. */
export function wakingLine(seconds: number): string {
  if (seconds < 45) return "Waking Alex up on this PC — about half a minute…";
  if (seconds < 90) return "Still waking Alex up — the first start after a restart is the slow one…";
  return "Nearly there — still loading Alex…";
}

/** A failed call to the helper, as something the owner can act on. */
export function launchProblem(status: number, message: string): { problem: string; fix: LaunchFix } {
  if (status === 404) {
    return { problem: "Jarvis's PC helper is an older version. Restart this PC once and it updates itself.", fix: "retry" };
  }
  if (status === 0 || status === 401) {
    return { problem: "Jarvis's PC helper isn't connected, so it can't wake Alex up.", fix: "connect" };
  }
  return { problem: message || "Alex couldn't be started on this PC.", fix: "retry" };
}

/**
 * Chrome asks once before a public site may reach this PC. A quick timeout
 * would cancel that question before it could be answered, and then report the
 * face as off — so when the question is still open, wait for the answer.
 */
async function patience(): Promise<number> {
  for (const name of ["loopback-network", "local-network-access"]) {
    try {
      const { state } = await navigator.permissions.query({ name: name as PermissionName });
      return state === "prompt" ? 20_000 : 2_500;
    } catch {
      /* this browser has no such permission: try the other name */
    }
  }
  return 2_500;
}

let inFlight: Promise<LaunchResult> | null = null;
const watchers = new Set<(line: string) => void>();

/**
 * Make sure the face is answering. With `start`, wake it up when it isn't;
 * without, only look. `onWaking` is told what to show while it loads.
 */
export async function ensureFace(opts: { start: boolean; onWaking?: (line: string) => void }): Promise<LaunchResult> {
  if (await lt.reachable(await patience())) return { ok: true };
  if (!opts.start) return { ok: false, problem: "Alex is asleep on this PC.", fix: "retry" };
  if (opts.onWaking) watchers.add(opts.onWaking);
  try {
    inFlight ??= wake().finally(() => {
      inFlight = null;
    });
    return await inFlight;
  } finally {
    if (opts.onWaking) watchers.delete(opts.onWaking);
  }
}

async function wake(): Promise<LaunchResult> {
  const tell = (line: string) => watchers.forEach((w) => w(line));
  const startedAt = Date.now();
  const seconds = () => Math.round((Date.now() - startedAt) / 1000);
  tell(wakingLine(0));

  const health = await probe();
  if (!health.up) {
    return { ok: false, problem: health.problem ?? "Jarvis's PC helper isn't running on this computer.", fix: "connect" };
  }
  try {
    const first = await call<FaceStatus>("face/start");
    if (first.problem) return { ok: false, problem: first.problem, fix: "retry" };
  } catch (e) {
    const err = e as BridgeError;
    return { ok: false, ...launchProblem(err.status ?? 0, err.message) };
  }

  for (let n = 1; Date.now() - startedAt < LAUNCH_LIMIT_MS; n += 1) {
    await sleep(POLL_MS);
    tell(wakingLine(seconds()));
    if (await lt.reachable(1_500)) return { ok: true };
    // It may have died while loading; say why instead of waiting it out.
    if (n % 3 === 0) {
      const st = await call<FaceStatus>("face/status").catch(() => null);
      if (st?.problem) return { ok: false, problem: st.problem, fix: "retry" };
      if (st && !st.running && !st.starting) return { ok: false, problem: "Alex stopped while starting. Try again.", fix: "retry" };
    }
  }
  return { ok: false, problem: "Alex is taking too long to start on this PC. Try again.", fix: "retry" };
}

/** The local face, as opposed to a rented one: only this one can be started from here. */
export function isLocalFace(base: string | null): boolean {
  return base === LIVETALKING_URL;
}

// ---------------------------------------------------------------------------
// A link the server cannot download, kept until the PC can.
//
// Why this exists, in the owner's words (2026-12-23): "i noticed it doesnt work
// still because my laptop needs to be open ... can we do it so it auto saves the
// video and does the video download automatically when the computer opens?"
//
// The honest diagnosis was worse than a closed laptop. The PC route is a fetch
// to http://127.0.0.1:42020 made BY THE BROWSER (new-jarvis/bridge.ts), and on a
// phone 127.0.0.1 is the phone. So the phone could never reach the laptop, open
// or shut — and when the keyless routes failed, the request was not written down
// anywhere. It was simply dropped, which is why the same reel had to be pasted
// again later.
//
// So the request becomes a job instead of an error. The PC drains it whenever it
// is next awake, because the bridge starts itself at sign-in; the finished file
// goes to Storage and the app picks it up. Nobody has to be at the keyboard, and
// nobody has to paste the link twice.
//
// The shape is deliberately the hub's existing runner pattern — mp3-download,
// Game Creator, 3D Studio and Video Studio Arena all work this way — so there is
// one idea to learn rather than five. What is new here is the resume rule: a job
// the PC took and never finished goes back in the queue (see STALE_RUNNING_MS),
// because the normal way this work is interrupted is the lid closing mid-download.
//
// Pure, so the rules are tested rather than eyeballed. The store is
// server/downloadQueueStore.ts; the one door that parks a job is getVideo.ts.
// ---------------------------------------------------------------------------

import type { Platform } from "./platform";

/** How long a parked job is worth keeping. The PC may be shut for a week. */
export const KEEP_DAYS = 7;

/** The most jobs one account keeps, newest-first when it has to choose. */
export const MAX_JOBS = 60;

/**
 * How long a "running" job may stay running before it is considered abandoned.
 *
 * This is the resume rule, and the reason it exists is the ordinary case: the
 * owner closes the lid while a download is in flight. The PC goes to sleep
 * mid-job, nothing reports a failure, and without this the job would sit in
 * "running" for ever and never be retried. Fifteen minutes is comfortably
 * longer than a real download of a long video and far shorter than a nap.
 */
export const STALE_RUNNING_MS = 15 * 60_000;

/** How many times the PC may try one link before it is called failed. */
export const MAX_TRIES = 3;

export type DownloadState = "queued" | "running" | "done" | "failed";

/** One parked download, as it stands. */
export interface QueuedDownload {
  id: string;
  url: string;
  platform: Platform;
  /** Which screen asked — "cook-connect", "viral-studio", "dance-studio"… */
  app: string;
  /** What to call it on screen before anything is known about it. */
  title: string;
  state: DownloadState;
  createdAt: string;
  startedAt?: string;
  finishedAt?: string;
  /** Storage key of the finished file, once there is one. */
  key?: string;
  bytes?: number;
  /** What the server said when it gave up, so the owner sees why it waited. */
  why: string;
  /** What the PC said the last time it failed. */
  error?: string;
  tries: number;
}

export interface QueueInput {
  url: string;
  platform: Platform;
  app: string;
  title?: string;
  why: string;
}

const nowIso = (ms: number) => new Date(ms).toISOString();

/** A job still waiting on the PC, as opposed to settled one way or the other. */
export function isPending(job: QueuedDownload): boolean {
  return job.state === "queued" || job.state === "running";
}

/**
 * Whether parking this link could ever help.
 *
 * The PC is better than the server at every site — it runs yt-dlp with a real
 * browser's cookies — so the answer is almost always yes. The exception is a
 * bare web page that simply has no video in it: the PC would read the same page
 * and find the same nothing, so parking it would promise something that is never
 * going to arrive.
 */
export function worthParking(platform: Platform): boolean {
  return platform !== "web";
}

/** Drop what is too old, and keep the list bounded. */
export function sweep(jobs: QueuedDownload[], nowMs: number): QueuedDownload[] {
  const cutoff = nowMs - KEEP_DAYS * 86_400_000;
  return jobs.filter((j) => Date.parse(j.createdAt) > cutoff).slice(-MAX_JOBS);
}

/**
 * Park a link, or hand back the job that is already waiting for it.
 *
 * The same reel gets pasted more than once — that is exactly what someone does
 * when nothing appears to happen — and a queue that took each paste as new work
 * would download it five times.
 */
export function addJob(
  jobs: QueuedDownload[],
  input: QueueInput,
  nowMs: number,
  id: string,
): { jobs: QueuedDownload[]; job: QueuedDownload; added: boolean } {
  const kept = sweep(jobs, nowMs);
  const existing = kept.find((j) => j.url === input.url && isPending(j));
  if (existing) return { jobs: kept, job: existing, added: false };

  const job: QueuedDownload = {
    id,
    url: input.url,
    platform: input.platform,
    app: input.app,
    title: input.title?.trim() || input.url,
    state: "queued",
    createdAt: nowIso(nowMs),
    why: input.why,
    tries: 0,
  };
  // Trimmed AFTER the new job is on the end, or the cap is one out: sweep()
  // alone leaves room for exactly MAX_JOBS and then this adds one more.
  return { jobs: [...kept, job].slice(-MAX_JOBS), job, added: true };
}

/**
 * The next job for the PC, oldest first — and any job it abandoned goes back in
 * the queue before that choice is made.
 */
export function claimNext(
  jobs: QueuedDownload[],
  nowMs: number,
): { jobs: QueuedDownload[]; job: QueuedDownload | null } {
  const revived = sweep(jobs, nowMs).map((j) => {
    if (j.state !== "running") return j;
    const since = Date.parse(j.startedAt ?? j.createdAt);
    if (nowMs - since < STALE_RUNNING_MS) return j;
    // Abandoned: the PC slept or died holding it. Back in line, and the attempt
    // counts, so a link that kills the helper every time cannot loop for ever.
    return { ...j, state: "queued" as const, startedAt: undefined, tries: j.tries + 1 };
  });

  const next = revived.find((j) => j.state === "queued" && j.tries < MAX_TRIES);
  if (!next) return { jobs: revived, job: null };

  const claimed: QueuedDownload = { ...next, state: "running", startedAt: nowIso(nowMs) };
  return { jobs: revived.map((j) => (j.id === claimed.id ? claimed : j)), job: claimed };
}

/** Record a finished file. */
export function finishJob(
  jobs: QueuedDownload[],
  id: string,
  key: string,
  bytes: number,
  nowMs: number,
): QueuedDownload[] {
  return jobs.map((j) =>
    j.id === id ? { ...j, state: "done" as const, finishedAt: nowIso(nowMs), key, bytes, error: undefined } : j,
  );
}

/**
 * Record a go that did not work.
 *
 * Under the retry limit it goes back in the queue rather than failing outright,
 * because the commonest reasons the PC fails are temporary — the site was rate
 * limiting, the network dropped, the helper was mid-update.
 */
export function failJob(jobs: QueuedDownload[], id: string, error: string, nowMs: number): QueuedDownload[] {
  return jobs.map((j) => {
    if (j.id !== id) return j;
    const tries = j.tries + 1;
    const done = tries >= MAX_TRIES;
    return {
      ...j,
      tries,
      state: done ? ("failed" as const) : ("queued" as const),
      startedAt: undefined,
      finishedAt: done ? nowIso(nowMs) : undefined,
      error: error.slice(0, 400),
    };
  });
}

/** Put a failed job back by hand, from a button. */
export function retryJob(jobs: QueuedDownload[], id: string): QueuedDownload[] {
  return jobs.map((j) =>
    j.id === id ? { ...j, state: "queued" as const, tries: 0, startedAt: undefined, finishedAt: undefined } : j,
  );
}

export function forgetJob(jobs: QueuedDownload[], id: string): QueuedDownload[] {
  return jobs.filter((j) => j.id !== id);
}

export function pendingCount(jobs: QueuedDownload[]): number {
  return jobs.filter(isPending).length;
}

/**
 * What the owner reads, in plain words — on a phone, where "the PC bridge is
 * unreachable" means nothing to anybody.
 */
export function statusLine(job: QueuedDownload, pcOnline: boolean): string {
  if (job.state === "done") return "Saved — ready to use.";
  if (job.state === "failed") return `Couldn't download it, even on your PC. ${job.error ?? ""}`.trim();
  if (job.state === "running") return "Downloading on your PC now.";
  return pcOnline
    ? "Waiting its turn on your PC — this page can be closed."
    : "Saved. It downloads by itself the next time your PC is on — this page can be closed.";
}

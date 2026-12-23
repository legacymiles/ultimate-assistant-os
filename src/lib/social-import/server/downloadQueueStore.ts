import "server-only";

// ---------------------------------------------------------------------------
// Where parked downloads live: one server document per account in
// public.server_docs (service role only, no migration — the table already
// exists), or a file under the data directory locally. Same shape and same
// per-account rule as the attempt log next door, for the same reason: both
// readers resolve to the same account id, the browser through its Supabase
// session and the PC helper through the connector token, so the job the phone
// parked is the one the PC picks up.
//
// Writes are serialised through one chain. Two pollers asking for work at the
// same moment must not both be handed the same job, and read-modify-write
// cannot promise that on its own — the same guard mp3-download uses.
//
// Unlike the attempt log, a failed write here IS worth reporting: the whole
// promise of parking a link is that it comes back, so silently losing the job
// would be the original bug wearing a different hat.
// ---------------------------------------------------------------------------

import { randomUUID } from "node:crypto";

import { dataDir } from "@/lib/recall/dataDir";
import { ensureBucket, signedBlobUrl, signedUploadUrl } from "@/lib/server/blobStore";
import { readDoc, writeDoc } from "@/lib/server/docStore";

import {
  addJob,
  claimNext,
  failJob as failPure,
  finishJob,
  forgetJob,
  retryJob,
  sweep,
  type QueueInput,
  type QueuedDownload,
} from "../downloadQueue";

/** Finished videos go here, one folder per account. */
export const DOWNLOAD_BUCKET = "social-downloads";

interface QueueDoc {
  jobs: QueuedDownload[];
  /** When the PC helper last asked for work, so the UI can say if it is on. */
  lastSeen?: string;
}

function docName(uid: string): string {
  // The id goes into a key, so only the characters a Supabase uuid or "local" has.
  return `.social-download-queue.${uid.replace(/[^a-zA-Z0-9-]/g, "")}.json`;
}

async function load(uid: string): Promise<QueueDoc> {
  const doc = await readDoc<QueueDoc>(docName(uid), dataDir());
  return { jobs: Array.isArray(doc?.jobs) ? doc.jobs : [], lastSeen: doc?.lastSeen };
}

let chain: Promise<unknown> = Promise.resolve();

function mutate<T>(uid: string, fn: (doc: QueueDoc) => T): Promise<{ value: T; saved: boolean }> {
  const run = chain.then(async () => {
    const doc = await load(uid);
    const value = fn(doc);
    const saved = Boolean(await writeDoc(docName(uid), dataDir(), doc));
    return { value, saved };
  });
  chain = run.catch(() => undefined);
  return run;
}

/** Two minutes: the helper polls every few seconds, so a longer gap means off. */
const ONLINE_MS = 120_000;

export interface QueueView {
  jobs: QueuedDownload[];
  pcOnline: boolean;
  lastSeen: string | null;
}

export async function readQueue(uid: string): Promise<QueueView> {
  const doc = await load(uid);
  return {
    jobs: sweep(doc.jobs, Date.now()),
    pcOnline: Boolean(doc.lastSeen && Date.now() - Date.parse(doc.lastSeen) < ONLINE_MS),
    lastSeen: doc.lastSeen ?? null,
  };
}

/** Park a link. Returns the job — the existing one if it was already waiting. */
export async function park(uid: string, input: QueueInput): Promise<QueuedDownload | null> {
  const { value, saved } = await mutate(uid, (doc) => {
    const next = addJob(doc.jobs, input, Date.now(), randomUUID());
    doc.jobs = next.jobs;
    return next.job;
  });
  return saved ? value : null;
}

/**
 * Hand the helper its next job, and record that it is alive.
 *
 * The check-in happens even when there is nothing to do, because "the PC is on"
 * is a fact the phone needs on every poll, not only on a busy one.
 */
export async function claim(uid: string): Promise<QueuedDownload | null> {
  const { value } = await mutate(uid, (doc) => {
    doc.lastSeen = new Date().toISOString();
    const next = claimNext(doc.jobs, Date.now());
    doc.jobs = next.jobs;
    return next.job;
  });
  return value;
}

export async function getJob(uid: string, id: string): Promise<QueuedDownload | null> {
  return (await load(uid)).jobs.find((j) => j.id === id) ?? null;
}

export async function fail(uid: string, id: string, error: string): Promise<void> {
  await mutate(uid, (doc) => {
    doc.jobs = failPure(doc.jobs, id, error, Date.now());
  });
}

export async function retry(uid: string, id: string): Promise<void> {
  await mutate(uid, (doc) => {
    doc.jobs = retryJob(doc.jobs, id);
  });
}

export async function forget(uid: string, id: string): Promise<void> {
  await mutate(uid, (doc) => {
    doc.jobs = forgetJob(doc.jobs, id);
  });
}

// --- the finished file -------------------------------------------------------

/** Rebuilt, never trusted from the helper: a token must not aim at any key. */
export function blobKey(uid: string, id: string): string {
  return `${uid}/${id}.mp4`;
}

/**
 * A one-time link straight to Storage.
 *
 * A finished MP4 is tens of megabytes and a deployed function body caps at
 * 4.5 MB, so the helper must not send it through this site at all.
 */
export async function uploadTarget(uid: string, id: string): Promise<{ key: string; url: string } | null> {
  if (!(await getJob(uid, id))) return null;
  const key = blobKey(uid, id);
  await ensureBucket(DOWNLOAD_BUCKET);
  const url = await signedUploadUrl(DOWNLOAD_BUCKET, key);
  return url ? { key, url } : null;
}

/** Record a file the helper uploaded through that link. */
export async function complete(uid: string, id: string, bytes: number): Promise<boolean> {
  const { value } = await mutate(uid, (doc) => {
    if (!doc.jobs.some((j) => j.id === id)) return false;
    doc.jobs = finishJob(doc.jobs, id, blobKey(uid, id), bytes, Date.now());
    return true;
  });
  return value;
}

/**
 * Where the app collects a finished video from.
 *
 * Deployed: a signed Storage link, straight from Supabase to the browser.
 * Locally there is no Storage to sign, and returning null there meant the file
 * sat on disk and the owner could never reach it — the download had "worked"
 * and still produced nothing. The file route serves it in that case.
 */
export async function downloadUrl(uid: string, id: string): Promise<string | null> {
  const job = await getJob(uid, id);
  if (!job?.key || job.state !== "done") return null;
  const signed = await signedBlobUrl(DOWNLOAD_BUCKET, job.key, 3600);
  return signed ?? `/api/social-import/queue/file?job=${encodeURIComponent(id)}`;
}

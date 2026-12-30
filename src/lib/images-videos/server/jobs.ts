import "server-only";

// Work for the owner's PC (listen to videos, make playable copies). The PC asks;
// the site never pushes. A job is leased, so a PC that goes to sleep does not
// keep it, and three failures park it.

import type { FileRow, JobKind, JobRow, TranscriptRow } from "../types";
import { bad, Fail, isId, notFound } from "./http";
import { across, releaseDrive, repo, reserveDrive } from "./repo";
import { accessToken, currentLocation, disagreement, driveApi, DriveError, folderFor } from "./drive";
import { sign } from "./seal";

const LEASE_MS = 30 * 60_000;
const MAX_TRIES = 3;
const server = (userId: string) => repo(userId, { as: "server" });

export const pcReady = () => Boolean(process.env.IMAGES_VIDEOS_PC_TOKEN);

/** A safe copy of a video landed: ask the PC to listen, and to make a playable copy when needed. */
export async function enqueueVideoJobs(file: FileRow): Promise<void> {
  if (file.kind !== "video") return;
  const db = server(file.user_id);
  const have = await db.list("media_jobs", { media_id: file.id });
  const wanted: JobKind[] = ["transcribe"];
  if (!/^video\/(mp4|webm)$/.test(file.mime) || (file.width ?? 0) > 1920 || file.bytes > 500 * 1024 ** 2) wanted.push("review_copy");
  const add = wanted.filter((k) => !have.some((j) => j.kind === k));
  if (add.length) await db.insert("media_jobs", add.map((kind) => ({ media_id: file.id, kind, runner: "pc" as const })));
}

export interface ClaimedJob { id: string; kind: JobKind; mediaId: string; name: string; mime: string; bytes: number; sourceUrl: string }

export async function claimJob(): Promise<ClaimedJob | null> {
  const now = new Date().toISOString();
  const open = [
    ...(await across("media_jobs", { runner: "pc", state: "queued" }, 50)),
    ...(await across("media_jobs", { runner: "pc", state: "leased", lease_until: { lt: now } }, 50)),
  ].sort((a, b) => a.created_at.localeCompare(b.created_at));
  for (const job of open) {
    const db = server(job.user_id);
    const file = await db.get("media_files", { id: job.media_id });
    const loc = file && (await currentLocation(job.user_id, file.id));
    if (!file || file.trashed_at || !loc) continue;
    if (job.attempts >= MAX_TRIES) {
      await db.update("media_jobs", { id: job.id }, { state: "failed", last_error: job.last_error ?? "The PC stopped part way three times." });
      continue;
    }
    // Matching on the old attempt count means only one claimer wins.
    const won = await db.update("media_jobs", { id: job.id, state: job.state, attempts: job.attempts }, {
      state: "leased", attempts: job.attempts + 1, lease_until: new Date(Date.now() + LEASE_MS).toISOString(),
    });
    if (!won.length) continue;
    const ticket = sign("play-ticket", { f: file.id, j: job.id }, LEASE_MS / 1000);
    return { id: job.id, kind: job.kind, mediaId: file.id, name: file.name, mime: file.mime, bytes: file.bytes, sourceUrl: `/api/images-videos/stream/${ticket}` };
  }
  return null;
}

async function leased(jobId: unknown): Promise<{ job: JobRow; file: FileRow }> {
  if (!isId(jobId)) throw notFound("that job");
  const [job] = await across("media_jobs", { id: jobId }, 1);
  const file = job && (await server(job.user_id).get("media_files", { id: job.media_id }));
  if (!job || !file || job.state !== "leased") throw notFound("that job");
  return { job, file };
}

/** Where the PC should put a playable copy. Same Drive chain, same approval rule. */
export async function reviewUploadLink(jobId: unknown, bytes: unknown, origin: string): Promise<{ url: string }> {
  const { job, file } = await leased(jobId);
  if (job.kind !== "review_copy" || !Number.isSafeInteger(bytes) || (bytes as number) <= 0) throw bad("That isn't a copy job.");
  const driveId = await reserveDrive(job.user_id, file.id, bytes as number);
  if (!driveId) throw new Fail(409, "no_room", "No Drive has room for the playable copy.");
  const drive = (await server(job.user_id).get("media_drives", { id: driveId }))!;
  const folder = await folderFor(drive, file);
  const url = await driveApi().startUpload(await accessToken(driveId), {
    name: `${file.name.replace(/\.[^.]+$/, "")} (playable).mp4`, mime: "video/mp4", bytes: bytes as number,
    parent: folder.id, appProperties: { ivMedia: file.id, ivRole: "review" },
  }, origin);
  return { url };
}

export interface JobResult {
  jobId?: unknown; ok?: unknown; error?: unknown;
  segments?: unknown; lang?: unknown; engine?: unknown;
  driveFileId?: unknown; sha256?: unknown; bytes?: unknown;
}

export async function finishJob(r: JobResult): Promise<{ ok: true; state: JobRow["state"] }> {
  const { job, file } = await leased(r.jobId);
  const db = server(job.user_id);
  // A playable copy, sent or not, no longer needs its space held.
  if (job.kind === "review_copy") await releaseDrive(job.user_id, file.id);
  if (r.ok !== true) {
    const state = job.attempts >= MAX_TRIES ? "failed" : "queued";
    await db.update("media_jobs", { id: job.id }, { state, lease_until: null, last_error: String(r.error ?? "The PC could not do it.").slice(0, 300) });
    return { ok: true, state };
  }
  if (job.kind === "transcribe") await saveTranscript(job, r);
  if (job.kind === "review_copy") await saveReviewCopy(file, r);
  await db.update("media_jobs", { id: job.id }, { state: "done", lease_until: null, last_error: null });
  return { ok: true, state: "done" };
}

async function saveTranscript(job: JobRow, r: JobResult): Promise<void> {
  if (!Array.isArray(r.segments) || r.segments.length > 20_000) throw bad("Those lines didn't come through right.");
  const db = server(job.user_id);
  const rows: Partial<TranscriptRow>[] = [];
  for (const s of r.segments as { startMs?: unknown; endMs?: unknown; body?: unknown }[]) {
    const body = typeof s?.body === "string" ? s.body.trim().slice(0, 2000) : "";
    if (!body || !Number.isFinite(s.startMs) || !Number.isFinite(s.endMs)) continue;
    rows.push({ media_id: job.media_id, start_ms: Math.max(0, Math.round(s.startMs as number)), end_ms: Math.max(0, Math.round(s.endMs as number)), body, lang: typeof r.lang === "string" ? r.lang.slice(0, 12) : null, engine: typeof r.engine === "string" ? r.engine.slice(0, 60) : "whisper" });
  }
  // Lines the owner corrected stay as they are.
  await db.remove("media_transcripts", { media_id: job.media_id, edited_at: null });
  if (rows.length) await db.insert("media_transcripts", rows);
}

async function saveReviewCopy(file: FileRow, r: JobResult): Promise<void> {
  const db = server(file.user_id);
  if (typeof r.driveFileId !== "string" || typeof r.sha256 !== "string" || !Number.isSafeInteger(r.bytes)) throw bad("That copy didn't come through right.");
  // The Drive is found by asking: only the one that took the upload can see the file.
  for (const d of await db.list("media_drives", { state: { neq: "disconnected" } }, { order: "position" })) {
    let found;
    try {
      found = await driveApi().get(await accessToken(d.id), r.driveFileId);
    } catch (e) {
      if (e instanceof DriveError) continue;
      throw e;
    }
    if (!found) continue;
    const wrong = disagreement(found, { bytes: r.bytes as number, sha256: r.sha256, md5: null });
    if (wrong) throw new Fail(409, "mismatch", wrong);
    const folder = await folderFor(d, file);
    const now = new Date().toISOString();
    await db.update("media_locations", { media_id: file.id, role: "review", state: { neq: "superseded" } }, { state: "superseded" });
    await db.insert("media_locations", [{ media_id: file.id, drive_id: d.id, role: "review", drive_file_id: found.id, folder_id: folder.id, folder_path: folder.path, bytes: found.size, sha256: found.sha256, md5: found.md5, state: "verified", verified_at: now, last_checked_at: now }]);
    return;
  }
  throw notFound("that copy in Drive");
}

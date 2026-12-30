import "server-only";

// Watching and downloading. A ticket lasts five minutes, and access is checked
// again on every request, so a removed client stops at the next byte range.

import type { FileRow, LocationRow } from "../../types";
import type { Who } from "../access";
import { Fail, id as validId, notFound } from "../http";
import { pcReady } from "../jobs";
import { across, repo } from "../repo";
import { mayPlay } from "../rooms";
import { readSigned, sign } from "../seal";
import { accessToken, currentLocation, driveApi, DriveError, verifyLocation } from "./index";

const TICKET_SECONDS = 5 * 60;
const server = (userId: string) => repo(userId, { as: "server" });
const inlineOk = (mime: string) => /^(video|image)\/[\w.+-]+$/.test(mime) && !mime.includes("svg");
const noPlay = () => notFound("that one");

async function findFile(mediaId: string): Promise<FileRow> {
  const [file] = await across("media_files", { id: mediaId }, 1);
  if (!file || file.trashed_at) throw noPlay();
  return file;
}

/** rooms.ts settles membership, drafts and the room's download switch, fresh each time. */
async function check(who: Who, file: FileRow, download: boolean): Promise<void> {
  if (file.user_id === who.id && who.role === "holder") return;
  const allowed = await mayPlay(who, file.id);
  if (!allowed) throw noPlay();
  if (download && !allowed.download) throw new Fail(403, "no_download", "Downloading is switched off for this room.", { label: "Back", action: "back" });
}

/** The playable copy when there is one, else the original. Downloads are always the original. */
async function source(file: FileRow, download: boolean): Promise<LocationRow> {
  if (!download) {
    const review = await currentLocation(file.user_id, file.id, "review");
    if (review && review.state !== "missing" && review.state !== "mismatch") return review;
  }
  const loc = await currentLocation(file.user_id, file.id);
  if (!loc) throw new Fail(404, "not_in_drive", "This one isn't in Drive yet.", { label: "Back", action: "back" });
  if (loc.state === "missing") throw new Fail(404, "missing", "Drive doesn't have this any more.", { label: "Back", action: "back" });
  return loc;
}

export async function playTicket(who: Who, mediaId: string, download: boolean): Promise<{ url: string; mime: string; note?: string }> {
  const file = await findFile(validId(mediaId, "that file"));
  await check(who, file, download);
  if (!download && !inlineOk(file.mime)) throw new Fail(415, "no_preview", "This kind of file can't be shown here.", { label: "Back", action: "back" });
  const loc = await source(file, download);
  const url = `/api/images-videos/stream/${sign("play-ticket", { f: file.id, u: who.id, d: download ? 1 : 0 }, TICKET_SECONDS)}`;
  const mime = loc.role === "review" ? "video/mp4" : file.mime;
  if (download || loc.role === "review" || file.kind !== "video" || /^video\/(mp4|webm)$/.test(mime)) return { url, mime };
  return { url, mime, note: pcReady() ? "Making a playable copy. This one may not play in every browser until then." : "Waiting for the PC to make a playable copy. It may not play in this browser." };
}

/** RFC 6266: a plain ASCII name for old browsers, the real one encoded beside it. */
export function disposition(name: string): string {
  const clean = name.replace(/[\u0000-\u001f\u007f/\\]/g, "_").replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, "_") || "file";
  const plain = clean.replace(/[^\x20-\x7e]|["%;]/g, "_").slice(0, 150);
  const full = encodeURIComponent(clean).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `attachment; filename="${plain}"; filename*=UTF-8''${full}`;
}

async function pipe(file: FileRow, loc: LocationRow, range: string | null, headers: Record<string, string>): Promise<Response> {
  let res: Response;
  try {
    res = await driveApi().media(await accessToken(loc.drive_id), loc.drive_file_id, range && /^bytes=\d*-\d*$/.test(range) ? range : null);
  } catch (e) {
    if (!(e instanceof DriveError)) throw e;
    if (e.kind === "not_found") {
      await verifyLocation(loc.id);
      throw new Fail(404, "missing", "Drive doesn't have this any more.", { label: "Back", action: "back" });
    }
    throw new Fail(503, "drive", e.message, { label: "Try again", action: "retry" });
  }
  const out = new Headers({ ...headers, "x-content-type-options": "nosniff", "cache-control": "private, no-store", "accept-ranges": "bytes", "content-security-policy": "default-src 'none'" });
  for (const h of ["content-length", "content-range"]) {
    const v = res.headers.get(h);
    if (v) out.set(h, v);
  }
  return new Response(res.body, { status: res.status, headers: out });
}

/** `who` is the signed-in person; `pc` checks the helper's token. */
export async function stream(ticket: string, range: string | null, who: () => Promise<Who>, pc: () => void): Promise<Response> {
  const t = readSigned("play-ticket", ticket);
  if (!t || typeof t.f !== "string") throw new Fail(403, "ticket_over", "That link has run out. Press play again.", { label: "Try again", action: "retry" });
  if (typeof t.j === "string") {
    pc();
    const [job] = await across("media_jobs", { id: t.j }, 1);
    const file = await findFile(t.f);
    if (!job || job.state !== "leased" || job.media_id !== file.id) throw noPlay();
    return pipe(file, await source(file, true), range, { "content-type": "application/octet-stream" });
  }
  const person = await who();
  if (person.id !== t.u) throw noPlay();
  const download = t.d === 1;
  const file = await findFile(t.f);
  await check(person, file, download);
  const loc = await source(file, download);
  const mime = loc.role === "review" ? "video/mp4" : file.mime;
  if (download) return pipe(file, loc, range, { "content-type": /^[\w.+-]+\/[\w.+-]+$/.test(mime) ? mime : "application/octet-stream", "content-disposition": disposition(file.name) });
  if (!inlineOk(mime)) throw new Fail(415, "no_preview", "This kind of file can't be shown here.", { label: "Back", action: "back" });
  return pipe(file, loc, range, { "content-type": mime, "content-disposition": "inline" });
}

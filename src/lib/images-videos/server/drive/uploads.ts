import "server-only";

// Resumable uploads. The server opens them (it holds the token), the browser
// sends the bytes straight to Drive, and nothing is called safe until Drive's
// own size and checksum equal what the device computed.

import type { FileRow, LocationRow, Receipt, UploadRow, UploadView } from "../../types";
import type { Who } from "../access";
import { bad, Fail, id as validId, notFound } from "../http";
import { enqueueVideoJobs } from "../jobs";
import { across, releaseDrive, repo, reserveDrive } from "../repo";
import { roomAccess } from "../rooms";
import { open, seal } from "../seal";
import { accessToken, currentLocation, disagreement, driveApi, DriveError, driveReady, folderFor, NOT_SET_UP, receiptFor } from "./index";

// Google keeps a link for a week; we let ours go a little sooner.
const LINK_DAYS = 6;
const MAX_BYTES = 5 * 1024 ** 4;
const LIVE = ["open", "paused", "finishing"];
const server = (userId: string) => repo(userId, { as: "server" });
const addDrive = { label: "Add a Drive", href: "/apps/images-videos/storage" };
const retry = { label: "Try again", action: "retry" };

const gb = (n: number) => (n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(1)} GB` : `${Math.max(1, Math.round(n / 1024 ** 2))} MB`);

async function view(who: Who, u: UploadRow, name?: string): Promise<UploadView> {
  const db = server(u.user_id);
  const file = await db.get("media_files", { id: u.media_id });
  // A client never learns which Drive their file is in.
  const drive = u.user_id === who.id ? await db.get("media_drives", { id: u.drive_id }) : null;
  return {
    id: u.id, mediaId: u.media_id, roomId: file?.room_id ?? null, name: name ?? file?.name ?? "file", bytesTotal: u.bytes_total, bytesConfirmed: u.bytes_confirmed, state: u.state,
    driveName: drive ? drive.label || drive.email : "", expiresAt: u.expires_at, fingerprint: u.fingerprint, error: u.last_error,
  };
}

/** The holder's own file, or one this guest added to a room that still lets them. */
async function mayUpload(who: Who, file: FileRow): Promise<void> {
  if (file.user_id === who.id && who.role === "holder") return;
  if (file.room_id && file.uploaded_by === who.id && (await roomAccess(who, file.room_id))) {
    const room = await server(file.user_id).get("media_rooms", { id: file.room_id });
    if (room?.allow_upload && room.state === "open") return;
    throw new Fail(403, "no_upload", "This room isn't taking new files right now.", { label: "Back to the room", action: "back" });
  }
  throw notFound("that file");
}

export interface StartBody {
  mediaId?: unknown;
  fingerprint?: unknown;
  /** Footage for a client room: the row is made here if it does not exist yet. */
  roomId?: unknown;
  file?: unknown;
}

async function fileFor(who: Who, body: StartBody): Promise<FileRow> {
  const mediaId = validId(body.mediaId, "that file");
  const [found] = await across("media_files", { id: mediaId }, 1);
  if (found) return found;
  if (body.roomId === undefined) throw notFound("that file");
  const roomId = validId(body.roomId, "that room");
  const access = await roomAccess(who, roomId);
  const [room] = await across("media_rooms", { id: roomId }, 1);
  if (!access || !room) throw notFound("that room");
  if (room.state !== "open" || (access !== "owner" && !room.allow_upload)) throw new Fail(403, "no_upload", "This room isn't taking new files right now.", { label: "Back to the room", action: "back" });
  const f = body.file as { name?: unknown; mime?: unknown; bytes?: unknown } | undefined;
  const mime = typeof f?.mime === "string" ? f.mime : "";
  if (!f || typeof f.name !== "string" || !f.name.trim() || !/^(video|image|audio)\/[\w.+-]+$/.test(mime) || mime.includes("svg")) throw bad("Rooms take videos, pictures and sound.");
  if (!Number.isSafeInteger(f.bytes) || (f.bytes as number) <= 0 || (f.bytes as number) > MAX_BYTES) throw bad("That file is empty or too large.");
  const [row] = await server(room.user_id).insert("media_files", [{
    id: mediaId, kind: mime.startsWith("video/") ? "video" : "photo", name: f.name.trim().slice(0, 200), mime, bytes: f.bytes as number,
    source: "room", room_id: roomId, uploaded_by: who.id,
    // Adding a file to a room is the yes that lets it go to Drive.
    approved_at: new Date().toISOString(),
  }]);
  return row;
}

async function noRoom(userId: string, bytes: number): Promise<Fail> {
  const drives = await server(userId).list("media_drives", { state: { neq: "disconnected" } });
  if (!drives.length) return new Fail(409, "no_drive", "Connect a Google Drive first. That's where your files are kept.", addDrive);
  const keep = (await server(userId).get("media_accounts", {}))?.reserve_bytes ?? 2 ** 30;
  const free = Math.max(0, ...drives.filter((d) => d.state === "ready" && d.limit_bytes !== null).map((d) => d.limit_bytes! - (d.used_bytes ?? 0) - keep));
  if (drives.every((d) => d.state === "needs_signin")) return new Fail(409, "needs_signin", "Google asks you to sign in to your Drive again.", { label: "Reconnect", href: "/apps/images-videos/storage" });
  return new Fail(409, "no_room", `No Drive has room for this one. It is ${gb(bytes)} and the most free space in one Drive is ${gb(free)}. One file can't be split across Drives.`, addDrive);
}

export async function startUpload(who: Who, body: StartBody, origin: string): Promise<{ upload: UploadView; url: string }> {
  if (!driveReady()) throw new Fail(409, "not_set_up", NOT_SET_UP, { label: "Set it up", href: "/apps/images-videos/storage" });
  const fingerprint = typeof body.fingerprint === "string" ? body.fingerprint.slice(0, 400) : "";
  if (!fingerprint) throw bad("That file didn't come through right.");
  const file = await fileFor(who, body);
  await mayUpload(who, file);
  const owner = file.user_id, db = server(owner);
  if (file.trashed_at) throw new Fail(409, "trashed", "That one is in the bin.", { label: "See the bin", href: "/apps/images-videos/cleanup" });
  if (!file.approved_at) {
    if (!file.room_id) throw new Fail(409, "not_approved", "Keep it first, then it goes to your Drive.", { label: "To the table", href: "/apps/images-videos" });
    await db.update("media_files", { id: file.id }, { approved_at: new Date().toISOString() });
  }
  if ((await currentLocation(owner, file.id))?.state === "verified") throw new Fail(409, "already_safe", "That one is already safe in Drive.");

  for (const u of await db.list("media_upload_sessions", { media_id: file.id, state: { in: LIVE } })) {
    const drive = await db.get("media_drives", { id: u.drive_id });
    if (u.expires_at > new Date().toISOString() && drive && drive.state !== "disconnected" && drive.state !== "needs_signin") {
      if (u.fingerprint !== fingerprint) throw new Fail(409, "different_file", "That looks like a different file. Pick the same one to carry on.", { label: "Pick the same file", action: "pick" });
      return { upload: await view(who, u, file.name), url: open("upload-link", owner, u.session_uri_sealed) };
    }
    await db.remove("media_upload_sessions", { id: u.id });
  }

  try {
    return await openSession(who, file, fingerprint, origin);
  } finally {
    // The session row now counts the space (or nothing was started).
    await releaseDrive(owner, file.id);
  }
}

async function openSession(who: Who, file: FileRow, fingerprint: string, origin: string): Promise<{ upload: UploadView; url: string }> {
  const owner = file.user_id, db = server(owner);
  const count = await db.count("media_drives", {});
  for (let attempt = 0; attempt <= count; attempt++) {
    const driveId = await reserveDrive(owner, file.id, file.bytes);
    if (!driveId) break;
    const drive = (await db.get("media_drives", { id: driveId }))!;
    let url: string;
    try {
      const folder = await folderFor(drive, file);
      url = await driveApi().startUpload(await accessToken(driveId), {
        name: file.name, mime: file.mime, bytes: file.bytes, parent: folder.id, appProperties: { ivMedia: file.id, ivRole: "original" },
      }, origin);
    } catch (e) {
      if (!(e instanceof DriveError)) throw e;
      if (e.kind === "full" || e.kind === "needs_signin") {
        // Marked, so this file and the next go to the next Drive in line.
        await db.update("media_drives", { id: driveId }, { state: e.kind === "full" ? "full" : "needs_signin", last_error: e.message });
        continue;
      }
      throw new Fail(502, "drive", e.message, retry);
    }
    const [row] = await db.insert("media_upload_sessions", [{
      uploaded_by: who.id, media_id: file.id, drive_id: driveId, session_uri_sealed: seal("upload-link", owner, url), origin,
      bytes_total: file.bytes, fingerprint, expires_at: new Date(Date.now() + LINK_DAYS * 86_400_000).toISOString(),
    }]);
    return { upload: await view(who, row, file.name), url };
  }
  throw await noRoom(owner, file.bytes);
}

async function session(who: Who, uploadId: string): Promise<{ u: UploadRow; file: FileRow; url: string }> {
  const [u] = await across("media_upload_sessions", { id: validId(uploadId, "that upload") }, 1);
  if (!u || (u.user_id !== who.id && u.uploaded_by !== who.id)) throw notFound("that upload");
  const file = await server(u.user_id).get("media_files", { id: u.media_id });
  if (!file) throw notFound("that file");
  await mayUpload(who, file);
  return { u, file, url: open("upload-link", u.user_id, u.session_uri_sealed) };
}

async function expired(u: UploadRow): Promise<Fail> {
  await server(u.user_id).remove("media_upload_sessions", { id: u.id });
  return new Fail(410, "upload_expired", "That upload ran out of time, so it starts again from the beginning.", retry);
}

/** Where Drive says to carry on. `full` = the browser was refused for space. */
export async function uploadState(who: Who, uploadId: string, full = false): Promise<{ upload: UploadView; url: string; offset: number }> {
  const { u, file, url } = await session(who, uploadId);
  const db = server(u.user_id);
  let offset = u.bytes_total;
  if (u.state !== "done") {
    try {
      if (full) {
        const q = await driveApi().quota(await accessToken(u.drive_id));
        if (q.limit !== null && q.limit - q.used < u.bytes_total - u.bytes_confirmed) {
          await db.update("media_drives", { id: u.drive_id }, { state: "full", limit_bytes: q.limit, used_bytes: q.used, measured_at: new Date().toISOString() });
          await db.remove("media_upload_sessions", { id: u.id });
          throw new Fail(409, "drive_full", "That Drive filled up. We'll start this one again in the next Drive.", retry);
        }
      }
      const s = await driveApi().uploadStatus(url, u.bytes_total);
      if (s.state === "gone") throw await expired(u);
      if (s.state === "open") offset = s.offset;
    } catch (e) {
      if (!(e instanceof DriveError)) throw e;
      throw new Fail(502, "drive", e.message, retry);
    }
    await db.update("media_upload_sessions", { id: u.id }, { bytes_confirmed: offset });
  }
  return { upload: await view(who, { ...u, bytes_confirmed: offset }, file.name), url, offset };
}

export async function finishUpload(who: Who, uploadId: string, sha256: unknown): Promise<{ upload: UploadView; receipt: Receipt }> {
  if (typeof sha256 !== "string" || !/^[0-9a-f]{64}$/i.test(sha256)) throw bad("The file's fingerprint didn't come through.");
  const device = sha256.toLowerCase();
  const { u, file, url } = await session(who, uploadId);
  const owner = u.user_id, db = server(owner);
  const answer = async (row: UploadRow, loc: LocationRow) => {
    const receipt = await receiptFor(owner, loc);
    const upload = await view(who, row, file.name);
    return { upload, receipt: owner === who.id ? receipt : { ...receipt, driveId: "", driveName: "", folderPath: "", openUrl: "" } };
  };
  const existing = await currentLocation(owner, file.id);
  if (u.state === "done" && existing) return answer(u, existing);
  if (file.sha256 && file.sha256.toLowerCase() !== device) throw new Fail(409, "different_file", "That looks like a different file. Pick the same one to carry on.", { label: "Pick the same file", action: "pick" });

  try {
    const s = await driveApi().uploadStatus(url, u.bytes_total);
    if (s.state === "gone") throw await expired(u);
    if (s.state === "open") {
      await db.update("media_upload_sessions", { id: u.id }, { bytes_confirmed: s.offset });
      throw new Fail(409, "still_uploading", "Not all of it has arrived yet. Carrying on.", retry);
    }
    const token = await accessToken(u.drive_id);
    const found = await driveApi().get(token, s.file.id);
    if (!found) throw new Fail(502, "drive", "Drive took the file but can't show it yet.", retry);
    const wrong = disagreement(found, { bytes: file.bytes, sha256: device, md5: null });
    const unchecked = !!wrong && !found.sha256 && found.size === file.bytes;
    if (wrong && !unchecked) {
      // The device still has the good copy; the bad one goes to Drive's bin.
      await driveApi().setTrashed(token, found.id, true);
      await db.remove("media_upload_sessions", { id: u.id });
      throw new Fail(409, "mismatch", "The copy in Drive didn't match your file, so we'll send it again.", retry);
    }
    const drive = (await db.get("media_drives", { id: u.drive_id }))!;
    const folder = await folderFor(drive, file);
    const now = new Date().toISOString();
    const patch = {
      media_id: file.id, drive_id: u.drive_id, role: "original" as const, drive_file_id: found.id, folder_id: folder.id, folder_path: folder.path,
      bytes: found.size, sha256: found.sha256, md5: found.md5, state: unchecked ? ("uploaded" as const) : ("verified" as const),
      verified_at: unchecked ? null : now, last_checked_at: now, last_error: wrong,
    };
    let loc: LocationRow;
    if (existing?.drive_file_id === found.id) loc = (await db.update("media_locations", { id: existing.id }, patch))[0];
    else {
      if (existing) await db.update("media_locations", { id: existing.id }, { state: "superseded" });
      loc = (await db.insert("media_locations", [patch]))[0];
      await db.update("media_drives", { id: u.drive_id }, { used_bytes: (drive.used_bytes ?? 0) + found.size });
    }
    const state = unchecked ? ("finishing" as const) : ("done" as const);
    await db.update("media_upload_sessions", { id: u.id }, { state, bytes_confirmed: u.bytes_total });
    if (!unchecked) {
      await db.update("media_files", { id: file.id }, { sha256: device });
      await enqueueVideoJobs(file);
    }
    return answer({ ...u, state, bytes_confirmed: u.bytes_total }, loc);
  } catch (e) {
    if (!(e instanceof DriveError)) throw e;
    throw new Fail(502, "drive", e.message, retry);
  }
}

export async function cancelUpload(who: Who, uploadId: string): Promise<{ ok: true }> {
  const { u, file } = await session(who, uploadId);
  const db = server(u.user_id);
  await db.remove("media_upload_sessions", { id: u.id });
  // Room footage that never arrived would sit in the room as an empty frame.
  if (file.room_id && file.source === "room" && !(await currentLocation(u.user_id, file.id))) await db.remove("media_files", { id: file.id });
  return { ok: true };
}

export async function listUploads(who: Who): Promise<UploadView[]> {
  const own = who.role === "holder" ? await server(who.id).list("media_upload_sessions", { state: { in: [...LIVE, "failed"] } }) : [];
  const added = (await across("media_upload_sessions", { uploaded_by: who.id, state: { in: [...LIVE, "failed"] } })).filter((u) => u.user_id !== who.id);
  return Promise.all([...own, ...added].sort((a, b) => b.created_at.localeCompare(a.created_at)).map((u) => view(who, u)));
}

/** Kept files with no copy in Drive: the browser sends any of these it still holds. */
export async function wantedUploads(who: Who): Promise<string[]> {
  if (who.role !== "holder") return [];
  const db = server(who.id);
  const files = await db.list("media_files", { approved_at: { not: null }, trashed_at: null });
  const good = new Set((await db.list("media_locations", { role: "original", state: { in: ["verified", "uploaded", "unreachable"] } })).map((l) => l.media_id));
  return files.filter((f) => !good.has(f.id)).map((f) => f.id);
}

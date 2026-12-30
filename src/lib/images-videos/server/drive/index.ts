import "server-only";

// The Drive chain. Everything that holds a token lives behind this file; no
// function here returns one except accessToken(), which is for server code.

import { reportServer } from "@/lib/site-errors/store";
import type { DriveRow, DriveView, FileRow, LocationRow, Receipt } from "../../types";
import { Fail, notFound } from "../http";
import { across, pickDrive, repo, sampleMode } from "../repo";
import { canSeal, open, seal } from "../seal";
import { receiptFrom } from "../views";
import { fakeDrive } from "./fake";
import { createGoogle } from "./google";
import { DriveError, type DriveApi, type DriveFile, type SignIn } from "./types";

export { DriveError };
export type { DriveApi };

const google = createGoogle({
  clientId: () => process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? "",
  clientSecret: () => process.env.GOOGLE_OAUTH_CLIENT_SECRET ?? "",
});
let override: DriveApi | null = null;
/** Tests only: point the chain at a stand-in. */
export function setDriveApi(api: DriveApi | null): void {
  override = api;
  tokens.clear();
}
export const driveApi = (): DriveApi => override ?? (sampleMode() ? fakeDrive : google);

/** False = Drive cannot be connected yet; say so in plain words, never fail. */
export function driveReady(): boolean {
  if (sampleMode()) return true;
  return Boolean(process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID && process.env.GOOGLE_OAUTH_CLIENT_SECRET && canSeal("drive-token"));
}
export const NOT_SET_UP = "Saving to Google Drive isn't switched on for this site yet.";

const server = (userId: string) => repo(userId, { as: "server" });
const tokens = new Map<string, { token: string; until: number }>();

async function driveRow(driveId: string): Promise<DriveRow> {
  const [d] = await across("media_drives", { id: driveId }, 1);
  if (!d) throw notFound("that Drive");
  return d;
}

/** A working access token. Marks the Drive "needs sign-in" when Google says so. */
export async function accessToken(driveId: string): Promise<string> {
  const d = await driveRow(driveId);
  if (!d.refresh_token_sealed || d.state === "disconnected") throw new DriveError("needs_signin", "That Drive is disconnected.");
  const cached = tokens.get(driveId);
  if (cached && cached.until > Date.now() && d.state !== "needs_signin") return cached.token;
  try {
    const r = await driveApi().refresh(open("drive-token", d.user_id, d.refresh_token_sealed));
    tokens.set(driveId, { token: r.accessToken, until: Date.now() + (r.expiresIn - 120) * 1000 });
    if (d.state === "needs_signin") await server(d.user_id).update("media_drives", { id: d.id }, { state: "ready", last_error: null });
    return r.accessToken;
  } catch (e) {
    if (e instanceof DriveError && e.kind === "needs_signin") {
      tokens.delete(driveId);
      await server(d.user_id).update("media_drives", { id: d.id }, { state: "needs_signin", last_error: e.message });
    }
    throw e;
  }
}

// ----- the chain ---------------------------------------------------------------

const nameOf = (d: DriveRow) => d.label || d.email || "Google Drive";

export async function drives(userId: string): Promise<DriveView[]> {
  const db = server(userId);
  const [rows, locations, sessions, account] = await Promise.all([
    db.list("media_drives", {}, { order: "position" }),
    db.list("media_locations", { state: { neq: "superseded" } }),
    db.list("media_upload_sessions", {}),
    db.get("media_accounts", {}),
  ]);
  const next = pickDrive(rows, sessions, account ?? undefined, 1);
  return rows.map((d) => ({
    id: d.id, name: nameOf(d), email: d.email, position: d.position, state: d.state,
    usedBytes: d.used_bytes, limitBytes: d.limit_bytes, measuredAt: d.measured_at, isNext: d.id === next,
    error: d.last_error, files: locations.filter((l) => l.drive_id === d.id).length,
  }));
}

/** Free space now, from Google. Flips ready and full; never touches paused. */
export async function measure(driveId: string): Promise<DriveRow> {
  const token = await accessToken(driveId);
  const q = await driveApi().quota(token);
  const d = await driveRow(driveId);
  const db = server(d.user_id);
  const keep = (await db.get("media_accounts", {}))?.reserve_bytes ?? 2 ** 30;
  const full = q.limit !== null && q.limit - q.used <= keep;
  const state = d.state === "paused" ? d.state : full ? "full" : "ready";
  const [row] = await db.update("media_drives", { id: d.id }, {
    limit_bytes: q.limit, used_bytes: q.used, trash_bytes: q.trash, measured_at: new Date().toISOString(), state, last_error: null,
  });
  return row;
}

/** A fresh sign-in and gauge, not the cached one. */
export async function renew(driveId: string): Promise<DriveRow> {
  tokens.delete(driveId);
  return measure(driveId);
}

/** After Google's screen: add the Drive, or reconnect the row for the same account. */
export async function connectDrive(userId: string, signIn: SignIn): Promise<DriveRow> {
  if (!signIn.refreshToken) throw new Fail(409, "no_refresh", "Google didn't give us a lasting sign-in. Try again and allow access.");
  const db = server(userId);
  const all = await db.list("media_drives", {});
  const patch = {
    email: signIn.email, refresh_token_sealed: seal("drive-token", userId, signIn.refreshToken),
    scopes: signIn.scopes.join(" "), state: "ready" as const, last_error: null,
  };
  const old = all.find((d) => d.google_sub === signIn.sub);
  const row = old
    ? (await db.update("media_drives", { id: old.id }, patch))[0]
    : (await db.insert("media_drives", [{ ...patch, google_sub: signIn.sub, position: Math.max(0, ...all.map((d) => d.position)) + 1 }]))[0];
  tokens.delete(row.id);
  try {
    return await measure(row.id);
  } catch (e) {
    // Connected, but the gauge can wait for tonight's round.
    await reportServer(e, "images-videos/drive/measure", "/api/images-videos/drive/callback").catch(() => {});
    return row;
  }
}

export async function updateDrives(userId: string, change: { order?: string[]; id?: string; paused?: boolean; label?: string }): Promise<void> {
  const db = server(userId);
  const rows = await db.list("media_drives", {}, { order: "position" });
  if (change.order) {
    const known = change.order.filter((i) => rows.some((r) => r.id === i));
    const next = [...known, ...rows.map((r) => r.id).filter((i) => !known.includes(i))];
    // Two passes, because (user_id, position) is unique.
    for (const [i, id] of next.entries()) await db.update("media_drives", { id }, { position: 1000 + i });
    for (const [i, id] of next.entries()) await db.update("media_drives", { id }, { position: i + 1 });
  }
  if (!change.id) return;
  const d = rows.find((r) => r.id === change.id);
  if (!d) throw notFound("that Drive");
  if (change.label !== undefined) await db.update("media_drives", { id: d.id }, { label: change.label.trim().slice(0, 60) || null });
  if (change.paused !== undefined && d.state !== "disconnected" && d.state !== "needs_signin") {
    await db.update("media_drives", { id: d.id }, { state: change.paused ? "paused" : "ready" });
    if (!change.paused) await measure(d.id).catch((e) => reportServer(e, "images-videos/drives/measure", "/api/images-videos/drives").catch(() => { /* the failure itself was just reported; only the reporter is down */ }));
  }
}

async function forget(d: DriveRow): Promise<boolean> {
  let ok = true;
  if (d.refresh_token_sealed) {
    try {
      ok = await driveApi().revoke(open("drive-token", d.user_id, d.refresh_token_sealed));
    } catch (e) {
      ok = false;
      await reportServer(e, "images-videos/drive/revoke", "/api/images-videos/drives").catch(() => { /* the failure itself was just reported; only the reporter is down */ });
    }
  }
  tokens.delete(d.id);
  await server(d.user_id).update("media_drives", { id: d.id }, { refresh_token_sealed: null, state: "disconnected", last_error: null });
  return ok;
}

/** Disconnect. The files stay in that Google account; a row with files stays so they can still be named. */
export async function removeDrive(userId: string, driveId: string): Promise<void> {
  const db = server(userId);
  const d = await db.get("media_drives", { id: driveId });
  if (!d) throw notFound("that Drive");
  await forget(d);
  if (!(await db.count("media_locations", { drive_id: d.id })) && !(await db.count("media_upload_sessions", { drive_id: d.id }))) await db.remove("media_drives", { id: d.id });
}

/** True when Google confirmed every sign-in was withdrawn. */
export async function revokeAll(userId: string): Promise<boolean> {
  let ok = true;
  for (const d of await server(userId).list("media_drives", {})) ok = (await forget(d)) && ok;
  return ok;
}

// ----- folders -----------------------------------------------------------------

const making = new Map<string, Promise<string>>();
/** Found by its hidden tag, never by name alone: the owner may rename it. */
async function folder(token: string, name: string, parent: string | null, key: string): Promise<string> {
  const lock = `${token}:${key}`;
  let p = making.get(lock);
  if (!p) {
    p = (async () => (await driveApi().findFolder(token, key)) ?? driveApi().createFolder(token, name, parent, key))();
    making.set(lock, p);
    void p.finally(() => making.delete(lock)).catch(() => { /* the awaiting caller gets it */ });
  }
  return p;
}

export async function folderFor(drive: DriveRow, file: FileRow): Promise<{ id: string; path: string }> {
  const token = await accessToken(drive.id);
  const db = server(drive.user_id);
  const rootId = await folder(token, "Shoebox", null, `root:${drive.user_id}`);
  if (drive.root_folder_id !== rootId) await db.update("media_drives", { id: drive.id }, { root_folder_id: rootId });

  let name = "Loose", key = `loose:${drive.user_id}`;
  if (file.room_id) {
    const room = await db.get("media_rooms", { id: file.room_id });
    name = room?.name ?? "Client room";
    key = `room:${file.room_id}`;
  } else {
    const item = await db.get("media_album_items", { media_id: file.id });
    const album = item ? await db.get("media_albums", { id: item.album_id }) : null;
    if (album) { name = album.name; key = `album:${album.id}`; }
  }
  return { id: await folder(token, name, rootId, key), path: `Shoebox/${name}` };
}

// ----- the ledger ---------------------------------------------------------------

export const currentLocation = async (userId: string, mediaId: string, role: "original" | "review" = "original") =>
  server(userId).get("media_locations", { media_id: mediaId, role, state: { neq: "superseded" } });

export async function receiptFor(userId: string, loc: LocationRow): Promise<Receipt> {
  return receiptFrom(loc, await server(userId).get("media_drives", { id: loc.drive_id }));
}

/** What Drive holds against what the device computed. Null = it matches. */
export function disagreement(found: DriveFile, want: { bytes: number; sha256: string | null; md5: string | null }): string | null {
  if (found.size !== want.bytes) return `Drive holds ${found.size} bytes, the original is ${want.bytes}.`;
  if (want.sha256 && found.sha256) return found.sha256.toLowerCase() === want.sha256.toLowerCase() ? null : "The copy in Drive differs from the original.";
  if (want.md5 && found.md5) return found.md5 === want.md5 ? null : "The copy in Drive differs from the original.";
  return "Drive has not given a checksum yet.";
}

/** Ask Drive about one ledger row and write down what it says. */
export async function verifyLocation(locationId: string): Promise<LocationRow> {
  const [loc] = await across("media_locations", { id: locationId }, 1);
  if (!loc) throw notFound("that copy");
  const db = server(loc.user_id);
  const file = await db.get("media_files", { id: loc.media_id });
  const now = new Date().toISOString();
  let patch: Partial<LocationRow>;
  try {
    const found = await driveApi().get(await accessToken(loc.drive_id), loc.drive_file_id);
    if (!found) patch = { state: "missing", last_error: "Drive doesn't have this any more." };
    else if (found.trashed) patch = { state: "missing", last_error: "It is in Drive's bin." };
    else {
      const original = loc.role === "original";
      const wrong = disagreement(found, {
        bytes: original && file ? file.bytes : loc.bytes,
        sha256: (original ? file?.sha256 : null) ?? loc.sha256,
        md5: loc.md5,
      });
      patch = wrong
        ? { state: wrong.startsWith("Drive has not") ? "uploaded" : "mismatch", bytes: found.size, last_error: wrong }
        : { state: "verified", bytes: found.size, sha256: found.sha256 ?? loc.sha256, md5: found.md5 ?? loc.md5, verified_at: now, last_error: null };
    }
  } catch (e) {
    if (!(e instanceof DriveError) && !(e instanceof Fail)) throw e;
    // Cannot ask is not the same as lost.
    patch = { state: "unreachable", last_error: e.message };
  }
  return (await db.update("media_locations", { id: loc.id }, { ...patch, last_checked_at: now }))[0];
}

/** Bring a file back out of Drive's bin, then check it. */
export async function restoreLocation(loc: LocationRow): Promise<LocationRow> {
  try {
    await driveApi().setTrashed(await accessToken(loc.drive_id), loc.drive_file_id, false);
  } catch (e) {
    if (!(e instanceof DriveError)) throw e;
    // verifyLocation below records what is really there.
  }
  return verifyLocation(loc.id);
}

/** Move a file's Drive copies to Drive's own bin. Only ever on the owner's say. */
export async function trashOriginal(mediaId: string): Promise<void> {
  const rows = await across("media_locations", { media_id: mediaId, state: { neq: "superseded" } });
  for (const loc of rows) {
    try {
      await driveApi().setTrashed(await accessToken(loc.drive_id), loc.drive_file_id, true);
    } catch (e) {
      if (!(e instanceof DriveError && e.kind === "not_found")) {
        throw new Fail(502, "drive", "We couldn't move it to Drive's bin. Nothing was deleted.", { label: "Try again", action: "retry" });
      }
    }
    await server(loc.user_id).update("media_locations", { id: loc.id }, { state: "superseded" });
  }
}

/**
 * The owner said yes to these files. A browser still holding one uploads it (it
 * asks GET uploads?wanted=1); a phone photo waiting on the site gets a job for
 * the night shift. A few requests however many files, because a Worker may only
 * make so many per visit. Safe to run again.
 */
export async function queueOriginals(userId: string, mediaIds: string[]): Promise<void> {
  if (!mediaIds.length) return;
  const db = server(userId);
  const waiting = (await db.list("media_files", { id: { in: mediaIds }, source: "phone" })).filter((f) => f.approved_at && f.device_ref).map((f) => f.id);
  if (!waiting.length) return;
  const [homes, jobs] = await Promise.all([
    db.list("media_locations", { media_id: { in: waiting }, role: "original", state: { neq: "superseded" } }),
    db.list("media_jobs", { media_id: { in: waiting }, kind: "transit_to_drive" }),
  ]);
  const settled = new Set([...homes.map((l) => l.media_id), ...jobs.filter((j) => j.state === "queued" || j.state === "leased").map((j) => j.media_id)]);
  await db.insert("media_jobs", waiting.filter((id) => !settled.has(id)).map((media_id) => ({ media_id, kind: "transit_to_drive" as const, runner: "worker" as const })));
}

// ----- files already in Drive (the old Photos tab) -------------------------------

/** "Ultimate Assistant OS/Photos", walking up as far as this app is allowed to see. */
async function pathOf(token: string, parents: string[]): Promise<string> {
  const names: string[] = [];
  for (let id = parents[0]; id && names.length < 8; ) {
    const f = await driveApi().get(token, id);
    if (!f) break;
    names.unshift(f.name);
    id = f.parents[0];
  }
  return names.join("/") || "My Drive";
}

/**
 * Take an existing Drive file as this file's original, without moving or
 * changing it. Written as "uploaded": the night round checks it before it is
 * called safe. Safe to run again.
 */
export async function adoptOriginal(userId: string, mediaId: string, driveFileId: string): Promise<"adopted" | "not_visible" | "no_drive"> {
  const db = server(userId);
  if (!(await db.get("media_files", { id: mediaId }))) throw notFound("that file");
  if (await currentLocation(userId, mediaId)) return "adopted";
  const connected = (await db.list("media_drives", {}, { order: "position" })).filter((d) => d.refresh_token_sealed && d.state !== "disconnected");
  let asked = 0, unsure: DriveError | null = null;
  for (const d of connected) {
    try {
      const token = await accessToken(d.id);
      const found = await driveApi().get(token, driveFileId);
      asked++;
      if (!found || found.trashed) continue;
      const patch = {
        media_id: mediaId, role: "original" as const, folder_id: found.parents[0] ?? "", folder_path: await pathOf(token, found.parents),
        bytes: found.size, sha256: found.sha256, md5: found.md5, state: "uploaded" as const, verified_at: null, last_checked_at: null, last_error: null,
      };
      const old = await db.get("media_locations", { drive_id: d.id, drive_file_id: found.id });
      // One Drive file is one row; a second photo pointing at it keeps its own upload.
      if (old && old.media_id !== mediaId) return "not_visible";
      if (old) await db.update("media_locations", { id: old.id }, patch);
      else await db.insert("media_locations", [{ ...patch, drive_id: d.id, drive_file_id: found.id }]);
      return "adopted";
    } catch (e) {
      if (!(e instanceof DriveError)) throw e;
      if (e.kind === "needs_signin") continue;
      unsure = e;
    }
  }
  // "Couldn't ask" must not be read as "not there".
  if (unsure) throw new Fail(502, "drive", unsure.message, { label: "Try again", action: "retry" });
  return asked ? "not_visible" : "no_drive";
}

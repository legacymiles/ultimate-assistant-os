import "server-only";

// The account itself: who you are here, your settings, taking your data with
// you, and leaving.

import path from "node:path";
import { deleteBlob } from "@/lib/server/blobStore";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { reportServer } from "@/lib/site-errors/store";
import type { AccountRow, Me, TableName } from "../types";
import { accountOf, whoIsAsking, type Who } from "./access";
import { careCounts } from "./care";
import { driveReady, revokeAll } from "./drive";
import { inviteOnly } from "./http";
import { across, repo, sampleMode } from "./repo";
import { invitedRooms, wipeFacesIfNobodyAgrees } from "./rooms";
import { canSeal } from "./seal";

/** Which wording of the face question was on screen. Raise it when the words change. */
const FACE_NOTICE = 1;
const ready = (): Me["ready"] => ({ drive: driveReady(), seal: canSeal("face-signature"), pc: Boolean(process.env.IMAGES_VIDEOS_PC_TOKEN) });
const NOTHING: Me["counts"] = { waiting: 0, piles: 0, albums: 0, files: 0, extras: 0, safeOnPhone: 0, drives: 0 };
const settingsOf = (a: AccountRow): NonNullable<Me["settings"]> => ({
  faceGrouping: !!a.face_grouping_at, minorsAttested: !!a.minors_attested_at, caretakerOn: a.caretaker_on, reserveBytes: Number(a.reserve_bytes),
});

export async function meView(who: Who | null): Promise<Me> {
  if (!who) return { role: "signed_out", sample: false, name: null, email: null, settings: null, ready: ready(), counts: NOTHING, rooms: [] };
  const base = { role: who.role, sample: who.sample, name: who.name, email: who.email, ready: ready(), rooms: await invitedRooms(who) };
  if (who.role !== "holder") return { ...base, settings: null, counts: NOTHING };
  const [account, care, piles, albums, drives] = await Promise.all([
    accountOf(who), careCounts(who.db), who.db.list("media_piles", { state: "open", count: { gte: 1 } }), who.db.count("media_albums"),
    repo(who.id, { as: "server" }).count("media_drives", { state: { neq: "disconnected" } }),
  ]);
  return { ...base, settings: settingsOf(account), counts: { ...care, waiting: piles.reduce((n, p) => n + p.count, 0), piles: piles.length, albums, drives } };
}

export interface SettingsChange { faceGrouping?: boolean; minorsAttested?: boolean; caretakerOn?: boolean; reserveBytes?: number }
/** A client who was invited to a room may start their own shoebox; a stranger may not. */
export async function changeSettings(who: Who, c: SettingsChange): Promise<Me> {
  if (who.role === "stranger") throw inviteOnly();
  const account = await accountOf(who), now = new Date().toISOString(), patch: Partial<AccountRow> = {};
  if (c.faceGrouping !== undefined && c.faceGrouping !== !!account.face_grouping_at) {
    patch.face_grouping_at = c.faceGrouping ? now : null;
    patch.face_notice_version = c.faceGrouping ? FACE_NOTICE : null;
  }
  if (c.minorsAttested !== undefined && c.minorsAttested !== !!account.minors_attested_at) patch.minors_attested_at = c.minorsAttested ? now : null;
  if (c.caretakerOn !== undefined) patch.caretaker_on = c.caretakerOn;
  if (c.reserveBytes !== undefined) patch.reserve_bytes = c.reserveBytes;
  if (Object.keys(patch).length) await who.db.update("media_accounts", {}, patch);
  // Off means gone, not hidden.
  if (c.faceGrouping === false) await repo(who.id, { as: "server" }).remove("media_face_signatures", {});
  return meView((await whoIsAsking()) ?? who);
}

// ----- taking it with you -----------------------------------------------------------

/** Everything the owner made, and where each original is. No sign-ins, links or face data. */
export async function exportData(who: Who): Promise<Record<string, unknown>> {
  const db = who.db;
  const [files, words, albums, albumItems, piles, notes, transcripts, locations, drives, rooms, versions, comments] = await Promise.all([
    db.list("media_files", {}, { order: "created_at" }), db.list("media_words", { state: { neq: "removed" } }), db.list("media_albums", {}, { order: "position" }),
    db.list("media_album_items"), db.list("media_piles", { state: "open" }), db.list("media_notes"), db.list("media_transcripts", {}, { order: "start_ms" }),
    db.list("media_locations", { state: { neq: "superseded" } }), repo(who.id, { as: "server" }).list("media_drives", {}, { order: "position" }),
    db.list("media_rooms"), db.list("media_room_versions"), db.list("media_room_comments", {}, { order: "created_at" }),
  ]);
  const group = <T extends { media_id: string }>(rows: T[]) => { const m = new Map<string, T[]>(); for (const r of rows) m.set(r.media_id, [...(m.get(r.media_id) ?? []), r]); return m; };
  const w = group(words), n = group(notes), t = group(transcripts), l = group(locations), a = group(albumItems);
  const albumName = new Map(albums.map((x) => [x.id, x.name])), driveName = new Map(drives.map((d) => [d.id, d.label || d.email]));
  return {
    app: "Shoebox", version: 1, exportedAt: new Date().toISOString(), account: who.email,
    note: "Your originals are in your own Google Drives. This file says where each one is, and holds everything you typed or said.",
    files: files.map((f) => ({
      id: f.id, kind: f.kind, name: f.name, type: f.mime, bytes: Number(f.bytes), sha256: f.sha256, width: f.width, height: f.height, durationMs: f.duration_ms,
      takenAt: f.taken_at, place: f.place, addedAt: f.created_at, approvedAt: f.approved_at, inBinSince: f.trashed_at, room: f.room_id,
      albums: (a.get(f.id) ?? []).map((x) => albumName.get(x.album_id)).filter(Boolean),
      words: (w.get(f.id) ?? []).map((x) => ({ word: x.label, kind: x.kind, suggestedOnly: x.state === "suggested" })),
      notes: (n.get(f.id) ?? []).map((x) => ({ text: x.body, spoken: x.source === "spoken", at: x.created_at })),
      transcript: (t.get(f.id) ?? []).map((x) => ({ startMs: x.start_ms, endMs: x.end_ms, text: x.body })),
      inDrive: (l.get(f.id) ?? []).map((x) => ({
        drive: driveName.get(x.drive_id) ?? null, folder: x.folder_path, copy: x.role, state: x.state, checkedAt: x.last_checked_at, link: `https://drive.google.com/file/d/${encodeURIComponent(x.drive_file_id)}/view`,
      })),
    })),
    albums: albums.map((x) => ({ id: x.id, name: x.name, kind: x.kind })),
    openPiles: piles.map((x) => ({ id: x.id, name: x.label, kind: x.kind })),
    rooms: rooms.map((r) => ({
      id: r.id, name: r.name, state: r.state,
      versions: versions.filter((v) => v.room_id === r.id).map((v) => ({ id: v.id, cut: v.cut_name, number: v.number, file: v.media_id, state: v.state, note: v.note })),
      comments: comments.filter((c) => c.room_id === r.id).map((c) => ({ version: c.version_id, by: c.author_name, atMs: c.at_ms, text: c.body, at: c.created_at })),
    })),
  };
}

// ----- leaving ------------------------------------------------------------------------

/** Children before parents, so no foreign key stands in the way. */
export const DELETE_ORDER: TableName[] = [
  "media_caretaker_actions", "media_caretaker_runs", "media_jobs", "media_upload_sessions", "media_room_approvals", "media_room_comments", "media_room_versions",
  "media_room_invites", "media_room_members", "media_album_items", "media_pile_items", "media_piles", "media_albums", "media_approvals", "media_face_signatures",
  "media_words", "media_notes", "media_transcripts", "media_previews", "media_locations", "media_files", "media_rooms", "media_drives", "media_accounts",
];

/**
 * Removes every row, small picture and voice note, and takes back Google's
 * permission. Originals stay in the person's own Drives. Safe to run again if
 * it stops halfway.
 */
export async function deleteEverything(who: Pick<Who, "id">): Promise<{ ok: true; googleRevoked: boolean }> {
  const db = repo(who.id, { as: "server" });
  // First, while the sealed sign-ins still exist. If Google is down the rest still goes.
  const googleRevoked = await revokeAll(who.id).catch(async (e) => {
    await reportServer(e, "images-videos/me/delete/revoke", "/api/images-videos/me/delete").catch(() => { /* the reporter being down must not stop the deletion */ });
    return false;
  });

  const [previews, notes] = await Promise.all([db.list("media_previews"), db.list("media_notes", { audio_key: { not: null } })]);
  const keys = [...previews.filter((p) => p.bucket !== "sample").map((p) => [p.bucket, p.object_key]), ...notes.map((n) => ["media-previews", n.audio_key!])];
  const dir = process.env.IMAGES_VIDEOS_DATA_DIR || process.env.RECALL_DATA_DIR || path.join(process.cwd(), ".data");
  for (let i = 0; i < keys.length; i += 20) await Promise.all(keys.slice(i, i + 20).map(([bucket, key]) => deleteBlob(bucket, key, path.join(dir, bucket))));

  // What this person left in other people's rooms: they are out, and their name goes.
  for (const m of await across("media_room_members", { member_user_id: who.id })) {
    const theirs = repo(m.user_id, { as: "server" });
    await theirs.update("media_room_comments", { room_id: m.room_id, author_user_id: who.id }, { author_name: "Someone who left" });
    await theirs.remove("media_room_invites", { room_id: m.room_id, claimed_by: who.id });
    await theirs.remove("media_room_members", { id: m.id });
    await wipeFacesIfNobodyAgrees(m.user_id, m.room_id);
  }
  for (const t of DELETE_ORDER) await db.remove(t, {});
  return { ok: true, googleRevoked };
}

/** An invite is matched by email, so the email itself has to be proven. */
export async function emailProven(): Promise<boolean> {
  if (sampleMode()) return true;
  const { data } = (await (await getSupabaseServerClient())?.auth.getUser()) ?? { data: null };
  return !!data?.user?.email_confirmed_at;
}

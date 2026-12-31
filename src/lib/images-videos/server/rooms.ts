import "server-only";

// Client rooms. The person looking is often NOT the owner of the rows, so every
// function here first settles who they are to this room (roomAccess), and only
// then reads the owner's rows with the server key. Guests get GuestRoom and
// nothing else: no emails, no Drive names, no drafts, no family photos.

import { createHash, randomBytes } from "node:crypto";
import type {
  CommentRow, CommentView, FileRow, FileView, GuestRoom, MemberRow, RoomDetail, RoomRow, RoomView, VersionRow, VersionView,
} from "../types";
import type { Who } from "./access";
import { bad, Fail, id, notFound, text } from "./http";
import { across, repo, type Repo } from "./repo";
import { SAMPLE_CLIENT } from "../seed";
import { captionOf, fileViews } from "./views";

export type RoomRole = "owner" | "reviewer" | "viewer";
type Asker = Pick<Who, "id">;

const INVITE_DAYS = 14;
const RECOGNITION_NOTICE = 1;
const now = () => new Date().toISOString();
const server = (userId: string) => repo(userId, { as: "server" });
export const hashInvite = (token: string) => createHash("sha256").update(token).digest("hex");

// ----- who may do what ----------------------------------------------------------

async function standing(who: Asker, roomId: string): Promise<{ room: RoomRow; as: RoomRole; member: MemberRow | null } | null> {
  const [room] = await across("media_rooms", { id: roomId }, 1);
  if (!room) return null;
  if (room.user_id === who.id) return { room, as: "owner", member: null };
  const [member] = await across("media_room_members", { room_id: roomId, member_user_id: who.id, revoked_at: null }, 1);
  return member ? { room, as: member.role, member } : null;
}

/** Asked fresh every time, so a removed client is out on their next request. */
export async function roomAccess(who: Asker, roomId: string): Promise<RoomRole | null> {
  return (await standing(who, roomId))?.as ?? null;
}

/** The files a client may see: everything in the room except cuts that are still drafts. */
function forClient(files: FileRow[], versions: VersionRow[]): FileRow[] {
  const shared = new Set(versions.filter((v) => v.state !== "draft").map((v) => v.media_id));
  const drafts = new Set(versions.filter((v) => v.state === "draft").map((v) => v.media_id));
  return files.filter((f) => !f.trashed_at && (shared.has(f.id) || !drafts.has(f.id)));
}

export interface Playable { file: FileRow; ownerId: string; as: RoomRole; download: boolean }
/** Null = this person may not see the file. Covers playing, previews and downloads. */
export async function mayPlay(who: Asker, mediaId: string): Promise<Playable | null> {
  const [file] = await across("media_files", { id: mediaId }, 1);
  if (!file) return null;
  if (file.user_id === who.id) return { file, ownerId: file.user_id, as: "owner", download: true };
  if (!file.room_id) return null;
  const at = await standing(who, file.room_id);
  if (!at || at.room.user_id !== file.user_id) return null;
  const versions = await server(file.user_id).list("media_room_versions", { room_id: file.room_id, media_id: file.id });
  return forClient([file], versions).length ? { file, ownerId: file.user_id, as: at.as, download: at.room.allow_download } : null;
}

async function ownRoom(who: Who, roomId: string): Promise<RoomRow> {
  const room = await who.db.get("media_rooms", { id: roomId });
  if (!room) throw notFound("that room");
  return room;
}

// ----- views --------------------------------------------------------------------

const wait = (rows: CommentRow[]) => rows.filter((c) => !c.parent_id && !c.resolved_at).length;
const newestFirst = (a: VersionRow, b: VersionRow) => b.created_at.localeCompare(a.created_at) || b.number - a.number;

const commentView = (c: CommentRow, me: string): CommentView => ({
  id: c.id, by: c.author_name, mine: c.author_user_id === me, atMs: c.at_ms, body: c.body, parentId: c.parent_id, done: !!c.resolved_at, at: c.created_at,
});
function versionViews(versions: VersionRow[], comments: CommentRow[], files: Map<string, FileView>, me: string): VersionView[] {
  return [...versions].sort(newestFirst).flatMap((v) => {
    const file = files.get(v.media_id);
    return file ? [{
      id: v.id, cutName: v.cut_name, number: v.number, state: v.state, note: v.note, file,
      comments: comments.filter((c) => c.version_id === v.id).sort((a, b) => a.at_ms - b.at_ms || a.created_at.localeCompare(b.created_at)).map((c) => commentView(c, me)),
    }] : [];
  });
}

async function contents(db: Repo, rooms: string[]) {
  const where = { room_id: { in: rooms } };
  const [files, versions, comments] = await Promise.all([
    db.list("media_files", { ...where, trashed_at: null }, { order: "created_at", desc: true }),
    db.list("media_room_versions", where),
    db.list("media_room_comments", where, { order: "created_at" }),
  ]);
  return { files, versions, comments };
}

export async function listRooms(who: Who): Promise<RoomView[]> {
  const rooms = await who.db.list("media_rooms", {}, { order: "created_at", desc: true });
  if (!rooms.length) return [];
  const list = rooms.map((r) => r.id);
  const [all, members, invites] = await Promise.all([
    contents(who.db, list),
    who.db.list("media_room_members", { room_id: { in: list }, revoked_at: null }),
    server(who.id).list("media_room_invites", { room_id: { in: list }, revoked_at: null, claimed_at: null, expires_at: { gte: now() } }),
  ]);
  const covers = new Map(rooms.map((r) => {
    const files = all.files.filter((f) => f.room_id === r.id);
    const newest = all.versions.filter((v) => v.room_id === r.id).sort(newestFirst)[0];
    return [r.id, files.find((f) => f.id === newest?.media_id) ?? files[0]] as const;
  }));
  const views = new Map((await fileViews(who, [...covers.values()].filter((f): f is FileRow => !!f))).map((f) => [f.id, f]));
  return rooms.map((r) => {
    const files = all.files.filter((f) => f.room_id === r.id), versions = all.versions.filter((v) => v.room_id === r.id).sort(newestFirst);
    return {
      id: r.id, name: r.name, state: r.state, clips: files.length, bytes: files.reduce((n, f) => n + Number(f.bytes), 0),
      versions: versions.length, openNotes: wait(all.comments.filter((c) => c.room_id === r.id)), approved: versions[0]?.state === "approved",
      invited: [...new Set([...members, ...invites].filter((m) => m.room_id === r.id).map((m) => m.email))],
      cover: views.get(covers.get(r.id)?.id ?? "") ?? null,
    };
  });
}

export async function roomDetail(who: Who, roomId: string): Promise<RoomDetail> {
  const room = await ownRoom(who, roomId);
  const [{ files, versions, comments }, members, invites] = await Promise.all([
    contents(who.db, [roomId]),
    who.db.list("media_room_members", { room_id: roomId, revoked_at: null }, { order: "created_at" }),
    server(who.id).list("media_room_invites", { room_id: roomId, revoked_at: null, claimed_at: null, expires_at: { gte: now() } }, { order: "created_at", desc: true }),
  ]);
  const footage = await fileViews(who, files), byId = new Map(footage.map((f) => [f.id, f]));
  const newest = [...versions].sort(newestFirst)[0];
  const [home] = await who.db.list("media_locations", { media_id: { in: files.map((f) => f.id) }, role: "original", state: { neq: "superseded" } }, { limit: 1 });
  return {
    id: room.id, name: room.name, state: room.state, clips: files.length, bytes: files.reduce((n, f) => n + Number(f.bytes), 0),
    versions: versions.length, openNotes: wait(comments), approved: newest?.state === "approved",
    invited: [...new Set([...members, ...invites].map((m) => m.email))], cover: byId.get(newest?.media_id ?? "") ?? footage[0] ?? null,
    allowUpload: room.allow_upload, allowDownload: room.allow_download, recognition: members.some((m) => m.recognition_agreed_at),
    members: members.map((m) => ({ id: m.id, email: m.email, role: m.role, since: m.created_at })),
    invites: invites.map((i) => ({ id: i.id, email: i.email, expiresAt: i.expires_at })),
    versionList: versionViews(versions, comments, byId, who.id), footage, folderPath: home?.folder_path ?? `Shoebox/${room.name}`,
  };
}

// ----- the owner's side -----------------------------------------------------------

export async function makeRoom(who: Who, name: string): Promise<RoomDetail> {
  const [room] = await who.db.insert("media_rooms", [{ name }]);
  return roomDetail(who, room.id);
}

export interface RoomChange { name?: string; state?: RoomRow["state"]; allowUpload?: boolean; allowDownload?: boolean; removeMember?: string; revokeInvite?: string }
export async function changeRoom(who: Who, roomId: string, c: RoomChange): Promise<RoomDetail> {
  await ownRoom(who, roomId);
  const patch: Partial<RoomRow> = {};
  if (c.name !== undefined) patch.name = c.name;
  if (c.state !== undefined) patch.state = c.state;
  if (c.allowUpload !== undefined) patch.allow_upload = c.allowUpload;
  if (c.allowDownload !== undefined) patch.allow_download = c.allowDownload;
  if (Object.keys(patch).length) await who.db.update("media_rooms", { id: roomId }, patch);
  const db = server(who.id);
  if (c.removeMember) {
    const [gone] = await db.update("media_room_members", { id: c.removeMember, room_id: roomId }, { revoked_at: now(), recognition_agreed_at: null });
    if (!gone) throw notFound("that person");
    // A second, unused link in their inbox would let them straight back in.
    await db.update("media_room_invites", { room_id: roomId, email: gone.email, claimed_at: null, revoked_at: null }, { revoked_at: now() });
    await wipeFacesIfNobodyAgrees(who.id, roomId);
  }
  if (c.revokeInvite && !(await db.update("media_room_invites", { id: c.revokeInvite, room_id: roomId }, { revoked_at: now() })).length) throw notFound("that invite");
  return roomDetail(who, roomId);
}

/** The link is returned once and never kept: only its hash is stored. */
export async function invite(who: Who, roomId: string, email: string, role: MemberRow["role"]): Promise<{ link: string }> {
  const room = await ownRoom(who, roomId);
  if (room.state === "archived") throw closed();
  if (email === who.email.toLowerCase()) throw bad("That's your own email. Use your client's.");
  const db = server(who.id);
  // The newest link is the one that works.
  await db.update("media_room_invites", { room_id: roomId, email, claimed_at: null, revoked_at: null }, { revoked_at: now() });
  // The last letter carries the role. It is inside the hash, so it cannot be changed.
  const token = randomBytes(32).toString("base64url") + (role === "viewer" ? "v" : "r");
  await db.insert("media_room_invites", [{ room_id: roomId, email, token_hash: hashInvite(token), expires_at: new Date(Date.now() + INVITE_DAYS * 86_400_000).toISOString() }]);
  return { link: `/apps/images-videos/guest?invite=${token}` };
}

export async function addVersion(who: Who, roomId: string, v: { mediaId: string; cutName: string; note: string | null }): Promise<RoomDetail> {
  await ownRoom(who, roomId);
  // Only this room's own footage. A family photo must never reach a client by a wrong id.
  const file = await who.db.get("media_files", { id: v.mediaId, room_id: roomId, trashed_at: null });
  if (!file) throw notFound("that video in this room");
  const same = await who.db.list("media_room_versions", { room_id: roomId, cut_name: v.cutName }, { order: "number", desc: true, limit: 1 });
  await who.db.insert("media_room_versions", [{ room_id: roomId, media_id: file.id, cut_name: v.cutName, note: v.note, number: (same[0]?.number ?? 0) + 1, state: "draft" }]);
  return roomDetail(who, roomId);
}

export async function setVersionState(who: Who, roomId: string, versionId: string, state: VersionRow["state"]): Promise<RoomDetail> {
  await ownRoom(who, roomId);
  if (!(await who.db.update("media_room_versions", { id: versionId, room_id: roomId }, { state })).length) throw notFound("that version");
  return roomDetail(who, roomId);
}

async function oneVersion(who: Who, roomId: string, versionId: string): Promise<VersionView> {
  const detail = (await roomDetail(who, roomId)).versionList.find((v) => v.id === versionId);
  if (!detail) throw notFound("that version");
  return detail;
}

export interface NewComment { versionId: string; atMs: number; body: string; parentId: string | null }
/** { versionId, atMs, body, parentId? } from either side of the room. */
export function readComment(raw: unknown): NewComment {
  const b = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  if (!Number.isInteger(b.atMs) || (b.atMs as number) < 0 || (b.atMs as number) > 86_400_000) throw bad("Pause where you want the note, then try again.");
  return { versionId: id(b.versionId, "that version"), atMs: b.atMs as number, body: text(b.body, 2000, "a note"), parentId: b.parentId == null ? null : id(b.parentId, "the note you're answering") };
}
async function pin(ownerId: string, roomId: string, author: { id: string; name: string }, c: NewComment, seesDrafts: boolean): Promise<void> {
  const db = server(ownerId);
  const version = await db.get("media_room_versions", { id: c.versionId, room_id: roomId });
  if (!version || (version.state === "draft" && !seesDrafts)) throw notFound("that version");
  if (c.parentId && !(await db.get("media_room_comments", { id: c.parentId, version_id: version.id }))) throw notFound("the note you're answering");
  await db.insert("media_room_comments", [{ room_id: roomId, version_id: version.id, author_user_id: author.id, author_name: author.name, at_ms: c.atMs, body: c.body, parent_id: c.parentId }]);
}

export async function ownerComment(who: Who, roomId: string, c: NewComment): Promise<VersionView> {
  await ownRoom(who, roomId);
  await pin(who.id, roomId, { id: who.id, name: who.name ?? "Your editor" }, c, true);
  return oneVersion(who, roomId, c.versionId);
}
export async function finishComment(who: Who, roomId: string, commentId: string, done: boolean): Promise<VersionView> {
  await ownRoom(who, roomId);
  const [row] = await who.db.update("media_room_comments", { id: commentId, room_id: roomId }, { resolved_at: done ? now() : null });
  if (!row) throw notFound("that note");
  return oneVersion(who, roomId, row.version_id);
}

// ----- the client's side ------------------------------------------------------------

const closed = () => new Fail(409, "room_closed", "This room has been put away, so nothing new can go in it.", { label: "Look around", action: "dismiss" });
const badInvite = () => new Fail(410, "invite_gone", "This link has run out or was already used.", { label: "Ask for a new link", action: "ask_new_invite" });
const mask = (email: string) => email.replace(/^(.)[^@]*@(.)[^.]*/, "$1…@$2…");

/** One link, one person: used up by the first claim, and only for the email it was made for. */
export async function claim(who: Pick<Who, "id" | "email" | "name">, token: string): Promise<{ roomId: string }> {
  const [row] = await across("media_room_invites", { token_hash: hashInvite(token) }, 1);
  if (!row) throw badInvite();
  // Opening your own used link again just takes you in.
  if (row.claimed_by === who.id && (await roomAccess(who, row.room_id))) return { roomId: row.room_id };
  if (row.revoked_at || row.claimed_at || Date.parse(row.expires_at) <= Date.now()) throw badInvite();
  if (row.user_id === who.id) throw new Fail(409, "own_invite", "This link is for your client. You already have the room.", { label: "Open the room", href: `/apps/images-videos/room?id=${row.room_id}` });
  if (!who.email || row.email.trim().toLowerCase() !== who.email.trim().toLowerCase()) {
    throw new Fail(403, "wrong_account", `This invite is for ${mask(row.email)}. You're signed in as someone else.`, { label: "Switch account", action: "switch_account" });
  }
  const db = server(row.user_id);
  const room = await db.get("media_rooms", { id: row.room_id });
  if (!room || room.state === "archived") throw badInvite();
  // The conditions are in the update itself, so two clicks at once cannot both win.
  const [won] = await db.update("media_room_invites", { id: row.id, claimed_at: null, revoked_at: null }, { claimed_at: now(), claimed_by: who.id });
  if (!won) throw badInvite();
  const role: MemberRow["role"] = token.endsWith("v") ? "viewer" : "reviewer";
  const before = await db.get("media_room_members", { room_id: room.id, member_user_id: who.id });
  if (before) await db.update("media_room_members", { id: before.id }, { role, email: row.email, revoked_at: null, recognition_agreed_at: null, recognition_notice_version: null });
  else await db.insert("media_room_members", [{ room_id: room.id, member_user_id: who.id, email: row.email, role }]);
  return { roomId: room.id };
}

/**
 * The preview has one person in it, so there the client page acts as the
 * invented client. With real accounts this changes nothing, ever.
 */
export async function clientSide(who: Who, roomId: string): Promise<Pick<Who, "id" | "email" | "name">> {
  if (!who.sample || !(await roomAccess({ id: SAMPLE_CLIENT }, roomId))) return who;
  return { id: SAMPLE_CLIENT, email: "nova@example.com", name: "Nova" };
}
export async function claimAs(who: Who, token: string): Promise<{ roomId: string }> {
  if (!who.sample) return claim(who, token);
  const [row] = await across("media_room_invites", { token_hash: hashInvite(token) }, 1);
  return claim({ id: SAMPLE_CLIENT, email: row?.email ?? "", name: null }, token);
}

/** A file as a client sees it: the owner's place and words are the owner's. */
async function clientFiles(ownerId: string, rows: FileRow[]): Promise<FileView[]> {
  const views = await fileViews({ id: ownerId, db: server(ownerId) }, rows);
  return views.map((v, i) => ({ ...v, place: null, caption: captionOf({ ...rows[i], place: null }, []) }));
}

/** The owner gets the same page as a preview of what their client sees. */
export async function guestRoom(who: Asker, roomId: string): Promise<GuestRoom> {
  const at = await standing(who, roomId);
  if (!at) throw notFound("that room");
  const { room, member } = at, db = server(room.user_id);
  const [all, members] = await Promise.all([contents(db, [roomId]), db.list("media_room_members", { room_id: roomId, revoked_at: null })]);
  const versions = all.versions.filter((v) => v.state !== "draft");
  const files = await clientFiles(room.user_id, forClient(all.files, all.versions)), byId = new Map(files.map((f) => [f.id, f]));
  const cuts = new Set(all.versions.map((v) => v.media_id));
  const from = all.comments.filter((c) => c.author_user_id === room.user_id && c.author_name !== "You").at(-1)?.author_name;
  return {
    id: room.id, name: room.name, from: from ?? "Your editor",
    allowUpload: room.allow_upload && room.state === "open", allowDownload: room.allow_download,
    canReview: room.state === "open" && at.as !== "viewer", recognition: member ? !!member.recognition_agreed_at : members.some((m) => m.recognition_agreed_at),
    versions: versionViews(versions, all.comments, byId, who.id).map((v) => ({
      ...v, comments: v.comments.map((c) => (c.by === "You" && !c.mine ? { ...c, by: "Your editor" } : c)),
    })),
    footage: files.filter((f) => !cuts.has(f.id)),
  };
}

export interface GuestAct {
  comment?: NewComment;
  decision?: { versionId: string; decision: "approved" | "changes"; note: string | null };
  recognition?: boolean;
}
export async function guestAct(who: Pick<Who, "id" | "email" | "name">, roomId: string, act: GuestAct): Promise<GuestRoom> {
  const at = await standing(who, roomId);
  if (!at) throw notFound("that room");
  if (!at.member) throw new Fail(403, "client_only", "Only your client can answer from this side. Write back from the room instead.", { label: "Open the room", href: `/apps/images-videos/room?id=${roomId}` });
  const { room, member } = at, db = server(room.user_id);

  // Taking consent back always works, even from a closed room or as a viewer.
  if (act.recognition !== undefined) {
    await db.update("media_room_members", { id: member.id }, act.recognition
      ? { recognition_agreed_at: now(), recognition_notice_version: RECOGNITION_NOTICE }
      : { recognition_agreed_at: null, recognition_notice_version: null });
    if (!act.recognition) await wipeFacesIfNobodyAgrees(room.user_id, roomId);
  }
  if (act.comment || act.decision) {
    if (room.state === "archived") throw closed();
    if (at.as === "viewer") throw new Fail(403, "view_only", "Your link lets you watch, not write. Ask for one that lets you answer.", { label: "Okay", action: "dismiss" });
  }
  if (act.comment) await pin(room.user_id, roomId, { id: who.id, name: who.name ?? room.name }, act.comment, false);
  if (act.decision) {
    const { versionId, decision, note } = act.decision;
    const version = await db.get("media_room_versions", { id: versionId, room_id: roomId });
    if (!version || version.state === "draft") throw notFound("that version");
    await db.insert("media_room_approvals", [{ room_id: roomId, version_id: version.id, by_user_id: who.id, decision, note }]);
    await db.update("media_room_versions", { id: version.id }, { state: decision });
  }
  return guestRoom(who, roomId);
}

/** Face data learned from a room lives only as long as somebody in it still agrees. */
export async function wipeFacesIfNobodyAgrees(ownerId: string, roomId: string): Promise<void> {
  const db = server(ownerId);
  if (await db.count("media_room_members", { room_id: roomId, revoked_at: null, recognition_agreed_at: { not: null } })) return;
  const files = await db.list("media_files", { room_id: roomId });
  if (files.length) await db.remove("media_face_signatures", { media_id: { in: files.map((f) => f.id) } });
}

/** Rooms this person was invited into (not the ones they own). */
export async function invitedRooms(who: Asker): Promise<{ id: string; name: string }[]> {
  const mine = await across("media_room_members", { member_user_id: who.id, revoked_at: null });
  if (!mine.length) return [];
  const rooms = await across("media_rooms", { id: { in: mine.map((m) => m.room_id).slice(0, 100) } });
  return rooms.map((r) => ({ id: r.id, name: r.name }));
}

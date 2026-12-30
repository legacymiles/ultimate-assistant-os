import "server-only";

// Files coming in, already sorted on the device, and one file on its own.

import type { FileDetail, FileRow, NewFile, NewPile, PileKind, PileView } from "../../types";
import type { Who } from "../access";
import { Fail, bad, id as asId, isId, notFound, text } from "../http";
import { across, repo } from "../repo";
import { roomAccess } from "../rooms";
import { fileView, receiptOf } from "../views";
import { BUCKET, readPreviews, store, type ReadPreview } from "./previews";
import { isWordKind, noteView, putWords, wordViews, type WordWish } from "./words";
import { addToPiles, backOnTable, pileViews } from "./piles";
import { nowIso, ownFile, pool, unique, type Holder } from "./common";

export const MOST_FILES = 20_000;
const PILE_KINDS: PileKind[] = ["person", "event", "meme", "cooking", "place", "screenshot", "other"];

interface ReadFile { row: Partial<FileRow> & { id: string; kind: FileRow["kind"]; source: FileRow["source"] }; duplicateOf: string | null; previews: ReadPreview[]; words: WordWish[] }

const oneOf = <T extends string>(v: unknown, of: readonly T[]): T => { const x = of.find((o) => o === v); if (!x) throw bad("One of those files didn't come through right."); return x; };
function whole(v: unknown, max: number, name: string): number | null {
  if (v === null || v === undefined) return null;
  if (typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > max) throw bad(`${name} didn't come through right.`);
  return Math.round(v);
}
export function when(v: unknown): string | null {
  if (v === null || v === undefined || v === "") return null;
  const t = typeof v === "string" && v.length <= 40 ? Date.parse(v) : NaN;
  if (Number.isNaN(t) || t < Date.UTC(1826, 0, 1) || t > Date.now() + 366 * 86_400_000) throw bad("That date doesn't look right.");
  return new Date(t).toISOString();
}
const short = (v: unknown, max: number) => (typeof v === "string" && v && v.length <= max ? v : null);

function readFile(raw: unknown): ReadFile {
  const f = (raw ?? {}) as Partial<NewFile>;
  if (!isId(f.id)) throw bad("One of those files didn't come through right.");
  const name = text(f.name, 255, "a file name"), kind = oneOf(f.kind, ["photo", "video"]);
  const mime = typeof f.mime === "string" ? f.mime.toLowerCase().split(";")[0].trim() : "";
  if (!(kind === "photo" ? /^image\/[\w.+-]{1,60}$/ : /^(video|audio)\/[\w.+-]{1,60}$|^application\/mxf$/).test(mime)) throw bad(`${name} isn't a photo or a video.`);
  const bytes = whole(f.bytes, 5 * 2 ** 40, name);
  if (!bytes) throw bad(`${name} is empty.`);
  if (f.words !== undefined && (!Array.isArray(f.words) || f.words.length > 40)) throw bad(`${name} came with too many words.`);
  return {
    row: {
      id: f.id.toLowerCase(), kind, name, mime, bytes,
      width: whole(f.width, 100_000, name), height: whole(f.height, 100_000, name), duration_ms: whole(f.durationMs, 7 * 86_400_000, name),
      taken_at: when(f.takenAt), taken_at_source: oneOf<FileRow["taken_at_source"]>(f.takenAtSource ?? "file", ["exif", "phone", "file", "typed"]),
      source: oneOf(f.source, ["phone", "upload", "room"]), device_ref: short(f.deviceRef, 300),
      phash: short(f.phash, 128), sharpness: typeof f.sharpness === "number" && Number.isFinite(f.sharpness) ? f.sharpness : null,
    },
    duplicateOf: isId(f.duplicateOf) ? f.duplicateOf.toLowerCase() : null,
    previews: readPreviews(f.previews ?? [], name),
    words: (f.words ?? []).map((w) => {
      if (!isWordKind(w?.kind)) throw bad(`A word on ${name} didn't come through right.`);
      return { label: text(w.label, 60, "a word"), kind: w.kind, confidence: typeof w.confidence === "number" && w.confidence >= 0 && w.confidence <= 1 ? w.confidence : null, source: "suggested", state: "suggested" };
    }),
  };
}

function readPile(raw: unknown): NewPile {
  const p = (raw ?? {}) as Partial<NewPile>;
  if (!isId(p.id) || !Array.isArray(p.items) || p.items.length > 500) throw bad("One of those piles didn't come through right.");
  return {
    id: p.id.toLowerCase(), kind: oneOf(p.kind, PILE_KINDS), label: text(p.label, 80, "a pile name"),
    identityId: p.identityId === null || p.identityId === undefined ? null : text(p.identityId, 100, "a person"),
    items: p.items.map((i) => ({ mediaId: asId(i?.mediaId, "one of those photos"), confidence: typeof i?.confidence === "number" ? Math.min(1, Math.max(0, i.confidence)) : 0 })),
  };
}

/**
 * Take in a batch. Every step looks at what is already there first, so the same
 * batch sent twice, or cut off halfway and sent again, ends up the same.
 */
export async function addFiles(who: Who, body: Record<string, unknown>): Promise<{ added: number; piles: PileView[] }> {
  const rawFiles = body.files ?? [], rawPiles = body.piles ?? [];
  if (!Array.isArray(rawFiles) || !Array.isArray(rawPiles)) throw bad("That didn't come through right.");
  if (rawFiles.length > 25 || rawPiles.length > 100) throw bad("Send 25 at a time.");
  const files = [...new Map(rawFiles.map(readFile).map((f) => [f.row.id, f])).values()], piles = rawPiles.map(readPile);

  const rooms = unique(rawFiles.map((f: NewFile) => f.roomId ?? null));
  if (rooms.length > 1) throw bad("Send one room's videos at a time.");
  const roomId = rooms[0] ? asId(rooms[0], "that room") : null;
  if (!roomId && who.role !== "holder") throw notFound("that room");
  if (roomId && piles.length) throw bad("A client's videos don't go in the family piles.");
  if (files.some((f) => (f.row.source === "room") !== Boolean(roomId))) throw bad("Those videos didn't say which room they belong to.");

  let home: Holder = who;
  if (roomId) {
    const access = await roomAccess(who, roomId);
    if (!access) throw notFound("that room");
    const [room] = await across("media_rooms", { id: roomId }, 1);
    if (access !== "owner" && (access !== "reviewer" || !room.allow_upload || room.state !== "open")) {
      throw new Fail(403, "no_upload", "You can watch in this room, but not add videos. Ask the person who invited you.", { label: "Back to the room", href: `/apps/images-videos/guest?room=${roomId}` });
    }
    if (access !== "owner") home = { id: room.user_id, db: repo(room.user_id, { as: "server" }) };
  }
  const db = home.db;

  // An id that is somebody else's behaves like one that does not exist.
  const ids = files.map((f) => f.row.id);
  const known = files.length ? await across("media_files", { id: { in: ids } }) : [];
  if (known.some((f) => f.user_id !== home.id || f.room_id !== roomId)) throw notFound("one of those files");
  const refs = files.flatMap((f) => (f.row.device_ref ? [f.row.device_ref] : []));
  const seen = refs.length && !roomId ? await db.list("media_files", { device_ref: { in: refs } }) : [];
  // The same phone photo sent under a new id is the one we already have.
  const alias = new Map<string, string>();
  const refHome = new Map(seen.map((f) => [f.device_ref!, f.id]));
  for (const f of files) {
    if (!f.row.device_ref) continue;
    if (roomId) { f.row.device_ref = null; continue; }
    const have = refHome.get(f.row.device_ref);
    if (have && have !== f.row.id) alias.set(f.row.id, have);
    else refHome.set(f.row.device_ref, f.row.id);
  }
  const mine = files.filter((f) => !alias.has(f.row.id)), knownIds = new Set(known.map((f) => f.id));
  const fresh = mine.filter((f) => !knownIds.has(f.row.id));
  if (fresh.length && (await db.count("media_files")) + fresh.length > MOST_FILES) {
    throw new Fail(409, "shoebox_full", `This shoebox is full. It holds ${MOST_FILES.toLocaleString("en-US")} photos and videos.`, { label: "Clear out doubles", href: "/apps/images-videos/cleanup" });
  }

  const inPile = new Set(piles.flatMap((p) => p.items.map((i) => i.mediaId)));
  const wanted = unique(fresh.flatMap((f) => (f.duplicateOf ? [alias.get(f.duplicateOf) ?? f.duplicateOf] : [])));
  const real = new Set([...ids, ...(wanted.length ? (await db.list("media_files", { id: { in: wanted }, room_id: roomId })).map((f) => f.id) : [])]);
  const now = nowIso();
  const added = await db.insertNew("media_files", fresh.map(({ row, duplicateOf }) => {
    const twin = duplicateOf && (alias.get(duplicateOf) ?? duplicateOf);
    return {
      ...row, room_id: roomId, uploaded_by: who.id,
      duplicate_of: twin && twin !== row.id && real.has(twin) ? twin : null,
      // Picking a video by hand, or adding it to a room, is the yes. Anything the sorter found waits for one.
      approved_at: roomId || (row.kind === "video" && row.source === "upload" && !inPile.has(row.id)) ? now : null,
      phone_state: row.source === "phone" && row.device_ref ? "on_phone" : "unknown",
    };
  }));

  if (mine.length) {
    const mineIds = mine.map((f) => f.row.id);
    const have = new Set((await db.list("media_previews", { media_id: { in: mineIds } })).map((p) => `${p.media_id}/${p.variant}`));
    await pool(mine.flatMap((f) => f.previews.map((p) => ({ id: f.row.id, p }))).filter(({ id, p }) => !have.has(`${id}/${p.variant}`)), async ({ id, p }) => {
      const key = `${home.id}/${id}/${p.variant}.${p.ext}`;
      await store(key, p);
      await db.insertNew("media_previews", [{ media_id: id, variant: p.variant, bucket: BUCKET, object_key: key, mime: p.mime, bytes: p.body.length, width: p.width, height: p.height }]);
    });
    if (!roomId) await putWords(home, mine.flatMap((f) => f.words.map((word) => ({ mediaId: f.row.id, word }))));
  }
  for (const p of piles) p.items = [...new Map(p.items.map((i) => [alias.get(i.mediaId) ?? i.mediaId, { ...i, mediaId: alias.get(i.mediaId) ?? i.mediaId }])).values()];
  const into = piles.length ? await addToPiles(home, piles) : [];
  return { added: added.length, piles: into.length ? await pileViews(home, into) : [] };
}

export async function fileDetail(who: Holder, id: string): Promise<FileDetail> {
  const file = await ownFile(who, id);
  const [view, words, notes, inAlbums, receipt, lines, jobs] = await Promise.all([
    fileView(who, file),
    who.db.list("media_words", { media_id: id }, { order: "created_at" }),
    who.db.list("media_notes", { media_id: id }, { order: "created_at", desc: true }),
    who.db.list("media_album_items", { media_id: id }),
    receiptOf(who, id),
    who.db.list("media_transcripts", { media_id: id }, { order: "start_ms" }),
    file.kind === "video" ? repo(who.id, { as: "server" }).list("media_jobs", { media_id: id, kind: "transcribe" }, { order: "created_at", desc: true, limit: 1 }) : [],
  ]);
  const albums = inAlbums.length ? await who.db.list("media_albums", { id: { in: inAlbums.map((a) => a.album_id) } }, { order: "name" }) : [];
  const listening = lines.length ? "done" : !jobs.length ? "none" : ({ queued: "waiting_pc", leased: "working", done: "done", failed: "failed" } as const)[jobs[0].state];
  return {
    ...view, words: wordViews(words), notes: notes.map(noteView), albums: albums.map((a) => ({ id: a.id, name: a.name })), roomId: file.room_id, receipt,
    transcript: lines.map((l) => ({ id: l.id, startMs: l.start_ms, endMs: l.end_ms, body: l.body })),
    listening: file.kind === "video" ? listening : "none",
  };
}

export async function changeFile(who: Holder, id: string, body: Record<string, unknown>): Promise<FileDetail> {
  await ownFile(who, id);
  const patch: Partial<FileRow> = {};
  if ("takenAt" in body) { patch.taken_at = when(body.takenAt); patch.taken_at_source = "typed"; }
  if ("place" in body) patch.place = body.place === null || body.place === "" ? null : text(body.place, 120, "a place");
  if ("trashed" in body) {
    if (typeof body.trashed !== "boolean") throw bad("That didn't come through right.");
    patch.trashed_at = body.trashed ? nowIso() : null;
  }
  if (!Object.keys(patch).length) throw bad("There was nothing to change.");
  await who.db.update("media_files", { id }, patch);
  if (body.trashed === false) await backOnTable(who, [id]);
  return fileDetail(who, id);
}

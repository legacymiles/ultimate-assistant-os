import "server-only";

// The drawer. An album only ever holds photos the person said yes to.

import type { AlbumDetail, AlbumItemRow, AlbumRow, AlbumView, FileRow, PileKind } from "../../types";
import { Fail, bad, id as asId, ids as asIds, notFound, text } from "../http";
import { fileViews } from "../views";
import { among, every, filesByIds, newest, unique, wordOf, type Holder } from "./common";

const PER_PAGE = 60;

export async function ownAlbum(who: Holder, id: string): Promise<AlbumRow> {
  const a = await who.db.get("media_albums", { id });
  if (!a) throw notFound("that album");
  return a;
}
export async function albumCalled(who: Holder, name: string): Promise<AlbumRow | null> {
  return (await who.db.list("media_albums", {})).find((a) => wordOf(a.name) === wordOf(name)) ?? null;
}
/** Make it, or hand back the one that already has the name. Two people tapping at once get one album. */
export async function albumNamed(who: Holder, name: string, more: Partial<AlbumRow> = {}): Promise<{ album: AlbumRow; made: boolean }> {
  const old = await albumCalled(who, name);
  if (old) return { album: old, made: false };
  try {
    const [album] = await who.db.insert("media_albums", [{ name, ...more }]);
    return { album, made: true };
  } catch (err) {
    const other = await albumCalled(who, name);
    if (other) return { album: other, made: false };
    // The id we wanted belongs to an album that was renamed since.
    if (!more.id || !(await who.db.get("media_albums", { id: more.id }))) throw err;
    return { album: (await who.db.insert("media_albums", [{ ...more, id: crypto.randomUUID(), name }]))[0], made: true };
  }
}

const shape = (a: AlbumRow, count: number, cover: AlbumView["cover"]): AlbumView => ({ id: a.id, name: a.name, kind: a.kind, identityId: a.identity_id, count, cover });

export async function albumViews(who: Holder, only?: AlbumRow[]): Promise<AlbumView[]> {
  const albums = only ?? (await who.db.list("media_albums", {}));
  if (!albums.length) return [];
  const [items, binned] = await Promise.all([
    only ? among(who.db, "media_album_items", "album_id", only.map((a) => a.id)) : every(who.db, "media_album_items"),
    who.db.list("media_files", { trashed_at: { not: null } }),
  ]);
  const gone = new Set(binned.map((f) => f.id)), by = new Map<string, AlbumItemRow[]>();
  for (const i of items) if (!gone.has(i.media_id)) (by.get(i.album_id) ?? by.set(i.album_id, []).get(i.album_id)!).push(i);
  const cover = new Map(albums.map((a) => {
    const list = by.get(a.id) ?? [];
    return [a.id, list.find((i) => i.media_id === a.cover_media_id)?.media_id ?? [...list].sort((x, y) => y.created_at.localeCompare(x.created_at))[0]?.media_id];
  }));
  const views = new Map((await fileViews(who, await filesByIds(who.db, unique([...cover.values()].flatMap((c) => c ?? []))))).map((v) => [v.id, v]));
  return [...albums].sort((a, b) => a.position - b.position || b.created_at.localeCompare(a.created_at))
    .map((a) => shape(a, by.get(a.id)?.length ?? 0, views.get(cover.get(a.id) ?? "") ?? null));
}

const mark = (f: FileRow) => Buffer.from(`${f.taken_at ?? f.created_at}|${f.id}`).toString("base64url");

/** Newest first. The cursor names the last photo shown, so new arrivals never repeat or skip one. */
export async function albumDetail(who: Holder, id: string, cursor: string | null = null): Promise<AlbumDetail> {
  const album = await ownAlbum(who, id);
  const items = await every(who.db, "media_album_items", { album_id: id });
  const files = (await filesByIds(who.db, items.map((i) => i.media_id))).filter((f) => !f.trashed_at).sort(newest);
  let from = 0;
  if (cursor) {
    const [when, last] = Buffer.from(cursor, "base64url").toString().split("|");
    if (!when || !last) throw bad("That page didn't come through right.");
    from = files.findIndex((f) => { const w = f.taken_at ?? f.created_at; return w < when || (w === when && f.id > last); });
    if (from < 0) from = files.length;
  }
  const page = files.slice(from, from + PER_PAGE), coverRow = files.find((f) => f.id === album.cover_media_id) ?? files[0];
  const views = await fileViews(who, coverRow && !page.includes(coverRow) ? [...page, coverRow] : page);
  return {
    ...shape(album, files.length, views.find((v) => v.id === coverRow?.id) ?? null),
    items: views.slice(0, page.length),
    nextCursor: from + PER_PAGE < files.length ? mark(page[page.length - 1]) : null,
  };
}

const nameTaken = (a: AlbumRow) => new Fail(409, "album_exists", `You already have an album called ${a.name}.`, { label: `Open ${a.name}`, href: `/apps/images-videos/album?id=${a.id}` });

export async function makeAlbum(who: Holder, body: Record<string, unknown>): Promise<AlbumView> {
  const { album, made } = await albumNamed(who, text(body.name, 80, "a name"), { kind: "other" as PileKind });
  if (!made) throw nameTaken(album);
  return shape(album, 0, null);
}

export async function changeAlbum(who: Holder, id: string, body: Record<string, unknown>): Promise<AlbumDetail> {
  const album = await ownAlbum(who, id), patch: Partial<AlbumRow> = {};
  if ("name" in body) {
    patch.name = text(body.name, 80, "a name");
    const other = await albumCalled(who, patch.name);
    if (other && other.id !== id) throw nameTaken(other);
  }
  if ("coverId" in body) {
    patch.cover_media_id = asId(body.coverId, "that photo");
    if (!(await who.db.get("media_album_items", { album_id: id, media_id: patch.cover_media_id }))) throw notFound("that photo in this album");
  }
  const out = "remove" in body ? asIds(body.remove) : [];
  if (!out.length && !Object.keys(patch).length) throw bad("There was nothing to change.");
  if (out.length) {
    if ((await among(who.db, "media_album_items", "media_id", out, { album_id: id })).length !== out.length) throw notFound("one of those photos in this album");
    await who.db.remove("media_album_items", { album_id: id, media_id: { in: out } });
    if (album.cover_media_id && out.includes(album.cover_media_id) && !patch.cover_media_id) patch.cover_media_id = null;
  }
  if (Object.keys(patch).length) await who.db.update("media_albums", { id }, patch);
  return albumDetail(who, id);
}

/** Only the album goes. Its photos stay, here and in Drive. */
export async function removeAlbum(who: Holder, id: string): Promise<{ ok: true }> {
  await ownAlbum(who, id);
  await who.db.remove("media_album_items", { album_id: id });
  await who.db.remove("media_albums", { id });
  return { ok: true };
}

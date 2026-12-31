import "server-only";

// Bringing old photos over from the Photos tab. The person approved these when
// they filed them, so they arrive approved, with an approval row to say so.
// Every id is worked out from the old item's id: running it again, or from a
// second device, changes nothing.

import { createHash } from "node:crypto";
import type { LegacyItem } from "../migrate/plan";
import type { AlbumRow } from "../types";
import { Fail, bad, text } from "./http";
import type { Who } from "./access";
import { accountOf } from "./access";
import { adoptOriginal } from "./drive";
import { repo } from "./repo";
import { albumNamed } from "./library/albums";
import { nowIso, pool, unique } from "./library/common";
import { MOST_FILES } from "./library/files";
import { BUCKET, KB, fromDataUrl, store } from "./library/previews";
import { kindOfWord, putWords } from "./library/words";

export type Original = "in_drive" | "needs_upload" | "not_found";
export interface LegacyResult { items: { legacyId: string; mediaId: string; isNew: boolean; original: Original }[] }

const idFrom = (user: string, what: string) => {
  const h = createHash("sha256").update(`${user}|${what}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
};
const opt = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

function read(raw: unknown): LegacyItem {
  const i = (raw ?? {}) as Partial<LegacyItem>;
  const at = Date.parse(String(i.filedAt));
  if (i.kind !== "photo" && i.kind !== "video") throw bad("One of the old photos didn't come through right.");
  if (!Number.isFinite(at) || !Number.isSafeInteger(i.bytes) || (i.bytes as number) < 0) throw bad("One of the old photos didn't come through right.");
  return {
    legacyId: text(i.legacyId, 200, "an old photo id"), name: text(i.name, 300, "a file name"), kind: i.kind, bytes: i.bytes as number,
    mime: new RegExp(`^${i.kind === "photo" ? "image" : "video"}/[\\w.+-]{1,60}$`).test(String(i.mime)) ? String(i.mime) : i.kind === "photo" ? "image/jpeg" : "video/mp4",
    filedAt: new Date(at).toISOString(),
    album: i.album ? { legacyId: text(i.album.legacyId, 200, "an album id"), name: text(i.album.name, 80, "an album name"), identityId: opt(i.album.identityId, 100) } : null,
    thumb: opt(i.thumb, 200_000), driveFileId: opt(i.driveFileId, 200), phash: opt(i.phash, 200), note: opt(i.note, 2000), localKey: i.localKey ? "here" : null,
    words: (Array.isArray(i.words) ? i.words : []).slice(0, 40).flatMap((w) => { const label = opt(w?.label, 60); return label ? [{ label, identityId: opt(w?.identityId, 100) }] : []; }),
  };
}

export async function importLegacy(who: Who, body: Record<string, unknown>): Promise<LegacyResult> {
  if (!Array.isArray(body.items) || !body.items.length || body.items.length > 25) throw bad("Send 25 at a time.");
  const items = [...new Map(body.items.map(read).map((i) => [i.legacyId, i])).values()];
  await accountOf(who);
  const db = who.db, idOf = (i: LegacyItem) => idFrom(who.id, `file|${i.legacyId}`);
  const ids = items.map(idOf), known = new Set((await db.list("media_files", { id: { in: ids } })).map((f) => f.id));
  if (known.size < items.length && (await db.count("media_files")) + items.length - known.size > MOST_FILES) {
    throw new Fail(409, "shoebox_full", `This shoebox is full. It holds ${MOST_FILES.toLocaleString("en-US")} photos and videos.`, { label: "Clear out doubles", href: "/apps/images-videos/cleanup" });
  }
  const fresh = items.filter((i) => !known.has(idOf(i)));
  await db.insertNew("media_files", fresh.map((i) => ({
    id: idOf(i), kind: i.kind, name: i.name, mime: i.mime, bytes: i.bytes, taken_at: i.filedAt, taken_at_source: "file" as const,
    source: "legacy" as const, uploaded_by: who.id, approved_at: i.filedAt, phash: i.phash, legacy_item_id: i.legacyId,
  })));

  // From here on every step looks before it writes, so a batch cut off halfway is finished by sending it again.
  const seen = new Set((await db.list("media_previews", { media_id: { in: ids }, variant: "thumb" })).map((p) => p.media_id));
  await pool(items.filter((i) => i.thumb && !seen.has(idOf(i))), async (i) => {
    const img = fromDataUrl(i.thumb, "image", 40 * KB);
    if (!img || img === "too_big") return; // no usable small picture: the page shows the file's name instead
    const key = `${who.id}/${idOf(i)}/thumb.${img.ext}`;
    await store(key, img);
    await db.insertNew("media_previews", [{ media_id: idOf(i), variant: "thumb", bucket: BUCKET, object_key: key, mime: img.mime, bytes: img.body.length, width: null, height: null }]);
  });

  // Words and album places are only written for new files: what the person has changed here since then wins.
  const people = fresh.flatMap((i) => i.words.filter((w) => w.identityId).map((w) => w.label));
  await putWords(who, fresh.flatMap((i) => i.words.map((w) => ({ mediaId: idOf(i), word: { label: w.label, kind: w.identityId ? "person" as const : kindOfWord(w.label, people), identityId: w.identityId, source: "typed" as const, state: "kept" as const } }))));
  await db.insertNew("media_notes", fresh.flatMap((i) => (i.note ? [{ id: idFrom(who.id, `note|${i.legacyId}`), media_id: idOf(i), body: i.note, source: "typed" as const }] : [])));

  const albums = await db.list("media_albums", {});
  for (const legacyId of unique(items.flatMap((i) => (i.album ? [i.album.legacyId] : [])))) {
    const inside = items.filter((i) => i.album?.legacyId === legacyId), from = inside[0].album!;
    let album: AlbumRow | undefined = albums.find((a) => a.legacy_category_id === legacyId);
    if (!album) {
      album = (await albumNamed(who, from.name, { legacy_category_id: legacyId, kind: from.identityId ? "person" : "other", identity_id: from.identityId })).album;
      albums.push(album);
    }
    const mine = inside.map(idOf), placed = new Set((await db.list("media_album_items", { media_id: { in: mine } })).map((x) => x.media_id));
    const add = mine.filter((m) => !known.has(m) && !placed.has(m));
    if (!add.length) continue;
    const [yes] = await db.insert("media_approvals", [{ album_id: album.id, media_ids: add, action: "approve", by_user_id: who.id }]);
    await db.insertNew("media_album_items", add.map((media_id) => ({ album_id: album!.id, media_id, approval_id: yes.id })));
  }

  const homes = new Set((await db.list("media_locations", { media_id: { in: ids }, role: "original", state: { neq: "superseded" } })).map((l) => l.media_id));
  const out = await pool(items, async (i) => {
    const mediaId = idOf(i);
    let original: Original = homes.has(mediaId) ? "in_drive" : i.localKey ? "needs_upload" : "not_found";
    if (!homes.has(mediaId) && i.driveFileId && (await adoptOriginal(who.id, mediaId, i.driveFileId)) === "adopted") original = "in_drive";
    return { legacyId: i.legacyId, mediaId, isNew: !known.has(mediaId), original };
  }, 6);
  return { items: out };
}

/** The counts, kept so the person can see them again and compare on another device. */
export async function saveReport(who: Who, body: Record<string, unknown>): Promise<{ inShoebox: number }> {
  const n = (k: string) => (Number.isSafeInteger(body[k]) && (body[k] as number) >= 0 ? (body[k] as number) : 0);
  await accountOf(who);
  const inShoebox = await who.db.count("media_files", { legacy_item_id: { not: null } });
  await repo(who.id, { as: "server" }).update("media_accounts", {}, { migrated_at: nowIso(), migration_report: { found: n("found"), inDrive: n("inDrive"), uploading: n("uploading"), notFound: n("notFound"), elsewhere: n("elsewhere"), inShoebox } });
  return { inShoebox };
}

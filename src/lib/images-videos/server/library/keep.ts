import "server-only";

// Keep, and Undo. Nothing leaves for Drive without going through here. Each
// step can be run twice, so a Keep cut off halfway is finished by tapping Keep
// again, and never leaves a second album or a second approval.

import { createHash } from "node:crypto";
import { reportServer } from "@/lib/site-errors/store";
import { asOccasion } from "@/lib/recall/photos/occasions";
import type { AlbumRow, AlbumView, ApprovalRow, PileRow } from "../../types";
import { Fail, bad, id as asId, notFound, text } from "../http";
import { repo } from "../repo";
import { queueOriginals } from "../drive";
import { albumNamed, albumViews, ownAlbum } from "./albums";
import { liveItems, ownPile, recountPiles, suggestedAlbum } from "./piles";
import { kindOfWord, putWords, type WordWish } from "./words";
import { among, isNamed, isNotSure, nowIso, wordOf, type Holder } from "./common";

const THINGS: Partial<Record<PileRow["kind"], string>> = { meme: "Meme", cooking: "Cooking", screenshot: "Screenshot" };

/** The word a yes puts on every photo of this pile. A date or "Not sure" is not a word worth having. */
function wordFor(p: PileRow): WordWish | null {
  const as = (label: string, kind: WordWish["kind"], source: WordWish["source"]): WordWish => ({ label, kind, source, state: "kept", identityId: p.identity_id });
  if (p.kind === "person") return as(p.label, "person", "typed");
  const thing = THINGS[p.kind];
  if (thing) return as(thing, "thing", "suggested");
  if (isNotSure(p) || /\d/.test(p.label) || p.kind === "other") return null;
  return as(asOccasion(p.label)?.label ?? p.label, p.kind === "place" ? "place" : kindOfWord(p.label) === "holiday" ? "holiday" : "event", "suggested");
}

/** Same pile, same album name, same id. That is how Undo knows Keep made the album. */
function madeId(pileId: string, name: string): string {
  const h = createHash("sha256").update(`${pileId}|${wordOf(name)}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
const sameSet = (a: string[], b: string[]) => { const s = new Set(a); return a.length === b.length && b.every((x) => s.has(x)); };

async function sendOff(who: Holder, mediaIds: string[]): Promise<void> {
  try {
    // A second Keep at the same moment can queue some of these first; the retry sees that and queues the rest.
    await queueOriginals(who.id, mediaIds).catch(() => queueOriginals(who.id, mediaIds));
  } catch (err) {
    // The yes is saved either way; keeping the pile again, or the browser, sends them later.
    await reportServer(new Error(`${mediaIds.length} kept files were not queued for Drive: ${err instanceof Error ? err.message : String(err)}`), "images-videos/keep/queue", "/api/images-videos/piles/keep").catch(() => {});
  }
}

export interface Kept { approvalId: string; album: AlbumView; count: number }

export async function keepPile(who: Holder, id: string, body: Record<string, unknown>): Promise<Kept> {
  const pile = await ownPile(who, id);
  const past = await who.db.list("media_approvals", { pile_id: id }, { order: "created_at", desc: true, limit: 1 });
  const last = past[0]?.action === "approve" && past[0].album_id ? past[0] : null;
  if (pile.state === "approved" && last) {
    // Already done. Say the same thing again, and make sure Drive heard.
    await sendOff(who, last.media_ids);
    return { approvalId: last.id, album: (await albumViews(who, [await ownAlbum(who, last.album_id!)]))[0], count: last.media_ids.length };
  }
  if (pile.state !== "open") throw notFound("that pile");
  if (!isNamed(pile)) throw new Fail(409, "needs_name", "Who is this? Give them a name first, then we'll put them away.", { label: "Who is this?", href: `/apps/images-videos/who?pile=${id}` });
  const mediaIds = (await liveItems(who, [id])).map((i) => i.media_id);
  if (!mediaIds.length) throw bad("There's nothing left in this pile to keep.");

  const unfinished = last && sameSet(last.media_ids, mediaIds) ? last : null;
  let album: AlbumRow;
  if (unfinished) album = await ownAlbum(who, unfinished.album_id!);
  else if (body.albumId !== undefined && body.albumId !== null) album = await ownAlbum(who, asId(body.albumId, "that album"));
  else {
    const known = body.newAlbum === undefined || body.newAlbum === null ? await suggestedAlbum(who, pile) : null;
    const name = body.newAlbum === undefined || body.newAlbum === null ? pile.label : text(body.newAlbum, 80, "an album name");
    album = known ? await ownAlbum(who, known) : (await albumNamed(who, name, { id: madeId(id, name), kind: pile.kind, identity_id: pile.identity_id })).album;
  }
  const approval: ApprovalRow = unfinished ?? (await who.db.insert("media_approvals", [{ pile_id: id, album_id: album.id, media_ids: mediaIds, action: "approve", by_user_id: who.id }]))[0];

  await who.db.insertNew("media_album_items", mediaIds.map((media_id) => ({ album_id: album.id, media_id, approval_id: approval.id })));
  const word = wordFor(pile);
  if (word) await putWords(who, mediaIds.map((mediaId) => ({ mediaId, word })));
  await who.db.update("media_files", { id: { in: mediaIds }, approved_at: null }, { approved_at: nowIso() });
  await who.db.update("media_piles", { id }, { state: "approved", suggested_album_id: album.id, count: mediaIds.length });
  await sendOff(who, mediaIds);
  return { approvalId: approval.id, album: (await albumViews(who, [album]))[0], count: mediaIds.length };
}

/** Put everything back on the table, except what already reached Drive: that leaves the album and stays safe. */
export async function undoKeep(who: Holder, id: string): Promise<{ ok: true }> {
  const yes = await who.db.get("media_approvals", { id });
  if (!yes || yes.action !== "approve") throw notFound("that Keep");
  const later = (await who.db.list("media_approvals", yes.pile_id ? { pile_id: yes.pile_id } : { album_id: yes.album_id })).filter((a) => a.created_at >= yes.created_at && a.id !== yes.id);
  const mine = new Set(yes.media_ids);
  if (later.some((a) => a.action === "undo" && a.media_ids.some((m) => mine.has(m)))) return { ok: true };

  const server = repo(who.id, { as: "server" }), ids = yes.media_ids;
  const [homes, uploads] = await Promise.all([
    among(who.db, "media_locations", "media_id", ids, { role: "original", state: { neq: "superseded" } }),
    among(server, "media_upload_sessions", "media_id", ids),
  ]);
  const inDrive = new Set([...homes.map((l) => l.media_id), ...uploads.filter((u) => u.state === "finishing" || u.state === "done").map((u) => u.media_id)]);
  const back = ids.filter((m) => !inDrive.has(m));

  if (back.length) {
    await server.remove("media_jobs", { media_id: { in: back }, kind: "transit_to_drive", state: "queued" });
    const sending = uploads.filter((u) => !inDrive.has(u.media_id) && (u.state === "open" || u.state === "paused")).map((u) => u.id);
    if (sending.length) await server.update("media_upload_sessions", { id: { in: sending } }, { state: "failed", last_error: "You took this one back, so we stopped sending it." });
  }
  if (yes.album_id) {
    const sameKeep = [yes.id, ...later.filter((a) => a.action === "approve").map((a) => a.id)];
    await who.db.remove("media_album_items", { album_id: yes.album_id, media_id: { in: ids }, approval_id: { in: sameKeep } });
  }
  const pile = yes.pile_id ? await who.db.get("media_piles", { id: yes.pile_id }) : null;
  const word = pile && wordFor(pile);
  if (word && word.source === "suggested") {
    // Only the words this Keep added itself; anything typed or already there stays.
    const added = (await among(who.db, "media_words", "media_id", ids, { word: wordOf(word.label), kind: word.kind, source: "suggested", state: "kept" })).filter((w) => w.created_at >= yes.created_at);
    if (added.length) await who.db.remove("media_words", { id: { in: added.map((w) => w.id) } });
  }
  if (back.length) {
    await who.db.update("media_files", { id: { in: back } }, { approved_at: null });
    if (pile) {
      await who.db.upsert("media_pile_items", back.map((media_id) => ({ pile_id: pile.id, media_id, removed_at: null })));
      await who.db.update("media_piles", { id: pile.id }, { state: "open" });
    }
  }
  if (pile && inDrive.size) await who.db.remove("media_pile_items", { pile_id: pile.id, media_id: { in: [...inDrive] } });
  if (pile) await recountPiles(who, [pile.id]);
  let albumId = yes.album_id;
  if (yes.album_id && pile) {
    const album = await who.db.get("media_albums", { id: yes.album_id });
    if (album && album.id === madeId(pile.id, album.name) && !(await who.db.count("media_album_items", { album_id: album.id }))) {
      await who.db.update("media_piles", { suggested_album_id: album.id }, { suggested_album_id: null });
      await who.db.remove("media_albums", { id: album.id });
      albumId = null;
    }
  }
  // Written last: until this row exists, tapping Undo again finishes the job.
  await who.db.insert("media_approvals", [{ pile_id: yes.pile_id, album_id: albumId, media_ids: ids, action: "undo", by_user_id: who.id }]);
  return { ok: true };
}

import "server-only";

// Words and notes on one photo. A word taken off stays behind as a marker, so
// nothing ever suggests it again.

import { OCCASIONS } from "@/lib/recall/photos/occasions";
import { MORE_HOLIDAYS, isHoliday } from "../../search/dates";
import { holds, keys } from "../../search/text";
import type { NoteRow, NoteView, WordKind, WordRow, WordView } from "../../types";
import { Fail, bad, id as asId, notFound, text } from "../http";
import { fromDataUrl, KB, store, unstore } from "./previews";
import { among, isNamed, nowIso, ownFile, unique, wordOf, type Holder } from "./common";

const KINDS: WordKind[] = ["person", "event", "holiday", "place", "thing"];
const DAYS = [...OCCASIONS, ...MORE_HOLIDAYS];
const PLACES = new Set(["beach", "park", "church", "restaurant", "school"]);
const THINGS = new Set(["pets", "basketball", "football", "baseball", "soccer"]);

export const isWordKind = (v: unknown): v is WordKind => KINDS.includes(v as WordKind);
export const wordViews = (rows: WordRow[]): WordView[] =>
  rows.flatMap((w) => (w.state === "removed" ? [] : [{ id: w.id, label: w.label, kind: w.kind, source: w.source, state: w.state }]));
export const noteView = (n: NoteRow): NoteView =>
  ({ id: n.id, body: n.body, source: n.source, audio: n.audio_key ? `/api/images-videos/preview/${n.media_id}/note-${n.id}` : null, at: n.created_at });

/** What sort of word this is, when nobody said. */
export function kindOfWord(label: string, people: string[] = []): WordKind {
  const phrase = keys(label).join(" ");
  if (people.some((p) => keys(p).join(" ") === phrase)) return "person";
  const day = DAYS.find((o) => [o.label, o.id, ...(o.also ?? [])].some((f) => keys(f).join(" ") === phrase));
  if (!day) return "thing";
  return isHoliday(day.id) ? "holiday" : PLACES.has(day.id) ? "place" : THINGS.has(day.id) ? "thing" : "event";
}

/** Everyone who has an album or a named pile. */
export async function knownPeople(who: Holder): Promise<string[]> {
  const [albums, piles] = await Promise.all([who.db.list("media_albums", { kind: "person" }), who.db.list("media_piles", { kind: "person" })]);
  return unique([...albums.map((a) => a.name), ...piles.filter(isNamed).map((p) => p.label)]);
}

export interface WordWish { label: string; kind: WordKind; identityId?: string | null; confidence?: number | null; source: WordRow["source"]; state: "suggested" | "kept" }

/**
 * Put words on many photos at once. A suggestion never touches a word that is
 * already there in any state; the person's own word brings a removed one back.
 */
export async function putWords(who: Holder, wishes: { mediaId: string; word: WordWish }[]): Promise<void> {
  if (!wishes.length) return;
  const have = await among(who.db, "media_words", "media_id", unique(wishes.map((w) => w.mediaId)));
  const at = new Map(have.map((w) => [`${w.media_id}|${w.kind}|${w.word}`, w]));
  const fresh = new Map<string, Partial<WordRow>>();
  const revive = new Map<string, { patch: Partial<WordRow>; ids: string[] }>();
  for (const { mediaId, word } of wishes) {
    const w = wordOf(word.label), key = `${mediaId}|${word.kind}|${w}`, old = at.get(key);
    if (!w) continue;
    if (!old) {
      fresh.set(key, { media_id: mediaId, word: w, label: word.label.trim(), kind: word.kind, source: word.source, state: word.state, identity_id: word.identityId ?? null, confidence: word.confidence ?? null });
    } else if (word.state === "kept" && (old.state !== "kept" || (word.identityId && old.identity_id !== word.identityId))) {
      const patch = { state: "kept" as const, source: word.source, label: word.label.trim(), identity_id: word.identityId ?? old.identity_id };
      const k = JSON.stringify(patch);
      (revive.get(k) ?? revive.set(k, { patch, ids: [] }).get(k)!).ids.push(old.id);
    }
  }
  await who.db.insert("media_words", [...fresh.values()]);
  for (const { patch, ids } of revive.values()) await who.db.update("media_words", { id: { in: ids } }, patch);
}

/** Take a person's word off these photos, and remember that it was wrong. */
export async function dropPerson(who: Holder, mediaIds: string[], label: string, identityId: string | null): Promise<void> {
  const rows = await among(who.db, "media_words", "media_id", mediaIds, { kind: "person" });
  const wrong = rows.filter((w) => w.word === wordOf(label) || (identityId && w.identity_id === identityId));
  if (wrong.length) await who.db.update("media_words", { id: { in: wrong.map((w) => w.id) } }, { state: "removed" });
  const had = new Set(wrong.map((w) => w.media_id));
  await who.db.insert("media_words", mediaIds.filter((m) => !had.has(m)).map((media_id) => ({ media_id, word: wordOf(label), label, kind: "person" as const, source: "suggested" as const, state: "removed" as const, identity_id: identityId })));
}

const wordsOf = async (who: Holder, mediaId: string) => wordViews(await who.db.list("media_words", { media_id: mediaId }, { order: "created_at" }));

export async function addWord(who: Holder, mediaId: string, body: Record<string, unknown>): Promise<WordView[]> {
  await ownFile(who, mediaId);
  const label = text(body.label, 60, "a word"), word = wordOf(label), source = body.source ?? "typed";
  if (source !== "typed" && source !== "spoken" && source !== "suggested") throw bad("That word didn't come through right.");
  if (body.kind !== undefined && !isWordKind(body.kind)) throw bad("That word didn't come through right.");
  const same = await who.db.list("media_words", { media_id: mediaId, word });
  // Saying yes to a suggestion keeps its kind instead of adding a twin.
  const kind = (body.kind as WordKind | undefined) ?? (same.find((w) => w.state !== "removed") ?? same[0])?.kind ?? kindOfWord(label, await knownPeople(who));
  await putWords(who, [{ mediaId, word: { label, kind, source, state: source === "suggested" ? "suggested" : "kept" } }]);
  return wordsOf(who, mediaId);
}

export async function removeWord(who: Holder, mediaId: string, wordId: string): Promise<WordView[]> {
  await ownFile(who, mediaId);
  const [gone] = await who.db.update("media_words", { id: asId(wordId, "that word"), media_id: mediaId }, { state: "removed" });
  if (!gone) throw notFound("that word");
  return wordsOf(who, mediaId);
}

const notesOf = async (who: Holder, mediaId: string) => (await who.db.list("media_notes", { media_id: mediaId }, { order: "created_at", desc: true })).map(noteView);

export async function addNote(who: Holder, mediaId: string, body: Record<string, unknown>): Promise<NoteView[]> {
  await ownFile(who, mediaId);
  const source = body.source ?? "typed";
  if (source !== "typed" && source !== "spoken") throw bad("That note didn't come through right.");
  let audio = null;
  if (body.audioDataUrl !== undefined && body.audioDataUrl !== null) {
    audio = fromDataUrl(body.audioDataUrl, "audio", 600 * KB);
    if (audio === "too_big") throw new Fail(413, "note_too_long", "Keep a voice note under a minute.", { label: "Record it again", action: "retry" });
    if (!audio) throw bad("That recording didn't come through right.");
  }
  // A phone that can record but not write words down still gets to leave a note.
  const said = audio && !String(body.body ?? "").trim() ? "Voice note" : text(body.body, 2000, "a note");
  // A second tap on Save, or a retry after a dropped line, is the same note.
  const [last] = await who.db.list("media_notes", { media_id: mediaId, body: said }, { order: "created_at", desc: true, limit: 1 });
  if (!audio && last && Date.now() - Date.parse(last.created_at) < 60_000) return notesOf(who, mediaId);

  const id = crypto.randomUUID(), key = audio ? `${who.id}/${mediaId}/note-${id}.${audio.ext}` : null;
  if (audio && key) await store(key, audio);
  await who.db.insert("media_notes", [{ id, media_id: mediaId, body: said, source, audio_key: key, created_at: nowIso() }]);

  // "This was at the cookout with Mama" offers both words. Offers only.
  const people = await knownPeople(who);
  const heard: WordWish[] = [
    ...people.filter((p) => holds(said, keys(p))).map((label) => ({ label, kind: "person" as const, source: "suggested" as const, state: "suggested" as const })),
    ...DAYS.filter((o) => [o.label, o.id.replace(/-/g, " ")].some((f) => holds(said, keys(f)))).map((o) => ({ label: o.label, kind: kindOfWord(o.label), source: "suggested" as const, state: "suggested" as const })),
  ];
  await putWords(who, heard.map((word) => ({ mediaId, word })));
  return notesOf(who, mediaId);
}

export async function removeNote(who: Holder, mediaId: string, noteId: string): Promise<NoteView[]> {
  await ownFile(who, mediaId);
  const note = await who.db.get("media_notes", { id: asId(noteId, "that note"), media_id: mediaId });
  if (!note) throw notFound("that note");
  await who.db.remove("media_notes", { id: note.id });
  if (note.audio_key) await unstore(note.audio_key);
  return notesOf(who, mediaId);
}

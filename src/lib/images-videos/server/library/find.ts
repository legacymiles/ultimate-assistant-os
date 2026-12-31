import "server-only";

// "Brandy at Christmas." Every part of the question must be true of a photo,
// each part can be true in several ways (a word, a note, a date, a place, a
// line somebody says), and every result says which one it was.

import type { AlbumRow, FileRow, FindHit, FindResult, PileRow, RoomRow } from "../../types";
import { corrected, readQuestion, type Lexicon, type Term } from "../../search/query";
import { holds, keys } from "../../search/text";
import type { Clock } from "../../search/dates";
import { text } from "../http";
import type { Where } from "../repo";
import { fileViews } from "../views";
import { among, every, filesByIds, isNamed, newest, pool, unique, type Holder } from "./common";

export const MOST_HITS = 300;

interface Reason { why: string; rank: number; atMs?: number; line?: string }
type Matches = Map<string, Reason>;
interface Shelf {
  who: Holder; clock: Clock; albums: AlbumRow[]; piles: PileRow[]; rooms: RoomRow[]; binned: Set<string>; roomOf: Map<string, string>;
  /** Rows already fetched for one part of the question, so they are not fetched twice. */
  rows: Map<string, FileRow>;
}

const at = (ms: number) => `${Math.floor(ms / 60_000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;
const clip = (s: string) => (s.length > 90 ? `${s.slice(0, 87).trimEnd()}...` : s);
const day = (iso: string, tz: number) => new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(new Date(Date.parse(iso) - tz * 60_000));

/** Everything that makes one part of the question true, best reason first. */
async function matching(t: Term, s: Shelf): Promise<Matches> {
  const out: Matches = new Map(), { db } = s.who;
  const say = (id: string, r: Reason) => {
    const old = out.get(id);
    if (!old || r.rank < old.rank) out.set(id, { ...r, atMs: r.atMs ?? old?.atMs, line: r.line ?? old?.line });
    else if (r.atMs !== undefined && (old.atMs === undefined || r.atMs < old.atMs)) Object.assign(old, { atMs: r.atMs, line: r.line });
  };
  const fits = (text: string | null, loose = false) => Boolean(text) && t.phrases.some((p) => holds(text!, p, loose));
  const jobs: Promise<unknown>[] = [], no = new Set<string>();

  if (t.needles.length) {
    const has = { has: t.needles };
    const albums = s.albums.filter((a) => fits(a.name)), piles = s.piles.filter((p) => fits(p.label) || t.phrases.some((x) => x.length === 1 && keys(p.kind)[0] === x[0] && p.kind !== "person" && p.kind !== "event" && p.kind !== "place" && p.kind !== "other"));
    jobs.push(
      every(db, "media_words", { word: has }).then((rows) => {
        for (const w of rows) {
          if (!fits(w.word)) continue;
          if (w.state === "removed") { no.add(w.media_id); continue; }
          // A guessed face is not somebody until a person says so.
          if (w.kind === "person") { if (w.state === "kept") say(w.media_id, { why: `${w.label} is in it`, rank: 0 }); }
          else say(w.media_id, w.state === "kept" ? { why: `it says "${w.label}"`, rank: 1 } : { why: `it looks like "${w.label}"`, rank: 5 });
        }
      }),
      every(db, "media_notes", { body: has }).then((rows) => { for (const n of rows) if (fits(n.body, t.kind !== "person")) say(n.media_id, { why: `the note says "${clip(n.body)}"`, rank: 2 }); }),
      every(db, "media_transcripts", { body: has }).then((rows) => { for (const l of rows) if (fits(l.body, t.kind !== "person")) say(l.media_id, { why: `someone says "${clip(l.body)}" at ${at(l.start_ms)}`, rank: 3, atMs: l.start_ms, line: l.body }); }),
      every(db, "media_files", { place: has }).then((rows) => { for (const f of rows) if (fits(f.place)) { s.rows.set(f.id, f); say(f.id, { why: `it was at ${f.place}`, rank: 2 }); } }),
      every(db, "media_files", { name: has }).then((rows) => { for (const f of rows) if (fits(f.name.replace(/\.\w+$/, ""))) { s.rows.set(f.id, f); say(f.id, { why: `the file is called ${f.name}`, rank: 6 }); } }),
      among(db, "media_album_items", "album_id", albums.map((a) => a.id)).then((rows) => { const name = new Map(albums.map((a) => [a.id, a.name])); for (const i of rows) say(i.media_id, { why: `it's in the album ${name.get(i.album_id)}`, rank: 4 }); }),
      among(db, "media_pile_items", "pile_id", piles.map((p) => p.id), { removed_at: null }).then((rows) => { const name = new Map(piles.map((p) => [p.id, p.label])); for (const i of rows) say(i.media_id, { why: `it's in the pile ${name.get(i.pile_id)}`, rank: 4 }); }),
    );
  }
  if (t.spans) {
    const first = await db.list("media_files", { taken_at: { not: null } }, { order: "taken_at", limit: 1 });
    const spans = first.length ? t.spans(new Date(first[0].taken_at!).getUTCFullYear()) : [];
    jobs.push(pool(spans, async ([from, to]) => {
      for (const f of await every(db, "media_files", { taken_at: { between: [new Date(from).toISOString(), new Date(to).toISOString()] } } as Where<FileRow>)) {
        s.rows.set(f.id, f);
        say(f.id, { why: `it was taken ${day(f.taken_at!, s.clock.tz)}`, rank: 2 });
      }
    }));
  }
  await Promise.all(jobs);
  // "Not Brandy" beats an album or a date, but not a note that names her.
  for (const id of no) if (out.has(id) && ![0, 1, 3].includes(out.get(id)!.rank) && !out.get(id)!.why.startsWith("the note")) out.delete(id);
  if (t.rooms.length) {
    const name = new Map(s.rooms.map((r) => [r.id, r.name]));
    for (const [id, room] of s.roomOf) if (t.rooms.includes(room)) say(id, { why: `it's in ${name.get(room)}'s room`, rank: 1 });
  }
  return out;
}

async function lexicon(who: Holder): Promise<{ albums: AlbumRow[]; piles: PileRow[]; rooms: RoomRow[]; lex: Lexicon }> {
  const [albums, piles, rooms] = await Promise.all([who.db.list("media_albums", {}), who.db.list("media_piles", { state: "open" }), who.db.list("media_rooms", {})]);
  return {
    albums, piles, rooms,
    lex: {
      people: unique([...albums.filter((a) => a.kind === "person").map((a) => a.name), ...piles.filter((p) => p.kind === "person" && isNamed(p)).map((p) => p.label)]),
      albums: albums.filter((a) => a.kind !== "person").map((a) => a.name),
      rooms: rooms.map((r) => ({ id: r.id, name: r.name })),
    },
  };
}

export async function find(who: Holder, params: URLSearchParams, now = new Date()): Promise<FindResult & { total: number }> {
  const asked = (params.get("q") ?? "").trim();
  if (!asked) return { q: "", chips: [], hits: [], nearest: [], total: 0 };
  const q = text(asked, 200, "a question");
  const drop = new Set((params.get("drop") ?? "").split(",").filter(Boolean).slice(0, 50));
  const tz = Number(params.get("tz") ?? 0), clock: Clock = { now, tz: Number.isFinite(tz) && Math.abs(tz) <= 900 ? tz : 0 };

  const [{ albums, piles, rooms, lex }, binned, footage] = await Promise.all([
    lexicon(who),
    every(who.db, "media_files", { trashed_at: { not: null } }),
    every(who.db, "media_files", { room_id: { not: null } }),
  ]);
  const shelf: Shelf = { who, clock, albums, piles, rooms, binned: new Set(binned.map((f) => f.id)), roomOf: new Map(footage.map((f) => [f.id, f.room_id!])), rows: new Map(footage.map((f) => [f.id, f])) };

  const terms = readQuestion(q, lex, clock);
  const sets = await Promise.all(terms.map((t) => (t.kind === "type" ? null : matching(t, shelf))));
  const family = (m: Matches) => [...m.keys()].filter((id) => !shelf.binned.has(id) && !shelf.roomOf.has(id)).length;

  // A word the family has nowhere: half a client's name, or a slip of the thumb.
  const lost = terms.flatMap((t, i) => (sets[i] && (t.kind === "word" || t.kind === "person") && !t.rooms.length && !family(sets[i]!) ? [i] : []));
  if (lost.length) {
    const typed = (await every(who.db, "media_words", { kind: "person", state: "kept" })).map((w) => w.label);
    const names = unique([...lex.people, ...typed]);
    for (const i of lost) {
      const better: Term | null = terms[i].maybeRooms.length ? { ...terms[i], rooms: terms[i].maybeRooms } : corrected(terms[i], names, clock);
      if (better) { terms[i] = better; sets[i] = await matching(better, shelf); }
    }
  }

  // Client footage only shows when the question names that client.
  const opened = new Set(terms.filter((t) => !drop.has(t.id)).flatMap((t) => t.rooms));
  const visible = (id: string) => !shelf.binned.has(id) && (!shelf.roomOf.has(id) || opened.has(shelf.roomOf.get(id)!));
  const kindCount = async (kind: "photo" | "video") => {
    const [all, inBin] = [await who.db.count("media_files", { kind, room_id: null, trashed_at: null }), footage.filter((f) => f.kind === kind && !f.trashed_at && opened.has(f.room_id!)).length];
    return all + inBin;
  };
  const chips = await Promise.all(terms.map(async (t, i) => ({ id: t.id, label: t.label, count: sets[i] ? [...sets[i]!.keys()].filter(visible).length : await kindCount(t.mediaKind!) })));

  const live = terms.map((t, i) => ({ t, set: sets[i], chip: chips[i] })).filter(({ t }) => !drop.has(t.id));
  const kind = live.find(({ t }) => t.mediaKind)?.t.mediaKind;
  const parts = live.flatMap(({ set }) => (set ? [set] : [])).sort((a, b) => a.size - b.size);
  let rows: FileRow[];
  if (parts.length) {
    const ids = [...parts[0].keys()].filter((id) => visible(id) && parts.every((p) => p.has(id)));
    const missing = ids.filter((id) => !shelf.rows.has(id));
    for (const f of await filesByIds(who.db, missing)) shelf.rows.set(f.id, f);
    rows = ids.flatMap((id) => shelf.rows.get(id) ?? []);
  } else {
    // Only "videos", or nothing left to narrow by: the newest ones.
    rows = await every(who.db, "media_files", { room_id: null, trashed_at: null, ...(kind ? { kind } : {}) });
  }
  if (kind) rows = rows.filter((f) => f.kind === kind);
  rows.sort(newest);

  const shown = rows.slice(0, MOST_HITS), views = await fileViews(who, shown);
  const hits: FindHit[] = views.map((file) => {
    const reasons = live.flatMap(({ set }) => set?.get(file.id) ?? []), spoken = reasons.find((r) => r.atMs !== undefined);
    const why = unique(reasons.map((r) => r.why)).join(", and ") || (kind === "video" ? "it's a video" : "one of your newest");
    return { file, why: `${why[0].toUpperCase()}${why.slice(1)}.`, atMs: spoken?.atMs ?? null, line: spoken?.line ?? null };
  });
  // Nothing in the family photos, but a client's video has it: say whose, and asking with their name shows it.
  const inRooms = hits.length || !parts.length ? [] : rooms.filter((r) => !opened.has(r.id)).flatMap((r) => {
    const count = [...parts[0].keys()].filter((id) => shelf.roomOf.get(id) === r.id && !shelf.binned.has(id) && parts.every((p) => p.has(id)) && (!kind || shelf.rows.get(id)?.kind === kind)).length;
    return count ? [{ label: `${r.name} ${q}`, count }] : [];
  });
  return {
    q, chips: chips.filter((c) => !drop.has(c.id)), hits,
    nearest: hits.length ? [] : [...inRooms, ...live.map(({ chip }) => ({ label: chip.label, count: chip.count })).sort((a, b) => b.count - a.count)],
    total: rows.length,
  };
}

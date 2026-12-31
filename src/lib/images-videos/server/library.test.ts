import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { FileRow, NewFile, NewPile } from "../types";
import type { Who } from "./access";
import { SAMPLE_USER } from "./access";
import { repo, sampleDb, setSampleDb } from "./repo";
import {
  addFiles, addNote, addWord, albumDetail, albumViews, changeAlbum, changeFile, changePile, fileDetail, find, keepPile, makeAlbum,
  pileDetail, pileViews, previewResponse, removeAlbum, removeWord, undoKeep,
} from "./library";
import { GET as findRoute } from "@/app/api/images-videos/find/route";
import { GET as previewRoute } from "@/app/api/images-videos/preview/[id]/[variant]/route";
import { POST as filesRoute } from "@/app/api/images-videos/files/route";
import { PATCH as pileRoute } from "@/app/api/images-videos/piles/[id]/route";

const dir = mkdtempSync(path.join(tmpdir(), "iv-library-")), before = process.env.IMAGES_VIDEOS_DATA_DIR;
beforeAll(() => { process.env.IMAGES_VIDEOS_DATA_DIR = dir; });
afterAll(() => { if (before === undefined) delete process.env.IMAGES_VIDEOS_DATA_DIR; else process.env.IMAGES_VIDEOS_DATA_DIR = before; rmSync(dir, { recursive: true, force: true }); });

const uid = (g: number, n: number) => `${String(g).padStart(8, "0")}-0000-4000-8000-${String(n).padStart(12, "0")}`;
const F = (n: number) => uid(1, n), P = (n: number) => uid(2, n);
const person = (id: string): Who => ({ id, email: `${id}@example.com`, name: null, role: "holder", hubOwner: false, sample: true, db: repo(id) });
const me = person(SAMPLE_USER), other = person(uid(0, 7));
const jpeg = (kb: number) => { const b = Buffer.alloc(kb * 1024, 7); b.set([0xff, 0xd8, 0xff, 0xe0]); return `data:image/jpeg;base64,${b.toString("base64")}`; };
const file = (n: number, more: Partial<NewFile> = {}): NewFile => ({
  id: F(n), kind: "photo", name: `IMG_${n}.jpg`, mime: "image/jpeg", bytes: 1000 + n, width: 100, height: 100, durationMs: null, takenAt: "2025-03-05T12:00:00.000Z", takenAtSource: "exif",
  phash: null, sharpness: null, duplicateOf: null, source: "phone", deviceRef: `ref-${n}`, previews: [{ variant: "thumb", dataUrl: jpeg(2), width: 100, height: 100 }], words: [], ...more,
});
const pile = (n: number, label: string, files: number[], more: Partial<NewPile> = {}): NewPile => ({ id: P(n), kind: "person", label, identityId: null, items: files.map((f) => ({ mediaId: F(f), confidence: 0.9 })), ...more });
const send = (who: Who, files: NewFile[], piles: NewPile[] = []) => addFiles(who, { files, piles });
const code = (p: Promise<unknown>) => p.then(() => "ok", (e) => e.status as number);
const snapshot = async () => { const d = await sampleDb(); return Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v.length])); };
const names = (r: { hits: { file: { name: string } }[] }) => r.hits.map((h) => h.file.name).sort();
const ask = (q: string, more: Record<string, string> = {}, who = me) => find(who, new URLSearchParams({ q, ...more }), new Date("2026-12-30T12:00:00Z"));

beforeEach(() => setSampleDb({}));

describe("taking files in", () => {
  it("adds nothing twice when the same batch is sent again", async () => {
    const files = [file(1, { words: [{ label: "Beach", kind: "place", confidence: 0.8 }] }), file(2)], piles = [pile(1, "Woman 1", [1, 2])];
    const first = await send(me, files, piles), was = await snapshot();
    expect(first).toMatchObject({ added: 2, piles: [{ label: "Woman 1", count: 2, named: false }] });
    expect((await send(me, files, piles)).added).toBe(0);
    expect(await snapshot()).toEqual(was);
  });

  it("finishes a batch that was cut off after the files were written", async () => {
    await send(me, [file(1)]);
    const db = await sampleDb();
    db.media_previews = [];
    await send(me, [file(1)], [pile(1, "Woman 1", [1])]);
    expect(db.media_previews).toHaveLength(1);
    expect((await pileViews(me))[0].count).toBe(1);
  });

  it("knows a phone photo sent again under a new id", async () => {
    await send(me, [file(1)]);
    const r = await send(me, [file(2, { deviceRef: "ref-1" })], [pile(1, "Woman 1", [2])]);
    expect(r.added).toBe(0);
    expect((await pileDetail(me, P(1))).items.map((i) => i.id)).toEqual([F(1)]);
  });

  it("adds to the pile already on the table, but never guesses that two strangers are one", async () => {
    await send(me, [file(1), file(2)], [pile(1, "Christmas", [1], { kind: "event" }), pile(2, "Woman 1", [2])]);
    const next = [file(3), file(4)], piles = [pile(3, "christmas", [3], { kind: "event" }), pile(4, "Woman 1", [4])];
    const r = await send(me, next, piles);
    expect(r.piles.map((p) => [p.id, p.label, p.count]).sort()).toEqual([[P(1), "Christmas", 2], [P(4), "Woman 2", 1]].sort());
    await send(me, next, piles);
    expect((await pileViews(me)).map((p) => p.count).sort()).toEqual([1, 1, 2]);
    // Put away since: the next one starts afresh.
    await keepPile(me, P(1), {});
    await send(me, [file(5)], [pile(3, "Christmas", [5], { kind: "event" })]);
    expect((await pileDetail(me, P(3))).items.map((i) => i.id)).toEqual([F(5)]);
  });

  it("goes by the bytes of a preview, not its label, and keeps to the budget", async () => {
    const png = `data:image/jpeg;base64,${Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.alloc(100)]).toString("base64")}`;
    expect(await code(send(me, [file(1, { previews: [{ variant: "thumb", dataUrl: png, width: 1, height: 1 }] })]))).toBe(400);
    expect(await code(send(me, [file(1, { previews: [{ variant: "thumb", dataUrl: jpeg(41), width: 1, height: 1 }] })]))).toBe(413);
    const video = (a: number, b: number) => file(1, { kind: "video", mime: "video/mp4", previews: [{ variant: "poster", dataUrl: jpeg(a), width: 1, height: 1 }, { variant: "strip", dataUrl: jpeg(b), width: 1, height: 1 }] });
    expect(await code(send(me, [video(70, 60)]))).toBe(413);
    expect(await me.db.count("media_files")).toBe(0);
    expect(await code(send(me, [video(60, 60)]))).toBe("ok");
  });

  it("waits for a yes on sorted photos, but not on a video picked by hand", async () => {
    const vid = (n: number) => file(n, { kind: "video", mime: "video/mp4", source: "upload", deviceRef: null });
    await send(me, [file(1), vid(2), vid(3)], [pile(1, "Lake", [1, 3], { kind: "event" })]);
    const ok = new Map((await me.db.list("media_files")).map((f) => [f.id, Boolean(f.approved_at)]));
    expect([ok.get(F(1)), ok.get(F(2)), ok.get(F(3))]).toEqual([false, true, false]);
  });

  it("stops at the cap in plain words", async () => {
    await send(me, [file(1)]);
    const db = await sampleDb(), one = db.media_files[0];
    db.media_files = Array.from({ length: 20_000 }, (_, i) => ({ ...one, id: uid(3, i), device_ref: null }));
    await expect(send(me, [file(2)])).rejects.toMatchObject({ status: 409, code: "shoebox_full" });
  });
});

describe("another account", () => {
  it("sees nothing and can change nothing", async () => {
    await send(me, [file(1, { words: [{ label: "Beach", kind: "place", confidence: 1 }] }), file(2)], [pile(1, "Brandy", [1, 2])]);
    const kept = await keepPile(me, P(1), {}), was = JSON.stringify(await sampleDb());
    const word = (await fileDetail(me, F(1))).words[0].id;
    expect(await pileViews(other)).toEqual([]);
    expect(await albumViews(other)).toEqual([]);
    expect((await ask("Brandy", {}, other)).hits).toEqual([]);
    const tries = [
      fileDetail(other, F(1)), changeFile(other, F(1), { trashed: true }), addWord(other, F(1), { label: "x" }), removeWord(other, F(1), word), addNote(other, F(1), { body: "x" }),
      pileDetail(other, P(1)), changePile(other, P(1), { label: "Mine" }), keepPile(other, P(1), {}), undoKeep(other, kept.approvalId),
      albumDetail(other, kept.album.id), changeAlbum(other, kept.album.id, { name: "Mine" }), removeAlbum(other, kept.album.id), previewResponse(other, F(1), "thumb"),
      send(other, [file(1)]), send(other, [], [pile(1, "Woman 1", [1])]), send(other, [], [pile(9, "Woman 1", [1])]),
    ];
    expect(await Promise.all(tries.map(code))).toEqual(tries.map(() => 404));
    expect(JSON.stringify(await sampleDb())).toBe(was);
  });

  it("gets the same answer for my id as for one that never existed", async () => {
    await send(me, [file(1)]);
    const say = (id: string) => fileDetail(other, id).catch((e) => ({ status: e.status, code: e.code, message: e.message }));
    expect(await say(F(1))).toEqual(await say(F(999)));
  });
});

describe("piles", () => {
  const three = () => send(me, [file(1), file(2), file(3)], [pile(1, "Woman 1", [1, 2, 3])]);

  it("never lets a stranger back into the pile they were taken out of", async () => {
    await three();
    const d = await changePile(me, P(1), { remove: [F(3)] });
    expect([d.count, d.removed.map((f) => f.id)]).toEqual([2, [F(3)]]);
    const unsure = (await pileViews(me)).find((p) => p.label === "Not sure")!;
    expect([unsure.kind, unsure.count]).toEqual(["other", 1]);
    await three();
    await send(me, [file(3)], [pile(1, "Woman 1", [3])]);
    await changePile(me, unsure.id, { mergeInto: P(1) });
    expect((await pileDetail(me, P(1))).items.map((i) => i.id).sort()).toEqual([F(1), F(2)]);
    expect((await pileDetail(me, unsure.id)).count).toBe(1);
  });

  it("puts one back only when the person asks", async () => {
    await three();
    await changePile(me, P(1), { remove: [F(3)] });
    expect((await changePile(me, P(1), { restore: [F(3)] })).count).toBe(3);
    expect((await pileViews(me)).map((p) => p.label)).toEqual(["Woman 1"]);
  });

  it("finds a home for a photo when taking it out was cut off halfway", async () => {
    await three();
    await me.db.update("media_pile_items", { pile_id: P(1), media_id: F(3) }, { removed_at: new Date().toISOString() });
    await changePile(me, P(1), { remove: [F(3)] });
    expect((await pileViews(me)).find((p) => p.label === "Not sure")?.count).toBe(1);
  });

  it("puts the name on the photos, and takes it off the ones that are not her", async () => {
    await three();
    const d = await changePile(me, P(1), { label: "Brandy", identityId: "person-1" });
    expect(d).toMatchObject({ named: true, identityId: "person-1" });
    expect((await fileDetail(me, F(1))).caption).toBe("Brandy, Mar 2025");
    await changePile(me, P(1), { remove: [F(3)] });
    expect((await fileDetail(me, F(3))).words).toEqual([]);
    await changePile(me, P(1), { label: "Keisha" });
    expect((await fileDetail(me, F(1))).words.map((w) => w.label)).toEqual(["Keisha"]);
  });

  it("splits and merges without losing a photo", async () => {
    await three();
    expect((await changePile(me, P(1), { split: [F(2), F(3)] })).count).toBe(1);
    const two = (await pileViews(me)).find((p) => p.id !== P(1))!;
    expect([two.label, two.count]).toEqual(["Woman 2", 2]);
    expect(await code(changePile(me, P(1), { split: [F(1)] }))).toBe(400);
    expect(await changePile(me, two.id, { mergeInto: P(1) })).toMatchObject({ id: P(1), count: 3 });
    expect(await pileViews(me)).toHaveLength(1);
  });

  it("says a photo that is not in the pile cannot be found", async () => {
    await three();
    expect(await code(changePile(me, P(1), { remove: [F(99)] }))).toBe(404);
    expect(await code(changePile(me, P(1), {}))).toBe(400);
  });
});

describe("keep and undo", () => {
  const start = () => send(me, [file(1), file(2)], [pile(1, "Woman 1", [1, 2])]);

  it("asks who it is before a face can be kept", async () => {
    await start();
    await expect(keepPile(me, P(1), {})).rejects.toMatchObject({ status: 409, code: "needs_name", button: { label: "Who is this?" } });
  });

  it("keeps a pile, and Undo puts everything back as it was", async () => {
    await start();
    await changePile(me, P(1), { label: "Brandy" });
    const db = await sampleDb(), was = structuredClone({ f: db.media_files, i: db.media_pile_items, w: db.media_words });
    const kept = await keepPile(me, P(1), { newAlbum: "Brandy" });
    expect(kept).toMatchObject({ count: 2, album: { name: "Brandy", count: 2 } });
    expect(await pileViews(me)).toEqual([]);
    const files = await me.db.list("media_files");
    expect(files.every((f) => f.approved_at && f.phone_state === "on_phone")).toBe(true);
    expect(db.media_jobs).toHaveLength(2);
    expect(db.media_approvals).toHaveLength(1);

    await undoKeep(me, kept.approvalId);
    expect({ f: db.media_files, i: db.media_pile_items, w: db.media_words }).toEqual(was);
    expect([db.media_albums, db.media_album_items, db.media_jobs]).toEqual([[], [], []]);
    expect((await pileViews(me))[0]).toMatchObject({ label: "Brandy", count: 2 });
    await undoKeep(me, kept.approvalId);
    expect(db.media_approvals.map((a) => a.action)).toEqual(["approve", "undo"]);
    expect((await keepPile(me, P(1), {})).count).toBe(2);
  });

  it("queues every phone photo for Drive once, however often Keep is tapped", async () => {
    const many = Array.from({ length: 25 }, (_, i) => i + 1);
    await send(me, [...many.map((n) => file(n)).slice(0, 24), file(25, { source: "upload", deviceRef: null })], [pile(1, "Christmas", many, { kind: "event" })]);
    await keepPile(me, P(1), {});
    await keepPile(me, P(1), {});
    const { media_jobs } = await sampleDb();
    // The one from a computer has no job: the browser holding it sends it.
    expect(media_jobs.map((j) => j.media_id).sort()).toEqual(many.slice(0, 24).map(F).sort());
    expect(media_jobs.every((j) => j.kind === "transit_to_drive" && j.runner === "worker" && j.state === "queued" && j.user_id === me.id)).toBe(true);
  });

  it("is one Keep however many times it is tapped, even after stopping halfway", async () => {
    await start();
    await changePile(me, P(1), { label: "Brandy" });
    const kept = await keepPile(me, P(1), {});
    expect((await keepPile(me, P(1), {})).approvalId).toBe(kept.approvalId);
    // As if the line dropped after the approval was written.
    await me.db.remove("media_album_items", { media_id: F(2) });
    await me.db.update("media_files", { id: F(2) }, { approved_at: null });
    await me.db.update("media_piles", { id: P(1) }, { state: "open" });
    expect((await keepPile(me, P(1), {})).approvalId).toBe(kept.approvalId);
    const db = await sampleDb();
    expect([db.media_approvals.length, db.media_albums.length, db.media_album_items.length, db.media_files.filter((f) => f.approved_at).length]).toEqual([1, 1, 2, 2]);
  });

  it("leaves a photo that already reached Drive safe, and only takes it out of the album", async () => {
    await start();
    await changePile(me, P(1), { label: "Brandy" });
    const kept = await keepPile(me, P(1), {});
    await repo(me.id, { as: "server" }).insert("media_locations", [{ media_id: F(1), drive_id: uid(4, 1), role: "original", drive_file_id: "d1", folder_id: "f", folder_path: "Shoebox/Brandy", bytes: 1001, state: "verified" }]);
    await undoKeep(me, kept.approvalId);
    expect((await fileDetail(me, F(1)))).toMatchObject({ safe: "checked", albums: [] });
    expect((await pileDetail(me, P(1))).items.map((i) => i.id)).toEqual([F(2)]);
  });

  it("brings a kept pile back with only the new photos in it", async () => {
    await start();
    await changePile(me, P(1), { label: "Brandy" });
    await keepPile(me, P(1), {});
    await send(me, [file(3)], [pile(1, "Woman 1", [1, 3])]);
    expect(await pileViews(me)).toMatchObject([{ label: "Brandy", count: 1 }]);
    expect((await keepPile(me, P(1), {})).album.count).toBe(3);
  });

  it("puts a photo from the bin back on the table when its pile is gone", async () => {
    await start();
    await changePile(me, P(1), { label: "Brandy" });
    await changeFile(me, F(2), { trashed: true });
    expect((await keepPile(me, P(1), {})).count).toBe(1);
    await changeFile(me, F(2), { trashed: false });
    expect(await pileViews(me)).toMatchObject([{ label: "Not sure", count: 1 }]);
  });
});

describe("albums", () => {
  it("pages newest first without repeats, and deleting one keeps the photos", async () => {
    await setSampleDb({});
    const files = Array.from({ length: 70 }, (_, i) => file(i + 1, { takenAt: new Date(Date.UTC(2025, 0, 1 + (i % 30))).toISOString(), previews: [] }));
    for (let i = 0; i < 70; i += 25) await send(me, files.slice(i, i + 25), [pile(1, "Memes", files.slice(i, i + 25).map((_, k) => i + k + 1), { kind: "meme" })]);
    const { album } = await keepPile(me, P(1), {});
    const a = await albumDetail(me, album.id), b = await albumDetail(me, album.id, a.nextCursor);
    expect([a.items.length, b.items.length, b.nextCursor]).toEqual([60, 10, null]);
    const all = [...a.items, ...b.items];
    expect(new Set(all.map((f) => f.id)).size).toBe(70);
    expect(all.map((f) => f.takenAt)).toEqual(all.map((f) => f.takenAt).sort().reverse());
    await expect(makeAlbum(me, { name: "memes" })).rejects.toMatchObject({ status: 409 });
    expect((await changeAlbum(me, album.id, { remove: [F(1)] })).count).toBe(69);
    await removeAlbum(me, album.id);
    expect(await me.db.count("media_files", { approved_at: { not: null } })).toBe(70);
  });
});

describe("words and notes", () => {
  it("never suggests a word again once it is taken off, but the person can bring it back", async () => {
    const f = file(1, { words: [{ label: "Dog", kind: "thing", confidence: 0.7 }] });
    await send(me, [f]);
    expect(await removeWord(me, F(1), (await fileDetail(me, F(1))).words[0].id)).toEqual([]);
    await send(me, [f]);
    expect(await addWord(me, F(1), { label: "dog", source: "suggested" })).toEqual([]);
    expect(await addWord(me, F(1), { label: "Dog", source: "spoken" })).toMatchObject([{ label: "Dog", state: "kept" }]);
  });

  it("says yes to a suggestion without making a twin", async () => {
    await send(me, [file(1, { words: [{ label: "Lake", kind: "place", confidence: 0.7 }] })]);
    expect(await addWord(me, F(1), { label: "lake" })).toMatchObject([{ kind: "place", state: "kept" }]);
  });

  it("keeps a voice note, plays it back to its owner only, and offers words from it", async () => {
    await send(me, [file(1)]);
    const clip = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(500, 1)]);
    const [n] = await addNote(me, F(1), { body: "the cookout at Mama's house", source: "spoken", audioDataUrl: `data:audio/webm;codecs=opus;base64,${clip.toString("base64")}` });
    const variant = n.audio!.split("/").pop()!, res = await previewResponse(me, F(1), variant);
    expect([res.headers.get("content-type"), Buffer.from(await res.arrayBuffer()).equals(clip)]).toEqual(["audio/webm", true]);
    expect(await code(previewResponse(other, F(1), variant))).toBe(404);
    expect((await fileDetail(me, F(1))).words).toMatchObject([{ label: "Cookout", state: "suggested" }]);
    expect(await code(addNote(me, F(1), { body: "x", audioDataUrl: jpeg(2) }))).toBe(400);
    expect(await code(addNote(me, F(1), { body: "x", audioDataUrl: `data:audio/webm;base64,${Buffer.concat([clip, Buffer.alloc(620 * 1024)]).toString("base64")}` }))).toBe(413);
    await addNote(me, F(1), { body: "hello" });
    expect(await addNote(me, F(1), { body: "hello" })).toHaveLength(2);
  });
});

describe("finding", () => {
  const word = (label: string, kind: "person" | "event" | "holiday" | "place" | "thing" = "thing") => ({ label, kind, confidence: 0.9 });
  beforeEach(async () => {
    await send(me, [
      file(1, { takenAt: "2025-12-25T15:00:00.000Z" }),
      file(2, { takenAt: "2024-12-02T15:00:00.000Z", words: [word("Christmas", "holiday")] }),
      file(3, { takenAt: "2025-07-10T15:00:00.000Z", words: [word("Birthday", "event")] }),
      file(4, { takenAt: "2025-12-25T16:00:00.000Z" }),
      file(5, { takenAt: "2023-07-02T15:00:00.000Z", words: [word("Meme"), word("Dogs")] }),
      file(6, { takenAt: "2023-08-02T15:00:00.000Z", words: [word("Meme"), word("Cat")] }),
      file(7, { takenAt: "2024-07-04T15:00:00.000Z", kind: "video", mime: "video/mp4" }),
      file(8, { takenAt: "2024-05-04T15:00:00.000Z", kind: "video", mime: "video/mp4" }),
    ], [pile(1, "Brandy", [1, 2, 3]), pile(2, "Keisha", [4])]);
    await repo(me.id, { as: "server" }).insert("media_transcripts", [
      { media_id: F(8), start_ms: 42_000, end_ms: 45_000, body: "we're up on the rooftop", engine: "test" }, { media_id: F(8), start_ms: 9_000, end_ms: 9_500, body: "ride out", engine: "test" },
    ]);
  });

  it("finds exactly Brandy at Christmas, by word and by date", async () => {
    const r = await ask("Brandy at Christmas");
    expect(names(r)).toEqual(["IMG_1.jpg", "IMG_2.jpg"]);
    expect(r.chips).toEqual([{ id: "person:brandi", label: "Brandy", count: 3 }, { id: "word:christmas", label: "Christmas", count: 3 }]);
    expect(r.hits[0].why).toBe("Brandy is in it, and it was taken Dec 25, 2025.");
    expect(r.nearest).toEqual([]);
  });

  it("lets a chip go", async () => {
    const r = await ask("Brandy at Christmas", { drop: "person:brandi" });
    expect(names(r)).toEqual(["IMG_1.jpg", "IMG_2.jpg", "IMG_4.jpg"]);
    expect(r.chips.map((c) => c.label)).toEqual(["Christmas"]);
  });

  it.each([
    ["birthdays", ["IMG_3.jpg"]], ["memes of dogs", ["IMG_5.jpg"]], ["videos from July", ["IMG_7.jpg"]], ["Brandy last year", ["IMG_1.jpg", "IMG_3.jpg"]],
    ["Brady at Chrismas", ["IMG_1.jpg", "IMG_2.jpg"]], ["pictures of brandi's birthday", ["IMG_3.jpg"]], ["fourth of july", ["IMG_7.jpg"]], ["last christmas", ["IMG_1.jpg", "IMG_4.jpg"]],
    ["Brandy in 2024", ["IMG_2.jpg"]], ["funny cat", ["IMG_6.jpg"]],
  ])("%s", async (q, want) => {
    // "Last Christmas" is asked before this year's.
    const r = await find(me, new URLSearchParams({ q }), new Date(q === "last christmas" ? "2026-06-01T12:00:00Z" : "2026-12-30T12:00:00Z"));
    expect(names(r)).toEqual(want);
  });

  it("opens a video at the line somebody says", async () => {
    expect((await ask("the one that says roof")).hits).toMatchObject([{ atMs: 42_000, line: "we're up on the rooftop", file: { id: F(8) } }]);
  });

  it("searches places and notes", async () => {
    await changeFile(me, F(6), { place: "Mama's house" });
    await addNote(me, F(3), { body: "She made the potato salad herself" });
    expect(names(await ask("at mama's"))).toEqual(["IMG_6.jpg"]);
    expect(names(await ask("potato salad"))).toEqual(["IMG_3.jpg"]);
  });

  it("says which part found nothing", async () => {
    const r = await ask("Brandy at Halloween");
    expect([r.hits, r.nearest]).toEqual([[], [{ label: "Brandy", count: 3 }, { label: "Halloween", count: 0 }]]);
  });

  it("believes the person who took a word off, over the date", async () => {
    await addWord(me, F(1), { label: "Christmas" });
    await removeWord(me, F(1), (await fileDetail(me, F(1))).words.find((w) => w.label === "Christmas")!.id);
    expect(names(await ask("Brandy at Christmas"))).toEqual(["IMG_2.jpg"]);
  });

  it("uses the person's own clock", async () => {
    await changeFile(me, F(6), { takenAt: "2025-12-26T02:00:00.000Z" });
    expect(names(await ask("christmas", { tz: "300" }))).toContain("IMG_6.jpg");
    expect(names(await ask("christmas"))).not.toContain("IMG_6.jpg");
  });

  it("keeps client footage out, unless the client is named", async () => {
    await me.db.insert("media_rooms", [{ id: uid(9, 1), name: "Nova" }]);
    await send(me, [file(20, { kind: "video", mime: "video/mp4", source: "room", roomId: uid(9, 1), deviceRef: null, takenAt: "2025-07-01T00:00:00.000Z" })]);
    expect(names(await ask("videos from July"))).toEqual(["IMG_7.jpg"]);
    expect(names(await ask("videos"))).toEqual(["IMG_7.jpg", "IMG_8.jpg"]);
    expect(names(await ask("Nova"))).toEqual(["IMG_20.jpg"]);
    expect(names(await ask("Nova videos from July"))).toEqual(["IMG_20.jpg"]);
    expect(await code(send(me, [], [pile(5, "Lake", [20], { kind: "event" })]))).toBe(404);
  });

  it("stays quick with 10,000 files", async () => {
    const db = await sampleDb(), one = db.media_files[0];
    const files: FileRow[] = Array.from({ length: 10_000 }, (_, i) => ({ ...one, id: uid(30, i), name: `P${i}.jpg`, device_ref: null, taken_at: new Date(Date.UTC(2015, 0, 1) + i * 9 * 3_600_000).toISOString() }));
    const words = files.flatMap((f, i) => [["Brandy", "person"], ["Home", "place"], ["Food", "thing"]].slice(0, 1 + (i % 3)).map(([label, kind], k) => ({ id: uid(40 + k, i), user_id: me.id, created_at: one.created_at, media_id: f.id, word: label.toLowerCase(), label, kind: kind as "person", source: "typed" as const, state: "kept" as const, identity_id: null, confidence: null })));
    await setSampleDb({ media_files: files, media_words: words });
    const cpu = process.cpuUsage(), t = performance.now(), r = await ask("Brandy at Christmas"), ms = performance.now() - t, used = process.cpuUsage(cpu);
    console.log(`find over 10,000 files: ${Math.round(ms)} ms (${Math.round(used.user / 1000)} ms of work), ${r.total} hits`);
    expect(r.total).toBeGreaterThan(40);
    expect(ms).toBeLessThan(3000);
  });
});

describe("the invented family", () => {
  it("answers the questions the pages suggest", async () => {
    await setSampleDb((await import("../seed")).seedDb(Date.parse("2026-12-30T12:00:00Z")));
    const w1 = (await pileViews(me)).find((p) => p.label === "Woman 1")!;
    await changePile(me, w1.id, { label: "Brandy" });
    expect((await ask("Brandy at Christmas")).total).toBe(1);
    expect((await ask("Funny dog")).total).toBe(2);
    expect((await ask("Thanksgiving")).total).toBeGreaterThan(0);
    expect((await ask("roof")).total).toBe(0);
    const pointed = (await ask("proud of the kid")).nearest[0];
    expect(pointed).toEqual({ label: "Nova proud of the kid", count: 1 });
    expect((await ask(pointed.label)).hits).toMatchObject([{ atMs: 29_000 }]);
    expect((await ask("Nova roof")).hits).toMatchObject([{ atMs: 3000, line: "City's asleep but we're up on the roof" }]);
    const kept = await keepPile(me, w1.id, {});
    expect(kept).toMatchObject({ count: 7, album: { name: "Brandy" } });
    expect((await previewResponse(me, w1.faces[0].id, "thumb")).headers.get("location")).toMatch(/^\/images-videos\/sample\/[\w-]+\.jpg$/);
  });
});

describe("client rooms", () => {
  const room = uid(9, 1), vid = (n: number) => file(n, { kind: "video", mime: "video/mp4", source: "room", roomId: room, deviceRef: null });
  const guest: Who = { ...person(uid(0, 5)), role: "guest" };
  const member = (role: "reviewer" | "viewer", revoked_at: string | null = null) => repo(me.id, { as: "server" }).insert("media_room_members", [{ room_id: room, member_user_id: guest.id, email: "g@example.com", role, revoked_at }]);
  beforeEach(async () => { await setSampleDb({}); await me.db.insert("media_rooms", [{ id: room, name: "Nova" }]); });

  it("lets a reviewer add footage that belongs to the room's owner, approved at once", async () => {
    await member("reviewer");
    expect(await send(guest, [vid(1)])).toMatchObject({ added: 1 });
    expect((await sampleDb()).media_files[0]).toMatchObject({ user_id: me.id, uploaded_by: guest.id, room_id: room });
    expect((await sampleDb()).media_files[0].approved_at).toBeTruthy();
    expect((await previewResponse(guest, F(1), "thumb")).status).toBe(200);
    expect(await code(fileDetail(guest, F(1)))).toBe(404);
    await send(me, [file(2)]);
    expect(await code(previewResponse(guest, F(2), "thumb"))).toBe(404);
    expect(await code(send(guest, [file(3)]))).toBe(404);
  });

  it("refuses a viewer, a stranger, a removed client and a room that takes no uploads", async () => {
    expect(await code(send(guest, [vid(1)]))).toBe(404);
    await member("viewer");
    expect(await code(send(guest, [vid(1)]))).toBe(403);
    await repo(me.id, { as: "server" }).update("media_room_members", {}, { role: "reviewer" });
    await me.db.update("media_rooms", { id: room }, { allow_upload: false });
    expect(await code(send(guest, [vid(1)]))).toBe(403);
    await repo(me.id, { as: "server" }).update("media_room_members", {}, { revoked_at: new Date().toISOString() });
    expect(await code(send(guest, [vid(1)]))).toBe(404);
    expect(await me.db.count("media_files")).toBe(0);
  });
});

describe("the routes", () => {
  const url = "http://localhost/api/images-videos";
  const post = (body: string, headers: Record<string, string> = {}) => new Request(`${url}/files`, { method: "POST", body, headers });
  const none = { params: Promise.resolve({}) };

  it("answers in plain words with a button", async () => {
    const ok = await filesRoute(post(JSON.stringify({ files: [file(1)], piles: [pile(1, "Woman 1", [1])] })), none);
    expect([ok.status, (await ok.json()).added]).toEqual([200, 1]);
    const broken = await filesRoute(post("nope"), none);
    expect([broken.status, Object.keys(await broken.json())]).toEqual([400, ["error", "code", "button"]]);
    expect((await filesRoute(post("{}", { "sec-fetch-site": "cross-site" }), none)).status).toBe(403);
    const gone = await pileRoute(new Request(url, { method: "PATCH", body: "{\"label\":\"x\"}" }), { params: Promise.resolve({ id: P(77) }) });
    expect(gone.status).toBe(404);
    expect((await (await findRoute(new Request(`${url}/find?q=videos`), none)).json()).q).toBe("videos");
    const pic = await previewRoute(new Request(url), { params: Promise.resolve({ id: F(1), variant: "thumb" }) });
    expect([pic.status, pic.headers.get("x-content-type-options"), pic.headers.get("cache-control")]).toEqual([200, "nosniff", "private, max-age=86400"]);
    expect((await previewRoute(new Request(url), { params: Promise.resolve({ id: F(1), variant: "../x" }) })).status).toBe(404);
  });
});

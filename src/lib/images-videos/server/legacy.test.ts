import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { LegacyItem } from "../migrate/plan";
import { SAMPLE_USER, type Who } from "./access";
import { importLegacy, saveReport } from "./legacy";
import { repo, sampleDb, setSampleDb } from "./repo";

const dir = mkdtempSync(path.join(tmpdir(), "iv-legacy-")), before = process.env.IMAGES_VIDEOS_DATA_DIR;
beforeAll(() => { process.env.IMAGES_VIDEOS_DATA_DIR = dir; });
afterAll(() => { if (before === undefined) delete process.env.IMAGES_VIDEOS_DATA_DIR; else process.env.IMAGES_VIDEOS_DATA_DIR = before; rmSync(dir, { recursive: true, force: true }); });
beforeEach(() => setSampleDb({}));

const who = (id: string): Who => ({ id, email: "x@example.com", name: null, role: "holder", hubOwner: true, sample: true, db: repo(id) });
const me = who(SAMPLE_USER), other = who("00000000-0000-4000-8000-000000000009");
const jpeg = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0, ...Array(40).fill(1)]).toString("base64")}`;
const old = (n: number, more: Partial<LegacyItem> = {}): LegacyItem => ({
  legacyId: `item-${n}`, name: `IMG_${n}.jpg`, mime: "image/jpeg", bytes: 10, kind: "photo", filedAt: "2026-03-02T10:00:00.000Z",
  album: { legacyId: "bra", name: "Brandy", identityId: "p1" }, thumb: jpeg, driveFileId: null, phash: null, localKey: "here", note: "At mama's house",
  words: [{ label: "Brandy", identityId: "p1" }, { label: "Christmas", identityId: null }], ...more,
});
const sizes = async () => Object.fromEntries(Object.entries(await sampleDb()).map(([k, v]) => [k, v.length]));

describe("old photos", () => {
  it("arrive approved, in their album, with their words", async () => {
    const r = await importLegacy(me, { items: [old(1), old(2, { album: null })] });
    expect(r.items.map((i) => [i.isNew, i.original])).toEqual([[true, "needs_upload"], [true, "needs_upload"]]);
    const db = await sampleDb();
    expect(db.media_files.every((f) => f.approved_at === "2026-03-02T10:00:00.000Z" && f.source === "legacy")).toBe(true);
    expect(db.media_albums).toMatchObject([{ name: "Brandy", kind: "person", identity_id: "p1", legacy_category_id: "bra" }]);
    expect(db.media_album_items).toHaveLength(1);
    expect(db.media_album_items[0].approval_id).toBe(db.media_approvals[0].id);
    expect(db.media_words.map((w) => w.kind).sort()).toEqual(["holiday", "holiday", "person", "person"]);
  });
  it("change nothing the second time", async () => {
    await importLegacy(me, { items: [old(1), old(2)] });
    const first = await sizes();
    const again = await importLegacy(me, { items: [old(1), old(2)] });
    expect(again.items.every((i) => !i.isNew)).toBe(true);
    expect(await sizes()).toEqual(first);
  });
  it("don't undo what was changed here since", async () => {
    await importLegacy(me, { items: [old(1)] });
    const db = await sampleDb();
    db.media_album_items = [];
    db.media_words[0].state = "removed";
    await importLegacy(me, { items: [old(1)] });
    expect((await sampleDb()).media_album_items).toHaveLength(0);
    expect((await sampleDb()).media_words[0].state).toBe("removed");
  });
  it("say so when no original can be found, and never drop the photo", async () => {
    const r = await importLegacy(me, { items: [old(3, { localKey: null, driveFileId: "nope", thumb: null })] });
    expect(r.items[0].original).toBe("not_found");
    expect((await sampleDb()).media_files).toHaveLength(1);
  });
  it("stay in their own account", async () => {
    await importLegacy(me, { items: [old(1)] });
    await importLegacy(other, { items: [old(1)] });
    expect(await me.db.count("media_files")).toBe(1);
    expect(await other.db.count("media_files")).toBe(1);
    expect(await saveReport(me, { found: 1 })).toEqual({ inShoebox: 1 });
  });
  it("refuse a bad batch", async () => {
    await expect(importLegacy(me, { items: [] })).rejects.toMatchObject({ status: 400 });
    await expect(importLegacy(me, { items: [old(1, { kind: "pdf" as never })] })).rejects.toMatchObject({ status: 400 });
  });
});

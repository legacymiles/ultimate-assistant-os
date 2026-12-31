import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import cases from "../../../../tools/images-videos-db/safe-cases.json";
import { seedDb } from "../seed";
import type { FileRow } from "../types";
import { SAMPLE_USER } from "./access";
import { careCounts, cleanupAct, cleanupView, homes, phoneAct, phoneView, planCleanup, safeToDelete, shortcutUrl } from "./care";
import { repo, sampleDb, setSampleDb } from "./repo";

process.env.IMAGES_VIDEOS_DATA_DIR = mkdtempSync(path.join(os.tmpdir(), "iv-care-"));
const who = { id: SAMPLE_USER, db: repo(SAMPLE_USER) }, DAY = 86_400_000;
const act = (a: Partial<Record<"remove" | "keep" | "restore", string[]>>) => cleanupAct(who, { remove: [], keep: [], restore: [], ...a });
beforeEach(() => setSampleDb(seedDb()));

describe("what may leave the phone", () => {
  const now = Date.now();
  // The same file drives the SQL view in tools/images-videos-db/check.mjs.
  it.each(cases.cases)("$name", (c) => {
    const f = { id: "a", bytes: 100, device_ref: c.deviceRef ? "r" : null, phone_state: c.phone as FileRow["phone_state"], trashed_at: c.trashed ? new Date(now).toISOString() : null };
    const home = c.state ? homes([{ media_id: "a", role: c.role as "original", state: c.state as "verified", bytes: c.sameSize ? 100 : 99, last_checked_at: c.checkedDaysAgo === null ? null : new Date(now - c.checkedDaysAgo * DAY).toISOString() }]) : homes([]);
    expect(safeToDelete(f, home.get("a"), now)).toBe(c.safe);
  });
  it("lists only checked phone photos, and counts the rest honestly", async () => {
    const v = await phoneView(who);
    // Mama, Baby Ray, the beach and the cookout. The wedding came from a computer.
    expect(v.safe).toHaveLength(4);
    expect(v.byHand).toBe(1);
    expect(v.waiting).toBe((await sampleDb()).media_files.filter((f) => f.device_ref).length - 4);
    expect(v.shortcutUrl).toBeNull();
  });
  it("sends only the ticked ones, and a new list replaces the old", async () => {
    const [a, b] = (await phoneView(who)).safe.map((f) => f.id), db = await sampleDb();
    const ref = (id: string) => db.media_files.find((f) => f.id === id)!.device_ref!;
    expect((await phoneAct(who, { asked: [a] })).shortcutUrl).toBe(shortcutUrl([ref(a)]));
    expect((await phoneAct(who, { asked: [b] })).shortcutUrl).toBe(shortcutUrl([ref(b)]));
    const after = await phoneAct(who, { gone: [b] });
    expect(after.safe.map((f) => f.id)).not.toContain(b);
    expect(after.shortcutUrl).toBeNull();
  });
  it("refuses the whole list when one photo is not checked", async () => {
    const safe = (await phoneView(who)).safe[0].id, raw = (await sampleDb()).media_files.find((f) => f.device_ref && !f.approved_at)!.id;
    await expect(phoneAct(who, { asked: [safe, raw] })).rejects.toMatchObject({ code: "not_safe" });
    expect((await sampleDb()).media_files.filter((f) => f.phone_state === "asked")).toHaveLength(0);
  });
});

describe("clean up", () => {
  it("offers the double beside its better copy, and the blurry one on its own", async () => {
    const v = await cleanupView(who);
    expect(v.doubles).toHaveLength(1);
    expect(v.doubles[0]).toMatchObject({ canRemove: true });
    expect(v.doubles[0].extras[0].name).toBe("IMG_4303 (1).jpg");
    expect(v.blurry).toHaveLength(1);
    expect(v.removableBytes).toBe(v.doubles[0].extras[0].bytes);
    expect((await careCounts(who.db)).extras).toBe(2);
  });
  it("bins and brings back, and the pile count follows", async () => {
    const [blur] = (await cleanupView(who)).blurry, pile = async () => (await sampleDb()).media_piles.find((p) => p.label === "Lake birthday")!.count;
    const gone = await act({ remove: [blur.id] });
    expect(gone.blurry).toHaveLength(0);
    expect(gone.bin.map((f) => f.id)).toEqual([blur.id]);
    expect(await pile()).toBe(1);
    expect((await act({ restore: [blur.id] })).blurry).toHaveLength(1);
    expect(await pile()).toBe(2);
  });
  it.each(["uploaded", "missing", "mismatch", "unreachable"] as const)("will not remove a double while the kept copy is %s in Drive", async (state) => {
    const { keep, extras: [extra] } = (await cleanupView(who)).doubles[0];
    await repo(who.id, { as: "server" }).update("media_locations", { media_id: keep.id }, { state });
    const v = await cleanupView(who);
    expect(v.doubles[0].canRemove).toBe(false);
    expect(v.removableBytes).toBe(0);
    await expect(act({ remove: [v.blurry[0].id, extra.id] })).rejects.toMatchObject({ code: "keeper_not_safe" });
    // Nothing at all moved, not even the blurry one in the same request.
    expect((await sampleDb()).media_files.filter((f) => f.trashed_at)).toHaveLength(0);
  });
  it("never offers the kept copy itself, even when it is blurry", async () => {
    const { keep, extras: [extra] } = (await cleanupView(who)).doubles[0];
    await who.db.update("media_files", { id: keep.id }, { sharpness: 1 });
    await expect(act({ remove: [keep.id] })).rejects.toMatchObject({ code: "stale" });
    await act({ remove: [extra.id] });
    await expect(act({ remove: [keep.id] })).rejects.toMatchObject({ code: "stale" });
  });
  it("remembers Keep both", async () => {
    const extra = (await cleanupView(who)).doubles[0].extras[0].id;
    expect((await act({ keep: [extra] })).doubles).toHaveLength(0);
  });
  it("lets go of the bin after 30 days", () => {
    const [f] = seedDb().media_files!, now = Date.now();
    const at = (days: number) => planCleanup([{ ...f, trashed_at: new Date(now - days * DAY).toISOString() }], homes([]), now).bin.length;
    expect([at(29), at(31)]).toEqual([1, 0]);
  });
  it("follows a double of a double to the real keeper, and survives a circle", () => {
    const [a, b, c] = seedDb().media_files!, ok = homes([{ media_id: a.id, role: "original", state: "verified", bytes: 1, last_checked_at: null }]);
    const plan = planCleanup([a, { ...b, duplicate_of: a.id }, { ...c, duplicate_of: b.id }], ok);
    expect(plan.doubles).toHaveLength(1);
    expect(plan.doubles[0].extras.map((e) => e.id)).toEqual([b.id, c.id]);
    expect(planCleanup([{ ...a, duplicate_of: b.id }, { ...b, duplicate_of: a.id }], ok).doubles).toHaveLength(0);
  });
  it("does not offer client footage", async () => {
    await who.db.update("media_files", { source: "room" }, { sharpness: 1, kind: "photo" });
    expect((await cleanupView(who)).blurry).toHaveLength(1);
  });
});

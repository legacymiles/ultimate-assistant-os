// A night round with no tab open: the real engine and tables, the sample Drive,
// and a stand-in for the iPhone inbox and the clock.

import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SAMPLE_USER } from "../server/access";
import { repo, sampleDb, setSampleDb } from "../server/repo";
import { seal } from "../server/seal";
import { fakeControls, fakeDrive } from "../server/drive/fake";
import { driveRow, fileRow } from "../server/drive/testkit";
import { caretakerView, noticeMissed, runAccount, type CareDeps } from "./engine";
import { careDeps } from "./server";

const id = (n: number) => `33333333-3333-4333-8333-${String(n).padStart(12, "0")}`;
const HOUR = 3_600_000, DAY = 24 * HOUR;
let dir: string, clock: number, deps: CareDeps;
const inbox = new Map<string, Uint8Array>();
const reported: string[] = [];
const db = () => repo(SAMPLE_USER, { as: "server" });
const round = (force = false) => runAccount(deps, SAMPLE_USER, { deadline: clock + HOUR, force });
const actions = async () => (await sampleDb()).media_caretaker_actions.map((a) => a.action);

async function inDrive(n: number, text: string) {
  const url = await fakeDrive.startUpload("access:a", { name: `${n}.jpg`, mime: "image/jpeg", bytes: text.length, parent: "p", appProperties: {} }, "x");
  const s = await fakeDrive.putPiece(url, new TextEncoder().encode(text), 0, text.length);
  if (s.state !== "done") throw new Error("seed upload failed");
  await db().insert("media_files", [fileRow({ id: id(n), kind: "photo", mime: "image/jpeg", name: `${n}.jpg`, bytes: text.length, sha256: s.file.sha256 }) as never]);
  await db().insert("media_locations", [{ id: id(100 + n), media_id: id(n), drive_id: id(1), role: "original", drive_file_id: s.file.id, folder_id: "p", folder_path: "Shoebox/Loose", bytes: text.length, sha256: s.file.sha256, md5: s.file.md5, state: "verified" }]);
  return s.file.id;
}

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), "iv-care-"));
  process.env.IMAGES_VIDEOS_DATA_DIR = dir;
  clock = Date.now();
  inbox.clear();
  reported.length = 0;
  await setSampleDb({
    media_accounts: [{ user_id: SAMPLE_USER, created_at: new Date().toISOString(), reserve_bytes: 100, caretaker_on: true } as never],
    media_drives: [driveRow({ id: id(1), position: 1, google_sub: "a", email: "a@sample.invalid", refresh_token_sealed: seal("drive-token", SAMPLE_USER, "refresh:a"), created_at: new Date(clock).toISOString() }) as never],
  });
  await fakeControls.setQuota("a", 10_000);
  deps = {
    ...careDeps("http://app.test"),
    now: () => clock,
    inbox: {
      has: async (_u, ref) => inbox.has(ref),
      take: async (_u, ref) => (inbox.has(ref) ? { id: ref, bytes: inbox.get(ref)! } : null),
      done: async (_u, ref) => void inbox.delete(ref),
    },
    report: async (_e, where) => void reported.push(where),
  };
});
afterEach(async () => { await fs.rm(dir, { recursive: true, force: true }); });

describe("the night round", () => {
  it("finds every file of the seeded sample shoebox in the pretend Drive", async () => {
    const { seedDb } = await import("../seed");
    await setSampleDb(seedDb(clock));
    const seeded = (await sampleDb()).media_locations.length;
    const r = await round(true);
    expect(seeded).toBeGreaterThan(0);
    expect(r).toMatchObject({ done: true, checked: seeded, problems: 0 });
    expect((await sampleDb()).media_locations.every((l) => l.state === "verified")).toBe(true);
    const [loc] = (await sampleDb()).media_locations;
    const drive = (await sampleDb()).media_drives.find((d) => d.id === loc.drive_id)!;
    const res = await fakeDrive.media(`access:${drive.google_sub}`, loc.drive_file_id, "bytes=0-1");
    expect([...new Uint8Array(await res.arrayBuffer())]).toEqual([0xff, 0xd8]);
  });

  it("measures the Drive, checks every copy, takes one back out of the bin and says so", async () => {
    const binned = await inDrive(1, "one");
    const lost = await inDrive(2, "two");
    await inDrive(3, "three");
    await fakeDrive.setTrashed("access:a", binned, true);
    await fakeControls.lose(lost);
    expect(await round()).toMatchObject({ done: true, checked: 3, problems: 1 });
    expect((await fakeDrive.get("access:a", binned))!.trashed).toBe(false);
    const all = await sampleDb();
    expect(all.media_caretaker_runs[0]).toMatchObject({ state: "attention", checked: 3, repaired: 1, summary: "3 checked · 1 fixed · 1 need a look" });
    expect(all.media_drives[0].limit_bytes).toBe(10_000);
    expect(await actions()).toEqual(expect.arrayContaining(["restored", "missing"]));
    // A missing original is reported, never removed from the ledger.
    expect(all.media_locations.filter((l) => l.state === "missing")).toHaveLength(1);
  });

  it("runs once a day, and does not repeat the same complaint", async () => {
    await fakeControls.lose(await inDrive(1, "one"));
    await round();
    expect(await round()).toMatchObject({ done: true, checked: 0 });
    clock += 21 * HOUR;
    expect(await round()).toMatchObject({ checked: 1 });
    expect((await actions()).filter((a) => a === "missing")).toHaveLength(1);
  });

  it("carries on where it stopped when a tick runs out of time", async () => {
    for (const n of [1, 2, 3]) await inDrive(n, `photo ${n}`);
    let ticks = 0, r;
    const verify = deps.drive.verify;
    deps.drive = { ...deps.drive, verify: async (l) => { clock += 10_000; return verify(l); } };
    do r = await runAccount(deps, SAMPLE_USER, { deadline: clock + 9_000 });
    while (!r.done && ++ticks < 10);
    expect(ticks).toBeGreaterThan(1);
    expect((await sampleDb()).media_caretaker_runs).toHaveLength(1);
    expect((await sampleDb()).media_caretaker_runs[0]).toMatchObject({ state: "ok", checked: 3 });
  });

  it("sends a waiting phone photo, and lets the waiting copy go only once Drive matches", async () => {
    await db().insert("media_files", [fileRow({ id: id(5), kind: "photo", mime: "image/jpeg", name: "p.jpg", bytes: 5, source: "phone", device_ref: "IMG1" }) as never]);
    inbox.set("IMG1", new TextEncoder().encode("phone"));
    // Drive takes the bytes but reports something else: the copy here must stay.
    const get = vi.spyOn(fakeDrive, "get").mockResolvedValueOnce({ id: "x", name: "p.jpg", size: 1, sha256: null, md5: null, trashed: false, parents: [] });
    await round(true);
    expect(inbox.has("IMG1")).toBe(true);
    expect((await sampleDb()).media_locations).toHaveLength(0);
    get.mockRestore();
    await round(true);
    expect(inbox.has("IMG1")).toBe(false);
    expect((await sampleDb()).media_locations[0]).toMatchObject({ state: "verified" });
  });

  it("marks a full Drive, and gives one sign-in notice rather than one a night", async () => {
    await fakeControls.setQuota("a", 10_000, 9_990);
    await round();
    expect((await sampleDb()).media_drives[0].state).toBe("full");
    await fakeControls.signOut("a");
    for (let i = 0; i < 2; i++) { clock += 21 * HOUR; await round(); }
    expect((await sampleDb()).media_drives[0].state).toBe("needs_signin");
    expect((await actions()).filter((a) => a === "needs_signin")).toHaveLength(1);
  });

  it("empties the 30-day bin and dead uploads, leaving the original in Drive", async () => {
    const old = await inDrive(1, "one");
    await inDrive(2, "two");
    await db().update("media_files", { id: id(1) }, { trashed_at: new Date(clock - 31 * DAY).toISOString() });
    await db().update("media_files", { id: id(2) }, { trashed_at: new Date(clock - 2 * DAY).toISOString() });
    await db().insert("media_upload_sessions", [{ uploaded_by: SAMPLE_USER, media_id: id(2), drive_id: id(1), session_uri_sealed: "x", origin: "x", bytes_total: 9, fingerprint: "f", expires_at: new Date(clock - HOUR).toISOString() }]);
    await round();
    const all = await sampleDb();
    expect(all.media_files.map((f) => f.id)).toEqual([id(2)]);
    expect(all.media_upload_sessions).toHaveLength(0);
    expect(await fakeDrive.get("access:a", old)).toMatchObject({ trashed: false });
  });

  it("clears a client's clip that never went up, and touches no other", async () => {
    const old = new Date(clock - 2 * DAY).toISOString(), clip = (n: number, at = old) => fileRow({ id: id(n), source: "room", room_id: id(90), created_at: at });
    await inDrive(3, "really there");
    await db().update("media_files", { id: id(3) }, { source: "room", created_at: old });
    await db().insert("media_files", [clip(4), clip(5, new Date(clock).toISOString()), clip(6), clip(7)] as never);
    await db().insert("media_room_versions", [{ id: id(80), room_id: id(90), media_id: id(6), cut_name: "Film", number: 1 }]);
    await db().insert("media_upload_sessions", [{ uploaded_by: SAMPLE_USER, media_id: id(7), drive_id: id(1), session_uri_sealed: "x", origin: "x", bytes_total: 10, fingerprint: "x", expires_at: new Date(clock + DAY).toISOString() }]);
    await round();
    expect((await sampleDb()).media_files.map((f) => f.id).sort()).toEqual([id(3), id(5), id(6), id(7)]);
  });

  it("shows a missed round after 26 hours and logs it once", async () => {
    await round();
    expect((await caretakerView(deps, SAMPLE_USER)).missed).toBe(false);
    clock += 27 * HOUR;
    expect(await noticeMissed(deps, SAMPLE_USER)).toBe(true);
    expect((await caretakerView(deps, SAMPLE_USER)).missed).toBe(true);
    expect((await actions()).filter((a) => a === "missed")).toHaveLength(1);
    expect(reported).toEqual(["images-videos/caretaker/missed"]);
  });
});

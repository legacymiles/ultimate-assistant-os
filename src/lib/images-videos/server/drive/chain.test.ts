// The Drive chain on the sample Drive: order, full Drives, rooms and clients,
// removed members, adopted files, held originals.

import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SAMPLE_USER, whoIsAsking, type Who } from "../access";
import { repo, sampleDb, setSampleDb } from "../repo";
import { seal } from "../seal";
import { memoryStore } from "../../upload/store";
import { fakeControls, fakeDrive } from "./fake";
import { adoptOriginal, drives, revokeAll, trashOriginal, updateDrives, verifyLocation } from "./index";
import { playTicket, stream } from "./play";
import { driveRow, fileRow, testUploader } from "./testkit";
import { listUploads, startUpload, uploadState, wantedUploads } from "./uploads";

const id = (n: number) => `22222222-2222-4222-8222-${String(n).padStart(12, "0")}`;
const [D1, D2, F1, F2, F3, ROOM, GUEST] = [id(1), id(2), id(11), id(12), id(13), id(20), id(30)];
let dir: string, who: Who;
const guest = (): Who => ({ id: GUEST, email: "nova@example.com", name: "Nova", role: "guest", hubOwner: false, sample: true, db: repo(GUEST) });
const video = (name: string, text: string) => new File([text], name, { type: "video/mp4", lastModified: 1 });
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const server = () => repo(SAMPLE_USER, { as: "server" });
const read = async (ticket: string, as: Who) => (await stream(ticket.split("/").pop()!, null, async () => as, () => {})).text();

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), "iv-chain-"));
  process.env.IMAGES_VIDEOS_DATA_DIR = dir;
  const drive = (n: number, sub: string) => driveRow({ id: id(n), position: n, google_sub: sub, email: `${sub}@sample.invalid`, refresh_token_sealed: seal("drive-token", SAMPLE_USER, `refresh:${sub}`), limit_bytes: 15 * 1024 ** 3 });
  await setSampleDb({
    media_accounts: [{ user_id: SAMPLE_USER, created_at: new Date().toISOString(), reserve_bytes: 100, caretaker_on: true } as never],
    media_drives: [drive(1, "a") as never, drive(2, "b") as never],
  });
  who = (await whoIsAsking())!;
});
afterEach(async () => { await fs.rm(dir, { recursive: true, force: true }); });

const add = (over: Record<string, unknown>) => server().insert("media_files", [fileRow(over) as never]);

describe("the Drive chain", () => {
  it("waits for approval, then sends to the first Drive; a full one is skipped", async () => {
    await add({ id: F1, bytes: 5, approved_at: null });
    const { u } = testUploader();
    await u.hold(F1, video("clip.mp4", "hello"), "clip.mp4");
    await u.idle();
    expect(u.items()[0].phase).toBe("held");
    expect((await sampleDb()).media_upload_sessions).toHaveLength(0);

    // Google knows the first Drive is full before we do.
    await fakeControls.setQuota("a", 100, 100);
    await server().update("media_files", { id: F1 }, { approved_at: new Date().toISOString() });
    await u.check();
    await u.idle();
    expect(u.items()[0]).toMatchObject({ phase: "done", driveName: "b@sample.invalid" });
    expect((await drives(SAMPLE_USER)).map((d) => d.state)).toEqual(["full", "ready"]);
  });

  it("says before starting when no Drive has room", async () => {
    await server().update("media_drives", { id: { in: [D1, D2] } }, { limit_bytes: 1000, used_bytes: 900 });
    await add({ id: F1, bytes: 5000 });
    await expect(startUpload(who, { mediaId: F1, fingerprint: "x" }, "http://app.test")).rejects.toMatchObject({ status: 409, code: "no_room", button: { label: "Add a Drive" } });
    expect((await sampleDb()).media_upload_sessions).toHaveLength(0);
  });

  it("refuses a different file for a half-finished upload, and keeps the offset", async () => {
    await add({ id: F1, bytes: 10 });
    const first = await startUpload(who, { mediaId: F1, fingerprint: "one" }, "http://app.test");
    await fakeDrive.putPiece(first.url, new TextEncoder().encode("hell"), 0, 10);
    expect((await uploadState(who, first.upload.id)).offset).toBe(4);
    await expect(startUpload(who, { mediaId: F1, fingerprint: "two" }, "http://app.test")).rejects.toMatchObject({ code: "different_file" });
    expect((await startUpload(who, { mediaId: F1, fingerprint: "one" }, "http://app.test")).upload.id).toBe(first.upload.id);
  });

  it("after a reload asks for the same file, and takes only that one", async () => {
    await add({ id: F1, bytes: 5 });
    const store = memoryStore();
    const offline: typeof fetch = async () => { throw new TypeError("offline"); };
    const a = testUploader(store, offline);
    await a.u.add([{ file: video("clip.mp4", "hello"), mediaId: F1 }]);
    await a.u.idle();
    expect(a.u.items()[0]).toMatchObject({ phase: "paused" });
    // A large video is not copied into the browser: only the note survives.
    for (const h of await store.all()) { delete h.blob; await store.put(h); }

    const b = testUploader(store);
    await b.u.check();
    expect(b.u.items()[0]).toMatchObject({ phase: "needs_file", button: { action: "pick" } });
    expect(await b.u.resume(F1, video("clip.mp4", "HELLO"))).toBe(false);
    expect(await b.u.resume(F1, video("clip.mp4", "hello"))).toBe(true);
    await b.u.idle();
    expect(b.u.items()[0].phase).toBe("done");
  });

  it("pauses between pieces, stays paused after a reload or a dropped line, and carries on from there", async () => {
    await add({ id: F1, bytes: 5 });
    const store = memoryStore();
    let a: ReturnType<typeof testUploader> | null = null;
    const down: typeof fetch = async () => { await a!.u.pause(F1); throw new TypeError("offline"); };
    a = testUploader(store, down);
    await a.u.add([{ file: video("clip.mp4", "hello"), mediaId: F1 }]);
    await a.u.idle();
    expect(a.u.items()[0]).toMatchObject({ phase: "paused", button: { label: "Carry on" } });
    const b = testUploader(store);
    await b.u.check();
    b.u.online();
    await b.u.idle();
    expect(b.u.items()[0].phase).toBe("paused");
    expect(await b.u.resume(F1)).toBe(true);
    await b.u.idle();
    expect(b.u.items()[0].phase).toBe("done");
  });

  it("checks, spots a lost file, and keeps the order the owner chose", async () => {
    await add({ id: F1, bytes: 5 });
    const { u } = testUploader();
    await updateDrives(SAMPLE_USER, { order: [D2, D1] });
    expect((await drives(SAMPLE_USER)).map((d) => [d.id, d.position, d.isNext])).toEqual([[D2, 1, true], [D1, 2, false]]);
    await u.hold(F1, video("clip.mp4", "hello"), "clip.mp4");
    await u.idle();
    const [loc] = (await sampleDb()).media_locations;
    expect(loc).toMatchObject({ drive_id: D2, state: "verified", sha256: sha("hello") });
    expect(await wantedUploads(who)).toEqual([]);
    await fakeControls.corrupt(loc.drive_file_id);
    expect((await verifyLocation(loc.id)).state).toBe("mismatch");
    await fakeControls.signOut("b");
    await repo(SAMPLE_USER, { as: "server" }).update("media_drives", { id: D2 }, { state: "needs_signin" });
    expect((await verifyLocation(loc.id)).state).toBe("unreachable");
    await fakeControls.signOut("b", false);
    await fakeControls.lose(loc.drive_file_id);
    expect((await verifyLocation(loc.id)).state).toBe("missing");
    expect(await wantedUploads(who)).toEqual([F1]);
  });

  it("adopts a file already in Drive once, and leaves it where it is", async () => {
    await add({ id: F1, bytes: 3 });
    const folder = await fakeDrive.createFolder("access:b", "Old Photos", null, "old");
    const url = await fakeDrive.startUpload("access:b", { name: "old.jpg", mime: "image/jpeg", bytes: 3, parent: folder, appProperties: {} }, "x");
    const sent = await fakeDrive.putPiece(url, new TextEncoder().encode("abc"), 0, 3);
    const fileId = sent.state === "done" ? sent.file.id : "";
    expect(await adoptOriginal(SAMPLE_USER, F1, "nope")).toBe("not_visible");
    expect(await adoptOriginal(SAMPLE_USER, F1, fileId)).toBe("adopted");
    expect(await adoptOriginal(SAMPLE_USER, F1, fileId)).toBe("adopted");
    const locs = (await sampleDb()).media_locations;
    expect(locs).toHaveLength(1);
    expect(locs[0]).toMatchObject({ drive_id: D2, state: "uploaded", folder_path: "Old Photos", sha256: sha("abc") });

    await add({ id: F2, bytes: 3 });
    await revokeAll(SAMPLE_USER);
    expect(await adoptOriginal(SAMPLE_USER, F2, fileId)).toBe("no_drive");
    expect((await sampleDb()).media_drives.every((d) => d.refresh_token_sealed === null && d.state === "disconnected")).toBe(true);
  });

  it("moves an original to Drive's bin only when asked", async () => {
    await add({ id: F1, bytes: 5 });
    const { u } = testUploader();
    await u.hold(F1, video("clip.mp4", "hello"), "clip.mp4");
    await u.idle();
    const [loc] = (await sampleDb()).media_locations;
    await trashOriginal(F1);
    expect((await fakeDrive.get("access:a", loc.drive_file_id))?.trashed).toBe(true);
  });
});

describe("a client room", () => {
  beforeEach(async () => {
    await server().insert("media_rooms", [{ id: ROOM, name: "Nova", allow_upload: true, allow_download: false }]);
    await server().insert("media_room_members", [{ id: id(21), room_id: ROOM, member_user_id: GUEST, email: "nova@example.com" }]);
  });

  async function clientAdds() {
    // The uploader's calls arrive as the client: the same server functions, a different person.
    const file = video("cut.mp4", "footage");
    const started = await startUpload(guest(), { mediaId: F3, roomId: ROOM, fingerprint: "f", file: { name: file.name, mime: file.type, bytes: file.size } }, "http://app.test");
    return { started, file };
  }

  it("takes a client's footage into the owner's Drive without naming the Drive", async () => {
    const { started, file } = await clientAdds();
    expect(started.upload.driveName).toBe("");
    expect((await sampleDb()).media_files[0]).toMatchObject({ user_id: SAMPLE_USER, uploaded_by: GUEST, room_id: ROOM, source: "room" });
    await fakeDrive.putPiece(started.url, new Uint8Array(await file.arrayBuffer()), 0, file.size);
    const { finishUpload } = await import("./uploads");
    const done = await finishUpload(guest(), started.upload.id, sha("footage"));
    expect(done.receipt).toMatchObject({ state: "verified", driveName: "", folderPath: "", openUrl: "" });
    expect((await sampleDb()).media_locations[0].folder_path).toBe("Shoebox/Nova");
    expect(await listUploads(guest())).toEqual([]);
  });

  it("plays for a member, downloads only when the room allows, and stops the moment they are removed", async () => {
    const { started, file } = await clientAdds();
    await fakeDrive.putPiece(started.url, new Uint8Array(await file.arrayBuffer()), 0, file.size);
    const { finishUpload } = await import("./uploads");
    await finishUpload(guest(), started.upload.id, sha("footage"));

    const play = await playTicket(guest(), F3, false);
    expect(await read(play.url, guest())).toBe("footage");
    await expect(playTicket(guest(), F3, true)).rejects.toMatchObject({ status: 403, code: "no_download" });

    await server().update("media_rooms", { id: ROOM }, { allow_download: true });
    const dl = await playTicket(guest(), F3, true);
    expect(await read(dl.url, guest())).toBe("footage");
    // Switched off again: the ticket already handed out stops working.
    await server().update("media_rooms", { id: ROOM }, { allow_download: false });
    await expect(read(dl.url, guest())).rejects.toMatchObject({ code: "no_download" });
    // Somebody else holding the link gets nothing.
    await expect(read(play.url, { ...guest(), id: id(31) })).rejects.toMatchObject({ status: 404 });

    await server().update("media_room_members", { room_id: ROOM }, { revoked_at: new Date().toISOString() });
    await expect(read(play.url, guest())).rejects.toMatchObject({ status: 404 });
    await expect(playTicket(guest(), F3, false)).rejects.toMatchObject({ status: 404 });
  });

  it("refuses a client when uploading is off, and a guess at the owner's own file", async () => {
    await add({ id: F1, bytes: 5 });
    await expect(startUpload(guest(), { mediaId: F1, fingerprint: "x" }, "http://app.test")).rejects.toMatchObject({ status: 404 });
    await server().update("media_rooms", { id: ROOM }, { allow_upload: false });
    await expect(clientAdds()).rejects.toMatchObject({ status: 403, code: "no_upload" });
    await expect(playTicket(guest(), F1, false)).rejects.toMatchObject({ status: 404 });
  });
});

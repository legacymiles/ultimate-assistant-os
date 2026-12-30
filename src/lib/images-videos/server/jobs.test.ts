// The PC's two jobs through the real doors, on the sample Drive.

import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { POST as claim } from "@/app/api/images-videos/jobs/claim/route";
import { POST as result } from "@/app/api/images-videos/jobs/result/route";
import { GET as streamRoute } from "@/app/api/images-videos/stream/[ticket]/route";
import { sendToDrive } from "../../../../tools/images-videos-pc/helper.mjs";
import { SAMPLE_USER } from "./access";
import { fakeDrive } from "./drive/fake";
import { driveRow, fileRow, testUploader } from "./drive/testkit";
import { repo, sampleDb, setSampleDb } from "./repo";
import { seal } from "./seal";

const MEDIA = "44444444-4444-4444-8444-444444444444";
const ORIGIN = "http://app.test";
let dir: string;
const req = (p: string, body?: unknown, token = "pc-secret") =>
  new Request(`${ORIGIN}/api/images-videos/${p}`, { method: body === undefined ? "GET" : "POST", body: body === undefined ? undefined : JSON.stringify(body), headers: { authorization: `Bearer ${token}` } });
const none = { params: Promise.resolve({}) };
const json = async (r: Promise<Response>) => (await r).json();

beforeAll(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), "iv-jobs-"));
  process.env.IMAGES_VIDEOS_DATA_DIR = dir;
  process.env.IMAGES_VIDEOS_PC_TOKEN = "pc-secret";
  await setSampleDb({ media_drives: [driveRow({ id: "44444444-4444-4444-8444-000000000001", position: 1, google_sub: "a", email: "a@sample.invalid", refresh_token_sealed: seal("drive-token", SAMPLE_USER, "refresh:a") }) as never] });
});
afterAll(async () => {
  delete process.env.IMAGES_VIDEOS_PC_TOKEN;
  await fs.rm(dir, { recursive: true, force: true });
});

describe("work for the PC", () => {
  it("hands a safe video over once, takes back timed lines and a playable copy", async () => {
    await repo(SAMPLE_USER).insert("media_files", [fileRow({ id: MEDIA, name: "cut.mov", mime: "video/quicktime", bytes: 6 }) as never]);
    const { u } = testUploader();
    await u.hold(MEDIA, new Blob(["camera"], { type: "video/quicktime" }), "cut.mov");
    await u.idle();
    expect((await sampleDb()).media_jobs.map((j) => j.kind).sort()).toEqual(["review_copy", "transcribe"]);

    expect((await claim(req("jobs/claim", {}, "wrong"), none)).status).toBe(401);
    const first = (await json(claim(req("jobs/claim", {}), none))).job;
    const second = (await json(claim(req("jobs/claim", {}), none))).job;
    expect(second.id).not.toBe(first.id);
    expect((await json(claim(req("jobs/claim", {}), none))).job).toBeNull();
    const jobs = Object.fromEntries([first, second].map((j) => [j.kind, j]));

    const ticket = { params: Promise.resolve({ ticket: jobs.transcribe.sourceUrl.split("/").pop() }) };
    expect((await streamRoute(req("stream/x", undefined, "wrong"), ticket)).status).toBe(401);
    expect(await (await streamRoute(req("stream/x"), ticket)).text()).toBe("camera");

    await json(result(req("jobs/result", { jobId: jobs.transcribe.id, ok: true, lang: "en", engine: "whisper small", segments: [{ startMs: 42000, endMs: 43000, body: "take it from the top" }, { startMs: 1, endMs: 2, body: "  " }] }), none));
    expect((await sampleDb()).media_transcripts).toMatchObject([{ start_ms: 42000, body: "take it from the top" }]);

    const made = path.join(dir, "playable.mp4");
    await fs.writeFile(made, "h264 copy");
    const { url } = await json(result(req("jobs/result", { jobId: jobs.review_copy.id, wantUpload: 9 }), none));
    const sent = await sendToDrive(url, made, {}, (async (to: string, init: RequestInit) =>
      fakeDrive.putPiece(to, new Uint8Array(init.body as Buffer), 0, 9).then((s) => Response.json(s.state === "done" ? s.file : {}))) as typeof fetch);
    const done = await json(result(req("jobs/result", { jobId: jobs.review_copy.id, ok: true, driveFileId: sent.id, bytes: 9, sha256: createHash("sha256").update("h264 copy").digest("hex") }), none));
    expect(done).toEqual({ ok: true, state: "done" });
    expect((await sampleDb()).media_locations.map((l) => [l.role, l.state]).sort()).toEqual([["original", "verified"], ["review", "verified"]]);
  });
});

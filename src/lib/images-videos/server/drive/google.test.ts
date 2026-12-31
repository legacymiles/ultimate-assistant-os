// The real google.ts, the real routes and the real uploader, against a stand-in
// Google over real HTTP. No Google account is involved: that stays unverified.

import { createHash, randomBytes } from "node:crypto";
import { openAsBlob, promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SAMPLE_USER, whoIsAsking, type Who } from "../access";
import { repo, sampleDb, setSampleDb } from "../repo";
import { setDriveApi } from "./index";
import { startFakeGoogle } from "./fakeGoogle.testkit";
import { callback, connect } from "./oauth";
import { playTicket, stream } from "./play";
import { fileRow, testUploader } from "./testkit";

const SIZE = 320 * 1024 * 1024 + 12345;
const MEDIA = "11111111-1111-4111-8111-111111111111";
let dir: string, big: string, sha: string, google: Awaited<ReturnType<typeof startFakeGoogle>>, who: Who;

beforeAll(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), "iv-google-"));
  process.env.IMAGES_VIDEOS_DATA_DIR = dir;
  await setSampleDb({});
  google = await startFakeGoogle(dir);
  setDriveApi(google.api);
  who = (await whoIsAsking())!;
  big = path.join(dir, "big.mp4");
  const block = randomBytes(1024 * 1024), hash = createHash("sha256"), fh = await fs.open(big, "w");
  for (let at = 0, i = 0; at < SIZE; at += block.length, i++) {
    block.writeUInt32LE(i, 0);
    const part = block.subarray(0, Math.min(block.length, SIZE - at));
    hash.update(part);
    await fh.write(part);
  }
  await fh.close();
  sha = hash.digest("hex");
}, 120_000);

afterAll(async () => {
  setDriveApi(null);
  await google.close();
  await fs.rm(dir, { recursive: true, force: true });
});

async function signIn() {
  const go = connect(who, new Request("http://app.test/api/images-videos/drive/connect?back=welcome"));
  const to = new URL(go.headers.get("location")!);
  google.state.challenge = to.searchParams.get("code_challenge")!;
  const cookie = go.headers.get("set-cookie")!.split(";")[0];
  const back = await callback(who, new Request(`http://app.test/api/images-videos/drive/callback?code=c&state=${encodeURIComponent(to.searchParams.get("state")!)}`, { headers: { cookie } }));
  return { to, back: back.headers.get("location")! };
}

describe("connecting a Drive", () => {
  it("asks for drive.file only, offline, with PKCE, and refuses when the box is unticked", async () => {
    google.state.scope = "openid email";
    const no = await signIn();
    expect(no.to.searchParams.get("scope")).toBe("openid email https://www.googleapis.com/auth/drive.file");
    expect(no.to.searchParams.get("access_type")).toBe("offline");
    expect(no.to.searchParams.get("prompt")).toBe("consent select_account");
    expect(no.to.searchParams.get("code_challenge_method")).toBe("S256");
    expect(no.back).toBe("/apps/images-videos/welcome?drive=no_permission");
    expect((await sampleDb()).media_drives).toHaveLength(0);
  });

  it("seals the sign-in and reconnects the same account into the same row", async () => {
    google.state.scope = "openid email https://www.googleapis.com/auth/drive.file";
    expect((await signIn()).back).toBe("/apps/images-videos/welcome?drive=ok");
    expect((await signIn()).back).toBe("/apps/images-videos/welcome?drive=ok");
    const rows = (await sampleDb()).media_drives;
    expect(rows).toHaveLength(1);
    expect(rows[0].limit_bytes).toBe(google.state.limit);
    expect(rows[0].refresh_token_sealed).toMatch(/^v1\./);
    expect(JSON.stringify(rows)).not.toContain("refresh-g-1");
  });

  it("refuses a callback this browser did not start", async () => {
    const go = connect(who, new Request("http://app.test/api/images-videos/drive/connect"));
    const state = new URL(go.headers.get("location")!).searchParams.get("state")!;
    const res = await callback(who, new Request(`http://app.test/api/images-videos/drive/callback?code=c&state=${encodeURIComponent(state)}`));
    expect(res.headers.get("location")).toBe("/apps/images-videos/storage?drive=expired");
  });
});

describe("a large upload", () => {
  it("survives a dropped connection, resumes at the right byte, verifies, and keeps memory bounded", async () => {
    await repo(SAMPLE_USER).insert("media_files", [fileRow({ id: MEDIA, name: "big.mp4", bytes: SIZE }) as never]);
    google.state.dropAt = 150 * 1024 * 1024 + 100_000;
    const offsets: number[] = [];
    let peak = 0;
    const before = process.memoryUsage().arrayBuffers;
    const spy: typeof fetch = (url, init) => {
      const m = /bytes (\d+)-/.exec((init?.headers as Record<string, string>)?.["content-range"] ?? "");
      if (m) offsets.push(Number(m[1]));
      peak = Math.max(peak, process.memoryUsage().arrayBuffers - before);
      return fetch(url, init);
    };
    const { u, store } = testUploader(undefined, spy);
    await u.hold(MEDIA, await openAsBlob(big, { type: "video/mp4" }), "big.mp4");
    await u.idle();
    const item = u.items()[0];
    expect(item.error).toBeNull();
    expect(item.phase).toBe("done");
    expect(item.receipt?.state).toBe("verified");
    expect(google.state.drops).toBe(1);
    expect(google.state.origins.at(-1)).toBe("http://app.test");
    // Carried on from the last whole 256 KiB block Google kept, not from zero.
    const resumed = Math.floor((150 * 1024 * 1024 + 100_000) / 262144) * 262144;
    expect(offsets.some((o) => o >= resumed && o <= resumed + 262144 * 2)).toBe(true);
    expect(offsets.filter((o) => o === 0)).toHaveLength(1);
    expect(google.state.received).toBeLessThan(SIZE + 9 * 1024 * 1024);
    const loc = (await sampleDb()).media_locations[0];
    expect(loc).toMatchObject({ state: "verified", bytes: SIZE, sha256: sha, folder_path: "Shoebox/Loose" });
    // Checked, so the device's copy is let go.
    expect(await store.all()).toHaveLength(0);
    console.log(`peak extra buffer memory: ${(peak / 1024 / 1024).toFixed(0)} MB for a ${(SIZE / 1024 / 1024).toFixed(0)} MB file`);
    expect(peak).toBeLessThan(200 * 1024 * 1024);
    expect((await sampleDb()).media_upload_sessions[0].session_uri_sealed).not.toContain("127.0.0.1");
  }, 180_000);

  it("plays it back by byte range, and downloads it under its real name", async () => {
    const t = await playTicket(who, MEDIA, false);
    const res = await stream(t.url.split("/").pop()!, "bytes=1048576-1048675", async () => who, () => {});
    expect(res.status).toBe(206);
    expect(res.headers.get("content-range")).toBe(`bytes 1048576-1048675/${SIZE}`);
    expect(res.headers.get("content-type")).toBe("video/mp4");
    expect(res.headers.get("content-disposition")).toBe("inline");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    const got = Buffer.from(await res.arrayBuffer());
    const fh = await fs.open(big);
    const want = Buffer.alloc(100);
    await fh.read(want, 0, 100, 1048576);
    await fh.close();
    expect(got.equals(want)).toBe(true);
    expect(google.state.ranges).toContain("bytes=1048576-1048675");

    await repo(SAMPLE_USER).update("media_files", { id: MEDIA }, { name: 'Nova "v2" né;\r\n.mp4' });
    const d = await playTicket(who, MEDIA, true);
    const file = await stream(d.url.split("/").pop()!, "bytes=0-9", async () => who, () => {});
    expect(file.headers.get("content-disposition")).toBe(`attachment; filename="Nova _v2_ n____.mp4"; filename*=UTF-8''Nova%20%22v2%22%20n%C3%A9%3B__.mp4`);
    await file.body?.cancel();
    await expect(stream("forged.ticket", null, async () => who, () => {})).rejects.toMatchObject({ status: 403 });
  });
});

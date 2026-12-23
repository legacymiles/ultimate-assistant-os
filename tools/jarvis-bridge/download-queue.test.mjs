import { describe, expect, it, vi } from "vitest";

import { BUSY_MS, ERROR_MS, IDLE_MS, drainOnce, nextDelay, startDrain } from "./download-queue.mjs";

const conn = { hub: "https://hub.test", token: "t0ken" };
const RUNNER = "https://hub.test/api/social-import/queue/runner";

const ok = (body) => ({ ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) });
const bad = (status, text = "nope") => ({ ok: false, status, json: async () => ({}), text: async () => text });

/**
 * A fake hub. `calls` records every op in order, which is the thing worth
 * asserting: the helper must never say "done" for a video it did not store.
 */
function hub({ job = null, sign = { url: "https://storage.test/put", key: "k" }, putOk = true } = {}) {
  const calls = [];
  const fetchImpl = vi.fn(async (url, init) => {
    if (url === RUNNER && init?.body instanceof FormData) {
      calls.push("multipart");
      return ok({ ok: true });
    }
    if (url === RUNNER) {
      const body = JSON.parse(init.body);
      calls.push(body.op);
      if (body.op === "claim") return ok({ job });
      if (body.op === "sign") return ok(sign);
      return ok({ ok: true });
    }
    calls.push("storage-put");
    return putOk ? ok({}) : bad(500, "storage down");
  });
  return { calls, fetchImpl };
}

const aJob = { id: "j1", url: "https://fb.com/reel/1", platform: "facebook", app: "viral-studio" };
const aVideo = { video: Buffer.from("film").toString("base64"), contentType: "video/mp4", ext: "mp4" };

describe("draining one job", () => {
  it("does nothing when the queue is empty", async () => {
    const { calls, fetchImpl } = hub({ job: null });
    const grab = vi.fn();
    const out = await drainOnce({ conn, fetchImpl, grab, onLog: () => {} });
    expect(out).toEqual({ idle: true });
    expect(grab).not.toHaveBeenCalled();
    expect(calls).toEqual(["claim"]);
  });

  it("downloads the job and hands the file to Storage, then says done", async () => {
    const { calls, fetchImpl } = hub({ job: aJob });
    const grab = vi.fn(async () => aVideo);
    const out = await drainOnce({ conn, fetchImpl, grab, onLog: () => {} });
    expect(out.done).toBe(true);
    expect(out.bytes).toBe(4);
    expect(calls).toEqual(["claim", "sign", "storage-put", "done"]);
    expect(grab).toHaveBeenCalledWith(expect.objectContaining({ url: aJob.url }));
  });

  it("sends the bytes through the site when there is no Storage", async () => {
    const { calls, fetchImpl } = hub({ job: aJob, sign: { local: true } });
    const out = await drainOnce({ conn, fetchImpl, grab: async () => aVideo, onLog: () => {} });
    expect(out.done).toBe(true);
    expect(calls).toEqual(["claim", "sign", "multipart"]);
  });

  it("carries the helper's own sentence back as the failure", async () => {
    const { calls, fetchImpl } = hub({ job: aJob });
    const grab = vi.fn(async () => {
      throw new Error("Instagram only shows this to a signed-in account.");
    });
    const out = await drainOnce({ conn, fetchImpl, grab, onLog: () => {} });
    expect(out.failed).toBe(true);
    expect(calls).toEqual(["claim", "fail"]);
    const failCall = fetchImpl.mock.calls.find(([, init]) => init?.body?.includes?.('"fail"'));
    expect(JSON.parse(failCall[1].body).error).toContain("signed-in account");
  });

  // The job must not be marked done when the upload is what broke, or the
  // owner is told the video is ready and there is nothing there.
  it("fails the job when Storage refuses the file", async () => {
    const { calls, fetchImpl } = hub({ job: aJob, putOk: false });
    const out = await drainOnce({ conn, fetchImpl, grab: async () => aVideo, onLog: () => {} });
    expect(out.failed).toBe(true);
    expect(calls).toContain("fail");
    expect(calls).not.toContain("done");
  });

  it("throws when the hub refuses the claim, so the loop backs off", async () => {
    const fetchImpl = vi.fn(async () => bad(401, "unauthorized"));
    await expect(drainOnce({ conn, fetchImpl, grab: async () => aVideo, onLog: () => {} })).rejects.toThrow(/401/);
  });

  it("authenticates every call to the hub", async () => {
    const { fetchImpl } = hub({ job: aJob });
    await drainOnce({ conn, fetchImpl, grab: async () => aVideo, onLog: () => {} });
    for (const [url, init] of fetchImpl.mock.calls) {
      if (url !== RUNNER) continue;
      expect(init.headers.Authorization).toBe("Bearer t0ken");
    }
  });
});

// A silent loop and a loop that never started look identical in the log, which
// is how the first restart of this feature could not be told apart from a
// failure. Each of these says its piece once.
describe("saying it is alive", () => {
  const settle = () => new Promise((r) => setTimeout(r, 30));

  it("names the hub it is watching, once, however many quiet polls it makes", async () => {
    const said = [];
    const drain = vi.fn(async () => ({ idle: true }));
    const stop = startDrain({
      profileDir: ".",
      onLog: (...p) => said.push(p.join(" ")),
      findHub: () => conn,
      drain,
      startMs: 0,
    });
    await settle();
    stop();
    expect(drain).toHaveBeenCalled();
    expect(said.filter((l) => l.includes("watching https://hub.test"))).toHaveLength(1);
  });

  it("says why nothing downloads when there is no hub to ask", async () => {
    const said = [];
    const stop = startDrain({
      profileDir: ".",
      onLog: (...p) => said.push(p.join(" ")),
      findHub: () => null,
      startMs: 0,
    });
    await settle();
    stop();
    expect(said).toHaveLength(1);
    expect(said[0]).toContain("Same memory everywhere");
  });

  it("keeps the bridge up when the hub throws", async () => {
    const said = [];
    const stop = startDrain({
      profileDir: ".",
      onLog: (...p) => said.push(p.join(" ")),
      findHub: () => conn,
      drain: async () => {
        throw new Error("claim → 401 unauthorized");
      },
      startMs: 0,
    });
    await settle();
    stop();
    expect(said.some((l) => l.includes("paused") && l.includes("401"))).toBe(true);
  });
});

describe("how often it asks", () => {
  it("waits quietly when idle, asks straight away after a video, backs off on trouble", () => {
    expect(nextDelay({ idle: true })).toBe(IDLE_MS);
    expect(nextDelay({ done: true })).toBe(BUSY_MS);
    expect(nextDelay({ failed: true })).toBe(BUSY_MS);
    expect(nextDelay(null)).toBe(ERROR_MS);
    expect(nextDelay({ error: true })).toBe(ERROR_MS);
  });
});

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// ---------------------------------------------------------------------------
// The seam the unit tests cannot see: does the PC helper's half actually fit
// the hub's half?
//
// Both sides passed their own tests while speaking different languages once
// before in this repo, and a queue that drops work is exactly the bug the queue
// exists to fix — so this drives the REAL helper (tools/jarvis-bridge/
// download-queue.mjs) against the REAL route handlers and the REAL store, with
// only yt-dlp and the network replaced. No Supabase: docStore falls back to
// files, which is also the path a locally-run hub takes.
// ---------------------------------------------------------------------------

const UID = "test-owner";
let dir = "";

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "dlqueue-"));
  // Must be set before the modules below are imported: docStore reads these
  // into module-level constants at import time.
  vi.stubEnv("RECALL_DATA_DIR", dir);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
});

afterAll(() => {
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});

// The token check itself is mcpAuth's business and is tested there; here it
// stands in for "a helper that presented the right token".
vi.mock("@/lib/jarvis/server/mcpAuth", () => ({
  mcpContext: () => ({ available: true, userId: UID, profileId: "owner", db: null }),
}));

const RUNNER = "https://hub.test/api/social-import/queue/runner";
const conn = { hub: "https://hub.test", token: "t0ken" };

/**
 * The helper is plain JavaScript, so TypeScript infers its parameters from the
 * real yt-dlp call it normally makes. Stating the shape the test drives it with
 * is honest about that: the contract under test is the ops it sends, which the
 * fake hub below asserts.
 */
type Drain = (args: {
  conn: { hub: string; token: string };
  profileDir: string;
  fetchImpl: (url: string, init: RequestInit) => Promise<Response>;
  grab: () => Promise<{ video: string; contentType: string; ext: string; size?: number }>;
  onLog: () => void;
}) => Promise<{ idle?: boolean; done?: boolean; failed?: boolean; bytes?: number }>;

const helper = async (): Promise<{ drainOnce: Drain }> =>
  (await import("../../../tools/jarvis-bridge/download-queue.mjs")) as unknown as { drainOnce: Drain };

/** Routes the helper's fetch calls into the actual route handler. */
async function fetchImpl(url: string, init: RequestInit): Promise<Response> {
  const { POST } = await import("@/app/api/social-import/queue/runner/route");
  if (url !== RUNNER) throw new Error(`unexpected url ${url}`);
  return POST(new Request(url, init));
}

describe("the helper against the real hub routes", () => {
  it("parks a failed download, drains it, and ends with a playable file", async () => {
    const { park, readQueue, downloadUrl } = await import("./server/downloadQueueStore");
    const { drainOnce } = await helper();

    // 1. The server door gives up on a link and parks it.
    const job = await park(UID, {
      url: "https://www.facebook.com/reel/123",
      platform: "facebook",
      app: "viral-studio",
      why: "Facebook hands a server no video at all any more",
    });
    expect(job?.state).toBe("queued");

    const parked = await readQueue(UID);
    expect(parked.jobs).toHaveLength(1);
    // Nothing has asked for work yet, so the phone must not claim the PC is on.
    expect(parked.pcOnline).toBe(false);

    // 2. The PC wakes and drains it. yt-dlp is the only thing stood in for.
    const grab = vi.fn(async () => ({
      video: Buffer.from("a real mp4 would go here").toString("base64"),
      contentType: "video/mp4",
      ext: "mp4",
      size: 24,
    }));
    const out = await drainOnce({ conn, profileDir: dir, fetchImpl, grab, onLog: () => {} });
    expect(out.done).toBe(true);
    expect(grab).toHaveBeenCalledWith(expect.objectContaining({ url: "https://www.facebook.com/reel/123" }));

    // 3. The job is finished, the bytes are real, and the PC now reads as on.
    const after = await readQueue(UID);
    expect(after.jobs[0].state).toBe("done");
    expect(after.jobs[0].bytes).toBe(24);
    expect(after.pcOnline).toBe(true);
    expect(await downloadUrl(UID, after.jobs[0].id)).toBeTruthy();
  });

  it("hands out nothing twice, so two helpers cannot duplicate a download", async () => {
    const { park } = await import("./server/downloadQueueStore");
    const { drainOnce } = await helper();
    await park(UID, { url: "https://www.instagram.com/reel/9", platform: "instagram", app: "cook-connect", why: "w" });

    const grab = async () => ({ video: Buffer.from("x").toString("base64"), contentType: "video/mp4", ext: "mp4" });
    const first = await drainOnce({ conn, profileDir: dir, fetchImpl, grab, onLog: () => {} });
    const second = await drainOnce({ conn, profileDir: dir, fetchImpl, grab, onLog: () => {} });

    expect(first.done).toBe(true);
    expect(second.idle).toBe(true);
  });

  it("records a refusal against the job instead of losing it", async () => {
    const { park, readQueue } = await import("./server/downloadQueueStore");
    const { drainOnce } = await helper();
    const job = await park(UID, {
      url: "https://www.facebook.com/reel/private",
      platform: "facebook",
      app: "viral-studio",
      why: "w",
    });

    const out = await drainOnce({
      conn,
      profileDir: dir,
      fetchImpl,
      grab: async () => {
        throw new Error("Facebook only shows this video to a signed-in account.");
      },
      onLog: () => {},
    });
    expect(out.failed).toBe(true);

    const after = await readQueue(UID);
    const mine = after.jobs.find((j) => j.id === job?.id);
    // Still queued, because one refusal is under the retry limit — the video is
    // not given up on, and the reason is on the job for the owner to read.
    expect(mine?.state).toBe("queued");
    expect(mine?.tries).toBe(1);
    expect(mine?.error).toContain("signed-in account");
  });
});

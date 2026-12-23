import { describe, expect, it } from "vitest";

import {
  addJob,
  claimNext,
  failJob,
  finishJob,
  forgetJob,
  isPending,
  MAX_JOBS,
  MAX_TRIES,
  pendingCount,
  retryJob,
  statusLine,
  STALE_RUNNING_MS,
  sweep,
  worthParking,
  type QueuedDownload,
} from "./downloadQueue";

const T0 = Date.parse("2026-12-23T12:00:00.000Z");

function park(jobs: QueuedDownload[], url: string, at = T0, id = url) {
  return addJob(jobs, { url, platform: "facebook", app: "viral-studio", why: "no server route" }, at, id);
}

describe("parking a link", () => {
  it("keeps it as a queued job with the reason it waited", () => {
    const { job, added } = park([], "https://fb.com/reel/1");
    expect(added).toBe(true);
    expect(job.state).toBe("queued");
    expect(job.tries).toBe(0);
    expect(job.why).toBe("no server route");
    expect(isPending(job)).toBe(true);
  });

  it("names it after the link until something better is known", () => {
    const { job } = park([], "https://fb.com/reel/1");
    expect(job.title).toBe("https://fb.com/reel/1");
    const titled = addJob([], { url: "u", platform: "x", app: "a", title: " Dinner ", why: "w" }, T0, "i");
    expect(titled.job.title).toBe("Dinner");
  });

  // The owner pastes the same reel again when nothing seems to happen. That
  // must not become two downloads of the same video.
  it("hands back the waiting job instead of queueing a duplicate", () => {
    const first = park([], "https://fb.com/reel/1");
    const second = park(first.jobs, "https://fb.com/reel/1");
    expect(second.added).toBe(false);
    expect(second.job.id).toBe(first.job.id);
    expect(second.jobs).toHaveLength(1);
  });

  it("does queue it again once the old one is settled", () => {
    const first = park([], "https://fb.com/reel/1");
    const done = finishJob(first.jobs, first.job.id, "k", 10, T0);
    const again = park(done, "https://fb.com/reel/1", T0, "second");
    expect(again.added).toBe(true);
    expect(again.jobs).toHaveLength(2);
  });

  it("will not park a bare web page, because the PC would find the same nothing", () => {
    expect(worthParking("web")).toBe(false);
    expect(worthParking("facebook")).toBe(true);
    expect(worthParking("instagram")).toBe(true);
    expect(worthParking("youtube")).toBe(true);
  });
});

describe("the PC taking work", () => {
  it("takes the oldest queued job and marks it running", () => {
    const a = park([], "a", T0, "a");
    const b = park(a.jobs, "b", T0 + 1000, "b");
    const { job, jobs } = claimNext(b.jobs, T0 + 2000);
    expect(job?.id).toBe("a");
    expect(jobs.find((j) => j.id === "a")?.state).toBe("running");
    expect(jobs.find((j) => j.id === "b")?.state).toBe("queued");
  });

  it("hands out nothing when the queue is empty", () => {
    expect(claimNext([], T0).job).toBeNull();
  });

  it("does not hand the same job to two pollers", () => {
    const a = park([], "a", T0, "a");
    const first = claimNext(a.jobs, T0 + 1);
    const second = claimNext(first.jobs, T0 + 2);
    expect(first.job?.id).toBe("a");
    expect(second.job).toBeNull();
  });

  // The lid closes mid-download: nothing fails, nothing reports. Without this
  // the job sits in "running" for ever and the video never arrives.
  it("puts a job the PC abandoned back in the queue", () => {
    const a = park([], "a", T0, "a");
    const claimed = claimNext(a.jobs, T0);
    expect(claimed.job?.state).toBe("running");

    const tooSoon = claimNext(claimed.jobs, T0 + STALE_RUNNING_MS - 1);
    expect(tooSoon.job).toBeNull();
    expect(tooSoon.jobs[0].state).toBe("running");

    const later = claimNext(claimed.jobs, T0 + STALE_RUNNING_MS + 1);
    expect(later.job?.id).toBe("a");
    expect(later.job?.state).toBe("running");
    expect(later.job?.tries).toBe(1);
  });

  it("stops reviving a job that keeps killing the helper", () => {
    let jobs = park([], "a", T0, "a").jobs;
    let at = T0;
    for (let i = 0; i < MAX_TRIES; i++) {
      at += STALE_RUNNING_MS + 1;
      jobs = claimNext(jobs, at).jobs;
    }
    at += STALE_RUNNING_MS + 1;
    const final = claimNext(jobs, at);
    expect(final.job).toBeNull();
    expect(final.jobs[0].tries).toBeGreaterThanOrEqual(MAX_TRIES);
  });
});

describe("how a go ends", () => {
  it("records the finished file", () => {
    const a = park([], "a", T0, "a");
    const jobs = finishJob(a.jobs, "a", "uid/a.mp4", 2048, T0 + 5);
    expect(jobs[0].state).toBe("done");
    expect(jobs[0].key).toBe("uid/a.mp4");
    expect(jobs[0].bytes).toBe(2048);
    expect(jobs[0].finishedAt).toBeTruthy();
  });

  it("clears a stale error when a retry succeeds", () => {
    const a = park([], "a", T0, "a");
    const failed = failJob(a.jobs, "a", "network dropped", T0 + 1);
    const ok = finishJob(failed, "a", "k", 1, T0 + 2);
    expect(ok[0].error).toBeUndefined();
  });

  it("queues it again under the retry limit, and fails it at the limit", () => {
    let jobs = park([], "a", T0, "a").jobs;
    for (let i = 1; i < MAX_TRIES; i++) {
      jobs = failJob(jobs, "a", `try ${i}`, T0 + i);
      expect(jobs[0].state).toBe("queued");
      expect(jobs[0].tries).toBe(i);
    }
    jobs = failJob(jobs, "a", "last", T0 + 99);
    expect(jobs[0].state).toBe("failed");
    expect(jobs[0].error).toBe("last");
  });

  it("truncates a runaway error message", () => {
    const a = park([], "a", T0, "a");
    const jobs = failJob(a.jobs, "a", "x".repeat(900), T0 + 1);
    expect(jobs[0].error).toHaveLength(400);
  });

  it("takes a failed job back by hand with a clean slate", () => {
    let jobs = park([], "a", T0, "a").jobs;
    for (let i = 0; i < MAX_TRIES; i++) jobs = failJob(jobs, "a", "no", T0 + i);
    expect(jobs[0].state).toBe("failed");
    jobs = retryJob(jobs, "a");
    expect(jobs[0].state).toBe("queued");
    expect(jobs[0].tries).toBe(0);
    expect(claimNext(jobs, T0 + 500).job?.id).toBe("a");
  });

  it("forgets one on request", () => {
    const a = park([], "a", T0, "a");
    expect(forgetJob(a.jobs, "a")).toHaveLength(0);
  });
});

describe("keeping the list sane", () => {
  it("drops jobs older than the keep window", () => {
    const old = park([], "old", T0, "old").jobs;
    const kept = sweep(old, T0 + 8 * 86_400_000);
    expect(kept).toHaveLength(0);
  });

  it("keeps a week-old job that is still inside the window", () => {
    const old = park([], "old", T0, "old").jobs;
    expect(sweep(old, T0 + 6 * 86_400_000)).toHaveLength(1);
  });

  it("caps how many it keeps", () => {
    let jobs: QueuedDownload[] = [];
    for (let i = 0; i < MAX_JOBS + 10; i++) jobs = park(jobs, `u${i}`, T0 + i, `i${i}`).jobs;
    expect(jobs).toHaveLength(MAX_JOBS);
    // The newest survive: the oldest is the one nobody is waiting for any more.
    expect(jobs.at(-1)?.id).toBe(`i${MAX_JOBS + 9}`);
  });

  it("counts what is still waiting", () => {
    const a = park([], "a", T0, "a");
    const b = park(a.jobs, "b", T0 + 1, "b");
    const some = finishJob(b.jobs, "a", "k", 1, T0 + 2);
    expect(pendingCount(some)).toBe(1);
  });
});

describe("what the owner reads", () => {
  const base = park([], "a", T0, "a").job;

  it("promises nothing it cannot keep while the PC is off", () => {
    const line = statusLine(base, false);
    expect(line).toContain("next time your PC is on");
    expect(line).toContain("can be closed");
  });

  it("says it is in line when the PC is on", () => {
    expect(statusLine(base, true)).toContain("Waiting its turn");
  });

  it("says plainly when it is running, done or failed", () => {
    expect(statusLine({ ...base, state: "running" }, true)).toContain("Downloading on your PC");
    expect(statusLine({ ...base, state: "done" }, true)).toContain("Saved");
    expect(statusLine({ ...base, state: "failed", error: "private video" }, true)).toContain("private video");
  });

  it("never shows jargon the owner would have to decode", () => {
    for (const state of ["queued", "running", "done", "failed"] as const) {
      for (const online of [true, false]) {
        const line = statusLine({ ...base, state, error: "nope" }, online);
        expect(line).not.toMatch(/127\.0\.0\.1|bridge|yt-dlp|localhost|null|undefined/i);
      }
    }
  });
});

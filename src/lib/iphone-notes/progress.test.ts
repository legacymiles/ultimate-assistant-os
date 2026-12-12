// ---------------------------------------------------------------------------
// What the card says while a build runs.
//
// The two that matter most are the two honest ones: a thread the PC has
// forgotten must say so rather than look like one still thinking, and a thread
// that ended without links must say THAT rather than claim it shipped. Both
// states left a card reading "building" for days before they were named.
// ---------------------------------------------------------------------------

import { describe, expect, it, vi } from "vitest";
import type { WorkDigest } from "@/lib/new-jarvis/workbench";

vi.mock("@/lib/new-jarvis/bridge", () => ({
  BridgeError: class extends Error {},
  call: vi.fn(),
  knownFolder: () => "",
  probe: vi.fn(),
}));

const { readProgress, stillRunning } = await import("./progress");

const digest = (over: Partial<WorkDigest> = {}): WorkDigest => ({
  status: "thinking",
  busy: true,
  cursor: 0,
  usd: 0,
  said: "",
  steps: [],
  gate: null,
  error: "",
  notes: [],
  dropped: false,
  ...over,
});

const step = (tool: string, status = "ok") => ({ tool, status, title: `${tool} something` });

describe("readProgress", () => {
  it("says it is starting before anything has happened", () => {
    expect(readProgress(null)).toMatchObject({ phase: "starting", line: "Starting on your PC…" });
  });

  it("counts the steps so there is something to watch", () => {
    const p = readProgress(digest({ steps: [step("Read"), step("Edit")] }));
    expect(p.phase).toBe("working");
    expect(p.line).toBe("Working · 2 steps so far");
  });

  it("says one step, not 1 steps", () => {
    expect(readProgress(digest({ steps: [step("Read")] })).line).toBe("Working · 1 step so far");
  });

  it("shows only the last few steps, so a card never becomes a log", () => {
    const many = ["a", "b", "c", "d", "e", "f"].map((t) => step(t));
    const p = readProgress(digest({ steps: many }));
    expect(p.steps).toHaveLength(4);
    expect(p.steps.at(-1)?.tool).toBe("f");
  });

  it("names a thread the PC has forgotten instead of leaving it on building", () => {
    const p = readProgress(digest({ status: "missing" }));
    expect(p.phase).toBe("lost");
    expect(p.line).toMatch(/no longer has this build/i);
    expect(stillRunning(p)).toBe(false);
  });

  it("puts a permission gate above everything else", () => {
    const p = readProgress(
      digest({ gate: { gateId: "g1", name: "push", title: "Push the branch", why: "", risk: "" }, steps: [step("Read")] }),
    );
    expect(p.phase).toBe("asking");
    expect(p.gate).toBe("Push the branch");
  });

  it("reads the two links it was told to finish on", () => {
    const p = readProgress(
      digest({
        status: "ended",
        busy: false,
        said: "All done.\nPR: https://github.com/o/r/pull/9\nPreview: https://site.app/apps/x",
      }),
    );
    expect(p.phase).toBe("ended");
    expect(p.pr).toBe("https://github.com/o/r/pull/9");
    expect(p.preview).toBe("https://site.app/apps/x");
    expect(p.line).toMatch(/done/i);
    expect(stillRunning(p)).toBe(false);
  });

  it("does not claim it shipped when it ended with no link", () => {
    const p = readProgress(digest({ status: "ended", busy: false, said: "I couldn't get the typecheck passing." }));
    expect(p.phase).toBe("ended");
    expect(p.pr).toBe("");
    expect(p.preview).toBe("");
    expect(p.line).toMatch(/without leaving a link/i);
  });

  it("treats `Preview: none` as no preview", () => {
    const p = readProgress(digest({ status: "ended", busy: false, said: "PR: https://x/1\nPreview: none — it is behind a login" }));
    expect(p.pr).toBe("https://x/1");
    expect(p.preview).toBe("");
  });

  it("carries an error through for the card to show", () => {
    expect(readProgress(digest({ error: "the helper stopped answering" })).error).toBe("the helper stopped answering");
  });

  it("keeps a failed step marked, so it is not read as progress", () => {
    const p = readProgress(digest({ steps: [step("Bash", "failed")] }));
    expect(p.steps[0].status).toBe("failed");
  });
});

describe("stillRunning", () => {
  it("keeps watching anything that can still change", () => {
    for (const phase of ["starting", "working", "asking"] as const) {
      expect(stillRunning({ phase, line: "", steps: [], gate: "", pr: "", preview: "", error: "" })).toBe(true);
    }
  });
});

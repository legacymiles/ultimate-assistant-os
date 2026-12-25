import { describe, expect, it } from "vitest";
import { autoFileable, filings, fixBrief, slugOf } from "./autofile";
import { weigh, type ErrorEntry } from "./log";

const NOW = new Date("2026-12-24T12:00:00.000Z");
const SITE = "https://bighomieai.com";

const entry = (over: Partial<ErrorEntry> = {}): ErrorEntry => ({
  id: "hub-abc",
  site: "hub",
  kind: "render",
  message: "Cannot read properties of undefined (reading 'song')",
  stack: "Error: boom\n  at MotionLab (motion-lab.js:12)",
  urls: ["/apps/motion-lab"],
  agents: ["Windows Chrome", "iPhone Safari"],
  count: 6,
  firstSeen: "2026-12-24T09:00:00.000Z",
  lastSeen: "2026-12-24T11:30:00.000Z",
  ...over,
});

const w = (over: Partial<ErrorEntry> = {}, release?: string) => weigh(entry(over), NOW, release);

describe("crashes that file themselves", () => {
  it("files a crash that is hurting people now", () => {
    expect(autoFileable(w())).toBe(true);
  });

  it("will not file what is only noise", () => {
    expect(autoFileable(w({ kind: "console", count: 400 }))).toBe(false);
    // One person, once, and not urgent on its own weight.
    expect(autoFileable(w({ kind: "caught", count: 1, agents: ["Windows Chrome"] }))).toBe(false);
    // Nothing anyone has hit in a fortnight.
    expect(autoFileable(w({ lastSeen: "2026-12-01T00:00:00.000Z" }))).toBe(false);
  });

  it("files once, and never what is already fixed", () => {
    expect(autoFileable(w({ filedAt: "2026-12-24T07:15:00.000Z" }))).toBe(false);
    expect(autoFileable(w({ resolvedAt: "2026-12-24T07:15:00.000Z" }))).toBe(false);
  });

  it("needs an app to file it against", () => {
    expect(slugOf(w())).toBe("motion-lab");
    expect(autoFileable(w({ urls: ["/login"] }))).toBe(false);
  });

  it("lets a one-browser regression through, because the cause is one commit away", () => {
    const lone = { count: 1, agents: ["Windows Chrome"] };
    expect(autoFileable(w({ ...lone, firstRelease: "eeee48f" }, "eeee48f"))).toBe(true);
    expect(autoFileable(w({ ...lone, firstRelease: "73784ce" }, "eeee48f"))).toBe(false);
  });

  it("writes a brief that can be worked from without asking the owner anything", () => {
    const brief = fixBrief(w({ firstRelease: "eeee48f" }, "eeee48f"), SITE);
    expect(brief).toContain("Cannot read properties of undefined");
    expect(brief).toContain("at MotionLab");
    expect(brief).toContain("git show eeee48f");
    expect(brief).toContain("site_errors");
    expect(brief).toContain("hub-abc");
    expect(brief.length).toBeLessThanOrEqual(3_800);
  });

  it("files one row per crash, in that app's folder", () => {
    const rows = filings([w(), w({ id: "hub-xyz", urls: ["/apps/cook-connect/play"] }), w({ kind: "console" })], SITE);
    expect(rows.map((r) => r.folder)).toEqual(["app:motion-lab", "app:cook-connect"]);
    expect(rows[0].id).toBe("hub-abc");
  });
});

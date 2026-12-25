import { describe, expect, it } from "vitest";
import { byImpact, record, weigh, type ErrorEntry, type ErrorLog } from "./log";

const NOW = new Date("2026-12-24T12:00:00.000Z");

const entry = (over: Partial<ErrorEntry> = {}): ErrorEntry => ({
  id: "hub-1",
  site: "hub",
  kind: "caught",
  message: "something broke",
  stack: "",
  urls: ["/apps/motion-lab"],
  agents: ["Windows Chrome"],
  count: 1,
  firstSeen: "2026-12-24T11:00:00.000Z",
  lastSeen: "2026-12-24T11:00:00.000Z",
  ...over,
});

describe("which errors actually matter", () => {
  it("puts a crash screen above a console warning", () => {
    const crash = weigh(entry({ kind: "render" }), NOW);
    const noise = weigh(entry({ kind: "console", count: 300 }), NOW);
    expect(crash.score).toBeGreaterThan(noise.score);
    expect(crash.why).toContain("shows a crash screen");
  });

  it("marks a crash first seen on the live deploy as new, and ranks it up", () => {
    const fresh = weigh(entry({ firstRelease: "eeee48f" }), NOW, "eeee48f");
    const old = weigh(entry({ firstRelease: "73784ce" }), NOW, "eeee48f");
    expect(fresh.isNew).toBe(true);
    expect(old.isNew).toBe(false);
    expect(fresh.score).toBeGreaterThan(old.score);
    expect(fresh.why).toContain("new since this deploy");
  });

  it("does not claim a regression when the deploy is unknown", () => {
    expect(weigh(entry({ firstRelease: "eeee48f" }), NOW).isNew).toBe(false);
    expect(weigh(entry(), NOW, "eeee48f").isNew).toBe(false);
  });

  it("counts browsers as people, and says how many", () => {
    const many = weigh(entry({ agents: ["iPhone Safari", "Windows Chrome", "Android Chrome"] }), NOW);
    expect(many.score).toBeGreaterThan(weigh(entry(), NOW).score);
    expect(many.why).toContain("3 browsers");
  });

  it("lets an error nobody has hit in a fortnight fall down the list", () => {
    const stale = weigh(entry({ kind: "render", lastSeen: "2026-12-04T11:00:00.000Z" }), NOW);
    const today = weigh(entry({ kind: "render" }), NOW);
    expect(stale.score).toBeLessThan(today.score);
    expect(stale.why).toContain("not seen in a week");
    expect(today.why).toContain("seen today");
  });

  it("calls a fresh crash on many browsers 'now' and an old warning 'watch'", () => {
    const bad = weigh(entry({ kind: "render", firstRelease: "r1", count: 40, agents: ["a", "b", "c"] }), NOW, "r1");
    expect(bad.urgency).toBe("now");
    expect(weigh(entry({ kind: "console", lastSeen: "2026-12-01T00:00:00.000Z" }), NOW).urgency).toBe("watch");
  });

  it("orders the whole log worst first, and leaves fixed ones out", () => {
    const log: ErrorLog = {
      entries: [
        entry({ id: "a", kind: "console" }),
        entry({ id: "b", kind: "render", firstRelease: "r1", agents: ["a", "b", "c"] }),
        entry({ id: "c", kind: "dead" }),
        entry({ id: "d", kind: "render", resolvedAt: NOW.toISOString() }),
      ],
    };
    const ranked = byImpact(log, NOW, "r1");
    expect(ranked.map((r) => r.entry.id)).toEqual(["b", "c", "a"]);
  });

  it("records which deploy an error arrived on, and which one last saw it", () => {
    const first = record({ entries: [] }, { site: "hub", kind: "dead", message: "x", release: "r1" }, NOW);
    expect(first.entry.firstRelease).toBe("r1");
    const again = record(first.log, { site: "hub", kind: "dead", message: "x", release: "r2" }, NOW);
    expect(again.entry.firstRelease).toBe("r1");
    expect(again.entry.lastRelease).toBe("r2");
    expect(again.entry.count).toBe(2);
  });
});

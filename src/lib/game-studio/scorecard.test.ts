import { describe, expect, it } from "vitest";
import { CATEGORY_FLOOR, GENRES, RELEASE_BAR, evaluate, scorecardText, testsFor, testsFromRun, type Scorecard } from "./scorecard";
import type { PlaytestRun } from "./types";

const full = (score: (max: number) => number = (m) => m): Scorecard["categories"] =>
  GENRES.shooter.categories.map((c) => ({ id: c.id, score: score(c.max), evidence: "shots/x.png", problems: [] }));

const allPass = (multiplayer: boolean): Scorecard["tests"] => testsFor("shooter", multiplayer).map((t) => ({ id: t.id, status: "pass", evidence: "ok" }));

const card = (over: Partial<Scorecard> = {}): Scorecard => ({
  id: "c1",
  at: "2026-12-12T00:00:00Z",
  genre: "shooter",
  judge: "test",
  multiplayer: false,
  categories: full(),
  tests: allPass(false),
  ...over,
});

const run = (over: Partial<PlaytestRun> = {}): PlaytestRun => ({
  id: "r1",
  at: "2026-12-12T00:00:00Z",
  url: "/x",
  build: "dev",
  launched: true,
  seconds: 20,
  fps: { avg: 70, p5: 45, min: 30 },
  consoleErrors: [],
  checks: [
    { id: "launched", label: "", pass: true, detail: "ready" },
    { id: "moved", label: "", pass: true, detail: "5 m" },
    { id: "fired", label: "", pass: false, detail: "no ammo change" },
  ],
  captures: [],
  ...over,
});

describe("shooter scorecard", () => {
  it("categories add up to exactly 100", () => {
    expect(GENRES.shooter.categories.reduce((a, c) => a + c.max, 0)).toBe(100);
  });

  it("knows nothing about one game's theme", () => {
    const text = JSON.stringify(GENRES).toLowerCase();
    for (const w of ["angel", "demon", "industrial", "god", "faith"]) expect(text).not.toContain(w);
  });

  it("full marks with every critical test passing is release-ready", () => {
    const v = evaluate(card());
    expect(v.total).toBe(100);
    expect(v.releaseReady).toBe(true);
    expect(v.blockers).toEqual([]);
  });

  it("a high average cannot hide one broken critical test", () => {
    const tests = allPass(false).map((t) => (t.id === "reload" ? { ...t, status: "fail" as const, evidence: "never refilled" } : t));
    const v = evaluate(card({ tests }));
    expect(v.total).toBe(100);
    expect(v.releaseReady).toBe(false);
    expect(v.blockers[0]).toMatch(/Critical failing: Reload/);
  });

  it("an untested critical test blocks release", () => {
    const tests = allPass(false).filter((t) => t.id !== "turn");
    expect(evaluate(card({ tests })).blockers).toContain("Critical not tested: Camera turns all the way round.");
  });

  it("one weak category blocks release even above the bar", () => {
    const cats = full().map((c) => (c.id === "audio" ? { ...c, score: 5 } : c));
    const v = evaluate(card({ categories: cats }));
    expect(v.total).toBe(95);
    expect(v.total).toBeGreaterThanOrEqual(RELEASE_BAR);
    expect(5 / 10).toBeLessThan(CATEGORY_FLOOR);
    expect(v.releaseReady).toBe(false);
  });

  it("a score with no evidence counts as zero", () => {
    const cats = full().map((c) => (c.id === "graphics" ? { ...c, evidence: " " } : c));
    const v = evaluate(card({ categories: cats }));
    expect(v.total).toBe(90);
    expect(v.blockers.some((b) => /no evidence/.test(b))).toBe(true);
  });

  it("clamps scores to the category's points", () => {
    const cats = full((m) => m + 50);
    expect(evaluate(card({ categories: cats })).total).toBe(100);
  });

  it("multiplayer games must prove two clients agree", () => {
    expect(testsFor("shooter", true).some((t) => t.id === "sync")).toBe(true);
    expect(testsFor("shooter", false).some((t) => t.id === "sync")).toBe(false);
    const v = evaluate(card({ multiplayer: true }));
    expect(v.releaseReady).toBe(false);
    expect(v.blockers).toContain("Critical not tested: Two clients agree on movement, hits and eliminations.");
  });

  it("fills tests from a playtest run and leaves the rest not-run", () => {
    const t = Object.fromEntries(testsFromRun("shooter", false, run()).map((x) => [x.id, x]));
    expect(t.launch.status).toBe("pass");
    expect(t.move.status).toBe("pass");
    expect(t.fire.status).toBe("fail");
    expect(t.fps.status).toBe("pass");
    expect(t["no-errors"].status).toBe("pass");
    expect(t.turn.status).toBe("not-run");
    expect(t["no-walk-through"].status).toBe("not-run");
  });

  it("fails the fps and error tests from the run's own numbers", () => {
    const t = Object.fromEntries(testsFromRun("shooter", false, run({ fps: { avg: 60, p5: 20, min: 9 }, consoleErrors: ["boom"] })).map((x) => [x.id, x]));
    expect(t.fps.status).toBe("fail");
    expect(t["no-errors"].status).toBe("fail");
  });

  it("with no run, everything is not-run", () => {
    expect(testsFromRun("shooter", false, undefined).every((x) => x.status === "not-run")).toBe(true);
  });

  it("prints a plain-text card", () => {
    const s = scorecardText(card());
    expect(s).toMatch(/100\/100 — release-ready/);
    expect(s).toMatch(/PASS Weapon fires/);
  });
});

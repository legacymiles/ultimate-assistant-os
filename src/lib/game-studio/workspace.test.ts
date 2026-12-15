import { describe, expect, it } from "vitest";
import { assetCounts, captureSrc, manifestRows, previewLinks, regenerateRequest, runSummary, stageStrip, TABS } from "./workspace";
import type { AssetEntry, PlaytestRun } from "./types";

const asset = (id: string, status: AssetEntry["status"], required = true): AssetEntry =>
  ({ id, kind: "character", name: id, required, status, usedIn: [] }) as AssetEntry;

describe("Game Studio workspace", () => {
  it("lists every panel the brief asks for", () => {
    expect(TABS.map((t) => t.id)).toEqual(["pipeline", "references", "blueprint", "characters", "environment", "animation", "assets", "engine", "playtests", "qa", "issues", "versions"]);
  });

  it("marks the stages before the current one done", () => {
    const s = stageStrip("playtest");
    expect(s.find((x) => x.id === "construction")?.state).toBe("done");
    expect(s.find((x) => x.id === "playtest")?.state).toBe("current");
    expect(s.find((x) => x.id === "final")?.state).toBe("todo");
  });

  it("puts missing and stand-in assets first", () => {
    const rows = manifestRows([asset("b", "sourced"), asset("a", "placeholder"), asset("c", "missing"), asset("d", "missing", false)]);
    expect(rows.map((r) => r.id)).toEqual(["c", "d", "a", "b"]);
    expect(manifestRows(rows, "placeholder").map((r) => r.id)).toEqual(["a"]);
    expect(assetCounts(rows)).toMatchObject({ missing: 2, placeholder: 1, sourced: 1 });
  });

  it("only calls a run clean when it launched, passed every check and logged no errors", () => {
    const base = { id: "r", at: "", url: "", build: "", launched: true, seconds: 10, fps: { avg: 90, p5: 60, min: 50 }, consoleErrors: [], captures: [] } as unknown as PlaytestRun;
    expect(runSummary({ ...base, checks: [{ id: "a", label: "", pass: true, detail: "" }] }).ok).toBe(true);
    expect(runSummary({ ...base, checks: [{ id: "a", label: "", pass: false, detail: "" }] }).ok).toBe(false);
    expect(runSummary({ ...base, checks: [], consoleErrors: ["x"] }).ok).toBe(false);
    expect(runSummary({ ...base, fps: null, checks: [] }).fps).toBe("not measured");
  });

  it("shows uploaded captures and not paths on the PC that played", () => {
    expect(captureSrc("/api/game-studio/media?k=a")).toBe("/api/game-studio/media?k=a");
    expect(captureSrc("tools/game-qa/projects/x/run/00.png")).toBeNull();
  });

  it("falls back to the play link when a project has no previews", () => {
    expect(previewLinks({ playUrl: "/apps/x" })).toHaveLength(1);
    expect(previewLinks({})).toEqual([]);
  });

  it("files a regenerate request naming only that section", () => {
    expect(regenerateRequest("God's Army", "animation", "use the run cycle")).toMatch(/animation section of God's Army's blueprint.*run cycle/);
  });
});

import { describe, expect, it } from "vitest";
import { barValue, checkVideo, helperProblem, isVideo, isWorking, statusLine, uploadType, wearLine } from "./ownVideo";

const mb = 1024 * 1024;

describe("which files are taken", () => {
  it("knows a video by type, or by name when the browser gave none", () => {
    expect(isVideo("video/mp4", "a.mp4")).toBe(true);
    expect(isVideo("", "clip.MOV")).toBe(true);
    expect(isVideo("image/png", "a.mp4")).toBe(false);
    expect(isVideo("", "notes.txt")).toBe(false);
  });

  it("sends a type the helper accepts", () => {
    expect(uploadType("video/webm", "a.webm")).toBe("video/webm");
    expect(uploadType("", "a.mov")).toBe("video/quicktime");
    expect(uploadType("", "a.mp4")).toBe("video/mp4");
  });

  it("allows 5–60 s under 200 MB, and recommends 15–30", () => {
    const f = { type: "video/mp4", name: "me.mp4", size: 20 * mb };
    expect(checkVideo(f, 20)).toEqual({ ok: true });
    expect(checkVideo(f, null)).toEqual({ ok: true });
    expect(checkVideo(f, 8).hint).toMatch(/15–30/);
    expect(checkVideo(f, 45).hint).toMatch(/first 30 seconds/);
    expect(checkVideo(f, 3).problem).toMatch(/only 3\.0 seconds/);
    expect(checkVideo(f, 90).problem).toMatch(/under a minute/);
    expect(checkVideo({ ...f, size: 300 * mb }, 20).problem).toMatch(/200 MB/);
    expect(checkVideo({ ...f, size: 0 }, 20).ok).toBe(false);
    expect(checkVideo({ ...f, type: "image/jpeg", name: "me.jpg" }, null).problem).toMatch(/isn't a video/);
  });
});

describe("what it says", () => {
  it("names each stage in plain words", () => {
    expect(statusLine({ state: "preparing", problem: "", progress: 0, wearing: "alex" })).toMatch(/Getting your video ready/);
    expect(statusLine({ state: "building", problem: "", progress: 10, wearing: "alex" })).toMatch(/every frame/);
    expect(statusLine({ state: "building", problem: "", progress: 50, wearing: "alex" })).toMatch(/Finding your face/);
    expect(statusLine({ state: "building", problem: "", progress: 95, wearing: "alex" })).toMatch(/nearly done/);
    expect(statusLine({ state: "failed", problem: "No face found.", progress: null, wearing: "alex" })).toBe("No face found.");
    expect(statusLine({ state: "ready", problem: "", progress: null, wearing: "own" })).toBe(wearLine("own"));
    expect(statusLine({ state: "idle", problem: "", progress: null, wearing: "alex" })).toBe("");
    expect(statusLine(null)).toBe("");
  });

  it("says which face he wears", () => {
    expect(wearLine("own")).toMatch(/your face/);
    expect(wearLine("alex")).toMatch(/Alex's face/);
  });

  it("turns helper failures into something to do", () => {
    expect(helperProblem(404, "")).toMatch(/older version/);
    expect(helperProblem(0, "Failed to fetch")).toMatch(/isn't connected/);
    expect(helperProblem(409, "Already making one.")).toBe("Already making one.");
  });
});

describe("the progress bar", () => {
  it("spends the first tenth on the upload and the rest on the build", () => {
    expect(barValue(0.5, null)).toBeCloseTo(0.05);
    expect(barValue(null, { state: "preparing", progress: 0 })).toBeCloseTo(0.1);
    expect(barValue(null, { state: "building", progress: 50 })).toBeCloseTo(0.55);
    expect(barValue(null, { state: "ready", progress: null })).toBe(1);
    expect(barValue(null, null)).toBe(0);
  });

  it("polls only while it works", () => {
    expect(isWorking("building")).toBe(true);
    expect(isWorking("preparing")).toBe(true);
    expect(isWorking("ready")).toBe(false);
    expect(isWorking(undefined)).toBe(false);
  });
});

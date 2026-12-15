import { describe, expect, it } from "vitest";
import { faceArgs, parseWear } from "./face.mjs";
import {
  MAX_BYTES,
  checkClip,
  checkUpload,
  enoughFaces,
  explainBuildFail,
  noteFor,
  parseWearChoice,
  readLine,
} from "./own-face.mjs";

describe("which face the live face wears", () => {
  it("wears the owner's own face with no moves when asked", () => {
    const a = faceArgs({ own: true });
    expect(a[a.indexOf("--avatar_id") + 1]).toBe("own_face");
    expect(a).not.toContain("--customvideo_config");
    expect(a[a.indexOf("--listenport") + 1]).toBe("8010");
  });

  it("is still Alex with his moves by default", () => {
    const a = faceArgs({ hasMoves: true });
    expect(a[a.indexOf("--avatar_id") + 1]).toBe("alex_live");
    expect(a).toContain("--customvideo_config");
  });

  it("reads the saved choice, and anything odd is Alex", () => {
    expect(parseWear('{"wear":"own"}')).toBe("own");
    expect(parseWear('{"wear":"alex"}')).toBe("alex");
    expect(parseWear('{"wear":"../../evil"}')).toBe("alex");
    expect(parseWear("not json")).toBe("alex");
    expect(parseWear(undefined)).toBe("alex");
  });

  it("takes only alex or own from the page — never a path or an id", () => {
    expect(parseWearChoice({ wear: "alex" })).toBe("alex");
    expect(parseWearChoice({ wear: "own" })).toBe("own");
    expect(parseWearChoice({ wear: "alex_live" })).toBeNull();
    expect(parseWearChoice({ wear: "C:/x" })).toBeNull();
    expect(parseWearChoice({})).toBeNull();
    expect(parseWearChoice(null)).toBeNull();
  });
});

describe("what the upload accepts", () => {
  it("takes a video under the cap", () => {
    expect(checkUpload({ contentType: "video/mp4", length: "1000" })).toBeNull();
    expect(checkUpload({ contentType: "video/quicktime", length: 5_000_000 })).toBeNull();
    expect(checkUpload({ contentType: "video/webm; codecs=vp9", length: 10 })).toBeNull();
  });

  it("refuses what isn't a video, is empty, or is too big — in words", () => {
    expect(checkUpload({ contentType: "image/png", length: 10 })?.status).toBe(415);
    expect(checkUpload({ contentType: "application/json", length: 10 })?.problem).toMatch(/isn't a video/);
    expect(checkUpload({ contentType: "", length: 10 })?.status).toBe(415);
    expect(checkUpload({ contentType: "video/mp4", length: undefined })?.status).toBe(411);
    expect(checkUpload({ contentType: "video/mp4", length: "0" })?.status).toBe(411);
    const big = checkUpload({ contentType: "video/mp4", length: MAX_BYTES + 1 });
    expect(big?.status).toBe(413);
    expect(big?.problem).toMatch(/200 MB/);
  });

  it("needs at least five seconds of video", () => {
    expect(checkClip(20)).toBe("");
    expect(checkClip(5)).toBe("");
    expect(checkClip(2.4)).toMatch(/only 2\.4 seconds/);
    expect(checkClip(Number.NaN)).toMatch(/couldn't read/);
  });
});

describe("following the build", () => {
  it("reads progress and the face count out of its output", () => {
    expect(readLine("PROGRESS 40")).toEqual({ progress: 40 });
    expect(readLine("  PROGRESS 100\r")).toEqual({ progress: 100 });
    expect(readLine("FACES 700 750")).toEqual({ faces: 700, frames: 750 });
    expect(readLine("reading images...")).toBeNull();
  });

  it("refuses a face that was mostly not found", () => {
    expect(enoughFaces(700, 750)).toBe(true);
    expect(enoughFaces(100, 750)).toBe(false);
    expect(enoughFaces(0, 0)).toBe(false);
  });

  it("says why it stopped, in plain words", () => {
    expect(explainBuildFail("torch.cuda.OutOfMemoryError: CUDA out of memory", 1)).toMatch(/graphics card/);
    expect(explainBuildFail("ModuleNotFoundError: No module named 'face_alignment'", 1)).toMatch(/face_alignment/);
    expect(explainBuildFail("moov atom not found", 1)).toMatch(/couldn't read that video/);
    expect(explainBuildFail("something new", 3)).toMatch(/code 3.*own-face\.log/);
  });

  it("says why Alex is away while it builds", () => {
    expect(noteFor({ state: "building", stoppedFace: true })).toMatch(/stopped to free the graphics card/);
    expect(noteFor({ state: "preparing", stoppedFace: false })).toMatch(/waits/);
    expect(noteFor({ state: "ready", stoppedFace: true })).toBe("");
  });
});

import { describe, expect, it } from "vitest";
import { CLIP_EXTS, clipFileName } from "./clips.mjs";

describe("naming an uploaded clip", () => {
  it("keeps the extension and never the user's name", () => {
    expect(clipFileName("My Gym Day 🔥.MOV", "abc123")).toEqual({ id: "cabc123", ext: "mov" });
    expect(clipFileName("../../windows/system32.mp4", "x1")).toEqual({ id: "cx1", ext: "mp4" });
  });
  it("refuses what is not a video", () => {
    expect(clipFileName("song.mp3")).toBeNull();
    expect(clipFileName("evil.exe")).toBeNull();
  });
  it("treats a name with no extension as mp4, and gives fresh ids", () => {
    expect(clipFileName("clip")?.ext).toBe("mp4");
    expect(clipFileName("a.mp4")?.id).not.toBe(clipFileName("a.mp4")?.id);
    expect(CLIP_EXTS).toContain("webm");
  });
});

describe("measuring how busy a clip is", () => {
  it("reads a still clip as 0 and a changing one as more", async () => {
    const { motionFrom, MOTION_W, MOTION_H } = await import("./clips.mjs");
    const px = MOTION_W * MOTION_H;
    expect(motionFrom(Buffer.alloc(px * 4, 100))).toEqual([0, 0]);
    const moving = Buffer.concat([Buffer.alloc(px, 0), Buffer.alloc(px, 255), Buffer.alloc(px, 0), Buffer.alloc(px, 51)]);
    expect(motionFrom(moving)).toEqual([1, 0.2]);
  });
});

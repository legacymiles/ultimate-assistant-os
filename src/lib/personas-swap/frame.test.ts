import { describe, expect, it } from "vitest";
import { clipLength, framePolicy, stillSource } from "./frame";

const ready = { state: "ready" as const, videoUrl: "https://files.test/clip.mp4" };

describe("clipLength", () => {
  it("writes seconds the way a player does", () => {
    expect(clipLength(9)).toBe("0:09");
    expect(clipLength(72)).toBe("1:12");
    expect(clipLength(600)).toBe("10:00");
  });

  it("adds an hour column only when there is one", () => {
    expect(clipLength(3723)).toBe("1:02:03");
    expect(clipLength(3599)).toBe("59:59");
  });

  it("says nothing rather than something wrong", () => {
    // A <video> reports NaN before metadata, Infinity for a stream, and 0 for
    // a file it could not read. None of those is a length.
    expect(clipLength(Number.NaN)).toBeNull();
    expect(clipLength(Number.POSITIVE_INFINITY)).toBeNull();
    expect(clipLength(0)).toBeNull();
    expect(clipLength(-4)).toBeNull();
    expect(clipLength(null)).toBeNull();
    expect(clipLength(undefined)).toBeNull();
  });

  it("rounds to the nearest second", () => {
    expect(clipLength(11.6)).toBe("0:12");
    expect(clipLength(59.7)).toBe("1:00");
  });
});

describe("framePolicy", () => {
  it("paints a ready clip that is near the screen", () => {
    expect(framePolicy(ready, true)).toBe("frame");
  });

  it("costs nothing until the tile is near the screen", () => {
    // The shelf holds up to 60 clips and each frame is a range request over
    // the owner's phone data.
    expect(framePolicy(ready, false)).toBe("glyph");
  });

  it("has nothing to paint before the PC has the video", () => {
    expect(framePolicy({ state: "link", videoUrl: undefined }, true)).toBe("glyph");
    expect(framePolicy({ state: "fetching", videoUrl: undefined }, true)).toBe("glyph");
    expect(framePolicy({ state: "failed", videoUrl: undefined }, true)).toBe("glyph");
  });

  it("does not trust a ready clip with no file", () => {
    expect(framePolicy({ state: "ready", videoUrl: undefined }, true)).toBe("glyph");
    expect(framePolicy({ state: "ready", videoUrl: "" }, true)).toBe("glyph");
  });
});

describe("stillSource", () => {
  it("seeks past the first instant so a frame actually paints", () => {
    expect(stillSource("https://files.test/clip.mp4")).toBe("https://files.test/clip.mp4#t=0.1");
  });

  it("keeps a signed query string intact", () => {
    expect(stillSource("https://files.test/clip.mp4?token=abc&x=1")).toBe(
      "https://files.test/clip.mp4?token=abc&x=1#t=0.1",
    );
  });
});

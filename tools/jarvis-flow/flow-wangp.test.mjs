import { describe, expect, it } from "vitest";
import { asDataUrl, decodeDataUrl, sizeFor } from "./flow-wangp.mjs";

describe("sizeFor", () => {
  it("is 16:9, to match what Flow hands back", () => {
    const { width, height } = sizeFor("1k");
    expect(width / height).toBeCloseTo(16 / 9, 2);
  });

  it("stays under a megapixel, which is what the 6 GB card finishes", () => {
    const { width, height } = sizeFor("1k");
    expect(width * height).toBeLessThan(1_000_000);
  });

  it("defaults to 1k rather than guessing, for an unknown size", () => {
    expect(sizeFor("banana")).toEqual(sizeFor("1k"));
    expect(sizeFor()).toEqual(sizeFor("1k"));
  });
});

describe("asDataUrl", () => {
  it("wraps bytes so the helper takes them as a reference", () => {
    const url = asDataUrl(Buffer.from([1, 2, 3]), "image/png");
    expect(url).toBe(`data:image/png;base64,${Buffer.from([1, 2, 3]).toString("base64")}`);
  });

  it("gives nothing for nothing, so a missing lead is simply no reference", () => {
    expect(asDataUrl(null)).toBe("");
    expect(asDataUrl(Buffer.alloc(0))).toBe("");
  });

  it("refuses a content type that is not an image", () => {
    // A mislabelled download must not become a data: URL claiming to be script.
    expect(asDataUrl(Buffer.from([1]), "text/html")).toMatch(/^data:image\/jpeg;/);
  });
});

describe("decodeDataUrl", () => {
  it("round-trips the bytes", () => {
    const bytes = Buffer.from("hello");
    const back = decodeDataUrl(asDataUrl(bytes, "image/webp"));
    expect(back.bytes.equals(bytes)).toBe(true);
    expect(back.contentType).toBe("image/webp");
  });

  it("takes the extension from the declared type, not the request", () => {
    // The helper's README: WanGP returns JPEG even when the path asked for png.
    expect(decodeDataUrl("data:image/jpeg;base64,AAAA").ext).toBe("jpg");
    expect(decodeDataUrl("data:image/png;base64,AAAA").ext).toBe("png");
    expect(decodeDataUrl("data:image/webp;base64,AAAA").ext).toBe("webp");
  });

  it("says no rather than throwing when it is not an image data URL", () => {
    expect(decodeDataUrl("")).toBeNull();
    expect(decodeDataUrl("https://example.com/a.jpg")).toBeNull();
    expect(decodeDataUrl("data:text/html;base64,AAAA")).toBeNull();
  });
});

describe("sizeFor with a reference image", () => {
  it("drops to a size this card can actually draw", () => {
    // 1280x720 with a reference fails with "unsufficient VRAM" on the 6 GB
    // card; 960x544 renders in 19s. Measured, not guessed.
    expect(sizeFor("1k", { withRefs: true })).toEqual({ width: 960, height: 544 });
    expect(sizeFor("2k", { withRefs: true })).toEqual({ width: 960, height: 544 });
  });

  it("leaves the full size alone when there is no reference", () => {
    expect(sizeFor("1k", { withRefs: false })).toEqual({ width: 1280, height: 720 });
    expect(sizeFor("1k")).toEqual({ width: 1280, height: 720 });
    expect(sizeFor("2k")).toEqual({ width: 1920, height: 1088 });
  });
});

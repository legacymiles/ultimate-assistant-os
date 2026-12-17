import { afterEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { BadImageError, dominantColour, imageSize, pngToRgb, samplePixels, toWebp } from "./pixels";

// Outside Cloudflare there is no binding, so these run the sharp engine unless a
// test hands one in.
vi.mock("@opennextjs/cloudflare", () => ({
  getCloudflareContext: vi.fn(() => {
    throw new Error("not on Cloudflare");
  }),
}));

afterEach(() => {
  vi.mocked(getCloudflareContext).mockImplementation(() => {
    throw new Error("not on Cloudflare");
  });
});

function useBinding(IMAGES: unknown) {
  vi.mocked(getCloudflareContext).mockImplementation(() => ({ env: { IMAGES } }) as never);
}

// Four distinct columns, so a decoder that slips a pixel or a filter shows.
const W = 7;
const H = 5;
const source = Uint8Array.from({ length: W * H * 3 }, (_, i) => {
  const x = Math.floor(i / 3) % W;
  const y = Math.floor(i / 3 / W);
  return [x * 36, y * 50, (x + y) * 20][i % 3];
});
const picture = () => sharp(Buffer.from(source), { raw: { width: W, height: H, channels: 3 } });

describe("pngToRgb", () => {
  it("reads an RGB PNG back exactly, whatever filters the encoder chose", async () => {
    const png = await picture().png({ adaptiveFiltering: true }).toBuffer();
    expect(Array.from(pngToRgb(png))).toEqual(Array.from(source));
  });

  it("drops the alpha channel", async () => {
    const png = await picture().ensureAlpha(0.5).png().toBuffer();
    expect(Array.from(pngToRgb(png))).toEqual(Array.from(source));
  });

  it("reads a palette PNG", async () => {
    const png = await sharp({ create: { width: 3, height: 3, channels: 3, background: { r: 200, g: 40, b: 8 } } }).png({ palette: true }).toBuffer();
    const rgb = pngToRgb(png);
    expect(rgb.length).toBe(27);
    expect(Array.from(rgb.subarray(0, 3))).toEqual([200, 40, 8]);
  });

  it("reads a greyscale PNG", async () => {
    const png = await sharp({ create: { width: 2, height: 2, channels: 3, background: { r: 90, g: 90, b: 90 } } }).toColourspace("b-w").png().toBuffer();
    expect(Array.from(pngToRgb(png))).toEqual(new Array(12).fill(90));
  });

  it("refuses something that is not a PNG", () => {
    expect(() => pngToRgb(new Uint8Array(20))).toThrow();
  });
});

describe("on a plain Node host", () => {
  it("turns a sideways photo upright, shrinks it and drops its metadata", async () => {
    const jpeg = await sharp({ create: { width: 3000, height: 1000, channels: 3, background: { r: 10, g: 200, b: 30 } } })
      .jpeg()
      .withMetadata({ orientation: 6 })
      .toBuffer();
    const out = await toWebp(jpeg, { width: 2048, height: 2048, quality: 84 });
    expect([out.width, out.height]).toEqual([683, 2048]);
    const meta = await sharp(out.data).metadata();
    expect(meta.format).toBe("webp");
    expect(meta.exif).toBeUndefined();
    expect(meta.orientation).toBeUndefined();
  });

  it("never enlarges", async () => {
    const out = await toWebp(await picture().png().toBuffer(), { width: 480, quality: 74 });
    expect([out.width, out.height]).toEqual([W, H]);
  });

  it("names the most common colour", async () => {
    const png = await sharp({ create: { width: 40, height: 40, channels: 3, background: { r: 10, g: 200, b: 30 } } }).png().toBuffer();
    expect(await dominantColour(png)).toEqual({ r: 8, g: 200, b: 24 });
  });

  it("squashes to the size asked for", async () => {
    expect((await samplePixels(await picture().png().toBuffer(), 3, 3)).length).toBe(27);
  });

  it("says when bytes are not a picture", async () => {
    await expect(imageSize(Buffer.from("not a picture"))).rejects.toBeInstanceOf(BadImageError);
  });
});

describe("with Cloudflare's Images binding", () => {
  it("asks for a still picture that is never enlarged, and reports the new size", async () => {
    const calls: unknown[] = [];
    useBinding({
      info: async () => ({ format: "image/webp", width: 480, height: 320 }),
      input: () => ({
        transform: (t: unknown) => ({
          output: async (o: unknown) => {
            calls.push([t, o]);
            return { response: () => new Response(new Uint8Array([1, 2, 3])) };
          },
        }),
      }),
    });
    const out = await toWebp(new Uint8Array([9]), { width: 480, quality: 74 });
    expect(calls).toEqual([[{ width: 480, height: undefined, fit: "scale-down" }, { format: "image/webp", quality: 74, anim: false }]]);
    expect([out.width, out.height, out.data.length]).toEqual([480, 320, 3]);
  });

  it("says a file is not a picture when the service cannot open it", async () => {
    useBinding({ info: async () => Promise.reject(Object.assign(new Error("bad"), { code: 9412 })) });
    await expect(imageSize(new Uint8Array([1]))).rejects.toBeInstanceOf(BadImageError);
  });

  it("says the allowance is used up rather than blaming the file", async () => {
    useBinding({ info: async () => Promise.reject(Object.assign(new Error("quota"), { code: 9422 })) });
    await expect(imageSize(new Uint8Array([1]))).rejects.toThrow(/allowance is used up/);
  });
});

// ---------------------------------------------------------------------------
// Reading and re-encoding pictures on the server, without a native module.
//
// The hub runs as a Cloudflare Worker, and a Worker cannot load native code:
// one `import sharp from "sharp"` anywhere in a route's imports and the whole
// route fails to load ("Dynamic require of … is not supported"), every method,
// before a line of it runs. Ten Image Studio routes were dead that way.
//
// So there are two engines behind the same four functions:
//
//  · On Cloudflare (and in `next dev`, which emulates it) the Images binding
//    does the work — `env.IMAGES`, declared in wrangler.jsonc. It is a service,
//    so it adds nothing to the Worker's size.
//  · On a plain Node host (tests, `next start`, a self-hosted build) sharp does,
//    loaded in a way no bundler can follow, so it never reaches the Worker.
//
// The binding cannot hand back raw pixels in every environment, so colour
// readings ask it for a tiny PNG and decode that here.
// ---------------------------------------------------------------------------

import "server-only";

import { inflateSync } from "node:zlib";
import { getCloudflareContext } from "@opennextjs/cloudflare";

/** The part of Cloudflare's Images binding this file uses. */
interface ImagesBinding {
  info(stream: ReadableStream): Promise<{ format: string; width?: number; height?: number }>;
  input(stream: ReadableStream): {
    transform(t: { width?: number; height?: number; fit?: "scale-down" | "squeeze" }): ImagesTransformer;
  };
}

interface ImagesTransformer {
  output(o: { format: "image/webp" | "image/png"; quality?: number; anim?: boolean }): Promise<{ response(): Response }>;
}

/** The bytes are not a picture anything here can open. */
export class BadImageError extends Error {
  constructor() {
    super("That file couldn't be opened as an image.");
  }
}

/** The picture is fine; the thing that processes pictures is not. */
export class ImageServiceError extends Error {}

function binding(): ImagesBinding | null {
  try {
    const env = getCloudflareContext().env as unknown as { IMAGES?: ImagesBinding };
    return env.IMAGES ?? null;
  } catch {
    return null; // not running on Cloudflare
  }
}

async function loadSharp() {
  // Assembled at run time on purpose: written as a literal, a bundler would
  // follow it and put the native module back into the Worker.
  const name = ["sh", "arp"].join("");
  try {
    const mod = (await import(/* webpackIgnore: true */ /* @vite-ignore */ name)) as { default: typeof import("sharp") };
    return mod.default;
  } catch {
    throw new ImageServiceError("This server can't process pictures: it has no Cloudflare Images binding and no sharp.");
  }
}

const stream = (buf: Uint8Array) => new Blob([new Uint8Array(buf)]).stream();

/** Cloudflare says which kind of failure it was with a number; 9422 is the monthly allowance. */
function serviceFailure(err: unknown): ImageServiceError | null {
  const code = (err as { code?: unknown } | null)?.code;
  if (code === 9422) return new ImageServiceError("This month's image processing allowance is used up (Cloudflare Images). It resets at the start of next month.");
  return null;
}

async function transform(
  images: ImagesBinding,
  buf: Uint8Array,
  t: { width: number; height?: number; fit: "scale-down" | "squeeze" },
  o: { format: "image/webp" | "image/png"; quality?: number },
): Promise<Buffer> {
  try {
    const out = await images.input(stream(buf)).transform(t).output({ ...o, anim: false });
    const res = out.response();
    if (!res.ok) throw new Error(`Images answered ${res.status}`);
    return Buffer.from(await res.arrayBuffer());
  } catch (err) {
    console.error("[images] transform failed:", err);
    throw serviceFailure(err) ?? new ImageServiceError("The picture couldn't be processed. Try again.");
  }
}

/** Width and height, read by actually opening the file. Throws BadImageError when it can't be. */
export async function imageSize(buf: Uint8Array): Promise<{ width: number; height: number }> {
  const images = binding();
  let width: number | undefined;
  let height: number | undefined;
  if (images) {
    try {
      ({ width, height } = await images.info(stream(buf)));
    } catch (err) {
      throw serviceFailure(err) ?? new BadImageError();
    }
  } else {
    const sharp = await loadSharp();
    try {
      ({ width, height } = await sharp(buf).metadata());
    } catch {
      throw new BadImageError();
    }
  }
  if (!width || !height) throw new BadImageError();
  return { width, height };
}

/**
 * Re-encode as a still webp no bigger than the box, turned the way its EXIF
 * says, with every other scrap of metadata (GPS, camera serial) gone. Never
 * enlarges.
 */
export async function toWebp(buf: Uint8Array, box: { width: number; height?: number; quality: number }): Promise<{ data: Buffer; width: number; height: number }> {
  const images = binding();
  if (images) {
    const data = await transform(images, buf, { width: box.width, height: box.height, fit: "scale-down" }, { format: "image/webp", quality: box.quality });
    return { data, ...(await imageSize(data)) };
  }
  const sharp = await loadSharp();
  const { data, info } = await sharp(buf)
    .rotate()
    .resize({ width: box.width, height: box.height, fit: "inside", withoutEnlargement: true })
    .webp({ quality: box.quality })
    .toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

/** The picture squashed to exactly width × height, as RGB triples. For reading its colours. */
export async function samplePixels(buf: Uint8Array, width: number, height: number): Promise<Uint8Array> {
  const images = binding();
  if (images) return pngToRgb(await transform(images, buf, { width, height, fit: "squeeze" }, { format: "image/png" }));
  const sharp = await loadSharp();
  return sharp(buf).resize(width, height, { fit: "fill" }).removeAlpha().toColourspace("srgb").raw().toBuffer();
}

/**
 * The most common colour: pixels are sorted into 16 × 16 × 16 bins and the
 * fullest bin's centre wins (the same rule sharp's `stats().dominant` uses).
 */
export async function dominantColour(buf: Uint8Array): Promise<{ r: number; g: number; b: number }> {
  return dominantOf(await samplePixels(buf, 64, 64));
}

export function dominantOf(rgb: Uint8Array): { r: number; g: number; b: number } {
  const bins = new Uint32Array(4096);
  let best = 0;
  for (let i = 0; i + 2 < rgb.length; i += 3) {
    const bin = ((rgb[i] >> 4) << 8) | ((rgb[i + 1] >> 4) << 4) | (rgb[i + 2] >> 4);
    if (++bins[bin] > bins[best]) best = bin;
  }
  return { r: (best >> 8) * 16 + 8, g: ((best >> 4) & 15) * 16 + 8, b: (best & 15) * 16 + 8 };
}

/**
 * A non-interlaced PNG as RGB triples, alpha dropped. Only ever fed the small
 * pictures the Images binding makes above, in whichever colour type it picks.
 */
export function pngToRgb(png: Uint8Array): Uint8Array {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  if (png.byteLength < 8 || view.getUint32(0) !== 0x89504e47) throw new ImageServiceError("Not a PNG.");
  let width = 0;
  let height = 0;
  let depth = 8;
  let type = 2;
  let palette: Uint8Array = new Uint8Array(0);
  const data: Uint8Array[] = [];
  for (let at = 8; at + 8 <= png.byteLength; ) {
    const size = view.getUint32(at);
    const tag = String.fromCharCode(...png.subarray(at + 4, at + 8));
    const body = png.subarray(at + 8, at + 8 + size);
    if (tag === "IHDR") {
      width = view.getUint32(at + 8);
      height = view.getUint32(at + 12);
      depth = body[8];
      type = body[9];
      if (body[12] !== 0) throw new ImageServiceError("Interlaced PNG.");
    } else if (tag === "PLTE") palette = body;
    else if (tag === "IDAT") data.push(body);
    else if (tag === "IEND") break;
    at += 12 + size;
  }
  const channels = ({ 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 } as Record<number, number>)[type];
  if (!width || !height || !channels) throw new ImageServiceError("Unreadable PNG.");

  const raw = inflateSync(Buffer.concat(data));
  const stride = Math.ceil((width * channels * depth) / 8);
  const step = Math.max(1, (channels * depth) >> 3); // bytes back to the matching sample on the left
  const out = new Uint8Array(width * height * 3);
  let prev = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const start = y * (stride + 1);
    const filter = raw[start];
    const line = new Uint8Array(raw.subarray(start + 1, start + 1 + stride));
    for (let x = 0; x < stride; x++) {
      const a = x >= step ? line[x - step] : 0;
      const b = prev[x];
      const c = x >= step ? prev[x - step] : 0;
      if (filter === 1) line[x] += a;
      else if (filter === 2) line[x] += b;
      else if (filter === 3) line[x] += (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        line[x] += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
    }
    for (let x = 0; x < width; x++) {
      const sample = (channel: number): number => {
        const i = x * channels + channel;
        if (depth === 8) return line[i];
        if (depth === 16) return line[i * 2];
        const v = (line[(i * depth) >> 3] >> (8 - depth - ((i * depth) % 8))) & ((1 << depth) - 1);
        return type === 3 ? v : Math.round((v * 255) / ((1 << depth) - 1));
      };
      const to = (y * width + x) * 3;
      if (type === 3) out.set(palette.subarray(sample(0) * 3, sample(0) * 3 + 3), to);
      else if (type === 0 || type === 4) out.fill(sample(0), to, to + 3);
      else {
        out[to] = sample(0);
        out[to + 1] = sample(1);
        out[to + 2] = sample(2);
      }
    }
    prev = line;
  }
  return out;
}

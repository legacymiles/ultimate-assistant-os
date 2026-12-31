// Small canvas helpers that work in a worker and on the page.

export type Surface = OffscreenCanvas | HTMLCanvasElement;

export function surface(w: number, h: number): Surface {
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(w, h);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

export function context(c: Surface): CanvasRenderingContext2D {
  const ctx = c.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D | null;
  if (!ctx) throw new Error("This device is out of picture memory.");
  ctx.imageSmoothingQuality = "high";
  return ctx;
}

export const fit = (w: number, h: number, max: number): [number, number] => {
  const s = Math.min(1, max / Math.max(w, h));
  return [Math.max(1, Math.round(w * s)), Math.max(1, Math.round(h * s))];
};

export function scaled(source: CanvasImageSource, w: number, h: number): Surface {
  const c = surface(w, h);
  context(c).drawImage(source, 0, 0, w, h);
  return c;
}

const blobOf = (c: Surface, type: string, quality: number): Promise<Blob | null> =>
  "convertToBlob" in c ? c.convertToBlob({ type, quality }) : new Promise((r) => c.toBlob(r, type, quality));

async function dataUrl(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${blob.type};base64,${btoa(s)}`;
}

/** WebP (JPEG where the browser cannot write WebP) no bigger than `maxBytes`. */
export async function encodeUnder(c: Surface, maxBytes: number): Promise<{ dataUrl: string; width: number; height: number }> {
  let now = c;
  for (;;) {
    for (const q of [0.8, 0.65, 0.5, 0.38]) {
      let blob = await blobOf(now, "image/webp", q);
      if (!blob || blob.type !== "image/webp") blob = await blobOf(now, "image/jpeg", q);
      if (!blob) throw new Error("This picture could not be saved small.");
      if (blob.size <= maxBytes) return { dataUrl: await dataUrl(blob), width: now.width, height: now.height };
    }
    now = scaled(now, Math.max(1, Math.round(now.width * 0.75)), Math.max(1, Math.round(now.height * 0.75)));
  }
}

export function grayOf(source: CanvasImageSource, w: number, h: number): Float32Array {
  const d = context(scaled(source, w, h)).getImageData(0, 0, w, h).data;
  const g = new Float32Array(w * h);
  for (let i = 0; i < g.length; i++) g[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
  return g;
}

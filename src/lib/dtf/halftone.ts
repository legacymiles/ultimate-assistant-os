// ---------------------------------------------------------------------------
// DTF Studio — fades that print.
//
// A DTF press lays white ink under every pixel that is not fully clear, so a
// half-see-through pixel comes out as a pale speckle, not a fade. Print shops
// solve it with halftones: a fade becomes solid dots that get smaller. This does
// that, and ONLY to wide fades. The one-to-few-pixel soft rim every clean shape
// has is left alone, so lettering stays as sharp as it was.
//
// Pure. Runs on the finished print-size pixels, just before the PNG is written.
// ---------------------------------------------------------------------------

/** Dots per inch of the halftone. Fine enough to read as a fade, coarse enough for the powder to hold. */
export const DOTS_PER_INCH = 38;

/** For a round-dot screen: how far along the tone scale each spot value sits, so 30 % ink really covers 30 %. */
const RANK = (() => {
  const values: number[] = [];
  const N = 96;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) values.push(spot((x + 0.5) / N, (y + 0.5) / N));
  values.sort((a, b) => a - b);
  const table = new Float32Array(1025);
  let j = 0;
  for (let i = 0; i <= 1024; i++) {
    while (j < values.length && values[j] <= i / 1024) j++;
    table[i] = j / values.length;
  }
  return table;
})();

/** 0 in the middle of a dot, 1 between dots. */
function spot(u: number, v: number): number {
  return 0.5 - 0.25 * (Math.cos(2 * Math.PI * u) + Math.cos(2 * Math.PI * v));
}

export interface HalftoneResult {
  /** Pixels that became part of a dot screen. 0 = nothing was a wide fade. */
  changed: number;
}

/** Turn wide fades into solid dots. Mutates `data` (RGBA). */
export function halftoneFades(data: Uint8ClampedArray, width: number, height: number, dpi = 300): HalftoneResult {
  // Blocks of about 0.25 mm; a soft rim always has solid or clear within one block of it.
  const size = Math.max(2, Math.round((dpi / 25.4) * 0.25));
  const bw = Math.ceil(width / size);
  const bh = Math.ceil(height / size);
  const lo = new Uint8Array(bw * bh).fill(255);
  const hi = new Uint8Array(bw * bh);
  let soft = 0;
  for (let y = 0; y < height; y++) {
    const row = Math.floor(y / size) * bw;
    for (let x = 0; x < width; x++) {
      const a = data[(y * width + x) * 4 + 3];
      const b = row + Math.floor(x / size);
      if (a < lo[b]) lo[b] = a;
      if (a > hi[b]) hi[b] = a;
      if (a > 8 && a < 247) soft++;
    }
  }
  if (!soft) return { changed: 0 };
  // An edge crosses from clear to solid within a block's neighbourhood; a fade does not.
  const edge = new Uint8Array(bw * bh);
  for (let y = 0; y < bh; y++) {
    for (let x = 0; x < bw; x++) {
      let l = 255;
      let m = 0;
      for (let j = Math.max(0, y - 1); j <= Math.min(bh - 1, y + 1); j++) {
        for (let i = Math.max(0, x - 1); i <= Math.min(bw - 1, x + 1); i++) {
          l = Math.min(l, lo[j * bw + i]);
          m = Math.max(m, hi[j * bw + i]);
        }
      }
      edge[y * bw + x] = m - l > 200 ? 1 : 0;
    }
  }
  const cell = dpi / DOTS_PER_INCH;
  const r = Math.SQRT1_2 / cell; // 45°, the angle the eye notices least
  let changed = 0;
  for (let y = 0; y < height; y++) {
    const row = Math.floor(y / size) * bw;
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4 + 3;
      const a = data[i];
      if (a === 0 || a === 255 || edge[row + Math.floor(x / size)]) continue;
      const need = RANK[Math.round(spot((x + y) * r, (x - y) * r) * 1024)];
      data[i] = a / 255 > need ? 255 : 0;
      changed++;
    }
  }
  return { changed };
}

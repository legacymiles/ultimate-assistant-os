// Pixel counting on a small grey copy. Pure.

import type { TextSigns } from "./types";

/** Variance of the Laplacian: low means blurry. */
export function sharpnessOf(gray: ArrayLike<number>, w: number, h: number): number {
  let sum = 0, sq = 0, n = 0;
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const v = 4 * gray[i] - gray[i - 1] - gray[i + 1] - gray[i - w] - gray[i + w];
      sum += v; sq += v * v; n++;
    }
  return n ? sq / n - (sum / n) ** 2 : 0;
}

/**
 * Caption-shaped writing, read off a grey copy 640 px on its long side:
 * (a) outlined captions: white strokes with their dark outline close on both
 * sides, across a wide band at the top or bottom, or (b) a flat white/black
 * strip at an edge with writing on it. Writing all the way down is a document
 * or a sign, not a caption. Thresholds were set on composed test pictures.
 */
export function textSigns(gray: ArrayLike<number>, w: number, h: number): TextSigns {
  const rows: boolean[] = [];
  const near = 12;
  for (let y = 0; y < h; y++) {
    let n = 0, first = -1, last = -1, flips = 0, was = false;
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      let hit = false;
      if (gray[i] > 228) {
        let left = false, right = false, up = false, down = false;
        for (let d = 1; d <= near; d++) {
          if (x >= d && gray[i - d] < 110) left = true;
          if (x + d < w && gray[i + d] < 110) right = true;
          if (y >= d && gray[i - d * w] < 110) up = true;
          if (y + d < h && gray[i + d * w] < 110) down = true;
        }
        hit = (left && right) || (up && down);
      }
      if (hit) { n++; if (first < 0) first = x; last = x; }
      if (hit !== was) flips++;
      was = hit;
    }
    let ok = n / w > 0.05 && flips >= 10 && (last - first) / w > 0.2;
    if (ok) {
      // Over a picture an outline is thin; a painted sign or printed card is mostly dark ink or dark paint.
      let dark = 0, white = 0;
      for (let x = first; x <= last; x++) {
        const g = gray[y * w + x];
        if (g < 110) dark++;
        else if (g > 228) white++;
      }
      const span = last - first + 1;
      ok = dark / span < 0.28 && white / span < 0.9;
    }
    rows.push(ok);
  }
  const band = (from: number, to: number) => {
    let run = 0;
    for (let y = from; y < to; y++) {
      run = rows[y] ? run + 1 : Math.max(0, run - 2);
      if (run >= Math.max(6, h * 0.03)) return true;
    }
    return false;
  };
  const middle = rows.slice(Math.floor(h * 0.35), Math.floor(h * 0.65));
  const everywhere = middle.filter(Boolean).length > middle.length * 0.4;

  const strip = (fromTop: boolean) => {
    for (const paper of [true, false]) {
      let rows = 0, inkRows = 0, ink = 0, clean = 0;
      for (; rows < h * 0.45; rows++) {
        const y = fromTop ? rows : h - 1 - rows;
        let bg = 0, fg = 0, flips = 0, was = false;
        for (let x = 0; x < w; x++) {
          const g = gray[y * w + x];
          if (paper ? g > 232 : g < 12) bg++;
          const isInk = paper ? g < 90 : g > 170;
          if (isInk) fg++;
          if (isInk !== was) flips++;
          was = isInk;
        }
        if (bg / w < 0.45) break;
        // A caption strip has blank lines around its words; a bright sky does not.
        if (bg / w > 0.99) clean++;
        ink += fg;
        if (flips >= 8) inkRows++;
      }
      const inked = rows ? ink / (rows * w) : 0;
      if (rows >= h * 0.09 && rows < h * 0.45 && clean >= rows * 0.25 && inkRows >= h * 0.025 && inked > 0.015 && inked < 0.35) return true;
    }
    return false;
  };

  return {
    captionTop: !everywhere && band(0, Math.floor(h * 0.33)),
    captionBottom: !everywhere && band(Math.ceil(h * 0.67), h),
    bar: strip(true) || strip(false),
  };
}

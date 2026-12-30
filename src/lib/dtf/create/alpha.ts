// ---------------------------------------------------------------------------
// DTF Studio › Create — real transparency, from pixels.
//
// The owner: *"Preserve genuine alpha transparency … Avoid white backgrounds
// disguised as transparent backgrounds … Confirm that the exported image has
// actual transparency."*
//
// The drawers paint the artwork on one flat key colour (brief.ts says why).
// This file turns that colour into a real alpha channel and MEASURES the
// result, so the page can say "alpha ✓" because it counted, not because it
// asked. It handles the three backgrounds a drawer actually returns:
//
//   key       the flat key colour, as asked — flooded from the edges, plus
//             enclosed pockets of the exact key (the inside of an "O"), never
//             a pale highlight inside a face; soft rim, spill pulled out
//   plain     it ignored the key and painted white/grey/black — removed by a
//             flood from the edges only, so white INSIDE the artwork stays
//   checker   it painted a fake transparency checkerboard — both checker
//             tones flooded from the edges
//
// Pure: works on a Uint8ClampedArray of RGBA, no canvas, so it is tested on
// made-up pixels in node. cutout.ts does the canvas part in the browser.
// ---------------------------------------------------------------------------

export type Rgb = [number, number, number];

export interface Pixels {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

const dist2 = (r: number, g: number, b: number, k: Rgb) => (r - k[0]) ** 2 + (g - k[1]) ** 2 + (b - k[2]) ** 2;

/** The pixels along all four edges, two deep. */
function borderSamples(p: Pixels): Rgb[] {
  const out: Rgb[] = [];
  const { data, width: w, height: h } = p;
  const step = Math.max(1, Math.floor((w + h) / 400));
  const push = (x: number, y: number) => {
    const i = (y * w + x) * 4;
    out.push([data[i], data[i + 1], data[i + 2]]);
  };
  for (let x = 0; x < w; x += step) for (const y of [0, 1, h - 2, h - 1]) if (y >= 0 && y < h) push(x, y);
  for (let y = 0; y < h; y += step) for (const x of [0, 1, w - 2, w - 1]) if (x >= 0 && x < w) push(x, y);
  return out;
}

/**
 * The most common colours on the border and how much of it each covers.
 *
 * Coarse buckets find the candidates; the SHARE is then counted by distance
 * from each candidate's mean. Bucket shares alone split a flat colour that sits
 * on a bucket edge — a JPEG green wobbling between G 158 and 162 landed in two
 * buckets at ~40 % each and was judged "busy" (measured 29 Dec 2026 on a Flux
 * draw), so a perfectly flat background was never cut.
 */
function borderPalette(p: Pixels): { color: Rgb; share: number }[] {
  const samples = borderSamples(p);
  const buckets = new Map<number, { sum: [number, number, number]; n: number }>();
  for (const [r, g, b] of samples) {
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const e = buckets.get(key) ?? { sum: [0, 0, 0], n: 0 };
    e.sum[0] += r;
    e.sum[1] += g;
    e.sum[2] += b;
    e.n++;
    buckets.set(key, e);
  }
  const seeds = [...buckets.values()].sort((a, b) => b.n - a.n).map((e) => [e.sum[0] / e.n, e.sum[1] / e.n, e.sum[2] / e.n] as Rgb);
  const near = 28 ** 2;
  const taken = new Uint8Array(samples.length);
  const out: { color: Rgb; share: number }[] = [];
  for (const seed of seeds) {
    if (out.length === 3) break;
    if (out.some((o) => dist2(...seed, o.color) < near)) continue;
    const sum = [0, 0, 0];
    let n = 0;
    samples.forEach((c, i) => {
      if (taken[i] || dist2(c[0], c[1], c[2], seed) >= near) return;
      taken[i] = 1;
      sum[0] += c[0];
      sum[1] += c[1];
      sum[2] += c[2];
      n++;
    });
    if (n) out.push({ color: sum.map((v) => Math.round(v / n)) as Rgb, share: n / samples.length });
  }
  return out.sort((a, b) => b.share - a.share);
}

const saturation = ([r, g, b]: Rgb) => {
  const max = Math.max(r, g, b);
  return max === 0 ? 0 : (max - Math.min(r, g, b)) / max;
};

export type BackgroundKind = "key" | "plain" | "checker" | "none";

export interface BackgroundRead {
  kind: BackgroundKind;
  /** The colour(s) to remove, as MEASURED on the border (drawers drift off the exact key). */
  colors: Rgb[];
}

/**
 * What background this picture has. `expected` is the key the prompt asked for.
 * "none" means the border is already transparent or busy — nothing is removed.
 */
export function readBackground(p: Pixels, expected?: Rgb): BackgroundRead {
  // Already transparent at the edges: a real PNG with alpha. Leave it alone.
  let clear = 0;
  let n = 0;
  for (let x = 0; x < p.width; x += Math.max(1, Math.floor(p.width / 50))) {
    for (const y of [0, p.height - 1]) {
      n++;
      if (p.data[(y * p.width + x) * 4 + 3] < 16) clear++;
    }
  }
  if (n && clear / n > 0.8) return { kind: "none", colors: [] };

  const pal = borderPalette(p);
  if (!pal.length) return { kind: "none", colors: [] };
  const [top, second] = pal;
  // The asked-for key, drifted: saturated and within reach of it.
  if (expected && top.share > 0.45 && saturation(top.color) > 0.45 && dist2(...top.color, expected) < 150 ** 2) return { kind: "key", colors: [top.color] };
  // A saturated flat border nobody asked for is still a key.
  if (top.share > 0.7 && saturation(top.color) > 0.6) return { kind: "key", colors: [top.color] };
  // Two light near-greys sharing the border: the painted checkerboard.
  if (second && top.share + second.share > 0.8 && second.share > 0.2 && saturation(top.color) < 0.12 && saturation(second.color) < 0.12 && Math.abs(top.color[0] - second.color[0]) > 12) {
    return { kind: "checker", colors: [top.color, second.color] };
  }
  if (top.share > 0.6 && saturation(top.color) < 0.2) return { kind: "plain", colors: [top.color] };
  return { kind: "none", colors: [] };
}

export interface CutOptions {
  /** Distance (RGB, 0–441) inside which a pixel IS the background. */
  tolerance?: number;
  /** Width of the soft edge beyond the tolerance. */
  soft?: number;
}

/**
 * Key out a flat saturated colour EVERYWHERE, with a soft rim and despill.
 * Mutates and returns `p`.
 */
export function keyOut(p: Pixels, key: Rgb, opts: CutOptions = {}): Pixels {
  const tol = opts.tolerance ?? 90;
  const soft = opts.soft ?? 70;
  const { data } = p;
  // Which channel the key lives in, for despill.
  const dom = key.indexOf(Math.max(...key));
  for (let i = 0; i < data.length; i += 4) {
    const d = Math.sqrt(dist2(data[i], data[i + 1], data[i + 2], key));
    if (d <= tol) {
      data[i + 3] = 0;
    } else if (d < tol + soft) {
      const a = (d - tol) / soft;
      data[i + 3] = Math.round(Math.min(data[i + 3], a * 255));
      despill(data, i, dom);
    } else if (d < tol + soft * 2) {
      despill(data, i, dom);
    }
  }
  return p;
}

/** Pull the key colour's channel down to the others on a rim pixel. */
function despill(data: Uint8ClampedArray, i: number, dom: number) {
  const c = [data[i], data[i + 1], data[i + 2]];
  const others = c.filter((_, j) => j !== dom);
  const cap = Math.max(...others);
  if (c[dom] > cap) data[i + dom] = cap;
}

/**
 * Remove background colour(s) by flooding from the edges only. Used for a
 * plain or checkerboard background, where the same colour may legitimately
 * appear INSIDE the artwork (white eyes, white lettering).
 */
export function floodOut(p: Pixels, colors: Rgb[], opts: CutOptions = {}): Pixels {
  const tol = opts.tolerance ?? 34;
  const soft = opts.soft ?? 26;
  const { data, width: w, height: h } = p;
  const near = (i: number, t: number) => colors.some((c) => dist2(data[i], data[i + 1], data[i + 2], c) <= t * t);
  const seen = new Uint8Array(w * h);
  const queue = new Uint32Array(w * h);
  let head = 0;
  let tail = 0;
  const seed = (x: number, y: number) => {
    const k = y * w + x;
    if (seen[k]) return;
    if (!near(k * 4, tol)) return;
    seen[k] = 1;
    queue[tail++] = k;
  };
  for (let x = 0; x < w; x++) {
    seed(x, 0);
    seed(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    seed(0, y);
    seed(w - 1, y);
  }
  while (head < tail) {
    const k = queue[head++];
    data[k * 4 + 3] = 0;
    const x = k % w;
    const y = (k - x) / w;
    if (x > 0) seed(x - 1, y);
    if (x < w - 1) seed(x + 1, y);
    if (y > 0) seed(x, y - 1);
    if (y < h - 1) seed(x, y + 1);
  }
  // Soften the rim: an opaque pixel touching the cleared area that is still
  // close to the background colour becomes partly transparent.
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const k = y * w + x;
      if (seen[k]) continue;
      const touches = (x > 0 && seen[k - 1]) || (x < w - 1 && seen[k + 1]) || (y > 0 && seen[k - w]) || (y < h - 1 && seen[k + w]);
      if (!touches) continue;
      const i = k * 4;
      const d = Math.min(...colors.map((c) => Math.sqrt(dist2(data[i], data[i + 1], data[i + 2], c))));
      if (d < tol + soft) data[i + 3] = Math.round(Math.min(data[i + 3], ((d - tol) / soft) * 255));
    }
  }
  return p;
}

/**
 * Cut a flat key colour WITHOUT ever reaching inside the artwork.
 *
 * keyOut (above) removes the key everywhere, which is what punched holes in
 * faces, beards and hair highlights (owner, 29 Dec 2026, on a father-and-baby
 * portrait: "fix the transparent background issue"). This one:
 *   1. floods from the four edges, so only background that TOUCHES the outside
 *      is removed — a pale highlight inside a face is never connected to it;
 *   2. then removes enclosed pockets only when they are the key itself (tight
 *      tolerance, saturated, at least `minPocket` of the picture) — the inside
 *      of an "O" or the gap under an arm, never a few drifting pixels of skin;
 *   3. softens and despills just the rim that borders what was removed.
 */
export function keyFlood(p: Pixels, key: Rgb, opts: CutOptions & { pocketTolerance?: number; minPocket?: number } = {}): Pixels {
  const tol = opts.tolerance ?? 100;
  const soft = opts.soft ?? 60;
  const pocketTol = opts.pocketTolerance ?? 48;
  const { data, width: w, height: h } = p;
  const minPocket = Math.max(16, Math.round((opts.minPocket ?? 0.0004) * w * h));
  const dom = key.indexOf(Math.max(...key));
  const cleared = new Uint8Array(w * h);
  const queue = new Uint32Array(w * h);
  const d = (k: number) => Math.sqrt(dist2(data[k * 4], data[k * 4 + 1], data[k * 4 + 2], key));
  // How far the key's own channel leads the other two: the key itself leads by
  // ~255, smoke or glow drawn over it by less, skin and warm colours not at all.
  // keyFor() never picks a key the palette uses, so a big lead is backdrop.
  const others = [0, 1, 2].filter((j) => j !== dom);
  const keyLead = key[dom] - Math.max(key[others[0]], key[others[1]]);
  const lead = (k: number) => data[k * 4 + dom] - Math.max(data[k * 4 + others[0]], data[k * 4 + others[1]]);
  const backdropish = (k: number) => lead(k) >= keyLead * 0.55;

  // 1. From the edges.
  let head = 0;
  let tail = 0;
  const seed = (k: number) => {
    if (cleared[k] || d(k) > tol) return;
    cleared[k] = 1;
    queue[tail++] = k;
  };
  for (let x = 0; x < w; x++) {
    seed(x);
    seed((h - 1) * w + x);
  }
  for (let y = 0; y < h; y++) {
    seed(y * w);
    seed(y * w + w - 1);
  }
  const grow = (accept: (k: number) => boolean, mark: Uint8Array, list?: number[]) => {
    while (head < tail) {
      const k = queue[head++];
      list?.push(k);
      const x = k % w;
      for (const n of [x > 0 ? k - 1 : -1, x < w - 1 ? k + 1 : -1, k >= w ? k - w : -1, k + w < w * h ? k + w : -1]) {
        if (n < 0 || mark[n] || !accept(n)) continue;
        mark[n] = 1;
        queue[tail++] = n;
      }
    }
  };
  grow((n) => d(n) <= tol, cleared);

  // 2. Enclosed pockets of the key itself. Near-exact key (a gap in a chain-link
  // fence, a speck of backdrop between splatter dots) goes at any size; a
  // looser match only when it is a real pocket, so drifting skin never does.
  const exactTol = 34;
  const visited = new Uint8Array(w * h);
  for (let k = 0; k < w * h; k++) {
    if (cleared[k] || visited[k] || (d(k) > pocketTol && !backdropish(k))) continue;
    head = 0;
    tail = 0;
    visited[k] = 1;
    queue[tail++] = k;
    const pocket: number[] = [];
    grow((n) => !cleared[n] && (d(n) <= pocketTol || backdropish(n)), visited, pocket);
    const exact = pocket.filter((q) => d(q) <= exactTol || backdropish(q));
    if (pocket.length >= minPocket) for (const q of pocket) cleared[q] = 1;
    else if (exact.length >= 9) for (const q of exact) cleared[q] = 1;
  }

  // 3. Clear, then soften + despill the rim.
  for (let k = 0; k < w * h; k++) if (cleared[k]) data[k * 4 + 3] = 0;

  // 3a. Spill band: within `band` px of what was cut, smoke, glow and
  // antialiasing drawn OVER the key carry its colour. There the key's channel
  // above the others is spill: it becomes transparency, and the colour left
  // is neutralised. Deeper inside the art nothing is touched, so a green leaf
  // in the middle of a wreath stays green.
  const band = Math.max(4, Math.round(Math.min(w, h) / 90));
  const dist = new Uint16Array(w * h).fill(65535);
  head = 0;
  tail = 0;
  for (let k = 0; k < w * h; k++) if (cleared[k]) { dist[k] = 0; queue[tail++] = k; }
  while (head < tail) {
    const k = queue[head++];
    if (dist[k] >= band) continue;
    const x = k % w;
    for (const n of [x > 0 ? k - 1 : -1, x < w - 1 ? k + 1 : -1, k >= w ? k - w : -1, k + w < w * h ? k + w : -1]) {
      if (n < 0 || dist[n] <= dist[k] + 1) continue;
      dist[n] = dist[k] + 1;
      queue[tail++] = n;
    }
  }
  for (let k = 0; k < w * h; k++) {
    if (cleared[k]) continue;
    const l = lead(k);
    // In the band any spill counts; deeper in, only pixels that are mostly key.
    if (l <= 30 || (dist[k] > band && l < keyLead * 0.5)) continue;
    // Unmixing a neutral colour laid over the key: what leads is the key showing through.
    const spill = Math.min(1, Math.max(0, (l - 30) / Math.max(60, keyLead - 30)));
    const i = k * 4;
    data[i + 3] = Math.round(data[i + 3] * (1 - spill));
    despill(data, i, dom);
  }
  for (let k = 0; k < w * h; k++) {
    if (cleared[k]) continue;
    const x = k % w;
    const near = (x > 0 && cleared[k - 1]) || (x < w - 1 && cleared[k + 1]) || (k >= w && cleared[k - w]) || (k + w < w * h && cleared[k + w]);
    if (!near) continue;
    const i = k * 4;
    const dk = d(k);
    if (dk < tol + soft) data[i + 3] = Math.round(Math.min(data[i + 3], Math.max(0, (dk - tol) / soft) * 255));
    despill(data, i, dom);
  }
  return p;
}

/**
 * Read the background and cut it out — only when there IS a flat background.
 * A design that runs to the edges ("none") is left exactly as drawn: removal
 * is a guardrail, not a step every picture goes through (owner, 29 Dec 2026).
 */
export function cutBackground(p: Pixels, expected?: Rgb, opts: { force?: boolean } = {}): { kind: BackgroundKind; pixels: Pixels; kept?: string } {
  const bg = readBackground(p, expected);
  if (bg.kind === "key") keyFlood(p, bg.colors[0]);
  else if (bg.kind === "plain" || bg.kind === "checker") {
    // `force`: the person pressed Remove background themselves, after seeing it kept.
    const leak = opts.force ? 0 : floodLeak(p, bg.colors);
    if (leak > 0.12) return { kind: "none", pixels: p, kept: "The background runs into the artwork (a white shirt or a highlight the same colour as it), so it was kept rather than cut. Press Remove background to cut it anyway." };
    floodOut(p, bg.colors);
  }
  return { kind: bg.kind, pixels: p };
}

/** How many pixels a flood from the edges reaches at tolerance `tol` (nothing is changed). */
function floodCount(p: Pixels, colors: Rgb[], tol: number): number {
  const { data, width: w, height: h } = p;
  const near = (k: number) => colors.some((c) => dist2(data[k * 4], data[k * 4 + 1], data[k * 4 + 2], c) <= tol * tol);
  const seen = new Uint8Array(w * h);
  const queue = new Uint32Array(w * h);
  let head = 0;
  let tail = 0;
  const seed = (k: number) => {
    if (seen[k] || !near(k)) return;
    seen[k] = 1;
    queue[tail++] = k;
  };
  for (let x = 0; x < w; x++) {
    seed(x);
    seed((h - 1) * w + x);
  }
  for (let y = 0; y < h; y++) {
    seed(y * w);
    seed(y * w + w - 1);
  }
  while (head < tail) {
    const k = queue[head++];
    const x = k % w;
    if (x > 0) seed(k - 1);
    if (x < w - 1) seed(k + 1);
    if (k >= w) seed(k - w);
    if (k + w < w * h) seed(k + w);
  }
  return tail;
}

/**
 * Does a plain background LEAK into the artwork? A truly flat backdrop clears
 * the same area at a tight and a loose tolerance; one that fades into a white
 * shirt or a pale highlight keeps growing as the tolerance loosens. Returned as
 * the share by which the loose flood outgrows the tight one.
 */
export function floodLeak(p: Pixels, colors: Rgb[]): number {
  const tight = floodCount(p, colors, 12);
  const loose = floodCount(p, colors, 34);
  return tight ? (loose - tight) / tight : 0;
}

export interface AlphaReport {
  /** Share of pixels with alpha 0. */
  transparentShare: number;
  /** Share with alpha 255. */
  opaqueShare: number;
  /** All four corners clear. A square background would fail this. */
  cornersClear: boolean;
  /** The box around everything with alpha > 16; null when the picture is empty. */
  box: { x: number; y: number; w: number; h: number } | null;
  /** The verdict the page prints: real transparency, measured. */
  realAlpha: boolean;
}

/** Measure transparency — the "alpha ✓" is this, never a claim. */
export function alphaReport(p: Pixels): AlphaReport {
  const { data, width: w, height: h } = p;
  let clear = 0;
  let solid = 0;
  let x0 = w;
  let y0 = h;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const a = data[(y * w + x) * 4 + 3];
      if (a === 0) clear++;
      else if (a === 255) solid++;
      if (a > 16) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  const total = w * h || 1;
  const corner = (cx: number, cy: number) => {
    const s = Math.max(1, Math.min(8, Math.floor(Math.min(w, h) / 20)));
    for (let y = cy; y < cy + s; y++) for (let x = cx; x < cx + s; x++) if (data[(y * w + x) * 4 + 3] > 16) return false;
    return true;
  };
  const s = Math.max(1, Math.min(8, Math.floor(Math.min(w, h) / 20)));
  const cornersClear = w > s && h > s && corner(0, 0) && corner(w - s, 0) && corner(0, h - s) && corner(w - s, h - s);
  const transparentShare = clear / total;
  return {
    transparentShare,
    opaqueShare: solid / total,
    cornersClear,
    box: x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 },
    realAlpha: cornersClear && transparentShare > 0.03 && x1 >= 0,
  };
}

/** The crop that removes empty space around the art ("Avoid unnecessary empty space"), with a small pad. */
export function trimBox(r: AlphaReport, w: number, h: number, padShare = 0.02): { x: number; y: number; w: number; h: number } {
  if (!r.box) return { x: 0, y: 0, w, h };
  const pad = Math.round(Math.max(r.box.w, r.box.h) * padShare);
  const x = Math.max(0, r.box.x - pad);
  const y = Math.max(0, r.box.y - pad);
  return { x, y, w: Math.min(w, r.box.x + r.box.w + pad) - x, h: Math.min(h, r.box.y + r.box.h + pad) - y };
}

/** Distinct inks, roughly: opaque pixels bucketed to 32 levels a channel, buckets over 0.5 % counted. */
export function inkCount(p: Pixels): number {
  const counts = new Map<number, number>();
  let n = 0;
  const step = Math.max(1, Math.floor((p.width * p.height) / 120_000));
  for (let k = 0; k < p.width * p.height; k += step) {
    const i = k * 4;
    if (p.data[i + 3] < 200) continue;
    n++;
    const key = ((p.data[i] >> 5) << 6) | ((p.data[i + 1] >> 5) << 3) | (p.data[i + 2] >> 5);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts.values()].filter((c) => c / (n || 1) > 0.005).length;
}

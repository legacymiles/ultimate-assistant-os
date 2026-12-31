// ---------------------------------------------------------------------------
// DTF Studio › Create — art that dissolves into the shirt.
//
// The owner, 31 Dec 2026, about the example they liked: *"it made it into a cool
// t shirt without removing the background but u see there is also no big border
// frame around the t shirt design."* So a scene is drawn melting into a flat fill
// of the SHIRT'S OWN colour, and this file turns "how close is this pixel to the
// shirt" into real transparency. The colour is un-mixed at the same time, so
// art laid back on that shirt is, pixel for pixel, the picture that was drawn.
//
//   * only a rim next to bare fabric is ever see-through. Dark clothes on a dark
//     shirt stay solid ink: keyed by colour alone they came out blotchy on a real
//     garment photo (measured 31 Dec 2026);
//   * a side the drawer painted right up to the edge melts away in a rounded,
//     smoky shape, so neither a hard nor a ragged rectangle can reach the shirt.
//
// Pure: RGBA in, RGBA out, tested on made-up pixels.
// ---------------------------------------------------------------------------
import type { Pixels, Rgb } from "./alpha";

/** Closer than this to the shirt colour: nothing is printed there. */
const NONE = 14;
/** Further than this from it: solid ink. */
const SOLID = 96;
/** How far in from the bare fabric ink may still be see-through, as a share of the short edge. */
const REACH = 0.14;

const smooth = (t: number) => {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
};

/** Slow, repeatable unevenness 0–1, so a dissolved edge never reads as a ruled line. */
function noise(x: number, y: number): number {
  const at = (i: number, j: number) => {
    const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const u = smooth(x - xi);
  const v = smooth(y - yi);
  const top = at(xi, yi) + (at(xi + 1, yi) - at(xi, yi)) * u;
  const low = at(xi, yi + 1) + (at(xi + 1, yi + 1) - at(xi, yi + 1)) * u;
  return top + (low - top) * v;
}

/** Three sizes of the same unevenness: reads as smoke, not as a saw. */
const smoke = (x: number, y: number) => noise(x, y) * 0.55 + noise(x * 2.1 + 9, y * 2.1 + 4) * 0.3 + noise(x * 4.3 + 2, y * 4.3 + 7) * 0.15;

export type Side = "top" | "right" | "bottom" | "left";

/** The sides the art runs off: less than 97 % of that edge is the shirt colour. */
export function sidesTouched(p: Pixels, shirt: Rgb): Side[] {
  const { data, width: w, height: h } = p;
  const share = (n: number, index: (i: number) => number) => {
    let near = 0;
    for (let i = 0; i < n; i++) {
      const k = index(i) * 4;
      if (data[k + 3] < 16 || Math.hypot(data[k] - shirt[0], data[k + 1] - shirt[1], data[k + 2] - shirt[2]) < 26) near++;
    }
    return near / n;
  };
  const out: Side[] = [];
  if (share(w, (i) => i) < 0.97) out.push("top");
  if (share(h, (i) => i * w + w - 1) < 0.97) out.push("right");
  if (share(w, (i) => (h - 1) * w + i) < 0.97) out.push("bottom");
  if (share(h, (i) => i * w) < 0.97) out.push("left");
  return out;
}

/** The fill the drawer really used: the middle value of the border pixels near the shirt colour, or the shirt itself. */
function measuredFill(p: Pixels, shirt: Rgb): Rgb {
  const { data, width: w, height: h } = p;
  const got: Rgb[] = [];
  const look = (k: number) => {
    const i = k * 4;
    if (Math.hypot(data[i] - shirt[0], data[i + 1] - shirt[1], data[i + 2] - shirt[2]) < 60) got.push([data[i], data[i + 1], data[i + 2]]);
  };
  for (let x = 0; x < w; x += 2) { look(x); look((h - 1) * w + x); }
  for (let y = 0; y < h; y += 2) { look(y * w); look(y * w + w - 1); }
  if (got.length < (w + h) * 0.1) return shirt;
  const mid = (c: 0 | 1 | 2) => got.map((g) => g[c]).sort((a, b) => a - b)[got.length >> 1];
  return [mid(0), mid(1), mid(2)];
}

/**
 * Turn the shirt-coloured surround into real, graded transparency. Mutates `p`.
 * Returns the sides that needed a dissolve of our own, so the page can say so.
 */
export function dissolveIntoShirt(p: Pixels, shirt: Rgb): { softened: Side[] } {
  const { data, width: w, height: h } = p;
  const n = w * h;
  const softened = sidesTouched(p, shirt);
  const fill = softened.length === 4 ? shirt : measuredFill(p, shirt);
  const far = (k: number) => Math.hypot(data[k * 4] - fill[0], data[k * 4 + 1] - fill[1], data[k * 4 + 2] - fill[2]);

  const short = Math.min(w, h);
  const queue = new Uint32Array(n);
  let head = 0;
  let tail = 0;
  /** Steps from every pixel in `queue[0..tail)` outward, up to `max`. */
  const spread = (max: number): Uint16Array => {
    const dist = new Uint16Array(n).fill(65535);
    for (let i = 0; i < tail; i++) dist[queue[i]] = 0;
    head = 0;
    const step = (k: number, d: number) => {
      if (dist[k] <= d) return;
      dist[k] = d;
      queue[tail++] = k;
    };
    while (head < tail) {
      const k = queue[head++];
      const d = dist[k] + 1;
      if (d > max) continue;
      const x = k % w;
      if (x > 0) step(k - 1, d);
      if (x < w - 1) step(k + 1, d);
      if (k >= w) step(k - w, d);
      if (k + w < n) step(k + w, d);
    }
    return dist;
  };

  // 1. Bare fabric: flat shirt colour joined to the outside by more than a
  // hairline, so the flood never creeps along a seam into a black jacket.
  const flat = new Uint8Array(n);
  for (let k = 0; k < n; k++) {
    if (far(k) <= NONE) flat[k] = 1;
    else queue[tail++] = k;
  }
  const gap = Math.max(1, Math.round(short * 0.006));
  const room = spread(gap);
  const bare = new Uint8Array(n);
  head = 0;
  tail = 0;
  const visit = (k: number) => {
    if (bare[k] || !flat[k] || room[k] < gap) return;
    bare[k] = 1;
    queue[tail++] = k;
  };
  for (let x = 0; x < w; x++) { visit(x); visit((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { visit(y * w); visit(y * w + w - 1); }
  while (head < tail) {
    const k = queue[head++];
    const x = k % w;
    if (x > 0) visit(k - 1);
    if (x < w - 1) visit(k + 1);
    if (k >= w) visit(k - w);
    if (k + w < n) visit(k + w);
  }

  // 2. From bare fabric inward: how unlike the shirt a pixel is decides how much
  // ink it gets, until REACH, where everything is solid.
  const reach = Math.max(6, Math.round(short * REACH));
  const away = tail ? spread(reach) : null;
  for (let k = 0; away && k < n; k++) {
    if (away[k] >= reach) continue;
    const i = k * 4;
    const d = far(k);
    if (d <= NONE && away[k] <= gap + 1) {
      data[i + 3] = 0;
      continue;
    }
    // The least ink that can still make this colour over the shirt.
    let least = 0;
    for (let c = 0; c < 3; c++) {
      const v = data[i + c];
      const s = fill[c];
      least = Math.max(least, v > s ? (v - s) / (255 - s || 1) : (s - v) / (s || 1));
    }
    const a = Math.min(1, Math.max(least, smooth((d - NONE) / (SOLID - NONE)), smooth(away[k] / reach), 1 / 255));
    for (let c = 0; c < 3; c++) data[i + c] = Math.round((data[i + c] - (1 - a) * fill[c]) / a);
    data[i + 3] = Math.round(data[i + 3] * a);
  }

  // 3. Sides the art runs off melt away toward a rounded edge.
  if (softened.length) {
    const has = (s: Side) => softened.includes(s);
    const grain = short / 9;
    for (let y = 0; y < h; y++) {
      const v = (y + 0.5) / (h / 2) - 1;
      const vy = (v < 0 ? has("top") : has("bottom")) ? Math.abs(v) : 0;
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        if (!data[i + 3]) continue;
        const u = (x + 0.5) / (w / 2) - 1;
        const ux = (u < 0 ? has("left") : has("right")) ? Math.abs(u) : 0;
        const r = Math.pow(ux ** 2.6 + vy ** 2.6, 1 / 2.6);
        if (r < 0.56) continue;
        const keep = smooth((0.985 - r - smoke(x / grain, y / grain) * 0.2) / 0.22);
        if (keep < 1) data[i + 3] = Math.round(data[i + 3] * keep);
      }
    }
  }
  return { softened };
}

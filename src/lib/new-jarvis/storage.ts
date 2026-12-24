// ---------------------------------------------------------------------------
// WHERE THE STORAGE IS GOING — the pure half of the Router's donut.
//
// The owner asked for "a super cool interactive pie chart with all of storage
// you are showing inside of the pie chart, on auto sync so it removes
// automatically when removed". So:
//
//   - It is built FROM the scan, never from a list. A model deleted off the
//     disk leaves the next scan, so it leaves the chart, with nothing to
//     remember and nothing to clean up. That is the same promise the rest of
//     this page makes and it is kept the same way.
//   - "All of storage" is both halves: the models the apps run on AND the
//     renders, songs and clips they have made. A chart of models alone would
//     answer a question nobody asked.
//
// Why a donut at all, when the house's own chart guidance deprioritises one:
// because it was asked for by name, twice. What the guidance is right about is
// that slices are bad at comparison — so the donut carries the whole and the
// ranked bars under it carry the comparison, and the tail that a pie cannot
// draw honestly is folded into one "Everything else" slice that opens.
//
// Everything here is arithmetic and string building. No React, no fetch, no
// Date.now() except where a caller passes it in — so `npm test` can prove the
// angles add up to a circle without a browser or a PC.
// ---------------------------------------------------------------------------

import type { Family, ModelKind } from "./inventory";
import { KIND_LABEL, biggestMain, size } from "./inventory";

/** One measured media folder, as the bridge counts it. */
export interface MediaPlace {
  id: string;
  label: string;
  what: string;
  path: string;
  files: number;
  bytes: number;
  newestAt: string;
  kinds: { video: number; image: number; audio: number; shape: number };
}

export interface MediaScan {
  at: string;
  machine: string;
  places: MediaPlace[];
  truncated?: boolean;
}

/**
 * The eight validated categorical hues, in fixed order.
 *
 * Dark-surface steps, checked with the chart skill's own validator against this
 * page's surface (#1a1f2b): lightness band, chroma floor, adjacent-pair CVD
 * separation on deutan and tritan, the normal-vision floor and contrast all
 * pass. They are assigned by position and never cycled — a ninth slice folds
 * into "Everything else" instead of inventing a hue, because past about seven
 * classes adjacent colours blur and the chart stops being readable.
 */
export const SLICE_COLORS = [
  "#338ced",
  "#e76624",
  "#00a888",
  "#d28e05",
  "#e24d8b",
  "#0aac23",
  "#9887ef",
  "#eb6263",
] as const;

/** Grey, for the folded tail. Deliberately not one of the eight. */
export const REST_COLOR = "#8a93a6";

/** How many real slices before the rest is folded away. */
export const MAX_SLICES = 7;

export type SliceGroup = "model" | "media";

export interface Slice {
  id: string;
  label: string;
  /** One line saying what this is, in the owner's terms. */
  what: string;
  bytes: number;
  /** 0–1. */
  share: number;
  color: string;
  group: SliceGroup;
  /** Which models or folders it is made of, biggest first. */
  parts: { id: string; label: string; bytes: number; note: string }[];
  /** True for the folded tail, which behaves differently when clicked. */
  rest?: boolean;
}

export interface StorageView {
  slices: Slice[];
  total: number;
  modelBytes: number;
  mediaBytes: number;
  /** Counts for the sentence above the chart. */
  modelCount: number;
  mediaFiles: number;
}

/**
 * The slices.
 *
 * Models are grouped by what they are FOR, not one slice per model: the owner
 * thinks in "video", "voice", "pictures", and a chart with a slice for every
 * checkpoint is the seven-class blur the guidance warns about. Media is one
 * slice, because against 118 GB of weights every render folder on this machine
 * put together is a sliver, and three slivers are unreadable.
 */
export function storageView(all: Family[], media: MediaScan | null): StorageView {
  const byKind = new Map<ModelKind, Family[]>();
  for (const family of all) {
    const list = byKind.get(family.kind) ?? [];
    list.push(family);
    byKind.set(family.kind, list);
  }

  const raw: Unpainted[] = [];
  for (const [kind, list] of byKind) {
    const bytes = list.reduce((sum, f) => sum + f.bytes, 0);
    if (bytes <= 0) continue;
    raw.push({
      id: `kind:${kind}`,
      label: KIND_LABEL[kind],
      what: `${list.length} ${list.length === 1 ? "model" : "models"} on this PC.`,
      bytes,
      group: "model",
      parts: [...list]
        .sort((a, b) => b.bytes - a.bytes)
        .map((f) => ({
          id: f.id,
          label: f.name,
          bytes: f.bytes,
          note: `${f.files.length} ${f.files.length === 1 ? "file" : "files"} · biggest ${size(biggestMain(f))}`,
        })),
    });
  }

  const places = (media?.places ?? []).filter((p) => p.bytes > 0);
  const mediaBytes = places.reduce((sum, p) => sum + p.bytes, 0);
  const mediaFiles = places.reduce((sum, p) => sum + p.files, 0);
  if (mediaBytes > 0) {
    raw.push({
      id: "media",
      label: "Things you have made",
      what: `${mediaFiles.toLocaleString()} renders, songs and clips.`,
      bytes: mediaBytes,
      group: "media",
      parts: [...places]
        .sort((a, b) => b.bytes - a.bytes)
        .map((p) => ({
          id: p.id,
          label: p.label,
          bytes: p.bytes,
          note: `${p.files.toLocaleString()} ${p.files === 1 ? "file" : "files"} · ${p.what}`,
        })),
    });
  }

  raw.sort((a, b) => b.bytes - a.bytes);
  const shown = foldTail(raw, MAX_SLICES);

  const total = shown.reduce((sum, s) => sum + s.bytes, 0);
  const modelBytes = total - mediaBytes;
  const slices: Slice[] = shown.map((s, i) => ({
    ...s,
    share: total > 0 ? s.bytes / total : 0,
    color: s.rest ? REST_COLOR : SLICE_COLORS[i % SLICE_COLORS.length],
  }));

  return { slices, total, modelBytes, mediaBytes, modelCount: all.length, mediaFiles };
}

/**
 * Keep the chart inside the number of colours a person can actually tell apart.
 *
 * Today this is a guard rather than a behaviour: slices are grouped by what a
 * model is FOR, there are seven of those plus the things you have made, and so
 * nothing folds. The day an eighth kind is added it folds by itself instead of
 * the chart quietly growing a ninth hue nobody can distinguish — which is the
 * failure the chart guidance names, and the reason this is a function with a
 * test rather than three lines buried in a loop.
 */
export type Unpainted = Omit<Slice, "color" | "share">;

export function foldTail(raw: Unpainted[], max: number): Unpainted[] {
  // Folding a single slice into a slice called "everything else" buys nothing.
  if (raw.length <= max + 1) return raw;
  const tail = raw.slice(max);
  return [
    ...raw.slice(0, max),
    {
      id: "rest",
      label: "Everything else",
      what: `${tail.length} smaller groups, together.`,
      bytes: tail.reduce((sum, t) => sum + t.bytes, 0),
      group: "model" as SliceGroup,
      parts: tail.map((t) => ({ id: t.id, label: t.label, bytes: t.bytes, note: t.what })),
      rest: true,
    },
  ];
}

export interface Arc {
  id: string;
  /** An SVG path for the ring segment. */
  d: string;
  /** Where a label or the pointer should sit: the middle of the arc. */
  mid: { x: number; y: number };
  color: string;
}

/**
 * The ring segments.
 *
 * Starts at twelve o'clock and runs clockwise, because that is how everyone
 * reads a dial. A slice is separated from its neighbour by a real gap rather
 * than a stroke, so the gap stays the same width whatever colour is behind it —
 * the chart guidance's 2px surface gap, as geometry.
 *
 * The one-slice case is its own path: an arc of exactly 360° has the same start
 * and end point, and SVG draws that as nothing at all.
 */
export function arcs(slices: Slice[], r: number, thickness: number, gapDeg = 1.4): Arc[] {
  const inner = r - thickness;
  const real = slices.filter((s) => s.share > 0);
  let at = -90;
  return real.map((slice) => {
    const sweep = slice.share * 360;
    const gap = real.length > 1 ? Math.min(gapDeg, sweep / 3) : 0;
    const a0 = at + gap / 2;
    const a1 = at + sweep - gap / 2;
    at += sweep;
    return { id: slice.id, d: ringPath(a0, a1, r, inner), mid: polar((a0 + a1) / 2, (r + inner) / 2), color: slice.color };
  });
}

function polar(deg: number, radius: number) {
  const rad = (deg * Math.PI) / 180;
  return { x: Number((Math.cos(rad) * radius).toFixed(3)), y: Number((Math.sin(rad) * radius).toFixed(3)) };
}

/** One ring segment, centred on 0,0 so the caller can place it with a transform. */
export function ringPath(a0: number, a1: number, outer: number, inner: number): string {
  // A full circle cannot be drawn as one arc: start and end would coincide and
  // SVG renders nothing. Two half-circles, as a ring with a hole.
  if (a1 - a0 >= 359.999) {
    return [
      `M 0 ${-outer}`,
      `A ${outer} ${outer} 0 1 1 0 ${outer}`,
      `A ${outer} ${outer} 0 1 1 0 ${-outer}`,
      `M 0 ${-inner}`,
      `A ${inner} ${inner} 0 1 0 0 ${inner}`,
      `A ${inner} ${inner} 0 1 0 0 ${-inner}`,
      "Z",
    ].join(" ");
  }
  const p0 = polar(a0, outer);
  const p1 = polar(a1, outer);
  const q1 = polar(a1, inner);
  const q0 = polar(a0, inner);
  const big = a1 - a0 > 180 ? 1 : 0;
  return [
    `M ${p0.x} ${p0.y}`,
    `A ${outer} ${outer} 0 ${big} 1 ${p1.x} ${p1.y}`,
    `L ${q1.x} ${q1.y}`,
    `A ${inner} ${inner} 0 ${big} 0 ${q0.x} ${q0.y}`,
    "Z",
  ].join(" ");
}

/** "41%" — rounded for reading, never for arithmetic. */
export function share(fraction: number): string {
  const pct = fraction * 100;
  if (pct > 0 && pct < 1) return "under 1%";
  return `${Math.round(pct)}%`;
}

/**
 * The same download, more than once.
 *
 * The Hugging Face cache keeps a copy per revision rather than a link on this
 * machine, so Jarvis's own voice is on the disk three times over. That is real
 * wasted space and the kind of thing a storage page exists to find, so it is
 * named rather than quietly summed.
 */
export interface Duplicate {
  family: string;
  name: string;
  copies: number;
  wasted: number;
  folders: string[];
}

export function duplicates(all: Family[]): Duplicate[] {
  const out: Duplicate[] = [];
  for (const family of all) {
    const by = new Map<string, (typeof family.files)[number][]>();
    for (const file of family.files) {
      const key = `${file.name.toLowerCase()}:${file.bytes}`;
      by.set(key, [...(by.get(key) ?? []), file]);
    }
    for (const copies of by.values()) {
      if (copies.length < 2) continue;
      out.push({
        family: family.name,
        name: copies[0].name,
        copies: copies.length,
        wasted: copies[0].bytes * (copies.length - 1),
        folders: copies.map((c) => c.path),
      });
    }
  }
  return out.sort((a, b) => b.wasted - a.wasted);
}

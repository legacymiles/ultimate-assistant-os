// ---------------------------------------------------------------------------
// The colour of the whole film, locked.
//
// Fifteen clips filmed on different days have fifteen different colours, and an
// edit that grades each section on its own makes it worse: grey, then neon,
// then grey. A finished music video has ONE look. The art style and the story's
// own palette decide it here, once, and the renderer puts it on every shot:
//
//   match   each clip is first brought to the same light and warmth
//   grade   then all of them wear the palette: its dark colour in the shadows,
//           its light colour in the highlights, skin left alone in between
//
// Section grades that change hue or saturation are dropped. Finishing that does
// not (bloom, contrast, black and white on purpose) stays.
//
// Pure. tools/studio-bridge/edit.mjs › filmColour draws it.
// ---------------------------------------------------------------------------

import type { Edl } from "../direction/edl";
import type { RenderingStyleId } from "../taxonomy";
import type { ClipLook } from "./look";

export interface FilmColour {
  /** Added to the darks and lights, −0.3…0.3 per channel. */
  shadows: [number, number, number];
  lights: [number, number, number];
  contrast: number;
  saturation: number;
  /** By slot: how that take is brought to the film's own light. */
  match: Record<number, { gamma: number; warm: number }>;
}

/** What an art style does to a real picture: contrast, saturation, and how far the palette may go. */
const FEEL: Record<RenderingStyleId, [contrast: number, saturation: number, tint: number]> = {
  photoreal: [1.03, 1, 0.55], "cinematic-realism": [1.08, 0.94, 0.9], "3d-animation": [1.02, 1.12, 0.8], "stylized-3d": [1.08, 1.18, 1],
  anime: [1.05, 1.16, 0.95], cartoon: [1.08, 1.2, 0.8], "stick-figure": [1.16, 0.4, 0.5], claymation: [0.98, 1.06, 0.9],
  "comic-book": [1.18, 1.2, 1], "hand-drawn": [0.95, 0.86, 0.9], "stop-motion": [1.02, 0.98, 0.9], "pixel-art": [1.1, 1.16, 0.9],
  "surreal-illustration": [1.02, 1.06, 1.15], "living-painting": [1.07, 1.16, 1.2], "paper-collage": [1.05, 0.96, 0.9], "ink-wash": [1.12, 0.32, 0.6],
};

/** A palette per art style, for a story that named no colours of its own. Dark to light. */
const OWN: Record<RenderingStyleId, string[]> = {
  photoreal: ["#1d2226", "#4c5458", "#8f8a80", "#c9b79c", "#f1e6d2"], "cinematic-realism": ["#10202b", "#24505c", "#7d7a70", "#d59a5e", "#f6dcb0"],
  "3d-animation": ["#23264f", "#4d63b8", "#e07a8b", "#ffc06a", "#fff0cf"], "stylized-3d": ["#26124a", "#6a35c9", "#ff4f8b", "#ffb52e", "#f6f0d8"],
  anime: ["#1b2752", "#3f6fb5", "#e88fa6", "#ffc98a", "#fff3dd"], cartoon: ["#1f2a5a", "#2f86d1", "#f2545b", "#ffc93c", "#fff6dc"],
  "stick-figure": ["#1c1c1e", "#55555a", "#9a9a9a", "#dcd6c8", "#f7f2e6"], claymation: ["#3a2a2e", "#8a5a4a", "#d98f5c", "#efc88b", "#fbeed3"],
  "comic-book": ["#14163a", "#2749b8", "#e0322f", "#ffc726", "#fff4d6"], "hand-drawn": ["#39415a", "#7b8fa6", "#c79a86", "#e6cfa9", "#f8f0df"],
  "stop-motion": ["#2b2a2c", "#5f5a50", "#a9744c", "#dcb47c", "#f4e6c8"], "pixel-art": ["#1a1c3c", "#3a5ba8", "#b04a8b", "#f0884a", "#fce9a8"],
  "surreal-illustration": ["#1f1b4b", "#5b4a9c", "#c06a9d", "#f2a884", "#fbe3c0"], "living-painting": ["#14224d", "#2a5aa0", "#3f9a94", "#e8a83a", "#fbe7a4"],
  "paper-collage": ["#2c2a30", "#4f6b6d", "#c45a41", "#e2a94f", "#f4e8cf"], "ink-wash": ["#17181b", "#4a4d52", "#8c8f92", "#cbc7bd", "#f3eee2"],
};

const rgb = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
const luma = ([r, g, b]: number[]) => 0.299 * r + 0.587 * g + 0.114 * b;
const r3 = (n: number) => Math.round(n * 1000) / 1000;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** The film's five colours, dark to light: the story's own when it has them, the art style's when it does not. */
export function filmPalette(look: RenderingStyleId, palette: string[] = []): string[] {
  const own = palette.filter((x) => /^#[0-9a-f]{6}$/i.test(x));
  return [...(own.length >= 3 ? own : OWN[look] ?? OWN["cinematic-realism"])].sort((a, b) => luma(rgb(a)) - luma(rgb(b))).slice(0, 5);
}

/** A colour's direction without its brightness, held to what a picture can take. */
function tint(hex: string, most: number): [number, number, number] {
  const c = rgb(hex);
  const l = luma(c);
  const d = c.map((x) => x - l);
  const big = Math.max(...d.map(Math.abs), 1e-3);
  // A nearly grey colour stays nearly grey: it must not be blown up into a cast.
  const k = most * Math.min(1, big / 0.18) / big;
  return d.map((x) => r3(x * k)) as [number, number, number];
}

const mid = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

export interface ColourInput {
  look: RenderingStyleId;
  palette?: string[];
  sources?: { slot: number; clipId: string; fromSec: number }[];
  looks?: Map<string, ClipLook>;
}

export function filmColour(edl: Edl, q: ColourInput): FilmColour {
  const pal = filmPalette(q.look, q.palette);
  const [contrast, saturation, amount] = FEEL[q.look] ?? FEEL["cinematic-realism"];
  // What each take is really like over the seconds that are used.
  const used = (q.sources ?? []).flatMap((s) => {
    const c = q.looks?.get(s.clipId);
    if (!c?.light?.length) return [];
    const mine = edl.events.filter((e) => e.slot === s.slot);
    if (!mine.length) return [];
    const from = s.fromSec + Math.min(...mine.map((e) => e.inSec || 0));
    const to = s.fromSec + Math.max(...mine.map((e) => (e.inSec || 0) + e.durSec));
    const cut = (row: number[]) => row.slice(Math.floor(from / c.step), Math.max(Math.floor(from / c.step) + 1, Math.ceil(to / c.step)));
    return [{ slot: s.slot, light: mean(cut(c.light)) || mean(c.light), warm: mean(cut(c.warm)) }];
  });
  const [light, warm] = [mid(used.map((u) => u.light)), mid(used.map((u) => u.warm))];
  const match: FilmColour["match"] = {};
  for (const u of used) {
    // Part of the way: a night shot stays night, it only stops looking like another film. Faces are lifted freely and hardly ever darkened.
    const gamma = r3(clamp((Math.max(light, 0.06) / Math.max(u.light, 0.06)) ** 0.34, 0.95, 1.2));
    const toward = r3(clamp((warm - u.warm) * 0.09, -0.07, 0.07));
    if (Math.abs(gamma - 1) > 0.02 || Math.abs(toward) > 0.008) match[u.slot] = { gamma, warm: toward };
  }
  return { shadows: tint(pal[0], 0.085 * amount), lights: tint(pal[pal.length - 2] ?? pal[pal.length - 1], 0.075 * amount), contrast, saturation, match };
}

/** Grades that give a stretch a colour of its own. One film has one. */
const RECOLOURS = new Set(["film-emulation", "vintage", "analog-video", "bleach-bypass", "desaturated", "high-saturation", "neon", "warm", "cold", "teal-orange"]);

/** Every shot of the film in one colour. */
export function lockColour(edl: Edl, q: ColourInput): Edl {
  const grades = edl.grades.map((g) => ({ ...g, stack: g.stack.filter((u) => !RECOLOURS.has(u.id)) })).filter((g) => g.stack.length);
  return { ...edl, grades, colour: filmColour(edl, q) };
}

/** What the lock means for this person, in one honest line. */
export function colourLine(look: RenderingStyleId, filmed: boolean): string {
  const real = look === "photoreal" || look === "cinematic-realism";
  return !filmed ? "Every shot is drawn in this style and these colours." : real ? "Every clip is matched to these colours. Skin stays natural." : "Your clips stay real footage and take on this style's colours. Skin stays natural.";
}

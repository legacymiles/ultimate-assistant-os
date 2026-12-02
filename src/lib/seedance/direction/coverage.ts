// ---------------------------------------------------------------------------
// Visual coverage — how much of the film each KIND of footage gets.
//
// A video that is all performance is a performance video; one that illustrates
// every line is a lyric slideshow. The coverage mix is the intended balance,
// in percent of runtime, across five kinds:
//
//   lyrical      direct lyrical storytelling — a line that deserves a scene
//   emotional    emotional and metaphorical visuals — what the words FEEL like
//   broll        atmospheric B-roll — the song's world, not its sentences
//   performance  the artist on camera
//   detail       detail shots and creative transitions — hands, textures, inserts
//
// The mix always sums to exactly 100. Moving one slider takes the difference
// from (or gives it to) the others in proportion to their size, so the owner
// can push "more B-roll" without doing arithmetic; locked kinds hold still.
//
// "Auto" (the default) is not the starting numbers: it adjusts them to the song
// — genre and preset, how much of it is sung, how story-like the words are, how
// intense it is — and says why. These are targets for variety and pacing, never
// a quota the director must hit to the second.
// ---------------------------------------------------------------------------

import type { MusicMap } from "../audio/music-map";
import type { Line } from "../audio/timeline";
import type { DirectorPreset } from "../presets/types";
import type { LyricInterpretation } from "./lyrics";

export type CoverageKind = "lyrical" | "emotional" | "broll" | "performance" | "detail";

export const COVERAGE_KINDS: { id: CoverageKind; name: string; note: string }[] = [
  { id: "lyrical", name: "Lyrical storytelling", note: "A line that genuinely deserves its own scene." },
  { id: "emotional", name: "Emotion & metaphor", note: "What the words feel like, not what they say." },
  { id: "broll", name: "Atmospheric B-roll", note: "The song's world: places, weather, movement, light." },
  { id: "performance", name: "Artist performance", note: "The artist on camera, singing or owning the frame." },
  { id: "detail", name: "Details & transitions", note: "Hands, textures, inserts and creative joins." },
];

export type CoverageMix = Record<CoverageKind, number>;

export const DEFAULT_COVERAGE: CoverageMix = { lyrical: 25, emotional: 25, broll: 25, performance: 20, detail: 5 };

const KINDS = COVERAGE_KINDS.map((k) => k.id);

/**
 * Whole percentages that sum to exactly 100, keeping proportions — largest
 * remainder rounding, so 33.3/33.3/33.3 becomes 34/33/33 and never 99.
 */
export function normalize(mix: Partial<CoverageMix>): CoverageMix {
  const raw = KINDS.map((k) => Math.max(0, Number(mix[k]) || 0));
  const total = raw.reduce((a, b) => a + b, 0);
  if (!total) return { ...DEFAULT_COVERAGE };
  const exact = raw.map((v) => (v / total) * 100);
  const floors = exact.map(Math.floor);
  let left = 100 - floors.reduce((a, b) => a + b, 0);
  const order = exact.map((v, i) => ({ i, r: v - Math.floor(v) })).sort((a, b) => b.r - a.r);
  for (const { i } of order) {
    if (left <= 0) break;
    floors[i]++;
    left--;
  }
  return Object.fromEntries(KINDS.map((k, i) => [k, floors[i]])) as CoverageMix;
}

/**
 * Set one kind and rebalance the rest so the total stays 100.
 *
 * The difference is taken from (or given to) the unlocked others in
 * proportion to their current size — so a big slice gives up more than a small
 * one, and nothing goes negative. When every other unlocked kind is at zero and
 * one must grow, they grow equally.
 */
export function rebalance(mix: CoverageMix, kind: CoverageKind, value: number, locked: CoverageKind[] = []): CoverageMix {
  const lockedSum = KINDS.filter((k) => k !== kind && locked.includes(k)).reduce((a, k) => a + mix[k], 0);
  const target = Math.max(0, Math.min(100 - lockedSum, Math.round(value)));
  const others = KINDS.filter((k) => k !== kind && !locked.includes(k));
  const room = 100 - lockedSum - target;
  const current = others.reduce((a, k) => a + mix[k], 0);
  const next: CoverageMix = { ...mix, [kind]: target };
  if (!others.length) return next;
  const exact = others.map((k) => (current > 0 ? (mix[k] / current) * room : room / others.length));
  const floors = exact.map(Math.floor);
  let left = room - floors.reduce((a, b) => a + b, 0);
  const order = exact.map((v, i) => ({ i, r: v - Math.floor(v) })).sort((a, b) => b.r - a.r);
  for (const { i } of order) {
    if (left <= 0) break;
    floors[i]++;
    left--;
  }
  others.forEach((k, i) => (next[k] = floors[i]));
  return next;
}

export interface AutoCoverage {
  mix: CoverageMix;
  /** One line per adjustment, in plain words. */
  why: string[];
}

/**
 * The mix for THIS song. Starts from the suggested 25/25/25/20/5 and moves
 * toward what the song and the preset call for. Every move is a reason.
 */
export function autoCoverage(
  map: MusicMap,
  preset: DirectorPreset,
  lines: Line[] | null | undefined,
  interpretation?: LyricInterpretation | null,
): AutoCoverage {
  const m = { ...DEFAULT_COVERAGE } as Record<CoverageKind, number>;
  const why: string[] = [];
  const nudge = (k: CoverageKind, by: number, reason: string) => {
    m[k] = Math.max(0, m[k] + by);
    why.push(reason);
  };

  // The preset's own idea of how much is performance.
  const perf = Math.round(preset.composition.performanceShare * 100);
  if (Math.abs(perf - m.performance) >= 5) {
    nudge("performance", Math.round((perf - m.performance) * 0.6), `${preset.name} puts about ${perf}% on the artist`);
  }

  // How much of the song is sung at all.
  const sung = (lines ?? []).reduce((a, l) => a + Math.max(0, l.endSec - l.startSec), 0) / Math.max(1, map.durationSec);
  if (!lines?.length) {
    nudge("lyrical", -20, "no words, so nothing to tell literally");
    nudge("performance", -8, "no vocal to perform");
    nudge("broll", 15, "an instrumental lives on atmosphere");
    nudge("emotional", 10, "and on mood");
  } else if (sung < 0.25) {
    nudge("lyrical", -8, `only ${Math.round(sung * 100)}% of the song is sung`);
    nudge("broll", 6, "long instrumental stretches want atmosphere");
  } else if (sung > 0.6) {
    nudge("performance", 4, "a wall-to-wall vocal earns more performance");
  }

  // How story-like the words are.
  const passages = interpretation?.passages ?? [];
  if (passages.length) {
    const share = (c: string) => passages.filter((p) => p.category === c).length / passages.length;
    if (share("narrative") > 0.3) nudge("lyrical", 8, "the words tell a story");
    if (share("metaphorical") + share("emotional") > 0.5) nudge("emotional", 6, "the words work in feeling and metaphor");
    if (share("literal") < 0.1) nudge("lyrical", -5, "few lines deserve a literal scene");
  }
  if (preset.lyrics.literal <= 0.1) nudge("lyrical", -5, `${preset.name} rarely shows a lyric literally`);
  if (preset.lyrics.literal >= 0.3) nudge("lyrical", 4, `${preset.name} likes to show the story`);

  // Energy: intense, dense songs cut to more detail and performance; calm ones breathe.
  const meanArousal = map.sections.reduce((a, s) => a + s.arousal * (s.endSec - s.startSec), 0) / Math.max(1, map.durationSec);
  if (meanArousal > 0.7) nudge("detail", 3, "a high-energy track wants quick inserts");
  if (meanArousal < 0.4) {
    nudge("broll", 4, "a calm track wants room to breathe");
    nudge("detail", -2, "and fewer inserts");
  }

  // Abstract / experimental presets lean on emotion over storytelling.
  if ((preset.composition.mix.abstract ?? 0) + (preset.composition.mix.surreal ?? 0) >= 4) {
    nudge("emotional", 6, `${preset.name} speaks in images, not plot`);
    nudge("lyrical", -4, "so less literal story");
  }
  if ((preset.composition.mix.narrative ?? 0) >= 4) nudge("lyrical", 6, `${preset.name} is a story preset`);

  // Never let a kind vanish entirely unless there is nothing for it.
  if (lines?.length && m.performance < 8) m.performance = 8;
  if (m.broll < 10) m.broll = 10;
  if (m.detail < 3) m.detail = 3;
  return { mix: normalize(m), why };
}

/** Seconds of the film each kind should get, from a mix. */
export function targetSeconds(mix: CoverageMix, durationSec: number): CoverageMix {
  return Object.fromEntries(KINDS.map((k) => [k, (mix[k] / 100) * durationSec])) as CoverageMix;
}

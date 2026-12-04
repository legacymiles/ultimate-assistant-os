// ---------------------------------------------------------------------------
// The 5-second preview of an editing style.
//
// The owner's ask: picking one or two styles should show "a 5 sec preview
// highlight video of the editing style mix. for confirmation or they can go
// back and keep trying."
//
// So this is a HIGHLIGHT, not a sample of the whole song: it runs at the hook's
// pace, because the hook is what a style is judged on and what the user is
// trying to feel. Every number comes off the resolved preset — including a
// mixed one, which is why this lives next to mix.ts and takes a plain
// DirectorPreset rather than two styles and a blend.
//
// It is deterministic. The same mix previews identically every time, because a
// preview that reshuffles on each press is one you cannot compare against the
// previous attempt — and comparing attempts IS the feature ("go back and keep
// trying"). The seed is the preset's own id, so two different blends of the
// same pair differ while the same blend never does.
//
// Nothing here renders, generates or costs anything: it returns the cut times
// and the treatment per cut, and the component draws them from frames it
// already has. That keeps the preview free and instant with no keys set.
//
// Pure, so the cut rhythm is tested rather than eyeballed.
// ---------------------------------------------------------------------------

import type { DirectorPreset, Weighted } from "../presets/types";
import type { StructureLabel } from "../audio/music-map";
import { barSeconds, secondsPerCut } from "./styles";

/** How many flashes the house rule allows in any one second. */
export const FLASH_CAP_PER_SECOND = 3;

export interface PreviewCut {
  /** Seconds from the start of the preview. */
  at: number;
  /** How long this shot holds. Never 0 — a zero-length shot is a dropped frame. */
  dur: number;
  /** The transition INTO this shot. "cut" is a clean one, which is the default. */
  transition: string;
  /** A vfx accent on this shot, or null for none. Capped for flash safety. */
  accent: string | null;
  /** Which frame of the ones the caller holds this shot shows. */
  frame: number;
}

export interface Preview {
  seconds: number;
  cuts: PreviewCut[];
  /** The style's own grade, as a CSS filter, so the preview is graded like the film. */
  filter: string;
  /** Plain words for what is about to play. */
  caption: string;
}

/** A small deterministic generator, seeded from a string. */
function seeded(seed: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return () => {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Pick from a weighted pool by a 0–1 roll. Empty pool = nothing, never a crash. */
function roll(pool: Weighted[], r: number): string | null {
  const total = pool.reduce((sum, w) => sum + Math.max(0, w.weight), 0);
  if (total <= 0) return null;
  let at = r * total;
  for (const w of pool) {
    at -= Math.max(0, w.weight);
    if (at <= 0) return w.id;
  }
  return pool[pool.length - 1]?.id ?? null;
}

/**
 * The style's grade as a CSS filter.
 *
 * Only the handful of grade techniques that have an honest CSS equivalent are
 * mapped. Anything else is left out rather than approximated by something that
 * looks like a different treatment — a preview that mis-grades is worse than
 * one that grades lightly.
 */
export function previewFilter(preset: DirectorPreset): string {
  const parts: string[] = [];
  for (const fx of preset.grade?.stack ?? []) {
    const i = Math.min(1, Math.max(0, fx.intensity ?? 0));
    if (i <= 0) continue;
    switch (fx.id) {
      case "bleach-bypass":
      case "high-contrast":
        parts.push(`contrast(${(1 + i * 0.45).toFixed(2)})`);
        break;
      case "desaturate":
      case "monochrome":
        parts.push(`saturate(${(1 - i * 0.9).toFixed(2)})`);
        break;
      case "teal-orange":
      case "saturated":
      case "technicolor":
        parts.push(`saturate(${(1 + i * 0.6).toFixed(2)})`);
        break;
      case "crushed-blacks":
      case "noir":
        parts.push(`brightness(${(1 - i * 0.22).toFixed(2)}) contrast(${(1 + i * 0.3).toFixed(2)})`);
        break;
      case "bloom":
      case "halation":
        parts.push(`brightness(${(1 + i * 0.14).toFixed(2)})`);
        break;
      case "warm":
      case "golden":
        parts.push(`sepia(${(i * 0.3).toFixed(2)}) saturate(${(1 + i * 0.3).toFixed(2)})`);
        break;
      default:
        break;
    }
  }
  return parts.join(" ") || "none";
}

export interface PreviewOptions {
  /** How long the preview runs. The owner asked for 5 seconds. */
  seconds?: number;
  /** How many distinct frames the caller can show. Cuts cycle through them. */
  frames?: number;
  /** Which part of the song to preview. The hook, because that is the highlight. */
  section?: StructureLabel;
  beatsPerBar?: number;
}

/**
 * Build the preview for one resolved style — single or mixed, it makes no
 * difference here, which is the point.
 */
export function buildPreview(preset: DirectorPreset, bpm: number, opts: PreviewOptions = {}): Preview {
  const seconds = opts.seconds && opts.seconds > 0 ? opts.seconds : 5;
  const frames = Math.max(1, Math.floor(opts.frames ?? 6));
  const section: StructureLabel = opts.section ?? "chorus";
  const rand = seeded(preset.id);

  const pacing = preset.editing?.pacing ?? {};
  // The hook's pace if the style has one, else whatever it does say, else the
  // bar itself — a style with no pacing at all still gets a readable preview
  // rather than one long frozen shot.
  const own = secondsPerCut(pacing[section]?.barsPerCut, bpm, opts.beatsPerBar);
  const any = Object.values(pacing)
    .map((p) => secondsPerCut(p?.barsPerCut, bpm, opts.beatsPerBar))
    .filter((s): s is number => s !== null && s > 0);
  const base = own && own > 0 ? own : any.length ? any.reduce((a, b) => a + b, 0) / any.length : barSeconds(bpm, opts.beatsPerBar);

  const share = Math.min(1, Math.max(0, preset.transitions?.share ?? 0));
  const palette = preset.transitions?.palette ?? [];
  const accents = preset.vfx?.accents ?? [];
  const intensity = Math.min(1, Math.max(0, preset.vfx?.intensity ?? 0));
  // Jump cuts shorten some shots; that is what the setting means, so the
  // preview shows it instead of describing it.
  const jump = Math.min(1, Math.max(0, (preset.editing?.jumpCuts ?? 0) / 10));

  const cuts: PreviewCut[] = [];
  // Flash safety is a promise this app already makes about rendered film, so
  // the preview keeps it too: never more than FLASH_CAP_PER_SECOND accents in
  // any one second, counted over a sliding window of real cut times.
  const flashes: number[] = [];
  let at = 0;
  let frame = 0;
  while (at < seconds - 0.08) {
    const vary = 1 + (rand() - 0.5) * 0.3 - (rand() < jump ? 0.35 : 0);
    const dur = Math.max(0.12, Math.min(seconds - at, base * Math.max(0.3, vary)));
    const transition = rand() < share ? roll(palette, rand()) ?? "cut" : "cut";
    let accent: string | null = null;
    if (rand() < intensity) {
      const recent = flashes.filter((t) => at - t < 1).length;
      if (recent < FLASH_CAP_PER_SECOND) {
        accent = roll(accents, rand());
        if (accent) flashes.push(at);
      }
    }
    cuts.push({ at: Math.round(at * 1000) / 1000, dur: Math.round(dur * 1000) / 1000, transition, accent, frame: frame % frames });
    at += dur;
    frame += 1;
  }
  // A style slow enough that one shot covers the whole preview still gets one
  // shot rather than none.
  if (!cuts.length) cuts.push({ at: 0, dur: seconds, transition: "cut", accent: null, frame: 0 });

  const perMin = Math.round((cuts.length / seconds) * 60);
  const caption = `${cuts.length} ${cuts.length === 1 ? "shot" : "shots"} in ${seconds}s — the hook's pace, about ${perMin} cuts a minute.`;
  return { seconds, cuts, filter: previewFilter(preset), caption };
}

/** How many accents land in the busiest second. The flash-safety check. */
export function busiestSecond(preview: Preview): number {
  const hits = preview.cuts.filter((c) => c.accent).map((c) => c.at);
  let worst = 0;
  for (const t of hits) worst = Math.max(worst, hits.filter((u) => u >= t && u - t < 1).length);
  return worst;
}

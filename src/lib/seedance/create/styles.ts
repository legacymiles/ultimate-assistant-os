// ---------------------------------------------------------------------------
// What a style actually DOES, said in seconds.
//
// The page used to offer "Larger Than Life ▾" and nothing else, which tells a
// first-time user nothing: a director preset is an editing philosophy, and its
// name is not a description of one. The owner's words: "you have the video
// editing style but users don't know what that is."
//
// So the cut is described from the preset's OWN data — editing.pacing holds
// bars per cut per section — measured against the song that was actually
// dropped. At 100 BPM in 4/4 a bar is 2.4s, so "2–4 bars" is "about 7 seconds",
// and the sentence changes with the song instead of being copy.
//
// Pure, so it is tested rather than eyeballed.
// ---------------------------------------------------------------------------

import type { DirectorPreset } from "../presets/types";
import { RENDERING_STYLES, type RenderingStyleId } from "../taxonomy";
import { BRIDGE } from "@/lib/studio/render";
import { vfxStyleById } from "../vfx/styles";

/** A bar, in seconds. 4/4 unless the song says otherwise. */
export function barSeconds(bpm: number, beatsPerBar = 4): number {
  const safe = Number.isFinite(bpm) && bpm > 20 ? bpm : 120;
  return (60 / safe) * beatsPerBar;
}

/** The middle of a bars-per-cut range, in seconds — what a shot typically holds. */
export function secondsPerCut(barsPerCut: [number, number] | undefined, bpm: number, beatsPerBar = 4): number | null {
  if (!barsPerCut) return null;
  const [lo, hi] = barsPerCut;
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return null;
  return ((lo + hi) / 2) * barSeconds(bpm, beatsPerBar);
}

const round = (s: number): string => (s >= 10 ? `${Math.round(s)}` : s >= 2 ? `${Math.round(s * 2) / 2}`.replace(/\.0$/, "") : `${Math.round(s * 10) / 10}`);

/**
 * One plain sentence: how long a shot holds in the verses, and what the hook
 * does to that. Never adjectives alone — the numbers are the point.
 */
export function cutLine(preset: DirectorPreset, bpm: number, beatsPerBar = 4): string {
  const pacing = preset.editing?.pacing ?? {};
  const verse = secondsPerCut(pacing.verse?.barsPerCut, bpm, beatsPerBar);
  const hook = secondsPerCut(pacing.chorus?.barsPerCut, bpm, beatsPerBar);
  if (verse === null && hook === null) return preset.tagline;
  if (verse === null) return `Cuts about every ${round(hook!)}s on the hook.`;
  if (hook === null) return `Holds a shot about ${round(verse)}s.`;
  if (Math.abs(verse - hook) < 0.6) return `Even and unhurried — about one shot every ${round(verse)}s, all the way through.`;
  const faster = hook < verse;
  return `Holds a shot about ${round(verse)}s, then the hook ${faster ? "cuts" : "opens out"} every ${round(hook)}s.`;
}

/** Cuts a minute across the whole song, for the one-glance number. */
export function cutsPerMinute(preset: DirectorPreset, bpm: number, beatsPerBar = 4): number {
  const pacing = preset.editing?.pacing ?? {};
  const each = Object.values(pacing)
    .map((p) => secondsPerCut(p?.barsPerCut, bpm, beatsPerBar))
    .filter((s): s is number => s !== null && s > 0);
  if (!each.length) return 0;
  const mean = each.reduce((a, b) => a + b, 0) / each.length;
  return Math.round(60 / mean);
}

/**
 * A rhythm strip: which of `n` slots carry a cut, at this section's pace, so
 * the speed can be seen as well as read. Even spacing, never random — a strip
 * that lies about the pace is worse than no strip.
 */
export function cutTicks(preset: DirectorPreset, bpm: number, section: "verse" | "chorus" = "chorus", n = 12, beatsPerBar = 4): boolean[] {
  const secs = secondsPerCut(preset.editing?.pacing?.[section]?.barsPerCut, bpm, beatsPerBar);
  const out = new Array<boolean>(n).fill(false);
  if (!secs || secs <= 0) return out;
  // The strip always spans the same stretch of song, so a faster cut shows more ticks.
  const span = 24;
  const every = Math.max(1, Math.round((secs / span) * n));
  for (let i = 0; i < n; i += every) out[i] = true;
  return out;
}

export interface LookOption {
  id: RenderingStyleId;
  name: string;
  /** Plain words for someone who has never heard of a rendering style. */
  plain: string;
  image: string;
}

/** What each look is, without the generator vocabulary. */
const PLAIN: Record<RenderingStyleId, string> = {
  photoreal: "Looks filmed on a real camera, with real skin and real light.",
  "cinematic-realism": "Filmed, but like a feature — shallow focus and film-like light.",
  "3d-animation": "Pixar-smooth 3D, soft light and polished surfaces.",
  "stylized-3d": "3D with exaggerated shapes and bold, toon-edged colour.",
  anime: "Hand-inked 2D anime with painted backgrounds.",
  cartoon: "Bold outlines, flat colour and squash-and-stretch motion.",
  "stick-figure": "Wobbly black ink on plain paper. Deliberately crude.",
  claymation: "Plasticine models on tiny sets, fingerprints and all.",
  "comic-book": "Heavy ink, halftone dots and bold primary colours.",
  "hand-drawn": "Pencil and watercolour on visible paper grain.",
  "stop-motion": "Real objects moved by hand, with that choppy 12-frame step.",
  "pixel-art": "Crisp square pixels and a small palette, like an old game.",
  "surreal-illustration": "Painted dreamlike places with impossible architecture.",
  "living-painting": "A moving oil painting — thick swirling brushstrokes, like Van Gogh come alive.",
  "paper-collage": "Cut-out paper and magazine scraps, animated on a craft table.",
  "ink-wash": "Black brush ink and soft grey washes on rice paper, lots of open space.",
};

export const LOOKS: LookOption[] = RENDERING_STYLES.map((s) => ({
  id: s.id,
  name: s.name,
  plain: PLAIN[s.id] ?? s.prompt,
  image: `/seedance/looks/${s.id}.webp`,
}));

export const lookImage = (id: RenderingStyleId): string => `/seedance/looks/${id}.webp`;
export const cutImage = (presetId: string): string =>
  presetId.startsWith("my-") ? `${BRIDGE}/styles/${presetId}/poster` : vfxStyleById(presetId) ? stylePoster(presetId) : `/seedance/cuts/${presetId}.webp`;

/** A VFX editing style's promo poster: 2:3 key art, its lower third left dark for the title. */
export const stylePoster = (presetId: string): string => `/seedance/posters/${presetId}.webp`;

/**
 * "Surprise me": a different cut AND a different look, in one press.
 *
 * Called shuffle, not surprise, because `saved.surprise` already means the
 * engine's surprise BEAT — the moment it throws something unexpected into the
 * cut. These are unrelated and must not read as the same switch.
 *
 * It never hands back what is already set. A surprise that changes nothing
 * reads as a broken button, and with 13 looks and 8 cuts plain random repeats
 * often enough to look exactly like one. `rand` is injected so the behaviour
 * is tested rather than hoped for.
 */
export function shuffleStyles(
  presets: Pick<DirectorPreset, "id">[],
  current: { presetId: string; look: RenderingStyleId },
  rand: () => number = Math.random,
): { presetId: string; look: RenderingStyleId } {
  const pick = <T,>(pool: T[], fallback: T): T => {
    if (!pool.length) return fallback;
    // A rand() of exactly 1, or anything out of range, must not index past the end.
    const i = Math.min(pool.length - 1, Math.max(0, Math.floor(rand() * pool.length)));
    return pool[i];
  };
  const cuts = presets.filter((p) => p.id !== current.presetId);
  const looks = LOOKS.filter((l) => l.id !== current.look);
  return {
    presetId: pick(cuts, presets[0] ?? { id: current.presetId }).id,
    look: pick(looks, LOOKS.find((l) => l.id === current.look) ?? LOOKS[0]).id,
  };
}

/** The look a plan will actually use: the owner's pick, else the preset's own first choice. */
export function lookFor(look: RenderingStyleId | "auto", preset: DirectorPreset): RenderingStyleId {
  if (look !== "auto") return look;
  return preset.visual?.renderingStyles?.[0] ?? "cinematic-realism";
}

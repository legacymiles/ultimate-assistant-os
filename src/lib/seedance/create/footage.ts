// ---------------------------------------------------------------------------
// Your footage — the user's own videos edited to the song.
//
// The owner, 2026-12-26: "I want to upload a lot of videos and u can cut,
// edit, rearrange, trim, etc videos and clips to make a super cool
// professional music video to that music sound."
//
// The director (direction/director.ts) cuts against COVERAGE: a list of slots,
// each a clip laid at a place on the song. Generation used to be the only way
// to make coverage, which meant five hours of H3 before anything could be cut.
// This file makes coverage from footage that already exists, so the whole
// director — pacing, drops, accents, transitions, the energy pass — cuts the
// user's own clips exactly as it would cut generated ones.
//
// How a good editor lays out a stack of clips against a song, and what this does:
//
//   * TRIM to the good part. Every clip is measured (footage.client.ts: how
//     much moves, how bright) in half-second steps; a take is a window of the
//     clip, never the whole clip by default.
//   * MATCH energy to energy. The busiest windows go to the drops and the
//     choruses, the calmest to the intro, the breakdown and the outro.
//   * REARRANGE for variety. Never the same clip twice running; the clips used
//     least so far are preferred; a clip used again shows a different moment.
//   * USE EVERYTHING. Every clip the user gave appears before any is reused.
//
// Pure: no DOM, no clock. Same clips and song in, same plan out.
// ---------------------------------------------------------------------------

import type { MusicMap, StructureLabel, StructureSection } from "../audio/music-map";
import type { SlotPlan } from "../direction/director";
import type { DirectorPreset } from "../presets/types";
import type { CompositionId } from "../taxonomy";

/** One clip the user gave, as measured in the browser. */
export interface FootageClip {
  id: string;
  name: string;
  durationSec: number;
  /** Motion 0–1, one value per `step` seconds. Empty = unmeasured (treated as 0.5). */
  motion: number[];
  /** Brightness 0–1, same steps. */
  brightness?: number[];
  /** Seconds per sample in `motion`. Default 0.5. */
  step?: number;
  /** Portrait clips are framed into a landscape film by cropping, which is worth knowing. */
  portrait?: boolean;
  /** What is in the picture over a window, when the PC has watched the clip (vfx/look.ts). */
  role?: (fromSec: number, lenSec: number) => "performance" | "action" | "establishing" | "detail" | "atmosphere" | null;
  /** How well a window suits the style being cut (vfx/casting.ts). 0 = no opinion. */
  fit?: (fromSec: number, lenSec: number) => number;
}

/** Where a slot's picture comes from. */
export interface FootageSource {
  slot: number;
  clipId: string;
  /** Seconds into the clip where the slot's take starts. */
  fromSec: number;
}

/** What the visual plan asks of the footage (treatment/footage.ts). */
export interface FootageStory {
  /** How much a clip belongs at this moment of the song. */
  wanted: (clipId: string, atSec: number, lenSec: number) => number;
  /** Where one scene ends and the next begins: a take never runs across one. */
  ends: number[];
}

export interface FootagePlan {
  slots: SlotPlan[];
  sources: FootageSource[];
  /** How many seconds of each clip ended up in the film's coverage. */
  used: Record<string, number>;
  notes: string[];
}

const r3 = (n: number) => Math.round(n * 1000) / 1000;
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

/** The shortest take worth placing: below this the director cannot cut a phrase out of it. */
export const MIN_TAKE_SEC = 1.5;

const CALM: StructureLabel[] = ["intro", "outro", "breakdown", "bridge"];
const HOT: StructureLabel[] = ["chorus", "drop"];

/** The mean of a clip's motion over a window, unmeasured counting as middling. */
export function windowMotion(clip: FootageClip, fromSec: number, lenSec: number): number {
  const step = clip.step ?? 0.5;
  if (!clip.motion.length) return 0.5;
  const a = Math.max(0, Math.floor(fromSec / step));
  const b = Math.min(clip.motion.length, Math.max(a + 1, Math.ceil((fromSec + lenSec) / step)));
  let sum = 0;
  for (let i = a; i < b; i++) sum += clip.motion[i];
  return sum / Math.max(1, b - a);
}

/** How long one take should be in this section, for this style: a few bars, always within the clips we have. */
function takeLength(map: MusicMap, preset: DirectorPreset, s: StructureSection, longest: number): number {
  const beat = 60 / Math.max(40, Math.min(220, map.bpm || 120));
  const bar = beat * (map.meter?.beatsPerBar ?? 4);
  const rule = preset.editing.pacing[s.label];
  const bars = rule ? Math.max(2, rule.barsPerCut[1] * 2) : 4;
  return clamp(bars * bar, MIN_TAKE_SEC * 2, Math.min(12, longest));
}

/** A target 0–1 for how busy the picture should be in this section. */
function targetMotion(s: StructureSection): number {
  if (HOT.includes(s.label)) return clamp(0.7 + s.arousal * 0.3, 0, 1);
  if (CALM.includes(s.label)) return clamp(0.15 + s.arousal * 0.3, 0, 1);
  return clamp(s.arousal, 0.25, 0.85);
}

/**
 * What belongs where, once the PC has really watched the footage: the place
 * opens the film, faces carry the hook, texture sits where the song is quiet.
 * A nudge, not a rule: movement and variety still decide.
 */
function roleFit(role: ReturnType<NonNullable<FootageClip["role"]>>, s: StructureSection, opening: boolean): number {
  if (!role) return 0;
  if (opening) return role === "establishing" ? 0.7 : role === "atmosphere" ? 0.3 : 0;
  if (HOT.includes(s.label)) return role === "performance" || role === "action" ? 0.35 : -0.25;
  if (CALM.includes(s.label)) return role === "performance" || role === "action" ? 0 : 0.15;
  return role === "performance" ? 0.15 : 0;
}

/** Motion values spread to 0–1 across ALL the clips, so "the busiest" means busiest of what we have. */
function normalise(clips: FootageClip[]): FootageClip[] {
  const all = clips.flatMap((c) => c.motion);
  if (!all.length) return clips;
  const lo = Math.min(...all);
  const hi = Math.max(...all);
  if (hi - lo < 1e-6) return clips.map((c) => ({ ...c, motion: c.motion.map(() => 0.5) }));
  return clips.map((c) => ({ ...c, motion: c.motion.map((m) => (m - lo) / (hi - lo)) }));
}

/**
 * Lay the clips across the song. Each slot is one take — a window of one clip —
 * placed where the song needs that much movement.
 */
export function planFootage(map: MusicMap, preset: DirectorPreset, clipsIn: FootageClip[], variation = 0, story?: FootageStory): FootagePlan {
  // Each style (and each "try again") lays the footage out its own way: a
  // small seeded nudge on every candidate, so three takes of the same song are
  // three edits of the footage, not one edit wearing three grades.
  let seed = hash(`${preset.id}:${variation}`);
  const jitter = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed / 2 ** 32 - 0.5) * 0.35;
  };
  const clips = normalise(clipsIn.filter((c) => c.durationSec >= MIN_TAKE_SEC));
  const notes: string[] = [];
  const dropped = clipsIn.length - clips.length;
  if (dropped) notes.push(`${dropped} clip${dropped === 1 ? " is" : "s are"} under ${MIN_TAKE_SEC}s and too short to cut from.`);
  const slots: SlotPlan[] = [];
  const sources: FootageSource[] = [];
  const used: Record<string, number> = Object.fromEntries(clips.map((c) => [c.id, 0]));
  if (!clips.length || !map.sections.length) return { slots, sources, used, notes: [...notes, "No clips long enough to edit."] };

  const longest = Math.max(...clips.map((c) => c.durationSec));
  // Windows already used per clip, so a reused clip shows a new moment.
  const taken: Record<string, [number, number][]> = Object.fromEntries(clips.map((c) => [c.id, []]));
  const unseen = new Set(clips.map((c) => c.id));
  let lastClip = "";
  let t = 0;
  const dur = map.durationSec;
  // Plenty of clips and a short song: the takes get shorter so every clip gets
  // its turn, down to the shortest take the style can live with. A slow style
  // would rather leave a clip out than rush.
  const strength = preset.vfxStyle?.strength;
  const share = Math.max(strength === "subtle" ? 3.6 : strength === "medium" ? 2.8 : 2.2, dur / clips.length);

  for (const s of map.sections) {
    // A quiet style stays quiet on the hook: its loudest shot is still a calm one.
    const want = targetMotion(s) * (preset.vfxStyle?.strength === "subtle" ? 0.45 : preset.vfxStyle?.strength === "medium" ? 0.65 : 1);
    while (t < s.endSec - 0.01 && t < dur - 0.01) {
      const left = Math.min(s.endSec, dur) - t;
      let len = Math.min(takeLength(map, preset, s, longest), share, left);
      // Never leave a sliver of the section behind.
      if (left - len < MIN_TAKE_SEC) len = left;
      const sceneEnd = story?.ends.find((e) => e > t + 0.05);
      if (sceneEnd !== undefined && sceneEnd < t + len + MIN_TAKE_SEC && sceneEnd - t >= MIN_TAKE_SEC && s.endSec - sceneEnd > -0.01) len = sceneEnd - t;

      // Score every clip's best window for this moment.
      let best: { clip: FootageClip; from: number; len: number; score: number } | null = null;
      for (const c of clips) {
        // At most two-thirds of a clip per take (when there is more than one
        // clip), so a clip used again can start somewhere else.
        const l = Math.min(len, clips.length > 1 ? Math.max(MIN_TAKE_SEC, c.durationSec * 0.66) : c.durationSec);
        if (l < Math.min(MIN_TAKE_SEC, len)) continue;
        const step = c.step ?? 0.5;
        // Every half-second start, plus the start of the clip's unused tail at
        // whatever length still fits there — so a reused clip can show its rest.
        const starts: [number, number][] = [];
        for (let from = 0; from + l <= c.durationSec + 0.001; from += Math.max(step, 0.5)) starts.push([from, l]);
        const end = Math.max(0, ...taken[c.id].map(([, b]) => b));
        if (end > 0 && c.durationSec - end >= MIN_TAKE_SEC) starts.push([end, Math.min(len, c.durationSec - end)]);
        for (const [from, ll] of starts) {
          const l = ll;
          const m = windowMotion(c, from, l);
          const overlap = taken[c.id].reduce((acc, [a, b]) => acc + Math.max(0, Math.min(b, from + l) - Math.max(a, from)), 0) / l;
          let score = 1 - Math.abs(m - want);
          score -= overlap * 1.2; // a moment already shown
          score -= (used[c.id] / Math.max(1, dur)) * 1.5; // spread the clips
          if (c.id === lastClip) score -= 2; // never the same clip twice running
          if (unseen.has(c.id)) score += 0.5; // everything appears once before anything repeats, unless it really fights the style
          if (l < len) score -= ((len - l) / len) * 0.4; // a short clip makes a short take
          score -= from * 0.0005; // a tiny bias to the start, so ties are stable
          score += roleFit(c.role?.(from, l) ?? null, s, t < 0.01) + (c.fit?.(from, l) ?? 0);
          if (story) score += story.wanted(c.id, t, l);
          score += jitter() * (story ? 0.5 : 1);
          if (!best || score > best.score) best = { clip: c, from, len: l, score };
        }
      }
      if (!best) break;
      const take = Math.min(best.len, left);
      const index = slots.length;
      slots.push(slotFor(index, t, take, s, preset, best.clip));
      sources.push({ slot: index, clipId: best.clip.id, fromSec: r3(best.from) });
      taken[best.clip.id].push([best.from, best.from + take]);
      used[best.clip.id] += take;
      unseen.delete(best.clip.id);
      lastClip = best.clip.id;
      t = r3(t + take);
    }
  }
  // The last slot must reach the end of the song exactly.
  const last = slots[slots.length - 1];
  if (last && Math.abs(last.startSec + last.durSec - dur) > 0.01) last.durSec = r3(dur - last.startSec);

  if (unseen.size) notes.push(`${unseen.size} clip${unseen.size === 1 ? " didn't" : "s didn't"} fit in a ${Math.round(dur)}s song.`);
  const portrait = clips.filter((c) => c.portrait).length;
  if (portrait) notes.push(`${portrait} portrait clip${portrait === 1 ? " is" : "s are"} cropped to fill the frame — choose 9:16 to keep them whole.`);
  return { slots, sources, used, notes };
}

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619) >>> 0;
  return h;
}

function slotFor(index: number, startSec: number, durSec: number, s: StructureSection, preset: DirectorPreset, clip: FootageClip): SlotPlan {
  const comp: CompositionId = preset.composition.bySection[s.label]?.[0] ?? "b-roll";
  return {
    index,
    title: `${s.label[0].toUpperCase()}${s.label.slice(1)} · ${clip.name}`,
    startSec: r3(startSec),
    durSec: r3(durSec),
    composition: comp,
    section: s.label,
    because: HOT.includes(s.label) ? "the busiest footage goes on the hook" : CALM.includes(s.label) ? "a calm take while the song breathes" : "footage matched to the section's energy",
    // Footage is not lip-synced by us, so the director may move it freely.
    sings: false,
    shoot: [],
    action: `Your clip "${clip.name}"`,
    kind: "broll",
    scene: clip.id,
    continuous: false,
    direction: "",
  };
}

/** The coverage the bridge needs: per slot, which uploaded clip and from where. */
export function bridgeClips(plan: FootagePlan, uploaded: Record<string, string>): { slot: number; clipId: string; fromSec: number }[] {
  return plan.sources.flatMap((s) => (uploaded[s.clipId] ? [{ slot: s.slot, clipId: uploaded[s.clipId], fromSec: s.fromSec }] : []));
}

// ---------------------------------------------------------------------------
// The style wall — 40 director styles, filterable, and ranked against the song.
//
// Every tag here is DERIVED from the preset's own data, never written beside it:
// a hand-kept "camera: dynamic" next to a preset whose camera is a slow push is
// a label that lies, and the owner reads the labels to choose. So:
//
//   energy     how fast the hook cuts (bars per cut in the chorus)
//   camera     what the camera techniques lean on — slow pushes, or orbits and
//              dives, or shake and handheld
//   flow       what most of the joins are — morphs, camera moves, glitches, cuts
//   world      what the picture IS — filmed, painted, or animated
//
// And "fits your song" uses what the browser measured: the tempo and how
// intense each section feels (music-map `arousal`). It never hides a style; it
// only orders them and says why, in a sentence, with numbers.
//
// Pure, so it is tested.
// ---------------------------------------------------------------------------

import { BRIDGE } from "@/lib/studio/render";
import type { MusicMap } from "../audio/music-map";
import { technique } from "../fx/catalog";
import type { DirectorPreset } from "../presets/types";
import type { RenderingStyleId } from "../taxonomy";
import { secondsPerCut } from "./styles";

export type CameraFeel = "smooth" | "dynamic" | "chaotic";
export type FlowFeel = "morph" | "seamless" | "glitch" | "cut";
export type WorldFeel = "filmed" | "painted" | "animated";

export interface StyleTags {
  energy: 1 | 2 | 3 | 4 | 5;
  camera: CameraFeel;
  flow: FlowFeel;
  world: WorldFeel;
  /** The VFX and camera moves it is known for, by name, strongest first. */
  signature: string[];
  /** Whose work it learned from — names only; the principle lives on the preset. */
  inspiredBy: string[];
}

export const CAMERA_NAMES: Record<CameraFeel, string> = { smooth: "Smooth camera", dynamic: "Wild camera", chaotic: "Handheld chaos" };
export const FLOW_NAMES: Record<FlowFeel, string> = { morph: "Morphing transitions", seamless: "Seamless camera moves", glitch: "Glitch transitions", cut: "Hard cuts" };
export const WORLD_NAMES: Record<WorldFeel, string> = { filmed: "Filmed", painted: "Painted", animated: "Animated" };
export const ENERGY_NAMES = ["", "Patient", "Easy", "Driving", "Fast", "Relentless"] as const;

const PAINTED: RenderingStyleId[] = ["living-painting", "ink-wash", "hand-drawn", "surreal-illustration"];
const FILMED: RenderingStyleId[] = ["photoreal", "cinematic-realism"];

/** How fast the hook cuts, as 1–5. A half-bar cut is the fastest a style plans. */
export function energyOf(p: DirectorPreset): StyleTags["energy"] {
  const r = p.editing.pacing.chorus?.barsPerCut ?? p.editing.pacing.drop?.barsPerCut ?? p.editing.pacing.verse?.barsPerCut ?? [2, 4];
  const mid = (r[0] + r[1]) / 2;
  if (mid <= 0.5) return 5;
  if (mid <= 0.8) return 4;
  if (mid <= 1.6) return 3;
  if (mid <= 3.5) return 2;
  return 1;
}

const weightOf = (list: { id: string; weight: number }[], ids: string[]) => list.filter((w) => ids.includes(w.id)).reduce((a, w) => a + w.weight, 0);

export function cameraOf(p: DirectorPreset): CameraFeel {
  const post = [...p.camera.post, ...p.vfx.treatments];
  const shaky = weightOf(post, ["camera-shake", "handheld-drift", "frame-skip"]);
  const wild = weightOf(post, ["dutch-tilt", "fisheye", "lens-distortion"]) + 2 * p.camera.shoot.filter((s) => ["fpv-dive", "orbit", "impossible-move", "camera-move-through"].includes(s)).length;
  const calm = weightOf(post, ["slow-push"]);
  if (shaky >= 4 && shaky >= wild) return "chaotic";
  if (wild >= 3 || (wild >= 2 && wild >= calm)) return "dynamic";
  if (shaky > calm) return "chaotic";
  return "smooth";
}

export function flowOf(p: DirectorPreset): FlowFeel {
  const pal = p.transitions.palette;
  const total = pal.reduce((a, w) => a + w.weight, 0) || 1;
  const morph = weightOf(pal, ["morph-dissolve", "dissolve", "blur-through", "light-leak-in"]) / total;
  const move = weightOf(pal, ["whip-pan", "swish-pan", "push", "zoom-in"]) / total;
  // A slice is a graphic cut, half a glitch: Neon Blade slashes, it does not corrupt.
  const glitch = (weightOf(pal, ["glitch-cut"]) + 0.5 * weightOf(pal, ["slice"])) / total;
  const seamlessShoot = p.camera.shoot.some((s) => s === "camera-move-through" || s === "environment-transform");
  if (glitch >= 0.4 && p.transitions.share >= 0.25) return "glitch";
  if (p.transitions.share >= 0.5 && morph >= 0.5) return "morph";
  if (p.transitions.share >= 0.4 && (move >= 0.4 || seamlessShoot)) return "seamless";
  if (p.transitions.share >= 0.6) return morph >= move ? "morph" : "seamless";
  return "cut";
}

export function worldOf(p: DirectorPreset): WorldFeel {
  const first = p.visual.renderingStyles[0];
  if (FILMED.includes(first)) return "filmed";
  if (PAINTED.includes(first)) return "painted";
  return "animated";
}

/** The techniques a style is known for, by name: shoot VFX first, then its strongest accents and treatments. */
export function signatureOf(p: DirectorPreset, n = 4): string[] {
  const shoot = p.camera.shoot.map((id) => technique(id)?.name).filter((x): x is string => !!x);
  const post = [...p.vfx.accents, ...p.vfx.treatments, ...p.transitions.palette]
    .sort((a, b) => b.weight - a.weight)
    .map((w) => technique(w.id)?.name)
    .filter((x): x is string => !!x);
  return [...new Set([...shoot, ...post])].slice(0, n);
}

export function tagsOf(p: DirectorPreset): StyleTags {
  return {
    energy: energyOf(p),
    camera: cameraOf(p),
    flow: flowOf(p),
    world: worldOf(p),
    signature: signatureOf(p),
    inspiredBy: p.references.map((r) => r.who),
  };
}

export interface WallFilter {
  energy?: "calm" | "mid" | "wild";
  camera?: CameraFeel;
  flow?: FlowFeel;
  world?: WorldFeel;
  query?: string;
}

export function matches(p: DirectorPreset, f: WallFilter): boolean {
  const t = tagsOf(p);
  if (f.energy === "calm" && t.energy > 2) return false;
  if (f.energy === "mid" && t.energy !== 3) return false;
  if (f.energy === "wild" && t.energy < 4) return false;
  if (f.camera && t.camera !== f.camera) return false;
  if (f.flow && t.flow !== f.flow) return false;
  if (f.world && t.world !== f.world) return false;
  const q = f.query?.trim().toLowerCase();
  if (q) {
    const hay = [p.name, p.tagline, ...p.genres, ...p.moods, ...t.inspiredBy, ...t.signature].join(" ").toLowerCase();
    if (!q.split(/\s+/).every((word) => hay.includes(word))) return false;
  }
  return true;
}

/** What the wall needs from a measured song — two numbers, no audio. */
export interface SongFeel {
  bpm: number;
  /**
   * Whether the audio has a steady beat. A voice-over, a podcast, ambient sound
   * or a sound effect does not: its "BPM" is a guess with nothing behind it, so
   * it is never shown and never counted — the fit is the audio's energy alone.
   * Absent means a beat (everything measured before this field existed was a song).
   */
  beat?: boolean;
  /** 0–1, how intense the song feels overall, from section arousal weighted by length. */
  intensity: number;
}

/**
 * The tempo finder's own confidence at which the audio counts as having a
 * steady beat. Measured 2026-12-25: a mixed song 0.94; a spoken voice-over
 * 0.15, wind 0.01, a 3 s boom 0.42, near-silence 0.44.
 */
export const STEADY_BEAT = 0.6;
export const hasSteadyBeat = (bpmConfidence: number | null | undefined) => (bpmConfidence ?? 1) >= STEADY_BEAT;

/**
 * How intense audio with no beat is, 0–1, measured on an absolute scale.
 *
 * A section's arousal is scaled to the track's own loudest moment, so a
 * one-section clip — a voice-over, a sound effect — always reads as 100%. That
 * is fine for a song, which has quiet parts to compare against, and wrong for
 * everything else. This looks at the samples instead: how loud the sound is
 * when it is sounding, how much of the time it is sounding, and how often it
 * attacks. Measured 2026-12-25 on 22 kHz mono: a spoken voice-over 0.54,
 * a 3 s boom 0.41, brown-noise wind 0.33, near-silence 0.
 */
export function audioIntensity(samples: Float32Array, sampleRate: number): number {
  const hop = Math.max(1, Math.round(sampleRate * 0.02));
  const rms: number[] = [];
  for (let i = 0; i + hop <= samples.length; i += hop) {
    let sum = 0;
    for (let j = i; j < i + hop; j++) sum += samples[j] * samples[j];
    rms.push(Math.sqrt(sum / hop));
  }
  if (!rms.length) return 0;
  const SOUNDING = 0.003; // about -50 dBFS
  let on = 0;
  let level = 0;
  let attacks = 0;
  for (let i = 0; i < rms.length; i++) {
    if (rms[i] <= SOUNDING) continue;
    on++;
    level += rms[i];
    if (i >= 10 && rms[i] > 0.01) {
      const before = rms.slice(i - 10, i).sort((a, b) => a - b)[5];
      if (rms[i] > before * 3) attacks++;
    }
  }
  if (!on) return 0;
  const db = 20 * Math.log10(level / on);
  const loud = Math.min(1, Math.max(0, (db + 45) / 30)); // -45 dBFS → 0, -15 → 1
  const sounding = on / rms.length;
  const attacksPerSec = attacks / (rms.length * 0.02);
  const v = 0.5 * loud * sounding + 0.5 * Math.min(1, attacksPerSec / 8);
  return Math.round(v * 100) / 100;
}

/**
 * `intensity` overrides the section-based reading; pass `audioIntensity(...)`
 * for audio with no steady beat, where section arousal is relative to nothing.
 */
export function songFeel(map: Pick<MusicMap, "bpm" | "sections" | "durationSec">, beat = true, intensity?: number): SongFeel {
  const total = map.sections.reduce((a, s) => a + Math.max(0, s.endSec - s.startSec), 0) || map.durationSec || 1;
  const arousal = map.sections.length
    ? map.sections.reduce((a, s) => a + (s.arousal ?? 0.5) * Math.max(0, s.endSec - s.startSec), 0) / total
    : 0.5;
  // Tempo counts too: the same arousal at 150 BPM feels faster than at 75.
  // Without a beat there is no tempo to count, so the energy is the whole answer.
  const tempo = Math.min(1, Math.max(0, ((map.bpm || 100) - 70) / 90));
  const v = intensity ?? (beat ? 0.65 * arousal + 0.35 * tempo : arousal);
  return { bpm: map.bpm || 100, intensity: Math.round(v * 100) / 100, beat };
}

export interface Fit {
  /** 0–100. */
  score: number;
  /** One sentence, with numbers from this song. */
  why: string;
}

/**
 * How well a style suits this song. Energy is matched to intensity, and a style
 * whose hook would cut faster than about every 0.8s at this tempo is marked
 * down — at 170 BPM a half-bar cut is a flicker, not an edit.
 */
export function fitFor(p: DirectorPreset, song: SongFeel): Fit {
  const e = energyOf(p);
  const styleIntensity = (e - 1) / 4;
  const gap = Math.abs(styleIntensity - song.intensity);
  let score = 1 - gap * 1.5;
  const hook = secondsPerCut(p.editing.pacing.chorus?.barsPerCut, song.bpm) ?? 2;
  const beat = song.beat !== false;
  // A flicker is a flicker at any tempo, but with no beat the cut rate comes
  // from the energy, not a bar count — so only a measured beat can mark it down.
  const tooFast = beat && hook < 0.8;
  const tooSlow = hook > 12 && song.intensity > 0.55;
  if (tooFast) score -= 0.2;
  if (tooSlow) score -= 0.15;
  const pct = Math.round(Math.max(0, Math.min(1, score)) * 100);
  const it = beat ? "the song" : "the audio";
  const hookLine = beat
    ? `the hook cuts about every ${hook >= 2 ? Math.round(hook * 2) / 2 : Math.round(hook * 10) / 10}s at ${Math.round(song.bpm)} BPM`
    : "no steady beat, so it cuts on the audio's energy and pauses";
  const why = tooFast
    ? `Fast for this song — ${hookLine}, close to a flicker.`
    : tooSlow
      ? `Patient for ${beat ? "a song" : "audio"} this intense — ${hookLine}.`
      : gap < 0.2
        ? `Matches ${it}'s energy — ${hookLine}.`
        : styleIntensity > song.intensity
          ? `Wilder than ${it} — ${hookLine}. Good if you want it to hit harder than it sounds.`
          : `Calmer than ${it} — ${hookLine}. Good if you want it to breathe.`;
  return { score: pct, why };
}

/** Best fit first; ties keep the library order so the wall never shuffles for nothing. */
export function rankForSong<T extends DirectorPreset>(presets: T[], song: SongFeel | null): T[] {
  if (!song) return presets;
  return presets
    .map((p, i) => ({ p, i, s: fitFor(p, song).score }))
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map((x) => x.p);
}

/** Where a style's preview lives. The clip may not exist yet; the poster always should. */
export const previewVideo = (id: string): string => (id.startsWith("my-") ? `${BRIDGE}/styles/${id}/preview` : `/seedance/styles/${id}.mp4`);
export const previewPoster = (id: string): string => (id.startsWith("my-") ? `${BRIDGE}/styles/${id}/poster` : `/seedance/styles/${id}.webp`);

// ---------------------------------------------------------------------------
// Three takes and a judge.
//
// The owner, 2026-12-26: "after I uploaded my clips I will want u to make at
// least 3 attempts at the same song with different editing styles and judge
// yourself on what we need to change and make better."
//
// `pickTakes` chooses the three styles: the one the person picked, plus the two
// that fit the song best while being as UNLIKE it as possible (a different
// pace, a different transition family, a different look) — three takes that
// are three ideas, not one idea three times.
//
// `judgeTake` scores a finished plan from the plan itself, the way an editor
// reviews a cut before anyone watches it: are the cuts on the beat, does every
// drop land something, does the build-up actually accelerate, is the footage
// spread or is one clip doing all the work, does the pace follow the song's
// energy, is it flash-safe. Each part is measured, never guessed, and each low
// part comes with a plain-English change and the knob that makes it
// (`improve`), so "make it better" is a button, not a conversation.
//
// Pure.
// ---------------------------------------------------------------------------

import type { MusicMap } from "../audio/music-map";
import { momentsOf, beatOf, energyOf, recipeFor } from "../direction/energy";
import type { Direction } from "../direction/director";
import { maxFlashesPerSecond } from "../direction/qc";
import { builtInById } from "../presets/library";
import type { DirectorPreset } from "../presets/types";
import type { FootageSource } from "./footage";

export interface JudgePart {
  id: "beat" | "drops" | "build" | "variety" | "energy" | "safety";
  name: string;
  /** 0–10. */
  score: number;
  /** What was measured, in words. */
  measured: string;
}

export interface Judgement {
  /** 0–10, one decimal. */
  score: number;
  parts: JudgePart[];
  /** What to change, worst first, in plain words. Empty when nothing scored under 7. */
  fixes: string[];
  /** The knobs that make those changes. */
  improve: { intensity?: number; variation?: number };
}

const r1 = (n: number) => Math.round(n * 10) / 10;
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

export function judgeTake(d: Direction, map: MusicMap, sources: FootageSource[] = [], preset?: DirectorPreset): Judgement {
  const ev = d.edl.events;
  // A style that MELTS into its drops (Liquid Morph, Velvet Noir…) is judged on
  // the melt, not on a flash it was never meant to throw: a long blend is its
  // hit, and its build-ups and loud parts are asked to quicken, not to sprint.
  const smooth = preset ? recipeFor(preset).drop.smooth : false;
  const beat = beatOf(map);
  const origin = map.bars[0] ?? 0;
  const parts: JudgePart[] = [];

  // 1. On the beat: share of cuts within a frame and a half of a beat.
  const cuts = ev.slice(1).map((e) => e.atSec);
  const onBeat = cuts.filter((t) => {
    const k = (t - origin) / beat;
    return Math.abs(k - Math.round(k)) * beat <= 0.065 || Math.abs(k * 2 - Math.round(k * 2)) * (beat / 2) <= 0.03;
  }).length;
  const beatShare = cuts.length ? onBeat / cuts.length : 1;
  parts.push({ id: "beat", name: "Cuts on the beat", score: r1(clamp(beatShare * 10.5, 0, 10)), measured: `${Math.round(beatShare * 100)}% of ${cuts.length} cuts land on a beat` });

  // 2. Drops: every drop lands a hit (effects on the downbeat and a transition or a hard cut onto it).
  const moments = momentsOf(map);
  // A composited effect is worth more than a filter: it is IN the shot.
  const hitsOn = (e: (typeof ev)[number]) => e.fx.length + (e.vfx?.length ?? 0) * 1.6 + (e.vfxIn ? 1 : 0);
  const landed = moments.drops.map((m) => {
    const e = ev.find((x) => Math.abs(x.atSec - m.at) < 0.02);
    if (!e) return 0;
    if (smooth && e.transitionIn && e.transitionIn.durSec >= 0.45) return clamp(0.7 + e.fx.length * 0.15, 0, 1);
    return clamp((hitsOn(e) >= 3 ? 0.7 : hitsOn(e) * 0.22) + (e.transitionIn ? 0.3 : 0.15), 0, 1);
  });
  const dropScore = landed.length ? landed.reduce((a, b) => a + b, 0) / landed.length : 0.8;
  parts.push({
    id: "drops",
    name: "Drops hit",
    score: r1(dropScore * 10),
    measured: landed.length ? `${landed.filter((x) => x >= 0.8).length} of ${landed.length} drops land a full hit` : "no drop in this audio — scored on its peaks",
  });

  // 3. Build-ups: the cuts in the second half are shorter than in the first.
  const median = (xs: number[]) => {
    const v = [...xs].sort((a, b) => a - b);
    return v.length ? v[Math.floor(v.length / 2)] : 0;
  };
  const ramps = moments.drops.map((m) => {
    const len = m.build.to - m.build.from;
    const a = ev.filter((e) => e.atSec >= m.build.from - 0.01 && e.atSec < m.build.from + len / 2).map((e) => Math.min(e.durSec, m.build.from + len / 2 - e.atSec));
    const b = ev.filter((e) => e.atSec >= m.build.to - len / 4 - 0.01 && e.atSec < m.build.to - 0.01).map((e) => Math.min(e.durSec, m.build.to - e.atSec));
    if (!a.length || b.length < 2) return 0.2;
    return clamp((median(a) / Math.max(0.05, median(b)) - 1) / (smooth ? 1 : 3), 0, 1);
  });
  const buildScore = ramps.length ? ramps.reduce((a, b) => a + b, 0) / ramps.length : 0.8;
  parts.push({ id: "build", name: "Build-ups accelerate", score: r1(buildScore * 10), measured: ramps.length ? `cuts get ${ramps.map((r) => `${(1 + r * (smooth ? 1 : 3)).toFixed(1)}×`).join(", ")} faster into the drop${smooth ? " (a melting style: 2× is full marks)" : ""}` : "no build-up to measure" });

  // 4. Variety: how the footage is spread.
  const clipOf = new Map(sources.map((s) => [s.slot, s.clipId]));
  const clipAt = (slot: number) => clipOf.get(slot) ?? `slot-${slot}`;
  const secs = new Map<string, number>();
  let repeats = 0;
  ev.forEach((e, i) => {
    const c = clipAt(e.slot);
    secs.set(c, (secs.get(c) ?? 0) + e.durSec);
    if (i > 0 && clipAt(ev[i - 1].slot) === c && Math.abs(ev[i - 1].inSec + ev[i - 1].durSec - e.inSec) < 0.1) repeats++;
  });
  const total = d.edl.durationSec || 1;
  const all = sources.length ? new Set(sources.map((s) => s.clipId)).size : d.slots.length;
  const shown = secs.size;
  const top = Math.max(...secs.values()) / total;
  const varietyScore = clamp((shown / Math.max(1, all)) * 0.5 + (1 - clamp(top - 1 / Math.max(1, all), 0, 1)) * 0.35 + (1 - clamp(repeats / Math.max(1, ev.length), 0, 1)) * 0.15, 0, 1);
  parts.push({ id: "variety", name: "Footage spread", score: r1(varietyScore * 10), measured: `${shown} of ${all} clips used; the busiest is on screen ${Math.round(top * 100)}% of the time` });

  // 5. Energy: hot sections cut faster than calm ones. Build-ups are left out
  // of both: their accelerating cut is a move of its own, not the section's pace.
  const builds = moments.drops.map((m) => m.build);
  const inBuild = (t: number) => builds.some((b) => t >= b.from - 0.01 && t < b.to);
  const rate = (pick: (s: MusicMap["sections"][number]) => boolean) => {
    const secs2 = map.sections.filter(pick);
    let len = 0;
    for (const s of secs2) {
      len += s.endSec - s.startSec;
      for (const b of builds) len -= Math.max(0, Math.min(b.to, s.endSec) - Math.max(b.from, s.startSec));
    }
    const n = ev.filter((e) => !inBuild(e.atSec) && secs2.some((s) => e.atSec >= s.startSec && e.atSec < s.endSec)).length;
    return len > 1 ? n / len : null;
  };
  const hot = rate((s) => ["chorus", "drop"].includes(s.label) || s.arousal >= 0.7);
  const calm = rate((s) => !["chorus", "drop"].includes(s.label) && s.arousal < 0.7);
  const ratio = hot && calm ? hot / calm : null;
  const energyScore = ratio === null ? 0.75 : clamp((ratio - 0.8) / (smooth ? 0.6 : 1.2), 0, 1);
  parts.push({ id: "energy", name: "Pace follows the song", score: r1(energyScore * 10), measured: ratio === null ? "one energy level throughout" : `the loud parts cut ${ratio.toFixed(1)}× as often as the quiet parts` });

  // 6. Safety.
  const flashes = maxFlashesPerSecond(d.edl);
  parts.push({ id: "safety", name: "Flash-safe", score: flashes <= 3 ? 10 : 0, measured: `${flashes} flash${flashes === 1 ? "" : "es"} in the worst second (3 is the limit)` });

  const weights: Record<JudgePart["id"], number> = { beat: 1.2, drops: 1.4, build: 1, variety: 1.1, energy: 1, safety: 0.6 };
  const score = r1(parts.reduce((a, p) => a + p.score * weights[p.id], 0) / Object.values(weights).reduce((a, b) => a + b, 0));

  const fixes: string[] = [];
  const improve: Judgement["improve"] = {};
  for (const p of [...parts].sort((a, b) => a.score - b.score)) {
    if (p.score >= 7) continue;
    if (p.id === "drops") {
      fixes.push("Hit the drops harder — more effects on the downbeat.");
      improve.intensity = 0.25;
    } else if (p.id === "build") {
      fixes.push("Make the build-up accelerate more before the drop.");
      improve.intensity = Math.max(improve.intensity ?? 0, 0.15);
    } else if (p.id === "variety") {
      fixes.push(all > shown ? "Use every clip — some never made it on screen." : "Spread the footage: one clip is carrying too much of it.");
      improve.variation = 1;
    } else if (p.id === "energy") {
      fixes.push("Cut faster in the loud parts and hold longer in the quiet ones.");
      improve.intensity = Math.max(improve.intensity ?? 0, 0.1);
    } else if (p.id === "beat") {
      fixes.push("Put more of the cuts exactly on the beat.");
      improve.variation = 1;
    } else if (p.id === "safety") {
      fixes.push("Fewer flashes — it goes over the photosensitive limit.");
    }
  }
  return { score, parts, fixes, improve };
}

// ----- choosing the three ---------------------------------------------------------

/** What makes two styles feel different, as numbers. */
function signature(p: DirectorPreset): number[] {
  const t = p.transitions.palette.map((w) => w.id);
  const smooth = t.filter((id) => ["dissolve", "morph-dissolve", "light-leak-in", "blur-through", "dip-black"].includes(id)).length;
  const hard = t.filter((id) => ["whip-pan", "swish-pan", "glitch-cut", "flash-white", "zoom-in", "slice"].includes(id)).length;
  return [energyOf(p) / 5, p.transitions.share, smooth / Math.max(1, t.length), hard / Math.max(1, t.length), p.vfx.intensity, p.camera.post.some((w) => w.id === "camera-shake" || w.id === "handheld-drift") ? 1 : 0];
}

const distance = (a: number[], b: number[]) => Math.sqrt(a.reduce((s, x, i) => s + (x - b[i]) ** 2, 0));

/**
 * The person's pick, then the two styles that best balance fit (from the wall's
 * ranking, best first) against being unlike the styles already chosen.
 */
export function pickTakes(ranked: DirectorPreset[], chosenId: string | null, count = 3): DirectorPreset[] {
  if (!ranked.length) return [];
  const first = ranked.find((p) => p.id === chosenId) ?? (chosenId ? builtInById(chosenId) : undefined) ?? ranked[0];
  const out = [first];
  const pool = ranked.filter((p) => p.id !== first.id).slice(0, 18);
  while (out.length < count && pool.length) {
    let best = 0;
    let bestScore = -Infinity;
    pool.forEach((p, i) => {
      const fit = 1 - i / pool.length;
      const far = Math.min(...out.map((o) => distance(signature(o), signature(p))));
      const s = fit * 0.45 + far * 0.55;
      if (s > bestScore) {
        bestScore = s;
        best = i;
      }
    });
    out.push(pool.splice(best, 1)[0]);
  }
  return out;
}

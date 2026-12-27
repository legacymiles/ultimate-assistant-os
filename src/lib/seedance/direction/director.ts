// ---------------------------------------------------------------------------
// The director — one engine for One-Click and Director Mode.
//
//   music map + preset + (composition, rendering style, techniques, lyrics)
//        │
//        ├─ planCoverage → SLOTS: what the GPU must shoot. 4–15 s each, cut on
//        │                 section and phrase lines, each with a composition and
//        │                 a generation brief. This becomes the Score.
//        │
//        └─ cutEdl       → the EDL: the edit made FROM those slots, on the
//                          song's clock. Pacing per section, sync hierarchy
//                          (section > phrase > drop > accent > beat), drop moves,
//                          transitions, treatments, layers, grade, overlays, type.
//
// The hierarchy is the point. Big changes go on phrase lines; individual beats
// are used only in short deliberate bursts; accents are rationed per minute; the
// drop gets the one boldest move. A seeded generator taken from the SONG makes
// the same preset produce a different edit for every track, and the same edit
// every time for one track — reproducible, but never a template.
//
// Lip sync is sacred: an event that shows a singing slot in its own time keeps
// real-time speed and is never reversed, stuttered or heavily obscured, and
// singing footage is never borrowed out of time for a montage.
// ---------------------------------------------------------------------------

import { MAX_SHOT_SEC, MAX_SHOTS, MIN_SHOT_SEC, type AspectRatio } from "@/lib/studio/storyboard";
import type { MusicMap, StructureLabel, StructureSection } from "../audio/music-map";
import type { Line } from "../audio/timeline";
import { technique } from "../fx/catalog";
import type { DirectorPreset, DropMove, PacingRule, Weighted } from "../presets/types";
import { COMPOSITIONS, RENDERING_STYLES, composition as compositionOf, type CompositionId, type RenderingStyleId } from "../taxonomy";
import {
  EDL_FPS,
  EDL_VERSION,
  sourceSec,
  type CoverageSlot,
  type Edl,
  type EdlEvent,
  type FxUse,
  type GradeUse,
  type OverlayUse,
  type TextLayer,
} from "./edl";
import { offlinePassages, type LyricInterpretation, type LyricPassage } from "./lyrics";
import { COVERAGE_KINDS, autoCoverage, normalize, rebalance, targetSeconds, type CoverageKind, type CoverageMix } from "./coverage";
import { BROLL_CATEGORIES, brollBank, type BrollShot } from "./broll";
import { pickSurprises, type Surprise } from "./surprise";
import { enforceFlashBudget } from "./qc";
import { applyEnergy } from "./energy";
import { applyDirections, type Adaptation, type DirectionBlock, type LipBlock } from "./vfxBlocks";

export interface DirectInput {
  map: MusicMap;
  preset: DirectorPreset;
  title: string;
  aspectRatio: AspectRatio;
  lines?: Line[] | null;
  interpretation?: LyricInterpretation | null;
  renderingStyle?: RenderingStyleId;
  /** The Performance vs B-roll slider, 0–1. Defaults to the preset's. */
  performanceShare?: number;
  /** Composition weights that override the preset's mix. */
  mix?: Partial<Record<CompositionId, number>>;
  /** Multiplies the preset's effect intensity. 1 = as designed. */
  intensity?: number;
  /** Technique ids the owner switched off. Never used anywhere. */
  disabled?: string[];
  /** Post technique ids the owner switched on, added as section treatments. */
  extra?: string[];
  vision?: string;
  /** Mixed into the song's own seed — "try another take". */
  variation?: number;
  /**
   * Visual coverage: "auto" (default) adapts to the song; a mix sets it by hand
   * (normalised to 100). See coverage.ts.
   */
  coverage?: "auto" | Partial<CoverageMix>;
  /** How much visual surprise, 0–1. Default 0.5; 0 = none. */
  surprise?: number;
  /**
   * The energy pass (energy.ts): intro held back, build-ups that accelerate,
   * drops that hit, breakdowns that slow, an outro that fades. On by default.
   */
  energy?: boolean;
  /**
   * The owner's own timeline blocks (vfxBlocks.ts): VFX Direction Blocks re-cut
   * their stretch, Lip Sync Blocks protect the performance. Applied last, so a
   * block the owner placed by hand always beats the director's own choices.
   */
  blocks?: { directions: DirectionBlock[]; lips: LipBlock[] };
}

export interface SlotPlan extends CoverageSlot {
  section: StructureLabel;
  /** Why this slot exists. */
  because: string;
  /** True when a lip-sync performance belongs here. */
  sings: boolean;
  /** Shoot-side technique ids written into the prompt. */
  shoot: string[];
  /** What happens in THIS shot: composition, moment, shoot techniques. */
  action: string;
  /** What kind of coverage this slot is (lyrical, emotional, B-roll, performance, detail). */
  kind: CoverageKind;
  /** Slots with the same scene id are one continuous scene. */
  scene: string;
  /** True when it carries on the scene of the slot before it. */
  continuous: boolean;
  /** The lyric passage category it sits on, when there are words. */
  passage?: LyricPassage["category"];
  /** The B-roll shot, for B-roll and detail slots. */
  broll?: BrollShot;
  /** Set when this slot is one of the video's visual surprises. */
  surprise?: Surprise;
  /** The full generation brief: the action plus the preset's look and rendering style. */
  direction: string;
}

export interface Decision {
  atSec: number;
  what: string;
  why: string;
}

export interface Direction {
  /** What lip-sync protection changed in the owner's blocks, and why. */
  adapted?: Adaptation[];
  slots: SlotPlan[];
  edl: Edl;
  treatment: string;
  decisions: Decision[];
  /** Flashes the safety cap removed, if any. */
  removed: string[];
  /** The coverage aimed for, what the plan actually gives, and why. */
  coverage: { target: CoverageMix; actual: CoverageMix; why: string[]; auto: boolean };
}

/** Share of the film each kind of coverage actually got, in whole percent. */
export function actualCoverage(slots: SlotPlan[], durationSec: number): CoverageMix {
  const sec: CoverageMix = { lyrical: 0, emotional: 0, broll: 0, performance: 0, detail: 0 };
  for (const s of slots) sec[s.kind] += s.durSec;
  return normalize(Object.fromEntries(Object.entries(sec).map(([k, v]) => [k, (v / Math.max(1, durationSec)) * 100])) as CoverageMix);
}

// ----- seeded randomness ------------------------------------------------------

export function seedFrom(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function rngFrom(seed: number) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Rng = () => number;

function pick<T>(rng: Rng, items: T[]): T {
  return items[Math.floor(rng() * items.length) % items.length];
}

function pickWeighted(rng: Rng, items: Weighted[], avoid?: string): string | null {
  const pool = items.filter((w) => w.weight > 0 && w.id !== avoid);
  const list = pool.length ? pool : items.filter((w) => w.weight > 0);
  const total = list.reduce((a, w) => a + w.weight, 0);
  if (!total) return null;
  let r = rng() * total;
  for (const w of list) {
    r -= w.weight;
    if (r <= 0) return w.id;
  }
  return list[list.length - 1].id;
}

const r3 = (n: number) => Math.round(n * 1000) / 1000;
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

// ----- the clock --------------------------------------------------------------

interface Clock {
  beat: number;
  bar: number;
  bars: number[];
  beats: number[];
  majors: Set<number>;
  phraseStarts: number[];
}

function clockOf(map: MusicMap): Clock {
  const beat = map.bpm > 0 ? 60 / map.bpm : 0.5;
  const bar = beat * map.meter.beatsPerBar;
  const bars = map.bars.length > 1 ? map.bars : Array.from({ length: Math.ceil(map.durationSec / bar) }, (_, i) => i * bar);
  const beats: number[] = [];
  for (let i = 0; i < bars.length; i++) {
    const end = bars[i + 1] ?? bars[i] + bar;
    const per = (end - bars[i]) / map.meter.beatsPerBar;
    for (let k = 0; k < map.meter.beatsPerBar; k++) beats.push(r3(bars[i] + k * per));
  }
  return {
    beat,
    bar,
    bars,
    beats: beats.filter((t) => t < map.durationSec),
    majors: new Set(map.phrases.filter((p) => p.major).map((p) => r3(p.startSec))),
    phraseStarts: map.phrases.map((p) => r3(p.startSec)),
  };
}

function nearest(list: number[], t: number): number {
  let best = list[0] ?? t;
  for (const x of list) if (Math.abs(x - t) < Math.abs(best - t)) best = x;
  return best;
}

function sectionAt(map: MusicMap, t: number): StructureSection {
  return map.sections.find((s) => t >= s.startSec - 0.001 && t < s.endSec) ?? map.sections[map.sections.length - 1];
}

function vocalShare(lines: Line[] | null | undefined, from: number, to: number): number {
  if (!lines?.length || to <= from) return 0;
  let c = 0;
  for (const l of lines) c += Math.max(0, Math.min(to, l.endSec) - Math.max(from, l.startSec));
  return c / (to - from);
}

// ----- coverage ---------------------------------------------------------------

/** Generation slots: what to shoot, on section and phrase lines, 4–15 s each. */
export function planCoverage(input: DirectInput, rng: Rng = rngFrom(seedOf(input))): SlotPlan[] {
  const { map, preset } = input;
  const dur = map.durationSec;
  const clock = clockOf(map);
  const sectionStarts = new Set(map.sections.map((s) => r3(s.startSec)));
  const candidates = [...new Set([...clock.bars.map(r3), ...sectionStarts, r3(dur)])].sort((a, b) => a - b);
  // The board holds MAX_SHOTS; a long song gets longer slots rather than a
  // plan the board cannot show.
  const floorLen = (dur / MAX_SHOTS) * 1.04;
  // A new lyric scene is a good place for a new generation.
  const sceneStarts = passagesOf(input).filter((p) => p.newScene).map((p) => p.startSec);

  const ends: number[] = [];
  let start = 0;
  while (start < dur - 0.01) {
    const sec = sectionAt(map, start);
    const target = clamp(Math.max(floorLen, 10.5 - 5 * sec.arousal), MIN_SHOT_SEC + 1, 12);
    const remaining = dur - start;
    if (remaining <= MAX_SHOT_SEC) {
      ends.push(r3(dur));
      break;
    }
    const lo = start + MIN_SHOT_SEC;
    const hi = Math.min(start + MAX_SHOT_SEC, dur);
    const options = candidates.filter((b) => b >= lo && b <= hi && (dur - b >= MIN_SHOT_SEC || dur - b < 0.01));
    let end: number;
    if (options.length) {
      const scored = options.map((b) => ({
        b,
        s: -Math.abs(b - (start + target)) + (sectionStarts.has(b) ? 3 : 0) + (clock.majors.has(b) ? 1.5 : clock.phraseStarts.includes(b) ? 0.7 : 0) + (sceneStarts.some((p) => Math.abs(p - b) < clock.bar * 0.5) ? 1.2 : 0),
      }));
      end = scored.sort((a, b) => b.s - a.s)[0].b;
    } else {
      end = Math.min(start + target, dur - MIN_SHOT_SEC);
    }
    ends.push(r3(end));
    start = end;
  }

  const style = RENDERING_STYLES.find((s) => s.id === (input.renderingStyle ?? preset.visual.renderingStyles[0])) ?? RENDERING_STYLES[0];
  const dropMoves = new Set(preset.sync.drop);
  const mix = { ...preset.composition.mix, ...(input.mix ?? {}) };
  const coverage = coverageFor(input);
  const want = targetSeconds(coverage.mix, dur);
  const got: CoverageMix = { lyrical: 0, emotional: 0, broll: 0, performance: 0, detail: 0 };
  const passages = passagesOf(input);
  const hasWords = !!input.lines?.length;
  // B-roll is spread on purpose: shots further apart than this score as well spread.
  const brollGap = Math.max(14, dur / Math.max(2, Math.round((want.broll + want.detail) / 6) + 1));
  let scene = 0;

  // ----- pass 1: what KIND of footage each slot is -----
  //
  // Deficit-first: the kind furthest below its target picks next, and takes the
  // unassigned slot that suits it best. Going slot by slot instead lets the
  // first kinds to fit swallow the song and starves whatever fits nowhere in
  // particular — measured: lyrical landed at 9% against a 26% target.
  const spans = ends.map((to, i) => ({ from: i ? ends[i - 1] : 0, to }));
  const info = spans.map(({ from, to }) => {
    const sec = sectionAt(map, (from + to) / 2);
    const vocals = vocalShare(input.lines, from, to);
    const passage = passageAt(passages, from, to);
    const quiet = ["intro", "outro", "breakdown", "instrumental"].includes(sec.label);
    const affinity: CoverageMix = {
      performance: hasWords ? 0.3 + vocals * 1.2 + (passage?.category === "performance" ? 1 : 0) + (sec.label === "chorus" ? 0.5 : 0) : 0.15,
      lyrical: 0.25 + (passage?.category === "literal" ? 1.4 : passage?.category === "narrative" ? 1.1 : 0) + (vocals > 0.15 ? 0.2 : 0),
      emotional: 0.35 + (passage && ["emotional", "metaphorical"].includes(passage.category) ? 0.9 : 0) + (["bridge", "breakdown"].includes(sec.label) ? 0.4 : 0),
      broll: 0.4 + (vocals < 0.1 ? 0.8 : 0) + (quiet ? 0.6 : 0) + (passage?.category === "none" ? 0.6 : 0),
      detail: (to - from <= 6 ? 0.6 : 0.15) + (sec.arousal > 0.7 ? 0.2 : 0),
    };
    return { from, to, len: to - from, passage, affinity };
  });
  const kinds: (CoverageKind | undefined)[] = spans.map(() => undefined);
  const runOf = (i: number, k: CoverageKind) => {
    let n = 1;
    for (let j = i - 1; j >= 0 && kinds[j] === k; j--) n++;
    for (let j = i + 1; j < kinds.length && kinds[j] === k; j++) n++;
    return n;
  };
  const worldAt = () => spans.map((sp, i) => (kinds[i] === "broll" || kinds[i] === "detail" ? (sp.from + sp.to) / 2 : null)).filter((x): x is number => x !== null);

  // The world goes down first, evenly. B-roll placed after the story and the
  // performance have taken their slots ends up wherever is left — measured:
  // a 48 s stretch of a 92 s song with none. So its slots are chosen up front
  // by farthest-point spacing, with fit as the tie-break.
  const avgLen = dur / Math.max(1, spans.length);
  const worldCount = Math.min(spans.length - 1, Math.round((want.broll + want.detail) / avgLen));
  for (let n = 0; n < worldCount; n++) {
    const world = worldAt();
    let best = -1;
    let bestScore = -Infinity;
    spans.forEach((sp, i) => {
      if (kinds[i]) return;
      const mid = (sp.from + sp.to) / 2;
      const gap = world.length ? Math.min(...world.map((w) => Math.abs(w - mid))) : Math.min(mid, dur - mid) + dur / 2;
      const fit = Math.max(info[i].affinity.broll, info[i].affinity.detail);
      const score = gap / dur * 4 + fit * 0.4 - (info[i].affinity.performance > 1.4 ? 0.6 : 0) + (rng() - 0.5) * 0.05;
      if (score > bestScore) {
        bestScore = score;
        best = i;
      }
    });
    if (best < 0) break;
    // Details where the slot is short or the detail target is still open.
    const k: CoverageKind = got.detail < want.detail && (info[best].len <= 6 || got.broll >= want.broll) ? "detail" : "broll";
    kinds[best] = k;
    got[k] += info[best].len;
  }

  for (let guard = 0; guard < spans.length; guard++) {
    // The hungriest kind, by seconds still owed relative to its target.
    const order = KIND_ORDER.filter((k) => want[k] >= 0.5).sort((x, y) => (want[y] - got[y]) / want[y] - (want[x] - got[x]) / want[x]);
    let placed = false;
    for (const k of order) {
      let best = -1;
      let bestScore = -Infinity;
      const world = worldAt();
      spans.forEach((sp, i) => {
        if (kinds[i]) return;
        const inf = info[i];
        let score = inf.affinity[k];
        if (runOf(i, k) >= 3) score -= 5;
        // B-roll and details spread out: the further from other world shots, the better.
        // Spacing outweighs fit here: a world that shows up every 20–30 s is the
        // point, and the best-fitting slots (intro, outro) cluster at the ends.
        if (k === "broll" || k === "detail") {
          const mid = (sp.from + sp.to) / 2;
          const gap = world.length ? Math.min(...world.map((w) => Math.abs(w - mid))) : dur;
          // Farthest-point: each new world shot goes as far as possible from the
          // ones already placed, so they end up evenly through the film.
          score = score * 0.5 + 4 * (gap / dur) + (gap < brollGap * 0.5 ? -1 : 0);
        }
        // A scene that carries on keeps its kind.
        const nb = [kinds[i - 1], kinds[i + 1]];
        if ((k === "lyrical" || k === "emotional") && nb.includes(k)) {
          const prevSame = i > 0 && kinds[i - 1] === k && info[i - 1].passage === inf.passage;
          const nextSame = i < spans.length - 1 && kinds[i + 1] === k && info[i + 1].passage === inf.passage;
          if (prevSame || nextSame) score += 0.8;
        }
        // Do not overshoot a small target with a long slot.
        if (got[k] + inf.len > want[k] * 1.35 && want[k] - got[k] < inf.len * 0.4) score -= 1.2;
        score += (rng() - 0.5) * 0.1;
        if (score > bestScore) {
          bestScore = score;
          best = i;
        }
      });
      if (best >= 0 && (got[k] < want[k] || k === order[order.length - 1])) {
        kinds[best] = k;
        got[k] += info[best].len;
        placed = true;
        break;
      }
    }
    if (!placed) {
      // Every kind is at target: the rest go to whatever fits each slot best.
      spans.forEach((_, i) => {
        if (kinds[i]) return;
        const k = KIND_ORDER.filter((x) => want[x] >= 0.5).sort((x, y) => info[i].affinity[y] - info[i].affinity[x])[0] ?? "broll";
        kinds[i] = k;
        got[k] += info[i].len;
      });
      break;
    }
  }
  // ----- pass 2: B-roll bank, surprises -----
  const brollNeed = kinds.filter((k) => k === "broll" || k === "detail").length;
  const kindAt = (i: number): CoverageKind => kinds[i] ?? "broll";
  const lyricText = (input.lines ?? []).map((l) => l.text).join(" ");
  const bank = brollBank(preset, Math.max(brollNeed + 4, 6), rng, {
    interpretation: input.interpretation,
    lyricText,
    vision: input.vision,
    energy: spans.filter((_, i) => kinds[i] === "broll" || kinds[i] === "detail").map((sp) => sectionAt(map, (sp.from + sp.to) / 2).arousal),
  });
  // Detail slots get close-ups from their own bank, never an atmosphere shot
  // that happened to be drawn instead.
  const detailNeed = kinds.filter((k) => k === "detail").length;
  const details = [
    ...bank.filter((b) => b.category === "details"),
    ...brollBank(preset, detailNeed + 1, rng, { interpretation: input.interpretation, lyricText, vision: input.vision, only: ["details"] }),
  ];
  const atmos = bank.filter((b) => b.category !== "details");
  let nextAtmos = 0;
  let nextDetail = 0;
  const provisional = spans.map((sp, i) => ({
    startSec: sp.from,
    durSec: sp.to - sp.from,
    sings: kindAt(i) === "performance" && singsIn(input.lines, sp.from, sp.to),
  }));
  const surprises = pickSurprises(map, provisional, rng, { interpretation: input.interpretation, level: input.surprise });

  // ----- pass 3: the slots themselves -----
  const slots: SlotPlan[] = [];
  // A surprise is an emotional, symbolic image whatever the slot was allocated
  // as (B-roll stays B-roll — a surprising place is still the song's world).
  for (const [i] of surprises) {
    if (kinds[i] !== "broll" && kinds[i] !== "detail") kinds[i] = "emotional";
  }
  spans.forEach(({ from, to }, index) => {
    const kind = kindAt(index);
    const sec = sectionAt(map, (from + to) / 2);
    const passage = passageAt(passages, from, to);
    const surprise = surprises.get(index);
    const broll = kind === "detail" ? details[nextDetail++ % Math.max(1, details.length)] : kind === "broll" ? atmos[nextAtmos++ % Math.max(1, atmos.length)] : undefined;
    const comp = surprise && kind === "emotional" ? ((mix.surreal ?? 0) > 0 ? "surreal" : "abstract") : compositionFor(kind, sec.label, preset, mix, rng, broll);
    const isArtist = compositionOf(comp)?.artist ?? false;
    const sings = kind === "performance" && isArtist && singsIn(input.lines, from, to);
    const prevSlot = slots[index - 1];
    const prevPassage = index ? passageAt(passages, spans[index - 1].from, spans[index - 1].to) : undefined;
    const continuous =
      !!prevSlot && !prevSlot.surprise && prevSlot.kind === kind && !!passage && !surprise && kind !== "broll" && kind !== "detail" &&
      (prevPassage === passage || (!passage.newScene && passage.startSec < from - 0.5));
    if (!continuous) scene++;

    const shoot: string[] = [];
    const shootOptions = preset.camera.shoot.filter((id) => {
      const t = technique(id);
      if (!t || input.disabled?.includes(id)) return false;
      if (isArtist && ["impossible-move", "scene-transformation", "liquid-distortion"].includes(id)) return false;
      return true;
    });
    if (shootOptions.length && !surprise && rng() < 0.4 * (input.intensity ?? 1)) shoot.push(pick(rng, shootOptions));
    const dropHere = map.events.some((e) => e.kind === "drop" && e.atSec >= from - 0.05 && e.atSec < to);
    if (dropHere && dropMoves.has("scene-transform") && !isArtist && !surprise && !shoot.includes("scene-transformation")) shoot.push("scene-transformation");

    const moment = input.interpretation?.keyMoments.find((m) => m.atSec >= from && m.atSec < to);
    const because = [
      `${sec.label}${Math.abs(from - sec.startSec) < 0.01 ? " starts" : ""} at ${fmt(from)}`,
      KIND_NAME[kind],
      surprise ? `visual surprise — ${surprise.why}` : "",
      dropHere ? "the drop lands here" : "",
      passage && kind !== "broll" ? `lyrics: ${passage.category}` : "",
      sings ? "vocals — performance" : "",
      continuous ? "continues the scene before" : "",
    ]
      .filter(Boolean)
      .join("; ");

    // The shot-specific part only. The composition's stock wording and the
    // preset's look are the same for every shot of their kind, so they live in
    // `direction`, not here — QC reads `action` for clichés and literalism.
    const action = surprise
      ? [`Visual surprise: ${surprise.image}.`, `Framing: ${surprise.composition}.`]
      : [
          ...(broll ? [`${broll.shot}.`] : []),
          ...(kind === "lyrical" && passage ? [`This passage earns its own scene — ${passage.idea || "show what happens in it"}.`] : []),
          ...(kind === "emotional" ? [`Show the feeling, not the sentence${passage?.idea ? `: ${passage.idea}` : ""}.`] : []),
          ...(continuous ? ["Same place, same people, same light as the shot before — the scene carries on."] : []),
          ...shoot.map((id) => technique(id)?.prompt ?? ""),
          moment && kind !== "broll" ? `This shot carries "${moment.line}" — ${moment.treatment}: ${moment.idea}.` : "",
        ].filter(Boolean);
    const brief = [
      surprise ? "" : compositionOf(comp)?.direction ?? "",
      ...action,
      style.prompt,
      `Concept: ${preset.visual.concept}`,
      `Light: ${preset.visual.lighting}. Camera: ${preset.visual.camera}. Lens: ${preset.visual.lens}.`,
      `Set: ${preset.visual.setDesign}.`,
      input.interpretation?.understood && input.interpretation.motifs.length ? `Motif to thread through: ${input.interpretation.motifs[0]}.` : "",
      input.vision ? `Artist's vision: ${input.vision}` : "",
      preset.guidance.cliches.length ? `Do not default to: ${preset.guidance.cliches.join(", ")}.` : "",
    ].filter(Boolean);

    slots.push({
      index,
      title: surprise ? `${sec.label[0].toUpperCase()}${sec.label.slice(1)} · Surprise` : `${sec.label[0].toUpperCase()}${sec.label.slice(1)} · ${broll ? BROLL_NAME[broll.category] : compositionOf(comp)?.name ?? comp}`,
      startSec: r3(from),
      durSec: r3(to - from),
      composition: comp,
      kind,
      scene: `s${scene}`,
      continuous,
      section: sec.label,
      because,
      sings,
      shoot,
      ...(passage ? { passage: passage.category } : {}),
      ...(broll ? { broll } : {}),
      ...(surprise ? { surprise } : {}),
      action: action.join(" "),
      direction: brief.join(" "),
    });
  });
  return slots;
}

const KIND_ORDER: CoverageKind[] = ["performance", "lyrical", "emotional", "broll", "detail"];
const KIND_NAME: Record<CoverageKind, string> = Object.fromEntries(COVERAGE_KINDS.map((k) => [k.id, k.name])) as Record<CoverageKind, string>;
const BROLL_NAME: Record<string, string> = Object.fromEntries(BROLL_CATEGORIES.map((c) => [c.id, c.name]));

/** Which compositions realise each kind of coverage. */
const KIND_COMPOSITIONS: Record<CoverageKind, CompositionId[]> = {
  performance: ["performance", "concert", "choreography"],
  lyrical: ["narrative", "lifestyle", "action"],
  emotional: ["surreal", "abstract", "narrative", "lifestyle"],
  broll: ["b-roll", "environment", "luxury", "action", "lifestyle"],
  detail: ["b-roll"],
};

function compositionFor(
  kind: CoverageKind,
  section: StructureLabel,
  preset: DirectorPreset,
  mix: Partial<Record<CompositionId, number>>,
  rng: Rng,
  broll?: BrollShot,
): CompositionId {
  if (broll?.artist) return "lifestyle";
  if (kind === "detail") return "b-roll";
  const allowed = KIND_COMPOSITIONS[kind];
  const preferred = preset.composition.bySection[section] ?? [];
  const weights: Weighted[] = allowed.map((c) => ({ id: c, weight: (mix[c] ?? 0.4) + (preferred.includes(c) ? 1.5 : 0) }));
  return (pickWeighted(rng, weights) ?? allowed[0]) as CompositionId;
}

/** The coverage mix this direction aims for, with the reasons. */
export function coverageFor(input: DirectInput): { mix: CoverageMix; why: string[]; auto: boolean } {
  if (input.coverage && input.coverage !== "auto") return { mix: normalize(input.coverage), why: ["set by hand"], auto: false };
  const auto = autoCoverage(input.map, input.preset, input.lines, input.interpretation);
  if (typeof input.performanceShare === "number") {
    return { mix: rebalance(auto.mix, "performance", input.performanceShare * 100), why: [...auto.why, "performance set by the slider"], auto: true };
  }
  return { ...auto, auto: true };
}

function passagesOf(input: DirectInput): LyricPassage[] {
  return input.interpretation?.passages?.length ? input.interpretation.passages : offlinePassages(input.lines ?? null);
}

/** The passage that overlaps a stretch most. */
function passageAt(passages: LyricPassage[], from: number, to: number): LyricPassage | undefined {
  let best: LyricPassage | undefined;
  let most = 0;
  for (const p of passages) {
    const o = Math.max(0, Math.min(to, p.endSec) - Math.max(from, p.startSec));
    if (o > most) {
      most = o;
      best = p;
    }
  }
  return best;
}

/**
 * A sparse vocal still deserves a performance: a slot that holds the start of
 * a sung line and is a fifth sung sings, even under the usual third.
 */
function singsIn(lines: Line[] | null | undefined, from: number, to: number): boolean {
  const vocals = vocalShare(lines, from, to);
  const lineStarts = (lines ?? []).some((l) => l.startSec >= from && l.startSec < to - 0.5);
  return vocals >= 0.34 || (lineStarts && vocals >= 0.15);
}

// ----- the edit ---------------------------------------------------------------

/** Drop montages, in beats: each accelerates and lands. Each sums to 8. */
const MONTAGE_PATTERNS = [
  [2, 1, 1, 0.5, 0.5, 0.5, 0.5, 2],
  [1, 1, 1, 1, 0.5, 0.5, 1, 2],
  [2, 2, 1, 0.5, 0.5, 2],
];
/** One-bar beat bursts, in beats. Each sums to 4. */
const BURST_PATTERNS = [
  [1, 1, 0.5, 0.5, 1],
  [1, 0.5, 0.5, 1, 1],
  [0.5, 0.5, 1, 2],
];

const DEFAULT_PACING: PacingRule = { barsPerCut: [2, 4], hold: 0.3 };
const STEPS = [0.25, 0.5, 1, 2, 4, 8];

interface CutMark {
  at: number;
  /** What made this cut. */
  why: string;
  montage?: boolean;
  freeze?: boolean;
  stutter?: boolean;
  flashCut?: boolean;
}

function seedOf(input: DirectInput): number {
  return seedFrom(`${input.title}|${input.map.durationSec.toFixed(2)}|${input.map.bpm}|${input.preset.id}|${input.variation ?? 0}`);
}

/** Effect window lengths for accents, in seconds. */
const ACCENT_LEN: Record<string, number> = {
  "punch-in": 0.6,
  "camera-shake": 0.4,
  "flash-frame": 1 / EDL_FPS,
  "invert-flash": 2 / EDL_FPS,
  "rgb-split": 0.3,
  glitch: 0.25,
  "light-burst": 0.5,
  strobe: 0.5,
  "slow-push": 1.5,
  reverse: 0,
};

export function cutEdl(input: DirectInput, slots: SlotPlan[], rng: Rng = rngFrom(seedOf(input) ^ 0x9e3779b9)): { edl: Edl; decisions: Decision[]; removed: string[] } {
  const { map, preset } = input;
  const dur = map.durationSec;
  const clock = clockOf(map);
  const off = new Set(input.disabled ?? []);
  const allowed = (id: string) => !off.has(id) && !!technique(id);
  const intensity = clamp(preset.vfx.intensity * (input.intensity ?? 1), 0, 1);
  const decisions: Decision[] = [];
  const marks = new Map<number, CutMark>();
  const mark = (at: number, m: Omit<CutMark, "at">) => {
    const t = r3(clamp(at, 0, dur));
    if (t >= dur - 1 / EDL_FPS) return;
    marks.set(t, { ...(marks.get(t) ?? {}), ...m, at: t });
  };
  const clear = (from: number, to: number) => {
    for (const t of [...marks.keys()]) if (t > from + 0.001 && t < to - 0.001) marks.delete(t);
  };

  // 1. Pacing: phrase-level rhythm per section.
  for (const s of map.sections) {
    const rule = preset.editing.pacing[s.label] ?? DEFAULT_PACING;
    mark(s.startSec, { why: `${s.label} begins` });
    const recent: number[] = [];
    let t = s.startSec;
    while (t < s.endSec - 0.01) {
      let next: number;
      if (rng() < rule.hold) {
        const phraseEnd = clock.phraseStarts.find((p) => p > t + clock.bar * 2 + 0.01);
        next = Math.min(phraseEnd ?? s.endSec, s.endSec, t + 12);
      } else {
        const steps = STEPS.filter((b) => b >= rule.barsPerCut[0] && b <= rule.barsPerCut[1]);
        let b = steps.length ? pick(rng, steps) : rule.barsPerCut[0];
        // Never the same length three times running: a rhythm that never
        // changes stops being felt. Break it with the neighbouring length.
        if (recent.length >= 2 && recent.every((x) => x === b)) {
          const alt = [...steps, ...STEPS.filter((x) => x === b * 2 || x === b / 2)].filter((x) => x !== b && x <= 8);
          if (alt.length) b = pick(rng, alt);
        }
        recent.push(b);
        if (recent.length > 2) recent.shift();
        next = t + b * clock.bar;
        next = b >= 1 ? nearest(clock.bars, next) : nearest(clock.beats, next);
        if (next <= t + 0.01) next = t + b * clock.bar;
      }
      if (next > s.endSec - clock.beat * 0.5) next = s.endSec;
      if (next < s.endSec) mark(next, { why: clock.majors.has(r3(next)) ? "phrase line" : "bar line" });
      t = next;
    }
  }

  // 2. Drops: the boldest move in the video, one per drop.
  const drops = map.events.filter((e) => e.kind === "drop");
  const dropMove = new Map<number, DropMove>();
  for (const d of drops) {
    const options = preset.sync.drop.filter((m) => m !== "light-burst" || allowed("light-burst"));
    const move = pick(rng, options.length ? options : ["hard-hold" as DropMove]);
    const at = r3(nearest(clock.beats, d.atSec));
    dropMove.set(at, move);
    mark(at, { why: `drop — ${move}` });
    decisions.push({ atSec: at, what: move.replace(/-/g, " "), why: "the drop gets the boldest move in the video" });
    if (move === "rapid-montage") {
      // Accelerate, then land: equal beats are a metronome, not a montage.
      const unit = map.bpm > 130 ? clock.beat * 2 : clock.beat;
      const pattern = pick(rng, MONTAGE_PATTERNS);
      clear(at, at + unit * pattern.reduce((a, b) => a + b, 0));
      let t = at;
      for (const len of pattern) {
        mark(t, { why: "drop montage", montage: true });
        t += len * unit;
      }
      mark(t, { why: "out of the montage" });
    } else if (move === "hard-hold") {
      clear(at, at + clock.bar * 4);
    }
  }

  // 3. A beat burst: one, in the most intense chorus or drop. Never a whole section.
  // Skipped when a drop already got a montage: one rhythmic showpiece per song
  // section is plenty, and two in a short track is the whole track.
  const hasMontage = [...dropMove.values()].includes("rapid-montage");
  if (preset.editing.beatBursts && intensity >= 0.4 && !hasMontage) {
    const hot = [...map.sections].filter((s) => ["chorus", "drop"].includes(s.label) && s.arousal >= 0.6).sort((a, b) => b.arousal - a.arousal)[0];
    if (hot) {
      const start = clock.phraseStarts.find((p) => p >= hot.startSec + clock.bar * 2 && p < hot.endSec - clock.bar && ![...dropMove.keys()].some((d) => Math.abs(d - p) < clock.bar * 2));
      if (start !== undefined) {
        clear(start, start + clock.bar);
        let t = start;
        for (const len of pick(rng, BURST_PATTERNS)) {
          mark(t, { why: "beat burst", montage: true });
          t += len * clock.beat;
        }
        decisions.push({ atSec: start, what: "one-bar beat burst", why: `peak of the ${hot.label}; the only place cuts follow every beat` });
      }
    }
  }

  // 4. Accents: rationed, strongest first, spaced, spread across sections.
  // accentsPerMinute is a ceiling at the preset's designed intensity; turning
  // the intensity down spends fewer, up spends a little more, never double.
  const budget = Math.round(preset.editing.accentsPerMinute * (dur / 60) * clamp(intensity / Math.max(0.2, preset.vfx.intensity), 0.4, 1.25));
  const accentPool = map.events
    .filter((e) => ["kick", "snare", "accent", "vocal-in"].includes(e.kind) && e.strength >= 0.55)
    .filter((e) => sectionAt(map, e.atSec).arousal >= 0.35)
    .sort((a, b) => b.strength - a.strength);
  const accents: { at: number; kind: string }[] = [];
  const perSection = new Map<string, number>();
  for (const e of accentPool) {
    if (accents.length >= budget) break;
    const s = sectionAt(map, e.atSec);
    const cap = Math.max(1, Math.round((budget * (s.endSec - s.startSec)) / dur) + 1);
    if ((perSection.get(s.id) ?? 0) >= cap) continue;
    if (accents.some((a) => Math.abs(a.at - e.atSec) < clock.beat * 2)) continue;
    if ([...dropMove.keys()].some((d) => Math.abs(d - e.atSec) < clock.bar)) continue;
    accents.push({ at: r3(e.atSec), kind: e.kind });
    perSection.set(s.id, (perSection.get(s.id) ?? 0) + 1);
  }
  accents.sort((a, b) => a.at - b.at);
  const accentFx: { at: number; id: string; kind: string }[] = [];
  let lastAccent = "";
  // A freeze or a stutter is a statement; two in one section is a habit.
  const holdsIn = new Map<string, number>();
  for (const a of accents) {
    const roll = rng();
    const sid = sectionAt(map, a.at).id;
    const held = holdsIn.has(sid) || lastAccent === "freeze-frame" || lastAccent === "stutter";
    if (!held && preset.motion.freezeOnAccents && allowed("freeze-frame") && roll < 0.22) {
      mark(a.at, { why: `freeze on the ${a.kind}`, freeze: true });
      mark(a.at + clock.beat, { why: "out of the freeze" });
      holdsIn.set(sid, 1);
      lastAccent = "freeze-frame";
      continue;
    }
    if (!held && preset.motion.stutter && allowed("stutter") && roll < 0.32) {
      mark(a.at, { why: `stutter on the ${a.kind}`, stutter: true });
      mark(a.at + clock.beat, { why: "out of the stutter" });
      holdsIn.set(sid, 1);
      lastAccent = "stutter";
      continue;
    }
    if (roll < 0.5) {
      mark(a.at, { why: `cut on the ${a.kind}` });
      continue;
    }
    const id = pickWeighted(rng, preset.vfx.accents.filter((w) => allowed(w.id)), lastAccent);
    if (id === lastAccent) {
      // Nothing else to reach for: a clean cut beats the same trick again.
      mark(a.at, { why: `cut on the ${a.kind}` });
      lastAccent = "";
      continue;
    }
    if (id) {
      accentFx.push({ at: a.at, id, kind: a.kind });
      lastAccent = id;
    }
  }

  // 5. Flash cuts: 3-frame inserts from another shot, rare.
  if (preset.editing.flashCuts > 0 && allowed("flash-cut")) {
    for (const t of [...marks.keys()]) {
      const m = marks.get(t)!;
      if (m.montage || m.freeze || m.stutter || rng() >= preset.editing.flashCuts * 0.5) continue;
      m.flashCut = true;
    }
  }

  // Every new generation is a new shot: a held take may not run past the end
  // of the clip it is cut from. Applied LAST, after every move that clears cuts
  // (a drop's hard hold, a montage), so none of them can erase it.
  for (const slot of slots) if (slot.startSec > 0 && !marks.has(r3(slot.startSec))) mark(slot.startSec, { why: "next generation" });

  // Tile the film.
  const times = [...new Set([0, ...marks.keys()])].filter((t) => t >= 0 && t < dur - 0.04).sort((a, b) => a - b);
  // Never leave a sliver shorter than two frames between two cuts.
  const tidy: number[] = [];
  for (const t of times) if (!tidy.length || t - tidy[tidy.length - 1] >= 2 / EDL_FPS) tidy.push(t);

  // With a tolerance: 38.392 + 7.2 is not exactly 45.592 in floating point, and
  // a cut on a slot boundary must belong to the NEW slot.
  const slotAt = (t: number) => slots.find((s) => t >= s.startSec - 0.002 && t < s.startSec + s.durSec - 0.002) ?? slots[slots.length - 1];
  const borrowable = (exclude: number, need: number, section?: StructureLabel) => {
    const pool = slots.filter((s) => s.index !== exclude && !s.sings && s.durSec >= need);
    const same = section ? pool.filter((s) => s.section === section) : [];
    return same.length && rng() < 0.6 ? same : pool;
  };

  const events: EdlEvent[] = [];
  let punch = false;
  tidy.forEach((at, i) => {
    const end = tidy[i + 1] ?? dur;
    const m = marks.get(at) ?? { at, why: i === 0 ? "the top" : "cut" };
    const own = slotAt(at);
    const sec = sectionAt(map, at);
    const singing = own.sings;
    let slot = own.index;
    let inSec = clamp(at - own.startSec, 0, Math.max(0, own.durSec - 0.05));
    const durSec = r3(end - at);
    const ev: EdlEvent = { id: `e${i + 1}`, atSec: r3(at), durSec, slot, inSec: r3(inSec), fx: [], composition: own.composition, reason: m.why };
    const prev = events[events.length - 1];

    if (m.montage) {
      // A montage is built mostly from the song's world, not its story beats.
      const all = borrowable(-1, durSec + 0.2, sec.label);
      const world = all.filter((x) => x.kind === "broll" || x.kind === "detail");
      const pool = world.length >= 2 && rng() < 0.7 ? world : all;
      if (pool.length) {
        const s = pick(rng, pool);
        ev.slot = s.index;
        ev.inSec = r3(rng() * Math.max(0, s.durSec - durSec));
        ev.composition = s.composition;
      }
    } else if (prev && prev.slot === slot && Math.abs(prev.inSec + prev.durSec - inSec) < 0.06) {
      // Same take, continuous time: a cut nobody would see. Make it a real one.
      const r = rng();
      const pool = borrowable(slot, durSec + 0.2, sec.label).filter((s) => s.composition !== own.composition);
      if (!singing && r < preset.editing.jumpCuts * 2 && own.durSec - inSec - durSec > 0.5) {
        ev.inSec = r3(Math.min(own.durSec - durSec, inSec + 0.4 + rng() * 0.6));
        ev.reason += " · jump cut";
      } else if (preset.editing.crossCut && pool.length && r < 0.55 && !(singing && rng() < 0.6)) {
        const s = pick(rng, pool);
        ev.slot = s.index;
        ev.inSec = r3(clamp(at - s.startSec, 0, Math.max(0, s.durSec - durSec)));
        if (ev.inSec + durSec > s.durSec) ev.inSec = r3(Math.max(0, s.durSec - durSec));
        ev.composition = s.composition;
        ev.reason += " · cross-cut";
      } else {
        // The second camera: a tighter framing of the same take.
        punch = !punch;
        if (punch && allowed("punch-in")) ev.fx.push({ id: "punch-in", intensity: 0.45 });
        ev.reason += punch ? " · tighter angle" : " · back wide";
      }
    }
    const usesOwnTime = ev.slot === own.index && Math.abs(ev.inSec - (at - own.startSec)) < 0.06;
    const lipLocked = singing && usesOwnTime;

    if (m.freeze) {
      ev.freezeSec = durSec;
      ev.reason = m.why;
    } else if (m.stutter && !lipLocked) {
      ev.stutter = { sliceSec: r3(clock.beat / 4), repeats: 4 };
    }

    if (!lipLocked && preset.motion.slowMotionIn.includes(sec.label) && allowed("slow-motion") && !m.montage && !m.freeze) {
      ev.speed = { kind: "constant", rate: 0.5 };
    }

    // Drop moves on the event that starts on (or ends at) the drop.
    const move = dropMove.get(r3(at));
    if (move === "performance-explode") {
      const perf = slots.find((s) => s.sings && s.startSec <= at && s.startSec + s.durSec > at) ?? slots.find((s) => compositionOf(s.composition)?.artist);
      if (perf) {
        ev.slot = perf.index;
        ev.inSec = r3(clamp(at - perf.startSec, 0, Math.max(0, perf.durSec - durSec)));
        ev.composition = perf.composition;
      }
      for (const id of ["punch-in", "camera-shake"]) if (allowed(id)) ev.fx.push({ id, intensity: 0.7, fromSec: 0, toSec: Math.min(durSec, 0.6) });
    } else if (move === "glitch-tear" && allowed("glitch-cut")) {
      ev.transitionIn = { id: "glitch-cut", durSec: 0.25 };
      if (allowed("rgb-split")) ev.fx.push({ id: "rgb-split", intensity: 0.7, fromSec: 0, toSec: Math.min(durSec, clock.beat) });
    } else if (move === "light-burst" && allowed("light-burst")) {
      ev.fx.push({ id: "light-burst", intensity: 0.8, fromSec: 0, toSec: Math.min(durSec, 0.5) });
    } else if (move === "scene-transform" && allowed("zoom-in")) {
      ev.transitionIn = { id: "zoom-in", durSec: 0.35 };
    } else if (move === "slowmo-snap" && prev && !singingEvent(prev, slots) && allowed("speed-ramp")) {
      prev.speed = { kind: "ramp", from: 1, to: 0.35 };
      prev.reason += " · ramps down into the drop";
      if (allowed("punch-in")) ev.fx.push({ id: "punch-in", intensity: 0.6, fromSec: 0, toSec: Math.min(durSec, 0.5) });
    }

    if (m.flashCut && prev && durSec > 0.5) {
      // A 3-frame insert from another take right on the cut.
      // Detail shots exist for exactly this: the insert on the cut.
      const all = borrowable(ev.slot, 0.2, sec.label);
      const detailPool = all.filter((x) => x.kind === "detail");
      const pool = detailPool.length ? detailPool : all;
      if (pool.length) {
        const s = pick(rng, pool);
        const len = 3 / EDL_FPS;
        events.push({ id: `${ev.id}f`, atSec: ev.atSec, durSec: r3(len), slot: s.index, inSec: r3(rng() * Math.max(0, s.durSec - 0.2)), fx: [], composition: s.composition, reason: "flash cut" });
        ev.atSec = r3(ev.atSec + len);
        ev.durSec = r3(ev.durSec - len);
        ev.inSec = r3(ev.inSec + len);
      }
    }
    events.push(ev);
  });

  // 6. Accent effects onto the events that contain them.
  for (const a of accentFx) {
    const ev = events.find((e) => a.at >= e.atSec && a.at < e.atSec + e.durSec);
    if (!ev) continue;
    const t = technique(a.id);
    if (singingEvent(ev, slots) && (t?.obscures ?? 0) >= 0.3) continue;
    if (ev.fx.some((f) => f.id === a.id) || ev.freezeSec) continue;
    const from = r3(a.at - ev.atSec);
    const len = ACCENT_LEN[a.id] ?? 0.4;
    ev.fx.push({ id: a.id, intensity: clamp(0.5 + intensity * 0.4, 0, 1), fromSec: from, toSec: r3(Math.min(ev.durSec, from + Math.max(len, 1 / EDL_FPS))) });
    decisions.push({ atSec: a.at, what: technique(a.id)?.name ?? a.id, why: `accent on a ${a.kind}` });
  }

  // 7. Transitions: motivated, rare, never the same twice running.
  let lastTransition = "";
  events.forEach((ev, i) => {
    if (i === 0 || ev.transitionIn) return;
    const prev = events[i - 1];
    const m = marks.get(ev.atSec);
    if (m?.montage || ev.reason === "flash cut" || prev.reason === "flash cut" || ev.freezeSec) return;
    const sectionStart = map.sections.some((s) => Math.abs(s.startSec - ev.atSec) < 0.01);
    const chance = sectionStart ? clamp(0.35 + preset.transitions.share, 0, 0.9) : preset.transitions.share * 0.6;
    if (rng() >= chance) return;
    const palette = (sectionStart ? preset.transitions.sectionChange : preset.transitions.palette).filter((w) => allowed(w.id));
    const id = pickWeighted(rng, palette, lastTransition);
    // The same transition twice running is a habit; a clean cut is the better choice.
    if (!id || id === lastTransition) return;
    const want = technique(id)?.defaultSec ?? 0.5;
    const len = r3(Math.min(want, prev.durSec * 0.45, ev.durSec * 0.45, 1.2));
    if (len < 2 / EDL_FPS) return;
    ev.transitionIn = { id, durSec: len };
    lastTransition = id;
    if (sectionStart) decisions.push({ atSec: ev.atSec, what: technique(id)?.name ?? id, why: `into the ${sectionAt(map, ev.atSec).label}` });
  });

  // 8. Section treatments and camera: a look per stretch, not per cut.
  const treatments = [...preset.vfx.treatments, ...(input.extra ?? []).filter((id) => technique(id)?.realisation === "post").map((id) => ({ id, weight: 2 }))].filter((w) => allowed(w.id));
  for (const s of map.sections) {
    if (!treatments.length || rng() >= 0.35 + intensity * 0.35) continue;
    const id = pickWeighted(rng, treatments);
    if (!id) continue;
    const t = technique(id);
    let applied = 0;
    for (const ev of events) {
      if (ev.atSec < s.startSec - 0.001 || ev.atSec >= s.endSec) continue;
      if (ev.reason === "flash cut" || ev.freezeSec) continue;
      if (singingEvent(ev, slots) && (t?.obscures ?? 0) >= 0.3) continue;
      if (["kaleidoscope", "feedback", "mirror"].includes(id) && ev.durSec > clock.bar * 4) continue;
      if (id === "fisheye" && !compositionOf(ev.composition)?.artist) continue;
      if (id === "speed-ramp") {
        if (!singingEvent(ev, slots) && !ev.speed && ev.durSec >= clock.bar) ev.speed = rng() < 0.5 ? { kind: "ramp", from: 1.4, to: 0.6 } : { kind: "ramp", from: 0.6, to: 1.4 };
        continue;
      }
      ev.fx.push({ id, intensity: clamp(intensity * 0.8, 0.2, 0.9) });
      applied++;
    }
    if (applied) decisions.push({ atSec: s.startSec, what: t?.name ?? id, why: `the ${s.label}'s treatment` });
  }
  const cameraPost = preset.camera.post.filter((w) => allowed(w.id) && w.id !== "punch-in" && w.id !== "camera-shake");
  for (const ev of events) {
    if (ev.durSec < 2.5 || ev.fx.some((f) => technique(f.id)?.category === "camera")) continue;
    if (rng() >= 0.5) continue;
    const id = pickWeighted(rng, cameraPost);
    if (!id) continue;
    if (id === "fisheye" && !compositionOf(ev.composition)?.artist) continue;
    ev.fx.push({ id, intensity: id === "slow-push" ? 0.5 : 0.4 });
  }

  fitSources(events, slots);

  // 9. Layers: double exposure / split screen / triptych where the preset asks.
  for (const o of preset.overlays) {
    if (!["double-exposure", "split-screen", "triptych"].includes(o.id) || !allowed(o.id)) continue;
    let used = 0;
    for (const ev of events) {
      if (used >= 3) break;
      const sec = sectionAt(map, ev.atSec);
      if (o.sections && !o.sections.includes(sec.label)) continue;
      if (ev.durSec < clock.bar || ev.layer || ev.freezeSec) continue;
      if (o.id === "double-exposure" && singingEvent(ev, slots)) continue;
      if (rng() >= 0.35) continue;
      const need = o.id === "triptych" ? 2 : 1;
      // A layer plays at normal speed for the event AND the next transition's
      // overlap; the second picture must last that long too.
      const idx = events.indexOf(ev);
      const span = ev.durSec + (events[idx + 1]?.transitionIn?.durSec ?? 0);
      const pool = borrowable(ev.slot, span + 0.05, sec.label);
      if (pool.length < need) continue;
      const chosen = [...pool].sort(() => rng() - 0.5).slice(0, need);
      ev.layer = {
        mode: o.id as "double-exposure" | "split-screen" | "triptych",
        slots: chosen.map((s) => ({ slot: s.index, inSec: r3(clamp(ev.atSec - s.startSec, 0, Math.max(0, s.durSec - span))) })),
        ...(o.id === "double-exposure" ? { opacity: o.intensity } : {}),
      };
      used++;
      decisions.push({ atSec: ev.atSec, what: technique(o.id)?.name ?? o.id, why: `${sec.label} — two moments in one frame` });
    }
  }

  // 10. Grade: one look for the film, deliberate shifts only where the preset says.
  const base = preset.grade.stack.filter((g) => allowed(g.id));
  const grades: GradeUse[] = [{ fromSec: 0, toSec: r3(dur), stack: base }];
  for (const s of map.sections) {
    const shift = preset.grade.shifts[s.label]?.filter((g) => allowed(g.id));
    if (shift?.length) grades.push({ fromSec: s.startSec, toSec: s.endSec, stack: shift });
  }

  // 11. Finishing overlays.
  const overlays: OverlayUse[] = [];
  for (const o of preset.overlays) {
    if (["double-exposure", "split-screen", "triptych"].includes(o.id) || !allowed(o.id)) continue;
    // 2.39 bars on a vertical frame leave a strip, not a film.
    if (o.id === "letterbox" && input.aspectRatio === "9:16") continue;
    const ranges = o.sections ? map.sections.filter((s) => o.sections!.includes(s.label)).map((s) => [s.startSec, s.endSec]) : [[0, dur]];
    for (const [a, b] of ranges) overlays.push({ id: o.id, intensity: o.intensity, fromSec: r3(a), toSec: r3(b) });
  }

  // 12. Typography.
  const text = typography(input, map);

  const edl: Edl = {
    version: EDL_VERSION,
    title: input.title,
    durationSec: r3(dur),
    aspectRatio: input.aspectRatio,
    fps: EDL_FPS,
    presetId: preset.id,
    presetVersion: preset.version,
    renderingStyle: input.renderingStyle ?? preset.visual.renderingStyles[0],
    seed: seedOf(input),
    events,
    grades,
    overlays,
    text,
  };
  const { edl: safe, removed } = enforceFlashBudget(edl);
  return { edl: safe, decisions: decisions.sort((a, b) => a.atSec - b.atSec), removed };
}

/**
 * Make every event fit inside the clip it is cut from, including the overlap
 * the next event's transition needs. Without this the renderer holds a frozen
 * last frame — measured on a real song before this pass existed: one event
 * asked 16.8 s of a 7.2 s clip.
 *
 * In order of preference: drop a speed-up that eats the clip, start the slice
 * earlier (never on a lip-synced take — its in-point IS the sync), shorten
 * the incoming transition. A lip-synced take that still does not fit keeps its
 * time and the renderer holds; QC reports it.
 */
function fitSources(events: EdlEvent[], slots: SlotPlan[]): void {
  events.forEach((ev, i) => {
    const slot = slots[ev.slot];
    if (!slot) return;
    const handle = events[i + 1]?.transitionIn?.durSec ?? 0;
    const need = () => ev.inSec + sourceSec(ev) + handle;
    if (need() <= slot.durSec + 0.01) return;
    if (ev.speed && (ev.speed.kind === "ramp" ? Math.max(ev.speed.from, ev.speed.to) > 1 : ev.speed.rate > 1)) delete ev.speed;
    if (need() <= slot.durSec + 0.01) return;
    if (!singingEvent(ev, slots)) {
      ev.inSec = r3(Math.max(0, slot.durSec - sourceSec(ev) - handle));
      if (need() <= slot.durSec + 0.01) return;
    }
    const next = events[i + 1];
    if (next?.transitionIn) {
      const room = slot.durSec - ev.inSec - sourceSec(ev);
      if (room < 2 / EDL_FPS) delete next.transitionIn;
      else next.transitionIn = { ...next.transitionIn, durSec: r3(room) };
    }
  });
}

function singingEvent(ev: EdlEvent, slots: SlotPlan[]): boolean {
  const s = slots[ev.slot];
  if (!s?.sings) return false;
  return Math.abs(ev.inSec - (ev.atSec - s.startSec)) < 0.06;
}

function typography(input: DirectInput, map: MusicMap): TextLayer[] {
  const { preset } = input;
  const mode = preset.typography.mode;
  const off = new Set(input.disabled ?? []);
  const out: TextLayer[] = [];
  if (mode === "none") return out;
  if ((mode === "title-only" || mode === "hook" || mode === "key-lines") && !off.has("title-card") && input.title) {
    const intro = map.sections[0];
    const to = Math.min(intro ? intro.endSec : 4, 4);
    if (to > 1.5) out.push({ id: "t-title", style: "title-card", text: input.title, fromSec: 0.5, toSec: r3(to), position: "center" });
  }
  const lines = input.lines ?? [];
  if (!lines.length || mode === "title-only") return out;
  const style = off.has(preset.typography.style) ? null : preset.typography.style;
  if (!style) return out;
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9' ]+/g, " ").replace(/\s+/g, " ").trim();
  let chosen: Line[] = [];
  if (mode === "key-lines" && input.interpretation?.keyMoments.length) {
    chosen = input.interpretation.keyMoments
      .map((k) => lines.find((l) => Math.abs(l.startSec - k.atSec) < 1.5))
      .filter((l): l is Line => !!l);
  } else {
    const counts = new Map<string, number>();
    for (const l of lines) counts.set(norm(l.text), (counts.get(norm(l.text)) ?? 0) + 1);
    // The first time each chorus sings its hook.
    const seenSection = new Set<string>();
    for (const l of lines) {
      if ((counts.get(norm(l.text)) ?? 0) < 2) continue;
      const s = map.sections.find((x) => l.startSec >= x.startSec && l.startSec < x.endSec);
      if (!s || seenSection.has(s.id)) continue;
      seenSection.add(s.id);
      chosen.push(l);
    }
  }
  for (const [i, l] of chosen.slice(0, 4).entries()) {
    const useWords = (mode === "word-pop" || style === "word-pop") && l.words?.length;
    out.push({
      id: `t-${i + 1}`,
      style: useWords ? "word-pop" : style === "word-pop" ? "lyric-line" : style,
      text: l.text,
      fromSec: r3(l.startSec),
      toSec: r3(Math.max(l.endSec, l.startSec + 1.5)),
      ...(useWords ? { words: l.words } : {}),
      position: "lower",
    });
  }
  return out;
}

// ----- treatment prose --------------------------------------------------------

function treatmentOf(input: DirectInput, slots: SlotPlan[], edl: Edl, decisions: Decision[], coverage: Direction["coverage"]): string {
  const { map, preset } = input;
  const style = RENDERING_STYLES.find((s) => s.id === edl.renderingStyle)?.name ?? edl.renderingStyle;
  const perf = slots.filter((s) => compositionOf(s.composition)?.artist).reduce((a, s) => a + s.durSec, 0) / Math.max(1, map.durationSec);
  const cutsPerMin = (edl.events.length / map.durationSec) * 60;
  const interp = input.interpretation;
  const sectionsLine = map.sections
    .map((s) => {
      const evs = edl.events.filter((e) => e.atSec >= s.startSec && e.atSec < s.endSec);
      const avg = evs.length ? (s.endSec - s.startSec) / evs.length : 0;
      return `${fmt(s.startSec)} ${s.label} — ${evs.length} cuts (~${avg.toFixed(1)}s each)`;
    })
    .join("; ");
  const mixLine = COMPOSITIONS.map((c) => {
    const sec = slots.filter((s) => s.composition === c.id).reduce((a, s) => a + s.durSec, 0);
    return sec > 0 ? `${c.name} ${Math.round((sec / map.durationSec) * 100)}%` : "";
  })
    .filter(Boolean)
    .join(", ");
  return [
    `${preset.name} for "${input.title}" — ${fmt(map.durationSec)}, ${map.bpm.toFixed(0)} BPM, ${map.meter.beatsPerBar}/4. ${preset.visual.concept}`,
    `Rendering style: ${style}. Look: ${preset.visual.lighting}; ${preset.visual.camera}.`,
    interp?.understood
      ? `What it's about: ${interp.theme}${interp.tone ? ` — ${interp.tone}` : ""}. ${interp.narrative}${interp.motifs.length ? ` Motif: ${interp.motifs.join(", ")}.` : ""}`
      : "The lyrics have not been interpreted yet; the plan follows the music and the preset.",
    `Shape: ${map.arc}. ${sectionsLine}.`,
    `Coverage (${coverage.auto ? "auto" : "set by hand"}): ${COVERAGE_KINDS.map((k) => `${k.name} ${coverage.actual[k.id]}%`).join(", ")}${coverage.why.length ? ` — ${coverage.why.slice(0, 3).join("; ")}` : ""}.`,
    `About ${Math.round(perf * 100)}% of the runtime shows the artist; ${mixLine}. ${slots.length} generations, ${edl.events.length} edit events (${cutsPerMin.toFixed(0)} cuts/min).`,
    slots.some((s) => s.surprise)
      ? `Visual surprises: ${slots.filter((s) => s.surprise).map((s) => `${fmt(s.startSec)} ${s.surprise!.image} (${s.surprise!.why})`).join("; ")}.`
      : "",
    slots.some((s) => s.broll)
      ? `B-roll through the film: ${slots.filter((s) => s.broll).map((s) => `${fmt(s.startSec)} ${BROLL_NAME[s.broll!.category].toLowerCase()}`).join(", ")}.`
      : "",
    decisions.length ? `Key moves: ${decisions.slice(0, 8).map((d) => `${fmt(d.atSec)} ${d.what}`).join(" · ")}.` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** The whole job: coverage, edit, treatment. One-Click calls this and renders. */
export function direct(input: DirectInput): Direction {
  const seed = seedOf(input);
  const slots = planCoverage(input, rngFrom(seed));
  const { edl, decisions, removed, adapted } = withEnergy(input, slots, cutEdl(input, slots, rngFrom(seed ^ 0x9e3779b9)));
  const cov = coverageFor(input);
  const coverage = { target: cov.mix, actual: actualCoverage(slots, input.map.durationSec), why: cov.why, auto: cov.auto };
  return { slots, edl, treatment: treatmentOf(input, slots, edl, decisions, coverage), decisions, removed, coverage, adapted };
}

/** Re-cut against coverage that already exists (Director Mode edited the board). */
export function recut(input: DirectInput, slots: SlotPlan[]): Direction {
  const { edl, decisions, removed, adapted } = withEnergy(input, slots, cutEdl(input, slots, rngFrom(seedOf(input) ^ 0x9e3779b9)));
  const cov = coverageFor(input);
  const coverage = { target: cov.mix, actual: actualCoverage(slots, input.map.durationSec), why: cov.why, auto: cov.auto };
  return { slots, edl, treatment: treatmentOf(input, slots, edl, decisions, coverage), decisions, removed, coverage, adapted };
}

/**
 * The energy pass on top of the cut, then the flash budget again: the pass may
 * add flashes at a drop and the ceiling must hold whatever a style asks for.
 */
function withEnergy(input: DirectInput, slots: SlotPlan[], cut: { edl: Edl; decisions: Decision[]; removed: string[] }): { edl: Edl; decisions: Decision[]; removed: string[]; adapted: Adaptation[] } {
  if (input.energy === false && !input.blocks) return { ...cut, adapted: [] };
  const intensity = clamp(input.preset.vfx.intensity * (input.intensity ?? 1), 0, 1);
  const off = new Set(input.disabled ?? []);
  const e = input.energy === false ? { edl: cut.edl, decisions: [] as Decision[] } : applyEnergy(cut.edl, input.map, input.preset, slots, intensity);
  // A technique the owner switched off stays off, whatever the pass reached for.
  const edl: Edl = off.size
    ? { ...e.edl, events: e.edl.events.map((ev) => ({ ...ev, fx: ev.fx.filter((f) => !off.has(f.id)), transitionIn: ev.transitionIn && off.has(ev.transitionIn.id) ? undefined : ev.transitionIn })), overlays: e.edl.overlays.filter((o) => !off.has(o.id)), grades: e.edl.grades.map((g) => ({ ...g, stack: g.stack.filter((x) => !off.has(x.id)) })) }
    : e.edl;
  let blocked = edl;
  const adapted: Adaptation[] = [];
  const blockDecisions: Decision[] = [];
  if (input.blocks && (input.blocks.directions.some((d) => d.enabled) || input.blocks.lips.length)) {
    const r = applyDirections(edl, { map: input.map, directions: input.blocks.directions, lips: input.blocks.lips, coverage: slots, lipSlots: slots.map((s) => s.sings) });
    blocked = r.edl;
    for (const n of r.notes) blockDecisions.push({ atSec: 0, what: n, why: "your VFX Direction Block" });
    for (const a of r.adapted.slice(0, 40)) blockDecisions.push({ atSec: a.atSec, what: `lip sync: ${a.from} → ${a.to ?? "removed"}`, why: a.why });
    adapted.push(...r.adapted);
  }
  const safe = enforceFlashBudget(blocked);
  return { edl: safe.edl, decisions: [...cut.decisions, ...e.decisions, ...blockDecisions].sort((a, b) => a.atSec - b.atSec), removed: [...cut.removed, ...safe.removed], adapted };
}


export type { FxUse };

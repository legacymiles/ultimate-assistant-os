// ---------------------------------------------------------------------------
// The energy pass — the edit reacting to the SHAPE of the song.
//
// The owner, 2026-12-26: "the vfx will adjust to beat drops, slow buildups,
// build ups, intros, outros". The director (director.ts) already cuts on bars,
// phrases and accents, but it RATIONS: a section treatment fires on a coin
// toss, a transition one cut in five. That is good taste for a three-minute
// film and it is why forty styles looked alike in a ten-second preview — most
// of the time nothing visible happened.
//
// This pass makes the five moments of a song unmissable, every time, in the
// style's own vocabulary:
//
//   intro      the picture is held back: colour drained, cinema bars, a slow
//              push, a fade up from black.
//   build-up   the cuts ACCELERATE into the drop (two beats → one → a half →
//              a quarter), shake and zoom rise with it, the last beat ramps.
//   drop       the style's hardest hit on the downbeat — its own flash, shake,
//              punch and split — landed by its own section transition; colour
//              floods back, the bars open, the next bars cut on every beat.
//   breakdown  the floor drops out: half speed, the style's dream treatment,
//              a cooler grade.
//   outro      slow motion, grain, and a fade to black on the last note.
//
// What fires is read from the preset itself (`recipeFor`), so forty styles do
// forty different things at the same drop, and the style card can say exactly
// what it will do because it reads the same recipe (`describeRecipe`).
//
// Pure: same EDL, map and preset in, same EDL out. The flash budget is applied
// by the caller after this pass, so a drop can never exceed the
// photosensitive ceiling however hard a style hits.
// ---------------------------------------------------------------------------

import type { MusicMap, StructureLabel, StructureSection } from "../audio/music-map";
import { technique } from "../fx/catalog";
import type { DirectorPreset, Weighted } from "../presets/types";
import { EDL_FPS, sourceSec, type Edl, type EdlEvent, type FxUse, type GradeUse, type OverlayUse, type Transition } from "./edl";

// ----- the recipe ---------------------------------------------------------------

export interface EnergyRecipe {
  intro: { fx: string[]; grade: string | null; bars: boolean; fadeIn: boolean };
  /** `beats`: the longest piece of the accelerating cut; `shortest`: the last pieces, in beats. */
  build: { accelerate: boolean; fx: string[]; ramp: boolean; beats: number; shortest: number };
  /** `smooth`: the style melts into its drop (a long dissolve or morph) instead of hitting it. */
  drop: { fx: string[]; smooth: boolean; transition: string | null; grade: string | null; beatCutBars: number; /** Beats between those cuts: a style whose effect is the point holds each shot twice as long. */ beatStep: 1 | 2 };
  breakdown: { fx: string[]; slowmo: boolean; grade: string | null };
  outro: { fx: string[]; slowmo: boolean; overlay: string | null; fadeOut: boolean };
}

const isPost = (id: string) => technique(id)?.realisation === "post";
const SMOOTH = ["dissolve", "morph-dissolve", "light-leak-in", "blur-through", "dip-black", "film-burn", "iris"];
const HARD = ["flash-white", "glitch-cut", "whip-pan", "swish-pan", "slice", "zoom-in", "push"];
const ofCategory = (id: string, ...cats: string[]) => cats.includes(technique(id)?.category ?? "");
const ranked = (list: Weighted[]) => [...list].sort((a, b) => b.weight - a.weight).map((w) => w.id);
const uniq = <T,>(xs: T[]) => [...new Set(xs)];

/** Energy 1–5, recovered from the preset's own pacing so the eight hand-written styles get one too. */
export function energyOf(preset: DirectorPreset): number {
  const chorus = preset.editing.pacing.chorus ?? preset.editing.pacing.drop;
  const bars = chorus ? (chorus.barsPerCut[0] + chorus.barsPerCut[1]) / 2 : 2;
  if (bars <= 0.5) return 5;
  if (bars <= 0.75) return 4;
  if (bars <= 1.5) return 3;
  if (bars <= 3) return 2;
  return 1;
}

/**
 * What THIS style does at each moment of a song. Built only from the preset's
 * own palettes (accents, treatments, transitions, camera, grade), so it can
 * never promise a technique the style does not use.
 */
export function recipeFor(preset: DirectorPreset): EnergyRecipe {
  const energy = energyOf(preset);
  const accents = ranked(preset.vfx.accents).filter(isPost);
  const treatments = ranked(preset.vfx.treatments).filter(isPost);
  const camera = ranked(preset.camera.post).filter(isPost);
  const sectionChange = ranked(preset.transitions.sectionChange).filter(isPost);
  const palette = ranked(preset.transitions.palette).filter(isPost);
  const grades = preset.grade.stack.map((g) => g.id);
  const mono = grades.some((id) => ["monochrome", "bw-contrast"].includes(id));
  // A gentle drift is not a wild camera; a shake is.
  const wild = energy >= 4 || camera.includes("camera-shake");
  const transitions = [...sectionChange, ...palette];
  const smooth = transitions.slice(0, 2).some((id) => SMOOTH.includes(id)) && !transitions.slice(0, 1).some((id) => HARD.includes(id));
  const dream = treatments.filter((id) => ["kaleidoscope", "mirror", "feedback", "motion-trail", "frame-blend", "glitch", "pixelate", "rgb-split"].includes(id));

  // The hit on the downbeat, in the style's own vocabulary: a hard style hits
  // with its strongest accents and a camera impact; a smooth style blooms
  // into its dream treatment instead of shaking. Every style gets at least
  // two things on the downbeat, so no drop is just a zoom.
  const dropFx = uniq(
    smooth
      ? [...dream.slice(0, 1), ...accents.filter((id) => ofCategory(id, "vfx")).slice(0, 1), "slow-push"]
      : [...accents.filter((id) => ofCategory(id, "vfx")).slice(0, 2), ...(wild ? ["camera-shake"] : []), ...(energy >= 3 ? ["punch-in"] : [])],
  );
  if (dropFx.length < 2) dropFx.push(...[dream[0], "light-burst", "punch-in"].filter((id): id is string => !!id && !dropFx.includes(id)).slice(0, 2 - dropFx.length));

  const buildFx = uniq([
    ...(wild ? ["camera-shake"] : []),
    ...camera.filter((id) => ["slow-push", "handheld-drift", "dutch-tilt", "lens-distortion", "fisheye"].includes(id)).slice(0, 1),
    ...accents.filter((id) => ["rgb-split", "glitch", "strobe", "pixelate"].includes(id)).slice(0, energy >= 4 ? 1 : 0),
  ]);
  if (!buildFx.length) buildFx.push("slow-push");

  return {
    intro: {
      fx: camera.includes("slow-push") || energy <= 3 ? ["slow-push"] : ["handheld-drift"].filter(isPost),
      // Holding the colour back is what makes the drop's colour hit. A style
      // that is already black and white holds back its contrast instead.
      grade: mono ? null : "desaturated",
      bars: energy <= 4,
      fadeIn: true,
    },
    build: { accelerate: energy >= 2, fx: buildFx, ramp: !smooth && !preset.motion.slowMotionIn.includes("build"), beats: energy >= 3 ? 4 : 8, shortest: smooth ? 1 : energy >= 4 ? 0.25 : 0.5 },
    drop: {
      fx: dropFx.slice(0, 4),
      smooth,
      transition: sectionChange[0] ?? palette[0] ?? (energy >= 3 ? "flash-white" : "dip-black"),
      grade: mono ? null : grades.includes("high-saturation") || grades.includes("neon") ? null : "high-saturation",
      beatCutBars: smooth ? 0 : energy >= 4 ? 2 : energy >= 3 ? 1 : 0,
      beatStep: preset.vfxStyle && energy < 5 ? 2 : 1,
    },
    breakdown: {
      fx: dream.slice(0, 1),
      slowmo: true,
      grade: mono ? null : grades.includes("cold") ? "desaturated" : "cold",
    },
    outro: {
      fx: camera.includes("slow-push") ? ["slow-push"] : [],
      slowmo: energy <= 4,
      overlay: "film-grain",
      fadeOut: true,
    },
  };
}

// ----- the moments of a song -------------------------------------------------------

export interface SongMoments {
  intro: { from: number; to: number } | null;
  drops: { at: number; build: { from: number; to: number }; section: StructureSection }[];
  breakdowns: { from: number; to: number }[];
  outro: { from: number; to: number } | null;
}

const HIGH: StructureLabel[] = ["chorus", "drop"];
const LOW: StructureLabel[] = ["breakdown", "bridge"];
const NOT_A_DROP: StructureLabel[] = ["build", "pre-chorus", "verse", "intro", "outro", "breakdown", "bridge"];

/** Beat length in seconds. */
export const beatOf = (map: MusicMap) => 60 / Math.max(40, Math.min(220, map.bpm || 120));

/**
 * Where the five moments are. Labels first, then the energy itself — a song the
 * labeller called "instrumental, instrumental" still has a lift where the
 * arousal jumps, and that lift is its drop.
 */
export function momentsOf(map: MusicMap): SongMoments {
  const beat = beatOf(map);
  const bar = beat * (map.meter?.beatsPerBar ?? 4);
  const dur = map.durationSec;
  const secs = map.sections;
  const first = secs[0];
  const last = secs[secs.length - 1];

  const intro =
    first && (first.label === "intro" || (secs.length > 1 && first.arousal < 0.5)) && first.endSec - first.startSec >= bar
      ? { from: 0, to: Math.min(first.endSec, 16 * bar) }
      : first
        ? { from: 0, to: Math.min(first.endSec, 2 * bar, dur) }
        : null;

  const lifts: { at: number; section: StructureSection }[] = [];
  secs.forEach((s, i) => {
    const prev = secs[i - 1];
    if (!prev) return;
    // An unlabelled lift counts only when it is big and lands high: a build or
    // a verse also climbs, and neither of them is where the hit goes.
    const lifted = !NOT_A_DROP.includes(s.label) && s.arousal - prev.arousal >= 0.25 && s.arousal >= 0.7;
    if (HIGH.includes(s.label) && !HIGH.includes(prev.label)) lifts.push({ at: s.startSec, section: s });
    else if (lifted) lifts.push({ at: s.startSec, section: s });
  });
  for (const e of map.events) {
    if (e.kind !== "drop") continue;
    const s = secs.find((x) => e.atSec >= x.startSec && e.atSec < x.endSec) ?? last;
    if (s) lifts.push({ at: e.atSec, section: s });
  }
  // One drop per two bars; the earliest wins (it is the downbeat).
  lifts.sort((a, b) => a.at - b.at);
  const drops: SongMoments["drops"] = [];
  for (const l of lifts) {
    if (l.at < bar * 2 || l.at > dur - bar) continue;
    if (drops.some((d) => Math.abs(d.at - l.at) < bar * 2)) continue;
    const at = snap(map, l.at);
    const before = secs.find((x) => x.endSec > at - 0.01 && x.startSec < at - 0.01);
    // A labelled riser gives its whole length (up to 8 bars); otherwise the 4 bars before.
    const riser = before && (before.label === "build" || before.label === "pre-chorus" || before.rising);
    const len = riser ? Math.min(8 * bar, at - before.startSec) : 4 * bar;
    const prevDrop = drops[drops.length - 1];
    const from = Math.max(prevDrop ? prevDrop.at + 2 * bar : 0, intro ? Math.min(intro.to, at - bar) : 0, at - len);
    drops.push({ at, build: { from: Math.max(0, from), to: at }, section: l.section });
  }

  const breakdowns = secs
    .filter((s, i) => LOW.includes(s.label) || (i > 0 && i < secs.length - 1 && s.arousal < 0.45 && secs[i - 1].arousal >= 0.55))
    .filter((s) => s.endSec - s.startSec >= bar * 2)
    .map((s) => ({ from: s.startSec, to: s.endSec }));

  const outroStart = last && (last.label === "outro" || (secs.length > 2 && last.arousal < 0.5)) ? last.startSec : dur - 4 * bar;
  const outro = dur > 8 * bar ? { from: Math.max(dur - 16 * bar, outroStart, dur * 0.6), to: dur } : null;

  return { intro, drops, breakdowns, outro };
}

/** The nearest bar line within half a beat, else the nearest beat. */
function snap(map: MusicMap, t: number): number {
  const beat = beatOf(map);
  const bar = map.bars.reduce((best, b) => (Math.abs(b - t) < Math.abs(best - t) ? b : best), Number.POSITIVE_INFINITY);
  if (Math.abs(bar - t) <= beat / 2) return r3(bar);
  const origin = map.bars[0] ?? 0;
  return r3(origin + Math.round((t - origin) / beat) * beat);
}

// ----- editing helpers ---------------------------------------------------------------

const r3 = (n: number) => Math.round(n * 1000) / 1000;
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
const FRAME = 1 / EDL_FPS;

const rateOf = (e: EdlEvent) => (!e.speed ? 1 : e.speed.kind === "constant" ? e.speed.rate : (e.speed.from + e.speed.to) / 2);

/** Split the event containing `t` into two at `t`. A no-op on a boundary or in a freeze. */
function splitAt(events: EdlEvent[], t: number): boolean {
  const i = events.findIndex((e) => t > e.atSec + 2 * FRAME && t < e.atSec + e.durSec - 2 * FRAME);
  if (i < 0) return false;
  const e = events[i];
  if (e.freezeSec || e.stutter) return false;
  const head = r3(t - e.atSec);
  const tailFx = e.fx
    .filter((f) => f.toSec === undefined || f.toSec > head)
    .map((f) => (f.fromSec === undefined ? { ...f } : { ...f, fromSec: r3(Math.max(0, f.fromSec - head)), toSec: f.toSec === undefined ? undefined : r3(f.toSec - head) }));
  const tail: EdlEvent = {
    ...e,
    id: `${e.id}s${Math.round(t * 1000)}`,
    atSec: r3(t),
    durSec: r3(e.durSec - head),
    inSec: r3(e.inSec + head * rateOf(e)),
    fx: tailFx,
    transitionIn: undefined,
    layer: undefined,
    reason: `${e.reason} · split`,
  };
  e.durSec = head;
  e.fx = e.fx.filter((f) => f.fromSec === undefined || f.fromSec < head).map((f) => (f.toSec !== undefined && f.toSec > head ? { ...f, toSec: head } : f));
  events.splice(i + 1, 0, tail);
  return true;
}

function eventAt(events: EdlEvent[], t: number): EdlEvent | undefined {
  return events.find((e) => t >= e.atSec - 0.001 && t < e.atSec + e.durSec - 0.001);
}

function addFx(e: EdlEvent, use: FxUse) {
  if (!isPost(use.id) || !technique(use.id)) return;
  const at = e.fx.findIndex((f) => f.id === use.id);
  if (at >= 0) e.fx[at] = { ...e.fx[at], intensity: Math.max(e.fx[at].intensity, use.intensity) };
  else e.fx.push(use);
}

export interface EnergySlot {
  index: number;
  durSec: number;
  /** A slot whose picture is lip-synced to the song may not be moved in time. */
  sings?: boolean;
}

export interface EnergyResult {
  edl: Edl;
  decisions: { atSec: number; what: string; why: string }[];
}

/**
 * Apply the energy pass. `intensity` (0–1, default the preset's) scales how
 * hard every move hits; 0 returns the EDL unchanged.
 */
export function applyEnergy(edl: Edl, map: MusicMap, preset: DirectorPreset, slots: EnergySlot[], intensity = preset.vfx.intensity): EnergyResult {
  const decisions: EnergyResult["decisions"] = [];
  if (intensity <= 0 || !edl.events.length) return { edl, decisions };
  const recipe = recipeFor(preset);
  const moments = momentsOf(map);
  const beat = beatOf(map);
  const bar = beat * (map.meter?.beatsPerBar ?? 4);
  const dur = edl.durationSec;
  const hit = clamp(0.55 + intensity * 0.45, 0.5, 1);
  const events: EdlEvent[] = edl.events.map((e) => ({ ...e, fx: e.fx.map((f) => ({ ...f })) }));
  const grades: GradeUse[] = edl.grades.map((g) => ({ ...g, stack: g.stack.map((s) => ({ ...s })) }));
  const overlays: OverlayUse[] = edl.overlays.map((o) => ({ ...o }));
  const movable = slots.filter((s) => !s.sings);

  // Rotate through the footage so an accelerating cut is a cut you can SEE —
  // the same take sliced faster is just a stutter.
  let turn = 0;
  const nextSlot = (avoid: number, need: number): EdlEvent["slot"] | null => {
    const pool = movable.filter((s) => s.index !== avoid && s.durSec >= need);
    if (!pool.length) return null;
    turn = (turn + 1) % pool.length;
    return pool[turn].index;
  };
  const sourceIn = (slot: number, need: number, salt: number) => {
    const s = slots.find((x) => x.index === slot);
    const room = Math.max(0, (s?.durSec ?? need) - need - 0.05);
    // Golden-ratio steps through the clip: each reuse shows a different moment.
    return r3(room * ((salt * 0.618034) % 1));
  };

  // --- intro: held back -------------------------------------------------------
  if (moments.intro && moments.intro.to - moments.intro.from >= bar) {
    const { from, to } = moments.intro;
    const holdTo = moments.drops[0] ? Math.min(to, moments.drops[0].build.from) : to;
    if (recipe.intro.grade && holdTo - from >= bar) {
      grades.push({ fromSec: r3(from), toSec: r3(holdTo), stack: [{ id: recipe.intro.grade, intensity: clamp(0.6 + intensity * 0.4, 0, 1) }] });
    }
    if (recipe.intro.bars) overlays.push({ id: "letterbox", intensity: 0.85, fromSec: r3(from), toSec: r3(moments.drops[0]?.at ?? to) });
    if (recipe.intro.fadeIn) overlays.push({ id: "fade-in", intensity: 1, fromSec: 0, toSec: r3(Math.min(beat * 2, to)) });
    for (const e of events) {
      if (e.atSec >= holdTo) break;
      for (const id of recipe.intro.fx) addFx(e, { id, intensity: 0.5 });
    }
    decisions.push({ atSec: 0, what: "intro held back", why: "colour and frame held back so the drop has somewhere to go" });
  }

  // --- build-ups and drops ---------------------------------------------------------
  moments.drops.forEach((d, n) => {
    const { from, to } = d.build;
    // 1. Accelerate: cut points that halve towards the drop. The window is
    // cleared first, so the acceleration is the only rhythm in it — the
    // director's own bar cuts in there would make it lurch instead of build.
    if (recipe.build.accelerate && to - from >= beat * 2) {
      splitAt(events, r3(from));
      splitAt(events, r3(to));
      const inside = events.filter((e) => e.atSec >= from - 0.001 && e.atSec + e.durSec <= to + 0.001);
      if (inside.length > 1 && !inside.some((e) => slots.find((x) => x.index === e.slot)?.sings || e.layer)) {
        const head = inside[0];
        head.durSec = r3(to - head.atSec);
        head.freezeSec = undefined;
        head.stutter = undefined;
        head.speed = undefined;
        head.fx = head.fx.filter((f) => f.fromSec === undefined);
        for (const e of inside.slice(1)) events.splice(events.indexOf(e), 1);
      }
      // Backwards from the drop: four pieces at the shortest length, four at
      // twice that, and so on up to the style's longest — so every cut is
      // shorter than the one before it. The shortest must be long enough to
      // fade out of when the drop lands on a transition.
      const shortest = Math.max(recipe.build.shortest, recipe.drop.transition && !recipe.drop.smooth ? 0.5 : recipe.build.shortest);
      const cuts: number[] = [];
      let t = to;
      let len = shortest;
      let count = 0;
      while (t - len * beat > from + beat * 0.25) {
        t = r3(t - len * beat);
        cuts.push(t);
        if (++count % 4 === 0 && len < recipe.build.beats) len *= 2;
      }
      // What is left at the start must not be shorter than the piece after it,
      // or the build lurches: fold it into that piece.
      if (cuts.length > 1 && cuts[cuts.length - 1] - from < cuts[cuts.length - 2] - cuts[cuts.length - 1]) cuts.pop();
      for (const c of cuts) splitAt(events, c);
      // Each piece from a different clip (or a different moment of it).
      let k = 0;
      for (const e of events) {
        if (e.atSec < from - 0.001 || e.atSec >= to - 0.001) continue;
        k++;
        if (slots.find((s) => s.index === e.slot)?.sings) continue;
        const prev = events[events.indexOf(e) - 1];
        if (prev && prev.slot === e.slot) {
          const s = nextSlot(e.slot, e.durSec * rateOf(e) + 0.1);
          if (s !== null) {
            e.slot = s;
            e.inSec = sourceIn(s, e.durSec * rateOf(e), n * 7 + k);
          } else {
            addFx(e, { id: "punch-in", intensity: k % 2 ? 0.55 : 0.25 });
          }
        }
        e.reason = `${e.reason.replace(/ · split$/, "")} · build-up`;
      }
    }
    // 2. Rising pressure: the build's fx get stronger as the drop nears.
    for (const e of events) {
      if (e.atSec + e.durSec <= from + 0.001 || e.atSec >= to - 0.001) continue;
      const p = clamp((e.atSec - from) / Math.max(beat, to - from), 0, 1);
      for (const id of recipe.build.fx) addFx(e, { id, intensity: r3(clamp((0.2 + 0.7 * p) * hit, 0.1, 1)) });
    }
    // 3. The last beat ramps into the hit.
    const last = eventAt(events, to - FRAME * 2);
    if (recipe.build.ramp && last && !last.freezeSec && !slots.find((s) => s.index === last.slot)?.sings && last.durSec <= bar * 2) {
      last.speed = { kind: "ramp", from: 1, to: 1.6 };
    }
    decisions.push({ atSec: r3(from), what: "build-up accelerates", why: `cuts speed up into the drop at ${fmt(to)}` });

    // 4. The drop itself. A 3-frame flash insert sitting on the downbeat would
    // carry the whole hit on an eighth of a second — fold it into the shot.
    splitAt(events, d.at);
    const insert = eventAt(events, d.at + FRAME);
    const after = insert ? events[events.indexOf(insert) + 1] : undefined;
    if (insert && after && Math.abs(insert.atSec - d.at) < 0.01 && insert.durSec < 0.2) {
      after.atSec = insert.atSec;
      after.inSec = r3(Math.max(0, after.inSec - insert.durSec));
      after.durSec = r3(after.durSec + insert.durSec);
      after.transitionIn = after.transitionIn ?? insert.transitionIn;
      after.fx = [...insert.fx.filter((f) => !after.fx.some((x) => x.id === f.id)), ...after.fx];
      events.splice(events.indexOf(insert), 1);
    }
    const landing = eventAt(events, d.at + FRAME);
    if (landing && Math.abs(landing.atSec - d.at) < 0.01) {
      const window = Math.min(landing.durSec, Math.max(0.5, beat * 2));
      for (const id of recipe.drop.fx) addFx(landing, { id, intensity: hit, fromSec: 0, toSec: r3(window) });
      const prev = events[events.indexOf(landing) - 1];
      // The director may already have landed its own drop move here; that wins.
      if (recipe.drop.transition && prev && !landing.transitionIn) {
        const want = recipe.drop.smooth ? Math.max(0.6, technique(recipe.drop.transition)?.defaultSec ?? 0.6) : Math.min(technique(recipe.drop.transition)?.defaultSec ?? 0.4, 0.45);
        const len = r3(Math.min(want, prev.durSec * (recipe.drop.smooth ? 0.7 : 0.45), landing.durSec * 0.45));
        if (len >= 2 * FRAME) landing.transitionIn = { id: recipe.drop.transition, durSec: len } satisfies Transition;
      }
      landing.reason = `${landing.reason.replace(/ · split$/, "")} · THE DROP`;
      decisions.push({ atSec: d.at, what: `drop: ${recipe.drop.fx.map((id) => technique(id)?.name ?? id).join(" + ")}`, why: "the drop gets the style's hardest hit" });
    }
    if (recipe.drop.grade) {
      grades.push({ fromSec: r3(d.at), toSec: r3(Math.min(d.section.endSec, d.at + 16 * bar, dur)), stack: [{ id: recipe.drop.grade, intensity: clamp(0.5 + intensity * 0.4, 0, 1) }] });
    }
    // 5. Lock to the beat for a bar or two after the hit.
    // A style whose drop move is to HOLD the shot keeps that: contrast is its hit.
    const holds = landing?.reason.includes("hard-hold");
    if (recipe.drop.beatCutBars > 0 && !holds) {
      const lockEnd = Math.min(d.at + recipe.drop.beatCutBars * bar, d.section.endSec, dur - beat);
      // Holding for effects still lands on beats, but never in equal lengths.
      const steps = recipe.drop.beatStep === 2 ? [2, 3, 1] : [1];
      let q = 0;
      for (let t = d.at + beat * 2; t < lockEnd - 0.01; t += beat * steps[q++ % steps.length]) splitAt(events, r3(t));
      let k = 0;
      for (const e of events) {
        if (e.atSec <= d.at + 0.01 || e.atSec >= lockEnd - 0.001) continue;
        k++;
        if (slots.find((s) => s.index === e.slot)?.sings) continue;
        const s = nextSlot(e.slot, e.durSec + 0.1);
        if (s !== null) {
          e.slot = s;
          e.inSec = sourceIn(s, e.durSec, n * 11 + k);
        }
        if (k % 2) addFx(e, { id: "punch-in", intensity: 0.4 });
        e.reason = `${e.reason.replace(/ · split$/, "")} · on the beat after the drop`;
      }
    }
  });

  // --- breakdowns: the floor drops out ----------------------------------------------
  for (const b of moments.breakdowns) {
    if (moments.drops.some((d) => d.at > b.from && d.at < b.to)) continue;
    for (const e of events) {
      if (e.atSec < b.from - 0.001 || e.atSec >= b.to) continue;
      const sings = slots.find((s) => s.index === e.slot)?.sings;
      if (recipe.breakdown.slowmo && !sings && !e.speed && !e.freezeSec && !e.stutter) e.speed = { kind: "constant", rate: 0.5 };
      for (const id of recipe.breakdown.fx) addFx(e, { id, intensity: clamp(intensity * 0.8, 0.3, 0.9) });
    }
    if (recipe.breakdown.grade) grades.push({ fromSec: r3(b.from), toSec: r3(b.to), stack: [{ id: recipe.breakdown.grade, intensity: 0.6 }] });
    decisions.push({ atSec: r3(b.from), what: "breakdown slows down", why: "half speed and a cooler grade while the beat is gone" });
  }

  // --- outro: let it go ---------------------------------------------------------------
  if (moments.outro) {
    const { from, to } = moments.outro;
    for (const e of events) {
      if (e.atSec < from - 0.001) continue;
      const sings = slots.find((s) => s.index === e.slot)?.sings;
      if (recipe.outro.slowmo && !sings && !e.speed && !e.freezeSec && !e.stutter) e.speed = { kind: "constant", rate: 0.6 };
      for (const id of recipe.outro.fx) addFx(e, { id, intensity: 0.4 });
    }
    if (recipe.outro.overlay) overlays.push({ id: recipe.outro.overlay, intensity: 0.5, fromSec: r3(from), toSec: r3(to) });
    if (recipe.outro.fadeOut) overlays.push({ id: "fade-out", intensity: 1, fromSec: r3(Math.max(from, to - Math.min(bar, 2.5))), toSec: r3(to) });
    decisions.push({ atSec: r3(from), what: "outro lets go", why: "slow motion, grain and a fade to black on the last note" });
  }

  // Sped-up and slowed events need different source; keep every slice, and
  // the handle the next transition fades out of, inside its clip.
  const tiled = retile(events);
  tiled.forEach((e, i) => {
    const s = slots.find((x) => x.index === e.slot);
    if (!s) return;
    const need = sourceSec(e) + (tiled[i + 1]?.transitionIn?.durSec ?? 0);
    if (e.inSec + need > s.durSec - 0.02) {
      if (need > s.durSec - 0.02 && e.speed) {
        // The clip is too short for this speed: play it at normal speed instead.
        e.speed = undefined;
      }
      const plain = sourceSec(e) + (tiled[i + 1]?.transitionIn?.durSec ?? 0);
      if (plain > s.durSec - 0.02 && !slots.find((x) => x.index === e.slot)?.sings) {
        // Still longer than its clip (a merged build-up): take it from a clip
        // that is long enough, the nearest one in the song.
        const roomy = movable.filter((x) => x.durSec - 0.02 >= plain).sort((a, b) => Math.abs(a.index - e.slot) - Math.abs(b.index - e.slot))[0];
        if (roomy) {
          e.slot = roomy.index;
          e.inSec = 0;
          return;
        }
      }
      const again = sourceSec(e) + (tiled[i + 1]?.transitionIn?.durSec ?? 0);
      e.inSec = r3(Math.max(0, s.durSec - again - 0.02));
      // Still too long from the clip's first frame: the transition's handle is
      // what does not fit, so the transition gives way, not the cut.
      const next = tiled[i + 1];
      if (next?.transitionIn && e.inSec + sourceSec(e) + next.transitionIn.durSec > s.durSec - 0.02) {
        const room = r3(s.durSec - 0.02 - e.inSec - sourceSec(e));
        if (room >= 2 * FRAME) next.transitionIn = { ...next.transitionIn, durSec: room };
        else next.transitionIn = undefined;
      }
    }
  });

  breakHabits(tiled);
  return { edl: { ...edl, events: tiled, grades, overlays }, decisions };
}

/**
 * The cutter and this pass each avoid repeating themselves but cannot see each
 * other, so together they could land the same transition or accent three times
 * running. The middle one gives way (never the drop's): a clean cut is better
 * than a habit.
 */
function breakHabits(events: EdlEvent[]): void {
  let run: EdlEvent[] = [];
  for (const e of events) {
    if (!e.transitionIn) continue;
    run = run.length && run[run.length - 1].transitionIn!.id === e.transitionIn.id ? [...run, e] : [e];
    if (run.length < 3) continue;
    const drop = run.find((x) => !x.reason.includes("THE DROP")) === undefined;
    const give = drop ? e : run[1].reason.includes("THE DROP") ? e : run[1];
    delete give.transitionIn;
    run = run.filter((x) => x !== give);
  }
  // Two looks over one whole shot is the most it can carry; the weakest go first.
  for (const e of events) {
    const whole = e.fx.filter((f) => f.fromSec === undefined && technique(f.id)?.category !== "camera").sort((a, b) => b.intensity - a.intensity);
    if (whole.length > 2) e.fx = e.fx.filter((f) => !whole.slice(2).includes(f));
  }
  const accents = events.flatMap((e) => e.fx.filter((f) => f.fromSec !== undefined).map((f) => ({ e, f }))).sort((a, b) => a.e.atSec + a.f.fromSec! - b.e.atSec - b.f.fromSec!);
  let same: typeof accents = [];
  for (const x of accents) {
    same = same.length && same[same.length - 1].f.id === x.f.id ? [...same, x] : [x];
    if (same.length < 3) continue;
    const give = same[1].e.reason.includes("THE DROP") ? x : same[1];
    give.e.fx = give.e.fx.filter((f) => f !== give.f);
    same = same.filter((y) => y !== give);
  }
}

/** Rename ids in order and make sure the events tile exactly (splits keep them tiled; this is the guarantee). */
function retile(events: EdlEvent[]): EdlEvent[] {
  let at = 0;
  return events
    .filter((e) => e.durSec > FRAME / 2)
    .map((e, i) => {
      const out = { ...e, id: `e${i + 1}`, atSec: r3(at) };
      at = r3(at + e.durSec);
      return out;
    });
}

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

// ----- the words on the card -----------------------------------------------------------

const nameOf = (id: string) => (technique(id)?.name ?? id).toLowerCase();
const list = (ids: string[]) => {
  const n = ids.map(nameOf);
  return n.length <= 1 ? n.join("") : `${n.slice(0, -1).join(", ")} and ${n[n.length - 1]}`;
};

/**
 * The style card's "what it does" lines, read from the same recipe the pass
 * runs, so a card can never describe an effect the render leaves out.
 */
export function describeRecipe(preset: DirectorPreset): { moment: "Intro" | "Build-up" | "Drop" | "Breakdown" | "Outro"; text: string }[] {
  const r = recipeFor(preset);
  const out: { moment: "Intro" | "Build-up" | "Drop" | "Breakdown" | "Outro"; text: string }[] = [];
  const intro = [r.intro.fadeIn && "fades up from black", r.intro.grade && "colour held back", r.intro.bars && "cinema bars", r.intro.fx.length && list(r.intro.fx)].filter(Boolean);
  out.push({ moment: "Intro", text: cap(intro.join(", ")) });
  const shortest = r.build.shortest >= 1 ? "beat" : r.build.shortest >= 0.5 ? "half-beat" : "quarter-beat";
  const build = [r.build.accelerate ? `cuts speed up from every ${r.build.beats} beats to every ${shortest}` : "holds the shot as the tension rises", list(r.build.fx) + " rising", r.build.ramp && "the last beat speeds up into the hit"].filter(Boolean);
  out.push({ moment: "Build-up", text: cap(build.join(", ")) });
  const drop = [`${list(r.drop.fx)} on the downbeat`, r.drop.transition && (r.drop.smooth ? `melts in on a long ${nameOf(r.drop.transition)}` : `lands on a ${nameOf(r.drop.transition)}`), r.drop.grade && "colour floods in", r.intro.bars && "the bars open", r.drop.beatCutBars > 0 && `then a cut on every ${r.drop.beatStep === 2 ? "second beat" : "beat"} for ${r.drop.beatCutBars === 1 ? "a bar" : `${r.drop.beatCutBars} bars`}`].filter(Boolean);
  out.push({ moment: "Drop", text: cap(drop.join(", ")) });
  const bd = [r.breakdown.slowmo && "half speed", r.breakdown.fx.length && list(r.breakdown.fx), r.breakdown.grade && `${nameOf(r.breakdown.grade)} grade`].filter(Boolean);
  out.push({ moment: "Breakdown", text: cap(bd.join(", ")) });
  const outro = [r.outro.slowmo && "slow motion", r.outro.overlay && nameOf(r.outro.overlay), r.outro.fadeOut && "fade to black on the last note"].filter(Boolean);
  out.push({ moment: "Outro", text: cap(outro.join(", ")) });
  return out;
}

const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

// ---------------------------------------------------------------------------
// The VFX planner: recipe + song + footage → effects on the timeline.
//
// The director has already cut the film. This pass reads every shot of that
// cut, asks what the song is doing there and what is really in the picture,
// and lays the style's techniques in: which one, on which shot, from which
// second, how hard, and which cuts become two-shot effects. It writes
// `event.vfx` and `event.vfxIn`, which the compositor on the PC renders.
//
// Restraint is the design. A shot carries one or two techniques; a share of
// shots is left alone on purpose; nothing sits on two neighbours in a row; the
// shots just before a drop stay clean so the drop is louder. Lip-synced lines
// are never frozen, reversed or covered, and the photosensitive flash limit
// counts these flashes together with every other one in the edit.
//
// Pure and seeded: the same song, cut and style give the same plan.
// ---------------------------------------------------------------------------

import type { MusicMap, StructureSection } from "../audio/music-map";
import { EDL_FPS, MAX_FLASHES_PER_SEC, type Edl, type EdlEvent, type VfxUse } from "../direction/edl";
import { momentsOf } from "../direction/energy";
import { flashTimes } from "../direction/qc";
import { CRAFT, ideaOf, readsOf, type Capability } from "./craft";
import { carries, sameWay, type ShotLook, type Where } from "./look";
import type { Moment } from "./moments";
import { step, type RecipeStep, type Trigger, type VfxRecipe } from "./recipe";
import { canRender, techniqueById, techniquesFromWords, type VfxTechnique } from "./techniques";

export interface VfxPlanInput {
  edl: Edl;
  map: MusicMap;
  recipe: VfxRecipe;
  /** What is in the picture for an event, or null when nobody measured the clip. */
  look?: (e: EdlEvent) => ShotLook | null;
  /** Where it was filmed and whether it is already full, when somebody watched the clip. */
  where?: (e: EdlEvent) => Where | null;
  /** The cut follows a director's plan: the scenes carry the film, so the big effects come less often. */
  told?: boolean;
  /** True where a voice is being lip-synced. */
  sings?: (e: EdlEvent) => boolean;
  /** The strength slider, 0–1.5. 1 = as the style is written. */
  strength?: number;
  /** Words for 3D lettering. Nothing is ever made up: no words, no lettering. */
  words?: { title?: string; hook?: string };
  /** Techniques the person asked for in their own words; they lead the style's. */
  asked?: string[];
  /** Techniques never to use. */
  banned?: string[];
  /** Shots the person set by hand: exactly these techniques there, and nothing of the style's. An empty list keeps the shot clean. */
  pins?: VfxPin[];
  /** Set pieces already placed on the cut (moments.ts). Nothing else is laid over them. */
  moments?: Moment[];
  /** Measurements this PC cannot make (its models are not there): nothing that stands on them is planned. */
  cannot?: Capability[];
  /** The quiet camera and light work every film gets, whatever its style. Off for a request that names its own effects only. */
  craft?: boolean;
}

export interface VfxPin {
  fromSec: number;
  toSec: number;
  techniques: string[];
}

export interface VfxDecision {
  event: number;
  atSec: number;
  technique: string;
  why: string;
}

export interface VfxPlan {
  edl: Edl;
  decisions: VfxDecision[];
  /** Techniques the style wanted and this footage could not carry, each with the reason. */
  couldNot: { technique: string; why: string; instead?: string }[];
  /** Shots deliberately left alone. */
  clean: number;
}

/** Shortest shot each technique reads in. Anything not here works from half a second. */
const MIN_SEC: Record<string, number> = {
  "cryo-glass-break": 1.6, "time-freeze": 1.1, "reality-tear": 1, "clone-composite": 0.9, "cutout-collage": 0.8, "out-of-frame": 0.8, "wallbreak-type": 1.1, "scene-locked-type": 1, "double-exposure": 1, "silk-drift": 1.4, "suspended-water": 1,
  "world-replacement": 0.9, "set-extension": 0.9, "environment-melt": 1.2, "liquid-refraction": 0.9, "chrome-orbit-rig": 1, "floating-objects": 0.9, "cash-fall": 0.8, "gravity-defiance": 1, "environmental-destruction": 0.8, "shatterframe-detonation": 0.8, "reverse-pull": 0.9,
  "giant-over-city": 1.5, "black-water-mirror": 1.5, "screen-pullout": 2, "gravity-room": 1.2, "army-of-one": 1.8, "impossible-place": 1.2,
  "body-impact": 0.6, "dolly-zoom": 1.5, "relight-sweep": 1.1, "rack-focus": 1.2, "hand-light": 1.2, "grounded-object": 1.4, "wall-projection": 1.2,
  "smoke-pass": 0.7, "fireline-orbit": 0.8, "kinetic-graffiti": 0.7, "halo-bloom": 0.9, "glass-ripple": 0.8,
};
/**
 * What an experienced editor does on any film, whatever its style: light, focus,
 * depth, one hit that comes from the body, one lens move. They are quiet, few, and
 * chosen by the shot; the style's own effects always go first.
 */
const CRAFT_STEPS: RecipeStep[] = [
  step("relight-sweep", "support", ["low", "section"], 0.16, [0.5, 0.85], "performer"),
  step("rack-focus", "support", ["low"], 0.12, [0.6, 0.9], "any"),
  step("depth-haze", "support", ["low", "section"], 0.2, [0.4, 0.7], "wide"),
  step("body-impact", "support", ["hit", "drop"], 0.16, [0.55, 0.85], "performer"),
  step("dolly-zoom", "support", ["section", "high"], 0.06, [0.6, 0.9], "performer"),
  step("hand-light", "support", ["low"], 0.05, [0.6, 0.9], "performer"),
];
/** The most a technique may be seen in ninety seconds. The strongest ones are remembered because they are rare. */
const AT_MOST: Record<string, number> = {
  "double-exposure": 3,
  "dolly-zoom": 1, "grounded-object": 1, "wall-projection": 2, "hand-light": 1, "relight-sweep": 4, "rack-focus": 4, "body-impact": 3, "shatterframe-detonation": 2, "cryo-glass-break": 2, "wallbreak-type": 2, "scene-locked-type": 3,
  "time-freeze": 3, "reality-tear": 3, "environmental-destruction": 3, "chrome-body": 2, "wide-lens": 3, "reality-warp-tunnel": 1, "out-of-frame": 3, "elemental-overdrive": 3, "thermal-camera": 2, "world-replacement": 3, "camera-matched-cut": 6,
};
/** How well what the performer is doing suits the technique: a stamp wants a move, a relight wants a held face. */
const moved = (t: VfxTechnique, l: ShotLook | null) => {
  const m = CRAFT[t.id]?.motion;
  if (!l || !m || m === "either") return 1;
  return m === "moving" ? 0.55 + 0.6 * clamp(l.move / 0.5) : 1.15 - 0.6 * clamp(l.move / 0.6);
};
/** Never on a lip-synced line: they break sync or cover the mouth. */
const NOT_ON_LIPS = new Set(["time-freeze", "ghostframe-stutter", "reverse-pull", "frame-skip", "chrome-body", "cutout-collage", "cryo-glass-break", "shatterframe-detonation", "clean-plate", "thermal-camera"]);
/** Reflections folded down the middle: striking on a road or a room, a mistake on anybody's face. */
const FOLDS = new Set(["kaleidoscope", "mirror"]);
/** Effects that take over the picture. One is a moment; four in a row is a toy box. */
const BIG = (t: VfxTechnique) => t.force >= 0.7 && t.layer !== "film" && t.layer !== "join";
/** The same big effect at most this often, and any two of them this far apart (a drop may break the second). */
const BIG_SAME_SEC = 12;
const BIG_ANY_SEC = 4;
/** Joins where both pictures are seen at once. Between two faces they are kept to a soft cut. */
const SEE_THROUGH = new Set(["dissolve", "morph-dissolve", "light-leak-in", "blur-through"]);
const SOFT_CUT_SEC = 5 / EDL_FPS;
/** What "no glitches" means to the plain filters underneath the compositor. */
const GLITCHY = new Set(["glitch", "rgb-split", "pixelate", "stutter"]);
/** The same words, for transitions. */
const GLITCHY_JOINS = new Set(["datamosh", "pixel-sort", "scan-lock", "collage-glitch", "time-rip-stutter"]);
/** They hold or reverse the outgoing shot, so never out of a line that is being sung. */
const HOLDS = new Set(["freeze-lift", "reverse-snap"]);
/** ffmpeg treatments that fight a compositor effect on the same shot. */
const FIGHTS = new Set(["glitch", "rgb-split", "kaleidoscope", "mirror", "strobe", "invert-flash", "pixelate", "feedback", "motion-trail", "split-screen", "triptych", "fisheye", "lens-distortion"]);

/**
 * How loud the song is at one second, 0–1: the section it is in, pulled up or
 * down by the bars around it, so a verse that climbs is quiet at its start and
 * not at its end. Measured against this song, not every song.
 */
export function levelAt(map: MusicMap, sec: number): number {
  const s = map.sections.find((x) => sec >= x.startSec - 0.01 && sec < x.endSec) ?? map.sections[map.sections.length - 1];
  const base = clamp(s?.arousal ?? 0.5);
  const c = map.energyCurve ?? [];
  const sorted = [...c].sort((a, b) => a - b);
  const [lo, hi] = [sorted[Math.floor(sorted.length * 0.05)] ?? 0, sorted[Math.floor(sorted.length * 0.95)] ?? 0];
  if (hi - lo < 0.12) return base; // a flat curve says nothing
  let bar = map.bars.findIndex((b) => b > sec) - 1;
  if (bar < 0) bar = sec < (map.bars[0] ?? 0) ? 0 : map.bars.length - 1;
  const near = c.slice(Math.max(0, bar - 1), bar + 2);
  if (!near.length) return base;
  return clamp(base * 0.5 + clamp((near.reduce((a, b) => a + b, 0) / near.length - lo) / (hi - lo)) * 0.5);
}
export type Tier = "quiet" | "mid" | "loud";
export const tierOf = (level: number): Tier => (level < 0.48 ? "quiet" : level < 0.7 ? "mid" : "loud");
/** What may happen at each loudness: how hard, how many on a shot, and how much of the cutting is carried by a transition. */
const TIER: Record<Tier, { force: number; perShot: number; clean: number; join: [number, number]; share: (own: number) => number }> = {
  quiet: { force: 0.5, perShot: 1, clean: 0.25, join: [0, 0.3], share: (own) => Math.max(0.34, own) },
  mid: { force: 0.8, perShot: 2, clean: 0.1, join: [0.2, 0.65], share: (own) => Math.max(0.25, own) },
  loud: { force: 1, perShot: 3, clean: 0, join: [0.4, 1], share: (own) => Math.max(0.28, own * 1.3) },
};
/** The plain filters a quiet shot may keep: a drift, a push, a soft frame. Everything that jumps, shakes or splits belongs to the loud parts. */
const GENTLE = new Set(["slow-push", "handheld-drift", "optical-flow-slowmo", "frame-blend"]);

const clamp = (n: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, n));
const r3 = (n: number) => Math.round(n * 1000) / 1000;
const HIGH = ["chorus", "drop", "build"];

/** Put what a person asked for in front of a style's own recipe. */
export function withAsked(recipe: VfxRecipe, asked: string[]): VfxRecipe {
  const ts = asked.map((id) => techniqueById(id)).filter((t): t is VfxTechnique => !!t && canRender(t));
  if (!ts.length) return recipe;
  const own = ts.filter((t) => t.effects.length).map((t) => t.whole ? step(t.id, "finish", ["any"], 1, [1, 1]) : step(t.id, "signature", t.span === "hit" ? ["hit", "drop"] : ["any"], t.span === "hit" ? 0.6 : 0.65, [Math.max(t.range[0], 0.6), t.range[1]]));
  const joins = ts.filter((t) => t.joins).map((t) => t.id);
  // A look over the whole film takes no room from the style's own moments.
  const crowd = own.some((s) => s.role !== "finish");
  return {
    ...recipe,
    steps: [...own, ...recipe.steps.filter((s) => !asked.includes(s.technique)).map((s) => (crowd && s.role !== "finish" ? { ...s, share: r3(s.share * 0.5) } : s))],
    joins: [...joins, ...recipe.joins.filter((j) => !asked.includes(j))],
    joinShare: joins.length ? Math.max(recipe.joinShare, 0.3) : recipe.joinShare,
  };
}

/** A recipe out of nothing but a person's words. Null when they named no effect this studio can make. */
export function recipeFromWords(text: string): VfxRecipe | null {
  const ts = techniquesFromWords(text).filter(canRender);
  if (!ts.length) return null;
  const empty: VfxRecipe = {
    objective: text.trim().slice(0, 200), steps: [], joins: [], joinShare: 0, maxPerShot: 2, clean: 0.25, footage: "Whatever was uploaded.", shotLogic: "The shots that can carry it best.",
    subject: "Kept readable.", environment: "Matched to the shot's own light.", motion: "Follows the technique.", audio: "On the strongest moments.", broll: "As the footage allows.",
  };
  return withAsked(empty, ts.map((t) => t.id));
}

/** A word short enough to be built three metres tall. */
function bigWord(s: string | undefined): string | null {
  const t = (s ?? "").replace(/[^\p{L}\p{N}\s'&!?.-]/gu, " ").replace(/\s+/g, " ").trim().toUpperCase();
  if (!t) return null;
  if (t.length <= 14) return t;
  const words = t.split(" ").filter((w) => w.length > 2);
  const best = words.sort((a, b) => b.length - a.length).find((w) => w.length <= 12);
  return best ?? t.slice(0, 12).trim();
}

export function planVfx(input: VfxPlanInput): VfxPlan {
  const { map, look = () => null, where = () => null, sings = () => false, strength = 1, words = {}, asked = [], banned = [], moments = [], cannot = [] } = input;
  // A set piece is a pin with its reason already written.
  const pins: (VfxPin & { moment?: Moment })[] = [...moments.map((m) => ({ fromSec: m.atSec, toSec: m.atSec + m.durSec, techniques: [m.technique], moment: m })), ...(input.pins ?? [])];
  const setPiece = new Set(moments.map((m) => m.event));
  const recipe = asked.length ? withAsked(input.recipe, asked) : input.recipe;
  const edl: Edl = { ...input.edl, events: input.edl.events.map((e) => ({ ...e, fx: [...e.fx], vfx: undefined, vfxIn: undefined })) };
  const ev = edl.events;
  const decisions: VfxDecision[] = [];
  const could = new Map<string, { technique: string; why: string; instead?: string }>();
  let seed = (edl.seed ^ 0x5bd1e995) >>> 0;
  const rnd = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };

  const drops = momentsOf(map).drops;
  const sectionAt = (t: number): StructureSection | undefined => map.sections.find((s) => t >= s.startSec - 0.01 && t < s.endSec) ?? map.sections[map.sections.length - 1];
  const strong = map.events.filter((x) => (x.kind === "accent" || x.kind === "snare" || x.kind === "kick") && x.strength >= 0.55);
  const at = ev.map((e, i) => {
    const s = sectionAt(e.atSec + 0.02);
    const drop = drops.find((d) => d.at >= e.atSec - 0.06 && d.at < e.atSec + Math.min(0.4, e.durSec));
    const hits = strong.filter((x) => x.atSec >= e.atSec - 0.04 && x.atSec < e.atSec + e.durSec - 0.3).sort((a, b) => b.strength - a.strength);
    const arousal = levelAt(map, e.atSec + Math.min(0.5, e.durSec / 2));
    const when = new Set<Trigger>(["any"]);
    if (drop) when.add("drop");
    if (i === 0 || (s && Math.abs(s.startSec - e.atSec) < 0.12)) when.add("section");
    // The label says what the part is called; the level says what it sounds like. A "chorus" that is still quiet is quiet.
    const tier: Tier = drop ? "loud" : tierOf(arousal);
    const loud = tier === "loud" || (tier === "mid" && HIGH.includes(s?.label ?? ""));
    when.add(loud ? "high" : "low");
    if (hits.length && tier !== "quiet") when.add("hit");
    // The breath before the hit: two shots at most, and under a second and a half.
    const hush = drops.some((d) => e.atSec + e.durSec <= d.at + 0.05 && d.at - e.atSec < 1.5 && ev.slice(i + 1).filter((x) => x.atSec < d.at - 0.05).length < 2);
    return { look: look(e), where: where(e) ?? look(e), sings: sings(e), arousal, when, drop, hits, hush, loud, tier };
  });

  // ----- shots set by hand -------------------------------------------------------
  const pinOf = ev.map((e) => pins.findIndex((p) => e.atSec + e.durSec / 2 >= p.fromSec && e.atSec + e.durSec / 2 < p.toSec));

  // ----- which shots stay clean ------------------------------------------------
  const clean = new Set<number>();
  let owed = rnd() * 0.5;
  ev.forEach((_, i) => {
    if (at[i].drop) return;
    if (at[i].hush && recipe.clean >= 0.2) return void clean.add(i);
    owed += Math.min(0.75, recipe.clean + (strength > 0 ? TIER[at[i].tier].clean : 0));
    if (owed >= 1) {
      owed -= 1;
      clean.add(i);
    }
  });

  const flashes = flashTimes(edl).map((f) => f.atSec);
  const roomToFlash = (t: number) => flashes.filter((x) => Math.abs(x - t) < 1).length < MAX_FLASHES_PER_SEC - 1;
  const bank = new Map<RecipeStep, number>();
  const last = new Map<string, number>();
  const say = (i: number, t: VfxTechnique, why: string) => decisions.push({ event: i, atSec: r3(ev[i].atSec), technique: t.id, why });
  const miss = (t: VfxTechnique, why: string) => could.has(t.id) || could.set(t.id, { technique: t.id, why, instead: t.instead });

  const suits = (s: RecipeStep, l: ShotLook | null) =>
    !l || s.shots === "any" ? 1 : s.shots === "performer" ? (l.person >= 0.4 ? 1 : 0) : s.shots === "close" ? (l.size === "close" ? 1 : 0.25) : s.shots === "wide" ? (l.size === "wide" || l.size === "none" ? 1 : 0.3) : l.person < 0.4 ? 1 : 0;

  const paramsOf = (s: RecipeStep, t: VfxTechnique, i: number): Record<string, string | number | boolean> | null => {
    const p: Record<string, string | number | boolean> = { ...(s.params ?? {}) };
    for (const [k, v] of Object.entries(p)) {
      if (v === "$title" || v === "$hook") {
        const w = bigWord(v === "$hook" ? words.hook ?? words.title : words.title);
        if (!w) return null;
        p[k] = w;
      }
      if (v === "$city") p[k] = at[i].look?.dark === false ? "concrete-maze" : "neon-megacity";
    }
    if ((t.id === "scene-locked-type" || t.id === "wallbreak-type") && !p.text) {
      const w = bigWord(words.title ?? words.hook);
      if (!w) return null;
      p.text = w;
    }
    return p;
  };

  /** How sure the PC can be of finding the person: a body it half sees may turn out to be a lamp or a fire. */
  const sure = (t: VfxTechnique, l: ShotLook | null) => (!l ? 1 : t.id === "scene-locked-type" || t.id === "wallbreak-type" ? (l.size === "close" ? 0.3 : 1) : !t.needs.includes("performer") ? 1 : clamp((l.person - 0.4) / 0.5) * (l.faces ? 1 : 0.65) * (l.size === "wide" ? 0.6 : 1));

  const bigs: { id: string; at: number }[] = moments.flatMap((m) => [{ id: m.technique, at: m.atSec }, { id: m.technique, at: m.atSec + m.durSec }]);
  /** True when this shot has no room for another effect of that size. */
  const crowded = (i: number, t: VfxTechnique) =>
    // The film has to have somewhere to go: nothing that takes over the picture in its first breath, unless the song drops there.
    (BIG(t) && !at[i].drop && !at[i].loud && ev[i].atSec < Math.min(6, 6 * songs)) || BIG(t) && bigs.some((b) => Math.abs(b.at - ev[i].atSec) < (b.id === t.id ? BIG_SAME_SEC : at[i].drop ? 0.1 : BIG_ANY_SEC));

  /** How often each has been used: a trick already seen makes way for one that has not. */
  const times = new Map<string, number>();
  /** One idea in two forms counts as one: a ring after a punch-in is the same trick again. */
  const idea = ideaOf;
  const lastIdea = new Map<string, number>();
  const used = new Map<string, number>();
  const songs = Math.max(1, ev.reduce((m, e) => Math.max(m, e.atSec + e.durSec), 0) / 90);
  const namesake = recipe.steps.find((s) => s.role === "signature")?.technique; // what the style is named for comes round about every fifteen seconds, never on every other shot
  const spent = (t: VfxTechnique) => !asked.includes(t.id) && (used.get(t.id) ?? 0) >= Math.round(Math.max(AT_MOST[t.id] ?? 99, t.id === namesake ? 6 : 0) * songs);
  const unable = (t: VfxTechnique) => cannot.length > 0 && readsOf(t).some((c) => cannot.includes(c)) && (CRAFT_STEPS.some((s) => s.technique === t.id) || t.status === "partly");

  /** Lay one technique on one shot. False when there is no room for it. */
  const lay = (i: number, s: RecipeStep, t: VfxTechnique, params: Record<string, string | number | boolean>): boolean => {
    const e = ev[i];
    let from = 0;
    let to = e.durSec;
    if (t.span === "hit") {
      const hit = at[i].drop ? Math.max(0, at[i].drop!.at - e.atSec) : Math.max(0, (at[i].hits[0]?.atSec ?? e.atSec) - e.atSec);
      from = hit;
      to = Math.min(e.durSec, from + (t.hitSec ?? 0.6));
      if (to - from < 0.25) return false;
    } else if (t.span === "phrase" && e.durSec > 2.4) {
      // Ease in after the shot has been read, and leave before the cut.
      from = at[i].when.has("drop") || at[i].when.has("section") ? 0 : e.durSec * 0.12;
      to = Math.min(e.durSec, from + 3.2);
    }
    if (t.flashes) {
      if (!roomToFlash(e.atSec + from)) return false;
      flashes.push(e.atSec + from);
    }
    const k = clamp((s.strength[0] + (s.strength[1] - s.strength[0]) * at[i].arousal) * strength, 0.12, 1);
    const pair = t.id === "reality-tear" ? i + 1 : t.id === "double-exposure" || t.id === "soft-exposure" ? partner(i) : -1;
    // A technique made of several effects leaves out the one that does not belong: a shockwave under water throws no rubble.
    const belongs = t.effects.filter((c) => !techniqueById(c.id) || carries(techniqueById(c.id)!, null, at[i].where).ok);
    const uses: VfxUse[] = (belongs.length ? belongs : t.effects).map((c) => ({
      id: c.id, technique: t.id, intensity: r3(k), fromSec: r3(from), toSec: r3(to),
      ...(Object.keys({ ...c.params, ...params }).length ? { params: { ...c.params, ...params } } : {}),
      ...(pair >= 0 && pair < ev.length && ev[pair].slot !== e.slot ? { with: pair } : {}),
    }));
    e.vfx = [...(e.vfx ?? []), ...uses];
    if (BIG(t)) bigs.push({ id: t.id, at: e.atSec });
    last.set(t.id, i);
    lastIdea.set(idea(t.id), i);
    used.set(t.id, (used.get(t.id) ?? 0) + 1);
    times.set(idea(t.id), (times.get(idea(t.id)) ?? 0) + 1);
    return true;
  };

  /** The most different shot nearby: a place, a detail, another moment. */
  const partner = (i: number): number => {
    let best = -1;
    let score = -1;
    for (let j = Math.max(0, i - 8); j < Math.min(ev.length, i + 9); j++) {
      if (j === i || ev[j].slot === ev[i].slot) continue;
      const l = at[j].look;
      if (l?.faces) continue; // one face through another is a mistake; the PC lays a place there instead
      const v = (l ? (l.person < 0.4 ? 2 : 0.5) : 1) - Math.abs(i - j) * 0.05;
      if (v > score) [best, score] = [j, v];
    }
    return best;
  };

  const heavy = (i: number) => (ev[i].vfx ?? []).filter((u) => techniqueById(u.technique)?.layer !== "film").length;
  const taken = (i: number, t: VfxTechnique) =>
    (ev[i].vfx ?? []).some((u) => {
      const o = techniqueById(u.technique)!;
      return o.id === t.id || o.layer === t.layer || (o.blend === "replace" && t.blend === "replace");
    });

  // ----- signatures, then support: drops first, then the song in order ----------
  const own = recipe.steps.filter((s) => s.role !== "finish");
  // A style that never raises its voice is not given a punch.
  const loudest = Math.max(0.3, ...own.map((s) => techniqueById(s.technique)?.force ?? 0));
  const main = [...own, ...(input.craft === false || strength < 0.2 ? [] : CRAFT_STEPS.filter((c) => (techniqueById(c.technique)?.force ?? 0) <= loudest + 0.05 && !own.some((s) => ideaOf(s.technique) === ideaOf(c.technique))))];
  const order = [...ev.keys()].sort((a, b) => Number(!!at[b].drop) - Number(!!at[a].drop) || a - b);
  for (const i of order) {
    if (clean.has(i) || ev[i].layer || pinOf[i] >= 0) continue;
    // The recipe says how much stays clean; everything else is meant to carry
    // something. Two such shots in a row with nothing on them is the style going
    // missing, so the second takes the best step that is at least half due.
    let b = i - 1;
    while (b >= 0 && (clean.has(b) || ev[b].durSec < 0.45)) b--;
    const dry = ev[i].durSec >= 0.45 && b >= 0 && !heavy(b);
    const seen = new Set<string>();
    const options = main
      .map((s) => {
        const t = techniqueById(s.technique);
        if (!t || !canRender(t) || !t.effects.length || banned.includes(t.id) || seen.has(t.id)) return null;
        const trig = s.when.find((w) => w !== "any" && at[i].when.has(w)) ?? (s.when.includes("any") ? "any" : null);
        if (!trig) return null;
        if (at[i].sings && NOT_ON_LIPS.has(t.id)) return null;
        if (t.force > TIER[at[i].tier].force && !asked.includes(t.id)) return null; // the song is not loud enough here to carry it
        if (crowded(i, t) || spent(t)) return null;
        if (unable(t)) {
          if (s.role === "signature") miss(t, "this PC does not have the model it needs");
          return null;
        }
        if (t.id === "body-impact" && at[i].look && at[i].look!.move < 0.35) return null; // there is no move to start it
        if (ev[i].durSec < (MIN_SEC[t.id] ?? 0.4)) return null;
        const fit = suits(s, at[i].look) * (0.35 + 0.65 * sure(t, at[i].look)) * moved(t, at[i].look);
        const c = carries(t, at[i].look, at[i].where);
        if (!c.ok || !fit) {
          if (!c.ok && s.role === "signature") miss(t, c.why);
          return null;
        }
        // The signature waits for a shot that shows it: a half-seen person is passed over
        // when a clear one is a few seconds away. A drop cannot wait, so it takes what is there.
        if (s.role === "signature" && !at[i].drop && sure(t, at[i].look) < 0.6 && ev.some((e, k) => k !== i && Math.abs(e.atSec - ev[i].atSec) < 7 && !e.layer && pinOf[k] < 0 && e.durSec >= (MIN_SEC[t.id] ?? 0.4) && carries(t, at[k].look, at[k].where).ok && suits(s, at[k].look) > 0 && sure(t, at[k].look) >= 0.6)) return null;
        const back = i - (lastIdea.get(idea(t.id)) ?? -99);
        // Weather and finishes may carry on through a scene; a signature trick may not repeat next door.
        if (Math.abs(back) < (t.span === "shot" && t.force < 0.35 ? 1 : at[i].drop ? 1 : 2)) return null;
        const due = (bank.get(s) ?? 0.35 + rnd() * 0.4) + s.share;
        bank.set(s, due);
        seen.add(t.id);
        const mood = 1 - Math.abs(t.force - at[i].arousal) * 0.5;
        const score = due * (s.role === "signature" ? 1.25 : 0.9) * fit * mood * (at[i].drop && s.role === "signature" ? 1.9 : trig === "drop" ? 1.5 : 1) * 0.72 ** Math.min(4, times.get(idea(t.id)) ?? 0) + rnd() * 0.12 + (asked.includes(t.id) ? 1 : 0);
        return { s, t, trig, due, score };
      })
      .filter((x): x is NonNullable<typeof x> => !!x)
      .sort((a, b) => b.score - a.score);
    for (const o of options) {
      if (heavy(i) >= recipe.maxPerShot * Math.max(1, o.t.effects.length)) break;
      if (new Set((ev[i].vfx ?? []).map((u) => u.technique)).size >= Math.min(recipe.maxPerShot, TIER[at[i].tier].perShot)) break;
      if (o.due < (dry && !heavy(i) ? 0.45 : 1) && !(at[i].drop && (o.trig === "drop" || o.s.role === "signature"))) continue;
      if (taken(i, o.t) || crowded(i, o.t)) continue;
      const p = paramsOf(o.s, o.t, i);
      if (!p) {
        miss(o.t, "there is no title or hook word to build");
        continue;
      }
      if (!lay(i, o.s, o.t, p)) continue;
      bank.set(o.s, Math.max(0, o.due - 1));
      const l = at[i].look;
      say(i, o.t, `${o.trig === "drop" ? "the drop lands here" : o.trig === "hit" ? "a strong hit lands here" : o.trig === "section" ? "a new section starts" : o.trig === "high" ? "the song is loud here" : o.trig === "low" ? "the song is quiet here" : "it suits the shot"}${l && l.role !== "performance" ? `, on ${l.role === "establishing" ? "a place" : `a ${l.role} shot`}` : ""}`);
    }
  }

  // The signature is what the style is named for. It lands clearly about every
  // nine seconds (a little less often for one that takes over the picture), on the shots that show it best, and a supporting effect gives up
  // its place when that is the only way, so any ten seconds are recognisable.
  const support = new Set(main.filter((x) => x.role !== "signature").map((x) => x.technique));
  const lead = main.find((x) => x.role === "signature");
  if (lead) {
    const t = techniqueById(lead.technique);
    const l = (i: number) => at[i].look;
    if (t && canRender(t) && t.effects.length && !banned.includes(t.id)) {
      const landed = [...ev.keys()].filter((i) => (ev[i].vfx ?? []).some((u) => u.technique === t.id) && sure(t, l(i)) >= 0.6).map((i) => ev[i].atSec);
      const worth = (i: number) => sure(t, l(i)) * 2 + Math.min(1.2, ev[i].durSec * 0.5) + (lead.when.some((w) => w !== "any" && at[i].when.has(w)) ? 0.6 : 0) + (t.force > TIER[at[i].tier].force ? -1.5 : 0) + (clean.has(i) ? 0 : 0.3) - (heavy(i) ? 0.35 : 0);
      const able = [...ev.keys()]
        .filter((i) => !ev[i].layer && pinOf[i] < 0 && !at[i].hush && !at[i].drop && !(at[i].sings && NOT_ON_LIPS.has(t.id)) && ev[i].durSec >= (MIN_SEC[t.id] ?? 0.4) && carries(t, l(i), at[i].where).ok && suits(lead, l(i)) > 0 && sure(t, l(i)) >= 0.6 && t.force <= TIER[at[i].tier].force)
        .sort((a, b) => worth(b) - worth(a));
      for (const i of able) {
        if (spent(t)) break;
        if (landed.some((x) => Math.abs(x - ev[i].atSec) < (BIG(t) ? (input.told ? 14 : 9) : 7))) continue;
        // Room for the signature comes from the supporting effects beside it, never from another signature.
        const near = !BIG(t) ? [] : [...ev.keys()].filter((k) => k !== i && Math.abs(ev[k].atSec - ev[i].atSec) < BIG_ANY_SEC && (ev[k].vfx ?? []).some((u) => BIG(techniqueById(u.technique)!)));
        if (near.some((k) => (ev[k].vfx ?? []).some((u) => BIG(techniqueById(u.technique)!) && !support.has(u.technique)))) continue;
        const here = ev[i].vfx ?? [];
        if (here.some((u) => !support.has(u.technique))) continue;
        const p = paramsOf(lead, t, i);
        if (!p) break;
        ev[i].vfx = [];
        if (!lay(i, lead, t, p)) {
          ev[i].vfx = here;
          continue;
        }
        for (const k of near) ev[k].vfx = (ev[k].vfx ?? []).filter((u) => !BIG(techniqueById(u.technique)!));
        for (let k = decisions.length - 1; k >= 0; k--) if (decisions[k].event === i || (near.includes(decisions[k].event) && BIG(techniqueById(decisions[k].technique)!))) decisions.splice(k, 1);
        clean.delete(i);
        could.delete(t.id);
        landed.push(ev[i].atSec);
        say(i, t, "one of the clearest shots for it in this footage");
      }
    }
  }

  // Any other signature that never found a shot gets the best one left.
  for (const s of main.filter((x) => x.role === "signature")) {
    const t = techniqueById(s.technique);
    if (!t || last.has(t.id) || banned.includes(t.id) || !t.effects.length) continue;
    const room = [...ev.keys()].filter((i) => !ev[i].layer && pinOf[i] < 0 && !(at[i].sings && NOT_ON_LIPS.has(t.id)) && ev[i].durSec >= (MIN_SEC[t.id] ?? 0.4) && carries(t, at[i].look, at[i].where).ok && suits(s, at[i].look) > 0 && !taken(i, t));
    const free = room.filter((i) => new Set((ev[i].vfx ?? []).map((u) => u.technique)).size < recipe.maxPerShot);
    const i = free.sort((a, b) => (at[b].look?.person ?? 0.5) + (clean.has(b) ? 0 : 0.5) + ev[b].durSec * 0.1 - ((at[a].look?.person ?? 0.5) + (clean.has(a) ? 0 : 0.5) + ev[a].durSec * 0.1))[0];
    const p = i === undefined ? null : paramsOf(s, t, i);
    if (i === undefined || !p) {
      miss(t, i === undefined ? "no shot is long and clear enough for it" : "there is no title or hook word to build");
      continue;
    }
    if (lay(i, s, t, p)) {
      clean.delete(i);
      could.delete(t.id);
      say(i, t, "the best shot for it in this footage");
    }
  }

  // ----- the person's own picks, shot by shot -------------------------------------------
  pins.forEach((pin, n) => {
    const mine = [...ev.keys()].filter((i) => pinOf[i] === n && !ev[i].layer);
    for (const t of pin.techniques.map((id) => techniqueById(id)).filter((x): x is VfxTechnique => !!x && canRender(x))) {
      if (!t.effects.length) continue;
      const able = mine.filter((i) => (!!pin.moment || carries(t, at[i].look, at[i].where).ok) && !(at[i].sings && NOT_ON_LIPS.has(t.id)) && ev[i].durSec >= Math.min(0.5, MIN_SEC[t.id] ?? 0.4) && !taken(i, t));
      if (!able.length) {
        const why = mine.map((i) => (at[i].sings && NOT_ON_LIPS.has(t.id) ? "it would cover or break the lip sync" : carries(t, at[i].look, at[i].where).why)).find(Boolean) ?? "the shot is too short, or another effect already does that job there";
        miss(t, why);
        continue;
      }
      // A hit happens once, where the music is strongest; anything longer runs through the whole shot.
      const on = t.span === "hit" ? [[...able].sort((a, b) => Number(!!at[b].drop) - Number(!!at[a].drop) || (at[b].hits[0]?.strength ?? 0) - (at[a].hits[0]?.strength ?? 0) || ev[b].durSec - ev[a].durSec)[0]] : able;
      const s = step(t.id, "signature", ["any"], 1, [Math.max(t.range[0], 0.7), t.range[1]], "any", pin.moment?.params);
      for (const i of on) {
        const p = paramsOf(s, t, i);
        if (!p) {
          miss(t, "there is no title or hook word to build");
          break;
        }
        if (lay(i, s, t, p)) say(i, t, pin.moment?.why ?? "you put it on this shot");
        else miss(t, "too many flashes close together there");
      }
    }
  });

  // ----- finishing: film stock over most shots ------------------------------------
  for (const s of recipe.steps.filter((x) => x.role === "finish" || techniqueById(x.technique)?.id === "analog-finish")) {
    const t = techniqueById(s.technique);
    if (!t || banned.includes(t.id)) continue;
    let due = 1;
    ev.forEach((e, i) => {
      if (!s.when.some((w) => at[i].when.has(w)) || e.layer || (pinOf[i] >= 0 && !pins[pinOf[i]].techniques.length)) return;
      due += s.share;
      if (due < 1 || taken(i, t)) return;
      if (lay(i, s, t, s.params ?? {})) due -= 1;
    });
    if (last.has(t.id) && !decisions.some((d) => d.technique === t.id)) say(last.get(t.id)!, t, "the finish on most shots");
  }

  // One face seen through another is a mistake, in a join as much as in a blend.
  const faced = (i: number) => (at[i]?.look?.faces ?? 0) > 0;

  // ----- two-shot transitions --------------------------------------------------------
  const calm = banned.includes("signal-corruption");
  const joins = recipe.joins.map((id) => techniqueById(id)).filter((t): t is VfxTechnique => !!t && canRender(t) && !!t.joins?.length && !banned.includes(t.id) && !(calm && GLITCHY_JOINS.has(t.id)));
  let pay = 0.4;
  const match = techniqueById("camera-matched-cut")!;
  let matched = 0;
  let prev = "";
  const joined = new Map<string, number>();
  for (let i = 1; i < ev.length && joins.length; i++) {
    const e = ev[i];
    const tier = at[i].tier;
    pay = Math.min(2, pay + (strength > 0 ? TIER[tier].share(recipe.joinShare) : recipe.joinShare) * (at[i].when.has("section") ? 2 : 1));
    // A two-shot effect needs two shots: inside one take it is only a tic.
    if (setPiece.has(e.id)) continue; // it arrives on a cut, on the beat
    // Two cameras already going the same way: the oldest seamless cut there is, and it costs the style nothing.
    if (input.craft !== false && !banned.includes(match.id) && matched < AT_MOST[match.id] * songs && !e.layer && !ev[i - 1].layer && !ev[i - 1].vfxIn && !e.transitionIn && e.slot !== ev[i - 1].slot && !at[i].drop && prev !== match.id
      && Math.min(e.durSec, ev[i - 1].durSec) * 0.48 >= match.hitSec! * 0.8 && sameWay(at[i - 1].look, at[i].look) > 0.8) {
      e.transitionIn = { id: "dissolve", durSec: r3(Math.round(match.hitSec! * EDL_FPS) / EDL_FPS) };
      e.vfxIn = { id: match.joins![0], technique: match.id, intensity: 0.8 };
      matched++;
      prev = match.id;
      say(i, match, "both cameras are already moving the same way");
      continue;
    }
    prev = prev === match.id ? "" : prev;
    if (pay < 1 || e.layer || ev[i - 1].layer || ev[i - 1].vfxIn || e.slot === ev[i - 1].slot) continue;
    const hitsAtStart = (e.vfx ?? []).some((u) => u.fromSec < 0.35 && techniqueById(u.technique)?.span === "hit");
    const room = Math.min(e.durSec, ev[i - 1].durSec) * 0.48;
    const [soft, hard] = TIER[tier].join;
    const fit = joins
      // The song decides how hard: nothing that slams in a quiet part, nothing sleepy on a loud one. A transition seen
      // twice makes way for one that has not been, and three of the same in a song is a habit: after that a cut is a cut.
      .filter((t) => (asked.includes(t.id) || (t.force >= soft && t.force <= hard)) && (t.id !== prev || asked.includes(t.id)) && (joined.get(t.id) ?? 0) < Math.round(3 * songs) && !(t.id === "mask-transition" && faced(i)) && !(HOLDS.has(t.id) && at[i - 1].sings) && (t.hitSec ?? 0.6) * 0.62 <= room && (!t.flashes || roomToFlash(e.atSec)) && !(hitsAtStart && t.force > 0.5))
      .map((t) => ({ t, cost: Math.abs(t.force - at[i].arousal) + (joined.get(t.id) ?? 0) * 0.3 + joins.indexOf(t) * 0.02 - (asked.includes(t.id) ? 1 : 0) }))
      .sort((a, b) => a.cost - b.cost)[0]?.t;
    if (!fit) continue;
    // In the quiet parts a transition takes its time.
    const durSec = Math.max(6, Math.round(Math.min((fit.hitSec ?? 0.6) * (tier === "quiet" ? 1.4 : 1), 2, room) * EDL_FPS)) / EDL_FPS;
    // The compositor writes the same frames into both shots across the overlap,
    // so the join underneath has to be a plain blend.
    e.transitionIn = { id: "dissolve", durSec: r3(durSec) };
    e.vfxIn = { id: fit.joins![0], technique: fit.id, intensity: r3(clamp((fit.range[0] + (fit.range[1] - fit.range[0]) * at[i].arousal) * strength, 0.2, 1)) };
    joined.set(fit.id, (joined.get(fit.id) ?? 0) + 1);
    if (fit.flashes) flashes.push(e.atSec);
    pay -= 1;
    prev = fit.id;
    say(i, fit, at[i].when.has("section") ? "it carries one section into the next" : tier === "quiet" ? "the song is quiet here, so the change is slow" : tier === "loud" ? "the song is loud here, so the change hits" : "it connects these two shots");
  }

  // ----- faces never melt into faces ---------------------------------------------------
  ev.forEach((e, i) => {
    if (i && e.transitionIn && !e.vfxIn && SEE_THROUGH.has(e.transitionIn.id) && faced(i) && faced(i - 1)) e.transitionIn = { ...e.transitionIn, durSec: Math.min(e.transitionIn.durSec, SOFT_CUT_SEC) };
    if (e.layer?.mode === "double-exposure" && faced(i)) delete e.layer;
  });

  // ----- one voice at a time: drop filters that fight the compositor -----------------
  for (const [i, e] of ev.entries()) {
    if (strength > 0 && at[i].tier === "quiet") e.fx = e.fx.filter((f) => GENTLE.has(f.id)).slice(0, 1);
    // A full-screen glare hides the very hit it was meant to sell.
    e.fx = e.fx.filter((f) => f.id !== "light-burst" && !(calm && GLITCHY.has(f.id)));
    if (e.fx.some((f) => FOLDS.has(f.id)) && (look(e)?.faces ?? 0) > 0) e.fx = e.fx.filter((f) => !FOLDS.has(f.id));
    if (!e.vfx?.length) {
      delete e.vfx;
      if (!e.vfxIn) delete e.vfxIn;
      continue;
    }
    const pinned = e.vfx.some((u) => techniqueById(u.technique)?.needs.includes("steady-camera"));
    e.fx = e.fx.filter((f) => !FIGHTS.has(f.id) && !(pinned && (f.id === "camera-shake" || f.id === "handheld-drift")));
    if (!e.vfxIn) delete e.vfxIn;
  }

  const inOrder = decisions.sort((a, b) => a.event - b.event);
  return { edl, decisions: inOrder, couldNot: [...could.values()].filter((c) => !last.has(c.technique)), clean: ev.filter((e) => !e.vfx?.length).length };
}

/** "Fireline Orbit ×4, Ember Pass ×9" — the receipt line, from the timeline itself. */
export function countTechniques(edl: Edl): { id: string; name: string; times: number }[] {
  const n = new Map<string, number>();
  for (const e of edl.events) {
    for (const id of new Set((e.vfx ?? []).map((u) => u.technique))) n.set(id, (n.get(id) ?? 0) + 1);
    if (e.vfxIn) n.set(e.vfxIn.technique, (n.get(e.vfxIn.technique) ?? 0) + 1);
  }
  return [...n].map(([id, times]) => ({ id, name: techniqueById(id)?.name ?? id, times })).sort((a, b) => b.times - a.times);
}

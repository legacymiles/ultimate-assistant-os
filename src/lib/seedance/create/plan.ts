// ---------------------------------------------------------------------------
// Create — the one-click chat in front of the studio.
//
// The owner drops a song, a few photos and a sentence about the video they want.
// This file turns that conversation into the director engine's input, the
// engine's output back into a short reply a person reads in five seconds, and
// the plan into the Score the existing render pipeline already knows how to
// film (score.ts → toStoryboard → the bridge's /film).
//
// Pure. The page (components/seedance/create) owns the audio, the photos and
// the network; everything here is tested without them.
// ---------------------------------------------------------------------------

import type { MusicMap } from "../audio/music-map";
import type { AudioTimeline, Line } from "../audio/timeline";
import { COVERAGE_KINDS, rebalance, type CoverageKind, type CoverageMix } from "../direction/coverage";
import type { Direction, SlotPlan } from "../direction/director";
import { BUILT_IN_PRESETS } from "../presets/library";
import type { DirectorPreset } from "../presets/types";
import { nameKey } from "../treatment/material";
import type { VisualPlan } from "../treatment/types";
import type { Score, ScoreShot } from "../score";
import { composition as compositionOf } from "../taxonomy";
import type { LipRange } from "../types";

/** A photo the owner attached, in the order they attached them (Subject 1, 2…). */
export interface CreateRef {
  name: string;
  /** What the photo is for. The first person photo is the artist. */
  role: "artist" | "place" | "look";
}

// ----- choosing the director -------------------------------------------------

/** Genre words → the director built for that sound. Order matters: specific first. */
const GENRE_WORDS: { words: string[]; preset: string }[] = [
  { words: ["drill", "grime", "underground", "boom bap", "gritty"], preset: "streetframe-collage" },
  { words: ["rap", "hip hop", "hip-hop", "trap", "bars"], preset: "detonation-theory" },
  { words: ["r&b", "rnb", "soul", "slow jam", "sensual"], preset: "velvet-suspension" },
  { words: ["house", "techno", "edm", "club", "rave", "dance music"], preset: "neon-velocity" },
  { words: ["experimental", "ambient", "dreamlike", "surreal", "psychedelic"], preset: "liquid-reverie" },
  { words: ["country", "folk", "americana", "small town"], preset: "golden-hour-road" },
  { words: ["rock", "metal", "punk", "band", "guitar"], preset: "handheld-riot" },
];

/**
 * The director a prompt asks for: by name first ("make it velvet noir"), then
 * by genre words. Null when the words say nothing either way — the page keeps
 * whatever is selected.
 */
export function presetFromText(text: string, presets: DirectorPreset[] = BUILT_IN_PRESETS): DirectorPreset | null {
  const t = ` ${text.toLowerCase().replace(/[^a-z0-9&\- ]+/g, " ")} `;
  const named = presets.find((p) => t.includes(` ${p.name.toLowerCase()} `) || t.includes(` ${p.id.replace(/-/g, " ")} `));
  if (named) return named;
  for (const g of GENRE_WORDS) {
    if (g.words.some((w) => t.includes(` ${w} `))) return presets.find((p) => p.id === g.preset) ?? null;
  }
  return null;
}

// ----- follow-up instructions -------------------------------------------------

export interface Intent {
  preset?: DirectorPreset;
  /** Coverage changes, applied with `rebalance` so the mix stays at 100. */
  coverage?: { kind: CoverageKind; by: number }[];
  surprise?: number;
  variation?: boolean;
  aspect?: "16:9" | "9:16" | "1:1";
}

const KIND_WORDS: { kind: CoverageKind; words: string[] }[] = [
  { kind: "broll", words: ["b-roll", "broll", "b roll", "atmosphere", "scenery", "city shots"] },
  { kind: "performance", words: ["performance", "singing", "on camera", "of her", "of him", "of the artist", "lip sync"] },
  { kind: "lyrical", words: ["story", "storytelling", "narrative", "literal"] },
  { kind: "emotional", words: ["mood", "emotion", "metaphor", "symbolic", "feeling"] },
  { kind: "detail", words: ["detail", "close-up", "close up", "closeups", "inserts"] },
];

/**
 * What a follow-up message asks to change. Plain-language and forgiving:
 * "more B-roll", "less of her singing", "no surprise", "try another take",
 * "make it vertical", "use Velvet Noir". Anything it does not recognise is
 * still used — as part of the vision text the director reads.
 */
export function parseIntent(text: string): Intent {
  const t = text.toLowerCase();
  const out: Intent = {};
  const preset = presetFromText(text);
  if (preset && (/\b(use|try|switch|make it|go with|as)\b/.test(t) || t.includes(preset.name.toLowerCase()))) out.preset = preset;
  const changes: { kind: CoverageKind; by: number }[] = [];
  for (const { kind, words } of KIND_WORDS) {
    for (const w of words) {
      const i = t.indexOf(w);
      if (i < 0) continue;
      const before = t.slice(Math.max(0, i - 18), i);
      if (/\b(more|extra|lots of|plenty of|add)\b/.test(before)) changes.push({ kind, by: 12 });
      else if (/\b(less|fewer|not so much|cut the|no more)\b/.test(before)) changes.push({ kind, by: -12 });
      else continue;
      break;
    }
  }
  if (changes.length) out.coverage = changes;
  if (/\bno (visual )?surprises?\b|\bwithout (a |the )?surprise/.test(t)) out.surprise = 0;
  else if (/\bmore (visual )?surprises?\b|\bmore unexpected\b|\bweirder\b/.test(t)) out.surprise = 0.9;
  if (/\b(another take|try again|different version|reroll|re-roll|shuffle)\b/.test(t)) out.variation = true;
  if (/\b(vertical|9:16|tiktok|reels?|shorts?)\b/.test(t)) out.aspect = "9:16";
  else if (/\b(square|1:1)\b/.test(t)) out.aspect = "1:1";
  else if (/\b(widescreen|16:9|horizontal|youtube)\b/.test(t)) out.aspect = "16:9";
  return out;
}

/** Apply an intent's coverage changes to a mix — always still 100. */
export function applyCoverage(mix: CoverageMix, changes: { kind: CoverageKind; by: number }[]): CoverageMix {
  return changes.reduce((m, c) => rebalance(m, c.kind, m[c.kind] + c.by), mix);
}

// ----- the reply --------------------------------------------------------------

export interface Reply {
  /** What was measured, in one line. */
  heard: string;
  /** Three short lines: the plan. */
  plan: { label: string; text: string }[];
  /** Director · coverage · cost. */
  meta: string;
  /** What changed since the last plan, when a follow-up changed something. */
  changed?: string;
}

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

function lower(s: string): string {
  return s ? s[0].toLowerCase() + s.slice(1) : s;
}

/**
 * Jarvis's answer: what it heard, then the plan in three lines a person reads
 * at a glance — never the whole treatment. Built from the real direction, so
 * every time and every image named here is what will be filmed. With their own
 * videos added (`clips`), nothing is filmed: it says how those are cut instead,
 * and never promises a picture that is not in them.
 */
export function replyFor(d: Direction, map: MusicMap, preset: DirectorPreset, refs: CreateRef[], clips = 0): Reply {
  const chorus = map.sections.find((s) => s.label === "chorus");
  const drop = map.events.find((e) => e.kind === "drop");
  const heard = [
    `Heard it: ${Math.round(map.bpm)} BPM`,
    map.sections[0] ? `a ${map.sections[0].arousal < 0.45 ? "quiet" : "strong"} open` : "",
    chorus ? `the chorus lands at ${fmt(chorus.startSec)}` : "",
    drop ? `the drop at ${fmt(drop.atSec)}` : "",
  ]
    .filter(Boolean)
    .join(", ")
    .replace(/, ([^,]*)$/, " and $1") + ".";

  const plan: Reply["plan"] = [];
  if (clips > 0) {
    const yours = clips === 1 ? "your video" : `your ${clips} videos`;
    const known = (preset.vfxStyle?.signature ?? []).slice(0, 3).map(lower);
    plan.push(
      { label: "The cut", text: `uses ${yours}, best moments first. Longer looks where the audio is calm, faster cuts where it is loud.` },
      { label: drop ? "The drop" : "The peak", text: known.length ? `is where ${known.join(", ")} ${known.length > 1 ? "hit" : "hits"} hardest, only on shots that can carry ${known.length > 1 ? "them" : "it"}.` : "gets the strongest shots and the fastest cuts." },
      { label: "Every shot", text: `keeps one look: ${preset.grade.stack.map((g) => g.id.replace(/-/g, " ")).join(" and ")} grade.` },
    );
    return { heard, plan, meta: `${preset.name} · ${yours} · free on your PC` };
  }
  const firstWorld = d.slots.find((s) => s.broll && !s.surprise);
  const verse = d.slots.find((s) => s.section === "verse" && s.kind !== "performance");
  if (verse || firstWorld) {
    const what = verse?.kind === "lyrical" ? "tell the story the words set up" : "carry the feeling, not the sentences";
    plan.push({
      label: "Verses",
      text: `${what}.${firstWorld ? ` Between the lines, B-roll: ${lower(firstWorld.broll!.shot).replace(/\.$/, "")}.` : ""}`,
    });
  }
  const sings = d.slots.filter((s) => s.sings);
  const surprise = d.slots.find((s) => s.surprise);
  const chorusText = sings.length
    ? `puts ${refs.some((r) => r.role === "artist") ? "the artist from your photo" : "the artist"} on camera, singing`
    : "opens up the world around the song";
  plan.push({
    label: chorus ? "Chorus" : "The peak",
    text: `${chorusText}.${surprise ? ` ${surprise.surprise!.why[0].toUpperCase()}${surprise.surprise!.why.slice(1)} breaks into one surprise image: ${surprise.surprise!.image}.` : ""}`,
  });
  const artist = refs.findIndex((r) => r.role === "artist");
  const place = refs.findIndex((r) => r.role === "place");
  plan.push({
    label: "Every shot",
    text: artist >= 0
      ? `keeps the face, hair and clothes from your photo${place >= 0 ? ", and the streets look like your location photo" : ""}.`
      : `keeps one look: ${preset.visual.lighting.split(",")[0]}, ${preset.grade.stack.map((g) => g.id.replace(/-/g, " ")).join(" and ")} grade.`,
  });

  const cov = d.coverage.auto ? "coverage auto" : "coverage set by you";
  return {
    heard,
    plan,
    meta: `${preset.name} · ${cov} · ${d.slots.length} shots · free on your GPU`,
  };
}

/** A one-line "what changed" for a follow-up. */
export function changedLine(before: Direction | null, after: Direction, presetBefore: string, presetAfter: string): string | undefined {
  if (!before) return undefined;
  const bits: string[] = [];
  if (presetBefore !== presetAfter) bits.push(`VFX editing style now ${presetAfter}`);
  for (const k of COVERAGE_KINDS) {
    const d = after.coverage.actual[k.id] - before.coverage.actual[k.id];
    if (Math.abs(d) >= 4) bits.push(`${k.name.toLowerCase()} ${d > 0 ? "up" : "down"} to ${after.coverage.actual[k.id]}%`);
  }
  const s0 = before.slots.filter((s) => s.surprise).length;
  const s1 = after.slots.filter((s) => s.surprise).length;
  if (s0 !== s1) bits.push(s1 ? `${s1} surprise${s1 > 1 ? "s" : ""}` : "no surprises");
  if (after.edl.aspectRatio !== before.edl.aspectRatio) bits.push(`${after.edl.aspectRatio} frame`);
  return bits.length ? `Done: ${bits.join(", ")}.` : "Same plan, a fresh take.";
}

// ----- the score the renderer films ------------------------------------------

/** Who is in a slot. */
function hasArtist(s: SlotPlan): boolean {
  return !!(compositionOf(s.composition)?.artist || s.broll?.artist || s.sings);
}

/**
 * The plan as a Score, for the existing film pipeline. Reference photos ride
 * along as Subject numbers: the artist's photo on every shot the artist is in,
 * a location photo on the shots set in the world.
 */
export function scoreFrom(
  d: Direction,
  timeline: AudioTimeline,
  preset: DirectorPreset,
  opts: { title: string; vision: string; refs: CreateRef[]; renderingPrompt: string; plan?: VisualPlan | null },
): Score {
  const artistRef = opts.refs.findIndex((r) => r.role === "artist") + 1;
  const placeRefs = opts.refs.map((r, i) => (r.role === "place" ? i + 1 : 0)).filter(Boolean);
  const lookRefs = opts.refs.map((r, i) => (r.role === "look" ? i + 1 : 0)).filter(Boolean);
  const lines: Line[] = timeline.lines ?? [];

  const told = opts.plan?.scenes.length ? opts.plan : null;
  const m = told?.material;
  const artistName = "THE ARTIST";
  const shots: ScoreShot[] = d.slots.map((s) => {
    const p = s.planned;
    const artist = p ? p.characters.some((c) => nameKey(c) === nameKey(artistName)) : hasArtist(s);
    const references = [
      ...(artist && artistRef > 0 ? [artistRef] : []),
      ...(!artist || s.kind === "broll" ? placeRefs : []),
      ...lookRefs,
    ].slice(0, 3);
    const action = s.surprise
      ? `${s.surprise.image}. ${s.surprise.composition}`
      : s.action || compositionOf(s.composition)?.direction || "";
    return {
      id: `c${s.index + 1}`,
      title: s.title,
      atSec: s.startSec,
      action,
      because: s.because,
      framing: p && !p.surprise && p.type !== "performance" ? (p.type === "storyline" ? "medium" : "wide") : s.kind === "detail" ? "extreme close-up" : s.sings ? "medium close-up on the performer" : s.kind === "broll" ? "wide" : "medium",
      move: "",
      cameraNote: p?.camera || preset.visual.camera,
      lensMm: s.kind === "detail" ? 100 : s.kind === "broll" ? 24 : 35,
      aperture: s.kind === "detail" ? "f/2" : "f/2.8",
      location: p?.location ?? "",
      beats: [],
      link: s.continuous ? "continuous" : "cut",
      carry: p?.continuity.join("; ") ?? "",
      endsOn: "",
      references,
      cast: p ? p.characters.filter((c) => nameKey(c) !== nameKey(artistName) || artistRef > 0) : artist && artistRef > 0 ? [artistName] : [],
      locked: false,
    };
  });

  // Sing exactly where a singing slot meets a sung line.
  const lipsync: LipRange[] = [];
  for (const s of d.slots.filter((x) => x.sings)) {
    for (const l of lines) {
      const a = Math.max(s.startSec, l.startSec);
      const b = Math.min(s.startSec + s.durSec, l.endSec);
      if (b - a > 0.4) lipsync.push({ id: `lip-${lipsync.length + 1}`, startSec: a, durationSec: b - a });
    }
  }

  return {
    id: "create",
    name: opts.title,
    mode: "music-video",
    aspectRatio: d.edl.aspectRatio,
    logline: m?.concept || opts.vision,
    story: m ? [m.concept, m.message, m.ending].filter(Boolean).join(" ") : opts.vision,
    world: m?.locations.map((l) => `${l.name}: ${l.look}`).join("; ") || opts.vision || preset.visual.concept,
    look: opts.renderingPrompt,
    mood: `${preset.name}: ${preset.description}`,
    lens: preset.visual.lens,
    lighting: m?.lighting || preset.visual.lighting,
    grade: preset.grade.stack.map((g) => g.id.replace(/-/g, " ")).join(", "),
    palette: (m?.palette.length ? m.palette : preset.visual.palette).slice(0, 6),
    wardrobe: artistRef > 0 ? "exactly as in the artist's reference photo, the same in every shot" : "",
    soundscape: "",
    cast: [...(artistRef > 0
      ? [{ id: "artist", name: "THE ARTIST", look: "exactly the person in the reference photo — face, hair, skin, build and clothes", subject: artistRef, turnsAt: null, turnsInto: "" }]
      : []), ...(m?.characters ?? []).filter((c) => nameKey(c.name) !== nameKey(artistName)).map((c, i) => ({ id: `cast-${i + 1}`, name: c.name, look: c.look, subject: null, turnsAt: null, turnsInto: "" }))],
    places: (m?.locations ?? []).map((l, i) => ({ id: `place-${i + 1}`, name: l.name, look: [l.look, l.light].filter(Boolean).join("; ") })),
    shots,
    lipsync,
    timeline,
  };
}

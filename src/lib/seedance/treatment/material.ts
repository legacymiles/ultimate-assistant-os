// ---------------------------------------------------------------------------
// The creative decisions: how the director is asked, and how the answer is made
// safe. One question about the whole song, with the brief first.
// ---------------------------------------------------------------------------

import type { MusicMap } from "../audio/music-map";
import { hookLines } from "../audio/music-map";
import type { Line } from "../audio/timeline";
import { GENRES, genreOf, type GenreNotes } from "./genre";
import { creativeOf, leadOf, outlineFor } from "./outlines";
import {
  ACTS, APPROACHES, LYRIC_ROLES, MEANINGS,
  type Act, type Approach, type BrollIdea, type Character, type Location, type LyricRole, type Material, type Meaning, type Moment, type Motif, type PerformanceSetup, type Reading, type ReadingOption, type StoryBeat,
} from "./types";

/** One of the person's own videos, in words, as somebody saw it. */
export interface ClipNote { id: string; name: string; durationSec: number; about?: string }

export interface BriefInput {
  title: string;
  /** The person's own words: THE creative brief. */
  brief: string;
  /** Plain facts about the music (songFacts). */
  facts: string;
  lines: Line[] | null;
  /** The chosen VFX editing style, for the finish only. */
  style?: string;
  genre: GenreNotes;
  artist: boolean;
  clips?: ClipNote[];
  /** Length of the song, so a long one gets more to say. */
  durationSec?: number;
  /** Pictures already used in an earlier take. */
  avoid?: string[];
  /** The art styles and VFX editing styles there are, one per line as `id: what it does`. */
  looks?: string;
  vfxStyles?: string;
  /** Pictures the person gave as a guide, and what each is for. */
  pictures?: string[];
  /** The story as it stands, and what the person now wants different. */
  change?: { before: Material; ask: string };
}

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
export const clipLabel = (i: number) => `clip ${i + 1}`;

/** What the music does, in words a director can plan against. Measured, never guessed. */
export function songFacts(map: MusicMap): string {
  const big = map.events.filter((e) => ["drop", "vocal-in"].includes(e.kind) || (e.kind === "accent" && e.strength > 0.85)).slice(0, 14);
  return [
    `Length ${fmt(map.durationSec)} (${map.durationSec.toFixed(1)} s), ${map.bpm.toFixed(0)} BPM. Shape: ${map.arc}.`,
    `Sections: ${map.sections.map((s) => `${s.startSec.toFixed(1)}-${s.endSec.toFixed(1)}s ${s.label}, energy ${s.energy.toFixed(2)}${s.rising ? " rising" : ""}, ${s.vocals > 0.15 ? "sung" : "instrumental"}`).join("; ")}.`,
    big.length ? `Events: ${big.map((e) => `${e.kind} ${e.atSec.toFixed(1)}s`).join(", ")}.` : "",
    map.silences.length ? `Pauses: ${map.silences.slice(0, 6).map((s) => `${s.startSec.toFixed(1)}s`).join(", ")}.` : "",
  ].filter(Boolean).join("\n");
}

const SHAPE = `{
"title":"the film's name, 2 to 6 words, specific to this story","heard":"what the person asked for, said back to them in one plain sentence that starts with \"You want\"","look":"","vfx_style":"","concept":"the whole video in two short, vivid sentences","message":"what the audience should feel or understand","genre":"","approach":"story-led|performance-led|atmosphere-led|balanced",
"cinematography":"","lighting":"","palette":["#rrggbb x4"],"atmosphere":"","performance_style":"","rhythm":"","transitions":"","ending":"the last image and why it ends there",
"characters":[{"name":"SHORT NAME IN CAPS","look":"face, age, build, clothes: fixed for the whole video","role":""}],
"locations":[{"name":"the ...","look":"","light":""}],
"motifs":[{"image":"one concrete object or image that comes back","meaning":""}],
"story":[{"act":"setup|development|turn|resolution","title":"2 to 5 words","event":"one filmable event, present tense","purpose":"","emotion":"","characters":["NAME"],"location":"the ...","camera":"","meaning":"literal|metaphorical|symbolic|atmospheric","at_sec":0,"clip":""}],
"broll":[{"title":"2 to 5 words","visual":"","purpose":"what it adds","camera":"","location":"","meaning":"metaphorical|symbolic|atmospheric","at_sec":0,"clip":""}],
"performance":[{"title":"2 to 5 words","setup":"where and how the artist performs, tied to the story's world","location":"","framing":"","when":"hook|intimate|peak|any","clip":""}],
"readings":[{"from_sec":0,"to_sec":0,"line":"","deeper":"what it really says","device":"metaphor|double meaning|irony|slang|reference|plain|...","emotion":"","options":[{"role":"literal|emotional|metaphorical|narrative|performance|atmospheric|callback|none","visual":"","fit":0,"impact":0,"originality":0}]}],
"moments":[{"visual":"a picture nobody would predict from the words","meaning":"","where":"drop|hook|bridge|ending"}]}`;

export function treatmentPrompt(q: BriefInput): string {
  const sheet = (q.lines ?? []).map((l) => `[${l.startSec.toFixed(1)}] ${l.text}`).join("\n").slice(0, 7000);
  const clips = q.clips ?? [];
  const sec = q.durationSec ?? 180;
  // Filmed clips are short, so a cut from footage moves through its story faster than a generated one.
  const events = Math.round(Math.max(5, Math.min(14, clips.length ? Math.min(sec / 9, clips.length * 0.6) : sec / 20 + 1)));
  return [
    "You are directing a professional music video. Decide the whole production before anyone films a shot.",
    q.brief
      ? `THE BRIEF, from the person making the video. It decides what the video is about, and it may bring in people, events and places the lyrics never mention. If it and the lyrics disagree, follow the brief and keep the lyrics' real feeling:\n"""${q.brief}"""`
      : "There is no brief. Work out what the song is really about and choose one clear concept.",
    `THE MUSIC, measured:\n${q.facts}`,
    `GENRE REFERENCE (a reference, not a template): ${q.genre.name}. ${q.genre.notes}`,
    q.style ? `They already chose the editing style: ${q.style}. Give its id back as vfx_style if asked. It is added after the story and is never part of it.` : "",
    q.vfxStyles || q.looks ? `Choose the finish that suits this story by id. look, one of:\n${q.looks ?? ""}\nvfx_style, one of:\n${q.vfxStyles ?? ""}\nWeigh them all: a tender story wants a quiet one, comedy a playful one. Only a truly violent song wants destruction. Answer with the ids only.` : "",
    q.pictures?.length ? `PICTURES the person gave. The story must use them this way: ${q.pictures.join("; ")}.` : "",
    q.artist ? "There is a reference photo of the artist: call them THE ARTIST and never describe their face." : "Call the performer THE ARTIST.",
    clips.length
      ? `THE FOOTAGE. The video is cut ONLY from these clips the person filmed. Build the story from what is really in them and in the clip field name the one that shows each beat, B-roll idea and performance. Never invent something no clip shows:\n${clips.map((c, i) => `${clipLabel(i)} (${c.durationSec.toFixed(0)} s): ${c.about || c.name}`).join("\n").slice(0, 6000)}`
      : "",
    q.avoid?.length ? `Already used in an earlier version, so find something else: ${q.avoid.slice(0, 20).join("; ")}.` : "",
    `RULES
- Lyrics are inspiration, not instructions. Never act out a line just because it names an object or an action. Read slang, metaphor, jokes, double meanings and references for what they mean.
- readings: the 5 to 9 passages that matter most, across the whole song. Give each 2 or 3 genuinely different options and score them honestly 0-10. "none" (keep the running scene) and "performance" are real answers. Literal only when the literal picture is truly the strongest.
- story: about ${events} events in order that happen to the same people, one causing the next, with a real turn and an ending. A new verse continues the story; it never restarts it. The last event IS the ending you describe. If the brief is about a mood rather than events, use fewer.
- broll: ${clips.length ? `up to ${Math.max(3, Math.min(10, clips.length - events))}` : "8 to 12"} images from the same world that add feeling the lyrics don't already say. Each different. No filler, no stock clichés (lone figure on a rooftop, spinning in a field, generic neon alley).
- performance: 3 or 4 setups in places that belong to the story. None if the brief says the artist is not in it.
${clips.length ? `- Clips: every event is ONE moment. Never join two moments with "then" and never describe a clip as something it is not. "clip" may name two or three clips that show the same moment ("clip 4, clip 9"). Give each clip one job in the whole video, use as many different clips as you can, and leave out a clip that does not belong.\n` : ""}- moments: 2 or 3. Striking, strange if it helps, right for the concept.
- The story is what people do and feel in a real place. Effects are added later by somebody else, so never write blasts, shockwaves, cracking walls, glitches, "the drop" or "on the beat" into it, unless the brief asks for them.
- The film's name comes from its central scene. Never name a thing in it that no scene shows.
- Every event, B-roll idea and performance has a title of 2 to 5 words an audience would understand, never a camera or music term.
- Say each picture once. No event repeats another with small changes.
- Every visual is one concrete, filmable picture: who, what, where. No words on screen, no brand names, no real public people.`,
    sheet ? `LYRICS (seconds in brackets):\n${sheet}` : "There are no lyrics: direct it from the brief and the music. Leave readings empty.",
    q.change ? `YOU ALREADY WROTE THIS TREATMENT:\n${JSON.stringify(slim(q.change.before, q.clips))}\n\nTHE PERSON NOW SAYS: """${q.change.ask}"""\nChange what they ask for and whatever truly has to follow from it. Copy everything else word for word, the title and concept included unless the change makes them untrue. Reply with the whole treatment.` : "",
    `Reply with JSON only, in this shape:\n${SHAPE}`,
  ].filter(Boolean).join("\n\n");
}

/** The treatment in the shape it was asked for, so a change can be written into it. */
function slim(m: Material, clips: ClipNote[] = []) {
  const n = (x: { clip?: string; more?: string[] }) => [x.clip, ...(x.more ?? [])].flatMap((id) => { const i = clips.findIndex((c) => c.id === id); return i < 0 ? [] : [clipLabel(i)]; }).join(", ");
  const { performanceStyle, vfxStyle, source: _s, readings: _r, story, broll, performance, ...rest } = m;
  return {
    ...rest, performance_style: performanceStyle, vfx_style: vfxStyle ?? "",
    story: story.map(({ clip, more, ...b }) => ({ ...b, clip: n({ clip, more }) })),
    broll: broll.map(({ clip, more, ...b }) => ({ ...b, clip: n({ clip, more }) })),
    performance: performance.map(({ clip, more, ...b }) => ({ ...b, clip: n({ clip, more }) })),
  };
}

// ----- the answer, made safe ---------------------------------------------------

const str = (v: unknown, n = 300) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, n) : "");
const rows = (v: unknown, n: number) => (Array.isArray(v) ? v.slice(0, n).filter((x): x is Record<string, unknown> => !!x && typeof x === "object") : []);
const one = <T extends string>(v: unknown, of: readonly T[], or: T): T => (of.includes(v as T) ? (v as T) : or);
const ten = (v: unknown) => Math.max(0, Math.min(10, Number(v) || 0));
export const nameKey = (s: string) => s.toLowerCase().replace(/^(the|a|an)\s+/, "").trim();

/** How strong an option is. Serving the brief counts most; a literal answer has to earn its place. */
export const optionScore = (o: ReadingOption) => o.fit * 0.42 + o.impact * 0.33 + o.originality * 0.25 - (o.role === "literal" ? 1 : 0);

const named = (v: unknown) => { const t = str(v, 60).replace(/[."]+$/g, "").replace(/^"/, ""); return t ? { title: t } : {}; };

export function cleanMaterial(raw: unknown, q: BriefInput, durationSec: number): Material | null {
  const o = (raw ?? {}) as Record<string, unknown>;
  const concept = str(o.concept, 500);
  const at = (v: unknown) => {
    const n = v === null || v === "" || v === undefined ? NaN : Number(v);
    return Number.isFinite(n) && n >= 0 && durationSec > 0 ? { at: Math.min(1, n / durationSec) } : {};
  };
  const clip = (v: unknown) => {
    const ids = [...new Set([...(Array.isArray(v) ? v.join(",") : String(v ?? "")).matchAll(/\d+/g)].flatMap((m) => q.clips?.[Number(m[0]) - 1]?.id ?? []))].slice(0, 3);
    return ids.length ? { clip: ids[0], ...(ids.length > 1 ? { more: ids.slice(1) } : {}) } : {};
  };
  const story = rows(o.story, 14).flatMap((r): StoryBeat[] => {
    const event = str(r.event, 420);
    return event
      ? [{ act: one<Act>(r.act, ACTS, "development"), ...named(r.title), event, purpose: str(r.purpose), emotion: str(r.emotion, 80), characters: (Array.isArray(r.characters) ? r.characters : []).map((x) => str(x, 60)).filter(Boolean).slice(0, 4), location: str(r.location, 80), camera: str(r.camera, 200), meaning: one<Meaning>(r.meaning, MEANINGS, "symbolic"), ...at(r.at_sec), ...clip(r.clip) }]
      : [];
  });
  const broll = rows(o.broll, 16).flatMap((r): BrollIdea[] => {
    const visual = str(r.visual, 380);
    const purpose = str(r.purpose);
    // B-roll that cannot say what it adds is filler.
    return visual && purpose ? [{ ...named(r.title), visual, purpose, camera: str(r.camera, 200), location: str(r.location, 80), meaning: one<Meaning>(r.meaning, MEANINGS, "atmospheric"), ...at(r.at_sec), ...clip(r.clip) }] : [];
  });
  // Without a concept and something to show there is no treatment to follow.
  if (!concept || story.length + broll.length < 4) return null;
  const readings = rows(o.readings, 12).flatMap((r): Reading[] => {
    const from = Number(r.from_sec);
    const to = Number(r.to_sec);
    const options = rows(r.options, 4).flatMap((x): ReadingOption[] => {
      const role = one<LyricRole>(x.role, LYRIC_ROLES, "emotional");
      const visual = str(x.visual, 380);
      return visual || role === "none" || role === "performance" ? [{ role, visual, fit: ten(x.fit), impact: ten(x.impact), originality: ten(x.originality) }] : [];
    });
    if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from || from >= durationSec || !options.length) return [];
    const best = [...options].sort((a, b) => optionScore(b) - optionScore(a))[0];
    return [{ fromSec: Math.max(0, from), toSec: Math.min(durationSec, to), line: str(r.line, 240), deeper: str(r.deeper, 400), device: str(r.device, 60), emotion: str(r.emotion, 80), options, role: best.role, visual: best.visual }];
  }).sort((a, b) => a.fromSec - b.fromSec);
  return {
    source: "director", ...named(o.title), ...(str(o.heard) ? { heard: str(o.heard) } : {}), ...(str(o.look, 40) ? { look: str(o.look, 40) } : {}), ...(str(o.vfx_style, 40) ? { vfxStyle: str(o.vfx_style, 40) } : {}), concept, message: str(o.message, 400), genre: str(o.genre, 60) || q.genre.name, approach: one<Approach>(o.approach, APPROACHES, q.genre.approach),
    cinematography: str(o.cinematography, 400), lighting: str(o.lighting, 300), palette: (Array.isArray(o.palette) ? o.palette : []).map((x) => str(x, 9)).filter((x) => /^#[0-9a-f]{6}$/i.test(x)).slice(0, 6),
    atmosphere: str(o.atmosphere, 200), performanceStyle: str(o.performance_style, 300), rhythm: str(o.rhythm, 300), transitions: str(o.transitions, 300), ending: str(o.ending, 400),
    characters: rows(o.characters, 6).flatMap((r): Character[] => (str(r.name, 60) ? [{ name: str(r.name, 60).toUpperCase(), look: str(r.look, 300), role: str(r.role, 120) }] : [])),
    locations: rows(o.locations, 8).flatMap((r): Location[] => (str(r.name, 80) ? [{ name: str(r.name, 80), look: str(r.look, 300), light: str(r.light, 160) }] : [])),
    motifs: rows(o.motifs, 4).flatMap((r): Motif[] => (str(r.image) ? [{ image: str(r.image), meaning: str(r.meaning) }] : [])),
    story, broll,
    performance: rows(o.performance, 6).flatMap((r): PerformanceSetup[] => (str(r.setup) ? [{ ...named(r.title), setup: str(r.setup, 380), location: str(r.location, 80), framing: str(r.framing, 160), when: one(r.when, ["hook", "intimate", "peak", "any"] as const, "any"), ...clip(r.clip) }] : [])),
    readings,
    moments: rows(o.moments, 4).flatMap((r): Moment[] => (str(r.visual) ? [{ visual: str(r.visual, 380), meaning: str(r.meaning), where: one(r.where, ["drop", "hook", "bridge", "ending"] as const, "drop") }] : [])),
  };
}

/** Does the brief keep the artist off screen? */
export const noPerformer = (brief: string) => /\b(no|without|not? any|don'?t (?:want|show|include)|never show)\b[^.!?]{0,24}\b(performance|performing|performer|artist|singer|rapper|lip[\s-]?sync\w*|singing)\b/i.test(brief);

/** No model: an outline that keeps the brief in charge and says the words were not read. */
export function outlineMaterial(q: BriefInput): Material {
  const words = (q.lines ?? []).map((l) => l.text).join(" ");
  const o = outlineFor(q.brief, words);
  const c = creativeOf(o, q.brief, leadOf(q.brief) || "THE ARTIST");
  const hooks = hookLines(q.lines);
  const norm = (t: string) => t.toLowerCase().replace(/[^a-z0-9' ]+/g, " ").replace(/\s+/g, " ").trim();
  const seen = new Set<string>();
  const readings = (q.lines ?? []).flatMap((l): Reading[] => {
    const k = norm(l.text);
    if (!hooks.has(k) || seen.has(k)) return [];
    seen.add(k);
    const pick: ReadingOption = { role: "performance", visual: "", fit: 7, impact: 7, originality: 5 };
    return [{ fromSec: l.startSec, toSec: l.endSec, line: l.text, deeper: "", device: "the hook", emotion: "", options: [pick], role: "performance", visual: "" }];
  }).slice(0, 4);
  const home = c.locations;
  const g = GENRES.find((x) => x.id === q.genre.id) ?? q.genre;
  return {
    source: "outline", concept: q.brief.trim() ? q.brief.trim().slice(0, 400) : `${c.story[0].event}, and where that leads`, genre: q.genre.name, approach: q.brief.trim() ? "story-led" : q.genre.approach,
    cinematography: `${g.camera.calm} in the quiet, ${g.camera.busy} when it lifts`, performanceStyle: "honest and contained in the verses, open in the hook", rhythm: "long holds in the quiet, shorter shots as the song builds", transitions: g.transitions, ...c,
    performance: noPerformer(q.brief) ? [] : [
      { setup: `THE ARTIST performs at ${home[0].name}, as if nobody is watching`, location: home[0].name, framing: "close on the face", when: "intimate" },
      { setup: `THE ARTIST performs straight to camera at ${home[1]?.name ?? home[0].name}, the place moving behind them`, location: home[1]?.name ?? home[0].name, framing: "medium shot, eye level", when: "hook" },
      { setup: `THE ARTIST performs full-body at ${home[1]?.name ?? home[0].name}, small in the frame, the light behind them`, location: home[1]?.name ?? home[0].name, framing: "wide, full body, the camera circling", when: "peak" },
      { setup: `THE ARTIST performs from the edge of ${home[0].name}, half turned away, letting the words go`, location: home[0].name, framing: "profile, medium close", when: "any" },
    ],
    readings,
  };
}

export { genreOf };

// ---------------------------------------------------------------------------
// The story, the way it is told back to the person before anything is made.
//
// A plan is twenty scenes and a page of decisions. What somebody can say yes to
// is a title, one idea, and seven or eight chapters in order, each with how it
// moves. This file turns the one into the other, and turns what they answer
// ("hit harder at the end", "more of her dancing") back into the plan.
//
//   storyOf      plan + song + the person's pacing → the card
//   pacingOf     the card's pacing → the blocks the cut is made with
//   quickChange  the requests that need no model: they are done at once
//   changedIn    which chapters are different now, and which are not
//
// Pure, so the card and the cut can never disagree about what was agreed.
// ---------------------------------------------------------------------------

import type { MusicMap } from "../audio/music-map";
import { momentsOf } from "../direction/energy";
import { PACING, blankDirection, pacing, type DirectionBlock, type PacingId } from "../direction/vfxBlocks";
import type { UserClip } from "../types";
import { paceOfSection } from "../vfx/moments";
import type { Material, PlannedScene, SceneType, VisualPlan } from "./types";

export interface Chapter {
  /** Start and end on the song, which is what stays put when a word changes. */
  id: string;
  title: string;
  text: string;
  type: SceneType;
  startSec: number;
  durSec: number;
  /** The person's clip it leans on, and every clip it uses. */
  clip?: string;
  clips: string[];
  pacing: PacingId;
  /** How strong, 0–1. */
  intensity: number;
  /** The person set this pace; otherwise the song did. */
  picked: boolean;
}

export interface PacePick { pacing: PacingId; intensity: number }
/** By chapter id. */
export type PacePicks = Record<string, PacePick>;

export interface StoryNote { ok: boolean; text: string }

export interface Story {
  title: string;
  idea: string;
  heard: string;
  chapters: Chapter[];
  notes: StoryNote[];
  palette: string[];
  /** The whole film's movement, named and explained. */
  pace: { name: string; line: string };
}

export const TYPE_LINE: Record<SceneType, string> = { performance: "On camera", storyline: "The story", broll: "The world" };

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
export const clock = fmt;

const SMALL = new Set("a an the and or but of to in on at by for with from into over under as is are was were be her his their its it she he they that this then one".split(" "));
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** A name for a scene nobody named: its first few words, ended where a phrase ends. */
export function shortTitle(said: string): string {
  // "The man (bald, white vest) and the woman (pink dress) walk out": the notes on who they are say nothing about the scene.
  const text = said.replace(/\s*\([^)]*\)/g, "").replace(/^the man and the woman\b/i, "They")
    .replace(/^They in (?:sunglasses|coats|hats|masks|costume|white|black) (?=[a-z]+ )/, "They ").replace(/^They with their /, "Their ").replace(/^They in /, "In ").trim();
  const first = text.replace(/^(?:in|on|at|inside|outside) [^,]{3,40}, /i, "").split(/[.;:,(]|\s(?:while|as|and then|before|after|where|until)\s/i)[0].trim();
  const all = first.replace(/\bTHE ARTIST\b/g, "The artist").split(/\s+(?:and|then|to camera|directly)\s/i)[0].split(/\s+/);
  // Long ones end where a phrase ends: before "on the front fender", never inside "the parked | car".
  const end = all.length <= 7 ? all.length : [4, 5, 6, 7].find((n) => SMALL.has(all[n].toLowerCase()) || (/(?:ing|ed|ly)$/i.test(all[n]) && !SMALL.has(all[n - 1].toLowerCase()))) ?? 6;
  const w = all.slice(0, end);
  while (w.length > 2 && SMALL.has(w[w.length - 1].toLowerCase().replace(/[^a-z']/g, ""))) w.pop();
  return cap(w.join(" ").replace(/[^\p{L}\p{N}!?'"]+$/u, "")) || "A quiet moment";
}

const plainWords = (t: string) => cap(t.replace(/\bTHE ARTIST\b/g, "the artist").replace(/\b([A-Z]{3,})\b/g, (x) => x[0] + x.slice(1).toLowerCase()).trim());
const sentence = (t: string) => { const s = plainWords(t); return !s || /[.!?]$/.test(s) ? s : `${s}.`; };

/** The picture itself, without the note the shot carries when a film stays with it or comes back to it. */
const pictureOf = (s: PlannedScene) => s.visual.replace(/[.,\s]*,? (?:again, but changed by|the moment carrying on).*$/i, "").trim();

/** What the treatment called the thing this scene shows. */
function nameOf(m: Material, s: PlannedScene): string {
  if (s.title) return cap(s.title);
  const { list, index } = s.from;
  const given = list === "story" ? m.story[index]?.title : list === "broll" ? m.broll[index]?.title : list === "performance" ? m.performance[index]?.title : undefined;
  return given ? cap(given) : shortTitle(pictureOf(s));
}

/** The scene a chapter is about: what happens beats who sings, who sings beats what surrounds them. */
const weight = (s: PlannedScene) => ({ storyline: 3, performance: 2, broll: 1 })[s.type] + (s.surprise ? 1.5 : 0) + (s.relation === "opens" || s.relation === "ends" ? 1 : 0) + Math.min(1, s.durSec / 12);

/** Scenes gathered into chapters: together while they are one thought, apart where the song turns. */
export function gather(plan: VisualPlan, map: MusicMap): PlannedScene[][] {
  const groups = plan.scenes.map((s) => [s]);
  const total = plan.scenes.reduce((a, s) => a + s.durSec, 0);
  const want = Math.max(3, Math.min(9, Math.round(4 + total / 38)));
  const turns = [...map.sections.map((s) => s.startSec), ...momentsOf(map).drops.map((d) => d.at)];
  const long = total / want;
  while (groups.length > want) {
    let best = 1, cost = Infinity;
    for (let i = 1; i < groups.length; i++) {
      const [a, b] = [groups[i - 1], groups[i]];
      const at = b[0].startSec;
      const len = b[b.length - 1].startSec + b[b.length - 1].durSec - a[0].startSec;
      const same = b.every((s) => a.some((x) => pictureOf(x) === pictureOf(s)));
      const told = a.some((s) => s.type === "storyline") && b.some((s) => s.type === "storyline");
      const c = len / long + (turns.some((t) => Math.abs(t - at) < 1.2) ? 0.9 : 0) + (same ? -1.6 : told ? 0.45 : 0) + (a[0].location && a[0].location === b[0].location ? -0.2 : 0)
        // The first and the last picture of a film keep a chapter of their own as long as they can.
        + (i === 1 || i === groups.length - 1 ? 0.35 : 0);
      if (c < cost) [best, cost] = [i, c];
    }
    groups.splice(best - 1, 2, [...groups[best - 1], ...groups[best]]);
  }
  return groups;
}

/** How a stretch of the song wants to move, before anybody says otherwise. */
export function songPace(map: MusicMap, from: number, to: number): PacingId {
  if (momentsOf(map).drops.some((d) => d.at >= from - 0.6 && d.at < to - 1)) return "explosive";
  // The section it spends most of its time in.
  const s = map.sections.map((x) => ({ x, o: Math.min(to, x.endSec) - Math.max(from, x.startSec) })).sort((a, b) => b.o - a.o)[0]?.x;
  if (!s) return "flow-state";
  const p = paceOfSection(map, s);
  return p === "explosive" ? "impact-cuts" : p;
}

/** A pick outlives a small move of the chapter it was made on. */
function pickFor(picks: PacePicks, id: string, from: number, to: number): PacePick | undefined {
  if (picks[id]) return picks[id];
  let best: PacePick | undefined, share = 0.6;
  for (const [k, p] of Object.entries(picks)) {
    const [a, b] = k.split("-").map(Number);
    const o = (Math.min(to, b) - Math.max(from, a)) / Math.max(1, Math.max(to - from, b - a));
    if (o > share) [best, share] = [p, o];
  }
  return best;
}

export function chaptersOf(plan: VisualPlan, map: MusicMap, picks: PacePicks = {}): Chapter[] {
  const named = new Set<string>();
  const told = new Set<string>();
  let before: string | undefined;
  return gather(plan, map).map((g) => {
    // The same picture is told once, however often the film goes back to it.
    const fresh = (s: PlannedScene) => !told.has(pictureOf(s));
    // Nor is it what two scenes running are about, while the second has anything else to show.
    const of = (s: PlannedScene) => weight(s) + (fresh(s) ? 2 : 0) - (s.clip && s.clip === before ? 5 : 0);
    const main = [...g].sort((a, b) => of(b) - of(a))[0];
    before = main.clip;
    const rest = g.filter((s) => s !== main && pictureOf(s) !== pictureOf(main) && fresh(s));
    const next = rest.find((s) => s.type !== main.type) ?? rest[0];
    for (const s of [main, next]) if (s) told.add(pictureOf(s));
    const startSec = g[0].startSec;
    const durSec = Math.round((g[g.length - 1].startSec + g[g.length - 1].durSec - startSec) * 1000) / 1000;
    const id = `${startSec.toFixed(1)}-${(startSec + durSec).toFixed(1)}`;
    const pick = pickFor(picks, id, startSec, startSec + durSec);
    const pace = pick?.pacing ?? songPace(map, startSec, startSec + durSec);
    const clips = [...new Set(g.flatMap((s) => (s.clip ? [s.clip] : [])))];
    // Two chapters never share a name: the second is called after what is in it.
    const title = [nameOf(plan.material, main), ...(next ? [nameOf(plan.material, next)] : []), shortTitle(pictureOf(main)), ...(next ? [shortTitle(pictureOf(next))] : []), ...["again", "once more", "one last time"].map((x) => `${nameOf(plan.material, main)}, ${x}`)].find((t) => !named.has(t.toLowerCase())) ?? `${nameOf(plan.material, main)}, ${fmt(startSec)}`;
    named.add(title.toLowerCase());
    return {
      id, title, type: main.type, startSec, durSec,
      text: [sentence(pictureOf(main)), next ? sentence(pictureOf(next)) : ""].filter(Boolean).join(" ").slice(0, 330),
      ...(main.clip ?? clips[0] ? { clip: main.clip ?? clips[0] } : {}), clips,
      pacing: pace, intensity: pick?.intensity ?? pacing(pace).defaultIntensity, picked: !!pick,
    };
  });
}

/** "Quiet, then it lifts off": the shape of the bars, said out loud. */
export function nameThePace(ch: Pick<Chapter, "pacing" | "durSec">[]): Story["pace"] {
  const n = ch.map((c) => pacing(c.pacing).n);
  if (!n.length) return { name: "Even all the way", line: "" };
  const third = Math.max(1, Math.round(n.length / 3));
  const avg = (x: number[]) => x.reduce((a, b) => a + b, 0) / Math.max(1, x.length);
  const [a, b, c] = [avg(n.slice(0, third)), avg(n.slice(third, -third)), avg(n.slice(-third))];
  const peak = n.indexOf(Math.max(...n));
  const spread = Math.max(...n) - Math.min(...n);
  const name = spread <= 2 ? (avg(n) >= 7 ? "Full speed, start to finish" : avg(n) <= 3.4 ? "Slow and patient" : "Steady, on the beat")
    : a >= 7 && c >= 7 ? "Hits first, breathes, hits again"
    : a >= 7 ? "Starts loud, lets go"
    : c >= 7 && a <= 5 ? "Quiet, then it lifts off"
    : peak > 0 && peak < n.length - 1 && c < Math.max(...n) - 2 ? "Climbs, breaks, comes home"
    : b > a && b > c ? "Rises and settles" : "Moves with the song";
  return { name, line: "Higher means faster and stronger. Tap any part to change it." };
}

/** Where the shape comes from, so a loud opening on a shy story is explained and can be changed. */
function whyThePace(ch: Chapter[], map: MusicMap): Story["pace"] {
  const p = nameThePace(ch);
  if (ch.some((c) => c.picked)) return p;
  const hit = momentsOf(map).drops[0]?.at;
  return { ...p, line: `${hit === undefined ? "This follows your song." : `This follows your song, which first hits at ${fmt(hit)}.`} Higher is faster and stronger. Tap any part to change it.` };
}

/** The pacing as the cut wants it. What the song chose sets the timing; what the person chose also brings its own look. */
export function pacingOf(chapters: Chapter[]): DirectionBlock[] {
  return chapters.map((c, i) => ({
    ...blankDirection(c.startSec, c.durSec, c.pacing, i + 1),
    id: `story_${c.id}`, intensity: c.intensity, ...(c.picked ? {} : { suggested: true, light: true }),
  }));
}

export interface StoryInput {
  plan: VisualPlan;
  map: MusicMap;
  picks?: PacePicks;
  clips?: Pick<UserClip, "id" | "name" | "performs">[];
  /** What the treatment wanted that nothing filmed shows. */
  missing?: string[];
  /** Did anybody hear words in the song? */
  words?: boolean;
}

export function storyOf(q: StoryInput): Story {
  const { plan, map, clips = [], missing = [] } = q;
  const m = plan.material;
  const chapters = chaptersOf(plan, map, q.picks);
  const used = new Set(chapters.flatMap((c) => c.clips));
  const sings = plan.scenes.some((s) => s.type === "performance");
  const notes: StoryNote[] = [];
  if (clips.length) {
    notes.push({ ok: true, text: "Faces, clothes and what really happened stay exactly as you filmed them. The world around them is what changes." });
    if (sings && clips.some((c) => c.performs)) notes.push({ ok: true, text: "Your performance clips play in real time wherever somebody sings, so no effect bends a mouth away from the words." });
    if (used.size && used.size < clips.length) notes.push({ ok: true, text: `${used.size} of your ${clips.length} videos lead the story. The others fill in as cutaways where they fit.` });
    for (const x of missing.slice(0, 2)) notes.push({ ok: false, text: `Your videos don't show this, so it isn't in the film: ${sentence(x)} Film a few seconds of it and add it if you want it.` });
  } else if (sings) notes.push({ ok: true, text: "Lips are matched to the song wherever somebody sings to camera." });
  if (m.source === "outline") notes.push({ ok: false, text: "This is a first outline from your idea and the song. The full story has not been written yet." });
  if (q.words === false) notes.push({ ok: false, text: "No words were heard in this audio, so the story follows your idea and the music." });
  return {
    title: m.title || titleFrom(m, plan.brief),
    idea: plainWords(m.concept),
    heard: m.heard || heardFrom(plan.brief),
    chapters, notes, palette: m.palette.slice(0, 5), pace: whyThePace(chapters, map),
  };
}

const titleFrom = (m: Material, brief: string) => (m.source === "director" ? shortTitle(m.concept) : m.motifs[0]?.image ? cap(shortTitle(m.motifs[0].image)) : shortTitle(brief || m.concept));
const heardFrom = (brief: string) => (brief.trim() ? `You want: ${brief.trim().replace(/\s+/g, " ").slice(0, 260)}` : "You left the idea to me, so it comes from the song.");

export interface PictureUse { name: string; image?: string; role: "artist" | "place" | "look"; use: string }

/** What each picture they gave does in this film. Only what really happens: a filmed person is never swapped for a photo. */
export function pictureUses(refs: { name: string; url?: string; role: PictureUse["role"] }[], filmed: boolean): PictureUse[] {
  const world = refs.map((r) => r.role).lastIndexOf("place");
  const use = (role: PictureUse["role"], i: number) =>
    !filmed
      ? { artist: "This is who the artist is in every shot they are in.", place: "The scenes are set here.", look: "The light and colour follow this one." }[role]
      : role === "place"
        ? i === world ? "When the place behind you changes, it changes into this one." : "It helps me write the story. The newest place picture is the one you will see."
        : role === "artist" ? "It helps me write the story. Your videos already show the artist, so this face is not put into the film." : "It helps me write the story. The colours come from the art style above.";
  return refs.map((r, i) => ({ name: r.name, image: r.url, role: r.role, use: use(r.role, i) }));
}

// ----- what the person says next ----------------------------------------------------

const MOODS: [RegExp, string, string[]][] = [
  [/\b(?:magical|magic|enchanted|whimsical|fairy ?tale)\b/, "More magical", ["velvet-suspension", "liquid-reverie", "halo-drift"]],
  [/\b(?:dreamy|dreamier|dreamlike|surreal|trippy|psychedelic)\b/, "Dreamier", ["liquid-reverie", "meltdown-morph", "velvet-suspension"]],
  [/\b(?:darker|moodier|moody|grittier|gritty|menacing)\b/, "Darker", ["concrete-atmosphere", "phantom-pressure", "nightwatch-protocol"]],
  [/\b(?:romantic|emotional|tender|nostalgic|intimate|sentimental)\b/, "More tender", ["memory-in-motion", "afterglow-film", "halo-drift"]],
  [/\b(?:playful|fun|funnier|funny|happier|cheeky)\b/, "More playful", ["scribble-warfare", "streetframe-collage", "wallbreak-typography"]],
  [/\b(?:luxurious|expensive|richer|flashy|flashier|iced)\b/, "Richer", ["iced-out-illusions", "floating-assets", "cashfall-cinema"]],
];

export interface QuickChange {
  picks?: PacePicks;
  /** More or less of one kind of scene. */
  lean?: Partial<Record<SceneType, number>>;
  surprise?: number;
  /** A feeling for the whole film: the first editing style here that they do not have yet. */
  mood?: { word: string; styles: string[] };
  /** Tell a different story altogether. */
  another?: boolean;
  /** Said back, when the change is complete as it stands. */
  said?: string;
}

const WHERE: [RegExp, (c: Chapter[], map: MusicMap) => Chapter[]][] = [
  [/\b(?:at |in |near |for )?(?:the )?(?:very )?(end|ending|last (?:part|scene|chorus)|finale|outro)\b/, (c) => c.slice(-Math.max(1, Math.round(c.length / 4)))],
  [/\b(?:the )?(start|beginning|opening|intro|first (?:part|scene))\b/, (c) => c.slice(0, Math.max(1, Math.round(c.length / 4)))],
  [/\b(?:the )?(middle|bridge|breakdown)\b/, (c) => c.slice(Math.floor(c.length / 3), Math.ceil((c.length * 2) / 3))],
  [/\b(?:the )?(drops?)\b/, (c, map) => c.filter((x) => momentsOf(map).drops.some((d) => d.at >= x.startSec - 0.6 && d.at < x.startSec + x.durSec - 1))],
  [/\b(?:the )?(chorus(?:es)?|hooks?)\b/, (c, map) => c.filter((x) => map.sections.some((s) => s.label === "chorus" && Math.min(s.endSec, x.startSec + x.durSec) - Math.max(s.startSec, x.startSec) > x.durSec * 0.4))],
];
const LADDER: PacingId[] = ["slow-burn", "weightless", "flow-state", "pulse", "speed-ramp", "impact-cuts", "rapid-fire", "explosive"];
const step = (id: PacingId, by: number): PacingId => {
  const at = LADDER.indexOf(id);
  return LADDER[Math.max(0, Math.min(LADDER.length - 1, (at < 0 ? LADDER.findIndex((x) => pacing(x).n >= pacing(id).n) : at) + by))] ?? "explosive";
};

/**
 * The requests that are only about how it moves, or how much of something there
 * is. They need nobody to think, so they happen at once. Null = it changes what
 * happens in the story, and that is the director's job.
 */
export function quickChange(text: string, chapters: Chapter[], picks: PacePicks, map: MusicMap): QuickChange | null {
  const t = ` ${text.toLowerCase().replace(/[^a-z0-9:' -]+/g, " ").replace(/\s+/g, " ").trim()} `;
  if (/\b(?:another|different|new) (?:story|idea|concept)\b|\btell me another\b|\bstart over\b/.test(t)) return { another: true };
  // One request per message is done here. Anything joined to it may be about the story, and goes to the director whole.
  if (t.length > 90 || /\b(?:and|also|plus|because|so that|then)\b/.test(t)) return null;

  const named = PACING.find((p) => t.includes(` ${p.name.toLowerCase()} `));
  const faster = /\b(?:faster|quicker|harder|punchier|more energy|more energetic|speed (?:it )?up|hit(?:s)? hard(?:er)?)\b/.test(t);
  const slower = /\b(?:slower|calmer|softer|gentler|less (?:energy|hectic|busy)|slow (?:it )?down|more patient)\b/.test(t);
  if (named || faster || slower) {
    const scene = chapters.filter((c) => c.title.length > 3 && t.includes(c.title.toLowerCase().replace(/[^a-z0-9:' -]+/g, " ").trim()));
    const spot = scene.length ? scene : (() => { for (const [re, f] of WHERE) if (re.test(t)) return f(chapters, map); return null; })();
    const on = spot ?? chapters;
    // "The drop" of a song with no drop: say nothing false, let the director answer it.
    if (!on.length) return null;
    const next = { ...picks };
    for (const c of on) {
      const id = named ? named.id : step(c.pacing, faster ? 2 : -2);
      next[c.id] = { pacing: id, intensity: named ? pacing(id).defaultIntensity : Math.max(0.2, Math.min(1, Math.round((c.intensity + (faster ? 0.15 : -0.15)) * 100) / 100)) };
    }
    const where = on.length === chapters.length ? "The whole film" : on.length === 1 ? `“${on[0].title}”` : `${on.length} scenes`;
    return { picks: next, said: named ? `${where} now move${on.length === 1 || on.length === chapters.length ? "s" : ""} as ${named.name}.` : `${where} now hit${on.length === 1 || on.length === chapters.length ? "s" : ""} ${faster ? "faster and harder" : "slower and softer"}.` };
  }

  // A feeling asked of the whole film is answered by how it is edited. The scenes are what was filmed.
  if (t.length < 64 && /\b(?:make|more|feel|look)\b/.test(t) && !chapters.some((c) => c.title.length > 3 && t.includes(c.title.toLowerCase()))) {
    const m = MOODS.find(([re]) => re.test(t));
    if (m) return { mood: { word: m[1], styles: m[2] } };
  }

  const more = /\b(?:more|extra|add)\b/.test(t), less = /\b(?:less|fewer)\b/.test(t);
  if (more !== less) {
    const by = more ? 0.5 : -0.5;
    if (/\b(?:b-?roll|scenery|atmosphere|world)\b/.test(t)) return { lean: { broll: by }, said: `${more ? "More" : "Less"} of the world around the story.` };
    if (/\b(?:singing|performance|performing|on camera|lip ?sync|rapping)\b/.test(t)) return { lean: { performance: by }, said: `${more ? "More" : "Less"} performance to camera.` };
    if (/\b(?:story|storytelling|plot)\b/.test(t)) return { lean: { storyline: by }, said: `${more ? "More" : "Less"} of the story itself.` };
    if (/\b(?:surprises?|unexpected|weird)\b/.test(t)) return { surprise: more ? 0.9 : 0.1, said: more ? "More pictures nobody sees coming." : "Fewer surprises." };
  }
  return null;
}

/** Which chapters are not what they were. Compared by where they sit on the song. */
export function changedIn(before: Chapter[], after: Chapter[]): string[] {
  return after.filter((c) => {
    const was = before.map((b) => ({ b, o: Math.min(b.startSec + b.durSec, c.startSec + c.durSec) - Math.max(b.startSec, c.startSec) })).sort((x, y) => y.o - x.o)[0];
    return !was || was.o < c.durSec * 0.5 || was.b.title !== c.title || was.b.text !== c.text || was.b.pacing !== c.pacing || Math.abs(was.b.intensity - c.intensity) > 0.04;
  }).map((c) => c.id);
}

export function changedLine(before: Chapter[], after: Chapter[]): string {
  const n = changedIn(before, after).length;
  const rest = after.length - n;
  if (!n) return "The scenes are the same.";
  return `Changed ${n} of ${after.length} scenes.${rest ? ` The other ${rest === 1 ? "one is" : `${rest} are`} the same.` : ""}`;
}

// ----- the conversation about it ------------------------------------------------------

/** The story as it stands: what is saved with the project, and what the card is drawn from. */
export interface StoryState {
  /** "outline" = laid out at once from the idea and the song, before anybody has written it. */
  stage: "outline" | "told";
  plan: VisualPlan;
  card: Story;
  picks: PacePicks;
  missing: string[];
  lean?: Partial<Record<SceneType, number>>;
  surprise?: number;
  variation: number;
  /** Everything the person has asked for, in their words. */
  words: string;
  /** The song it was laid on, so a different one is noticed. */
  songSec: number;
  /** What the last message did. */
  changed?: { ids: string[]; line: string };
}

/** What the cut needs from an agreed story: its scenes, and how each part moves. */
export const cutPlanOf = (s: StoryState | null | undefined) => (s ? { plan: s.plan, blocks: { directions: pacingOf(s.card.chapters), lips: [] } } : {});

/** Show another of their clips in a chapter. What is written there becomes what the clip really shows. */
export function swapClip(plan: VisualPlan, chapter: Chapter, clip: Pick<UserClip, "id" | "about">, title?: string): VisualPlan | null {
  const inside = plan.scenes.filter((s) => s.startSec >= chapter.startSec - 0.05 && s.startSec < chapter.startSec + chapter.durSec - 0.05);
  const s = inside.find((x) => x.clip === chapter.clip) ?? inside[0];
  if (!s || (s.from.list !== "story" && s.from.list !== "broll" && s.from.list !== "performance")) return null;
  const { list, index } = s.from;
  const key = { story: "event", broll: "visual", performance: "setup" }[list];
  const row = plan.material[list][index];
  if (!row) return null;
  const says = clip.about?.replace(/\.$/, "");
  const now = { ...row, clip: clip.id, more: undefined, ...(says ? { [key]: says } : {}) };
  const material = { ...plan.material, [list]: plan.material[list].map((x, i) => (i === index ? now : x)) } as Material;
  // The scenes are changed where they stand: laying the plan again would move everybody else's.
  const changes = (x: PlannedScene) => inside.includes(x) && ((x.from.list === list && x.from.index === index) || (!!chapter.clip && x.clip === chapter.clip));
  const scenes = plan.scenes.map((x) => {
    if (changes(x)) return { ...x, clip: clip.id, more: undefined, ...(says ? { visual: says, title: title ?? shortTitle(says) } : {}) };
    // The same picture elsewhere in the film did not change, so neither does its name.
    return x.from.list === list && x.from.index === index && row.title && !x.title ? { ...x, title: row.title } : x;
  });
  return { ...plan, material, scenes };
}

/**
 * "End on them cooking in the kitchen", when one of their videos shows exactly
 * that. No rewriting: the clip goes to that end of the film, and if it was
 * already somewhere in the story the two scenes trade places.
 */
export function endClip(plan: VisualPlan, chapters: Chapter[], clips: UserClip[], ask: string): { plan: VisualPlan; line: string } | null {
  const which = endNamed(ask);
  if (!which || chapters.length < 2) return null;
  const root = (w: string) => w.replace(/(?:ing|ed|es|s)$/, "");
  const want = new Set([...wordsOf(ask)].filter((w) => !/^(?:last|final|closing|first|opening|scene|shot|part|image|picture|moment|end|ending|ends|start|open|begin|should|video|film|clip|them|him|together|with|instead|please|want)$/.test(w)).map(root));
  if (!want.size) return null;
  const scored = clips.filter((c) => c.about).map((c) => ({ c, n: new Set([...wordsOf(c.about!)].map(root).filter((w) => want.has(w))).size })).sort((a, b) => b.n - a.n);
  const best = scored[0];
  // Every word but one has to be in the picture, and two at least unless they only said one thing.
  if (!best || best.n < Math.min(2, want.size) || best.n < want.size - 1) return null;
  const end = chapters[which === "last" ? chapters.length - 1 : 0];
  const said = (ask.match(/\b(?:should be|to be|end(?:s|ing)? (?:on|with)|start(?:s|ing)? (?:on|with)|open(?:s|ing)? (?:on|with))\s+(.{4,90}?)(?:\s+(?:instead|please))?[.!]*$/i)?.[1] ?? shortTitle(best.c.about!).replace(/^\p{Lu}(?=\p{Ll})/u, (x) => x.toLowerCase())).trim();
  // Already there: say so. Sending it to be rewritten would risk a story they like for nothing.
  if (end.clip === best.c.id) return { plan, line: `The film already ${which === "last" ? "ends" : "opens"} with ${said}.` };
  const there = chapters.find((c) => c !== end && c.clip === best.c.id);
  const was = clips.find((c) => c.id === end.clip);
  const moved = swapClip(plan, end, best.c, there?.title);
  if (!moved) return null;
  const traded = there && was ? swapClip(moved, there, was, end.title) : null;
  const next = traded ?? moved;
  // "...then end on a rooftop" is no longer true once the film ends somewhere else.
  const concept = which === "last" ? next.material.concept.replace(/(\b(?:end|ends|ending|finish|finishes|finishing)) (?:on|under|with|at|in|up on|up in)\b[^.!?;]*/i, `$1 with ${said}`) : next.material.concept;
  return { plan: { ...next, material: { ...next.material, concept } }, line: `The film now ${which === "last" ? "ends" : "opens"} with ${said}${traded ? `. “${end.title}” took its old place` : ""}.` };
}

/** What the timeline was laid from. Pacing is left out: it follows the story by itself. */
export const laidFrom = (s: StoryState) => s.card.chapters.map((c) => `${c.id}:${c.type[0]}${c.clips.join("+")}:${c.text.length}`).join("|").slice(0, 1500);

const PLATES: [string, RegExp][] = [
  ["cloud-palace", /castle|palace|fairy|princess|heaven/], ["giants-dunes", /giant|colossal/], ["other-world", /planet|outer space|another world|alien/], ["sky-city", /floating|flies|flying|balloon/],
  ["flooded-opera", /opera|flooded/], ["black-water", /underwater|lake|river|swim|pool/], ["mirror-sea", /\bsea\b|ocean|beach|shore|tide/], ["ember-ruins", /\bfire\b|burning|embers|ruins|wildfire/],
  ["desert-monolith", /desert|dune|canyon/], ["colossus-clouds", /mountain|cliff|summit/], ["storm-sky", /storm|thunder|lightning/],
  ["garage", /garage|workshop|\bhood\b|engine/], ["car-inside-night", /back ?seat|dashboard|windshield|steering|rear-?view|in (?:the|a|his|her|their) (?:parked )?car|driver'?s/], ["night-road", /headlights|night drive|midnight road|driv\w+.*night/],
  ["open-road-dawn", /highway|open road|road ?trip|sunrise|\bdawn\b|\broad\b/], ["kitchen-morning", /kitchen|kettle|stove|breakfast|formica|coffee|\bcook/], ["mirror-bath", /mirror|bathroom|sink|shower/],
  ["boxes-room", /\bbox(?:es)?\b|moving out|pack(?:s|ing)|emptied|empty (?:apartment|room|house)|belongings|suitcase/], ["bedroom-night", /bedroom|\bbed\b|pillow|asleep|sleep|blanket/], ["rain-window", /window|\brain/],
  ["school-hall", /school|auditorium|recital|classroom|gym/], ["small-stage", /microphone|\bmic\b|stage|spotlight|audience|concert|venue/], ["velvet-room", /velvet|club|lounge|\bbar\b/], ["church-light", /church|chapel|choir|pew|altar/],
  ["diner", /diner|caf[eé]|booth|restaurant/], ["train-window", /train|subway|\bbus\b|station|platform|airport/], ["rooftop-dusk", /rooftop|balcony|fire escape/], ["neon-megacity", /neon|downtown|skyline/],
  ["neighborhood", /porch|neighbou?rhood|front yard|driveway|bicycle|\bbike\b|sidewalk|playground/], ["city-street-day", /street|corner|alley|crowd|\bcity\b/], ["forest-morning", /forest|woods|trees?\b|garden/], ["golden-field", /field|meadow|grass|farm|park\b/],
  ["rolling-hall", /corridor|hallway|stair/], ["concrete-maze", /underpass|parking|warehouse|concrete/], ["screen-hall", /televis|\btv\b|monitor|phone screen/], ["home-room", /apartment|living room|sofa|couch|armchair|wallpaper|\bhome\b|house|\broom\b|floor|wall|door/],
];
/** Places any story could be in, for a scene that never says where it is. */
const ANYWHERE = ["home-room", "rain-window", "bedroom-night", "boxes-room", "city-street-day", "neighborhood", "rooftop-dusk", "night-road", "golden-field"];
/** A picture for each scene when nobody has filmed anything yet. They set the mood and nothing more; no two scenes share one. */
export function moodPictures(chapters: Pick<Chapter, "title" | "text">[]): string[] {
  const free = new Set(PLATES.map(([p]) => p));
  const hits = chapters.map((c) => {
    const t = `${c.title} ${c.text}`.toLowerCase();
    const hit = PLATES.find(([p, re]) => free.has(p) && re.test(t))?.[0];
    if (hit) free.delete(hit);
    return hit;
  });
  return hits.map((h) => {
    const p = h ?? ANYWHERE.find((x) => free.has(x)) ?? [...free][0] ?? PLATES[0][0];
    free.delete(p);
    return `/seedance/story/${p}.webp`;
  });
}

const wordsOf = (t: string) => new Set(t.toLowerCase().replace(/[^\p{L}\p{N}' ]+/gu, " ").split(/\s+/).filter((w) => w.length > 2 && !SMALL.has(w)));

/**
 * A change is only what was asked for. A model asked to copy the rest "word for
 * word" rewrites it a little anyway, and then every scene reads as changed. So
 * anything that says the same thing as before, and picked up nothing the person
 * just asked for, goes back to exactly what they had already read.
 */
export function keepUnasked(before: Material, after: Material, ask: string): Material {
  const asked = wordsOf(ask);
  const keep = <T extends { clip?: string }>(was: T[], now: T[], say: (x: T) => string): T[] => {
    const free = new Set(was);
    return now.map((n) => {
      const a = wordsOf(say(n));
      const best = [...free].map((w) => { const b = wordsOf(say(w)); return { w, b, s: [...a].filter((x) => b.has(x)).length / Math.max(1, Math.min(a.size, b.size)) }; }).sort((x, y) => y.s - x.s)[0];
      if (!best || best.s < 0.5 || [...a].some((x) => asked.has(x) && !best.b.has(x))) return n;
      free.delete(best.w);
      return best.w;
    });
  };
  const same = (a: string, b: string) => { const [x, y] = [wordsOf(a), wordsOf(b)]; return ![...y].some((w) => asked.has(w) && !x.has(w)); };
  return {
    ...after,
    story: keep(before.story, after.story, (x) => x.event), broll: keep(before.broll, after.broll, (x) => x.visual), performance: keep(before.performance, after.performance, (x) => `${x.setup} ${x.location}`),
    concept: same(before.concept, after.concept) ? before.concept : after.concept,
    ...(before.title && (!after.title || same(before.title, after.title)) ? { title: before.title } : {}),
    // The look and the editing style are theirs to change by name, not something a rewrite drifts away from.
    ...(/\b(style|look|looks|anime|cartoon|animated|realistic|3d|claymation|comic|vfx|effects?)\b/i.test(ask) ? {} : { look: before.look, vfxStyle: before.vfxStyle }),
    // A colour is only changed by somebody talking about colour or place.
    palette: /\b(colou?rs?|palette|dark|bright|warm|cold|gold|blue|red|green|pink|purple|black|white|ice|night|day|sunset|neon|rain)\w*\b/i.test(ask) ? after.palette : before.palette,
  };
}

/** Which end of the film somebody is talking about, when that is all they are talking about. */
export function endNamed(ask: string): "first" | "last" | null {
  const last = /\b(?:last|final|closing) (?:scene|shot|part|image|picture|moment)\b|\b(?:the|at the|a different|another|new) end(?:ing)?\b|\bends? (?:with|on|in|at)\b/i.test(ask);
  const first = /\b(?:first|opening) (?:scene|shot|part|image|picture|moment)\b|\b(?:the|a different|another|new) (?:opening|beginning|start)\b|\b(?:start|open|begin)s? (?:with|on|in|at)\b/i.test(ask);
  return last === first ? null : last ? "last" : "first";
}

/**
 * "The last scene should be on a rooftop" changes the last scene, and nothing
 * else moves by a second. Null when the new treatment did not put the change
 * there, so the whole story is laid out again instead.
 */
export function changeEnd(plan: VisualPlan, after: Material, map: MusicMap, ask: string): VisualPlan | null {
  const which = endNamed(ask);
  const asked = wordsOf(ask);
  const beat = which === "last" ? after.story[after.story.length - 1] : which === "first" ? after.story[0] : undefined;
  if (!beat || ![...wordsOf(`${beat.event} ${beat.location}`)].some((w) => asked.has(w))) return null;
  const groups = gather(plan, map);
  const part = groups[which === "last" ? groups.length - 1 : 0];
  if (!part) return null;
  const at = which === "last" ? plan.material.story.length - 1 : 0;
  const story = plan.material.story.map((b, i) => (i === at ? beat : b));
  const material: Material = { ...plan.material, story, ...(which === "last" && after.ending ? { ending: after.ending } : {}) };
  const scenes = plan.scenes.map((s) => {
    const n = part.indexOf(s);
    if (n < 0) return s;
    return { ...s, type: "storyline" as const, visual: n ? `${beat.event.replace(/[.\s]+$/, "")}, the moment carrying on, seen closer` : beat.event, characters: beat.characters, location: beat.location, camera: beat.camera || s.camera, emotion: beat.emotion || s.emotion, purpose: beat.purpose || s.purpose, clip: beat.clip, more: beat.more, from: { list: "story" as const, index: at } };
  });
  return { ...plan, material, scenes };
}

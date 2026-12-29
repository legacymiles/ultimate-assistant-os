// ---------------------------------------------------------------------------
// The visual plan, told with footage that already exists.
//
// planFootage (create/footage.ts) chooses a take for every moment by movement
// and variety. With a plan it also hears what the moment is FOR: the clip the
// treatment named for this scene, or failing that the one whose description is
// closest to it. Clips the story needs are kept for the story, so the ending
// is not spent in the first verse.
// ---------------------------------------------------------------------------

import type { UserClip } from "../types";
import { sameness, thingsIn } from "./memory";
import type { Material, PlannedScene, StoryBeat, VisualPlan } from "./types";

/** How much a clip belongs at a moment of the song. 0 = no opinion; about ±2 decides over movement, 5 is a decision. */
export type Wanted = (clipId: string, atSec: number, lenSec: number) => number;

export const sceneAt = (plan: VisualPlan, atSec: number): PlannedScene | undefined =>
  plan.scenes.find((s) => atSec >= s.startSec - 0.05 && atSec < s.startSec + s.durSec - 0.05) ?? plan.scenes[plan.scenes.length - 1];

/** A moment the effects should leave alone: what it feels like decides, not how loud the song is. */
export const isQuiet = (s: PlannedScene | undefined): boolean =>
  !!s && s.type !== "performance" && !s.surprise && /tender|intima|gentle|quiet|calm|peace|warm|sooth|lonel|alone|grie|sad|loss|lost|longing|nostalg|memor|still|soft|love|hope|regret|melanch|reflect|serene|vulnerab|forgiv|reuni|reconcil|relief|sorrow|ache|aching/i.test(`${s.emotion} ${s.relation === "ends" ? "still" : ""}`);

const clipsOfScene = (s: PlannedScene) => (s.clip ? [s.clip, ...(s.more ?? [])] : []);

export function wantedFrom(plan: VisualPlan, clips: Pick<UserClip, "id" | "about" | "performs">[]): Wanted {
  const about = new Map(clips.map((c) => [c.id, c]));
  const common = thingsIn(plan.brief);
  // Which clips the story leans on, and when each has its scene.
  const promised = new Map<string, PlannedScene[]>();
  for (const s of plan.scenes) for (const id of clipsOfScene(s)) promised.set(id, [...(promised.get(id) ?? []), s]);
  return (id, atSec) => {
    const s = sceneAt(plan, atSec);
    const c = about.get(id);
    if (!s || !c) return 0;
    if (s.clip === id) return 5; // the director chose it: only a clip already used up loses its scene
    if (s.more?.includes(id)) return 4.6;
    let v = c.about ? sameness(s.visual, c.about, common) * 1.4 : 0;
    if (s.type === "performance") v += c.performs ? 1.1 : -0.3;
    else if (c.performs) v -= 0.7;
    const mine = promised.get(id);
    // Seen before its scene, a story clip gives the story away. Afterwards it is only a memory.
    if (mine) v -= mine.some((x) => x.type === "storyline" && x.startSec > atSec) ? 2.2 : 0.7;
    return v;
  };
}

/**
 * A scene never says something its picture doesn't show. When the words and the
 * named clip share nothing, the scene takes the clip that does show it; when no
 * clip does, it says what its own clip really shows.
 */
export function trueToClips(m: Material, clips: Pick<UserClip, "id" | "about">[]): Material {
  const known = clips.filter((c) => c.about);
  const by = new Map(known.map((c) => [c.id, c.about!]));
  if (!known.length) return m;
  const fix = <T extends { title?: string; clip?: string; more?: string[] }>(x: T, key: keyof T): T => {
    const says = String(x[key] ?? "");
    const shows = x.clip ? by.get(x.clip) : undefined;
    if (!shows || !says) return x;
    const mine = Math.max(sameness(says, shows), ...(x.more ?? []).map((id) => sameness(says, by.get(id) ?? "")));
    if (mine >= 0.25) return x;
    const better = known.map((c) => ({ id: c.id, s: sameness(says, c.about!) })).sort((a, b) => b.s - a.s)[0];
    if (better.s >= 0.5) return { ...x, clip: better.id, more: undefined };
    return { ...x, [key]: shows, title: undefined, more: undefined };
  };
  return { ...m, story: m.story.map((b) => fix(b, "event")), broll: m.broll.map((b) => fix(b, "visual")), performance: m.performance.map((p) => fix(p, "setup")) };
}

const CLIPS_IN_A_STORY = 6;
/**
 * A story asks for things nobody filmed, those scenes go, and the one that is
 * left would fill the whole song. So one clip tells one thing once, and the
 * clips nobody used come in with what they really show until there are six
 * different pictures (or every one they gave).
 */
export function useWhatWasFilmed(m: Material, clips: Pick<UserClip, "id" | "about">[]): Material {
  const known = clips.filter((c) => c.about);
  if (!known.length) return m;
  const told = new Set<string>();
  const once = <T extends { clip?: string }>(rows: T[], key: keyof T) => rows.filter((r) => { const k = `${r.clip} ${String(r[key]).toLowerCase()}`; return !told.has(k) && !!told.add(k); });
  const story = once(m.story, "event");
  const broll = once(m.broll, "visual");
  const used = new Set([...story, ...broll, ...m.performance].flatMap((r) => (r.clip ? [r.clip, ...(r.more ?? [])] : [])));
  const spare = known.filter((c) => !used.has(c.id)).slice(0, Math.max(0, Math.min(known.length, CLIPS_IN_A_STORY) - used.size));
  for (const c of spare) {
    if (story.length < 4) {
      const beat: StoryBeat = { act: story.length ? "development" : "setup", event: c.about!, purpose: "Something they filmed that belongs to this day.", emotion: story[0]?.emotion ?? "", characters: [], location: "", camera: "", meaning: "literal", clip: c.id };
      const end = story.findIndex((b) => b.act === "turn" || b.act === "resolution");
      story.splice(end < 0 ? story.length : end, 0, beat);
    } else broll.push({ visual: c.about!, purpose: "The world around the story.", camera: "", location: "", meaning: "atmospheric", clip: c.id });
  }
  return { ...m, story, broll };
}

/**
 * Nobody could write a treatment, but we know what each clip shows. The story is
 * their clips and nothing else, in the order their own words name them ("from the
 * club to a quiet kitchen"); the rest keep the order they were added in.
 */
export function toldWithClips(m: Material, brief: string, clips: Pick<UserClip, "id" | "about" | "performs">[]): Material {
  const known = clips.filter((c) => c.about);
  if (!known.length) return m;
  const said = brief.toLowerCase();
  const place = (about: string) => {
    const at = [...thingsIn(about)].map((w) => said.indexOf(w)).filter((n) => n >= 0);
    return at.length ? Math.max(...at) / Math.max(1, said.length) : null;
  };
  // Two or more places named are the way from the first to the last: "from the club to a quiet kitchen".
  const named = known.map((c) => place(c.about!));
  const at = named.filter((n): n is number => n !== null);
  const [lo, hi] = [Math.min(...at), Math.max(...at)];
  const order = known.map((c, i) => ({ c, at: named[i] === null ? 0.05 + (0.75 * (i + 0.5)) / known.length : hi > lo ? (named[i]! - lo) / (hi - lo) : named[i]! })).sort((a, b) => a.at - b.at).map((x) => x.c);
  // A clip of somebody singing belongs to the hooks. It only carries the story too when there is little else.
  const events = order.filter((c) => !c.performs).length >= 3 ? order.filter((c) => !c.performs) : order;
  const n = Math.min(4, events.length);
  // Spread through the clips, always with the first and the last of them.
  const chosen = [...new Set(Array.from({ length: n }, (_, i) => events[n < 2 ? 0 : Math.round((i * (events.length - 1)) / (n - 1))]))];
  const story = chosen.map((c, i): StoryBeat => ({
    act: !i ? "setup" : i === chosen.length - 1 ? "resolution" : i === chosen.length - 2 && i > 1 ? "turn" : "development",
    event: c.about!, purpose: !i ? "Opens the day." : i === chosen.length - 1 ? "Where it ends up." : "Moves it along.", emotion: "", characters: [], location: "", camera: "", meaning: "literal", clip: c.id,
  }));
  return {
    ...m, story, characters: [], locations: [], motifs: [], moments: [], ending: chosen[chosen.length - 1].about!,
    broll: order.filter((c) => !chosen.includes(c) && !c.performs).map((c) => ({ visual: c.about!, purpose: "The world around the story.", camera: "", location: "", meaning: "atmospheric", clip: c.id })),
    performance: order.filter((c) => c.performs).map((c) => ({ setup: c.about!, location: "", framing: "", when: "any", clip: c.id })),
  };
}

/**
 * Drop what no clip shows, and say so. A story beat without footage cannot be
 * cut in; pretending otherwise is how a plan stops matching the video.
 */
export function onlyFilmed(asked: Material, clips: Pick<UserClip, "id" | "about">[] = []): { material: Material; missing: string[] } {
  const m = trueToClips(asked, clips);
  const missing = [...m.story.filter((b) => !b.clip).map((b) => b.event), ...m.broll.filter((b) => !b.clip).map((b) => b.visual)];
  return { material: useWhatWasFilmed({ ...m, story: m.story.filter((b) => b.clip), broll: m.broll.filter((b) => b.clip), performance: m.performance.filter((p) => p.clip), moments: [] }, clips), missing };
}

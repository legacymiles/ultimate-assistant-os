// ---------------------------------------------------------------------------
// The director looks at their own plan before anything is filmed.
//
// Twelve questions, each answered by measuring the plan, not by opinion. Where
// an answer is no and the fix is known, the plan is changed and asked again, up
// to three times. What was changed is kept in plain words for the person to see.
//
// A model can be asked for a second opinion (critiquePrompt / applyCritique).
// It rewrites decisions in the treatment, and the plan is laid again from them,
// so its ideas go through the same checks as everybody else's.
// ---------------------------------------------------------------------------

import type { MusicMap } from "../audio/music-map";
import { REPEATED, isIllustration, sameness, thingsIn } from "./memory";
import { nameKey, noPerformer } from "./material";
import { isFilmed, balanceOf, layScenes, relink, type SceneInput } from "./scenes";
import type { Material, PlannedScene, Review, ReviewCheck, VisualPlan } from "./types";

const ACT = { setup: 0, development: 1, turn: 2, resolution: 3 } as const;
const pct = (n: number) => `${Math.round(n * 100)}%`;

/** Scenes that act out the words over them. A story event the brief asked for, or one judged best shown literally, is not one. */
export function illustrations(scenes: PlannedScene[], brief: string, m: Material): number[] {
  return scenes.flatMap((s, i) => {
    if (s.type === "performance" || s.surprise) return [];
    if (m.readings.some((r) => r.role === "literal" && r.fromSec < s.startSec + s.durSec && r.toSec > s.startSec)) return [];
    return isIllustration(s.visual, s.lyric, brief) ? [i] : [];
  });
}

/** How alike two pictures are. Filmed ones are the same picture only when they are the same clip: two shots of one couple read alike in words. */
const alike = (a: { visual: string; clip?: string }, b: { visual: string; clip?: string }, common: Set<string>) => (a.clip && b.clip ? (a.clip === b.clip ? 1 : 0) : sameness(a.visual, b.visual, common));

/** Pairs that show the same thing twice without meaning to. */
export function repeats(scenes: PlannedScene[], brief: string): [number, number][] {
  const common = thingsIn(brief);
  const out: [number, number][] = [];
  scenes.forEach((s, i) => {
    if (s.relation === "calls-back" || s.relation === "continues" || s.type === "performance") return;
    for (let j = 0; j < i; j++) {
      const p = scenes[j];
      // The same story event carrying on, or a planned return, is a choice.
      if (p.type === "performance" || p.relation === "continues" || (p.from.list === s.from.list && p.from.index === s.from.index && s.type === "storyline")) continue;
      // Two events of one story share people and places on purpose; only a near copy is a repeat.
      const limit = s.from.list === "story" && p.from.list === "story" ? 0.8 : REPEATED;
      if (alike(s, p, common) >= limit) return void out.push([j, i]);
    }
  });
  return out;
}

export function check(scenes: PlannedScene[], q: SceneInput): ReviewCheck[] {
  const { material: m, brief, map } = q;
  const n = Math.max(1, scenes.length);
  const asked = [...thingsIn(brief)];
  const seen = thingsIn([m.concept, m.message, ...scenes.map((s) => s.visual), ...m.characters.map((c) => `${c.name} ${c.role} ${c.look}`)].join(" "));
  const kept = asked.length ? asked.filter((w) => seen.has(w)).length / asked.length : 1;
  const words = !!q.lines?.length;
  const deep = m.readings.filter((r) => r.deeper).length;
  const lit = illustrations(scenes, brief, m);
  const moving = scenes.filter((s) => s.relation !== "continues").length;
  const perMin = (moving / Math.max(1, map.durationSec)) * 60;
  const story = scenes.filter((s) => s.from.list === "story");
  const inOrder = story.every((s, i) => !i || s.from.index >= story[i - 1].from.index);
  const gaps = story.map((s, i) => (i ? s.startSec - (story[i - 1].startSec + story[i - 1].durSec) : s.startSec));
  const away = Math.max(0, ...gaps) / Math.max(1, map.durationSec);
  const broll = scenes.filter((s) => s.type === "broll");
  const crowd = scenes.some((s, i) => i > 1 && [s, scenes[i - 1], scenes[i - 2]].every((x) => x.type === "broll" && !x.surprise) && s.section !== "intro");
  const perf = scenes.filter((s) => s.type === "performance");
  const mute = perf.filter((s) => !s.lyric);
  const hooks = scenes.filter((s) => s.section === "chorus" && s.lyric);
  const wantsArtist = m.performance.length > 0 && !noPerformer(brief) && words;
  const again = repeats(scenes, brief);
  const places = new Set(m.locations.map((l) => nameKey(l.name)));
  const stray = scenes.filter((s) => s.type !== "broll" && s.location && places.size && ![...places].some((p) => nameKey(s.location).includes(p) || p.includes(nameKey(s.location))));
  const lenIn = (hot: boolean) => {
    const v = scenes.filter((s) => {
      const sec = map.sections.find((x) => x.startSec <= s.startSec + 0.1 && x.endSec > s.startSec + 0.1);
      return sec && (hot ? sec.arousal > 0.65 : sec.arousal < 0.45);
    });
    return v.length ? v.reduce((a, s) => a + s.durSec, 0) / v.length : 0;
  };
  const [loud, calm] = [lenIn(true), lenIn(false)];
  const bold = scenes.filter((s) => s.surprise).length;
  const end = scenes[scenes.length - 1];
  const lastBeat = end?.from.list === "story" && m.story[end.from.index] && ACT[m.story[end.from.index].act] >= (m.story.some((b) => b.act === "resolution") ? 3 : 2);
  const c = (id: string, question: string, pass: boolean, note: string): ReviewCheck => ({ id, question, pass, note });
  const filmed = isFilmed(m);
  return [
    c("concept", "Does it show what you asked for?", kept >= 0.34, brief.trim() ? `${asked.filter((w) => seen.has(w)).length} of the ${asked.length} things you named are in it` : "no brief, so the concept came from the song"),
    c("meaning", "Does it understand the deeper meaning of the lyrics?", !words || deep >= 2, !words ? "there are no words" : deep ? `${deep} passages read for what they really say` : "the words were not read: the director's AI could not be reached"),
    c("literal", "Is it too literal?", lit.length / n <= 0.12, lit.length ? `${lit.length} of ${n} scenes act out their line` : "no scene acts out the line over it"),
    c("changes", "Are there too many scene changes?", perMin <= (filmed ? 24 : 12), `${moving} scenes in ${Math.round(map.durationSec)} s, none cut just because a new line starts`),
    c("story", "Does the story move forward naturally?", !m.story.length || (story.length >= 3 && inOrder && away <= 0.45), m.story.length ? `${new Set(story.map((s) => s.from.index)).size} events, ${inOrder ? "in order" : "out of order"}, never away longer than ${pct(away)} of the song` : "it is about a mood, not events"),
    c("broll", "Does the B-roll add something?", broll.every((s) => s.purpose) && !crowd, crowd ? "three B-roll scenes in a row" : `${broll.length} images, each with a reason`),
    c("artist", "Does the artist perform at the right moments?", !wantsArtist || (perf.length > 0 && !mute.length && (!hooks.length || hooks.some((s) => s.type === "performance"))), wantsArtist ? `${perf.length} performance scenes${mute.length ? `, ${mute.length} with nothing to sing` : ""}` : "no performance in this one"),
    c("repeat", "Are the visuals repetitive?", !again.length, again.length ? `scenes ${again.map(([a, b]) => `${a + 1} and ${b + 1}`).join(", ")} show the same thing` : "nothing is shown twice by accident"),
    c("identity", "Is it one consistent world?", filmed || stray.length / n <= 0.15, filmed ? "it is your own footage, so the places are the ones you filmed" : stray.length ? `${stray.length} scenes are in places the treatment never named` : `${places.size || 1} places, one palette, one light`),
    c("pacing", "Does the pacing fit the music?", !loud || !calm || loud <= calm * 1.1, loud && calm ? `${calm.toFixed(1)} s scenes where it is quiet, ${loud.toFixed(1)} s where it is loud` : "the song keeps one energy, and so does the cut"),
    c("memorable", "Is there a picture people will remember?", bold > 0 || filmed || (q.surprise ?? 0.5) === 0, filmed && !bold ? "the strongest picture you filmed is kept for the loudest moment" : bold ? `${bold} unexpected ${bold === 1 ? "picture" : "pictures"}` : "you asked for no surprises"),
    c("ending", "Does the ending feel meant?", !!end && (lastBeat || !!end.surprise || end.relation === "calls-back" || !m.story.length), end ? `it ends on: ${end.visual.slice(0, 90)}` : "there is no ending"),
  ];
}

/** An image from the treatment that is not in the plan yet and is not a repeat. */
function fresh(scenes: PlannedScene[], q: SceneInput, at: number): PlannedScene | null {
  const { material: m, brief } = q;
  const used = new Set(scenes.filter((s) => s.from.list === "broll").map((s) => s.from.index));
  const common = thingsIn(brief);
  const old = scenes[at];
  const n = m.broll.findIndex((b, i) => !used.has(i) && !isIllustration(b.visual, old.lyric, brief) && !scenes.some((s, j) => j !== at && s.type !== "performance" && alike(b, s, common) >= REPEATED));
  if (n < 0) return null;
  const b = m.broll[n];
  return { ...old, type: "broll", visual: b.visual, purpose: b.purpose, meaning: b.meaning, camera: b.camera || old.camera, location: b.location, characters: [], from: { list: "broll", index: n }, relation: "cuts-away", why: b.purpose, surprise: false, clip: b.clip, more: b.more };
}

/** Let the scene before it run on instead. */
function runOn(scenes: PlannedScene[], at: number): PlannedScene {
  const p = scenes[at - 1];
  const old = scenes[at];
  return { ...p, id: old.id, startSec: old.startSec, durSec: old.durSec, lyric: old.lyric, section: old.section, sync: old.sync, relation: "continues", transition: "no cut felt", visual: p.visual.endsWith("seen closer") ? p.visual : `${p.visual}, the moment carrying on, seen closer`, why: "one scene held over several lines", surprise: false };
}

export function improve(scenes: PlannedScene[], q: SceneInput, failed: ReviewCheck[]): string[] {
  const { material: m, brief } = q;
  const did: string[] = [];
  const swap = (i: number, why: string) => {
    const f = fresh(scenes, q, i);
    if (f) {
      scenes[i] = f;
      did.push(`${why}: scene ${i + 1} now shows ${f.visual.slice(0, 70)}`);
    } else if (i > 0 && scenes[i - 1].type !== "performance" && scenes[i - 1].relation !== "continues") {
      scenes[i] = runOn(scenes, i);
      did.push(`${why}: scene ${i} now holds through it`);
    }
  };
  for (const c of failed) {
    // A story event is what the video is about; only the images around it are up for swapping.
    if (c.id === "literal") for (const i of illustrations(scenes, brief, m)) if (scenes[i].type === "broll") swap(i, "it acted out its line");
    if (c.id === "repeat") for (const pair of repeats(scenes, brief)) {
      // The story keeps its picture; the image beside it is the one that changes.
      const i = pair.reverse().find((k) => scenes[k].from.list !== "story");
      if (i !== undefined) swap(i, "it had been shown already");
    }
    if (c.id === "changes") {
      for (let i = scenes.length - 2; i > 0; i -= 3) {
        if (scenes[i].type === "broll" && !scenes[i].surprise && scenes[i - 1].type === "storyline") {
          scenes[i] = runOn(scenes, i);
          did.push(`too many changes: scene ${i} now holds through scene ${i + 1}`);
        }
      }
    }
    if (c.id === "artist") {
      const setup = m.performance.find((p) => p.when === "hook") ?? m.performance[0];
      scenes.forEach((s, i) => {
        if (s.type === "performance" && !s.lyric) swap(i, "nobody sings here");
      });
      const i = scenes.findIndex((s) => s.section === "chorus" && s.lyric && !s.surprise && s.from.list !== "story");
      const j = i >= 0 ? i : scenes.findIndex((s, k) => k > 0 && k < scenes.length - 1 && s.section === "chorus" && s.lyric && !s.surprise);
      if (setup && j >= 0 && !scenes.some((s) => s.type === "performance" && s.section === "chorus")) {
        scenes[j] = { ...scenes[j], type: "performance", visual: setup.setup, purpose: "the hook belongs to the artist", meaning: "literal", characters: ["THE ARTIST"], location: setup.location, camera: setup.framing, from: { list: "performance", index: m.performance.indexOf(setup) }, relation: "returns", why: "the artist: the hook", clip: setup.clip, more: setup.more };
        did.push(`the artist takes the hook in scene ${j + 1}`);
      }
    }
    if (c.id === "ending" && m.story.length) {
      const b = m.story.length - 1;
      const s = m.story[b];
      const i = scenes.length - 1;
      scenes[i] = { ...scenes[i], type: "storyline", visual: s.event, purpose: s.purpose, emotion: s.emotion, meaning: s.meaning, characters: s.characters.map((x) => x.toUpperCase()), location: s.location, camera: s.camera || scenes[i].camera, from: { list: "story", index: b }, relation: "ends", why: "the story: resolution", surprise: false, clip: s.clip, more: s.more };
      did.push("the last scene is now the end of the story");
    }
    if (c.id === "broll") {
      for (let i = 2; i < scenes.length; i++) {
        if ([i, i - 1, i - 2].every((k) => scenes[k].type === "broll" && !scenes[k].surprise)) {
          scenes[i - 1] = runOn(scenes, i - 1);
          did.push(`three B-roll images in a row became one long one at scene ${i}`);
        }
      }
    }
  }
  if (did.length) relink(scenes, m);
  return did;
}

/** The whole plan: laid, looked at, and put right. */
export function makePlan(q: SceneInput, judged = false): VisualPlan {
  const scenes = layScenes(q);
  const changes: string[] = [];
  let checks = check(scenes, q);
  let rounds = 1;
  while (rounds < 3) {
    const failed = checks.filter((c) => !c.pass);
    const did = failed.length ? improve(scenes, q, failed) : [];
    if (!did.length) break;
    changes.push(...did);
    checks = check(scenes, q);
    rounds++;
  }
  const b = balanceOf(scenes);
  const review: Review = { checks, changes, rounds, judged };
  return { version: 1, brief: q.brief, material: q.material, scenes, balance: b.balance, balanceWhy: b.why, review };
}

// ----- a second opinion --------------------------------------------------------

export function critiquePrompt(plan: VisualPlan, facts: string): string {
  const m = plan.material;
  const rows = plan.scenes.map((s) => `${s.id} ${s.startSec.toFixed(0)}s ${s.type}${s.surprise ? " (surprise)" : ""} [${s.from.list} ${s.from.index}] ${s.visual} | words over it: ${s.lyric.slice(0, 110) || "none"}`).join("\n").slice(0, 9000);
  return [
    "You are a demanding music-video commissioner. A director has sent this plan. Find what makes it predictable, literal, repetitive or generic, and fix only that.",
    plan.brief ? `What the artist asked for: """${plan.brief}"""` : "The artist left the concept to the director.",
    `Concept: ${m.concept}\nMessage: ${m.message}\nEnding: ${m.ending}`,
    `The music:\n${facts}`,
    `Plan. The square brackets say where in the treatment each picture comes from:\n${rows}`,
    `Rules: keep the concept and the order of the story. Change at most 6 pictures, only where yours is clearly stronger. A replacement is one concrete, filmable picture from the same world, not a picture of the words sung over it. No words on screen, no brand names, no real public people.${m.story.some((b) => b.clip) || m.broll.some((b) => b.clip) ? " The video is cut only from footage that exists, so do not invent pictures: return no changes, only the verdict." : ""}
Reply with JSON only: {"verdict":"one honest sentence","changes":[{"list":"story|broll|moment","index":0,"visual":"","why":""}]}`,
  ].join("\n\n");
}

/** The treatment with the second opinion's changes in it, and what changed. Null when there is nothing usable. */
export function applyCritique(m: Material, raw: unknown): { material: Material; changes: string[]; verdict: string } | null {
  const o = (raw ?? {}) as { verdict?: unknown; changes?: unknown };
  const verdict = typeof o.verdict === "string" ? o.verdict.trim().slice(0, 300) : "";
  const rows = Array.isArray(o.changes) ? (o.changes as Record<string, unknown>[]).slice(0, 6) : [];
  const next: Material = { ...m, story: [...m.story], broll: [...m.broll], moments: [...m.moments] };
  const changes: string[] = [];
  for (const r of rows) {
    const visual = typeof r?.visual === "string" ? r.visual.replace(/\s+/g, " ").trim().slice(0, 380) : "";
    const i = Number(r?.index);
    if (visual.length < 12 || !Number.isInteger(i)) continue;
    if (r.list === "story" && next.story[i] && !next.story[i].clip) next.story[i] = { ...next.story[i], title: undefined, event: visual };
    else if (r.list === "broll" && next.broll[i] && !next.broll[i].clip) next.broll[i] = { ...next.broll[i], title: undefined, visual };
    else if (r.list === "moment" && next.moments[i]) next.moments[i] = { ...next.moments[i], visual };
    else continue;
    changes.push(`${visual.slice(0, 80)}${typeof r.why === "string" && r.why ? ` (${r.why.trim().slice(0, 100)})` : ""}`);
  }
  return verdict || changes.length ? { material: next, changes, verdict } : null;
}


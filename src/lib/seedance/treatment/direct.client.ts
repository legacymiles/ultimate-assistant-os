"use client";

// ---------------------------------------------------------------------------
// Directing a video from the page: look at the person's clips, ask for the
// treatment, lay it on the song, let the critic at it. Both doors (Create and
// Director) call this one function.
// ---------------------------------------------------------------------------

import { reportCaught } from "@/lib/site-errors/client";
import { BRIDGE } from "../create/bridge";
import type { MusicMap } from "../audio/music-map";
import type { Line } from "../audio/timeline";
import type { DirectorPreset } from "../presets/types";
import type { UserClip } from "../types";
import { applyCritique, critiquePrompt, makePlan } from "./critic";
import { onlyFilmed, toldWithClips } from "./footage";
import { genreOf } from "./genre";
import { outlineMaterial, songFacts } from "./material";
import type { SceneInput } from "./scenes";
import { changeEnd, keepUnasked } from "./story";
import type { Material, VisualPlan } from "./types";
import { WATCH_BATCH, type ClipWords } from "./watch";

export interface DirectJob {
  map: MusicMap;
  lines: Line[] | null;
  title: string;
  brief: string;
  preset: DirectorPreset;
  /** They chose that style themselves. Otherwise the story picks the one that suits it. */
  pinned?: boolean;
  /** The person attached a photo of the artist. */
  artist: boolean;
  clips?: UserClip[];
  variation?: number;
  lean?: SceneInput["lean"];
  surprise?: number;
  avoid?: string[];
  looks?: string;
  vfxStyles?: string;
  /** What each picture the person gave is for. */
  pictures?: string[];
}

export interface Directed {
  plan: VisualPlan;
  /** Clips that were described on the way, to be kept with the project. */
  seen: ClipWords[];
  /** What the treatment wanted that nothing filmed shows. */
  missing: string[];
  note?: string;
}

async function post<T>(body: unknown, ms: number): Promise<T> {
  const res = await fetch("/api/seedance/direct", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(ms) });
  // Ignored on purpose: a body that is not JSON comes out as null, and the check below turns that into an error in plain words.
  const data = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !data) throw new Error(data?.error ?? "The director couldn't be reached. Try again in a moment.");
  return data;
}

/** Describe the clips nobody has described yet. Clips that cannot be read are simply left out. */
export async function watchClips(clips: UserClip[], onSay: (done: number, total: number) => void = () => {}): Promise<ClipWords[]> {
  const todo = clips.filter((c) => !c.about);
  const out: ClipWords[] = [];
  let done = 0;
  const batches = Array.from({ length: Math.ceil(todo.length / WATCH_BATCH) }, (_, i) => todo.slice(i * WATCH_BATCH, (i + 1) * WATCH_BATCH));
  const work = async () => {
    for (let b = batches.shift(); b; b = batches.shift()) {
      try {
        const strips = (await Promise.all(b.map(async (c) => {
          const r = await fetch(`${BRIDGE}/clip/${c.id}/strip`, { signal: AbortSignal.timeout(20_000) });
          const j = (await r.json()) as { image?: string };
          // A helper from before this feature has no strip: the tray's small frame is better than nothing.
          return j.image ?? c.thumb ? [{ id: c.id, image: (j.image ?? c.thumb)! }] : [];
        }))).flat();
        if (strips.length) out.push(...(await post<{ clips: ClipWords[] }>({ action: "watch", strips }, 100_000)).clips);
      } catch (e) {
        reportCaught(e, "seedance-studio/direct/watch");
      }
      done += b.length;
      onSay(done, todo.length);
    }
  };
  await Promise.all([work(), work()]);
  return out;
}

const inputOf = (j: DirectJob, material: Material): SceneInput => ({ map: j.map, lines: j.lines, material, brief: j.brief, variation: j.variation, lean: j.lean, surprise: j.surprise });

/** A first shape from the idea and the song alone. No model, instant: it is on screen while the real one is written. */
export const outlineOf = (j: DirectJob): VisualPlan => {
  return makePlan(inputOf(j, outlineMaterial({ title: j.title, brief: j.brief, facts: songFacts(j.map), lines: j.lines, genre: genreOf(`${j.brief} ${j.title}`, j.map), artist: j.artist, durationSec: j.map.durationSec })));
};

/** What is in the person's own pictures, so the story can be set in them. One that cannot be read still counts as a picture. */
export async function describePictures(pics: { name: string; role: "artist" | "place" | "look"; url?: string }[]): Promise<string[]> {
  const FOR = { artist: "what the artist looks like", place: "a place the film goes to: its look comes from this picture", look: "the look and mood of the whole film" };
  const strips = pics.flatMap((p, i) => (p.url ? [{ id: `p${i}`, image: p.url }] : []));
  let seen: ClipWords[] = [];
  if (strips.length) {
    try {
      const small = await Promise.all(strips.map(async (s) => ({ ...s, image: await smaller(s.image) })));
      seen = (await post<{ clips: ClipWords[] }>({ action: "watch", strips: small.slice(0, WATCH_BATCH) }, 60_000)).clips;
    } catch (e) {
      reportCaught(e, "seedance-studio/direct/pictures");
    }
  }
  return pics.map((p, i) => [`picture ${i + 1} is ${FOR[p.role]}`, seen.find((s) => s.id === `p${i}`)?.about].filter(Boolean).join(". It shows: ").slice(0, 380));
}

async function smaller(url: string, max = 512): Promise<string> {
  const img = await new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error("That picture couldn't be opened.")); i.src = url; });
  const k = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.8);
}

/** The same treatment laid again: another take, more B-roll, a longer song. No model, instant. */
export const relay = (j: DirectJob, plan: VisualPlan): VisualPlan => makePlan(inputOf(j, plan.material), plan.review.judged);

/** The person's words on a story they have already seen: only what they ask for changes. Fails out loud, and the story stays. */
export async function changeStory(j: DirectJob, plan: VisualPlan, ask: string): Promise<{ plan: VisualPlan; missing: string[] }> {
  const { material } = await post<{ material: Material }>({
    action: "treatment", ...treatmentBody(j, j.clips ?? []), before: plan.material, ask,
  }, 185_000);
  // The words were read the first time; a change rarely says them again.
  const kept = keepUnasked(plan.material, material, ask);
  const whole: Material = { ...kept, readings: material.readings.length ? material.readings : plan.material.readings, title: kept.title ?? plan.material.title, heard: plan.material.heard };
  const told = j.clips?.some((c) => c.about) ? onlyFilmed(whole, j.clips) : { material: whole, missing: [] };
  return { plan: changeEnd(plan, told.material, j.map, ask) ?? makePlan(inputOf(j, told.material), plan.review.judged), missing: told.missing };
}

const treatmentBody = (j: DirectJob, clips: UserClip[]) => ({
  title: j.title, brief: j.brief, facts: songFacts(j.map), durationSec: j.map.durationSec, lines: j.lines ?? [], style: j.pinned ? `${j.preset.name}: ${j.preset.description}` : undefined, artist: j.artist, avoid: j.avoid,
  looks: j.looks, vfxStyles: j.vfxStyles, pictures: j.pictures,
  clips: clips.map(({ id, name, durationSec, about }) => ({ id, name, durationSec, about })),
});

export async function directVideo(j: DirectJob, onSay: (what: string) => void = () => {}): Promise<Directed> {
  let clips = j.clips ?? [];
  let seen: ClipWords[] = [];
  if (clips.length) {
    onSay("Watching your videos");
    seen = await watchClips(clips, (d, t) => onSay(`Watching your videos, ${d} of ${t}`));
    const by = new Map(seen.map((s) => [s.id, s]));
    clips = clips.map((c) => ({ ...c, ...(by.get(c.id) ?? {}) }));
  }
  onSay(j.lines?.length ? "Reading the song against your idea" : "Working out what this could be about");
  const facts = songFacts(j.map);
  const { material: first, note } = await post<{ material: Material; note?: string }>({
    action: "treatment", ...treatmentBody(j, clips),
  }, 185_000);
  // With footage, only what was filmed can be in the video.
  const told = !clips.some((c) => c.about) ? { material: first, missing: [] } : first.source === "director" ? onlyFilmed(first, clips) : { material: toldWithClips(first, j.brief, clips), missing: [] };
  let plan = makePlan(inputOf(j, told.material));
  if (first.source === "director") {
    onSay("Looking for what could be better");
    try {
      const { critique } = await post<{ critique: unknown }>({ action: "critique", prompt: critiquePrompt(plan, facts) }, 90_000);
      const better = critique ? applyCritique(plan.material, critique) : null;
      if (better) {
        plan = makePlan(inputOf(j, better.material), true);
        plan = { ...plan, review: { ...plan.review, changes: [...better.changes, ...plan.review.changes], ...(better.verdict ? { verdict: better.verdict } : {}) } };
      }
    } catch (e) {
      // The plan already passed the built-in checks; a second opinion is extra.
      reportCaught(e, "seedance-studio/direct/critique");
    }
  }
  return { plan, seen, missing: told.missing, ...(note ? { note } : {}) };
}

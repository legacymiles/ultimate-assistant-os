"use client";

// ---------------------------------------------------------------------------
// The conversation about a story: told once, then changed by whatever the
// person says, until they accept it. Create and Director both use this; the
// state itself lives with their project, so it survives a reload.
//
//   tell    an outline at once, the written story when it is ready
//   change  about pace or amounts: at once. About what happens: the director
//   undo    the last three changes can be put back
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useRef, useState } from "react";
import { reportCaught } from "@/lib/site-errors/client";
import { changeStory, directVideo, outlineOf, relay, type DirectJob } from "@/lib/seedance/treatment/direct.client";
import { builtInById } from "@/lib/seedance/presets/library";
import { changedIn, changedLine, endClip, quickChange, storyOf, swapClip, type PacePick, type PacePicks, type StoryState } from "@/lib/seedance/treatment/story";
import type { VisualPlan } from "@/lib/seedance/treatment/types";
import type { ClipWords } from "@/lib/seedance/treatment/watch";

export interface Told { state: StoryState; seen: ClipWords[] }

const KEEP = 3;

export function useStory({ value, onChange }: { value: StoryState | null; onChange: (s: StoryState | null) => void }) {
  const [busy, setBusy] = useState("");
  const [undoable, setUndoable] = useState(0);
  const now = useRef(value);
  const back = useRef<StoryState[]>([]);
  const run = useRef(0);
  const save = useRef(onChange);
  useEffect(() => { now.current = value; save.current = onChange; });

  const put = useCallback((s: StoryState | null, keep = true) => {
    if (keep && now.current?.stage === "told") back.current = [...back.current, now.current].slice(-KEEP);
    setUndoable(back.current.length);
    now.current = s;
    save.current(s);
    return s;
  }, []);

  const make = (j: DirectJob, plan: VisualPlan, x: Partial<StoryState> & Pick<StoryState, "stage">): StoryState => {
    const s = { picks: {}, missing: [], variation: j.variation ?? 0, words: j.brief, songSec: j.map.durationSec, lean: j.lean, surprise: j.surprise, ...x, plan };
    return { ...s, card: storyOf({ plan, map: j.map, picks: s.picks, clips: j.clips, missing: s.missing, ...(j.lines ? { words: j.lines.length > 0 } : {}) }) };
  };

  /** The whole story. The outline is on the card before the first question is asked. `ready` holds the writing until the words have been heard. */
  const tell = useCallback(async (job: DirectJob, ready?: () => Promise<Partial<DirectJob>>): Promise<Told | null> => {
    const mine = ++run.current;
    const told = now.current?.stage === "told";
    if (!told) put(make(job, outlineOf(job), { stage: "outline" }), false);
    setBusy("Listening to the song");
    try {
      const j = { ...job, ...(ready ? await ready() : {}) };
      if (mine !== run.current) return null;
      const d = await directVideo(j, (w) => mine === run.current && setBusy(w));
      if (mine !== run.current) return null;
      const by = new Map(d.seen.map((s) => [s.id, s]));
      const state = make({ ...j, clips: j.clips?.map((c) => ({ ...c, ...(by.get(c.id) ?? {}) })) }, d.plan, { stage: "told", missing: d.missing });
      put(state);
      return { state, seen: d.seen };
    } finally {
      if (mine === run.current) setBusy("");
    }
  }, [put]);

  /** Lay the same story again: another length of song, more of one kind of scene. Instant. */
  const again = useCallback((job: DirectJob, x: Partial<StoryState> = {}, line?: string): StoryState | null => {
    const s = now.current;
    if (!s) return null;
    const j = { ...job, brief: s.plan.brief, variation: s.variation, lean: s.lean, surprise: s.surprise, ...("lean" in x ? { lean: x.lean } : {}), ...("surprise" in x ? { surprise: x.surprise } : {}) };
    const next = make(j, relay(j, s.plan), { stage: s.stage, picks: s.picks, missing: s.missing, words: s.words, ...x });
    return put({ ...next, changed: { ids: changedIn(s.card.chapters, next.card.chapters), line: [line, changedLine(s.card.chapters, next.card.chapters)].filter(Boolean).join(" ") } });
  }, [put]);

  const pace = useCallback((job: Pick<DirectJob, "map" | "clips" | "lines">, picks: PacePicks, line?: string): StoryState | null => {
    const s = now.current;
    if (!s) return null;
    const card = storyOf({ plan: s.plan, map: job.map, picks, clips: job.clips, missing: s.missing });
    return put({ ...s, picks, card, changed: line ? { ids: changedIn(s.card.chapters, card.chapters), line: `${line} ${changedLine(s.card.chapters, card.chapters)}` } : undefined });
  }, [put]);

  /** What they typed about the story they are looking at. Throws in plain words when the director cannot be reached; the story stays as it was. */
  const change = useCallback(async (job: DirectJob, text: string): Promise<{ state: StoryState | null; another?: boolean }> => {
    const s = now.current;
    if (!s) return { state: null };
    const quick = quickChange(text, s.card.chapters, s.picks, job.map);
    if (quick?.mood) {
      const have = job.pinned ? null : s.plan.material.vfxStyle ?? job.preset.id;
      const style = have === null ? undefined : quick.mood.styles.find((x) => x !== have);
      const said = `${quick.mood.word}: ${style ? `the VFX editing style is now ${builtInById(style)?.name}` : `your VFX editing style stays ${job.preset.name}`}${/magic|dream/i.test(quick.mood.word) ? ", and the place behind them can turn into another one at the biggest moments" : ""}.`;
      const words = `${s.words} ${text}`.slice(-1400);
      const state = put({ ...s, words, plan: style ? { ...s.plan, material: { ...s.plan.material, vfxStyle: style } } : s.plan, changed: { ids: [], line: job.clips?.length ? `${said} The scenes are the same.` : said } });
      // What was filmed stays filmed. A film that is still to be drawn can have the feeling written into its scenes too.
      if (job.clips?.length) return { state };
    }
    if (quick?.another) return { state: s, another: true };
    if (quick?.picks) return { state: pace(job, quick.picks, quick.said) };
    if (quick && !quick.mood) {
      const lean = quick.lean ? { ...s.lean, ...Object.fromEntries(Object.entries(quick.lean).map(([k, v]) => [k, Math.max(-1, Math.min(1, (s.lean?.[k as "broll"] ?? 0) + (v ?? 0)))])) } : s.lean;
      return { state: again(job, { lean, surprise: quick.surprise ?? s.surprise }, quick.said) };
    }
    const own = !quick && job.clips?.length ? endClip(s.plan, s.card.chapters, job.clips, text) : null;
    if (own && own.plan === s.plan) return { state: put({ ...s, changed: { ids: [], line: `${own.line} The scenes are the same.` } }) };
    if (own) {
      const next = make({ ...job, brief: s.plan.brief, variation: s.variation, lean: s.lean, surprise: s.surprise }, own.plan, { stage: s.stage, picks: s.picks, missing: s.missing, words: s.words });
      return { state: put({ ...next, changed: { ids: changedIn(s.card.chapters, next.card.chapters), line: `${own.line} ${changedLine(s.card.chapters, next.card.chapters)}` } }) };
    }
    const from = now.current ?? s;
    const mine = ++run.current;
    setBusy("Working out what that changes");
    try {
      const j = { ...job, brief: s.plan.brief, variation: s.variation, lean: s.lean, surprise: s.surprise };
      const { plan, missing } = await changeStory(j, from.plan, text);
      if (mine !== run.current) return { state: null };
      const next = make(j, plan, { stage: "told", picks: s.picks, missing, words: `${s.words} ${text}`.slice(-1400) });
      return { state: put({ ...next, changed: { ids: changedIn(s.card.chapters, next.card.chapters), line: [quick?.mood ? from.changed?.line : "", !quick?.mood && !changedIn(s.card.chapters, next.card.chapters).length ? (missing.length ? "" : "That didn't move any scene. Name the scene you mean, or open it and pick another of your clips.") : changedLine(s.card.chapters, next.card.chapters), ...missing.filter((m) => !s.missing.includes(m)).slice(0, 1).map((m) => `Your videos don't show this yet, so it isn't in the film: ${m}`)].filter(Boolean).join(" ") } }) };
    } catch (e) {
      reportCaught(e, "seedance-studio/story/change");
      throw e;
    } finally {
      if (mine === run.current) setBusy("");
    }
  }, [again, pace, put]);

  const setPace = useCallback((job: Pick<DirectJob, "map" | "clips" | "lines">, id: string, pick: PacePick | null) => {
    const picks = { ...(now.current?.picks ?? {}) };
    if (pick) picks[id] = pick;
    else delete picks[id];
    return pace(job, picks);
  }, [pace]);

  /** Another of their clips in one chapter. Instant, and only that chapter moves. */
  const swap = useCallback((job: DirectJob, id: string, clipId: string): StoryState | null => {
    const s = now.current;
    const chapter = s?.card.chapters.find((c) => c.id === id);
    const clip = job.clips?.find((c) => c.id === clipId);
    const plan = s && chapter && clip ? swapClip(s.plan, chapter, clip) : null;
    if (!s || !plan) return null;
    const j = { ...job, brief: s.plan.brief, variation: s.variation, lean: s.lean, surprise: s.surprise };
    const next = make(j, plan, { stage: s.stage, picks: s.picks, missing: s.missing, words: s.words });
    return put({ ...next, changed: { ids: changedIn(s.card.chapters, next.card.chapters), line: `${chapter!.title} now shows ${clip!.name.replace(/\.[^.]+$/, "").slice(0, 40)}. ${changedLine(s.card.chapters, next.card.chapters)}` } });
  }, [put]);

  const follow = useCallback((job: Pick<DirectJob, "map" | "clips" | "lines">) => pace(job, {}, "Every part follows the song again."), [pace]);

  const undo = useCallback(() => {
    const was = back.current.pop();
    setUndoable(back.current.length);
    if (was) { now.current = was; save.current({ ...was, changed: undefined }); }
    return was ?? null;
  }, []);

  const drop = useCallback(() => { run.current++; back.current = []; setUndoable(0); setBusy(""); now.current = null; save.current(null); }, []);

  return { busy, canUndo: undoable > 0, tell, change, again, swap, setPace, follow, undo, drop };
}

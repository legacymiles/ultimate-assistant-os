"use client";

// ---------------------------------------------------------------------------
// The story on the Director page. The same director as Create, with one more
// step: an accepted story is laid onto the timeline, where every shot, lip-sync
// stretch and pacing block stays the owner's to move.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { reportCaught } from "@/lib/site-errors/client";
import type { MusicMap } from "@/lib/seedance/audio/music-map";
import type { AudioTimeline, Line } from "@/lib/seedance/audio/timeline";
import { looksOf } from "@/lib/seedance/create/bridge";
import { parseIntent, scoreFrom } from "@/lib/seedance/create/plan";
import { LOOKS, lookFor } from "@/lib/seedance/create/styles";
import { editFromClips, shotsFromClips } from "@/lib/seedance/create/yourVideos";
import { direct } from "@/lib/seedance/direction/director";
import { offlineInterpretation } from "@/lib/seedance/direction/lyrics";
import type { DirectorPreset } from "@/lib/seedance/presets/types";
import type { Score } from "@/lib/seedance/score";
import { RENDERING_STYLES, type RenderingStyleId } from "@/lib/seedance/taxonomy";
import { describePictures, type DirectJob } from "@/lib/seedance/treatment/direct.client";
import { cutPlanOf, laidFrom, pacingOf, type PacePick, type StoryState } from "@/lib/seedance/treatment/story";
import type { Reel } from "@/lib/seedance/types";
import { filmPalette } from "@/lib/seedance/vfx/colour";
import { useStory } from "./useStory";

export interface SongHere { map: MusicMap; timeline: AudioTimeline; lines: Line[] | null; words: Promise<Line[]> }
export interface StoryPicture { name: string; role: "artist" | "place" | "look"; url: string }

type Before = Pick<Reel, "prompts" | "lipsync" | "directions" | "laid" | "cut" | "look" | "name">;

export function useDirectorStory(q: {
  reel: Reel;
  commit: (f: (r: Reel) => Reel) => void;
  presets: DirectorPreset[];
  preset: DirectorPreset;
  song: SongHere | null;
  readSong: () => Promise<SongHere | null>;
  onScore: (s: Score | null) => void;
}) {
  const { reel, commit, presets, preset } = q;
  const tale = reel.story ?? null;
  const story = useStory({ value: tale, onChange: useCallback((s: StoryState | null) => commit((r) => ({ ...r, story: s ?? undefined })), [commit]) });
  const [pictures, setPictures] = useState<StoryPicture[]>([]);
  const [seen, setSeen] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [laying, setLaying] = useState("");
  /** Said before there was a song: told as soon as one arrives. */
  const [waiting, setWaiting] = useState<string | null>(null);
  const before = useRef<Before | null>(null);
  const [canPutBack, setCanPutBack] = useState(false);

  // The story chose a look and its colours; only another look chosen by hand replaces them.
  const own = LOOKS.find((l) => l.id === tale?.plan.material.look)?.id ?? lookFor("auto", preset);
  const look: RenderingStyleId = reel.look ?? own;
  const palette = useMemo(() => filmPalette(look, look === own ? tale?.plan.material.palette : []), [look, own, tale]);
  /** The change they had last read about when they accepted: old news once the story is on the timeline. */
  const [accepted, setAccepted] = useState<StoryState["changed"] | null | undefined>(undefined);
  const laid = !!tale && !!reel.laid && reel.laid === laidFrom(tale);

  const job = (s: SongHere, x: Partial<DirectJob> = {}): DirectJob => ({
    map: s.map, lines: s.lines, title: (reel.song?.name ?? reel.name).replace(/\.[^.]+$/, ""), brief: tale?.plan.brief ?? "", preset, pinned: !!reel.cut && reel.cut !== tale?.plan.material.vfxStyle, artist: pictures.some((p) => p.role === "artist"), clips: reel.clips,
    variation: tale?.variation ?? 0, surprise: tale?.surprise ?? 0.5, pictures: seen,
    looks: LOOKS.map((l) => `${l.id}: ${l.plain}`).join("\n"), vfxStyles: presets.filter((p) => p.vfxStyle).map((p) => `${p.id}: ${p.tagline}`).join("\n"), ...x,
  });

  const tell = async (brief: string, pics: StoryPicture[], avoid?: string[]) => {
    setNote("");
    const song = q.song ?? (await q.readSong());
    if (!song) {
      setWaiting(brief);
      return setNote("Add your song and I'll tell you the story straight away: every scene is placed on it.");
    }
    setWaiting(null);
    try {
      const variation = (tale?.variation ?? 0) + (avoid ? 1 : 0);
      const told = await story.tell(job(song, { brief, variation, avoid, artist: pics.some((p) => p.role === "artist") }), async () => {
        const [lines, words] = await Promise.all([Promise.race([song.words, new Promise<Line[]>((r) => setTimeout(() => r([]), 45_000))]), describePictures(pics)]);
        setSeen(words);
        // Hearing the words sharpens where the sections are, so the story is laid on that reading of the song.
        return { lines, pictures: words, map: (await q.readSong())?.map ?? song.map };
      });
      if (!told) return;
      const want = told.state.plan.material.vfxStyle;
      commit((r) => ({
        ...r,
        clips: r.clips?.map((c) => { const w = told.seen.find((s) => s.id === c.id); return w ? { ...c, about: w.about, setting: w.setting, performs: w.performs, busy: w.busy } : c; }),
        ...(!r.cut && want && presets.some((p) => p.id === want && p.vfxStyle) ? { cut: want } : {}),
      }));
      if (told.state.plan.material.source === "outline") setNote("The full story couldn't be written just now, so this is my first outline. You can still lay it out, or press Tell me another story to try again.");
    } catch (e) {
      reportCaught(e, "seedance-studio/director/story");
      setNote(`${e instanceof Error ? e.message : "The story couldn't be written."} The outline still works: change it, lay it out as it is, or press Tell me another story to try again.`);
    }
  };

  const start = (text: string, pics: StoryPicture[]) => { const all = [...pictures, ...pics].slice(0, 8); setPictures(all); return tell(text.trim() || "Find the story in the song.", all); };

  // The story's own editing style, when a change or an undo moves it. A style they picked themselves stays.
  const asks = tale?.stage === "told" ? tale.plan.material.vfxStyle : undefined;
  const asked = useRef(asks);
  useEffect(() => {
    const was = asked.current;
    asked.current = asks;
    if (asks && was && asks !== was && presets.some((p) => p.id === asks && p.vfxStyle)) commit((r) => (r.cut === was || !r.cut ? { ...r, cut: asks } : r));
  }, [asks, presets, commit]);

  // The song they were asked for has arrived.
  useEffect(() => {
    if (waiting !== null && q.song) void tell(waiting, pictures);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q.song, waiting]);

  // A different song under an agreed story: the same story, laid on the new one.
  useEffect(() => {
    if (!tale || !q.song || story.busy || Math.abs(tale.songSec - q.song.map.durationSec) <= 1.5) return;
    story.again(job(q.song), { songSec: q.song.map.durationSec, picks: {} }, "That is a different song, so the story is laid out on it again.");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q.song, tale]);

  const another = () => tale && tell(tale.plan.brief, pictures, [tale.plan.material.concept, ...tale.card.chapters.map((c) => c.title)].slice(0, 12));

  /** Whatever they said next: a style or a frame by name, a pace, or the story itself. */
  const send = async (text: string, pics: StoryPicture[] = []) => {
    if (!text.trim() && !pics.length) return;
    if (!tale) return start(text, pics);
    setNote("");
    const song = q.song ?? (await q.readSong());
    if (!song) return setNote("Add the song again to change the story: every scene is placed on it.");
    const all = [...pictures, ...pics].slice(0, 8);
    try {
      let words = seen;
      if (pics.length) { setPictures(all); words = await describePictures(all); setSeen(words); }
      const intent = parseIntent(text);
      const named = intent.preset && text.toLowerCase().includes(intent.preset.name.toLowerCase()) ? intent.preset : null;
      if (named || intent.aspect) {
        commit((r) => ({ ...r, ...(named ? { cut: named.id } : {}), ...(intent.aspect ? { aspectRatio: intent.aspect } : {}) }));
        if (text.length < 70 && !pics.length) return setNote([named && `The VFX editing style is now ${named.name}.`, intent.aspect && `The film is now ${intent.aspect}.`, "The story is the same."].filter(Boolean).join(" "));
      }
      const ask = pics.length ? `${text || "Use the new picture in the story."} (New: ${words.slice(-pics.length).join("; ")})` : text;
      const out = await story.change(job(song, { pictures: words }), ask);
      if (out.another) await another();
      else if (out.state) follow(out.state);
    } catch (e) {
      reportCaught(e, "seedance-studio/director/story-change");
      setNote(`${e instanceof Error ? e.message : "That change couldn't be made."} The story is still as it was. Send it again to try once more.`);
    }
  };

  /** Pacing blocks already on the timeline move with the story; ones the owner added themselves are left alone. */
  const follow = (s: StoryState) => commit((r) => {
    if (r.laid !== laidFrom(s)) return r;
    const now = r.directions ?? [];
    const next = pacingOf(s.card.chapters);
    const was = new Map(tale?.card.chapters.map((c) => [`story_${c.id}`, `${c.pacing}${c.intensity}`]));
    return { ...r, directions: now.map((d) => { const n = next.find((x) => x.id === d.id); return n && was.get(d.id) !== `${s.card.chapters.find((c) => `story_${c.id}` === d.id)?.pacing}${n.intensity}` ? { ...n, startSec: d.startSec, durationSec: d.durationSec } : d; }) };
  });
  const base = q.song ? { map: q.song.map, clips: reel.clips, lines: q.song.lines } : null;
  const onPace = base && !story.busy ? (id: string, pick: PacePick | null) => { const s = story.setPace(base, id, pick); if (s) follow(s); } : undefined;
  const onFollowSong = base && !story.busy ? () => { const s = story.follow(base); if (s) follow(s); } : undefined;
  const swap = q.song && !story.busy ? (id: string, clipId: string) => { if (!story.swap(job(q.song!), id, clipId)) setNote("That scene can't take another video by itself. Say what you want there instead."); } : undefined;

  /** Accepted: the story becomes shots, lip sync and pacing on the timeline. True when it is there. */
  const layOut = async (): Promise<boolean> => {
    if (!tale) return false;
    setNote("");
    setLaying("Laying the story on your song");
    try {
      const song = q.song ?? (await q.readSong());
      if (!song) { setNote("Add your song first: the story is laid on it."); return false; }
      const clips = reel.clips ?? [];
      const lines = song.lines ?? undefined;
      const title = reel.song?.name.replace(/\.[^.]+$/, "") ?? tale.card.title;
      const shared = { ...cutPlanOf(tale), map: song.map, preset, title, aspectRatio: reel.aspectRatio, lines, vision: tale.words, variation: tale.variation, surprise: tale.surprise };
      const keep: Before = { prompts: reel.prompts, lipsync: reel.lipsync, directions: reel.directions, laid: reel.laid, cut: reel.cut, look: reel.look, name: reel.name };
      const lock = (r: Reel): Reel => ({ ...r, directions: pacingOf(tale.card.chapters), laid: laidFrom(tale), cut: r.cut ?? preset.id, look: r.look ?? look, name: /^untitled/i.test(r.name) ? tale.card.title : r.name, direction: tale.card.idea });
      if (clips.length) {
        const looks = await looksOf(clips.map((c) => c.id), (d, n) => setLaying(`Watching your videos: ${d} of ${n}`), 2);
        const edit = editFromClips({ ...shared, clips, looks, film: { look, palette } });
        const shots = edit ? shotsFromClips(edit, song.map.durationSec, clips) : [];
        if (!shots.length) throw new Error("Your videos are too short to cut to this song. Add one that is longer than a second.");
        q.onScore(null);
        commit((r) => lock({ ...r, prompts: shots }));
      } else {
        const d = direct({ ...shared, coverage: "auto", interpretation: offlineInterpretation(song.lines) });
        const style = RENDERING_STYLES.find((s) => s.id === look) ?? RENDERING_STYLES[0];
        q.onScore(scoreFrom(d, song.timeline, preset, { title, vision: tale.words, refs: pictures.map(({ name, role }) => ({ name, role })), renderingPrompt: style.prompt, plan: tale.plan }));
        commit(lock);
      }
      setAccepted(tale.changed ?? null);
      before.current = keep;
      setCanPutBack(keep.prompts.some((b) => b.prompt.trim() || b.clip || b.refs.length));
      return true;
    } catch (e) {
      reportCaught(e, "seedance-studio/director/lay-story");
      setNote(`${e instanceof Error ? e.message : "The story couldn't be laid out."} Your timeline is as it was.`);
      return false;
    } finally {
      setLaying("");
    }
  };

  const putBack = () => {
    const b = before.current;
    if (!b) return;
    commit((r) => ({ ...r, ...b }));
    before.current = null;
    setCanPutBack(false);
  };

  return { tale, saidLaid: laid && accepted !== undefined && accepted === (tale?.changed ?? null), busy: story.busy, canUndo: story.canUndo, undo: story.undo, drop: story.drop, note, setNote, waiting: waiting !== null, laying, laid, look, palette, pictures, start, send, another, onPace, onFollowSong, swap, layOut, putBack: canPutBack ? putBack : undefined };
}

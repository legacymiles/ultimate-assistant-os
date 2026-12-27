"use client";

// ---------------------------------------------------------------------------
// Music Video Studio — the cutting room, "One take".
//
// Video prompts run end to end under the song; lip-sync ranges say which
// seconds get sung. All the geometry rules live in src/lib/seedance/reel.ts;
// this file owns the state, the playhead and the renders.
//
// The page opens on ONE job — say what happens in the video — and everything
// else is downstream of it: the desk (chat + song), then the film, then the
// bench. The playhead is the spine: the beam on the timeline, the scan line
// across the film and the transport's own position are the same number, so the
// two halves of the screen can never disagree about where you are.
//
// Design: the "One take" mockup, picked 2026-12-04 (awwwards art direction,
// impeccable craft pass). Skin in director.css.
// ---------------------------------------------------------------------------

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { decodeSong, fileToMediaRef, renderBlock } from "@/lib/seedance/client";
import { ASPECT_RATIOS, timecode } from "@/lib/seedance/constants";
import {
  DEFAULT_LIP_SEC,
  MIN_LIP_SEC,
  addBlock,
  blankLip,
  clampLip,
  duplicateBlock,
  firstFreeSlot,
  layout,
  placedAt,
  removeBlock,
  reorder,
  resizeBlock,
  songSec,
  spanSec,
} from "@/lib/seedance/reel";
import { KEY as SEEDANCE_KEY, blankReel, loadReels, saveReel } from "@/lib/seedance/repo";
import {
  applyHandoff,
  clearHandoff,
  handoffSummary,
  handoffWarning,
  isEmpty as handoffIsEmpty,
  isFresh as handoffIsFresh,
  isUntouched,
  readHandoff,
  type CreateHandoff,
} from "@/lib/seedance/handoff";
import type { AspectRatio, Reel, UserClip, VideoPrompt } from "@/lib/seedance/types";
import { analyzeSong, mapFor } from "@/lib/seedance/audio/analyze.client";
import type { MusicMap } from "@/lib/seedance/audio/music-map";
import { editFromClips, layOnShots, shotsFromClips } from "@/lib/seedance/create/yourVideos";
import { reelSegments } from "@/lib/seedance/create/timeline";
import { makeTimeline, TimelineError, type TimelineStage } from "@/lib/seedance/create/timeline.client";
import { blankDirection, pacing as pacingOf, pacingForPrompt, type DirectionBlock, type PacingId } from "@/lib/seedance/direction/vfxBlocks";
import { reportCaught } from "@/lib/site-errors/client";
import type { RenderingStyleId } from "@/lib/seedance/taxonomy";
import { cutHoldSec, reelSetup, setupFor } from "@/lib/seedance/filmSetup";
import { BUILT_IN_PRESETS } from "@/lib/seedance/presets/library";
import {
  PRESET_STATE_KEY,
  emptyPresetState,
  publishedPresets,
  type PresetState,
} from "@/lib/seedance/presets/registry";
import { loadLocal } from "@/lib/sync/appState";
import { useRemotePull } from "@/lib/sync/useSync";
import { Icon } from "../icons";
import { FilmSetup, useSetupLine } from "./FilmSetup";
import { PromptSheet, type SheetExtras, type SheetTarget } from "./PromptSheet";
import { VIDEO_ACCEPT, YourVideos, useVideoUploads } from "./YourVideos";
import { ShotList } from "./ShotList";
import { Spine } from "./Spine";
import { Stage } from "./Stage";
import { SeedanceChat } from "./SeedanceChat";
import { ScoreSheet } from "./ScoreSheet";
import { placeShots, type Score } from "@/lib/seedance/score";
import "./director.css";

/** The waveform that surfaces under the song slot on hover. Decoration only. */
const GHOST_WAVE = [
  22, 48, 30, 64, 38, 78, 44, 88, 52, 70, 34, 58, 26, 46, 36, 68, 42, 82, 50, 62, 28, 44, 20, 36,
];

/**
 * A saved reel without the settings that no longer have a control: the old
 * camera deck, and the per-shot look / cut overrides. Each shot now follows the
 * film's Art style and VFX editing style, and Custom VFX pacing is the one
 * per-stretch choice.
 */
function withoutDeck(r: Reel): Reel {
  return { ...r, cinema: {}, prompts: r.prompts.map((b) => ({ ...b, cinema: {}, look: undefined, cut: undefined })) };
}

export function SeedanceStudio() {
  const [reel, setReel] = useState<Reel>(() => blankReel());
  /** Open until the directing is done, then the film can own the screen. */
  const [deskOpen, setDeskOpen] = useState(true);
  /**
   * A plan Create handed over that this reel is not empty enough to take
   * without asking. Null once the owner answers it, either way.
   */
  const [offer, setOffer] = useState<CreateHandoff | null>(null);
  /** What arrived from Create, in names — shown until the owner dismisses it. */
  const [handedOff, setHandedOff] = useState<string | null>(null);
  /**
   * A song chosen on the big slot, handed down so the chat measures the same
   * file. Two song controls that measure different things is how a tempo ends
   * up describing a track nobody loaded.
   */
  const [incomingSong, setIncomingSong] = useState<File | null>(null);
  /**
   * The shot plan the director wrote, when there is one.
   *
   * It is kept beside the reel rather than inside it because the two answer
   * different questions: the reel is what renders, the score is why. But the
   * REEL is the source of truth for anything both of them know about — see
   * `liveScore`.
   */
  const [score, setScore] = useState<Score | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [playheadSec, setPlayheadSec] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  /**
   * The song's tempo, as the chat measured it.
   *
   * It lives up here because the film-setup panel describes a cut in seconds,
   * and seconds come from bars: the same style is 4s a shot at 70 BPM and 1.8s
   * at 160. 120 is the stand-in until a track is loaded, and it is only ever a
   * stand-in — nothing is rendered from it.
   */
  const [bpm, setBpm] = useState(120);

  const [presetState, setPresetState] = useState<PresetState>(emptyPresetState);
  useEffect(() => {
    setPresetState(loadLocal<PresetState>(PRESET_STATE_KEY, emptyPresetState()));
  }, []);
  const presets = useMemo(() => {
    const list = publishedPresets(presetState);
    return list.length ? list : BUILT_IN_PRESETS;
  }, [presetState]);

  const reelRef = useRef(reel);
  useEffect(() => {
    reelRef.current = reel;
  }, [reel]);

  const songInputRef = useRef<HTMLInputElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);

  // A reel saved on another device lands in localStorage first, then the same
  // restore path below runs again against the settled copy.
  useRemotePull(SEEDANCE_KEY, () => {
    const list = loadReels();
    if (list.length) setReel(withoutDeck(list[0]));
  });

  useEffect(() => {
    const list = loadReels();
    // The old camera deck (Film setup: camera, lighting, tempo, era…) is gone
    // from the screen, so settings saved in it must stop steering the shots
    // too — a setting nobody can see is one nobody can change back.
    const base = list.length ? withoutDeck(list[0]) : null;
    if (base) setReel(base);

    // What Create handed over on the way here. A reel with nothing in it takes
    // the plan straight away; a reel with work in it is asked first, because a
    // handoff that overwrites an edit is worse than no handoff at all. With no
    // saved reel the state is the blank one this component opened with, which
    // is untouched by definition.
    const h = readHandoff();
    if (!h) return;
    if (handoffIsEmpty(h) || !handoffIsFresh(h)) {
      clearHandoff();
      return;
    }
    if (base && !isUntouched(base)) {
      setOffer(h);
      return;
    }
    clearHandoff();
    setReel((r) => applyHandoff(base ?? r, h));
    setHandedOff(handoffSummary(h, BUILT_IN_PRESETS));
  }, []);

  const say = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((n) => (n === msg ? null : n)), 3200);
  }, []);

  const placed = useMemo(() => layout(reel), [reel]);
  const total = spanSec(reel);

  // ----- your videos -------------------------------------------------------
  const videoInputRef = useRef<HTMLInputElement>(null);
  const uploads = useVideoUploads(
    useCallback((clips: UserClip[]) => setReel((r) => ({ ...r, clips: [...(r.clips ?? []), ...clips.filter((c) => !(r.clips ?? []).some((x) => x.id === c.id))] })), []),
  );
  const removeClip = (id: string) =>
    setReel((r) => ({
      ...r,
      clips: (r.clips ?? []).filter((c) => c.id !== id),
      prompts: r.prompts.map((b) => (b.clip?.clipId === id ? { ...b, clip: null } : b)),
    }));

  /** The song, measured (tempo, sections, drops) — once per file, in this browser. */
  const mapRef = useRef<{ url: string; map: MusicMap } | null>(null);
  const songMap = async (): Promise<MusicMap | null> => {
    const song = reelRef.current.song;
    if (!song?.url) return null;
    if (mapRef.current?.url === song.url) return mapRef.current.map;
    const blob = await (await fetch(song.url)).blob();
    const { timeline, audio } = await analyzeSong(new File([blob], song.name, { type: song.type || blob.type }));
    const map = mapFor(audio, timeline);
    mapRef.current = { url: song.url, map };
    return map;
  };
  const presetOfReel = () => presets.find((x) => x.id === reelRef.current.cut) ?? presets[0];

  /**
   * Your videos onto the timeline. An empty timeline is rebuilt from them —
   * every take on the beat, busy footage on the drops — and a timeline with
   * work on it keeps every shot, the ones without a video getting one.
   */
  const [laying, setLaying] = useState(false);
  const layVideos = async () => {
    const r = reelRef.current;
    const clips = r.clips ?? [];
    if (!clips.length) return;
    setLaying(true);
    try {
      const map = await songMap();
      const blank = r.prompts.every((b) => !b.prompt.trim() && !b.refs.length && !b.clip && !b.videoUrl);
      if (map && blank) {
        const edit = editFromClips({ map, preset: presetOfReel(), title: r.name, aspectRatio: r.aspectRatio, clips });
        const shots = edit ? shotsFromClips(edit, map.durationSec) : [];
        if (shots.length) {
          setReel((x) => ({ ...x, prompts: shots }));
          say(`Cut your ${clips.length} video${clips.length === 1 ? "" : "s"} into ${shots.length} shots on the beat. Open any shot to change it.`);
          return;
        }
      }
      if (!map) {
        // No song yet: deal the clips onto the shots in order, so nothing waits.
        let k = 0;
        setReel((x) => ({ ...x, prompts: x.prompts.map((b) => (b.clip ? b : { ...b, clip: { clipId: clips[k++ % clips.length].id, fromSec: 0 } })) }));
        say("Your videos are on the shots. Add your song and press it again to cut them to the beat.");
        return;
      }
      const lay = layOnShots(layout(r), clips, map, presetOfReel());
      const n = Object.keys(lay).length;
      setReel((x) => ({ ...x, prompts: x.prompts.map((b) => (lay[b.id] ? { ...b, clip: lay[b.id] } : b)) }));
      say(n ? `Gave ${n} shot${n === 1 ? "" : "s"} one of your videos, picked for where each falls in the song.` : "Every shot already has a video.");
    } catch (e) {
      reportCaught(e, "seedance-studio/director/lay-videos");
      say(e instanceof Error ? e.message : "Couldn't cut your videos to the song.");
    } finally {
      setLaying(false);
    }
  };

  // ----- Custom VFX pacing ------------------------------------------------
  const directions = reel.directions ?? [];
  const patchDirection = (id: string, p: Partial<DirectionBlock>) =>
    setReel((r) => ({ ...r, directions: (r.directions ?? []).map((d) => (d.id === id ? { ...d, ...p } : d)) }));
  const deletePacing = (id: string) => {
    setReel((r) => ({ ...r, directions: (r.directions ?? []).filter((d) => d.id !== id) }));
    setSelectedId((x) => (x === id ? null : x));
  };
  const addPacing = (atSec?: number) => {
    const at = Math.max(0, Math.min(total - 1, atSec ?? playheadSec));
    const b = blankDirection(at, Math.min(8, Math.max(2, total - at)), "pulse");
    setReel((r) => ({ ...r, directions: [...(r.directions ?? []), b] }));
    setSelectedId(b.id);
  };
  // Moving a block by hand frees it from the shot it was set on.
  const movePacing = (id: string, startSec: number, durationSec: number) =>
    setReel((r) => ({
      ...r,
      directions: (r.directions ?? []).map((d) => (d.id === id ? { ...d, startSec: Math.round(startSec * 1000) / 1000, durationSec: Math.round(durationSec * 1000) / 1000, promptId: undefined } : d)),
    }));

  // ----- make the video, on the PC ---------------------------------------
  const [making, setMaking] = useState<string | null>(null);
  const [makeError, setMakeError] = useState<string | null>(null);
  const [made, setMade] = useState<{ url: string; note: string } | null>(null);
  const stageLabel = (st: TimelineStage) =>
    st.stage === "checking"
      ? "Checking your PC…"
      : st.stage === "generating"
        ? `Making piece ${Math.min(st.total, st.done + 1)} of ${st.total} with H3${st.etaSeconds > 90 ? ` · about ${Math.round(st.etaSeconds / 60)} min left` : ""}`
        : st.stage === "cutting"
          ? `Cutting it to the song · ${Math.round(st.progress * 100)}%`
          : "Done";
  const makeVideo = async () => {
    const r = reelRef.current;
    setMakeError(null);
    if (!r.song?.url) {
      setMakeError("Add your song first — the whole video is cut to it.");
      return;
    }
    setMaking("Listening to the song…");
    try {
      const map = await songMap();
      if (!map) throw new Error("Couldn't read the song.");
      const song = await (await fetch(r.song.url)).blob();
      const { segments, directions: dirs } = reelSegments(r, layout(r), map);
      const done = await makeTimeline(
        { map, preset: presetOfReel(), title: r.name, aspectRatio: r.aspectRatio, song, segments, directions: dirs, lips: r.lipsync, renders: r.renders ?? [] },
        (st) => setMaking(stageLabel(st)),
      );
      setReel((x) => ({ ...x, renders: done.renders, lastEdit: { id: done.editId, at: new Date().toISOString() } }));
      const fromYours = segments.filter((x) => x.engine === "footage").length;
      setMade({
        url: done.url,
        note: [
          `${segments.length} pieces`,
          fromYours ? `${fromYours} from your videos` : "",
          done.made ? `${done.made} made with H3` : "",
          done.reused > 0 ? `${done.reused} reused` : "",
          ...done.warnings,
        ].filter(Boolean).join(" · "),
      });
    } catch (e) {
      if (e instanceof TimelineError && e.renders.length) setReel((x) => ({ ...x, renders: e.renders }));
      reportCaught(e, "seedance-studio/director/make");
      setMakeError(e instanceof Error ? e.message : "The video couldn't be made.");
    } finally {
      setMaking(null);
    }
  };
  const current = useMemo(() => placedAt(reel, playheadSec), [reel, playheadSec]);
  const renderedCount = reel.prompts.filter((b) => b.status === "done").length;

  // ----- playback ----------------------------------------------------------
  // Timestamp-based, so the rate stays correct even if two intervals ever tick
  // (React StrictMode double-mounts in dev).
  const startRef = useRef(0);
  useEffect(() => {
    if (!playing) return;
    startRef.current = performance.now() - playheadSec * 1000;
    const id = window.setInterval(() => {
      const elapsed = (performance.now() - startRef.current) / 1000;
      if (elapsed >= total) {
        setPlayheadSec(total);
        setPlaying(false);
        audioRef.current?.pause();
      } else {
        setPlayheadSec(Math.round(elapsed * 10) / 10);
      }
    }, 80);
    return () => window.clearInterval(id);
    // playheadSec is read once to resume; listing it would restart every tick.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, total]);

  const togglePlay = () => {
    if (playing) {
      setPlaying(false);
      audioRef.current?.pause();
      return;
    }
    const from = playheadSec >= total ? 0 : playheadSec;
    setPlayheadSec(from);
    setPlaying(true);
    const audio = audioRef.current;
    if (audio && reel.song?.url) {
      audio.currentTime = Math.min(from, songSec(reel));
      void audio.play().catch(() => {});
    }
  };

  const scrub = (sec: number) => {
    setPlayheadSec(Math.round(sec * 10) / 10);
    const audio = audioRef.current;
    if (audio && reel.song?.url) audio.currentTime = Math.min(sec, songSec(reel));
  };

  // ----- reel mutations ----------------------------------------------------
  const patch = (p: Partial<Reel>) => setReel((r) => ({ ...r, ...p }));

  const patchBlock = (id: string, bp: Partial<VideoPrompt>) =>
    setReel((r) => ({
      ...r,
      prompts: r.prompts.map((b) => (b.id === id ? { ...b, ...bp } : b)),
    }));

  // Side effects (picking the new block, selecting it) stay out of the state
  // updater — an updater has to be pure or StrictMode runs it twice.
  const addPrompt = (afterIndex?: number) => {
    const before = reelRef.current.prompts;
    // The reel's cut style decides how long a new shot holds, so picking a
    // quicker style actually cuts quicker instead of only saying so.
    const next = addBlock(
      before,
      afterIndex,
      cutHoldSec(reelRef.current.cut, presets, bpm) ?? undefined,
    );
    setReel((r) => ({ ...r, prompts: next }));
    const fresh = next.find((b) => !before.some((o) => o.id === b.id));
    if (fresh) setSelectedId(fresh.id);
  };

  const resizePrompt = (index: number, durationSec: number) =>
    setReel((r) => ({ ...r, prompts: resizeBlock(r.prompts, index, durationSec) }));

  const reorderPrompt = (index: number, to: number) =>
    setReel((r) => ({ ...r, prompts: reorder(r.prompts, index, to) }));

  const deletePrompt = (index: number) => {
    const victim = reelRef.current.prompts[index];
    setReel((r) => ({ ...r, prompts: removeBlock(r.prompts, index) }));
    if (victim && selectedId === victim.id) setSelectedId(null);
  };

  const duplicatePrompt = (index: number) => {
    const before = reelRef.current.prompts;
    const next = duplicateBlock(before, index);
    setReel((r) => ({ ...r, prompts: next }));
    const fresh = next.find((b) => !before.some((o) => o.id === b.id));
    if (fresh) setSelectedId(fresh.id);
  };

  const addRefs = async (id: string, files: FileList) => {
    const refs = await Promise.all(Array.from(files).map(fileToMediaRef));
    setReel((r) => ({
      ...r,
      prompts: r.prompts.map((b) => (b.id === id ? { ...b, refs: [...b.refs, ...refs] } : b)),
    }));
  };

  const removeRef = (id: string, refId: string) =>
    setReel((r) => ({
      ...r,
      prompts: r.prompts.map((b) =>
        b.id === id ? { ...b, refs: b.refs.filter((x) => x.id !== refId) } : b,
      ),
    }));

  // ----- the lip-sync lane -------------------------------------------------
  const addLip = (atSec?: number) => {
    const r = reelRef.current;
    const span = spanSec(r);
    let slot =
      atSec === undefined ? firstFreeSlot(r.lipsync, span, DEFAULT_LIP_SEC) : null;
    if (atSec !== undefined) {
      const fit = clampLip(r.lipsync, "__new__", atSec, DEFAULT_LIP_SEC, span);
      slot = fit.durationSec >= MIN_LIP_SEC ? fit : firstFreeSlot(r.lipsync, span, DEFAULT_LIP_SEC);
    }
    if (!slot) {
      say("No room for another lip-sync range — trim one, or load a longer song.");
      return;
    }
    const range = blankLip(slot.startSec, slot.durationSec);
    setReel((cur) => ({ ...cur, lipsync: [...cur.lipsync, range] }));
    setSelectedId(range.id);
  };

  const moveLip = (id: string, startSec: number, durationSec: number) =>
    setReel((r) => {
      const fit = clampLip(r.lipsync, id, startSec, durationSec, spanSec(r));
      return { ...r, lipsync: r.lipsync.map((x) => (x.id === id ? { ...x, ...fit } : x)) };
    });

  const nudgeLip = (id: string, delta: number) => {
    const x = reelRef.current.lipsync.find((r) => r.id === id);
    if (x) moveLip(id, x.startSec + delta, x.durationSec);
  };

  const deleteLip = (id: string) => {
    setReel((r) => ({ ...r, lipsync: r.lipsync.filter((x) => x.id !== id) }));
    setSelectedId((s) => (s === id ? null : s));
  };

  // ----- the song ----------------------------------------------------------
  const onSongFile = async (file: File) => {
    const url = URL.createObjectURL(file);
    const decoded = await decodeSong(file);
    const durationSec = Math.max(2, Math.round((decoded?.durationSec ?? 60) * 10) / 10);
    setReel((r) => ({
      ...r,
      song: { name: file.name, type: file.type, url, durationSec, peaks: decoded?.peaks },
      // A shorter song cannot hold ranges that used to fit, so they are pulled
      // back inside it rather than sitting silently past the end.
      lipsync: r.lipsync
        .filter((x) => x.startSec < durationSec)
        .map((x) => ({ ...x, durationSec: Math.min(x.durationSec, durationSec - x.startSec) })),
    }));
    if (!decoded) say("Loaded the song, but this browser could not decode it for a waveform.");
  };

  /**
   * The director's plan, laid onto the timeline.
   *
   * This is the hook-up: a score's cuts become the video-prompt blocks and its
   * lip-sync ranges become the lip-sync lane, so the plan lands in the three
   * lanes the owner already knows how to edit instead of living in a sheet of
   * its own. After this, dragging a lip-sync range on the timeline is what
   * decides which cuts sing — there is no second copy to disagree with.
   */
  const applyScore = useCallback((next: Score) => {
    const placed = placeShots(next);
    setScore(next);
    setReel((r) => ({
      ...r,
      name: next.name || r.name,
      direction: next.logline || r.direction,
      aspectRatio: next.aspectRatio,
      prompts: placed.map((p) => ({
        id: p.shot.id,
        prompt: p.shot.action,
        cinema: {},
        refs: [],
        durationSec: p.durationSec,
        status: "idle" as const,
      })),
      lipsync: next.lipsync.map((l) => ({ ...l })),
    }));
    setSelectedId(null);
  }, []);

  /**
   * The score as it stands NOW — its own fields, but the timeline's lip sync.
   *
   * Without this the sheet and the lanes drift apart the first time a range is
   * dragged: the sheet would still be describing the plan as written, while the
   * film renders what the timeline says. One of them has to win, and it is the
   * one the owner is actually editing.
   */
  const liveScore = useMemo(
    () => (score ? { ...score, lipsync: reel.lipsync } : null),
    [score, reel.lipsync],
  );

  const clearSong = () =>
    setReel((r) => {
      if (r.song?.url) URL.revokeObjectURL(r.song.url);
      return { ...r, song: null };
    });

  // ----- rendering ---------------------------------------------------------
  const renderOne = useCallback(async (index: number) => {
    const r = reelRef.current;
    const ps = layout(r)[index];
    if (!ps) return;
    const id = ps.block.id;
    patchBlock(id, { status: "generating", error: undefined });
    const res = await renderBlock(r, ps);
    if (res.status === "done") {
      patchBlock(id, {
        status: "done",
        engine: res.engine,
        videoUrl: res.videoUrl,
        posterHue: res.posterHue,
      });
    } else {
      patchBlock(id, { status: "error", error: res.error ?? "The render failed." });
    }
  }, []);

  // Saved by itself a moment after every change: your videos, the cut and the
  // pacing must survive a refresh. Nothing is written for a reel nobody has
  // touched, so opening the page never pushes a blank one over the last.
  const restored = useRef(false);
  useEffect(() => {
    restored.current = true;
  }, []);
  useEffect(() => {
    if (!restored.current) return;
    if (isUntouched(reel) && !reel.clips?.length && !reel.directions?.length) return;
    const t = window.setTimeout(() => saveReel(reel), 1200);
    return () => window.clearTimeout(t);
  }, [reel]);

  const onSave = () => {
    saveReel(reelRef.current);
    setSaved(true);
    window.setTimeout(() => setSaved(false), 1600);
  };

  // ----- the sheet ---------------------------------------------------------
  const target: SheetTarget | null = useMemo(() => {
    if (!selectedId) return null;
    const ps = placed.find((p) => p.block.id === selectedId);
    if (ps) return { kind: "prompt", placed: ps };
    const range = reel.lipsync.find((x) => x.id === selectedId);
    if (range) {
      const coveredCount = placed.filter(
        (p) =>
          Math.min(p.startSec + p.durationSec, range.startSec + range.durationSec) -
            Math.max(p.startSec, range.startSec) >
          0,
      ).length;
      return { kind: "lip", range, coveredCount };
    }
    const dir = (reel.directions ?? []).find((d) => d.id === selectedId);
    if (dir) {
      // A pacing set from a shot is shown where that shot is now.
      const shot = dir.promptId ? placed.find((p) => p.block.id === dir.promptId) : null;
      return { kind: "pacing", block: shot ? { ...dir, startSec: shot.startSec, durationSec: shot.durationSec } : dir };
    }
    return null;
  }, [selectedId, placed, reel.lipsync, reel.directions]);

  /** The sheet's pacing and video controls, for whichever block is open. */
  const sheetExtras: SheetExtras = (() => {
    const shot = target?.kind === "prompt" ? target.placed : null;
    const block: DirectionBlock | null =
      target?.kind === "pacing" ? target.block : shot ? pacingForPrompt(directions, shot.block.id) : null;
    return {
      pacingBlock: block,
      onPickPacing: (id: PacingId) => {
        if (block) {
          patchDirection(block.id, { pacing: id, response: pacingOf(id).defaultResponse, curve: pacingOf(id).defaultCurve });
          return;
        }
        if (!shot) return;
        const b = { ...blankDirection(shot.startSec, shot.durationSec, id), promptId: shot.block.id };
        setReel((r) => ({ ...r, directions: [...(r.directions ?? []), b] }));
      },
      onPatchPacing: (p) => block && patchDirection(block.id, p),
      onRemovePacing: () => block && deletePacing(block.id),
      clips: reel.clips ?? [],
      onAddVideos: () => videoInputRef.current?.click(),
    };
  })();

  // Selecting a block parks the playhead on it, so the stage shows what the
  // sheet is editing without a second gesture.
  useEffect(() => {
    if (!target || playing) return;
    const at = target.kind === "prompt" ? target.placed.startSec : target.kind === "lip" ? target.range.startSec : target.block.startSec;
    setPlayheadSec(at);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  /**
   * Keyboard scrub and nudge.
   *
   *   ← →            move the playhead a second, Shift for five
   *   Home / End     the top of the reel, and the end of it
   *   , .            step one cut back / forward, by its start
   *   ← → with a selection, Alt held    nudge THAT clip, not the playhead
   *
   * Nudge is held behind Alt rather than given to a bare arrow because the
   * selection is sticky: a clip stays selected while you watch, and an arrow
   * that silently moved it would edit the film when you meant to look at it.
   * Nothing nudges a video block sideways — blocks are laid end to end, so a
   * block's position IS its order, and the one that moves is a lip-sync range.
   */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable)) return;
      // A focused lip-sync range nudges itself on arrows and says so by calling
      // preventDefault. Without this guard the page would ALSO scrub, and one
      // press would do two things at once.
      if (e.defaultPrevented) return;
      const step = e.shiftKey ? 5 : 1;

      if (e.code === "Space") {
        e.preventDefault();
        togglePlay();
        return;
      }
      if (e.key === "Escape" && selectedId) {
        setSelectedId(null);
        return;
      }

      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        const dir = e.key === "ArrowRight" ? 1 : -1;
        const lip = selectedId
          ? reelRef.current.lipsync.find((x) => x.id === selectedId)
          : undefined;
        if (e.altKey && lip) {
          e.preventDefault();
          // A nudge is a tenth at a time with Shift — fine enough to land a
          // line on a word, which is the only reason to nudge at all.
          nudgeLip(lip.id, dir * (e.shiftKey ? 0.1 : 0.5));
          return;
        }
        e.preventDefault();
        scrub(Math.max(0, Math.min(total, playheadSec + dir * step)));
        return;
      }

      if (e.key === "Home") {
        e.preventDefault();
        scrub(0);
      } else if (e.key === "End") {
        e.preventDefault();
        scrub(total);
      } else if (e.key === "," || e.key === ".") {
        e.preventDefault();
        const starts = layout(reelRef.current).map((p) => p.startSec);
        const next =
          e.key === "."
            ? starts.find((s) => s > playheadSec + 0.05)
            : [...starts].reverse().find((s) => s < playheadSec - 0.05);
        scrub(next ?? (e.key === "." ? total : 0));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, playheadSec, selectedId, total]);

  const selectedIndex =
    target?.kind === "prompt" ? target.placed.index : -1;

  // What the whole film inherits, and what the moment under the playhead
  // actually renders with — the two lines the panel and the stage show.
  const reelLine = useSetupLine(reelSetup(reel), presets);
  const shotSetup = current ? setupFor(reel, current.block) : reelSetup(reel);
  const shotLine = useSetupLine(shotSetup, presets);

  return (
    <div className="mvd flex h-dvh flex-col overflow-hidden">
      {/* Top rail */}
      <header className="mvd-rail flex items-center gap-2 border-b border-line px-3 py-2">
        {/* Director mode is reached only from Create, so Back is Create. */}
        <Link
          href="/apps/seedance-studio" data-back
          className="inline-flex items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-xs font-medium text-ink-muted transition hover:bg-panel-2 hover:text-ink"
          aria-label="Back"
        >
          <Icon.ArrowLeft width={14} height={14} />
          <span className="hidden sm:inline">Back</span>
        </Link>
        <span className="mvd-brand hidden text-[13px] font-semibold text-ink sm:inline">
          <span className="hidden md:inline">Music Video Studio</span>
          <i className="hidden md:inline">/</i>Director
        </span>
        <input
          value={reel.name}
          onChange={(e) => patch({ name: e.target.value })}
          aria-label="Reel name"
          className="min-w-0 max-w-[280px] flex-1 rounded-md border border-transparent bg-transparent px-2 py-1 text-sm font-medium text-ink outline-none transition hover:border-line focus:border-accent focus:bg-canvas"
        />

        {notice && (
          <span className="hidden max-w-[320px] truncate rounded-md border border-line bg-panel-2 px-2 py-1 text-[10.5px] text-ink-muted md:inline">
            {notice}
          </span>
        )}

        {/* Levels that only move while the reel plays: decoration is allowed to
            be pretty, never to lie about what the app is doing. */}
        <span
          className="mvd-levels ml-auto hidden lg:flex"
          data-on={playing ? "1" : "0"}
          aria-hidden
        >
          {Array.from({ length: 12 }, (_, i) => (
            <i key={i} style={{ animationDelay: `${(i * 0.11).toFixed(2)}s` }} />
          ))}
        </span>

        <button
          onClick={onSave}
          className="rounded-lg border border-line px-2.5 py-1.5 text-xs font-medium text-ink-muted transition hover:bg-panel-2 hover:text-ink"
        >
          {saved ? "Saved" : "Save"}
        </button>
        <button
          onClick={() => void makeVideo()}
          disabled={!!making || !reel.prompts.length}
          // The label collapses to the icon on a phone, so the button has to
          // carry its own name there.
          aria-label={making ? "Making your video" : "Make my video on my PC"}
          className="mvd-prime inline-flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold disabled:opacity-50"
        >
          {making ? (
            <Icon.Refresh width={13} height={13} className="animate-spin" />
          ) : (
            <Icon.Sparkles width={13} height={13} />
          )}
          <span className="hidden sm:inline">{making ? "Making…" : "Make my video"}</span>
        </button>
      </header>

      <div className="flex min-h-0 flex-1">
        <div className="mx-auto flex min-w-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pb-10 pt-1">
          {/* ---- the one job ------------------------------------------- */}
          <div className="mx-auto w-full max-w-[1240px]">
            {/* Create handed a plan over. Offered, never applied behind the
                owner's back, when this reel already has work in it. */}
            {offer && (
              <div className="mvd-handoff mx-auto mt-6 flex w-full max-w-[760px] flex-wrap items-center gap-x-3 gap-y-2 rounded-[14px] px-4 py-3">
                <span className="text-[13px] text-ink">
                  <b className="font-semibold">Create has a plan ready</b>{" "}
                  <span className="text-ink-muted">— {handoffSummary(offer, presets)}</span>
                </span>
                <span className="ml-auto flex shrink-0 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setReel((r) => applyHandoff(r, offer));
                      setHandedOff(handoffSummary(offer, presets));
                      setOffer(null);
                      clearHandoff();
                      setSelectedId(null);
                    }}
                    className="rounded-full bg-accent px-3.5 py-1.5 text-[12px] font-semibold text-canvas transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  >
                    Bring it in
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOffer(null);
                      clearHandoff();
                    }}
                    className="rounded-full border border-line px-3.5 py-1.5 text-[12px] text-ink-muted transition hover:border-accent hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  >
                    Not now
                  </button>
                </span>
                <p className="w-full text-[11.5px] leading-relaxed text-ink-faint">
                  {handoffWarning(offer, reel)}
                </p>
              </div>
            )}

            {handedOff && (
              <p className="mvd-handoff mx-auto mt-6 flex w-full max-w-[760px] items-center gap-3 rounded-[14px] px-4 py-2.5 text-[12.5px] text-ink-muted">
                <span>
                  From Create: <b className="font-semibold text-ink">{handedOff}</b>
                  {reel.song && !reel.song.url ? " — drop the song file in again to play it." : ""}
                </span>
                <button
                  type="button"
                  onClick={() => setHandedOff(null)}
                  aria-label="Dismiss"
                  className="ml-auto shrink-0 rounded-md px-2 py-1 text-[11px] text-ink-faint transition hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  Got it
                </button>
              </p>
            )}

            <h1 className="mvd-h1 mt-8 mb-2">
              What happens in <em>this</em> video?
            </h1>
            <p className="mx-auto mb-6 max-w-[548px] text-center text-[14.5px] text-ink-muted">
              Say it once. The whole thing is cut to your song as one continuous storyline — then
              every moment below stays yours to change.
            </p>

            {/* The desk: the chat and the song slot are one object, because
                they are one job. It collapses, so the film can own the screen
                once the directing is done. */}
            <section className="mvd-desk mx-auto w-full max-w-[760px]">
              <details className="mvd-deskh" open={deskOpen}>
                <summary
                  className="flex items-center gap-2.5 border-b border-line px-4 py-3.5"
                  onClick={(e) => {
                    e.preventDefault();
                    setDeskOpen((o) => !o);
                  }}
                >
                  <b className="text-[13.5px] font-semibold text-ink">Direct this video</b>
                  <small className="text-[11.5px] text-ink-faint">one take, then refine</small>
                  <span className="mvd-folded ml-2 min-w-0 items-center gap-2">
                    <span className="truncate text-[11.5px] text-ink-muted">
                      {reel.song?.name ?? "no song yet"} · {reel.prompts.length} prompts
                    </span>
                  </span>
                  <span className="mvd-chev ml-auto grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-line text-[10px] text-ink-muted">
                    ▲
                  </span>
                </summary>

                {/* The chat scrolls its own message list, so the one-click
                    button never slides out of sight. */}
                <div className="flex max-h-[430px] min-h-[278px] flex-col px-4 pb-4 pt-3">
                  <SeedanceChat
                    bare
                    reel={reel}
                    incomingSong={incomingSong}
                    onTempo={setBpm}
                    onScore={applyScore}
                    onSong={onSongFile}
                    onVideos={(files: File[]) => void uploads.add(files)}
                    onAspect={(aspectRatio: AspectRatio) => patch({ aspectRatio })}
                  />
                </div>
              </details>

              {/* The big obvious place a song goes. */}
              <button
                type="button"
                onClick={() => songInputRef.current?.click()}
                className="mvd-song flex w-full items-center justify-center gap-4 px-5 py-5 text-left focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-accent"
              >
                <span className="mvd-pulse" aria-hidden />
                <span className="mvd-ghostwave" aria-hidden>
                  {GHOST_WAVE.map((h, i) => (
                    <i key={i} style={{ height: `${h}%` }} />
                  ))}
                </span>
                <span className="mvd-ic grid h-[46px] w-[46px] shrink-0 place-items-center rounded-2xl border border-accent/45 bg-accent/10 text-accent">
                  <Icon.Waveform width={21} height={21} />
                </span>
                <span className="min-w-0">
                  <b className="block text-[16.5px] font-semibold text-ink">
                    {reel.song ? reel.song.name : "Drop your song here"}
                  </b>
                  <small className="mt-0.5 block text-[12px] text-ink-faint">
                    {reel.song
                      ? `${timecode(songSec(reel))}${bpm ? ` · ${bpm} BPM` : ""} — click to swap it`
                      : "or click to choose a file — measured on this machine, never uploaded"}
                  </small>
                </span>
              </button>

              <div className="border-t border-line p-3">
                <YourVideos
                  clips={reel.clips ?? []}
                  uploads={uploads}
                  onRemove={removeClip}
                  action={{
                    label: laying
                      ? "Cutting them to the song…"
                      : reel.prompts.every((b) => !b.prompt.trim() && !b.refs.length && !b.clip)
                        ? `Edit my ${reel.clips?.length ?? 0} video${reel.clips?.length === 1 ? "" : "s"} into this song →`
                        : "Put my videos on the shots that need one →",
                    onClick: () => void layVideos(),
                    disabled: laying,
                  }}
                />
              </div>
            </section>
          </div>

          {/* ---- making it, and what came out --------------------------- */}
          {(making || makeError || made) && (
            <section className="mvd-made mx-auto w-full max-w-[1240px] overflow-hidden rounded-[18px] border border-line bg-panel" aria-live="polite" aria-label="Your music video">
              {making && (
                <div className="flex items-center gap-3 px-4 py-3.5">
                  <Icon.Refresh width={15} height={15} className="animate-spin text-accent" />
                  <span className="text-[13.5px] text-ink">{making}</span>
                  <span className="ml-auto text-[11.5px] text-ink-faint">free, on your PC</span>
                </div>
              )}
              {makeError && !making && (
                <div className="flex flex-wrap items-center gap-3 px-4 py-3.5">
                  <span className="text-[13.5px] text-red-300">{makeError}</span>
                  <span className="ml-auto flex gap-2">
                    {!reel.song?.url ? (
                      <button type="button" onClick={() => songInputRef.current?.click()} className="min-h-[40px] rounded-lg border border-line px-3 text-[12.5px] font-medium text-ink hover:bg-panel-2">
                        Add the song
                      </button>
                    ) : (
                      <button type="button" onClick={() => void makeVideo()} className="min-h-[40px] rounded-lg border border-line px-3 text-[12.5px] font-medium text-ink hover:bg-panel-2">
                        Try again
                      </button>
                    )}
                    <button type="button" onClick={() => setMakeError(null)} className="min-h-[40px] rounded-lg px-3 text-[12.5px] text-ink-faint hover:text-ink">
                      Dismiss
                    </button>
                  </span>
                </div>
              )}
              {made && !making && (
                <div className="grid gap-3 p-3 lg:grid-cols-[1fr_280px]">
                  <video src={made.url} controls playsInline className="w-full rounded-xl bg-black" />
                  <div className="space-y-2 text-[12.5px] text-ink-muted">
                    <b className="block text-[15px] font-semibold text-ink">Your music video</b>
                    <p>{made.note}</p>
                    <a href={made.url} download className="flex min-h-[42px] items-center justify-center rounded-lg border border-line text-[12.5px] font-medium text-ink hover:bg-panel-2">
                      Download
                    </a>
                    <button type="button" onClick={() => void makeVideo()} className="flex min-h-[42px] w-full items-center justify-center rounded-lg border border-line text-[12.5px] font-medium text-ink hover:bg-panel-2">
                      Make it again with my changes
                    </button>
                    <p className="text-[11px] text-ink-faint">Pieces already made are kept — only what you changed is made again.</p>
                  </div>
                </div>
              )}
            </section>
          )}

          {/* ---- the film, and what it inherits ------------------------- */}
          <div className="mx-auto grid w-full max-w-[1240px] shrink-0 items-start gap-4 lg:grid-cols-[1fr_minmax(300px,344px)]">
            <Stage
              reel={reel}
              placed={current}
              playing={playing}
              playheadSec={playheadSec}
              totalSec={total}
              renderedCount={renderedCount}
              totalCount={reel.prompts.length}
              setupLine={shotLine}
              onTogglePlay={togglePlay}
              onRewind={() => scrub(0)}
              onScrub={scrub}
              onOpen={() => current && setSelectedId(current.block.id)}
            />

            <aside className="overflow-hidden rounded-[18px] border border-line bg-gradient-to-b from-panel to-panel-2">
              <div className="flex items-baseline gap-2 border-b border-line px-4 py-3.5">
                <h2 className="text-[10.5px] font-bold uppercase tracking-[0.11em] text-ink-faint">
                  Style
                </h2>
                <div className="mvd-shape ml-auto flex shrink-0 overflow-hidden rounded-lg border border-line">
                  {ASPECT_RATIOS.map((a) => (
                    <button
                      key={a.value}
                      type="button"
                      onClick={() => patch({ aspectRatio: a.value })}
                      aria-pressed={reel.aspectRatio === a.value}
                      title={a.note}
                      className="px-2 py-1 text-[10px] font-semibold tabular-nums"
                    >
                      {a.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="px-4 pb-4">
                <FilmSetup
                  own={reelSetup(reel)}
                  presets={presets}
                  bpm={bpm}
                  onLook={(look) => patch({ look: look ?? undefined })}
                  onCut={(cut) => patch({ cut: cut ?? undefined })}
                />
                <p className="mt-3.5 border-l-2 border-[var(--mvd-amber)] pl-3 text-[11.5px] leading-relaxed text-ink-muted">
                  The art style is what every shot is made of; the VFX editing style is how the
                  whole video is cut. For one stretch, open a shot and pick its Custom VFX pacing.
                </p>
                <p className="sr-only">This reel: {reelLine}</p>

                {/* The shortcuts live beside the film, where the hands are. */}
                <dl className="mvd-keys mt-4 hidden border-t border-line pt-3.5 sm:block">
                  <div>
                    <dt>space</dt>
                    <dd>play or pause</dd>
                  </div>
                  <div>
                    <dt>← →</dt>
                    <dd>scrub a second — shift for five</dd>
                  </div>
                  <div>
                    <dt>, .</dt>
                    <dd>step a cut at a time</dd>
                  </div>
                  <div>
                    <dt>home end</dt>
                    <dd>jump to either end</dd>
                  </div>
                  <div>
                    <dt>alt + ← →</dt>
                    <dd>nudge the lip-sync range you picked</dd>
                  </div>
                </dl>
              </div>
            </aside>
          </div>

          <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-4">
          <Spine
            reel={reel}
            selectedId={selectedId}
            playheadSec={playheadSec}
            onScrub={scrub}
            onSelect={setSelectedId}
            onAddPrompt={addPrompt}
            onResizePrompt={resizePrompt}
            onReorderPrompt={reorderPrompt}
            onDeletePrompt={deletePrompt}
            onAddLip={addLip}
            onMoveLip={moveLip}
            onNudgeLip={nudgeLip}
            onDeleteLip={deleteLip}
            onAddPacing={addPacing}
            onMovePacing={movePacing}
            onDeletePacing={deletePacing}
            onPickSong={() => songInputRef.current?.click()}
            onClearSong={clearSong}
          />

          {liveScore && (
            <ScoreSheet
              score={liveScore}
              reel={reel}
              onChange={setScore}
              onSelectShot={setSelectedId}
              onRenderShot={(i) => void renderOne(i)}
            />
          )}

          <ShotList
            reel={reel}
            placed={placed}
            selectedId={selectedId}
            playheadSec={playheadSec}
            onSelect={setSelectedId}
            onRender={(i) => void renderOne(i)}
            onAdd={() => addPrompt()}
          />

          </div>
        </div>

        {target && (
          <div className="fixed inset-0 z-50 bg-canvas lg:static lg:z-auto lg:w-[400px] lg:shrink-0 lg:bg-transparent">
            <PromptSheet
              reel={reel}
              target={target}
              extras={sheetExtras}
              presets={presets}
              bpm={bpm}
              onClose={() => setSelectedId(null)}
              onPatch={(p) => target.kind === "prompt" && patchBlock(target.placed.block.id, p)}
              onResize={(d) => selectedIndex >= 0 && resizePrompt(selectedIndex, d)}
              onAddRefs={(files) =>
                target.kind === "prompt" && void addRefs(target.placed.block.id, files)
              }
              onRemoveRef={(refId) =>
                target.kind === "prompt" && removeRef(target.placed.block.id, refId)
              }
              onRender={() => selectedIndex >= 0 && void renderOne(selectedIndex)}
              onDuplicate={() => selectedIndex >= 0 && duplicatePrompt(selectedIndex)}
              onAddAfter={() => selectedIndex >= 0 && addPrompt(selectedIndex)}
              onDelete={() => selectedIndex >= 0 && deletePrompt(selectedIndex)}
              onMoveLip={(s, d) => target.kind === "lip" && moveLip(target.range.id, s, d)}
              onDeleteLip={() => target.kind === "lip" && deleteLip(target.range.id)}
            />
          </div>
        )}
      </div>

      {/* Hidden inputs / audio */}
      <input
        ref={songInputRef}
        type="file"
        accept="audio/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            void onSongFile(file);
            setIncomingSong(file);
          }
          e.target.value = "";
        }}
      />
      <input
        ref={videoInputRef}
        type="file"
        multiple
        accept={VIDEO_ACCEPT}
        className="hidden"
        aria-label="Add your videos"
        onChange={(e) => {
          void uploads.add(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
      />
      {reel.song?.url && <audio ref={audioRef} src={reel.song.url} className="hidden" />}
      <span className="sr-only" aria-live="polite">
        {notice ?? `Playhead at ${timecode(playheadSec, true)}`}
      </span>
    </div>
  );
}

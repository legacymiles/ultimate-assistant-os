"use client";

// ---------------------------------------------------------------------------
// Music Video Studio — Create. The front door, and on purpose the only thing
// on it: a film frame you can develop with your pointer, one question, and a
// chat. Drop the song and a few photos, say what it should feel like, press
// Make my video. The editor exists, but behind "Director mode" — the owner's
// rule: one click here, every control there.
//
// Under the chat is the real engine, nothing staged:
//   song → analyzeSong + mapFor (in this browser, free) → transcribeSong when a
//   key allows → /api/seedance/interpret → direct() → replyFor()
//   Make my video → scoreFrom → toStoryboard → bridge /film (your GPU) →
//   bridge /edit (the cut, grade, B-roll, surprise) → the video, in the hero.
//   Free animatic → bridge /edit with stand-in cards, about a minute.
// ---------------------------------------------------------------------------

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { TextGenerateEffect } from "@/components/aceternity/text-generate-effect";
import { analyzeSong, mapFor, withLines } from "@/lib/seedance/audio/analyze.client";
import type { MusicMap } from "@/lib/seedance/audio/music-map";
import type { AudioTimeline } from "@/lib/seedance/audio/timeline";
import { transcribeSong } from "@/lib/seedance/audio/transcribe";
import type { LoadedAudio } from "@/lib/soundprint/audio-analysis";
import { COVERAGE_KINDS, DEFAULT_COVERAGE, rebalance, type CoverageKind, type CoverageMix } from "@/lib/seedance/direction/coverage";
import { direct, type Direction } from "@/lib/seedance/direction/director";
import { offlineInterpretation, type LyricInterpretation } from "@/lib/seedance/direction/lyrics";
import { BRIDGE_HELP, bridgeState, fileToDataUrl, shrinkImage, startEdit, watchEdit } from "@/lib/seedance/create/bridge";
import { applyCoverage, changedLine, parseIntent, presetFromText, replyFor, scoreFrom, type CreateRef, type Reply } from "@/lib/seedance/create/plan";
import { BUILT_IN_PRESETS } from "@/lib/seedance/presets/library";
import { PRESET_STATE_KEY, emptyPresetState, publishedPresets, type PresetState } from "@/lib/seedance/presets/registry";
import type { DirectorPreset } from "@/lib/seedance/presets/types";
import { toStoryboard } from "@/lib/seedance/score";
import { buildHandoff, clearHandoff, isEmpty, writeHandoff } from "@/lib/seedance/handoff";
import { RENDERING_STYLES, type RenderingStyleId } from "@/lib/seedance/taxonomy";
import { FilmError, startFilm, watchFilm } from "@/lib/studio/film";
import { loadLocal, saveLocal } from "@/lib/sync/appState";
import { h3Serif, isaBody } from "@/lib/fonts";
import { TrailHero } from "./TrailHero";
import { StylePicker, type StyleTab } from "./StylePicker";
import { IdeaShelf } from "./IdeaShelf";
import { cutImage, cutLine, lookFor, lookImage, LOOKS, shuffleStyles } from "@/lib/seedance/create/styles";
import { idOf, mixLabel, resolveMix, specOf } from "@/lib/seedance/create/mix";
import type { Idea } from "@/lib/seedance/create/ideas";
import { audioIntensity, hasSteadyBeat, songFeel } from "@/lib/seedance/create/styleWall";
import { reportCaught } from "@/lib/site-errors/client";
import { SongStep } from "./SongStep";
import { StyleWall } from "./StyleWall";
import { editFromClips } from "@/lib/seedance/create/yourVideos";
import type { UserClip } from "@/lib/seedance/types";
import { VIDEO_ACCEPT, YourVideos, isVideoFile, useVideoUploads } from "../YourVideos";
import "./create.css";
import "./wall.css";

/**
 * The front is three pages, in the order the owner asked for: the song first
 * ("the music can be uploaded before the styles for easier user page to page
 * flows"), then a director style off the wall, then the chat that directs it.
 * Every step can be reached from the rail at any time; none is a gate.
 */
type Step = "song" | "style" | "direct";
const STEPS: { id: Step; n: number; name: string }[] = [
  { id: "song", n: 1, name: "Audio" },
  { id: "style", n: 2, name: "Style" },
  { id: "direct", n: 3, name: "Direct" },
];

const STORE = "mv-create:v1";

interface Ref {
  id: string;
  name: string;
  role: CreateRef["role"];
  /** Shrunk data URL — shown in the chat and sent to the renderer. */
  url: string;
}

interface Song {
  name: string;
  file: File;
  durationSec: number;
  timeline: AudioTimeline;
  audio: LoadedAudio;
  map: MusicMap;
  words: "listening" | "heard" | "none";
  wordsNote?: string;
}

type Msg =
  | { id: string; role: "you"; text: string; refs: { name: string; role: Ref["role"]; url?: string }[]; song?: string }
  | { id: string; role: "jarvis"; text?: string; reply?: Reply; changed?: string; live?: boolean };

interface Saved {
  /**
   * The chosen cut: a single style's id, or a mix id (`mix:a+b@62`) when two
   * are blended. One field either way, so a mix survives a reload without a
   * second field that could fall out of step with it — mix.ts `specOf` reads
   * it back.
   */
  presetId: string;
  pinned: boolean;
  /** The picture itself. "auto" = whatever the chosen director would pick. */
  look: RenderingStyleId | "auto";
  coverage: "auto" | CoverageMix;
  surprise: number;
  aspect: "16:9" | "9:16" | "1:1";
  /** Every mix watched, newest first, as ids. "Keep every mix you tried." */
  mixes: string[];
  messages: Msg[];
  /** The owner's own videos, on their PC — the film is edited from them. */
  clips?: UserClip[];
}

/** How many past mixes to keep. Enough to go back through an evening's tries. */
const MIX_HISTORY = 24;

const uid = () => Math.random().toString(36).slice(2, 10);
const ROLE_NEXT: Record<Ref["role"], Ref["role"]> = { artist: "place", place: "look", look: "artist" };
const ROLE_NAME: Record<Ref["role"], string> = { artist: "Artist", place: "Place", look: "Look" };
const KIND_HUE: Record<CoverageKind, string> = { lyrical: "#8b8fff", emotional: "#c99bff", broll: "#3fd6c1", performance: "#f5a524", detail: "#ff7ab8" };

export function CinemaCreate() {
  const [saved, setSaved] = useState<Saved>(() => ({
    presetId: "larger-than-life",
    pinned: false,
    look: "auto",
    coverage: "auto",
    surprise: 0.5,
    aspect: "16:9",
    mixes: [],
    messages: [],
  }));
  const [presetState, setPresetState] = useState<PresetState>(emptyPresetState);
  const [song, setSong] = useState<Song | null>(null);
  const [songError, setSongError] = useState("");
  const [analysing, setAnalysing] = useState(false);
  const [pending, setPending] = useState<Ref[]>([]);
  const videoInput = useRef<HTMLInputElement>(null);
  const uploads = useVideoUploads(
    useCallback((clips: UserClip[]) => setSaved((s) => ({ ...s, clips: [...(s.clips ?? []), ...clips.filter((c) => !(s.clips ?? []).some((x) => x.id === c.id))] })), []),
  );
  const removeClip = (id: string) => setSaved((s) => ({ ...s, clips: (s.clips ?? []).filter((c) => c.id !== id) }));
  const [sentRefs, setSentRefs] = useState<Ref[]>([]);
  const [draft, setDraft] = useState("");
  const [vision, setVision] = useState("");
  const [variation, setVariation] = useState(0);
  const [interp, setInterp] = useState<LyricInterpretation | null>(null);
  const [plan, setPlan] = useState<Direction | null>(null);
  const [work, setWork] = useState<{ label: string; progress: number } | null>(null);
  const [video, setVideo] = useState<string | null>(null);
  const [menu, setMenu] = useState<"coverage" | null>(null);
  /** Which half of the big picker is open, or null when it is closed. */
  const [picker, setPicker] = useState<StyleTab | null>(null);
  const [dragging, setDragging] = useState(false);
  const [step, setStep] = useState<Step>("song");

  const analysis = useRef<Promise<Song | null> | null>(null);
  const songRef = useRef<Song | null>(null);
  /** The song last shown in a sent message — its chip appears once, not on every line. */
  const sentSong = useRef<string | null>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const songInput = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const compRef = useRef<HTMLFormElement>(null);
  const [compH, setCompH] = useState(120);

  // The box grows with its words wherever they come from — typing, or an idea
  // from the shelf dropped straight in. Sizing it only in onChange left a
  // pressed idea clipped to one line.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(140, el.scrollHeight)}px`;
  }, [draft]);

  // The composer is fixed and grows (tray, photos, longer text). The page keeps
  // exactly that much room at the bottom, so it never covers the last reply's
  // buttons — measured, because a guessed padding did.
  useEffect(() => {
    const el = compRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setCompH(el.getBoundingClientRect().height));
    ro.observe(el);
    return () => ro.disconnect();
  }, [step]);

  // ----- persistence: settings and the conversation text, never the media -----
  useEffect(() => {
    const s = loadLocal<Saved | null>(STORE, null);
    if (s) setSaved({ ...s, messages: (s.messages ?? []).map((m) => (m.role === "jarvis" ? { ...m, live: false } : { ...m, refs: m.refs.map((r) => ({ ...r, url: undefined })) })) });
    // Someone already mid-conversation comes back to it, not to step 1.
    if (s?.messages?.some((m) => m.role === "you")) setStep("direct");
    setPresetState(loadLocal<PresetState>(PRESET_STATE_KEY, emptyPresetState()));
  }, []);
  useEffect(() => {
    saveLocal<Saved>(STORE, { ...saved, messages: saved.messages.slice(-40).map((m) => (m.role === "you" ? { ...m, refs: m.refs.map(({ name, role }) => ({ name, role })) } : m)) });
  }, [saved]);
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [saved.messages.length, compH]);

  const presets = useMemo(() => {
    const list = publishedPresets(presetState);
    return list.length ? list : BUILT_IN_PRESETS;
  }, [presetState]);
  /**
   * The style on the film. `saved.presetId` may be a mix id, so it is resolved
   * through mix.ts rather than looked up — a mix is an ordinary DirectorPreset
   * by the time anything downstream sees it, which is why the director engine,
   * the plan and the render needed no changes for this feature.
   */
  const presetFor = useCallback(
    (id: string): DirectorPreset => resolveMix(specOf(id), presets) ?? presets[0],
    [presets],
  );
  const preset = presetFor(saved.presetId);
  // What the style wall ranks against. Audio with no steady beat (speech,
  // ambient, effects) is measured from its samples, because its section energy
  // is relative to nothing; measured once per file, not per render.
  const wallSong = useMemo(() => {
    if (!song) return null;
    const beat = hasSteadyBeat(song.timeline.bpmConfidence);
    return { ...songFeel(song.map, beat, beat ? undefined : audioIntensity(song.audio.samples, song.audio.sampleRate)), name: song.name };
  }, [song]);
  const set = (patch: Partial<Saved>) => setSaved((s) => ({ ...s, ...patch }));
  const say = (m: Omit<Extract<Msg, { role: "jarvis" }>, "id" | "role">) =>
    setSaved((s) => ({ ...s, messages: [...s.messages.map((x) => (x.role === "jarvis" ? { ...x, live: false } : x)), { id: uid(), role: "jarvis", ...m }] }));

  // ----- the song -------------------------------------------------------------
  const loadSong = useCallback((file: File) => {
    setSongError("");
    setAnalysing(true);
    setVideo(null);
    const job = (async () => {
      try {
        const { timeline, audio } = await analyzeSong(file);
        const s: Song = { name: file.name, file, durationSec: audio.durationSec, timeline, audio, map: mapFor(audio, timeline), words: "listening" };
        songRef.current = s;
        setSong(s);
        // The words, in the background: a missing key costs the lyrics, never the plan.
        void transcribeSong(audio, { hint: file.name.replace(/\.[^.]+$/, "") }).then(async (out) => {
          const cur = songRef.current;
          if (!cur || cur.file !== file) return;
          if (!out.lines.length) {
            const next = { ...cur, words: "none" as const, wordsNote: out.note };
            songRef.current = next;
            setSong(next);
            return;
          }
          const tl = withLines(cur.timeline, out.lines, "heard", out.note);
          const next: Song = { ...cur, timeline: tl, map: mapFor(cur.audio, tl), words: "heard" };
          songRef.current = next;
          setSong(next);
          setInterp(offlineInterpretation(out.lines));
          try {
            const res = await fetch("/api/seedance/interpret", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ lines: out.lines, title: cur.name.replace(/\.[^.]+$/, ""), approach: preset.lyrics.approach }),
            });
            const data = (await res.json()) as { interpretation?: LyricInterpretation };
            if (data.interpretation) setInterp(data.interpretation);
          } catch {
            /* the offline reading stands */
          }
        });
        return s;
      } catch (e) {
        setSongError(e instanceof Error ? e.message : "That file couldn't be read.");
        reportCaught(e, "seedance-studio/create/song");
        return null;
      } finally {
        setAnalysing(false);
      }
    })();
    analysis.current = job;
  }, [preset.lyrics.approach]);

  const addImages = useCallback(async (files: File[]) => {
    const imgs = files.filter((f) => f.type.startsWith("image/")).slice(0, 6);
    const made: Ref[] = [];
    const haveArtist = [...sentRefs, ...pending].some((r) => r.role === "artist");
    for (const f of imgs) {
      try {
        const url = await shrinkImage(f);
        made.push({ id: uid(), name: f.name, url, role: !haveArtist && !made.some((m) => m.role === "artist") ? "artist" : "place" });
      } catch {
        /* an unreadable picture is skipped, not fatal */
      }
    }
    setPending((p) => [...p, ...made].slice(0, 8));
  }, [pending, sentRefs]);

  const takeFiles = useCallback((files: File[]) => {
    const audio = files.find((f) => f.type.startsWith("audio/") || /\.(mp3|wav|m4a|flac|ogg|oga|opus|aac|weba)$/i.test(f.name));
    if (audio) loadSong(audio);
    // Videos are footage to cut, not pictures — they go to Your videos.
    const vids = files.filter(isVideoFile);
    if (vids.length) void uploads.add(vids);
    void addImages(files);
  }, [addImages, loadSong, uploads]);

  // ----- planning ---------------------------------------------------------------
  const replan = useCallback((s: Song, opts: { vision: string; presetId: string; coverage: Saved["coverage"]; surprise: number; aspect: Saved["aspect"]; variation: number; refs: Ref[] }) => {
    const p = presetFor(opts.presetId);
    return {
      p,
      d: direct({
        map: s.map,
        preset: p,
        title: s.name.replace(/\.[^.]+$/, ""),
        aspectRatio: opts.aspect,
        lines: s.timeline.lines,
        interpretation: interp ?? offlineInterpretation(s.timeline.lines),
        coverage: opts.coverage,
        surprise: opts.surprise,
        variation: opts.variation,
        vision: [opts.vision, opts.refs.some((r) => r.role === "artist") ? "The artist must look exactly like the reference photo in every shot." : ""].filter(Boolean).join(" "),
      }),
    };
  }, [interp, presetFor]);

  const send = async () => {
    const text = draft.trim();
    const refs = pending;
    if (!text && !refs.length) return;
    setDraft("");
    setPending([]);
    const allRefs = [...sentRefs, ...refs];
    setSentRefs(allRefs);
    const newSong = song && song.name !== sentSong.current ? song.name : undefined;
    if (newSong) sentSong.current = newSong;
    setSaved((s) => ({
      ...s,
      messages: [...s.messages, { id: uid(), role: "you", text, refs: refs.map(({ name, role, url }) => ({ name, role, url })), ...(newSong ? { song: newSong } : {}) }],
    }));

    const current = song ?? (analysis.current ? await analysis.current : null);
    if (!current) {
      say({ text: "Drop your song in first — everything is cut to it. Add photos of the artist or the places you picture, too." });
      return;
    }
    const intent = parseIntent(text);
    let presetId = saved.presetId;
    let pinned = saved.pinned;
    if (intent.preset) {
      presetId = intent.preset.id;
      pinned = true;
    } else if (!pinned && !plan) {
      presetId = presetFromText(text)?.id ?? presetId;
    }
    let coverage = saved.coverage;
    if (intent.coverage?.length) coverage = applyCoverage(coverage === "auto" ? plan?.coverage.target ?? DEFAULT_COVERAGE : coverage, intent.coverage);
    const surprise = intent.surprise ?? saved.surprise;
    const aspect = intent.aspect ?? saved.aspect;
    const nextVariation = intent.variation ? variation + 1 : variation;
    const nextVision = [vision, text].filter(Boolean).join(" ").slice(-1200);
    setVision(nextVision);
    setVariation(nextVariation);
    set({ presetId, pinned, coverage, surprise, aspect });

    const before = plan;
    const beforeName = preset.name;
    const { p, d } = replan(current, { vision: nextVision, presetId, coverage, surprise, aspect, variation: nextVariation, refs: allRefs });
    setPlan(d);
    say({ reply: replyFor(d, current.map, p, allRefs.map(({ name, role }) => ({ name, role }))), changed: changedLine(before, d, beforeName, p.name), live: true });
  };

  // Lyrics that arrive after the plan improve it, quietly.
  useEffect(() => {
    if (!song || !plan || song.words !== "heard") return;
    const { p, d } = replan(song, { vision, presetId: saved.presetId, coverage: saved.coverage, surprise: saved.surprise, aspect: saved.aspect, variation, refs: sentRefs });
    setPlan(d);
    say({ reply: replyFor(d, song.map, p, sentRefs.map(({ name, role }) => ({ name, role }))), changed: "Heard the words — the plan now follows them.", live: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [song?.words, interp]);

  // ----- making it --------------------------------------------------------------
  const ensureBridge = async () => {
    const st = await bridgeState();
    if (st === "ok") return true;
    say({ text: BRIDGE_HELP[st] });
    return false;
  };

  const animatic = async () => {
    if (!plan || !song || work) return;
    if (!(await ensureBridge())) return;
    try {
      setWork({ label: "Cutting a free preview", progress: 0 });
      const soundtrack = await fileToDataUrl(song.file);
      const id = await startEdit({ edl: plan.edl, coverage: plan.slots, animatic: true, soundtrack });
      const url = await watchEdit(id, (v) => setWork({ label: v.status === "queued" ? "Waiting for the renderer" : `Cutting the preview · ${v.stage ?? ""}`, progress: v.progress }));
      setVideo(url);
      say({ text: "Here's the preview cut — every cut, transition and grade where the film will have them, with cards in place of footage. Make my video renders the real shots." });
    } catch (e) {
      say({ text: e instanceof Error ? e.message : "The preview failed." });
    } finally {
      setWork(null);
    }
  };

  /**
   * Opening the Director takes the film with it.
   *
   * Written on the click rather than kept in step with Create, because this is
   * a handoff and not a sync: the two screens answer different questions, and
   * a Director that silently followed Create would overwrite the editing done
   * in it. The other side reads this once and clears it.
   *
   * The board is built here, the same way "Make my video" builds it, so what
   * lands on the timeline is the plan the owner was just looking at — not a
   * second plan made from the same words.
   */
  const handOff = () => {
    const style = RENDERING_STYLES.find((s) => s.id === lookFor(saved.look, preset)) ?? RENDERING_STYLES[0];
    const board =
      plan && song
        ? scoreFrom(plan, song.timeline, preset, {
            title: song.name.replace(/\.[^.]+$/, ""),
            vision,
            refs: sentRefs.map(({ name, role }) => ({ name, role })),
            renderingPrompt: style.prompt,
          })
        : undefined;
    const h = buildHandoff({
      presetId: saved.presetId,
      look: saved.look,
      aspect: saved.aspect,
      idea: vision,
      song: song ? { name: song.name, durationSec: song.durationSec } : undefined,
      score: board,
    });
    if (isEmpty(h)) clearHandoff();
    else writeHandoff(h);
  };

  const make = async () => {
    if (!plan || !song || work) return;
    if (!(await ensureBridge())) return;
    if (saved.clips?.length) return makeFromClips(saved.clips);
    // The owner's pick wins; "auto" falls back to the director's own first look.
    const style = RENDERING_STYLES.find((s) => s.id === lookFor(saved.look, preset)) ?? RENDERING_STYLES[0];
    const score = scoreFrom(plan, song.timeline, preset, {
      title: song.name.replace(/\.[^.]+$/, ""),
      vision,
      refs: sentRefs.map(({ name, role }) => ({ name, role })),
      renderingPrompt: style.prompt,
    });
    try {
      setWork({ label: "Sending the shots to your GPU", progress: 0 });
      const soundtrack = await fileToDataUrl(song.file);
      const filmId = await startFilm({ board: toStoryboard(score), subjects: sentRefs.map((r) => r.url), characters: [], soundtrack, audioMode: "master" });
      await watchFilm(filmId, (v) => {
        const total = v.shots.length || plan.slots.length;
        const eta = v.etaSeconds > 90 ? ` · about ${Math.round(v.etaSeconds / 60)} min left` : "";
        setWork({ label: `Filming shot ${Math.min(total, v.doneShots + 1)} of ${total}${eta}`, progress: v.doneShots / total });
      });
      setWork({ label: "Cutting, grading and adding the B-roll", progress: 0 });
      const editId = await startEdit({ edl: plan.edl, coverage: plan.slots, filmId, soundtrack });
      const url = await watchEdit(editId, (v) => setWork({ label: `Editing · ${v.stage ?? ""}`, progress: v.progress }));
      setVideo(url);
      say({ text: "Your video is ready — it's playing at the top. Ask for changes here, or open Director mode to edit it shot by shot." });
    } catch (e) {
      say({ text: e instanceof FilmError || e instanceof Error ? e.message : "The render failed." });
    } finally {
      setWork(null);
    }
  };

  /**
   * The owner's own videos, edited into the song: no generating, so it takes
   * a minute or two, not an hour. The VFX editing style decides the cuts, the
   * transitions and the effects; the busiest footage lands on the drops.
   */
  const makeFromClips = async (clips: UserClip[]) => {
    if (!song) return;
    const edit = editFromClips({
      map: song.map,
      preset,
      title: song.name.replace(/\.[^.]+$/, ""),
      aspectRatio: saved.aspect,
      lines: song.timeline.lines,
      interpretation: interp ?? offlineInterpretation(song.timeline.lines),
      surprise: saved.surprise,
      variation,
      vision,
      clips,
    });
    if (!edit) {
      say({ text: "None of those videos could be used — each needs at least a second of picture. Add another and try again." });
      return;
    }
    try {
      setWork({ label: `Cutting your ${clips.length} video${clips.length === 1 ? "" : "s"} to the song`, progress: 0 });
      const soundtrack = await fileToDataUrl(song.file);
      const editId = await startEdit({ edl: edit.direction.edl, coverage: edit.plan.slots, clips: edit.sources, soundtrack });
      const url = await watchEdit(editId, (v) => setWork({ label: `Editing your videos · ${v.stage ?? ""}`, progress: v.progress }));
      setVideo(url);
      const used = Object.values(edit.plan.used).filter((x) => x > 0).length;
      say({ text: `Your video is ready — ${edit.plan.slots.length} cuts from ${used} of your ${clips.length} videos, edited as ${preset.name}. ${edit.plan.notes[0] ?? ""} Ask for changes here, or try another VFX editing style and make it again.` });
    } catch (e) {
      reportCaught(e, "seedance-studio/create/your-videos");
      say({ text: e instanceof Error ? e.message : "The edit failed." });
    } finally {
      setWork(null);
    }
  };

  // ----- the two style choices -------------------------------------------------------
  /**
   * Keep every mix that was watched. The owner asked for it ("keep every mix
   * you tried") and the preview flow needs it: backing out of an attempt must
   * not lose it, or "go back and keep trying" costs you the thing you liked.
   *
   * Newest first, no duplicates — the same blend of the same pair is the same
   * mix, which is what the stable id in mix.ts is for.
   */
  const remember = useCallback((id: string) => {
    setSaved((s) => (s.mixes[0] === id ? s : { ...s, mixes: [id, ...s.mixes.filter((x) => x !== id)].slice(0, MIX_HISTORY) }));
  }, []);


  /** Pick a director. The plan is re-cut at once, so the change is visible, not promised. */
  const pickCut = (id: string) => {
    const next = presetFor(id);
    if (!next) return;
    const was = preset;
    remember(id);
    set({ presetId: id, pinned: true });
    setPicker(null);
    if (song && plan) {
      const { d } = replan(song, { vision, presetId: id, coverage: saved.coverage, surprise: saved.surprise, aspect: saved.aspect, variation, refs: sentRefs });
      const before = plan;
      setPlan(d);
      say({ reply: replyFor(d, song.map, next, sentRefs.map(({ name, role }) => ({ name, role }))), changed: changedLine(before, d, was.name, next.name), live: true });
    }
  };

  /**
   * Pick a look. It changes what the shots are MADE of, not where the cuts
   * land, so there is nothing to re-cut — but the page still says what changed,
   * because a silent setting is one the user stops trusting.
   */
  const pickLook = (id: RenderingStyleId | "auto") => {
    if (id === saved.look) return setPicker(null);
    set({ look: id });
    setPicker(null);
    const name = id === "auto" ? `${LOOKS.find((l) => l.id === lookFor("auto", preset))?.name ?? "the director's own"} (the director's choice)` : LOOKS.find((l) => l.id === id)?.name ?? id;
    say({ changed: `Done: art style set to ${name}. The VFX editing style is unchanged.` });
  };

  /**
   * "Surprise me": both choices at once, neither of them the current one.
   *
   * It re-cuts the same way pickCut does rather than leaving the plan stale,
   * and it says what it landed on — a button that silently randomises two
   * settings is one the user cannot undo in their head.
   */
  const shuffle = () => {
    const was = preset;
    const pair = shuffleStyles(presets, { presetId: saved.presetId, look: lookFor(saved.look, preset) });
    const next = presets.find((p) => p.id === pair.presetId);
    if (!next) return;
    const lookName = LOOKS.find((l) => l.id === pair.look)?.name ?? pair.look;
    set({ presetId: pair.presetId, look: pair.look, pinned: true });
    setPicker(null);
    if (song && plan) {
      const { d } = replan(song, { vision, presetId: pair.presetId, coverage: saved.coverage, surprise: saved.surprise, aspect: saved.aspect, variation, refs: sentRefs });
      const before = plan;
      setPlan(d);
      say({
        reply: replyFor(d, song.map, next, sentRefs.map(({ name, role }) => ({ name, role }))),
        changed: `Surprised you: cut like ${next.name}, every shot as ${lookName}.${changedLine(before, d, was.name, next.name) ? ` ${changedLine(before, d, was.name, next.name)}` : ""}`,
        live: true,
      });
    } else {
      say({ changed: `Surprised you: cut like ${next.name} — ${cutLine(next, song?.map.bpm ?? 100)} Every shot rendered as ${lookName}.` });
    }
  };

  /**
   * A director style off the wall: the cut becomes that style and the look
   * goes back to the style's own picture ("auto" resolves to it), because the
   * wall sold the two together — Starry Night Motion IS a painting. Look can
   * still be changed on its own afterwards.
   */
  const useStyle = (next: DirectorPreset) => {
    const was = preset;
    remember(next.id);
    set({ presetId: next.id, pinned: true, look: "auto" });
    setStep("direct");
    const lookName = LOOKS.find((l) => l.id === next.visual.renderingStyles[0])?.name ?? next.visual.renderingStyles[0];
    if (song && plan) {
      const { d } = replan(song, { vision, presetId: next.id, coverage: saved.coverage, surprise: saved.surprise, aspect: saved.aspect, variation, refs: sentRefs });
      const before = plan;
      setPlan(d);
      say({ reply: replyFor(d, song.map, next, sentRefs.map(({ name, role }) => ({ name, role }))), changed: changedLine(before, d, was.name, next.name) || `Now directed as ${next.name}.`, live: true });
    } else {
      say({ changed: `Style set: ${next.name} — ${cutLine(next, song?.map.bpm ?? 100)} Every shot as ${lookName}. ${song ? "Say what it should feel like and I'll plan it." : "Drop your song and say what it should feel like."}` });
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  /** An idea from the shelf: sets both choices and writes the first message. */
  const useIdea = (idea: Idea) => {
    set({ presetId: idea.presetId, pinned: true, look: idea.look });
    setDraft(idea.prompt);
    box.current?.focus();
    box.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  };

  // ----- coverage ------------------------------------------------------------------
  const mix: CoverageMix = saved.coverage === "auto" ? plan?.coverage.target ?? DEFAULT_COVERAGE : saved.coverage;
  const setKind = (k: CoverageKind, v: number) => set({ coverage: rebalance(mix, k, v) });

  const title = song ? song.name.replace(/\.[^.]+$/, "") : "";
  const lastJarvis = [...saved.messages].reverse().find((m) => m.role === "jarvis");
  // The opening screen ends when the USER says something — not when Jarvis
  // acknowledges a setting. Picking a look used to collapse the whole layout.
  const started = saved.messages.some((m) => m.role === "you") || !!video;

  return (
    <div
      // On the opening screen the chat sits in the middle of the page, as the
      // one thing to do. Once there is a conversation it pins to the bottom,
      // because a composer that scrolls away is a composer you hunt for.
      className={`mvc ${started ? "" : "is-start "}${h3Serif.variable} ${isaBody.variable}`}
      style={{ paddingBottom: step === "direct" ? compH + 48 : 48 }}
      onDragOver={(e) => {
        if (!Array.from(e.dataTransfer.types).includes("Files")) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        takeFiles(Array.from(e.dataTransfer.files));
      }}
    >
      <a className="mvc-skip" href="#mvc-box">Skip to the prompt</a>
      <header className="mvc-top">
        <Link href="/" data-back className="mvc-back">← Back</Link>
        <b>Music Video Studio</b>
        <span className="mvc-sp" />
        <Link href="/apps/seedance-studio?mode=director" className="mvc-dm" onClick={handOff}>Director mode →</Link>
      </header>

      <nav className="mvw-rail" aria-label="Steps">
        {STEPS.map((x, i) => {
          const done = x.id === "song" ? !!song : x.id === "style" ? saved.pinned : started;
          const note = x.id === "song" ? (analysing ? "listening…" : song ? title : "") : x.id === "style" ? (saved.pinned ? preset.name : "") : "";
          return (
            <span key={x.id} style={{ display: "contents" }}>
              {i > 0 && <span className="mvw-rail-sep" aria-hidden="true" />}
              <button type="button" aria-current={step === x.id ? "step" : undefined} className={done && step !== x.id ? "is-done" : ""} onClick={() => setStep(x.id)}>
                <i>{done && step !== x.id ? "✓" : x.n}</i>
                {x.name}
                {note && <s>{note}</s>}
              </button>
            </span>
          );
        })}
      </nav>

      {step === "song" && (
        <SongStep
          song={song ? { name: song.name, durationSec: song.durationSec, map: song.map, words: song.words, beat: hasSteadyBeat(song.timeline.bpmConfidence) } : null}
          analysing={analysing}
          error={songError}
          onFile={loadSong}
          onNext={() => setStep("style")}
          onSkip={() => setStep("direct")}
        />
      )}

      {step === "style" && (
        <StyleWall
          presets={presets}
          song={wallSong}
          selectedId={saved.pinned ? specOf(saved.presetId).a : ""}
          photos={[...sentRefs, ...pending].map((r) => r.url).filter((u): u is string => !!u)}
          onUse={useStyle}
          onBack={() => setStep("song")}
        />
      )}

      {step === "direct" && (<>

      {/* The screen leads with the chat. The stage only exists once there is
          something to watch — the preview cut, or the finished film. */}
      {video && (
        <section className="mvc-stage" aria-label="Your music video">
          <TrailHero base="/seedance/create/sketch.webp" reveal="/seedance/create/film.webp" video={video} label="Your music video" />
        </section>
      )}

      {!video && (
        <h1 className="mvc-title">
          What should it <em>feel</em> like?
        </h1>
      )}

      <main className="mvc-col">
        {!saved.messages.length && (
          <TextGenerateEffect
            className="mvc-lede"
            stagger={0.05}
            duration={0.5}
            words="Drop your song, add photos of the artist or the places you picture, and say what it should feel like. Jarvis hears every bar and directs the rest."
          />
        )}
        <ol className="mvc-thread" aria-live="polite">
          {saved.messages.map((m) =>
            m.role === "you" ? (
              <li key={m.id} className="mvc-you">
                {m.text && <p>{m.text}</p>}
                {(m.song || m.refs.length > 0) && (
                  <div className="mvc-att">
                    {m.song && <span className="mvc-chip">♪ {m.song}</span>}
                    {m.refs.map((r, i) =>
                      r.url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img key={i} src={r.url} alt={`${ROLE_NAME[r.role]} reference: ${r.name}`} />
                      ) : (
                        <span key={i} className="mvc-chip">{ROLE_NAME[r.role]} photo</span>
                      ),
                    )}
                  </div>
                )}
              </li>
            ) : (
              <li key={m.id} className="mvc-jarvis">
                <span className="mvc-dot" aria-hidden="true" />
                <div>
                  {m.changed && <p className="mvc-changed">{m.changed}</p>}
                  {m.text && <p className="mvc-say">{m.text}</p>}
                  {m.reply && (
                    <>
                      {m.live ? <TextGenerateEffect className="mvc-say" stagger={0.04} duration={0.4} words={m.reply.heard} /> : <p className="mvc-say">{m.reply.heard}</p>}
                      <ul className={`mvc-plan${m.live ? " is-live" : ""}`}>
                        {m.reply.plan.map((x, i) => (
                          <li key={x.label} style={{ animationDelay: `${0.5 + i * 0.18}s` }}>
                            <b>{x.label}</b>
                            <span>{x.text}</span>
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                  {m.reply && m === lastJarvis && plan && (
                    <div className="mvc-cta">
                      <button type="button" className="mvc-go" onClick={make} disabled={!!work}>{saved.clips?.length ? `Edit my ${saved.clips.length} video${saved.clips.length === 1 ? "" : "s"}` : "Make my video"}</button>
                      <button type="button" className="mvc-ghost" onClick={animatic} disabled={!!work}>Free preview</button>
                      <span className="mvc-meta">{m.reply.meta}</span>
                    </div>
                  )}
                </div>
              </li>
            ),
          )}
        </ol>
        {work && (
          <div className="mvc-work" role="status">
            <span>{work.label}</span>
            <i style={{ transform: `scaleX(${Math.max(0.03, work.progress)})` }} />
          </div>
        )}
        <div ref={endRef} />
      </main>

      <form
        ref={compRef}
        className={`mvc-comp${dragging ? " is-drop" : ""}`}
        data-standout="the chat with the look and the cut sitting on it, each opening a picker of real frames"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        {(song || analysing || songError || pending.length > 0) && (
          <div className="mvc-tray">
            {analysing && <span className="mvc-chip">♪ Listening…</span>}
            {song && !analysing && (
              <span className="mvc-chip" title={song.wordsNote}>
                ♪ {title} · {Math.floor(song.durationSec / 60)}:{String(Math.floor(song.durationSec % 60)).padStart(2, "0")} · {Math.round(song.map.bpm)} BPM
                {song.words === "listening" ? " · hearing the words" : song.words === "heard" ? " · words heard" : ""}
              </span>
            )}
            {songError && <span className="mvc-chip is-bad">{songError}</span>}
            {pending.map((r) => (
              <span key={r.id} className="mvc-ref">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={r.url} alt={r.name} />
                <button type="button" onClick={() => setPending((p) => p.map((x) => (x.id === r.id ? { ...x, role: ROLE_NEXT[x.role] } : x)))} title="What this photo is for — tap to change">
                  {ROLE_NAME[r.role]}
                </button>
                <button type="button" className="mvc-x" aria-label={`Remove ${r.name}`} onClick={() => setPending((p) => p.filter((x) => x.id !== r.id))}>×</button>
              </span>
            ))}
          </div>
        )}
        {((saved.clips?.length ?? 0) > 0 || uploads.pending.length > 0 || uploads.problem) && (
          <YourVideos compact clips={saved.clips ?? []} uploads={uploads} onRemove={removeClip} />
        )}
        {/* The choices live ON the chat, each opening something bigger. */}
        <div className="mvc-opts">
          <button type="button" className="mvc-opt" onClick={() => setPicker("look")} aria-haspopup="dialog">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <span className="mvc-oth"><img onError={(e) => { e.currentTarget.style.visibility = "hidden"; }} src={lookImage(lookFor(saved.look, preset))} alt="" /></span>
            <b>Art style</b>
            <s>{saved.look === "auto" ? "Director's choice" : LOOKS.find((l) => l.id === saved.look)?.name}</s>
          </button>
          <button type="button" className="mvc-opt is-on" onClick={() => setPicker("cut")} aria-haspopup="dialog">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <span className="mvc-oth"><img onError={(e) => { e.currentTarget.style.visibility = "hidden"; }} src={cutImage(preset.id)} alt="" /></span>
            <b>VFX editing style</b>
            {/* A mix reads with its split ("Velvet Noir × Raw Kinetic 62/38"),
                because the two names alone do not say which one is leading. */}
            <s>{(() => { const sp = specOf(saved.presetId); const pa = presets.find((p) => p.id === sp.a); const pb = sp.b ? presets.find((p) => p.id === sp.b) ?? null : null; return pa ? mixLabel(pa, pb, sp.blend) : preset.name; })()}</s>
          </button>
          <button type="button" className="mvc-opt" onClick={() => songInput.current?.click()}>
            <span className="mvc-oth mvc-oth-song" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M9 18V5l11-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="17" cy="16" r="3" /></svg>
            </span>
            <b>Song</b>
            <s>{analysing ? "Listening…" : song ? title : "Drop it in"}</s>
          </button>
          <button type="button" className="mvc-opt" onClick={() => imageInput.current?.click()}>
            <span className="mvc-oth mvc-oth-song" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><rect x="3" y="4" width="18" height="16" rx="3" /><circle cx="9" cy="10" r="1.8" /><path d="m21 16-5-5-8 9" /></svg>
            </span>
            <b>Photos</b>
            <s>{pending.length || sentRefs.length ? `${pending.length + sentRefs.length} added` : "Optional"}</s>
          </button>
          <button type="button" className="mvc-opt" onClick={() => videoInput.current?.click()}>
            <span className="mvc-oth mvc-oth-song" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><rect x="3" y="5" width="13" height="14" rx="3" /><path d="m16 10 5-3v10l-5-3" /></svg>
            </span>
            <b>Your videos</b>
            <s>{saved.clips?.length ? `${saved.clips.length} to edit` : "I'll edit them"}</s>
          </button>
        </div>
        <div className="mvc-line">
          <label htmlFor="mvc-box" className="mvc-sr">Describe the video you want</label>
          <textarea
            id="mvc-box"
            ref={box}
            rows={1}
            value={draft}
            placeholder={song ? (plan ? "Ask for a change…" : "Describe the video you want…") : "Drop your song, then describe it…"}
            onChange={(e) => {
              setDraft(e.target.value);
              // Grow with the words, up to the CSS max, instead of scrolling a one-line box.
              e.target.style.height = "auto";
              e.target.style.height = `${Math.min(140, e.target.scrollHeight)}px`;
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void send();
              }
            }}
            onPaste={(e) => {
              const files = Array.from(e.clipboardData.files);
              if (files.length) takeFiles(files);
            }}
          />
          <div className="mvc-pop-wrap">
            <button type="button" className="mvc-ic" aria-label="Visual coverage — advanced" aria-expanded={menu === "coverage"} onClick={() => setMenu(menu === "coverage" ? null : "coverage")}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12" /><circle cx="16" cy="6" r="2" /><circle cx="10" cy="12" r="2" /><circle cx="18" cy="18" r="2" /></svg>
            </button>
            {menu === "coverage" && (
              <div className="mvc-pop mvc-cov">
                <h2>Visual coverage</h2>
                <p>How much of the film each kind of footage gets. Always 100.</p>
                <div className="mvc-seg">
                  <button type="button" aria-pressed={saved.coverage === "auto"} onClick={() => set({ coverage: "auto" })}>Let Jarvis decide</button>
                  <button type="button" aria-pressed={saved.coverage !== "auto"} onClick={() => set({ coverage: { ...mix } })}>Set it myself</button>
                </div>
                <div className="mvc-bar" aria-hidden="true">{COVERAGE_KINDS.map((k) => <i key={k.id} style={{ flex: mix[k.id], background: KIND_HUE[k.id] }} />)}</div>
                {COVERAGE_KINDS.map((k) => (
                  <label key={k.id} className="mvc-sl">
                    <span><i style={{ background: KIND_HUE[k.id] }} />{k.name}</span>
                    <input type="range" min={0} max={100} value={mix[k.id]} disabled={saved.coverage === "auto"} onChange={(e) => setKind(k.id, Number(e.target.value))} style={{ accentColor: KIND_HUE[k.id] }} />
                    <b>{mix[k.id]}</b>
                  </label>
                ))}
                <label className="mvc-sl">
                  <span><i style={{ background: "#ff7ab8" }} />Visual surprise</span>
                  <input type="range" min={0} max={100} value={Math.round(saved.surprise * 100)} onChange={(e) => set({ surprise: Number(e.target.value) / 100 })} style={{ accentColor: "#ff7ab8" }} />
                  <b>{Math.round(saved.surprise * 100)}</b>
                </label>
                <p className="mvc-why">
                  {saved.coverage === "auto"
                    ? plan?.coverage.why.length ? `Jarvis chose these: ${plan.coverage.why.slice(0, 3).join("; ")}.` : "Jarvis sets these from the song once it has heard it."
                    : "Move one and the others make room. Your mix is used for the next plan."}
                </p>
              </div>
            )}
          </div>
          <button type="submit" className="mvc-send" aria-label="Send" disabled={!draft.trim() && !pending.length}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7" /></svg>
          </button>
        </div>
        <input ref={videoInput} type="file" accept={VIDEO_ACCEPT} multiple hidden aria-label="Add your videos" onChange={(e) => { void uploads.add(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
        <input ref={imageInput} type="file" accept="image/*" multiple hidden onChange={(e) => { void addImages(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
        <input ref={songInput} type="file" accept="audio/*,.mp3,.wav,.m4a,.flac,.ogg,.opus,.aac" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) loadSong(f); e.target.value = ""; }} />
      </form>

      {/* Under the chat, and only on the empty screen: once a conversation is
          going, the ideas are behind you and the thread is what matters. */}
      {!started && <IdeaShelf onPick={useIdea} />}
      </>)}

      {picker && (
        <StylePicker
          tab={picker}
          onTab={setPicker}
          presets={presets}
          presetId={saved.presetId}
          look={saved.look}
          bpm={song?.map.bpm ?? 100}
          songLabel={song ? `${title} · ${Math.round(song.map.bpm)} BPM` : undefined}
          history={saved.mixes}
          photos={[...sentRefs, ...pending].map((r) => r.url).filter((u): u is string => !!u)}
          onTried={remember}
          onPickCut={pickCut}
          onPickLook={pickLook}
          onSurprise={shuffle}
          onClose={() => setPicker(null)}
        />
      )}
    </div>
  );
}

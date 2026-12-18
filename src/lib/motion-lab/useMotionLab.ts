"use client";

// ---------------------------------------------------------------------------
// Motion Lab's one piece of state.
//
// Everything the workspace does goes through here, so there is exactly one
// place that knows what "the project" is: the panel lists it, the stage renders
// its film, the chat patches it, the exporter encodes it.
//
// Three rules it keeps:
//
//   NOTHING IS CLAIMED THAT DID NOT HAPPEN. Every action returns a note in
//   plain words and sets `note`; a save that reached this device but not the
//   server says so. There is no simulated progress anywhere — `progress` is
//   fed by the decoder and the encoder themselves.
//
//   THE AUDIO NEVER LEAVES MEMORY. The decoded AudioBuffer is held here for
//   playback and for muxing into the export. It is not in the project document
//   and never goes through a model.
//
//   A REVISION IS A PATCH. `direct` asks a brain for a FilmPatch and hands it
//   to `patchFilm`, which rebuilds only what the patch touches. The previous
//   film is kept one deep for Compare.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { askJarvisText } from "@/lib/jarvis-brain";
import { reportCaught } from "@/lib/site-errors/client";
import { fileRequest } from "@/lib/studio-home/fileRequest";

import { analyzeTrack, trackHash, type AnalyzeProgress } from "./analyze.client";
import * as api from "./client";
import { defaultBrief } from "./choreograph";
import { directorPrompt, offlinePatch, parseAnswer, SYSTEM } from "./direct";
import { briefOf, buildFilm, filmBrief, patchFilm, type FilmPatch } from "./film";
// Loaded at the moment the owner presses render, not on page load: the
// encoder reaches the renderer, and the renderer is Three.js.
import type { RenderOptions, RenderProgress } from "./encode";
import { measureAccuracy } from "./accuracy";
import type {
  Aspect,
  DirectorTurn,
  MotionFilm,
  MotionProject,
  MusicAnalysis,
  ProjectSummary,
  RenderJob,
  SavedPrompt,
  SavedStyle,
  StyleBlend,
} from "./types";

const id = (p: string) => `${p}-${Math.random().toString(36).slice(2, 10)}`;
const now = () => new Date().toISOString();
const plain = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

export function emptyProject(title = "New film"): MotionProject {
  return {
    id: id("ml"),
    title,
    createdAt: now(),
    updatedAt: now(),
    track: null,
    analysis: null,
    film: null,
    previous: null,
    turns: [],
    renders: [],
    styles: [],
    prompts: [],
    quality: "medium",
    status: "new",
  };
}

/** What the decoder handed back, kept out of the document on purpose. */
interface LoadedAudio {
  buffer: AudioBuffer;
  /** The project this buffer belongs to, so a stale one is never played. */
  projectId: string;
}

export type Busy = "analyzing" | "directing" | "rendering" | null;

/** The last video made in this browser, kept so it can be watched here. */
export interface MadeVideo {
  href: string;
  name: string;
  type: string;
  bytes: number;
  seconds: number;
  fps: number;
  width: number;
  height: number;
}

export function useMotionLab() {
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [listNote, setListNote] = useState("");
  const [project, setProject] = useState<MotionProject | null>(null);
  const [audio, setAudio] = useState<LoadedAudio | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  /**
   * A look the owner picked before there was any song: the empty screen lets
   * them choose first, and the first film built wears it.
   */
  const [pendingStyle, setPendingStyle] = useState<StyleBlend | null>(null);
  const [progress, setProgress] = useState<AnalyzeProgress | RenderProgress | null>(null);
  const [made, setMade] = useState<MadeVideo | null>(null);
  const [note, setNote] = useState("");
  const [brain, setBrain] = useState("");

  const abort = useRef<AbortController | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // --- loading --------------------------------------------------------------

  const refresh = useCallback(async () => {
    try {
      setProjects(await api.listProjects());
      setListNote("");
    } catch (e) {
      reportCaught(e, "motion-lab/list");
      setListNote(plain(e, "Your project list couldn't be read. Anything open here still works."));
    }
  }, []);

  const open = useCallback(async (projectId: string) => {
    const local = api.loadLocalProject(projectId);
    if (local) setProject(local);
    api.rememberOpened(projectId);
    setAudio(null);
    try {
      const fromServer = await api.fetchProject(projectId);
      // The newer of the two wins, so a laptop edit does not lose a phone edit.
      if (fromServer && (!local || fromServer.updatedAt > local.updatedAt)) setProject(fromServer);
      if (!fromServer && !local) setNote("That project isn't here any more.");
    } catch (e) {
      reportCaught(e, "motion-lab/open");
      if (!local) setNote(plain(e, "That project couldn't be opened."));
      else setNote("Showing the copy on this device — the server didn't answer.");
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // First paint: reopen whatever was last open on this device.
  const booted = useRef(false);
  useEffect(() => {
    if (booted.current) return;
    booted.current = true;
    const last = api.lastOpened();
    if (last) void open(last);
  }, [open]);

  // --- saving ---------------------------------------------------------------

  /** Saves here immediately and on the server a moment later, coalesced. */
  const commit = useCallback((next: MotionProject, immediate = false) => {
    setProject(next);
    api.saveLocalProject(next);
    if (saveTimer.current) clearTimeout(saveTimer.current);
    const run = async () => {
      const out = await api.saveProject(next);
      if (out.note) setNote(out.note);
      void refresh();
    };
    if (immediate) void run();
    else saveTimer.current = setTimeout(() => void run(), 1200);
  }, [refresh]);

  useEffect(() => () => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
  }, []);

  const create = useCallback(() => {
    const p = emptyProject();
    api.rememberOpened(p.id);
    setAudio(null);
    setNote("");
    commit(p, true);
    return p;
  }, [commit]);

  const remove = useCallback(async (projectId: string) => {
    try {
      await api.removeProject(projectId);
      if (project?.id === projectId) setProject(null);
      void refresh();
      setNote("Removed.");
    } catch (e) {
      reportCaught(e, "motion-lab/remove");
      setNote(plain(e, "It couldn't be removed just now."));
    }
  }, [project?.id, refresh]);

  const rename = useCallback((title: string) => {
    if (!project) return;
    commit({ ...project, title: title.slice(0, 120) });
  }, [project, commit]);

  // --- the song -------------------------------------------------------------

  /**
   * Decode, listen, and choreograph — the whole first pass.
   *
   * Every stage reports itself as it happens. A stage that fails does not stop
   * the rest: the analysis degrades (no pitch, no sections) and says so, which
   * is why `analysis.notes` exists. Only a file that will not decode is fatal,
   * because there is nothing to work with.
   */
  const loadTrack = useCallback(async (file: File, target?: MotionProject) => {
    const base = target ?? project ?? create();
    abort.current?.abort();
    const ctrl = new AbortController();
    abort.current = ctrl;
    setBusy("analyzing");
    setNote("");

    try {
      const out = await analyzeTrack(file, { onProgress: setProgress, signal: ctrl.signal });
      const analysis = out.analysis;
      const brief = defaultBrief(analysis, Math.floor(Math.random() * 1e6));
      const film = buildFilm(analysis, pendingStyle ? { ...brief, style: pendingStyle } : brief);
      const acc = measureAccuracy(film, analysis);

      const withTrack: MotionProject = {
        ...base,
        title: base.title === "New film" ? analysis.name : base.title,
        track: {
          name: file.name,
          durationSec: analysis.durationSec,
          bytes: file.size,
          type: file.type || "audio/mpeg",
          key: "",
          hash: await trackHash(file),
        },
        analysis,
        film,
        previous: null,
        status: "ready",
        turns: [
          ...base.turns,
          {
            id: id("t"),
            at: now(),
            role: "jarvis",
            text: `${analysis.name}: ${Math.round(analysis.bpm)} BPM, ${analysis.key}, ${analysis.sections.length} sections, ${analysis.events.length} musical events. Built a first cut — ${Math.round(acc.withinFrame * 100)}% of its ${acc.impacts} landings are inside one frame of the note they belong to. Tell me what you want it to look like.`,
            changed: ["the first cut"],
            ...(out.notes.length ? { error: out.notes.join(" ") } : {}),
          },
        ],
      };
      setAudio({ buffer: out.buffer, projectId: withTrack.id });
      commit(withTrack, true);
      setNote(out.notes.length ? out.notes.join(" ") : "");

      // The song follows the project to the owner's other devices, after the
      // film is already on screen — it is never what they wait for.
      const stored = await api.uploadSong(withTrack.id, file);
      if (stored.key) commit({ ...withTrack, track: { ...withTrack.track!, key: stored.key } }, true);
      else if (stored.note) setNote(stored.note);
      return withTrack;
    } catch (e) {
      reportCaught(e, "motion-lab/analyze");
      setNote(plain(e, "That file couldn't be read as audio. MP3, WAV, M4A, OGG and FLAC all work."));
      commit({ ...base, status: base.film ? "ready" : "new" }, true);
      return null;
    } finally {
      setBusy(null);
      setProgress(null);
      if (abort.current === ctrl) abort.current = null;
    }
  }, [project, create, commit, pendingStyle]);

  /** Re-decodes a project's stored song, for playback and export on this device. */
  /**
   * Fetches the song back and RETURNS the buffer.
   *
   * It has to return it, not just put it in state: the render that asks for it
   * carries on in the same closure, where `audio` is still whatever it was
   * before this ran. Reading state there shipped a 76 MB silent video once.
   */
  const reloadAudio = useCallback(async (): Promise<AudioBuffer | null> => {
    if (!project?.track) return null;
    try {
      const { decodeFromUrl } = await import("./analyze.client");
      const buffer = await decodeFromUrl(api.songUrl(project.id));
      setAudio({ buffer, projectId: project.id });
      return buffer;
    } catch (e) {
      reportCaught(e, "motion-lab/reload-audio");
      setNote("The song for this project isn't on this device. Drop the same file in again to play and export it — the animation itself is already here.");
      return null;
    }
  }, [project]);

  // --- the director ---------------------------------------------------------

  /** Applies a patch to the open film, keeping the old one for Compare. */
  const apply = useCallback((patch: FilmPatch, said?: string): string[] => {
    if (!project?.film || !project.analysis) return [];
    const out = patchFilm(project.film, project.analysis, patch);
    if (out.scope === "none") return [];
    commit({
      ...project,
      film: out.film,
      previous: project.film,
      ...(said
        ? { turns: [...project.turns, { id: id("t"), at: now(), role: "jarvis" as const, text: `Done — ${out.changed.join(", ")}.`, changed: out.changed }] }
        : {}),
    });
    return out.changed;
  }, [project, commit]);

  /**
   * A turn of the chat.
   *
   * The ONE harness answers (PC Claude on the owner's plan first, then the
   * cloud, then a free model). If no brain is reachable at all, the rules in
   * `direct.ts` answer instead and SAY SO — the owner still gets the change.
   */
  const direct = useCallback(async (said: string) => {
    if (!project?.film || !project.analysis) {
      setNote("Add a song first — there is nothing to direct yet.");
      return;
    }
    const mine: DirectorTurn = { id: id("t"), at: now(), role: "owner", text: said };
    let working: MotionProject = { ...project, turns: [...project.turns, mine], status: "directing" };
    commit(working, true);
    setBusy("directing");

    try {
      const answer = await askJarvisText({
        prompt: directorPrompt({ said, analysis: project.analysis, film: project.film, history: project.turns.slice(-8) }),
        system: SYSTEM,
        timeoutMs: 90_000,
        onNote: (n) => setBrain(n),
      });
      const parsed = parseAnswer(answer.text, project.film);
      if (!parsed) throw new Error("The answer came back without a change in it.");

      const out = patchFilm(project.film, project.analysis, parsed.patch);
      const changed = out.scope === "none" ? [] : out.changed;
      working = {
        ...working,
        film: out.film,
        previous: out.scope === "none" ? working.previous : project.film,
        status: "ready",
        turns: [
          ...working.turns,
          {
            id: id("t"),
            at: now(),
            role: "jarvis",
            text: [parsed.reply, ...(parsed.ignored.length ? [`I left out: ${parsed.ignored.join(", ")}.`] : []), ...(changed.length ? [] : ["Nothing needed changing for that."])].join(" "),
            changed,
            brain: answer.brain,
          },
        ],
      };
      commit(working, true);
      setNote("");
    } catch (e) {
      reportCaught(e, "motion-lab/direct");
      // No brain answered. The rules answer, and the turn says which.
      const fallback = offlinePatch(said, project.film, project.analysis);
      const out = patchFilm(project.film, project.analysis, fallback.patch);
      const changed = out.scope === "none" ? [] : out.changed;
      commit({
        ...working,
        film: out.film,
        previous: out.scope === "none" ? working.previous : project.film,
        status: "ready",
        turns: [
          ...working.turns,
          {
            id: id("t"),
            at: now(),
            role: "jarvis",
            text: `${fallback.reply}${changed.length ? "" : " Nothing in that matched a change I can make on my own."}`,
            changed,
            brain: "rules",
            error: plain(e, "no brain answered"),
          },
        ],
      }, true);
    } finally {
      setBusy(null);
      setBrain("");
    }
  }, [project, commit]);

  // --- saved things ---------------------------------------------------------

  const saveStyle = useCallback((name: string) => {
    if (!project?.film) return;
    const style: SavedStyle = { id: id("st"), name: name.slice(0, 60) || "Saved look", style: project.film.style, createdAt: now(), ...(project.film.tint ? {} : {}) };
    commit({ ...project, styles: [style, ...project.styles].slice(0, 40) });
  }, [project, commit]);

  const savePrompt = useCallback((text: string) => {
    if (!project || !text.trim()) return;
    const existing = project.prompts.find((p) => p.text === text.trim());
    const prompts: SavedPrompt[] = existing
      ? project.prompts.map((p) => (p.id === existing.id ? { ...p, uses: p.uses + 1 } : p))
      : [{ id: id("pr"), text: text.trim().slice(0, 400), createdAt: now(), uses: 1 }, ...project.prompts].slice(0, 60);
    commit({ ...project, prompts });
  }, [project, commit]);

  const setQuality = useCallback((quality: MotionProject["quality"]) => {
    if (!project) return;
    commit({ ...project, quality });
  }, [project, commit]);

  const setThumb = useCallback((thumb: string) => {
    if (!project || project.thumb === thumb) return;
    commit({ ...project, thumb });
  }, [project, commit]);

  const clearCompare = useCallback(() => {
    if (!project?.previous) return;
    commit({ ...project, previous: null });
  }, [project, commit]);

  /** Puts the Compare take back as the live one. */
  const restorePrevious = useCallback(() => {
    if (!project?.previous || !project.film) return;
    commit({ ...project, film: project.previous, previous: project.film });
  }, [project, commit]);

  // --- rendering ------------------------------------------------------------

  /**
   * Renders in this browser and hands the file over.
   *
   * Progress comes from the encoder, frame by frame. There is no fake bar: if
   * WebCodecs is missing the render is a real-time capture and says so, and if
   * 4K is refused the encoder steps down and the note names the size it used.
   */
  const render = useCallback(async (opts: { short: number; fps: number; format: "mp4" | "webm" }) => {
    if (!project?.film) return null;
    // The song has to be in hand BEFORE the first frame. A render that starts
    // without it spends a minute producing a silent file.
    let buffer = audio && audio.projectId === project.id ? audio.buffer : null;
    if (!buffer) buffer = await reloadAudio();
    if (!buffer) {
      setNote("The song for this film isn't loaded on this device, and a video without it would be silent. Drop the same file into the left panel first — the animation is already built and will not change.");
      return null;
    }
    abort.current?.abort();
    const ctrl = new AbortController();
    abort.current = ctrl;
    setBusy("rendering");

    const job: RenderJob = {
      id: id("rn"),
      createdAt: now(),
      short: opts.short,
      fps: opts.fps,
      aspect: project.film.aspect,
      format: opts.format,
      where: "browser",
      status: "rendering",
      progress: 0,
      stage: "starting",
    };
    commit({ ...project, renders: [job, ...project.renders].slice(0, 30), status: "rendering" }, true);

    try {
      const { renderFilm } = await import("./encode");
      const out = await renderFilm(project.film, {
        short: opts.short,
        fps: opts.fps,
        format: opts.format,
        audio: buffer,
        signal: ctrl.signal,
        onProgress: (p) => {
          setProgress(p);
          setProject((cur) =>
            cur
              ? { ...cur, renders: cur.renders.map((r) => (r.id === job.id ? { ...r, progress: p.total ? p.done / p.total : 0, stage: p.stage } : r)) }
              : cur,
          );
        },
      } satisfies RenderOptions);

      const name = `${project.title.replace(/[^\w -]/g, "").slice(0, 50) || "motion-lab"}-${out.width}x${out.height}.${out.type.includes("webm") ? "webm" : "mp4"}`;
      const href = URL.createObjectURL(out.blob);
      const a = document.createElement("a");
      a.href = href;
      a.download = name;
      a.click();
      // Keep it playable in the sheet. A file you cannot watch before you send
      // it is a file you have to take on trust, and the browser's download bar
      // is not proof that what is inside is right.
      setMade((old) => {
        if (old) URL.revokeObjectURL(old.href);
        return { href, name, type: out.type, bytes: out.blob.size, seconds: out.seconds, fps: out.fps, width: out.width, height: out.height };
      });

      const stored = await api.uploadRender(project.id, job, out.blob);
      const done: RenderJob = {
        ...job,
        status: "done",
        progress: 1,
        stage: "done",
        bytes: out.blob.size,
        seconds: out.seconds,
        ...(stored.url ? { url: stored.url } : {}),
      };
      setProject((cur) => {
        if (!cur) return cur;
        const next = { ...cur, renders: cur.renders.map((r) => (r.id === job.id ? done : r)), status: "ready" as const };
        api.saveLocalProject(next);
        void api.saveProject(next);
        return next;
      });
      setNote([`Saved ${name} — ${(out.blob.size / 1e6).toFixed(1)} MB, ${out.seconds.toFixed(1)}s at ${out.fps} fps.`, ...out.notes, stored.note].filter(Boolean).join(" "));
      return done;
    } catch (e) {
      reportCaught(e, "motion-lab/render");
      const why = plain(e, "the render stopped");
      setProject((cur) => {
        if (!cur) return cur;
        const next = { ...cur, renders: cur.renders.map((r) => (r.id === job.id ? { ...r, status: "failed" as const, stage: why } : r)), status: "ready" as const };
        api.saveLocalProject(next);
        void api.saveProject(next);
        return next;
      });
      setNote(`${why} Try 1080p, or render it on your PC — the plan is already saved, so nothing is lost.`);
      return null;
    } finally {
      setBusy(null);
      setProgress(null);
      if (abort.current === ctrl) abort.current = null;
    }
  }, [project, audio, reloadAudio, commit]);

  /** Hands the film to the PC for a 4K render, through In Queue. */
  const renderOnPC = useCallback(async (opts: { short: number; fps: number }) => {
    if (!project?.film || !project.analysis) return "";
    try {
      const text = [
        `Render this Motion Lab film at ${opts.short}p, ${opts.fps} fps, with the project's own audio.`,
        "",
        filmBrief(project.film),
        "",
        `Song: ${project.track?.name ?? "unknown"} — fetch it from /api/motion-lab/audio?id=${project.id} with the connector token.`,
        "Renderer: src/lib/motion-lab/player.ts through tools/film3d-render's headless pattern — MotionPlayer.render(t) is a pure function of (film, t), so frames are reproducible.",
        "",
        `FILM JSON: ${JSON.stringify({ film: project.film, projectId: project.id, short: opts.short, fps: opts.fps })}`,
      ].join("\n");
      const state = await fileRequest("app:motion-lab", text.slice(0, 120_000));
      const msg = state === "already" ? "That render is already waiting in your queue." : "Filed for your PC. It lands in Render history when it's done.";
      setNote(msg);
      return msg;
    } catch (e) {
      reportCaught(e, "motion-lab/render-pc");
      const why = plain(e, "In Queue didn't take it.");
      setNote(why);
      return why;
    }
  }, [project]);

  const cancel = useCallback(() => {
    abort.current?.abort();
    setBusy(null);
    setProgress(null);
    setNote("Stopped.");
  }, []);

  // --- derived --------------------------------------------------------------

  const accuracy = useMemo(
    () => (project?.film && project.analysis ? measureAccuracy(project.film, project.analysis) : null),
    [project?.film, project?.analysis],
  );

  const brief = useMemo(() => (project?.film ? briefOf(project.film) : null), [project?.film]);

  return {
    projects,
    listNote,
    pendingStyle,
    setPendingStyle,
    project,
    analysis: project?.analysis ?? null,
    film: project?.film ?? null,
    previous: project?.previous ?? null,
    audio: audio?.projectId === project?.id ? audio?.buffer ?? null : null,
    accuracy,
    brief,
    busy,
    progress,
    note,
    brain,
    setNote,
    refresh,
    open,
    create,
    remove,
    rename,
    loadTrack,
    reloadAudio,
    apply,
    direct,
    saveStyle,
    savePrompt,
    setQuality,
    setThumb,
    clearCompare,
    restorePrevious,
    made,
    render,
    renderOnPC,
    cancel,
  };
}

export type MotionLab = ReturnType<typeof useMotionLab>;
export type { Aspect, MotionFilm, MusicAnalysis };
